const q = new URL(import.meta.url).search;
const { html, css, base, controls, define, LitElement, nothing, icon } = await import('./ui.js' + q);
const { tr, choices, outputs, playbackFor } = await import('./card-config.js' + q);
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
        ...(caps.local && p.zvuk ? ['spoken'] : []),
        ...(caps.local ? ['queue'] : []),
        ...(caps.playable ? ['radio'] : []),
        ...(caps.local ? ['lyrics', 'speaker', 'history', 'tools'] : []),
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
      clearTimeout(this.retry);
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
            const stop = await h.connection.subscribeMessage(update, { type: 'sboom/subscribe', ...address });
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
      if (this.full && this.entity && !playbackFor(this.hass, this.entity, this.providers).playable)
        this.choose('');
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
    picker() {
      const h = this.hass,
        opts = this.full ? outputs(h, this.providers) : choices(h, 'player');
      return html`<div class="bar" slot="output">
        <label class="picker"
          >${icon('devices')}<select
            ?disabled=${this.disabled}
            @change=${(e) => this.choose(e.target.value)}
            aria-label=${this.full ? this.t('Сущность', 'Entity') : this.t('Куда воспроизводить', 'Play on')}
            title=${this.t('Куда воспроизводить', 'Play on')}
          >
            <option value="" ?selected=${!this.entity}>${this.t('Выберите плеер', 'Choose player')}</option>
            ${opts.map(([id, name]) => html`<option value=${id} ?selected=${id === this.entity}>${name}${opts.some(([other, label]) => id !== other && label === name) ? ' · ' + id : ''}</option>`)}</select
          >${icon('arrow')}</label
        >
        ${this.providers.zvuk ? html`<span class="provider" role="status"><i></i>${this.t('Звук подключён', 'Zvuk connected')}</span>` : nothing}
        ${this.full && this.providers.zvuk && !this.native && this.entity && this.section === 'catalog' ? html`<button class="switch" aria-label="Перекодировать в MP3" aria-pressed=${String(!!this.transcode)} title="Перекодировать в MP3 через FFmpeg" @click=${() => (this.transcode = !this.transcode)}>MP3</button>` : nothing}
        ${this.full && h.user.is_admin ? html`<button class="cards" title=${this.t('Карточки', 'Cards')} aria-label=${this.t('Карточки', 'Cards')} @click=${() => this.dispatchEvent(new CustomEvent('configure-card'))}>${icon('cards')}<span>${this.t('Карточки', 'Cards')}</span></button>` : nothing}
      </div>`;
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
        if (!this.native)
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
      return html`<div class=${this.full ? 'scene' : 'inline'} @toast=${(e) => this.notify(e.detail)}>
        ${
          this.full
            ? html` <sberstack-tabs
                .icons=${true}
                .label=${this.t('Музыка', 'Music')}
                .items=${items}
                .current=${this.section}
                @sberstack-tab=${(e) => {
                  if (e.target === e.currentTarget) this.section = e.detail.id;
                }}
              >
                <div slot=${this.section} class="surface">
                  <section class="left">${this.deck()}</section>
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
