import test from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './card-fixture.mjs';

async function boot(t, modules = { zvuk: true }, path = '/music') {
  const p = await setup(t);
  await p.evaluate(
    async ({ modules, path }) => {
      await import(url + 'panel.js');
      entity(
        'media_player.max',
        'Яндекс Станция Макс',
        'yandex_station',
        { supported_features: 4608 },
        'idle',
      );
      entity('media_player.tv', 'TV', 'cast', { supported_features: 512 }, 'idle');
      if (modules.sboom_ha)
        entity(
          'media_player.pair',
          'Стереопара',
          'sboom_ha',
          { pair_id: '504644658c6af35ed0548beb', supported_features: 512 },
          'idle',
        );
      ha.panels.sberstack = { config: { modules } };
      ha.services.zvuk = { play_track: {} };
      window.ws = async (m) => {
        if (m.type === 'zvuk/account') return { connected: false, revision: 'r', can_import: true };
        if (m.type === 'zvuk/search' || m.type === 'sboom/search')
          return { tracks: [{ id: '42', title: 'Back In Black', artists: ['AC/DC'] }] };
        if (m.type === 'zvuk/music') return { playlists: [{ id: '9', title: 'Рок' }] };
        if (m.type === 'zvuk/queue') return { track_ids: ['42'], index: 0, revision: 'abc' };
        if (m.type === 'zvuk/track_meta') return { tracks: [{ id: '42', title: 'Back In Black' }] };
        if (m.type === 'sboom/tools') return { favorites: [], schedule: [], profiles: {} };
        if (m.type === 'sboom/queue') return { queue: [] };
        if (m.type === 'sboom/devices') return { devices: [], pairs: [] };
        return {};
      };
      ha.callWS = (m) => {
        calls.push(m);
        return ws(m);
      };
      const panel = (window.panel = document.createElement('sberstack-panel'));
      panel.hass = ha;
      panel.route = { path };
      document.body.append(panel);
    },
    { modules, path },
  );
  return p;
}
test('without SBoom a user browses without an output, chooses an external player and requests one track', async (t) => {
  const p = await boot(t);
  const tab = (name) => p.getByRole('tab', { name, exact: true });
  await tab('Каталог').waitFor();
  await tab('Каталог').click();
  await p.getByText('Рок', { exact: true }).waitFor();
  await p.getByLabel('Сущность').selectOption('media_player.max');

  const input = p.getByRole('searchbox');
  await input.fill('AC/DC');
  await input.press('Enter');
  await p.getByText('Back In Black', { exact: true }).first().click();
  await p.waitForFunction(() => calls.some((c) => Array.isArray(c)));
  assert.deepEqual(await p.evaluate(() => calls.filter(Array.isArray)), [
    ['zvuk', 'play_track', { player: 'media_player.max', track_id: '42' }],
  ]);
  assert.equal(await p.evaluate(() => calls.some((c) => c.type?.startsWith('sboom/'))), false);
});
test('a saved profile is imported only by confirming as the active user', async (t) => {
  const p = await boot(t);
  await p.getByRole('tab', { name: 'Библиотека', exact: true }).click();
  await p.getByRole('button', { name: 'Перенести профиль из SBoom' }).click();
  assert.equal(await p.evaluate(() => calls.some((c) => c.action === 'import_sboom')), false);
  await p.getByRole('button', { name: 'Подтвердить' }).click();
  await p.waitForFunction(() => calls.some((c) => c.action === 'import_sboom'));
  assert.deepEqual(await p.evaluate(() => calls.find((c) => c.action === 'import_sboom')), {
    type: 'zvuk/account',
    action: 'import_sboom',
    revision: 'r',
  });
});
test('only speaker and queue require SBoom, Zvuk tabs follow service and output capabilities', async (t) => {
  const p = await boot(t, { zvuk: true, sboom_ha: true });
  const pick = p.getByLabel('Сущность'),
    tab = (name) => p.getByRole('tab', { name, exact: true });
  await p.setViewportSize({ width: 320, height: 780 });
  await pick.waitFor();
  for (const target of ['', 'media_player.max', 'media_player.tv']) {
    await pick.selectOption(target);
    for (const name of ['Очередь', 'Колонка']) assert.equal(await tab(name).count(), 0, name);
    for (const name of ['Книги', 'История']) assert.equal(await tab(name).count(), 1, name);
    for (const name of ['Караоке', 'Подбор', 'Инструменты'])
      assert.equal(await tab(name).count(), target ? 1 : 0, name);
    assert.equal(await tab('Библиотека').count(), 1);
    assert.equal(await tab('Каталог').count(), 1);
  }
  await pick.selectOption('media_player.pair');
  await tab('Очередь').click();
  await p.waitForFunction(() => calls.some((c) => c.type === 'sboom/queue'));
  await pick.selectOption('media_player.max');
  assert.equal(await tab('Очередь').count(), 0);
  await p.getByRole('searchbox').waitFor();
  assert.equal(await p.evaluate(() => calls.some((c) => c.type === 'zvuk/queue' || Array.isArray(c))), false);
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
});
test('only registered compatible outputs, no SBoom stream fallback or unavailable devices', async (t) => {
  const p = await boot(t, { zvuk: true, sboom_ha: true });
  await p.evaluate(() => {
    entity('media_player.silent', 'Нет команд', 'cast', { supported_features: 4 }, 'idle');
    entity('media_player.dropped', 'Отключён', 'cast', { supported_features: 512 }, 'unavailable');
    entity('media_player.cloud', 'Сбер по сети', 'sberhome', { supported_features: 512 }, 'idle');
    entity('media_player.free', 'Не в реестре', 'cast', { supported_features: 512 }, 'idle');
    delete ha.entities['media_player.free'];
    panel.hass = { ...ha };
  });
  await p.getByLabel('Сущность').waitFor();
  const ids = await p
    .getByLabel('Сущность')
    .locator('option')
    .evaluateAll((o) => o.map((x) => x.value));
  assert.deepEqual(ids, [
    '',
    'media_player.max',
    'media_player.tv',
    'media_player.pair',
    'media_player.cloud',
  ]);
  await p.getByLabel('Сущность').selectOption('media_player.cloud');
  assert.equal(await p.getByRole('tab', { name: 'Очередь' }).count(), 0);
});
test('speaker tools and history are available without Zvuk, personal tabs are hidden', async (t) => {
  const p = await boot(t, { sboom_ha: true });
  await p.getByLabel('Сущность').selectOption('media_player.pair');
  assert.equal(await p.getByRole('tab', { name: 'Библиотека' }).count(), 0);
  await p.getByRole('tab', { name: 'Инструменты' }).click();
  await p.getByRole('tab', { name: 'Сон', exact: true }).waitFor();
  await p.getByRole('tab', { name: 'История', exact: true }).click();
  await p.getByRole('tab', { name: 'Мои запуски', exact: true }).waitFor();
  assert.equal(await p.evaluate(() => calls.some((c) => c.type?.startsWith('zvuk/'))), false);
});

test('unbound dashboard player never guesses an output or carries one across users', async (t) => {
  const p = await setup(t);
  await p.evaluate(async () => {
    await import(url + 'cards.js');
    entity('media_player.tv', 'TV', 'cast', { supported_features: 512 }, 'idle');
    window.player = document.createElement('sberstack-player');
    player.setConfig({});
    player.hass = ha;
    document.body.append(player);
  });
  const pick = p.getByLabel('Куда воспроизводить');
  assert.equal(await pick.inputValue(), '');
  await pick.selectOption('media_player.tv');
  await p.locator('sberstack-deck').waitFor();
  await p.evaluate(() => {
    player.hass = { ...ha, user: { id: 'guest' } };
  });
  assert.equal(await pick.inputValue(), '');
  assert.deepEqual(await p.evaluate(() => calls), []);
});

test('no separate devices tab, compact player follows explicit output across navigation without commands', async (t) => {
  const p = await boot(t, { sboom_ha: true, zvuk: true });
  await p.getByLabel('Сущность').selectOption('media_player.max');
  const navigate = (path) =>
    p.evaluate((path) => {
      panel.route = { path };
    }, path);
  assert.equal(await p.locator('a[href="/sberstack/devices"]').count(), 0);
  await p.getByLabel('Сущность').selectOption('media_player.tv');
  await navigate('/overview');
  await p.getByRole('heading', { name: 'Обзор', exact: true }).waitFor();
  await p.locator('details.mini summary').click();
  await p.locator('sberstack-player sberstack-deck').waitFor();
  assert.equal(
    await p.locator('sberstack-player sberstack-deck').evaluate((d) => d.entity),
    'media_player.tv',
  );
  await navigate('/music');
  assert.equal(await p.getByLabel('Сущность').inputValue(), 'media_player.tv');
  assert.deepEqual(
    await p.evaluate(() => calls.filter((c) => c.action !== 'discover' && c.type !== 'zvuk/recovery')),
    [],
  );
  await p.evaluate(() => {
    panel.hass = { ...ha, user: { id: 'guest', is_admin: false } };
  });
  assert.equal(await p.getByLabel('Сущность').inputValue(), '');
});
test('catalogue and native queue reject actions after an output changes', async (t) => {
  const p = await boot(t, { sboom_ha: true, zvuk: true });
  await p.getByLabel('Сущность').selectOption('media_player.max');
  await p.getByRole('searchbox').waitFor();
  await p.evaluate(() => {
    window.ws = () => new Promise((r) => (window.resolveLink = r));
  });
  const field = p.getByRole('searchbox');
  await field.fill('https://zvuk.com/track/42');
  await field.press('Enter');
  await p.waitForFunction(() => window.resolveLink);
  await p.getByLabel('Сущность').selectOption('media_player.pair');
  await p.evaluate(() => window.resolveLink({ id: '42', type: 'track' }));
  await p.getByRole('tab', { name: 'Каталог' }).click();
  assert.deepEqual(
    await p.evaluate(() =>
      calls.filter((x) => x.action !== 'discover' && x.type !== 'zvuk/recovery').map((x) => x.type),
    ),
    ['zvuk/music'],
  );
});

test('unbound player keeps the picker and permits an explicit new output if the old one drops', async (t) => {
  const p = await setup(t);
  await p.evaluate(async () => {
    await import(url + 'cards.js');
    entity('media_player.tv', 'TV', 'cast', { supported_features: 512 }, 'idle');
    entity('media_player.office', 'Кабинет', 'cast', { supported_features: 4 }, 'paused');
    window.player = document.createElement('sberstack-player');
    player.setConfig({});
    player.hass = ha;
    document.body.append(player);
  });
  const pick = p.getByLabel('Куда воспроизводить');
  await pick.selectOption('media_player.tv');
  for (const state of ['unavailable', 'unknown', 'removed']) {
    await p.evaluate((state) => {
      if (state === 'removed') delete ha.states['media_player.tv'];
      else ha.states['media_player.tv'].state = state;
      player.hass = { ...ha };
    }, state);
    assert.equal(await pick.count(), 1);
    assert.equal(await pick.inputValue(), '');
    assert.equal(await pick.locator('option[value="media_player.tv"]').count(), 0);
    await pick.selectOption('media_player.office');
    assert.equal(await pick.inputValue(), 'media_player.office');
    await p.evaluate(() => {
      entity('media_player.tv', 'TV', 'cast', { supported_features: 512 }, 'idle');
      player.hass = { ...ha };
    });
    await pick.selectOption('media_player.tv');
  }
  assert.deepEqual(await p.evaluate(() => calls), []);
});

test('only a verified device link combines native and SberCast routes, not a name or stereo membership', async (t) => {
  const p = await boot(t, { zvuk: true, sboom_ha: true, sberhome: true });
  await p.evaluate(() => {
    for (const [entityId, platform, registry, link] of [
      ['local', 'sboom_ha', 'one', 'same'],
      ['cast', 'sberhome', 'two', 'same'],
      ['other', 'sberhome', 'three', 'other'],
    ]) {
      entity('media_player.' + entityId, 'Кухня', platform, { supported_features: 512 }, 'idle', {
        device_id: registry,
      });
      ha.devices[registry] = { identifiers: [['sber_speaker', link]] };
    }
    panel.hass = { ...ha };
  });
  const group = p.locator('select optgroup[label="Кухня"]');
  await p.getByLabel('Сущность').waitFor();
  assert.deepEqual(await group.locator('option').evaluateAll((list) => list.map((x) => x.value)), [
    'media_player.local',
    'media_player.cast',
  ]);
  await p.getByLabel('Сущность').selectOption('media_player.cast');
  assert.equal(await p.getByRole('tab', { name: 'Очередь' }).count(), 0);
  await p.getByLabel('Сущность').selectOption('media_player.local');
  await p.getByRole('tab', { name: 'Очередь' }).waitFor();
  assert.equal(await p.locator('a[href="/sberstack/devices"]').count(), 0);
  assert.deepEqual(
    await p.evaluate(() => calls.filter((m) => m.action !== 'discover' && m.type !== 'zvuk/recovery')),
    [],
  );
});
test('only an active Zvuk stream can move to another streaming device, after confirmation', async (t) => {
  const p = await boot(t, { sboom_ha: true, zvuk: true });
  await p.getByLabel('Сущность').selectOption('media_player.max');
  const move = p.getByRole('radio', { name: 'TV' });
  assert.equal(await move.count(), 0);
  await p.evaluate(() => {
    entity(
      'media_player.max',
      'Алиса',
      'yandex_station',
      {
        supported_features: 4096 | 512,
        media_position: 17,
        media_content_id: 'http://ha.test/api/zvuk/stream.mp3?demo=1',
      },
      'playing',
    );
    panel.hass = { ...ha };
  });
  await p.getByRole('button', { name: 'Передать', exact: true }).click({ timeout: 1800 });
  assert.equal(await move.count(), 1);
  await move.click();
  await p.getByRole('button', { name: 'Отмена' }).click();
  assert.deepEqual(await p.evaluate(() => calls.filter((m) => m.type === 'zvuk/queue')), []);
  await p.getByRole('button', { name: 'Передать', exact: true }).click();
  await move.click();
  await p.getByRole('button', { name: 'Подтвердить' }).click();
  await p.waitForFunction(() => panel.output === 'media_player.tv', {}, { timeout: 2000 });
  assert.deepEqual(await p.evaluate(() => calls.filter((m) => m.type === 'zvuk/queue')), [
    { type: 'zvuk/queue', action: 'status', player: 'media_player.max' },
    {
      type: 'zvuk/queue',
      action: 'transfer',
      player: 'media_player.max',
      destination: 'media_player.tv',
      revision: 'abc',
    },
  ]);
  assert.equal(await p.getByRole('tab', { name: 'Очередь' }).count(), 0);
});

test('transfer is cancelled when the current player changes before status returns', async (t) => {
  const p = await boot(t, { zvuk: true });
  await p.getByLabel('Сущность').selectOption('media_player.max');
  await p.evaluate(() => {
    entity(
      'media_player.max',
      'Алиса',
      'yandex_station',
      {
        supported_features: 4096 | 512,
        media_position: 17,
        media_content_id: 'http://ha.test/api/zvuk/stream.mp3?demo=1',
      },
      'playing',
    );
    const original = ws;
    window.ws = (m) =>
      m.action === 'status' ? new Promise((resolve) => (window.finishStatus = resolve)) : original(m);
    panel.hass = { ...ha };
  });
  await p.getByRole('button', { name: 'Передать', exact: true }).click();
  await p.getByRole('radio', { name: 'TV' }).click();
  await p.getByRole('button', { name: 'Подтвердить' }).click();
  await p.getByLabel('Сущность').selectOption('media_player.tv');
  await p.evaluate(() => finishStatus({ revision: 'old' }));
  assert.equal(await p.getByLabel('Сущность').inputValue(), 'media_player.tv');
  assert.deepEqual(await p.evaluate(() => calls.filter((m) => m.action === 'transfer')), []);
});

test('last output survives reload, missing HA states and capability changes without switching playback', async (t) => {
  const p = await boot(t, { zvuk: true, sboom_ha: true });
  const pick = p.getByLabel('Сущность');
  await pick.selectOption('media_player.tv');
  await pick.selectOption('media_player.max');
  await p.evaluate(() => {
    sessionStorage.clear();
    panel.remove();
    window.panel = document.createElement('sberstack-panel');
    panel.hass = { ...ha, states: {} };
    panel.route = { path: '/music' };
    document.body.append(panel);
  });
  await pick.waitFor();
  await p.evaluate(() => {
    panel.hass = { ...ha };
  });
  assert.equal(await pick.inputValue(), 'media_player.max');
  assert.deepEqual(
    await pick.locator('optgroup[label="Недавние"] option').evaluateAll((nodes) => nodes.map((n) => n.value)),
    ['media_player.max', 'media_player.tv'],
  );
  await p.evaluate(() => {
    ha.states['media_player.max'].state = 'unavailable';
    panel.hass = { ...ha };
  });
  assert.equal(await pick.inputValue(), '');
  await p.evaluate(() => {
    ha.states['media_player.max'].state = 'playing';
    panel.hass = { ...ha };
  });
  assert.equal(await pick.inputValue(), 'media_player.max');
  assert.equal(await pick.locator('optgroup[label="Сейчас играет"] option').count(), 1);
  await p.evaluate(() => {
    panel.hass = { ...ha, user: { id: 'guest' } };
  });
  assert.equal(await pick.inputValue(), '');
  assert.equal(await pick.locator('optgroup[label="Недавние"]').count(), 0);
  await p.evaluate(() => {
    panel.hass = { ...ha };
  });
  assert.equal(await pick.inputValue(), 'media_player.max');
  await pick.selectOption('');
  await p.evaluate(() => {
    panel.remove();
    window.panel = document.createElement('sberstack-panel');
    panel.route = { path: '/music' };
    panel.hass = ha;
    document.body.append(panel);
  });
  assert.equal(await pick.inputValue(), '');
  assert.deepEqual(
    await p.evaluate(() => calls.filter((m) => m.action !== 'discover' && m.type !== 'zvuk/recovery')),
    [],
  );
});
test('unbound player restores only the saved output, pinned player remains independent', async (t) => {
  const p = await boot(t);
  await p.getByLabel('Сущность').selectOption('media_player.tv');
  await p.evaluate(() => {
    panel.remove();
    sessionStorage.clear();
    window.free = add('player', {});
    window.fixed = add('player', { entity: 'media_player.max' });
  });
  const pick = p.getByLabel('Куда воспроизводить');
  assert.equal(await pick.inputValue(), 'media_player.tv');
  await p.evaluate(() => {
    free.hass = { ...ha, states: {} };
  });
  assert.equal(await pick.inputValue(), '');
  await p.evaluate(() => {
    free.hass = { ...ha };
  });
  assert.equal(await pick.inputValue(), 'media_player.tv');
  assert.equal(
    await p
      .locator('sberstack-deck')
      .nth(1)
      .evaluate((d) => d.entity),
    'media_player.max',
  );
  assert.deepEqual(
    await p.evaluate(() => calls.filter((m) => m.action !== 'discover' && m.type !== 'zvuk/recovery')),
    [],
  );
});

test('return to search is scoped to the output, survives panel recreation and never starts playback', async (t) => {
  const p = await boot(t);
  const pick = p.getByLabel('Сущность');
  await pick.selectOption('media_player.max');
  const input = p.getByRole('searchbox');
  await input.fill('AC/DC');
  await input.press('Enter');
  await p.getByText('Back In Black', { exact: true }).first().click();
  const back = p.getByRole('button', { name: /Вернуться.*AC\/DC/ });
  await back.waitFor({ timeout: 2400 });
  await pick.selectOption('media_player.tv');
  assert.equal(await back.count(), 0);
  await pick.selectOption('media_player.max');
  await p.evaluate(() => {
    panel.remove();
    window.panel = document.createElement('sberstack-panel');
    panel.hass = ha;
    panel.route = { path: '/music' };
    document.body.append(panel);
  });
  await back.click();
  await p.getByText('Back In Black', { exact: true }).first().waitFor();
  assert.equal(await input.inputValue(), 'AC/DC');
  assert.equal(await p.evaluate(() => calls.filter(Array.isArray).length), 1);
});
test('external output opens real Zvuk sections without sending SBoom commands', async (t) => {
  const p = await boot(t);
  await p.evaluate(() => {
    const fallback = ws;
    window.ws = async (m) => {
      if (m.type === 'zvuk/current')
        return { track_id: '42', revision: 'r', lines: [{ start: 0, text: 'Проверочная строка' }] };
      if (m.type === 'zvuk/account' && m.action === 'status') return { connected: true, revision: 'r' };
      if (m.type === 'zvuk/account' && m.action === 'hidden')
        return { tracks: [{ id: '18', title: 'Скрытая' }] };
      if (m.action === 'library')
        return {
          connected: true,
          tracks: [{ id: '42', title: m.section === 'favorites' ? 'Мой хит' : 'Вчерашняя' }],
        };
      if (m.action === 'spoken_search') return { books: [{ id: '7', title: 'Том I' }] };
      if (m.type === 'zvuk/sleep') return { active: true, until: null };
      return fallback(m);
    };
    entity(
      'media_player.max',
      'Макс',
      'yandex_station',
      { supported_features: 517, media_content_id: 'http://ha.example/api/zvuk/stream.mp3?demo' },
      'playing',
    );
    panel.hass = { ...ha };
  });
  await p.getByLabel('Сущность').selectOption('media_player.max');
  const tab = (name) => p.getByRole('tab', { name, exact: true }).click({ timeout: 2300 });
  const visible = (text) => p.getByText(text, { exact: true }).first().waitFor({ timeout: 2300 });
  await tab('Караоке');
  await visible('Проверочная строка');
  await tab('История');
  await visible('Вчерашняя');
  await tab('Библиотека');
  await tab('Избранное');
  await visible('Мой хит');
  await tab('Чёрный список');
  await visible('Скрытая');
  await tab('Инструменты');
  await visible('Таймер сна');
  await tab('Подбор');
  await p.getByLabel('Популярность').selectOption({ label: 'Хиты' });
  await tab('Книги');
  const search = p.locator('sberstack-library input').last();
  await search.fill('Том');
  await search.press('Enter');
  await visible('Том I');
  assert.ok(await p.evaluate(() => !calls.some((c) => Array.isArray(c) || c.type?.startsWith('sboom/'))));
});

test('seeded mix restores the actual served IDs, not a new random selection', async (t) => {
  const p = await boot(t);
  await p.getByLabel('Сущность').selectOption('media_player.max');
  await p.evaluate(() => {
    const original = ws;
    window.ws = (m) => (m.action === 'radio' ? { tracks: [{ id: '42' }] } : original(m));
  });
  const search = p.getByRole('searchbox');
  await search.fill('AC/DC');
  await search.press('Enter');
  await p.getByRole('button', { name: 'Подбор по треку · Back In Black' }).click();
  await p.getByRole('button', { name: /Вернуться к списку · Подбор/ }).click();
  await p.locator('sberstack-library').getByText('Back In Black', { exact: true }).waitFor();
  assert.deepEqual(await p.evaluate(() => calls.filter((m) => m.action === 'radio')), [
    { type: 'zvuk/music', action: 'radio', kind: 'track', seed: '42' },
  ]);
  assert.equal(await p.evaluate(() => calls.filter((m) => m.action === 'start').length), 1);
});
test('a SberBoom pair starts the selected chapter even when catalogue pt says podcast', async (t) => {
  const p = await boot(t, { zvuk: true, sboom_ha: true });
  await p.getByLabel('Сущность').selectOption('media_player.pair');
  await p.evaluate(() => {
    const fallback = ws;
    ha.services.zvuk.play = {};
    window.ws = (m) => {
      if (m.action === 'spoken_search') return { books: [{ id: '50', type: 'book', title: 'Том I' }] };
      if (m.action === 'book') return {
        items: ['51', '52'].map((id, i) => ({
          id, type: 'chapter', pt: 'podcast', title: 'Глава 1', position: i + 1, duration: 300 + i,
        })),
      };
      if (m.type === 'sboom/state') return { stereo: { replace_track_id: '51' } };
      if (m.type === 'sboom/play') throw { code: 'stereo_play_unconfirmed' };
      return fallback(m);
    };
  });
  await p.getByRole('tab', { name: 'Книги' }).click();
  const input = p.locator('sberstack-library input').last();
  await input.fill('Том');
  await input.press('Enter');
  await p.getByText('Том I', { exact: true }).click();
  await p.getByText('Глава 1', { exact: true }).nth(1).click();
  await p.waitForFunction(() => calls.some(m => m.type === 'sboom/play'));
  const msg = await p.evaluate(() => calls.find(m => m.type === 'sboom/play'));
  assert.equal(msg.kind, 'chapter');
  assert.equal(msg.content_id, '52');
  assert.equal(msg.pair_id, '504644658c6af35ed0548beb');
  assert.equal(msg.replace_track_id, '51');
  await p.getByText(/Стереопара не подтвердила/).waitFor();
  await p.getByRole('button', { name: 'В автоматизацию · Глава 1' }).nth(1).click();
  const editor = p.locator('sberstack-automation');
  assert.equal(await editor.locator('#source').inputValue(), 'chapter');
  assert.match(await editor.locator('pre').innerText(), /source: "chapter"[\s\S]*content_id: "52"/);
  assert.match(await p.locator('sberstack-library button.item small').nth(1).innerText(), /№ 2 · 5:01/);
});
test('external book starts a chapter by type and returns to the book after switching tabs', async (t) => {
  const p = await boot(t);
  await p.getByLabel('Сущность').selectOption('media_player.max');
  await p.evaluate(() => {
    const fallback = ws;
    window.ws = (m) =>
      m.action === 'spoken_search'
        ? { books: [{ id: '50', type: 'book', title: 'Том I' }] }
        : m.action === 'book'
          ? { items: [{ id: '51', type: 'chapter', pt: 'podcast', title: 'Начало' }] }
          : fallback(m);
  });
  await p.getByRole('tab', { name: 'Книги' }).click();
  const input = p.locator('sberstack-library input').last();
  await input.fill('Том');
  await input.press('Enter');
  await p.getByText('Том I', { exact: true }).click();
  await p.getByText('Начало', { exact: true }).click();
  await p.getByRole('tab', { name: 'Каталог' }).click();
  await p.getByRole('button', { name: /Вернуться к списку · Том I/ }).click();
  await p.getByText('Начало', { exact: true }).waitFor();
  assert.deepEqual(await p.evaluate(() => calls.filter((m) => m.type === 'zvuk/spoken_play')), [
    {
      type: 'zvuk/spoken_play',
      player: 'media_player.max',
      kind: 'chapter',
      content_id: '51',
      source: { kind: 'book', id: '50', title: 'Том I' },
      transcode: false,
    },
  ]);
});
test('Station saves local delivery for the selected player without issuing playback', async (t) => {
  const p = await boot(t);
  await p.setViewportSize({ width: 320, height: 760 });
  await p.evaluate(() => {
    const base = window.ws;
    window.ws = async (m) => (m.type === 'zvuk/delivery' ? { mode: m.mode || 'proxy' } : base(m));
  });
  await p.getByLabel('Сущность').selectOption('media_player.max');
  await p.getByRole('tab', { name: 'Инструменты' }).click();
  const option = p.getByRole('radio', { name: 'Прямая ссылка HA' });
  await option.check({ timeout: 1800 });
  assert.equal(await option.isChecked(), true);
  assert.deepEqual(
    await p.evaluate(() => calls.filter((m) => m.type === 'zvuk/delivery' || Array.isArray(m))),
    [
      { type: 'zvuk/delivery', player: 'media_player.max' },
      { type: 'zvuk/delivery', player: 'media_player.max', mode: 'direct' },
    ],
  );
  for (const el of await p.locator('sberstack-library label:has(input[type=radio])').all()) {
    assert.ok(
      await el.evaluate((label) => {
        const box = label.querySelector('input').getBoundingClientRect();
        const caption = label.querySelector('span').getBoundingClientRect();
        return (
          box.right <= caption.left &&
          Math.abs((box.top + box.bottom - caption.top - caption.bottom) / 2) < 2 &&
          caption.right <= innerWidth
        );
      }),
    );
  }
  await p.getByLabel('Сущность').selectOption('media_player.tv');
  assert.equal(await option.count(), 0);
});

test('Алиса продолжает с выбранной строки Избранного, даже если закрыть панель', async (t) => {
  const p = await boot(t);
  await p.evaluate(() => {
    const fallback = ws;
    window.ws = async (m) => {
      if (m.action === 'library')
        return {
          connected: true,
          playback_ids: ['41', '42', '43', '44'],
          tracks: ['41', '42', '43'].map((id) => ({ id, title: 'Трек ' + id })),
        };
      if (m.type === 'zvuk/account' && m.action === 'status') return { connected: true, revision: 'r' };
      return fallback(m);
    };
  });
  await p.getByLabel('Сущность').selectOption('media_player.max');
  for (const name of ['Библиотека', 'Избранное']) await p.getByRole('tab', { name, exact: true }).click();
  await p.getByText('Трек 42', { exact: true }).first().click();
  await p.getByRole('button', { name: /Вернуться.*Избранное/ }).waitFor();
  await p.evaluate(() => panel.remove());
  const played = await p.evaluate(() =>
    calls.filter((m) => Array.isArray(m) || (m.type === 'zvuk/queue' && m.action === 'start')),
  );
  assert.equal(played.length, 1);
  assert.deepEqual(played[0], {
    type: 'zvuk/queue',
    action: 'start',
    player: 'media_player.max',
    track_ids: ['41', '42', '43', '44'],
    source: { kind: 'favorites', title: 'Избранное' },
    index: 1,
  });
});

test('Одна обложка для всех представлений, повторное открытие без загрузки, сбой CDN', async (t) => {
  const p = await boot(t);
  let requests = 0;
  await p.route('https://cdn-image.zvuk.com/**', (r) => {
    requests++;
    return r.fulfill({
      path: 'custom_components/sberstack_ui/www/brands/zvuk.png',
      contentType: 'image/png',
      headers: { 'Cache-Control': 'no-store' },
    });
  });
  await p.evaluate(async () => {
    await import(url + 'sound/item.js');
    window.cover = () => {
      const el = document.createElement('sberstack-music-item');
      el.item = {
        title: 'Рок',
        artists: ['Группа'],
        cover_url: 'https://cdn-image.zvuk.com/pic?id=5&size=100x100&type=release',
      };
      document.body.prepend(el);
      return el;
    };
    window.first = cover();
  });
  await p.waitForFunction(() => first.shadowRoot?.querySelector('img')?.naturalWidth);
  await p.evaluate(() => {
    window.saved = first.shadowRoot.querySelector('img');
    first.remove();
    window.second = cover();
  });
  await p.waitForFunction(() => second.shadowRoot?.querySelector('img')?.naturalWidth);
  assert.equal(await p.evaluate(() => second.shadowRoot.querySelector('img') === saved), true);
  assert.equal(requests, 1);
  await p.evaluate(() => {
    document.body.prepend(first);
    second.item = { title: 'Звезда', type: 'artist', cover_url: 'data:text/html,no' };
  });
  await p
    .locator('sberstack-music-item .ph')
    .getByText('З', { exact: true })
    .or(p.locator('sberstack-music-item .ph').filter({ hasText: 'З' }))
    .first()
    .waitFor();
  assert.equal(await p.evaluate(() => first.shadowRoot.querySelector('img')?.alt), '');
});
test('Действия открываются у строки, не сдвигают список и объясняют недоступную загрузку', async (t) => {
  const p = await boot(t);
  await p.evaluate(() => {
    const fallback = ws;
    window.ws = async (m) => {
      if (m.action === 'library')
        return {
          connected: true,
          tracks: [{ id: '42', title: 'Трек 42', artists: ['AC/DC'] }],
          artists: [{ id: '8', title: 'Группа' }],
          releases: [{ id: '9', title: 'Альбом' }],
        };
      if (m.action === 'status') return { connected: true, revision: 'r' };
      if (m.action === 'membership') return { favorite: true, hidden: false, export: { available: false } };
      return fallback(m);
    };
  });
  await p.getByLabel('Сущность').selectOption('media_player.max');
  for (const name of ['Библиотека', 'Избранное']) await p.getByRole('tab', { name, exact: true }).click();
  const more = p.getByRole('button', { name: 'Действия · Трек 42' });
  await more.waitFor();
  assert.equal(await p.locator('sberstack-sound-account .open sberstack-music-item').count(), 3);
  for (const width of [1440, 375]) {
    await p.setViewportSize({ width, height: 720 });
    await more.scrollIntoViewIfNeeded();
    const before = await more.boundingBox();
    await more.click();
    const menu = p.getByRole('dialog'),
      save = menu.getByRole('button', { name: 'Скачать в HA' });
    await save.waitFor();
    assert.ok(await save.isDisabled());
    const tip = menu.locator('[role=tooltip]');
    assert.equal(await tip.isVisible(), false);
    await menu.locator('.download').hover();
    await tip.waitFor();
    assert.match(await tip.innerText(), /источник/);
    const rect = await menu.boundingBox();
    assert.ok(rect.x >= 0 && rect.x + rect.width <= width && rect.y >= 0 && rect.y + rect.height <= 720);
    assert.ok(Math.abs((await more.boundingBox()).y - before.y) < 1);
    await p.keyboard.press('Escape');
    await menu.waitFor({ state: 'hidden' });
  }
});

test('Алиса: Frozen, A Girl Like You и продолжение после 48-й из 147 строк', async (t) => {
  const p = await boot(t);
  await p.evaluate(() => {
    const fallback = ws;
    window.trackList = Array.from({ length: 147 }, (_, i) => ({
      id: String(i + 1),
      title: i === 6 ? 'Frozen' : i === 7 ? 'A Girl Like You' : 'Трек ' + (i + 1),
    }));
    window.ws = async (m) => {
      if (m.action === 'playlist')
        return {
          title: '90-е | Хиты',
          id: '9',
          total: 147,
          next_offset: m.offset + 48 < 147 ? m.offset + 48 : null,
          tracks: trackList.slice(m.offset, m.offset + 48),
        };
      if (m.type === 'zvuk/current') return { track_id: String(playing), revision: 'r', index: playing - 1 };
      return fallback(m);
    };
    window.showTrack = (id) => {
      window.playing = id;
      entity(
        'media_player.max',
        'Яндекс Станция Макс',
        'yandex_station',
        {
          supported_features: 4608,
          media_duration: 367,
          media_position: id ? 12 : 0,
          ...(id
            ? {
                media_title: trackList[id - 1].title,
                media_content_id: 'http://ha.example/api/zvuk/stream.mp3?t=' + id,
              }
            : { media_duration: null }),
        },
        id ? 'playing' : 'paused',
      );
      panel.hass = { ...ha };
    };
  });
  await p.getByLabel('Сущность').selectOption('media_player.max');
  await p.getByText('Рок', { exact: true }).first().click();
  await p.getByRole('button', { name: 'Frozen', exact: true }).click();
  await p.waitForFunction(() => calls.some((c) => c.type === 'zvuk/queue' && c.action === 'start'));
  const start = await p.evaluate(() => calls.find((c) => c.type === 'zvuk/queue' && c.action === 'start'));
  assert.equal(start.index, 6);
  assert.equal(start.track_ids.length, 147);
  assert.equal(start.track_ids[48], '49');
  const current = p.locator('sberstack-explorer sberstack-sound-track-row[active]');
  await p.evaluate(() => showTrack(7));
  await current.getByText('Frozen').waitFor();
  await p.evaluate(() => showTrack(0));
  assert.equal(await current.count(), 1);
  await p.evaluate(() => showTrack(8));
  await current.getByText('A Girl Like You').waitFor();
  assert.equal(await current.count(), 1);
  await p.getByRole('button', { name: 'Трек 49', exact: true }).click();
  await p.waitForFunction(() => calls.some((c) => c.type === 'zvuk/queue' && c.index === 48));
  await p.evaluate(() => {
    showTrack(50);
    panel.remove();
    window.panel = document.createElement('sberstack-panel');
    panel.hass = ha;
    panel.route = { path: '/music' };
    document.body.append(panel);
  });
  await p.getByRole('button', { name: /Вернуться к списку · 90-е/ }).click();
  await current.getByText('Трек 50', { exact: true }).waitFor();
  assert.equal(await p.evaluate(() => calls.filter((m) => m.action === 'start').length), 2);
  await p.getByLabel('Сущность').selectOption('media_player.tv');
  assert.equal(await current.count(), 0);
});

test('Меню каталога и добавление в свой плейлист не выходят за границы телефона', async (t) => {
  const p = await boot(t);
  await p.setViewportSize({ width: 320, height: 580 });
  await p.evaluate(() => {
    const fallback = ws;
    window.ws = async (m) => {
      if (m.action === 'status') return { connected: true, revision: 'r' };
      if (m.action === 'playlists')
        return {
          playlists: [
            { id: '18', title: 'Мой длинный плейлист с музыкой для путешествий', owned: true },
            { id: '3', title: 'Чужой', owned: false },
          ],
        };
      if (m.action === 'membership') return { favorite: false, hidden: false };
      return fallback(m);
    };
  });
  await p.getByLabel('Сущность').selectOption('media_player.max');
  const search = p.getByRole('searchbox');
  await search.fill('AC/DC');
  await search.press('Enter');
  await p.getByRole('button', { name: 'Действия · Back In Black' }).click();
  const menu = p.locator('sberstack-music-menu').getByRole('dialog');
  await menu.getByRole('button', { name: 'В плейлист' }).click();
  const add = menu.getByRole('button', { name: /Добавить в Мой длинный/ });
  await add.waitFor();
  assert.equal(await menu.getByText('Чужой').count(), 0);
  const fits = () =>
    menu.evaluate((el) => el.scrollWidth <= el.clientWidth && el.getBoundingClientRect().right <= innerWidth);
  assert.ok(await fits());
  await menu.getByRole('button', { name: 'Создать плейлист' }).click();
  await menu.getByLabel('Название плейлиста').fill('Новая музыка');
  assert.ok(await fits());
  await menu.getByRole('button', { name: 'Отмена' }).click();
  await add.click();
  await menu.waitFor({ state: 'hidden' });
  assert.deepEqual(
    await p.evaluate(() => calls.filter((m) => m.action === 'add').map((m) => [m.content_id, m.track_ids])),
    [['18', ['42']]],
  );
  assert.equal(await search.inputValue(), 'AC/DC');
});

test('Возврат к воспроизводимому избранному открывает нужную страницу без перезапуска', async (t) => {
  const p = await boot(t);
  await p.evaluate(() => {
    const fallback = ws;
    window.ws = async (m) => {
      if (m.action === 'library') {
        const ids = Array.from({ length: 54 }, (_, i) => String(i + 1));
        return {
          connected: true,
          next_offset: m.offset ? null : 50,
          playback_ids: ids,
          tracks: ids.slice(m.offset || 0, (m.offset || 0) + 50).map((id) => ({ id, title: 'Музыка ' + id })),
        };
      }
      if (m.type === 'zvuk/current') return { track_id: '52', index: 51, revision: 'r' };
      if (m.action === 'status') return { connected: true, revision: 'r' };
      return fallback(m);
    };
  });
  await p.getByLabel('Сущность').selectOption('media_player.max');
  for (const name of ['Библиотека', 'Избранное']) await p.getByRole('tab', { name, exact: true }).click();
  await p.getByText('Музыка 49', { exact: true }).click();
  const back = p.getByRole('button', { name: /Вернуться к списку · Избранное/ });
  await back.waitFor();
  await p.getByRole('tab', { name: 'Каталог', exact: true }).click();
  await p.evaluate(() => {
    entity(
      'media_player.max',
      'Алиса',
      'yandex_station',
      {
        supported_features: 4608,
        media_content_id: 'http://ha.example/api/zvuk/stream.mp3?t=52',
        media_title: 'Музыка 52',
        media_duration: 350,
      },
      'playing',
    );
    panel.hass = { ...ha };
  });
  await p.waitForFunction(() => calls.some((c) => c.type === 'zvuk/current'));
  await back.click();
  await p.locator('sberstack-sound-account .open[aria-current=true]').getByText('Музыка 52').waitFor();
  assert.equal(await p.evaluate(() => calls.filter((m) => m.action === 'start').length), 1);
});

test('transfer stays discoverable on a native Alice track and explains why it cannot move', async (t) => {
  const p = await boot(t);
  await p.getByLabel('Сущность').selectOption('media_player.max');
  await p.evaluate(() => {
    entity(
      'media_player.max',
      'Алиса',
      'yandex_station',
      {
        supported_features: 516031,
        media_position: 19,
        media_content_id: '39872274',
        media_title: 'Creep',
      },
      'playing',
    );
    panel.hass = { ...ha };
  });
  const move = p.getByRole('button', { name: 'Передать', exact: true });
  await move.click({ timeout: 1800 });
  await p.getByText(/запустите трек из каталога Zvuk/i).waitFor({ timeout: 1500 });
  assert.equal(await p.getByRole('dialog').count(), 0);
  await p.evaluate(() => {
    ha.states['media_player.max'].attributes.media_content_id = '/api/zvuk/stream.mp3?demo=1';
    ha.states['media_player.max'].state = 'paused';
    panel.hass = { ...ha };
  });
  await move.click();
  await p.getByText(/возобновите воспроизведение/i).waitFor({ timeout: 1500 });
  assert.deepEqual(
    await p.evaluate(() => calls.filter((m) => Array.isArray(m) || m.type === 'zvuk/queue')),
    [],
  );
});

test('Alice keeps the transfer button, dialog and receiver through blank reports, never moves stale audio', async (t) => {
  const p = await boot(t);
  await p.getByLabel('Сущность').selectOption('media_player.max');
  await p.evaluate(() => {
    window.stationFrame = async (blank, key = 1) => {
      entity(
        'media_player.max',
        'Алиса',
        'yandex_station',
        blank
          ? { supported_features: 515981, media_position: 0 }
          : {
              supported_features: 516031,
              media_position: 17,
              media_content_id: '/api/zvuk/stream.mp3?demo=' + key,
              media_title: 'Kashmir',
              media_duration: 517,
            },
        blank ? 'paused' : 'playing',
      );
      panel.hass = { ...ha };
      await panel.updateComplete;
      await new Promise((resolve) => requestAnimationFrame(resolve));
    };
    return stationFrame(false);
  });
  const button = p.getByRole('button', { name: 'Передать', exact: true });
  const confirm = p.getByRole('button', { name: 'Подтвердить' });
  const radio = p.getByRole('radio', { name: 'TV' });
  await button.evaluate((el) => (window.transferButton = el));
  await button.click();
  await radio.check();
  const opacity = () => p.evaluate(() => getComputedStyle(transferButton).opacity);
  const original = await opacity();
  for (let i = 0; i < 2; i++) {
    await p.evaluate(() => stationFrame(true));
    assert.equal(await p.getByRole('dialog').count(), 1);
    assert.ok(await p.evaluate(() => transferButton.isConnected));
    assert.equal(await opacity(), original);
    assert.ok(await radio.isChecked());
    assert.ok(await confirm.isDisabled());
    assert.match(await p.getByRole('dialog').innerText(), /Kashmir/);
    await p.evaluate(() => stationFrame(false));
    assert.ok(await radio.isChecked());
    assert.ok(await confirm.isEnabled());
  }
  await p.evaluate(() => stationFrame(true));
  await p.evaluate(() => stationFrame(false, 2));
  assert.equal(await p.getByRole('dialog').count(), 0);
  assert.deepEqual(
    await p.evaluate(() => calls.filter((m) => m.type === 'zvuk/queue' || Array.isArray(m))),
    [],
  );
});

test('removing a favorite also removes it from the playable order, including unseen pages', async (t) => {
  const p = await boot(t);
  await p.evaluate(() => {
    const fallback = ws;
    window.ws = async (m) => {
      if (m.action === 'library')
        return {
          connected: true,
          playback_ids: ['41', '42', '43', '44'],
          tracks: ['41', '42', '43'].map((id) => ({ id, title: 'Трек ' + id })),
        };
      if (m.type === 'zvuk/account') return { connected: true, revision: 'r', success: true };
      return fallback(m);
    };
  });
  await p.getByLabel('Сущность').selectOption('media_player.max');
  for (const name of ['Библиотека', 'Избранное']) await p.getByRole('tab', { name, exact: true }).click();
  await p.getByRole('button', { name: 'Убрать из избранного · Трек 42' }).click({ timeout: 3000 });
  await p.locator('[data-track="42"]').waitFor({ state: 'detached', timeout: 2500 });
  await p.getByText('Трек 41', { exact: true }).first().click();
  await p.waitForFunction(() => calls.some((c) => c.action === 'start'), null, { timeout: 2500 });
  assert.deepEqual(await p.evaluate(() => calls.find((c) => c.action === 'start').track_ids), [
    '41',
    '43',
    '44',
  ]);
});

test('native Alice track IDs never mark a coincidental catalogue match', async (t) => {
  const p = await boot(t);
  await p.evaluate(() => {
    entity(
      'media_player.max',
      'Алиса',
      'yandex_station',
      { supported_features: 516031, media_content_id: '42', media_title: 'Другой источник' },
      'playing',
    );
    panel.hass = { ...ha };
  });
  await p.getByLabel('Сущность').selectOption('media_player.max');
  await p.getByRole('searchbox').first().fill('AC/DC', { timeout: 2000 });
  await p.locator('sberstack-sound-track-row').first().waitFor({ timeout: 2700 });
  assert.equal(await p.locator('sberstack-sound-track-row[active]').count(), 0);
});

test('the second occurrence in a personal playlist waits for its own page', async () => {
  const { isCurrent, sequenceFrom } = await import('../custom_components/sberstack_ui/www/sound/music.js');
  const order = ['10', '30', '20', '30', '40'];
  const first = [{ id: '30' }, { id: '20' }];
  const current = { id: '30', index: 3 };
  assert.equal(isCurrent(current, first[0], first, order), false);
  const rows = [...first, { id: '30' }];
  assert.deepEqual(
    rows.map((row) => isCurrent(current, row, rows, order)),
    [false, false, true],
  );
  assert.deepEqual(sequenceFrom(rows, rows[2], order), { index: 3, track_ids: order });
});

test('return from Alice to a transferred SBoom queue selects the source with no playback command', async (t) => {
  const p = await boot(t, { zvuk: true, sboom_ha: true });
  await p.evaluate(async () => {
    const { recordSource } = await import(url + 'outputs.js');
    recordSource(
      { hass: ha, entity: 'media_player.pair', dispatchEvent() {} },
      { kind: 'queue', section: 'queue', title: 'Очередь колонки' },
      'media_player.max',
    );
  });
  const pick = p.getByLabel('Сущность');
  await pick.selectOption('media_player.max');
  assert.equal(await p.getByRole('tab', { name: 'Очередь' }).count(), 0);
  await p.getByRole('button', { name: /Открыть очередь.*Стереопара/ }).click({ timeout: 1800 });
  await p.getByRole('tab', { name: 'Очередь', selected: true }).waitFor({ timeout: 1500 });
  assert.equal(await pick.inputValue(), 'media_player.pair');
  assert.deepEqual(
    await p.evaluate(() =>
      calls.filter((m) => Array.isArray(m) || ['play', 'start', 'transfer', 'select'].includes(m.action)),
    ),
    [],
  );
});

test('native transfer from a fresh browser retains the original queue on Alice', async (t) => {
  const p = await boot(t, { zvuk: true, sboom_ha: true });
  await p.evaluate(() => {
    const source = ha.states['media_player.pair'];
    source.state = 'playing';
    Object.assign(source.attributes, {
      provider: 'zvuk',
      media_content_id: '42',
      media_position: 17,
      supported_features: 4096 | 512,
    });
    const old = window.ws;
    window.ws = async (m) => {
      if (m.type === 'sboom/queue') return { queue: ['41', '42', '43'].map((track_id) => ({ track_id })) };
      return old(m);
    };
    panel.hass = { ...ha };
  });
  const pick = p.getByLabel('Сущность');
  await pick.selectOption('media_player.pair');
  await p.getByRole('button', { name: 'Передать', exact: true }).click({ timeout: 2000 });
  const dialog = p.getByRole('dialog');
  await dialog.getByRole('radio', { name: /Станция Макс/ }).check({ timeout: 2000 });
  await dialog.getByRole('button', { name: 'Подтвердить' }).click({ timeout: 2000 });
  await p.waitForFunction(() => panel.output === 'media_player.max', {}, { timeout: 2000 });
  assert.deepEqual(await p.evaluate(() => calls.find((m) => m.action === 'transfer').track_ids), [
    '42',
    '43',
  ]);
  await p.getByRole('button', { name: /Открыть очередь.*Стереопара/ }).click({ timeout: 1800 });
  assert.equal(await pick.inputValue(), 'media_player.pair');
});
