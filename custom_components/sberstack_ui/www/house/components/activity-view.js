/**
 * SberHome — Live WS message log (last 100, real-time via subscribe).
 *
 * Каждое сообщение рендерится отдельной карточкой с коротким заголовком
 * (timestamp + topic + device_id) и развёрткой по клику — полный JSON в
 * sberstack-json-block (со своей кнопкой копирования).
 */

const { LitElement, html, css, define } = await import("../../ui.js" + new URL(import.meta.url).search);
const { mobileBase } = await import("../mobile-css.js" + new URL(import.meta.url).search);
const { monitorStyles, panelBase } = await import("../panel-ui.js" + new URL(import.meta.url).search);
const { Localized } = await import(`../i18n/index.js${new URL(import.meta.url).search}`);

/** Badge text per message direction; ``replay`` marks DevTools injections. */
const DIRECTION_LABEL = { in: "IN", out: "OUT", replay: "REPLAY" };

class SberHomeLogView extends Localized(LitElement) {
  static get properties() {
    return {
      hass: { type: Object },
      messages: { attribute: false },
      _expanded: { type: Object },
      _filter: { type: String },
      _directionFilter: { type: String },
    };
  }

  constructor() {
    super();
    this.messages = [];
    this._expanded = {}; // index → bool
    this._filter = ""; // topic filter (DEVICE_STATE / COMMAND / …)
    this._directionFilter = "all"; // all / in / out / replay
  }

  _filtered() {
    return this.messages.filter((m) => {
      if (this._directionFilter !== "all" && (m.direction || "in") !== this._directionFilter) {
        return false;
      }
      if (this._filter && !(m.topic || "").includes(this._filter)) {
        return false;
      }
      return true;
    });
  }

  _uniqueTopics() {
    return [...new Set(this.messages.map((m) => m.topic).filter(Boolean))].sort();
  }

  async _clear() {
    await this.hass.callWS({ type: "sberhome/clear_message_log" });
    this.dispatchEvent(new CustomEvent("log-cleared"));
    this._expanded = {};
  }

  _toggle(idx) {
    this._expanded = { ...this._expanded, [idx]: !this._expanded[idx] };
  }

  static get styles() {
    return [mobileBase, panelBase, monitorStyles, css`
      :host {
        display: block; padding: 16px; background: var(--sh-surface);
        border: 1px solid var(--sh-line); border-radius: var(--ss-radius, 4px);
      }
      .filters, .toolbar-buttons { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; min-width: 0; }
      .toolbar {
        display: flex;
        justify-content: space-between;
        align-items: center;
        margin-bottom: 12px;
        gap: 8px;
      }

      .msg {
        border: 1px solid var(--divider-color);
        border-radius: var(--ss-radius, 4px);
        margin-bottom: 6px;
        background: var(--card-background-color);
        overflow: hidden;
      }
      .msg-header {
        display: flex;
        justify-content: space-between;
        align-items: center;
        padding: 8px 12px;
        cursor: pointer;
        user-select: none;
        font-family: 'Fira Code', monospace;
        font-size: 12px;
      }
      .msg-header:hover {
        background: var(--secondary-background-color);
      }
      .msg-header:focus-visible {
        outline: 2px solid var(--primary-color);
        outline-offset: -2px;
      }
      .msg-header-text {
        flex: 1;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .topic {
        font-weight: 600;
        color: var(--primary-color);
      }
      .ts {
        color: var(--secondary-text-color);
        margin-right: 8px;
      }
      .device {
        color: var(--secondary-text-color);
        margin-left: 8px;
      }
      .badge {
        display: inline-block;
        padding: 1px 6px;
        border-radius: var(--ss-radius-sm, 3px);
        font-size: 10px;
        font-weight: 700;
        margin-right: 8px;
        letter-spacing: 0.5px;
      }
      .badge-in {
        background: rgba(33, 150, 243, 0.2);
        color: #2196f3;
      }
      .badge-out {
        background: rgba(255, 152, 0, 0.2);
        color: #ff9800;
      }
      .badge-replay {
        background: rgba(156, 39, 176, 0.2);
        color: #ab47bc;
      }

      .msg-body {
        padding: 8px 12px 12px 12px;
        border-top: 1px solid var(--divider-color);
      }
      .empty {
        text-align: center;
        padding: 48px;
        color: var(--secondary-text-color);
      }
    `];
  }

  _formatTs(ts) {
    return new Date((ts || 0) * 1000).toISOString().slice(11, 19);
  }

  render() {
    const filtered = this._filtered();
    const topics = this._uniqueTopics();
    return html`
      <div class="toolbar">
        <div class="filters">
          <span title=${this.t("log.count_title")}>${filtered.length}/${this.messages.length}</span>
          <select class="sh-field"
            aria-label=${this.t("log.direction_label")}
            @change=${(e) => (this._directionFilter = e.target.value)}
            .value=${this._directionFilter}
          >
            <option value="all">${this.t("log.direction_all")}</option>
            <option value="in">${this.t("log.direction_in")}</option>
            <option value="out">${this.t("log.direction_out")}</option>
            <option value="replay">${this.t("log.direction_replay")}</option>
          </select>
          <select class="sh-field"
            aria-label=${this.t("log.topic_label")}
            @change=${(e) => (this._filter = e.target.value)}
            .value=${this._filter}
          >
            <option value="">${this.t("log.topic_all")}</option>
            ${topics.map((t) => html`<option value=${t}>${t}</option>`)}
          </select>
        </div>
        <div class="toolbar-buttons">
          <sberstack-copy-button .hass=${this.hass} .label=${this.t("log.copy_all")}
            .value=${JSON.stringify(this.messages, null, 2)}
            ?disabled=${!this.messages.length}></sberstack-copy-button>
          <button class="sh-action danger" @click=${this._clear}>${this.t("log.clear")}</button>
        </div>
      </div>
      ${filtered.length === 0
        ? html`<div class="empty">
            ${this.messages.length === 0
              ? this.t("log.empty")
              : this.t("log.empty_filtered")}
          </div>`
        : filtered.map((m, idx) => {
            // Глобальный index для _expanded — находим по reference в массиве.
            const globalIdx = this.messages.indexOf(m);
            const isExpanded = !!this._expanded[globalIdx];
            const direction = m.direction || "in";
            return html`
              <div class="msg">
                <div class="msg-header"
                  role="button"
                  tabindex="0"
                  aria-expanded=${isExpanded ? "true" : "false"}
                  @click=${() => this._toggle(globalIdx)}
                  @keydown=${(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      this._toggle(globalIdx);
                    }
                  }}>
                  <div class="msg-header-text">
                    <span class="ts">${this._formatTs(m.ts)}</span>
                    <span class="badge badge-${direction}">
                      ${DIRECTION_LABEL[direction] || direction.toUpperCase()}
                    </span>
                    <span class="topic">${m.topic || "?"}</span>
                    <span class="device">${m.device_id || ""}</span>
                  </div>
                  <span aria-hidden="true">${isExpanded ? "▾" : "▸"}</span>
                </div>
                ${isExpanded
                  ? html`
                      <div class="msg-body">
                        <sberstack-json-block
                          .hass=${this.hass}
                          .value=${m}
                          label=${this.t("log.message_json")}
                        ></sberstack-json-block>
                      </div>
                    `
                  : ""}
              </div>
            `;
          })}

    `;
  }
}

define("sberstack-house-log-view", SberHomeLogView);
