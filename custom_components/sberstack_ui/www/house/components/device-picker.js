/**
 * SberHome — Device picker with room/category filters.
 *
 * Клик на строке / иконке / имени → открывает модальное окно, где есть
 * подключение/отключение + выбор HA space. Per-row checkbox'ов больше нет.
 */

const { LitElement, html, css, define } = await import("../../ui.js" + new URL(import.meta.url).search);
const { listStyles, panelBase, searchField } = await import("../panel-ui.js" + new URL(import.meta.url).search);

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
      devices: { type: Array },
      _filter: { type: String },
      _categoryFilter: { type: String },
    };
  }

  constructor() {
    super();
    this.devices = [];
    this._filter = "";
    this._categoryFilter = "";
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

  _filtered() {
    let list = this.devices;
    if (this._categoryFilter) {
      list = list.filter((d) => d.category === this._categoryFilter);
    }
    if (this._filter) {
      const f = this._filter.toLowerCase();
      list = list.filter(
        (d) =>
          (d.name || "").toLowerCase().includes(f) ||
          (this._categoryName(d.category) || "").toLowerCase().includes(f) ||
          (this._deviceName(d) || "").toLowerCase().includes(f) ||
          (d.room_name || "").toLowerCase().includes(f) ||
          (d.image_set_type || "").toLowerCase().includes(f)
      );
    }
    return list;
  }

  _uniqueCategories() {
    return [...new Set(this.devices.map((d) => d.category).filter(Boolean))].sort();
  }

  static get styles() {
    return [panelBase, listStyles, css`
      .toolbar { flex-wrap: wrap; }
      select { width: auto; max-width: 100%; }
      table {
        width: 100%; border-collapse: collapse;
        background: var(--card-background-color);
        border-radius: var(--ss-radius, 4px); overflow: hidden;
      }
      th, td {
        padding: 10px 12px; text-align: left;
        border-bottom: 1px solid var(--divider-color);
      }
      th {
        background: var(--secondary-background-color);
        font-weight: 500; font-size: 13px; color: var(--secondary-text-color);
      }
      tr:hover { background: var(--secondary-background-color); }
      td.disabled { opacity: 0.5; }
      .device-link {
        background: transparent;
        border: none;
        padding: 4px 0;
        font-weight: 500;
        text-align: start;
        overflow-wrap: anywhere;
        color: var(--primary-color);
        cursor: pointer;
        text-decoration: none;
      }
      .device-link:hover { text-decoration: underline; }
      .badge {
        display: inline-block; padding: 2px 8px; border-radius: var(--ss-radius-sm, 3px);
        font-size: 12px; background: var(--secondary-background-color);
        color: var(--secondary-text-color);
      }
      .badge.unknown { background: var(--error-color); color: #fff; }
      .badge.room { background: var(--primary-color); color: #fff; opacity: 0.85; }
      .badge.group {
        background: var(--secondary-background-color, #eaeaea);
        color: var(--primary-text-color);
        border: 1px solid var(--divider-color, #ccc);
      }
      .counter { font-size: 13px; color: var(--sh-muted); }
      tr.row-clickable { cursor: pointer; }
      tr.disabled-row td:not(.icon-cell) { opacity: 0.72; }
      td.icon-cell {
        width: 48px;
        padding: 6px;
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
      .badge.off {
        background: var(--error-color);
        color: #fff;
        opacity: 0.8;
      }
      .badge.unsupported {
        background: var(--warning-color, #f5a623);
        color: #fff;
        opacity: 0.9;
      }
      tr.unsupported-row td:not(.icon-cell) { opacity: 0.55; }

      /* ── Mobile (≤768px): table → cards ── */
      @container (max-width: 768px) {
        .sh-search { flex-basis: 100%; }
        select { flex: 1; }
        table, thead, tbody, tr, td {
          display: block;
        }
        thead {
          display: none;
        }
        table {
          background: transparent;
          border-radius: var(--ss-radius, 4px);
          overflow: visible;
        }
        tbody tr {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 6px 10px;
          padding: 12px;
          margin-bottom: 8px;
          border: 1px solid var(--divider-color, #e0e0e0);
          border-radius: var(--ss-radius, 4px);
          background: var(--card-background-color, #fff);
          position: relative;
        }
        tbody tr:hover {
          background: var(--card-background-color, #fff);
        }
        tr.disabled-row {
          opacity: 1;  /* убираем глобальный opacity, метки сами справятся */
        }
        tr.disabled-row .cell-name,
        tr.disabled-row .cell-room,
        tr.disabled-row .cell-cat {
          opacity: 0.55;
        }
        tr.unsupported-row td:not(.icon-cell) { opacity: 1; }
        tr.unsupported-row .cell-name,
        tr.unsupported-row .cell-room {
          opacity: 0.55;
        }
        td {
          padding: 0;
          border-bottom: none;
          font-size: 13px;
        }
        /* Иконка устройства слева, отдельный block-pseudo "колонка" */
        .cell-icon {
          flex: 0 0 auto;
          width: 44px;
          padding: 0;
        }
        .device-icon {
          width: 40px;
          height: 40px;
        }
        /* Имя — основная строка справа от иконки, full-width после */
        .cell-name {
          flex: 1 1 auto;
          font-size: 15px;
          font-weight: 500;
          min-width: 0;
          word-break: break-word;
        }
        /* Меты — компактная строка под именем */
        .cell-room,
        .cell-group,
        .cell-cat,
        .cell-status {
          max-width: 100%;
          flex: 0 1 auto;
          font-size: 12px;
        }
        .cell-room::before,
        .cell-group::before,
        .cell-cat::before,
        .cell-status::before {
          font-size: 10px;
          text-transform: uppercase;
          letter-spacing: 0.3px;
          color: var(--secondary-text-color);
          margin-right: 4px;
          font-weight: 500;
        }
        td[data-label]::before { content: attr(data-label); }
        .cell-room,
        .cell-cat,
        .cell-status {
          display: inline-flex;
          align-items: center;
          flex-wrap: wrap;
        }
        /* badge сжимается, чтобы не разрывал строку */
        .badge {
          font-size: 11px;
          padding: 2px 6px;
        }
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
    const enabledCount = list.filter((d) => d.enabled).length;
    const categories = this._uniqueCategories();
    return html`
      <div class="toolbar">
        ${searchField(this.t("picker.search"), this._filter, value => { this._filter = value; }, list.length, this.devices.length)}
        <select class="sh-field" aria-label=${this.t("picker.categories")}
          @change=${(e) => (this._categoryFilter = e.target.value)} .value=${this._categoryFilter}>
          <option value="">${this.t("picker.categories")}</option>
          ${categories.map((c) => html`<option value=${c}>${this._categoryName(c)}</option>`)}
        </select>
        <span class="counter">${this.t("picker.enabled", { n: enabledCount })}</span>
      </div>
      <sberstack-house-device-tools .hass=${this.hass} .devices=${list}></sberstack-house-device-tools>

      ${list.length === 0
        ? html`<sberstack-state kind="empty" .message=${this.t("picker.empty")}></sberstack-state>`
        : html`
            <table>
              <thead>
                <tr>
                  <th style="width:56px"></th>
                  <th>${t.name}</th>
                  <th>${t.room} Sber</th>
                  <th>${t.groups}</th>
                  <th>${t.category}</th>
                  <th>${t.status}</th>
                </tr>
              </thead>
              <tbody>
                ${list.map((d) => {
                  const unsupported = !d.category;
                  const rowClasses = [
                    "row-clickable",
                    d.enabled ? "" : "disabled-row",
                    unsupported ? "unsupported-row" : "",
                  ]
                    .filter(Boolean)
                    .join(" ");
                  const rowTitle = unsupported ? t.unsupported : t.settings;
                  return html`
                    <tr
                      class=${rowClasses}
                      @click=${() => this._openDetail(d.device_id)}
                      title=${rowTitle}
                    >
                      <td class="icon-cell cell-icon">${this._renderDeviceIcon(d)}</td>
                      <td class="cell-name">
                        <button class="device-link" type="button">${this._deviceName(d)}</button>
                      </td>
                      <td class="cell-room" data-label=${t.room}>
                        ${d.room_name
                          ? html`<span class="badge room">${d.room_name}</span>`
                          : html`<span style="color:var(--secondary-text-color)">—</span>`}
                      </td>
                      <td class="cell-group" data-label=${t.groups}>
                        ${d.groups && d.groups.length
                          ? d.groups.map(
                              (g) => html`<span class="badge group">${g.name}</span> `,
                            )
                          : html`<span style="color:var(--secondary-text-color)">—</span>`}
                      </td>
                      <td class="cell-cat" data-label=${t.category}>
                        <span class="badge ${d.category ? "" : "unknown"}">
                          ${this._categoryName(d.category) || "—"}
                        </span>
                      </td>
                      <td class="cell-status" data-label=${t.status}>
                        ${unsupported
                          ? html`<span class="badge unsupported">${t.unsupported}</span>`
                          : d.enabled
                            ? html`<span class="badge room">${t.entities} · ${d.entity_count ?? 0}</span>`
                            : html`<span class="badge off">${t.disconnected}</span>`}
                      </td>
                    </tr>
                  `;
                })}
              </tbody>
            </table>
          `}
    `;
  }
}

define("sberstack-house-device-picker", SberHomeDevicePicker);
