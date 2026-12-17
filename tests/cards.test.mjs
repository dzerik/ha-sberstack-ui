import test from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './card-fixture.mjs';

test('9 cards before panel load, idempotent imports and usable editors', async (t) => {
  const p = await setup(t);
  const ids = await p.evaluate(async () => {
    if (customElements.get('sberstack-panel')) throw Error('panel loaded');
    await import(url + 'cards.js?v=other');
    for (const { type } of customCards) {
      const ctor = customElements.get(type);
      const card = add(type.slice('sberstack-'.length), ctor.getStubConfig(ha));
      if (!ctor.getConfigElement().setConfig || !(card.getCardSize() > 0)) throw Error(type);
    }
    return customCards.map((i) => i.type).sort();
  });
  assert.deepEqual(
    ids,
    'bridge device lyrics music overview player room scenario speaker'
      .split(' ')
      .map((k) => 'sberstack-' + k),
  );
});
test('editor keeps the unavailable target and native settings until explicit change', async (t) => {
  const p = await setup(t);
  await p.evaluate(() => {
    entity('media_player.new', 'Кухня', 'sboom_ha');
    entity('switch.x', 'Реле', 'sberhome');
    const editor = customElements.get('sberstack-player').getConfigElement();
    window.cfg = Object.freeze({
      type: 'custom:sberstack-player',
      entity: 'media_player.old',
      grid_options: { columns: 6 },
    });
    editor.setConfig(cfg);
    editor.hass = ha;
    document.body.addEventListener('config-changed', (e) => calls.push(e.detail.config));
    document.body.append(editor);
  });
  assert.equal(await p.locator('select').first().inputValue(), 'media_player.old');
  assert.equal(await p.locator('option[value="switch.x"]').count(), 0);
  await p.getByLabel('Название').fill('Спальня');
  await p.locator('select').first().selectOption('media_player.new');
  const events = await p.evaluate(() => calls);
  assert.equal(events[0].entity, 'media_player.old');
  assert.deepEqual(events.at(-1), {
    type: 'custom:sberstack-player',
    entity: 'media_player.new',
    name: 'Спальня',
    grid_options: { columns: 6 },
  });
});
test('rejects invalid targets and renders values as plain text', async (t) => {
  const p = await setup(t);
  assert.equal(
    await p.evaluate(() => {
      try {
        add('player', { entity: 'switch.other' });
        return false;
      } catch {
        return true;
      }
    }),
    true,
  );
  await p.evaluate(() => add('player', { name: '<img onerror=alert()>', entity: 'media_player.missing' }));
  assert.equal(await p.locator('img').count(), 0);
  assert.equal(await p.getByText('media_player.missing', { exact: false }).count(), 1);
});

test('editor target tracks external reconfiguration after a manual selection', async (t) => {
  const p = await setup(t);
  await p.evaluate(() => {
    for (const name of ['a', 'b', 'c']) entity('media_player.' + name, name, 'sboom_ha');
    window.editor = customElements.get('sberstack-player').getConfigElement();
    editor.setConfig({ entity: 'media_player.a' });
    editor.hass = ha;
    document.body.append(editor);
  });
  const target = p.getByLabel('Сущность');
  await target.selectOption('media_player.b');
  for (const id of ['media_player.c', 'media_player.b']) {
    await p.evaluate(async (id) => {
      editor.setConfig({ entity: id });
      await editor.updateComplete;
    }, id);
    assert.equal(await target.inputValue(), id);
  }
});
