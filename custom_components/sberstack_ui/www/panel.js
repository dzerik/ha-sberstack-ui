const q = new URL(import.meta.url).search;
const { outputMemory, rememberOutput } = await import('./outputs.js' + q);
const { html, css, base, controls, define, LitElement, icon, brand, nothing } = await import('./ui.js' + q);
const { sections, selectPage, modulesFor, inspectModules, routeParts } = await import('./model.js' + q);
await Promise.all([import('./blocks.js' + q), import('./workspace.js' + q)]);
const { playbackFor, sectionNames } = await import('./card-config.js' + q);
const texts = {
  ru: {
    tracks: 'Колонки и музыкальные сервисы',
    import: 'Устройства, комнаты и сценарии',
    export: 'Состояние и диагностика MQTT',
    settings: 'Управление интеграциями',
    overview: 'Обзор',
    music: 'Музыка',
    ...sectionNames.ru,
    diagnostics: 'Диагностика',
    checks: 'Проверки, события и состояние подключений',
    pending: 'Проверяем доступные функции…',
    retry: 'Повторить проверку',
    incompatible: 'Не удалось получить список функций',
    nav: 'Разделы',
    search: 'Поиск разделов',
    none: 'Нет доступных разделов',
    miss: 'Ничего не найдено',
    supported: 'Поддерживаются SBoom, Zvuk, SberHome и MQTT-SberGate',
    add: 'Настроить интеграции',
    zvuk: 'Zvuk доступен',
  },
  en: {
    tracks: 'Speakers and music services',
    import: 'Devices, rooms and scenarios',
    export: 'MQTT status and diagnostics',
    settings: 'Integration settings',
    overview: 'Overview',
    music: 'Music',
    ...sectionNames.en,
    diagnostics: 'Diagnostics',
    checks: 'Checks, events and connection status',
    pending: 'Checking available features…',
    retry: 'Check again',
    incompatible: 'Unable to retrieve features',
    nav: 'Sections',
    search: 'Find sections',
    none: 'No available sections',
    miss: 'No matches',
    supported: 'Supported integrations include SBoom, Zvuk, SberHome and MQTT-SberGate',
    add: 'Configure integrations',
    zvuk: 'Zvuk available',
  },
};
const searchTerms = { home: 'дом sberhome', bridge: 'мост mqtt-sbergate' };
const details = {
  music: 'tracks',
  home: 'import',
  bridge: 'export',
  diagnostics: 'checks',
};

function viewFor(host, navigated) {
  const { hass, panel, route } = host;
  const admin = hass.user.is_admin === true;
  // On user changes the old list of panels can outlive the previous user.
  if (!admin && (hass.panels?.sberstack?.require_admin || panel?.require_admin)) return null;
  const modules = host.report?.modules ?? modulesFor(hass, panel);
  const ids = sections({ admin, modules });
  const t = texts[hass.language?.split('-')[0]] ?? texts.en;
  const path = route?.path ?? '';
  const key = 'sberstack.page.' + hass.user.id;
  let saved;
  try {
    saved = localStorage.getItem(key);
  } catch {
    /* Optional preference */
  }
  const current = selectPage(ids, path, saved);
  if (navigated && saved !== current && routeParts(path)[0] === current) {
    try {
      localStorage.setItem(key, current);
    } catch {
      /* Private browsing */
    }
  }
  return { admin, modules, current, t, items: ids.map((id) => ({ id, label: t[id] })) };
}

define(
  'sberstack-panel',
  class extends LitElement {
    static properties = {
      hass: { attribute: false },
      panel: { attribute: false },
      route: { attribute: false },
      narrow: { type: Boolean },
      query: { state: true },
      output: { state: true },
      report: { state: true },
    };
    static styles = [
      base,
      controls,
      css`
        :host {
          container-name: stack-panel;
          height: 100%;
          overflow: auto;
          scrollbar-gutter: stable;
          --ss-neutral: color-mix(in srgb, var(--_text) 4%, var(--_surface));
          background: var(--ss-neutral);
          container-type: inline-size;
          font-size: 15px;
        }
        header {
          display: flex;
          align-items: center;
          gap: 12px;
          padding: 0 20px;
          min-height: 60px;
          background: var(--_surface);
          border-bottom: 1px solid var(--_line);
          font-size: 19px;
          letter-spacing: -0.4px;
        }
        ha-menu-button {
          margin-inline-start: -12px;
        }
        .logo,
        .glyph {
          display: grid;
          place-items: center;
          flex: none;
          color: var(--_accent);
          background: var(--_tint);
          width: 42px;
          height: 42px;
          border-radius: var(--ss-radius, 4px);
        }
        header strong {
          letter-spacing: -0.5px;
        }
        .logo {
          width: 34px;
          height: 34px;

          background: transparent;
          color: var(--_accent);
          border-radius: var(--ss-radius, 4px);
        }
        main {
          display: grid;
          align-items: start;
          gap: 24px;
          padding: clamp(12px, 1.6cqw, 24px);
          width: 100%;
          grid-template-columns: minmax(0, 1fr);
        }
        article:only-child {
          grid-column: 1 / -1;
        }
        article {
          background: var(--_surface);
          border: 1px solid var(--_line);
          padding: clamp(16px, 3cqw, 30px);
          box-shadow: none;
          border-radius: var(--ss-radius, 4px);
          min-width: 0;
        }
        h1 {
          font-size: clamp(24px, 3cqw, 32px);
          line-height: 1.2;
          letter-spacing: -0.035em;
          margin: 0 0 20px;
        }
        .list {
          margin-top: 12px;
        }
        a {
          display: flex;
          align-items: center;
          gap: 14px;
          min-height: 48px;
          padding: 16px 0;
        }
        a + a {
          border-top: 1px solid var(--_line);
        }
        a > svg {
          margin-inline-start: auto;
          color: var(--_secondary);
        }
        a:hover strong,
        a:hover > svg {
          color: var(--_accent);
        }
        small {
          display: block;
          font-size: 14px;
          color: var(--_secondary);
          margin-top: 3px;
        }
        .settings {
          font-size: 14px;
          color: var(--_accent);
          font-weight: 600;
          padding: 10px 0 0;
        }
        .mini {
          margin: 12px 0;
          width: 100%;
        }
        .work article {
          padding: 0;
          box-shadow: none;
          background: transparent;
          border: 0;
          border-radius: var(--ss-radius, 4px);
        }
        .work main {
          padding: clamp(8px, 1.3cqw, 20px);
        }
        .work {
          --primary-background-color: var(--ss-neutral);
          --secondary-background-color: var(--ss-neutral);
          width: 100%;
          min-height: 100%;
        }
        .mini summary {
          cursor: pointer;
          display: flex;
          align-items: center;
          gap: 10px;
          font-weight: 550;
          min-height: 44px;
        }
        .mini summary span {
          overflow: hidden;
          white-space: nowrap;
          text-overflow: ellipsis;
        }
        .mini summary svg:last-child {
          margin-left: auto;
          transform: rotate(90deg);
        }
        .mini summary::marker {
          content: '';
        }
        .mini[open] summary svg:last-child {
          transform: rotate(-90deg);
        }
        .mini sberstack-player {
          display: block;
          width: min(460px, 100%);
          margin-top: 8px;
        }
        .listening {
          min-height: 100%;
          background: #111212;
          --ss-text: #fafafa;
          --ss-secondary: #bcbfbe;
          --ss-surface: #202121;
          --ss-line: #ffffff19;
          --ss-accent: #a8e7cb;
          --ss-focus: #b4ffdb;
          --primary-text-color: var(--ss-text);
          --secondary-text-color: var(--ss-secondary);
          --primary-color: var(--ss-accent);
          --card-background-color: var(--ss-surface);
          --divider-color: var(--ss-line);
          --text-primary-color: #131515;
          --primary-background-color: #111212;
          --secondary-background-color: #2b2d2c;
          color: var(--ss-text);
          color-scheme: dark;
        }
        .listening header {
          background: transparent;
          min-height: 66px;
          display: flex;
          gap: 12px;
          padding-inline: clamp(14px, 2.4cqw, 36px);
          border-color: #ffffff12;
        }
        .listening main {
          display: block;
          max-width: none;
          padding: 0 clamp(14px, 2.4cqw, 36px) 36px;
        }
        .listening article {
          padding: 0;
          border: 0;
          background: none;
          box-shadow: none;
        }
        .listening h1,
        .work h1 {
          position: absolute;
          height: 1px;
          width: 1px;
          overflow: hidden;
          clip-path: inset(50%);
          white-space: nowrap;
          margin: 0;
        }
        sberstack-nav {
          min-width: 0;
          margin-inline: auto;
        }
        @container (max-width:979px) {
          header {
            flex-wrap: wrap;
            padding-block: 9px;
          }
          header sberstack-nav {
            flex: 0 1 314px;
            max-width: calc(100% - 210px);
            margin-right: 0;
            margin-left: auto;
          }
        }
        @container (max-width:540px) {
          header sberstack-nav {max-width: calc(100% - 92px);flex-basis: 210px;}
          header strong {
            display: none;
          }
          header {
            gap: 7px;
            min-height: 52px;
            padding-block: 6px;
            font-size: 15px;
          }
        }
        @container (max-width:979px) {
          .listening header {
            flex-wrap: wrap;
            padding-block: 9px;
          }
          .listening sberstack-nav {
            margin-right: 0;
            margin-left: auto;
          }
        }
        @container (max-width:540px) {
          .listening header {
            gap: 7px;
            min-height: 52px;
            padding-block: 6px;
            font-size: 15px;
          }
          .listening header strong {
            display: none;
          }
          .listening main {
            padding-inline: 10px;
          }
          .listening .logo {
            width: 30px;
            height: 30px;
          }
          .listening sberstack-nav {
            font-size: 13px;
          }
        }
        sberstack-state + sberstack-state {
          margin-top: 12px;
        }
        @container (max-width:799px) {
          header {
            padding: 0 14px;
          }
          main {
            grid-template-columns: minmax(0, 1fr);
            padding: 16px 12px;
            gap: 16px;
          }
        }
        @container (max-width:400px) {
          .list a {
            gap: 10px;
          }
          .glyph {
            width: 34px;
            height: 34px;
          }
        }
      `,
    ];

    connectedCallback() {
      super.connectedCallback();
      this.requestUpdate();
    }
    disconnectedCallback() {
      this._generation = null;
      super.disconnectedCallback();
    }
    inspect(force = false) {
      const h = this.hass;
      if (!h?.connection || !h.user?.id || !h.callWS) {
        this._generation = null;
        this.report = null;
        return;
      }
      const flags = modulesFor(h, this.panel);
      const key = JSON.stringify([h.user.id, h.user.is_admin, flags, h.connection.connected, h.connected]);
      if (!force && this._generation?.key === key && this._generation.connection === h.connection) return;
      const generation = (this._generation = { key, connection: h.connection });
      this.report = { modules: {}, pending: true, problems: [] };
      inspectModules(h, flags).then((report) => {
        if (this.isConnected && this._generation === generation) this.report = report;
      });
    }
    willUpdate(changed) {
      this.inspect();
      const userChanged = changed.has('hass') && changed.get('hass')?.user?.id !== this.hass?.user?.id;
      if (userChanged) {
        this.query = '';
        this.output = outputMemory(this.hass).selected;
      }
      const navigated = changed.has('route') && changed.get('route')?.path !== this.route?.path;
      this._view = this.hass?.user?.id
        ? viewFor(
            this,
            navigated ||
              (changed.has('report') && changed.get('report')?.pending) ||
              (userChanged && !changed.get('hass')?.user),
          )
        : null;
    }

    _link(id, href, title, description) {
      return html`<a href=${href}
        ><span class="glyph">${brand(id === 'music' && !this._view.modules.zvuk ? 'speaker' : id, 32)}</span>
        <span><strong>${title}</strong>${description ? html`<small>${description}</small>` : nothing}</span>
        ${icon('arrow')}</a
      >`;
    }

    _overview({ t, items, admin }) {
      const matches = items
        .slice(1)
        .filter((item) =>
          (item.label.toLowerCase() + ' ' + (searchTerms[item.id] ?? '')).includes(
            (this.query ?? '').trim().toLowerCase(),
          ),
        );
      return html` ${
          items.length > 1
            ? html`<sberstack-search
                .label=${t.search}
                .value=${this.query}
                @sberstack-query=${(event) => {
                  this.query = event.detail.value;
                }}
              ></sberstack-search>`
            : nothing
        }
        <div class="list">
          ${matches.map((i) => this._link(i.id, '/sberstack/' + i.id, i.label, t[details[i.id]]))}
          ${
            matches.length
              ? nothing
              : html`<sberstack-state
                  kind="empty"
                  .message=${items.length > 1 ? t.miss : admin ? t.supported : t.none}
                ></sberstack-state>`
          }
        </div>
        ${
          admin
            ? html`<a class="settings" href="/config/integrations">
                ${items.length > 1 ? t.settings : t.add}${icon('arrow')}</a
              >`
            : nothing
        }`;
    }

    selectOutput(id) {
      this.output = rememberOutput(this.hass, id).selected;
    }
    _section(view) {
      const { t, modules, current } = view;
      if (current === 'overview') return this._overview(view);
      if (current === 'music' && !this.hass.states && modules.zvuk)
        return html`<sberstack-state .message=${t.zvuk}></sberstack-state>`;
      if (['home', 'bridge', 'diagnostics'].includes(current) && this.hass.connection)
        return html`<sberstack-workspace
          .hass=${this.hass}
          .narrow=${this.narrow}
          .page=${current}
          .modules=${modules}
          .route=${this.route}
        ></sberstack-workspace>`;

      return nothing;
    }

    render() {
      const view = this._view;
      if (!view) return nothing;
      const { current, items, t } = view;
      if (this.report?.pending)
        return html`<sberstack-state kind="busy" .message=${t.pending}></sberstack-state>`;
      const music = current === 'music';
      const nav =
        items.length > 1
          ? html`<sberstack-nav
              inline
              .items=${view.modules.zvuk ? items : items.map((i) => (i.id === 'music' ? { ...i, brand: 'speaker' } : i))}
              .current=${current}
              .label=${t.nav}
            ></sberstack-nav>`
          : nothing;
      return html`<div class=${music ? 'listening' : current === 'overview' ? 'shell' : 'work'}>
        <header>
          <ha-menu-button .hass=${this.hass} .narrow=${this.narrow}></ha-menu-button>
          <span class="logo">${brand('stack', 32)}</span><strong>SberStack</strong>${nav}
        </header>
        <main>
          <article>
            <h1>${t[current]}</h1>
            ${this.report?.problems.length ? html`<sberstack-state kind="error" .message=${t.incompatible + ' · ' + this.report.problems.join(', ')}></sberstack-state><button @click=${() => this.inspect(true)}>${t.retry}</button>` : nothing}
            ${
              current !== 'music' && this.output && playbackFor(this.hass, this.output, view.modules).playable
                ? html`<details class="mini">
                    <summary>
                      ${icon('music')}<span
                        >${this.hass.states[this.output].attributes.friendly_name || this.output} ·
                        ${this.hass.states[this.output].attributes.media_title || t.music}</span
                      >${icon('arrow')}
                    </summary>
                    <sberstack-player
                      .inPanel=${true}
                      .hass=${this.hass}
                      .config=${{ entity: this.output, compact: true }}
                    ></sberstack-player>
                    ${view.items.some((i) => i.id === 'music') ? html`<a href="/sberstack/music">${t.music}${icon('arrow')}</a>` : nothing}
                  </details>`
                : nothing
            }
            ${this._section(view)}
            ${this.hass.states && current !== 'diagnostics' ? html`<sberstack-blocks .output=${playbackFor(this.hass, this.output, view.modules).playable ? this.output : ''} @sberstack-output=${(e) => this.selectOutput(e.detail)} .hass=${this.hass} .modules=${view.modules} .page=${current}></sberstack-blocks>` : nothing}
          </article>
        </main>
      </div>`;
    }
  },
);
