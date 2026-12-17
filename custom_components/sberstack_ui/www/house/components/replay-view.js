/**
 * SberHome — replay / inject WS messages (DevTools #3).
 *
 * Two modes, one component:
 *
 *  1. Manual inject — textarea with a SocketMessageDto-shaped JSON
 *     template + button.  Power users paste whatever they want —
 *     backend routes by the top-level field (state / event /
 *     group_state / ...).
 *  2. Replay from log — subscribes to the WS message log, shows the
 *     last N inbound messages with a "Replay" button on each.  Click
 *     it and the coordinator feeds that exact payload back into its
 *     own dispatcher — no network round-trip, works offline.
 *
 * Synthetic traffic is tagged with ``direction="replay"`` in the
 * message log (see :meth:`SberHomeCoordinator.async_inject_ws_message`)
 * so replays don't feed themselves in a loop.
 */

const { LitElement, html, css, define } = await import("../../ui.js" + new URL(import.meta.url).search);
const { mobileBase } = await import("../mobile-css.js" + new URL(import.meta.url).search);
const { monitorStyles, panelBase } = await import("../panel-ui.js" + new URL(import.meta.url).search);
const { Localized } = await import(`../i18n/index.js${new URL(import.meta.url).search}`);

const DEFAULT_PAYLOAD = JSON.stringify(
  {
    state: {
      device_id: "paste-device-id-here",
      reported_state: [
        { key: "on_off", type: "BOOL", bool_value: true },
      ],
    },
  },
  null,
  2,
);

class SberHomeReplayView extends Localized(LitElement) {
  static get properties() {
    return {
      hass: { type: Object },
      messages: { attribute: false },
      _payload: { type: String },
      _busy: { type: Boolean },
      _pending: {state: true},
      _status: { type: String },
      _statusKind: { type: String },
    };
  }

  constructor() {
    super();
    this.messages = [];
    this._payload = DEFAULT_PAYLOAD;
    this._busy = false;
    this._status = "";
    this._statusKind = "";
  }

  _setStatus(text, kind = "info") {
    this._status = text;
    this._statusKind = kind;
  }

  _prepareInjection() {
    if (this._busy) return;
    this._pending = null;
    let payload;
    try {
      payload = JSON.parse(this._payload);
    } catch (e) {
      this._setStatus(this.t("replay.invalid_json", { error: e.message || e }), "error");
      this._busy = false;
      return;
    }
    this._pending = {payload, device_id: payload?.state?.device_id};
  }

  async _execute() {
    if (this._busy || !this._pending) return;
    const {payload, replay} = this._pending;
    this._pending = null;
    if (replay) return this._replayOne(payload);
    this._busy = true;
    this._setStatus(this.t("replay.injecting"), "info");
    try {
      const result = await this.hass.callWS({
        type: "sberhome/inject_ws_message",
        payload,
        mark_replay: true,
      });
      this._setStatus(
        result.handled
          ? this.t("replay.injected", { topic: result.topic, device: result.device_id || "—" })
          : this.t("replay.unrecognised_inject"),
        result.handled ? "success" : "warning",
      );
    } catch (e) {
      this._setStatus(this.t("replay.inject_failed", { error: e.message || e }), "error");
    } finally {
      this._busy = false;
    }
  }

  async _replayOne(payload) {
    if (this._busy) return;
    this._busy = true;
    this._setStatus(this.t("replay.replaying"), "info");
    try {
      const result = await this.hass.callWS({
        type: "sberhome/replay_ws_message",
        payload,
      });
      this._setStatus(
        result.handled
          ? this.t("replay.replayed", { topic: result.topic, device: result.device_id || "—" })
          : this.t("replay.unrecognised_replay"),
        result.handled ? "success" : "warning",
      );
    } catch (e) {
      this._setStatus(this.t("replay.replay_failed", { error: e.message || e }), "error");
    } finally {
      this._busy = false;
    }
  }

  updated(changed) {
    if (changed.has("_pending") && this._pending) this.renderRoot.querySelector("dialog")?.showModal();
  }

  _formatTime(ts) {
    const d = new Date(ts * 1000);
    return d.toLocaleTimeString(this.hass?.language, { hour12: false });
  }

  _truncate(s, n = 80) {
    const text = typeof s === "string" ? s : JSON.stringify(s ?? "");
    return text.length > n ? text.slice(0, n) + "…" : text;
  }

  render() {
    // Only real inbound traffic is replayable — not our own outbound
    // commands, and not previous replays (they're tagged "replay",
    // not "in", so they don't appear in this list).
    const replayable = this.messages
      .filter((m) => m.direction === "in")
      .slice(-15)
      .reverse();

    return html`
      <div class="section">
        ${this._pending ? html`<dialog aria-labelledby="confirmation"
          @cancel=${() => {this._pending = null;}}>
          <h3 id="confirmation">SberHome · ${this._pending.replay ? this.t("replay.replay") : this.t("replay.inject")}</h3>
          <p>Локальная обработка сообщения · ${this._pending.device_id || this._pending.topic || "SberHome"}</p>
          <sberstack-json-block .hass=${this.hass} .value=${this._pending.payload}></sberstack-json-block>
          <div class="actions">
            <button @click=${() => {this._pending = null;}}>${this.t("common.cancel")}</button>
            <button class="primary" @click=${this._execute}>Подтвердить действие</button>
          </div>
        </dialog>` : ""}
        <div class="header"><h2>${this.t("replay.title")}</h2></div>
        <div class="hint">${this.t("replay.hint")}</div>
        ${this._status ? html`<div class="status status-${this._statusKind}">${this._status}</div>` : ""}

        <div class="subsection">
          <h4>${this.t("replay.manual_title")}</h4>
        <textarea class="json-editor"
          .value=${this._payload}
          spellcheck="false"
          @input=${(e) => { this._pending = null; this._payload = e.target.value; }}
          aria-label=${this.t("replay.payload_label")}
          placeholder=${this.t("replay.payload_placeholder")}></textarea>
        <div class="btn-bar">
          <button class="sh-action primary"
            ?disabled=${this._busy || !this._payload.trim()}
            @click=${this._prepareInjection}>
            ${this._busy ? this.t("replay.working") : this.t("replay.inject")}
          </button>
          <button class="sh-action"
            @click=${() => { this._pending = null; this._payload = DEFAULT_PAYLOAD; }}>
            ${this.t("replay.reset_template")}
          </button>
        </div>
      </div>

      <div class="subsection">
        <h4>${this.t("replay.from_log_title")}</h4>
        ${replayable.length === 0
          ? html`<sberstack-state kind="empty" .message=${this.t("replay.empty")}></sberstack-state>`
          : html`
            <div class="table-scroll"><table class="replay-table">
              <thead>
                <tr>
                  <th>${this.t("replay.col_time")}</th>
                  <th>${this.t("replay.col_topic")}</th>
                  <th>${this.t("replay.col_device")}</th>
                  <th>${this.t("replay.col_preview")}</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                ${replayable.map((m) => html`
                  <tr>
                    <td class="t">${this._formatTime(m.ts)}</td>
                    <td class="topic">${m.topic}</td>
                    <td class="device">${m.device_id || "—"}</td>
                    <td class="preview" title="${JSON.stringify(m.payload)}">
                      <sberstack-copy-button .hass=${this.hass} .value=${JSON.stringify(m.payload, null, 2)}></sberstack-copy-button>${this._truncate(m.payload)}
                    </td>
                    <td>
                      <button class="sh-action small"
                        ?disabled=${this._busy}
                        @click=${() => {this._pending = {...m, replay:true};}}>
                        ${this.t("replay.replay")}
                      </button>
                    </td>
                  </tr>`)}
              </tbody>
            </table></div>
          `}
        </div>
      </div>
    `;
  }

  static get styles() {
    return [mobileBase, panelBase, monitorStyles, css`

      dialog { background:var(--_surface); color:inherit; border:1px solid var(--_line); border-radius: var(--ss-radius, 4px); max-width:min(90vw,540px); }
      h4 { margin: 12px 0 6px; font-size: 0.9em; color: var(--primary-text-color); }

      .status {
        padding: 6px 10px;
        border-radius: var(--ss-radius, 4px);
        margin-bottom: 10px;
        font-size: 0.85em;
        font-family: monospace;
      }
      .status-info { background: var(--secondary-background-color); color: var(--primary-text-color); }
      .status-success { background: rgba(76, 175, 80, 0.12); color: var(--success-color, #4caf50); }
      .status-warning { background: rgba(255, 152, 0, 0.12); color: var(--warning-color, #ff9800); }
      .status-error { background: rgba(244, 67, 54, 0.12); color: var(--error-color, #f44336); }
      .subsection { border-top: 1px solid var(--divider-color); padding-top: 4px; }
      .json-editor {
        width: 100%;
        min-height: 140px;
        font-family: monospace;
        font-size: 0.85em;
        background: var(--primary-background-color);
        color: var(--primary-text-color);
        border: 1px solid var(--divider-color);
        border-radius: var(--ss-radius, 4px);
        padding: 8px;
        box-sizing: border-box;
        resize: vertical;
      }
      .btn-bar { margin-top: 6px; }
      .sh-action.small { padding: 4px 8px; min-height: 36px; font-size: 13px; }
      .empty { color: var(--secondary-text-color); font-style: italic; padding: 12px; text-align: center; }
      /* Длинные payload прокручиваются внутри карточки, а не расширяют страницу. */
      .table-scroll { overflow-x: auto; }
      .replay-table { width: 100%; border-collapse: collapse; font-size: 0.85em; }
      .replay-table th {
        text-align: left;
        padding: 6px 8px;
        border-bottom: 1px solid var(--divider-color);
        color: var(--secondary-text-color);
        font-weight: 500;
      }
      .replay-table td { padding: 4px 8px; vertical-align: middle; overflow-wrap: anywhere; min-width: 6em; }
      .t { font-family: monospace; color: var(--secondary-text-color); width: 80px; }
      .topic { font-family: monospace; width: 130px; }
      .device { font-family: monospace; width: 200px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .preview { font-family: monospace; color: var(--primary-text-color); word-break: break-all; }
    `];
  }
}

define("sberstack-house-replay-view", SberHomeReplayView);
