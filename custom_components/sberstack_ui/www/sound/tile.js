await import('./item.js' + new URL(import.meta.url).search);
const version = new URL(import.meta.url).search;
const { LitElement, html, css, base, define } = await import('../ui.js' + version);

class StackTile extends LitElement {
  static get properties() {
    return {
      item: { type: Object },
      shape: { type: String, reflect: true },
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
        background: color-mix(
          in srgb,
          var(--art-color, var(--sb-elev-2, var(--_tint))) 15%,
          var(--sb-elev, var(--_surface))
        );
        transform: translateY(-2px);
      }
      .tile:active {
        transform: translateY(-1px);
      }

      .tile:focus-visible {
        outline: 2px solid var(--sb-accent, var(--_accent));
        outline-offset: -2px;
      }
      @media (prefers-reduced-motion: reduce) {
        .tile {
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
        <sberstack-music-item layout="tile" .item=${item} .shape=${shape}></sberstack-music-item>
      </div>
    `;
  }
}

define('sberstack-sound-tile', StackTile);
