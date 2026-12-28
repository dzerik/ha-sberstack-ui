import test from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './card-fixture.mjs';
async function room(t) {
  const p = await setup(t);
  await p.evaluate(async () => {
    await import(url + 'panel.js');
    document.body.style = 'margin:0;font:15px system-ui;';
    entity(
      'media_player.max',
      'Яндекс Станция Макс',
      'yandex_station',
      {
        media_title: 'Back In Black',
        media_artist: 'AC/DC',
        supported_features: 565,
        media_duration: 260,
        media_position: 99,
        volume_level: 0.4,
      },
      'playing',
    );
    ha.panels.sberstack = {
      config: { modules: { zvuk: true, sboom_ha: true, sberhome: true, sber_mqtt_bridge: true } },
    };
    ha.callWS = async (m) => {
      calls.push(m);
      if (m.action === 'discover') return { playlists: [{ id: '25', title: 'Рок', type: 'playlist' }] };
      return { tracks: [] };
    };
    const panel = (window.panel = document.createElement('sberstack-panel'));
    panel.route = { path: '/music' };
    panel.hass = ha;
    document.body.append(panel);
  });
  return p;
}
test('cover and live search share the full width without editor, admin opens editor explicitly', async (t) => {
  const p = await room(t);
  await p.setViewportSize({ width: 1400, height: 875 });
  assert.equal(await p.getByLabel('Название').count(), 0);
  await p.getByLabel('Сущность').selectOption('media_player.max');
  await p.getByText('Back In Black', { exact: true }).first().waitFor();
  const cover = p.locator('sberstack-deck'),
    search = p.getByRole('searchbox');
  await search.waitFor();
  const a = await cover.boundingBox(),
    b = await search.boundingBox();
  assert.ok(
    a.width > 490 && a.height > 400 && b.x > a.x + a.width - 1 && b.width > 300 && b.y < 220,
    JSON.stringify({ a, b }),
  );
  await p.getByRole('button', { name: 'Карточки', exact: true }).click();
  await p.getByLabel('Название').waitFor();
  await p.keyboard.press('Escape');
  assert.equal(await p.getByLabel('Название').count(), 0);
  for (const width of [320, 390, 800, 1024, 1520]) {
    await p.setViewportSize({ width, height: 820 });
    assert.ok(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1 && panel.scrollWidth <= innerWidth + 1,
      ),
      String(width),
    );
    if (width < 700) {
      assert.ok((await cover.boundingBox()).width > width - 45);
      assert.ok((await search.boundingBox()).y < 810);
    }
  }
  assert.equal(await p.evaluate(() => calls.filter(Array.isArray).length), 0);
});
test('stale subscription cannot reassign the deck or run commands after a switch', async (t) => {
  const p = await room(t);
  await p.evaluate(() => {
    entity('media_player.pair', 'Пара', 'sboom_ha', { pair_id: '504644658c6af35ed0548beb' }, 'idle');
    ha.connection = {
      connected: true,
      subscribeMessage: async (cb) => {
        window.push = cb;
        return () => (window.removed = true);
      },
    };
    const old = ha.callWS;
    ha.callWS = async (m) =>
      m.type.endsWith('/capabilities') ? { version: 1, ready: true, features: ['music'] } : old(m);
    panel.hass = { ...ha };
  });
  await p.getByLabel('Сущность').selectOption('media_player.pair');
  await p.waitForFunction(() => window.push);
  await p.getByLabel('Сущность').selectOption('media_player.max');
  await p.waitForFunction(() => window.removed);
  await p.evaluate(() => push({ pair_id: '504644658c6af35ed0548beb', track: { title: 'Forbidden' } }));
  assert.equal(await p.locator('sberstack-deck').evaluate((el) => el.snapshot?.track?.title ?? ''), '');
});

test('all sections use 3–4px corners and the top two levels span the available panel width', async (t) => {
  const p = await room(t);
  await p.setViewportSize({ width: 1920, height: 940 });
  await p.getByRole('searchbox').waitFor();
  for (const el of [
    p.getByRole('tab', { name: 'Каталог' }),
    p.getByLabel('Сущность'),
    p.getByRole('searchbox'),
    p.locator('sberstack-deck .stage'),
    p.getByRole('link', { name: 'Музыка', exact: true }),
  ]) {
    const radius = await el.evaluate((e) => getComputedStyle(e).borderRadius);
    assert.ok(['3px', '4px'].includes(radius), radius);
  }
  assert.ok((await p.locator('sberstack-stage').boundingBox()).width > 1820);
});

test('speaker registry lookup recovers after two consecutive timeouts and stops retrying after success', async (t) => {
  const p = await room(t);
  await p.clock.install();
  await p.evaluate(() => {
    entity('media_player.local', 'Локальная', 'sboom_ha', {}, 'idle');
    window.reads = 0;
    ha.connection = { connected: true, subscribeMessage: async () => () => {} };
    ha.callWS = async (m) => {
      if (m.type.endsWith('/capabilities')) return { version: 1, ready: true, features: ['music'] };
      if (m.type === 'config/entity_registry/get') {
        if (++reads < 3) throw Error('timeout');
        return { entity_id: m.entity_id, platform: 'sboom_ha', config_entry_id: 'recovered' };
      }
      if (m.type === 'sboom/devices') return { devices: [], pairs: [] };
      return {};
    };
    panel.hass = { ...ha };
  });
  await p.getByLabel('Сущность').selectOption('media_player.local');
  assert.equal(await p.evaluate(() => reads), 1);
  for (let i = 0; i < 4; i++) await p.clock.fastForward(4100);
  assert.equal(await p.evaluate(() => reads), 3);
  assert.equal(await p.locator('sberstack-deck').evaluate((d) => d.address?.entry_id), 'recovered');
});

test('two cards for a single speaker use one subscription until the last disconnects', async (t) => {
  const p = await setup(t);
  await p.evaluate(() => {
    entity('media_player.same', 'Кухня', 'sboom_ha', {}, 'idle');
    ha.callWS = async (m) => ({ entity_id: m.entity_id, platform: 'sboom_ha', config_entry_id: 'entry1' });
    ha.connection = {
      connected: true,
      subscribeMessage: async (cb) => {
        calls.push('subscribe');
        cb({ connected: true, entry_id: 'entry1', track: { title: 'Тест' } });
        return () => calls.push('unsubscribe');
      },
    };
    window.cardOne = add('player', { entity: 'media_player.same' });
    window.cardTwo = add('player', { entity: 'media_player.same' });
  });
  await p.getByText('Тест', { exact: true }).nth(1).waitFor();
  assert.deepEqual(await p.evaluate(() => calls), ['subscribe']);
  await p.evaluate(() => cardOne.remove());
  assert.deepEqual(await p.evaluate(() => calls), ['subscribe']);
  await p.evaluate(() => cardTwo.remove());
  assert.deepEqual(await p.evaluate(() => calls), ['subscribe', 'unsubscribe']);
});

test('open My Flow automation from the recommendation controls, keeping filters', async (t) => {
 const p=await room(t);
 await p.evaluate(()=>{ha.services.zvuk={play:{}};panel.hass={...ha}});
 await p.getByLabel('Сущность').selectOption('media_player.max');
 await p.getByRole('tab',{name:'Подбор'}).click();
 await p.getByLabel('Язык треков').selectOption('foreign');
 await p.getByRole('button',{name:'В автоматизацию · Мой поток'}).click();
 const preview=p.locator('sberstack-automation pre');
 await preview.waitFor();
 assert.match(await preview.innerText(),/personal[\s\S]*foreign/);
 assert.equal(await p.evaluate(()=>calls.filter(m=>m.action==='personal'||m.action==='start').length),0);
});
test('open real editor from both the catalogue menu and Instruments, leave playback unchanged', async (t) => {
 const p=await room(t);
 await p.evaluate(()=>{ha.services.zvuk={play:{}};panel.hass={...ha}});
 await p.getByLabel('Сущность').selectOption('media_player.max');
 await p.getByRole('button',{name:'Действия · Рок'}).first().click();
 await p.getByText('В автоматизацию',{exact:true}).first().click();
 const preview=p.locator('sberstack-automation pre');
 await preview.waitFor();
 assert.match(await preview.innerText(),/playlist[\s\S]*25/);
 await p.keyboard.press('Escape');
 await p.getByRole('tab',{name:'Инструменты'}).click();
 await p.getByText('В автоматизацию',{exact:true}).first().click();
 await preview.waitFor();
 assert.match(await preview.innerText(),/favorites/);
 assert.equal(await p.evaluate(()=>calls.filter(m=>m.action==='start'||m.type==='zvuk/station').length),0);
});

test('music panel and standalone lyrics card share the same renderer, clock preference and target', async (t) => {
  const page = await room(t);
  await page.evaluate(() => {
    const original = ha.callWS;
    ha.callWS = async (msg) =>
      msg.type === 'zvuk/current' && msg.lyrics
        ? {
            track_id: '42',
            lines: [
              { start: 0, text: 'Проверка панели' },
              { start: 135, text: 'Следующая строка' },
            ],
          }
        : original(msg);
    ha.states['media_player.max'].attributes.media_content_id = '/api/zvuk/stream.mp3?demo=ticket';
    panel.hass = { ...ha };
  });
  await page.getByLabel('Сущность').selectOption('media_player.max');
  await page.getByRole('tab', { name: 'Караоке' }).click();
  const surface = page.locator('sberstack-panel sberstack-karaoke');
  await surface.locator('.lyra-active').filter({ hasText: 'Проверка панели' }).waitFor();
  await page.evaluate(() => add('lyrics', { entity: 'media_player.max' }));
  const card = page.locator('sberstack-lyrics sberstack-karaoke');
  await card.getByRole('button', { name: 'Синхронизация' }).click();
  await card.getByRole('button', { name: 'Показать на 100 мс раньше' }).click();
  await surface.getByRole('button', { name: 'Синхронизация' }).click();
  await surface.getByText('+100 мс', { exact: true }).waitFor();
  assert.equal(await page.locator('sberstack-karaoke').count(), 2);
  assert.equal(await page.evaluate(() => calls.filter(Array.isArray).length), 0);
});
