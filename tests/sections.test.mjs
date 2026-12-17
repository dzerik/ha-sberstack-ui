import test from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './card-fixture.mjs';

async function sections(t) {
  const page = await setup(t);
  await page.evaluate(async () => {
    await import(url + 'panel.js');
    document.body.style = 'margin:0;font:16px Roboto,Arial;background:#f4f7f6;height:100dvh';
    const css = document.createElement('style');
    css.textContent = 'ha-menu-button {display:inline-block;width:48px;height:40px}';
    document.head.append(css);
    ha.connection = { connected: true };
    ha.panels.sberstack = { config: { modules: { sberhome: true, sber_mqtt_bridge: true } } };
    const lamp = {
      device_id: 'lamp',
      name: 'Лампа',
      room_id: 'k',
      room_name: 'Кухня',
      home_id: 'one',
      enabled: true,
      entity_count: 2,
      category: 'light',
    };
    const relay = {
      entity_id: 'switch.desk',
      name: lamp.name,
      room: lamp.room_name,
      features: ['on_off'],
      sber_category: 'relay',
      is_online: true,
      state: 'on',
    };
    window.replies = {
      'sberhome/get_status': { version: '7.0.1', ws: { connected: true } },
      'sberhome/get_devices': {
        devices: [lamp, { ...lamp, device_id: 'boom', category: 'sber_speaker', name: 'SberBoom' }],
      },
      'sberhome/get_homes': {
        homes: [
          { id: 'one', name: 'Квартира', device_count: 2 },
          { id: 'two', name: 'Загородный дом с длинным названием', device_count: 0 },
        ],
      },
      'sber_mqtt_bridge/status': { version: '2.0.0', phase: 'ready', connected: true },
      'sber_mqtt_bridge/devices': {
        devices: [
          relay,
          { ...relay, entity_id: 'light.hall', sber_category: 'light', name: 'Свет в прихожей' },
        ],
        total: 2,
        cloud_known_count: 2,
        acknowledged_count: 1,
      },
      'sber_mqtt_bridge/list_categories': { categories: [{ id: 'relay' }, { id: 'light' }] },
    };
    ha.callWS = async ({ type }) => {
      calls.push(type);
      if (type.endsWith('/capabilities'))
        return {
          version: 1,
          ready: true,
          features: [type.startsWith('sberhome') ? 'home' : 'bridge', 'diagnostics'],
        };
      await window.pending;
      return replies[type] ?? {};
    };
    window.panel = document.createElement('sberstack-panel');
    panel.hass = ha;
    panel.route = { path: '/home' };
    document.body.append(panel);
  });
  return page;
}

async function open(page, id) {
  await page.evaluate((id) => {
    panel.route = { path: '/' + id };
  }, id);
  await page.getByRole('heading', { name: id === 'home' ? 'Салют' : 'MQTT Bridge', exact: true }).waitFor();
  await page
    .locator(id === 'home' ? '.row-clickable' : 'sberstack-gate-entity-row')
    .first()
    .waitFor();
}

const layers = [
  '.section-header',
  '.section-refresh',
  '[role=tablist]',
  '[role=tab]:first-child',
  '[role=tab]:last-child',
  '.metrics',
  '.list-filters',
  'input[type=search]',
  '.list-filters select',
  '.list-actions',
];
async function geometry(page, ids = layers) {
  return Object.fromEntries(
    await Promise.all(
      ids.map(async (id) => {
        const rect = await page.locator(id).first().boundingBox();
        assert.ok(rect, id);
        return [id, Object.values(rect).map(Math.round)];
      }),
    ),
  );
}

test('Салют и MQTT Bridge занимают одну сетку при переходе по старым адресам', async (t) => {
  const page = await sections(t);
  for (const width of [320, 360, 480, 555, 768, 820, 980, 1024, 1280, 1390, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    let before;
    for (const id of ['home', 'bridge']) {
      await open(page, id);
      const positions = await geometry(page);
      const row = await page
        .locator(id === 'home' ? '.row-clickable' : 'sberstack-gate-entity-row')
        .first()
        .boundingBox();
      positions.row = [Math.round(row.y)];
      positions.columns = await page
        .locator('.table-wrapper th')
        .evaluateAll((nodes) => nodes.map((el) => [el.offsetLeft, el.offsetWidth]));
      assert.equal(positions.columns.length, 8);
      assert.equal(await page.locator('.table-wrapper td.cell-name').count(), 2);
      assert.ok(
        await page.locator('.list-actions').evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
        String(width),
      );
      if (before) assert.deepEqual(positions, before, String(width));
      before = positions;
      assert.ok(row.y < 400, JSON.stringify(row));
      assert.ok(
        await page.locator('sberstack-panel').evaluate((p) => p.scrollWidth <= p.clientWidth),
        String(width),
      );
      assert.equal(await page.getByRole('tablist').getAttribute('aria-orientation'), 'horizontal');
      assert.ok(
        await page.getByRole('tablist').evaluate((p) => p.scrollWidth <= p.clientWidth + 1),
        String(width),
      );
    }
  }
});

test('Фильтры и действия остаются на месте во время обновления и при ошибке', async (t) => {
  const page = await sections(t);
  for (const id of ['home', 'bridge']) {
    await open(page, id);
    const before = await geometry(page);
    const category = page.locator('.list-filters select');
    await category.selectOption('light');
    await page.getByRole('searchbox').fill('нет совпадений');
    await page.evaluate(() => {
      window.pending = new Promise((r) => (window.finish = r));
    });
    await page.locator('.section-refresh').click();
    assert.deepEqual(await geometry(page), before);
    await page.evaluate(() => {
      finish();
      window.pending = null;
    });
    const host = page.locator(id === 'home' ? 'sberstack-house' : 'sberstack-gate-view');
    await host.evaluate(async (el) => {
      await el._fetchAll();
      el._error = 'Временная ошибка соединения';
    });
    await page.getByText('Временная ошибка соединения').waitFor();
    assert.equal(await category.inputValue(), 'light');
    assert.equal(await page.getByRole('searchbox').inputValue(), 'нет совпадений');
    assert.deepEqual(await geometry(page), before);
    await page.getByRole('searchbox').fill('');
    assert.equal(
      await page.locator(id === 'home' ? '.row-clickable' : 'sberstack-gate-entity-row').count(),
      1,
    );
  }
});

test('Одинаковые кнопки настроек и нейтральный фон при светлой и тёмной темах', async (t) => {
  const page = await sections(t);
  for (const [width, card, ink] of [
    [320, '#fff', '#222'],
    [1280, '#202020', '#eee'],
  ]) {
    await page.setViewportSize({ width, height: 800 });
    await page.evaluate(
      ([card, ink]) => {
        for (const [name, value] of Object.entries({
          'primary-background-color': '#eeccff',
          'card-background-color': card,
          'primary-text-color': ink,
        })) {
          panel.style.setProperty('--' + name, value);
        }
      },
      [card, ink],
    );
    let first;
    for (const id of ['home', 'bridge']) {
      await open(page, id);
      const color = await page.locator('sberstack-panel').evaluate((p) => {
        const ctx = document.createElement('canvas').getContext('2d');
        ctx.fillStyle = getComputedStyle(p).backgroundColor;
        ctx.fillRect(0, 0, 1, 1);
        return Array.from(ctx.getImageData(0, 0, 1, 1).data);
      });
      assert.equal(new Set(color.slice(0, 3)).size, 1);
      await page.getByRole('tab', { name: 'Настройки', exact: true }).click();
      await page.locator('.settings-actions').waitFor();
      const positions = await geometry(page, [
        '.settings-actions',
        '.settings-actions .primary',
        '.settings-actions .read-settings',
      ]);
      if (first) assert.deepEqual(positions, first);
      first = positions;
      await page.evaluate(() => (calls.length = 0));
      await page.locator('.read-settings').click();
      assert.ok(
        await page.evaluate(
          () =>
            calls.some((c) => c.endsWith('/get_settings')) && !calls.some((c) => c.endsWith('force_refresh')),
        ),
      );
      assert.ok(await page.locator('sberstack-panel').evaluate((p) => p.scrollWidth <= p.clientWidth));
    }
  }
});

test('Копирование ID не открывает карточку и сохраняет ширину колонки', async (t) => {
  const page = await sections(t);
  await page.evaluate(() => {
    window.saved = [];
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (text) => saved.push(text) } });
  });
  for (const id of ['home', 'bridge']) {
    await open(page, id);
    const cell = page.locator('.cell-name').first(),
      code = await cell.locator('code').textContent();
    const button = cell.getByRole('button', { name: 'Копировать ID ' + code, exact: true });
    const copy = cell.locator('sberstack-copy-button');
    const oldSize = await copy.boundingBox();
    const before = await cell.boundingBox();
    assert.equal((await button.innerText()).trim(), '');
    const glyph = button.locator('svg path');
    const icon = await glyph.getAttribute('d');
    await button.press('Enter');
    assert.equal(await page.evaluate(() => saved.at(-1)), code);
    assert.equal(await button.getAttribute('title'), 'Скопировано');
    assert.notEqual(await glyph.getAttribute('d'), icon);
    assert.deepEqual(await cell.boundingBox(), before);
    assert.deepEqual(await copy.boundingBox(), oldSize);
    assert.equal(await page.getByRole('dialog').count(), 0);
    assert.equal(await page.evaluate(() => calls.filter((s) => s.endsWith('/device_detail')).length), 0);
  }
});

test('Устаревший ответ MQTT не возвращает предыдущие имена', async (t) => {
  const p = await sections(t);
  await open(p, 'bridge');
  const view = p.locator('sberstack-gate-view');
  await view.evaluate(async (el) => {
    const fallback = ha.callWS;
    let resolve;
    ha.callWS = async (m) => (m.type.endsWith('/devices') ? new Promise((r) => (resolve = r)) : fallback(m));
    const old = el._fetchAll();
    await el.updateComplete;
    if (!el.shadowRoot.querySelector('.section-refresh').disabled) throw Error('refresh during load');
    ha.callWS = fallback;
    await el._fetchAll();
    resolve({ devices: [] });
    await old;
  });
  assert.equal(await p.locator('sberstack-gate-entity-row').count(), 2);
});
