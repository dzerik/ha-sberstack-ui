import test from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './card-fixture.mjs';

async function boot(t, element) {
  const p = await setup(t);
  await p.setViewportSize({ width: 360, height: 800 });
  await p.evaluate(async (element) => {
    await import(url + 'sound/' + element + '.js?v=test');
    const player = 'media_player.tv';
    entity(player, 'ТВ', 'cast', { supported_features: 512 }, 'idle');
    ha.callWS = async (m) => {
      calls.push(m);
      if (m.type === 'zvuk/discover') {
        if (m.section === 'radio') return { stations: [{ id: '4', title: 'FM', type: 'station' }] };
        if (m.section === 'genres')
          return { sections: [{ items: [{ type: 'grid', id: 'rock_grid', title: 'Рок' }] }] };
        if (m.section === 'rock_grid')
          return { sections: [{ items: [{ type: 'playlist', id: '43', title: 'Rock hits' }] }] };
      }
      if (m.type === 'zvuk/account') return { connected: true, revision: 'a' };
      if (m.type === 'zvuk/mix')
        return {
          title: 'Rock',
          tracks: [
            { id: '5', title: 'Thunder' },
            { id: '12', title: 'Hells Bells' },
          ],
        };
      if (m.type === 'zvuk/queue' && m.action === 'status') return {};
      return { playlists: [] };
    };
    window.el = document.createElement('sberstack-' + (element === 'account' ? 'sound-account' : element));
    Object.assign(el, {
      hass: ha,
      entity: player,
      modules: { zvuk: true },
      section: 'radio',
      account: { connected: false, revision: '' },
    });
    document.body.append(el);
  }, element);
  return p;
}

test('Витрины открываются в каталоге, эфир не запускает очередь', async (t) => {
  const p = await boot(t, 'explorer');
  await p.getByText('Жанры', { exact: true }).click();
  await p.getByText('Рок', { exact: true }).click();
  await p.getByText('Rock hits').waitFor();
  await p.getByLabel('Назад', { exact: true }).click();
  await p.getByLabel('Назад', { exact: true }).click();
  await p.getByText('Радио', { exact: true }).click();
  await p.getByText('FM', { exact: true }).click();
  await p.waitForFunction(() => calls.some((c) => c.type === 'zvuk/station' && c.content_id === '4'));
  assert.equal(
    await p.evaluate(() => calls.some((c) => c.type === 'zvuk/queue') || document.body.scrollWidth > 360),
    false,
  );
});

test('Подтверждение QR возвращает статус профиля, отмена удаляет ссылку', async (t) => {
  const p = await boot(t, 'account');
  await p.evaluate(() => {
    el.addEventListener('sberstack-sound-account-changed', (e) => (window.result = e.detail));
    ha.callApi = async (method, url, body) => {
      calls.push({ method, url, ...body });
      return body.action === 'start'
        ? {
            session: 'opaque',
            url: 'https://id.zvuk.com/approve',
            image: 'data:image/png;base64,AA==',
            interval: 2,
            expires_in: 30,
          }
        : { connected: true, revision: 'new' };
    };
  });
  await p.getByText('Войти по QR-коду').click();
  await p.getByText('Открыть Zvuk').waitFor();
  await p.getByText('Отменить вход').click();
  await p.waitForFunction(() => calls.some((c) => c.action === 'cancel'));
  await p.getByText('Войти по QR-коду').click();
  await p.waitForFunction(() => window.result?.connected);
  assert.equal(await p.evaluate(() => el.shadowRoot.querySelector('a[href*="approve"]')), null);
});

test('Мой поток передаёт фильтры, ГигаМикс запускается только по запросу', async (t) => {
  const p = await boot(t, 'library');
  await p.getByLabel('Язык треков').selectOption('foreign');
  await p.getByText('Мой поток', { exact: true }).click();
  await p.waitForFunction(() =>
    calls.some((c) => c.action === 'personal' && c.options.language === 'foreign'),
  );
  assert.equal(await p.evaluate(() => calls.some((c) => c.type === 'zvuk/mix')), false);
  await p.getByLabel('Описание для ГигаМикса').fill('hard rock');
  await p.getByText('Создать подборку', { exact: true }).click();
  await p.getByText('Thunder', { exact: true }).click();
  await p.waitForFunction(() =>
    calls.some(
      (c) => c.action === 'start' && c.source.kind === 'gigamix' && c.track_ids.join(',') === '5,12',
    ),
  );
  assert.equal(await p.evaluate(() => document.body.scrollWidth > 360), false);
});

test('После перезапуска только явное подтверждение возвращает сохранённую позицию', async (t) => {
  const p = await setup(t);
  await p.evaluate(async () => {
    await import(url + 'stage.js?v=test');
    const player = 'media_player.tv';
    entity(player, 'ТВ', 'cast', { supported_features: 514 }, 'idle');
    ha.callWS = async (m) => {
      calls.push(m);
      if (m.type === 'zvuk/recovery')
        return {
          restorable: true,
          source: { kind: 'favorites', title: 'Избранное' },
          track_ids: ['4', '7'],
          index: 1,
          position: 144,
          revision: 'old',
        };
      if (m.action === 'discover') return { playlists: [] };
      return {};
    };
    const stage = document.createElement('sberstack-stage');
    Object.assign(stage, { hass: ha, modules: { zvuk: true }, entity: player, mode: 'panel' });
    document.body.append(stage);
  });
  const button = p.getByRole('button', { name: /Продолжить.*Избранное.*2:24/ });
  await button.waitFor();
  assert.equal(await p.evaluate(() => calls.some((c) => c.action === 'restore')), false);
  await button.click();
  await p.waitForFunction(() => calls.some((c) => c.action === 'restore' && c.revision === 'old'));
  await button.waitFor({ state: 'hidden' });
});

test('Ключ записи переживает перестановку одинаковых треков', async (t) => {
  const p = await setup(t);
  assert.deepEqual(
    await p.evaluate(async () => {
      const { isCurrent, bindEntries } = await import(url + 'sound/music.js');
      const rows = [{ id: '4' }, { id: '4' }, { id: '6' }];
      bindEntries({ track_ids: ['4', '4', '6'], entry_ids: ['a', 'b', 'c'] }, rows);
      return rows.map((t) => isCurrent({ id: '4', entryId: 'b', index: 0 }, t, rows));
    }),
    [false, true, false],
  );
});
test('Книга продолжается по ID главы, в том числе за пределами первой страницы', async (t) => {
  const p = await boot(t, 'library');
  await p.evaluate(async () => {
    el.section = 'spoken';
    ha.callWS = async (m) => {
      calls.push(m);
      if (m.action === 'book')
        return {
          items: [{ type: 'chapter', id: '1', title: 'Начало' }],
          bookmark: { chapter_id: '55', position: 131 },
        };
      return { success: true };
    };
    await el.updateComplete;
    await el.run((w) => el.open(w, { id: '97', title: 'Book', type: 'book' }));
  });
  await p.getByRole('button', { name: /Продолжить книгу.*2:11/ }).click();
  await p.waitForFunction(() =>
    calls.some(
      (c) =>
        c.type === 'zvuk/spoken_play' && c.content_id === '55' && c.source.id === '97' && c.resume_chapter,
    ),
  );
});
test('Источник с сервера открывается в новом браузере без сохранения ссылок', async (t) => {
  const p = await setup(t);
  const links = await p.evaluate(async () => {
    const { queueOrigin } = await import(url + 'outputs.js');
    return [
      queueOrigin({ kind: 'favorites', title: 'Избранное' }),
      queueOrigin({ kind: 'playlist', id: '8', title: 'Альбом' }),
      queueOrigin({ kind: 'grid', id: 'pop_grid', title: 'Поп' }),
      queueOrigin({ kind: 'book', id: '5', title: 'Война и мир' }),
      queueOrigin({ kind: 'search', title: 'Поиск · https://zvuk.com/track/1?auth=secret' }),
    ];
  });
  assert.deepEqual(
    links.map((row) => row?.section),
    ['library', 'catalog', 'catalog', 'spoken', undefined],
  );
  assert.ok(!JSON.stringify(links).includes('secret'));
});
test('Запрос ГигаМикса очищается при смене пользователя', async (t) => {
  const p = await boot(t, 'library');
  const prompt = p.getByLabel('Описание для ГигаМикса');
  await prompt.fill('private');
  await p.evaluate(() => {
    el.hass = { ...ha, user: { id: 'another' } };
  });
  await p.waitForFunction(() => el.owner === 'another');
  assert.equal(await prompt.inputValue(), '');
});

test('Переподключение при создании QR не оставляет пользователя в ожидании', async (t) => {
  const p = await boot(t, 'account');
  await p.evaluate(() => {
    ha.callApi = async (method, url, body) => {
      if (body.action === 'start') return new Promise((resolve) => (window.finishStart = resolve));
      calls.push(body);
    };
  });
  await p.getByText('Войти по QR-коду').click();
  await p.getByText('Получаем код…').waitFor();
  await p.evaluate(async () => {
    el.hass = { ...ha, connection: { connected: true } };
    await el.updateComplete;
    finishStart({
      session: 'old',
      url: 'https://id.zvuk.com/approve',
      image: 'data:image/png;base64,AA==',
      interval: 2,
      expires_in: 30,
    });
  });
  await p.waitForFunction(() => calls.some((c) => c.action === 'cancel' && c.session === 'old'));
  assert.ok(await p.getByText('Войти по QR-коду').isVisible());
});
