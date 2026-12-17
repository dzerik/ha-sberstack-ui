const q = new URL(import.meta.url).search;
const { html, css, base, define, LitElement, nothing, icon } = await import('./ui.js' + q);
const { keyFor, title, tr, issue, validate } = await import('./card-config.js' + q);
const { destinations, saveCard } = await import('./dashboard.js' + q);
await import('./cards.js' + q);

const groups = {
  overview: ['overview'],
  music: ['player', 'music', 'lyrics', 'speaker'],
  home: ['device', 'room', 'scenario'],
  bridge: ['bridge'],
};

function portable(kind, config) {
  const data = validate(kind, {}),
    key = keyFor(kind);
  if (key && config[key]) data[key] = config[key];
  if (config.name) data.name = config.name;
  if (kind === 'player' && config.compact) data.compact = true;
  return data;
}

define(
  'sberstack-blocks',
  class extends LitElement {
    static properties = {
      hass: { attribute: false },
      page: { attribute: false },
      music: { attribute: false },
      config: { state: true },
      stage: { state: true },
      loading: { state: true },
      writing: { state: true },
      opened: { state: true },
    };
    static styles = [
      base,
      css`
        :host {
          container-type: inline-size;
          margin-block: 16px;
        }
        .grid {
          display: grid;
          grid-template-columns: minmax(0, 1fr);
          align-items: start;
          gap: 18px;
        }
        .tools {
          display: grid;
          gap: 12px;
          min-width: 0;
        }
        button,
        select {
          border: 1px solid var(--_line);
          font: inherit;
          background: var(--_surface);
          color: inherit;
          border-radius: 12px;
          min-height: 44px;
          padding: 10px 12px;
          cursor: pointer;
        }
        button {
          display: inline-flex;
          align-items: center;
          gap: 8px;
          justify-content: center;
        }
        button:disabled {
          opacity: 0.6;
          cursor: default;
        }
        .primary {
          color: var(--text-primary-color, white);
          background: var(--_accent);
          font-weight: 550;
        }
        label {
          font-size: 14px;
          color: var(--_secondary);
          display: grid;
          gap: 5px;
        }
        select {
          width: 100%;
          min-width: 0;
          color: var(--ss-text, var(--primary-text-color, #162d2c));
        }
        .actions {
          display: flex;
          flex-wrap: wrap;
          gap: 8px;
        }
        .box {
          min-width: 0;
          border: 1px solid var(--_line);
          border-radius: var(--ha-card-border-radius, var(--_radius));
          overflow: hidden;
        }
        .add {
          margin-top: 16px;
          border-top: 1px solid var(--_line);
          padding-top: 16px;
          display: grid;
          gap: 12px;
        }
        @container (min-width:660px) {
          .grid {
            grid-template-columns: minmax(0, 1.35fr) minmax(240px, 1fr);
          }
        }
      `,
    ];
    t(ru, en) {
      return tr(this.hass, ru, en);
    }
    options() {
      if (this.page === 'music' && !this.music?.sboom_ha) return ['player'];
      return groups[this.page] ?? [];
    }
    willUpdate() {
      const context = JSON.stringify([this.hass?.user?.id, this.hass?.user?.is_admin, this.page]);
      if (this.context !== context || !this.options().includes(this.kind)) {
        this.opened = this.page === 'music';
        const keep = this.context === context;
        this.context = context;
        this.choose(this.options()[0], keep);
      }
      if (this.config && !this.writing && this.stage === 'choose' && issue(this.hass, this.kind, this.config))
        this.cancel();
    }
    disconnectedCallback() {
      super.disconnectedCallback();
      this.cancel();
    }
    choose(kind, keep = true) {
      const entity = keep && this.page === 'music' ? this.config?.entity : null;
      this.kind = kind;
      this.edit(validate(kind, entity ? { entity } : {}));
    }
    edit(config) {
      this.cancel();
      this.config = config;
      const C = customElements.get('sberstack-' + this.kind);
      if (!(this.card instanceof C)) {
        this.card = new C();
        this.editor = C.getConfigElement();
        this.editor.addEventListener('config-changed', (event) => {
          if (event.target === this.editor) this.edit(event.detail.config);
        });
      }
      this.editor.setConfig(config);
      this.card.setConfig(config);
    }
    cancel() {
      this.writing = false;
      this.token = {};
      this.loading = false;
      this.stage = null;
      this.dashboards = [];
      this.path = '';
      this.original = null;
      this.view = null;
      this.section = null;
    }
    valid(token) {
      return (
        this.isConnected &&
        this.token === token &&
        this.hass.user?.is_admin === true &&
        (this.writing || !issue(this.hass, this.kind, this.config))
      );
    }
    async open() {
      if (this.loading || !this.valid(this.token)) return;
      this.cancel();
      const token = this.token;
      this.loading = true;
      this.stage = 'choose';
      try {
        const dashboards = await this.hass.callWS({ type: 'lovelace/dashboards/list' });
        if (!this.valid(token)) return;
        this.dashboards = dashboards.filter((d) => d.mode === 'storage' && d.url_path);
        if (!this.dashboards.length) this.stage = 'empty';
      } catch {
        if (this.valid(token)) this.stage = 'error';
      } finally {
        if (this.valid(token)) this.loading = false;
      }
    }
    async load(path) {
      const token = (this.token = {});
      this.path = path;
      this.original = null;
      this.view = null;
      this.section = null;
      this.loading = true;
      try {
        const original = await this.hass.callWS({ type: 'lovelace/config', url_path: path, force: true });
        if (this.valid(token)) this.original = original;
      } catch {
        if (this.valid(token)) this.stage = 'error';
      } finally {
        if (this.valid(token)) this.loading = false;
      }
    }
    get target() {
      return destinations(this.original).find((d) => d.index === this.view);
    }
    get ready() {
      return (
        this.stage === 'choose' &&
        !this.loading &&
        this.path &&
        this.target &&
        (!this.target.sections || this.target.sections.includes(this.section))
      );
    }
    async save() {
      const token = this.token;
      if (!this.ready || !this.valid(token)) return;
      this.loading = true;
      try {
        const result = await saveCard({
          hass: this.hass,
          path: this.path,
          original: this.original,
          view: this.view,
          section: this.section,
          card: portable(this.kind, this.config),
          active: () => this.valid(token),
          onWrite: () => {
            this.writing = true;
          },
        });
        if (this.valid(token)) {
          this.writing = false;
          this.stage = result;
        }
      } catch {
        if (this.valid(token)) this.stage = 'error';
      } finally {
        if (this.valid(token)) this.loading = false;
      }
    }
    picker(label, pairs, value, change) {
      return html`<label
        >${label}<select
          aria-label=${label}
          ?disabled=${this.loading}
          @change=${(e) => change(e.target.value)}
        >
          <option value="" disabled ?selected=${value == null || value === ''}>
            ${this.t('Выберите', 'Select')}
          </option>
          ${pairs.map(([v, name]) => html`<option value=${v} ?selected=${value === v}>${name}</option>`)}
        </select></label
      >`;
    }
    destination() {
      const views = destinations(this.original);
      const dest = this.target;
      const messages = {
        saved: this.t('Карточка добавлена', 'Card added'),
        empty: this.t('Нет редактируемых дашбордов', 'No editable dashboards'),
        conflict: this.t(
          'Дашборд изменился. Откройте выбор заново.',
          'Dashboard changed. Reopen the picker.',
        ),
        unconfirmed: this.t(
          'Запись не подтверждена. Проверьте дашборд.',
          'Save not confirmed. Check your dashboard.',
        ),
        error: this.t('Не удалось прочитать дашборд', 'Could not read dashboard'),
      };
      return html`<div class="add">
        ${
          this.stage === 'choose'
            ? html`
                ${this.picker(
           this.t('Дашборд', 'Dashboard'),
           this.dashboards.map((d) => [d.url_path, d.title || d.url_path]),
           this.path,
           (path) => this.load(path),
         )}
                ${this.original && !views.length ? this.t('Нет подходящих страниц', 'No editable views') : nothing}
                ${
           views.length
             ? this.picker(
                 this.t('Страница', 'View'),
                 views.map(({ index: i }) => [
                   i,
                   this.original.views[i].title || this.t('Страница ', 'View ') + (i + 1),
                 ]),
                 this.view,
                 (v) => {
                   this.view = Number(v);
                   this.section = null;
                   this.requestUpdate();
                 },
               )
             : nothing
         }
                ${
           dest?.sections
             ? this.picker(
                 this.t('Секция', 'Section'),
                 dest.sections.map((i) => [
                   i,
                   this.original.views[this.view].sections[i].title ||
                     this.t('Секция ', 'Section ') + (i + 1),
                 ]),
                 this.section,
                 (v) => {
                   this.section = Number(v);
                   this.requestUpdate();
                 },
               )
             : nothing
         }
              `
            : html`<sberstack-state
                kind=${this.stage === 'saved' ? 'info' : 'error'}
                .message=${messages[this.stage]}
              ></sberstack-state>`
        }
        <div class="actions">
          ${this.stage === 'choose' ? html`<button class="primary" ?disabled=${!this.ready} @click=${this.save}>${this.t('Сохранить', 'Save')}</button>` : nothing}
          <button ?disabled=${this.writing} @click=${this.cancel}>
            ${this.stage === 'saved' ? this.t('Готово', 'Done') : this.t('Отмена', 'Cancel')}
          </button>
        </div>
      </div>`;
    }
    render() {
      const h = this.hass;
      if (!h?.user || !this.config) return nothing;
      if (!this.opened)
        return html`<button @click=${() => (this.opened = true)}>
          ${icon('stack')}${this.t('Карточки', 'Cards')}
        </button>`;
      this.card.hass = h;
      this.editor.hass = h;
      this.editor.disabled = this.writing;
      const options = this.options();
      return html`<div class="grid">
          <div class="box">${this.card}</div>
          <div class="tools">
            ${
              options.length > 1
                ? this.picker(
                    this.t('Блок', 'Block'),
                    options.map((k) => [k, title(h, k)]),
                    this.kind,
                    (k) => this.choose(k),
                  )
                : nothing
            }
            ${this.editor}
            ${h.user.is_admin && !this.stage ? html`<button class="primary" ?disabled=${!!issue(h, this.kind, this.config)} @click=${this.open}>${this.t('Добавить на дашборд', 'Add to dashboard')}</button>` : nothing}
          </div>
        </div>
        ${h.user.is_admin && this.stage ? this.destination() : nothing}`;
    }
  },
);
