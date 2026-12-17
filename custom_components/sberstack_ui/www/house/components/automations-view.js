/** Panel sections share navigation, but only the active view owns resources. */

const { LitElement, html, css, define } = await import("../../ui.js" + new URL(import.meta.url).search);
const { icon, panelBase, tabList } = await import("../panel-ui.js" + new URL(import.meta.url).search);

const _q = new URL(import.meta.url).search;
const { Localized } = await import(`../i18n/index.js${_q}`);
await Promise.all([
  import(`./intents-view.js${_q}`),
  import(`./templates.js${_q}`),
  import(`./listeners-view.js${_q}`),
  import(`./tts-view.js${_q}`),
  import(`./ttc-view.js${_q}`),
  import(`./voice-view.js${_q}`),
]);

export class SberhomeAutomationsView extends Localized(LitElement) {
  static get properties() {
    return {
      hass: { attribute: false },
      homes: { attribute: false },
      selectedHomeId: { attribute: false },
      _section: { state: true },
      _compact: { state: true },
      _expanded: { state: true },
      _listenersCount: { state: true },
      _groups: { state: true },
    };
  }

  static get styles() {
    return [panelBase, css`
      :host { display: block; }
      .workspace { min-width: 0; }
      aside { margin-bottom: 16px; }
      .quick { margin-block-start: 24px; border-block-start: 1px solid var(--sh-line); padding-top: 16px; }
      .quick-title, .disclosure, .state-row {
        display: flex; align-items: center; gap: 10px; text-align: start;
      }
      .quick-title, .disclosure { font-size: 13px; font-weight: 600; color: var(--sh-muted); }
      .quick-title { margin: 0 0 6px; }
      .disclosure, .state-row {
        width: 100%; padding: 6px 0; border: 0; min-height: 44px; background: none;
      }
      .disclosure svg:last-child, .state-row .track { margin-inline-start: auto; }
      .disclosure[aria-expanded="true"] svg:last-child { transform: rotate(180deg); }
      .state-row span { overflow-wrap: anywhere; }
      .state-row small { display: block; color: var(--sh-muted); font-size: 12px; }
      .state-row:enabled:hover { color: var(--sh-accent); }
      .track {
        flex: none; width: 34px; height: 20px; padding: 3px; border-radius: var(--ss-radius, 4px);
        background: var(--sh-muted);
      }
      .track::before {
        content: ""; display: block; width: 14px; height: 14px;
        border-radius: var(--ss-radius, 4px); background: var(--sh-surface);
      }
      .state-row[aria-checked="true"] .track { background: var(--sh-accent); }
      .state-row[aria-checked="true"] .track::before { margin-inline-start: auto; }
      @media (prefers-reduced-motion: no-preference) {
        .track { transition: background .15s; }
      }
      @media (forced-colors: active) {
        .track { border: 1px solid; }
        .track::before { background: ButtonText; }
      }
      .compact { display: block; padding-bottom: 16px; }
      .compact .quick { margin: 0; padding: 0; border: 0; border-bottom: 1px solid var(--sh-line); }
      .compact aside { margin-bottom: 14px; }
      .compact .state-row { padding-inline: 4px; }
    `];
  }

  connectedCallback() {
    super.connectedCallback();
    this._resize = new ResizeObserver(([entry]) => {
      this._compact = entry.contentRect.width < 820;
    });
    this._resize.observe(this);
  }

  disconnectedCallback() {
    this._resize?.disconnect();
    super.disconnectedCallback();
  }

  constructor() {
    super();
    this._section = "intents";
    this._compact = false;
    this._expanded = false;
    this._listenersCount = 0;
    this.homes = [];
    this.selectedHomeId = null;
    this._groups = [];
    this._groupsFetched = false;
  }

  updated(changed) {
    if (changed.has("hass") && this.hass && !this._groupsFetched) {
      this._groupsFetched = true;
      this._fetchGroups();
    }
  }

  async _fetchGroups() {
    try {
      const r = await this.hass.callWS({ type: "sberhome/get_groups" });
      this._groups = r?.groups || [];
    } catch (_e) {
      this._groups = [];
    }
  }

  _switchState(entityId) {
    const st = entityId ? this.hass?.states?.[entityId] : null;
    if (!st) return null;
    return { on: st.state === "on", available: st.state !== "unavailable" && st.state !== "unknown" };
  }

  _toggleSwitch(group) {
    const s = this._switchState(group.entity_id);
    if (!s?.available) return;
    this.hass.callService("switch", s.on ? "turn_off" : "turn_on", {
      entity_id: group.entity_id,
    });
  }

  _onListenersCount(ev) {
    this._listenersCount = ev.detail?.count ?? 0;
  }

  _homeControls() {
    return this.homes
      .filter(home => home.at_home_entity_id && (!this.selectedHomeId || home.id === this.selectedHomeId))
      .map(home => ({ name: home.name, entity_id: home.at_home_entity_id }));
  }

  _renderSwitch(label, detail, state, toggle) {
    return html`<button type="button" class="state-row" role="switch"
      aria-label=${label} aria-checked=${Boolean(state?.on)} ?disabled=${!state?.available}
      @click=${toggle}>
      <span>${label}<small>${state?.available ? detail : this.t("automation.offline")}</small></span>
      <span class="track" aria-hidden="true"></span>
    </button>`;
  }

  _quickControls() {
    const homes = this._homeControls();
    const groups = this._groups.filter(g => !this.selectedHomeId || g.home_id === this.selectedHomeId);
    if (!homes.length && !groups.length) return "";
    const title = this.t("automation.controls");
    return html`<section class="quick">
      ${this._compact
        ? html`<button type="button" class="disclosure" aria-expanded=${this._expanded}
            aria-controls="quick-settings" @click=${() => { this._expanded = !this._expanded; }}>
            ${icon("home")}${title}${icon("down")}
          </button>`
        : html`<h2 class="quick-title">${icon("home")}${title}</h2>`}
      <div id="quick-settings" ?hidden=${this._compact && !this._expanded}>
        ${homes.map((home) => {
          const state = this._switchState(home.entity_id);
          return this._renderSwitch(home.name, this.t(state?.on ? "automations.at_home" : "automations.away"),
            state, () => this._toggleSwitch(home));
        })}
        ${groups.map((group) => this._renderSwitch(group.name,
          this.t("automation.devices", { n: group.device_count }), this._switchState(group.entity_id),
          () => this._toggleSwitch(group)))}
      </div>
    </section>`;
  }

  render() {
    const tabs = [
      { id: "intents", label: this.t("tab.scenarios") },
      { id: "listeners", label: this.t("tab.listeners"), count: this._listenersCount },
      { id: "tts", label: this.t("tab.tts") },
      { id: "ttc", label: this.t("tab.ttc") },
      { id: "voice", label: this.t("voice.chip") },
    ];
    return html`<div class="workspace ${this._compact ? "compact" : ""}">
      <aside>${this._quickControls()}</aside>
      ${tabList({label: this.t("tab.automations"), tabs, active: this._section,
        select: id => { this._section = id; }, content: this._renderSection()})}
    </div>`;
  }

  _renderSection() {
    return html`
      ${this._section === "intents"
        ? html`<sberstack-house-templates .hass=${this.hass} .selectedHomeId=${this.selectedHomeId}
            @draft=${ev => this.renderRoot.querySelector("sberstack-house-intents-view").openDraft(ev.detail)}
          ></sberstack-house-templates>
          <sberstack-house-intents-view
            .hass=${this.hass}
            .homes=${this.homes}
            .selectedHomeId=${this.selectedHomeId}
          ></sberstack-house-intents-view>`
        : this._section === "listeners"
        ? html`<sberstack-house-listeners-view
            .hass=${this.hass}
            @listeners-count=${this._onListenersCount}
          ></sberstack-house-listeners-view>`
        : this._section === "tts"
        ? html`<sberstack-house-tts-view .hass=${this.hass} .selectedHomeId=${this.selectedHomeId}></sberstack-house-tts-view>`
        : this._section === "ttc"
        ? html`<sberstack-house-ttc-view .hass=${this.hass} .selectedHomeId=${this.selectedHomeId}></sberstack-house-ttc-view>`
        : html`<sberstack-house-voice-view .hass=${this.hass} .selectedHomeId=${this.selectedHomeId}></sberstack-house-voice-view>`}
    `;
  }
}

define("sberstack-house-automations-view", SberhomeAutomationsView);
