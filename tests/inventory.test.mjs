import test from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './card-fixture.mjs';

async function table(t) {
  const page = await setup(t);
  await page.setViewportSize({ width: 340, height: 760 });
  await page.evaluate(async () => {
    await import(url + 'gate/components/sber-device-table.js?v=check');
    await import(url + 'gate/components/sber-toolbar.js?v=check');
    window.snapshot = {
      checked_at: Date.now() / 1000, valid_for: 900, reason: null,
      homes: [{id: 'one', name: 'Дом'}, {id: 'two', name: 'Дача'}],
      found: {'light.a': 'one', 'light.b': 'two'}, missing: ['light.c', 'light.d'],
    };
    ha.callWS = async (msg) => {
      if (msg.type !== 'sberhome/bridge_inventory') return [];
      calls.push(msg);
      if (snapshot === null) throw {code: 'unknown_command'};
      return snapshot;
    };
    window.view = document.createElement('sberstack-gate-device-table');
    view.hass = ha;
    view.devices = ['a', 'b', 'c', 'd', 'e'].map(id => ({
      entity_id: 'light.' + id, name: 'Лампа', sber_category: 'light',
      acknowledged: id !== 'd', cloud_known: true, is_online: true,
    }));
    const toolbar = document.createElement('sberstack-gate-toolbar');
    toolbar.hass = ha;
    view.append(toolbar);
    document.body.append(view);
    await view.updateComplete;
  });
  return page;
}

const rows = 'sberstack-gate-entity-row';
const ids = page => page.locator(rows).evaluateAll(list => list.map(el => el.device.entity_id));
async function check(page) {
  const button = page.getByRole('button', {name:'Сверить с домом'});
  if (!await button.count()) await page.getByRole('button', {name:/Обслуживание/}).click({timeout:2500});
  await button.click({timeout:2500});
}

test('inventory checks the selected home, separately from MQTT confirmation', async t => {
  const page = await table(t);
  assert.deepEqual(await page.evaluate(() => calls), []);
  await check(page);
  await page.getByText('Есть в инвентаре', {exact:true}).waitFor({timeout:1500});
  assert.equal(await page.getByText('Нет в инвентаре', {exact:true}).count(), 3);
  assert.equal(await page.getByText(/Не удалось проверить.*неоднознач/).count(), 1);
  assert.equal(await page.getByText('MQTT подтверждено', {exact:true}).count(), 4);
  const only = page.getByRole('checkbox', {name:'Подтверждены MQTT, отсутствуют в доме'});
  await only.check();
  assert.deepEqual(await ids(page), ['light.b', 'light.c']);
  await page.getByLabel('Дом для сверки').selectOption('two');
  assert.deepEqual(await ids(page), ['light.a', 'light.c']);
  assert.deepEqual(await page.evaluate(() => calls), [{ type: 'sberhome/bridge_inventory' }]);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.evaluate(() => { snapshot.reason = 'partial'; });
  await check(page);
  await page.getByText(/неполный список/i).waitFor({timeout:1500});
  assert.equal((await ids(page)).length, 5);
  assert.equal(await page.getByText('Нет в инвентаре', {exact:true}).count(), 0);
});

test('stale or unavailable inventory cannot leave a hidden filter or cached results', async t => {
  const page = await table(t);
  await page.evaluate(() => { snapshot.valid_for = 2; });
  await check(page);
  await page.getByRole('checkbox', {name:'Подтверждены MQTT, отсутствуют в доме'}).check({timeout:1800});
  await page.getByText(/список устарел/i).waitFor({timeout:5000});
  assert.equal((await ids(page)).length, 5);
  await page.evaluate(() => { window.snapshot = null; });
  await check(page);
  await page.getByText(/установите или обновите SberHome/i).waitFor({timeout:2000});
  assert.equal(await page.getByText('Нет в инвентаре', {exact:true}).count(), 0);
  await page.evaluate(() => { view.hass = {...ha, user:{is_admin:false}}; });
  assert.equal(await page.getByLabel('Дом для сверки').count(), 0);
  assert.equal(await page.getByRole('button', {name:'Сверить с домом'}).count(), 0);
});
