/** Экраны MQTT-SberGate с изолированной шиной команд HA. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { gallery } from './browser.mjs';
import { translations, t as text } from '../custom_components/sberstack_ui/www/gate/localize.js';
import { MessageBus } from '../custom_components/sberstack_ui/www/gate/message-bus.js';
import {
  filterMessages,
  buildCommandPayload,
  copyableText,
} from '../custom_components/sberstack_ui/www/gate/utils.js';

async function gate(t, { admin = true, screen = 'bridge', width = 360, path = '/bridge' } = {}) {
  const { page, errors } = await gallery(t, { blank: true });
  t.after(() => assert.deepEqual(errors, []));
  await page.setViewportSize({ width, height: 800 });
  await page.evaluate(
    async ({ admin, screen, path }) => {
      await import('/custom_components/sberstack_ui/www/gate/index.js?v=1');
      window.calls = [];
      window.log = [];
      window.repairs = [];
      window.paused = [];
      window.removed = false;
      window.active = new Set();
      const bridge = document.createElement('sberstack-gate');
      bridge.hass = {
        language: 'ru',
        user: { id: 'a', is_admin: admin },
        states: {},
        connection: {
          subscribeMessage: async (cb, req) => {
            active.add(req.type);
            if (req.type.endsWith('/subscribe_messages')) cb({ snapshot: window.log });
            return () => active.delete(req.type);
          },
        },
        callWS: async (req) => {
          if (!req.type.startsWith('sber_mqtt_bridge/')) throw Error(req.type);
          const command = req.type.split('/')[1];
          calls.push(command);
          switch (command) {
            case 'devices':
              return {
                devices: window.removed || window.paused.some((p) => p.entity_id === "switch.desk") ? [] : [
                  {
                    entity_id: 'switch.desk',
                    name: 'Лампа',
                    features: ['on_off'],
                    sber_category: 'relay',
                    is_online: true,
                    state: 'on',
                  },
                ],
                total: 1,
                cloud_known_count: 1,
              };
            case 'status':
              return {
                version: '2.0.0',
                ...(window.issues && {
                  export_issues: window.issues, configured_count: 1 + window.issues.filter((i) => i.kind === 'missing_entity').length,
                  entities_count: 1, paused_entities: window.paused,
                  active_count: 1 + window.issues.filter((i) => i.kind === 'missing_entity').length
                    - Number(window.paused.some((p) => p.entity_id === 'switch.desk')),
                }),
                phase: 'disconnected',
                connected: false,
                connection_error: { kind: 'certificate' },
              };
            case 'set_publication':
              window.repairs.push(req);
              window.paused = req.enabled ? [] : [{
                ...(req.expected_issue || { name: 'Лампа', links: {}, entity_id: req.entity_id }),
                kind: 'paused', absent: !!req.expected_issue, missing_roles: [],
              }];
              window.issues = window.issues.filter((item) => item.entity_id !== req.entity_id);
              return {};
            case 'set_entity_links':
            case 'remove_entities':
              if (req.entity_ids?.includes('switch.desk')) window.removed = true;
              if (req.expected_issue) {
                window.repairs.push(req);
                window.issues = window.issues.filter((i) => i.entity_id !== req.expected_issue.entity_id);
                if (window.staleIssue) throw { code: 'stale_export' };
              }
              return {};
            case 'get_settings':
              return {
                settings: { config_settle_delay: 7 },
                defaults: { config_settle_delay: 3 },
                limits: { config_settle_delay: { min: 1, max: 32 } },
              };
            case 'inspect_certificate':
              return { certificate: { fingerprint: '00:AB:CD', valid_now: true, hostname_matches: true } };
            case 'feature_labels':
              return { titles: { on_off: 'Питание' }, language: 'ru', enum_labels: {} };
            case 'list_categories':
              return {
                categories: [{ group: 'a', id: 'light', label: 'Свет' }],
                groups: [{ id: 'a', label: 'Управление' }],
              };
            case 'raw_config':
            case 'raw_states':
              return { payload: '{"devices":{}}' };
            case 'replay_message':
            case 'inject_sber_message':
              return { handled: true, suffix: 'commands' };
            default:
              return {};
          }
        },
      };
      bridge.page = screen;
      bridge.route = { path };
      document.body.style.margin = '0';
      document.body.append(bridge);
      window.bridge = bridge;
      await bridge.updateComplete;
    },
    { admin, screen, path },
  );
  return page;
}

const tab = (page, name) => page.getByRole('tab', { name, exact: true });
const button = (page, name) => page.getByRole('button', { name, exact: true });
const calls = (page) => page.evaluate(() => calls.slice());

const missingLight = {
  kind: 'missing_entity', entity_id: 'light.gone', name: 'Подсветка', room: 'Коридор',
  links: { temperature: 'sensor.a_very_long_old_thermometer_device_temperature' }, last: false, missing_roles: ['temperature'],
};
const missingLink = {
  kind: 'missing_link', entity_id: 'switch.desk', name: 'Лампа', room: '', role: 'battery',
  linked_id: 'sensor.old_battery', links: { battery: 'sensor.old_battery', temperature: 'sensor.live' },
};

async function showIssues(page, issues) {
  await page.locator('sberstack-gate-view').evaluate(async (view, issues) => {
    window.issues = issues;
    await view._fetchAll();
  }, issues);
}

test('Пропавшие записи видны на телефоне, отмена и точечное исключение сохраняют остальные связи', async (t) => {
  const page = await gate(t, { width: 320 });
  await page.getByText('Лампа', { exact: true }).waitFor();
  const panel = page.locator('details.export-issues');
  assert.equal(await panel.count(), 0);
  await showIssues(page, [missingLight, missingLink]);
  const summary = panel.locator('summary');
  await summary.getByText(/Отправка списка устройств приостановлена/).waitFor();
  await summary.getByText(/Выбрано 2 · Загружено 1/).waitFor();
  await summary.click();
  const content = await panel.innerText();
  for (const text of ['Коридор', 'Подсветка', 'light.gone', 'Температура', missingLight.links.temperature,
    'Батарея', 'sensor.old_battery', 'switch.desk']) assert.ok(content.includes(text), text);
  assert.match(await panel.locator('.issue-row').nth(1).innerText(), /Не найден датчик/);
  assert.equal(await panel.evaluate((p) => p.scrollWidth <= p.clientWidth), true);
  await button(page, 'Убрать из экспорта').click();
  const dialog = page.getByRole('dialog');
  assert.match(await dialog.innerText(), /light.gone/);
  assert.match(await dialog.innerText(), /связ/);
  await button(page, 'Отмена').click();
  assert.deepEqual(await page.evaluate(() => repairs), []);
  await button(page, 'Убрать из экспорта').click();
  await button(page, 'Подтвердить').click();
  await panel.getByText(/Отправка списка устройств приостановлена/).waitFor({ state: 'detached' });
  await button(page, 'Отвязать датчик').click();
  assert.match(await dialog.innerText(), /sensor.old_battery/);
  await button(page, 'Подтвердить').click();
  await panel.waitFor({ state: 'detached' });
  assert.deepEqual(await page.evaluate(() => repairs), [
    { type: 'sber_mqtt_bridge/remove_entities', entity_ids: ['light.gone'], expected_issue: missingLight },
    { type: 'sber_mqtt_bridge/set_entity_links', entity_id: 'switch.desk',
      links: { temperature: 'sensor.live' }, expected_issue: missingLink },
  ]);
});

test('Пропавшие записи перепроверяются перед очисткой последнего устройства', async (t) => {
  const page = await gate(t);
  await showIssues(page, [{ ...missingLight, last: true }]);
  await page.locator('details.export-issues summary').click();
  await button(page, 'Убрать из экспорта').click();
  assert.match(await page.getByRole('dialog').innerText(), /последн.*устройств/i);
  await page.evaluate(() => { window.staleIssue = true; });
  await button(page, 'Подтвердить').click();
  await page.getByText(/Данные изменились/).waitFor();
  assert.equal(await page.locator('details.export-issues').count(), 0);
  assert.equal(await page.evaluate(() => repairs.length), 1);
});

test('Пропавшие записи не передают открытое подтверждение другому датчику', async (t) => {
  const page = await gate(t);
  await showIssues(page, [missingLink]);
  await page.locator('details.export-issues summary').click();
  await button(page, 'Отвязать датчик').click();
  await showIssues(page, [{ ...missingLink, links: { battery: missingLink.linked_id } }]);
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  assert.deepEqual(await page.evaluate(() => repairs), []);
});

test('Пауза и возобновление сохраняют устройство и требуют подтверждения', async (t) => {
  const page = await gate(t, { width: 320 });
  await showIssues(page, []);
  const pause = button(page, 'Приостановить публикацию switch.desk');
  await pause.click();
  const dialog = page.getByRole('dialog');
  assert.match(await dialog.innerText(), /последн.*устройств/i);
  await button(page, 'Отмена').click();
  assert.ok(!(await calls(page)).includes('set_publication'));
  await pause.click();
  await button(page, 'Подтвердить').click();
  await page.locator('details.paused-exports summary').click();
  await button(page, 'Возобновить публикацию').click();
  await button(page, 'Подтвердить').click();
  await pause.waitFor();
  assert.deepEqual(await page.evaluate(() => repairs.map((r) => [r.entity_id, r.enabled, r.active_count])),
    [['switch.desk', false, 1], ['switch.desk', true, 0]]);
  assert.ok(!(await calls(page)).includes('remove_entities'));
});

test('Пауза пропавшей записи сохраняет её до возвращения сущности', async (t) => {
  const page = await gate(t);
  await showIssues(page, [missingLight]);
  await page.locator('details.export-issues summary').click();
  await button(page, 'Приостановить публикацию').click();
  await button(page, 'Подтвердить').click();
  await page.locator('details.paused-exports summary').click();
  assert.equal(await button(page, 'Возобновить публикацию').isDisabled(), true);
  assert.deepEqual(await page.evaluate(() => repairs[0]), {
    type: 'sber_mqtt_bridge/set_publication', entity_id: 'light.gone',
    enabled: false, active_count: 2, expected_issue: missingLight,
  });
  await button(page, 'Убрать из экспорта').click();
  await button(page, 'Отмена').click();
  assert.ok(!(await calls(page)).includes('remove_entities'));
});

test('Удаление из строки и по флажкам всегда спрашивает подтверждение, включая старый мост', async (t) => {
  const page = await gate(t);
  await button(page, 'Убрать: switch.desk').click();
  assert.match(await page.getByRole('dialog').innerText(), /switch.desk/);
  await button(page, 'Отмена').click();
  await page.getByRole('checkbox', { name: 'Выбрать switch.desk' }).check();
  await button(page, 'Удалить выбранные').click();
  await button(page, 'Отмена').click();
  assert.ok(!(await calls(page)).includes('remove_entities'));
  await button(page, 'Убрать: switch.desk').click();
  await button(page, 'Подтвердить').click();
  await page.getByText('Лампа', { exact: true }).waitFor({ state: 'hidden' });
  assert.equal((await calls(page)).filter((v) => v === 'remove_entities').length, 1);
});

test('Мост скрыт от обычного пользователя, запросов и подписок нет', async (t) => {
  const page = await gate(t, { admin: false, screen: 'diagnostics' });
  assert.equal(await page.locator('sberstack-gate-view').count(), 0);
  assert.deepEqual(await calls(page), []);
  assert.equal(await page.evaluate(() => active.size), 0);
});

test('При смене пользователя закрываются мастер, черновики и предыдущий сеанс', async (t) => {
  const page = await gate(t);
  await page.getByRole('button', { name: /Добавить устройство/ }).click();
  await page.getByRole('dialog').waitFor();
  await page.evaluate(() => {
    bridge.hass = { ...bridge.hass, user: { id: 'b', is_admin: true } };
  });
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  await page.getByText('Лампа', { exact: true }).waitFor();
  await page.evaluate(() => {
    bridge.hass = { ...bridge.hass, user: { id: 'b', is_admin: false } };
  });
  await page.locator('sberstack-gate-view').waitFor({ state: 'detached' });
  assert.equal((await calls(page)).filter((c) => c === 'devices').length, 2);
});

for (const width of [320, 450, 1250]) {
  test(`Настройки TLS доступны без MQTT, ширина ${width}`, async (t) => {
    const page = await gate(t, { width, path: '/bridge/tls' });
    await page.getByText('Сертификат брокера', { exact: true }).waitFor();
    assert.equal(await tab(page, 'Настройки').getAttribute('aria-selected'), 'true');
    const field = page.locator('input[max="32"]');
    assert.equal(await field.inputValue(), '7');
    assert.ok(!(await calls(page)).includes('inspect_certificate'));
    await button(page, 'Проверить').click();
    await button(page, 'Доверять сертификату').click();
    await page
      .getByRole('dialog')
      .getByText(/00:AB:CD/)
      .first()
      .waitFor();
    await button(page, 'Отмена').click();
    assert.ok(!(await calls(page)).includes('trust_certificate'));
    for (const name of ['Состояние', 'Устройства']) {
      await tab(page, name).click();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, name);
    }
    await page.getByRole('searchbox').fill('другая сущность');
    await page.getByText('Лампа', { exact: true }).waitFor({ state: 'hidden' });
    await page.getByRole('searchbox').fill('desk');
    await page.getByText('Лампа', { exact: true }).waitFor();
    const scripts = await page.evaluate(() =>
      performance
        .getEntriesByType('resource')
        .map((e) => new URL(e.name))
        .filter((u) => u.pathname.endsWith('.js'))
        .map((u) => u.pathname + u.search),
    );
    assert.ok(scripts.length > 15);
    assert.ok(
      scripts.every((url) => url.startsWith('/custom_components/sberstack_ui/www/') && url.endsWith('?v=1')),
    );
    assert.equal(scripts.filter((url) => url.includes('/vendor/lit.js')).length, 1);
  });
}

test('Вкладки диагностики меняют подписку, вложенные вкладки не меняют источник', async (t) => {
  const page = await gate(t, { screen: 'diagnostics', width: 320 });
  for (const name of [
    'MQTT',
    'Хронология обмена',
    'Подтверждение команд',
    'Изменения состояний',
    'Повтор и вброс',
    'Проверка по схеме',
    'Почему не работает?',
  ]) {
    await tab(page, name).click();
    assert.equal(await tab(page, name).getAttribute('aria-selected'), 'true');
    if (name === 'Проверка по схеме') {
      await tab(page, 'Хронология').click();
      assert.equal(await tab(page, name).getAttribute('aria-selected'), 'true');
      assert.equal(await tab(page, 'Хронология').getAttribute('aria-selected'), 'true');
    }
    assert.equal(await page.evaluate(() => active.size), name === 'Почему не работает?' ? 0 : 1);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, name);
    assert.deepEqual(
      await page
        .getByRole('tablist')
        .evaluateAll((lists) => lists.map((el) => el.getAttribute('aria-orientation'))),
      name === 'Проверка по схеме' ? ['horizontal', 'vertical'] : ['horizontal'],
    );
  }
  assert.ok((await calls(page)).every((c) => ['devices', 'status', 'feature_labels'].includes(c)));
  await tab(page, 'MQTT').click();
  await page.evaluate(() => bridge.remove());
  assert.equal(await page.evaluate(() => active.size), 0);
});

test('Повтор и ручная команда выполняются только после подтверждения получателя', async (t) => {
  const page = await gate(t, { screen: 'diagnostics', width: 1250 });
  await page.evaluate(() => {
    window.log = [
      { time: 100, direction: 'in', topic: 'down/commands', payload: '{"devices":{"light.bedroom":{}}}' },
    ];
  });
  await tab(page, 'Повтор и вброс').click();
  for (const [label, target, command] of [
    ['Вбросить', 'switch.example', 'inject_sber_message'],
    ['Повторить', 'light.bedroom', 'replay_message'],
  ]) {
    await button(page, label).click();
    await page.getByRole('dialog').getByText(new RegExp(target)).first().waitFor();
    await button(page, 'Отмена').click();
    assert.ok(!(await calls(page)).includes(command));
    await button(page, label).click();
    await button(page, 'Подтвердить').click();
    assert.equal((await calls(page)).filter((c) => c === command).length, 1);
  }
  await tab(page, 'MQTT').click();
  await button(page, 'Загрузить конфигурацию').click();
  await button(page, 'Отправить конфигурацию в Сбер').click();
  assert.ok(!(await calls(page)).includes('send_raw_config'));
  await button(page, 'Подтвердить').click();
  assert.equal((await calls(page)).filter((c) => c === 'send_raw_config').length, 1);
});

test('Версии словаря, плейсхолдеры и неизвестные ключи', () => {
  assert.deepEqual(Object.keys(translations.ru).sort(), Object.keys(translations.en).sort());
  for (const key of Object.keys(translations.ru)) {
    const placeholders = (value) => Array.from(value.matchAll(/\{(\w+)\}/g), (m) => m[1]).sort();
    assert.deepEqual(placeholders(translations.ru[key]), placeholders(translations.en[key]), key);
  }
  assert.equal(text({ language: 'ru-RU' }, 'tab.settings'), 'Настройки');
  assert.equal(text({ language: 'ru' }, 'missing.key'), 'missing.key');
});

test('Общий журнал моста снимает отложенную подписку после ухода со страницы', async () => {
  let opened = 0,
    closed = 0,
    resolve;
  const hass = {
    connection: {
      subscribeMessage: () => {
        opened++;
        return new Promise((r) => (resolve = r));
      },
    },
  };
  const bus = new MessageBus();
  const first = bus.subscribe(hass, () => {}),
    second = bus.subscribe(hass, () => {});
  assert.equal(opened, 1);
  first();
  second();
  second();
  resolve(() => closed++);
  await Promise.resolve();
  assert.equal(closed, 1);
});

test('Редактор и копирование сохраняют полный JSON команды', () => {
  const values = [{ key: 'on_off', value: { type: 'BOOL', bool_value: true } }];
  const payload = buildCommandPayload('switch.room', values);
  assert.equal(copyableText(JSON.parse(payload)), payload);
  assert.deepEqual(JSON.parse(payload).devices['switch.room'].states, values);
  assert.equal(copyableText(payload), payload);
  assert.equal(copyableText(null), '');
});

test('Выборка журнала учитывает направление, содержимое и исходный порядок', () => {
  const messages = [
    { direction: 'out', topic: 'up/status', payload: 'switch.one' },
    { direction: 'in', topic: 'down/commands', payload: 'switch.one' },
    { direction: 'in', topic: 'down/commands', payload: 'switch.two' },
  ];
  assert.deepEqual(filterMessages(messages, { direction: 'in', query: 'SWITCH.ONE' }), [messages[1]]);
  assert.deepEqual(filterMessages(messages, { direction: 'in' }), messages.slice(1));
});

test('Отмена очистки экспорта не меняет сохранённые устройства', async (t) => {
  const page = await gate(t);
  await page.getByRole('button', { name: /Обслуживание/ }).click();
  await button(page, 'Убрать все').click();
  await button(page, 'Отмена').click();
  assert.ok(!(await calls(page)).includes('clear_all'));
  await page.getByText('Лампа', { exact: true }).waitFor();
});

test('На телефоне вторичные команды в меню, действия устройства остаются рядом', async (t) => {
  const page = await gate(t);
  await page.getByText('Лампа', { exact: true }).waitFor();
  await page.locator('sberstack-gate-entity-row').evaluate((row) => {
    row.device = { ...row.device, sber_category: 'sensor_temperature' };
  });
  for (const width of [320, 360, 480, 1366]) {
    await page.setViewportSize({ width, height: 800 });
    const commands = await page
      .locator('sberstack-gate-toolbar button:visible')
      .evaluateAll((buttons) => buttons.map((b) => b.getBoundingClientRect().top));
    assert.equal(commands.length, width < 500 ? 2 : 5);
    assert.equal(new Set(commands).size, 1);
    await page.locator('.section-refresh').waitFor();
    if (width < 500) await page.getByRole('button', { name: /Обслуживание/ }).click();
    for (const name of ['Импорт','Экспорт','Отправить заново']) await button(page, name).waitFor();
    if (width < 500) await page.keyboard.press('Escape');
    const row = page.locator('sberstack-gate-entity-row');
    const actions = await row.locator('.cell-actions select, .cell-actions button').evaluateAll((buttons) =>
      buttons.map((b) => {
        const { y, height } = b.getBoundingClientRect();
        return Math.round(y + height / 2);
      }),
    );
    assert.equal(actions.length, 4);
    assert.equal(new Set(actions).size, 1);
    if (width < 500) assert.ok(await row.evaluate((el) => el.scrollWidth <= el.clientWidth));
    else assert.ok((await row.boundingBox()).height <= 50);
  }
});

test('Две команды одному получателю за секунду не подменяют открытое подтверждение', async (t) => {
  const page = await gate(t, { screen: 'diagnostics', width: 1250 });
  await page.evaluate(() => {
    window.log = [
      {
        time: 100.1,
        direction: 'in',
        topic: 'down/commands',
        payload: JSON.stringify({ devices: { 'light.bedroom': { note: 'x'.repeat(200), value: 1 } } }),
      },
    ];
  });
  await tab(page, 'Повтор и вброс').click();
  await button(page, 'Повторить').click();
  await page.getByRole('dialog').waitFor();
  await page.locator('sberstack-gate-replay').evaluate((replay) => {
    const m = window.log[0];
    replay._messages = [m, { ...m, time: 100.2, payload: m.payload.replace('1', '2') }];
  });
  assert.equal(await page.getByRole('dialog').count(), 0);
  assert.ok(!(await calls(page)).includes('replay_message'));
  await button(page, 'Повторить').first().click();
  await button(page, 'Подтвердить').click();
  assert.equal((await calls(page)).filter((c) => c === 'replay_message').length, 1);
});
test('Имя и серый идентификатор в одной ячейке с сортировкой по обоим полям', async (t) => {
  const page = await gate(t, { width: 1250 });
  const row = page.locator('sberstack-gate-entity-row');
  await row.waitFor();
  const cell = row.locator('td.cell-name');
  assert.equal(await cell.locator('code').textContent({ timeout: 1500 }), 'switch.desk');
  assert.equal(await row.locator('td').count(), 8);
  const th = page.locator('sberstack-gate-device-table th.identity');
  assert.equal(await th.locator('button').count(), 2);
  for (const i of [0, 1]) {
    await th.locator('button').nth(i).click();
    assert.equal(await th.getAttribute('aria-sort'), 'ascending');
  }
  for (const width of [1250, 320]) {
    await page.setViewportSize({ width, height: 820 });
    await row.evaluate((el) => (el.device = { ...el.device, entity_id: 'switch.' + 'x'.repeat(78) }));
    const [name, eid] = await Promise.all([
      cell.locator('.name-link').boundingBox(),
      cell.locator('code').boundingBox(),
    ]);
    assert.ok(eid.y >= name.y + name.height - 1);
    assert.ok(eid.x + eid.width <= width);
  }
});
