/**
 * Sber MQTT Bridge — schema validation issues (DevTools #4).
 *
 * Subscribes to ``sber_mqtt_bridge/subscribe_validation_issues`` and
 * surfaces everything the validator finds in every outbound publish:
 *
 *   - Missing obligatory feature (error)   → Sber silently drops the device.
 *   - Type mismatch (error)                → Sber rejects the value.
 *   - Unknown feature for category (warn)  → Future-proof nudge.
 *   - Not in declared features (info)      → Value never reaches Sber.
 *
 * Two-tab layout:
 *
 *   "By entity" — latest status per entity (clean vs issues).  Best
 *                 for "which devices are broken right now".
 *   "Timeline"  — chronological feed (newest first).  Best for "what
 *                 happened during this debug session".
 */

const _q = new URL(import.meta.url).search;
const { LitElement, html, css, base, controls, define } = await import(`../../ui.js${_q}`);
const { t } = await import(`../localize.js${_q}`);
const { ensureFeatureLabels, featureLabel } = await import(`../feature-labels.js${_q}`);

/** Hard cap on the live issue timeline (live batches are unbounded —
 * the backend ring buffer only trims the initial snapshot). */
const MAX_ISSUES = 500;

class SberValidation extends LitElement {
  static get properties() {
    return {
      hass: { type: Object },
      _byEntity: { type: Object },
      _recent: { type: Array },
      _tab: { type: String },
      _error: { type: String },
    };
  }

  constructor() {
    super();
    this._byEntity = {};
    this._recent = [];
    this._tab = 'by_entity';
    this._error = '';
    this._unsub = null;
    this._subscribing = false;
  }

  connectedCallback() {
    super.connectedCallback();
    ensureFeatureLabels(this.hass, this);
    /* Re-subscribe on re-attach (HA navigation reuses the instance). */
    if (this.hass) this._subscribe();
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this._unsubscribe();
  }

  updated(changedProps) {
    if (changedProps.has('hass') && this.hass) this._subscribe();
  }

  async _subscribe() {
    if (this._unsub || this._subscribing) return;
    this._subscribing = true;
    try {
      const unsub = await this.hass.connection.subscribeMessage(
        (event) => {
          if (event.snapshot) {
            this._byEntity = event.snapshot.by_entity || {};
            this._recent = (event.snapshot.recent || []).slice(-MAX_ISSUES);
          } else if (event.issues) {
            // Live batch — append to timeline and re-group by entity.
            const updated = { ...this._byEntity };
            for (const issue of event.issues) {
              updated[issue.entity_id] = (updated[issue.entity_id] || []).filter(
                // Per-entity view holds only the latest batch for the entity —
                // same contract as the server.
                () => false,
              );
            }
            for (const issue of event.issues) {
              (updated[issue.entity_id] ||= []).push(issue);
            }
            this._byEntity = updated;
            const appended = [...this._recent, ...event.issues];
            this._recent = appended.length > MAX_ISSUES ? appended.slice(-MAX_ISSUES) : appended;
          }
        },
        { type: 'sber_mqtt_bridge/subscribe_validation_issues' },
      );
      if (!this.isConnected) {
        /* Detached mid-round-trip — drop instead of leaking. */
        unsub();
        return;
      }
      this._unsub = unsub;
    } catch (e) {
      this._error = e.message || String(e);
    } finally {
      this._subscribing = false;
    }
  }

  _unsubscribe() {
    if (this._unsub) {
      this._unsub();
      this._unsub = null;
    }
  }

  async _clear() {
    try {
      await this.hass.callWS({ type: 'sber_mqtt_bridge/clear_validation_issues' });
      this._byEntity = {};
      this._recent = [];
      this._error = '';
    } catch (e) {
      this._error = e.message || String(e);
    }
  }

  _formatTime(ts) {
    const d = new Date(ts * 1000);
    return d.toLocaleTimeString('ru-RU', { hour12: false });
  }

  _counts() {
    let errors = 0;
    let warnings = 0;
    let infos = 0;
    for (const list of Object.values(this._byEntity)) {
      for (const i of list) {
        if (i.severity === 'error') errors++;
        else if (i.severity === 'warning') warnings++;
        else infos++;
      }
    }
    return { errors, warnings, infos };
  }

  /**
   * Feature cell of one issue row: identifier plus documented name.
   *
   * A remark reads "light_colour_temp is out of range" and the reader
   * has to know which knob that is before they can act on it.  Sber's
   * own reference names it, so the name is shown — see
   * ../feature-labels.js for which of the two leads in which language.
   *
   * @param {{key?: string}} issue - One issue from the backend.
   * @returns {unknown} Lit template for the cell.
   */
  _featureCell(issue) {
    if (!issue.key) return '\u2014';
    const label = featureLabel(this.hass, issue.key);
    return html`<span title="${label.hint}">${label.text}</span>`;
  }

  render() {
    const { errors, warnings, infos } = this._counts();
    return html`
      <div class="section">
        <div class="section-header">
          <h2>${t(this.hass, 'validation.title')}</h2>
          <div class="btn-group">
            <button class="btn-danger" ?disabled=${this._recent.length === 0} @click=${this._clear}>
              ${t(this.hass, 'validation.clear')}
            </button>
          </div>
        </div>
        <div class="summary">
          <span class="chip chip-error">Ошибок ${errors}</span>
          <span class="chip chip-warning">Предупреждений ${warnings}</span>
          <span class="chip chip-info">Сообщений ${infos}</span>
          <span class="hint">Мост проверяет исходящие сообщения по спецификации Сбера.</span>
        </div>
        ${this._error ? html`<sberstack-state kind="error" .message=${this._error}></sberstack-state>` : ''}
        <sberstack-tabs
          .label=${t(this.hass, 'validation.views')}
          .items=${[
            { id: 'by_entity', label: 'По сущностям' },
            { id: 'timeline', label: 'Хронология' },
          ]}
          .current=${this._tab}
          @sberstack-tab=${(e) => {
            if (e.target === e.currentTarget) this._tab = e.detail.id;
          }}
        >
          <div slot=${this._tab}>
            ${this._tab === 'by_entity' ? this._renderByEntity() : this._renderTimeline()}
          </div>
        </sberstack-tabs>
      </div>
    `;
  }

  _renderByEntity() {
    const entities = Object.keys(this._byEntity).sort();
    if (entities.length === 0) {
      return html`<sberstack-state
        kind="empty"
        .message=${t(this.hass, 'validation.none_yet')}
      ></sberstack-state>`;
    }
    return html`
      <div class="table-scroll">
        <table class="issue-table">
          <thead>
            <tr>
              <th class="col-entity">${t(this.hass, 'validation.col_entity')}</th>
              <th class="col-sev"></th>
              <th class="col-type">${t(this.hass, 'validation.col_issue')}</th>
              <th class="col-key">${t(this.hass, 'validation.col_feature')}</th>
              <th class="col-desc">${t(this.hass, 'validation.col_desc')}</th>
            </tr>
          </thead>
          <tbody>
            ${entities.flatMap((eid) => {
              const issues = this._byEntity[eid] || [];
              if (issues.length === 0) {
                return [
                  html`
                    <tr class="clean">
                      <td class="entity">${eid}</td>
                      <td class="sev"><span class="badge badge-clean">без ошибок</span></td>
                      <td colspan="3">${t(this.hass, 'validation.no_issues')}</td>
                    </tr>
                  `,
                ];
              }
              return issues.map(
                (i, idx) => html`
                  <tr class="sev-${i.severity}">
                    <td class="entity">${idx === 0 ? eid : ''}</td>
                    <td class="sev"><span class="badge badge-${i.severity}">${i.severity}</span></td>
                    <td class="type">${i.type}</td>
                    <td class="key">${this._featureCell(i)}</td>
                    <td class="desc">${this._describe(i)}</td>
                  </tr>
                `,
              );
            })}
          </tbody>
        </table>
      </div>
    `;
  }

  /**
   * Localized sentence for one validation issue.
   *
   * The backend sends both halves: `description`, the English sentence it
   * renders itself for logs and diagnostics, and the
   * `message_key` / `message_args` pair this panel translates.  The pair
   * is what a user reads, so a Russian install shows Russian here just
   * like the rest of the panel; `description` is only the safety net for
   * an issue produced by an older backend that has no key, or a key this
   * build of the panel has never heard of.
   *
   * @param {{description?: string, message_key?: string,
   *          message_args?: object}} issue - One issue from the backend.
   * @returns {string} Text to show in the description column.
   */
  _describe(issue) {
    if (!issue.message_key) return issue.description || '';
    const key = `validation_issue.${issue.message_key}`;
    const text = t(this.hass, key, issue.message_args || {});
    return text === key ? issue.description || key : text;
  }

  _renderTimeline() {
    const rows = [...this._recent].reverse();
    if (rows.length === 0) {
      return html`<sberstack-state
        kind="empty"
        .message=${t(this.hass, 'validation.no_issues_yet')}
      ></sberstack-state>`;
    }
    return html`
      <div class="table-scroll">
        <table class="issue-table">
          <thead>
            <tr>
              <th class="col-time">${t(this.hass, 'validation.col_time')}</th>
              <th class="col-entity">${t(this.hass, 'validation.col_entity')}</th>
              <th class="col-sev"></th>
              <th class="col-type">${t(this.hass, 'validation.col_issue')}</th>
              <th class="col-key">${t(this.hass, 'validation.col_feature')}</th>
              <th class="col-desc">${t(this.hass, 'validation.col_desc')}</th>
            </tr>
          </thead>
          <tbody>
            ${rows.map(
              (i) => html`
                <tr class="sev-${i.severity}">
                  <td class="t">${this._formatTime(i.ts)}</td>
                  <td class="entity">${i.entity_id}</td>
                  <td class="sev"><span class="badge badge-${i.severity}">${i.severity}</span></td>
                  <td class="type">${i.type}</td>
                  <td class="key">${this._featureCell(i)}</td>
                  <td class="desc">${this._describe(i)}</td>
                </tr>
              `,
            )}
          </tbody>
        </table>
      </div>
    `;
  }

  static get styles() {
    return [
      base,
      controls,
      css`
        button:focus-visible,
        input:focus-visible,
        select:focus-visible,
        textarea:focus-visible {
          outline: 2px solid var(--primary-color, #03a9f4);
          outline-offset: 2px;
        }
        .section {
          background: var(--card-background-color);
          border-radius: var(--ss-radius, 4px);
          padding: 16px;
          margin-bottom: 16px;
        }
        .section-header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin-bottom: 10px;
        }
        h2 {
          margin: 0;
          font-size: 1.1em;
          color: var(--primary-text-color);
        }
        .summary {
          display: flex;
          gap: 8px;
          align-items: center;
          margin-bottom: 12px;
          flex-wrap: wrap;
        }
        .chip {
          padding: 2px 10px;
          border-radius: var(--ss-radius-sm, 3px);
          font-size: 0.8em;
          font-weight: 600;
        }
        .chip-error {
          background: rgba(244, 67, 54, 0.15);
          color: var(--error-color, #f44336);
        }
        .chip-warning {
          background: rgba(255, 152, 0, 0.15);
          color: var(--warning-color, #ff9800);
        }
        .chip-info {
          background: rgba(3, 169, 244, 0.15);
          color: var(--primary-color, #03a9f4);
        }
        .hint {
          color: var(--secondary-text-color);
          font-size: 0.85em;
          margin-left: 8px;
        }
        .btn-danger {
          background: var(--error-color, #f44336);
          color: white;
          border: none;
          border-radius: var(--ss-radius-sm, 3px);
          padding: 6px 12px;
          cursor: pointer;
        }
        .btn-danger:disabled {
          opacity: 0.5;
          cursor: not-allowed;
        }
        .error-text {
          color: var(--error-color, #f44336);
          margin-bottom: 8px;
          font-size: 0.9em;
        }
        .empty {
          color: var(--secondary-text-color);
          font-style: italic;
          padding: 16px;
          text-align: center;
        }
        .table-scroll {
          overflow-x: auto;
        }
        .issue-table {
          width: 100%;
          border-collapse: collapse;
          font-size: 0.85em;
        }
        .issue-table th {
          text-align: left;
          padding: 6px 8px;
          border-bottom: 1px solid var(--divider-color);
          color: var(--secondary-text-color);
          font-weight: 500;
        }
        .issue-table td {
          padding: 4px 8px;
          vertical-align: top;
          overflow-wrap: anywhere;
          min-width: 6em;
        }
        .t {
          font-family: monospace;
          color: var(--secondary-text-color);
          width: 80px;
        }
        .entity {
          font-family: monospace;
          font-weight: 500;
          color: var(--primary-text-color);
        }
        .type {
          font-family: monospace;
          color: var(--secondary-text-color);
        }
        .key {
          font-family: monospace;
          color: var(--primary-text-color);
        }
        .desc {
          color: var(--primary-text-color);
        }
        .clean .entity,
        .clean td {
          color: var(--secondary-text-color);
        }
        .badge {
          display: inline-block;
          padding: 1px 8px;
          border-radius: var(--ss-radius-sm, 3px);
          font-size: 0.7em;
          font-weight: 600;
          text-transform: uppercase;
        }
        .badge-error {
          background: rgba(244, 67, 54, 0.15);
          color: var(--error-color, #f44336);
        }
        .badge-warning {
          background: rgba(255, 152, 0, 0.15);
          color: var(--warning-color, #ff9800);
        }
        .badge-info {
          background: rgba(3, 169, 244, 0.15);
          color: var(--primary-color, #03a9f4);
        }
        .badge-clean {
          background: rgba(76, 175, 80, 0.15);
          color: var(--success-color, #4caf50);
        }
        .sev-error .desc {
          color: var(--error-color, #f44336);
        }
        .sev-warning .desc {
          color: var(--warning-color, #ff9800);
        }
      `,
    ];
  }
}

define('sberstack-gate-validation', SberValidation);
