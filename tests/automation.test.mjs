import test from 'node:test';
import assert from 'node:assert/strict';
import { gallery } from './browser.mjs';
import {
  automationYaml,
  makeConfig,
  chooseSource,
} from '../custom_components/sberstack_ui/www/sound/automation-yaml.js';
const state = {
  id: 'zvuk_example',
  alias: 'Утро: "тест"\n- событие',
  player: 'media_player.kitchen',
  when: 'event',
  events: 'kitchen_a, kitchen_b',
  parts: [{ source: 'favorites' }],
  policy: 'default',
};
test('safe list and YAML types, no data leakage or executable templates', () => {
  const text = automationYaml(makeConfig(state));
  assert.match(text, /^- id:/);
  assert.match(text, /zvuk\.play/);
  assert.match(text, /kitchen_b/);
  assert.doesNotMatch(text, /\n- событие/);
  assert.throws(() => automationYaml(makeConfig({ ...state, alias: '{{ evil() }}' })));
  assert.throws(() =>
    automationYaml(makeConfig({ ...state, parts: [{ source: 'track', content_id: '6', token: 'secret' }] })),
  );
  assert.throws(() => makeConfig({ ...state, events: '' }));
});
test('mix ordered objects and preserve repeat tracks', () => {
  const parts = [
    { source: 'tracks', track_ids: ['1', '2', '1'] },
    { source: 'personal', options: { genres: ['rock', 'metal'], mood: 0.6 } },
  ];
  const config = makeConfig({
    ...state,
    parts,
    policy: 'kids',
    shuffle: true,
    limit: '7',
    when: 'time',
    time: '07:18',
    days: ['mon', 'tue'],
  });
  assert.deepEqual(config.actions[0].data.sources, parts);
  assert.deepEqual(config.conditions[0].weekday, ['mon', 'tue']);
  assert.equal(config.actions[0].data.limit, 7);
  assert.match(automationYaml(config), /genres:/);
  assert.deepEqual(makeConfig({ ...state, parts, native: true }).actions[0].data.sources, parts);
  const chapter = chooseSource({ type: 'chapter', pt: 'podcast', id: '51' });
  assert.deepEqual(makeConfig({ ...state, parts: [chapter], native: true }).actions[0].data,
    { player: state.player, source: 'chapter', content_id: '51' });
  assert.throws(() => makeConfig({ ...state, parts: [chapter], policy: 'kids', native: true }));
  assert.throws(() =>
    makeConfig({ ...state, parts: [{ source: 'episode', content_id: '1' }], native: true }),
  );
  assert.throws(() =>
    makeConfig({ ...state, parts: [{ source: 'station', content_id: '3' }], policy: 'kids' }),
  );
  assert.deepEqual(chooseSource({ kind: 'abook', id: 123 }), { source: 'book', content_id: '123' });
});
async function launch(t, w = 1260) {
  const { page, errors } = await gallery(t, { blank: true });
  await page.setViewportSize({ width: w, height: 820 });
  await page.evaluate(async () => {
    await import('/custom_components/sberstack_ui/www/sound/automation.js');
    const el = document.createElement('sberstack-automation');
    const states = {
      'media_player.kitchen': {
        entity_id: 'media_player.kitchen',
        state: 'idle',
        attributes: { friendly_name: 'Кухня', supported_features: 512 },
      },
      'media_player.boom': {
        entity_id: 'media_player.boom',
        state: 'idle',
        attributes: { friendly_name: 'Сбер', supported_features: 512 },
      },
      'binary_sensor.hall': {
        entity_id: 'binary_sensor.hall',
        state: 'off',
        attributes: { friendly_name: 'Дверь' },
      },
    };
    window.calls = [];
    el.entity = 'media_player.kitchen';
    el.modules = { zvuk: true, sboom_ha: true };
    el.hass = {
      user: { id: 'u' },
      language: 'ru',
      states,
      entities: {
        'media_player.kitchen': { platform: 'yandex_station' },
        'media_player.boom': { platform: 'sboom_ha' },
      },
      services: { zvuk: { play: {} } },
      callWS: async (m) => {
        window.calls.push(m);
        if (m.type === 'zvuk/automation_catalogue')
          return {
            sboom_personal: true,
            player: 'media_player.kitchen',
            waves: [{ id: '6', title: 'Джаз' }],
            searches: ['AC/DC'],
          };
        if (m.type === 'zvuk/account')
          return { connected: true, revision: 'r', playlists: [{ id: '22', title: 'Живой плейлист' }] };
        if (m.type === 'zvuk/search') {
          if (m.query === 'slow') await new Promise((r) => setTimeout(r, 500));
          return {
            tracks: [{ id: '22', title: m.query + ' song' }],
            releases: [{ id: '23', title: 'Живой альбом' }],
          };
        }
        return {};
      },
    };
    window.el = el;
    document.body.append(el);
  });
  await page.locator('dialog[open]').waitFor();
  return { page, errors };
}
test('real sources, several genres, output restrictions, no service call', async (t) => {
  const { page, errors } = await launch(t);
  const out = page.locator('pre');
  assert.match(await out.innerText(), /favorites/);
  await page.locator('#source').selectOption('personal');
  await page.getByText('Рок', { exact: true }).click();
  await page.getByText('Метал', { exact: true }).click();
  assert.match(await out.innerText(), /rock[\s\S]*metal/);
  await page.locator('#trigger').selectOption('state');
  await page.locator('#states').selectOption('binary_sensor.hall');
  assert.match(await out.innerText(), /binary_sensor\.hall/);
  await page.locator('#player').selectOption('media_player.boom');
  assert.equal(await page.locator('#source').inputValue(), 'personal');
  assert.match(await out.innerText(), /media_player\.boom[\s\S]*personal[\s\S]*rock[\s\S]*metal/);
  assert.match(await page.locator('dialog').innerText(), /разрешите этот плеер/);
  await page.locator('#source').selectOption('favorites');
  assert.match(await out.innerText(), /source: "favorites"/);
  assert.doesNotMatch(await out.innerText(), /content_id|track_ids|genres/);
  assert.equal(await page.locator('#lookup').count(), 0);
  await page.locator('#policy').selectOption('clean');
  await page.getByText('Перемешать', { exact: true }).click();
  assert.match(await out.innerText(), /content_filter: "clean"[\s\S]*shuffle: true/);
  await page.locator('#policy').selectOption('default');
  await page.locator('#source').selectOption('playlist');
  assert.equal(await page.getByLabel('Где искать').count(), 1);
  assert.equal(await page.locator('pre').count(), 0);
  await page.getByLabel('Где искать').selectOption('favorites');
  await page.getByText('Выбрать все любимые треки', { exact: true }).click();
  assert.equal(await page.locator('#source').inputValue(), 'favorites');
  assert.match(await out.innerText(), /source: "favorites"/);
  await page.evaluate(() => {
    const state = window.el.hass.states['media_player.boom'];
    state.attributes.pair_id = 'test';
    window.el.hass = {
      ...window.el.hass,
      callWS: async (m) =>
        m.type === 'sboom/radio' && m.pair_id === 'test' && m.action === 'status'
          ? { tracks: [{ id: '12' }, { id: '34' }] }
          : {},
    };
  });
  await page.locator('#source').selectOption('tracks');
  await page.getByText('Текущий список', { exact: true }).click();
  await page.waitForFunction(() => window.el.state.manual === '12, 34');
  assert.match(await out.innerText(), /track_ids:[\s\S]*12[\s\S]*34/);
  assert.deepEqual(errors, []);
});
test('speech and unknown queue kinds never become music IDs', async () => {
  const { snapshot } = await import('../custom_components/sberstack_ui/www/sound/automation-catalogue.js');
  const ws = (kind) => ({ callWS: async () => ({ track_ids: ['42'], media_kind: kind }) });
  for (const kind of ['chapter', 'episode', undefined])
    await assert.rejects(snapshot(ws(kind), 'queue', 'media_player.kitchen'));
  assert.deepEqual(await snapshot(ws('track'), 'queue', 'media_player.kitchen'), ['42']);
});
test('empty first page offers the next offset', async (t) => {
  const { page, errors } = await launch(t);
  await page.evaluate(() => {
    window.el.hass = {
      ...window.el.hass,
      callWS: async (m) =>
        m.offset ? { items: [{ id: '42', title: 'Эпизод' }] } : { items: [], next_offset: 48 },
    };
    window.el.reset('episode');
    window.el.choose({ kind: 'podcast', id: '8', title: 'Серия' });
  });
  await page.getByText('Ещё', { exact: true }).click();
  await page.getByText('Эпизод', { exact: true }).first().click();
  assert.match(await page.locator('pre').innerText(), /42/);
  assert.deepEqual(errors, []);
});
test('a late queue snapshot cannot replace a manual list or follow an output change', async (t) => {
  const { page, errors } = await launch(t);
  await page.evaluate(() => {
    const el = window.el;
    el.hass = {
      ...el.hass,
      entities: { ...el.hass.entities, 'media_player.room': { platform: 'cast' } },
      states: {
        ...el.hass.states,
        'media_player.room': { ...el.hass.states['media_player.kitchen'], entity_id: 'media_player.room' },
      },
      callWS: () =>
        new Promise((resolve) => {
          window.complete = () => resolve({ track_ids: ['999'] });
        }),
    };
  });
  await page.locator('#source').selectOption('tracks');
  await page.getByText('Текущий список', { exact: true }).click();
  await page.locator('#player').selectOption('media_player.room');
  await page.evaluate(() => window.complete());
  assert.equal(await page.locator('textarea').inputValue(), '');
  await page.getByText('Текущий список', { exact: true }).click();
  await page.locator('textarea').fill('12, 12, 13');
  await page.evaluate(() => window.complete());
  assert.equal(await page.locator('textarea').inputValue(), '12, 12, 13');
  assert.deepEqual(errors, []);
});
test('keep age restriction when changing source or target', async (t) => {
  const { page, errors } = await launch(t, 375);
  await page.locator('#policy').selectOption('kids');
  assert.equal(await page.locator('#source option[value=station]').count(), 0);
  await page.locator('#player').selectOption('media_player.boom');
  assert.match(await page.locator('pre').innerText(), /favorites[\s\S]*content_filter: "kids"/);
  assert.equal(await page.locator('#source option[value=station]').count(), 0);
  await page.locator('#source').selectOption('personal');
  assert.match(await page.locator('pre').innerText(), /content_filter: "kids"/);
  await page.locator('#policy').selectOption('default');
  assert.equal(await page.locator('#source option').count(), 22);
  assert.equal(await page.locator('#source option[value=chapter]').count(), 1);
  await page.locator('#player').selectOption('media_player.kitchen');
  assert.ok(await page.locator('#player option[value="media_player.boom"]').evaluate((el) => !el.disabled));
  assert.equal(await page.locator('#source option[value=station]').count(), 1);
  assert.deepEqual(errors, []);
});
test('mobile, stale search never overwrites newer choice', async (t) => {
  const { page, errors } = await launch(t, 370);
  await page.locator('#source').selectOption('track');
  await page.locator('#lookup').fill('slow');
  await page.waitForFunction(() => window.calls.some((m) => m.query === 'slow'));
  await page.locator('#lookup').fill('new');
  await page.getByText('new song', { exact: true }).first().click();
  await page.waitForTimeout(540);
  assert.doesNotMatch(await page.locator('dialog').innerText(), /slow song/);
  assert.match(await page.locator('pre').innerText(), /22/);
  assert.ok(await page.locator('dialog').evaluate((e) => e.scrollWidth <= e.clientWidth));
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('dialog[open]').count(), 0);
  assert.deepEqual(errors, []);
});
