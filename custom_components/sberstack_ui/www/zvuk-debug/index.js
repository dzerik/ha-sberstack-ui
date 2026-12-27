const q = new URL(import.meta.url).search;
const { LitElement, html, css, base, controls, define, nothing } = await import('../ui.js' + q);
const { samples } = await import('./requests.js' + q);
await import('../kit.js' + q);

const tabs = [
  { id: 'log', label: 'Журнал' },
  { id: 'editor', label: 'Отладчик запросов' },
];
const clock = (ms) => new Date(ms).toLocaleTimeString('ru-RU');
const pretty = (data) => JSON.stringify(data, null, 2);
const status = (row) => (row.ok ? 'OK' : row.error || 'Ошибка');
const errors = {
  invalid_args: 'Проверьте поля и типы данных. Доступны только запросы чтения из списка.',
  unauthorized: 'Нет доступа к диагностике или выбранной сущности.',
  not_found: 'Запись больше недоступна. Обновите журнал.',
  not_connected: 'Подключите профиль Zvuk в библиотеке.',
  expired: 'Авторизация Zvuk истекла.',
};

class ZvukDebug extends LitElement {
  static properties = {
    hass: { attribute: false },
    tab: { state: true },
    log: { state: true },
    detail: { state: true },
    filter: { state: true },
    failures: { state: true },
    group: { state: true },
    player: { state: true },
    draft: { state: true },
    index: { state: true },
    result: { state: true },
    busy: { state: true },
    error: { state: true },
  };
  static styles = [
    base,
    controls,
    css`
      :host {
        display: block;
        min-width: 0;
        container-type: inline-size;
      }
      section,
      .payload,
      .editor,
      .form {
        min-width: 0;
        display: grid;
        gap: 14px;
        align-content: start;
      }
      section {
        grid-template-columns: minmax(0, 1fr);
      }
      .payload,
      .editor {
        grid-template-columns: repeat(2, minmax(0, 1fr));
        align-items: start;
      }
      .payload {
        border-top: 1px solid var(--_line);
        padding-top: 12px;
      }
      .bar,
      .filters {
        display: flex;
        gap: 10px;
        align-items: center;
        flex-wrap: wrap;
      }
      .filters input[type='search'] {
        flex: 1 1 200px;
        min-width: 0;
      }
      p {
        margin: 0;
        color: var(--_secondary);
        font-size: 14px;
        line-height: 1.55;
      }
      .live,
      .ok {
        color: var(--_accent);
      }
      .fail,
      [role='alert'] {
        color: var(--error-color, #c23733);
        overflow-wrap: anywhere;
      }
      .scroll {
        overflow: auto;
        max-height: 46vh;
        min-width: 0;
      }
      table {
        border-collapse: collapse;
        font-size: 14px;
        width: 100%;
        text-align: left;
      }
      th,
      td {
        padding: 8px 10px;
        border-bottom: 1px solid var(--_line);
        vertical-align: middle;
      }
      th {
        color: var(--_secondary);
        position: sticky;
        top: 0;
        background: var(--_surface);
        font-weight: 500;
        z-index: 1;
      }
      td:first-child,
      td:last-child {
        white-space: nowrap;
        font-variant-numeric: tabular-nums;
      }
      td:last-child,
      th:last-child {
        text-align: right;
      }
      td button {
        padding: 0;
        background: none;
        text-align: left;
        justify-content: start;
        min-height: 36px;
      }
      tr:hover,
      tr[aria-selected='true'] {
        background: var(--_tint);
      }
      td small {
        display: block;
        color: var(--_secondary);
        overflow-wrap: anywhere;
      }
      textarea {
        box-sizing: border-box;
        resize: vertical;
        min-height: 210px;
        width: 100%;
        font: 14px/1.6 monospace;
        background: var(--_surface);
        color: var(--_text);
        border: 1px solid var(--_line);
        border-radius: 4px;
        padding: 12px;
      }
      .empty {
        padding: 20px 0;
        border-top: 1px solid var(--_line);
      }
      .editor sberstack-json-block,
      .payload sberstack-json-block {
        min-width: 0;
      }
      @container (max-width:800px) {
        .payload,
        .editor {
          grid-template-columns: minmax(0, 1fr);
        }
        thead {
          display: none;
        }
        table,
        tbody {
          display: block;
        }
        tr {
          display: grid;
          grid-template-columns: minmax(0, 1fr) auto;
          align-items: center;
          padding: 8px 0;
          border-bottom: 1px solid var(--_line);
        }
        td {
          padding: 2px 6px;
          border: 0;
          min-width: 0;
        }
        td:nth-child(2) {
          grid-column: 1/-1;
          grid-row: 1;
        }
        td:nth-child(3) {
          grid-column: 1/-1;
        }
        td:first-child {
          grid-row: 3;
        }
        td button {
          overflow-wrap: anywhere;
        }
      }
    `,
  ];

  connectedCallback() {
    super.connectedCallback();
    this.requestUpdate();
  }
  disconnectedCallback() {
    super.disconnectedCallback();
    this.reset();
  }
  reset() {
    clearTimeout(this.timer);
    this.owner = this.pending = null;
    this.log = this.detail = this.result = this.group = null;
    this.filter = this.error = this.draft = this.player = '';
    this.failures = this.busy = false;
    this.tab = 'log';
    this.index = 0;
  }
  willUpdate() {
    const owner = this.hass?.user?.is_admin && this.hass.user.id;
    if (owner === this.owner || !this.isConnected) return;
    this.reset();
    this.owner = owner;
    if (owner) {
      this.player = this.players[0] || '';
      this.fill(0);
      this.send('list');
    }
  }
  get players() {
    return Object.keys(this.hass?.states || {})
      .filter((id) => id.startsWith('media_player.'))
      .sort();
  }
  fill(i) {
    this.index = i;
    this.draft = pretty(samples(this.player)[i][1]);
    this.result = null;
    this.error = '';
  }
  async send(action, data = {}) {
    if (!this.owner || !this.isConnected) return;
    const token = (this.pending = {});
    clearTimeout(this.timer);
    this.busy = action !== 'list';
    this.error = '';
    try {
      const value = await this.hass.callWS({ type: 'zvuk/debug', action, ...data });
      if (token !== this.pending) return;
      if (action === 'detail') this.detail = value;
      else if (action === 'run') this.result = value;
      else {
        this.log = value;
        if (!value.rows.some((row) => row.id === this.detail?.id)) this.detail = null;
        if (!value.rows.some((row) => row.group === this.group)) this.group = null;
        if (action === 'clear') this.result = null;
      }
    } catch (e) {
      if (token === this.pending)
        this.error = errors[e?.code] || 'Не удалось получить ответ Zvuk. Повторите запрос.';
    } finally {
      if (token === this.pending) {
        this.busy = false;
        if (this.log?.active && this.tab === 'log') this.timer = setTimeout(() => this.send('list'), 2500);
      }
    }
  }
  select(tab) {
    this.tab = tab;
    this.error = '';
    clearTimeout(this.timer);
    if (tab === 'log') this.send('list');
  }
  edit() {
    this.select('editor');
    this.result = null;
    this.index = -1;
    this.draft = pretty(this.detail.request);
    this.player = this.detail.player || this.player;
  }
  run() {
    this.result = null;
    try {
      const request = JSON.parse(this.draft);
      if (!request || typeof request !== 'object' || Array.isArray(request)) throw Error();
      this.send('run', { request });
    } catch {
      this.error = 'Проверьте JSON запроса.';
    }
  }
  json(label, value) {
    return html`<sberstack-json-block
      .hass=${this.hass}
      .label=${label}
      .value=${value}
    ></sberstack-json-block>`;
  }
  summary(row) {
    return html`<div class="bar">
      <strong>${row.operation}</strong>
      <span class=${row.ok ? 'ok' : 'fail'}>${status(row)}</span> ${row.ms} мс
      ${row.response?.__truncated__ ? html`<small>Показана часть ответа</small>` : nothing}
    </div>`;
  }
  journal() {
    const { log, detail } = this;
    if (!log) return html`<button @click=${() => this.send('list')}>Обновить</button>`;
    const query = this.filter.trim().toLowerCase();
    const rows = log.rows.filter(
      (row) =>
        (!this.failures || !row.ok) &&
        (!this.group || row.group === this.group) &&
        [row.operation, row.action, row.player, row.error, row.group, row.content_id]
          .join(' ')
          .toLowerCase()
          .includes(query)
    );
    return html`<section>
      <div class="bar">
        <button
          class=${log.active ? '' : 'primary'}
          ?disabled=${this.busy}
          @click=${() => this.send(log.active ? 'stop' : 'start')}
        >
          ${log.active ? 'Остановить' : 'Начать запись'}
        </button>
        <button ?disabled=${this.busy} @click=${() => this.send('list')}>Обновить</button>
        <button ?disabled=${this.busy || !log.rows.length} @click=${() => this.send('clear')}>
          Очистить
        </button>
        <span class=${log.active ? 'live' : ''}
          >${log.active ? 'Запись до ' + clock(log.until * 1000) : 'Запись выключена'}</span
        >
      </div>
      <p>
        Ваши запросы и автоматизации HA. До ${log.limit} записей в памяти на 15 минут. В журнале видны
        поисковые запросы и названия. Перед отправкой проверьте содержимое.
      </p>
      <div class="filters">
        <input
          type="search"
          aria-label="Фильтр журнала"
          placeholder="Операция, сущность, ID или ошибка"
          .value=${this.filter}
          @input=${(e) => (this.filter = e.target.value)}
        />
        <label
          ><input
            type="checkbox"
            .checked=${this.failures}
            @change=${(e) => (this.failures = e.target.checked)}
          />
          Только ошибки</label
        >
        ${this.group ? html`<button @click=${() => (this.group = null)}>Все цепочки</button>` : nothing}
        <small>${rows.length} из ${log.rows.length}</small>
        <sberstack-copy-button
          .hass=${this.hass}
          .value=${rows}
          label="Копировать сводку"
        ></sberstack-copy-button>
      </div>
      ${rows.length
        ? html`<div class="scroll">
            <table>
              <thead>
                <tr>
                  <th>Время</th>
                  <th>Запрос и сущность</th>
                  <th>Результат</th>
                  <th>Время, мс</th>
                </tr>
              </thead>
              <tbody>
                ${rows.map(
                  (row) => html`<tr aria-selected=${row.id === detail?.id ? 'true' : 'false'}>
                    <td>${clock(row.time)}<small>№ ${row.group}</small></td>
                    <td>
                      <button @click=${() => this.send('detail', { row_id: row.id })}>
                        ${[row.operation, row.action, row.content_id].filter(Boolean).join(' · ')}
                      </button>
                      <small>${row.player}</small>
                    </td>
                    <td class=${row.ok ? 'ok' : 'fail'}>${status(row)}</td>
                    <td>${row.ms}</td>
                  </tr>`
                )}
              </tbody>
            </table>
          </div>`
        : html`<p class="empty">
            ${log.rows.length
              ? 'По фильтру ничего не найдено.'
              : 'Журнал пуст. Включите запись и повторите действие в «Музыке».'}
          </p>`}
      ${detail && rows.some((r) => r.id === detail.id)
        ? html`
            <div class="bar">
              ${this.summary(detail)}
              <button
                @click=${() => {
                  this.group = detail.group;
                  this.filter = '';
                  this.failures = false;
                }}
              >
                Цепочка № ${detail.group}
              </button>
              ${detail.replayable ? html`<button @click=${this.edit}>В редактор</button>` : nothing}
            </div>
            <div class="payload">
              ${this.json('Запрос', detail.request)}${this.json(
                'Ответ',
                detail.response ?? { error: detail.error }
              )}
            </div>
          `
        : nothing}
    </section>`;
  }
  editor() {
    return html`<div class="editor">
      <div class="form">
        <label
          >Шаблон запроса<select ?disabled=${this.busy} aria-label="Шаблон запроса" @change=${(e) => this.fill(+e.target.value)}>
            ${this.index < 0 ? html`<option selected disabled>Из журнала</option>` : nothing}
            ${samples(this.player).map(
              ([label], i) => html`<option .selected=${this.index === i} value=${i}>${label}</option>`
            )}
          </select></label
        >
        ${this.draft.includes('"player"')
          ? html`<label
              >Плеер<select
                ?disabled=${this.busy}
                @change=${(e) => {
                  try {
                    const obj = JSON.parse(this.draft);
                    this.player = obj.player = e.target.value;
                    this.draft = pretty(obj);
                    this.result = null;
                  } catch {
                    this.error = 'Проверьте JSON запроса.';
                  }
                }}
              >
                ${this.players.map(
                  (id) =>
                    html`<option .selected=${id === this.player} value=${id}>
                      ${this.hass.states[id].attributes.friendly_name || id} · ${id}
                    </option>`
                )}
              </select></label
            >`
          : nothing}
        <label
          >JSON запроса<textarea
            aria-label="JSON запроса"
            ?readonly=${this.busy}
            spellcheck="false"
            maxlength="8000"
            .value=${this.draft}
            @input=${(e) => {
              this.draft = e.target.value;
              this.result = null;
              this.error = '';
            }}
          ></textarea>
        </label>
        <div class="bar">
          <button class="primary" ?disabled=${this.busy} @click=${this.run}>
            ${this.busy ? 'Выполняется…' : 'Выполнить запрос'}
          </button>
          <sberstack-copy-button
            .hass=${this.hass}
            .value=${this.draft}
            label="Копировать запрос"
          ></sberstack-copy-button>
        </div>
        <p>
          Только чтение. Введите свои ID или откройте запрос из журнала. Профиль выбирается автоматически.
        </p>
      </div>
      <div class="form">
        ${this.result
          ? html`${this.summary(this.result)}
            ${this.json('Ответ', this.result.response ?? { error: this.result.error })}`
          : html`<p>Здесь появится ответ после выполнения запроса.</p>`}
      </div>
    </div>`;
  }
  render() {
    if (!this.owner) return nothing;
    return html`<sberstack-tabs
      .items=${tabs}
      .current=${this.tab}
      label="Диагностика Zvuk"
      @sberstack-tab=${(e) => this.select(e.detail.id)}
    >
      <section slot=${this.tab}>
        ${this.error ? html`<p role="alert">${this.error}</p>` : nothing}
        ${this.tab === 'log' ? this.journal() : this.editor()}
      </section>
    </sberstack-tabs>`;
  }
}
define('sberstack-zvuk-debug', ZvukDebug);
