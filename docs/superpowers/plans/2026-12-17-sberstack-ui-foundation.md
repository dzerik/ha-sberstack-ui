# SberStack UI · общие компоненты и первая панель — Implementation Plan

> **For agentic workers** — REQUIRED SUB-SKILL. Use `superpowers:subagent-driven-development` or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Способ исполнения выбирает автор проекта перед началом работ.

**Goal** — открыть в HA панель `/sberstack` с общим набором элементов, доступными пользователю разделами и переходами к существующим панелям. Тот же набор работает в локальной галерее без HA.

**Architecture** — маленькие элементы Lit не знают об интеграциях. Чистая функция строит модель разделов. Панель получает права и маршруты из HA, сервер сообщает только о загрузке музыкальных интеграций. Все изменения ограничены этим репозиторием.

**Tech Stack** — локальный Lit 3.2.1, JavaScript ES modules, Python 3.14, pytest, Node 22, Chromium через Playwright. Контрольное окружение HA 2026.10.4 из соседнего `ha-zvuk`. Это проверочная версия, нижнюю границу поддержки пока не устанавливаем.

**Spec** — [утверждённая архитектура](../specs/2026-12-17-sberstack-ui-design.md) и [контракт компонентов](../../ui-kit.md).

## Global Constraints

- Состав ограничен `sboom_ha`, `zvuk`, `sberhome` и `sber_mqtt_bridge`. Каждый устанавливается независимо. Для UI ни один из этих четырёх доменов не обязателен.
- Один собственный адрес `/sberstack`. Сохраняются `/sboom`, `/sberhome`, `/sber-mqtt-bridge`, `/sboom_panel/`, `custom:sboom-card` и существующие ресурсы Lovelace.
- На этом этапе никаких команд устройствам. Доступ к управлению проверяет сервер соответствующей интеграции. Не получать закрытые данные ради отрисовки кнопок.
- Поставлять Lit, переводы и модули локально с одной версией. Темы HA, клавиатура и ширины 320, 360, 450 и 1280 пикселей обязательны.
- Каждый коммит включает повышение версии и запись в `CHANGELOG.md`. До появления `manifest.json` версия документации и прототипа живёт в журнале. После создания манифеста он определяет версию интеграции. Не публиковать, не менять домашний HA.

## Review Focus

1. Два поля поиска на одной странице независимы. Обновление свойства не вызывает повторную отправку. Проверка 1.1.
2. Название, содержащее HTML, показывается текстом. Ошибка объявляется доступно. Проверка 1.1.
3. Обычный пользователь открывает прямую ссылку администратора или получает вкладку после администратора. Закрытых ссылок и данных нет. Проверки 2.1 и 3.1.
4. После выгрузки одной из двух колонок музыкальный раздел сохраняется. После последней выгрузки состояние обновляется без перезапуска. Проверка 4.1.
5. Сторонняя панель уже заняла `/sberstack`. Загрузка завершается без перезаписи чужого маршрута. Повторный запуск собственной записи восстанавливает ровно одну панель. Проверка 4.1.

---

## Границы и файлы

План даёт устанавливаемую панель переходов и переиспользуемые компоненты. Это первая часть музыкального интерфейса. Перенос плеера, карточки и административных действий вынесен в самостоятельные поставки ниже. В первый релиз входят только доступные переходы и явно подписанные состояния.

| Путь от корня `ha-sberstack-ui` | Ответственность |
|---|---|
| `custom_components/sberstack_ui/www/vendor/lit.js` | Та же локальная копия Lit, что у трёх действующих панелей |
| `custom_components/sberstack_ui/www/ui.js` | Оформление и три базовых элемента |
| `custom_components/sberstack_ui/www/model.js` | Доступные разделы, маршруты, выбор активной страницы |
| `custom_components/sberstack_ui/www/panel.js` | Корневой элемент, адаптация к HA, локализация и навигация |
| `examples/gallery.html`, `tests/browser.mjs`, `tests/*.test.mjs` | Галерея, браузер без доступа к дому, контракты интерфейса |
| `custom_components/sberstack_ui/{manifest.json,__init__.py,config_flow.py}` | Регистрация одной записи, статики и панели, выгрузка и состояние музыкальных модулей |
| `custom_components/sberstack_ui/{strings.json,translations/en.json,translations/ru.json}` | Установка без учётных данных |
| `pyproject.toml`, `package.json`, `package-lock.json`, `.gitignore`, `tests/test_panel.py` | Воспроизводимые проверки. Node и pytest нужны только разработчику |

Все команды выполняются из корня проекта в одном терминале. В примерах ниже `www` означает `custom_components/sberstack_ui/www`.

### Task 1. Базовые элементы и автономная галерея

**Файлы** — создать `www/vendor/lit.js`, `www/ui.js`, `examples/gallery.html`, `tests/browser.mjs`, `tests/ui.test.mjs`, `package.json`, `package-lock.json` и `.gitignore`. Обновить `CHANGELOG.md`.

**Интерфейсы** — модуль `ui.js` экспортирует `LitElement`, `html`, `css`, `base`, `define(tag, ctor)`. Регистрирует `sberstack-search`, `sberstack-state` и `sberstack-nav` с входами из контракта компонентов.

- [x] **1.1.** Создать браузерную проверку. Поставить Playwright только в devDependencies. Игнорировать `node_modules/`, `.venv/`, `.pytest_cache/`, `.ruff_cache/`, `__pycache__/` и `*.pyc`.

```sh
mkdir -p tests examples custom_components/sberstack_ui/www/vendor
printf '%s\n' '{"name":"ha-sberstack-ui","private":true,"type":"module","scripts":{"test":"node --test tests/*.test.mjs"}}' > package.json
npm install --save-dev --save-exact playwright@1.58.2
PLAYWRIGHT_SKIP_BROWSER_GC=1 npx playwright install chromium
```

```js
// tests/browser.mjs
import { chromium } from 'playwright';
import { readFile } from 'node:fs/promises';

export async function gallery(t) {
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    if (url.origin !== 'http://ui.test' ||
        !/^\/(examples\/gallery\.html|custom_components\/sberstack_ui\/www\/[\w/.-]+\.js)$/.test(path))
      return route.abort();
    const body = await readFile('.' + path).catch(() => null);
    if (!body) return route.fulfill({status:404});
    return route.fulfill({body, contentType:path.endsWith('.js') ? 'text/javascript' : 'text/html'});
  });
  await page.goto('http://ui.test/examples/gallery.html');
  page.setDefaultTimeout(3000);
  return {page, errors};
}
```

```js
// tests/ui.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { gallery } from './browser.mjs';

test('independent controls and plain text', async t => {
  const {page, errors} = await gallery(t);
  await page.getByRole('searchbox').first().waitFor();
  await page.evaluate(() => {
    window.queries = [];
    document.addEventListener('sberstack-query', e => window.queries.push(e.detail.value));
    document.querySelector('sberstack-state').message = '<img src=x>';
  });
  const inputs = page.getByRole('searchbox');
  await inputs.first().fill('AC/DC');
  assert.equal(await inputs.nth(1).inputValue(), '');
  await page.evaluate(() => { document.querySelector('sberstack-search').value = ''; });
  assert.deepEqual(await page.evaluate(() => window.queries), ['AC/DC']);
  assert.equal(await page.getByRole('alert').innerText(), '<img src=x>');
  assert.equal(await page.locator('img').count(), 0);
  assert.equal(await page.locator('a[aria-current=page]').count(), 1);
  assert.deepEqual(errors, []);
});
```

- [x] **1.2.** Создать `examples/gallery.html` по примеру. Выполнить `node --test tests/ui.test.mjs`. До регистрации элементов поиск роли `searchbox` должен завершиться ошибкой.

```html
<!doctype html>
<html lang="ru"><meta charset="utf-8"><title>SberStack UI</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
body{font:16px system-ui;background:var(--card-background-color,#fff);color:var(--primary-text-color,#202124)}
@media(prefers-color-scheme:dark){body{--card-background-color:#202124;--primary-text-color:#eee;--primary-color:#93c5fd}}
</style>
<sberstack-search label="Треки"></sberstack-search>
<sberstack-search label="Устройства"></sberstack-search>
<sberstack-state kind="error" message="Нет связи"></sberstack-state>
<sberstack-nav label="Разделы" current="music"></sberstack-nav>
<script type="module">
import '../custom_components/sberstack_ui/www/ui.js?v=dev';
document.querySelector('sberstack-nav').items = [{id:'music',label:'Музыка'},{id:'home',label:'Дом'}];
</script></html>
```

- [x] **1.3.** Скопировать файл Lit из проверенной поставки с сохранением уведомлений об авторстве. Проверить SHA-256. В чистом клоне готовый файл будет входить в репозиторий.

```sh
www=custom_components/sberstack_ui/www
cp ../MQTT-SberGate/custom_components/sber_mqtt_bridge/www/vendor/lit.js "$www/vendor/lit.js"
echo "7b1b8012b002dc963e72b1e7baab2e8e4997c8a0a0803b0a3e02d3354817e01f  $www/vendor/lit.js" | sha256sum -c -
```

- [x] **1.4.** Добавить `www/ui.js`. Использовать встроенные элементы браузера для фокуса, поиска и переходов.

```js
const q = new URL(import.meta.url).search;
export const { LitElement, html, css } = await import('./vendor/lit.js' + q);
export const base = css`
  :host{display:block;min-width:0;color:var(--ss-text,var(--primary-text-color,#202124));overflow-wrap:anywhere}
  :focus-visible{outline:2px solid var(--ss-accent,var(--primary-color,#1967d2));outline-offset:2px}
  a,input{box-sizing:border-box;font:inherit;color:inherit;padding:12px;min-height:44px}
  input{width:100%;background:var(--ss-surface,var(--card-background-color,#fff));border:1px solid currentColor;border-radius:var(--ss-radius,12px)}
  nav{display:flex;flex-wrap:wrap;gap:4px} a[aria-current=page]{font-weight:bold;text-decoration-thickness:3px}
  :host{container-type:inline-size}
  @container(max-width:260px){nav{flex-direction:column}}
`;
export function define(tag, ctor) {
  if (!customElements.get(tag)) customElements.define(tag, ctor);
}
define('sberstack-state', class extends LitElement {
  static properties = {kind:{}, message:{}};
  static styles = base;
  render() {
    return html`<p role=${this.kind === 'error' ? 'alert' : 'status'}
      aria-busy=${String(this.kind === 'busy')}>${this.message}</p>`;
  }
});
define('sberstack-search', class extends LitElement {
  static properties = {value:{}, label:{}};
  static styles = base;
  render() {
    return html`<input type="search" aria-label=${this.label} .value=${this.value ?? ''}
      @input=${e => {
        this.value = e.target.value;
        this.dispatchEvent(new CustomEvent('sberstack-query',{
          bubbles:true, composed:true, detail:{value:this.value}
        }));
      }}>`;
  }
});
define('sberstack-nav', class extends LitElement {
  static properties = {label:{}, items:{attribute:false}, current:{}};
  static styles = base;
  render() {
    return html`<nav aria-label=${this.label}>${(this.items ?? []).map(item =>
      html`<a href=${'/sberstack/' + encodeURIComponent(item.id)}
        aria-current=${item.id === this.current ? 'page' : 'false'}>${item.label}</a>`
    )}</nav>`;
  }
});
```

- [x] **1.5.** Проверить `node --test tests/ui.test.mjs`. Ожидается один зелёный тест. В `CHANGELOG.md` добавить версию 0.2.0 с описанием галереи и трёх элементов.

```sh
git add .gitignore package.json package-lock.json examples/gallery.html tests/browser.mjs tests/ui.test.mjs custom_components/sberstack_ui/www/{ui.js,vendor/lit.js} CHANGELOG.md
git commit -m "feat: добавить компоненты SberStack UI 0.2.0" -m "Проверить поля поиска, сообщения и навигацию в автономной галерее."
```

### Task 2. Состав разделов и пользовательские маршруты

**Файлы** — создать `www/model.js` и `tests/model.test.mjs`, обновить `CHANGELOG.md`.

**Интерфейсы** — `sections({admin, music, panels})` возвращает массив идентификаторов разделов. `music` содержит только флаги `sboom_ha` и `zvuk`. `panels` — доступные пользователю маршруты HA. `selectPage(ids, path, saved)` возвращает один разрешённый идентификатор.

- [x] **2.1.** В `tests/model.test.mjs` проверить 16 наборов интеграций для двух ролей и переход по прямой ссылке. В тесте без прав специально оставлены административные маршруты.

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import {sections, selectPage} from '../custom_components/sberstack_ui/www/model.js';

test('16 configurations, two roles', () => {
  for (let mask=0; mask<16; mask++) for (const admin of [false,true]) {
    const ids = sections({
      admin, music:{sboom_ha:Boolean(mask&1),zvuk:Boolean(mask&2)},
      panels:{sberhome:mask&4, 'sber-mqtt-bridge':mask&8}
    });
    assert.equal(ids.includes('music'), Boolean(mask&3));
    assert.equal(ids.includes('home'), admin && Boolean(mask&4));
    assert.equal(ids.includes('bridge'), admin && Boolean(mask&8));
    assert.equal(ids.length, new Set(ids).size);
    if (!admin) assert.ok(!['home','bridge'].includes(selectPage(ids,'/bridge','home')));
  }
});
test('route takes precedence, stale destinations disappear', () => {
  const ids = ['overview','music','home'];
  assert.equal(selectPage(ids, '/music', 'home'), 'music');
  assert.equal(selectPage(ids, '/', 'home'), 'home');
  assert.equal(selectPage(ids, '/bridge', 'bridge'), 'overview');
  assert.equal(selectPage(['overview','music'], '/', 'bridge'), 'music');
  assert.equal(selectPage(['overview'], '/music', 'music'), 'overview');
});
```

- [x] **2.2.** Выполнить `node --test tests/model.test.mjs` и подтвердить ошибку отсутствующего модуля `model.js`.
- [x] **2.3.** Создать `www/model.js`. Доступность панели назначения и роль проверяются независимо. Окончательный доступ к чужим командам проверяет владелец на сервере.

```js
export function sections({admin, music = {}, panels = {}}) {
  const ids = ['overview'];
  if (music.sboom_ha || music.zvuk) ids.push('music');
  if (admin && panels.sberhome) ids.push('home');
  if (admin && panels['sber-mqtt-bridge']) ids.push('bridge');
  return ids;
}
export function selectPage(ids, path = '', saved) {
  const requested = path.split(/[?#]/)[0].split('/').filter(Boolean).at(-1);
  if (ids.includes(requested)) return requested;
  if (ids.length === 2) return ids[1];
  return ids.includes(saved) ? saved : 'overview';
}
```

- [x] **2.4.** Выполнить `node --test tests/model.test.mjs`. Оба теста должны пройти. Добавить в `CHANGELOG.md` запись 0.3.0 про выбор видимых разделов.

```sh
git add custom_components/sberstack_ui/www/model.js tests/model.test.mjs CHANGELOG.md
git commit -m "feat: выбрать доступные разделы SberStack UI 0.3.0" -m "Учесть роль, прямую ссылку и последнюю доступную страницу."
```

### Task 3. Панель в браузере

**Файлы** — создать `www/panel.js` и `tests/panel.test.mjs`. Обновить `CHANGELOG.md`.

**Интерфейсы** — `sberstack-panel` принимает `hass`, `panel.config.music`, `route.path`, `narrow`. Использует `sections` и `selectPage` из задачи 2, а также все три элемента задачи 1. Внешние переходы фиксированы. Ссылку на `/sboom` показываем только при наличии соответствующего маршрута.

- [x] **3.1.** Проверить в `tests/panel.test.mjs` смену пользователя в том же DOM, клавиатуру, темы и размеры. Для роли пользователя нет ни вызовов WebSocket, ни административных переходов.

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import {gallery} from './browser.mjs';

test('panel respects user, layout and keyboard', async t => {
  const {page,errors} = await gallery(t);
  await page.evaluate(async () => {
    await import('/custom_components/sberstack_ui/www/panel.js?v=dev');
    const el = document.createElement('sberstack-panel');
    el.panel = {config:{music:{sboom_ha:true,zvuk:true}}};
    el.route = {path:'/bridge'};
    el.hass = {user:{id:'a',is_admin:true},language:'ru',
      panels:{sberhome:{},'sber-mqtt-bridge':{},sboom:{}}};
    document.body.replaceChildren(el);
    await el.updateComplete;
  });
  assert.equal(await page.locator('a[href="/sber-mqtt-bridge"]').count(), 1);
  await page.evaluate(async () => {
    const el = document.querySelector('sberstack-panel');
    el.hass = {...el.hass,user:{id:'b',is_admin:false}};
    await el.updateComplete;
  });
  assert.equal(await page.locator('a[href*="bridge"],a[href*="home"]').count(), 0);
  assert.equal(await page.locator('a[href="/sboom"]').count(), 1);
  const links = page.getByRole('navigation').getByRole('link');
  await links.first().focus();
  await page.keyboard.press('Tab');
  assert.equal(await links.nth(1).evaluate(a => a.matches(':focus')), true);
  for (const colorScheme of ['light','dark']) for (const width of [320,360,450,1280]) {
    await page.emulateMedia({colorScheme});
    await page.setViewportSize({width,height:720});
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
  assert.deepEqual(errors, []);
});
```

- [x] **3.2.** Выполнить `node --test tests/panel.test.mjs`. Ожидается ошибка загрузки `panel.js`.
- [x] **3.3.** Добавить `www/panel.js`. Раздел музыкального сервиса явно сообщает границы текущей версии. Если браузер запретил хранилище, навигация доступна без запоминания страницы.

```js
const q = new URL(import.meta.url).search;
const {html,css,base,define,LitElement} = await import('./ui.js' + q);
const {sections,selectPage} = await import('./model.js' + q);
const texts = {
  ru:{overview:'Обзор',music:'Музыка',home:'Дом',bridge:'Мост',nav:'Разделы',
      search:'Поиск разделов',none:'Нет доступных разделов',miss:'Ничего не найдено',
      supported:'Поддерживаются SBoom, Zvuk, SberHome и MQTT-SberGate',
      add:'Настроить интеграции',sb:'Открыть SBoom',homeLink:'Импорт из Сбера в HA',
      bridgeLink:'Экспорт из HA в Сбер',z:'Zvuk подключён. Для запуска по ID требуется SBoom.',
      unavailable:'Панель SBoom отключена или недоступна'},
  en:{overview:'Overview',music:'Music',home:'Home',bridge:'Bridge',nav:'Sections',
      search:'Find sections',none:'No available sections',miss:'No matches',
      supported:'Supported integrations include SBoom, Zvuk, SberHome and MQTT-SberGate',
      add:'Configure integrations',sb:'Open SBoom',homeLink:'Import from Sber into HA',
      bridgeLink:'Export from HA to Sber',z:'Zvuk connected. Playing by ID requires SBoom.',
      unavailable:'SBoom panel disabled or unavailable'}
};
define('sberstack-panel', class extends LitElement {
  static properties = {hass:{attribute:false},panel:{attribute:false},route:{attribute:false},
    narrow:{type:Boolean},query:{state:true}};
  static styles = [base,css`
    :host{height:100%;overflow:auto;background:var(--primary-background-color)}
    header,main{max-width:72rem;margin:auto;padding:16px}
    header{display:flex;align-items:center;gap:12px}
    article{min-width:0;background:var(--card-background-color);border-radius:var(--ss-radius,12px);padding:16px}
    article a{display:block;color:var(--primary-color)}
    @media(min-width:800px){main{display:grid;grid-template-columns:220px minmax(0,1fr);gap:20px}}
  `];
  willUpdate(changed) {
    if (changed.has('hass') && changed.get('hass')?.user?.id !== this.hass?.user?.id)
      this.query = '';
  }
  render() {
    const h = this.hass;
    if (!h?.user?.id) return html``;
    const t = texts[h.language?.split('-')[0]] ?? texts.en;
    const admin = h.user.is_admin === true;
    const music = h.panels?.sberstack?.config?.music ?? this.panel?.config?.music ?? {};
    const ids = sections({admin,music,panels:h.panels});
    const key = 'sberstack.page.' + h.user.id;
    let saved;
    try { saved = localStorage.getItem(key); } catch {}
    const current = selectPage(ids,this.route?.path,saved);
    if (this.route?.path?.split('/').filter(Boolean).at(-1) === current) {
      try { if (saved !== current) localStorage.setItem(key,current); } catch {}
    }
    const items = ids.map(id => ({id,label:t[id]}));
    const matches = items.slice(1).filter(i =>
      i.label.toLowerCase().includes((this.query ?? '').trim().toLowerCase()));
    return html`<header><ha-menu-button .hass=${h} .narrow=${this.narrow}></ha-menu-button>
      <strong>SberStack</strong></header>
      <main><sberstack-nav .items=${items} .current=${current} .label=${t.nav}></sberstack-nav>
      <article><h1>${t[current]}</h1>
      ${current === 'overview' ? html`
        ${ids.length > 1 ? html`<sberstack-search .label=${t.search} .value=${this.query}
          @sberstack-query=${e => {this.query = e.detail.value;}}></sberstack-search>` : ''}
        ${matches.map(i => html`<a href=${'/sberstack/'+i.id}>${i.label}</a>`)}
        ${matches.length ? '' : html`<sberstack-state kind="empty"
          .message=${ids.length > 1 ? t.miss : t.none}></sberstack-state>`}
        ${admin && ids.length === 1 ? html`<p>${t.supported}</p>` : ''}
        ${admin ? html`<a href="/config/integrations">${t.add}</a>` : ''}` : ''}
      ${current === 'music' ? html`
        ${music.sboom_ha && h.panels?.sboom ? html`<a href="/sboom">${t.sb}</a>` : ''}
        ${music.sboom_ha && !h.panels?.sboom ? html`<sberstack-state .message=${t.unavailable}></sberstack-state>` : ''}
        ${music.zvuk ? html`<sberstack-state .message=${t.z}></sberstack-state>` : ''}` : ''}
      ${current === 'home' ? html`<a href="/sberhome">${t.homeLink}</a>` : ''}
      ${current === 'bridge' ? html`<a href="/sber-mqtt-bridge">${t.bridgeLink}</a>` : ''}
      </article></main>`;
  }
});
```

- [x] **3.4.** Выполнить `npm test`. Ожидаются четыре зелёных теста. Проверить галерею через `python3 -m http.server 8765 --bind 127.0.0.1` по адресу `/examples/gallery.html`. После проверки закрыть локальный сервер. Добавить в `CHANGELOG.md` версию 0.4.0 с описанием панели.

```sh
git add custom_components/sberstack_ui/www/panel.js tests/panel.test.mjs CHANGELOG.md
git commit -m "feat: собрать навигацию SberStack UI 0.4.0" -m "Открывать разрешённые панели и учитывать смену пользователя."
```

### Task 4. Установка в HA и жизненный цикл

**Файлы** — создать `pyproject.toml`, `tests/test_panel.py` и файлы `manifest.json`, `__init__.py`, `config_flow.py`, `strings.json`, `translations/{en,ru}.json` под `custom_components/sberstack_ui/`. Обновить `README.md` и `CHANGELOG.md`.

**Интерфейсы** — HA вызывает `async_setup(hass, config)`, `async_setup_entry(hass, entry)` и `async_unload_entry(hass, entry)`. Они возвращают `bool`. Панель получает `config.music` с булевыми ключами `sboom_ha` и `zvuk`, а также `config.version`. Список маршрутов дома и моста приходит через HA с учётом пользователя. При отсутствии доступа не запрашиваем даже статусы закрытых модулей.

- [x] **4.1.** В `pyproject.toml` настроить изолированное тестирование. Проверить жизненный цикл в `tests/test_panel.py`. Использовать искусственные записи двух внешних доменов, чтобы тесты не загружали сетевые интеграции.

```toml
[dependency-groups]
dev = ["pytest-homeassistant-custom-component==0.13.375", "ruff==0.16.1"]

[tool.pytest.ini_options]
asyncio_mode = "auto"
pythonpath = ["."]
testpaths = ["tests"]

[tool.ruff]
target-version = "py314"
line-length = 100
```

```python
import pytest
from homeassistant.components import frontend
from homeassistant.config_entries import ConfigEntryState, SOURCE_USER
from homeassistant.data_entry_flow import FlowResultType
from pytest_homeassistant_custom_component.common import MockConfigEntry

from custom_components.sberstack_ui import DOMAIN

pytestmark = pytest.mark.usefixtures("enable_custom_integrations")

async def test_panel(hass):
    one = MockConfigEntry(domain="sboom_ha", state=ConfigEntryState.LOADED)
    two = MockConfigEntry(domain="sboom_ha", state=ConfigEntryState.LOADED)
    for speaker in (one, two):
        speaker.add_to_hass(hass)
    flow = await hass.config_entries.flow.async_init(DOMAIN, context={"source": SOURCE_USER})
    assert flow["type"] is FlowResultType.FORM
    result = await hass.config_entries.flow.async_configure(flow["flow_id"], {})
    assert result["type"] is FlowResultType.CREATE_ENTRY
    await hass.async_block_till_done()
    entry = result["result"]
    def music():
        return hass.data[frontend.DATA_PANELS]["sberstack"].config["music"]
    assert music() == {"sboom_ha": True, "zvuk": False}
    for speaker, live in ((one, True), (two, False)):
        speaker.mock_state(hass, ConfigEntryState.NOT_LOADED)
        await hass.async_block_till_done()
        assert music()["sboom_ha"] is live
    zvuk = MockConfigEntry(domain="zvuk")
    zvuk.add_to_hass(hass)
    zvuk.mock_state(hass, ConfigEntryState.LOADED)
    await hass.async_block_till_done()
    assert music() == {"sboom_ha": False, "zvuk": True}
    assert await hass.config_entries.async_unload(entry.entry_id)
    zvuk.mock_state(hass, ConfigEntryState.NOT_LOADED)
    await hass.async_block_till_done()
    assert not frontend.async_panel_exists(hass, "sberstack")
    assert await hass.config_entries.async_setup(entry.entry_id)
    assert music() == {"sboom_ha": False, "zvuk": False}

async def test_foreign_route(hass):
    frontend.async_register_built_in_panel(hass, "custom", frontend_url_path="sberstack",
                                           sidebar_title="Foreign")
    entry = MockConfigEntry(domain=DOMAIN)
    entry.add_to_hass(hass)
    assert not await hass.config_entries.async_setup(entry.entry_id)
    assert hass.data[frontend.DATA_PANELS]["sberstack"].sidebar_title == "Foreign"
```

- [x] **4.2.** Поднять отдельное окружение, выполнить тест. До создания интеграции ожидается ошибка импорта `DOMAIN`.

```sh
uv venv --python 3.14
uv pip install --group dev
.venv/bin/python -m pytest -q tests/test_panel.py
```

- [x] **4.3.** Создать манифест и одноразовую настройку через HA. Подключение подтверждается без ввода секретов.

```json
{
  "domain": "sberstack_ui",
  "name": "SberStack UI",
  "codeowners": ["@dzerik"],
  "config_flow": true,
  "dependencies": ["frontend", "http"],
  "integration_type": "service",
  "single_config_entry": true,
  "version": "0.5.0"
}
```

```python
# config_flow.py
import voluptuous as vol
from homeassistant import config_entries
from . import DOMAIN

class SberStackFlow(config_entries.ConfigFlow, domain=DOMAIN):
    VERSION = 1

    async def async_step_user(self, user_input=None):
        self._async_abort_entries_match()
        if user_input is None:
            return self.async_show_form(step_id="user", data_schema=vol.Schema({}))
        return self.async_create_entry(title="SberStack UI", data={})
```

`strings.json` и `translations/en.json` содержат один и тот же английский словарь. Для `translations/ru.json` используем второй словарь.

```json
{"config":{"step":{"user":{"title":"SberStack UI","description":"Add the SberStack panel to Home Assistant?"}},"abort":{"already_configured":"SberStack UI is already configured."}}}
```
```json
{"config":{"step":{"user":{"title":"SberStack UI","description":"Добавить панель SberStack в Home Assistant?"}},"abort":{"already_configured":"SberStack UI уже настроен."}}}
```

- [x] **4.4.** В `__init__.py` один раз зарегистрировать путь к статике и передать версию в адрес модуля. Регистрировать панель на запись. Подписку снимать при выгрузке. Не изменять чужую регистрацию с тем же адресом.

```python
from pathlib import Path
from homeassistant.components import frontend
from homeassistant.components.http import StaticPathConfig
from homeassistant.config_entries import SIGNAL_CONFIG_ENTRY_CHANGED
from homeassistant.core import callback
from homeassistant.exceptions import ConfigEntryError
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers.dispatcher import async_dispatcher_connect
from homeassistant.loader import async_get_integration

DOMAIN = "sberstack_ui"
ROUTE = "sberstack"
STATIC = "/sberstack_ui_static"
CONFIG_SCHEMA = cv.config_entry_only_config_schema(DOMAIN)

async def async_setup(hass, config):
    await hass.http.async_register_static_paths([
        StaticPathConfig(STATIC, str(Path(__file__).parent / "www"), cache_headers=False)
    ])
    return True

async def async_setup_entry(hass, entry):
    version = (await async_get_integration(hass, DOMAIN)).version
    if frontend.async_panel_exists(hass, ROUTE):
        raise ConfigEntryError("Panel URL /sberstack is already registered")

    def snapshot():
        return {key: bool(hass.config_entries.async_loaded_entries(key))
                for key in ("sboom_ha", "zvuk")}

    def publish(flags, update):
        frontend.async_register_built_in_panel(
            hass, component_name="custom", sidebar_title="SberStack",
            sidebar_icon="mdi:layers-triple", frontend_url_path=ROUTE,
            update=update, require_admin=False,
            config={"version": version, "music": flags, "_panel_custom": {
                "name": "sberstack-panel",
                "module_url": f"{STATIC}/panel.js?v={version}",
                "embed_iframe": False, "trust_external": False,
            }},
        )
        entry.runtime_data = hass.data[frontend.DATA_PANELS][ROUTE]

    flags = snapshot()
    publish(flags, False)

    @callback
    def changed(change, other):
        nonlocal flags
        if other.domain not in flags:
            return
        if hass.data[frontend.DATA_PANELS].get(ROUTE) is not entry.runtime_data:
            return
        fresh = snapshot()
        if fresh != flags:
            flags = fresh
            publish(flags, True)

    entry.async_on_unload(async_dispatcher_connect(hass, SIGNAL_CONFIG_ENTRY_CHANGED, changed))
    return True

async def async_unload_entry(hass, entry):
    if hass.data[frontend.DATA_PANELS].get(ROUTE) is entry.runtime_data:
        frontend.async_remove_panel(hass, ROUTE)
    return True
```

- [x] **4.5.** В README описать установку через копирование `custom_components/sberstack_ui` в каталог `custom_components` тестового HA, перезапуск, добавление SberStack UI в «Устройствах и службах» и отключение через ту же запись. Указать, что существующие карточки сохраняют своего поставщика. Обновить журнал для 0.5.0.
- [x] **4.6.** Выполнить полный набор. Ожидаются два теста Python, четыре теста Node и отсутствие ошибок линтера. В отдельном пустом тестовом экземпляре HA проверить пункт меню, кнопку открытия боковой панели на телефоне, прямые ссылки и отсутствие второго пункта при повторной загрузке. Проверить, что закрытие UI не меняет ни одной настройки провайдеров.

```sh
.venv/bin/ruff format custom_components tests/test_panel.py
.venv/bin/ruff check custom_components tests/test_panel.py
.venv/bin/python -m pytest -q
npm test
git add custom_components/sberstack_ui/{__init__.py,config_flow.py,manifest.json,strings.json,translations/en.json,translations/ru.json} pyproject.toml tests/test_panel.py README.md CHANGELOG.md
git diff --cached --check
git commit -m "feat: зарегистрировать панель SberStack UI 0.5.0" -m "Подключить панель к Home Assistant и отслеживать доступность музыкальных интеграций."
```

## Выход из этапа

При включении и отключении UI меняется только его собственная регистрация. Обычный пользователь не получает административных ссылок. При четырёх подключённых интеграциях видны раздел музыки и два разных направления обмена. При отсутствии интеграций администратор может перейти к их настройке. Галерея запускается без HA. Для отката достаточно отключить запись UI.

## Следующие самостоятельные поставки

| Поставка | Проверяемый результат перед переходом дальше |
|---|---|
| Музыкальная панель и карточка | Перенесены общая отрисовка плеера, караоке и адресация. Старая `custom:sboom-card` и новая карточка с разными целями работают до открытия панели. Нет повторной регистрации тегов и двойных команд. |
| Самостоятельный Zvuk | Свой профиль, каталог, очередь и поток работают без SBoom. Полный трек, перемотка и окончание ссылки проверены. Перенос защищает старую сессию. |
| Дом | Настроить импорт можно на чистом HA без UI. После этого переносим экраны SberHome, выбор дома и облачные настройки. |
| Мост | Не меняются действующие правила и каналы. Предпросмотр показывает происхождение сущностей. Журнал, JSON, диагностика и подтверждения проверены отдельно от исполнения. |
| Переход старых версий | Проверить 16 наборов с UI и без него, две роли, старые ресурсы, порядок загрузки, уведомление об обновлении и откат без повторной авторизации. Только после этого обсуждать отключение прежних панелей. |

Каждой поставке нужен свой план с тестами её владельца. В этом этапе отсутствуют запросы к облаку, перенос секретов, управление колонками и изменения в смежных репозиториях.
