import test from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './card-fixture.mjs';
import { sections } from '../custom_components/sberstack_ui/www/model.js';

test('administrators with only SBoom can open diagnostics', () => {
  const modules = { sboom_ha: true };
  assert.ok(sections({ admin: true, modules }).includes('diagnostics'));
  assert.ok(!sections({ admin: false, modules }).includes('diagnostics'));
});

test('system report shows loaded versions and both sides without private data', async (t) => {
  const page = await setup(t);
  await page.setViewportSize({ width: 320, height: 800 });
  await page.evaluate(async () => {
    await import(url + 'panel.js?v=check');
    ha.config = { version: '2026.12.2' };
    ha.connection = { connected: true };
    ha.panels.sberstack = { config: { version: '1.10.0rc3', modules: { sboom_ha: true } } };
    ha.callWS = async (msg) => {
      calls.push(msg);
      if (msg.type === 'sboom/capabilities') return { version: 1, ready: true, features: ['music'] };
      if (msg.type !== 'manifest/get') throw Error('unexpected command');
      if (msg.integration === 'zvuk') throw { code: 'not_found' };
      if (msg.integration === 'sber_mqtt_bridge') throw Error('sensitive error');
      return { domain: msg.integration, version: msg.integration === 'sboom_ha' ? '1.2.0-beta.16' : '7.1.0rc1' };
    };
    for (const side of ['left', 'right']) {
      entity('media_player.secret_' + side, 'Private room ' + side, 'sboom_ha', {
        stereo_pair_status: 'incomplete', stereo_pair_channel: side, stereo_pair_active: true,
        stereo_pair_device: side === 'left' ? 'secret-serial' : null,
        stereo_playback_block_reason: 'sensitive reason', media_title: 'private song',
      }, 'idle');
    }
    window.panel = document.createElement('sberstack-panel');
    panel.hass = ha;
    panel.route = { path: '/diagnostics/system' };
    document.body.append(panel);
  });
  const el = page.locator('sberstack-system');
  await el.getByText('1.2.0-beta.16', {exact:true}).waitFor({ timeout: 3500 });
  const report = await el.locator('sberstack-copy-button').evaluate((button) => button.value);
  for (const part of ['2026.12.2', '1.10.0rc3', '1.2.0-beta.16', '7.1.0rc1', 'incomplete', 'left', 'right']) {
    assert.ok(report.includes(part), part);
  }
  assert.doesNotMatch(report, /secret|sensitive|private|media_player/i);
  assert.match(await el.evaluate((host) => host.shadowRoot.textContent), /не передала идентификатор/i);
  assert.match(await el.evaluate((host) => host.shadowRoot.textContent), /не установлена/i);
  assert.match(await el.evaluate((host) => host.shadowRoot.textContent), /не удалось/i);
  assert.ok(await el.evaluate((node) => node.scrollWidth <= node.clientWidth + 1));
  assert.equal(await page.evaluate(() => calls.filter((c) => c.type === 'manifest/get').length), 4);
  await page.evaluate(() => {
    panel.hass = { ...ha, user: { id: 'guest', is_admin: false } };
  });
  await el.waitFor({state:'detached', timeout:2500});
});

test('an absent common player and a visible pair have different next steps', async (t) => {
  const page = await setup(t);
  await page.evaluate(async () => {
    await import(url + 'system/index.js');
    ha.connection = { connected: true };
    ha.callWS = async ({integration}) => ({domain: integration, version:'1.0.0'});
    window.view = document.createElement('sberstack-system');
    const members = ['media_player.a','media_player.b'];
    for (const id of members) entity(id, id, 'sboom_ha', {
      stereo_pair_status: 'confirmed', stereo_members: members,
    }, 'idle');
    view.hass = ha;
    document.body.append(view);
  });
  const el = page.locator('sberstack-system');
  await el.getByRole('link', {name:'Открыть сущности'}).waitFor({timeout:2000});
  await page.evaluate(() => {
    entity('media_player.pair', 'Пара', 'sboom_ha', {
      stereo_members: ['media_player.b', 'media_player.a'], pair_id: 'pair-secret'
    }, 'idle');
    view.hass = {...ha};
  });
  await el.getByRole('link').waitFor({state:'detached',timeout:2000});
  assert.match(await el.evaluate((host) => host.shadowRoot.textContent), /общий плеер доступен/i);
});

test('confirmed pair reports playback blocks without leaking arbitrary reasons', async t => {
  const page = await setup(t);
  await page.evaluate(async () => {
    await import(url + 'system/index.js');
    ha.connection = { connected: true };
    ha.callWS = async ({integration}) => ({domain: integration, version:'1.0.0'});
    window.view = document.createElement('sberstack-system');
    const members = ['media_player.a','media_player.b'];
    for (const id of members) entity(id, id, 'sboom_ha', {
      stereo_pair_status: 'confirmed', stereo_members: members,
    }, 'idle');
    window.setBlocked = (code) => {
      entity('media_player.pair', 'Пара', 'sboom_ha', {
        stereo_members: members, pair_id:'pair-secret', stereo_playback_blocked: !!code,
        stereo_playback_block_code: code, stereo_playback_block_reason: 'private'
      }, 'idle');
      view.hass = {...ha};
      return view.updateComplete.then(() => null);
    };
    setBlocked('stereo_partner_stale');
    document.body.append(view);
  });
  const el = page.locator('sberstack-system');
  const copy = el.locator('sberstack-copy-button');
  const report = () => copy.evaluate(b => b.value);
  await el.locator('article').first().waitFor({timeout:3000});
  assert.match(await el.locator('article p').first().innerText(), /запуск заблокирован/i);
  assert.match(await report(), /player=blocked code=stereo_partner_stale/);
  await page.evaluate(() => setBlocked('secret-code'));
  assert.doesNotMatch(await report(), /available|secret|private/);
  assert.match(await report(), /player=blocked/);
  await page.evaluate(() => setBlocked(null));
  assert.match(await report(), /player=available/);
});
