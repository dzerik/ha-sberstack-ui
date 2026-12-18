// The same stage is used by the music panel and Lovelace. The shell selects
// the player and owns sboom/state and sboom/subscribe for that exact address.
const q = new URL(import.meta.url).search;
const { LitElement, html, define, nothing, icon } = await import('../ui.js' + q);
const { tr } = await import('../card-config.js' + q);
const { playback, send, coverURL } = await import('./playback.js' + q);
const { styles } = await import('./styles.js' + q);
await Promise.all([import('./controls.js' + q), import('./nowplaying.js' + q)]);

const DEFAULT_GLOW = '#88d9b8';

class Deck extends LitElement {
  static properties = {
    hass: { attribute: false },
    entity: { type: String },
    modules: { attribute: false },
    address: { attribute: false },
    snapshot: { attribute: false },
    compact: { type: Boolean },
    _idle: { state: true },
    _glow: { state: true },
    _notice: { state: true },
    _broken: { state: true },
  };
  static styles = styles;

  constructor() {
    super();
    this._command = this._command.bind(this);
    this._glow = DEFAULT_GLOW;
  }

  connectedCallback() {
    super.connectedCallback();
    this._wake();
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    clearTimeout(this._idleTimer);
    clearTimeout(this._noticeTimer);
    clearTimeout(this._gapTimer);
    this._gapUntil = 0;
    this._art = null;
    this._player = null;
    this._notice = null;
  }

  // Yandex Station can report an empty paused frame for 1–2 seconds mid-song.
  // Keep the visual clock running. Commands still resolve the current HA state.
  _display(next) {
    const prev = this._player;
    const entity = this.hass?.states?.[this.entity];
    if (
      prev?.track?.playing &&
      prev.key === next?.key &&
      next.connected &&
      this.hass.entities?.[this.entity]?.platform === 'yandex_station' &&
      entity.state === 'paused' &&
      !next.track.title &&
      !next.track.track_id &&
      !next.track.duration_sec &&
      !next.track.position_sec &&
      !next.cover
    ) {
      if (!this._gapUntil) {
        this._gapUntil = performance.now() + 3000;
        this._gapTimer = setTimeout(() => this.requestUpdate(), 3000);
      }
      if (performance.now() < this._gapUntil) return prev;
    }
    clearTimeout(this._gapTimer);
    this._gapUntil = 0;
    return next;
  }

  async _lookupArtwork(art, id) {
    if (!art || art.pending || !/^[1-9][0-9]{0,19}$/.test(id) || !this.hass?.callWS) return;
    art.pending = true;
    try {
      const meta = await this.hass.callWS({
        type: this.modules?.zvuk ? 'zvuk/track_meta' : 'sboom/track_meta',
        ids: [id],
      });
      if (art !== this._art || !this.isConnected) return;
      const matched = meta?.tracks?.find((track) => String(track.id) === id);
      art.url = coverURL(matched?.cover_url);
      if (art.url) this.requestUpdate();
    } catch {
      /* The current player remains usable without the catalogue. */
    }
  }

  _identified(e) {
    if (e.detail.player === this.entity && this._art && typeof e.detail.canNext === 'boolean') {
      this._art.navigation = { prev: e.detail.index > 0, next: e.detail.canNext };
      this.requestUpdate();
    }
    if (e.detail.player === this.entity && !this._player?.cover && !this._player?.target)
      this._lookupArtwork(this._art, e.detail.id);
  }

  willUpdate() {
    let next = this._display(playback(this));
    const track = next?.track,
      media = track?.track_id;
    if (!media || !next.connected) this._art = null;
    else {
      if (
        this._art?.key !== next.key ||
        this._art?.media !== media ||
        this._art.connection !== this.hass.connection
      )
        this._art = { key: next.key, media, connection: this.hass.connection };
      if (!next.cover && this._art.url) next = { ...next, cover: this._art.url };
      const native = this.hass.entities?.[this.entity]?.platform === 'sboom_ha';
      if (
        native &&
        !next.cover &&
        (track.provider || this.hass.states[this.entity].attributes.provider) === 'zvuk'
      )
        this._lookupArtwork(this._art, String(media));
    }
    if (this._player?.key !== next?.key) {
      this._notice = null;
      this._wake();
    }
    if (this._player?.cover !== next?.cover || this._player?.key !== next?.key) {
      this._broken = false;
      this._glow = DEFAULT_GLOW;
      if (next?.cover && next.target && next.track?.cover_url) this._syncGlow(next);
    }
    this._player = next;
  }

  // Keyboard focus keeps all controls in view. Pointer clicks can leave a
  // button focused in Chromium, but should not prevent the next auto-hide.
  _wake(event) {
    this._idle = false;
    clearTimeout(this._idleTimer);
    if (!this.isConnected) return;
    this._idleTimer = setTimeout(() => {
      const active = this.shadowRoot.activeElement?.shadowRoot?.activeElement;
      if (!active?.matches(':focus-visible')) this._idle = true;
    }, 10000);
  }

  async _syncGlow({ cover, track, key }) {
    const id = String(track?.track_id || '');
    try {
      const result = await this.hass.callWS({
        type: 'sboom/cover_color',
        url: cover,
        ...(/^[0-9]{1,20}$/.test(id) ? { track_id: id } : {}),
      });
      if (this._player?.cover === cover && this._player.key === key && /^#[\da-f]{6}$/i.test(result?.color))
        this._glow = result.color;
    } catch {
      // The image itself is still usable when a palette is unavailable.
    }
  }

  _onCoverLoad(event) {
    const img = event.currentTarget;
    if (img.src !== this._player?.cover || this._glow !== DEFAULT_GLOW) return;
    try {
      // HA image proxies are same-origin. A third-party image may prohibit
      // canvas reads, in which case we retain the stage's default accent.
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 1;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, 1, 1);
      const [r, g, b, alpha] = ctx.getImageData(0, 0, 1, 1).data;
      if (alpha) this._glow = `rgb(${r}, ${g}, ${b})`;
    } catch {
      // Cross-origin artwork without CORS.
    }
  }

  _toast({ detail }) {
    this._notice = detail;
    clearTimeout(this._noticeTimer);
    this._noticeTimer = setTimeout(() => {
      this._notice = null;
    }, 4000);
  }

  async _command(origin, action, value) {
    const current = playback(this);
    if (
      !this.isConnected ||
      !current?.can(action) ||
      current.key !== origin?.key ||
      current.track?.track_id !== origin.track?.track_id
    )
      return;
    const active = () => this.isConnected && playback(this)?.key === current.key;
    try {
      await send(this.hass, current, action, value, () => {
        const latest = playback(this);
        return (
          this.isConnected &&
          latest?.key === current.key &&
          latest.can(action) &&
          latest.track?.track_id === current.track?.track_id
        );
      });
      if (!active()) return;
      if (current.target)
        this.dispatchEvent(new CustomEvent('command-done', { bubbles: true, composed: true }));
      return true;
    } catch (error) {
      if (active())
        this._toast({
          detail: {
            type: 'error',
            message: error?.message || tr(this.hass, 'Не удалось выполнить команду', 'Command failed'),
          },
        });
    }
  }

  get shownPosition() {
    return this.renderRoot.querySelector('sberstack-deck-nowplaying')?.shownPosition;
  }

  render() {
    const p = this._player;
    const cover = !this._broken && p?.cover;
    const classes = ['stage', this.compact && 'compact', this._idle && 'idle', p?.pair_id && 'pair']
      .filter(Boolean)
      .join(' ');
    const notice = this._notice;
    const placeholder = this.entity
      ? tr(this.hass, 'Плеер недоступен', 'Player unavailable')
      : tr(this.hass, 'Выберите плеер', 'Select a player');
    return html`
      <div class="root" @toast=${this._toast} style=${`--sb-glow:${this._glow}`}>
        <div
          class=${classes}
          @pointermove=${this._wake}
          @pointerdown=${this._wake}
          @touchstart=${this._wake}
          @focusin=${this._wake}
          @focusout=${this._wake}
          @keydown=${this._wake}
        >
          <div class="art ${cover ? '' : 'empty'}">
            ${
              cover
                ? html`<img
                    src=${cover}
                    alt=""
                    referrerpolicy="no-referrer"
                    @load=${this._onCoverLoad}
                    @error=${(e) => {
                      if (e.currentTarget.src === this._player?.cover) this._broken = true;
                    }}
                  />`
                : nothing
            }
          </div>
          <div class="veil"></div>
          <div class="head">
            <slot name="output">
              ${
                p
                  ? html`<div class="brand">
                      <span class="dot ${p.connected ? '' : 'off'}"></span>
                      <span class="nm" title=${p.name}>${p.name}</span>
                    </div>`
                  : nothing
              }
            </slot>
          </div>
          ${
            notice
              ? html`<div class="notice" role=${notice.type === 'error' ? 'alert' : 'status'}>
                  ${notice.message}
                </div>`
              : nothing
          }
          ${cover ? nothing : html`<div class="empty-icon">${icon('music')}</div>`}
          <div class="glass">
            ${
              !p
                ? html`<div class="placeholder">${placeholder}</div>`
                : html`
                    <sberstack-deck-nowplaying
                      .hass=${this.hass}
                      .state=${p}
                      @seek=${({ detail }) => this._command(detail.state, 'seek', Math.round(detail.value))}
                    ></sberstack-deck-nowplaying>
                    ${
                      !p.connected
                        ? nothing
                        : html`<sberstack-deck-controls
                            .hass=${this.hass}
                            .state=${p}
                            @zvuk-identified=${this._identified}
                            .zvuk=${!!this.modules?.zvuk}
                            .navigation=${this._art?.navigation}
                            .command=${this._command}
                          ></sberstack-deck-controls>`
                    }
                  `
            }
          </div>
        </div>
      </div>
    `;
  }
}
define('sberstack-deck', Deck);
