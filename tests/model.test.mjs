import test from 'node:test';
import assert from 'node:assert/strict';
import { sections, selectPage } from '../custom_components/sberstack_ui/www/model.js';

test('16 configurations, two roles', () => {
  for (let mask = 0; mask < 16; mask++)
    for (const admin of [false, true]) {
      const ids = sections({
        admin,
        modules: {
          sboom_ha: Boolean(mask & 1),
          zvuk: Boolean(mask & 2),
          sberhome: Boolean(mask & 4),
          sber_mqtt_bridge: Boolean(mask & 8),
        },
      });
      assert.equal(ids.includes('music'), Boolean(mask & 3));
      assert.equal(ids.includes('home'), admin && Boolean(mask & 4));
      assert.equal(ids.includes('bridge'), admin && Boolean(mask & 8));
      assert.equal(ids.length, new Set(ids).size);
      if (!admin) assert.ok(!['home', 'bridge'].includes(selectPage(ids, '/bridge', 'home')));
    }
});
test('route takes precedence, stale destinations disappear', () => {
  const ids = ['overview', 'music', 'home'];
  assert.equal(selectPage(ids, '/sberstack/music?view=1', 'home'), 'music');
  assert.equal(selectPage(ids, '/overview', 'music'), 'overview');
  assert.deepEqual(sections({ admin: true }), ['overview']);
  assert.equal(selectPage(ids, '/music', 'home'), 'music');
  assert.equal(selectPage(ids, '/', 'home'), 'home');
  assert.equal(selectPage(ids, '/bridge', 'bridge'), 'overview');
  assert.equal(selectPage(['overview', 'music'], '/', 'bridge'), 'music');
  assert.equal(selectPage(['overview'], '/music', 'music'), 'overview');
});
