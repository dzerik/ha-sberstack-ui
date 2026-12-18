import test from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './card-fixture.mjs';

async function boot(t, modules = { zvuk: true }) {
  const page = await setup(t);
  await page.route('https://covers.test/*', (route) =>
    route.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="teal"/></svg>',
    }),
  );
  await page.evaluate(async (modules) => {
    await import(url + 'sound/explorer.js?v=test');
    entity('media_player.tv', 'ТВ', 'cast', { supported_features: 512 }, 'idle');
    entity('media_player.cast', 'Гостиная', 'cast', { supported_features: 512 }, 'idle');
    entity('media_player.pair', 'Пара', 'sboom_ha', { pair_id: '504644658c6af35ed0548beb' }, 'playing');
    const cover_url = 'https://covers.test/art';
    const artist = { id: '1', title: 'Кино', cover_url };
    const album = { id: '2', title: 'Группа крови', cover_url, subtitle: 'Кино · Альбом' };
    const track = {
      id: '3',
      title: 'Война',
      artists: ['Кино'],
      release_id: '2',
      duration: 245,
      has_flac: true,
    };
    const playlist = { id: '4', title: 'Русский рок', cover_url, subtitle: 'Плейлист · 2 трека' };
    window.ws = async (m) => {
      if (m.action === 'discover') return { playlists: [playlist] };
      if (m.action === 'resolve') return { ...track, type: 'track' };
      if (m.type.endsWith('/search'))
        return {
          artists: [artist],
          releases: [album],
          tracks: [track],
          playlists: [playlist],
        };
      if (m.type.endsWith('/artist'))
        return {
          ...artist,
          tracks: [track],
          genres: ['Рок'],
          releases: [album],
          cursor: 'next',
          related_artists: [{ id: '5', title: 'Алиса' }],
        };
      if (m.type.endsWith('/release')) return { ...album, artists: [artist], year: '1988', tracks: [track] };
      if (m.action === 'discography') return { releases: [{ id: '6', title: 'Ночь' }], cursor: null };
      if (m.action === 'playlist')
        return {
          ...playlist,
          total: 2,
          next_offset: m.offset ? null : 1,
          tracks: m.offset ? [{ title: 'Пачка сигарет', id: '7' }] : [track],
        };
      if (m.type === 'zvuk/account') return { connected: false };
      if (m.action === 'status') return { revision: 'abc' };
      return { success: true };
    };
    ha.callWS = (m) => {
      calls.push(m);
      return ws(m);
    };
    window.explorer = document.createElement('sberstack-explorer');
    explorer.modules = modules;
    explorer.hass = ha;
    explorer.style.maxWidth = '630px';
    window.notices = [];
    document.body.addEventListener('toast', (event) => notices.push(event.detail));
    document.body.append(explorer);
  }, modules);
  return page;
}

test('live search opens full pages without a player, back restores the query and hydrated views', async (t) => {
  const p = await boot(t);
  await p.setViewportSize({ width: 320, height: 740 });
  const field = p.getByRole('searchbox');
  const back = p.getByRole('button', { name: 'Назад' });
  await p.getByText('Русский рок').waitFor();
  await p.evaluate(() => (explorer.hass = { ...ha }));
  await field.fill('К');
  await field.fill('Ки');
  await field.fill('Кино');
  await p.getByRole('heading', { name: 'Треки' }).waitFor();
  for (const name of ['Исполнители', 'Альбомы', 'Плейлисты'])
    assert.equal(await p.getByRole('heading', { name }).count(), 1);
  assert.deepEqual(await p.evaluate(() => calls), [
    { type: 'zvuk/music', action: 'discover' },
    { type: 'zvuk/search', query: 'Кино', limit: 8 },
  ]);
  assert.equal(await p.locator('img.round').count(), 1);
  assert.equal(await p.locator('img.square').count(), 2);
  assert.equal(await p.getByRole('button', { name: 'Война — Кино' }).isDisabled(), true);
  await p.locator('img.round').click();
  await p.getByText('Популярное').waitFor();
  await p.getByText('Похожие исполнители').waitFor();
  assert.equal(await field.inputValue(), '');
  await p.getByText('Ещё альбомы').click();
  await p.getByText('Ночь').waitFor();
  await p.locator('img.square').click();
  await p.getByRole('heading', { name: 'Группа крови' }).waitFor();
  await p.getByText('4:05').waitFor();
  await p.locator('.entity-sub').getByRole('button', { name: 'Кино' }).click();
  await p.getByText('Дискография').waitFor();
  await back.click();
  await p.getByText('1988', { exact: false }).waitFor();
  await back.click();
  await p.getByText('Ночь').waitFor();
  await back.click();
  assert.equal(await field.inputValue(), 'Кино');
  await p.locator('sberstack-sound-track-row').getByText('Кино', { exact: true }).click();
  await p.getByText('Дискография').waitFor();
  await back.click();
  await p.getByRole('button', { name: 'К альбому · Война' }).click();
  await p.getByRole('heading', { name: 'Группа крови' }).waitFor();
  await back.click();
  await p.getByRole('button', { name: 'Очистить поиск' }).click();
  await p.getByText('Подборки Zvuk').waitFor();
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.deepEqual(await p.evaluate(() => calls.filter((c) => c.action === 'discography')), [
    { type: 'zvuk/music', action: 'discography', content_id: '1', cursor: 'next' },
  ]);
  assert.equal(
    await p.evaluate(() => calls.some((c) => Array.isArray(c) || c.type.startsWith('sboom/'))),
    false,
  );
});

test('playlist pagination, track action menu, no external queue controls and explicit playback preserve the chosen output', async (t) => {
  const p = await boot(t);
  await p.getByText('Русский рок').click();
  await p.getByText('Ещё треки').click();
  await p.getByText('Пачка сигарет').waitFor();
  await p.evaluate(() => {
    explorer.entity = 'media_player.tv';
    explorer.transcode = true;
  });
  await p.getByRole('button', { name: 'Действия · Война' }).click();
  await p.getByRole('dialog').waitFor();
  assert.equal(await p.getByText('В очередь', { exact: true }).count(), 0);
  assert.equal(await p.getByRole('button', { name: /В очередь/ }).count(), 0);
  await p.getByRole('dialog').getByRole('button', { name: 'Закрыть' }).click();
  await p.getByRole('button', { name: 'Слушать плейлист' }).click();
  await p.getByRole('button', { name: 'Война — Кино' }).press('Enter');
  await p.waitForFunction(
    () => calls.filter((c) => c.type === 'zvuk/queue' && c.action === 'start').length === 2,
  );
  assert.deepEqual(await p.evaluate(() => calls.filter((c) => c.type === 'zvuk/queue' || Array.isArray(c))), [
    {
      type: 'zvuk/queue',
      action: 'start',
      player: 'media_player.tv',
      track_ids: ['3', '7'],
      source: { kind: 'playlist', id: '4', title: 'Русский рок' },
      transcode: true,
    },
    {
      type: 'zvuk/queue',
      action: 'start',
      player: 'media_player.tv',
      track_ids: ['3', '7'],
      source: { kind: 'playlist', id: '4', title: 'Русский рок' },
      index: 0,
      transcode: true,
    },
  ]);
});

test('native-only catalogue addresses one stereo pair, including URL and ID, and skips unavailable Zvuk APIs', async (t) => {
  const p = await boot(t, { sboom_ha: true });
  const pair_id = '504644658c6af35ed0548beb';
  await p.evaluate((pair_id) => {
    explorer.entity = 'media_player.pair';
    explorer.address = { pair_id };
    explorer.snapshot = { connected: true, track: { track_id: '3' } };
  }, pair_id);
  const field = p.getByRole('searchbox');
  await field.fill('Ки');
  await p.getByRole('button', { name: 'Война — Кино' }).click();
  await p.getByRole('button', { name: 'В очередь · Война' }).click();
  await p.locator('img.round').click();
  await p.locator('img.square').click();
  await p.getByRole('button', { name: 'Слушать альбом' }).click();
  await p.locator('sberstack-sound-track-row[active]').waitFor();
  await field.fill('https://zvuk.com/track/4');
  await field.press('Enter');
  await field.fill('552');
  await field.press('Enter');
  await p.waitForFunction(() => calls.filter((m) => m.type === 'sboom/play').length === 4);
  assert.deepEqual(await p.evaluate(() => calls), [
    { type: 'sboom/search', query: 'Ки', quick: true, limit: 8 },
    { type: 'sboom/play', pair_id, kind: 'track', content_id: '3' },
    { type: 'sboom/radio', pair_id, action: 'status' },
    { type: 'sboom/radio', pair_id, action: 'enqueue', revision: 'abc', content_id: '3', position: 'end' },
    { type: 'sboom/artist', content_id: '1' },
    { type: 'sboom/release', content_id: '2' },
    { type: 'sboom/play', pair_id, kind: 'release', content_id: '2' },
    { type: 'sboom/play', pair_id, url: 'https://zvuk.com/track/4' },
    { type: 'sboom/play', pair_id, kind: 'track', content_id: '552' },
  ]);
});

test('pending search, link and queue requests cannot replace a newer result or act after a player switch', async (t) => {
  const p = await boot(t, { sboom_ha: true, zvuk: true });
  await p.getByText('Русский рок').waitFor();
  await p.evaluate(() => {
    explorer.entity = 'media_player.pair';
    explorer.address = { pair_id: '504644658c6af35ed0548beb' };
    const original = ws;
    window.ws = async (m) => {
      if (m.query === 'rock') return new Promise((resolve) => (window.finishSearch = resolve));
      if (m.action === 'resolve') return new Promise((resolve) => (window.finishLink = resolve));
      if (m.action === 'status') return new Promise((resolve) => (window.finishQueue = resolve));
      return original(m);
    };
  });
  const field = p.getByRole('searchbox');
  await field.fill('rock');
  await p.waitForFunction(() => window.finishSearch);
  await field.fill('Кино');
  await p.getByRole('button', { name: 'В очередь · Война' }).click();
  await p.waitForFunction(() => window.finishQueue);
  await p.evaluate(() => {
    explorer.entity = 'media_player.cast';
    finishSearch({ tracks: [{ id: '91', title: 'Устаревший ответ' }] });
    finishQueue({ revision: 'old' });
  });
  await p.getByRole('button', { name: 'Война — Кино' }).waitFor();
  assert.equal(await p.getByText('Устаревший ответ').count(), 0);
  await field.fill('https://zvuk.com/track/42');
  await field.press('Enter');
  await p.waitForFunction(() => window.finishLink);
  await p.evaluate(() => {
    explorer.entity = 'media_player.pair';
    explorer.address = { pair_id: '504644658c6af35ed0548beb' };
    explorer.transcode = true;
    finishLink({ id: '42', type: 'track', title: 'Песня' });
  });
  await p.getByText('Песня', { exact: true }).waitFor();
  assert.equal(await p.evaluate(() => calls.some((c) => Array.isArray(c) || c.action === 'enqueue')), false);
  await field.press('Enter');
  await p.waitForFunction(() => calls.some(Array.isArray));
  assert.deepEqual(await p.evaluate(() => calls.filter(Array.isArray)), [
    ['zvuk', 'play_track', { player: 'media_player.pair', track_id: '42' }],
  ]);
  assert.equal(await p.evaluate(() => calls.filter((m) => m.action === 'resolve').length), 1);
  await p.evaluate(() => (explorer.hass = { ...ha, user: { id: 'other' } }));
  assert.equal(await field.inputValue(), '');
  await p.getByText('Русский рок').waitFor();
});

test('unavailable artwork keeps artist initials and music icons on navigable cards, tracks and detail pages', async (t) => {
  const p = await boot(t);
  await p.getByText('Русский рок').waitFor();
  await p.route('https://covers.test/bad', (route) => route.abort());
  await p.evaluate(() => {
    const cover_url = 'https://covers.test/bad';
    const artist = { id: '1', title: 'Кино', cover_url };
    const track = { id: '2', title: 'Война', cover_url };
    window.ws = async (m) =>
      m.type.endsWith('/artist')
        ? { ...artist, tracks: [track] }
        : { artists: [artist], releases: [{ id: '3', title: 'Ночь', cover_url }], tracks: [track] };
  });
  await p.getByRole('searchbox').fill('Кино');
  await p.locator('.cover.round.ph').waitFor();
  assert.equal(await p.locator('.cover.round.ph').textContent(), 'К');
  await p.locator('.cover.square.ph svg').waitFor();
  await p.locator('sberstack-sound-track-row .ph svg').waitFor();
  assert.equal(await p.locator('img').count(), 0);
  await p.locator('.cover.round.ph').click();
  await p.locator('.entity-art.round.ph').waitFor();
  assert.equal(await p.locator('.entity-art.round.ph').textContent(), 'К');
  assert.equal(await p.locator('img.entity-art').count(), 0);
});

test('native track actions use the selected speaker and close on user change', async (t) => {
  const p = await boot(t, { sboom_ha: true });
  await p.evaluate(() => {
    entity('media_player.speaker', 'Колонка', 'sboom_ha', {}, 'playing');
    explorer.entity = 'media_player.speaker';
    explorer.address = { entry_id: 'one' };
    explorer.tools = { favorites: [], device_id: 'device', connected: true };
    explorer.targets = [{ entry_id: 'one', label: 'Колонка' }];
    explorer.saveTools = async (patch) => calls.push(patch);
  });
  const field = p.getByRole('searchbox');
  await field.fill('Кино');
  await field.press('Enter');
  await p.getByRole('button', { name: 'Действия · Война' }).click();
  const dialog = p.getByRole('dialog');
  await dialog.getByRole('button', { name: 'В избранное' }).click();
  assert.deepEqual(await p.evaluate(() => calls.at(-1)), {
    favorite: { id: '3', kind: 'track', title: 'Война', subtitle: 'Кино', pinned: false },
  });
  await p.evaluate(() => (explorer.hass = { ...ha, user: { id: 'new' } }));
  await dialog.waitFor({ state: 'detached' });
  assert.equal(await field.inputValue(), '');
});
