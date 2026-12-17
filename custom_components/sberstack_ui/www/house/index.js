/** Административные разделы SberHome в панели SberStack. */
const _q = new URL(import.meta.url).search;
await Promise.all([
  import(`./components/status-card.js${_q}`),
  import(`./components/device-picker.js${_q}`),
  import(`./components/log-view.js${_q}`),
  import(`./components/state-diff-view.js${_q}`),
  import(`./components/diagnose-view.js${_q}`),
  import(`./components/replay-view.js${_q}`),
  import(`./components/commands-view.js${_q}`),
  import(`./components/validation-view.js${_q}`),
  import(`./components/monitor-view.js${_q}`),
  import(`./components/debug-view.js${_q}`),
  import(`./components/device-modal.js${_q}`),
  import(`./components/settings.js${_q}`),
  import(`./components/automations-view.js${_q}`),
  import(`./components/intent-modal.js${_q}`),
  import(`./components/home-switcher.js${_q}`),
]);

const { LitElement, html, css, define } = await import("../ui.js" + new URL(import.meta.url).search);
const { icon, panelBase, tabList } = await import("./panel-ui.js" + new URL(import.meta.url).search);
const { Localized } = await import(`./i18n/index.js${_q}`);

const HOME = ["devices", "automations", "settings"];
const DIAGNOSTICS = ["monitor", "debug"];

class House extends Localized(LitElement) {
  static properties = {
    hass: {attribute: false}, narrow: {type: Boolean}, page: {}, route: {attribute: false},
    _tab: {state: true}, _devices: {state: true}, _status: {state: true},
    _homes: {state: true}, _selectedHomeId: {state: true}, _loading: {state: true},
    _error: {state: true}, _modalDeviceId: {state: true},
  };

  static styles = [panelBase, css`
    .header, .actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .header { margin-bottom: 8px; justify-content: space-between; }
    .name { font-size: 19px; font-weight: 600; }
    @media (max-width: 650px) {
      .actions button { width: 44px; padding: 0; }
      .actions button span { display: none; }
    }
    @media (max-width: 420px) { .name .version { display: none; } }
    .actions { min-width: 0; max-width: 100%; }
    .version { font-size: 13px; font-weight: 400; color: var(--_secondary); }
    sberstack-state { margin: 8px 0; }
  `];

  get _tabs() {
    return this.page === "diagnostics" ? DIAGNOSTICS : HOME;
  }

  get _identity() {
    return this.hass?.user?.is_admin ? this.hass.user.id : null;
  }

  get _homeKey() {
    return "sberstack.home." + this._identity;
  }

  get _visibleDevices() {
    return this._selectedHomeId
      ? this._devices.filter(d => d.home_id === this._selectedHomeId)
      : this._devices;
  }

  connectedCallback() {
    super.connectedCallback();
    this._refreshTimer = setInterval(() => {
      if (!this._loading && this._identity) this._fetchAll();
    }, 15000);
    this.requestUpdate();
  }

  disconnectedCallback() {
    clearInterval(this._refreshTimer);
    this._reset();
    super.disconnectedCallback();
  }

  _reset() {
    this._request = null;
    this._user = null;
    this._connection = null;
    this._devices = [];
    this._homes = [];
    this._selectedHomeId = null;
    this._status = null;
    this._error = "";
    this._modalDeviceId = "";
    this._loading = false;
  }

  willUpdate(changed) {
    if (!this.isConnected) return;
    if (this._user !== this._identity || this._connection !== this.hass?.connection) {
      this._reset();
      this._user = this._identity;
      this._connection = this.hass?.connection;
      this._tab = this._tabs[0];
      if (!this._user) return;
      try {
        this._selectedHomeId = localStorage.getItem(this._homeKey);
      } catch { /* Выбор остаётся доступен в памяти. */ }
      this._fetchAll();
    }
    const path = this.route?.path;
    if (changed.has("page") || this._path !== path) {
      this._path = path;
      const section = path?.split("/").filter(Boolean).at(-1);
      this._tab = this._tabs.includes(section) ? section : this._tabs[0];
      this._modalDeviceId = "";
    }
  }

  _selectHome(homeId) {
    this._selectedHomeId = homeId;
    this._modalDeviceId = "";
    try {
      if (homeId) localStorage.setItem(this._homeKey, homeId);
      else localStorage.removeItem(this._homeKey);
    } catch { /* Хранилище недоступно в приватном режиме. */ }
  }

  async _fetchAll(force = false) {
    if (!this._identity || !this.isConnected || (force && this._loading)) return;
    const request = this._request = Symbol();
    const hass = this.hass;
    this._loading = true;
    try {
      if (force) await hass.callWS({type: "sberhome/force_refresh"});
      if (this._request !== request) return;
      const [devices, status, homes] = await Promise.all([
        hass.callWS({type: "sberhome/get_devices"}),
        hass.callWS({type: "sberhome/get_status"}),
        hass.callWS({type: "sberhome/get_homes"}),
      ]);
      if (this._request !== request) return;
      this._devices = devices.devices ?? [];
      this._homes = homes.homes ?? [];
      this._status = status;
      if (this._selectedHomeId && !this._homes.some(h => h.id === this._selectedHomeId)) {
        this._selectHome(null);
      }
      this._error = "";
      if (force) this._toast(this.t("panel.refreshed"), "success");
    } catch {
      if (this._request === request) {
        this._error = "Не удалось обновить данные SberHome. Проверьте подключение и повторите попытку.";
      }
    } finally {
      if (this._request === request) this._loading = false;
    }
  }

  _toast(message, type) {
    this.renderRoot.querySelector("sberstack-toast")?.show(message, type);
  }

  _content() {
    switch (this._tab) {
      case "devices":
        return html`<sberstack-house-device-picker .hass=${this.hass}
          .devices=${this._visibleDevices}></sberstack-house-device-picker>`;
      case "automations":
        return html`<sberstack-house-automations-view .hass=${this.hass} .homes=${this._homes}
          .selectedHomeId=${this._selectedHomeId}></sberstack-house-automations-view>`;
      case "settings":
        return html`<sberstack-house-settings .hass=${this.hass}></sberstack-house-settings>`;
      case "monitor":
        return html`<sberstack-house-monitor-view .hass=${this.hass}
          .status=${this._status}></sberstack-house-monitor-view>`;
      case "debug":
        return html`<sberstack-house-debug-view .hass=${this.hass}
          .devices=${this._visibleDevices}></sberstack-house-debug-view>`;
    }
  }

  render() {
    if (!this._identity) return null;
    if (!this._status && this._loading) {
      return html`<sberstack-state kind="busy" .message=${this.t("status.loading")}></sberstack-state>`;
    }
    const tabs = this._tabs.map(id => ({id, label: this.t("tab." + id)}));
    return html`
      <div class="header">
        <span class="name">SberHome
          ${this._status?.version ? html`<span class="version">v${this._status.version}</span>` : ""}
        </span>
        <div class="actions">
          <sberstack-house-home-switcher .hass=${this.hass} .homes=${this._homes}
            .selectedHomeId=${this._selectedHomeId}
            @home-selected=${e => this._selectHome(e.detail.homeId)}></sberstack-house-home-switcher>
          <button type="button" aria-label=${this.t("action.refresh")} @click=${() => this._fetchAll(true)}
            ?disabled=${this._loading} title=${this.t("panel.force_refresh_tooltip")}>
            ${icon("refresh")}<span>${this.t("action.refresh")}</span>
          </button>
        </div>
      </div>
      ${this._error ? html`<sberstack-state kind="error" .message=${this._error}></sberstack-state>` : ""}
      ${this._status?.conflict_integrations?.length
        ? html`<sberstack-state .message=${this.t("panel.warn_parallel_integration", {
            names: this._status.conflict_integrations.join(", "),
          })}></sberstack-state>` : ""}
      ${this._status?.speaker_present && this._status?.staros_settings_available === false
        ? html`<sberstack-state .message=${this.t("panel.warn_speaker_sms_login")}></sberstack-state>` : ""}
      <div @toast=${e => this._toast(e.detail.message, e.detail.type)}
        @device-toggled=${() => this._fetchAll()}
        @show-device-detail=${e => {this._modalDeviceId = e.detail.deviceId;}}>
        ${this._status ? tabList({label: "SberHome", tabs, active: this._tab,
          select: id => { this._tab = id; }, content: this._content()}) : ""}
        ${this._modalDeviceId ? html`<sberstack-house-device-modal .hass=${this.hass}
          .deviceId=${this._modalDeviceId}
          @close-modal=${() => {this._modalDeviceId = "";}}></sberstack-house-device-modal>` : ""}
      </div>
      <sberstack-toast></sberstack-toast>
    `;
  }
}

define("sberstack-house", House);
