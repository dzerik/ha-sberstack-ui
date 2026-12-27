import test from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './card-fixture.mjs';

async function open(t, width = 1360) {
  const page = await setup(t);
  await page.setViewportSize({ width, height: 860 });
  await page.evaluate(async () => {
    await import(url + 'panel.js?v=debug');
    ha.connection = { connected: true };
    ha.panels.sberstack = { config: { modules: { zvuk: true } } };
    entity('media_player.kitchen', 'Кухня', 'cast', { supported_features: 512 }, 'idle');
    window.rows = [];
    let active = false;
    ha.callWS = async (m) => {
      calls.push(m);
      if (m.type === 'zvuk/capabilities')
        return { version: 1, ready: true, features: ['music', 'diagnostics'] };
      if (m.type !== 'zvuk/debug') throw Error('unexpected command');
      if (m.action === 'start') {
        active = true;
        rows.push(
          { id: 2, group: 2, time: Date.now(), operation: 'zvuk/search', action: '', ok: true, ms: 14 },
          {
            id: 1,
            group: 1,
            time: Date.now(),
            operation: 'sboom/play',
            action: 'audiobook',
            ok: false,
            ms: 8100,
            error: 'stereo_play_unconfirmed',
            player: 'media_player.kitchen',
          }
        );
      }
      if (m.action === 'clear') rows.length = 0;
      if (m.action === 'stop') active = false;
      if (m.action === 'detail')
        return {
          ...rows[0],
          replayable: true,
          request: { type: 'zvuk/search', query: 'рок' },
          response: { tracks: [{ id: '42', title: 'Пролог' }] },
        };
      if (m.action === 'run')
        return {
          ok: true,
          operation: m.request.type,
          ms: 12,
          request: m.request,
          response: { result: 'Ответ отладчика' },
        };
      return { active, rows: [...rows], limit: 100, until: Math.floor(Date.now() / 1000) + 900 };
    };
    window.panel = document.createElement('sberstack-panel');
    panel.route = { path: '/diagnostics/zvuk' };
    panel.hass = ha;
    document.body.append(panel);
  });
  return page;
}

test('standalone Zvuk diagnostics filters traces, replays a read and clears on admin loss', async (t) => {
  const page = await open(t);
  const el = page.locator('sberstack-zvuk-debug');
  await el.getByRole('button', { name: 'Начать запись' }).click();
  await el.getByText('stereo_play_unconfirmed').first().waitFor();
  await el.getByLabel('Только ошибки').check();
  assert.equal(await el.locator('tbody tr').count(), 1);
  await el.getByLabel('Только ошибки').uncheck();
  await el.getByLabel('Фильтр журнала').fill('kitchen');
  assert.equal(await el.locator('tbody tr').count(), 1);
  await el.getByLabel('Фильтр журнала').fill('');
  await el.getByRole('button', { name: /zvuk\/search/ }).click();
  await el.getByText(/Пролог/).waitFor();
  await el.getByRole('button', { name: 'В редактор' }).click();
  const field = el.getByLabel('JSON запроса');
  assert.deepEqual(JSON.parse(await field.inputValue()), { type: 'zvuk/search', query: 'рок' });
  assert.equal(await page.evaluate(() => calls.filter((m) => m.action === 'run').length), 0);
  await field.fill('{"type":"zvuk/search","query":"джаз"}');
  await el.getByRole('button', { name: 'Выполнить запрос' }).click();
  await el.getByText(/Ответ отладчика/).waitFor();
  assert.equal(await page.evaluate(() => calls.find((m) => m.action === 'run').request.query), 'джаз');
  await page.evaluate(() => (panel.hass = { ...ha, user: { ...ha.user, is_admin: false } }));
  await el.waitFor({ state: 'detached' });
});
test('mobile debug journal stays within its slot and invalid JSON never leaves editor', async (t) => {
  const page = await open(t, 360);
  const el = page.locator('sberstack-zvuk-debug');
  await el.getByRole('button', { name: 'Начать запись' }).click();
  await el.getByText('stereo_play_unconfirmed').first().waitFor();
  assert.ok(await el.evaluate((node) => node.scrollWidth <= node.clientWidth + 1));
  await el.getByRole('button', { name: 'Остановить' }).click();
  await el.getByRole('button', { name: 'Очистить' }).click();
  await el.getByText(/Журнал пуст/).waitFor();
  await el.getByRole('tab', { name: 'Отладчик запросов' }).click();
  await el.getByLabel('JSON запроса').fill('{');
  await el.getByRole('button', { name: 'Выполнить запрос' }).click();
  await el.getByText(/Проверьте JSON/).waitFor();
  assert.equal(await page.evaluate(() => calls.filter((m) => m.action === 'run').length), 0);
  assert.ok(await el.evaluate((node) => node.scrollWidth <= node.clientWidth + 1));
});
