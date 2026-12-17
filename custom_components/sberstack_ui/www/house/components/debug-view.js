/**
 * SberHome — Debug tab (Diagnostics + Raw command combined).
 *
 * Один селектор устройства сверху, внизу — подвкладки:
 *  - Payload: parsed DTO + raw JSON от Sber (sberstack-json-block)
 *  - Send command: presets + JSON editor + отправка через
 *    sberhome.send_raw_command + показ response
 */

const { LitElement, html, css, define } = await import("../../ui.js" + new URL(import.meta.url).search);
const { panelBase, tabList } = await import("../panel-ui.js" + new URL(import.meta.url).search);
const { Localized, backendErrorMessage } = await import(`../i18n/index.js${new URL(import.meta.url).search}`);

// Форма по возможностям устройства (device_write_schema) — та же, что в
// редакторе сценариев. Генерирует desired_state из виджетов.
await import(`./attr-form.js${new URL(import.meta.url).search}`);

/** Подвкладки: id → ключ перевода подписи. */
const SUBTABS = [
  ["payload", "debug.tab_payload"],
  ["send", "debug.tab_send"],
];

class SberHomeDebugView extends Localized(LitElement) {
  static get properties() {
    return {
      hass: { type: Object },
      devices: { type: Array },
      _selectedId: { type: String },
      _detail: { type: Object },
      _subtab: { type: String },
      _payload: { type: String },
      _formAttrs: { state: true },
      _response: { type: Object },
      _sending: { type: Boolean },
      _error: { type: String },
    };
  }

  constructor() {
    super();
    this.devices = [];
    this._selectedId = "";
    this._detail = null;
    this._subtab = "payload";
    this._payload = "[]";
    this._formAttrs = [];
    this._response = null;
    this._sending = false;
    this._error = "";
  }

  willUpdate(changed) {
    if (changed.has("devices") && this._selectedId && !this._target) this._select("");
  }

  get _target() {
    return this.devices.find(d => d.device_id === this._selectedId);
  }

  async _select(deviceId) {
    this._selectedId = deviceId;
    this._payload = "[]";
    this._detail = null;
    this._response = null;
    this._error = "";
    this._formAttrs = [];
    if (!this._selectedId) return;
    try {
      const detail = await this.hass.callWS({
        type: "sberhome/device_detail",
        device_id: this._selectedId,
      });
      if (this._selectedId === deviceId) this._detail = detail;
    } catch (err) {
      if (this._selectedId === deviceId) this._error = err.message || String(err);
    }
  }

  _parsedView() {
    if (!this._detail) return null;
    const { raw_payload, ...parsed } = this._detail;
    return parsed;
  }

  // Форма по возможностям устройства → генерируем desired_state JSON.
  // attr-form отдаёт голый список [{key,type,value}] — ровно формат
  // sberhome.send_raw_command, обёртка не нужна.
  _onFormAttrs(e) {
    this._formAttrs = e.detail.attributes || [];
    this._payload = JSON.stringify(this._formAttrs, null, 2);
  }

  async _send() {
    if (this._sending) return;
    if (!this._target) {
      this._error = this.t("debug.err_select_device");
      return;
    }
    let state;
    try {
      state = JSON.parse(this._payload);
    } catch (err) {
      this._error = this.t("debug.err_invalid_json", { msg: err.message });
      return;
    }
    if (!Array.isArray(state)) {
      this._error = this.t("debug.err_state_array");
      return;
    }
    this._sending = true;
    this._error = "";
    this._response = null;
    try {
      const resp = await this.hass.callService(
        "sberhome",
        "send_raw_command",
        { device_id: this._selectedId, state },
        undefined,
        false,
        true,
      );
      this._response = resp?.response ?? resp ?? { ok: true };
      this.renderRoot.querySelector("sberstack-toast")?.show(this.t("common.sent"), "success");
    } catch (err) {
      // Сервис при ошибке поднимает исключение с ключом перевода: сервер
      // кладёт в message английский текст, перевод берём у Home Assistant.
      this._error = await backendErrorMessage(this.hass, err);
    } finally {
      this._sending = false;
    }
  }

  static get styles() {
    return [panelBase, css`
      :host { display: block; padding: 16px; }
      .top-selector {
        display: flex;
        align-items: center;
        gap: 12px;
        margin-bottom: 16px;
      }
      select.device { flex: 1; min-width: 0; }
      textarea {
        font: 13px/1.5 var(--code-font-family, monospace);
        width: 100%; min-height: 180px; resize: vertical; white-space: pre;
      }
      .section { margin-top: 12px; }
      .section-header {
        display: flex;
        justify-content: space-between;
        align-items: center;
        margin-bottom: 8px;
      }
      .section-header h3 {
        margin: 0;
        font-size: 14px;
        font-weight: 600;
      }
      .send-btn { margin-top: 12px; }
      .hint {
        font-size: 12px;
        color: var(--secondary-text-color);
        margin-bottom: 8px;
      }
      .error {
        background: var(--error-color);
        color: #fff;
        padding: 10px 14px;
        border-radius: var(--ss-radius, 4px);
        margin-top: 12px;
        font-size: 13px;
      }
      .empty {
        padding: 48px;
        text-align: center;
        color: var(--secondary-text-color);
      }
    `];
  }

  _renderPayload() {
    if (!this._detail) {
      return html`<sberstack-state kind="empty" .message=${this.t("debug.empty_payload")}></sberstack-state>`;
    }
    const parsed = this._parsedView();
    const raw = this._detail?.raw_payload;
    return html`
      <div class="section">
        <div class="section-header">
          <h3>${this.t("debug.section_parsed_dto")}</h3>
        </div>
        <div class="hint">${this.t("debug.parsed_hint")}</div>
        <sberstack-json-block .hass=${this.hass} .value=${parsed}
          label=${this.t("debug.section_parsed_dto")}></sberstack-json-block>
      </div>
      <div class="section">
        <div class="section-header">
          <h3>${this.t("debug.section_raw_payload")}</h3>
        </div>
        <div class="hint">${this.t("debug.raw_hint")}</div>
        ${raw != null
          ? html`<sberstack-json-block .hass=${this.hass} .value=${raw}
              label=${this.t("debug.section_raw_payload")}></sberstack-json-block>`
          : html`<div class="hint">${this.t("debug.raw_unavailable")}</div>`}
      </div>
    `;
  }

  _renderSend() {
    if (!this._selectedId) {
      return html`<sberstack-state kind="empty" .message=${this.t("debug.empty_command")}></sberstack-state>`;
    }
    return html`
      <div class="hint">${this.t("debug.send_hint")}</div>
      <div class="section-header" style="margin-top:4px;">
        <h3>${this.t("debug.section_form")}</h3>
      </div>
      <sberstack-house-attr-form
        .hass=${this.hass}
        .deviceId=${this._selectedId}
        .value=${this._formAttrs}
        @attributes-change=${this._onFormAttrs}
      ></sberstack-house-attr-form>
      <textarea class="sh-field"
        .value=${this._payload}
        @input=${e => {this._payload = e.target.value;}}
        aria-label=${this.t("debug.payload_editor_label")}
        spellcheck="false"
      ></textarea>
      <sberstack-confirm .hass=${this.hass} .target=${"SberHome · " + this._target?.name + " (" + this._selectedId + ")"}
        .label=${this._sending ? this.t("common.sending") : this.t("common.send")}
        .message=${this._payload} ?disabled=${this._sending || !this._target}
        @sberstack-confirm=${this._send}></sberstack-confirm>
      ${this._error ? html`<sberstack-state kind="error" .message=${this._error}></sberstack-state>` : ""}
      ${this._response
        ? html`
            <div class="section">
              <div class="section-header">
                <h3>${this.t("debug.section_response")}</h3>
              </div>
              <sberstack-json-block .hass=${this.hass} .value=${this._response}
                label=${this.t("debug.section_response")}></sberstack-json-block>
            </div>
          `
        : ""}
    `;
  }

  render() {
    const sorted = [...(this.devices || [])].sort((a, b) =>
      (a.name || "").localeCompare(b.name || "")
    );
    return html`
      <div class="top-selector">
        <select class="sh-field device" aria-label=${this.t("debug.device_label")} ?disabled=${this._sending} @change=${e => this._select(e.target.value)}>
          <option value="" ?selected=${!this._selectedId}>${this.t("common.device_select_option")}</option>
          ${sorted.map(
            (d) => html`
              <option value=${d.device_id} ?selected=${d.device_id === this._selectedId}>
                ${d.name} · ${d.category || "?"}
              </option>
            `
          )}
        </select>
      </div>

      ${tabList({ label: this.t("debug.tabs_label"), active: this._subtab,
        tabs: SUBTABS.map(([id, key]) => ({ id, label: this.t(key) })),
        select: (id) => { this._subtab = id; } ,
          content: html`${this._subtab === "payload" ? this._renderPayload() : this._renderSend()}` })}
      <sberstack-toast></sberstack-toast>
    `;
  }
}

define("sberstack-house-debug-view", SberHomeDebugView);
