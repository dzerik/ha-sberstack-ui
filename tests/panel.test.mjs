import test from 'node:test';
import assert from 'node:assert/strict';
import { gallery } from './browser.mjs';

test('panel respects user, layout and keyboard', async (t) => {
  const { page, errors } = await gallery(t);
  await page.evaluate(async () => {
    await import('/custom_components/sberstack_ui/www/panel.js?v=dev');
    const el = document.createElement('sberstack-panel');
    el.panel = { config: { modules: { sboom_ha: true, zvuk: true } } };
    el.route = { path: '/bridge' };
    el.hass = {
      user: { id: 'a', is_admin: true },
      language: 'ru',
      states: {},
      panels: {
        sberstack: {
          config: { modules: { sboom_ha: true, zvuk: true, sberhome: true, sber_mqtt_bridge: true } },
        },
      },
    };
    document.body.replaceChildren(el);
    await el.updateComplete;
  });
  await page.locator('sberstack-bridge').waitFor();
  assert.equal(await page.locator('a[href="/sber-mqtt-bridge"]').count(), 0);
  await page.evaluate(async () => {
    const el = document.querySelector('sberstack-panel');
    el.hass = { ...el.hass, user: { id: 'b', is_admin: false } };
    await el.updateComplete;
  });
  assert.equal(await page.locator('a[href*="bridge"],a[href*="home"]').count(), 0);
  assert.equal(await page.locator('a[href="/sboom"]').count(), 0);
  assert.equal(await page.locator('sberstack-bridge').count(), 0);
  assert.equal(await page.locator('a[href="/sberstack/music"]').count(), 1);
  const links = page.getByRole('navigation').getByRole('link');
  await links.first().focus();
  await page.keyboard.press('Tab');
  assert.equal(await links.nth(1).evaluate((a) => a.matches(':focus')), true);
  for (const colorScheme of ['light', 'dark'])
    for (const width of [320, 360, 450, 1280]) {
      await page.emulateMedia({ colorScheme });
      await page.setViewportSize({ width, height: 720 });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }
  assert.deepEqual(errors, []);
});

test('only active modules produce links and a new user starts with an empty filter', async (t) => {
  const { page, errors } = await gallery(t);
  await page.evaluate(async () => {
    await import('/custom_components/sberstack_ui/www/panel.js?v=dev');
    const el = document.createElement('sberstack-panel');
    el.panel = { config: { modules: {} } };
    el.route = { path: '/' };
    el.hass = { user: { id: 'admin', is_admin: true }, language: 'ru', panels: {} };
    document.body.replaceChildren(el);
    await el.updateComplete;
  });
  const panel = page.locator('sberstack-panel');
  assert.equal(await panel.locator('a[href="/config/integrations"]').count(), 1);
  assert.equal(await panel.locator('a[href="/sboom"]').count(), 0);
  await panel.evaluate(async (el) => {
    el.hass = {
      ...el.hass,
      panels: {
        sberstack: { config: { modules: { zvuk: true, sberhome: true, sber_mqtt_bridge: true } } },
      },
    };
    await el.updateComplete;
  });
  const search = panel.getByRole('searchbox');
  await search.fill('мост');
  assert.equal(await panel.locator('article a[href="/sberstack/home"]').count(), 0);
  assert.equal(await panel.locator('article a[href="/sberstack/bridge"]').count(), 1);
  await panel.evaluate(async (el) => {
    el.hass = { ...el.hass, user: { id: 'other', is_admin: true } };
    await el.updateComplete;
  });
  assert.equal(await search.inputValue(), '');
  await panel.evaluate(async (el) => {
    el.route = { path: '/music' };
    await el.updateComplete;
  });
  assert.match(await panel.getByRole('status').innerText(), /Zvuk доступен/);
  assert.equal(await panel.locator('a[href="/sboom"]').count(), 0);
  await panel.evaluate(async (el) => {
    el.hass = { ...el.hass, user: { id: 'guest', is_admin: false }, panels: {} };
    await el.updateComplete;
  });
  assert.equal(await panel.locator('article a').count(), 0);
  assert.deepEqual(errors, []);
});

test('old links cannot expose disabled modules and SberStack admin restriction is respected', async (t) => {
  const { page, errors } = await gallery(t);
  await page.evaluate(async () => {
    await import('/custom_components/sberstack_ui/www/panel.js?v=dev');
    const el = document.createElement('sberstack-panel');
    el.panel = { config: { modules: { sboom_ha: true, zvuk: true } } };
    el.route = { path: '/music' };
    el.hass = {
      user: { id: 'admin', is_admin: true },
      language: 'ru',
      panels: { sberstack: { config: { modules: {} } }, sboom: {}, sberhome: {}, 'sber-mqtt-bridge': {} },
    };
    document.body.replaceChildren(el);
    await el.updateComplete;
  });
  const panel = page.locator('sberstack-panel');
  const sb = panel.locator('a[href="/sboom"]');
  assert.equal(await sb.count(), 0);
  assert.equal(await panel.locator('sberstack-nav').count(), 0);
  await panel.evaluate(async (el) => {
    el.hass = { ...el.hass, user: { id: 'guest', is_admin: false } };
    await el.updateComplete;
  });
  assert.equal(await sb.count(), 0);
  assert.equal(await panel.locator('article').count(), 1);
  await panel.evaluate(async (el) => {
    el.hass = { ...el.hass, panels: { ...el.hass.panels, sberstack: { require_admin: true } } };
    await el.updateComplete;
  });
  assert.equal(await panel.locator('article').count(), 0);
  assert.deepEqual(errors, []);
});

test('a background update cannot override the last explicitly opened page', async (t) => {
  const { page } = await gallery(t);
  await page.evaluate(async () => {
    await import('/custom_components/sberstack_ui/www/panel.js?v=dev');
    const mount = async (path) => {
      const el = document.createElement('sberstack-panel');
      el.route = { path };
      el.hass = {
        user: { id: 'admin', is_admin: true },
        language: 'ru',
        panels: { sberstack: { config: { modules: { sberhome: true, sber_mqtt_bridge: true } } } },
      };
      document.body.append(el);
      await el.updateComplete;
      return el;
    };
    document.body.replaceChildren();
    const background = await mount('/bridge');
    await mount('/home');
    background.hass = { ...background.hass };
    await background.updateComplete;
    await mount('/');
  });
  assert.equal(await page.locator('sberstack-panel').last().getByRole('heading').innerText(), 'Салют');
});
