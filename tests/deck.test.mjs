import test from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './card-fixture.mjs';

async function boot(t, kind = 'speaker') {
  const page = await setup(t);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.clock.install();
  await page.evaluate(async (kind) => {
    await import(url + 'deck/index.js?v=test');
    window.pair = '504644658c6af35ed0548beb';
    window.id = 'media_player.selected';
    const native = kind === 'speaker' || kind === 'pair';
    entity(
      id,
      'Гостиная',
      native ? 'sboom_ha' : 'cast',
      {
        media_content_id: '13',
        media_title: 'Space',
        media_artist: 'One',
        media_position: 17,
        media_duration: 123,
        volume_level: 0.43,
        supported_features: 1 | 2 | 4 | 8 | 32 | 32768 | 262144,
        ...(kind === 'pair' ? { pair_id: pair } : {}),
      },
      'playing',
    );
    ha.callWS = async (m) => {
      calls.push(m);
      return { success: true };
    };
    window.deck = document.createElement('sberstack-deck');
    deck.hass = ha;
    deck.modules = { sboom_ha: true, zvuk: true };
    deck.entity = kind === 'empty' ? '' : id;
    if (native) {
      deck.address = kind === 'pair' ? { pair_id: pair } : { entry_id: 'entry' };
      deck.snapshot = {
        connected: true,
        track: {
          title: 'Echo',
          artists: ['Two'],
          duration_sec: 150,
          position_sec: 30,
          track_id: '42',
          playing: true,
          has_lyrics: true,
        },
        state: { volume_percent: 66, muted: false },
        ...(kind === 'pair'
          ? {
              pair_id: pair,
              stereo: {
                control_track_id: '42',
                shared_volume: true,
                can_skip_paused: true,
              },
            }
          : {}),
      };
    }
    document.body.style.margin = '0';
    deck.style.width = 'min(100%, 520px)';
    document.body.append(deck);
  }, kind);
  return page;
}

test('empty stage keeps a neutral cover and never chooses a target', async (t) => {
  const page = await boot(t, 'empty');
  await page.getByText('Выберите плеер').waitFor();
  await page.locator('.art.empty').click();
  assert.equal(await page.locator('button, input, select').count(), 0);
  assert.deepEqual(await page.evaluate(() => calls), []);
});

for (const kind of ['pair', 'external']) {
  test(
    kind + ' keeps progress and height on idle, wakes on activity and respects keyboard focus',
    async (t) => {
      const page = await boot(t, kind);
      const controls = page.locator('sberstack-deck-controls');
      const stage = page.locator('.stage');
      const slider = page.getByRole('slider', { name: 'Позиция воспроизведения' });
      const height = (await stage.boundingBox()).height;
      const pos = Number(await slider.getAttribute('aria-valuenow'));
      await page.clock.fastForward(11000);
      await page.locator('.stage.idle').waitFor();
      assert.equal((await controls.boundingBox()).height, 0);
      assert.equal((await stage.boundingBox()).height, height);
      assert.ok(Number(await slider.getAttribute('aria-valuenow')) > pos);
      await stage.dispatchEvent('touchstart');
      assert.ok((await controls.boundingBox()).height > 0);
      await page.clock.fastForward(11000);
      await page.locator('.stage.idle').waitFor();
      await stage.dispatchEvent('pointermove');
      assert.ok((await controls.boundingBox()).height > 0);
      await page.keyboard.press('Tab');
      await page.clock.fastForward(11000);
      assert.ok((await controls.boundingBox()).height > 0);
      await slider.evaluate((el) => el.blur());
      await page.clock.fastForward(11000);
      await page.locator('.stage.idle').waitFor();
      assert.deepEqual(await page.evaluate(() => calls), []);
    },
  );
}

test('external player sends only supported HA services, even with a native module installed', async (t) => {
  const p = await boot(t, 'external');
  assert.equal(await p.getByRole('button', { name: 'Лайк' }).count(), 0);
  assert.equal(await p.getByRole('button', { name: 'Предыдущий трек' }).count(), 0);
  await p.getByRole('button', { name: 'Пауза' }).click();
  await p.getByRole('button', { name: 'Перемешать' }).click();
  await p.getByRole('button', { name: 'Повтор выключен' }).click();
  await p.getByRole('slider', { name: 'Громкость' }).fill('37');
  await p.getByRole('button', { name: 'Выключить звук' }).click();
  await p.getByRole('slider', { name: 'Позиция воспроизведения' }).press('End');
  const entity_id = 'media_player.selected';
  assert.deepEqual(await p.evaluate(() => calls), [
    ['media_player', 'media_pause', { entity_id }],
    ['media_player', 'shuffle_set', { entity_id, shuffle: true }],
    ['media_player', 'repeat_set', { entity_id, repeat: 'all' }],
    ['media_player', 'volume_set', { entity_id, volume_level: 0.37 }],
    ['media_player', 'volume_mute', { entity_id, is_volume_muted: true }],
    ['media_player', 'media_seek', { entity_id, seek_position: 123 }],
  ]);
  await p.evaluate(() => {
    ha.states[id].attributes.supported_features = 0;
    deck.hass = { ...ha };
  });
  assert.equal(await p.getByRole('button').count(), 0);
  assert.equal(await p.getByRole('slider').getAttribute('aria-disabled'), 'true');
});

test('speaker uses the resolved entry, original controls and narrow layout', async (t) => {
  const p = await boot(t);
  await p.setViewportSize({ width: 320, height: 680 });
  await p.getByRole('heading', { name: 'Echo' }).waitFor();
  await p.getByRole('button', { name: 'Пауза' }).click();
  await p.getByRole('button', { name: 'Лайк', exact: true }).click();
  await p.getByRole('button', { name: /Скорость воспроизведения/ }).click();
  await p.getByRole('button', { name: 'Найти пульт' }).click();
  await p.getByRole('slider', { name: 'Громкость' }).fill('49');
  assert.deepEqual(
    await p.evaluate(() => calls),
    [
      { action: 'pause' },
      { action: 'like' },
      { action: 'playback_speed', value: 1.25 },
      { action: 'find_remote' },
      { action: 'volume', value: 49 },
    ].map((data) => ({ type: 'sboom/command', entry_id: 'entry', ...data })),
  );
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.ok(await p.locator('.row').evaluate((n) => n.scrollWidth <= n.clientWidth));
});

test('stereo commands stay on the pair, track-bound actions stop on a stale control id', async (t) => {
  const p = await boot(t, 'pair');
  const pair_id = await p.evaluate(() => pair);
  await p.getByRole('button', { name: 'Пауза' }).click();
  await p.getByRole('button', { name: 'Следующий трек' }).click();
  await p.getByRole('button', { name: 'Лайк', exact: true }).click();
  await p.getByRole('slider', { name: 'Позиция воспроизведения' }).press('End');
  await p.getByRole('slider', { name: 'Громкость стереопары' }).fill('58');
  await p.evaluate(() => {
    deck.snapshot = { ...deck.snapshot, stereo: { ...deck.snapshot.stereo, control_track_id: '41' } };
  });
  assert.ok(await p.getByRole('button', { name: 'Лайк', exact: true }).isDisabled());
  assert.equal(
    await p.getByRole('slider', { name: 'Позиция воспроизведения' }).getAttribute('aria-disabled'),
    'true',
  );
  await p.evaluate(() => {
    deck.address = { entry_id: 'wrong' };
  });
  assert.equal(await p.getByRole('button', { name: 'Лайк', exact: true }).count(), 0);
  assert.deepEqual(
    await p.evaluate(() => calls),
    [
      { action: 'pause' },
      { action: 'next', track_id: '42' },
      { action: 'like', track_id: '42' },
      { action: 'seek', value: 150, track_id: '42' },
      { action: 'volume', value: 58 },
    ].map((data) => ({ type: 'sboom/command', pair_id, ...data })),
  );
});

test('a late palette never recolors the next cover, missing image uses a local fallback', async (t) => {
  const p = await boot(t);
  await p.route('**/cover-*.svg', (route) =>
    route.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"/>',
    }),
  );
  await p.evaluate(() => {
    window.cover = (id) => {
      deck.snapshot = {
        ...deck.snapshot,
        track: { ...deck.snapshot.track, cover_url: '/cover-' + id + '.svg', track_id: id },
      };
    };
    ha.callWS = async (m) => {
      calls.push(m);
      return m.track_id === '1' ? new Promise((r) => (window.resolve = r)) : { color: '#012DEF' };
    };
    cover('1');
  });
  await p.waitForFunction(() => window.resolve);
  await p.evaluate(() => cover('2'));
  await p.locator('.art img').waitFor();
  await p.evaluate(() => resolve({ color: '#CCCCCC' }));
  assert.equal(await p.locator('.root').evaluate((n) => n.style.getPropertyValue('--sb-glow')), '#012DEF');
  assert.deepEqual(await p.evaluate(() => calls.map((m) => [m.type, m.track_id])), [
    ['sboom/cover_color', '1'],
    ['sboom/cover_color', '2'],
  ]);
  await p.evaluate(() => cover('missing'));
  await p.locator('.art img').dispatchEvent('error');
  await p.locator('.art.empty').waitFor();
});

test('wide panel keeps a square edge-to-edge cover and the same footprint during standby', async (t) => {
  const page = await boot(t, 'empty');
  const stage = page.locator('.stage');
  await page.evaluate(() => {
    deck.setAttribute('panel', '');
    deck.style.width = '714px';
  });
  const start = await stage.boundingBox();
  assert.equal(start.width, 714);
  assert.equal(start.height, 714);
  await page.evaluate(() => {
    deck.entity = id;
  });
  assert.deepEqual(await stage.boundingBox(), start);
  await page.clock.fastForward(11000);
  assert.deepEqual(await stage.boundingBox(), start);
});

test('dragging seeks exactly once, switching to another output mid-gesture cancels it', async (t) => {
  const page = await boot(t);
  const slider = page.getByRole('slider', { name: 'Позиция воспроизведения' });
  const { x, y, width, height } = await slider.boundingBox();
  const point = (fraction) => page.mouse.move(x + width * fraction, y + height / 2);
  await point(0.1);
  await page.mouse.down();
  await point(0.7);
  assert.equal(await slider.getAttribute('aria-valuenow'), '105');
  assert.deepEqual(await page.evaluate(() => calls), []);
  await page.mouse.up();
  await point(0.1);
  await page.mouse.down();
  await point(0.5);
  await page.evaluate(() => {
    entity(
      'media_player.other',
      'Other',
      'cast',
      {
        media_content_id: '42',
        media_title: 'New track',
        media_duration: 150,
        supported_features: 2,
      },
      'playing',
    );
    deck.entity = 'media_player.other';
  });
  await page.getByText('New track').waitFor();
  await page.mouse.up();
  assert.deepEqual(await page.evaluate(() => calls), [
    { type: 'sboom/command', entry_id: 'entry', action: 'seek', value: 105 },
  ]);
});

test('pointer focus on a transport button does not prevent the next auto-hide', async (t) => {
  const page = await boot(t);
  await page.getByRole('button', { name: 'Пауза' }).click();
  await page.clock.fastForward(11000);
  await page.locator('.stage.idle').waitFor();
  assert.equal((await page.locator('sberstack-deck-controls').boundingBox()).height, 0);
  await page.locator('.stage').dispatchEvent('pointerdown');
  assert.ok((await page.locator('sberstack-deck-controls').boundingBox()).height > 0);
});

test('the shell can insert its output picker into both the empty stage and the current cover', async (t) => {
  const page = await boot(t, 'empty');
  await page.evaluate(() => {
    const picker = document.createElement('button');
    picker.slot = 'output';
    picker.textContent = 'Музыка в гостиной';
    picker.style.width = '100%';
    deck.append(picker);
    picker.addEventListener('click', () => {
      deck.entity = id;
    });
  });
  const button = page.getByRole('button', { name: 'Музыка в гостиной' });
  const before = await button.boundingBox();
  assert.ok(before.width >= (await page.locator('.stage').boundingBox()).width - 32);
  await button.click();
  await page.getByText('Space').waitFor();
  assert.deepEqual(await button.boundingBox(), before);
  assert.equal(await page.locator('.brand').isVisible(), false);
  assert.deepEqual(await page.evaluate(() => calls), []);
});

async function station(t) {
  const page = await boot(t, 'external');
  await page.route('**/cover.png', (r) =>
    r.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="50" height="50"/>',
    }),
  );
  await page.evaluate(async () => {
    window.track = {
      ...ha.states[id].attributes,
      supported_features: ha.states[id].attributes.supported_features | 16384,
      entity_picture: '/cover.png',
      media_position_updated_at: new Date().toISOString(),
    };
    window.frame = async (state = 'paused', attrs = {}, user = ha.user) => {
      entity(
        id,
        'Алиса',
        'yandex_station',
        { supported_features: track.supported_features, media_position: 0, ...attrs },
        state,
      );
      deck.hass = { ...ha, user };
      await deck.updateComplete;
    };
    await frame('playing', track);
  });
  await page.locator('.art img').waitFor();
  await page.evaluate(() => (window.art = deck.shadowRoot.querySelector('.art img')));
  return page;
}
test('Alice empty paused reports do not replace the artwork, title or clock across repeated 25s cycles', async (t) => {
  const p = await station(t);
  const position = p.getByRole('slider', { name: 'Позиция воспроизведения' });
  for (let n = 1; n <= 3; n++) {
    await p.clock.fastForward(23000);
    await p.evaluate(() => frame());
    await p.clock.fastForward(1100);
    await p.evaluate(() => frame());
    await p.clock.fastForward(900);
    assert.equal(await p.getByText('Space', { exact: true }).count(), 1);
    assert.equal(await p.evaluate(() => deck.shadowRoot.querySelector('.art img') === art), true);
    assert.ok(Number(await position.getAttribute('aria-valuenow')) >= 17 + n * 25 - 1);
    await p.evaluate(
      (n) =>
        frame('playing', {
          ...track,
          media_position: 17 + n * 25,
          media_position_updated_at: new Date().toISOString(),
        }),
      n,
    );
  }
  assert.deepEqual(await p.evaluate(() => calls), []);
});
test('Alice retains no old song on real pause, track change, user change or sustained empty state', async (t) => {
  const p = await station(t);
  await p.evaluate(() => frame('paused', { ...track, media_position: 24 }));
  await p.getByRole('button', { name: 'Воспроизвести', exact: true }).waitFor({ timeout: 1500 });
  await p.evaluate(async () => {
    await frame('playing', track);
    await frame();
    await frame('playing', {
      ...track,
      media_content_id: '14',
      media_title: 'New song',
      entity_picture: null,
    });
  });
  assert.equal(await p.getByText('New song', { exact: true }).count(), 1);
  assert.equal(await p.locator('.art img').count(), 0);
  await p.evaluate(async () => {
    await frame('playing', track);
    await frame();
    await frame('paused', {}, { id: 'guest' });
  });
  assert.equal(await p.getByText('Space', { exact: true }).count(), 0);
  await p.evaluate(async () => {
    await frame('playing', track);
    await frame();
  });
  await p.clock.fastForward(2000);
  await p.evaluate(() => frame());
  await p.clock.fastForward(1200);
  assert.equal(await p.getByText('Space', { exact: true }).count(), 0);
  assert.equal(await p.locator('.art img').count(), 0);
});

test('Zvuk reactions require the confirmed stream and profile on this external player', async (t) => {
  const page = await boot(t, 'external');
  const button = (name) => page.getByRole('button', { name, exact: true });
  await page.evaluate(() => {
    window.now = { track_id: '42', revision: 'abc' };
    ha.callWS = async (m) => {
      calls.push(m);
      if (m.type === 'zvuk/current') return now;
      if (m.action === 'membership') return { favorite: false, hidden: true };
      return { success: true };
    };
    window.listen = (suffix) => {
      ha.states[id].attributes.media_content_id = 'https://ha.example/api/zvuk/stream.mp3?demo=' + suffix;
      deck.hass = { ...ha };
    };
    listen(1);
  });
  await button('Лайк').waitFor({ timeout: 3000 });
  await button('Лайк').click();
  await button('Убрать лайк').click();
  await button('Убрать дизлайк').click();
  await button('Дизлайк').click();
  await button('Убрать дизлайк').waitFor();
  const writes = () => page.evaluate(() => calls.filter((m) => ['favorite', 'hide'].includes(m.action)));
  assert.deepEqual(
    await writes(),
    [
      ['favorite', true],
      ['favorite', false],
      ['hide', false],
      ['hide', true],
    ].map(([action, enabled]) => ({
      type: 'zvuk/account',
      revision: 'abc',
      content_id: '42',
      kind: 'track',
      action,
      enabled,
    })),
  );
  await page.evaluate(() => (window.now = {}));
  await button('Лайк').click();
  await button('Лайк').waitFor({ state: 'detached' });
  assert.equal((await writes()).length, 4);
  await page.evaluate(() => listen(2));
  await page.evaluate(() => deck.updateComplete);
  assert.equal(await button('Лайк').count(), 0);
  assert.ok(await page.evaluate(() => calls.every((m) => !JSON.stringify(m).includes('stream.mp3'))));
});
test('transferred track uses the verified catalogue cover once and drops late artwork', async (t) => {
  const p = await boot(t, 'external');
  await p.route('**/cover-*.svg', (r) =>
    r.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg"/>' }),
  );
  await p.evaluate(() => {
    window.change = (key) => {
      window.number = key;
      ha.states[id].attributes.media_content_id = 'https://ha.example/api/zvuk/stream.mp3?ticket=' + key;
      ha.entities[id].platform = 'yandex_station';
      deck.hass = { ...ha };
    };
    ha.callWS = async (m) => {
      calls.push(m);
      if (m.type === 'zvuk/current') return { track_id: number, revision: 'r' };
      if (m.type === 'zvuk/track_meta') {
        const key = m.ids[0];
        if (key === '11') await new Promise((r) => (window.finishOld = r));
        return { tracks: [{ id: key, cover_url: '/cover-' + key + '.svg' }] };
      }
      return {};
    };
    change('11');
  });
  await p.waitForFunction(() => window.finishOld, null, { timeout: 2100 });
  await p.evaluate(() => change('12'));
  const art = p.locator('.art img');
  await art.waitFor({ timeout: 2000 });
  await p.evaluate(async () => {
    finishOld();
    for (let i = 0; i < 15; i++) {
      ha.states[id].attributes.media_position++;
      deck.hass = { ...ha };
      await deck.updateComplete;
    }
  });
  assert.match(await art.getAttribute('src'), /cover-12\.svg/);
  assert.equal(await p.evaluate(() => calls.filter((m) => m.type === 'zvuk/track_meta').length), 2);
  assert.ok(await p.evaluate(() => calls.every((m) => !JSON.stringify(m).includes('ticket='))));
  await p.evaluate(() => {
    ha.states[id].attributes.media_content_id = 'other';
    deck.hass = { ...ha };
  });
  assert.equal(await art.count(), 0);
});
test('native pair missing artwork looks up the current Zvuk id', async (t) => {
  const p = await boot(t, 'pair');
  await p.route('**/cover-pair.svg', (r) =>
    r.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg"/>' }),
  );
  await p.evaluate(() => {
    ha.callWS = async (m) =>
      m.type === 'zvuk/track_meta' ? { tracks: [{ id: '42', cover_url: '/cover-pair.svg' }] } : {};
    deck.snapshot = { ...deck.snapshot, track: { ...deck.snapshot.track, provider: 'zvuk' } };
  });
  await p.locator('.art img').waitFor({ timeout: 1800 });
});

async function streamingDeck(t) {
  const page = await boot(t, 'external');
  await page.evaluate(() => {
    window.playerFrame = (media, state = 'playing') => {
      entity(
        id,
        'Алиса',
        'yandex_station',
        {
          media_title: 'Creep',
          media_duration: 369,
          media_position: 17,
          media_content_id: media,
          supported_features: 516031,
        },
        state,
      );
      deck.hass = { ...ha };
    };
    window.order = { track_ids: ['11', '70251409', '99'], index: 1, revision: 'order' };
    window.song = { track_id: '70251409', index: 1, revision: 'account' };
    window.moves = () =>
      calls.filter((m) => Array.isArray(m) || (m.type === 'zvuk/queue' && m.action !== 'status'));
    ha.callWS = async (m) => {
      calls.push(m);
      if (m.type === 'zvuk/current') return song;
      if (m.type === 'zvuk/queue' && m.action === 'status') return order;
      return {};
    };
    playerFrame('https://ha.test/api/zvuk/stream.mp3?demo=1');
  });
  const click = (name) => page.getByRole('button', { name, exact: true }).click({ timeout: 2000 });
  return { page, click };
}

test('external Zvuk skips use the verified list even when the station advertises its own controls', async (t) => {
  const { page, click } = await streamingDeck(t);
  await click('Следующий трек');
  await page.evaluate(() => playerFrame('/api/zvuk/stream.mp3?demo=2', 'paused'));
  await click('Предыдущий трек');
  assert.deepEqual(
    await page.evaluate(() => moves()),
    ['next', 'previous'].map((action) => ({
      type: 'zvuk/queue',
      player: 'media_player.selected',
      action,
      revision: 'order',
    })),
  );
  assert.equal(await page.getByRole('button', { name: /Перемешать|Повтор/ }).count(), 0);
  assert.ok(await page.evaluate(() => calls.every((m) => !JSON.stringify(m).includes('stream.mp3'))));
  await page.evaluate(() => playerFrame('39872274'));
  await click('Следующий трек');
  assert.deepEqual(await page.evaluate(() => moves().at(-1)), [
    'media_player',
    'media_next_track',
    { entity_id: 'media_player.selected' },
  ]);
});

test('missing, exhausted or mismatched lists never fall back to the station music', async (t) => {
  const { page, click } = await streamingDeck(t);
  await page.evaluate(() => {
    order.track_ids.pop();
  });
  await click('Следующий трек');
  assert.deepEqual(await page.evaluate(() => moves()), []);
  await page.evaluate(() => {
    order.personal = true;
  });
  await click('Следующий трек');
  assert.equal(await page.evaluate(() => moves().at(-1).action), 'next');
  await page.evaluate(() => {
    calls.length = 0;
    delete song.index;
  });
  await click('Предыдущий трек');
  await page.evaluate(() => {
    song.index = 1;
    song.track_id = '12';
  });
  await click('Предыдущий трек');
  await page.evaluate(() => {
    window.order = {};
  });
  await click('Следующий трек');
  assert.deepEqual(await page.evaluate(() => moves()), []);
});

test('changing source while a Zvuk skip is being verified cancels the command', async (t) => {
  const { page, click } = await streamingDeck(t);
  await page.evaluate(() => {
    window.previous = order;
    window.order = new Promise((resolve) => (window.finish = resolve));
  });
  await click('Следующий трек');
  assert.deepEqual(await page.evaluate(() => moves()), []);
  await page.evaluate(async () => {
    playerFrame('39872274');
    await deck.updateComplete;
    finish(previous);
    await order;
  });
  assert.deepEqual(await page.evaluate(() => moves()), []);
});

test('the Station clock does not step backwards during the last fractional second of Zvuk', async (t) => {
  const { page } = await streamingDeck(t);
  const position = page.locator('sberstack-deck-nowplaying .times span').first();
  const report = async (value, state) => {
    await page.evaluate(
      async ({ value, state }) => {
        Object.assign(ha.states[id].attributes, { media_position: value, media_duration: 517 });
        ha.states[id].state = state;
        deck.hass = { ...ha };
        await deck.updateComplete;
      },
      { value, state },
    );
    return position.textContent();
  };
  assert.equal(await report(517.06, 'playing'), '8:37');
  assert.equal(await report(516.469, 'playing'), '8:37');
  assert.equal(await report(516.469, 'paused'), '8:37');
  assert.equal(await report(516, 'paused'), '8:36');
  assert.equal(await report(40, 'playing'), '0:40');
});

test('a blank Station reset never enables native skip while Zvuk is preparing the next item', async (t) => {
  const { page } = await streamingDeck(t);
  await page.evaluate(async () => {
    playerFrame('/api/zvuk/stream.mp3?demo=1', 'paused');
    await deck.updateComplete;
    entity(id, 'Алиса', 'yandex_station', { supported_features: 516031, media_position: 0 }, 'paused');
    deck.hass = { ...ha };
    await deck.updateComplete;
  });
  assert.equal(
    await page.getByRole('button', { name: /Следующий трек|Предыдущий трек|Перемешать|Повтор/ }).count(),
    0,
  );
  assert.deepEqual(await page.evaluate(() => moves()), []);
});

test('Play restores a paused Station stream through Zvuk, while other sources use HA', async (t) => {
  const { page, click } = await streamingDeck(t);
  await page.evaluate(() => playerFrame('/api/zvuk/stream.mp3?demo=2', 'paused'));
  await click('Воспроизвести');
  assert.deepEqual(await page.evaluate(() => moves()), [
    { type: 'zvuk/queue', action: 'resume', player: 'media_player.selected', revision: 'order' },
  ]);
  await page.evaluate(() => {
    window.order = {};
    playerFrame('/api/zvuk/stream.mp3?demo=3', 'paused');
  });
  await click('Воспроизвести');
  assert.deepEqual(await page.evaluate(() => moves().at(-1)), {
    type: 'zvuk/queue',
    action: 'resume',
    player: 'media_player.selected',
    track_id: '70251409',
  });
  await page.evaluate(() => playerFrame('39872274', 'paused'));
  await click('Воспроизвести');
  assert.deepEqual(await page.evaluate(() => moves().at(-1)), [
    'media_player',
    'media_play',
    { entity_id: 'media_player.selected' },
  ]);
});

test('only available directions are offered for a verified external list', async (t) => {
  const { page } = await streamingDeck(t);
  await page.evaluate(() => {
    window.song = { track_id: '42', revision: 'r', index: 0, can_next: false };
    playerFrame('/api/zvuk/stream.mp3?demo=4');
  });
  const arrows = page.getByRole('button', { name: /Следующий трек|Предыдущий трек/ });
  await page.waitForFunction(() => calls.some((m) => m.action === 'membership'));
  assert.equal(await arrows.count(), 0);
  await page.evaluate(() => {
    window.song = { ...song, can_next: true };
    playerFrame('/api/zvuk/stream.mp3?demo=5');
  });
  await page.getByRole('button', { name: 'Следующий трек' }).waitFor({ timeout: 2000 });
  assert.equal(await arrows.count(), 1);
});
