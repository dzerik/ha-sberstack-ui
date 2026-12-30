/** Device commands. Connection status and refresh belong to the shared header. */
const _q = new URL(import.meta.url).search;
const { LitElement, html, css, base, controls, define, icon } = await import(`../../ui.js${_q}`);
const { t } = await import(`../localize.js${_q}`);
const { tr } = await import(`../../card-config.js${_q}`);
const { actionStyles } = await import(`../../section.js${_q}`);

class SberToolbar extends LitElement {
  static properties = {
    hass: { attribute: false }, totalDevices: {type:Number}, loading: {type:Boolean}, _bulkOpen: {state:true},
  };
  static styles = [base, controls, actionStyles, css`
    :host {container-type:inline-size}
    .dropdown {position:relative}
    .dropdown-menu {position:absolute;top:calc(100% + 4px);left:0;z-index:10;
      background:var(--_surface);border:1px solid var(--_line);border-radius:var(--ss-radius);
      padding:4px;width:min(264px, 94cqw);box-shadow:0 6px 16px #0002}
    .dropdown-menu button {justify-content:start;background:none;text-align:start;white-space:normal;width:100%}
    .dropdown-menu sberstack-confirm {padding:4px}
    .dropdown-menu .secondary {display:none}
    @container devices (961px <= width < 1340px) {
      .list-commands > .secondary {padding:0;width:38px;flex:none}
      .list-commands > .secondary span {display:none}
    }
    @container devices (max-width:820px) {
      .list-commands > .secondary {display:none}
      .dropdown-menu .secondary {display:flex}
      .dropdown-menu {left:auto;right:0}
    }
    @container devices (min-width:541px) and (max-width:820px) {
      .dropdown-menu {left:0;right:auto}
    }
  `];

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

  _secondary() {
    return html`
      <button class="secondary" title=${t(this.hass,'toolbar.republish')} aria-label=${t(this.hass,'toolbar.republish')} ?disabled=${this.loading}
        @click=${()=>{this._closeBulk();this._dispatch('toolbar-republish')}}>
        ${icon('refresh')} <span>${t(this.hass,'toolbar.republish')}</span>
      </button>
      <button class="secondary" title=${t(this.hass,'toolbar.export')} aria-label=${t(this.hass,'toolbar.export')} @click=${()=>{this._closeBulk();this._dispatch('toolbar-export')}}>
        ${icon('download')} <span>${t(this.hass,'toolbar.export')}</span>
      </button>
      <button class="secondary" title=${t(this.hass,'toolbar.import')} aria-label=${t(this.hass,'toolbar.import')} @click=${()=>{this._closeBulk();this._triggerImport()}}>
        ${icon('upload')} <span>${t(this.hass,'toolbar.import')}</span>
      </button>
    `;
  }
  render() {
    return html`
      <div class="list-commands">
        <button class="primary" @click=${() => this._dispatch('toolbar-wizard')}>
          ${icon('plus')} ${t(this.hass, 'toolbar.add_device')}
        </button>
        <div class="dropdown" @keydown=${e=>{
          if(e.key==='Escape'){this._closeBulk();e.currentTarget.querySelector('button').focus()}
        }}>
          <button aria-expanded=${String(!!this._bulkOpen)} @click=${this._toggleBulk}>
            ${icon('tools')} ${t(this.hass, 'toolbar.maintenance')} ▾
          </button>
          ${this._bulkOpen ? html`
                <div class="dropdown-menu">
                  ${this._secondary()}
                  ${this.hass?.user?.is_admin ? html`
                    <button @click=${() => { this._closeBulk(); this._dispatch('toolbar-inventory'); }}>
                      ${tr(this.hass, 'Сверить с домом', 'Check home inventory')}
                    </button>` : ''}
                  <button @click=${this._onAutoLink}>${t(this.hass, 'toolbar.auto_link')}</button>
                  <sberstack-confirm
                    .hass=${this.hass}
                    .label=${t(this.hass, 'toolbar.clear_all')}
                    .target=${`MQTT Bridge → Сбер · ${this.totalDevices}`}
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

      ${this._secondary()}
      </div>
      <input type="file" accept=".json" hidden @change=${this._onImportFile} />
    `;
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
