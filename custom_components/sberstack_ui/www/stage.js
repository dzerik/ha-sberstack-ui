const q = new URL(import.meta.url).search;
const { html, css, base, controls, define, LitElement, nothing, icon } = await import('./ui.js' + q);
const { tr, choices, outputs, outputGroups, playbackFor, availablePlayer } = await import(
  './card-config.js' + q
);
const { outputMemory, sources, recordSource } = await import('./outputs.js' + q);
const { modulesFor } = await import('./model.js' + q);
const { destination } = await import('./music.js' + q);
const { style } = await import('./stage-style.js' + q);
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
      resume: { state: true },
      moving: { state: true },
      section: { state: true },
      broken: { state: true },
      snapshot: { state: true },
      address: { state: true },
      tools: { state: true },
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
      this.owner = null;
      this.moving = null;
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
      if (!playbackFor(h, id, this.providers).local) return;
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
        this.resume = null;
      }
      if (!this.available.includes(this.section)) this.section = 'catalog';
      if (this.owner?.key !== this.key || this.owner?.connection !== this.hass?.connection) this.init();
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
    updated() {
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
      return html`<div class="bar" slot="output">
        <label class="picker"
          >${icon('devices')}<select
            ?disabled=${this.disabled}
            @change=${(e) => this.choose(e.target.value)}
            aria-label=${this.full ? this.t('Сущность', 'Entity') : this.t('Куда воспроизводить', 'Play on')}
            title=${this.t('Куда воспроизводить', 'Play on')}
          >
            <option value="" ?selected=${!this.entity}>${this.t('Выберите плеер', 'Choose player')}</option>
            ${this.outputOptions(opts)}</select
          >${icon('arrow')}</label
        >
        ${this.providers.zvuk ? html`<span class="provider" role="status"><i></i>${this.t('Zvuk доступен', 'Zvuk available')}</span>` : nothing}
        ${this.full && this.providers.zvuk && !this.native && this.entity && this.section === 'catalog' ? html`<button class="switch" aria-label="Перекодировать в MP3" aria-pressed=${String(!!this.transcode)} title="Перекодировать в MP3 через FFmpeg" @click=${() => (this.transcode = !this.transcode)}>MP3</button>` : nothing}
        ${this.full && h.user.is_admin ? html`<button class="cards" title=${this.t('Карточки', 'Cards')} aria-label=${this.t('Карточки', 'Cards')} @click=${() => this.dispatchEvent(new CustomEvent('configure-card'))}>${icon('cards')}<span>${this.t('Карточки', 'Cards')}</span></button>` : nothing}
      </div>`;
    }
    get stream() {
      const current = this.hass.states?.[this.entity];
      if (
        !this.full ||
        !playbackFor(this.hass, this.entity, this.providers).stream ||
        current.state !== 'playing' ||
        !(current.attributes.supported_features & 1024)
      )
        return null;
      const media = current.attributes.media_content_id;
      if (typeof media !== 'string') return null;
      try {
        return new URL(media, location.href).pathname === '/api/zvuk/stream.mp3' ? media : null;
      } catch {
        return null;
      }
    }
    destinations() {
      const h = this.hass,
        device = h.entities?.[this.entity]?.device_id;
      return outputs(h, this.providers).filter(
        ([id]) =>
          id !== this.entity &&
          playbackFor(h, id, this.providers).stream &&
          (!device || h.entities[id].device_id !== device) &&
          !['playing', 'buffering'].includes(h.states[id].state),
      );
    }
    async transfer(destination, stream) {
      const owner = this.owner,
        player = this.entity,
        h = this.hass;
      const valid = () =>
        this.isConnected &&
        this.owner === owner &&
        this.stream === stream &&
        this.destinations().some(([id]) => id === destination);
      if (this.disabled || this.moving || !stream || !valid()) return;
      this.moving = destination;
      try {
        const status = await h.callWS({ type: 'zvuk/queue', action: 'status', player });
        if (!valid()) return;
        if (!status.revision) throw Error('missing');
        await h.callWS({
          type: 'zvuk/queue',
          action: 'transfer',
          player,
          destination,
          revision: status.revision,
        });
        if (this.isConnected && this.owner === owner) {
          if (this.origin) recordSource(this, this.origin, destination);
          this.choose(destination);
        }
      } catch {
        if (this.isConnected && this.owner === owner)
          this.notify({
            type: 'error',
            message: this.t(
              'Перенос не подтверждён. Проверьте оба плеера.',
              'Transfer unconfirmed. Check both players.',
            ),
          });
      } finally {
        if (this.owner === owner) this.moving = null;
      }
    }
    transferMenu() {
      const stream = this.stream;
      if (!stream) return nothing;
      const destinations = this.destinations();
      if (!destinations.length) return nothing;
      const source = this.hass.states[this.entity].attributes.friendly_name || this.entity;
      return html`<details class="transfer">
        <summary>${this.t('Перенести воспроизведение', 'Transfer playback')}</summary>
        ${destinations.map(
          ([id, name]) =>
            html`<div>
              <span>${name}</span>
              <sberstack-confirm
                .hass=${this.hass}
                .label=${this.t('Перенести сюда', 'Move here')}
                .target=${name + ' · ' + id}
                .requestKey=${stream}
                .disabled=${!!this.moving || this.disabled}
                .message=${this.t('После подтверждения запуска новый плеер заменит текущий выход', 'After playback starts, the new player will replace') + ' «' + source + '». ' + this.t('Без перемотки трек начнётся сначала.', 'Without seek, the track starts over.')}
                @sberstack-confirm=${() => this.transfer(id, stream)}
              ></sberstack-confirm>
            </div>`,
        )}
      </details>`;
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
    sourceLink() {
      const src = this.origin;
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
        ?panel=${this.full}
        .hass=${this.hass}
        .entity=${this.entity}
        .snapshot=${this.snapshot}
        .address=${this.address}
        .modules=${this.providers}
        .compact=${this.compact}
        >${this.full || this.selectable ? this.picker() : nothing}</sberstack-deck
      >`;
    }
    catalogue() {
      return html`<sberstack-explorer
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
        @play-origin=${(e) => {
          if (e.detail.entity === this.entity) this.origin = e.detail.source;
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
                  <section class="left">${this.deck()}${this.sourceLink()}${this.transferMenu()}</section>
                  <section class="right">
                    <div ?hidden=${this.section !== 'catalog'}>${this.catalogue()}</div>
                    ${this.detail()}
                  </section>
                </div>
              </sberstack-tabs>`
            : this.mode === 'music'
              ? this.catalogue()
              : this.deck()
        }
        <sberstack-toast></sberstack-toast>
      </div>`;
    }
  },
);
