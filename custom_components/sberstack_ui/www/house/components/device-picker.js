/**
 * SberHome — Device picker with room/category filters.
 *
 * Клик на строке / иконке / имени → открывает модальное окно, где есть
 * подключение/отключение + выбор HA space. Per-row checkbox'ов больше нет.
 */

const { LitElement, html, css, define } = await import("../../ui.js" + new URL(import.meta.url).search);
const { deviceControls, deviceStyles } = await import("../../section.js" + new URL(import.meta.url).search);
const { deviceTable, deviceRow, tableStyles, rowStyles } = await import("../../device-table.js" + new URL(import.meta.url).search);
const { tr } = await import("../../card-config.js" + new URL(import.meta.url).search);
const { originLabel, originReason } = await import("./device-origin.js" + new URL(import.meta.url).search);
const { panelBase } = await import("../panel-ui.js" + new URL(import.meta.url).search);

const { Localized, speakerLabel } = await import(`../i18n/index.js${new URL(import.meta.url).search}`);
const { deviceLabels } = await import(`../i18n/device-tools.js${new URL(import.meta.url).search}`);
await import(`./device-tools.js${new URL(import.meta.url).search}`);

await import("./image.js" + new URL(import.meta.url).search);

// MDI иконки fallback по HA-категории (если у устройства нет Sber photo).
const CATEGORY_MDI = {
  sber_stereo_pair: "mdi:speaker-multiple",
  light: "mdi:lightbulb",
  switch: "mdi:toggle-switch",
  socket: "mdi:power-socket-eu",
  sensor_temp: "mdi:thermometer",
  sensor_humidity: "mdi:water-percent",
  sensor_door: "mdi:door",
  sensor_pir: "mdi:motion-sensor",
  sensor_smoke: "mdi:smoke-detector",
  sensor_gas: "mdi:gas-cylinder",
  sensor_water_leak: "mdi:water-alert",
  curtain: "mdi:curtains",
  window_blind: "mdi:blinds",
  gate: "mdi:gate",
  valve: "mdi:valve",
  hub: "mdi:hub",
  kettle: "mdi:kettle",
  vacuum_cleaner: "mdi:robot-vacuum",
  tv: "mdi:television",
  led_strip: "mdi:led-strip",
  hvac_ac: "mdi:air-conditioner",
  hvac_boiler: "mdi:water-boiler",
  hvac_humidifier: "mdi:air-humidifier",
  hvac_fan: "mdi:fan",
  hvac_heater: "mdi:radiator",
  hvac_radiator: "mdi:radiator",
  hvac_air_purifier: "mdi:air-purifier",
  hvac_underfloor_heating: "mdi:heating-coil",
  intercom: "mdi:door-closed-lock",
  relay: "mdi:electric-switch",
  scenario_button: "mdi:gesture-tap-button",
};

class SberHomeDevicePicker extends Localized(LitElement) {
  _categoryName(category) {
    return category === "sber_stereo_pair" ? this.t("stereo.title") : category;
  }

  _deviceName(device) {
    return speakerLabel(this.hass, {
      name: device.name, channel: device.stereo?.channel, pair_name: device.stereo?.parent_name,
    });
  }
  static get properties() {
    return {
      hass: { type: Object },
      devices: { type: Array }, waiting: { type: Boolean }, loading: { type: Boolean },
      _filter: { type: String },
      _loopsOnly: { state: true },
      _categoryFilter: { type: String },
      _sort: { state: true }, _ascending: { state: true },
    };
  }

  constructor() {
    super();
    this.devices = [];
    this._filter = "";
    this._categoryFilter = "";
    this._ascending = true;
  }

  _openDetail(deviceId) {
    this.dispatchEvent(
      new CustomEvent("show-device-detail", {
        detail: { deviceId },
        bubbles: true,
        composed: true,
      })
    );
  }

  willUpdate(changed) {
    if (changed.has("devices") && this._categoryFilter && !this._uniqueCategories().includes(this._categoryFilter)) {
      this._categoryFilter = "";
    }
  }

  _filtered() {
    let list = this._loopsOnly ? this.devices.filter(d => originLabel(this.hass, d)) : this.devices;
    if (this._categoryFilter) {
      list = list.filter((d) => d.category === this._categoryFilter);
    }
    if (this._filter) {
      const f = this._filter.toLowerCase();
      list = list.filter(
        (d) =>
          (d.name || "").toLowerCase().includes(f) ||
          (d.bridge_source_entity_id || "").toLowerCase().includes(f) ||
          originLabel(this.hass, d).toLowerCase().includes(f) ||
          originReason(this.hass, d).toLowerCase().includes(f) ||
          (d.device_id || "").toLowerCase().includes(f) ||
          (this._categoryName(d.category) || "").toLowerCase().includes(f) ||
          (this._deviceName(d) || "").toLowerCase().includes(f) ||
          (d.room_name || "").toLowerCase().includes(f) ||
          (d.image_set_type || "").toLowerCase().includes(f)
      );
    }
    if (!this._sort) return list;
    const value = d => this._sort === "name" ? this._deviceName(d) : d[this._sort] ?? "";
    return [...list].sort((a, b) => String(value(a)).localeCompare(String(value(b)), undefined, { numeric: true }) * (this._ascending ? 1 : -1));
  }

  _uniqueCategories() {
    return [...new Set(this.devices.map((d) => d.category).filter(Boolean))].sort();
  }

  static get styles() {
    return [panelBase, deviceStyles, tableStyles, rowStyles, css`
      tr.row-clickable { cursor: pointer; }
      .open-settings { min-height: 36px; padding: 6px 12px; }
      @container devices (max-width: 960px) { .open-settings { min-height: 44px; } }
      @container devices (min-width: 961px) {
        .list-actions:has(.loop-filter) {
          grid-template-columns: minmax(0, 1fr) max-content max-content;
        }
      }
      .loop-filter[aria-pressed="true"] {
        background: var(--primary-color);
        color: var(--text-primary-color, white);
      }
      .origin {
        margin-top: 4px;
        padding-inline: 4px;
        white-space: normal;
        overflow-wrap: anywhere;
      }
      .unclear {
        margin-top: 3px;
        font-size: 12px;
        color: var(--secondary-text-color);
        white-space: normal;
      }
      .origin.verified {
        color: var(--primary-text-color);
        background: color-mix(in srgb, var(--warning-color, orange) 22%, transparent);
      }
      .device-icon {
        width: 36px;
        height: 36px;
        border-radius: var(--ss-radius-sm, 3px);
        object-fit: contain;
        background: var(--primary-background-color);
        display: flex;
        align-items: center;
        justify-content: center;
      }
      .device-icon.disabled {
        filter: grayscale(100%);
        opacity: 0.4;
      }
      .device-icon ha-icon, .device-icon .fallback-icon {
        --mdc-icon-size: 24px;
        color: var(--primary-text-color);
        font-size: 24px;
      }
    `];
  }

  _renderDeviceIcon(d) {
    const icon = CATEGORY_MDI[d.category] || "mdi:devices";
    return html`<sberstack-house-image class=${"device-icon" + (d.enabled ? "" : " disabled")}
        .hass=${this.hass} .deviceId=${d.device_id} .field=${d.icon_field}>
      <ha-icon icon=${icon}></ha-icon>
    </sberstack-house-image>`;
  }

  render() {
    const t = deviceLabels(this.hass);
    const list = this._filtered();
    const enabledCount = this.devices.filter((d) => d.enabled).length;
    const categories = this._uniqueCategories();
    const matches = this.devices.filter(d => originLabel(this.hass, d)).length;
    return html`
      ${deviceControls({
        metrics: [
          [this.t("status.devices_total"), this.devices.length],
          [tr(this.hass, "В HA", "In HA"), enabledCount, "good", this.t("status.devices_enabled")],
          [t.disconnected, this.devices.filter(d => d.category && !d.enabled).length],
          [t.entities, this.devices.reduce((n, d) => n + (d.entity_count ?? 0), 0)],
        ],
        search: this.t("picker.search"), query: this._filter, onQuery: value => { this._filter = value; },
        category: this._categoryFilter, categories: categories.map(id => [id, this._categoryName(id)]),
        all: this.t("picker.categories"), onCategory: value => { this._categoryFilter = value; },
        visible: list.length, total: this.devices.length, waiting: this.waiting,
        actions: html`${matches || this._loopsOnly ? html`
          <button type="button" class="loop-filter" aria-pressed=${String(!!this._loopsOnly)}
            @click=${() => { this._loopsOnly = !this._loopsOnly; }}>
            ${tr(this.hass, "Петли и совпадения", "Loops and matches")} · ${matches}
          </button>` : ""}
          <sberstack-house-device-tools .hass=${this.hass} .source=${this.devices}
          .devices=${list}></sberstack-house-device-tools>`,
      })}
      ${this.waiting ? this.loading ? html`<sberstack-state kind="busy" .message=${this.t("status.loading")}></sberstack-state>` : ""
        : list.length === 0
        ? html`<sberstack-state kind="empty" .message=${this.t("picker.empty")}></sberstack-state>`
        : html`
            ${deviceTable({
              columns: [
                ["identity", [["name", t.name], ["device_id", "ID"]]],
                ["category", t.category, "category"],
                ["room", t.room, "room_name"],
                ["details", t.groups],
                ["state", t.entities, "entity_count"],
                ["online", t.status, "enabled"],
                ["commands", tr(this.hass, "Действия", "Actions")],
              ],
              sort: this._sort, ascending: this._ascending,
              sortLabel: label => tr(this.hass, "Сортировать по ", "Sort by ") + label,
              onSort: key => {
                this._ascending = key !== this._sort || !this._ascending;
                this._sort = key;
              },
              rows: list.map(d => html`<tr class="row-clickable" @click=${() => this._openDetail(d.device_id)}>
                ${deviceRow({
                  hass: this.hass, lead: this._renderDeviceIcon(d),
                  name: html`<button class="name-link device-link" type="button">${this._deviceName(d)}</button>`,
                  identifier: d.device_id,
                  category: [t.category, this._categoryName(d.category) || "—"],
                  room: [t.room, d.room_name],
                  details: [t.groups, d.groups?.length ? d.groups.map(g => html`<span class="tag">${g.name}</span> `) : "—"],
                  state: [t.entities, d.entity_count ?? 0],
                  status: html`<span class=${"badge " + (!d.category ? "" : d.enabled ? "good" : "off")}>
                    ${!d.category ? t.unsupported : d.enabled ? this.t("status.connected") : t.disconnected}
                  </span>
                  ${originLabel(this.hass, d) ? html`<div><span
                    class=${"badge origin" + (d.loop_status === "confirmed" ? " verified" : "")}
                    title=${[originReason(this.hass, d), d.bridge_source_entity_id].filter(Boolean).join(" · ")}
                  >${originLabel(this.hass, d)}</span>
                  ${d.loop_reason === "vhub_group" ? html`<div class="unclear">${tr(this.hass,
                    "Несколько сущностей", "Entity unclear")}</div>` : ""}
                  </div>` : ""}`,
                  actions: html`<button type="button" class="open-settings"
                    aria-label=${t.settings + " · " + this._deviceName(d)}>${t.settings}</button>`,
                })}
              </tr>`),
            })}
          `}
    `;
  }
}

define("sberstack-house-device-picker", SberHomeDevicePicker);
