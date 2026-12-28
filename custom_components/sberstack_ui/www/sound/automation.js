/** Compose automation YAML locally. No configuration edits or play calls. */
const q = new URL(import.meta.url).search;
const { html, LitElement, define, base, controls, nothing, icon, brand } = await import('../ui.js' + q);
const {
  names,
  directNative,
  nativeTypes,
  dedicated,
  noId,
  chooseSource,
  makeConfig,
  automationYaml,
  digits,
} = await import('./automation-yaml.js' + q);
const { catalogue, searchKind, snapshot } = await import('./automation-catalogue.js' + q);
const { outputs } = await import('../card-config.js' + q);
const { genres } = await import('./recommendations.js' + q);
const { style } = await import('./automation-style.js' + q);
await import('./item.js' + q);
const days = { mon: 'Пн', tue: 'Вт', wed: 'Ср', thu: 'Чт', fri: 'Пт', sat: 'Сб', sun: 'Вс' };
const actionOptions = {
  event: 'Событие',
  state: 'Состояние сущности',
  numeric_state: 'Числовой порог',
  time: 'По времени',
  sun: 'Солнце',
};
const modes = { list: 'automations.yaml', editor: 'Редактор HA', action: 'Только действие' };
const pick = (v, entries) =>
  Object.entries(entries).map(
    ([k, t]) => html`<option value=${k} .selected=${k === String(v)}>${t}</option>`,
  );
const describe = (p) =>
  names[p.source] +
  (p.query
    ? ' · ' + p.query
    : p.content_id
      ? ' · ' + p.content_id
      : p.content_ids
        ? ' · ' + p.content_ids.length
        : p.track_ids
          ? ' · ' + p.track_ids.length
          : '');
export function requestAutomation(host, item) {
  host.dispatchEvent(
    new CustomEvent('zvuk-automation', { detail: item || {}, bubbles: true, composed: true }),
  );
}
export function flowAutomation(host, readOptions) {
  if (!host.hass?.services?.zvuk?.play) return nothing;
  return html`<button
    class="action"
    aria-label="В автоматизацию · Мой поток"
    title="В автоматизацию · Мой поток"
    @click=${() => requestAutomation(host, { source: 'personal', options: readOptions?.() || {} })}
  >
    ${icon('', automationIcon)} В автоматизацию
  </button>`;
}
export const automationIcon = 'M3 4h18v16H3zM7 2v4m10-4v4M3 9h18m-11 3 5 2-5 3Z';

class AutomationEditor extends LitElement {
  static properties = {
    hass: { attribute: false },
    entity: {},
    modules: { attribute: false },
    item: { attribute: false },
    state: { state: true },
    info: { state: true },
    busy: { state: true },
    note: { state: true },
    rows: { state: true },
  };
  static styles = [base, controls, style];
  constructor() {
    super();
    this.next = null;
    this.seq = 0;
    this.info = {};
    this.rows = [];
    this.note = '';
    this.state = {
      alias: '',
      id: 'zvuk_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7),
      player: '',
      when: 'event',
      events: '',
      entities: [],
      to: 'on',
      threshold: '',
      time: '08:00',
      days: [],
      policy: 'default',
      source: 'favorites',
      queue: [],
      items: [],
      lookup: '',
      category: 'discover',
      query: '',
      mode: 'list',
      opts: {},
      limit: '',
    };
  }
  set(patch) {
    if (
      this.snapshotSeq === this.seq &&
      ['items', 'player', 'lookup', 'manual', 'query', 'category', 'parent', 'source'].some(
        (key) => Object.hasOwn(patch, key) && patch[key] !== this.state[key],
      )
    ) {
      this.seq++;
      this.busy = false;
    }
    this.state = { ...this.state, ...patch };
  }
  get native() {
    return this.hass?.entities?.[this.state.player]?.platform === 'sboom_ha';
  }
  get exclusive() {
    return dedicated.includes(this.state.source);
  }
  get outputs() {
    return outputs(this.hass, this.modules);
  }
  get enabled() {
    return !!this.hass?.services?.zvuk?.play;
  }
  firstUpdated() {
    this.owner = this.hass?.user?.id;
    const player = this.entity || this.outputs[0]?.[0] || '';
    this.set({
      player,
      alias: this.autoName(player),
      events: this.state.id,
    });
    const item = this.item || {};
    let source = this.native ? 'track' : 'favorites';
    if (item.source === 'personal' || item.source === 'favorites') source = item.source;
    else if (item.kind || item.type) {
      try {
        source = chooseSource(item).source;
      } catch {}
    }
    if (this.native && !nativeTypes.includes(source)) source = 'track';
    if (item.track_ids?.length) source = 'tracks';
    this.reset(source);
    if (source === 'personal' && item.options) this.set({ opts: { ...item.options } });
    if (item.track_ids?.length) this.set({ manual: item.track_ids.join(', ') });
    else if ((item.kind || item.type) && digits.test(item.id ?? item.track_id) && chooseType(item) === source)
      this.set({ items: [{ ...item, id: String(item.id ?? item.track_id) }] });
    this.renderRoot.querySelector('dialog').showModal();
    this.hass
      .callWS({ type: 'zvuk/automation_catalogue' })
      .then((data) => {
        if (this.isConnected && this.hass.user?.id === this.owner) this.info = data;
      })
      .catch(() => {
        if (this.isConnected) this.info = { failed: true };
      });
  }
  updated(changes) {
    if (changes.has('hass') && this.hass?.user?.id !== this.owner)
      this.renderRoot.querySelector('dialog')?.close();
  }
  disconnectedCallback() {
    this.seq++;
    clearTimeout(this.timer);
    super.disconnectedCallback();
  }
  reset(source) {
    this.seq++;
    clearTimeout(this.timer);
    this.next = null;
    this.rows = [];
    this.note = '';
    this.busy = false;
    const solo = dedicated.includes(source);
    this.set({
      source,
      category: 'discover',
      lookup: '',
      manual: '',
      items: [],
      parent: null,
      query: '',
      resume: false,
      opts: {},
      ...(solo ? { queue: [], shuffle: false, policy: 'default', limit: '' } : {}),
      ...(this.native || source === 'station' ? { transcode: false } : {}),
    });
    if (['station', 'personal_playlist', 'recommendations'].includes(source)) this.load();
  }
  load(offset = 0, debounce = 0) {
    const seq = ++this.seq;
    clearTimeout(this.timer);
    this.next = null;
    this.note = '';
    this.busy = true;
    if (!offset) this.rows = [];
    const { lookup, source, category, parent } = this.state;
    this.timer = setTimeout(async () => {
      try {
        const page = await catalogue(this.hass, source, lookup.trim(), category, parent, offset);
        if (seq !== this.seq || !this.isConnected) return;
        this.rows = [...this.rows, ...page.items];
        this.next = page.next > offset ? page.next : null;
        if (!this.rows.length && !this.next) this.note = 'В этом разделе ничего не найдено';
      } catch {
        if (seq === this.seq) this.note = 'Раздел недоступен. Проверьте подключение профиля Zvuk.';
      } finally {
        if (seq === this.seq) this.busy = false;
      }
    }, debounce);
  }
  part() {
    const s = this.state,
      k = s.source,
      part = { source: k };
    const ids = s.items.map((i) => String(i.id));
    if (k === 'tracks') part.track_ids = s.manual?.trim() ? s.manual.trim().split(/[\s,]+/) : ids;
    else if (k === 'search') part.query = s.query.trim();
    else if (['personal', 'wave'].includes(k)) part.options = { ...s.opts };
    else if (!noId.includes(k) || (k === 'recommendations' && ids.length)) {
      if (ids.length > 1) part.content_ids = ids;
      else if (ids.length) part.content_id = ids[0];
    }
    if (k === 'book' && s.resume) part.resume = true;
    return part;
  }
  config() {
    const s = this.state;
    if (!this.enabled) throw Error('Для динамических источников нужен Zvuk 1.9 или новее');
    if (!this.outputs.some(([id]) => id === s.player)) throw Error('Выберите доступный плеер');
    const active = this.part();
    const waiting =
      s.queue.length &&
      ((!noId.includes(active.source) && !active.content_id && !active.content_ids) ||
        (active.source === 'tracks' && !active.track_ids.length) ||
        (active.source === 'search' && !active.query));
    const parts = waiting ? s.queue : [...s.queue, active];
    return makeConfig({ ...s, native: this.native, parts });
  }
  autoName(player) {
    return 'Zvuk · ' + (this.hass.states?.[player]?.attributes?.friendly_name || 'Музыка');
  }
  changePlayer(player) {
    const s = this.state;
    this.set({ player, alias: s.alias === this.autoName(s.player) ? this.autoName(player) : s.alias });
    if (this.native) {
      this.set({ transcode: false, resume: false });
      if (!nativeTypes.includes(s.source)) {
        this.reset('track');
        this.note = 'Этот источник недоступен на Сберколонке. Выберите музыку, книгу или подкаст.';
      }
    }
  }
  field(key, title, values) {
    const val = this.state[key];
    return html`<label
      >${title}<select
        id=${key === 'when' ? 'trigger' : key}
        @change=${(e) => this.set({ [key]: e.target.value })}
      >
        ${pick(val, values)}
      </select></label
    >`;
  }
  input(key, title, type = 'text') {
    return html`<label
      >${title}<input
        type=${type}
        .value=${this.state[key] ?? ''}
        @input=${(e) => this.set({ [key]: e.target.value })}
    /></label>`;
  }
  checks(selected, values, change) {
    return html`<div class="labels">
      ${Object.entries(values).map(([key, title]) => html`<label><input type="checkbox" .checked=${selected.includes(key)} @change=${(e) => change(e.target.checked ? [...selected, key] : selected.filter((v) => v !== key))} />${title}</label>`)}
    </div>`;
  }
  check(key, title) {
    return html`<label
      ><input
        type="checkbox"
        .checked=${!!this.state[key]}
        @change=${(e) => this.set({ [key]: e.target.checked })}
      />${title}</label
    >`;
  }
  triggers() {
    const s = this.state;
    return html`<div class="row">
        ${this.field('when', 'Когда', actionOptions)}
        ${s.when === 'time' ? this.input('time', 'Время', 'time') : s.when === 'event' ? this.input('events', 'Имена событий через запятую') : s.when === 'sun' ? this.field('sun', 'Событие', { sunset: 'Закат', sunrise: 'Восход солнца' }) : nothing}
      </div>
      ${
        ['state', 'numeric_state'].includes(s.when)
          ? html`<label
                >Сущности<select
                  id="states"
                  multiple
                  @change=${(e) => this.set({ entities: Array.from(e.target.selectedOptions, (o) => o.value) })}
                >
                  ${Object.entries(this.hass.states).map(([id, e]) => html`<option value=${id} .selected=${s.entities.includes(id)}>${e.attributes.friendly_name || id} · ${id}</option>`)}
                </select></label
              >
              ${s.when === 'state' ? this.input('to', 'Новое состояние · несколько через запятую') : html`<div class="row">${this.input('threshold', 'Порог', 'number')}${this.check('below', 'Ниже порога')}</div>`}`
          : nothing
      }
      <details ?open=${s.when === 'time' || !!s.days.length}>
        <summary>
          Дни недели · ${s.days.length ? s.days.map((d) => days[d]).join(', ') : 'каждый день'}
        </summary>
        ${this.checks(s.days, days, (days) => this.set({ days }))}
      </details>`;
  }
  settings() {
    const s = this.state,
      o = s.opts;
    const update = (k, v) => {
      const opts = { ...o };
      if (v === '' || (Array.isArray(v) && !v.length)) delete opts[k];
      else opts[k] = v;
      this.set({ opts });
    };
    const option = (k, title, values) =>
      html`<label
        >${title}<select
          @change=${(e) => update(k, e.target.value === '' || k === 'language' ? e.target.value : Number(e.target.value))}
        >
          ${pick(o[k] ?? '', values)}
        </select></label
      >`;
    return html`<div class="row">
        ${[
          ['mood', 'Настроение'],
          ['energy', 'Энергия'],
        ].map(
          ([key, label]) =>
            html`<label
              >${label} · ${Math.round((o[key] ?? 0.5) * 100)}%<input
                type="range"
                min="0"
                max="1"
                step="0.05"
                .value=${o[key] ?? 0.5}
                @input=${(e) => update(key, Number(e.target.value))}
            /></label>`,
        )}
      </div>
      <div class="row">
        ${option('popular', 'Популярность', { '': 'Любая', 0: 'Открытия', 1: 'Хиты' })}
        ${s.source === 'personal' ? html`${option('language', 'Язык', { '': 'Любой', russian: 'Русский', foreign: 'Иностранный' })}${option('vocal', 'Вокал', { '': 'Любой', 0: 'Без вокала', 1: 'С вокалом' })}` : nothing}
      </div>
      ${s.source === 'personal' ? html`<strong>Жанры</strong>${this.checks(o.genres || [], genres, (v) => update('genres', v))}` : nothing}`;
  }
  choose(item) {
    const s = this.state;
    if (item.kind === 'grid') {
      this.set({ category: item.id, lookup: '' });
      this.load();
      return;
    }
    if (['chapter', 'episode'].includes(s.source) && !s.parent) {
      this.set({ parent: item });
      this.load();
      return;
    }
    const many = !this.exclusive && !['recommendations'].includes(s.source);
    const items = many ? [...s.items, item] : [item];
    this.set({ items, manual: '' });
  }
  async saveSnapshot(key) {
    const s = this.state,
      id = key === 'queue' ? s.player : key === 'search' ? s.query : s.items[0]?.id;
    const seq = ++this.seq;
    clearTimeout(this.timer);
    this.busy = true;
    this.note = '';
    this.snapshotSeq = seq;
    try {
      const ids = await snapshot(this.hass, key, id);
      if (seq !== this.seq || !this.isConnected) return;
      if (!ids?.length || !ids.every((v) => digits.test(v))) throw Error();
      this.reset('tracks');
      this.set({ manual: ids.join(', ') });
    } catch (error) {
      if (seq === this.seq)
        this.note =
          error.message === 'not_music'
            ? 'Выберите плеер с музыкальным списком. Для книг и подкастов используйте отдельный источник.'
            : 'Не удалось получить список треков.';
    } finally {
      if (seq === this.seq) this.busy = false;
    }
  }
  items() {
    const s = this.state,
      k = s.source;
    const lookup = !['station', 'personal_playlist', 'named_wave', 'recommendations'].includes(k);
    const rows = k === 'named_wave' ? this.info.waves || [] : this.rows;
    return html` ${s.items.map(
      (row, i) =>
        html`<div class="part">
          <sberstack-music-item .item=${row}></sberstack-music-item>
          <button aria-label="Убрать" @click=${() => this.set({ items: s.items.filter((_, n) => n !== i) })}>
            ${icon('cross')}
          </button>
        </div>`,
    )}
    ${k === 'tracks' ? html`<label>ID треков по порядку<textarea rows="2" .value=${s.manual || s.items.map((i) => i.id).join(', ')} @input=${(e) => this.set({ items: [], manual: e.target.value })}></textarea></label>` : nothing}
    ${
      lookup
        ? html`<div class="row">
            <label
              >Найти в Zvuk<input
                type="search"
                id="lookup"
                autocomplete="off"
                placeholder="Название, ссылка или ID"
                .value=${s.lookup}
                @input=${(e) => {
                  this.set({ lookup: e.target.value, parent: null });
                  this.load(0, 260);
                }}
            /></label>
            ${
              ['book', 'podcast'].includes(searchKind(k))
                ? nothing
                : html`<label
                    >Где искать<select
                      @change=${(e) => {
                        this.set({ category: e.target.value, lookup: '', parent: null });
                        this.load();
                      }}
                    >
                      ${pick(s.category, { discover: 'Обзор', favorites: 'Избранное', history: 'История', main: 'Главная', new: 'Новинки', editorial: 'Подборки редакции', genres: 'Жанры' })}
                    </select></label
                  >`
            }
          </div>`
        : nothing
    }
    ${
      s.category === 'favorites' && !s.lookup && !s.items.length
        ? html`<button @click=${() => this.reset('favorites')}>Выбрать все любимые треки</button>`
        : nothing
    }
    ${
      s.parent
        ? html`<button
            @click=${() => {
              this.set({ parent: null });
              this.load();
            }}
          >
            ← ${s.parent.title}
          </button>`
        : nothing
    }
    ${
      rows.length || this.next
        ? html`<div class="results">
            ${rows.map(
              (item) =>
                html`<button class="result" @click=${() => this.choose(item)}>
                  <sberstack-music-item .item=${item} .kind=${searchKind(k)}></sberstack-music-item
                  >${icon(item.kind === 'grid' ? 'arrow' : 'plus')}
                </button>`,
            )}
            ${this.next ? html`<button ?disabled=${this.busy} @click=${() => this.load(this.next)}>Ещё</button>` : nothing}
          </div>`
        : nothing
    }
    ${k === 'book' && !this.native ? this.check('resume', 'Продолжить с закладки, если она есть') : nothing}`;
  }
  sources() {
    const s = this.state,
      k = s.source;
    const canFreeze =
      ['favorites', 'history'].includes(k) ||
      (s.items.length === 1 &&
        ['playlist', 'release', 'artist', 'personal_playlist', 'recommendations'].includes(k)) ||
      (k === 'search' && s.query.trim());
    const valid = (() => {
      try {
        makeConfig({ ...s, native: this.native, when: 'event', events: 'ok', parts: [this.part()] });
        return true;
      } catch {
        return false;
      }
    })();
    const opts = Object.entries(names).filter(
      ([a]) =>
        (!this.native || nativeTypes.includes(a)) &&
        ((!s.queue.length && s.policy === 'default') || !dedicated.includes(a)),
    );
    return html`<h3>${brand('music', 19)} Что включить</h3>
      ${s.queue.map(
        (part, i) =>
          html`<div class="part">
            <span>${i + 1}. ${describe(part)}</span>
            <button
              ?disabled=${!i}
              aria-label="Выше"
              @click=${() => {
                const queue = [...s.queue];
                queue.splice(i - 1, 0, ...queue.splice(i, 1));
                this.set({ queue });
              }}
            >
              ↑
            </button>
            <button
              aria-label="Удалить источник"
              @click=${() => this.set({ queue: s.queue.filter((_, n) => n !== i) })}
            >
              ${icon('cross')}
            </button>
          </div>`,
      )}
      <label
        >Источник<select id="source" @change=${(e) => this.reset(e.target.value)}>
          ${pick(k, Object.fromEntries(opts))}
        </select></label
      >
      ${this.native ? html`<small>SBoom запускает музыку на выбранной колонке или стереопаре по ID. Личные списки и подборки берутся из профиля Zvuk.</small>` : nothing}
      ${
        ['wave', 'personal'].includes(k)
          ? this.settings()
          : k === 'search'
            ? html`<label
                  >Запрос<input
                    type="search"
                    list="popular"
                    maxlength="200"
                    .value=${s.query}
                    @input=${(e) => this.set({ query: e.target.value })}
                /></label>
                <datalist id="popular">
                  ${(this.info.searches || []).map((t) => html`<option value=${t}></option>`)}</datalist
                ><small>Повторить поиск при каждом запуске.</small>`
            : ['favorites', 'history'].includes(k)
              ? html`<small>Zvuk обновит список при каждом запуске.</small>`
              : k === 'kids'
                ? html`<small>Только треки с явной детской маркировкой и без 18+.</small>`
                : this.items()
      }
      ${this.busy ? html`<small role="status">Загружаю…</small>` : nothing}
      ${this.note ? html`<small role="status">${this.note}</small>` : nothing}
      ${
        !this.exclusive
          ? html`<div class="row">
              <button
                ?disabled=${!valid || this.busy}
                @click=${() => {
                  this.set({ queue: [...s.queue, this.part()] });
                  this.reset('track');
                }}
              >
                ${icon('plus')} Ещё источник
              </button>
              ${canFreeze ? html`<button ?disabled=${this.busy} @click=${() => this.saveSnapshot(k)}>Сохранить состав</button>` : nothing}
              ${k === 'tracks' ? html`<button ?disabled=${this.busy} @click=${() => this.saveSnapshot('queue')}>Текущий список</button>` : nothing}
              ${k === 'tracks' && this.native ? html`<small>Сохранится загруженная часть музыкальной очереди SBoom.</small>` : nothing}
            </div>`
          : nothing
      }
      ${
        this.exclusive
          ? nothing
          : html`<div class="row">
                ${this.field('policy', 'Ограничение', { default: 'По правилам аккаунта', clean: 'Без 18+', kids: 'Детское' })}
                <label
                  >Число треков<input
                    type="number"
                    placeholder="Все доступные"
                    min="1"
                    max="2000"
                    .value=${s.limit}
                    @input=${(e) => this.set({ limit: e.target.value })}
                /></label>
              </div>
              ${s.policy !== 'default' ? html`<small>Треки с неизвестной маркировкой исключаются. Если ничего не подходит, запуск отменяется. Для эфира, книг и подкастов снимите ограничение.</small>` : nothing}`
      }
      <div class="labels">
        ${this.exclusive ? nothing : this.check('shuffle', 'Перемешать')}${!this.native && k !== 'station' ? this.check('transcode', 'Перекодировать в MP3') : nothing}
      </div>
      ${!this.native && this.exclusive ? html`<small>Для эфира и речи отключены объединение, перемешивание и ограничения по маркировке.</small>` : nothing}`;
  }
  download(text) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'application/yaml;charset=utf-8' }));
    a.download = this.state.mode === 'list' ? 'automations.yaml' : 'zvuk-' + this.state.mode + '.yaml';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  preview() {
    const s = this.state;
    let text = '',
      needsGrant = false,
      error;
    try {
      const config = this.config();
      needsGrant = !this.native || !directNative(config.actions[0].data);
      if (this.native && needsGrant && this.info.sboom_personal === false)
        throw Error('Для личных списков и подбора обновите SBoom.');
      text = automationYaml(config, s.mode);
    } catch (e) {
      error = e.message;
    }
    return html`<div class="toolbar">
        ${this.field('mode', 'Формат YAML', modes)}
        ${
          text
            ? html`<sberstack-copy-button
                  .hass=${this.hass}
                  .value=${text}
                  label="Копировать YAML"
                ></sberstack-copy-button>
                <button
                  title="Скачать YAML"
                  aria-label="Скачать YAML"
                  class="bare"
                  @click=${() => this.download(text)}
                >
                  ${icon('download')}
                </button>`
            : nothing
        }
      </div>
      ${error ? html`<p class="hint" role="status">${error}</p>` : html`<pre tabindex="0">${text}</pre>`}
      ${needsGrant && this.info.player !== s.player ? html`<div class="alert">Для запуска без пользователя разрешите этот плеер в настройках Zvuk из профиля администратора.</div>` : nothing}
      <small
        >${s.mode === 'list' ? 'Добавьте элемент к существующему списку автоматизаций.' : s.mode === 'editor' ? 'Вставьте в YAML-редактор одной автоматизации HA.' : 'Вставьте в YAML-редактор одного действия.'}
        Настройки HA остаются без изменений.</small
      >`;
  }
  render() {
    const s = this.state;
    return html`<dialog
      aria-labelledby="builder-title"
      @close=${() => this.dispatchEvent(new CustomEvent('dismiss'))}
    >
      <header>
        ${icon('', 'M3 4h18v16H3zM7 2v4m10-4v4M3 9h18m-11 3 5 2-5 3Z')}
        <h2 id="builder-title">Музыка в автоматизации</h2>
        <button aria-label="Закрыть" @click=${() => this.renderRoot.querySelector('dialog').close()}>
          ${icon('cross')}
        </button>
      </header>
      <main>
        <form
          @submit=${(e) => e.preventDefault()}
          @keydown=${(e) => {
            if (e.key === 'Enter' && e.target.tagName === 'INPUT') e.preventDefault();
          }}
        >
          ${this.input('alias', 'Название автоматизации')} ${this.triggers()}
          <section>
            <label
              >Где воспроизвести<select id="player" @change=${(e) => this.changePlayer(e.target.value)}>
                ${!this.outputs.some(([id]) => id === s.player) ? html`<option value="" selected disabled>Выберите плеер</option>` : nothing}
                ${this.outputs.map(([id, name]) => html`<option value=${id} .selected=${id === s.player}>${name}</option>`)}
              </select></label
            >
            <div class="output">${s.player}</div>
          </section>
          <section>${this.sources()}</section>
        </form>
        <aside>${this.preview()}</aside>
      </main>
    </dialog>`;
  }
}
function chooseType(item) {
  try {
    return chooseSource(item).source;
  } catch {
    return null;
  }
}
define('sberstack-automation', AutomationEditor);
