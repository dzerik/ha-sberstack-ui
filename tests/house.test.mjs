import assert from 'node:assert/strict';
import test from 'node:test';
import { gallery } from './browser.mjs';

test('Салют открывается при блокировке log-view.js и регистрирует прежний тег журнала', async t => {
  const { page, errors } = await gallery(t, {blank:true});
  await page.route(/\/log-view\.js(?:\?|$)/, route => route.abort('blockedbyclient'));
  const registered = await page.evaluate(async () => {
    await import('/custom_components/sberstack_ui/www/house/index.js?v=filtered');
    return ['sberstack-house', 'sberstack-house-log-view'].map(tag => Boolean(customElements.get(tag)));
  });
  assert.deepEqual(registered, [true, true]);
  assert.deepEqual(errors, []);
});

async function open(t, pageName = 'home') {
  const { page, errors } = await gallery(t, {blank:true});
  t.after(() => assert.deepEqual(errors, []));
  const requests = [];
  page.on('request', request => requests.push(new URL(request.url())));
  await page.evaluate(async pageName => {
    await import('/custom_components/sberstack_ui/www/house/index.js?v=house');
    window.calls = [];
    window.stops = [];
    window.finish = [];
    window.live = {};
    window.house = document.createElement('sberstack-house');
    window.lamp = {device_id:'lamp', category:'light', name:'Лампа', home_id:'one',
      room_id:'k', room_name:'Кухня', enabled:true, entity_count:1, icon_field:'photo'};
    house.hass = {
      language:'ru', user:{id:'a', is_admin:true}, states:{}, areas:{},
      connection:{
        async subscribeMessage(fn, {type}) {
          calls.push({type});
          live[type] = fn;
          return new Promise(resolve => finish.push(() => resolve(() => stops.push(type))));
        },
      },
      async callWS(request) {
        calls.push(request);
        switch (request.type) {
          case 'sberhome/get_devices': return {devices:[lamp]};
          case 'sberhome/get_homes': return {homes:[{id:'one',name:'Квартира'}, {id:'two',name:'Дача'}]};
          case 'sberhome/device_detail': return {...lamp,raw_payload: {images:{photo:'https://remote.invalid/lamp.png'}}};
          case 'sberhome/device_image': throw new Error('недоступно');
          case 'sberhome/get_status': return {version:'7.0.0'};
          case 'sberhome/device_write_schema': return {fields:[]};
          default: return {};
        }
      },
      async callService(domain, service, data) { calls.push({type:domain+'.'+service,data}); },
    };
    house.page = pageName;
    house.route = {path:pageName === 'home' ? '/home' : '/diagnostics/home'};
    document.body.append(house);
  }, pageName);
  return {page, requests};
}

const tab = (page, name) => page.getByRole('tab', {name,exact:true});
const button = (page, name) => page.getByRole('button', {name,exact:true});

test('Дом загружает весь граф одной версии, сохраняет фильтры в рамках пользователя и проверяет права', async t => {
  const {page, requests} = await open(t);
  await button(page, 'Лампа').waitFor();
  for (const width of [320,360,450,1280]) {
    await page.setViewportSize({width,height:800});
    await page.evaluate(() => new Promise(requestAnimationFrame));
    assert.deepEqual(await page.getByRole('tablist').evaluateAll(lists =>
      lists.map(node => node.getAttribute('aria-orientation'))), ['horizontal']);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), String(width));
    const search = await page.getByRole('searchbox').boundingBox();
    const category = await page.locator('sberstack-house-device-picker select').boundingBox();
    const first = await button(page, 'Лампа').boundingBox();
    if (width <= 360) {
      assert.ok(category.y > search.y, 'Категории на второй строке');
      assert.ok(first.y < 350, 'Список устройств виден на первом экране телефона');
    } else if (width >= 1000) {
      assert.ok(Math.abs(search.y - category.y) < 10, 'Фильтры в одной строке');
      assert.ok(first.x < 140, 'Таблица не сдвинута лишней боковой панелью');
    }
  }
  const homes = page.locator('sberstack-house-home-switcher select');
  await homes.selectOption('two');
  await button(page,'Лампа').waitFor({state:'detached'});
  await homes.selectOption('one');
  await button(page,'Лампа').click();
  await tab(page,'Подключение').waitFor();
  assert.ok(requests.length > 10);
  assert.deepEqual(requests.filter(url => url.origin !== 'http://ui.test' || url.search !== '?v=house'), []);
  assert.ok(await page.evaluate(() => calls.some(r => r.type === 'sberhome/device_image' &&
    r.device_id === 'lamp' && r.field === 'photo' && !r.url)));
  await page.evaluate(() => { house.hass = {...house.hass, user:{id:'guest',is_admin:false}}; });
  await page.getByRole('tablist').first().waitFor({state:'detached'});
  assert.equal(await page.locator('sberstack-house-device-modal').count(),0);
  const count = await page.evaluate(() => calls.length);
  await page.evaluate(() => { house.hass = {...house.hass}; });
  assert.equal(await page.evaluate(() => calls.length),count);
  await page.evaluate(() => { house.hass = {...house.hass, user:{id:'b',is_admin:true}}; });
  await button(page,'Лампа').waitFor();
  assert.equal(await homes.inputValue(), '__all__');
  assert.equal(await page.locator('sberstack-house-device-modal').count(),0);
});

test('Одна подписка на каждый журнал, повтор только после подтверждения, поздние подписки закрываются', async t => {
  const {page} = await open(t,'diagnostics');
  await page.waitForFunction(() => finish.length >= 4);
  assert.equal(await page.evaluate(() => finish.length),4);
  await page.evaluate(() => live['sberhome/subscribe_messages']({snapshot:[{
    direction:'in',device_id:'lamp',ts:42,topic:'STATE',payload:{device_id:'lamp'},
  }]}));
  await button(page,'Повторить').click();
  await page.getByRole('dialog').getByText(/lamp/).first().waitFor();
  const replays = () => page.evaluate(() => calls.filter(c => c.type === 'sberhome/replay_ws_message').length);
  assert.equal(await replays(),0);
  await button(page,'Отмена').click();
  assert.equal(await replays(),0);
  await button(page,'Повторить').click();
  await button(page,'Подтвердить действие').click();
  assert.equal(await replays(),1);
  await tab(page,'Отладка').click();
  await page.evaluate(() => finish.forEach(done => done()));
  assert.equal(await page.evaluate(() => new Set(stops).size),4);
});

test('Отладка называет получателя, отмена не отправляет команду, подтверждение отправляет одну', async t => {
  const {page} = await open(t,'diagnostics');
  await tab(page,'Отладка').click();
  await page.getByRole('combobox', {name:'Устройство',exact:true}).selectOption('lamp');
  await tab(page,'Отправка команды').click();
  const state = [{key:'on_off',type:'BOOL',bool_value:true}];
  await page.getByRole('textbox',{name:/JSON команды/}).fill(JSON.stringify(state));
  await button(page,'Отправить').click();
  await page.getByRole('dialog').getByText(/Лампа/).waitFor();
  await button(page,'Отмена').click();
  const sent = () => page.evaluate(() => calls.filter(c => c.type === 'sberhome.send_raw_command'));
  assert.deepEqual(await sent(),[]);
  await button(page,'Отправить').click();
  await button(page,'Подтвердить').click();
  assert.deepEqual(await sent(),[{type:'sberhome.send_raw_command',data:{device_id:'lamp',state}}]);
});
