// The same elements are used by the panel, the card editors and the offline gallery.
export function registerKit({ LitElement, html, css, nothing, base, controls, define, icon }) {
  const ru = (el) => (el.hass?.language || document.documentElement.lang || 'ru').startsWith('ru');
  const format = (value) => {
    if (value == null) return '';
    if (typeof value === 'string') return value;
    try {
      return JSON.stringify(value, null, 2) ?? '';
    } catch {
      return '';
    }
  };

  define(
    'sberstack-toast',
    class extends LitElement {
      static properties = { message: { state: true }, type: { state: true } };
      static styles = [
        base,
        css`
          :host {
            position: fixed;
            z-index: 10000;
            inset: auto 12px max(16px, env(safe-area-inset-bottom));
            display: grid;
            justify-items: center;
            pointer-events: none;
          }
          p {
            background: var(--_surface);
            color: var(--ss-text, var(--primary-text-color, #162d2c));
            margin: 0;
            max-width: min(100%, 520px);
            padding: 14px 18px;
            border-radius: var(--ss-radius, 4px);
            border: 1px solid var(--_line);
            border-left: 4px solid var(--_accent);
            box-shadow: 0 6px 24px #0002;
          }
          [role='alert'] {
            border-left-color: var(--error-color, #c23733);
          }
        `,
      ];
      show(message, type = 'info', duration = 3500) {
        this.hide();
        this.message = String(message ?? '');
        this.type = type;
        if (duration > 0) this.timer = setTimeout(() => this.hide(), duration);
      }
      hide() {
        clearTimeout(this.timer);
        this.message = '';
      }
      disconnectedCallback() {
        this.hide();
        super.disconnectedCallback();
      }
      render() {
        return this.message
          ? html`<p role=${this.type === 'error' ? 'alert' : 'status'}>${this.message}</p>`
          : nothing;
      }
    },
  );

  define(
    'sberstack-copy-button',
    class extends LitElement {
      static properties = {
        hass: { attribute: false },
        label: {},
        value: { attribute: false },
        result: { state: true },
        disabled: { type: Boolean },
      };
      static styles = [
        base,
        controls,
        css`
          :host {
            display: inline-flex; vertical-align: middle;
          }
          button {
            width: 36px; min-height: 36px; padding: 0;
            background: transparent; color: var(--_secondary);
          }
          :host([compact]) button { width: 26px; min-height: 26px; }
          svg { width: 18px; height: 18px; }
          :host([compact]) svg {width: 15px; height: 15px;}
          button:enabled:hover, button:focus-visible { color: var(--_accent); background: var(--_tint); box-shadow: none; }
          .done { color: var(--success-color, #209351); }
          .failed { color: var(--error-color, #c23830); }
          [aria-live] { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
          @media (pointer:coarse) {
            button {width:44px;min-height:44px}
            :host([compact]) button {width:32px;min-height:32px}
          }
        `,
      ];
      reset() {
        clearTimeout(this.timer);
        this.result = '';
        this.pending = null;
      }
      willUpdate(changed) {
        if (changed.has('value')) this.reset();
      }
      disconnectedCallback() {
        this.reset();
        super.disconnectedCallback();
      }
      async copy(e) {
        e.stopPropagation();
        const text = format(this.value);
        if (!text || this.disabled || this.pending) return;
        const pending = (this.pending = {});
        let ok = false;
        try {
          await navigator.clipboard.writeText(text);
          ok = true;
        } catch {
          const source = document.createElement('textarea');
          source.value = text;
          source.readOnly = true;
          source.style.cssText = 'position:fixed;left:-10000px;top:0';
          if (this.pending !== pending || !this.isConnected) return;
          const active = this.shadowRoot.activeElement;
          try {
            this.shadowRoot.append(source);
            source.select();
            ok = document.execCommand('copy');
          } catch {
          } finally {
            source.remove();
            active?.focus({ preventScroll: true });
          }
        }
        if (this.pending !== pending || !this.isConnected) return;
        this.pending = null;
        clearTimeout(this.timer);
        this.succeeded = ok;
        this.result = ok
          ? ru(this)
            ? 'Скопировано'
            : 'Copied'
          : ru(this)
            ? 'Ошибка копирования'
            : 'Copy failed';
        this.timer = setTimeout(() => (this.result = ''), 1500);
      }
      render() {
        const label = this.label || (ru(this) ? 'Копировать' : 'Copy');
        return html`<button
          type="button"
          aria-label=${label}
          title=${this.result || label}
          class=${this.result ? this.succeeded ? 'done' : 'failed' : ''}
          ?disabled=${this.disabled || !format(this.value)}
          @click=${this.copy}
          @keydown=${(e) => e.stopPropagation()}
        >
          ${icon(this.result ? this.succeeded ? 'check' : 'cross' : 'copy')}
        </button><span aria-live="polite">${this.result}</span>`;
      }
    },
  );

  define(
    'sberstack-json-block',
    class extends LitElement {
      static properties = {
        hass: { attribute: false },
        label: {},
        placeholder: {},
        value: { attribute: false },
        expanded: { type: Boolean },
        hideCopy: { type: Boolean, attribute: 'hide-copy' },
      };
      static styles = [
        base,
        controls,
        css`
          .header {
            display: flex;
            align-items: center;
            justify-content: space-between;
            flex-wrap: wrap;
            gap: 8px;
          }
          pre {
            border-radius: var(--ss-radius, 4px);
            background: var(--_tint);
            padding: 14px;
            max-width: 100%;
            overflow: auto;
            line-height: 1.55;
            font-size: 13px;
            white-space: pre-wrap;
            overflow-wrap: anywhere;
            margin: 10px 0;
          }
        `,
      ];
      willUpdate(changed) {
        if (changed.has('value') && !changed.has('expanded')) this.expanded = false;
      }
      render() {
        const text = format(this.value);
        if (!text) return this.placeholder ?? nothing;
        const lines = text.split('\n'),
          more = lines.length - 14;
        return html`<div class="header">
            <strong>${this.label || 'JSON'}</strong>
            ${this.hideCopy ? nothing : html`<sberstack-copy-button .hass=${this.hass} .label=${(ru(this)?'Копировать ':'Copy ')+(this.label||'JSON')} .value=${text}></sberstack-copy-button>`}
          </div>
          <pre id="payload" aria-label=${this.label || 'JSON'} tabindex="0">
${this.expanded ? text : lines.slice(0, 14).join('\n')}</pre>
          ${
            more > 0
              ? html`<button
                  type="button"
                  aria-controls="payload"
                  aria-expanded=${String(!!this.expanded)}
                  @click=${() => (this.expanded = !this.expanded)}
                >
                  ${this.expanded ? (ru(this) ? 'Свернуть' : 'Collapse') : ru(this) ? 'Показать ещё ' + more : 'Show ' + more + ' more'}
                </button>`
              : nothing
          }`;
      }
    },
  );

  define(
    'sberstack-confirm',
    class extends LitElement {
      static properties = {
        hass: { attribute: false },
        label: {},
        target: {},
        requestKey: { attribute: false },
        external: { type: Boolean },
        message: {},
        disabled: { type: Boolean },
      };
      static styles = [
        base,
        controls,
        css`
          dialog {
            width: min(380px, calc(100vw - 32px));
            border: 1px solid var(--_line);
            color: inherit;
            background: var(--_surface);
            border-radius: var(--ss-radius, 4px);
            padding: 22px;
          }
          dialog::backdrop {
            background: #10252770;
          }
          p {
            line-height: 1.5;
          }
        `,
      ];
      get dialog() {
        return this.shadowRoot?.querySelector('dialog');
      }
      willUpdate(changed) {
        if (
          changed.has('target') ||
          changed.has('requestKey') ||
          changed.has('message') ||
          changed.has('label') ||
          this.disabled ||
          (changed.get('hass')?.user?.id !== this.hass?.user?.id && changed.has('hass'))
        )
          this.dialog?.close();
      }
      disconnectedCallback() {
        this.dialog?.close();
        super.disconnectedCallback();
      }
      request() {
        if (this.disabled || !this.target || this.dialog.open) return;
        this.requested = this.target;
        this.requestedKey = this.requestKey;
        this.dialog.showModal();
      }
      confirm() {
        if (
          !this.dialog.open ||
          this.disabled ||
          this.requested !== this.target ||
          this.requestedKey !== this.requestKey
        )
          return;
        this.dialog.close();
        this.dispatchEvent(
          new CustomEvent('sberstack-confirm', {
            bubbles: true,
            composed: true,
            detail: { target: this.target },
          }),
        );
      }
      render() {
        return html`<button
            type="button"
            ?disabled=${this.disabled || !this.target}
            ?hidden=${this.external}
            @click=${this.request}
          >
            ${this.label}
          </button>
          <dialog aria-labelledby="heading">
            <strong id="heading">${this.label} · ${this.target}</strong>
            <p>${this.message}</p>
            <div class="actions">
              <button type="button" autofocus @click=${() => this.dialog.close()}>
                ${ru(this) ? 'Отмена' : 'Cancel'}
              </button>
              <button type="button" class="primary" @click=${this.confirm}>
                ${ru(this) ? 'Подтвердить' : 'Confirm'}
              </button>
            </div>
          </dialog>`;
      }
    },
  );

  define(
    'sberstack-connection',
    class extends LitElement {
      static properties = { label: {}, status: {}, detail: {}, online: { type: Boolean } };
      static styles = [
        base,
        css`
          div {
            display: flex;
            align-items: center;
            flex-wrap: wrap;
            gap: 8px;
            padding: 12px 0;
            border-bottom: 1px solid var(--_line);
          }
          strong {
            flex: 1;
          }
          span {
            font-size: 14px;
            display: inline-flex;
            align-items: center;
            gap: 6px;
            color: var(--_secondary);
          }
          span::before {
            content: '';
            display: block;
            width: 9px;
            height: 9px;
            border-radius: var(--ss-radius, 4px);
            background: var(--warning-color, #ba7204);
          }
          span.ok::before {
            background: var(--success-color, var(--_accent));
          }
          small {
            flex: 1 0 100%;
            color: var(--_secondary);
          }
        `,
      ];
      render() {
        return html`<div>
          <strong>${this.label}</strong
          ><span role="status" class=${this.online ? 'ok' : ''}>${this.status}</span
          >${this.detail ? html`<small>${this.detail}</small>` : nothing}
        </div>`;
      }
    },
  );
}
