/**
 * Sber MQTT Bridge — Device table component.
 *
 * Sortable, filterable table of exposed Sber devices with bulk selection,
 * inline delete and category override controls.
 */

const _q = new URL(import.meta.url).search;
await Promise.all([import(`./sber-entity-row.js${_q}`), import(`./sber-detail-dialog.js${_q}`)]);

const { LitElement, html, css, base, controls, define } = await import(`../../ui.js${_q}`);
const { deviceControls, deviceStyles } = await import(`../../section.js${_q}`);
const { deviceTable, tableStyles } = await import(`../../device-table.js${_q}`);
const { fetchInventory, inventoryStatus, inventoryControls } = await import(`../inventory.js${_q}`);
const { t } = await import(`../localize.js${_q}`);

/** How many times the static category registry is re-fetched after an error. */
const MAX_CATEGORY_ATTEMPTS = 3;

class SberDeviceTable extends LitElement {
  static get properties() {
    return {
      hass: { type: Object },
      devices: { type: Array },
      canPause: { type: Boolean },
      devicesExtra: { type: Object },
      _inventory: { state: true }, _checking: { state: true },
      _onlyMissing: { state: true }, _home: { state: true },
      _filter: { type: String },
      _categoryFilter: { state: true },
      waiting: { type: Boolean }, failed: { type: Boolean },
      _sortCol: { type: String },
      _sortAsc: { type: Boolean },
      _selected: { type: Object },
      _categories: { type: Array },
    };
  }

  constructor() {
    super();
    this.devices = [];
    this.devicesExtra = {};
    this._filter = '';
    this._categoryFilter = '';
    this._sortCol = 'entity_id';
    this._sortAsc = true;
    this._selected = new Set();
    this._categories = [];
    this._categoriesLoading = false;
    this._categoryAttempts = 0;
  }

  disconnectedCallback() {
    this._clearInventory();
    super.disconnectedCallback();
  }

  _clearInventory() {
    clearTimeout(this._inventoryTimer);
    this._inventory = null;
    this._onlyMissing = false;
    this._home = '';
    this._checking = null;
  }

  async _checkInventory() {
    if (!this.hass?.user?.is_admin || this._checking) return;
    const token = (this._checking = {});
    const data = await fetchInventory(this.hass);
    if (!this.isConnected || this._checking !== token || !this.hass?.user?.is_admin) return;
    clearTimeout(this._inventoryTimer);
    this._checking = null;
    this._onlyMissing = false;
    this._selected = new Set();
    if (data.homes && !data.homes.some(h => h.id === this._home)) this._home = data.homes[0].id;
    this._inventory = data;
    if (!data.reason) {
      this._inventoryTimer = setTimeout(() => {
        this._onlyMissing = false;
        this._selected = new Set();
        this._inventory = { reason: 'stale', checked_at: data.checked_at };
      }, Math.max(0, data.expires - Date.now()));
    }
  }

  _inventoryStatus(device) {
    return inventoryStatus(this._inventory, this._home, device.entity_id);
  }

  willUpdate(changed) {
    if (changed.has('hass')) {
      const old = changed.get('hass');
      if (!this.hass?.user?.is_admin || old?.user?.id !== this.hass.user.id ||
          old?.connection !== this.hass.connection) this._clearInventory();
    }
    if (changed.has('devices') && this._selected.size) {
      const current = new Set(this.devices.map((d) => d.entity_id));
      this._selected = new Set([...this._selected].filter((id) => current.has(id)));
    }
    if (changed.has("devices") && this._categoryFilter && !this.devices.some(d => d.sber_category === this._categoryFilter)) {
      this._categoryFilter = "";
    }
  }

  updated(changedProps) {
    if (changedProps.has('hass') && this.hass) this._loadCategories();
  }

  /**
   * Fetch the Sber category registry once and hand it to every row.
   *
   * The override <select> used to carry a hand-maintained copy of the
   * category list which silently drifted from the backend
   * ``OVERRIDABLE_CATEGORIES``; the registry is now always the server's.
   *
   * ``updated()`` fires on every hass mutation, so a failed fetch is
   * retried a bounded number of times instead of on every state change.
   */
  async _loadCategories() {
    if (
      this._categories.length > 0 ||
      this._categoriesLoading ||
      this._categoryAttempts >= MAX_CATEGORY_ATTEMPTS
    ) {
      return;
    }
    this._categoriesLoading = true;
    this._categoryAttempts += 1;
    try {
      const result = await this.hass.callWS({ type: 'sber_mqtt_bridge/list_categories' });
      this._categories = (result.categories || []).map((c) => c.id);
    } catch (e) {
      /* Non-fatal: rows fall back to "auto" + their current category. */
      this._categories = [];
    } finally {
      this._categoriesLoading = false;
    }
  }

  static get styles() {
    return [
      base,
      controls, deviceStyles, tableStyles,
      css`
        .inventory { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px;
          margin: 0 0 12px; font-size: 13px; overflow-wrap: anywhere; }
        .inventory label { max-width: 100%; }
        .inventory select { margin-inline-start: 4px; max-width: 95%; }
        .inventory small, .inventory span { color: var(--_secondary); font-size: 12px; }
        .unack-list { margin-bottom: 8px; font-size: 13px; color: var(--_secondary); }
        .bulk-bar {
          display: flex;
          gap: 8px;
          align-items: center;
          margin-bottom: 8px;
          font-size: 13px;
          color: var(--secondary-text-color);
        }
        .btn-sm {
          padding: 4px 12px;
          border: none;
          border-radius: var(--ss-radius-sm, 3px);
          font-size: 12px;
          font-weight: 500;
          cursor: pointer;
          background: var(--error-color, #f44336);
          color: #fff;
          transition: opacity 0.15s;
        }
        .btn-sm:hover {
          opacity: 0.85;
        }
        input[type='checkbox'] { cursor: pointer; width: 16px; height: 16px; }
      `,
    ];
  }

  get _filteredDevices() {
    let list = this._categoryFilter
      ? this.devices.filter(d => d.sber_category === this._categoryFilter)
      : [...this.devices];

    if (this._onlyMissing) {
      list = list.filter(d => d.acknowledged === true && this._inventoryStatus(d) === 'missing');
    }
    if (this._filter) {
      const q = this._filter.toLowerCase();
      list = list.filter(
        (d) =>
          (d.entity_id || '').toLowerCase().includes(q) ||
          (d.name || '').toLowerCase().includes(q) ||
          (d.sber_category || '').toLowerCase().includes(q) ||
          (d.room || '').toLowerCase().includes(q),
      );
    }

    const col = this._sortCol;
    const asc = this._sortAsc ? 1 : -1;
    list.sort((a, b) => {
      let va = a[col] ?? '';
      let vb = b[col] ?? '';
      if (typeof va === 'boolean') {
        va = va ? 1 : 0;
        vb = vb ? 1 : 0;
      }
      if (typeof va === 'string') {
        return va.localeCompare(vb) * asc;
      }
      return (va - vb) * asc;
    });

    return list;
  }

  _onSort(col) {
    if (this._sortCol === col) {
      this._sortAsc = !this._sortAsc;
    } else {
      this._sortCol = col;
      this._sortAsc = true;
    }
    this.requestUpdate();
  }

  _onSelectAll(e) {
    const checked = e.target.checked;
    if (checked) {
      this._selected = new Set(this._filteredDevices.map((d) => d.entity_id));
    } else {
      this._selected = new Set();
    }
    this.requestUpdate();
  }

  _onSelectionChanged(e) {
    const { entityId, selected } = e.detail;
    const s = new Set(this._selected);
    if (selected) {
      s.add(entityId);
    } else {
      s.delete(entityId);
    }
    this._selected = s;
    this.requestUpdate();
  }

  _onDeleteEntity(e) {
    this.dispatchEvent(
      new CustomEvent('remove-entities', {
        detail: { entityIds: [e.detail.entityId] },
        bubbles: true,
        composed: true,
      }),
    );
  }

  _onOverrideChanged(e) {
    this.dispatchEvent(
      new CustomEvent('set-override', {
        detail: { entityId: e.detail.entityId, category: e.detail.category },
        bubbles: true,
        composed: true,
      }),
    );
  }

  _onLinkEntity(e) {
    this.dispatchEvent(
      new CustomEvent('link-entity', {
        detail: { entityId: e.detail.entityId },
        bubbles: true,
        composed: true,
      }),
    );
  }

  _onSyncEntity(e) {
    this.dispatchEvent(
      new CustomEvent('sync-entity', {
        detail: { entityId: e.detail.entityId },
        bubbles: true,
        composed: true,
      }),
    );
  }

  _onBulkDelete() {
    if (this._selected.size === 0) return;
    this.dispatchEvent(
      new CustomEvent('remove-entities', {
        detail: { entityIds: [...this._selected] },
        bubbles: true,
        composed: true,
      }),
    );
  }

  render() {
    const extra = this.devicesExtra || {};
    const filtered = this._filteredDevices;
    const allSelected = filtered.length > 0 && filtered.every((d) => this._selected.has(d.entity_id));

    const label = key => t(this.hass, 'table.' + key);
    const categories = [...new Set(this.devices.map(d => d.sber_category).filter(Boolean))].sort();
    return html`
      ${deviceControls({
        metrics: [
          [label("total_exposed"), extra.total ?? this.devices.length],
          [label("known_to_sber"), extra.cloud_known_count ?? 0, "good", label("known_hint")],
          [label("confirmed_session"), extra.acknowledged_count ?? 0, "", label("session_hint")],
          [label("never_confirmed"), extra.never_confirmed_count ?? 0, extra.never_confirmed_count ? "error" : "", label("never_hint")],
        ],
        search: label("search"), query: this._filter, onQuery: value => { this._filter = value; },
        category: this._categoryFilter, categories: categories.map(id => [id, id]),
        all: label("categories"), onCategory: value => { this._categoryFilter = value; },
        visible: filtered.length, total: this.devices.length, waiting: this.waiting, actions: html`<slot @toolbar-inventory=${this._checkInventory}></slot>`,
      })}
      ${inventoryControls({
        hass: this.hass, data: this._inventory, home: this._home, busy: this._checking,
        onlyMissing: this._onlyMissing, onCheck: this._checkInventory,
        onHome: id => { this._home = id; this._selected = new Set(); },
        onFilter: value => { this._onlyMissing = value; this._selected = new Set(); },
      })}
        ${
          (extra.never_confirmed?.length ?? 0) > 0
            ? html`<div class="unack-list">
                ${t(this.hass, 'table.never_confirmed_list', { entities: extra.never_confirmed.join(', ') })}
              </div>`
            : ''
        }
        ${
          this._selected.size > 0
            ? html`
                <div class="bulk-bar">
                  <span>Выбрано ${this._selected.size}</span>
                  <button class="btn-sm" @click=${this._onBulkDelete}>Удалить выбранные</button>
                </div>
              `
            : ''
        }
        ${
          this.waiting ? this.failed ? "" : html`<sberstack-state kind="busy" .message=${t(this.hass, "row.loading")}></sberstack-state>` :
          filtered.length === 0
            ? html`<sberstack-state kind="empty" .message=${t(this.hass, 'table.empty')}></sberstack-state>`
            : deviceTable({
                lead: html`<input type="checkbox" aria-label=${label("select_all")}
                  .checked=${allSelected} @change=${this._onSelectAll} />`,
                columns: [
                  ["identity", [["name", label("col_name")], ["entity_id", label("col_entity")]]],
                  ["category", label("col_category"), "sber_category"],
                  ["room", label("col_room"), "room"],
                  ["details", label("col_features")],
                  ["state", label("col_state"), "state"],
                  ["online", label("col_online"), "is_online"],
                  ["commands", label("col_actions")],
                ],
                sort: this._sortCol, ascending: this._sortAsc, onSort: key => this._onSort(key),
                sortLabel: column => t(this.hass, 'table.sort_by', {column}),
                rows: filtered.map(
                        (d) => html`
                          <sberstack-gate-entity-row
                            .hass=${this.hass}
                            .device=${d}
                            .inventoryStatus=${this._inventoryStatus(d)}
                            .canPause=${this.canPause}
                            .categories=${this._categories}
                            .selected=${this._selected.has(d.entity_id)}
                            @selection-changed=${this._onSelectionChanged}
                            @delete-entity=${this._onDeleteEntity}
                            @override-changed=${this._onOverrideChanged}
                            @sync-entity=${this._onSyncEntity}
                            @link-entity=${this._onLinkEntity}
                            @show-detail=${this._onShowDetail}
                          ></sberstack-gate-entity-row>
                        `,
                ),
              })}
      <sberstack-gate-detail-dialog .hass=${this.hass}></sberstack-gate-detail-dialog>
    `;
  }

  _onShowDetail(e) {
    const entityId = e.detail?.entity_id;
    if (!entityId) return;
    const dialog = this.shadowRoot.querySelector('sberstack-gate-detail-dialog');
    if (dialog) dialog.show(entityId);
  }
}

define('sberstack-gate-device-table', SberDeviceTable);
