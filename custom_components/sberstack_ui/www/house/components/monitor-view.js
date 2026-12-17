/**
 * SberHome — Monitor tab (Status + Log combined).
 *
 * Верхняя часть — compact status card (integration health, WS connection,
 * token expiry). Под ней — log view (WS messages ring buffer).
 */

const { LitElement, html, css, define } = await import("../../ui.js" + new URL(import.meta.url).search);
const { panelBase } = await import("../panel-ui.js" + new URL(import.meta.url).search);

const { subscribe } = await import("../subscription.js" + new URL(import.meta.url).search);

class SberHomeMonitorView extends LitElement {
  static get properties() {
    return {
      hass: { type: Object },
      status: { type: Object },
      _messages: { state: true }, _error: { state: true },
    };
  }

  constructor() {
    super();
    this._messages = [];
    // Повтор сообщения и журнал используют одну подписку и один снимок.
    subscribe(this, "sberhome/subscribe_messages", event => {
      if (event.snapshot) this._messages = event.snapshot;
      else if (event.message) this._messages = [...this._messages, event.message].slice(-5000);
    });
  }

  static get styles() {
    return [panelBase, css`
      :host { display: grid; grid-template-columns: minmax(0, 1fr); gap: 16px; padding: 22px 20px; }
      @media (max-width: 720px) { :host { padding: 14px 12px; gap: 12px; } }
    `];
  }

  render() {
    return html`
      <sberstack-house-status-card .hass=${this.hass} .status=${this.status}></sberstack-house-status-card>
      <sberstack-house-diagnose-view .hass=${this.hass}></sberstack-house-diagnose-view>
      <sberstack-house-state-diff-view .hass=${this.hass}></sberstack-house-state-diff-view>
      <sberstack-house-commands-view .hass=${this.hass}></sberstack-house-commands-view>
      <sberstack-house-validation-view .hass=${this.hass}></sberstack-house-validation-view>
      ${this._error ? html`<sberstack-state kind="error" .message=${this._error}></sberstack-state>` : ""}
      <sberstack-house-replay-view .messages=${this._messages} .hass=${this.hass}></sberstack-house-replay-view>
      <sberstack-house-log-view .messages=${this._messages.toReversed()}
        @log-cleared=${() => {this._messages = [];}} .hass=${this.hass}></sberstack-house-log-view>
    `;
  }
}

define("sberstack-house-monitor-view", SberHomeMonitorView);
