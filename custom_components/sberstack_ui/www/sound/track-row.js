const version = new URL(import.meta.url).search;
const { LitElement, html, css, base, define } = await import('../ui.js' + version);

class StackTrackRow extends LitElement {
  static get properties() {
    return {
      track: { type: Object },
      index: { type: Number },
      active: { type: Boolean, reflect: true },
      navigable: { type: Boolean },
      disabled: { type: Boolean, reflect: true },
      _failedCover: { state: true },
    };
  }

  constructor() {
    super();
    this.track = null;
    this.index = null;
    this.active = false;
  }

  _artists() {
    const t = this.track;
    const values = Array.isArray(t.artists) ? t.artists : [t.artists || t.artist];
    const names = values
      .map((a) => ({ id: a?.id, title: typeof a === 'string' ? a : a?.title || a?.name }))
      .filter((a) => a.title);
    return names.length || !t.subtitle ? names : [{ title: t.subtitle }];
  }

  /** Секунды → mm:ss (пусто, если длительность не задана/некорректна). */
  _duration() {
    const n = Number(this.track?.duration);
    if (!Number.isFinite(n) || n <= 0) return '';
    const m = Math.floor(n / 60);
    const s = Math.floor(n % 60);
    return `${m}:${String(s).padStart(2, '0')}`;
  }

  // Захватываем трек в момент НАЖАТИЯ: если между pointerdown и click произойдёт
  // ре-рендер/пересборка списка и `.track` этого узла подменится — клик всё
  // равно унесёт тот трек, на который пользователь реально нажал.
  _onPointerDown() {
    this._pressed = this.track;
  }

  _open() {
    const t = this._pressed || this.track;
    this._pressed = null;
    if (!t || this.disabled) return;
    this.dispatchEvent(
      new CustomEvent('open', {
        detail: { track: t },
        bubbles: true,
        composed: true,
      }),
    );
  }

  _navigate(event, item) {
    event.stopPropagation();
    this._pressed = null;
    this.dispatchEvent(new CustomEvent('open', { detail: { item }, bubbles: true, composed: true }));
  }

  static get styles() {
    return css`
      ${base}

      :host {
        display: block;
        container-type: inline-size;
      }

      .row {
        position: relative;
        display: flex;
        align-items: center;
        gap: 12px;
        padding: 8px;
        border-radius: var(--ss-radius, 4px);
        border-left: 2px solid transparent;
        cursor: pointer;
        user-select: none; /* текст не должен «съедать» одиночный тап */
        -webkit-user-select: none;
        touch-action: manipulation; /* без double-tap-zoom задержки на тач */
        -webkit-tap-highlight-color: transparent;
        transition:
          background 0.15s ease,
          border-color 0.15s ease;
      }

      .row:hover {
        background: var(--sb-elev-2, var(--_tint));
      }

      .row:has(.title:focus-visible) {
        outline: 2px solid var(--sb-accent, var(--_accent));
        outline-offset: -2px;
      }

      :host([active]) .row {
        background: var(--sb-glow-soft, var(--_tint));
        border-left-color: var(--sb-accent, var(--_accent));
      }

      /* --- Левый слот: номер ИЛИ обложка --- */
      .lead {
        flex: none;
        display: flex;
        align-items: center;
        justify-content: center;
      }

      .num {
        width: 32px;
        text-align: center;
        font-family: var(--sb-mono, ui-monospace), monospace;
        font-size: 13px;
        font-variant-numeric: tabular-nums;
        color: var(--sb-ink-faint, var(--_secondary));
      }

      .cover {
        position: relative;
        width: 40px;
        height: 40px;
        border-radius: var(--ss-radius-sm, 3px);
        overflow: hidden;
        background: var(--sb-elev-2, var(--_tint));
      }

      .cover img {
        width: 100%;
        height: 100%;
        object-fit: cover;
        display: block;
      }

      /* Плейсхолдер обложки (SVG нота) */
      .ph {
        width: 100%;
        height: 100%;
        display: flex;
        align-items: center;
        justify-content: center;
        color: var(--sb-ink-faint, var(--_secondary));
      }

      .ph svg {
        width: 18px;
        height: 18px;
        fill: currentColor;
      }

      /* --- Центр --- */
      .info {
        min-width: 0;
        flex: 1;
        display: flex;
        flex-direction: column;
        gap: 2px;
      }

      .title {
        font-family: system-ui, 'Segoe UI', Roboto, sans-serif;
        font-size: 14px;
        color: var(--sb-ink, var(--_text));
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      button {
        padding: 0;
        margin: 0;
        text-align: left;
        background: none;
        color: inherit;
        font: inherit;
        border: 0;
        cursor: pointer;
      }
      button:focus-visible {
        outline: 2px solid var(--sb-accent, var(--_accent));
        outline-offset: -2px;
      }
      .title:focus-visible {
        outline: none;
      }
      :host([disabled]) .row,
      button:disabled {
        cursor: default;
      }
      .artist button:hover {
        color: var(--sb-ink, var(--_text));
        text-decoration: underline;
      }

      :host([active]) .title {
        font-weight: 600;
        color: var(--sb-ink, var(--_text));
      }

      .artist {
        font-size: 12px;
        color: var(--sb-ink-dim, var(--_secondary));
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      /* --- Справа: бейджи + длительность / эквалайзер --- */
      .meta {
        flex: none;
        display: flex;
        align-items: center;
        gap: 8px;
      }

      .badge {
        font-family: var(--sb-mono, ui-monospace), monospace;
        font-size: 9px;
        font-weight: 700;
        line-height: 1;
        letter-spacing: 0.02em;
        color: var(--sb-ink-faint, var(--_secondary));
        border: 1px solid var(--sb-line, var(--_line));
        border-radius: var(--ss-radius-sm, 3px);
        padding: 2px 4px;
      }

      .dur {
        min-width: 34px;
        text-align: right;
        font-family: var(--sb-mono, ui-monospace), monospace;
        font-size: 12px;
        font-variant-numeric: tabular-nums;
        color: var(--sb-ink-dim, var(--_secondary));
      }

      /* Эквалайзер текущего трека */
      .eq {
        display: flex;
        align-items: flex-end;
        gap: 2px;
        width: 16px;
        height: 16px;
      }

      .eq span {
        flex: 1;
        background: var(--sb-accent, var(--_accent));
        border-radius: var(--ss-radius, 4px);
        transform-origin: bottom;
        animation: eq 1s ease-in-out infinite;
      }

      .eq span:nth-child(1) {
        animation-delay: -0.4s;
      }
      .eq span:nth-child(2) {
        animation-delay: -0.15s;
      }
      .eq span:nth-child(3) {
        animation-delay: -0.65s;
      }

      @keyframes eq {
        0%,
        100% {
          height: 30%;
        }
        50% {
          height: 100%;
        }
      }

      @media (prefers-reduced-motion: reduce) {
        .eq span {
          animation: none;
          height: 60%;
        }
        .row {
          transition: none;
        }
      }

      @container (max-width: 310px) {
        .badge {
          display: none;
        }
      }
      @container (max-width: 230px) {
        .row {
          gap: 7px;
          padding-inline: 4px;
        }
        .cover {
          width: 32px;
          height: 32px;
        }
        .num {
          width: 23px;
        }
      }
      @container (max-width: 160px) {
        .dur {
          display: none;
        }
      }
    `;
  }

  render() {
    const t = this.track;
    if (!t) return html``;

    const hasIndex = this.index != null && this.index !== '';
    const artists = this._artists();
    const names = artists.map((a) => a.title).join(', ');
    const dur = this._duration();
    const title = t.title || (hasIndex ? '—' : `#${t.id ?? t.track_id ?? ''}`);
    const album = t.release_id || t.album?.id;
    const cover =
      t.cover_url?.startsWith('https://') && this._failedCover !== t.cover_url
        ? html`<img
            src=${t.cover_url}
            alt=""
            loading="lazy"
            referrerpolicy="no-referrer"
            @error=${() => (this._failedCover = t.cover_url)}
          />`
        : html`<div class="ph" aria-hidden="true">
            <svg viewBox="0 0 24 24"><path d="M12 3v10.55A4 4 0 1 0 14 17V7h4V3h-6z" /></svg>
          </div>`;

    return html`
      <div
        class="row"
        @pointerdown=${this._onPointerDown}
        @pointercancel=${() => (this._pressed = null)}
        @click=${this._open}
      >
        <div class="lead">
          ${
            hasIndex && !this.active
              ? html`<div class="num">${this.index}</div>`
              : hasIndex && this.active
                ? html`<div class="eq" aria-hidden="true"><span></span><span></span><span></span></div>`
                : this.navigable && album
                  ? html`<button
                      class="cover"
                      aria-label=${'К альбому · ' + title}
                      @click=${(e) => this._navigate(e, { id: album, type: 'release' })}
                    >
                      ${cover}
                    </button>`
                  : html`<div class="cover">${cover}</div>`
          }
        </div>

        <div class="info">
          <button
            class="title"
            ?disabled=${this.disabled}
            aria-current=${String(this.active)}
            aria-label=${names ? title + ' — ' + names : title}
            @keydown=${() => (this._pressed = null)}
          >
            <span>${title}</span>
          </button>
          ${
            names
              ? html`<div class="artist">
                  ${
                    this.navigable
                      ? artists.map(
                          (a, i) =>
                            html`${i ? ', ' : ''}<button
                                @click=${(e) => this._navigate(e, { ...a, type: 'artist' })}
                              >
                                ${a.title}
                              </button>`,
                        )
                      : names
                  }
                </div>`
              : ''
          }
        </div>

        <div class="meta">
          ${t.explicit ? html`<span class="badge" title="Explicit">E</span>` : ''}
          ${t.has_flac ? html`<span class="badge" title="FLAC">FLAC</span>` : ''}
          ${
            this.active && !hasIndex
              ? html`<div class="eq" aria-hidden="true"><span></span><span></span><span></span></div>`
              : dur
                ? html`<span class="dur">${dur}</span>`
                : ''
          }
        </div>
      </div>
    `;
  }
}

define('sberstack-sound-track-row', StackTrackRow);
