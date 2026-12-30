const q = new URL(import.meta.url).search;
const { html, css, base, controls, define, LitElement, nothing } = await import('./ui.js' + q);
const { routeParts } = await import('./model.js' + q);
const { tr, sectionName } = await import('./card-config.js' + q);
const providers = {
  home: ['house', 'sberstack-house', 'sberhome'],
  bridge: ['gate', 'sberstack-gate', 'sber_mqtt_bridge'],
  zvuk: ['zvuk-debug', 'sberstack-zvuk-debug', 'zvuk'],
  system: ['system', 'sberstack-system', null],
};
define(
  'sberstack-workspace',
  class extends LitElement {
    static properties = {
      hass: { attribute: false },
      page: {},
      route: { attribute: false },
      modules: { attribute: false },
      narrow: { type: Boolean },
      chosen: { state: true },
      content: { state: true },
      failed: { state: true },
    };
    static styles = [
      base,
      controls,
      css`
        :host {
          margin: 0 0 16px;
        }
        .page {
          min-width: 0;
        }
      `,
    ];
    disconnectedCallback() {
      super.disconnectedCallback();
      this.identity = null;
      this.content = null;
    }
    connectedCallback() {
      super.connectedCallback();
      this.requestUpdate();
    }
    willUpdate(changed) {
      const checks = this.page === 'diagnostics';
      const user = this.hass?.user;
      const parts = routeParts(this.route?.path);
      if (changed.has('route') && changed.get('route')?.path !== this.route?.path) this.chosen = null;
      this.items = Object.keys(providers)
        .filter(
          (id) =>
            id === 'system' ||
            (this.modules?.[id + 'Checks'] ?? (id !== 'zvuk' && this.modules?.[providers[id][2]])),
        )
        .map((id) => ({
          id,
          label: id === 'system' ? tr(this.hass, 'Система', 'System')
            : id === 'zvuk' ? 'Zvuk' : sectionName(this.hass, id),
        }));
      const current = this.chosen ?? parts[1];
      this.source = checks
        ? this.items.some((i) => i.id === current)
          ? current
          : this.items[0]?.id
        : this.page;
      const id = this.source;
      if (
        !user?.is_admin ||
        !providers[id] ||
        (id !== 'system' && !this.modules?.[providers[id][2]])
      ) {
        this.identity = null;
        this.content = null;
        return;
      }
      const key = JSON.stringify([user.id, this.page, id]);
      if (this.identity?.key === key) return;
      this.content = null;
      this.failed = false;
      const generation = (this.identity = { key });
      const [folder, tag] = providers[id];
      import('./' + folder + '/index.js' + q)
        .then(() => {
          if (!this.isConnected || this.identity !== generation) return;
          if (!customElements.get(tag)) throw Error('Missing component');
          this.content = document.createElement(tag);
        })
        .catch((err) => {
          console.error('[sberstack] Failed to load section:', folder, err);
          if (this.identity === generation) this.failed = true;
        });
    }
    select(e) {
      if (e.target !== e.currentTarget) return;
      this.chosen = e.detail.id;
      const path = '/sberstack/diagnostics/' + this.chosen;
      if (location.pathname !== path) {
        history.pushState(null, '', path);
        window.dispatchEvent(new CustomEvent('location-changed'));
      }
    }
    render() {
      const { hass, page, content, source } = this;
      if (!this.identity || !hass?.user?.is_admin) return nothing;
      const checks = page === 'diagnostics';
      const prefix = checks ? ['diagnostics', source] : [source];
      const parts = routeParts(this.route?.path);
      const path = '/' + (prefix.every((id, i) => parts[i] === id) ? parts : prefix).join('/');
      if (content) {
        content.hass = hass;
        content.page = page;
        content.narrow = this.narrow;
        if (content.route?.path !== path) content.route = { path };
      }
      const body = this.failed
        ? html`<sberstack-state
            kind="error"
            .message=${tr(hass, 'Не удалось загрузить раздел. Обновите страницу.', 'Could not load section. Reload the page.')}
          ></sberstack-state>`
        : (content ??
          html`<sberstack-state
            kind="busy"
            .message=${tr(hass, 'Открываем раздел…', 'Loading…')}
          ></sberstack-state>`);
      if (!checks) return body;
      return html`<sberstack-tabs
        .label=${tr(hass, 'Источник', 'Source')}
        .current=${source}
        .items=${this.items}
        @sberstack-tab=${this.select}
        ><div class="page" slot=${source}>${body}</div></sberstack-tabs
      >`;
    }
  },
);
