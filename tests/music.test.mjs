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
  await p.evaluate(() => {
    window.searchCard = add('music', { entity: 'media_player.pair' });
  });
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
    searchCard.hass = { ...ha };
  });
  await input.fill('42');
  await input.press('Enter');
  await p.getByRole('alert').waitFor();
  assert.deepEqual(await p.evaluate(() => calls.slice(2).filter((c) => c.action !== 'discover')), [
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
          available: true,
          speaker_present: true,
          devices: [{ serial: 'one' }, { serial: 'two' }],
          settings: {
            one: [
              {
                name: 'Бас',
                entity_id: 'number.eq',
                eq_group: 'speaker',
                platform: 'number',
                eq_role: 'band',
                eq_frequency: 300,
                state: 2,
              },
            ],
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
  await p.getByRole('slider', { name: 'Бас' }).waitFor();
  await p.getByText('Эквалайзер', { exact: true }).waitFor();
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
  await p.getByText('Включить по ссылке Zvuk').first().waitFor();
  assert.equal(await p.getByRole('button', { name: 'Пауза' }).count(), 0);
  assert.deepEqual(await p.evaluate(() => calls.map((x) => x.type)), ['config/entity_registry/get']);
});

test('music uses live suggestions on typing and never starts a track automatically', async (t) => {
  const p = await music(t);
  await p.setViewportSize({ width: 320, height: 750 });
  await p.evaluate(() => add('music', { entity: 'media_player.pair' }));
  await p.getByRole('searchbox').waitFor();
  const search = p.locator('sberstack-explorer');
  assert.equal(await search.count(), 1);
  const input = search.getByRole('searchbox');

  await input.fill('AC/DC');
  assert.deepEqual(await p.evaluate(() => calls), []);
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
  assert.ok(
    await range.evaluate((input) => {
      const a = input.getBoundingClientRect(),
        b = input.parentElement.querySelector('.val')?.getBoundingClientRect();
      return a.width > 60 && !!b && a.top < b.bottom && b.top < a.bottom;
    }),
  );
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
});

test('confirmed pair and both device views use one shared EQ but individual Bluetooth commands', async (t) => {
  const p = await music(t);
  await p.setViewportSize({ width: 360, height: 800 });
  await p.evaluate(async () => {
    ha.panels.sberstack = { config: { modules: { sboom_ha: true, sberhome: true } } };
    const speakers = ['one', 'two'].map((serial, i) => ({
      serial,
      entry_id: 'e' + i,
      name: 'Колонка ' + (i + 1),
    }));
    const cloud = speakers.map((d, i) => ({
      device_id: 'd' + i,
      category: 'sber_speaker',
      serial_number: d.serial,
      stereo: { parent_id: 'parent' },
    }));
    cloud.push({
      device_id: 'parent',
      category: 'sber_stereo_pair',
      serial_number: 'pair-serial',
      stereo: {
        status: 'confirmed',
        pair_id: 'stereo',
        members: cloud.map((d) => ({ device_id: d.device_id })),
      },
    });
    window.viewHome = () => {
      window.hardware = document.createElement('sberstack-speaker-hardware');
      hardware.hass = ha;
      hardware.serial = 'one';
      document.body.replaceChildren(hardware);
    };
    ha.callWS = async (m) => {
      calls.push(m);
      if (m.type === 'sboom/devices')
        return { devices: speakers, pairs: [{ pair_id: 'stereo', members: speakers }] };
      if (m.type === 'sberhome/get_devices') return { devices: cloud };
      if (m.type === 'sberhome/staros/list')
        return {
          available: true,
          speaker_present: true,
          devices: [{ serial: 'pair-serial' }],
          settings: {
            'pair-serial': [
              {
                eq_group: 'p',
                eq_role: 'band',
                eq_frequency: 500,
                state: 1,
                entity_id: 'number.mid',
                platform: 'number',
                name: 'Середина',
              },
            ],
          },
        };
      if (m.type === 'sboom/bluetooth')
        return {
          paired: [],
          scanned: m.action === 'scan' ? [{ mac: '00:11:22:33:44:55', name: 'Наушники' }] : [],
        };
      return {};
    };
    add('speaker', { entity: 'media_player.pair' });
  });
  const slider = p.getByRole('slider', { name: 'Середина' });
  await slider.waitFor({ timeout: 2400 });
  assert.equal(await slider.count(), 1);
  const bt = p.locator('sberstack-bluetooth');
  assert.equal(await bt.count(), 2);
  await bt.nth(1).locator('summary').click();
  await bt.nth(1).getByRole('button', { name: 'Найти устройства' }).click();
  await bt.nth(1).getByText('Наушники').waitFor();
  assert.equal(await p.evaluate(() => calls.find((c) => c.action === 'scan').entry_id), 'e1');
  await p.evaluate(() => viewHome());
  await slider.waitFor();
  assert.equal(await bt.count(), 1);
  await bt.first().locator('summary').click();
  await p.waitForFunction(() => calls.some((c) => c.action === 'status' && c.entry_id === 'e0'));
});
test('fixed player transfers a native track without changing the pin or targeting a busy speaker', async (t) => {
  const p = await music(t);
  await p.setViewportSize({ width: 320, height: 650 });
  await p.evaluate(() => {
    ha.panels.sberstack = { config: { modules: { zvuk: true, sboom_ha: true } } };
    Object.assign(ha.states[speaker].attributes, { provider: 'zvuk', media_source: 'MUSIC' });
    entity('media_player.kitchen', 'Алиса на кухне', 'yandex_station', { supported_features: 512 }, 'paused');
    entity(
      'media_player.left',
      'Левая',
      'sboom_ha',
      { supported_features: 3, stereo_pair_active: true },
      'idle',
    );
    ha.devices.ma = { identifiers: [['music_assistant', 'media_player.kitchen']] };
    entity('media_player.duplicate', 'Алиса (MA)', 'music_assistant', { supported_features: 514 }, 'paused', {
      device_id: 'ma',
    });
    entity('media_player.alias', 'Ещё выход', 'cast', { supported_features: 512 }, 'idle', {
      device_id: 'd1',
    });
    entity('media_player.no_seek', 'Нет перемотки', 'dlna_dmr', { supported_features: 512 }, 'idle');
    window.fixed = add('player', { entity: speaker });
  });
  const button = p.getByRole('button', { name: 'Передать', exact: true });
  await button.click({ timeout: 2200 });
  const dialog = p.getByRole('dialog');
  assert.match(await dialog.innerText(), /Back In Black/);
  assert.match(await dialog.innerText(), /0:17/);
  assert.equal(await dialog.getByRole('radio').count(), 1);
  await dialog.getByRole('radio', { name: 'Алиса на кухне' }).check();
  await dialog.getByRole('button', { name: 'Подтвердить' }).click();
  assert.deepEqual(await p.evaluate(() => calls.filter((m) => m.type === 'zvuk/queue')), [
    {
      type: 'zvuk/queue',
      action: 'transfer',
      player: 'media_player.bedroom',
      destination: 'media_player.kitchen',
      track_id: '42',
    },
  ]);
  assert.equal(
    await p.evaluate(() => fixed.shadowRoot.querySelector('sberstack-stage').entity),
    'media_player.bedroom',
  );
  await button.click();
  await p.evaluate(() => {
    ha.states[speaker].attributes.media_content_id = '44';
    fixed.hass = { ...ha };
  });
  await dialog.waitFor({ state: 'hidden', timeout: 1200 });
  await p.evaluate(() => {
    ha.states[speaker].attributes.provider = 'other';
    fixed.hass = { ...ha };
  });
  assert.equal(await button.count(), 0);
});

for (const queue of ['native', 'radio', 'ambiguous', 'changed', 'shuffle']) {
  test('Сберколонка → Алиса, перенос порядка: ' + queue, async (t) => {
    const p = await music(t);
    await p.evaluate((queue) => {
      ha.panels.sberstack = { config: { modules: { zvuk: true, sboom_ha: true } } };
      Object.assign(ha.states[speaker].attributes, {
        provider: 'zvuk',
        media_source: 'MUSIC',
        shuffle: queue === 'shuffle',
      });
      entity('media_player.kitchen', 'Алиса на кухне', 'yandex_station', { supported_features: 512 }, 'idle');
      const old = ha.callWS;
      let reads = 0;
      ha.callWS = async (m) => {
        if (m.type === 'sboom/radio' && m.action === 'status')
          return queue === 'radio'
            ? {
                active: true,
                current_id: '42',
                current_index: 1,
                tracks: ['42', '42', '43', '44'].map((id) => ({ id })),
              }
            : { active: false };
        if (m.type === 'sboom/queue')
          return {
            queue: [
              '41',
              '42',
              queue === 'changed' && reads++ ? '45' : '43',
              queue === 'ambiguous' ? '42' : '44',
            ].map((track_id) => ({ track_id })),
          };
        return old(m);
      };
      window.fixed = add('player', { entity: speaker });
    }, queue);
    await p.getByRole('button', { name: 'Передать', exact: true }).click();
    const dialog = p.getByRole('dialog');
    await dialog.getByRole('radio', { name: 'Алиса на кухне' }).check();
    await dialog
      .getByText(
        queue === 'ambiguous' || queue === 'shuffle' ? /только текущий трек/i : /следующих треков.*2/i,
      )
      .waitFor();
    await dialog.getByRole('button', { name: 'Подтвердить' }).click();
    if (queue === 'changed') await p.getByText('Очередь изменилась.', { exact: false }).first().waitFor();
    const moved = await p.evaluate(() => calls.filter((m) => m.action === 'transfer'));
    if (queue === 'changed') assert.equal(moved.length, 0);
    else
      assert.deepEqual(
        moved[0].track_ids,
        ['ambiguous', 'shuffle'].includes(queue) ? undefined : ['42', '43', '44'],
      );
  });
}
