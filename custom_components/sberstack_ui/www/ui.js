// All components in a panel use the same local, versioned copy of Lit.
const query = new URL(import.meta.url).search;
export const { LitElement, html, css, nothing, svg, unsafeCSS } = await import('./vendor/lit.js' + query);

export function define(tag, ctor) {
  if (!customElements.get(tag)) customElements.define(tag, ctor);
}

export function formatPosition(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(r)}` : `${m}:${pad(r)}`;
}

const paths = {
  transfer: 'M3 4h11v5M14 15v5H3 M3 20V4 M8 12h13m-4-4 4 4-4 4',
  stack: 'M12 3 2 8l10 5 10-5-10-5Zm-10 9 10 5 10-5M2 16l10 5 10-5',
  overview: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  music: 'M9 17V6l12-3v11M9 17a3.5 3 0 1 1-7 0 3.5 3 0 1 1 7 0Zm12-3a3.5 3 0 1 1-7 0 3.5 3 0 1 1 7 0Z',
  home: 'm3 10 9-7 9 7v10H15v-7H9v7H3Z',
  diagnostics: 'M2 12h5l3-9 4 18 3-9h5',
  bridge: 'M3 7h17l-4-4M21 17H4l4 4',
  copy: 'M9 8h10a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1zM15 5V4a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1v11a1 1 0 0 0 1 1h1',
  check: 'M4 12l5 5L20 6',
  cross: 'M6 6l12 12M6 18 18 6',
  devices: 'M6 3h12v18H6z M9 7h6 M9 15a3 3 0 1 1 6 0 3 3 0 1 1-6 0',
  queue: 'M3 5h17M3 11h10M3 17h8M16 13l5 3-5 3z',
  lyrics: 'M9 10V6a3 3 0 0 1 6 0v4a3 3 0 1 1-6 0M5 10a7 7 0 0 0 14 0M12 17v4M9 21h6',
  tools: 'M3 6h7M14 6h7M3 18h3M10 18h11M3 12h12M19 12h2 M10 4h4v4h-4z M15 10h4v4h-4z M6 16h4v4H6z',
  library: 'M4 4v16M9 4v16M14 5l5 14',
  radio: 'M3 11v2M7 6v12M12 3v18M17 7v10M21 10v4',
  history: 'M3 4v6h6M3 10a9 9 0 1 1 2 8M12 7v5l3 2',
  spoken: 'M12 7c-3-3-7-3-10-2v14c3-1 7-1 10 2 3-3 7-3 10-2V5c-3-1-7-1-10 2v14',
  automations: 'M13 2 4 14h7l-1 8 10-13h-7z',
  settings: 'M4 5h4m4 0h8M4 12h10m4 0h2M4 19h2m4 0h10 M8 3h4v4H8zM14 10h4v4h-4zM6 17h4v4H6z',
  monitor: 'M3 4h18v13H3zM8 21h8m-4-4v4 M5 11h3l2-4 3 7 2-3h4',
  debug:
    'M8 5 5 2m11 3 3-3M7 9a5 5 0 0 1 10 0v7a5 5 0 0 1-10 0zM3 8l4 2h10l4-2M3 14h4m10 0h4M4 20l3-3m10 0 3 3m-8-10v10',
  confirm: 'M4 13l5 5L20 6',
  traces: 'M3 5h12m-12 6h9m-9 6h6M16 11l5 5-5 5',
  diff: 'M3 4h7v16H3zm11 0h7v16h-7z',
  replay: 'M3 9a9 9 0 1 1 1 9M3 4v5h5m2 0 5 3-5 3z',
  validation: 'M12 2l8 3v6q0 7-8 11-8-4-8-11V5zM8 11l3 3 5-5',
  payload: 'M7 3H5v7l-2 2 2 2v7h2M17 3h2v7l2 2-2 2v7h-2',
  send: 'M3 3l18 9-18 9 3-9zM6 12h15',
  labels: 'M3 3h10l9 9-10 10-9-9zM8 8h.1',
  areas: 'M3 4h18v16H3zM11 4v6H3m8 10v-4m0-4h5',
  domains: 'M3 4h7v5H3zM14 15h7v5h-7zM6 9v8h8',
  images: 'M3 4h18v16H3zM3 17l6-6 5 5 3-3 4 4M15 8h.2',
  favorites: 'M12 21 3.5 12C-2 5 6 0 12 7c6-7 14-2 8.5 5z',
  recommendations: 'M12 2l2.4 7.6L22 12l-7.6 2.4L12 22l-2.4-7.6L2 12l7.6-2.4z',
  statistics: 'M4 20V10m5 10V4m6 16v-7m5 7V7',
  hidden: 'M3 12a9 9 0 1 1 18 0 9 9 0 1 1-18 0M6 6l12 12',
  podcasts: 'M5 18a10 10 0 1 1 14 0m-11-3a6 6 0 1 1 8 0M12 9a2 2 0 1 1 0 4 2 2 0 1 1 0-4M11 16h2v5h-2z',
  episodes: 'M3 5h18v14H3zM10 9l5 3-5 3z',
  local: 'M3 6h7l2 2h9v12H3zM4 12h16',
  sleep: 'M20 14a9 9 0 0 1-10-10 9 9 0 1 0 10 10Z',
  speech: 'M3 4h18v13H10l-6 4v-4H3zM7 10h10',
  status: 'M2 9a15 15 0 0 1 20 0M5 13a10 10 0 0 1 14 0m-11 4a6 6 0 0 1 8 0m-4 3v.2',
  link: 'M9 15l6-6m-5-3 2-2a6 6 0 0 1 8 8l-3 3m-3 3-2 2a6 6 0 0 1-8-8l3-3',
  pause: 'M8 5v14M16 5v14',
  delete: 'M4 6h16M9 6V3h6v3m-10 0 1 13a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2l1-13m-9 5v5m4-5v5',
  plus: 'M4 12h16M12 4v16',
  refresh: 'M3 11a9 9 0 0 1 16-5l2 3M21 4v5h-5M21 13a9 9 0 0 1-16 5l-2-3m0 5v-5h5',
  download: 'M4 16v4h16v-4M12 3v12m-5-5 5 5 5-5',
  upload: 'M4 16v4h16v-4M12 16V3m-5 5 5-5 5 5',
  cards: 'M4 4h16v16H4z M12 8v8M8 12h8',
  search: 'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0ZM16 16l5 5',
  info: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM12 11v5m0-9v.3',
  busy: 'M21 12a9 9 0 1 1-9-9',
  empty: 'm2 13 4-9h12l4 9v7H2ZM2 13h6l1 3h6l1-3h6',
  error: 'M12 3 1.8 20h20.4L12 3ZM12 10v4m0 3v.1',
  arrow: 'm9 6 6 6-6 6',
};

const aliases = {
  profile: 'music',
  volume: 'radio',
  played: 'history',
  launches: 'replay',
  playlists: 'queue',
  summary: 'overview',
  speaker: 'devices',
  connection: 'status',
  attrs: 'settings',
  raw: 'payload',
  by_entity: 'devices',
  timeline: 'history',
  devtools: 'tools',
  diagnose: 'diagnostics',
  category: 'overview',
  all: 'queue',
};
const logos = {
  home: 'sberhome',
  bridge: 'sber_mqtt_bridge',
  music: 'zvuk',
  speaker: 'sboom_ha',
  stack: 'sberstack_ui',
};
export function brand(name, size = 22) {
  const logo = logos[name];
  return logo
    ? html`<img
        class="brand-icon"
        width=${size}
        height=${size}
        alt=""
        aria-hidden="true"
        src=${new URL('./brands/' + logo + '.png' + query, import.meta.url).href}
      />`
    : icon(name);
}
export function icon(name, path) {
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
    <path d=${path || paths[aliases[name] || name] || paths.stack}></path>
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
    --ss-radius: 4px;
    --ss-radius-sm: 3px;
    --_tint: color-mix(in srgb, var(--_accent) 10%, var(--_surface));
  }
  *,
  *::before,
  *::after {
    box-sizing: border-box;
  }
  .brand-icon {
    display: block;
    object-fit: contain;
    flex: none;
    border-radius: var(--ss-radius);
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
    border-radius: var(--ss-radius-sm, 3px);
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
  label:has(> input:is([type='checkbox'], [type='radio'])):not(.toggle) {
    display: flex;
    flex-flow: row nowrap;
    align-items: center;
    gap: 9px;
    min-width: 0;
    cursor: pointer;
  }
  input:is([type='checkbox'], [type='radio']) {
    flex: none;
    margin: 0;
    accent-color: var(--_accent);
  }
  label:where(:not(.check, .volume, .toggle, :has(> input:is([type='checkbox'], [type='radio'])))) {
    display: grid;
    gap: 5px;
    font-size: 14px;
    color: var(--_secondary);
    min-width: 0;
  }
  select,
  input:not([type='checkbox'], [type='radio'], [type='range']) {
    display: block;
    width: 100%;
    min-height: 44px;
    min-width: 0;
    border: 1px solid var(--_line);
    border-radius: var(--ss-radius, 4px);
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
    border-radius: var(--ss-radius, 4px);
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
    static properties = {
      label: {},
      items: { attribute: false },
      current: {},
      disabled: { type: Boolean },
      icons: { type: Boolean },
      expanded: { state: true },
    };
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
        .submenu {
          display: none;
        }
        @container (width < 570px) {
          .submenu {
            display: flex;
            align-items: center;
            gap: 8px;
            cursor: pointer;
            min-height: 44px;
            text-align: left;
            background: var(--_tint);
            border-radius: var(--ss-radius, 4px);
            border: 0;
            color: var(--_text);
            padding: 10px 12px;
            font: inherit;
            font-weight: 600;
          }
          .submenu svg {
            margin-left: auto;
            transform: rotate(90deg);
          }
          .submenu[aria-expanded='true'] svg {
            transform: rotate(-90deg);
          }
          .submenu[aria-expanded='false'] + [role='tablist'] {
            display: none;
          }
          [role='tablist'] {
            padding-bottom: 12px;
            border-bottom: 1px solid var(--_line);
          }
          .split {
            gap: 12px;
          }
        }
        @container (min-width:570px) {
          .split.nested {
            grid-template-columns: clamp(144px, 22cqw, 204px) minmax(0, 1fr);
          }
        }
        .split.horizontal {
          grid-template-columns: auto minmax(0, 1fr) auto;
          column-gap: 0;
        }
        .horizontal [role='tabpanel'] {
          grid-column: 1/-1;
        }
        .edge {
          display: flex;
          align-items: center;
          justify-content: center;
          height: 44px;
          width: 28px;
          padding: 0;
          border: 0;
          background: none;
          color: var(--_text);
          cursor: pointer;
        }
        .edge svg {
          width: 18px;
          height: 18px;
        }
        .edge:first-child svg {
          transform: rotate(180deg);
        }
        .edge[hidden] {
          display: none;
        }
        .edge:disabled {
          opacity: 0.3;
          cursor: default;
        }
        .split.horizontal [role='tablist'] {
          grid-column: 2;
          display: flex;
          flex-flow: row nowrap;
          overflow-x: auto;
          overflow-y: hidden;
          scrollbar-width: thin;
          max-width: 100%;
          padding: 0;
          border-bottom: 1px solid var(--_line);
          overscroll-behavior-x: contain;
          scroll-padding-inline: 6px;
          touch-action: pan-x pan-y;
          gap: clamp(2px, 0.55cqw, 12px);
        }
        .horizontal [role='tab'] {
          width: auto;
          flex: none;
          white-space: nowrap;
          justify-content: center;
          gap: 7px;
          min-height: 44px;
          border-radius: var(--ss-radius, 4px);
          padding: 8px clamp(10px, 1.15cqw, 19px);
          font-size: clamp(14px, 1.24cqw, 16px);
        }
        .horizontal [role='tab'] svg {
          width: 19px;
          height: 19px;
        }
        .horizontal [role='tab'][aria-selected='true'] {
          box-shadow: inset 0 -2px var(--_accent);
          color: var(--_accent);
          background: transparent;
        }
        :host([section]) .horizontal { row-gap: 10px; }
        :host([section]) .horizontal [role='tab'] {
          flex: 0 0 min(182px, 30%);
          padding-inline: 2px;
        }
        :host([section]) .horizontal [role='tab']:nth-child(2) {
          flex-basis: min(182px, 38%);
        }
        @container (max-width: 530px) {
          :host([section]) .horizontal [role='tab'] {
            font-size: clamp(12px, 4cqw, 14px);
          }
          :host([section]) .horizontal [role='tab'] svg { display: none; }
          :host([section]) .horizontal { row-gap: 8px; }
        }
        .horizontal [role='tab']:focus-visible {
          outline-offset: -3px;
        }
      `,
    ];
    get nested() {
      for (let el = this.parentNode; el; el = el.parentNode || el.host)
        if (el.localName === 'sberstack-tabs') return true;
      return false;
    }
    connectedCallback() {
      super.connectedCallback();
      this.requestUpdate();
    }
    disconnectedCallback() {
      this.resize?.disconnect();
      this.resize = null;
      super.disconnectedCallback();
    }
    edges() {
      const bar = this.renderRoot.querySelector('[aria-orientation=horizontal]');
      if (!bar) return;
      const [prev, next] = this.renderRoot.querySelectorAll('.edge');
      const width = bar.parentElement.clientWidth;
      const hasOverflow = bar.scrollWidth > width + 1;
      prev.hidden = next.hidden = !hasOverflow;
      prev.disabled = bar.scrollLeft <= 1;
      next.disabled = bar.scrollLeft + bar.clientWidth >= bar.scrollWidth - 1;
    }
    edge(previous) {
      const bar = this.renderRoot.querySelector('[aria-orientation=horizontal]');
      bar.scrollBy({ left: (previous ? -1 : 1) * bar.clientWidth * 0.78, behavior: 'smooth' });
    }
    updated() {
      if (!this.resize) {
        this.resize = new ResizeObserver(() => this.alignTab());
        this.resize.observe(this);
      }
      this.alignTab();
    }
    alignTab() {
      this.edges();
      const bar = this.renderRoot.querySelector('[aria-orientation=horizontal]');
      const tab = bar?.querySelector('[aria-selected=true]');
      if (!tab || (this.lastTab === tab && this.lastId === tab.id && this.lastWidth === bar.clientWidth))
        return;
      this.lastWidth = bar.clientWidth;
      this.lastTab = tab;
      this.lastId = tab.id;
      const a = tab.getBoundingClientRect(),
        b = bar.getBoundingClientRect();
      if (a.left < b.left) bar.scrollLeft += a.left - b.left - 6;
      else if (a.right > b.right) bar.scrollLeft += a.right - b.right + 6;
    }
    move(event) {
      if (this.disabled || event.altKey || event.metaKey || event.ctrlKey) return;
      const tabs = Array.from(event.currentTarget.children);
      const index = tabs.indexOf(event.target);
      if (index === -1) return;
      const next = {
        [this.nested ? 'ArrowDown' : 'ArrowRight']: (index + 1) % tabs.length,
        [this.nested ? 'ArrowUp' : 'ArrowLeft']: (index + tabs.length - 1) % tabs.length,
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
      if (this.expanded) {
        this.expanded = false;
        this.renderRoot.querySelector('.submenu')?.focus({ preventScroll: true });
      }
      if (!this.disabled && id !== this.current)
        this.dispatchEvent(
          new CustomEvent('sberstack-tab', { detail: { id }, bubbles: true, composed: true }),
        );
    }
    render() {
      const items = this.items ?? [];
      if (items.length < 2) return html`<slot name=${items[0]?.id ?? ''}></slot>`;
      const current = items.some((i) => i.id === this.current) ? this.current : items[0].id;
      const nested = this.nested;
      return html`<div class=${nested ? 'split nested' : 'split horizontal'}>
        ${
          nested && items.length > 3
            ? html`<button
                type="button"
                class="submenu"
                ?disabled=${this.disabled}
                aria-expanded=${String(!!this.expanded)}
                @click=${() => (this.expanded = !this.expanded)}
              >
                ${this.label} · ${items.find((i) => i.id === current)?.label}${icon('arrow')}
              </button>`
            : nothing
        }
        ${nested ? nothing : html`<button type="button" class="edge" hidden aria-label="Прокрутить вкладки влево" @click=${() => this.edge(true)}>${icon('arrow')}</button>`}
        <div
          @scroll=${this.edges}
          role="tablist"
          aria-label=${this.label}
          aria-orientation=${nested ? 'vertical' : 'horizontal'}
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
                ${i.path || paths[aliases[i.id] || i.id] || this.icons ? icon(i.icon || i.id, i.path) : nothing}${i.label}
              </button>`,
          )}
        </div>
        ${nested ? nothing : html`<button type="button" class="edge" hidden aria-label="Прокрутить вкладки вправо" @click=${() => this.edge(false)}>${icon('arrow')}</button>`}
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
          border-radius: var(--ss-radius, 4px);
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
        @container stack-panel (min-width:980px) {
          :host([inline]) nav {
            display: flex;
            gap: 4px;
            justify-content: center;
          }
          :host([inline]) a {
            width: auto;
            padding: 8px 13px;
            border-radius: var(--ss-radius, 4px);
            min-height: 38px;
            gap: 7px;
            white-space: nowrap;
            font-size: 14px;
          }
          :host([inline]) a[aria-current='page'] {
            box-shadow: inset 0 -2px var(--_accent);
            background: transparent;
          }
          :host([inline]) svg {
            width: 17px;
          }
        }
        @container stack-panel (max-width:979px) {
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
          :host([inline]) button .current {
            overflow:hidden;white-space:nowrap;text-overflow:ellipsis;
          }
          @container stack-panel (max-width:540px) {
            :host([inline]) button .prefix {display:none}
            :host([inline]) button {padding-inline:8px;gap:6px}
          }
          :host([inline]) button {
            white-space: nowrap;
            min-width: 0;
            min-height: 44px;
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
          aria-label=${this.label+' · '+current?.label}
          aria-expanded=${this.expanded ? 'true' : 'false'}
          @click=${() => (this.expanded = !this.expanded)}
        >
          ${brand(current?.brand || this.current)}<span class="prefix">${this.label} ·</span>
          <span class="current">${current?.label}</span>${icon('arrow')}
        </button>
        <nav id="sections" aria-label=${this.label} @click=${() => (this.expanded = false)}>
          ${(this.items ?? []).map(
            (item) =>
              html`<a
                href=${'/sberstack/' + encodeURIComponent(item.id)}
                aria-current=${item.id === this.current ? 'page' : nothing}
              >
                ${brand(item.brand || item.id)}<span>${item.label}</span></a
              >`,
          )}
        </nav>`;
    }
  },
);
