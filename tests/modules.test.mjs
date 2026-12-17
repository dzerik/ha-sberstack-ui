import test from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './card-fixture.mjs';
import { selectPage, sections } from '../custom_components/sberstack_ui/www/model.js';

test('nested URLs resolve the primary section and exclude diagnostics from automatic selection', () => {
  const ids = sections({ admin: true, modules: { sberhome: true } });
  assert.deepEqual(ids, ['overview', 'home', 'diagnostics']);
  assert.equal(selectPage(ids, '/sberstack/diagnostics/home/debug'), 'diagnostics');
  assert.equal(selectPage(ids, '/home/devices?x'), 'home');
  assert.equal(selectPage(ids, '/'), 'home');
});
async function mount(t) {
  const p = await setup(t);
  for (const [name, tag] of [
    ['house', 'sberstack-house'],
    ['gate', 'sberstack-gate'],
  ])
    await p.route('**/www/' + name + '/index.js*', (r) =>
      r.fulfill({
        contentType: 'text/javascript',
        body:
          "customElements.define('" +
          tag +
          "',class extends HTMLElement { set route(r){this.textContent=r.path} });",
      }),
    );
  await p.evaluate(async () => {
    await import(url + 'panel.js?v=dev');
    ha.connection = { connected: true };
    ha.panels.sberstack = {
      config: { modules: { sboom_ha: true, zvuk: true, sberhome: true, sber_mqtt_bridge: true } },
    };
    window.panel = document.createElement('sberstack-panel');
    window.features = {
      sboom: ['music'],
      zvuk: ['music', 'catalogue'],
      sberhome: ['home', 'diagnostics'],
      sber_mqtt_bridge: ['bridge', 'diagnostics'],
    };
    ha.callWS = async (m) => {
      calls.push(m.type);
      return { version: 1, ready: true, features: features[m.type.split('/')[0]] };
    };
    panel.route = { path: '/diagnostics/home/debug' };
    panel.hass = ha;
    document.body.append(panel);
  });
  return p;
}
test('diagnostic sources are lazy, horizontal, and cleared on losing admin status', async (t) => {
  const p = await mount(t);
  await p.locator('sberstack-house').getByText('/diagnostics/home/debug').waitFor();
  assert.equal(await p.locator('sberstack-gate').count(), 0);
  assert.equal(await p.getByRole('tablist').getAttribute('aria-orientation'), 'horizontal');
  await p.getByRole('tab', { name: 'MQTT Bridge' }).click();
  await p.getByText('/diagnostics/bridge', { exact: true }).waitFor();
  await p.evaluate(() => {
    panel.hass = { ...ha, user: { id: 'guest', is_admin: false } };
  });
  await p.getByRole('heading', { name: 'Музыка', exact: true }).waitFor();
  assert.equal(await p.locator('sberstack-gate,sberstack-house').count(), 0);
  assert.equal(await p.locator('a[href="/sberstack/music"]').count(), 1);
  assert.deepEqual(await p.evaluate(() => calls.slice(-2).sort()), [
    'sboom/capabilities',
    'zvuk/capabilities',
  ]);
});
test('unknown module API stays disabled, retry only fetches capabilities', async (t) => {
  const p = await mount(t);
  await p.locator('sberstack-house').waitFor();
  await p.evaluate(() => {
    calls.length = 0;
    ha.callWS = async (m) => {
      calls.push(m.type);
      return { version: 9, ready: true, features: ['home'] };
    };
    panel.hass = { ...ha, connection: { connected: true } };
  });
  await p.getByRole('button', { name: 'Повторить проверку' }).click();
  assert.equal(await p.locator('sberstack-gate,sberstack-house').count(), 0);
  assert.ok(await p.evaluate(() => calls.length === 8 && calls.every((c) => c.endsWith('/capabilities'))));
});
