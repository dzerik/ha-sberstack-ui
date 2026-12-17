// All components in a panel use the same local, versioned copy of Lit.
const query = new URL(import.meta.url).search;
export const { LitElement, html, css, nothing } = await import('./vendor/lit.js' + query);

export function define(tag, ctor) {
  if (!customElements.get(tag)) customElements.define(tag, ctor);
}

const paths = {
  stack: 'M12 3 2 8l10 5 10-5-10-5Zm-10 9 10 5 10-5M2 16l10 5 10-5',
  overview: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  music: 'M9 17V6l12-3v11M9 17a3.5 3 0 1 1-7 0 3.5 3 0 1 1 7 0Zm12-3a3.5 3 0 1 1-7 0 3.5 3 0 1 1 7 0Z',
  home: 'm3 10 9-7 9 7v10H15v-7H9v7H3Z',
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
  :host([hidden]) {
    display: none;
  }
`;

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
    static properties = { value: {}, label: {} };
    static styles = [
      base,
      css`
        label {
          display: flex;
          gap: 10px;
          align-items: center;
          border-radius: var(--_radius);
          padding: 0 14px;
          color: var(--_secondary);
          border: 1px solid var(--_line);
          background: var(--_surface);
        }
        label:focus-within {
          outline: 2px solid var(--ss-focus, var(--_accent));
          outline-offset: 1px;
        }
        input {
          font: inherit;
          font-size: 16px;
          border: 0;
          padding: 0;
          width: 100%;
          min-width: 0;
          min-height: 46px;
          color: var(--ss-text, var(--primary-text-color, #162d2c));
          background: transparent;
          outline: none;
        }
        input::placeholder {
          color: var(--_secondary);
          opacity: 1;
        }
      `,
    ];
    render() {
      return html`<label
        >${icon('search')}<input
          type="search"
          aria-label=${this.label}
          placeholder=${this.label}
          .value=${this.value ?? ''}
          @input=${this._query}
      /></label>`;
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
    static properties = { label: {}, items: { attribute: false }, current: {} };
    static styles = [
      base,
      css`
        :host {
          container-type: inline-size;
        }
        nav {
          display: flex;
          flex-wrap: wrap;
          gap: 5px;
        }
        a {
          display: flex;
          align-items: center;
          gap: 10px;
          border-radius: var(--_radius);
          padding: 11px 15px;
          min-height: 46px;
          font-size: 15px;
          font-weight: 550;
          color: var(--_secondary);
        }
        a:hover {
          background: color-mix(in srgb, currentColor 6%, transparent);
        }
        a[aria-current='page'] {
          color: var(--_accent);
          background: var(--_tint);
          font-weight: 700;
        }
        @container (max-width:465px) {
          nav {
            display: grid;
            grid-template-columns: repeat(2, minmax(0, 1fr));
          }
          a {
            padding-inline: 10px;
            gap: 7px;
            font-size: 14px;
          }
        }
        @container (max-width:245px) {
          nav {
            grid-template-columns: 1fr;
          }
        }
      `,
    ];
    render() {
      return html`<nav aria-label=${this.label}>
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
