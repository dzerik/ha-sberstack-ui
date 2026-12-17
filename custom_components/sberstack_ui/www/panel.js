const q = new URL(import.meta.url).search;
const { html, css, base, controls, define, LitElement, icon, nothing } = await import('./ui.js' + q);
const { sections, selectPage, modulesFor, inspectModules, routeParts } = await import('./model.js' + q);
await Promise.all([import('./blocks.js' + q), import('./workspace.js' + q)]);
const texts = {
  ru: {
    tracks: 'Колонки и музыкальные сервисы',
    import: 'Устройства, комнаты и сценарии',
    export: 'Состояние и диагностика MQTT',
    settings: 'Управление интеграциями',
    overview: 'Обзор',
    music: 'Музыка',
    home: 'Дом',
    bridge: 'Мост',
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
    zvuk: 'Звук подключён',
    together: 'Звук подключён',
  },
  en: {
    tracks: 'Speakers and music services',
    import: 'Devices, rooms and scenarios',
    export: 'MQTT status and diagnostics',
    settings: 'Integration settings',
    overview: 'Overview',
    music: 'Music',
    home: 'Home',
    bridge: 'Bridge',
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
    zvuk: 'Zvuk connected',
    together: 'Zvuk connected',
  },
};
const details = { music: 'tracks', home: 'import', bridge: 'export', diagnostics: 'checks' };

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
          background: var(--primary-background-color, #f3f7f6);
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
          border-radius: var(--_radius);
        }
        .logo {
          width: 34px;
          height: 34px;
          color: #a6ffcf;
          background: #00664e;
          border-radius: 11px;
        }
        main {
          display: grid;
          align-items: start;
          gap: 24px;
          padding: 36px 24px;
          max-width: 1060px;
          grid-template-columns: 220px minmax(0, 1fr);
          margin: auto;
        }
        article:only-child {
          grid-column: 1 / -1;
        }
        article {
          background: var(--_surface);
          border: 1px solid var(--_line);
          padding: clamp(16px, 3cqw, 30px);
          box-shadow: 0 6px 16px #11342804;
          border-radius: 20px;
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
      if (userChanged) this.query = '';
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
        ><span class="glyph">${icon(id)}</span>
        <span><strong>${title}</strong>${description ? html`<small>${description}</small>` : nothing}</span>
        ${icon('arrow')}</a
      >`;
    }

    _overview({ t, items, admin }) {
      const matches = items
        .slice(1)
        .filter((item) => item.label.toLowerCase().includes((this.query ?? '').trim().toLowerCase()));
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

    _section(view) {
      const { t, modules, current } = view;
      if (current === 'overview') return this._overview(view);
      if (['home', 'bridge', 'diagnostics'].includes(current) && this.hass.connection)
        return html`<sberstack-workspace
          .hass=${this.hass}
          .narrow=${this.narrow}
          .page=${current}
          .modules=${modules}
          .route=${this.route}
        ></sberstack-workspace>`;
      if (current === 'music' && modules.zvuk)
        return html`<sberstack-state .message=${modules.sboom_ha ? t.together : t.zvuk}></sberstack-state>`;
      return nothing;
    }

    render() {
      const view = this._view;
      if (!view) return nothing;
      const { current, items, t } = view;
      if (this.report?.pending)
        return html`<sberstack-state kind="busy" .message=${t.pending}></sberstack-state>`;
      return html`<header>
          <ha-menu-button .hass=${this.hass} .narrow=${this.narrow}></ha-menu-button>
          <span class="logo">${icon('stack')}</span><strong>SberStack</strong>
        </header>
        <main>
          ${items.length > 1 ? html`<sberstack-nav .items=${items} .current=${current} .label=${t.nav}></sberstack-nav>` : nothing}
          <article>
            <h1>${t[current]}</h1>
            ${this.report?.problems.length ? html`<sberstack-state kind="error" .message=${t.incompatible + ' · ' + this.report.problems.join(', ')}></sberstack-state><button @click=${() => this.inspect(true)}>${t.retry}</button>` : nothing}
            ${this._section(view)}
            ${this.hass.states && current !== 'diagnostics' ? html`<sberstack-blocks .hass=${this.hass} .modules=${view.modules} .page=${current}></sberstack-blocks>` : nothing}
          </article>
        </main>`;
    }
  },
);
