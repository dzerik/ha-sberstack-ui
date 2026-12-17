const version = new URL(import.meta.url).search;
const { LitElement, html, css, base, define } = await import('../ui.js' + version);

class StackTile extends LitElement {
  static get properties() {
    return {
      item: { type: Object },
      shape: { type: String, reflect: true },
      _failedCover: { state: true },
    };
  }

  constructor() {
    super();
    this.item = null;
    this.shape = 'square';
  }

  // Захват item в момент нажатия — защита от подмены `.item` при ре-рендере
  // между pointerdown и click (см. sberstack-sound-track-row).
  _onPointerDown() {
    this._pressed = this.item;
  }

  _open() {
    const it = this._pressed || this.item;
    this._pressed = null;
    if (!it) return;
    this.dispatchEvent(
      new CustomEvent('open', {
        detail: { item: it },
        bubbles: true,
        composed: true,
      }),
    );
  }

  _onKeydown(e) {
    if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
      e.preventDefault();
      this._pressed = this.item;
      this._open();
    }
  }

  static get styles() {
    return css`
      ${base}

      :host {
        display: block;
        flex: none;
      }

      .tile {
        display: flex;
        flex-direction: column;
        gap: 8px;
        width: var(--tile-width, 132px);
        padding: 10px 8px 12px;
        box-sizing: border-box;
        border: none;
        border-radius: var(--ss-radius, 4px);
        background: transparent;
        color: inherit;
        cursor: pointer;
        text-align: left;
        user-select: none;
        -webkit-user-select: none;
        touch-action: manipulation;
        -webkit-tap-highlight-color: transparent;
        transition:
          background 0.16s ease,
          transform 0.16s ease;
      }
      .tile:hover {
        background: color-mix(in srgb, var(--art-color, var(--sb-elev-2, var(--_tint))) 15%, var(--sb-elev, var(--_surface)));
        transform: translateY(-2px);
      }
      .tile:active {
        transform: translateY(-1px);
      }

      /* ── Обложка ─────────────────────────────────────────────── */
      .cover {
        width: 100%;
        height: auto;
        aspect-ratio: 1;
        margin: 0 auto;
        display: block;
        object-fit: cover;
        background: color-mix(in srgb, var(--art-color, var(--sb-elev-2, var(--_tint))) 30%, var(--sb-elev-2, var(--_tint)));
        box-shadow: 0 4px 14px rgba(0, 0, 0, 0.28);
        transition:
          box-shadow 0.16s ease,
          filter 0.16s ease;
      }
      .tile:hover .cover {
        filter: brightness(1.06);
        box-shadow: 0 8px 22px rgba(0, 0, 0, 0.4);
      }
      .cover.round {
        border-radius: var(--ss-radius-sm, 3px);
      }
      .cover.square {
        border-radius: var(--ss-radius-sm, 3px);
      }
      .cover.ph {
        display: flex;
        align-items: center;
        justify-content: center;
        font: 600 38px/1 var(--sb-disp, system-ui);
        color: var(--sb-ink-faint, var(--_secondary));
      }
      .cover.ph svg {
        width: 40px;
        height: 40px;
      }

      /* ── Подписи ─────────────────────────────────────────────── */
      .meta {
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 2px;
      }
      :host([shape='round']) .meta {
        text-align: center;
      }
      .title {
        font-size: 13px;
        font-weight: 500;
        line-height: 1.3;
        color: var(--sb-ink, var(--_text));
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .subtitle {
        font-size: 12px;
        line-height: 1.3;
        color: var(--sb-ink-faint, var(--_secondary));
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      /* ── Доступность / motion ────────────────────────────────── */
      .tile:focus-visible {
        outline: 2px solid var(--sb-accent, var(--_accent));
        outline-offset: -2px;
      }
      @media (prefers-reduced-motion: reduce) {
        .tile,
        .cover {
          transition: none;
        }
        .tile:hover,
        .tile:active {
          transform: none;
        }
      }

      /* ── Адаптив ─────────────────────────────────────────────── */
      @media (max-width: 480px) {
        .tile {
          width: var(--tile-width, 112px);
        }
      }
    `;
  }

  _renderCover(shape) {
    const cls = `cover ${shape}`;
    const cover = this.item?.cover_url;
    if (cover?.startsWith('https://') && this._failedCover !== cover) {
      return html`<img class=${cls} src=${cover} alt="" loading="lazy" referrerpolicy="no-referrer" draggable="false"
        @error=${() => (this._failedCover = cover)} />`;
    }
    const initial = [...(this.item?.title || '').trim()][0];
    if (shape === 'round' && initial)
      return html`<div class="${cls} ph" aria-hidden="true">${initial.toUpperCase()}</div>`;
    return html`<div class="${cls} ph" aria-hidden="true">
      <svg viewBox="0 0 24 24" fill="none">
        <path
          d="M9 18V6l10-2v12"
          stroke="currentColor"
          stroke-width="1.6"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
        <circle cx="6.5" cy="18" r="2.5" stroke="currentColor" stroke-width="1.6" />
        <circle cx="16.5" cy="16" r="2.5" stroke="currentColor" stroke-width="1.6" />
      </svg>
    </div>`;
  }

  render() {
    const item = this.item || {};
    const shape = this.shape === 'round' ? 'round' : 'square';
    const title = item.title || '—';
    return html`
      <div
        class="tile"
        role="button"
        tabindex="0"
        aria-label=${item.subtitle ? `${title} — ${item.subtitle}` : title}
        title=${title}
        @pointerdown=${this._onPointerDown}
        @click=${this._open}
        @keydown=${this._onKeydown}
      >
        ${this._renderCover(shape)}
        <div class="meta">
          <div class="title">${title}</div>
          ${item.subtitle ? html`<div class="subtitle">${item.subtitle}</div>` : ''}
        </div>
      </div>
    `;
  }
}

define('sberstack-sound-tile', StackTile);
