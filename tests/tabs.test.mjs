import test from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './card-fixture.mjs';

test('nested tab lists remain vertical on phone and desktop and activate only on explicit input', async (t) => {
  const p = await setup(t);
  await p.evaluate(() => {
    function make(label) {
      const el = document.createElement('sberstack-tabs');
      el.label = label;
      el.items = [
        { id: 'one', label: 'Первый' },
        { id: 'two', label: 'Второй' },
      ];
      el.current = 'one';
      el.addEventListener('sberstack-tab', (e) => {
        if (e.target !== el) return;
        calls.push([label, e.detail.id]);
        el.current = e.detail.id;
      });
      return el;
    }
    const outer = make('Раздел');
    const inner = make('Подраздел');
    inner.slot = 'one';
    outer.append(inner);
    const content = document.createElement('p');
    content.slot = 'two';
    content.textContent = 'Выбор подтверждён';
    inner.append(content);
    document.body.append(outer);
  });
  await p.waitForFunction(() => customElements.get('sberstack-tabs'), null, { timeout: 1200 });
  for (const width of [320, 450, 1250]) {
    await p.setViewportSize({ width, height: 820 });
    for (const name of ['Раздел', 'Подраздел']) {
      const list = p.getByRole('tablist', { name, exact: true });
      assert.equal(await list.getAttribute('aria-orientation'), 'vertical');
      const tabs = list.getByRole('tab');
      const a = await tabs.first().boundingBox(),
        b = await tabs.last().boundingBox();
      assert.equal(a.x, b.x);
      assert.ok(b.y >= a.y + a.height);
      assert.ok(a.height >= 44);
    }
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
  const tabs = p.getByRole('tablist', { name: 'Подраздел' }).getByRole('tab');
  await tabs.first().focus();
  for (const [key, i] of [
    ['ArrowDown', 1],
    ['Home', 0],
    ['ArrowUp', 1],
    ['ArrowDown', 0],
    ['End', 1],
  ]) {
    await p.keyboard.press(key);
    assert.ok(await tabs.nth(i).evaluate((b) => b.matches(':focus')));
  }
  assert.deepEqual(await p.evaluate(() => calls), []);
  await p.keyboard.press('Enter');
  await p.getByText('Выбор подтверждён').waitFor();
  assert.deepEqual(await p.evaluate(() => calls), [['Подраздел', 'two']]);
  assert.equal(await tabs.last().getAttribute('aria-selected'), 'true');
  assert.ok(
    await tabs
      .last()
      .evaluate(
        (b) =>
          b.getRootNode().getElementById(b.getAttribute('aria-controls')).getAttribute('aria-labelledby') ===
          b.id,
      ),
  );
  await p.keyboard.press('ArrowUp');
  await p.keyboard.press('Space');
  assert.equal(await p.getByText('Выбор подтверждён').isVisible(), false);
});
test('one choice keeps content and removes the redundant tab strip', async (t) => {
  const p = await setup(t);
  await p.evaluate(() => {
    const el = document.createElement('sberstack-tabs');
    el.items = [{ id: 'one', label: 'Единственная' }];
    el.current = 'one';
    const text = document.createElement('p');
    text.slot = 'one';
    text.textContent = 'Содержимое';
    el.append(text);
    document.body.append(el);
  });
  assert.equal(await p.getByRole('tablist').count(), 0);
  assert.ok(await p.getByText('Содержимое').isVisible());
});
test('editor and dashboard picker use one focus, border, radius and height', async (t) => {
  const p = await setup(t);
  await p.evaluate(async () => {
    await import(url + 'panel.js');
    entity('media_player.home', 'Колонка', 'sboom_ha');
    ha.panels.sberstack = { config: { modules: { sboom_ha: true } } };
    ha.callWS = async () => [{ title: 'Home', mode: 'storage', url_path: 'my-home' }];
    const el = document.createElement('sberstack-panel');
    el.hass = ha;
    el.route = { path: '/music' };
    document.body.append(el);
  });
  await p.getByLabel('Сущность').selectOption('media_player.home');
  await p.getByRole('button', { name: 'Добавить на дашборд' }).click();
  const geometry = (el) => {
    const c = getComputedStyle(el);
    return [c.height, c.borderRadius, c.borderColor, c.padding, c.fontSize];
  };
  const a = await p.getByLabel('Сущность').evaluate(geometry);
  const b = await p.getByLabel('Дашборд', { exact: true }).evaluate(geometry);
  assert.deepEqual(a, b);
  assert.ok(parseFloat(a[0]) >= 44);
});

test('music keeps one target and per-tab editor settings on changes but not across users', async (t) => {
  const p = await setup(t);
  await p.evaluate(async () => {
    await import(url + 'panel.js');
    entity('media_player.home', 'Колонка', 'sboom_ha');
    const el = (window.panel = document.createElement('sberstack-panel'));
    el.route = { path: '/music' };
    window.change = (modules, user = ha.user) => {
      el.hass = { ...ha, user, panels: { sberstack: { config: { modules } } } };
    };
    change({ sboom_ha: true });
    document.body.append(el);
  });
  await p.getByLabel('Сущность').selectOption('media_player.home');
  await p.getByLabel('Название').fill('Личный плеер');
  await p.getByRole('tab', { name: 'Поиск' }).click();
  await p.evaluate(() => change({ sboom_ha: true, zvuk: true }));
  assert.equal(await p.getByLabel('Название').inputValue(), '');
  assert.equal(await p.locator('a[href="/sberstack/music"]').count(), 1);
  await p.evaluate(() => change({ zvuk: true }));
  assert.equal(await p.getByRole('tab', { name: 'Колонка' }).count(), 0);
  assert.equal(await p.getByRole('tab', { name: 'Каталог' }).count(), 1);
  await p.getByRole('tab', {name:'Плеер'}).click();
  assert.equal(await p.getByLabel('Сущность').inputValue(), 'media_player.home');
  assert.equal(await p.getByLabel('Название').inputValue(), 'Личный плеер');
  await p.evaluate(() => change({ sboom_ha: true, zvuk: true }, { id: 'guest', is_admin: false }));
  assert.equal(await p.getByLabel('Сущность').inputValue(), '');
  assert.equal(await p.getByLabel('Название').inputValue(), '');
  await p.evaluate(() => change({}));
  assert.equal(await p.locator('a[href="/sberstack/music"]').count(), 0);
  assert.deepEqual(await p.evaluate(() => calls), []);
});

test('phone opens primary navigation as a vertical list without hiding the active block', async (t) => {
  const p = await setup(t);
  await p.setViewportSize({ width: 360, height: 800 });
  await p.evaluate(async () => {
    await import(url + 'panel.js');
    ha.panels.sberstack = { config: { modules: { sboom_ha: true, sberhome: true, sber_mqtt_bridge: true } } };
    const panel = document.createElement('sberstack-panel');
    panel.route = { path: '/music' };
    panel.hass = ha;
    document.body.append(panel);
  });
  const button = p.getByRole('button', { name: /Разделы/ });
  assert.equal(await button.count(), 1);
  assert.equal(await button.getAttribute('aria-expanded'), 'false');
  await button.click();
  const links = p.getByRole('navigation').getByRole('link');
  assert.equal(await links.count(), 5);
  const boxes = await links.evaluateAll((items) => items.map((i) => i.getBoundingClientRect()));
  assert.ok(boxes.every((b, i) => !i || b.top >= boxes[i - 1].bottom));
  await button.click();
  assert.ok(await p.getByRole('tab', { name: 'Плеер' }).isVisible());
});
