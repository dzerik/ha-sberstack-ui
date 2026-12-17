/**
 * Sber MQTT Bridge — Settings component for bridge operational parameters.
 *
 * Grouped into three sections: Connection, Performance, Debug.
 * Changes are saved to config_entry.options and applied to the running bridge.
 */

const _q = new URL(import.meta.url).search;
const { LitElement, html, css, base, controls, define } = await import(`../../ui.js${_q}`);
const { t } = await import(`../localize.js${_q}`);

/** Setting definitions with metadata for rendering. */
const SETTING_DEFS = [
  {
    group: 'connection',
    note: 'connection',
    fields: [
      { key: 'reconnect_interval_min', min: 1, max: 60, step: 1, type: 'number' },
      { key: 'reconnect_interval_max', min: 30, max: 3600, step: 10, type: 'number' },
      { key: 'sber_verify_ssl', type: 'toggle' },
    ],
  },
  {
    group: 'performance',
    note: 'performance',
    fields: [
      { key: 'debounce_delay', min: 0.05, max: 5.0, step: 0.05, type: 'number' },
      { key: 'max_mqtt_payload_size', min: 100000, max: 10000000, step: 100000, type: 'number' },
    ],
  },
  {
    group: 'device_sync',
    note: 'device_sync',
    fields: [
      { key: 'config_settle_delay', min: 0, max: 300, step: 1, type: 'number' },
      { key: 'config_max_wait', min: 1, max: 900, step: 10, type: 'number' },
    ],
  },
  {
    group: 'commands',
    note: 'commands',
    fields: [
      { key: 'confirm_delay', min: 0, max: 60, step: 0.5, type: 'number' },
      { key: 'ack_audit_delay', min: 1, max: 3600, step: 10, type: 'number' },
    ],
  },
  {
    group: 'debug',
    note: 'debug',
    fields: [{ key: 'message_log_size', min: 10, max: 500, step: 10, type: 'number' }],
  },
  {
    group: 'loop_detection',
    note: 'loop_detection',
    fields: [{ key: 'ha_serial_number_enabled', type: 'toggle' }],
  },
  {
    group: 'diagnostics',
    note: 'diagnostics',
    fields: [{ key: 'silent_rejection_alerts', type: 'toggle' }],
  },
];

class SberSettings extends LitElement {
  static get properties() {
    return {
      hass: { type: Object },
      _settings: { type: Object },
      _defaults: { type: Object },
      _limits: { type: Object },
      _hub: { type: Object },
      _certificate: { type: Object },
      _certificateLoading: { type: Boolean },
      _loading: { type: Boolean },
      _saving: { type: Boolean },
      _dirty: { type: Boolean },
      _hassReady: { type: Boolean },
    };
  }

  constructor() {
    super();
    this._settings = {};
    this._defaults = {};
    this._hub = null;
    this._certificate = null;
    this._certificateLoading = false;
    this._loading = false;
    this._saving = false;
    this._dirty = false;
    this._hassReady = false;
  }

  updated(changed) {
    if (changed.has('hass') && this.hass && !this._hassReady) {
      this._hassReady = true;
      this._loadSettings();
    }
  }

  async _loadSettings() {
    this._loading = true;
    try {
      const [settingsRes, statusRes] = await Promise.all([
        this.hass.callWS({ type: 'sber_mqtt_bridge/get_settings' }),
        this.hass.callWS({ type: 'sber_mqtt_bridge/status' }),
      ]);
      this._settings = { ...settingsRes.settings };
      this._defaults = settingsRes.defaults;
      /* Bounds the backend enforces — the form must not invent its own. */
      this._limits = settingsRes.limits || {};
      this._hub = statusRes.hub || null;
      this._dirty = false;
    } catch (e) {
      this._toast(t(this.hass, 'settings.load_failed', { reason: e.message || e }), 'error');
    } finally {
      this._loading = false;
    }
  }

  async _inspectCertificate() {
    this._certificateLoading = true;
    try {
      const result = await this.hass.callWS({ type: 'sber_mqtt_bridge/inspect_certificate' });
      this._certificate = result.certificate;
    } catch (e) {
      this._toast(t(this.hass, 'settings.certificate_failed', { reason: e.message || e }), 'error');
    } finally {
      this._certificateLoading = false;
    }
  }

  async _downloadCertificate() {
    this._certificateLoading = true;
    try {
      const result = await this.hass.callWS({ type: 'sber_mqtt_bridge/download_certificate' });
      const certificate = result.certificate;
      const blob = new Blob([certificate.pem], { type: 'application/x-pem-file' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'sber-mqtt-server.pem';
      link.click();
      URL.revokeObjectURL(url);
      this._certificate = certificate;
    } catch (e) {
      this._toast(t(this.hass, 'settings.certificate_failed', { reason: e.message || e }), 'error');
    } finally {
      this._certificateLoading = false;
    }
  }

  async _trustCertificate() {
    if (!this._certificate?.fingerprint) return;
    this._certificateLoading = true;
    try {
      await this.hass.callWS({
        type: 'sber_mqtt_bridge/trust_certificate',
        fingerprint: this._certificate.fingerprint,
      });
      this._settings = { ...this._settings, sber_verify_ssl: true };
      await this._inspectCertificate();
      this._toast(t(this.hass, 'settings.certificate_trusted'), 'success');
    } catch (e) {
      this._toast(t(this.hass, 'settings.certificate_failed', { reason: e.message || e }), 'error');
    } finally {
      this._certificateLoading = false;
    }
  }

  async _removeTrustedCertificate() {
    this._certificateLoading = true;
    try {
      await this.hass.callWS({ type: 'sber_mqtt_bridge/remove_trusted_certificate' });
      this._settings = { ...this._settings, sber_verify_ssl: true };
      await this._inspectCertificate();
      this._toast(t(this.hass, 'settings.certificate_removed'), 'success');
    } catch (e) {
      this._toast(t(this.hass, 'settings.certificate_failed', { reason: e.message || e }), 'error');
    } finally {
      this._certificateLoading = false;
    }
  }

  async _saveSettings() {
    this._saving = true;
    try {
      await this.hass.callWS({
        type: 'sber_mqtt_bridge/update_settings',
        settings: this._settings,
      });
      this._dirty = false;
      this._toast(t(this.hass, 'settings.saved'), 'success');
    } catch (e) {
      this._toast(t(this.hass, 'settings.save_failed', { reason: e.message || e }), 'error');
    } finally {
      this._saving = false;
    }
  }

  _resetDefaults() {
    this._settings = { ...this._defaults };
    this._dirty = true;
  }

  _onInput(key, value) {
    this._settings = { ...this._settings, [key]: value };
    this._dirty = true;
  }

  _toast(message, type = 'info') {
    this.dispatchEvent(
      new CustomEvent('settings-toast', { detail: { message, type }, bubbles: true, composed: true }),
    );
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
        :host {
          display: block;
        }
        .card {
          background: var(--ha-card-background, var(--card-background-color, #fff));
          border-radius: var(--ss-radius, 4px);
          padding: 20px 24px;
          margin-bottom: 16px;
          box-shadow: var(--ha-card-box-shadow, 0 2px 6px rgba(0, 0, 0, 0.1));
        }
        .card h3 {
          margin: 0 0 4px 0;
          font-size: 16px;
          font-weight: 500;
          color: var(--primary-text-color);
        }
        .note {
          font-size: 12px;
          color: var(--secondary-text-color);
          margin-bottom: 16px;
          font-style: italic;
        }
        .field {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 8px 0;
          border-bottom: 1px solid var(--divider-color, #e0e0e0);
        }
        .field:last-child {
          border-bottom: none;
        }
        .field label {
          font-size: 14px;
          color: var(--primary-text-color);
          flex: 1;
        }
        .field input[type='number'] {
          width: 120px;
          padding: 6px 10px;
          border: 1px solid var(--divider-color, #ccc);
          border-radius: var(--ss-radius, 4px);
          font-size: 14px;
          background: var(--card-background-color, #fff);
          color: var(--primary-text-color);
          text-align: right;
        }
        .field input[type='number']:focus {
          outline: none;
          border-color: var(--primary-color, #03a9f4);
        }
        .toggle {
          position: relative;
          width: 44px;
          min-width: 44px;
          max-width: 44px;
          height: 24px;
          flex: 0 0 44px;
        }
        .toggle input {
          opacity: 0;
          width: 0;
          height: 0;
        }
        .toggle .slider {
          position: absolute;
          cursor: pointer;
          top: 0;
          left: 0;
          right: 0;
          bottom: 0;
          background: var(--divider-color, #ccc);
          border-radius: var(--ss-radius, 4px);
          transition: 0.2s;
        }
        .toggle .slider::before {
          content: '';
          position: absolute;
          height: 18px;
          width: 18px;
          left: 3px;
          bottom: 3px;
          background: white;
          border-radius: var(--ss-radius, 4px);
          transition: 0.2s;
        }
        .toggle input:checked + .slider {
          background: var(--primary-color, #03a9f4);
        }
        .toggle input:checked + .slider::before {
          transform: translateX(20px);
        }
        .actions {
          display: flex;
          gap: 12px;
          margin-top: 20px;
          justify-content: flex-end;
        }
        button {
          padding: 8px 20px;
          border: none;
          border-radius: var(--ss-radius-sm, 3px);
          font-size: 14px;
          cursor: pointer;
          font-weight: 500;
          transition: opacity 0.15s;
        }
        button:disabled {
          opacity: 0.5;
          cursor: not-allowed;
        }
        .btn-primary {
          background: var(--primary-color, #03a9f4);
          color: #fff;
        }
        .btn-secondary {
          background: var(--secondary-background-color, #f5f5f5);
          color: var(--primary-text-color);
        }
        .ro-value {
          font-size: 14px;
          color: var(--secondary-text-color);
          font-weight: 500;
          text-align: right;
          white-space: nowrap;
        }
        .loading {
          text-align: center;
          padding: 40px;
          color: var(--secondary-text-color);
        }
      `,
    ];
  }

  render() {
    if (this._loading) {
      return html`<sberstack-state
        kind="busy"
        .message=${t(this.hass, 'settings.loading')}
      ></sberstack-state>`;
    }

    return html`
      ${
        this._hub
          ? html`
              <div class="card">
                <h3>${t(this.hass, 'settings.hub_title')}</h3>
                <div class="note">
                  Родительское устройство в Сбере. Параметры из конфигурации HA доступны для чтения.
                </div>
                <div class="field">
                  <label>${t(this.hass, 'settings.hub_name')}</label>
                  <span class="ro-value">${this._hub.name}</span>
                </div>
                <div class="field">
                  <label>${t(this.hass, 'settings.hub_home')}</label>
                  <span class="ro-value">${this._hub.home || '—'}</span>
                </div>
                <div class="field">
                  <label>${t(this.hass, 'settings.hub_room')}</label>
                  <span class="ro-value">${this._hub.room || '—'}</span>
                </div>
                <div class="field">
                  <label>${t(this.hass, 'settings.hub_version')}</label>
                  <span class="ro-value">${this._hub.version}</span>
                </div>
                <div class="field">
                  <label>${t(this.hass, 'settings.hub_online')}</label>
                  <span
                    class="ro-value"
                    style="color: ${this._hub.is_online ? 'var(--success-color, #4caf50)' : 'var(--error-color, #f44336)'}"
                  >
                    ${this._hub.is_online ? 'Да' : 'Нет'}
                  </span>
                </div>
                <div class="field">
                  <label>${t(this.hass, 'settings.hub_children')}</label>
                  <span class="ro-value">${this._hub.children_count}</span>
                </div>
                <div class="field">
                  <label>${t(this.hass, 'settings.hub_auto_parent')}</label>
                  <label class="toggle">
                    <input
                      type="checkbox"
                      aria-label="${t(this.hass, 'settings.hub_auto_parent')}"
                      .checked=${!!this._settings.hub_auto_parent_id}
                      @change=${(e) => this._onInput('hub_auto_parent_id', e.target.checked)}
                    />
                    <span class="slider"></span>
                  </label>
                </div>
              </div>
            `
          : ''
      }
      ${SETTING_DEFS.map(
        (group) => html`
          <div class="card">
            <h3>${t(this.hass, `settings.group.${group.group}`)}</h3>
            <div class="note">${t(this.hass, `settings.note.${group.note}`)}</div>
            ${group.fields.map((f) => this._renderField(f))}
          </div>
        `,
      )}

      <div class="card">
        <h3>${t(this.hass, 'settings.certificate_title')}</h3>
        <div class="note">${t(this.hass, 'settings.certificate_note')}</div>
        ${
          this._certificate
            ? html`
                <div class="field">
                  <label>${t(this.hass, 'settings.certificate_subject')}</label
                  ><span class="ro-value">${this._certificate.subject}</span>
                </div>
                <div class="field">
                  <label>${t(this.hass, 'settings.certificate_issuer')}</label
                  ><span class="ro-value">${this._certificate.issuer}</span>
                </div>
                <div class="field">
                  <label>${t(this.hass, 'settings.certificate_validity')}</label
                  ><span class="ro-value"
                    >${this._certificate.not_before} — ${this._certificate.not_after}</span
                  >
                </div>
                <div class="field cert-fingerprint">
                  <label>${t(this.hass, 'settings.certificate_fingerprint')}</label
                  ><code>${this._certificate.fingerprint}</code>
                </div>
                <div class="field">
                  <label>${t(this.hass, 'settings.certificate_quality')}</label
                  ><span class="ro-value"
                    >${this._certificate.valid_now && this._certificate.hostname_matches ? t(this.hass, 'settings.certificate_valid') : t(this.hass, 'settings.certificate_invalid')}</span
                  >
                </div>
                <div class="field">
                  <label>${t(this.hass, 'settings.certificate_type')}</label
                  ><span class="ro-value"
                    >${this._certificate.self_signed ? t(this.hass, 'settings.certificate_self_signed') : t(this.hass, 'settings.certificate_ca_signed')}</span
                  >
                </div>
                <div class="field">
                  <label>${t(this.hass, 'settings.certificate_status')}</label
                  ><span class="ro-value"
                    >${this._certificate.trusted ? t(this.hass, 'settings.certificate_trusted_state') : t(this.hass, 'settings.certificate_untrusted_state')}</span
                  >
                </div>
              `
            : html`<div class="note">${t(this.hass, 'settings.certificate_not_loaded')}</div>`
        }
        <div class="actions certificate-actions">
          <button
            class="btn-secondary"
            @click=${this._inspectCertificate}
            ?disabled=${this._certificateLoading}
          >
            ${t(this.hass, 'settings.certificate_check')}
          </button>
          <button
            class="btn-secondary"
            @click=${this._downloadCertificate}
            ?disabled=${this._certificateLoading}
          >
            ${t(this.hass, 'settings.certificate_download')}
          </button>
          <sberstack-confirm
            .hass=${this.hass}
            .label=${t(this.hass, this._certificate?.trusted ? 'settings.certificate_remove' : 'settings.certificate_trust')}
            .target=${this._certificate?.fingerprint}
            .message=${t(this.hass, this._certificate?.trusted ? 'settings.certificate_remove_confirm' : 'settings.certificate_confirm', { fingerprint: this._certificate?.fingerprint })}
            .disabled=${!this._certificate || this._certificateLoading}
            @sberstack-confirm=${this._certificate?.trusted ? this._removeTrustedCertificate : this._trustCertificate}
          >
          </sberstack-confirm>
        </div>
      </div>

      <div class="actions">
        <button class="btn-secondary" @click=${this._resetDefaults} ?disabled=${this._saving}>
          Вернуть исходные значения
        </button>
        <button class="btn-secondary" @click=${this._loadSettings} ?disabled=${this._saving}>Обновить</button>
        <button class="btn-primary" @click=${this._saveSettings} ?disabled=${!this._dirty || this._saving}>
          ${this._saving ? t(this.hass, 'settings.saving') : t(this.hass, 'settings.save')}
        </button>
      </div>
    `;
  }

  _renderField(f) {
    const value = this._settings[f.key];
    if (f.type === 'toggle') {
      return html`
        <div class="field">
          <label>${t(this.hass, `settings.field.${f.key}`)}</label>
          <label class="toggle">
            <input
              type="checkbox"
              aria-label=${t(this.hass, `settings.field.${f.key}`)}
              .checked=${!!value}
              @change=${(e) => this._onInput(f.key, e.target.checked)}
            />
            <span class="slider"></span>
          </label>
        </div>
      `;
    }
    return html`
      <div class="field">
        <label>${t(this.hass, `settings.field.${f.key}`)}</label>
        <input
          type="number"
          aria-label=${t(this.hass, `settings.field.${f.key}`)}
          .value=${value ?? ''}
          min=${this._limits?.[f.key]?.min ?? f.min}
          max=${this._limits?.[f.key]?.max ?? f.max}
          step=${f.step}
          @input=${(e) => this._onInput(f.key, Number(e.target.value))}
        />
      </div>
    `;
  }
}

define('sberstack-gate-settings', SberSettings);
