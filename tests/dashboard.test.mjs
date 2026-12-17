import test from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './card-fixture.mjs';

test('immutable append, sections, unsupported targets', async () => {
  const { appendCard } = await import('../custom_components/sberstack_ui/www/dashboard.js');
  const original = {
    title: 'Home',
    views: [{ cards: [] }, { type: 'sections', sections: [{ type: 'grid', cards: [{ type: 'heading' }] }] }],
  };
  const card = { type: 'custom:sberstack-overview' };
  assert.deepEqual(appendCard(original, 0, null, card).views[0].cards, [card]);
  assert.deepEqual(appendCard(original, 1, 0, card).views[1].sections[0].cards, [{ type: 'heading' }, card]);
  assert.deepEqual(original.views[0].cards, []);
  assert.equal(original.views[1].sections[0].cards.length, 1);
  for (const view of [
    { type: 'panel' },
    { panel: true },
    { strategy: {} },
    { type: 'custom:not-masonry' },
    { type: 'sections', sections: [] },
  ]) {
    assert.throws(() => appendCard({ views: [view] }, 0, null, card));
  }
  assert.throws(() => appendCard({ ...original, strategy: {} }, 0, null, card));
  assert.throws(() => appendCard(original, 1, 5, card));
});

async function preview(t) {
  const p = await setup(t);
  await p.evaluate(async () => {
    await import(url + 'panel.js');
    entity(
      'media_player.lounge',
      'Гостиная',
      'sboom_ha',
      { media_title: 'Back In Black', media_artist: 'AC/DC', supported_features: 1 },
      'playing',
    );
    ha.panels = { sberstack: { config: { modules: { sboom_ha: true, zvuk: true } } } };
    window.saved = {
      views: [
        { title: 'Обычная', cards: [] },
        {
          title: 'Дом',
          type: 'sections',
          sections: [
            { type: 'grid', cards: [] },
            { type: 'grid', cards: [] },
          ],
        },
      ],
    };
    ha.callWS = async (m) => {
      calls.push(m);
      if (m.type === 'lovelace/dashboards/list')
        return [
          { mode: 'yaml', url_path: 'read-only', title: 'Locked' },
          { mode: 'storage', url_path: 'my-home', title: 'My Home' },
        ];
      if (m.type === 'lovelace/config') return structuredClone(saved);
      if (m.type === 'lovelace/config/save') {
        window.saved = m.config;
        if (window.interrupted) throw Error('Socket closed');
        return;
      }
      throw Error(m.type);
    };
    window.panel = document.createElement('sberstack-panel');
    panel.hass = ha;
    panel.route = { path: '/music' };
    document.body.append(panel);
  });
  await p.getByLabel('Сущность').selectOption('media_player.lounge');
  await p.getByText('Back In Black').first().waitFor();
  await p.getByRole('button',{name:'Карточки',exact:true}).click();
  return p;
}
async function choose(p, sections = false) {
  await p.getByRole('button', { name: 'Добавить на дашборд' }).click();
  assert.equal(await p.getByText('Locked').count(), 0);
  await p.getByLabel('Дашборд', { exact: true }).selectOption('my-home');
  await p.getByLabel('Страница').selectOption(sections ? '1' : '0');
  if (sections) await p.getByLabel('Секция').selectOption('1');
}
const writes = (p) => p.evaluate(() => calls.filter((m) => m.type === 'lovelace/config/save'));
test('one panel, one card, explicit section, interrupted acknowledgement, no private fields', async (t) => {
  const p = await preview(t);
  for (const width of [320, 1280]) {
    await p.setViewportSize({ width, height: 800 });
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
  await p.getByLabel('Название').fill('Мой плеер');
  await choose(p, true);
  await p.evaluate(() => (window.interrupted = true));
  await p.getByRole('button', { name: 'Сохранить', exact: true }).click();
  await p.getByText('Карточка добавлена').waitFor();
  const changes = await writes(p);
  assert.equal(changes.length, 1);
  assert.deepEqual(
    changes[0].config.views[1].sections.map((s) => s.cards),
    [[], [{ type: 'custom:sberstack-player', entity: 'media_player.lounge', name: 'Мой плеер' }]],
  );
  assert.equal(changes[0].url_path, 'my-home');
});
test('cancel, stale copy and admin loss never save. Switching music block preserves output', async (t) => {
  const p = await preview(t);
  await choose(p);
  await p.getByText('Отмена', { exact: true }).click();
  assert.deepEqual(await writes(p), []);
  await choose(p);
  await p.evaluate(() => saved.views[0].cards.push({ type: 'new' }));
  await p.getByRole('button', { name: 'Сохранить', exact: true }).click();
  await p.getByText(/Дашборд изменился/).waitFor();
  await p.getByText('Отмена', { exact: true }).click();
  await p.getByRole('tab', { name: 'Поиск', exact: true }).click();
  assert.equal(await p.getByLabel('Сущность').inputValue(), 'media_player.lounge');
  await choose(p);
  await p.evaluate(() => (panel.hass = { ...ha, user: { id: 'u', is_admin: false } }));
  assert.equal(await p.getByRole('button', { name: 'Сохранить' }).count(), 0);
  assert.deepEqual(await writes(p), []);
});

test('pending write locks cancellation and editing through verification, sends one request', async (t) => {
  const p = await preview(t);
  await choose(p);
  await p.evaluate(() => {
    const base = ha.callWS;
    ha.callWS = async (m) => {
      const result = await base(m);
      if (m.type === 'lovelace/config/save') await new Promise((r) => (window.deliver = r));
      else if (window.deliver && m.type === 'lovelace/config') await new Promise((r) => (window.verify = r));
      return result;
    };
  });
  await p.getByRole('button', { name: 'Сохранить', exact: true }).click();
  await p.waitForFunction(() => window.deliver);
  const cancel = p.getByText('Отмена', { exact: true });
  assert.ok(await cancel.isDisabled());
  assert.ok(await p.getByLabel('Название').isDisabled());
  assert.ok(await p.getByRole('tab', { name: 'Поиск', exact: true }).isDisabled());
  await p.evaluate(() => deliver());
  await p.waitForFunction(() => window.verify);
  assert.ok(await cancel.isDisabled());
  await p.evaluate(() => verify());
  await p.getByText('Карточка добавлена').waitFor();
  assert.equal((await writes(p)).length, 1);
});
