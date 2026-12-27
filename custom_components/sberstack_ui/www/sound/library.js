await import('./menu.js' + new URL(import.meta.url).search);
const v = new URL(import.meta.url).search;
const {requestAutomation, automationIcon, flowAutomation}=await import('./automation.js'+v);
const { html, css, formatPosition, base, controls, define, LitElement, nothing, icon } = await import(
  '../ui.js' + v
);
const { destination } = await import('../music.js' + v);
const { playbackFor } = await import('../card-config.js' + v);
const { personal, suggestions, recommendationStyles } = await import('./recommendations.js' + v);
const { recordSource, sources, queueSource } = await import('../outputs.js' + v);
const { musicItem, sequenceFrom, playZvukTrack, isCurrent } = await import('./music.js' + v);
await Promise.all(
  ['../kit', './account', './actions', './tools', './history', './tile', './track-row', './zvuk-actions'].map(
    (x) => import(x + '.js' + v),
  ),
);
const kinds = {
  tracks: ['Треки', 'track'],
  artists: ['Исполнители', 'artist'],
  releases: ['Альбомы', 'release'],
  playlists: ['Плейлисты', 'playlist'],
  books: ['Книги', 'book'],
  podcasts: ['Подкасты', 'podcast'],
  items: ['Выпуски и главы', 'episode'],
};
const errors = {
  atlas_unavailable: 'Атлас вкуса пока недоступен для этого профиля.',
  resume_unconfirmed: 'Плеер не подтвердил перемотку. Проверьте позицию главы.',
  invalid_wave: 'Проверьте параметры потока.',
  invalid_prompt: 'Проверьте описание ГигаМикса.',
  not_connected: 'Подключите профиль Zvuk в «Библиотеке».',
  expired: 'Обновите профиль в «Библиотеке».',
  unauthorized: 'Нет доступа к плееру.',
  account_changed: 'Профиль изменился. Обновите список.',
  queue_changed: 'Очередь изменилась. Обновите список.',
  no_spoken_stream: 'Поток главы или выпуска недоступен. Проверьте подписку, формат и размер файла.',
  unsupported_player: 'Выбранный плеер не поддерживает поток.',
  book_unavailable: 'Не удалось получить главу книги из Zvuk.',
  stereo_play_unconfirmed: 'Стереопара не подтвердила запуск. Проверьте состояние обеих колонок.',
  stereo_partner_reserved: 'Стереопара ещё выполняет предыдущую команду. Подождите несколько секунд.',
  stereo_partner_busy: 'Вторая колонка занята. Проверьте воспроизведение на стереопаре.',
  stereo_member_busy: 'Колонки ещё не синхронизированы. Повторите запуск через несколько секунд.',
  command_rejected: 'Колонка отклонила команду воспроизведения.',
  command_failed: 'Не удалось отправить команду. Проверьте подключение колонки.',
  unconfirmed: 'Плеер не подтвердил запуск. Проверьте оба устройства.',
};
class Library extends LitElement {
  static properties = {
    hass: { attribute: false },
    modules: { attribute: false },
    section: {},
    resume: { attribute: false },
    playing: { attribute: false },
    historyMode: { state: true },
    sleep: { state: true },
    delivery: { state: true },
    entity: { attribute: false },
    busy: { state: true },
    error: { state: true },
    data: { state: true },
    queue: { state: true },
    tools: { state: true },
    account: { state: true },
    selected: { state: true },
    query: { state: true },
    transcode: { state: true },
    mix: { state: true },
  };
  static styles = [
    base,
    controls,
    recommendationStyles,
    css`
      :host {
        container-type: inline-size;
      }
      .stack {
        display: grid;
        gap: 12px;
        min-width: 0;
        overflow-wrap: anywhere;
      }
      .box {
        padding: 14px;
      }
      .row {
        display: flex;
        align-items: center;
        gap: 6px;
        min-width: 0;
        flex-wrap: wrap;
      }
      .item {
        flex: 1 1 152px;
        display: flex;
        justify-content: flex-start;
        align-items: center;
        min-width: 0;
        text-align: left;
        height: auto;
        gap: 10px;
        padding: 8px;
        background: var(--_surface);
      }
      .item sberstack-music-item {
        flex: 1;
      }
      small {
        color: var(--_secondary);
        font-weight: 400;
      }
      .item[aria-current='true'],
      .current {
        border: 2px solid var(--_accent);
      }
      h3 {
        margin: 8px 0 0;
      }
      .detail {
        padding: 12px;
        background: var(--_tint);
        border-radius: var(--ss-radius, 4px);
      }
      .delivery {
        margin: 0;
        padding: 0 0 14px;
        min-width: 0;
        border: 0;
        border-bottom: 1px solid var(--_line);
      }
      .delivery legend {
        font-weight: 600;
        padding: 0 0 6px;
      }
      .delivery label {
        min-height: 44px;
        padding: 4px 8px;
        border-radius: var(--ss-radius);
      }
      .delivery label:has(input:checked) {
        background: var(--_tint);
        color: var(--_accent);
      }
      .delivery input {
        width: 18px;
        height: 18px;
      }
      .delivery small {
        display: block;
        margin-top: 8px;
      }
      .check {
        display: flex;
        align-items: center;
        gap: 10px;
      }
      .check input {
        width: 20px;
        height: 20px;
      }
      @container (max-width:300px) {
        .row .item {
          flex-basis: 100%;
        }
        .box {
          padding: 8px;
        }
      }
    `,
  ];
  get native() {
    return playbackFor(this.hass, this.entity, this.modules).local;
  }
  get output() {
    return playbackFor(this.hass, this.entity, this.modules).playable;
  }
  get scope() {
    return JSON.stringify([
      this.hass?.user?.id,
      this.hass?.user?.is_admin,
      this.section,
      this.entity,
      this.native,
      this.output,
      this.hass?.states?.[this.entity]?.attributes.pair_id,
      this.modules?.zvuk,
      this.modules?.sboom_ha,
    ]);
  }
  connectedCallback() {
    super.connectedCallback();
    this.requestUpdate();
  }
  disconnectedCallback() {
    super.disconnectedCallback();
    this.key = null;
    this.ticket = null;
  }
  willUpdate() {
    if (!this.hass || !this.modules || !this.section || this.key === this.scope) return;
    const owner = this.hass.user?.id,
      keep =
        this.owner === owner && this.last === this.section && this.modules.zvuk && this.section === 'spoken';
    if (this.owner !== owner) {
      this.renderRoot
        ?.querySelectorAll('.suggest input,.settings input,.settings select,.genres input')
        .forEach((field) => {
          if (field.type === 'checkbox') field.checked = false;
          else if (field.type === 'range') field.value = '0.5';
          else field.value = '';
        });
    }
    this.owner = owner;
    this.last = this.section;
    this.key = this.scope;
    this.ticket = null;
    if (!keep) {
      this.mix = null;
      this.query = '';
      this.data = null;
      this.pages = [];
    }
    this.busy = false;
    this.error = '';
    this.transcode = false;
    this.selected = this.selection = this.anchor = this.home = this.tools = this.queue = this.account = null;
    this.targets = [];
    this.sleep = this.delivery = null;
    this.historyMode = this.native && this.resume?.kind !== 'profile' ? 'speaker' : 'profile';
    if (!keep || !this.data) this.init();
  }
  updated(changed) {
    if (changed.has('resume') && this.resume) {
      if (this.section === 'radio' && this.modules.zvuk && this.resume.ids?.length) {
        const ids = this.resume.ids;
        this.run(async (w) => {
          const meta = await w(this.ws('zvuk/track_meta', { ids }));
          this.data = {
            tracks: ids.map((id) => meta.tracks.find((t) => String(t.id) === id)).filter(Boolean),
          };
        });
      }
      if (this.section === 'history' && this.historyMode === 'local') {
        this.historyMode = this.resume.kind === 'profile' ? 'profile' : 'speaker';
        this.data = null;
        this.init();
      }
      const { section, kind, id, title } = this.resume;
      if (
        section === this.section &&
        id &&
        ['spoken', 'library'].includes(section) &&
        ['book', 'podcast', 'artist', 'release', 'playlist'].includes(kind)
      ) {
        this.pages = [];
        this.data = null;
        this.run((w) => this.open(w, { id, title, type: kind }));
      }
    }
  }
  run(job) {
    if (this.busy || !this.isConnected || this.key !== this.scope) return;
    const ticket = (this.ticket = {}),
      valid = () => this.ticket === ticket && this.isConnected && this.key === this.scope;
    this.error = '';
    this.busy = true;
    const wait = async (promise) => {
      const data = await promise;
      if (!valid()) throw Error('obsolete');
      return data;
    };
    return Promise.resolve()
      .then(() => valid() && job(wait))
      .catch((e) => {
        if (valid())
          this.error =
            errors[e?.code] ||
            (this.section === 'queue'
              ? 'Не удалось обновить очередь. Проверьте состояние плееров.'
              : 'Не удалось выполнить запрос. Проверьте подключение и доступ к плееру.');
      })
      .finally(() => {
        if (valid()) this.busy = false;
      });
  }
  ws(type, params = {}) {
    return this.hass.callWS({ type, ...params });
  }
  async resolve(wait) {
    if (!this.home) this.home = await wait(destination(this.hass, this.entity));
    return this.home;
  }
  async equipment(wait) {
    const target = await this.resolve(wait);
    const [tools, state, devices] = await wait(
      Promise.all([this.ws('sboom/tools', target), this.ws('sboom/state', target), this.ws('sboom/devices')]),
    );
    this.tools = tools;
    this.state = state;
    this.targets = [...devices.devices, ...devices.pairs].map((t) => ({ ...t, label: t.name }));
    this.saveTools = async (patch) => {
      try {
        if (!this.isConnected || target !== this.home || this.key !== this.scope) return false;
        const updated = await wait(this.ws('sboom/tools', { ...target, ...patch }));
        this.tools = updated;
        return true;
      } catch {
        return false;
      }
    };
  }
  init() {
    const s = this.section;
    if (s === 'radio' && this.output && !this.native && !this.resume?.ids?.length)
      return this.run(async (w) => {
        const state = await w(
          this.ws('zvuk/queue', { action: 'status', player: this.entity }).catch(() => null),
        );
        if (state?.personal && !state.restorable) this.queue = state;
      });
    if (s === 'library') {
      if (this.resume?.id && ['podcast', 'artist', 'release', 'playlist'].includes(this.resume.kind)) return;
      return this.fetchAccount();
    }
    if (s === 'history' && this.historyMode === 'profile') return this.readHistory();
    if (s === 'tools' && !this.native && this.output) return this.setSleep();
    if (!this.output) return;
    if (this.native && s === 'queue') return this.run((wait) => this.refreshQueue(wait));
    if (this.native && s === 'history' && this.historyMode === 'speaker')
      return this.run((wait) => this.resolve(wait));
    if (this.native && s === 'tools') return this.run((wait) => this.equipment(wait));
  }
  fetchAccount() {
    return this.run(async (wait) => {
      this.account = await wait(this.ws('zvuk/account', { action: 'status' }));
    });
  }
  search(e) {
    const query = e.detail.value.trim();
    if (!query) return;
    this.query = query;
    this.pages = [];
    this.data = this.selected = null;
    this.run(async (wait) => {
      if (this.section === 'spoken' && this.modules.zvuk)
        this.data = await wait(this.ws('zvuk/music', { action: 'spoken_search', query }));
    });
  }
  async open(wait, item, more = false) {
    const type = item.type || item.kind,
      id = String(item.id);
    const msg = { content_id: id };
    let d;
    if (type === 'artist' && more)
      d = await wait(this.ws('zvuk/music', { action: 'discography', ...msg, cursor: this.data.cursor }));
    else if (['artist', 'release'].includes(type)) d = await wait(this.ws('zvuk/' + type, msg));
    else
      d = await wait(
        this.ws('zvuk/music', { action: type, ...msg, offset: more ? this.data.next_offset : 0 }),
      );
    if (!d) throw Error('no data');
    if (!more) {
      this.pages.push(this.data);
      this.data = { ...d, parent: item };
    } else {
      const updated = { ...this.data, ...d };
      for (const key of Object.keys(kinds)) if (d[key]) updated[key] = [...(this.data[key] || []), ...d[key]];
      this.data = updated;
    }
    this.selected = null;
  }
  origin() {
    const parent = this.data?.parent;
    if (parent) return { section: this.section, kind: parent.type, id: parent.id, title: parent.title };
    if (this.section === 'radio')
      return this.mix
        ? {
            section: 'radio',
            kind: this.mix.kind,
            title: this.mix.title,
            ids: this.data?.tracks?.map((t) => t.id),
          }
        : this.resume;
    if (this.section === 'library') return this.renderRoot.querySelector('sberstack-sound-account')?.source;
    if (this.section === 'history')
      return (
        this.renderRoot.querySelector('sberstack-sound-history')?.source || {
          section: 'history',
          kind: 'profile',
          title: 'История Zvuk',
        }
      );
    if (this.section === 'queue') return { section: 'queue', kind: 'queue', title: 'Очередь колонки' };
    if (this.section === 'tools') return { section: 'tools', kind: 'favorites', title: 'Избранное SBoom' };
    return null;
  }
  async start(wait, item) {
    const source = this.origin();
    const result = await this.sendStart(wait, item);
    if (result?.success === false) throw Error('play');
    if (source) recordSource(this, { ...source, track: item.id ?? item.track_id, song: item.title });
  }
  async sendStart(wait, item) {
    if (!this.output) throw Error('no output');
    if (!this.native && ['chapter', 'episode'].includes(item.type)) {
      try {
        return await wait(
          this.ws('zvuk/spoken_play', {
            player: this.entity,
            content_id: String(item.id),
            kind: item.type,
            ...(item.type === 'chapter' && this.data?.parent?.type === 'book'
              ? queueSource(this.origin())
              : {}),
            ...(item.resumeChapter ? { resume_chapter: true } : {}),
            transcode: !!this.transcode,
          }),
        );
      } catch (e) {
        if (e?.code === 'not_connected') throw e;
        throw { code: 'no_spoken_stream' };
      }
    }
    const song = musicItem(item);
    if (!song) throw Error('invalid content');
    if (song.kind === 'track' && this.modules.zvuk) {
      return wait(
        playZvukTrack(
          this.hass,
          this.entity,
          song.id,
          !this.native && this.transcode,
          this.native
            ? null
            : (item.sequence ?? sequenceFrom(this.data?.tracks, item, this.data?.playback_ids)),
          queueSource(this.origin()),
        ),
      );
    }
    if (!this.native) throw Error('unsupported');
    const target = await this.resolve(wait);
    const replace = song.kind === 'chapter' && target.pair_id
      ? (await wait(this.ws('sboom/state', target)))?.stereo?.replace_track_id
      : null;
    return wait(
      this.ws('sboom/play', {
        ...target,
        ...(replace ? { replace_track_id: replace } : {}),
        kind: song.kind,
        content_id: song.id,
        history_item: { title: song.title, subtitle: song.subtitle },
      }),
    );
  }
  async inspect(wait, item) {
    if (this.modules.zvuk) this.account = await wait(this.ws('zvuk/account', { action: 'status' }));
    if (this.native && this.output) await this.equipment(wait);
    const song = musicItem(item, item.pt || item.kind || item.type || 'track');
    this.anchor = item.trigger;
    this.selection = item;
    this.selected = song && { ...song, cover_url: item.cover_url };
  }

  async requestQueue(wait, action, params = {}) {
    if (!this.output) throw Error('missing');
    if (this.native) {
      const target = await this.resolve(wait);
      return wait(this.ws('sboom/radio', { action, ...target, ...params }));
    }
    if (!['personal', 'start', 'configure'].includes(action)) throw Error('SBoom only');
    return wait(this.ws('zvuk/queue', { action, player: this.entity, ...params }));
  }
  async refreshQueue(wait) {
    if (!this.native) return;
    const q = await this.requestQueue(wait, 'status');
    if (this.native) {
      const tracks = q.tracks?.length ? q.tracks : (await wait(this.ws('sboom/queue', this.home))).queue;
      this.queue = { ...q, index: q.current_index ?? -1, tracks: tracks || [] };
      return;
    }
  }
  action(action, params = {}) {
    this.run(async (wait) => {
      const rev = this.native || action === 'configure' ? this.queue?.revision : null;
      if (!this.native && action === 'start') Object.assign(params, queueSource(this.origin()));
      if (!this.native && action === 'personal')
        Object.assign(params, queueSource({ kind: 'personal', title: 'Мой поток' }));
      const extra = rev ? { revision: rev } : {};
      if (!this.native && this.transcode && ['start', 'personal'].includes(action)) extra.transcode = true;
      const result = await this.requestQueue(wait, action, { ...extra, ...params });
      if (result?.success === false) throw Error('play');
      const ids = result?.track_ids || result?.tracks?.map((t) => t.id ?? t.track_id);
      if (action === 'configure' || (action === 'personal' && !this.native)) this.queue = result;
      if (action === 'personal' || action === 'configure')
        recordSource(this, { section: 'radio', kind: 'personal', title: 'Мой поток', ids });
      else if (action === 'start' || action === 'select')
        recordSource(
          this,
          this.section === 'radio' ? { section: 'radio', title: 'Подбор', ...params, ids } : this.origin(),
        );
      if (this.section === 'queue') await this.refreshQueue(wait);
      else this.notice('Запрос отправлен');
    });
  }
  enqueue(id) {
    if (!this.native) return;
    this.run(async (wait) => {
      const q = await this.requestQueue(wait, 'status');
      await this.requestQueue(wait, 'enqueue', {
        content_id: String(id),
        position: 'end',
        ...(q.revision ? { revision: q.revision } : {}),
      });
      this.notice('Трек добавлен в очередь');
    });
  }
  notice(message) {
    this.renderRoot.querySelector('sberstack-toast')?.show(message, 'success', 3500);
  }
  renderQueue() {
    const q = this.queue;
    if (!q) return nothing;
    if (!this.native) return nothing;
    return html`<div class="row">
        <button ?disabled=${this.busy} @click=${this.init}>Обновить</button>
        ${q.revision ? html`<sberstack-confirm .hass=${this.hass} .disabled=${this.busy} label="Очистить очередь" .target=${this.entity} message="Убрать запланированные треки?" @sberstack-confirm=${() => this.action('clear')}></sberstack-confirm>` : nothing}
      </div>
      ${
        !q.tracks.length
          ? html`<p>Очередь пуста</p>`
          : q.tracks.map((t, i) => {
              const id = String(t.id ?? t.track_id),
                select = { content_id: id };
              return html`<div class="row">
                <button
                  class=${q.index === i ? 'item current' : 'item'}
                  ?disabled=${this.busy || q.index === i || !/^\d+$/.test(id)}
                  @click=${() => (q.revision ? this.action('select', select) : this.run((w) => this.start(w, t)))}
                >
                  <sberstack-music-item .item=${t}></sberstack-music-item>
                </button>
                ${
                  q.revision && i > q.index
                    ? html` <button
                          ?disabled=${this.busy || i <= q.index + 1}
                          @click=${() => this.action('move', { ...select, to_index: i - 1 })}
                        >
                          Выше
                        </button>
                        <button ?disabled=${this.busy} @click=${() => this.action('remove', select)}>
                          Убрать
                        </button>`
                    : nothing
                }
              </div>`;
            })
      }`;
  }
  renderRadio() {
    const options = this.queue?.options || this.resume || {};
    return html`<div class="settings">
        <label
          >Настроение<input
            type="range"
            min="0"
            max="1"
            step=".05"
            .value=${String(options.mood ?? 0.5)}
            id="mood"
        /></label>
        <label
          >Энергия<input
            type="range"
            min="0"
            max="1"
            step=".05"
            .value=${String(options.energy ?? 0.5)}
            id="energy"
        /></label>
        <label
          >Популярность<select id="popularity">
            <option value="">Любые треки</option>
            <option value="1" ?selected=${options.popular === 1}>Хиты</option>
            <option value="0" ?selected=${options.popular === 0}>Менее известные</option>
          </select></label
        >
      </div>
      <div class="row">
        <button
          class="primary"
          ?disabled=${this.busy}
          @click=${() => {
            const popular = this.renderRoot.getElementById('popularity').value;
            const values = {
              ...(popular === '' ? {} : { popular: Number(popular) }),
              kind: 'wave',
              mood: Number(this.renderRoot.getElementById('mood').value),
              energy: Number(this.renderRoot.getElementById('energy').value),
            };
            if (this.native) return this.action('start', values);
            this.run(async (w) => {
              const tracks = (await w(this.ws('zvuk/music', { action: 'radio', ...values }))).tracks;
              if (!tracks.length) throw Error('no tracks');
              await this.requestQueue(w, 'start', {
                source: { kind: 'wave', title: 'Подбор' },
                track_ids: tracks.map((t) => String(t.id)),
                transcode: !!this.transcode,
              });
              recordSource(this, {
                section: 'radio',
                title: 'Подбор',
                ...values,
                ids: tracks.map((t) => t.id),
              });
              this.notice('Запрос отправлен');
            });
          }}
        >
          Включить подбор</button
        >${this.modules.zvuk && this.native ? html`<button ?disabled=${this.busy} @click=${() => this.action('personal')}>Мой поток</button>${flowAutomation(this)}` : nothing}
      </div>
      ${this.modules.zvuk && !this.native ? personal(this, options, flowAutomation) : nothing}
      ${this.modules.zvuk ? suggestions(this) : nothing}`;
  }
  renderProfile() {
    if (!this.account) return nothing;
    return html`<sberstack-sound-account
      .hass=${this.hass}
      .account=${this.account}
      .playing=${this.playing}
      .resume=${this.resume}
      @sberstack-sound-account-browse=${(e) => this.run((w) => this.open(w, e.detail))}
      .canOpenActions=${true}
      .native=${this.native}
      .playable=${this.output}
      @sberstack-sound-account-changed=${this.fetchAccount}
      @sberstack-sound-account-play=${(e) => this.run((w) => this.start(w, e.detail))}
      @sberstack-sound-account-actions=${(e) => this.run((w) => this.inspect(w, e.detail))}
      @sberstack-sound-account-podcast=${(e) => this.run((w) => this.open(w, { ...e.detail, type: 'podcast' }))}
      @sberstack-sound-account-flow=${() => this.action('personal')}
    ></sberstack-sound-account>`;
  }
  renderActions() {
    const item = this.selected,
      selection = this.selection;
    if (!item) return nothing;
    if (this.native && this.home)
      return html`<sberstack-sound-actions
        .hass=${this.hass}
        .item=${item}
        .tools=${this.tools}
        .account=${this.account}
        .home=${this.home}
        .targets=${this.targets}
        .saveTools=${this.saveTools}
        @dismiss=${() => (this.selected = null)}
      ></sberstack-sound-actions>`;
    return html`<sberstack-music-menu
      .hass=${this.hass}
      .item=${item}
      .account=${this.account}
      .anchor=${this.anchor}
      .play=${this.output ? () => this.run((w) => this.start(w, selection)) : null}
      .openItem=${() => this.run((w) => this.open(w, { ...item, type: item.kind }))}
      @dismiss=${() => {
        this.selected = this.selection = this.anchor = null;
      }}
      @toast=${(e) => this.notice(e.detail.message)}
    ></sberstack-music-menu>`;
  }

  row(item, kind) {
    const play = ['track', 'chapter', 'episode'].includes(kind),
      track = kind === 'track';
    const canPlay = this.output && (track || this.native || this.modules.zvuk);
    return html`<div class="row">
      <button
        class="item"
        aria-current=${play && isCurrent(this.playing, item, track ? this.data?.tracks : this.data?.items) ? 'true' : nothing}
        ?disabled=${this.busy || (play && !canPlay)}
        @click=${() => this.run((w) => (play ? this.start(w, item) : this.open(w, { ...item, type: kind })))}
      >
        <sberstack-music-item .kind=${kind} .item=${item}></sberstack-music-item>
      </button>
      ${['chapter','episode','book','podcast'].includes(kind) && this.hass.services?.zvuk?.play ? html`
        <button title="В автоматизацию" aria-label=${'В автоматизацию · '+item.title}
          @click=${()=>requestAutomation(this,{...item,kind})}>${icon('',automationIcon)}</button>` : nothing}
      ${track && this.native && canPlay ? html`<button aria-label=${'В очередь · ' + item.title} ?disabled=${this.busy} @click=${() => this.enqueue(item.id)}>+</button>` : nothing}
      ${
        track || (!play && !['book', 'podcast'].includes(kind))
          ? html`<button
              aria-label=${'Действия · ' + item.title}
              ?disabled=${this.busy}
              @click=${(event) => {
                const trigger = event.currentTarget;
                this.run((w) =>
                  this.inspect(w, {
                    ...item,
                    kind,
                    trigger,
                    sequence: sequenceFrom(this.data?.tracks, item, this.data?.playback_ids),
                  }),
                );
              }}
            >
              …
            </button>`
          : nothing
      }
    </div>`;
  }
  results() {
    const data = this.data;
    if (!data) return nothing;
    const groups = Object.keys(kinds).filter((k) => data[k]?.length),
      p = data.parent;
    return html`${
      p
        ? html`<div class="row">
              <button
                ?disabled=${this.busy}
                @click=${() => {
                  this.data = this.pages.pop();
                  if (!this.data && this.section === 'library' && !this.account) this.fetchAccount();
                  this.selected = null;
                }}
              >
                Назад</button
              ><sberstack-music-item .item=${p}></sberstack-music-item>
            </div>
            ${
              this.output && !this.native && p.type === 'book' && data.bookmark?.chapter_id
                ? html`<button
                    ?disabled=${this.busy}
                    @click=${() => this.run((w) => this.start(w, { type: 'chapter', id: data.bookmark.chapter_id, resumeChapter: true }))}
                  >
                    Продолжить книгу · ${formatPosition(data.bookmark.position)}
                  </button>`
                : nothing
            }
            ${this.output && data.tracks?.length ? html`<button class="primary" ?disabled=${this.busy} @click=${() => (this.native ? this.run((w) => this.start(w, { ...p, kind: p.type })) : this.action('start', { track_ids: data.tracks.map((t) => String(t.id)) }))}>${this.native ? 'Включить' : 'Включить загруженные треки · ' + data.tracks.length}</button>` : nothing}`
        : nothing
    }
    ${
      !groups.length
        ? html`<p>Ничего не найдено</p>`
        : groups.map(
            (k) =>
              html`<h3>${kinds[k][0]}</h3>
                ${data[k].map((item) => this.row(item, k === 'items' && item.type === 'chapter' ? 'chapter' : kinds[k][1]))}`,
          )
    }
    ${p && (data.next_offset != null || data.cursor) ? html`<button @click=${() => this.run((w) => this.open(w, p, true))} ?disabled=${this.busy}>Показать ещё</button>` : nothing}`;
  }
  readHistory(offset = 0) {
    return this.run(async (wait) => {
      const page = await wait(this.ws('zvuk/music', { action: 'library', section: 'history', offset }));
      this.data = offset ? { ...page, tracks: [...this.data.tracks, ...page.tracks] } : page;
    });
  }
  history() {
    const choices = [
      ...(this.native ? [{ id: 'speaker', label: 'SBoom' }] : []),
      ...(this.modules.zvuk ? [{ id: 'profile', label: 'История Zvuk' }] : []),
      ...(this.entity ? [{ id: 'local', label: 'Источники' }] : []),
    ];
    const current = this.historyMode;
    const history = sources(this.hass, this.entity);
    return html`<sberstack-tabs
      label="История воспроизведения"
      .items=${choices}
      .current=${current}
      .disabled=${this.busy}
      @sberstack-tab=${(e) => {
        if (e.target !== e.currentTarget) return;
        this.historyMode = e.detail.id;
        this.data = null;
        this.selected = null;
        this.init();
      }}
    >
      <div class="stack" slot=${current}>
        ${
          current === 'local'
            ? history.length
              ? history.map(
                  (row) =>
                    html`<button
                      class="item"
                      @click=${() => this.dispatchEvent(new CustomEvent('return-source', { detail: row }))}
                    >
                      <sberstack-music-item
                        .item=${{ kind: row.song ? 'track' : row.kind, title: row.song || row.title, subtitle: row.song ? row.title : 'Вернуться к списку' }}
                      ></sberstack-music-item>
                    </button>`,
                )
              : html`<small>С этого выхода пока ничего не запускали в панели.</small>`
            : current === 'speaker'
              ? this.home
                ? html`<sberstack-sound-history
                    .entryId=${this.home.entry_id}
                    .pairId=${this.home.pair_id}
                    .hass=${this.hass}
                    ._scope=${this.resume?.kind === 'launches' ? 'launches' : 'played'}
                    .startBlocked=${this.busy}
                    @history-play=${(e) => this.run((w) => this.start(w, e.detail))}
                  ></sberstack-sound-history>`
                : nothing
              : html`${
                  this.data?.connected
                    ? html`${this.data.tracks.length ? this.data.tracks.map((item) => this.row(item, 'track')) : 'История Zvuk пока пуста.'}
                      ${this.data.next_offset != null ? html`<button ?disabled=${this.busy} @click=${() => this.readHistory(this.data.next_offset)}>Показать ещё</button>` : nothing}`
                    : this.busy
                      ? nothing
                      : html`<small>Подключите профиль Zvuk в «Библиотеке».</small>`
                }`
        }
      </div></sberstack-tabs
    >`;
  }
  setDelivery(mode) {
    return this.run(async (wait) => {
      this.delivery = await wait(this.ws('zvuk/delivery', { player: this.entity, mode }));
    });
  }
  setSleep(minutes) {
    return this.run(async (wait) => {
      if (this.hass.entities?.[this.entity]?.platform === 'yandex_station' && !this.delivery) {
        this.delivery = await wait(this.ws('zvuk/delivery', { player: this.entity }).catch(() => null));
      }
      this.sleep = await wait(
        this.ws('zvuk/sleep', { player: this.entity, ...(minutes == null ? {} : { minutes }) }),
      );
    });
  }
  externalTools() {
    const state = this.hass.states[this.entity],
      a = state.attributes;
    const canVolume = !!(a.supported_features & 4);
    return html`${
        this.delivery?.mode
          ? html`<fieldset class="delivery" ?disabled=${this.busy}>
              <legend>Как передавать на Алису</legend>
              ${[
                ['proxy', 'Через YandexStation'],
                ['direct', 'Прямая ссылка HA'],
              ].map(
                ([mode, label]) =>
                  html`<label>
                    <input
                      type="radio"
                      name="delivery"
                      .checked=${this.delivery.mode === mode}
                      @change=${() => this.setDelivery(mode)}
                    /><span>${label}</span>
                  </label>`,
              )}
              <small
                >${this.delivery.mode === 'direct' ? 'Станция читает временный файл прямо с HA по локальной сети.' : 'Файл из HA передаёт локальный модуль YandexStation.'}
                Выбор для этой станции применится со следующего запуска.</small
              >
            </fieldset>`
          : nothing
      }<strong>Таймер сна</strong>
      ${
        this.sleep?.active
          ? html`<div class="row">
                ${[15, 30, 45, 60, 90].map((minutes) => html`<button ?disabled=${this.busy} @click=${() => this.setSleep(minutes)}>${minutes} мин</button>`)}
              </div>
              ${
                this.sleep.until > Date.now() / 1000
                  ? html`<div class="row">
                      Пауза в
                      ${new Date(this.sleep.until * 1000).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}
                      <button ?disabled=${this.busy} @click=${() => this.setSleep(0)}>Отменить</button>
                    </div>`
                  : nothing
              }`
          : html`<small
                >${a.supported_features & 1 ? 'Запустите музыку из панели Zvuk на этом выходе.' : 'Плеер не поддерживает паузу.'}</small
              ><button ?disabled=${this.busy} @click=${() => this.setSleep()}>Обновить</button>`
      }
      ${
        canVolume
          ? html`<strong>Громкость</strong>
              <div class="row">
                ${[10, 20, 30, 50].map((n) => html`<button ?disabled=${this.busy} @click=${() => this.run((w) => w(this.hass.callService('media_player', 'volume_set', { entity_id: this.entity, volume_level: n / 100 })))}>${n}%</button>`)}
              </div>`
          : nothing
      }
      <strong>Подключение</strong
      ><small
        >${a.friendly_name || this.entity} · ${this.hass.entities[this.entity].platform} ·
        ${this.entity}</small
      >`;
  }
  body() {
    const s = this.section;
    if (s === 'library' && !this.data) return this.renderProfile();
    if (['spoken', 'library'].includes(s))
      return html` ${
        s === 'spoken'
          ? html`<sberstack-search
              .label=${'Название книги или подкаста'}
              action="Найти"
              .value=${this.query}
              .disabled=${this.busy}
              @sberstack-query=${(e) => (this.query = e.detail.value)}
              @sberstack-submit=${this.search}
            ></sberstack-search>`
          : nothing
      }
      ${this.results()}`;
    if (s === 'history') return this.history();
    if (!this.output) return nothing;
    if (s === 'tools' && !this.native) return this.externalTools();
    if (s === 'queue') return this.renderQueue();
    if (s === 'radio')
      return html`${this.renderRadio()}
       ${this.data?.tracks?.length && this.hass.services?.zvuk?.play ? html`<button @click=${()=>requestAutomation(this,{track_ids:this.data.tracks.map(t=>t.id??t.track_id)})}>${icon('',automationIcon)} В автоматизацию</button>`:nothing}${
        !this.mix && this.resume?.ids?.length
          ? html`<h3>${this.resume.title}</h3>
              ${this.data?.tracks?.map((t) => this.row(t, 'track'))}`
          : nothing
      }`;
    if (!this.native) return html`<small>Выберите колонку или стереопару SBoom</small>`;
    if (!this.home) return nothing;
    const { entry_id, pair_id } = this.home;
    return this.tools
      ? html`<sberstack-sound-tools
          .hass=${this.hass}
          .entryId=${entry_id}
          .pairId=${pair_id}
          .state=${this.state}
          .resume=${this.resume}
          @saved-play=${(e) => this.run((w) => this.start(w, e.detail))}
          @saved-actions=${(e) => this.run((w) => this.inspect(w, e.detail))}
          .targets=${this.targets}
          .tools=${this.tools}
          .saveTools=${this.saveTools}
          @toast=${(e) => this.notice(e.detail.message)}
          @command-done=${this.init}
        ></sberstack-sound-tools>`
      : nothing;
  }
  render() {
    if (!this.hass || !this.modules || !this.section) return nothing;
    return html`<div class="stack box">
      ${!this.output ? html`<small>Выберите доступный плеер для запуска музыки</small>` : !this.native && !['tools', 'queue'].includes(this.section) ? html`<label class="check"><input type="checkbox" .checked=${!!this.transcode} @change=${(e) => (this.transcode = e.target.checked)} />Перекодировать в MP3</label>` : nothing}
      ${this.busy && !this.data && !this.account && !this.home ? html`<sberstack-state kind="busy" message="Подождите…"></sberstack-state>` : nothing}
      ${this.error ? html`<div role="alert">${this.error} <button @click=${this.init}>Обновить</button></div>` : nothing}
      <sberstack-toast></sberstack-toast>
      ${this.section==='tools' && this.modules.zvuk && this.hass.services?.zvuk?.play ? html`
        <button class="action" @click=${()=>requestAutomation(this)}>
        ${icon('',automationIcon)} В автоматизацию</button>` : nothing}
      ${this.renderActions()} ${this.body()}
    </div>`;
  }
}
define('sberstack-library', Library);
