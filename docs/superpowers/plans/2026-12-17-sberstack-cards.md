# SberStack Cards Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Установить девять карточек вместе с SberStack UI, дать им общий редактор, использовать те же блоки в панели и добавлять их на выбранный дашборд.

**Architecture:** Один реестр типов Lovelace и один набор элементов Lit. Конфигурация задаёт цель карточки, а данные и права всегда берутся из текущего сеанса HA. Функции каталога и колонок доступны в пределах фактических контрактов установленных версий.

**Tech Stack:** Home Assistant 2026.10.4, Python 3.14, локальный Lit, ES modules, node:test, Playwright, pytest.

**Spec:** [Архитектура SberStack UI](../specs/2026-12-17-sberstack-ui-design.md). Этот план охватывает библиотеку карточек и её использование в панели. Перенос облачного API в Zvuk, удаление панелей поставщиков и их мажорные выпуски ведутся отдельно.

## Global Constraints

- Сборка и отдельная установка карточек не нужны. Никаких импортов из `/sboom_panel/`, внешних CDN и регистрации `custom:sboom-card`.
- Сохранять `type`, `entity` или `area` и настройки внешнего вида. Данные профиля, ссылки на поток и права не включать в конфигурацию.
- Выбор цели и открытие редактора ничего не запускают. Для команд нужен явный адресат, у каждой карточки свой. Одна команда на нажатие.
- Русский и английский языки, обе темы HA, клавиатура и ширина от 320 пикселей. Строки от поставщика передавать Lit как текст.
- В `www/` ниже подразумевается `custom_components/sberstack_ui/www/`. При каждом коммите обновлять `custom_components/sberstack_ui/manifest.json` и `CHANGELOG.md`.

## Review Focus

- Открыть дашборд до панели и повторно импортировать модуль. В каталоге остаются ровно девять типов.
- Сохранить настройки карточки с исчезнувшей целью. Исключить подмену соседним устройством.
- Переключить трек или пользователя во время запроса. Запоздалые ответы не показывать.
- Отозвать права администратора при открытом мосте. Закрыть диагностику и запретить запись дашборда.
- Отредактировать дашборд в другой вкладке. Не перетирать чужую правку и не повторять запрос на запись автоматически.

---

Целевые типы Lovelace имеют префикс `custom:sberstack-` и суффикс `player`, `lyrics`, `music`, `speaker`, `device`, `room`, `scenario`, `bridge` или `overview`. Для передачи на дашборд панель и карточка используют одну схему полей.

### Task 1. Ресурс и редактор

Изменить `custom_components/sberstack_ui/__init__.py` и `tests/test_panel.py`. Создать `www/cards.js`, `www/card-config.js`, `www/card-editor.js`, `tests/cards.test.mjs`. Использовать `define(tag, ctor)` из `www/ui.js` и `gallery(t)` из `tests/browser.mjs`. Реестр `kinds` содержит ключи без префикса.

- [x] В тесте HA проверить появление ровно одного `cards.js?v=` и удаление при выгрузке. В браузере вызвать модуль до панели и повторить с другой строкой запроса.

```js
const types = await page.evaluate(async () => {
  const url = '/custom_components/sberstack_ui/www/cards.js';
  await import(url);
  await import(url + '?again');
  return window.customCards.map(c => c.type);
});
assert.equal(types.length, 9);
assert.equal(new Set(types).size, 9);
```

- [x] Запустить `node --test tests/cards.test.mjs` и `.venv/bin/python -m pytest -q`. До реализации отсутствуют модуль и регистрация.
- [x] После успешной регистрации панели добавить модуль и привязать удаление к записи HA.

```py
url = f"{STATIC}/cards.js?v={version}"
frontend.add_extra_js_url(hass, url)
entry.async_on_unload(callback(lambda: frontend.remove_extra_js_url(hass, url)))
```

- [x] Реализовать `getStubConfig`, `getConfigElement`, `setConfig`, `hass` и `getCardSize`. Для каждого типа нужен отдельный конструктор, а визуальный редактор общий. Передавать наружу копию конфигурации с изменённым полем. Сохранять пользовательские ключи, в том числе `grid_options`.

```js
const tag = 'sberstack-' + kind;
define(tag, class extends StackCard { static kind = kind; });
window.customCards ??= [];
if (!window.customCards.some(item => item.type === tag))
  window.customCards.push({ type: tag, name: 'SberStack · ' + title, preview: true });
```

- [x] Проверить `config-changed` при выборе цели и заголовка, сохранение недоступной цели и повторную настройку интеграции. Запустить оба набора тестов и сделать `git commit -m "feat: зарегистрировать карточки SberStack и общий редактор"`.

### Task 2. Музыка и управление

Создать `www/music.js` и `tests/music.test.mjs`. Использовать элемент Lit с входами `hass` и `config` из карточек и панели. `player` показывает обложку, исполнителя, транспорт, прогресс и громкость. `lyrics` подсвечивает текст, `music` ищет и запускает трек, `speaker` показывает доступные настройки колонки.

- [x] Отрисовать две карточки с разными `entity`. Отправить паузу второй, удалить её цель и проверить, что команда больше не доступна. Подменить ответ по предыдущему треку после смены песни.

```js
assert.deepEqual(await page.evaluate(() => window.calls.map(c => c[2].entity_id)),
                 ['media_player.bedroom']);
assert.equal(await page.getByText('Previous song text').count(), 0);
```

- [x] Запустить `node --test tests/music.test.mjs`. До реализации отсутствует управление.
- [x] Передавать в сервис `media_player` ровно один `entity_id`. Проверять доступность действия и состояние. Для SBoom использовать `sboom/search`, `sboom/lyrics` и `sboom/play` с подтверждённой целью. Для `zvuk.play_track` передавать выбранный `player` и `track_id`. Не отправлять второй запрос при ошибке запуска.

```js
await hass.callService('media_player', 'media_pause', { entity_id: entity });
const results = await hass.callWS({ type: 'sboom/search', query, limit: 8 });
```

- [x] Проверить ошибки, скрытие неподдерживаемых команд и отсутствие самопроизвольного воспроизведения. Запустить `npm test` и сделать `git commit -m "feat: добавить музыкальные карточки и управление колонкой"`.

### Task 3. Устройства, сцены и мост

Создать `www/home.js` и `tests/home.test.mjs`. Использовать текущие `hass.states`, `hass.entities`, `hass.devices` и `hass.areas`. Выбор комнаты использует `area_id` сущности с приоритетом над площадкой устройства. `overview` показывает доступные модули, `bridge` — датчики моста, `scenario` вызывает выбранную кнопку по подтверждению, `device` и `room` открывают управление выбранной сущностью.

- [x] Создать фикстуры комнат и состояний, повторить показ моста при понижении прав, отменить запуск сценария и проверить отсутствие команд.

```js
assert.equal(await page.getByText('Private bridge sensor').count(), 0);
assert.deepEqual(await page.evaluate(() => window.calls), []);
```

- [x] Запустить `node --test tests/home.test.mjs`. До реализации отсутствует вывод сущностей.
- [x] Отделить датчики `sber_mqtt_bridge` от остальных. Не читать приватные данные через служебные команды. Для сценария выбрать конкретную кнопку `sberhome`. Пользователь видит полное название действия.

```js
const areaId = entity.area_id ?? hass.devices?.[entity.device_id]?.area_id;
await hass.callService('button', 'press', { entity_id: entityId });
```

- [x] Запустить `npm test` и сделать `git commit -m "feat: добавить карточки дома, сценариев и диагностики"`.

### Task 4. Панель и добавление на дашборд

Изменить `www/panel.js` и `README.md`. Создать `www/dashboard.js`, `tests/dashboard.test.mjs`. Чистая функция `appendCard(config, viewIndex, sectionIndex, card)` возвращает новый документ. Пользователь выбирает доступный дашборд в режиме хранения HA, страницу и секцию. Для обычной страницы секция не нужна.

- [x] Проверить обе формы страницы, отказ для автоматически создаваемых представлений, отсутствие прав и конкурентную правку.

```js
const original = { views: [{ cards: [] }] };
const card = { type: 'custom:sberstack-overview' };
assert.deepEqual(appendCard(original, 0, null, card).views[0].cards, [card]);
assert.deepEqual(original.views[0].cards, []);
```

- [x] Запустить `node --test tests/dashboard.test.mjs`. Ожидается отсутствие модуля.
- [x] Добавить в панель выбор блока, предпросмотр, настройку и кнопку «Добавить на дашборд». Применять белый список полей конфигурации. Чтение через `lovelace/dashboards/list` и `lovelace/config`. Блокировать повторное нажатие. Перед сохранением сравнить свежую конфигурацию с исходной. При ошибке подтверждения записи показать результат проверки, без повторного сохранения.

```js
const current = await hass.callWS({ type: 'lovelace/config', url_path, force: true });
if (JSON.stringify(current) !== JSON.stringify(original)) throw new Error('conflict');
const config = appendCard(current, viewIndex, sectionIndex, card);
await hass.callWS({ type: 'lovelace/config/save', url_path, config });
```

- [x] На узком и широком экране проверить редактор, добавление, отмену и повторное открытие. Выполнить `npm test`, `.venv/bin/python -m pytest -q`, `.venv/bin/ruff check custom_components tests/test_panel.py` и `git diff --check`. Сделать `git commit -m "feat: добавлять блоки панели SberStack на дашборд"`. Временную установку тестировать только на изолированном HA.
