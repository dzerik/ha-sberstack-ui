// All components in a panel use the same local, versioned copy of Lit.
const query = new URL(import.meta.url).search;
export const { LitElement, html, css, nothing, svg, unsafeCSS } = await import('./vendor/lit.js' + query);

export function define(tag, ctor) {
  if (!customElements.get(tag)) customElements.define(tag, ctor);
}

const paths = {
  stack: 'M12 3 2 8l10 5 10-5-10-5Zm-10 9 10 5 10-5M2 16l10 5 10-5',
  overview: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  music: 'M9 17V6l12-3v11M9 17a3.5 3 0 1 1-7 0 3.5 3 0 1 1 7 0Zm12-3a3.5 3 0 1 1-7 0 3.5 3 0 1 1 7 0Z',
  home: 'm3 10 9-7 9 7v10H15v-7H9v7H3Z',
  diagnostics: 'M2 12h5l3-9 4 18 3-9h5',
  bridge: 'M3 7h17l-4-4M21 17H4l4 4',
  search: 'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0ZM16 16l5 5',
  info: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM12 11v5m0-9v.3',
  busy: 'M21 12a9 9 0 1 1-9-9',
  empty: 'm2 13 4-9h12l4 9v7H2ZM2 13h6l1 3h6l1-3h6',
  error: 'M12 3 1.8 20h20.4L12 3ZM12 10v4m0 3v.1',
  arrow: 'm9 6 6 6-6 6',
};

export function icon(name) {
  return html`<svg
    width="20"
    height="20"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.85"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <path d=${paths[name] ?? paths.stack}></path>
  </svg>`;
}

export const base = css`
  :host {
    display: block;
    min-width: 0;
    color: var(--ss-text, var(--primary-text-color, #162d2c));
    font: inherit;
    line-height: 1.45;
    overflow-wrap: anywhere;
    --_accent: var(--ss-accent, var(--primary-color, #00785d));
    --_surface: var(--ss-surface, var(--card-background-color, #fff));
    --_line: var(--ss-line, var(--divider-color, #dce5e2));
    --_text: var(--ss-text, var(--primary-text-color, #162d2c));
    --_secondary: var(--ss-secondary, var(--secondary-text-color, #506664));
    --_radius: var(--ss-radius, 12px);
    --_tint: color-mix(in srgb, var(--_accent) 10%, var(--_surface));
  }
  *,
  *::before,
  *::after {
    box-sizing: border-box;
  }
  svg {
    flex: none;
    display: block;
  }
  a {
    color: inherit;
    text-decoration: none;
  }
  :focus-visible {
    outline: 3px solid var(--ss-focus, var(--_accent));
    outline-offset: 2px;
  }
  [hidden],
  :host([hidden]) {
    display: none !important;
  }
`;

export const controls = css`
  button,
  select,
  input {
    font: inherit;
    color: inherit;
    min-width: 0;
  }
  button,
  select {
    cursor: pointer;
  }
  button {
    min-height: 44px;
    background: var(--_tint);
    padding: 10px 14px;
    border: 0;
    border-radius: var(--_radius);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    font-weight: 550;
  }
  button.primary {
    background: var(--_accent);
    color: var(--text-primary-color, white);
  }
  button:disabled,
  select:disabled,
  input:disabled {
    opacity: 0.6;
    cursor: default;
  }
  button:enabled:hover {
    box-shadow: inset 0 0 0 2px color-mix(in srgb, currentColor 28%, transparent);
  }
  label:not(.check, .volume) {
    display: grid;
    gap: 5px;
    font-size: 14px;
    color: var(--_secondary);
    min-width: 0;
  }
  select,
  input:not([type='checkbox'], [type='range']) {
    display: block;
    width: 100%;
    min-height: 44px;
    min-width: 0;
    border: 1px solid var(--_line);
    border-radius: var(--_radius);
    background: var(--_surface);
    color: var(--ss-text, var(--primary-text-color, #162d2c));
    font-size: 16px;
    padding: 9px 12px;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }
`;

const navigation = css`
  nav,
  [role='tablist'] {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    align-content: start;
    gap: 4px;
    min-width: 0;
  }
  a,
  [role='tab'] {
    display: flex;
    align-items: center;
    gap: 10px;
    border: 0;
    border-radius: var(--_radius);
    min-height: 44px;
    width: 100%;
    padding: 10px 14px;
    cursor: pointer;
    text-align: start;
    font: inherit;
    font-size: 15px;
    font-weight: 550;
    color: var(--_secondary);
    background: transparent;
  }
  a:hover,
  [role='tab']:enabled:hover {
    background: color-mix(in srgb, currentColor 6%, transparent);
  }
  a[aria-current='page'],
  [role='tab'][aria-selected='true'] {
    color: var(--_accent);
    background: var(--_tint);
    font-weight: 700;
    box-shadow: inset 3px 0 var(--_accent);
  }
  [role='tab']:disabled {
    opacity: 0.6;
    cursor: default;
  }
`;

const { registerKit } = await import('./kit.js' + query);
registerKit({ LitElement, html, css, nothing, base, controls, define, icon });

define(
  'sberstack-tabs',
  class extends LitElement {
    static properties = { label: {}, items: { attribute: false }, current: {}, disabled: { type: Boolean } };
    static styles = [
      base,
      navigation,
      css`
        :host {
          container-type: inline-size;
        }
        .split {
          display: grid;
          grid-template-columns: minmax(0, 1fr);
          align-items: start;
          gap: 16px;
        }
        [role='tabpanel'] {
          min-width: 0;
        }
        @container (width < 570px) {
          [role='tablist'] {
            padding-bottom: 12px;
            border-bottom: 1px solid var(--_line);
          }
          .split {
            gap: 12px;
          }
        }
        @container (min-width:570px) {
          .split {
            grid-template-columns: clamp(144px, 24cqw, 204px) minmax(0, 1fr);
          }
        }
      `,
    ];
    move(event) {
      if (this.disabled || event.altKey || event.metaKey || event.ctrlKey) return;
      const tabs = Array.from(event.currentTarget.children);
      const index = tabs.indexOf(event.target);
      if (index === -1) return;
      const next = {
        ArrowDown: (index + 1) % tabs.length,
        ArrowUp: (index + tabs.length - 1) % tabs.length,
        Home: 0,
        End: tabs.length - 1,
      }[event.key];
      if (!Number.isInteger(next)) return;
      event.preventDefault();
      tabs.forEach((tab, i) => (tab.tabIndex = i === next ? 0 : -1));
      tabs[next].focus();
    }
    restore(event) {
      const list = event.currentTarget;
      if (list.contains(event.relatedTarget)) return;
      for (const tab of list.children) tab.tabIndex = tab.getAttribute('aria-selected') === 'true' ? 0 : -1;
    }
    select(id) {
      if (!this.disabled && id !== this.current)
        this.dispatchEvent(
          new CustomEvent('sberstack-tab', { detail: { id }, bubbles: true, composed: true }),
        );
    }
    render() {
      const items = this.items ?? [];
      if (items.length < 2) return html`<slot name=${items[0]?.id ?? ''}></slot>`;
      const current = items.some((i) => i.id === this.current) ? this.current : items[0].id;
      return html`<div class="split">
        <div
          role="tablist"
          aria-label=${this.label}
          aria-orientation="vertical"
          @keydown=${this.move}
          @focusout=${this.restore}
        >
          ${items.map(
            (i) =>
              html`<button
                type="button"
                role="tab"
                id=${'tab-' + i.id}
                aria-controls=${'panel-' + i.id}
                aria-selected=${i.id === current ? 'true' : 'false'}
                tabindex=${i.id === current ? 0 : -1}
                ?disabled=${this.disabled}
                @click=${() => this.select(i.id)}
              >
                ${i.label}
              </button>`,
          )}
        </div>
        ${items.map((i) => html`<div role="tabpanel" tabindex="0" id=${'panel-' + i.id} aria-labelledby=${'tab-' + i.id} ?hidden=${i.id !== current}><slot name=${i.id}></slot></div>`)}
      </div>`;
    }
  },
);

define(
  'sberstack-state',
  class extends LitElement {
    static properties = { kind: {}, message: {} };
    static styles = [
      base,
      css`
        p {
          margin: 0;
          display: flex;
          gap: 11px;
          align-items: center;
          padding: 14px 16px;
          border-radius: var(--_radius);
          background: var(--_tint);
          font-size: 14px;
        }
        svg {
          color: var(--_accent);
        }
        p[data-kind='empty'] {
          background: transparent;
          color: var(--_secondary);
          border: 1px dashed var(--_line);
        }
        p[data-kind='empty'] svg {
          color: inherit;
        }
        p[role='alert'] {
          background: color-mix(in srgb, var(--error-color, #c23733) 9%, var(--_surface));
        }
        p[role='alert'] svg {
          color: var(--error-color, #c23733);
        }
        @media (prefers-reduced-motion: no-preference) {
          p[aria-busy='true'] svg {
            animation: spin 1s linear infinite;
          }
          @keyframes spin {
            to {
              transform: rotate(1turn);
            }
          }
        }
      `,
    ];
    render() {
      const kind = ['busy', 'empty', 'error'].includes(this.kind) ? this.kind : 'info';
      return html`<p
        data-kind=${kind}
        role=${kind === 'error' ? 'alert' : 'status'}
        aria-busy=${String(kind === 'busy')}
      >
        ${icon(kind)}<span>${this.message}</span>
      </p>`;
    }
  },
);

define(
  'sberstack-search',
  class extends LitElement {
    static properties = { value: {}, label: {}, action: {}, disabled: { type: Boolean } };
    static styles = [
      base,
      controls,
      css`
        :host {
          container-type: inline-size;
        }
        form {
          display: flex;
          align-items: center;
          gap: 8px;
          margin: 0;
        }
        div {
          position: relative;
          flex: 1;
          min-width: 0;
        }
        svg {
          position: absolute;
          left: 12px;
          top: 50%;
          transform: translateY(-50%);
          pointer-events: none;
          color: var(--_secondary);
        }
        div input[type='search'] {
          padding-left: 40px;
        }
        input::placeholder {
          color: var(--_secondary);
          opacity: 1;
        }
        @container (max-width:330px) {
          form {
            display: grid;
            grid-template-columns: minmax(0, 1fr);
          }
        }
      `,
    ];
    render() {
      const field = html`<div>
        ${icon('search')}<input
          type="search"
          aria-label=${this.label}
          placeholder=${this.label}
          .value=${this.value ?? ''}
          ?disabled=${this.disabled}
          @input=${this._query}
        />
      </div>`;
      if (!this.action) return field;
      return html`<form @submit=${this._submit}>
        ${field}
        <button type="submit" class="primary" ?disabled=${this.disabled || !this.value?.trim()}>
          ${this.action}
        </button>
      </form>`;
    }
    _submit(event) {
      event.preventDefault();
      if (!this.disabled && this.value?.trim())
        this.dispatchEvent(
          new CustomEvent('sberstack-submit', {
            bubbles: true,
            composed: true,
            detail: { value: this.value },
          }),
        );
    }
    _query(event) {
      this.value = event.target.value;
      this.dispatchEvent(
        new CustomEvent('sberstack-query', {
          bubbles: true,
          composed: true,
          detail: { value: this.value },
        }),
      );
    }
  },
);

define(
  'sberstack-nav',
  class extends LitElement {
    static properties = { label: {}, items: { attribute: false }, current: {}, expanded: { state: true } };
    static styles = [
      base,
      controls,
      navigation,
      css`
        button {
          display: none;
        }
        @container stack-panel (max-width:799px) {
          button {
            display: flex;
            width: 100%;
            justify-content: flex-start;
            background: var(--_surface);
            border: 1px solid var(--_line);
          }
          button svg:last-child {
            margin-inline-start: auto;
            transform: rotate(90deg);
          }
          button[aria-expanded='true'] svg:last-child {
            transform: rotate(-90deg);
          }
          button[aria-expanded='false'] + nav {
            display: none;
          }
          nav {
            margin-top: 8px;
          }
        }
      `,
    ];
    willUpdate(changed) {
      if (changed.has('current')) this.expanded = false;
    }
    render() {
      const current = this.items?.find((i) => i.id === this.current);
      return html`<button
          type="button"
          aria-controls="sections"
          aria-expanded=${this.expanded ? 'true' : 'false'}
          @click=${() => (this.expanded = !this.expanded)}
        >
          ${icon(this.current)} ${this.label} · ${current?.label} ${icon('arrow')}
        </button>
        <nav id="sections" aria-label=${this.label} @click=${() => (this.expanded = false)}>
          ${(this.items ?? []).map(
            (item) =>
              html`<a
                href=${'/sberstack/' + encodeURIComponent(item.id)}
                aria-current=${item.id === this.current ? 'page' : nothing}
              >
                ${icon(item.id)}<span>${item.label}</span></a
              >`,
          )}
        </nav>`;
    }
  },
);
