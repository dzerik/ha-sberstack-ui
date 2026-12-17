const q = new URL(import.meta.url).search;
const { html, css, base, controls, define, LitElement, nothing, icon } = await import('./ui.js' + q);
const { styles } = await import('./music-style.js' + q);
const { tr, issue } = await import('./card-config.js' + q);
const { modulesFor } = await import('./model.js' + q);
const features = {
  media_play: 16384,
  media_pause: 1,
  media_previous_track: 16,
  media_next_track: 32,
  media_seek: 2,
  volume_set: 4,
  volume_mute: 8,
};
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
      bt: { state: true },
      eq: { state: true },
    };
    static styles = [base, controls, styles];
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
      this.requestUpdate();
    }
    disconnectedCallback() {
      super.disconnectedCallback();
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
        this.kind === 'speaker' && modulesFor(this.hass).sberhome,
      ]);
    }
    willUpdate() {
      const key = this.key();
      if (key !== this.identity) {
        this.identity = key;
        this.revision = (this.revision ?? 0) + 1;
        this.busy = false;
        this.error = false;
        this.lyrics = this.bt = this.eq = null;
        if (this.kind === 'lyrics' && this.attrs.media_content_id && this.native) this.loadLyrics();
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
          const target = await destination(this.hass, this.id);
          if (current()) return this.hass.callWS({ type: 'sboom/lyrics', ...target, track_id });
        },
        (r) => {
          if (String(r?.track_id) === track_id) this.lyrics = r;
        },
      );
    }
    karaoke() {
      const lines = this.lyrics?.lines ?? [];
      const offset = Number(this.lyrics?.offset) || 0;
      const time = position(this.state) + offset;
      const active = lines.findLastIndex((l) => Number.isFinite(l.start) && l.start <= time);
      return html`<b>${this.attrs.media_title}</b><small>${this.attrs.friendly_name}</small>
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
    bluetooth(action = 'status', device) {
      if (!this.hass.user?.is_admin || this.attrs.pair_id) return;
      this.perform(
        async (current) => {
          const target = await destination(this.hass, this.id);
          if (current() && target.entry_id)
            return this.hass.callWS({
              type: 'sboom/bluetooth',
              action,
              ...target,
              ...(device ? { mac_address: device.mac } : {}),
            });
        },
        (r) => (this.bt = r?.paired ?? []),
      );
    }
    equalizer() {
      if (!modulesFor(this.hass).sberhome || this.attrs.pair_id) return;
      this.perform(
        async (current) => {
          const target = await destination(this.hass, this.id);
          if (!current()) return;
          const { devices } = await this.hass.callWS({ type: 'sboom/devices' });
          const serial = devices.find((d) => d.entry_id === target.entry_id)?.serial;
          if (!current() || !serial || devices.filter((d) => d.serial === serial).length !== 1) return [];
          const { settings } = await this.hass.callWS({ type: 'sberhome/staros/list' });
          return (settings[serial] ?? []).filter(
            (s) => s.eq_group && s.entity_id && this.hass.entities?.[s.entity_id]?.platform === 'sberhome',
          );
        },
        (r) => (this.eq = r),
      );
    }
    speaker() {
      const a = this.attrs;
      const manage = this.hass.user?.is_admin && !a.pair_id;
      return html`<b>${a.friendly_name || this.id}</b>${this.volume()}
        <div class="actions">
          ${this.can('volume_mute') ? html`<button @click=${() => this.command('volume_mute', { is_volume_muted: !a.is_volume_muted })}>${a.is_volume_muted ? this.t('Вернуть звук', 'Unmute') : this.t('Без звука', 'Mute')}</button>` : nothing}
          ${manage ? html`<button @click=${() => this.bluetooth()}>Bluetooth</button>` : nothing}
          ${manage && modulesFor(this.hass).sberhome ? html`<button @click=${this.equalizer}>${this.t('Эквалайзер', 'Equalizer')}</button>` : nothing}
        </div>
        ${manage && this.bt?.length === 0 ? this.t('Нет сопряжённых устройств', 'No paired devices') : nothing}
        ${manage ? this.bt?.map((d) => html`<div class="row"><span>${d.name || d.mac}</span><button ?disabled=${this.busy} @click=${() => this.bluetooth(d.connected ? 'disconnect' : 'connect', d)}>${d.connected ? this.t('Отключить', 'Disconnect') : this.t('Подключить', 'Connect')}</button></div>`) : nothing}
        ${manage && this.eq?.length === 0 ? this.t('Нет доступных полос', 'No accessible bands') : nothing}
        ${
          manage
            ? this.eq?.map((s) => {
                const state = this.hass.states[s.entity_id];
                if (!state || this.hass.entities?.[s.entity_id]?.platform !== 'sberhome') return nothing;
                return html`<button
                  class="result"
                  @click=${() => this.dispatchEvent(new CustomEvent('hass-more-info', { detail: { entityId: s.entity_id }, bubbles: true, composed: true }))}
                >
                  ${s.name} · ${state.state}
                </button>`;
              })
            : nothing
        } `;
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
