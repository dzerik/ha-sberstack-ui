/** Административные разделы SberHome в панели SberStack. */
const _q = new URL(import.meta.url).search;
await Promise.all([
  import(`./components/status-card.js${_q}`),
  import(`./components/device-picker.js${_q}`),
  import(`./components/activity-view.js${_q}`),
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

const { LitElement, html, define } = await import("../ui.js" + new URL(import.meta.url).search);
const { sectionName } = await import("../card-config.js" + _q);
const { sectionHeader, sectionTabs, sectionStyles } = await import("../section.js" + _q);
const { panelBase, tabList } = await import("./panel-ui.js" + new URL(import.meta.url).search);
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

  static styles = [panelBase, sectionStyles];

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
        this._error = "Не удалось обновить данные «Салюта». Проверьте подключение и повторите попытку.";
      }
    } finally {
      if (this._request === request) this._loading = false;
    }
  }

  _toast(message, type) {
    this.renderRoot.querySelector("sberstack-toast")?.show(message, type);
  }

  _content(alerts) {
    switch (this._tab) {
      case "devices":
        return html`<sberstack-house-device-picker .hass=${this.hass}
          .devices=${this._visibleDevices} .waiting=${!this._status} .loading=${this._loading}>
          <div class="section-alerts" slot="alerts">${alerts}</div>
        </sberstack-house-device-picker>`;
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
    const tabs = this._tabs.map(id => ({id, label: this.t("tab." + id)}));
    const select = id => { this._tab = id; };
    const ws = this._status?.ws?.connected;
    const alerts = html`
      ${this._error ? html`<sberstack-state kind="error" .message=${this._error}></sberstack-state>` : ""}
      ${this._status?.conflict_integrations?.length
        ? html`<sberstack-state .message=${this.t("panel.warn_parallel_integration", {
            names: this._status.conflict_integrations.join(", "),
          })}></sberstack-state>` : ""}
      ${this._status?.speaker_present && this._status?.staros_settings_available === false
        ? html`<sberstack-state .message=${this.t("panel.warn_speaker_sms_login")}></sberstack-state>` : ""}
    `;
    const content = this._tab === "devices" ? this._content(alerts) : html`
      <div class="section-alerts">${alerts}</div>
      ${this._status ? this._content() : ""}
    `;
    return html`
      ${sectionHeader({
        hass: this.hass, id: "home", version: this._status?.version,
        status: ws == null ? this._status ? "SberHome" : "" : this.t(ws ? "status.connected" : "status.disconnected"),
        tone: ws == null ? "" : ws ? "ok" : "error",
        scope: html`<sberstack-house-home-switcher .hass=${this.hass} .homes=${this._homes}
          .selectedHomeId=${this._selectedHomeId}
          @home-selected=${e => this._selectHome(e.detail.homeId)}></sberstack-house-home-switcher>`,
        refresh: () => this._fetchAll(true), busy: this._loading, refreshTitle: this.t("panel.force_refresh_tooltip"),
      })}
      <div @toast=${e => this._toast(e.detail.message, e.detail.type)}
        @device-toggled=${() => this._fetchAll()}
        @show-device-detail=${e => {this._modalDeviceId = e.detail.deviceId;}}>
        ${this.page === "diagnostics"
          ? tabList({label: sectionName(this.hass, "home"), tabs, active: this._tab, select, content})
          : sectionTabs({hass: this.hass, id: "home", items: tabs, current: this._tab, select, content})}
        ${this._modalDeviceId ? html`<sberstack-house-device-modal .hass=${this.hass}
          .deviceId=${this._modalDeviceId}
          @close-modal=${() => {this._modalDeviceId = "";}}></sberstack-house-device-modal>` : ""}
      </div>
      <sberstack-toast></sberstack-toast>
    `;
  }
}

define("sberstack-house", House);
