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
test('queue, history, speaker and karaoke belong only to SBoom. Changing output invalidates the list', async (t) => {
  const p = await boot(t, { zvuk: true, sboom_ha: true });
  const pick = p.getByLabel('Сущность'),
    tab = (name) => p.getByRole('tab', { name, exact: true });
  await p.setViewportSize({ width: 320, height: 780 });
  await pick.waitFor();
  for (const target of ['', 'media_player.max', 'media_player.tv']) {
    await pick.selectOption(target);
    for (const name of ['Очередь', 'Караоке', 'История', 'Колонка', 'Инструменты', 'Книги'])
      assert.equal(await tab(name).count(), 0, name);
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

test('device list and compact player follow the chosen output, navigation sends no commands', async (t) => {
  const p = await boot(t, { sboom_ha: true, zvuk: true });
  await p.getByLabel('Сущность').selectOption('media_player.max');
  const navigate = (path) =>
    p.evaluate((path) => {
      panel.route = { path };
    }, path);
  await navigate('/devices');
  await p.getByRole('heading', { name: 'Устройства', exact: true }).waitFor();
  await p.locator('details.mini summary').click();
  await p.locator('sberstack-player sberstack-deck').waitFor();
  await p.getByRole('button', { name: 'TV', exact: true }).click();
  await navigate('/music');
  assert.equal(await p.getByLabel('Сущность').inputValue(), 'media_player.tv');
  assert.deepEqual(await p.evaluate(() => calls.filter((c) => c.action !== 'discover')), []);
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
  assert.deepEqual(await p.evaluate(() => calls.filter((x) => x.action !== 'discover').map((x) => x.type)), [
    'zvuk/music',
  ]);
});
