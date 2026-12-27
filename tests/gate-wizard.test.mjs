/** Мастер экспорта в Chromium. Все команды моста обрабатывает тестовый HA. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { gallery } from './browser.mjs';

const CHANNELS = [1, 2, 3].map((n) => `light.tz3000_09gto2zn_ts0013_channel_${n}`);

async function wizard(t) {
  const { page, errors } = await gallery(t, { blank: true });
  t.after(() => assert.deepEqual(errors, []));
  await page.setViewportSize({ width: 360, height: 780 });
  await page.evaluate(async (ids) => {
    await import('/custom_components/sberstack_ui/www/gate/components/sber-wizard.js?v=1');
    const wizard = document.createElement('sberstack-gate-wizard');
    const channels = ids.map((entity_id, i) => ({
      entity_id,
      friendly_name: 'Клавиша ' + (i + 1),
      domain: 'light',
    }));
    const group = {
      device_id: 'tuya',
      name: 'Выключатель',
      manufacturer: 'Tuya',
      model: 'TS0013',
      primary: channels[0],
      primary_alternatives: [
        ...channels.slice(1),
        { entity_id: 'light.indicator', friendly_name: 'Подсветка', manual_reason: 'config' },
      ],
      linked_native: [],
      linked_compatible: [],
      unsupported: [],
      accepted_roles: [],
    };
    window.added = [];
    wizard.hass = {
      language: 'ru',
      states: {},
      callWS: async (request) => {
        switch (request.type.split('/').pop()) {
          case 'list_categories':
            return {
              categories: [{ group: 'a', id: 'light', label: 'Свет' }],
              groups: [{ id: 'a', label: 'Управление' }],
            };
          case 'list_devices_for_category':
            return { devices: [group] };
          case 'add_ha_device':
            window.added.push(request);
            return { success: true };
          default:
            throw Error(request.type);
        }
      },
    };
    document.body.append(wizard);
    await wizard.show();
  }, CHANNELS);
  return page;
}

async function chooseCategory(t) {
  const page = await wizard(t);
  await page.getByRole('radio', { name: 'Свет' }).click();
  await page.locator('.dialog-footer .btn-primary').click();
  return page;
}

async function selection(t) {
  const page = await wizard(t);
  await page.evaluate(() => {
    const element = document.querySelector('sberstack-gate-wizard');
    const original = element.hass.callWS;
    const channel = {
      area: 'Кухня',
      area_id: 'kitchen',
      device: 'Двойное реле',
      category: 'light',
      entity_labels: [],
      device_labels: ['home'],
      area_labels: ['floor'],
    };
    const channels = [
      {
        ...channel,
        name: 'Стол',
        entity_id: 'light.desk',
        entity_labels: ['home'],
        revision: '1'.repeat(64),
      },
      { ...channel, name: 'Фартук', entity_id: 'light.wall', revision: '2'.repeat(64) },
      {
        ...channel,
        name: 'Индикатор',
        entity_id: 'light.led',
        manual_reason: 'config',
        revision: '3'.repeat(64),
      },
      {
        ...channel,
        name: 'Влажность',
        category: 'sensor_air',
        entity_id: 'sensor.humidity',
        telemetry: true,
        area: 'Ванная',
        area_id: 'bath',
        area_labels: [],
        device_labels: [],
        revision: '4'.repeat(64),
      },
    ];
    window.listCalls = 0;
    element.hass.callWS = async (msg) => {
      if (msg.type.endsWith('/list_selection')) {
        window.listCalls++;
        return { kept: 43, labels: { home: 'В Салют', floor: 'Первый этаж' }, channels };
      }
      if (msg.type.endsWith('/add_selection')) {
        window.added.push(msg);
        if (window.stale) throw { code: 'selection_changed' };
        return { added: Object.keys(msg.selection) };
      }
      return original(msg);
    };
    element.addEventListener('wizard-complete', (e) => (window.completed = e.detail.added_entity_ids));
  });
  return page;
}

async function linked_selection(t) {
  const page = await selection(t);
  await page.evaluate(() => {
    const hass = document.querySelector('sberstack-gate-wizard').hass;
    const original = hass.callWS;
    const device = {
      area: 'Ванная',
      area_id: 'bath',
      device: 'Климат',
      device_id: 'bath-sensor',
      entity_labels: ['home'],
      device_labels: [],
      area_labels: [],
      category: 'sensor_temp',
    };
    const native = (id) => ({ native: [id], external: false, suggested: id, required: false });
    const channels = [
      {
        ...device,
        name: 'Влажность воздуха',
        entity_id: 'sensor.humidity',
        revision: 'a'.repeat(64),
        link_slots: { temperature: native('sensor.temp'), battery: native('sensor.battery') },
      },
      {
        ...device,
        name: 'Термометр',
        entity_id: 'sensor.temp',
        revision: 'b'.repeat(64),
        link_slots: {
          humidity: native('sensor.humidity'),
          battery: native('sensor.battery'),
          signal_strength: { native: [], external: true, suggested: null, required: false },
        },
      },
    ];
    const companions = {
      'sensor.temp': { ...device, name: 'Термометр', role: 'temperature', revision: '1'.repeat(64) },
      'sensor.humidity': { ...device, name: 'Влажность воздуха', role: 'humidity', revision: '2'.repeat(64) },
      'sensor.battery': { ...device, name: 'Заряд', role: 'battery', revision: '3'.repeat(64) },
      'sensor.signal': {
        device_id: 'other',
        name: 'Сигнал шлюза',
        device: 'Шлюз',
        area: 'Холл',
        role: 'signal_strength',
        revision: '4'.repeat(64),
      },
    };
    hass.callWS = async (msg) => {
      if (msg.type.endsWith('/list_selection'))
        return { kept: 43, labels: { home: 'В Салют' }, channels, companions };
      return original(msg);
    };
  });
  return page;
}

async function label_rules(t) {
  const page = await selection(t);
  await page.evaluate(() => {
    const wizard = document.querySelector('sberstack-gate-wizard');
    const original = wizard.hass.callWS;
    window.ruleSaves = [];
    wizard.hass.callWS = async (m) => {
      if (m.type.endsWith('/save_label_rules')) {
        window.ruleSaves.push(m);
        if (window.stale) throw { code: 'selection_changed' };
        return { added: ['light.desk'], removed: [] };
      }
      if (!m.type.endsWith('/preview_label_rules')) return original(m);
      const rules = m.rules || { labels: [], parents: false, excluded: [], keep: [] };
      const active = rules.labels.includes('home');
      const excluded = rules.excluded.includes('light.wall');
      const row = { labels: ['home'], reason: 'automatic', links: {} };
      return {
        base: '1',
        revision: 'a'.repeat(64),
        rules,
        labels: { home: 'В Салют', unused: 'Без устройств' },
        added: active ? (excluded ? ['light.desk'] : ['light.desk', 'light.wall']) : [],
        removed: [],
        total: active ? (excluded ? 44 : 45) : 43,
        rows: active
          ? [
              { ...row, entity_id: 'light.desk', name: 'Стол', links: { battery: 'sensor.battery' } },
              {
                ...row,
                entity_id: 'light.wall',
                platform: 'sberhome',
                name: 'Фартук',
                reason: excluded ? 'excluded' : 'automatic',
              },
              { ...row, entity_id: 'switch.status', name: 'Индикатор', reason: 'config' },
              { ...row, entity_id: 'switch.main', name: 'Насос', reason: 'manual' },
            ]
          : [],
      };
    };
  });
  await page.getByRole('tab', { name: 'Метки', exact: true }).click();
  await page.getByRole('button', { name: 'Автоэкспорт', exact: false }).click();
  return page;
}

async function finish(page) {
  await page.locator('.dialog-footer .btn-primary').click();
  await page.locator('.dialog-footer .btn-success').click();
  return page.evaluate(() => window.added.map((req) => req.primary_entity_id));
}

for (const query of [CHANNELS[2], 'кЛаВиШа 3']) {
  test(`Мастер · search selects the matching output · ${query}`, async (t) => {
    const page = await chooseCategory(t);
    await page.getByRole('searchbox').fill(query);
    assert.deepEqual(await page.locator('.device-card').count(), 1);
    await page.locator('.device-card-header').click();
    assert.deepEqual(await finish(page), [CHANNELS[2]]);
  });
}

for (const method of ['label', 'keyboard', 'checkbox']) {
  test(`Мастер · event does not reset previous selection · ${method}`, async (t) => {
    const page = await chooseCategory(t);
    await page.locator('.device-card-header').click();
    for (const name of ['Клавиша 2', 'Клавиша 3']) {
      const control = page.getByRole('checkbox', { name: name });
      if (method === 'keyboard') {
        await control.press('Space');
      } else {
        if (method === 'label') {
          await page.getByText(name, { exact: true }).click();
        } else {
          await control.click();
        }
      }
    }
    assert.deepEqual(await finish(page), CHANNELS);
  });
}

test(`Мастер · select all excludes manual options and clear prevents submit`, async (t) => {
  const page = await chooseCategory(t);
  await page.locator('.device-card-header').click();
  assert.deepEqual(await page.getByText('Подсветка', { exact: true }).count(), 0);
  await page.getByRole('button', { name: 'Снять выбор' }).click();
  assert.ok(await page.locator('.dialog-footer .btn-primary').isDisabled());
  await page.getByRole('button', { name: 'Выбрать все каналы' }).click();
  assert.deepEqual(await page.locator('.primary-option input:checked').count(), 3);
  assert.ok(
    await page.evaluate(
      "document.querySelector('sberstack-gate-wizard').shadowRoot.querySelector('.body').scrollWidth <= document.querySelector('sberstack-gate-wizard').shadowRoot.querySelector('.body').clientWidth",
    ),
  );
  assert.deepEqual(await finish(page), CHANNELS);
});

test(`Мастер · extra channel requires a deliberate choice`, async (t) => {
  const page = await chooseCategory(t);
  await page.getByRole('checkbox', { name: 'Показать служебные и скрытые' }).check();
  await page.getByRole('searchbox').fill('Подсветка');
  await page.locator('.device-card-header').click();
  assert.ok(await page.locator('.dialog-footer .btn-primary').isDisabled());
  await page.getByRole('checkbox', { name: 'Подсветка' }).check();
  assert.deepEqual(await finish(page), ['light.indicator']);
});

test(`Мастер · hidden choices never submit and all only checks real channels`, async (t) => {
  const page = await chooseCategory(t);
  const show = page.getByRole('checkbox', { name: 'Показать служебные и скрытые' });
  await show.check();
  await page.getByRole('button', { name: 'Выключатель' }).press('Enter');
  await page.getByRole('button', { name: 'Выбрать все каналы' }).click();
  const extra = page.getByRole('checkbox', { name: 'Подсветка' });
  assert.equal(await extra.isChecked(), false);
  await extra.check();
  await show.uncheck();
  assert.deepEqual(await extra.count(), 0);
  assert.deepEqual(await finish(page), CHANNELS);
});

for (const width of [320, 1024]) {
  test(`Мастер · channel identity and edits survive navigation · ${width}`, async (t) => {
    const page = await chooseCategory(t);
    await page.setViewportSize({ width: width, height: 740 });
    await page.getByRole('button', { name: 'Выключатель' }).click();
    await page.getByRole('checkbox', { name: 'Клавиша 3' }).check();
    await page.getByRole('button', { name: 'Далее' }).click();
    assert.deepEqual(await page.locator('.primary-form-header code').allTextContents(), [
      CHANNELS[0],
      CHANNELS[2],
    ]);
    assert.deepEqual(await page.locator('.primary-form input[readonly]').count(), 0);
    await page.getByRole('textbox', { name: 'Имя' }).last().fill('Люстра');
    await page.getByRole('textbox', { name: 'Комната' }).last().fill('Кухня');
    await page.getByRole('button', { name: 'Назад' }).click();
    await page.getByRole('checkbox', { name: 'Клавиша 1' }).uncheck();
    await page.getByRole('button', { name: 'Далее' }).click();
    assert.deepEqual(await page.locator('.primary-form-header code').textContent(), CHANNELS[2]);
    assert.ok(await page.locator('.body').evaluate((el) => el.scrollWidth <= el.clientWidth));
    await page.locator('.btn-success').click();
    assert.deepEqual(await page.evaluate('window.added.map(r => [r.primary_entity_id,r.name,r.room])'), [
      [CHANNELS[2], 'Люстра', 'Кухня'],
    ]);
  });
}

test(`Мастер · filter hides selection and blocks invisible submission`, async (t) => {
  const page = await chooseCategory(t);
  await page.locator('.device-card-header').click();
  await page.getByRole('searchbox').fill('ниоткуда');
  assert.deepEqual(await page.locator('.device-card').count(), 0);
  assert.ok(await page.locator('.dialog-footer .btn-primary').isDisabled());
  await page.getByRole('searchbox').fill('Клавиша 2');
  await page.locator('.device-card-header').click();
  assert.deepEqual(await finish(page), [CHANNELS[1]]);
});

test(`Мастер · showing service controls never reexports existing channels`, async (t) => {
  const page = await chooseCategory(t);
  await page.evaluate(() => {
    const wizard = document.querySelector('sberstack-gate-wizard');
    const device = wizard._devices[0];
    const channels = [device.primary, ...device.primary_alternatives];
    wizard._devices = [
      {
        ...device,
        primary: channels.pop(),
        primary_alternatives: channels.map((c) => ({ ...c, already_exposed: true })),
      },
    ];
  });
  assert.ok(await page.locator('.device-card-header').isDisabled());
  const show = page.getByRole('checkbox', { name: 'Показать служебные и скрытые' });
  await show.check();
  await page.locator('.device-card-header').click();
  assert.deepEqual(await page.locator('.primary-option').count(), 1);
  await page.getByRole('checkbox', { name: 'Подсветка' }).check();
  await show.uncheck();
  assert.ok(await page.locator('.dialog-footer .btn-primary').isDisabled());
});

for (const width of [320, 980]) {
  test(`Мастер · label sources and independent confirmation · ${width}`, async (t) => {
    const page = await selection(t);
    await page.setViewportSize({ width: width, height: 700 });
    await page.getByRole('tab', { name: 'Метки', exact: true }).click();
    await page.getByRole('checkbox', { name: 'В Салют' }).check();
    await page.getByRole('checkbox', { name: 'Первый этаж' }).check();
    await page.getByRole('button', { name: 'Далее' }).click();
    assert.deepEqual(await page.getByRole('checkbox', { name: 'Стол' }).count(), 1);
    assert.equal(await page.getByRole('checkbox', { name: 'Стол' }).isChecked(), true);
    await page.getByRole('checkbox', { name: 'Фартук' }).uncheck();
    await page.getByText('Индикатор', { exact: true }).waitFor({ state: 'hidden' });
    await page.getByText('Влажность', { exact: true }).waitFor({ state: 'hidden' });
    assert.ok(
      (await page.evaluate(
        "document.querySelector('sberstack-gate-wizard').shadowRoot.querySelector('.dialog').scrollWidth",
      )) <= width,
    );
    await page.getByRole('button', { name: 'Проверить (1)' }).click();
    await page.getByText('Фартук', { exact: true }).waitFor({ state: 'hidden' });
    assert.deepEqual(await page.evaluate('window.added'), []);
    await page.getByRole('button', { name: 'Добавить (1)' }).click();
    await page.getByRole('dialog').waitFor({ state: 'hidden' });
    assert.deepEqual(await page.evaluate('window.added'), [
      { type: 'sber_mqtt_bridge/add_selection', selection: { 'light.desk': '1'.repeat(64) } },
    ]);
    assert.deepEqual(await page.evaluate('window.completed'), ['light.desk']);
  });
}

test(`Мастер · entity only matching and area override`, async (t) => {
  const page = await selection(t);
  await page.getByRole('tab', { name: 'Метки', exact: true }).click();
  await page.getByRole('checkbox', { name: 'Учитывать метки' }).uncheck();
  await page.getByText('Первый этаж').waitFor({ state: 'hidden' });
  await page.getByRole('checkbox', { name: 'В Салют' }).press('Space');
  await page.getByRole('button', { name: 'Далее' }).click();
  assert.equal(await page.getByRole('checkbox', { name: 'Стол' }).isChecked(), true);
  await page.getByText('Фартук', { exact: true }).waitFor({ state: 'hidden' });
  await page.getByRole('tab', { name: 'Комнаты' }).click();
  await page.getByRole('checkbox', { name: 'Ванная' }).check();
  await page.getByRole('button', { name: 'Далее' }).click();
  assert.equal(await page.getByRole('checkbox', { name: 'Влажность' }).isChecked(), true);
  await page.getByText('Стол', { exact: true }).waitFor({ state: 'hidden' });
  assert.deepEqual(await page.evaluate('window.listCalls'), 1);
  assert.deepEqual(await page.evaluate('window.added'), []);
});

test(`Мастер · domain search manual and review`, async (t) => {
  const page = await selection(t);
  await page.getByRole('tab', { name: 'Тип HA', exact: true }).click();
  await page.getByRole('searchbox').fill('освещ');
  await page.getByRole('checkbox', { name: 'Освещение (light)' }).check();
  await page.getByRole('button', { name: 'Далее' }).click();
  await page.getByRole('checkbox', { name: 'Показать служебные' }).check();
  assert.equal(await page.getByRole('checkbox', { name: 'Индикатор' }).isChecked(), false);
  await page.getByRole('checkbox', { name: 'Индикатор' }).check();
  await page.getByRole('checkbox', { name: 'Показать служебные' }).uncheck();
  await page.getByRole('searchbox').fill('light.wall');
  await page.getByText('Стол', { exact: true }).waitFor({ state: 'hidden' });
  await page.getByRole('button', { name: 'Проверить (2)' }).click();
  await page.getByText('Стол', { exact: true }).waitFor({ state: 'visible' });
  await page.getByText('Фартук', { exact: true }).waitFor({ state: 'visible' });
  await page.getByText('Индикатор', { exact: true }).waitFor({ state: 'hidden' });
  await page.getByRole('button', { name: 'Назад' }).click();
  assert.equal(await page.getByRole('checkbox', { name: 'Стол' }).isChecked(), true);
  assert.deepEqual(await page.evaluate('window.added'), []);
});

test(`Мастер · all requires explicit selection and stale review can refresh`, async (t) => {
  const page = await selection(t);
  await page.getByRole('tab', { name: 'Все', exact: true }).click();
  assert.ok(await page.getByRole('button', { name: 'Проверить (0)' }).isDisabled());
  await page.getByText('Влажность', { exact: true }).waitFor({ state: 'hidden' });
  await page.getByRole('searchbox').fill('Фартук');
  await page.getByRole('button', { name: 'Выбрать основные' }).click();
  await page.getByRole('button', { name: 'Проверить (1)' }).click();
  await page.evaluate('window.stale = true');
  await page.getByRole('button', { name: 'Добавить (1)' }).click();
  assert.ok((await page.getByRole('alert').innerText()).includes('Данные в HA изменились'));
  assert.deepEqual(await page.evaluate('window.completed'), undefined);
  await page.getByRole('button', { name: 'Обновить список' }).click();
  assert.ok(await page.getByRole('button', { name: 'Проверить (0)' }).isDisabled());
  assert.deepEqual(await page.evaluate('window.listCalls'), 2);
  assert.deepEqual(await page.evaluate('window.added.length'), 1);
});

test(`Мастер · switching after a failed load does not leave spinner`, async (t) => {
  const page = await selection(t);
  await page.evaluate(() => {
    const hass = document.querySelector('sberstack-gate-wizard').hass;
    const call = hass.callWS;
    hass.callWS = (req) => {
      hass.callWS = call;
      return Promise.reject({ message: 'Offline' });
    };
  });
  await page.getByRole('tab', { name: 'Метки', exact: true }).click();
  assert.ok((await page.getByRole('alert').innerText()).includes('Offline'));
  await page.getByRole('tab', { name: 'Комнаты' }).click();
  await page.getByRole('checkbox', { name: 'Ванная' }).waitFor({ state: 'visible' });
});

test(`Мастер · confirming locks the wizard until ha replies`, async (t) => {
  const page = await selection(t);
  await page.evaluate(() => {
    const hass = document.querySelector('sberstack-gate-wizard').hass;
    const call = hass.callWS;
    hass.callWS = (req) =>
      req.type.endsWith('/add_selection')
        ? new Promise((resolve) => {
            window.complete = () => resolve(call(req));
          })
        : call(req);
  });
  await page.getByRole('tab', { name: 'Все', exact: true }).click();
  await page.getByRole('checkbox', { name: 'Стол' }).press('Space');
  await page.getByRole('button', { name: 'Проверить (1)' }).click();
  await page.getByRole('button', { name: 'Добавить (1)' }).click();
  await page.keyboard.press('Escape');
  assert.ok(await page.getByRole('tab', { name: 'Комнаты' }).isDisabled());
  assert.ok(await page.getByRole('button', { name: 'Закрыть мастер' }).isDisabled());
  assert.ok(await page.getByRole('button', { name: 'Назад' }).isDisabled());
  await page.evaluate('window.complete()');
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  assert.deepEqual(await page.evaluate('window.added.length'), 1);
});

test(`Мастер · label on only hidden or already represented relays shows reasons without selecting`, async (t) => {
  const page = await selection(t);
  await page.evaluate(() => {
    const hass = document.querySelector('sberstack-gate-wizard').hass;
    const call = hass.callWS;
    hass.callWS = async (msg) => {
      const data = await call(msg);
      data.channels = data.channels.slice(0, 2).map((row, i) => ({
        ...row,
        entity_id: 'switch.relay_' + i,
        manual_reason: i ? 'hidden' : 'represented',
      }));
      return data;
    };
  });
  await page.getByRole('tab', { name: 'Метки', exact: true }).click();
  await page.getByRole('checkbox', { name: 'В Салют' }).check();
  await page.getByRole('button', { name: 'Далее' }).click();
  await page.getByText('Этим выходом уже управляет другая сущность').waitFor({ state: 'visible' });
  await page.getByText('Скрыто в Home Assistant').waitFor({ state: 'visible' });
  assert.ok(await page.getByRole('button', { name: 'Выбрать основные' }).isDisabled());
  assert.ok(await page.getByRole('button', { name: 'Проверить (0)' }).isDisabled());
  await page.getByRole('checkbox', { name: 'Фартук' }).press('Space');
  await page.getByRole('button', { name: 'Проверить (1)' }).click();
  await page.getByText('Фартук', { exact: true }).waitFor({ state: 'visible' });
  await page.getByText('Стол', { exact: true }).waitFor({ state: 'hidden' });
  assert.deepEqual(await page.evaluate('window.added'), []);
});

for (const [tab, scope] of [
  ['Метки', 'В Салют'],
  ['Комнаты', 'Ванная'],
  ['Тип HA', 'Датчики (sensor)'],
  ['Все', ''],
]) {
  test(`Мастер · review and change companions in every bulk mode · ${tab}`, async (t) => {
    const page = await linked_selection(t);
    await page.setViewportSize({ width: 320, height: 720 });
    await page.getByRole('tab', { name: tab, exact: true }).click();
    if (scope) {
      await page.getByRole('checkbox', { name: scope }).check();
      await page.getByRole('button', { name: 'Далее' }).click();
    } else {
      await page.getByRole('button', { name: 'Выбрать основные' }).click();
    }
    assert.equal(await page.getByRole('checkbox', { name: 'Термометр' }).isChecked(), true);
    assert.equal(await page.getByRole('checkbox', { name: 'Влажность воздуха' }).isChecked(), false);
    await page.getByRole('button', { name: 'Связанные датчики (2)' }).click();
    assert.deepEqual(await page.getByRole('combobox', { name: 'Влажность' }).inputValue(), 'sensor.humidity');
    assert.deepEqual(await page.getByRole('combobox', { name: 'Батарея' }).inputValue(), 'sensor.battery');
    assert.deepEqual(await page.getByRole('combobox', { name: 'Уровень сигнала' }).inputValue(), '');
    await page.getByRole('combobox', { name: 'Батарея' }).selectOption('');
    await page.getByRole('combobox', { name: 'Уровень сигнала' }).selectOption('sensor.signal');
    assert.ok(
      await page.locator('sberstack-gate-selection .body').evaluate((e) => e.scrollWidth <= e.clientWidth),
    );
    await page.getByRole('button', { name: 'Проверить (1)' }).click();
    await page.getByText('sensor.humidity', { exact: true }).waitFor({ state: 'visible' });
    await page.getByText('sensor.signal', { exact: true }).waitFor({ state: 'visible' });
    await page.getByText('sensor.battery', { exact: true }).waitFor({ state: 'hidden' });
    await page.getByRole('button', { name: 'Назад' }).click();
    assert.deepEqual(await page.getByRole('combobox', { name: 'Батарея' }).inputValue(), '');
    await page.getByRole('button', { name: 'Проверить (1)' }).click();
    await page.getByRole('button', { name: 'Добавить (1)' }).click();
    await page.getByRole('dialog').waitFor({ state: 'hidden' });
    assert.deepEqual(await page.evaluate('window.added'), [
      {
        type: 'sber_mqtt_bridge/add_selection',
        selection: { 'sensor.temp': 'b'.repeat(64) },
        links: { 'sensor.temp': { 'sensor.humidity': '2'.repeat(64), 'sensor.signal': '4'.repeat(64) } },
      },
    ]);
  });
}

test(`Мастер · promoting a companion to primary releases its link`, async (t) => {
  const page = await linked_selection(t);
  await page.getByRole('tab', { name: 'Комнаты' }).click();
  await page.getByRole('checkbox', { name: 'Ванная' }).check();
  await page.getByRole('button', { name: 'Далее' }).click();
  await page.getByRole('checkbox', { name: 'Влажность воздуха' }).check();
  await page.getByRole('button', { name: 'Проверить (2)' }).click();
  await page.getByRole('button', { name: 'Добавить (2)' }).click();
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  assert.deepEqual(await page.evaluate('window.added[0].links'), {
    'sensor.temp': { 'sensor.battery': '3'.repeat(64) },
  });
});

test(`Мастер · two outlets keep their own meters and share a reading only once`, async (t) => {
  const page = await selection(t);
  await page.evaluate(() => {
    const hass = document.querySelector('sberstack-gate-wizard').hass;
    const original = hass.callWS;
    const device = {
      area: 'Кухня',
      area_id: 'kitchen',
      device: 'Удлинитель',
      device_id: 'strip',
      entity_labels: [],
      device_labels: [],
      area_labels: [],
      category: 'relay',
    };
    const companions = {
      'sensor.voltage': { ...device, name: 'Напряжение', role: 'voltage', revision: '0'.repeat(64) },
    };
    const channels = ['1', '2'].map((n) => {
      const power = 'sensor.l' + n + '_power';
      companions[power] = { ...device, name: 'Ватты ' + n, role: 'power', revision: n.repeat(64) };
      return {
        ...device,
        name: 'Розетка ' + n,
        entity_id: 'switch.l' + n,
        revision: 'a'.repeat(64),
        link_slots: {
          power: {
            native: ['sensor.l1_power', 'sensor.l2_power'],
            external: false,
            suggested: power,
            suggestion_reason: 'channel',
            required: false,
          },
          voltage: {
            native: ['sensor.voltage'],
            external: false,
            suggested: 'sensor.voltage',
            required: false,
          },
        },
      };
    });
    hass.callWS = async (msg) =>
      msg.type.endsWith('/list_selection') ? { kept: 43, labels: {}, channels, companions } : original(msg);
  });
  await page.getByRole('tab', { name: 'Комнаты' }).click();
  await page.getByRole('checkbox', { name: 'Кухня' }).check();
  await page.getByRole('button', { name: 'Далее' }).click();
  await page.getByRole('button', { name: 'Связанные датчики (1)' }).click();
  assert.deepEqual(await page.getByRole('combobox', { name: 'Мощность' }).inputValue(), 'sensor.l2_power');
  await page.getByText('Идентификаторы указывают на один канал.').waitFor();
  assert.ok(await page.locator("select option[value='sensor.l1_power']").isDisabled());
  assert.ok(await page.locator("select option[value='sensor.voltage']").isDisabled());
  await page.getByRole('button', { name: 'Проверить (2)' }).click();
  assert.deepEqual(await page.getByText('sensor.voltage', { exact: true }).count(), 1);
  await page.getByRole('button', { name: 'Добавить (2)' }).click();
  assert.deepEqual(await page.evaluate('window.added[0].links'), {
    'switch.l1': { 'sensor.l1_power': '1'.repeat(64), 'sensor.voltage': '0'.repeat(64) },
    'switch.l2': { 'sensor.l2_power': '2'.repeat(64) },
  });
});

for (const width of [320, 1040]) {
  test(`Мастер · rule preview and confirmation · ${width}`, async (t) => {
    const page = await label_rules(t);
    await page.setViewportSize({ width: width, height: 700 });
    await page.getByText('Без устройств', { exact: true }).waitFor({ state: 'visible' });
    assert.ok(await page.getByRole('button', { name: 'Проверить', exact: true }).isDisabled());
    await page.getByRole('checkbox', { name: 'В Салют' }).check();
    await page.getByRole('checkbox', { name: 'Учитывать метки устройств и помещений' }).check();
    await page.getByText('Импорт из SberHome', { exact: false }).waitFor();
    await page.getByRole('checkbox', { name: 'Исключить light.wall' }).check();
    await page.getByText('sensor.battery', { exact: false }).waitFor({ state: 'visible' });
    assert.deepEqual(await page.evaluate('window.ruleSaves'), []);
    await page.getByRole('button', { name: 'Проверить', exact: true }).click();
    await page.getByText('Добавится 1', { exact: false }).waitFor({ state: 'visible' });
    assert.ok(
      await page
        .locator('sberstack-gate-label-rules .body')
        .evaluate((el) => el.scrollWidth <= el.clientWidth),
    );
    await page.getByRole('button', { name: 'Сохранить правила' }).click();
    assert.deepEqual(await page.evaluate('window.ruleSaves'), [
      {
        type: 'sber_mqtt_bridge/save_label_rules',
        revision: 'a'.repeat(64),
        rules: { labels: ['home'], parents: true, excluded: ['light.wall'], keep: [] },
      },
    ]);
    assert.deepEqual(await page.evaluate('window.completed'), ['light.desk']);
  });
}

test(`Мастер · rule rejects stale preview and keeps one time addition`, async (t) => {
  const page = await label_rules(t);
  await page.getByRole('checkbox', { name: 'В Салют' }).check();
  await page.getByRole('button', { name: 'Проверить', exact: true }).click();
  await page.evaluate('window.stale=true');
  await page.getByRole('button', { name: 'Сохранить правила' }).click();
  await page.getByRole('alert').waitFor({ state: 'visible' });
  await page.getByRole('button', { name: 'Обновить список' }).click();
  await page.getByRole('button', { name: 'Назад' }).click();
  await page.getByRole('button', { name: 'Далее' }).waitFor({ state: 'visible' });
  assert.deepEqual(await page.evaluate('window.added'), []);
});


async function stripWizard(t, { legacy = false, failFirst = false } = {}) {
  const page = await wizard(t);
  await page.evaluate(({ ids, legacy, failFirst }) => {
    const element = document.querySelector('sberstack-gate-wizard');
    const original = element.hass.callWS;
    element.hass.callWS = async (request) => {
      const result = await original(request);
      if (request.type.endsWith('/list_devices_for_category')) {
        const device = result.devices[0];
        device.accepted_roles = ['power', 'battery'];
        device.linked_native = [
          { entity_id: 'sensor.first', friendly_name: 'Первый счётчик', link_role: 'power', preselected: true },
          { entity_id: 'sensor.second', friendly_name: 'Второй счётчик', link_role: 'power', preselected: false },
          { entity_id: 'sensor.bat', friendly_name: 'Батарея', link_role: 'battery', preselected: true },
        ];
        if (!legacy) {
          device.link_suggestions = { [ids[0]]: ['sensor.first'], [ids[1]]: ['sensor.second'], [ids[2]]: [] };
        }
      }
      if (request.type.endsWith('/add_ha_device') && failFirst && window.added.length === 1) {
        throw Error('Try again');
      }
      return result;
    };
  }, { ids: CHANNELS, legacy, failFirst });
  await page.getByRole('radio', { name: 'Свет' }).click();
  await page.locator('.dialog-footer .btn-primary').click();
  return page;
}

for (const legacy of [false, true]) {
  test(`Мастер · meter follows the searched channel · legacy=${legacy}`, async (t) => {
    const page = await stripWizard(t, { legacy });
    await page.getByRole('searchbox').fill(CHANNELS[1]);
    await page.locator('.device-card-header').click();
    assert.deepEqual(await finish(page), [CHANNELS[1]]);
    assert.deepEqual(await page.evaluate(() => window.added[0].linked_entity_ids.sort()),
      legacy ? ['sensor.bat'] : ['sensor.bat', 'sensor.second']);
  });
}

test('Мастер · meter stays with its channel across a partial failure and retry', async (t) => {
  const page = await stripWizard(t, { failFirst: true });
  await page.locator('.device-card-header').click();
  await page.getByRole('checkbox', { name: 'Клавиша 2' }).check();
  await finish(page);
  await page.locator('.dialog-footer .btn-success').click();
  assert.deepEqual(await page.evaluate(() => window.added.map((r) => [r.primary_entity_id, r.linked_entity_ids.sort()])), [
    [CHANNELS[0], ['sensor.bat', 'sensor.first']],
    [CHANNELS[1], ['sensor.bat', 'sensor.second']],
    [CHANNELS[0], ['sensor.first']],
  ]);
});


test('Мастер · meter assignment is explicit and one reading has only one owner', async (t) => {
  const page = await stripWizard(t);
  await page.locator('.device-card-header').click();
  await page.getByRole('checkbox', { name: 'Клавиша 2' }).check();
  const first = page.getByRole('combobox', { name: /Первый счётчик/ });
  const second = page.getByRole('combobox', { name: /Второй счётчик/ });
  assert.equal(await first.inputValue(), CHANNELS[0]);
  assert.equal(await second.inputValue(), CHANNELS[1]);
  await first.selectOption(CHANNELS[1]);
  assert.equal(await second.inputValue(), '');
  await second.selectOption(CHANNELS[0]);
  await page.getByRole('checkbox', { name: 'Клавиша 2' }).uncheck();
  assert.ok(await page.getByRole('checkbox', { name: /Второй счётчик/ }).isChecked());
  assert.equal(await page.getByRole('checkbox', { name: /Первый счётчик/ }).isChecked(), false);
  await page.getByRole('checkbox', { name: 'Клавиша 2' }).check();
  assert.equal(await first.inputValue(), CHANNELS[1]);
  assert.equal(await second.inputValue(), CHANNELS[0]);
  assert.ok(await page.locator('.body').evaluate((node) => node.scrollWidth <= node.clientWidth));
  await page.locator('.dialog-footer .btn-primary').click();
  assert.match(await page.locator('.primary-form').first().innerText(), /sensor.second/);
  assert.match(await page.locator('.primary-form').last().innerText(), /sensor.first/);
  await page.locator('.dialog-footer .btn-success').click();
  assert.deepEqual(await page.evaluate(() => window.added.map((r) => r.linked_entity_ids.sort())), [
    ['sensor.bat', 'sensor.second'],
    ['sensor.first'],
  ]);
});

test('Мастер · meter selection for a new channel does not inherit the previous checkbox', async (t) => {
  const page = await stripWizard(t);
  await page.locator('.device-card-header').click();
  await page.getByRole('button', { name: 'Снять выбор' }).click();
  await page.getByRole('checkbox', { name: 'Клавиша 3' }).check();
  assert.equal(await page.getByRole('checkbox', { name: /Первый счётчик/ }).isChecked(), false);
  await page.getByRole('checkbox', { name: /Второй счётчик/ }).check();
  await finish(page);
  assert.deepEqual(await page.evaluate(() => window.added[0].linked_entity_ids.sort()), ['sensor.bat', 'sensor.second']);
});


test('Входящий звонок домофона подписан в списке связей на обоих языках', async (t) => {
  const { page, errors } = await gallery(t, { blank: true });
  const labels = await page.evaluate(async () => {
    const { linkRoleLabel } = await import('/custom_components/sberstack_ui/www/gate/link-roles.js');
    return ['ru', 'en'].map(language => linkRoleLabel({ language }, 'incoming_call').text);
  });
  assert.deepEqual(labels, ['Входящий звонок', 'Incoming call']);
  assert.deepEqual(errors, []);
});
