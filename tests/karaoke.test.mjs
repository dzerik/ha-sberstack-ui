import test from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './card-fixture.mjs';

async function song(t) {
  const page = await setup(t);
  await page.evaluate(() => {
    document.body.style = 'font:16px system-ui;margin:0';
    window.room = 'media_player.room';
    window.other = 'media_player.other';
    for (const id of [room, other])
      entity(
        id,
        id === room ? 'Кухня' : 'Кабинет',
        'cast',
        {
          media_title: 'Дождь',
          media_artist: 'Тест',
          media_position: 5.25,
          media_duration: 40,
          media_content_id: '/api/zvuk/stream.mp3?demo=ticket',
          supported_features: 514,
        },
        'paused',
      );
    window.data = {
      track_id: '13',
      offset: 0.25,
      lines: [
        {
          text: 'Утро над рекой',
          start: 5,
          end: 7,
          agent: 'v1',
          words: [
            { text: 'Утро ', start: 5, end: 6 },
            { text: 'над ', start: 6, end: 6.5 },
            { text: 'рекой', start: 6.5, end: 7 },
          ],
        },
        { text: 'Мелодия дождя', start: 7.5, end: 10, agent: 'v2' },
        { text: 'Город просыпается', start: 20, end: 24 },
        { text: 'Свет в окне', start: 25, end: 27 },
      ],
    };
    ha.callWS = async (m) => {
      calls.push(m);
      return data;
    };
    window.card = add('lyrics', { entity: room });
    window.jump = (seconds, state = 'paused') => {
      const current = ha.states[room];
      ha.states[room] = {
        ...current,
        state,
        attributes: {
          ...current.attributes,
          media_position: seconds,
          media_position_updated_at: new Date().toISOString(),
        },
      };
      card.hass = { ...ha };
    };
  });
  return page;
}

test('reader follows the HA clock and seeks to fractional times without rebuilding lines', async (t) => {
  const page = await song(t);
  const line = page.getByRole('button', { name: 'Утро над рекой' });
  await line.waitFor();
  await page.locator('.lyra-active .lyra-s-cur').first().waitFor();
  assert.equal(await page.locator('.lyra-active .lyra-s-cur').first().textContent(), 'Утро');
  const fill = () =>
    page
      .locator('.lyra-active .lyra-s-cur')
      .first()
      .evaluate((e) => e.style.getPropertyValue('--fill'));
  const paused = await fill();
  assert.ok(parseFloat(paused) > 0 && parseFloat(paused) < 100);
  await page.waitForTimeout(140);
  assert.equal(await fill(), paused);
  const node = await line.elementHandle();
  await page.evaluate(() => jump(5.25, 'playing'));
  await page.waitForFunction(
    (old) =>
      old.style.getPropertyValue('--fill') !== '' && parseFloat(old.style.getPropertyValue('--fill')) > 70,
    await page.locator('.lyra-s-cur').first().elementHandle(),
  );
  await page.evaluate(() => jump(8));
  await page.locator('.lyra-active').filter({ hasText: 'Мелодия' }).waitFor();
  assert.ok(await node.evaluate((e) => e.isConnected));
  await page.getByRole('button', { name: 'Мелодия дождя' }).press('Enter');
  assert.deepEqual(await page.evaluate(() => calls.at(-1)), [
    'media_player',
    'media_seek',
    { entity_id: 'media_player.room', seek_position: 7.25 },
  ]);
  assert.equal(await page.evaluate(() => calls.length), 2);
});

test('two fixed slots alternate, count down only long breaks and support explicit duet voices', async (t) => {
  const page = await song(t);
  await page.getByRole('button', { name: 'Караоке', exact: true }).click();
  const lines = page.locator('.sing-line');
  await lines.nth(1).waitFor();
  assert.deepEqual(await lines.allTextContents().then((x) => x.map((s) => s.trim())), [
    'Утро над рекой',
    'Мелодия дождя',
  ]);
  const top = await lines.nth(1).evaluate((e) => e.getBoundingClientRect().top);
  assert.equal(await lines.first().getAttribute('data-side'), 'left');
  assert.equal(await lines.nth(1).getAttribute('data-side'), 'right');
  await page.evaluate(() => jump(8));
  await page.locator('.sing-line.current').filter({ hasText: 'Мелодия' }).waitFor();
  assert.equal(await lines.nth(1).evaluate((e) => e.getBoundingClientRect().top), top);
  await page.evaluate(() => jump(13));
  await page.getByText('Проигрыш', { exact: true }).waitFor();
  await page.getByText('Город просыпается').waitFor();
  await page.evaluate(() => jump(17.25));
  await page.getByText('3', { exact: true }).waitFor();
  await page.evaluate(() => jump(20.3));
  await page.locator('.sing-line.current').filter({ hasText: 'Город' }).waitFor();
  await page.evaluate(() => jump(5.4));
  await page.locator('.sing-line.current').filter({ hasText: 'Утро' }).waitFor();
  assert.equal(await page.evaluate(() => calls.length), 1);
});

test('local offset follows the user and output across two cards, without fetching lyrics again', async (t) => {
  const page = await song(t);
  await page.evaluate(() => {
    window.second = add('lyrics', { entity: other });
  });
  const first = page.locator('sberstack-lyrics').first(),
    second = page.locator('sberstack-lyrics').last();
  await first.getByRole('button', { name: 'Синхронизация' }).click();
  await first.getByRole('button', { name: 'Показать на 100 мс раньше' }).click();
  await first.getByText('+100 мс', { exact: true }).waitFor();
  await first.getByRole('button', { name: 'Мелодия дождя' }).click();
  assert.deepEqual(await page.evaluate(() => calls.at(-1)), [
    'media_player',
    'media_seek',
    { entity_id: 'media_player.room', seek_position: 7.15 },
  ]);
  await second.getByRole('button', { name: 'Синхронизация' }).click();
  await second.getByText('0 мс', { exact: true }).waitFor();
  assert.equal(await page.evaluate(() => calls.length), 3);
  await page.evaluate(() => {
    card.remove();
    window.third = add('lyrics', { entity: room });
  });
  await second.getByRole('button', { name: 'Синхронизация' }).click();
  await second.getByText('+100 мс', { exact: true }).waitFor();
  await page.evaluate(() => {
    third.hass = { ...ha, user: { id: 'another' } };
  });
  await second.getByText('0 мс', { exact: true }).waitFor();
});

test('full screen uses the selected output and exits without commands even without the fullscreen API', async (t) => {
  const page = await song(t);
  await page.setViewportSize({ width: 320, height: 580 });
  await page.evaluate(() => {
    HTMLElement.prototype.requestFullscreen = undefined;
  });
  await page.getByRole('button', { name: 'На весь экран' }).click();
  const screen = page.getByRole('dialog');
  await screen.getByText('Мелодия дождя').waitFor();
  assert.ok((await screen.boundingBox()).width >= 319);
  assert.equal(await screen.evaluate((e) => e.scrollWidth <= e.clientWidth), true);
  await page.keyboard.press('Escape');
  await screen.waitFor({ state: 'hidden' });
  await page.locator('.lyra-active').waitFor();
  assert.equal(await page.evaluate(() => calls.some((c) => Array.isArray(c))), false);
});

test('plain lyrics stay readable and never trigger seeking or manufactured timing', async (t) => {
  const page = await song(t);
  await page.evaluate(() => {
    data = { track_id: '24', lines: [{ text: 'Только слова' }, { text: 'Без меток' }] };
    ha.states[room].attributes.media_content_id = '/api/zvuk/stream.mp3?demo=other';
    jump(0);
  });
  await page.getByText('Только слова').waitFor();
  assert.equal(await page.getByRole('button', { name: 'Караоке', exact: true }).isEnabled(), false);
  await page.getByText('Без меток').click();
  assert.equal(await page.evaluate(() => calls.some((c) => Array.isArray(c))), false);
});

test('long lines fit a 320px card and controls never allow seeking on unsupported devices', async (t) => {
  const page = await song(t);
  await page.setViewportSize({ width: 320, height: 480 });
  await page.evaluate(() => {
    data = {
      track_id: '23',
      lines: [
        {
          text: 'Где-то далеко за домами на другой стороне нашего большого города уже зажигаются первые вечерние фонари',
          start: 2,
        },
        {
          text: 'И на другом конце этой длинной дороги ждёт и встречает рассвет просыпающийся город',
          start: 12,
        },
      ],
    };
    Object.assign(ha.states[room].attributes, {
      supported_features: 512,
      media_content_id: '/api/zvuk/stream.mp3?demo=other',
    });
    jump(5);
  });
  await page
    .getByText(/^Где-то/)
    .first()
    .waitFor();
  await page.getByRole('button', { name: 'Караоке', exact: true }).click();
  await page.locator('.sing-line.current').waitFor();
  const fits = () =>
    page
      .locator('.sing-line')
      .evaluateAll(
        (lines) =>
          lines.length === 2 &&
          lines.every(
            (l) =>
              l.disabled &&
              l.firstElementChild.offsetHeight <= l.parentElement.clientHeight + 1 &&
              l.scrollWidth <= l.clientWidth + 1,
          ),
      );
  assert.equal(await fits(), true);
  await page.setViewportSize({ width: 700, height: 350 });
  await page.getByRole('button', { name: 'На весь экран' }).click();
  await page.getByRole('dialog').waitFor();
  await page.waitForFunction(() => !!document.fullscreenElement);
  assert.equal(await fits(), true);
  await page.getByRole('button', { name: 'Выйти из полноэкранного режима' }).click();
  await page.waitForFunction(() => !document.fullscreenElement);
  assert.equal(await page.evaluate(() => calls.filter(Array.isArray).length), 0);
});

test('manual scrolling suspends auto-follow on pause and the return button recenters the lyrics', async (t) => {
  const page = await song(t);
  await page.evaluate(() => {
    data = {
      track_id: '24',
      lines: Array.from({ length: 22 }, (_, i) => ({ start: i, text: 'Строка ' + i })),
    };
    ha.states[room].attributes.media_content_id = '/api/zvuk/stream.mp3?demo=other';
    jump(5);
  });
  const reader = page.locator('.reader');
  await reader.hover();
  await page.mouse.wheel(0, 320);
  const back = page.getByRole('button', { name: 'К текущей строке' });
  await back.waitFor();
  await back.click();
  await back.waitFor({ state: 'hidden' });
  assert.equal(await page.evaluate(() => calls.filter(Array.isArray).length), 0);
});

test('paused cards can be moved without losing the displayed time or duplicating the clock', async (t) => {
  const page = await song(t);
  await page.locator('.lyra-active').first().waitFor();
  await page.evaluate(() => {
    card.remove();
    document.body.append(card);
  });
  await page.locator('.lyra-active').first().waitFor();
  assert.equal(await page.locator('.lyra-root').count(), 1);
  assert.deepEqual(await page.evaluate(() => [window.Lyra, document.querySelector('#lyra-css')]), [
    undefined,
    null,
  ]);
});

test('word progress and playback time are independent for two cards, including after seek', async (t) => {
  const page = await song(t);
  await page.evaluate(() => {
    ha.states[other].attributes.media_position = 6.5;
    add('lyrics', { entity: other });
  });
  const a = page.locator('sberstack-lyrics').first();
  const b = page.locator('sberstack-lyrics').last();
  for (const card of [a, b]) await card.getByRole('button', { name: 'Караоке', exact: true }).click();
  const progress = (card) =>
    card
      .locator('.current .segment')
      .evaluateAll((words) => words.map((w) => parseFloat(w.style.getPropertyValue('--swept'))));
  assert.deepEqual(await progress(a), [50, 0, 0]);
  assert.deepEqual(await progress(b), [100, 100, 50]);
  await page.evaluate(() => jump(8));
  await a.locator('.sing-line.current').filter({ hasText: 'Мелодия' }).waitFor();
  await page.evaluate(() => jump(5.85));
  await a.locator('.sing-line.current').filter({ hasText: 'Утро' }).waitFor();
  assert.deepEqual(await progress(a), [100, 20, 0]);
  assert.deepEqual(await progress(b), [100, 100, 50]);
});

test('screen refreshes its artwork on the next song and discards late results', async (t) => {
  const page = await song(t);
  await page.evaluate(() => {
    const original = ha.callWS;
    ha.callWS = async (m) => {
      if (m.type === 'zvuk/track_meta') {
        if (m.ids[0] === '13') return new Promise((resolve) => (window.finish = resolve));
        return { tracks: [{ id: '24', cover_url: url + 'brands/zvuk.png' }] };
      }
      return original(m);
    };
  });
  await page.getByRole('button', { name: 'На весь экран' }).click();
  await page.waitForFunction(() => window.finish);
  await page.evaluate(() => {
    data = { track_id: '24', lines: [{ text: 'Новый куплет', start: 1 }] };
    ha.states[room].attributes.media_content_id = '/api/zvuk/stream.mp3?demo=replaced';
    jump(1.2);
  });
  await page.getByRole('dialog').getByText('Новый куплет').waitFor();
  await page.locator('.wash').waitFor();
  await page.evaluate(() => finish({ tracks: [{ id: '13', cover_url: url + 'brands/sboom_ha.png' }] }));
  assert.match(await page.locator('.wash').getAttribute('src'), /zvuk\.png$/);
  assert.equal(await page.evaluate(() => calls.filter(Array.isArray).length), 0);
});
