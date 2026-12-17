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

test('all sections use square controls and the top two levels span the available panel width', async (t) => {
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
    assert.equal(await el.evaluate((e) => getComputedStyle(e).borderRadius), '0px');
  }
  assert.ok((await p.locator('sberstack-stage').boundingBox()).width > 1820);
});
