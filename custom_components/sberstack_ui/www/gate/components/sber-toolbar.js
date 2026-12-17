/**
 * Sber MQTT Bridge — Toolbar component.
 *
 * Action bar with Refresh, Re-publish, Add Devices, Bulk Actions
 * and a live connection status indicator.
 */

const _q = new URL(import.meta.url).search;
const { LitElement, html, css, base, controls, define, icon } = await import(`../../ui.js${_q}`);
const { t } = await import(`../localize.js${_q}`);
const { buttonStyles } = await import(`../shared-styles.js${_q}`);

class SberToolbar extends LitElement {
  static get properties() {
    return {
      /** Home Assistant object — carries `localize` for the panel strings. */
      hass: { type: Object },
      connected: { type: Boolean },
      phase: { type: String },
      totalDevices: { type: Number },
      acknowledgedCount: { type: Number },
      /** Devices the cloud is known to hold — survives restarts. */
      cloudKnownCount: { type: Number },
      loading: { type: Boolean },
      healthScore: { type: String },
      healthIssues: { type: Array },
      _bulkOpen: { type: Boolean },
    };
  }

  constructor() {
    super();
    this.connected = false;
    this.phase = 'disconnected';
    this.totalDevices = 0;
    this.acknowledgedCount = 0;
    this.cloudKnownCount = 0;
    this.loading = false;
    this.healthScore = 'healthy';
    this.healthIssues = [];
    this._bulkOpen = false;
  }

  static get styles() {
    return [
      base,
      controls,
      buttonStyles,
      css`
        button:focus-visible,
        input:focus-visible,
        select:focus-visible,
        textarea:focus-visible {
          outline: 2px solid var(--primary-color, #03a9f4);
          outline-offset: 2px;
        }
        :host {
          display: flex;
          align-items: center;
          gap: 8px;
          flex-wrap: wrap;
        }
        .spacer {
          flex: 1;
        }
        .status {
          display: flex;
          align-items: center;
          gap: 6px;
          font-size: 13px;
          font-weight: 500;
          color: var(--secondary-text-color);
        }
        .dot {
          width: 10px;
          height: 10px;
          border-radius: var(--ss-radius-sm, 3px);
          display: inline-block;
        }
        .dot-green {
          background: var(--success-color, #4caf50);
        }
        .dot-red {
          background: var(--error-color, #f44336);
        }
        .dot-yellow {
          background: #ff9800;
          animation: pulse 1.5s ease-in-out infinite;
        }
        .dot-orange {
          background: #ff5722;
          animation: pulse 2s ease-in-out infinite;
        }
        @keyframes pulse {
          0%,
          100% {
            opacity: 1;
          }
          50% {
            opacity: 0.4;
          }
        }
        .counter {
          font-size: 13px;
          color: var(--secondary-text-color);
        }
        .dropdown {
          position: relative;
          display: inline-block;
        }
        .dropdown-menu {
          position: absolute;
          top: 100%;
          left: 0;
          margin-top: 4px;
          background: var(--card-background-color, #fff);
          border-radius: var(--ss-radius, 4px);
          box-shadow: 0 4px 16px rgba(0, 0, 0, 0.15);
          z-index: 100;
          width: min(230px, calc(100vw - 48px));
          overflow: hidden;
        }
        @media (max-width: 480px) {
          :host {
            display: grid;
            grid-template-columns: 1.53fr 1.22fr 0.85fr;
          }
          .dropdown .btn {
            width: 100%;
          }
          .btn .symbol,
          .spacer {
            display: none;
          }
          .counter {
            grid-column: span 2;
            min-width: 0;
            text-align: left;
            font-size: 12px;
            overflow-wrap: anywhere;
          }
          .health-badge {
            grid-column: 1 / -1;
          }
          .dropdown-menu {
            left: auto;
            right: 0;
            width: min(148px, calc(100vw - 48px));
          }
        }
        .dropdown-item {
          display: block;
          width: 100%;
          padding: 10px 16px;
          border: none;
          background: none;
          text-align: left;
          font-size: 13px;
          cursor: pointer;
          color: var(--primary-text-color);
          transition: background 0.1s;
        }
        .dropdown-item:hover {
          background: var(--secondary-background-color, #f5f5f5);
        }
        .dropdown-item.danger {
          color: var(--error-color, #f44336);
        }
        .divider {
          width: 1px;
          align-self: stretch;
          background: var(--divider-color, #e0e0e0);
          margin: 4px 4px;
        }

        .health-badge {
          font-size: 11px;
          font-weight: 600;
          padding: 2px 8px;
          border-radius: var(--ss-radius-sm, 3px);
          text-transform: uppercase;
        }
        .health-yellow {
          background: #fff3cd;
          color: #856404;
        }
        .health-red {
          background: #f8d7da;
          color: #721c24;
        }

        /* ── Mobile ── */
        @media (max-width: 768px) {
          :host {
            gap: 6px;
          }
          .btn {
            padding: 6px 4px;
            font-size: 12px;
            gap: 4px;
          }
          .divider {
            display: none;
          }
          /* Force counter + status to new line */
          .spacer {
            flex-basis: 100%;
            height: 0;
          }
          .counter,
          .status {
            font-size: 12px;
          }
        }
      `,
    ];
  }

  _dispatch(eventName) {
    this.dispatchEvent(new CustomEvent(eventName, { bubbles: true, composed: true }));
  }

  _toggleBulk() {
    this._bulkOpen = !this._bulkOpen;
  }

  _closeBulk() {
    this._bulkOpen = false;
  }

  _onAutoLink() {
    this._closeBulk();
    this._dispatch('toolbar-auto-link');
  }

  /**
   * Surface a message through the panel's toast instead of ``alert()``.
   *
   * @param {string} message - Text to show.
   * @param {string} type - Toast kind ("error", "success", "info").
   */
  _toast(message, type) {
    this.dispatchEvent(
      new CustomEvent('toolbar-toast', {
        detail: { message, type },
        bubbles: true,
        composed: true,
      }),
    );
  }

  _triggerImport() {
    this.shadowRoot.querySelector('input[type=file]')?.click();
  }

  _onImportFile(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const config = JSON.parse(reader.result);
        this.dispatchEvent(
          new CustomEvent('toolbar-import', {
            detail: { config },
            bubbles: true,
            composed: true,
          }),
        );
      } catch {
        this._toast(t(this.hass, 'toolbar.import_invalid_json'), 'error');
      }
    };
    reader.readAsText(file);
    /* Reset so the same file can be re-imported */
    e.target.value = '';
  }

  render() {
    return html`
      <!-- Primary action -->
      <button class="btn btn-success" @click=${() => this._dispatch('toolbar-wizard')}>
        <span class="symbol" aria-hidden="true">${icon('plus')}</span> ${t(this.hass, 'toolbar.add_device')}
      </button>

      <div class="dropdown">
        <button class="btn btn-secondary" @click=${this._toggleBulk}>
          <span class="symbol" aria-hidden="true">${icon('tools')}</span
          >${t(this.hass, 'toolbar.maintenance')} ▾
        </button>
        ${
          this._bulkOpen
            ? html`
                <div class="dropdown-menu">
                  <button class="dropdown-item" @click=${this._onAutoLink}>
                    ${t(this.hass, 'toolbar.auto_link')}
                  </button>
                  <sberstack-confirm
                    .hass=${this.hass}
                    .label=${t(this.hass, 'toolbar.clear_all')}
                    .target=${`MQTT-SberGate → Сбер · ${this.totalDevices}`}
                    .message=${t(this.hass, 'toolbar.clear_all_warning')}
                    .disabled=${this.loading}
                    @sberstack-confirm=${() => {
                      this._closeBulk();
                      this._dispatch('toolbar-clear-all');
                    }}
                  ></sberstack-confirm>
                </div>
              `
            : ''
        }
      </div>

      <div class="divider"></div>

      <button class="btn btn-secondary" @click=${() => this._dispatch('toolbar-refresh')}>
        <span class="symbol" aria-hidden="true">${icon('refresh')}</span> ${t(this.hass, 'toolbar.refresh')}
      </button>

      <!-- Sync -->
      <button
        class="btn primary btn-primary"
        ?disabled=${this.loading}
        @click=${() => this._dispatch('toolbar-republish')}
      >
        ${this.loading ? t(this.hass, 'toolbar.publishing') : html`<span class="symbol" aria-hidden="true">${icon('upload')}</span> ${t(this.hass, 'toolbar.republish')}`}
      </button>

      <div class="divider"></div>

      <!-- Import / Export -->
      <button class="btn btn-secondary" @click=${() => this._dispatch('toolbar-export')}>
        <span class="symbol" aria-hidden="true">${icon('download')}</span> ${t(this.hass, 'toolbar.export')}
      </button>
      <button class="btn btn-secondary" @click=${this._triggerImport}>
        <span class="symbol" aria-hidden="true">${icon('upload')}</span> ${t(this.hass, 'toolbar.import')}
      </button>
      <input
        type="file"
        accept=".json"
        aria-hidden="true"
        tabindex="-1"
        style="display:none"
        @change=${this._onImportFile}
      />

      <span class="spacer"></span>

      <span class="counter">
        ${t(this.hass, 'toolbar.device_counter', { total: this.totalDevices, known: this.cloudKnownCount })}
      </span>

      <span
        class="status"
        title=${this.phase === 'auth_failed' ? t(this.hass, 'phase.auth_failed.desc') : ''}
      >
        <span class="dot ${this._phaseDot}"></span>
        ${this._phaseLabel}
      </span>

      ${
        this.healthScore !== 'healthy'
          ? html`
              <span
                class="health-badge ${this.healthScore === 'unhealthy' ? 'health-red' : 'health-yellow'}"
                title="${(this.healthIssues || []).join(', ')}"
              >
                ${this.healthScore === 'unhealthy' ? '\u26A0\uFE0F' : '\u26A0'} ${this.healthScore}
              </span>
            `
          : ''
      }
    `;
  }

  get _phaseDot() {
    const m = {
      ready: 'dot-green',
      starting: 'dot-yellow',
      connecting: 'dot-yellow',
      awaiting_ack: 'dot-orange',
      auth_failed: 'dot-red',
      disconnected: 'dot-red',
    };
    return m[this.phase] || 'dot-red';
  }

  get _phaseLabel() {
    // Same vocabulary as the status card — one state, one name.
    const known = ['ready', 'starting', 'connecting', 'awaiting_ack', 'auth_failed', 'disconnected'];
    const phase = known.includes(this.phase) ? this.phase : 'disconnected';
    return t(this.hass, `phase.${phase}.label`);
  }

  connectedCallback() {
    super.connectedCallback();
    this._outsideClickHandler = (e) => {
      if (this._bulkOpen && !e.composedPath().includes(this.shadowRoot.querySelector('.dropdown'))) {
        this._bulkOpen = false;
        this.requestUpdate();
      }
    };
    document.addEventListener('click', this._outsideClickHandler);
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    if (this._outsideClickHandler) {
      document.removeEventListener('click', this._outsideClickHandler);
      this._outsideClickHandler = null;
    }
  }
}

define('sberstack-gate-toolbar', SberToolbar);
