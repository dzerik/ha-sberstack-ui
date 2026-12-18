const q = new URL(import.meta.url).search;
const { html, css, base, controls, define, LitElement, nothing, icon, brand, formatPosition } = await import(
  './ui.js' + q
);
const { tr, choices, outputs, outputGroups, playbackFor, availablePlayer, isZvukStream } = await import(
  './card-config.js' + q
);
const { outputMemory, sources, recordSource, queueSource, queueOrigin } = await import('./outputs.js' + q);
const { modulesFor } = await import('./model.js' + q);
const { speakerOrder } = await import('./sound/music.js' + q);
const { destination } = await import('./music.js' + q);
const { style } = await import('./stage-style.js' + q);
await import('./sound/automation.js'+q);
const labels = {
  catalog: ['Каталог', 'Discover'],
  library: ['Библиотека', 'Library'],
  queue: ['Очередь', 'Queue'],
  radio: ['Подбор', 'Radio'],
  spoken: ['Книги', 'Books'],
  lyrics: ['Караоке', 'Lyrics'],
  speaker: ['Колонка', 'Speaker'],
  history: ['История', 'History'],
  tools: ['Инструменты', 'Tools'],
};
const icons = { catalog: 'search', speaker: 'devices' };
const tags = { deck: './deck/index.js', explorer: './sound/explorer.js', library: './sound/library.js' };
const load = async (key) => import(tags[key] + q);

// Share only within a single HA connection, user and resolved speaker address.
const feeds = new WeakMap();
async function subscribeSpeaker(hass, address, listener) {
  const connection = hass.connection;
  if (!feeds.has(connection)) feeds.set(connection, new Map());
  const channels = feeds.get(connection);
  const key = JSON.stringify([hass.user?.id, hass.user?.is_admin, address]);
  let feed = channels.get(key);
  if (!feed) {
    feed = { listeners: new Set() };
    channels.set(key, feed);
    feed.ready = Promise.resolve().then(() =>
      connection.subscribeMessage(
        (event) => {
          if (event?.terminated || event?.topology_changed) {
            if (channels.get(key) === feed) channels.delete(key);
          } else feed.snapshot = event;
          for (const receive of feed.listeners) receive(event);
        },
        { type: 'sboom/subscribe', ...address },
      ),
    );
  }
  feed.listeners.add(listener);
  if (feed.snapshot) listener(feed.snapshot);
  let stop;
  try {
    stop = await feed.ready;
  } catch (error) {
    if (channels.get(key) === feed) channels.delete(key);
    feed.listeners.delete(listener);
    throw error;
  }
  return () => {
    if (!feed.listeners.delete(listener) || feed.listeners.size) return;
    if (channels.get(key) === feed) channels.delete(key);
    return stop();
  };
}

define(
  'sberstack-stage',
  class extends LitElement {
    static properties = {
      hass: { attribute: false },
      modules: { attribute: false },
      entity: { attribute: false },
      mode: {},
      compact: { type: Boolean },
      disabled: { type: Boolean },
      selectable: { type: Boolean },
      origin: { state: true },
      saved: { state: true },
      restoring: { state: true },
      playing: { state: true },
      remaining: { state: true },
      resume: { state: true },
      moving: { state: true },
      transferKey: { state: true },
      recipient: { state: true },
      section: { state: true },
      broken: { state: true },
      snapshot: { state: true },
      address: { state: true },
      tools: { state: true },
      automation: { state: true },
      targets: { state: true },
      transcode: { state: true },
    };
    static styles = [base, controls, style];
    constructor() {
      super();
      this.mode = 'panel';
      this.section = 'catalog';
      this.targets = [];
      this.loaded = new Set();
    }
    get providers() {
      if (this.modules) return this.modules;
      const modules = modulesFor(this.hass);
      return {
        ...modules,
        sboom_ha: modules.sboom_ha || this.native,
        zvuk: modules.zvuk || !!this.hass?.services?.zvuk?.play_track,
      };
    }
    get native() {
      return this.hass?.entities?.[this.entity]?.platform === 'sboom_ha';
    }
    get full() {
      return this.mode === 'panel';
    }
    get available() {
      const p = this.providers,
        caps = playbackFor(this.hass, this.entity, p);
      return [
        'catalog',
        ...(p.zvuk ? ['library'] : []),
        ...(p.zvuk ? ['spoken'] : []),
        ...(caps.local ? ['queue'] : []),
        ...(caps.playable ? ['radio'] : []),
        ...(caps.playable ? ['lyrics'] : []),
        ...(caps.local ? ['speaker'] : []),
        ...(p.zvuk || caps.local ? ['history'] : []),
        ...(caps.playable ? ['tools'] : []),
      ];
    }
    get key() {
      const h = this.hass;
      return JSON.stringify([
        h?.user?.id,
        h?.user?.is_admin,
        this.entity,
        this.native,
        playbackFor(h, this.entity, this.providers).playable,
        h?.states?.[this.entity]?.attributes.pair_id,
        h?.entities?.[this.entity]?.device_id,
        h?.connection?.connected,
        this.providers.sboom_ha,
        this.providers.zvuk,
      ]);
    }
    t(ru, en) {
      return tr(this.hass, ru, en);
    }
    connectedCallback() {
      super.connectedCallback();
      this.requestUpdate();
    }
    disconnectedCallback() {
      this.release();
      super.disconnectedCallback();
    }
    release() {
      this.saved = null;
      this.restoring = false;
      this.owner = null;
      this.playing = null;
      this.identifiedStream = null;
      clearTimeout(this.emptyFrame);
      this.emptyFrame = this.stationFrame = null;
      this.moving = this.transferKey = null;
      clearInterval(this.positionTimer);
      clearTimeout(this.retry);
      this.retry = null;
      const unsub = this.unsubscribe;
      this.unsubscribe = null;
      if (unsub)
        Promise.resolve()
          .then(() => unsub())
          .catch(() => {});
    }
    init() {
      this.release();
      this.snapshot = this.address = this.tools = null;
      this.targets = [];
      this.transcode = false;
      const h = this.hass,
        id = this.entity,
        key = this.key;
      this.owner = { key, connection: h.connection };
      const caps = playbackFor(h, id, this.providers);
      if (!caps.local) {
        if (caps.playable && this.providers.zvuk && this.mode !== 'music') this.readSaved(this.owner, id);
        return;
      }
      const owner = this.owner;
      const live = () =>
        this.isConnected &&
        this.owner === owner &&
        key === this.key &&
        this.hass.connection === owner.connection;
      const retry = () => {
        if (live())
          this.retry = setTimeout(() => {
            if (live()) this.init();
          }, 4000);
      };
      const read = async () => {
        const address = await destination(h, id);
        if (!live()) return;
        this.address = address;
        const update = (state) => {
          if (!live() || !state) return;
          if (state.topology_changed || state.terminated) {
            this.release();
            this.address = null;
            this.snapshot = null;
            this.requestUpdate();
            return;
          }
          if ((state.pair_id || null) !== (address.pair_id || null)) return;
          this.snapshot = state;
        };
        const fallback = async () => {
          try {
            if (live()) update(await h.callWS({ type: 'sboom/state', ...address }));
          } finally {
            retry();
          }
        };
        if (this.mode !== 'player' && h.connection) {
          this.saveTools = async (patch) => {
            if (!live()) return false;
            try {
              const tools = await h.callWS({ type: 'sboom/tools', ...address, ...patch });
              if (!live()) return false;
              this.tools = tools;
              return true;
            } catch {
              return false;
            }
          };
          this.saveTools();
          h.callWS({ type: 'sboom/devices' })
            .then((d) => {
              if (live()) this.targets = [...d.devices, ...d.pairs].map((x) => ({ ...x, label: x.name }));
            })
            .catch(() => {});
        }
        if (h.connection?.subscribeMessage) {
          try {
            const stop = await subscribeSpeaker(h, address, update);
            if (live()) this.unsubscribe = stop;
            else await stop();
          } catch {
            await fallback();
          }
        } else if (h.connection) await fallback();
      };
      if (h.connection || h.states[id].attributes.pair_id || this.mode === 'music')
        read().catch(() => {
          if (!this.retry) retry();
        });
    }
    identify(event) {
      event.stopPropagation();
      const { detail } = event;
      if (detail.player === this.entity && this.identifiedStream && this.isConnected) this.playing = detail;
    }
    syncPlaying() {
      const state = this.hass.states?.[this.entity];
      const media = state?.attributes.media_content_id;
      const nativeId = this.snapshot?.track?.track_id ?? media;
      if (this.native) {
        const id = String(nativeId ?? '');
        if (this.playing?.id !== id) this.playing = /^\d+$/.test(id) ? { id } : null;
        return;
      }
      // Match the deck's guard against short, empty Yandex Station reports.
      if (
        (this.playing || this.stationFrame) &&
        !media &&
        state?.state === 'paused' &&
        !state.attributes.media_duration &&
        this.hass.entities?.[this.entity]?.platform === 'yandex_station'
      ) {
        this.emptyFrame ??= setTimeout(() => {
          this.playing = null;
          this.identifiedStream = null;
          this.emptyFrame = this.stationFrame = null;
          this.requestUpdate();
        }, 3000);
        return;
      }
      clearTimeout(this.emptyFrame);
      this.emptyFrame = null;
      this.stationFrame =
        this.hass.entities?.[this.entity]?.platform === 'yandex_station' && this.stream
          ? { ...state.attributes }
          : null;
      const stream =
        this.providers.zvuk && ['playing', 'paused'].includes(state?.state) && isZvukStream(media)
          ? media
          : null;
      if (this.identifiedStream === stream) return;
      this.identifiedStream = stream;
      if (stream) this.saved = null;
      this.playing = null;
      // A standalone catalogue has no deck to identify the stream.
      if (this.mode === 'music' && stream) {
        const owner = this.owner,
          player = this.entity;
        this.hass
          .callWS({ type: 'zvuk/current', player })
          .then((track) => {
            if (this.owner === owner && this.identifiedStream === stream && track?.track_id)
              this.playing = {
                id: String(track.track_id),
                index: track.index,
                entryId: track.entry_id,
                source: track.source,
              };
          })
          .catch(() => {});
      }
    }
    willUpdate(changed) {
      if (!this.hass) return;
      if (changed.has('hass') && changed.get('hass')?.user?.id !== this.hass.user?.id)
        this.section = 'catalog';
      if (
        changed.has('entity') ||
        (changed.get('hass')?.user?.id !== this.hass.user?.id && changed.has('hass')) ||
        !this.memory
      ) {
        this.memory = outputMemory(this.hass);
        this.origin = sources(this.hass, this.entity)[0];
        if (this.returnSpeaker && this.returnSpeaker === this.entity && this.available.includes('queue'))
          this.section = 'queue';
        this.returnSpeaker = null;
        this.resume = null;
      }
      if (!this.available.includes(this.section)) this.section = 'catalog';
      if (this.owner?.key !== this.key || this.owner?.connection !== this.hass?.connection) this.init();
      this.syncPlaying();
      if (this.transferKey && this.transferKey !== this.visibleStream) this.transferKey = null;
      const add = (key) => {
        if (!this.loaded.has(key)) {
          this.loaded.add(key);
          load(key).catch(() => {
            this.broken = true;
          });
        }
      };
      if (this.mode !== 'music') add('deck');
      if (this.mode !== 'player') add('explorer');
      if (this.section !== 'catalog') add('library');
    }
    notify(detail) {
      if (detail?.message)
        this.renderRoot.querySelector('sberstack-toast')?.show(detail.message, detail.type, 3400);
    }
    choose(entity) {
      if (!this.disabled) this.dispatchEvent(new CustomEvent('output-changed', { detail: entity }));
    }
    updated(changed) {
      if (changed.has('transferKey')) {
        clearInterval(this.positionTimer);
        if (this.transferKey) this.positionTimer = setInterval(() => this.requestUpdate(), 1000);
      }
      const picker = this.renderRoot.querySelector('.picker select');
      if (picker && picker.value !== (this.entity || '')) picker.value = this.entity || '';
    }
    outputOptions(opts) {
      const h = this.hass,
        recent = this.memory.recent,
        playing = [],
        previous = [],
        remaining = [];
      const option = ([id, name]) =>
        html`<option value=${id} ?selected=${id === this.entity}>
          ${name}${opts.some(([other, label]) => id !== other && label === name) ? ' · ' + id : ''}
        </option>`;
      for (const [first, cast] of outputGroups(h, opts)) {
        const [id, name] = first;
        if (cast) {
          remaining.push(
            html`<optgroup label=${name}>
              <option value=${id} ?selected=${id === this.entity}>
                ${name} · SBoom${h.states[id].state === 'playing' ? ' ▶' : ''}
              </option>
              <option value=${cast[0]} ?selected=${cast[0] === this.entity}>
                ${name} · SberCast${h.states[cast[0]].state === 'playing' ? ' ▶' : ''}
              </option>
            </optgroup>`,
          );
        } else if (h.states[id].state === 'playing') playing.push(first);
        else if (recent.includes(id)) previous.push(first);
        else remaining.push(option(first));
      }
      previous.sort(([a], [b]) => recent.indexOf(a) - recent.indexOf(b));
      return html`${playing.length ? html`<optgroup label=${this.t('Сейчас играет', 'Now playing')}>${playing.map(option)}</optgroup>` : nothing}
      ${previous.length ? html`<optgroup label=${this.t('Недавние', 'Recent')}>${previous.map(option)}</optgroup>` : nothing}
      ${remaining}`;
    }
    picker() {
      const h = this.hass,
        opts = this.full
          ? outputs(h, this.providers)
          : choices(h, 'player').filter(([id]) => availablePlayer(h, id));
      const name =
        h.states[this.entity]?.attributes.friendly_name || opts.find(([id]) => id === this.entity)?.[1];
      const caption = html`<span class="output-caption" title=${this.entity || ''}>
        <strong
          >${this.entity ? name || this.t('Медиаплеер', 'Media player') : this.t('Выберите плеер', 'Choose player')}</strong
        >
        ${this.entity ? html`<small>${this.entity}</small>` : nothing}
      </span>`;
      return html`<div class="bar" slot="output">
        ${
          !this.full && !this.selectable
            ? html`<div class="picker pinned">${icon('devices')}${caption}</div>`
            : html`<label class="picker"
                >${icon('devices')}${caption}<select
                  ?disabled=${this.disabled}
                  @change=${(e) => this.choose(e.target.value)}
                  aria-label=${this.full ? this.t('Сущность', 'Entity') : this.t('Куда воспроизводить', 'Play on')}
                  title=${[name, this.entity].filter(Boolean).join(' · ') || this.t('Куда воспроизводить', 'Play on')}
                >
                  <option value="" ?selected=${!this.entity}>
                    ${this.t('Выберите плеер', 'Choose player')}
                  </option>
                  ${this.outputOptions(opts)}</select
                >${icon('arrow')}</label
              >`
        }
        ${this.showTransfer ? html`<button class="switch send" ?data-inactive=${!this.visibleStream && !this.moving} aria-label=${this.t('Передать', 'Transfer')} title=${this.transferHint} aria-description=${this.transferHint} ?disabled=${this.disabled || !!this.moving} @click=${this.openTransfer}>${icon(this.moving ? 'busy' : 'transfer')}<span>${this.moving ? this.t('Передаю…', 'Moving…') : this.t('Передать', 'Transfer')}</span></button>` : nothing}
        ${this.providers.zvuk ? html`<span class="provider" role="status">${brand('music', 19)}${this.t('Zvuk доступен', 'Zvuk available')}</span>` : nothing}
        ${this.full && this.providers.zvuk && !this.native && this.entity && this.section === 'catalog' ? html`<button class="switch" aria-label="Перекодировать в MP3" aria-pressed=${String(!!this.transcode)} title="Перекодировать в MP3 через FFmpeg" @click=${() => (this.transcode = !this.transcode)}>MP3</button>` : nothing}
        ${this.full && h.user.is_admin ? html`<button class="cards" title=${this.t('Карточки', 'Cards')} aria-label=${this.t('Карточки', 'Cards')} @click=${() => this.dispatchEvent(new CustomEvent('configure-card'))}>${icon('cards')}<span>${this.t('Карточки', 'Cards')}</span></button>` : nothing}
      </div>`;
    }
    // Only the presentation can bridge a brief empty Station report. A
    // confirmation must use this.stream, which always reads the live state.
    get visibleStream() {
      return this.stream || (this.emptyFrame && this.stationFrame?.media_content_id);
    }
    get showTransfer() {
      const current = this.hass.states?.[this.entity];
      return (
        this.moving ||
        (this.providers.zvuk &&
          (!this.native || current?.attributes.provider === 'zvuk') &&
          (this.hass.entities?.[this.entity]?.platform === 'yandex_station' ||
            ['playing', 'paused'].includes(current?.state)) &&
          playbackFor(this.hass, this.entity, this.providers).playable)
      );
    }
    get transferHint() {
      if (this.visibleStream) return this.t('Передать с текущей позиции', 'Transfer from current position');
      const current = this.hass.states?.[this.entity];
      if (current?.state === 'paused' && (this.native || isZvukStream(current.attributes.media_content_id)))
        return this.t('Возобновите воспроизведение Zvuk для передачи.', 'Resume Zvuk playback to transfer.');
      if (isZvukStream(current?.attributes.media_content_id) || current?.attributes.provider === 'zvuk')
        return this.t('Передача с этого устройства недоступна.', 'This player cannot transfer playback.');
      return this.t(
        'Для передачи запустите трек из каталога Zvuk.',
        'To transfer playback, start a track from the Zvuk catalogue.',
      );
    }
    get stream() {
      const current = this.hass.states?.[this.entity];
      if (!this.providers.zvuk || current?.state !== 'playing') return null;
      const a = current.attributes,
        cap = playbackFor(this.hass, this.entity, this.providers);
      if (!cap.playable || !(a.supported_features & (4096 | 1)) || (a.stereo_pair_active && !cap.pair))
        return null;
      const media = a.media_content_id;
      if (cap.local)
        return a.provider === 'zvuk' && (!a.media_source || a.media_source === 'MUSIC') && /^\d+$/.test(media)
          ? String(media)
          : null;
      return isZvukStream(media) ? media : null;
    }
    destinations() {
      const h = this.hass,
        device = h.entities?.[this.entity]?.device_id;
      return outputs(h, this.providers).filter(([id]) => {
        const { state, attributes: a } = h.states[id],
          entry = h.entities[id];
        return (
          id !== this.entity &&
          (!device || entry.device_id !== device) &&
          !(
            entry.platform === 'music_assistant' &&
            h.devices?.[entry.device_id]?.identifiers?.some(
              ([domain, ref]) =>
                domain === 'music_assistant' && ref.startsWith('media_player.') && h.entities[ref],
            )
          ) &&
          ['idle', 'off', 'standby', 'paused'].includes(state) &&
          (!a.stereo_pair_active || a.pair_id) &&
          !a.stereo_playback_blocked &&
          (!!(a.supported_features & 2) || ['cast', 'yandex_station'].includes(entry.platform))
        );
      });
    }
    speakerOrder(stream) {
      return speakerOrder(this.hass, this.entity, stream, destination);
    }
    async openTransfer() {
      if (!this.visibleStream) {
        this.notify({ type: 'info', message: this.transferHint });
        return;
      }
      const stream = (this.transferKey = this.visibleStream);
      const request = (this.transferPreview = {});
      this.remaining = this.native ? null : [];
      this.recipient = null;
      await this.updateComplete;
      this.renderRoot.querySelector('dialog.transfer')?.showModal();
      if (this.native) {
        const ids = await this.speakerOrder(stream);
        if (this.transferKey === stream && request === this.transferPreview) this.remaining = ids;
      }
    }
    async transfer(destination, stream) {
      const owner = this.owner,
        player = this.entity,
        h = this.hass,
        origin = this.currentOrigin();
      const valid = () =>
        this.isConnected &&
        this.owner === owner &&
        this.stream === stream &&
        this.destinations().some(([id]) => id === destination);
      if (this.disabled || this.moving || !stream || !valid()) return;
      this.renderRoot.querySelector('dialog.transfer')?.close();
      this.moving = destination;
      try {
        const command = { type: 'zvuk/queue', action: 'transfer', player, destination };
        if (this.native) {
          command.track_id = stream;
          if (h.entities[destination].platform !== 'sboom_ha' && this.remaining?.length) {
            const latest = await this.speakerOrder(stream);
            if (!valid()) return;
            if (latest.join(',') !== this.remaining.join(',')) throw { code: 'speaker_order_changed' };
            command.track_ids = latest;
            Object.assign(
              command,
              queueSource(origin || { kind: 'sboom', title: this.t('Очередь колонки', 'Speaker queue') }),
            );
          }
        } else {
          const status = await h.callWS({ type: 'zvuk/queue', action: 'status', player });
          if (!valid()) return;
          if (status.revision) command.revision = status.revision;
          else {
            const current = await h.callWS({ type: 'zvuk/current', player });
            if (!valid()) return;
            if (!current?.track_id) throw Error('missing');
            command.track_id = current.track_id;
          }
        }
        await h.callWS(command);
        if (this.isConnected && this.owner === owner) {
          if (origin) recordSource(this, origin, destination);
          else if (command.track_ids) {
            recordSource(
              this,
              {
                kind: 'queue',
                section: 'queue',
                title: this.t('Очередь колонки', 'Speaker queue'),
                track: command.track_id,
                speaker: player,
              },
              destination,
            );
          }
          if (this.full || this.selectable) this.choose(destination);
          this.notify({
            type: 'success',
            message:
              this.t('Воспроизведение передано на ', 'Playback moved to ') +
              (h.states[destination].attributes.friendly_name || destination),
          });
        }
      } catch (error) {
        if (this.isConnected && this.owner === owner)
          this.notify({
            type: 'error',
            message: this.t(
              {
                transfer_busy: 'Приёмник уже занят. Выберите другой плеер.',
                transfer_unsupported: 'Передача с текущей позиции недоступна на этом устройстве.',
                transfer_unconfirmed:
                  'Приёмник не подтвердил трек или позицию. Исходный плеер не останавливали.',
                speaker_order_changed: 'Очередь изменилась. Откройте передачу заново.',
                queue_changed: 'Трек изменился. Откройте список ещё раз.',
                not_connected: 'Для внешнего плеера подключите профиль Zvuk.',
              }[error?.code] || 'Перенос не подтверждён. Проверьте оба плеера.',
              'Transfer unconfirmed. Check both players.',
            ),
          });
      } finally {
        if (this.owner === owner) this.moving = null;
      }
    }
    transferMenu() {
      const stream = this.transferKey;
      if (!stream || stream !== this.visibleStream) return nothing;
      const a = this.stationFrame ?? this.hass.states[this.entity].attributes;
      const position =
        Number.isFinite(a.media_position) && a.media_position >= 0
          ? (this.renderRoot.querySelector('sberstack-deck')?.shownPosition ?? a.media_position)
          : null;
      const options = position == null ? [] : this.destinations();
      const chosen = options.find(([id]) => id === this.recipient);
      const preview = this.native && chosen && this.hass.entities[chosen[0]].platform !== 'sboom_ha';
      return html`<dialog
        class="transfer"
        aria-labelledby="move-title"
        @close=${() => (this.transferKey = null)}
      >
        <h2 id="move-title">${this.t('Передать воспроизведение', 'Transfer playback')}</h2>
        <p>
          ${[a.media_artist, a.media_title].filter(Boolean).join(' · ') || this.t('Текущий трек', 'Current track')}<br />
          <strong
            >${a.friendly_name || this.entity}
            ${position == null ? '' : '· ' + formatPosition(position)}</strong
          >
        </p>
        ${
          options.length
            ? html`<div role="radiogroup" aria-label=${this.t('Куда передать', 'Destination')}>
                  ${options.map(
                    ([id, name]) =>
                      html`<label>
                        <input
                          type="radio"
                          name="receiver"
                          .checked=${id === chosen?.[0]}
                          @change=${() => (this.recipient = id)}
                        />
                        ${this.hass.entities[id].platform === 'sboom_ha' ? brand('speaker') : icon('devices')}<span
                          >${name}</span
                        ></label
                      >`,
                  )}
                </div>
                ${
                  preview
                    ? html`<p role="status">
                        ${
                          this.remaining === null
                            ? this.t('Проверяю очередь колонки…', 'Checking playback order…')
                            : this.remaining.length
                              ? this.t('Следующих треков в HA · ', 'Following tracks in HA · ') +
                                (this.remaining.length - 1)
                              : this.t('Передам только текущий трек.', 'Only the current track will move.')
                        }
                      </p>`
                    : nothing
                }
                <p>
                  ${this.t('Текущий плеер остановится, когда новый подтвердит трек и позицию.', 'The current player stops once the receiver confirms the track and position.')}
                </p>`
            : html`<p>
                ${position == null ? this.t('Плеер не сообщает позицию трека.', 'Position unavailable.') : this.t('Нет свободных плееров с поддержкой перемотки.', 'No idle players with seek support.')}
              </p>`
        }
        <footer>
          <button @click=${(e) => e.target.closest('dialog').close()}>${this.t('Отмена', 'Cancel')}</button>
          ${
            options.length
              ? html`<button
                  class="primary"
                  ?disabled=${!this.stream || !chosen || this.disabled || !!this.moving || (preview && this.remaining === null)}
                  @click=${() => this.transfer(chosen[0], stream)}
                >
                  ${this.t('Подтвердить', 'Confirm')}
                </button>`
              : nothing
          }
        </footer>
      </dialog>`;
    }
    async returnTo(source) {
      if (!source || !this.available.includes(source.section)) return;
      this.resume = { ...source };
      this.section = source.section;
      const entity = this.entity;
      await this.updateComplete;
      if (entity !== this.entity) return;
      if (source.section === 'catalog')
        await this.renderRoot.querySelector('sberstack-explorer')?.returnTo(source);
      if (entity === this.entity)
        this.renderRoot.querySelector('.right')?.scrollIntoView({ block: 'nearest' });
    }
    async readSaved(owner, player) {
      if (!['idle', 'standby', 'off', 'paused'].includes(this.hass.states?.[player]?.state)) return;
      try {
        const result = await this.hass.callWS({ type: 'zvuk/recovery', player });
        if (
          this.owner === owner &&
          player === this.entity &&
          result?.restorable &&
          result.revision &&
          !this.identifiedStream
        )
          this.saved = result;
      } catch {
        /* A guest without a stored session can still browse. */
      }
    }
    async recover(action) {
      const owner = this.owner,
        saved = this.saved,
        player = this.entity;
      if (!saved || this.restoring || this.disabled) return;
      this.restoring = true;
      try {
        await this.hass.callWS({ type: 'zvuk/queue', action, player, revision: saved.revision });
        if (this.owner === owner) {
          if (action === 'restore') this.origin = this.currentOrigin();
          this.saved = null;
        }
      } catch {
        if (this.owner === owner) {
          this.notify({
            type: 'error',
            message: this.t(
              'Не удалось восстановить сеанс. Проверьте плеер и профиль Zvuk.',
              'Check your player and Zvuk profile.',
            ),
          });
          this.saved = null;
          this.readSaved(owner, player);
        }
      } finally {
        if (this.owner === owner) this.restoring = false;
      }
    }
    recovery() {
      const saved = this.saved,
        state = this.hass?.states?.[this.entity];
      if (!saved || !['idle', 'standby', 'off', 'paused'].includes(state?.state)) return nothing;
      const title = saved.source?.title || this.t('Трек', 'Track') + ' ' + (saved.index + 1);
      const position =
        saved.position && !(state.attributes.supported_features & 2)
          ? this.t('с начала', 'from start')
          : formatPosition(saved.position);
      const close = this.t('Забыть сохранённое воспроизведение', 'Forget saved playback');
      return html`<div class="recovery">
        <button
          class="return-source"
          ?disabled=${this.restoring || this.disabled}
          @click=${() => this.recover('restore')}
        >
          ${this.t('Продолжить', 'Resume')} · <strong>${title}</strong> · ${position}</button
        ><button
          ?disabled=${this.restoring || this.disabled}
          title=${close}
          aria-label=${close}
          @click=${() => this.recover('clear')}
        >
          ${icon('close')}
        </button>
      </div>`;
    }
    currentOrigin() {
      const src = queueOrigin(this.playing?.source || this.saved?.source);
      if (
        !src ||
        (this.origin?.kind === src.kind && this.origin.id === src.id && this.origin.title === src.title)
      )
        return this.origin || src;
      return src;
    }
    sourceLink() {
      const src = this.currentOrigin();
      if (
        this.full &&
        src?.section === 'queue' &&
        src.speaker &&
        src.speaker !== this.entity &&
        playbackFor(this.hass, src.speaker, this.providers).local
      ) {
        const name = this.hass.states[src.speaker].attributes.friendly_name || src.speaker;
        return html`<button
          class="return-source"
          ?disabled=${this.disabled}
          @click=${() => {
            this.returnSpeaker = src.speaker;
            this.choose(src.speaker);
          }}
        >
          ${this.t('Открыть очередь', 'Open queue')} · <strong>${name}</strong> ↗
        </button>`;
      }
      if (!src || !this.available.includes(src.section)) return nothing;
      return html`<button
        class="return-source"
        title=${this.t('Последний запуск с этого выхода', 'Last start on this output')}
        aria-label=${this.t('Вернуться к списку · ', 'Return to list · ') + src.title}
        @click=${() => this.returnTo(src)}
      >
        ${this.t('Последний запуск', 'Last played')} · <strong>${src.title}</strong> ↗
      </button>`;
    }
    deck() {
      return html`<sberstack-deck
        @zvuk-identified=${this.identify}
        ?panel=${this.full}
        .hass=${this.hass}
        .entity=${this.entity}
        .snapshot=${this.snapshot}
        .address=${this.address}
        .modules=${this.providers}
        .compact=${this.compact}
        >${this.full || this.selectable || this.showTransfer ? this.picker() : nothing}</sberstack-deck
      >`;
    }
    catalogue() {
      return html`<sberstack-explorer
        .playing=${this.playing}
        .hass=${this.hass}
        .entity=${this.entity}
        .modules=${this.providers}
        .snapshot=${this.snapshot}
        .address=${this.address}
        .targets=${this.targets}
        .tools=${this.tools}
        .saveTools=${this.saveTools}
        .transcode=${this.transcode}
        @section-change=${(e) => {
          if (this.full && this.available.includes(e.detail)) this.section = e.detail;
        }}
      ></sberstack-explorer>`;
    }
    detail() {
      const section = this.section;
      if (section === 'catalog') return nothing;
      if (['speaker', 'lyrics'].includes(section)) {
        if (!this.native && section === 'speaker')
          return html`<sberstack-state message="Выберите колонку или стереопару SBoom"></sberstack-state>`;
        return html`<sberstack-music-block
          .kind=${section}
          .config=${{ entity: this.entity }}
          .hass=${this.hass}
        ></sberstack-music-block>`;
      }
      return html`<sberstack-library
        .playing=${this.playing}
        .modules=${this.providers}
        .entity=${this.entity}
        .section=${section}
        .resume=${this.resume?.section === section ? this.resume : null}
        @return-source=${(e) => this.returnTo(e.detail)}
        .hass=${this.hass}
        @output-changed=${(e) => this.choose(e.detail)}
      ></sberstack-library>`;
    }
    render() {
      if (!this.hass) return nothing;
      if (this.broken)
        return html`<sberstack-state
          kind="error"
          message="Не удалось загрузить плеер. Обновите страницу."
        ></sberstack-state>`;
      const items = this.available.map((id) => ({
        id,
        icon: icons[id] || id,
        label: id === 'catalog' && !this.providers.zvuk ? this.t('Поиск', 'Search') : this.t(...labels[id]),
      }));
      return html`<div
        class=${this.full ? 'scene' : 'inline'}
        @zvuk-automation=${(e) => {
          if (this.providers.zvuk && this.hass.services?.zvuk?.play) {
            e.stopPropagation();
            this.automation = e.detail || {};
          }
        }}
        @play-origin=${(e) => {
          if (e.detail.entity === this.entity) {
            this.origin = e.detail.source;
            this.saved = null;
          }
        }}
        @toast=${(e) => this.notify(e.detail)}
      >
        ${
          this.full
            ? html` <sberstack-tabs
                .icons=${true}
                .label=${this.t('Музыка', 'Music')}
                .items=${items}
                .current=${this.section}
                @sberstack-tab=${(e) => {
                  if (e.target === e.currentTarget) {
                    this.resume = null;
                    this.section = e.detail.id;
                  }
                }}
              >
                <div slot=${this.section} class="surface">
                  <section class="left">${this.deck()}${this.recovery()}${this.sourceLink()}</section>
                  <section class="right">
                    <div ?hidden=${this.section !== 'catalog'}>${this.catalogue()}</div>
                    ${this.detail()}
                  </section>
                </div>
              </sberstack-tabs>`
            : this.mode === 'music'
              ? this.catalogue()
              : html`${this.deck()}${this.recovery()}`
        }
        ${this.automation ? html`<sberstack-automation .hass=${this.hass} .modules=${this.providers}
          .entity=${this.entity} .item=${this.automation}
          @dismiss=${()=>this.automation=null}></sberstack-automation>` : nothing}
        ${this.transferMenu()}
        <sberstack-toast></sberstack-toast>
      </div>`;
    }
  },
);
