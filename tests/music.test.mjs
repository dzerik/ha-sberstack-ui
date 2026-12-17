import test from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './card-fixture.mjs';

async function music(t) {
  const p = await setup(t);
  await p.evaluate(() => {
    window.speaker = 'media_player.bedroom';
    const attrs = {
      media_content_id: '42',
      media_title: 'Back In Black',
      media_artist: 'AC/DC',
      media_duration: 260,
      media_position: 17,
      volume_level: 0.4,
      supported_features: 55,
    };
    entity(speaker, 'Спальня', 'sboom_ha', attrs, 'playing', { device_id: 'd1' });
    entity('media_player.pair', 'Гостиная', 'sboom_ha', { ...attrs, pair_id: 'stereo' }, 'playing');
    ha.callWS = async (m) => {
      calls.push(m);
      if (m.type === 'config/entity_registry/get')
        return { ...ha.entities[m.entity_id], config_entry_id: 'entry1' };
      if (m.type === 'sboom/search')
        return { tracks: [{ id: '33956259', title: 'Thunderstruck', subtitle: 'AC/DC' }] };
    };
  });
  return p;
}

test('two cards, one pause. No controls when selected player disappears', async (t) => {
  const p = await music(t);
  await p.evaluate(() => {
    add('player', { entity: 'media_player.pair' });
    window.target = add('player', { entity: speaker });
  });
  const buttons = p.getByRole('button', { name: 'Пауза' });
  await buttons.nth(1).click();
  assert.deepEqual(await p.evaluate(() => calls), [
    ['media_player', 'media_pause', { entity_id: 'media_player.bedroom' }],
  ]);
  await p.evaluate(() => {
    delete ha.states[speaker];
    target.hass = { ...ha };
  });
  assert.equal(await buttons.count(), 1);
  assert.equal(await p.getByText('media_player.bedroom', { exact: false }).count(), 1);
});
test('karaoke rejects late replies and tracks words and offset', async (t) => {
  const p = await music(t);
  await p.evaluate(() => {
    const base = ha.callWS;
    ha.callWS = async (m) =>
      m.type !== 'sboom/lyrics'
        ? base(m)
        : m.track_id === '42'
          ? new Promise((r) => (window.finish = r))
          : {
              track_id: '43',
              offset: 1,
              lines: [{ start: 18, text: 'Эхо', words: [{ start: 18, end: 20, text: 'Эхо' }] }],
            };
    window.ly = add('lyrics', { entity: speaker });
  });
  await p.waitForFunction(() => window.finish);
  await p.evaluate(() => {
    ha.states[speaker].attributes.media_content_id = '43';
    ly.hass = { ...ha };
  });
  await p.getByText('Эхо').waitFor();
  await p.evaluate(() => finish({ track_id: '42', lines: [{ text: 'Previous song text' }] }));
  assert.equal(await p.getByText('Previous song text').count(), 0);
  await p.getByText('Эхо').click();
  assert.deepEqual(await p.evaluate(() => calls.at(-1)), [
    'media_player',
    'media_seek',
    { entity_id: 'media_player.bedroom', seek_position: 17 },
  ]);
});
test('search and direct play use one explicit target, even on a failed call', async (t) => {
  const p = await music(t);
  await p.evaluate(() => add('music', { entity: 'media_player.pair' }));
  const input = p.getByRole('searchbox');
  await input.fill('AC/DC');
  await input.press('Enter');
  await p.getByText('Thunderstruck').click();
  assert.deepEqual(await p.evaluate(() => calls), [
    { type: 'sboom/search', query: 'AC/DC', limit: 8 },
    { type: 'sboom/play', pair_id: 'stereo', kind: 'track', content_id: '33956259' },
  ]);
  await p.evaluate(() => {
    ha.services.zvuk = { play_track: {} };
    ha.callService = async (...args) => {
      calls.push(args);
      throw Error('do not expose');
    };
  });
  await input.fill('42');
  await input.press('Enter');
  await p.getByRole('alert').waitFor();
  assert.deepEqual(await p.evaluate(() => calls.slice(2)), [
    ['zvuk', 'play_track', { player: 'media_player.pair', track_id: '42' }],
  ]);
  assert.equal(await p.getByText('do not expose').count(), 0);
});
test('speaker shows paired devices and EQ only for the matching serial', async (t) => {
  const p = await music(t);
  await p.evaluate(() => {
    const orig = ha.callWS;
    ha.panels.sberstack = { config: { modules: { sboom_ha: true, sberhome: true } } };
    entity('number.eq', 'Бас', 'sberhome', { min: -5, max: 5, step: 1 }, '2');
    ha.callWS = async (m) => {
      if (m.type === 'sboom/devices') return { devices: [{ entry_id: 'entry1', serial: 'one' }] };
      if (m.type === 'sberhome/staros/list')
        return {
          settings: {
            one: [{ name: 'Бас', entity_id: 'number.eq', eq_group: 'speaker' }],
            two: [{ name: 'Чужая', entity_id: 'number.eq', eq_group: 'speaker' }],
          },
        };
      if (m.type === 'sboom/bluetooth') {
        calls.push(m);
        return { paired: [{ name: 'Телефон', connected: false, mac: '00:11:22:33:44:55' }] };
      }
      return orig(m);
    };
    add('speaker', { entity: speaker });
  });
  await p.getByText('Bluetooth', { exact: true }).click();
  await p.getByText('Телефон', { exact: true }).waitFor();
  await p.getByRole('button', { name: 'Подключить', exact: true }).click();
  assert.deepEqual(await p.evaluate(() => calls.at(-1)), {
    type: 'sboom/bluetooth',
    action: 'connect',
    entry_id: 'entry1',
    mac_address: '00:11:22:33:44:55',
  });
  await p.getByText('Эквалайзер', { exact: true }).click();
  await p.getByText('Бас', { exact: false }).waitFor();
  assert.equal(await p.getByText('Чужая', { exact: false }).count(), 0);
});
test('ambiguous speakers never send music, unsupported controls are absent', async (t) => {
  const p = await music(t);
  await p.evaluate(() => {
    ha.states[speaker].attributes.supported_features = 0;
    ha.callWS = async (m) => {
      calls.push(m);
      return {};
    };
    add('player', { entity: speaker });
    add('music', { entity: speaker });
  });
  const input = p.getByRole('searchbox');
  await input.fill('https://zvuk.com/track/1');
  await input.press('Enter');
  await p.getByRole('alert').waitFor();
  assert.equal(await p.getByRole('button', { name: 'Пауза' }).count(), 0);
  assert.deepEqual(await p.evaluate(() => calls.map((x) => x.type)), ['config/entity_registry/get']);
});

test('music uses the shared search field and submits only an explicit request', async (t) => {
  const p = await music(t);
  await p.setViewportSize({ width: 320, height: 750 });
  await p.evaluate(() => add('music', { entity: 'media_player.pair' }));
  await p.getByRole('searchbox').waitFor();
  const search = p.locator('sberstack-search');
  assert.equal(await search.count(), 1);
  const input = search.getByRole('searchbox');
  const button = search.getByRole('button', { name: 'Найти' });
  assert.ok(await button.isDisabled());
  await input.fill('AC/DC');
  assert.deepEqual(await p.evaluate(() => calls), []);
  await button.click();
  await p.getByText('Thunderstruck').waitFor();
  assert.deepEqual(await p.evaluate(() => calls), [{ type: 'sboom/search', query: 'AC/DC', limit: 8 }]);
  assert.ok(await search.evaluate((el) => el.scrollWidth <= el.clientWidth));
});

test('volume label stays on a single line at phone width', async (t) => {
  const p = await music(t);
  await p.setViewportSize({ width: 320, height: 680 });
  await p.evaluate(() => {
    add('player', { entity: speaker });
  });
  const range = p.getByRole('slider', { name: /Громкость/ });
  await range.waitFor();
  const lines = await range.evaluate((input) => {
    const r = document.createRange();
    r.selectNodeContents(
      [...input.parentElement.childNodes].find(
        (n) => n.nodeType === Node.TEXT_NODE && n.textContent.includes('Громкость'),
      ),
    );
    return r.getClientRects().length;
  });
  assert.equal(lines, 1);
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
});
