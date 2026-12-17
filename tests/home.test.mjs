import test from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './card-fixture.mjs';

test('room respects entity override, device opens native controls for the correct entity', async (t) => {
  const p = await setup(t);
  await p.evaluate(() => {
    ha.areas.hall = { name: 'Коридор' };
    ha.devices.main = { area_id: 'hall' };
    entity('light.one', 'Свет', 'sberhome', {}, 'on', { device_id: 'main' });
    entity('light.two', 'Кухня', 'sberhome', {}, 'on', { device_id: 'main', area_id: 'kitchen' });
    entity('switch.other', 'Прочее', 'mqtt', {}, 'on', { area_id: 'hall' });
    add('room', { area: 'hall' });
    add('device', { entity: 'light.two' });
    document.addEventListener('hass-more-info', (e) => calls.push(e.detail.entityId));
  });
  await p.locator('sberstack-room').getByText('Свет', { exact: true }).click();
  await p.locator('sberstack-device').getByText('Кухня', { exact: true }).click();
  assert.equal(await p.locator('sberstack-room').getByText('Кухня').count(), 0);
  assert.equal(await p.getByText('Прочее').count(), 0);
  assert.deepEqual(await p.evaluate(() => calls), ['light.one', 'light.two']);
});
test('scenario requires confirmation for exact target. Cancel and user change send nothing', async (t) => {
  const p = await setup(t);
  await p.evaluate(() => {
    ha.devices.sc = { model: 'Cloud Scenarios' };
    entity('button.run', 'Вечер', 'sberhome', {}, 'unknown', { device_id: 'sc' });
    entity('button.cancel', 'Не запуск', 'sberhome', {}, 'unknown', {
      device_id: 'sc',
      translation_key: 'scenario_cancel',
    });
    window.target = add('scenario', { entity: 'button.run' });
    add('scenario', { entity: 'button.cancel' });
  });
  const run = p.getByRole('button', { name: 'Запустить', exact: true });
  await run.click();
  await p.getByText('Отмена', { exact: true }).click();
  await run.click();
  await p.evaluate(() => (target.hass = { ...ha, user: { id: 'b', is_admin: false } }));
  assert.equal(await p.getByText('Подтвердить', { exact: true }).count(), 0);
  assert.deepEqual(await p.evaluate(() => calls), []);
  await run.click();
  await p.getByText('Подтвердить', { exact: true }).click();
  assert.deepEqual(await p.evaluate(() => calls), [['button', 'press', { entity_id: 'button.run' }]]);
});
test('diagnostics and admin links disappear on role change, music is a single destination', async (t) => {
  const p = await setup(t);
  await p.evaluate(() => {
    entity('sensor.errors', 'Private bridge sensor', 'sber_mqtt_bridge', {}, '0');
    entity('sensor.other', 'Other probe', 'mqtt');
    ha.panels = {
      sberstack: {
        config: { modules: { sboom_ha: true, zvuk: true, sberhome: true, sber_mqtt_bridge: true } },
      },
    };
    window.views = [add('overview'), add('bridge')];
  });
  await p.getByText('Private bridge sensor').waitFor();
  assert.equal(await p.getByText('Other probe').count(), 0);
  assert.equal(await p.locator('a[href="/sberstack/music"]').count(), 1);
  assert.equal(await p.locator('a[href="/sberstack/bridge"]').count(), 1);
  await p.evaluate(() => views.forEach((el) => (el.hass = { ...ha, user: { id: 'u', is_admin: false } })));
  assert.equal(await p.getByText('Private bridge sensor').count(), 0);
  assert.equal(await p.locator('a[href="/sberstack/bridge"]').count(), 0);
  assert.deepEqual(await p.evaluate(() => calls), []);
});
