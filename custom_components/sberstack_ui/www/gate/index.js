/** Административные экраны моста в SberStack. */
const _q = new URL(import.meta.url).search;
await Promise.all([
  import(`./components/sber-device-table.js${_q}`),
  import(`./components/sber-status-card.js${_q}`),
  import(`./components/sber-stats-grid.js${_q}`),
  import(`./components/sber-toolbar.js${_q}`),
  import(`./components/sber-wizard.js${_q}`),
  import(`./components/sber-devtools.js${_q}`),
  import(`./components/sber-traces.js${_q}`),
  import(`./components/sber-command-confirm.js${_q}`),
  import(`./components/sber-state-diff.js${_q}`),
  import(`./components/sber-replay.js${_q}`),
  import(`./components/sber-validation.js${_q}`),
  import(`./components/sber-diagnose.js${_q}`),
  import(`./components/sber-settings.js${_q}`),
  import(`./components/sber-link-dialog.js${_q}`),
]);

const { LitElement, html, css, base, controls, define } = await import(`../ui.js${_q}`);
const { sectionHeader, sectionTabs, sectionStyles } = await import(`../section.js${_q}`);
const { MessageBus } = await import(`./message-bus.js${_q}`);
const { t } = await import(`./localize.js${_q}`);
const { needsReauth, navigateTo, REAUTH_PATH } = await import(`./utils.js${_q}`);

const { exportIssueStyles, renderExportIssues, repairRequest, publicationWarning } = await import(`./export-issues.js${_q}`);

const TABS = ['devices', 'status', 'settings'];
const DIAGNOSTICS = ['devtools', 'traces', 'confirm', 'diff', 'replay', 'validation', 'diagnose'];

/* Mutating WS commands (add / remove / override / import) patch the config
 * entry and apply the change to the running bridge without reloading it;
 * the Sber publish follows a moment later.  Instead of trusting a fixed
 * sleep, the panel re-reads the device list until the expected change
 * shows up (it normally does on the first read). */

/** Delay between two confirmation re-reads. */
const POLL_INTERVAL_MS = 200;
/** Give up waiting for the backend after this long and show what we have. */
const POLL_TIMEOUT_MS = 8000;

/* ---------- main panel ---------- */

class GateView extends LitElement {
  static get properties() {
    return {
      hass: { type: Object },
      narrow: { type: Boolean },
      route: { attribute: false },
      page: { type: String },
      _tab: { state: true },
      _pendingAction: { state: true },
      _diagnostic: { state: true },
      _devices: { type: Array },
      _devicesExtra: { type: Object },
      _status: { type: Object },
      _loading: { type: Boolean },
      _reading: { state: true },
      _error: { type: String },
    };
  }

  constructor() {
    super();
    this._tab = 'devices';
    this._diagnostic = 'devtools';
    this._bus = new MessageBus();
    this._devices = [];
    this._devicesExtra = {};
    this._status = null;
    this._loading = false;
    this._error = '';
    this._autoRefresh = null;
    this._hassReady = false;
  }

  connectedCallback() {
    super.connectedCallback();
    this._autoRefresh = setInterval(() => { if (!this._loading && !this._reading) this._fetchAll(); }, 15000);
    this._visibilityHandler = () => {
      if (document.visibilityState === 'visible') this._fetchAll();
    };
    document.addEventListener('visibilitychange', this._visibilityHandler);
    /* Re-fetch immediately when element is re-attached (e.g. HA navigation) */
    if (this._hassReady) this._fetchAll();
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this._reading = null;
    if (this._autoRefresh) {
      clearInterval(this._autoRefresh);
      this._autoRefresh = null;
    }
    if (this._visibilityHandler) {
      document.removeEventListener('visibilitychange', this._visibilityHandler);
      this._visibilityHandler = null;
    }
  }

  willUpdate(changed) {
    if (
      changed.has('route') &&
      this.route?.path === '/bridge/tls' &&
      changed.get('route')?.path !== '/bridge/tls'
    ) {
      this._tab = 'settings';
    }
  }

  updated(changedProps) {
    if (changedProps.has('hass') && this.hass) {
      if (!this._hassReady) {
        this._hassReady = true;
        this._fetchAll();
      } else if (this._error) {
        /* hass object refreshed after WS reconnect — retry if in error state */
        this._fetchAll();
      }
    }
  }

  /* ---------- data ---------- */

  async _fetchAll() {
    if (!this.isConnected || !this.hass) return;
    const request = (this._reading = Symbol());
    try {
      const [devResult, statusResult] = await Promise.all([
        this.hass.callWS({ type: 'sber_mqtt_bridge/devices' }),
        this.hass.callWS({ type: 'sber_mqtt_bridge/status' }),
      ]);
      if (this._reading !== request) return;
      /* Everything the backend sends *except* the device list, forwarded
       * verbatim.  This used to hand-copy four named keys, so every counter
       * the backend added later silently read 0 in the panel: that is the
       * whole of issue #57 — "known to Sber: 0" on a bridge whose registry
       * was fully populated, because `cloud_known_count`,
       * `never_confirmed_count` and `never_confirmed` were dropped here and
       * the consumers fell back to `?? 0`.  Spreading keeps the two sides in
       * step by construction. */
      const { devices: devList, ...extra } = devResult;
      this._devices = devList || [];
      this._devicesExtra = extra;
      this._status = statusResult;
      this._error = '';
    } catch (e) {
      if (this._reading === request) this._error = e.message || String(e);
    } finally {
      if (this._reading === request) this._reading = null;
    }
  }

  /**
   * Re-read the device list until ``predicate`` accepts it.
   *
   * Callers must use the return value: a false means the change was never
   * observed, so reporting unconditional success would be a lie.
   *
   * @param {Function} predicate - Called with the fresh device array;
   *     return true once the mutation is visible.
   * @param {object} [options] - ``{timeout, interval}`` overrides in ms.
   * @returns {Promise<boolean>} False if the fetch failed, the element
   *     detached or the timeout expired first.
   */
  async _refreshUntil(predicate, { timeout = POLL_TIMEOUT_MS, interval = POLL_INTERVAL_MS } = {}) {
    const deadline = Date.now() + timeout;
    for (;;) {
      await this._fetchAll();
      if (this._error) {
        /* ``_fetchAll`` swallows its failure into ``_error``, so without
         * this check a broken backend is indistinguishable from "the
         * mutation has not landed yet" and we would hammer it for the
         * whole timeout window. */
        return false;
      }
      let satisfied = false;
      try {
        satisfied = Boolean(predicate(this._devices, this._devicesExtra));
      } catch {
        /* A malformed predicate must not strand the panel in a poll loop. */
        return false;
      }
      if (satisfied) return true;
      if (Date.now() >= deadline || !this.isConnected) return false;
      await new Promise((r) => setTimeout(r, interval));
    }
  }

  /**
   * Banner shown when a mutation was accepted but never became visible.
   *
   * @param {string} what - Human-readable name of the mutation.
   */
  _reportUnconfirmed(what) {
    if (!this._error) {
      this._error = t(this.hass, 'panel.unconfirmed', { action: what });
    }
  }

  async _republish() {
    this._loading = true;
    try {
      await this.hass.callWS({ type: 'sber_mqtt_bridge/republish' });
      await this._fetchAll();
    } catch (e) {
      this._error = e.message || String(e);
    } finally {
      this._loading = false;
    }
  }

  async _removeEntities(entityIds) {
    this._loading = true;
    try {
      await this.hass.callWS({
        type: 'sber_mqtt_bridge/remove_entities',
        entity_ids: entityIds,
        ...(this._status?.active_count != null && { expected_active_count: this._status.active_count }),
      });
      const removed = new Set(entityIds);
      const ok = await this._refreshUntil((devices) => devices.every((d) => !removed.has(d.entity_id)));
      if (!ok) this._reportUnconfirmed(t(this.hass, 'panel.action_removal'));
    } catch (e) {
      this._error = e.message || String(e);
    } finally {
      this._loading = false;
    }
  }

  async _setOverride(entityId, category) {
    this._loading = true;
    const previousCategory = this._devices.find((d) => d.entity_id === entityId)?.sber_category;
    try {
      await this.hass.callWS({
        type: 'sber_mqtt_bridge/set_override',
        entity_id: entityId,
        category: category,
      });
      if (category === 'auto') {
        /* Dropping the override hands the choice back to the mapper, which
         * may well land on the same category — there is nothing specific to
         * wait for, so poll briefly and take whatever the backend reports.
         * The boolean is deliberately ignored: "unchanged" is a legitimate
         * outcome here, not a failure to confirm. */
        await this._refreshUntil(
          (devices) => {
            const device = devices.find((d) => d.entity_id === entityId);
            return device !== undefined && device.sber_category !== previousCategory;
          },
          { timeout: 2000 },
        );
      } else {
        const ok = await this._refreshUntil(
          (devices) => devices.find((d) => d.entity_id === entityId)?.sber_category === category,
        );
        if (!ok) this._reportUnconfirmed(`Категория ${category}`);
      }
    } catch (e) {
      this._error = e.message || String(e);
    } finally {
      this._loading = false;
    }
  }

  async _clearAll() {
    this._loading = true;
    try {
      await this.hass.callWS({ type: 'sber_mqtt_bridge/clear_all' });
      const ok = await this._refreshUntil(
        (devices, extra) => devices.length === 0 && (extra.total ?? 0) === 0,
      );
      if (!ok) this._reportUnconfirmed(t(this.hass, 'panel.action_clear_all'));
    } catch (e) {
      this._error = e.message || String(e);
    } finally {
      this._loading = false;
    }
  }

  /**
   * Total number of role→entity links across all devices.
   *
   * @param {Array} devices - Device list from ``sber_mqtt_bridge/devices``.
   * @returns {number} Link count.
   */
  _countLinks(devices) {
    return (devices || []).reduce((sum, d) => sum + Object.keys(d.linked_entities || {}).length, 0);
  }

  /* ---------- event handlers ---------- */

  _onToolbarRefresh() {
    this._fetchAll();
  }

  _onToolbarRepublish() {
    this._republish();
  }

  _onToolbarClearAll() {
    this._clearAll();
  }

  async _onToolbarAutoLink() {
    this._loading = true;
    const linksBefore = this._countLinks(this._devices);
    try {
      const result = await this.hass.callWS({ type: 'sber_mqtt_bridge/auto_link_all' });
      if (result.linked_count === 0) {
        await this._fetchAll();
        this._showToast(t(this.hass, 'panel.no_new_links'), 'info');
        return;
      }
      const ok = await this._refreshUntil((devices) => this._countLinks(devices) !== linksBefore);
      this._showToast(
        ok
          ? `Связано датчиков ${result.linked_count}, устройств ${result.devices_affected}`
          : `Мост не подтвердил новые связи (${result.linked_count}). Нажмите «Обновить».`,
        ok ? 'success' : 'info',
      );
    } catch (e) {
      this._showToast(t(this.hass, 'panel.auto_link_failed', { reason: e.message || e }), 'error');
    } finally {
      this._loading = false;
    }
  }

  async _changeExport(request, successKey, verify) {
    if (this._loading || this._error || !this.hass?.user?.is_admin) return;
    this._loading = true;
    try {
      await this.hass.callWS(request);
      await this._fetchAll();
      const ok = !this._error && verify(this._status);
      this._showToast(t(this.hass, ok ? successKey : 'export.unconfirmed'), ok ? 'success' : 'error');
    } catch (e) {
      if (e.code === 'stale_export' || e.code === 'not_exposed') {
        await this._fetchAll();
        this._showToast(t(this.hass, 'export.stale'), 'info');
      } else {
        this._showToast(t(this.hass, 'export.failed', { reason: e.message || String(e) }), 'error');
      }
    } finally {
      this._loading = false;
    }
  }

  _repairExport(issue) {
    const key = issue.kind === 'missing_link' ? 'export.unlinked' : 'export.removed';
    return this._changeExport(repairRequest(issue), key, (status) => {
      const rows = issue.kind === 'paused' ? status?.paused_entities : status?.export_issues;
      return rows && !rows.some((row) => row.entity_id === issue.entity_id &&
        row.kind === issue.kind && row.role === issue.role);
    });
  }

  _setPublication(entityId, enabled, issue) {
    const request = {
      type: 'sber_mqtt_bridge/set_publication', entity_id: entityId, enabled,
      active_count: this._status.active_count,
      ...(issue && { expected_issue: issue }),
    };
    return this._changeExport(request, enabled ? 'export.resumed' : 'export.paused',
      (status) => status?.paused_entities?.some((row) => row.entity_id === entityId) === !enabled);
  }

  async _requestAction(ids, pause = false) {
    if (this._loading || !ids.length) return;
    this._pendingAction = { ids, pause };
    await this.updateComplete;
    const prompt = this.shadowRoot.querySelector('sberstack-confirm[external]');
    if (!prompt) return;
    await prompt.updateComplete;
    if (prompt.isConnected) prompt.request();
  }

  _renderActionConfirmation() {
    if (!this._pendingAction) return '';
    const { ids, pause } = this._pendingAction;
    const active = this._status?.active_count ?? this._devices.length;
    const all = active === ids.length ? t(this.hass, 'export.all_active') + ' ' : '';
    const valid = ids.every((id) => this._devices.some((d) => d.entity_id === id));
    return html`<sberstack-confirm external
      .hass=${this.hass}
      .label=${t(this.hass, pause ? 'export.pause' : 'export.remove')}
      .target=${ids.join(', ')}
      .requestKey=${JSON.stringify([active, ids, pause, this._tab, this.page])}
      .disabled=${!valid || this._loading || !!this._error}
      .message=${pause ? publicationWarning(this.hass, active) : all + t(this.hass, 'export.remove_selected')}
      @sberstack-confirm=${() => {
        this._pendingAction = null;
        if (pause) this._setPublication(ids[0], false);
        else this._removeEntities(ids);
      }}
    ></sberstack-confirm>`;
  }

  _onSetOverride(e) {
    this._setOverride(e.detail.entityId, e.detail.category);
  }

  _onToolbarWizard() {
    const wizard = this.shadowRoot.querySelector('sberstack-gate-wizard');
    if (wizard) wizard.show();
  }

  async _onToolbarExport() {
    try {
      const result = await this.hass.callWS({
        type: 'sber_mqtt_bridge/export',
      });
      const blob = new Blob([JSON.stringify(result, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'sber_mqtt_bridge_config.json';
      a.click();
      URL.revokeObjectURL(url);
      this._showToast(t(this.hass, 'panel.exported'), 'success');
    } catch (e) {
      this._showToast(t(this.hass, 'panel.export_failed', { reason: e.message || e }), 'error');
    }
  }

  async _onToolbarImport(e) {
    const config = e.detail.config;
    this._loading = true;
    try {
      await this.hass.callWS({
        type: 'sber_mqtt_bridge/import',
        config,
      });
      const expected = config?.exposed_entities;
      let confirmed = true;
      if (Array.isArray(expected)) {
        /* ``total`` counts the enabled ids, so it matches the imported list
         * even for entities the bridge could not load. */
        confirmed = await this._refreshUntil((_devices, extra) => extra.total === expected.length);
      } else {
        await this._fetchAll();
      }
      this._showToast(
        confirmed
          ? 'Конфигурация загружена'
          : 'Конфигурация загружена. Новые устройства пока не видны. Нажмите «Обновить».',
        confirmed ? 'success' : 'info',
      );
    } catch (e) {
      this._showToast(t(this.hass, 'panel.import_failed', { reason: e.message || e }), 'error');
    } finally {
      this._loading = false;
    }
  }

  _onLinkEntity(e) {
    const dialog = this.shadowRoot.querySelector('sberstack-gate-link-dialog');
    if (dialog) dialog.show(e.detail.entityId);
  }

  async _onLinksSaved(e) {
    const { entity_id: entityId, links } = e.detail || {};
    let confirmed = true;
    if (entityId && links) {
      /* Compare the whole role→entity map: a plain count would accept the
       * stale pre-save list whenever a link is swapped rather than added. */
      confirmed = await this._refreshUntil((devices) => {
        const device = devices.find((d) => d.entity_id === entityId);
        if (!device) return false;
        const current = device.linked_entities || {};
        const roles = Object.keys(links);
        return (
          Object.keys(current).length === roles.length && roles.every((role) => current[role] === links[role])
        );
      });
    } else {
      await this._fetchAll();
    }
    this._showToast(
      confirmed
        ? t(this.hass, 'panel.links_updated')
        : 'Связи сохранены. Мост пока показывает прежние данные. Нажмите «Обновить».',
      confirmed ? 'success' : 'info',
    );
  }

  async _onSyncEntity(e) {
    try {
      await this.hass.callWS({
        type: 'sber_mqtt_bridge/publish_one_status',
        entity_id: e.detail.entityId,
      });
      this._showToast(t(this.hass, 'panel.synced', { entity: e.detail.entityId }), 'success');
    } catch (err) {
      this._showToast(t(this.hass, 'panel.sync_failed', { reason: err.message || err }), 'error');
    }
  }

  /**
   * Report the outcome of an (possibly partial) wizard batch.
   *
   * The wizard sends one ``add_ha_device`` call per selected primary, so a
   * batch can land partially.  ``detail.added_entity_ids`` lists what the
   * backend accepted and ``detail.failed`` what it rejected and why — both
   * are surfaced, and the table is polled until the accepted ones appear.
   */
  async _onWizardComplete(e) {
    const d = e.detail || {};
    const added = d.added_entity_ids || [];
    const failed = d.failed || [];
    this._loading = true;
    try {
      let confirmed = true;
      if (added.length > 0) {
        const wanted = new Set(added);
        confirmed = await this._refreshUntil(
          (devices) => devices.filter((x) => wanted.has(x.entity_id)).length === wanted.size,
          { timeout: 5000 },
        );
      } else {
        await this._fetchAll();
      }
      const linkedSuffix = d.linked_count > 0 ? `, связанных датчиков ${d.linked_count}` : '';
      if (failed.length > 0) {
        const names = failed.map((f) => `${f.entity_id} (${f.message})`).join('; ');
        this._showToast(
          added.length > 0
            ? `Добавлено ${added.length}. Не удалось добавить ${failed.length} (${names})`
            : `Не удалось добавить ${names}`,
          'error',
        );
      } else if (d.rules) {
        this._showToast(
          confirmed
            ? t(this.hass, 'rules.saved', { added: added.length, removed: d.removed })
            : t(this.hass, 'selection.unconfirmed'),
          confirmed ? 'success' : 'info',
        );
      } else if (d.bulk) {
        const key = !confirmed ? 'unconfirmed' : added.length ? 'completed' : 'already';
        this._showToast(
          t(this.hass, `selection.${key}`, { count: added.length }),
          confirmed ? 'success' : 'info',
        );
      } else if (!confirmed) {
        this._showToast(
          `Добавлено ${added.length}, но мост пока не показывает устройства. Нажмите «Обновить».`,
          'info',
        );
      } else {
        this._showToast(
          added.length > 1
            ? `Добавлено устройств ${added.length}${linkedSuffix}`
            : `Устройство добавлено${linkedSuffix}`,
          'success',
        );
      }
    } catch (err) {
      this._showToast(t(this.hass, 'panel.refresh_failed', { reason: err.message || err }), 'error');
    } finally {
      this._loading = false;
    }
  }

  _showToast(message, type) {
    const toast = this.shadowRoot.querySelector('sberstack-toast');
    if (toast) toast.show(message, type);
  }

  /* ---------- styles ---------- */

  static get styles() {
    return [
      base,
      controls,
      sectionStyles,
      exportIssueStyles,
      css`
        :host {
          display: block;
          min-width: 0;
        }
        .card {
          background: var(--card-background-color, #fff);
          border-radius: var(--ss-radius, 4px);
          box-shadow: var(--ha-card-box-shadow, 0 2px 6px rgba(0, 0, 0, 0.1));
          padding: 16px;
          margin-bottom: 16px;
        }

        .card h2 {
          margin: 0 0 12px;
          font-size: 18px;
          font-weight: 500;
        }

        .auth-banner {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 8px 12px;
        }
        .auth-banner span {
          flex: 1 1 16em;
        }
        .auth-reauth {
          background: #fff;
          color: var(--error-color, #f44336);
          border: none;
          border-radius: var(--ss-radius, 4px);
          padding: 6px 14px;
          cursor: pointer;
          font: inherit;
          font-weight: 500;
        }
        .warning-banner {
          background: rgba(255, 152, 0, 0.12);
          color: var(--warning-color, #ff9800);
          border: 1px solid var(--warning-color, #ff9800);
          padding: 8px 16px;
          border-radius: var(--ss-radius, 4px);
          margin-bottom: 12px;
          font-size: 13px;
        }
        .error-banner {
          background: var(--error-color, #f44336);
          color: #fff;
          padding: 8px 16px;
          border-radius: var(--ss-radius, 4px);
          margin-bottom: 12px;
          font-size: 13px;
        }

        @media (max-width: 768px) {
          .card {
            padding: 12px;
            border-radius: var(--ss-radius, 4px);
          }
        }
      `,
    ];
  }

  /* ---------- render ---------- */

  render() {
    const s = this._status;
    const phase = s?.phase || (s?.connected ? "ready" : "disconnected");
    const health = s?.health;
    const warn = health?.score && health.score !== "healthy";
    const tone = ["auth_failed", "disconnected"].includes(phase) || health?.score === "unhealthy"
      ? "error" : phase === "ready" && !warn ? "ok" : "warn";
    const alerts = html`
      ${this._error ? html`<sberstack-state kind="error" .message=${this._error}></sberstack-state>` : ''}
      ${this._renderAuthFailedBanner()} ${this._renderConnectionErrorBanner()} ${this._renderConflictBanner()}
      ${renderExportIssues(this.hass, s, this._loading || !!this._error,
        (issue) => this._repairExport(issue), (...args) => this._setPublication(...args), () => this._fetchAll())}
    `;
    return html`
      ${sectionHeader({
        hass: this.hass, id: "bridge", version: s?.version,
        status: s ? t(this.hass, `phase.${phase}.label`) + (warn ? " · ⚠ " + health.score : "") : "",
        hint: warn ? health.issues?.join(", ") : t(this.hass, `phase.${phase}.desc`),
        tone: s ? tone : "", refresh: this._onToolbarRefresh, busy: this._loading || !!this._reading,
      })}
      ${this.page === 'diagnostics' ? html`<div class="section-alerts">${alerts}</div>${this._renderDevtools()}` : this._renderBridge(alerts)}
      ${this._renderActionConfirmation()}
      <sberstack-toast></sberstack-toast>
    `;
  }

  _renderBridge(alerts) {
    return html`
      ${sectionTabs({
        hass: this.hass, id: "bridge",
        items: TABS.map(id => ({ id, label: t(this.hass, `tab.${id}`) })),
        current: this._tab,
        select: id => { this._tab = id; },
        content: this._tab === "devices" ? this._renderDevices(alerts) : html`
          <div class="section-alerts">${alerts}</div>
          ${this._tab === 'status' ? this._renderStatus() : this._renderSettings()}
        `,
      })}

      <sberstack-gate-wizard
        .hass=${this.hass}
        @wizard-complete=${this._onWizardComplete}
      ></sberstack-gate-wizard>

      <sberstack-gate-link-dialog
        .hass=${this.hass}
        @links-saved=${this._onLinksSaved}
        @links-error=${(e) => this._showToast(t(this.hass, 'panel.link_failed', { reason: e.detail.message }), 'error')}
      ></sberstack-gate-link-dialog>
    `;
  }

  /* ---------- tab: devices ---------- */

  _renderDevices(alerts) {
    return html`
      <sberstack-gate-device-table
        .hass=${this.hass}
        .devices=${this._devices}
        .devicesExtra=${this._devicesExtra}
        .waiting=${!this._status} .failed=${!!this._error}
        .canPause=${Array.isArray(this._status?.paused_entities)}
        @pause-entity=${(e) => this._requestAction([e.detail.entityId], true)}
        @remove-entities=${(e) => this._requestAction(e.detail.entityIds)}
        @set-override=${this._onSetOverride}
        @sync-entity=${this._onSyncEntity}
        @link-entity=${this._onLinkEntity}
      >
        <sberstack-gate-toolbar
          .hass=${this.hass}
          .totalDevices=${this._status?.configured_count ?? this._devicesExtra.total ?? this._devices.length}
          .loading=${this._loading || !this._status}
          @toolbar-republish=${this._onToolbarRepublish}
          @toolbar-wizard=${this._onToolbarWizard}
          @toolbar-export=${this._onToolbarExport}
          @toolbar-import=${this._onToolbarImport}
          @toolbar-clear-all=${this._onToolbarClearAll}
          @toolbar-auto-link=${this._onToolbarAutoLink}
          @toolbar-toast=${(e) => this._showToast(e.detail.message, e.detail.type)}
        ></sberstack-gate-toolbar>
        <div class="section-alerts" slot="alerts">${alerts}</div>
      </sberstack-gate-device-table>
    `;
  }

  /* ---------- tab: status ---------- */

  /**
   * Ask for a new MQTT password when Sber refused the current one.
   *
   * Shown on every tab: the bridge stops reconnecting after the refusal,
   * and Home Assistant's own re-authentication prompt is easy to miss.
   *
   * @returns {unknown} Lit template, or "" while the credentials are fine.
   */
  _renderAuthFailedBanner() {
    if (!needsReauth(this._status)) return '';
    return html`<div class="error-banner auth-banner" role="alert">
      <span>${t(this.hass, 'panel.auth_failed')}</span>
      <button class="auth-reauth" @click=${() => navigateTo(REAUTH_PATH)}>
        ${t(this.hass, 'panel.auth_failed_action')}
      </button>
    </div>`;
  }

  _renderConnectionErrorBanner() {
    const error = this._status?.connection_error;
    if (!error || this._status?.connected || error.kind === 'auth') return '';
    const kind = ['certificate', 'tls', 'timeout', 'network'].includes(error.kind) ? error.kind : 'network';
    return html`<div class="error-banner" role="alert">
      <span>${t(this.hass, `panel.connection_error_${kind}`)}</span>
      ${
        kind === 'certificate' || kind === 'tls'
          ? html` <button
              @click=${() => (this.page === 'diagnostics' ? navigateTo('/sberstack/bridge/tls') : (this._tab = 'settings'))}
            >
              ${t(this.hass, 'panel.connection_settings_action')}
            </button>`
          : ''
      }
    </div>`;
  }

  _renderConflictBanner() {
    const conflicts = this._status?.conflicts || [];
    if (!conflicts.length) return '';
    const integrations = conflicts.map((c) => `${c.title} (${c.domain})`).join(', ');
    const shared = conflicts.some((c) => c.same_account);
    return html`<div class="${shared ? 'error-banner' : 'warning-banner'}" role="alert">
      ${t(this.hass, shared ? 'panel.conflict_same_account' : 'panel.conflict_other_account', { integrations })}
    </div>`;
  }

  _renderStatus() {
    const s = this._status;
    const connected = s?.connected ?? false;

    return html`
      <div class="card">
        <h2>${t(this.hass, 'panel.connection')}</h2>
        <sberstack-gate-status-card
          .hass=${this.hass}
          .connected=${connected}
          .phase=${s?.phase || 'disconnected'}
        ></sberstack-gate-status-card>
      </div>

      <div class="card">
        <h2>${t(this.hass, 'panel.statistics')}</h2>
        <sberstack-gate-stats-grid .hass=${this.hass} .status=${s}></sberstack-gate-stats-grid>
      </div>
    `;
  }

  /* ---------- tab: devtools ---------- */

  _renderDevtools() {
    const current = this._diagnostic;
    const items = DIAGNOSTICS.map((id) => ({
      id,
      label: id === 'devtools' ? 'MQTT' : t(this.hass, `${id}.title`),
    }));
    return html`
      <sberstack-tabs
        .label=${t(this.hass, 'tab.devtools')}
        .items=${items}
        .current=${current}
        @sberstack-tab=${(e) => {
          if (e.target === e.currentTarget && DIAGNOSTICS.includes(e.detail.id))
            this._diagnostic = e.detail.id;
        }}
      >
        <div slot=${current}>${this._renderDiagnostic(current)}</div>
      </sberstack-tabs>
    `;
  }

  _renderDiagnostic(current) {
    switch (current) {
      case 'traces':
        return html`<sberstack-gate-traces .hass=${this.hass}></sberstack-gate-traces>`;
      case 'confirm':
        return html`<sberstack-gate-command-confirm .hass=${this.hass}></sberstack-gate-command-confirm>`;
      case 'diff':
        return html`<sberstack-gate-state-diff .hass=${this.hass}></sberstack-gate-state-diff>`;
      case 'replay':
        return html`<sberstack-gate-replay
          .hass=${this.hass}
          .bus=${this._bus}
          .entities=${this._devices}
        ></sberstack-gate-replay>`;
      case 'validation':
        return html`<sberstack-gate-validation .hass=${this.hass}></sberstack-gate-validation>`;
      case 'diagnose':
        return html`<sberstack-gate-diagnose
          .hass=${this.hass}
          .entities=${this._devices}
        ></sberstack-gate-diagnose>`;
      default:
        return html`<sberstack-gate-devtools
          .hass=${this.hass}
          .bus=${this._bus}
          @devtools-toast=${(e) => this._showToast(e.detail.message, e.detail.type)}
        ></sberstack-gate-devtools>`;
    }
  }

  /* ---------- tab: settings ---------- */

  _renderSettings() {
    return html`
      <sberstack-gate-settings
        .hass=${this.hass}
        @settings-toast=${(e) => this._showToast(e.detail.message, e.detail.type)}
      ></sberstack-gate-settings>
    `;
  }
}

define('sberstack-gate-view', GateView);

// При смене пользователя все данные, черновики и подписки принадлежат
// прежнему экземпляру. Поздний ответ не сможет попасть в другой сеанс.
class Gate extends LitElement {
  static styles = base;
  static properties = {
    hass: { attribute: false },
    narrow: { type: Boolean },
    page: { type: String },
    route: { attribute: false },
  };

  render() {
    const user = this.hass?.user;
    if (user?.is_admin !== true || !user.id) {
      this._view = null;
      return null;
    }
    const previous = this._view?.hass;
    if (previous?.user.id !== user.id || previous.connection !== this.hass.connection) {
      this._view = document.createElement('sberstack-gate-view');
    }
    Object.assign(this._view, { hass: this.hass, narrow: this.narrow, page: this.page, route: this.route });
    return this._view;
  }
}
define('sberstack-gate', Gate);
