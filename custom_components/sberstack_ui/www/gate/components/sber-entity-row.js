/**
 * Sber MQTT Bridge — Single entity row component.
 *
 * Renders one device row in the device table with inline actions
 * (delete, override category, sync one device).
 */

const _q = new URL(import.meta.url).search;
const { LitElement, html, css, base, controls, define, icon } = await import(`../../ui.js${_q}`);
const { rowStyles, deviceRow } = await import(`../../device-table.js${_q}`);
const { rowReport } = await import(`../inventory.js${_q}`);
const { t } = await import(`../localize.js${_q}`);
const { ensureFeatureLabels, featureTitle } = await import(`../feature-labels.js${_q}`);

class SberEntityRow extends LitElement {
  static get properties() {
    return {
      /** Home Assistant object — carries `localize` for the panel strings. */
      hass: { type: Object },
      device: { type: Object },
      inventoryStatus: { type: String },
      canPause: { type: Boolean },
      selected: { type: Boolean, reflect: true },
      categories: { type: Array },
    };
  }

  constructor() {
    super();
    this.device = {};
    this.selected = false;
    /** Sber category ids from ``sber_mqtt_bridge/list_categories``.
     * Supplied by the parent table; never hard-coded here, otherwise it
     * drifts from the backend ``OVERRIDABLE_CATEGORIES`` registry. */
    this.categories = [];
  }

  /**
   * Build the option list for the override <select>.
   *
   * ``auto`` first, then the server-provided registry.  The device's own
   * category is appended when the registry does not advertise it (internal
   * sub-categories such as ``sensor_humidity`` are not user-selectable but
   * must still render as the current selection).
   */
  _categoryOptions() {
    const current = this.device?.sber_category;
    const options = ['auto', ...(this.categories || [])];
    if (current && !options.includes(current)) options.push(current);
    return options;
  }

  static get styles() {
    return [
      base,
      controls,
      rowStyles,
      css`
        :host {
          display: table-row;
        }
        .features {
          display: flex;
          flex-wrap: wrap;
          gap: 4px;
        }
        .feature-tag {font-size:11px}
        .export-source {color:var(--_secondary);font-size:12px}
        .cell-details .export-source {line-height: 1.25}
        [data-inventory="missing"] { color: var(--warning-color, #b85c00); }
        .name-link:focus-visible,
        .icon-btn:focus-visible,
        select:focus-visible,
        input[type='checkbox']:focus-visible {
          outline: 2px solid var(--primary-color, #03a9f4);
          outline-offset: 2px;
          border-radius: var(--ss-radius-sm, 3px);
        }
        .cell-actions {
          padding-block: 0;
        }
        .actions-cell {
          display: flex;
          gap: 4px;
          align-items: center;
        }
        .representation-info {
          padding: 4px;
          border: none;
          background: none;
          color: var(--secondary-text-color);
          font-size: 18px;
          line-height: 1;
          cursor: help;
        }
        .representation-info:focus-visible {
          outline: 2px solid var(--primary-color);
          outline-offset: 2px;
          border-radius: var(--ss-radius, 4px);
        }
        .icon-btn {
          background: none;
          border: none;
          cursor: pointer;
          padding: 4px;
          border-radius: var(--ss-radius-sm, 3px);
          font-size: 16px;
          line-height: 1;
          color: var(--secondary-text-color);
          transition: background 0.15s;
        }
        .icon-btn:not(:last-child) {
          color: var(--_accent);
        }
        .icon-btn:hover {
          background: var(--secondary-background-color, #eee);
          color: var(--error-color, #f44336);
        }
        .icon-btn.sync:hover {
          color: var(--primary-color, #03a9f4);
        }
        select {
          flex:1; min-width:0; text-overflow:ellipsis;
          min-height: 32px;
          max-width: 13em;
          font-size: 12px;
          padding: 2px 4px;
          border: 1px solid var(--divider-color, #ccc);
          border-radius: var(--ss-radius, 4px);
          background: var(--card-background-color, #fff);
          color: var(--primary-text-color);
          cursor: pointer;
        }
        input[type='checkbox'] {
          cursor: pointer;
          width: 16px;
          height: 16px;
        }

        @container devices (max-width: 960px) {
          .actions-cell {
            gap: 2px;
          }
          .icon-btn,
          .representation-info {
            flex: 0 0 40px;
          }
          .actions-cell select {
            flex: 1;
            min-width: 0;
            min-height: 44px;
            max-width: none;
          }
          select {
            font-size: 13px;
            padding: 4px 6px;
          }
        }
      `,
    ];
  }

  _onCheckChange(e) {
    this.selected = e.target.checked;
    this.dispatchEvent(
      new CustomEvent('selection-changed', {
        detail: { entityId: this.device.entity_id, selected: this.selected },
        bubbles: true,
        composed: true,
      }),
    );
  }

  _onDelete() {
    this.dispatchEvent(
      new CustomEvent('delete-entity', {
        detail: { entityId: this.device.entity_id },
        bubbles: true,
        composed: true,
      }),
    );
  }

  _onOverrideChange(e) {
    this.dispatchEvent(
      new CustomEvent('override-changed', {
        detail: { entityId: this.device.entity_id, category: e.target.value },
        bubbles: true,
        composed: true,
      }),
    );
  }

  _onLink() {
    this.dispatchEvent(
      new CustomEvent('link-entity', {
        detail: { entityId: this.device.entity_id },
        bubbles: true,
        composed: true,
      }),
    );
  }

  /** Activate a ``role="button"`` element from the keyboard (Enter/Space). */
  _onKeyActivate(e, handler) {
    if (e.key !== 'Enter' && e.key !== ' ' && e.key !== 'Spacebar') return;
    e.preventDefault();
    handler.call(this);
  }

  _onShowDetail() {
    this.dispatchEvent(
      new CustomEvent('show-detail', {
        detail: { entity_id: this.device.entity_id },
        bubbles: true,
        composed: true,
      }),
    );
  }

  _onSync() {
    this.dispatchEvent(
      new CustomEvent('sync-entity', {
        detail: { entityId: this.device.entity_id },
        bubbles: true,
        composed: true,
      }),
    );
  }

  connectedCallback() {
    super.connectedCallback();
    ensureFeatureLabels(this.hass, this);
  }

  render() {
    const d = this.device;
    if (!d || !d.entity_id) return html``;
    const domain = d.entity_id.split('.')[0];
    const representation =
      domain === 'input_boolean'
        ? t(this.hass, 'input_boolean.representations')
        : ['input_button', 'scene'].includes(domain)
          ? t(this.hass, 'action_events.description')
          : '';
    const hint = representation
      ? `${representation}\n\n${t(this.hass, 'input_boolean.category_warning')}`
      : '';

    return deviceRow({
      hass: this.hass, lead: html`        <input
          type="checkbox"
          aria-label="${t(this.hass, 'row.select', { entity: d.entity_id })}"
          .checked=${this.selected}
          @change=${this._onCheckChange}
        />
      `,
      name: html`
        <span
          class="name-link"
          role="button"
          tabindex="0"
          aria-label="${t(this.hass, 'row.details', { entity: d.name || d.entity_id })}"
          @click=${this._onShowDetail}
          @keydown=${(e) => this._onKeyActivate(e, this._onShowDetail)}
          >${d.name || '\u2014'}</span
        >${d.linked_entities ? html` <span class="feature-tag" style="background:var(--info-color,#2196f3);color:#fff">🔗 +${Object.keys(d.linked_entities).length}</span>` : ''}
      `,
      identifier: d.entity_id,
      extra: html`
        ${
          d.export_labels?.length
            ? html` <div class="export-source">
                ${d.manual ? t(this.hass, 'rules.manual') + ' · ' : ''} ${t(this.hass, 'rules.automatic')} ·
                ${d.export_labels.join(', ')}
              </div>`
            : ''
        }
      `,
      category: [t(this.hass, 'table.col_category'), d.sber_category || "—"],
      room: [t(this.hass, 'table.col_room'), d.room],
      details: [t(this.hass, 'table.col_features'), html`
        <div class="features">
          ${(d.features || []).map(
            /* The tag keeps the identifier — the column is narrow and the
             * identifier is what the docs, the log and the validator use.
             * The documented human name goes into the tooltip, where it
             * costs no width. */
            (f) => html`<span class="feature-tag" title="${featureTitle(f)}">${f}</span>`,
          )}
        </div>
        ${rowReport(this.hass, d, this.inventoryStatus)}
      `],
      state: [t(this.hass, 'table.col_state'), d.state],
      status: html`
        <span class="badge ${d.is_online ? 'good' : d.is_filled ? 'off' : ''}">
          ${d.is_online ? t(this.hass, 'row.online') : d.is_filled ? t(this.hass, 'row.offline') : t(this.hass, 'row.loading')}
        </span>
      `,
      actions: html`
        <div class="actions-cell">
          <select
            aria-label="${t(this.hass, 'row.override', { entity: d.entity_id })}"
            @change=${this._onOverrideChange}
          >
            ${this._categoryOptions().map(
              (cat) => html`
                <option
                  value=${cat}
                  ?selected=${cat === d.sber_category || (cat === 'auto' && !d._has_override)}
                >
                  ${cat}
                </option>
              `,
            )}
          </select>
          ${
            hint
              ? html`
                  <button type="button" class="representation-info" title=${hint} aria-label=${hint}>
                    ⓘ
                  </button>
                `
              : ''
          }
          <button
            class="icon-btn"
            @click=${this._onLink}
            title="${t(this.hass, 'row.link')}"
            aria-label="${t(this.hass, 'row.link_entity', { entity: d.entity_id })}"
          >
            ${icon('link')}
          </button>
          <button
            class="icon-btn sync"
            @click=${this._onSync}
            title="${t(this.hass, 'row.sync')}"
            aria-label="${t(this.hass, 'row.sync_entity', { entity: d.entity_id })}"
          >
            ${icon('refresh')}
          </button>
          ${this.canPause ? html`
            <button type="button" class="icon-btn"
              title=${t(this.hass, 'export.pause')}
              aria-label=${t(this.hass, 'export.pause_row', { entity: d.entity_id })}
              @click=${() => this.dispatchEvent(new CustomEvent('pause-entity', {
                detail: { entityId: d.entity_id }, bubbles: true, composed: true,
              }))}
            >${icon('pause')}</button>
          ` : ''}
          <button
            class="icon-btn"
            @click=${this._onDelete}
            title="${t(this.hass, 'row.remove')}"
            aria-label="${t(this.hass, 'row.remove_entity', { entity: d.entity_id })}"
          >
            ${icon('delete')}
          </button>
        </div>
      `,
    });
  }
}

define('sberstack-gate-entity-row', SberEntityRow);
