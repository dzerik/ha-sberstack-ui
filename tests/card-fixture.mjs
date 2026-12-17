import { gallery } from './browser.mjs';
export async function setup(t) {
  const { page, errors } = await gallery(t, { blank: true });
  await page.evaluate(async () => {
    document.body.replaceChildren();
    window.url = '/custom_components/sberstack_ui/www/';
    await import(url + 'cards.js');
    window.calls = [];
    window.ha = {
      language: 'ru',
      user: { id: 'u', is_admin: true },
      states: {},
      entities: {},
      devices: {},
      areas: {},
      services: {},
      panels: {},
      callService: async (...a) => calls.push(a),
    };
    window.add = (kind, config = {}, hass = ha) => {
      const tag = 'sberstack-' + kind;
      const card = document.createElement(tag);
      card.setConfig({ type: 'custom:' + tag, ...config });
      card.hass = hass;
      document.body.append(card);
      return card;
    };
    window.entity = (id, name, platform, attrs = {}, state = 'on', registry = {}) => {
      ha.entities[id] = { entity_id: id, platform, ...registry };
      ha.states[id] = { entity_id: id, state, attributes: { friendly_name: name, ...attrs } };
    };
  });
  t.after(() => {
    if (errors.length) throw Error(errors.join('\n'));
  });
  return page;
}
