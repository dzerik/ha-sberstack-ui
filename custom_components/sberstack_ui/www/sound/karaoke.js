const q = new URL(import.meta.url).search;
const { LitElement, html, css, base, controls, define, icon, nothing, unsafeCSS } = await import(
  '../ui.js' + q
);
const { createLyrics, lyricCSS } = await import('../vendor/lyra.js' + q);
const { songModel, positionMs, cueAt } = await import('./lyric-time.js' + q);
const { styles } = await import('./karaoke-style.js' + q);

const fullIcon = 'M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5';
const minusIcon = 'M5 12h14';
const closeIcon = 'M5 5l14 14M19 5 5 19';
const textIcon = 'M4 5h16M4 10h12M4 15h16M4 20h9';
const storageEvent = 'sberstack-timing-change';

function readOffset(key) {
  try {
    const n = Number(localStorage.getItem(key));
    if (Number.isInteger(n) && Math.abs(n) <= 5000) return n;
  } catch {
    /* Storage can be disabled in an embedded browser. */
  }
  return 0;
}

// Keep each singer's area fixed. Measure only when the text or the available
// space changes, never during the sweep.
function fitPhrase(el) {
  el.style.removeProperty('font-size');
  const fits = () => el.firstElementChild.offsetHeight <= el.clientHeight && el.scrollWidth <= el.clientWidth;
  if (!el.clientWidth || fits()) return;
  let low = 12,
    high = Math.floor(parseFloat(getComputedStyle(el).fontSize));
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    el.style.fontSize = mid + 'px';
    if (fits()) low = mid;
    else high = mid - 1;
  }
  el.style.fontSize = low + 'px';
}

define(
  'sberstack-karaoke',
  class extends LitElement {
    static properties = {
      player: { attribute: false },
      song: { attribute: false },
      owner: { attribute: false },
      locale: { attribute: false },
      seekable: { type: Boolean },
      cover: { attribute: false },
      sing: { state: true },
      big: { state: true },
      adjust: { state: true },
      offset: { state: true },
      cue: { state: true },
    };
    static styles = [
      base,
      controls,
      css`
        ${unsafeCSS(lyricCSS)}
      `,
      styles,
    ];

    t(ru, en) {
      return this.locale?.startsWith('ru') ? ru : en;
    }
    get shift() {
      return Math.round((Number(this.song?.offset) || 0) * 1000) + this.offset;
    }
    get time() {
      return positionMs(this.player, this.shift);
    }
    get attrs() {
      return this.player?.attributes ?? {};
    }
    get timed() {
      return this.model.timing !== 'none';
    }
    get singing() {
      return this.timed && (this.big || this.sing);
    }

    connectedCallback() {
      super.connectedCallback();
      window.addEventListener('storage', this.sync);
      window.addEventListener(storageEvent, this.sync);
      document.addEventListener('visibilitychange', this.resume);
      document.addEventListener('fullscreenchange', this.fullscreenChanged);
      this.observer = new IntersectionObserver(([entry]) => {
        this.visible = entry.isIntersecting;
        this.resume();
      });
      this.observer.observe(this);
      this.fit = new ResizeObserver((entries) => {
        for (const { target } of entries) if (target.isConnected) fitPhrase(target);
      });
      this.requestUpdate();
    }
    disconnectedCallback() {
      super.disconnectedCallback();
      window.removeEventListener('storage', this.sync);
      window.removeEventListener(storageEvent, this.sync);
      document.removeEventListener('visibilitychange', this.resume);
      document.removeEventListener('fullscreenchange', this.fullscreenChanged);
      this.observer.disconnect();
      this.fit.disconnect();
      cancelAnimationFrame(this.frameId);
      this.dispose();
      this.closeScreen();
    }
    dispose() {
      this.reader?.destroy();
      this.reader = this.loaded = null;
      this.boundRows = this.rows = null;
    }
    sync = (e) => {
      const key = e.type === 'storage' ? e.key : e.detail;
      if (this.key && (key === this.key || key === null)) this.offset = readOffset(this.key);
    };
    calibrate(value) {
      this.offset = Math.max(-5000, Math.min(5000, value));
      if (!this.key) return;
      try {
        localStorage.setItem(this.key, String(this.offset));
        window.dispatchEvent(new CustomEvent(storageEvent, { detail: this.key }));
      } catch {
        /* Keep this offset for the lifetime of the card. */
      }
    }
    willUpdate(changed) {
      const key =
        this.owner && this.player?.entity_id
          ? JSON.stringify(['sberstack.timing', this.owner, this.player.entity_id])
          : null;
      if (key !== this.key) {
        this.key = key;
        this.offset = key ? readOffset(key) : 0;
      }
      if (!this.model || changed.has('song') || this.duration !== this.attrs.media_duration) {
        this.duration = this.attrs.media_duration;
        this.model = songModel(this.song?.lines, this.duration);
      }
      if (this.singing) {
        const next = cueAt(this.model.lines, this.time);
        if (
          next.index !== this.cue?.index ||
          next.rest !== this.cue?.rest ||
          next.count !== this.cue?.count ||
          next.instrumental !== this.cue?.instrumental
        )
          this.cue = next;
      }
    }
    updated(changed) {
      if (!this.isConnected) return;
      if (this.big && this.song && this.artSong !== this.song) {
        this.artSong = this.song;
        if (!this.cover) this.dispatchEvent(new CustomEvent('need-artwork'));
      }
      const mount = this.shadowRoot.querySelector('.reader');
      if (!mount) this.dispose();
      else {
        if (!this.reader) {
          this.reader = createLyrics({
            mount,
            getPos: () => this.time,
            onSeek: (time) => this.seek(time),
            settings: {
              timingOffsetMs: 0,
              depthBlur: false,
              letterWave: false,
              entrance: false,
              background: false,
              glow: false,
              userIdleMs: 6500,
              graceMs: 0,
            },
          });
        }
        if (this.loaded !== this.model) {
          this.reader.load(this.model);
          this.loaded = this.model;
          this.rows = Array.from(mount.querySelectorAll('.lyra-line'));
        }
        if (this.rows !== this.boundRows || this.canSeek !== this.seekable) {
          this.boundRows = this.rows;
          this.canSeek = this.seekable;
          this.rows.forEach((row, i) => {
            row.setAttribute('role', this.seekable ? 'button' : 'paragraph');
            row.tabIndex = this.seekable ? 0 : -1;
            row.onkeydown = (e) => {
              if (this.seekable && (e.key === 'Enter' || e.key === ' ')) {
                e.preventDefault();
                this.seek(this.model.lines[i].start);
              }
            };
          });
        }
        mount.querySelector('.lyra-resume').textContent = this.t('К текущей строке', 'Back to current line');
      }
      if (['big', 'sing', 'song', 'cue', 'adjust'].some((key) => changed.has(key)) || !this.segments) {
        this.fit.disconnect();
        for (const line of this.shadowRoot.querySelectorAll('.sing-line')) {
          fitPhrase(line);
          this.fit.observe(line);
        }
        this.segments = this.shadowRoot.querySelectorAll('.current .segment');
      }
      this.resume();
    }
    seek(time) {
      const seconds = Math.max(0, time - this.shift) / 1000;
      if (this.seekable && Number.isFinite(seconds) && seconds <= (this.duration || Infinity))
        this.dispatchEvent(new CustomEvent('seek-line', { detail: seconds }));
    }
    resume = () => {
      cancelAnimationFrame(this.frameId);
      if (!this.isConnected || document.hidden || (this.visible === false && !this.big)) return;
      const pos = this.time;
      if (this.reader && Math.abs(pos - this.lastPos) > 800) this.reader.resync();
      this.draw(performance.now());
    };
    // Update only the active sweep on a frame. Lit is needed on line/cue changes.
    draw = (now) => {
      if (!this.isConnected || !this.timed) return;
      const time = this.time;
      if (this.singing) {
        const cue = cueAt(this.model.lines, time);
        if (cue.index !== this.cue.index || cue.rest !== this.cue.rest || cue.count !== this.cue.count) {
          this.cue = cue;
          return;
        }
        for (const el of this.segments) {
          const s = el.segment;
          const progress = Math.min(1, Math.max(0, (time - s.start) / (s.end - s.start)));
          if (progress === el.progress) continue;
          el.progress = progress;
          el.style.setProperty('--swept', (100 * progress).toFixed(2) + '%');
        }
      } else this.reader?.frame(time, now, Math.min(60, now - (this.lastFrame ?? now)));
      this.lastFrame = now;
      this.lastPos = time;
      const playing =
        this.player?.state === 'playing' && Number.isFinite(Date.parse(this.attrs.media_position_updated_at));
      if (playing || now < this.until) this.frameId = requestAnimationFrame(this.draw);
    };
    browse() {
      this.until = performance.now() + 7800;
      this.resume();
    }
    openScreen() {
      const dialog = this.shadowRoot.querySelector('dialog');
      this.big = true;
      dialog.showModal();
      const screen = dialog.querySelector('.cinema');
      // Keep the modal as a viewport fallback in embedded HA browsers.
      try {
        screen.requestFullscreen?.().catch(() => {});
      } catch {
        /* Unsupported. */
      }
    }
    fullscreenChanged = () => {
      const screen = this.shadowRoot.querySelector('.cinema');
      if (screen && this.shadowRoot.fullscreenElement === screen) this.nativeFull = true;
      else if (this.nativeFull) this.closeScreen();
    };
    closeScreen() {
      this.nativeFull = false;
      if (this.shadowRoot?.fullscreenElement) document.exitFullscreen().catch(() => {});
      this.shadowRoot?.querySelector('dialog[open]')?.close();
      this.big = false;
    }
    timing() {
      const label = this.t('Синхронизация', 'Sync');
      const earlier = this.t('Показать на 100 мс раньше', 'Show 100 ms earlier');
      const later = this.t('Показать на 100 мс позже', 'Show 100 ms later');
      const reset = this.t('Сбросить поправку', 'Reset timing');
      return html`<button
          class="tool"
          aria-label=${label}
          title=${label}
          aria-expanded=${String(!!this.adjust)}
          @click=${() => (this.adjust = !this.adjust)}
        >
          ${icon('settings')}
        </button>
        ${
          this.adjust
            ? html`<div class="adjustment">
                <small>${this.t('Текст относительно звука', 'Text relative to audio')}</small>
                <div class="adjust-controls">
                  <button
                    title=${later}
                    aria-label=${later}
                    ?disabled=${this.offset <= -5000}
                    @click=${() => this.calibrate(this.offset - 100)}
                  >
                    ${icon('', minusIcon)}
                  </button>
                  <output>${this.offset > 0 ? '+' : ''}${this.offset} ${this.t('мс', 'ms')}</output>
                  <button
                    title=${earlier}
                    aria-label=${earlier}
                    ?disabled=${this.offset >= 5000}
                    @click=${() => this.calibrate(this.offset + 100)}
                  >
                    ${icon('plus')}
                  </button>
                  <button title=${reset} aria-label=${reset} @click=${() => this.calibrate(0)}>
                    ${icon('refresh')}
                  </button>
                </div>
              </div>`
            : nothing
        }`;
    }
    phrase(line, current) {
      const side = line.align === 'end' ? 'right' : line.align === 'start' ? 'left' : '';
      return html`<button
        class=${current ? 'sing-line current' : 'sing-line'}
        data-side=${side}
        aria-label=${line.text}
        ?disabled=${!this.seekable}
        @click=${() => this.seek(line.start)}
      >
        <span dir="auto"
          >${
            line.words.length
              ? line.words.map(
                  (word, i) =>
                    html`${i ? ' ' : ''}<span class="segment" .segment=${word}>${word.text}</span>`,
                )
              : line.text
          }</span
        >
      </button>`;
    }
    duet() {
      const { index, rest, count, instrumental } = this.cue;
      const lines = this.model.lines;
      const active = rest ? null : lines[index];
      const next = lines[index + 1];
      const cue = count
        ? html`<strong class="count" aria-live="polite">${count}</strong>`
        : instrumental
          ? html`<div class="interval">
              <span class="beats" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span>
              ${index < 0 ? this.t('Вступление', 'Intro') : this.t('Проигрыш', 'Instrumental')}
            </div>`
          : nothing;
      return html`<div class="duet" ?data-paused=${this.player?.state !== 'playing'}>
        ${[0, 1].map((slot) => {
          const now = slot === (index & 1);
          const line = now ? active : next;
          return html`<div class="slot">${line ? this.phrase(line, now) : now ? cue : nothing}</div>`;
        })}
      </div>`;
    }
    display() {
      if (!this.model.lines.length) return nothing;
      if (!this.timed)
        return html`<div class="plain" tabindex="0">
          ${this.model.lines.map((l) => html`<p>${l.text}</p>`)}
        </div>`;
      if (this.singing) return this.duet();
      return html`<div
        class="reader"
        ?data-seek=${this.seekable}
        @wheel=${this.browse}
        @pointerdown=${this.browse}
        @click=${this.browse}
      ></div>`;
    }
    render() {
      const full = this.t('На весь экран', 'Full screen');
      const exit = this.t('Выйти из полноэкранного режима', 'Exit full screen');
      const title = this.attrs.media_title || this.song?.title;
      const player = this.attrs.friendly_name;
      const singing = !!this.sing && this.timed;
      return html` <div class="caption"><b>${title}</b><small>${player}</small></div>
        <div class="toolbar">
          <button aria-pressed=${String(!singing)} @click=${() => (this.sing = false)}>
            ${icon('', textIcon)}${this.t('Текст', 'Lyrics')}
          </button>
          <button aria-pressed=${String(singing)} ?disabled=${!this.timed} @click=${() => (this.sing = true)}>
            ${icon('lyrics')}${this.t('Караоке', 'Karaoke')}
          </button>
          ${this.big || !this.timed ? nothing : this.timing()}
          <button
            class="tool expand"
            title=${full}
            aria-label=${full}
            ?disabled=${!this.model.lines.length}
            @click=${this.openScreen}
          >
            ${icon('', fullIcon)}
          </button>
        </div>
        <slot></slot>
        ${this.big ? nothing : this.display()}
        <dialog
          aria-label=${this.t('Караоке', 'Karaoke')}
          @cancel=${this.closeScreen}
          @close=${this.closeScreen}
        >
          <div class="cinema">
            ${
              this.big
                ? html`
                    ${this.cover ? html`<img class="wash" alt="" referrerpolicy="no-referrer" src=${this.cover} />` : nothing}
                    <header>
                      <div class="caption">
                        <b>${title}</b
                        ><small>${[this.attrs.media_artist, player].filter(Boolean).join(' · ')}</small>
                      </div>
                      ${this.timed ? this.timing() : nothing}
                      <button class="tool exit" title=${exit} aria-label=${exit} @click=${this.closeScreen}>
                        ${icon('', closeIcon)}
                      </button>
                    </header>
                    ${this.model.lines.length ? this.display() : html`<p>${this.t('Нет текста', 'No lyrics')}</p>`}
                  `
                : nothing
            }
          </div>
        </dialog>`;
    }
  },
);
