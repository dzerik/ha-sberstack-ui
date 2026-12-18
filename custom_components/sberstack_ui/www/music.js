const q = new URL(import.meta.url).search;
const { html, css, base, controls, define, LitElement, nothing, icon } = await import('./ui.js' + q);
const { styles } = await import('./music-style.js' + q);
const { tr, issue, isZvukStream } = await import('./card-config.js' + q);
const { modulesFor } = await import('./model.js' + q);
await import('./sound/hardware.js' + q);
const features = {
  media_play: 16384,
  media_pause: 1,
  media_previous_track: 16,
  media_next_track: 32,
  media_seek: 2,
  volume_set: 4,
  volume_mute: 8,
};

function lyricPreferences(key) {
  const options = {};
  if (!key) return options;
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    if (saved?.fallback === true) options.fallback = true;
    if (saved?.estimated === true) options.estimated = true;
  } catch {
    // Missing or blocked storage never grants consent.
  }
  return options;
}

function position(state) {
  const a = state.attributes;
  const elapsed =
    state.state === 'playing' ? Math.max(0, Date.now() - Date.parse(a.media_position_updated_at)) || 0 : 0;
  return Math.min(
    a.media_duration || Infinity,
    Math.max(0, (Number(a.media_position) || 0) + elapsed / 1000),
  );
}

// The display registry does not contain config_entry_id. Never guess a speaker by its name.
export async function destination(hass, id) {
  const pair = hass.states[id]?.attributes.pair_id;
  if (pair) return { pair_id: pair };
  const record = await hass.callWS({ type: 'config/entity_registry/get', entity_id: id });
  if (record?.entity_id !== id || record.platform !== 'sboom_ha' || !record.config_entry_id)
    throw Error('Missing target');
  return { entry_id: record.config_entry_id };
}

define(
  'sberstack-music-block',
  class extends LitElement {
    static properties = {
      hass: { attribute: false },
      config: { attribute: false },
      kind: { attribute: false },
      busy: { state: true },
      error: { state: true },
      lyrics: { state: true },
      lyricOptions: { state: true },
    };
    static styles = [
      base,
      controls,
      styles,
      css`
        .lyric-options summary {
          padding-block: 8px;
          color: var(--_accent);
          cursor: pointer;
        }
        .lyric-options label {
          min-height: 36px;
        }
        .lyric-options small {
          margin-inline-start: 22px;
        }
      `,
    ];
    get id() {
      return this.config?.entity;
    }
    get state() {
      return this.hass?.states?.[this.id];
    }
    get attrs() {
      return this.state?.attributes ?? {};
    }
    get native() {
      return this.hass?.entities?.[this.id]?.platform === 'sboom_ha';
    }
    t(ru, en) {
      return tr(this.hass, ru, en);
    }
    connectedCallback() {
      super.connectedCallback();
      window.addEventListener('storage', this.syncLyrics);
      window.addEventListener('sberstack-lyrics-change', this.syncLyrics);
      this.requestUpdate();
    }
    disconnectedCallback() {
      super.disconnectedCallback();
      window.removeEventListener('storage', this.syncLyrics);
      window.removeEventListener('sberstack-lyrics-change', this.syncLyrics);
      this.preferenceKey = null;
      clearInterval(this.timer);
      this.timer = null;
      this.identity = null;
    }
    key() {
      return JSON.stringify([
        this.kind,
        this.hass?.user?.id,
        this.hass?.user?.is_admin,
        this.id,
        this.hass?.entities?.[this.id]?.device_id,
        this.attrs.pair_id,
        this.kind === 'lyrics' ? this.attrs.media_content_id : null,
        this.kind === 'lyrics' && !this.native && [this.lyricOptions?.fallback, this.lyricOptions?.estimated],
        this.kind === 'speaker' && modulesFor(this.hass).sberhome,
      ]);
    }
    willUpdate() {
      const owner = this.kind === 'lyrics' && !this.native && this.hass?.user?.id;
      const preferenceKey = owner ? 'sberstack.lyrics.' + owner : null;
      if (preferenceKey !== this.preferenceKey) {
        this.preferenceKey = preferenceKey;
        this.lyricOptions = lyricPreferences(preferenceKey);
      }
      const key = this.key();
      if (key !== this.identity) {
        this.identity = key;
        this.revision = (this.revision ?? 0) + 1;
        this.busy = false;
        this.error = false;
        this.lyrics = null;
        if (
          this.kind === 'lyrics' &&
          this.attrs.media_content_id &&
          (this.native || isZvukStream(this.attrs.media_content_id))
        )
          this.loadLyrics();
      }
      const tick =
        this.kind === 'lyrics' &&
        this.state?.state === 'playing' &&
        this.attrs.media_position_updated_at &&
        this.isConnected;
      if (tick && !this.timer) this.timer = setInterval(() => this.requestUpdate(), 160);
      if (!tick && this.timer) {
        clearInterval(this.timer);
        this.timer = null;
      }
    }
    updated() {
      const line = this.shadowRoot.querySelector('.line.active');
      if (line && line !== this.line) {
        const list = line.parentElement;
        list.scrollTop +=
          line.getBoundingClientRect().top - list.getBoundingClientRect().top - list.clientHeight * 0.35;
      }
      this.line = line;
    }
    async perform(work, done) {
      if (this.busy || !this.state || issue(this.hass, this.kind, this.config)) return;
      const revision = this.revision;
      const current = () =>
        this.isConnected &&
        this.revision === revision &&
        this.identity === this.key() &&
        !issue(this.hass, this.kind, this.config);
      if (!current()) return;
      this.busy = true;
      this.error = false;
      try {
        const result = await work(current);
        if (current()) done?.(result);
      } catch {
        if (current()) this.error = true;
      } finally {
        if (current()) this.busy = false;
      }
    }
    can(action) {
      return Boolean(this.attrs.supported_features & features[action]) && this.state?.state !== 'unknown';
    }
    command(action, args = {}) {
      if (!this.can(action)) return;
      return this.perform(() =>
        this.hass.callService('media_player', action, { entity_id: this.id, ...args }),
      );
    }
    volume() {
      if (!this.can('volume_set') || !Number.isFinite(this.attrs.volume_level)) return nothing;
      const v = Math.round(this.attrs.volume_level * 100);
      return html`<label class="volume"
        >${this.t('Громкость', 'Volume')}<input
          type="range"
          min="0"
          max="100"
          .value=${String(v)}
          @input=${(e) => (e.target.nextElementSibling.value = e.target.value + '%')}
          @change=${(e) => this.command('volume_set', { volume_level: e.target.valueAsNumber / 100 })}
        /><output>${v}%</output></label
      >`;
    }
    loadLyrics() {
      const track_id = String(this.attrs.media_content_id);
      this.perform(
        async (current) => {
          if (!this.native)
            return this.hass.callWS({
              type: 'zvuk/current',
              player: this.id,
              lyrics: true,
              ...this.lyricOptions,
            });
          const target = await destination(this.hass, this.id);
          if (current()) return this.hass.callWS({ type: 'sboom/lyrics', ...target, track_id });
        },
        (r) => {
          if (this.native ? String(r?.track_id) === track_id : r?.track_id && Array.isArray(r.lines))
            this.lyrics = r;
        },
      );
    }
    syncLyrics = (event) => {
      const key = event.type === 'storage' ? event.key : event.detail;
      if (this.preferenceKey && (key === null || key === this.preferenceKey))
        this.lyricOptions = lyricPreferences(this.preferenceKey);
    };
    changeLyrics(option, enabled) {
      if (!this.preferenceKey || this.identity !== this.key()) return;
      const options = { ...this.lyricOptions };
      if (enabled) options[option] = true;
      else delete options[option];
      this.lyricOptions = options;
      try {
        localStorage.setItem(this.preferenceKey, JSON.stringify(options));
        window.dispatchEvent(new CustomEvent('sberstack-lyrics-change', { detail: this.preferenceKey }));
      } catch {
        // Keep this choice only in the open card.
      }
    }
    lyricSettings() {
      if (this.native || !this.hass.user?.id || !isZvukStream(this.attrs.media_content_id)) return nothing;
      return html`<details class="lyric-options">
        <summary>${this.t('Настройки караоке', 'Karaoke settings')}</summary>
        <label
          ><input
            type="checkbox"
            aria-describedby="lrclib-consent"
            .checked=${!!this.lyricOptions?.fallback}
            @change=${(e) => this.changeLyrics('fallback', e.target.checked)}
          />${this.t('Искать текст в LRCLIB', 'Look up lyrics on LRCLIB')}</label
        >
        <small id="lrclib-consent"
          >${this.t(
            'Если нет синхронного текста, в LRCLIB отправятся название трека, исполнитель, альбом и длительность.',
            'If timed lyrics are missing, the track title, artist, album and duration will be sent to LRCLIB.',
          )}</small
        >
        <label
          ><input
            type="checkbox"
            .checked=${!!this.lyricOptions?.estimated}
            @change=${(e) => this.changeLyrics('estimated', e.target.checked)}
          />${this.t('Приблизительно подсвечивать слова', 'Estimate word timing')}</label
        >
      </details>`;
    }
    karaoke() {
      const lines = this.lyrics?.lines ?? [];
      const offset = Number(this.lyrics?.offset) || 0;
      const time = position(this.state) + offset;
      const active = lines.findLastIndex((l) => Number.isFinite(l.start) && l.start <= time);
      return html`<b>${this.attrs.media_title}</b><small>${this.attrs.friendly_name}</small>
        ${this.lyricSettings()}
        ${
          this.lyrics?.source === 'LRCLIB'
            ? html`<small>${this.t('Источник · LRCLIB', 'Source · LRCLIB')}</small>`
            : nothing
        }
        ${
          lines.some((line) => line.timing === 'estimated')
            ? html`<small>${this.t('Время слов приблизительное', 'Estimated word timing')}</small>`
            : nothing
        }
        ${!lines.length && !this.busy && !this.error ? this.t('Текст недоступен', 'Lyrics unavailable') : nothing}
        <div class="verses">
          ${lines.map((l, i) => {
            const seek = Math.max(0, Math.floor(l.start - offset));
            const enabled =
              Number.isFinite(l.start) &&
              this.can('media_seek') &&
              seek <= (this.attrs.media_duration || Infinity);
            return html`<button
              class=${i === active ? 'line active' : 'line'}
              ?disabled=${!enabled}
              @click=${() => this.command('media_seek', { seek_position: seek })}
            >
              ${i === active && l.words?.length ? l.words.map((w) => (time >= w.start && time < w.end ? html`<mark>${w.text}</mark>` : w.text)) : l.text}
            </button>`;
          })}
        </div>`;
    }
    speaker() {
      const a = this.attrs;
      const manage = this.hass.user?.is_admin && this.native;
      return html`<b>${a.friendly_name || this.id}</b>${this.volume()}
        <div class="actions">
          ${this.can('volume_mute') ? html`<button @click=${() => this.command('volume_mute', { is_volume_muted: !a.is_volume_muted })}>${a.is_volume_muted ? this.t('Вернуть звук', 'Unmute') : this.t('Без звука', 'Mute')}</button>` : nothing}
        </div>
        ${manage ? html`<sberstack-speaker-hardware .hass=${this.hass} .entity=${this.id} .pair=${a.pair_id}></sberstack-speaker-hardware>` : nothing}`;
    }
    render() {
      if (!this.state) return nothing;
      const content = {
        lyrics: this.karaoke,
        speaker: this.speaker,
      }[this.kind];
      return html`${content.call(this)}
      ${this.error ? html`<sberstack-state kind="error" .message=${this.t('Не удалось выполнить запрос. Проверьте подключение и доступ.', 'Request failed. Check connection and permissions.')}></sberstack-state>` : nothing}
      ${this.busy ? html`<sberstack-state kind="busy" .message=${this.t('Загрузка…', 'Loading…')}></sberstack-state>` : nothing}`;
    }
  },
);
