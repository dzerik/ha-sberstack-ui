await import('./menu.js' + new URL(import.meta.url).search);
/** Каталог открыт и без выбранного плеера. Адрес нужен только для действий. */
const version = new URL(import.meta.url).search;
const { LitElement, html, css, base, icon, define, nothing } = await import('../ui.js' + version);
const { playbackFor } = await import('../card-config.js' + version);
const {requestAutomation, automationIcon}=await import('./automation.js'+version);
const { recordSource, queueSource } = await import('../outputs.js' + version);
const { musicItem, sequenceFrom, bindEntries, playZvukTrack, isCurrent } = await import(
  './music.js' + version
);
await Promise.all(
  ['./track-row', './tile', './actions', './zvuk-actions', './account'].map(
    (path) => import(path + '.js' + version),
  ),
);

const ID = /^[1-9]\d{0,19}$/;
const LINK = /^(?:[a-z][\w+.-]*:\/\/|(?:[\w-]+\.)*zvuk\.com\/|zvk\.onelink\.me\/)/i;
const groups = { artist: 'artists', release: 'releases', track: 'tracks', playlist: 'playlists' };
const labels = { artist: 'Исполнитель', release: 'Альбом', playlist: 'Плейлист' };
const shelves = {
  main: 'Главная Zvuk',
  new: 'Новинки',
  genres: 'Жанры',
  editorial: 'Выбор редакции',
  radio: 'Радио',
};
const errors = {
  expired: 'Обновите профиль в «Библиотеке».',
  not_connected: 'Подключите профиль Zvuk в «Библиотеке».',
  unauthorized: 'Нет доступа к плееру.',
  queue_changed: 'Очередь изменилась. Повторите действие.',
  unsupported_player: 'Плеер не поддерживает воспроизведение из Zvuk.',
  invalid_args: 'Проверьте ссылку или ID трека.',
};

function palette(item) {
  const color = item.palette?.[0];
  return /^#[\da-f]{6}$/i.test(color) ? '--art-color:' + color : '';
}

class Explorer extends LitElement {
  static properties = {
    hass: { attribute: false },
    modules: { attribute: false },
    entity: { attribute: false },
    address: { attribute: false },
    snapshot: { attribute: false },
    playing: { attribute: false },
    tools: { attribute: false },
    targets: { attribute: false },
    saveTools: { attribute: false },
    transcode: { type: Boolean },
    _query: { state: true },
    _action: { state: true },
    _menu: { state: true },
  };

  get _view() {
    return this._stack.at(-1);
  }

  get _source() {
    return this.modules?.zvuk ? 'zvuk' : this.modules?.sboom_ha ? 'sboom' : '';
  }

  get _state() {
    return this.hass?.states?.[this.entity];
  }

  get _native() {
    return this.hass?.entities?.[this.entity]?.platform === 'sboom_ha';
  }

  get _target() {
    if (!this.modules?.sboom_ha || !this._native) return null;
    const pair = this._state?.attributes.pair_id;
    const { entry_id, pair_id } = this.address || {};
    if (pair) return pair === pair_id && !entry_id ? { pair_id } : null;
    return entry_id && !pair_id ? { entry_id } : null;
  }

  get _canPlay() {
    if (
      !playbackFor(this.hass, this.entity, this.modules).playable ||
      this.hass.connection?.connected === false
    )
      return false;
    if (!this._native) return !!(this.modules?.zvuk && this._state.attributes.supported_features & 512);
    return (
      !!this._target && this.snapshot?.connected !== false && !this.snapshot?.stereo?.stereo_playback_blocked
    );
  }

  get _catalogueKey() {
    return JSON.stringify([this.hass?.user?.id, this.hass?.user?.is_admin, this._source]);
  }

  get _outputKey() {
    return JSON.stringify([
      this.entity,
      this._target,
      this._canPlay,
      this.transcode,
      this._state?.attributes.pair_id,
      this.hass?.entities?.[this.entity]?.device_id,
    ]);
  }

  connectedCallback() {
    super.connectedCallback();
    this.requestUpdate();
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this._reset();
  }

  _reset() {
    clearTimeout(this._debounce);
    this._stack = [];
    this._displayed = null;
    this._key = this._output = this._action = this._menu = null;
    this._query = '';
  }

  willUpdate() {
    if (this._key !== this._catalogueKey || this._connection !== this.hass?.connection) {
      this._reset();
      if (!this.isConnected || !this.hass || !this._source) return;
      this._key = this._catalogueKey;
      this._connection = this.hass.connection;
      const root = { kind: 'discover' };
      this._stack.push(root);
      if (this.modules.zvuk) this._load(root);
    }
    if (this._output !== this._outputKey) {
      this._action = this._menu = null;
      this._output = this._outputKey;
    }
  }

  updated() {
    const view = this._view;
    if (!view) return;
    if (this._displayed !== view) {
      const area = this.renderRoot.querySelector('.view');
      area.scrollTop = view.scroll || 0;
      area.querySelectorAll('.shelf, .rows').forEach((el, i) => {
        const [x, y] = view.positions?.[i] || [0, 0];
        el.scrollTo(x, y);
      });
      if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches)
        area.animate(
          [
            { opacity: 0.6, transform: 'translateY(4px)' },
            { opacity: 1, transform: 'none' },
          ],
          150,
        );
      this._displayed = view;
    }
  }

  _navigate(next, replace = false) {
    clearTimeout(this._debounce);
    const area = this.renderRoot.querySelector('.view');
    if (next && !replace) {
      this._view.scroll = area.scrollTop;
      this._view.positions = [...area.querySelectorAll('.shelf, .rows')].map((el) => [
        el.scrollLeft,
        el.scrollTop,
      ]);
    }
    if ((!next || replace) && this._stack.length > 1) this._stack.pop();
    if (next) this._stack.push(next);
    this._menu = this._action = null;
    this._query = this._view.query || '';
    this.requestUpdate();
  }

  _clear() {
    if (this._view.kind === 'search') this._navigate(null);
    else this._query = '';
    this.renderRoot.querySelector('input').focus();
  }

  _input(event) {
    const query = event.target.value;
    if (!query.trim()) return this._clear();
    const view = { kind: 'search', query };
    this._navigate(view, this._view.kind === 'search');
    if (!event.isComposing) this._debounce = setTimeout(() => this._load(view, true), 350);
  }

  async _submit(event) {
    event.preventDefault();
    clearTimeout(this._debounce);
    const view = this._view;
    const query = this._query.trim();
    if (view.kind !== 'search' || !query) return;
    const direct = ID.test(query) || LINK.test(query);
    if (!direct || !this._canPlay) return this._load(view);
    // Вставка ссылки только открывает карточку. Запуск требует явной отправки формы.
    return this._run(async (current) => {
      if (!view.data) await this._load(view);
      if (!current() || !view.data) return;
      const track = view.data.tracks?.[0];
      if (track) return this._play(track);
      const item = view.data.artists?.[0] || view.data.releases?.[0] || view.data.playlists?.[0];
      if (item) this._open(item);
    });
  }

  async _search(query, typing) {
    if (ID.test(query)) return { tracks: [{ id: query, title: 'Трек №' + query }] };
    if (LINK.test(query)) {
      if (!this.modules.zvuk) return { tracks: [{ url: query, title: 'Включить по ссылке Zvuk' }] };
      const item = await this.hass.callWS({ type: 'zvuk/music', action: 'resolve', url: query });
      const type = item?.pt || item?.type;
      if (!groups[type] || !ID.test(item.id)) throw Error('link');
      return { [groups[type]]: [{ ...item, type }] };
    }
    return this.hass.callWS({
      type: this._source + '/search',
      query,
      limit: 8,
      ...(typing && query.length <= 3 ? { quick: true } : {}),
    });
  }

  _fetch(view, typing, more) {
    const { kind, item, data } = view;
    if (kind === 'search') return this._search(view.query.trim(), typing);
    if (kind === 'discover') return this.hass.callWS({ type: 'zvuk/music', action: 'discover' });
    const content_id = String(item.id);
    if (kind === 'grid' || kind === 'related')
      return this.hass.callWS({
        type: 'zvuk/discover',
        section: kind === 'grid' ? content_id : 'related',
        ...(kind === 'related' ? { content_id } : {}),
        ...(more ? { offset: data.stations.length } : {}),
      });
    if (kind === 'playlist')
      return this.hass.callWS({
        type: 'zvuk/music',
        action: 'playlist',
        content_id,
        offset: more ? data.next_offset : 0,
      });
    if (more)
      return this.hass.callWS({
        type: 'zvuk/music',
        action: 'discography',
        content_id,
        cursor: data.cursor,
      });
    return this.hass.callWS({ type: this._source + '/' + kind, content_id });
  }

  // При возврате показываем уже полученную страницу. Удалённые из стека
  // страницы никогда не заменяют более свежую выдачу.
  _load(view, typing = false, more = false) {
    if (!this._stack.includes(view) || !this.isConnected) return;
    if (view.pending) return view.pending;
    view.error = '';
    view.pending = Promise.resolve()
      .then(async () => {
        if (!this._stack.includes(view)) return;
        const data = await this._fetch(view, typing, more);
        if (!this._stack.includes(view)) return;
        if (!data) throw Error('missing');
        if (more) {
          const key = view.kind === 'grid' ? 'stations' : view.kind === 'artist' ? 'releases' : 'tracks';
          view.data = { ...view.data, ...data, [key]: [...(view.data[key] || []), ...(data[key] || [])] };
        } else {
          view.data = { ...view.item, ...data };
          if (data.sections)
            view.data.tracks = data.sections.flatMap((block) =>
              block.items.filter((i) => i.type === 'track'),
            );
        }
      })
      .catch(() => {
        view.error = LINK.test(view.query?.trim())
          ? 'Не удалось открыть ссылку Zvuk.'
          : 'Не удалось загрузить каталог.';
      })
      .finally(() => {
        view.pending = null;
        if (this._view === view) this.requestUpdate();
      });
    this.requestUpdate();
    return view.pending;
  }

  _open(item) {
    const type = item.type;
    if (type === 'artist' && !item.id && item.title) {
      const matches = this._view.data?.artists?.filter((a) => a.title === item.title);
      if (matches?.length === 1 && matches[0].id) item = matches[0];
      else {
        const view = { kind: 'search', query: item.title };
        this._navigate(view);
        return this._load(view);
      }
    }
    if (type === 'station') {
      if (!this._canPlay || this._native)
        return this._toast('Выберите внешний плеер с поддержкой интернет-радио.', 'warning');
      return this._run(
        () => this.hass.callWS({ type: 'zvuk/station', player: this.entity, content_id: String(item.id) }),
        'Радио включено',
      );
    }
    const grid =
      type === 'grid' &&
      this.modules.zvuk &&
      (Object.hasOwn(shelves, item.id) || /^[a-z0-9_]{1,48}_grid$/.test(item.id));
    if (!grid && (!(labels[type] || (type === 'related' && this.modules.zvuk)) || !ID.test(item.id))) return;
    if (type === 'playlist' && !this.modules.zvuk) return this._start(item, type);
    const view = { kind: type, item };
    this._navigate(view);
    this._load(view);
  }

  _toast(message, type = 'info') {
    this.dispatchEvent(
      new CustomEvent('toast', { detail: { message, type }, bubbles: true, composed: true }),
    );
  }

  async _run(work, success) {
    if (this._action) return;
    const action = {};
    const current = () =>
      this.isConnected &&
      !this.closest('[hidden]') &&
      this._key === this._catalogueKey &&
      this.hass?.connection === this._connection &&
      this._output === this._outputKey &&
      this._action === action;
    this._action = action;
    try {
      if (!current()) return;
      await work(current);
      if (current() && success) this._toast(success, 'success');
    } catch (e) {
      if (current())
        this._toast(
          errors[e?.code] || 'Не удалось выполнить действие. Проверьте плеер и подключение.',
          'error',
        );
    } finally {
      if (this._action === action) this._action = null;
    }
  }

  _start(item, kind = 'track') {
    if (!this._canPlay) return this._toast('Выберите доступный плеер');
    this._run(() => this._play(item, kind), 'Запрос на воспроизведение отправлен');
  }

  async returnTo(source) {
    if (!this._view) return;
    const { kind, id, title, query, track } = source;
    const index = this._stack.findLastIndex(
      (v) =>
        v.kind === kind &&
        (kind === 'search' ? v.query?.trim() === query : kind === 'discover' || String(v.item?.id) === id),
    );
    if (index >= 0) {
      clearTimeout(this._debounce);
      this._stack.length = index + 1;
      this._menu = null;
      this._query = this._view.query || '';
      this.requestUpdate();
    } else if (kind === 'search') {
      this._navigate({ kind, query }, this._view.kind === 'search');
      await this._load(this._view);
    } else this._open({ type: kind, id, title });
    const view = this._view,
      entity = this.entity;
    const valid = () => this.isConnected && this._view === view && this.entity === entity;
    await view.pending;
    if (!valid()) return;
    if (view.kind === 'playlist') {
      await this._readPlaylist(view, valid, (rows) => {
        const current = this.playing;
        if (Number.isInteger(current?.index) && current.index < 2000 && current.index >= rows.length)
          return false;
        return rows.some((t) => String(t.id ?? t.track_id) === (current?.id || track));
      });
      if (!valid()) return;
    }
    await this.updateComplete;
    const rows = [...this.renderRoot.querySelectorAll('sberstack-sound-track-row')];
    const row =
      rows.find((el) => el.active) || rows.find((el) => String(el.track?.id ?? el.track?.track_id) === track);
    row?.scrollIntoView({ block: 'nearest' });
  }

  async _readPlaylist(view, valid, done = () => false) {
    while (
      valid() &&
      view.data?.next_offset != null &&
      view.data.tracks.length < 2000 &&
      !done(view.data.tracks)
    ) {
      const offset = view.data.next_offset;
      if (!Number.isInteger(offset) || offset < 0 || offset >= 2000) return false;
      await this._load(view, false, true);
      if (!valid() || view.error || (view.data.next_offset != null && view.data.next_offset <= offset))
        return false;
    }
    return true;
  }

  async _play(item, kind = 'track') {
    if (!this._canPlay) return;
    const { entity, hass, _view: view } = this;
    const track = String(item.id ?? item.track_id ?? '');
    const query = LINK.test(view.query?.trim()) ? track : view.query?.trim();
    const title =
      view.kind === 'search' ? 'Поиск · ' + query : view.data?.title || view.item?.title || 'Подборки Zvuk';
    if (!this._native && view.kind === 'playlist' && view.data?.next_offset != null) {
      const action = this._action;
      const valid = () =>
        this.isConnected &&
        this._view === view &&
        this._action === action &&
        this.entity === entity &&
        this._key === this._catalogueKey &&
        this.hass.connection === hass.connection;
      const loaded = await this._readPlaylist(view, valid);
      if (!valid()) return;
      if (!loaded) this._toast('Не удалось получить продолжение. Играют загруженные треки.', 'warning');
      if (kind === 'playlist') item = view.data;
    }
    const origin = queueSource({ kind: view.kind, title, id: view.item?.id });
    const result = await this._sendPlay(item, kind, origin);
    if (kind !== 'track') bindEntries(result, view.data?.tracks);
    if (result?.success === false) throw Error('play');
    if (hass.user?.id === this.hass.user?.id)
      recordSource(
        this,
        { section: 'catalog', kind: view.kind, title, query, id: view.item?.id, track, song: item.title },
        entity,
      );
  }
  async _sendPlay(item, kind, origin = {}) {
    const player = this.entity;
    const id = String(item.id ?? item.track_id);
    const extra = this.transcode && !this._native ? { transcode: true } : {};
    if (!ID.test(id) && !item.url) throw Error('track');
    if (kind === 'track' && this.modules.zvuk) {
      return playZvukTrack(
        this.hass,
        player,
        id,
        extra.transcode,
        this._native ? null : sequenceFrom(this._view.data?.tracks, item, this._view.data?.playback_ids),
        origin,
      );
    }
    if (!this._native) {
      const track_ids = item.tracks.slice(0, 2000).map((t) => String(t.id ?? t.track_id));
      return this.hass.callWS({
        type: 'zvuk/queue',
        action: 'start',
        player,
        track_ids,
        ...extra,
        ...origin,
      });
    }
    const result = await this.hass.callWS({
      type: 'sboom/play',
      ...this._target,
      ...(item.url ? { url: item.url } : { kind, content_id: id }),
    });
    if (result?.success === false) throw Error('play');
  }

  _mix(item, kind) {
    if (!this._canPlay) return;
    const seed = String(item.id ?? item.track_id);
    if (!ID.test(seed)) return;
    this._run(async (current) => {
      let ids;
      if (this._native) {
        const result = await this.hass.callWS({
          type: 'sboom/radio',
          action: 'start',
          ...this._target,
          kind,
          seed,
        });
        ids = result.tracks?.map((t) => t.id ?? t.track_id);
      } else {
        const result = await this.hass.callWS({ type: 'zvuk/music', action: 'radio', kind, seed });
        if (!current()) return;
        ids = result.tracks.map((t) => String(t.id));
        if (!ids.length) throw Error('empty');
        await this.hass.callWS({
          type: 'zvuk/queue',
          action: 'start',
          player: this.entity,
          track_ids: ids,
          ...queueSource({ kind, id: seed, title: 'Подбор · ' + (item.title || seed) }),
          transcode: !!this.transcode,
        });
      }
      if (current())
        recordSource(this, {
          section: 'radio',
          kind,
          id: seed,
          title: 'Подбор · ' + (item.title || seed),
          ids,
        });
    }, 'Подбор запущен');
  }

  _enqueue(id) {
    if (!this._canPlay || !this._target) return;
    this._run(async (current) => {
      const target = { type: 'sboom/radio', ...this._target };
      const { revision } = await this.hass.callWS({ ...target, action: 'status' });
      if (!current()) return;
      await this.hass.callWS({
        ...target,
        action: 'enqueue',
        ...(revision ? { revision } : {}),
        content_id: id,
        position: 'end',
      });
    }, 'Трек добавлен в очередь');
  }

  _inspect(raw, kind, anchor) {
    const item = musicItem(raw, kind);
    if (!item) return;
    this._run(async (current) => {
      const account = this.modules.zvuk
        ? await this.hass.callWS({ type: 'zvuk/account', action: 'status' }).catch(() => null)
        : null;
      if (current()) this._menu = { item: { ...item, cover_url: raw.cover_url }, raw, account, anchor };
    });
  }

  _actions() {
    if (!this._menu) return nothing;
    const { item, raw, account, anchor } = this._menu;
    const close = () => (this._menu = null);
    if (this._target && this.tools && this.saveTools)
      return html`<sberstack-sound-actions
        .hass=${this.hass}
        .item=${item}
        .tools=${this.tools}
        .account=${account}
        .home=${this._target}
        .targets=${this.targets || []}
        .saveTools=${this.saveTools}
        @dismiss=${close}
      ></sberstack-sound-actions>`;
    return html`<sberstack-music-menu
      .hass=${this.hass}
      .item=${item}
      .account=${account}
      .anchor=${anchor}
      .play=${this._canPlay ? () => this._start(raw) : null}
      .openItem=${() => this._open({ ...raw, type: item.kind })}
      .related=${this.modules.zvuk ? () => this._open({ type: 'related', id: item.id, title: 'Похожие · ' + item.title }) : null}
      .enqueue=${this._target && this._canPlay ? () => this._enqueue(item.id) : null}
      @dismiss=${close}
    ></sberstack-music-menu>`;
  }

  _more(raw, kind) {
    if ((!this.modules.zvuk && !this.tools) || !ID.test(raw.id ?? raw.track_id)) return nothing;
    return html`<button
      class="more"
      aria-haspopup="dialog"
      ?disabled=${!!this._action}
      aria-label=${'Действия · ' + (raw.title || raw.id)}
      @click=${(event) => this._inspect(raw, kind, event.currentTarget)}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="4" cy="12" r="2" />
        <circle cx="12" cy="12" r="2" />
        <circle cx="20" cy="12" r="2" />
      </svg>
    </button>`;
  }

  _row(track, index = null) {
    const id = String(track.id ?? track.track_id ?? '');
    const active = this.snapshot?.track?.track_id ?? this._state?.attributes.media_content_id;
    return html`<div class="with-menu">
      <sberstack-sound-track-row
        .track=${track}
        .index=${index}
        .active=${this.playing ? isCurrent(this.playing, track, this._view.data?.tracks) : this._native && !!id && id === String(active)}
        navigable
        .disabled=${!this._canPlay || !!this._action}
      ></sberstack-sound-track-row>
      ${
        this._target && this._canPlay && ID.test(id)
          ? html`<button
              class="more"
              ?disabled=${!!this._action}
              title="Добавить в очередь"
              aria-label=${'В очередь · ' + (track.title || id)}
              @click=${() => this._enqueue(id)}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M3 5h14v2H3zm0 5h14v2H3zm0 5h9v2H3zm15-2h2v3h3v2h-3v3h-2v-3h-3v-2h3z" />
              </svg>
            </button>`
          : nothing
      }
      ${
        this._canPlay && ID.test(id)
          ? html`<button
              class="more"
              ?disabled=${!!this._action}
              title="Подбор по треку"
              aria-label=${'Подбор по треку · ' + (track.title || id)}
              @click=${() => this._mix(track, 'track')}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path
                  d="M3 9v6m4-10v14m5-17v20m5-16v12m4-9v6"
                  stroke="currentColor"
                  stroke-width="2"
                  fill="none"
                />
              </svg>
            </button>`
          : nothing
      }
      ${this._more(track, 'track')}
    </div>`;
  }

  _shelf(items, type, grid = false) {
    return html`<div class=${grid ? 'covers' : 'shelf'}>
      ${items.map(
        (item) =>
          html`<div class="tile-wrap" style=${palette(item)}>
            <sberstack-sound-tile .item=${{ ...item, type }} .shape=${type === 'artist' ? 'round' : 'square'}>
            </sberstack-sound-tile>
            ${labels[type] ? this._more(item, type) : nothing}
            ${type==='station' && this.hass.services?.zvuk?.play ? html`<button class="more" title="В автоматизацию" aria-label=${'В автоматизацию · '+item.title} @click=${()=>requestAutomation(this,{...item,kind:type})}>${icon('',automationIcon)}</button>`:nothing}
          </div>`,
      )}
    </div>`;
  }

  _results(view) {
    const { artists, releases, tracks, playlists } = view.data || {};
    const discover = view.kind === 'discover';
    if (!artists?.length && !releases?.length && !tracks?.length && !playlists?.length) {
      if (!discover) return html`<div class="empty" role="status">Ничего не найдено</div>`;
      return html`<div class="empty">
        ${icon('music')}
        <p>Найдите трек, исполнителя или альбом.<br />Можно вставить ссылку Zvuk или ID трека.</p>
        ${this.modules.zvuk ? html`<button class="action" @click=${() => this._load(view)}>Обновить подборки</button>` : nothing}
      </div>`;
    }
    return html`<div class="sections">
      ${
        artists?.length
          ? html`<section>
              <h3 class="section-title">Исполнители</h3>
              ${this._shelf(artists, 'artist')}
            </section>`
          : nothing
      }
      ${
        releases?.length
          ? html`<section>
              <h3 class="section-title">Альбомы</h3>
              ${this._shelf(releases, 'release')}
            </section>`
          : nothing
      }
      ${
        tracks?.length
          ? html`<section>
              <h3 class="section-title">Треки</h3>
              <div class="rows">${tracks.map((t) => this._row(t))}</div>
            </section>`
          : nothing
      }
      ${
        playlists?.length
          ? html`<section>
              <h3 class="section-title">${discover ? 'Подборки Zvuk' : 'Плейлисты'}</h3>
              ${this._shelf(playlists, 'playlist', discover)}
            </section>`
          : nothing
      }
    </div>`;
  }

  _artistLink(artist) {
    const item = typeof artist === 'string' ? { title: artist } : artist;
    return html`<button class="artist-link" @click=${() => this._open({ ...item, type: 'artist' })}>
      ${item.title || item.name}
    </button>`;
  }

  _header(data, kind) {
    const artist = kind === 'artist';
    const artists =
      Array.isArray(data.artists) && data.artists.length ? data.artists : data.artist ? [data.artist] : [];
    const play = { artist: 'исполнителя', release: 'альбом', playlist: 'плейлист' }[kind];
    const canPlay = this._canPlay && (this._native || !!data.tracks?.length);
    return html`<header class="entity" style=${palette(data)}>
      <sberstack-music-item
        class="entity-art"
        layout="hero"
        .kind=${kind}
        .item=${data}
      ></sberstack-music-item>
      <div class="entity-meta">
        <div class="entity-kind">${labels[kind]}</div>
        <h2 class="entity-name">${data.title || '—'}</h2>
        <div class="entity-sub">
          ${
            artist
              ? data.genres?.join(' · ')
              : html` ${artists.map((a, i) => html`${i ? ', ' : ''}${this._artistLink(a)}`)}
                ${data.year ? (artists.length ? ' · ' : '') + data.year : nothing}`
          }
        </div>
        <div class="controls">
          <button
            class="play-pill"
            aria-label=${'Слушать ' + play}
            ?disabled=${!canPlay || !!this._action}
            @click=${() => this._start(data, kind)}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4v16l14-8z" /></svg>Слушать
          </button>
          ${artist && this._canPlay ? html`<button class="action" ?disabled=${!!this._action} @click=${() => this._mix(data, 'artist')}>Подбор по артисту</button>` : nothing}
          ${this._more(data, kind)}
        </div>
        ${!this._native && canPlay ? html`<small>${data.total > data.tracks.length ? 'Показано треков · ' + data.tracks.length + ' из ' + data.total : 'Треков · ' + data.tracks.length}</small>` : nothing}
      </div>
    </header>`;
  }

  _detail(view) {
    const { kind, data } = view;
    const { tracks = [], releases = [], related_artists = [] } = data;
    const artist = kind === 'artist';
    const more = this.modules.zvuk && (artist ? data.cursor : data.next_offset != null);
    return html`${this._header(data, kind)}
      <div class="sections">
        ${
          tracks.length
            ? html`<section>
                <h3 class="section-title">
                  ${artist ? 'Популярное' : data.total ? 'Треки · ' + data.total : 'Треки'}
                </h3>
                <div class="rows">${tracks.map((t, i) => this._row(t, artist ? null : i + 1))}</div>
              </section>`
            : nothing
        }
        ${
          artist && (releases.length || more)
            ? html`<section>
                <h3 class="section-title">Дискография</h3>
                ${this._shelf(releases, 'release', true)}
              </section>`
            : nothing
        }
        ${
          more
            ? html`<button
                class="action load"
                ?disabled=${!!view.pending}
                @click=${() => this._load(view, false, true)}
              >
                ${view.pending ? 'Загрузка…' : artist ? 'Ещё альбомы' : 'Ещё треки'}
              </button>`
            : nothing
        }
        ${
          related_artists.length
            ? html`<section>
                <h3 class="section-title">Похожие исполнители</h3>
                ${this._shelf(related_artists, 'artist')}
              </section>`
            : nothing
        }
        ${
          !tracks.length && !releases.length && !related_artists.length && !more
            ? html`<div class="empty">${artist ? 'Нет данных исполнителя' : 'Треклист пуст'}</div>`
            : nothing
        }
      </div>`;
  }

  _shelves(view) {
    const { sections = [], stations = [] } = view.data;
    if (stations.length)
      return html`${this._native || !this._canPlay ? html`<p class="hint">Для эфира выберите внешний плеер с поддержкой интернет-радио.</p>` : nothing}
      ${this._shelf(stations, 'station', true)}
      ${stations.length % 50 === 0 && stations.length < 10000 ? html`<button class="action" ?disabled=${!!view.pending} @click=${() => this._load(view, false, true)}>Ещё станции</button>` : nothing}`;
    if (!sections.length) return html`<p class="hint">Здесь пока нет подборок.</p>`;
    return html`<div class="sections">
      ${sections.map(
        ({ title, items }) =>
          html`<section>
            ${title ? html`<h3 class="section-title">${title}</h3>` : nothing}
            ${Array.from(new Set(items.map((i) => i.type))).map((type) => {
              const rows = items.filter((i) => i.type === type);
              return type === 'track'
                ? html`<div class="rows">${rows.map((t) => this._row(t))}</div>`
                : this._shelf(rows, type, sections.length === 1);
            })}
          </section>`,
      )}
    </div>`;
  }

  _page(view) {
    const { kind, data, error, pending } = view;
    if (!data && !error && (pending || kind === 'search'))
      return html`<div class="spinner" role="status" aria-label="Загрузка"></div>`;
    if (error && !data)
      return html`<p role="alert" class="hint">
        ${error} <button class="action" @click=${() => this._load(view)}>Повторить</button>
      </p>`;
    return html`${error ? html`<p role="alert" class="hint">${error}</p>` : nothing}
    ${kind === 'grid' ? this._shelves(view) : ['related', 'discover', 'search'].includes(kind) ? this._results(view) : this._detail(view)}`;
  }

  _cross() {
    return html`<svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
    >
      <path d="M6 6l12 12M18 6 6 18" />
    </svg>`;
  }

  render() {
    const view = this._view;
    if (!view) return nothing;
    const query = this._query.trim();
    const direct = (ID.test(query) || LINK.test(query)) && this._canPlay;
    return html` <form @submit=${this._submit} role="search">
        <span class="search-icon">${icon('search')}</span>
        <input
          type="search"
          aria-label="Поиск в каталоге"
          placeholder="Трек, исполнитель, ссылка или ID"
          maxlength="2048"
          .value=${this._query}
          @input=${this._input}
          autocomplete="off"
          spellcheck="false"
        />
        ${
          this._query
            ? html`<button class="clear" type="button" aria-label="Очистить поиск" @click=${this._clear}>
                ${this._cross()}
              </button>`
            : nothing
        }
        ${
          direct
            ? html`<button type="submit" class="direct" ?disabled=${!!this._action}>
                ${LINK.test(query) && this.modules.zvuk ? 'Открыть' : 'Включить'}
              </button>`
            : nothing
        }
      </form>
      ${
        this._stack.length > 1
          ? html`<div class="nav">
              <button class="back" aria-label="Назад" @click=${() => this._navigate(null)}>
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 18l-6-6 6-6" /></svg>
              </button>
              <span class="nav-title"
                >${view.kind === 'search' ? 'Результаты поиска' : view.data?.title || view.item?.title || labels[view.kind]}</span
              >
            </div>`
          : nothing
      }
      <div
        class="view"
        @open=${(e) => {
          if (e.detail.track) this._start(e.detail.track);
          else if (e.detail.item) this._open(e.detail.item);
        }}
      >
        ${view.kind === 'discover' && this.modules.zvuk ? html`<nav class="browse" aria-label="Разделы каталога">${Object.entries(shelves).map(([id, title]) => html`<button class="action" @click=${() => this._open({ type: 'grid', id, title })}>${title}</button>`)}</nav>` : nothing}
        ${this._page(view)}
      </div>
      ${this._actions()}`;
  }

  static styles = [
    base,
    css`
      :host {
        display: block;
        container-type: inline-size;
        min-width: 0;
        color: var(--sb-ink, var(--_text));
        font-family: system-ui, 'Segoe UI', Roboto, sans-serif;
      }

      .browse {
        display: flex;
        gap: 6px;
        flex-wrap: wrap;
        margin: 0 0 14px;
      }
      .browse button.action {
        font: inherit;
        font-size: 13px;
        padding: 6px 10px;
        min-height: 36px;
        border-radius: 4px;
      }
      form {
        position: relative;
        display: block;
      }
      .search-icon,
      .clear {
        position: absolute;
        top: 50%;
        transform: translateY(-50%);
        display: inline-flex;
        color: var(--sb-ink-faint, var(--_secondary));
      }
      .search-icon {
        left: 14px;
        pointer-events: none;
      }
      .search-icon svg,
      .clear svg {
        width: 18px;
        height: 18px;
        display: block;
        fill: none;
        stroke: currentColor;
        stroke-width: 2;
        stroke-linecap: round;
      }
      input[type='search'] {
        width: 100%;
        box-sizing: border-box;
        padding: 12px 44px;
        border: 1px solid var(--sb-line, var(--_line));
        border-radius: var(--ss-radius, 4px);
        background: var(--sb-elev, var(--_surface));
        color: var(--sb-ink, var(--_text));
        font-size: 15px;
        font-family: inherit;
        transition:
          border-color 0.18s ease,
          box-shadow 0.18s ease;
      }
      input::placeholder {
        color: var(--sb-ink-dim, var(--_secondary));
      }
      input:hover {
        border-color: color-mix(in srgb, var(--sb-ink, var(--_text)) 16%, transparent);
      }
      input[type='search']:focus {
        outline: none;
        border-color: var(--sb-accent, var(--_accent));
        box-shadow: 0 0 0 3px var(--sb-glow-soft);
      }
      input::-webkit-search-cancel-button {
        -webkit-appearance: none;
        appearance: none;
      }
      .clear {
        right: 8px;
        width: 30px;
        height: 30px;
        align-items: center;
        justify-content: center;
        border: none;
        border-radius: var(--ss-radius, 4px);
        background: transparent;
        color: var(--sb-ink-dim, var(--_secondary));
        cursor: pointer;
        transition:
          background 0.16s ease,
          color 0.16s ease;
      }
      .clear:hover {
        background: var(--sb-elev-2, var(--_tint));
        color: var(--sb-ink, var(--_text));
      }

      .nav {
        display: flex;
        align-items: center;
        gap: 8px;
        margin-top: 12px;
      }
      .controls {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 6px;
        margin-block: 10px;
      }
      .covers {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(min(126px, 45%), 1fr));
        gap: 6px;
        --tile-width: 100%;
      }
      .covers .tile-wrap {
        min-width: 0;
      }
      .load {
        margin-block: 8px;
        width: 100%;
      }
      .hint {
        margin: 6px 0 12px;
        color: var(--sb-ink-dim, var(--_secondary));
        font-size: 13px;
        line-height: 1.5;
        overflow-wrap: anywhere;
      }
      .with-menu {
        display: flex;
        align-items: center;
        min-height: 48px;
      }
      .with-menu sberstack-sound-track-row {
        flex: 1;
        min-width: 0;
      }
      .tile-wrap {
        position: relative;
        scroll-snap-align: start;
      }
      .more {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        flex: none;
        width: 40px;
        height: 40px;
        padding: 0;
        cursor: pointer;
        color: var(--sb-ink-dim, var(--_secondary));
        background: transparent;
        border: 0;
        border-radius: var(--ss-radius, 4px);
      }
      .more:hover {
        color: var(--sb-ink, var(--_text));
        background: var(--sb-elev-2, var(--_tint));
      }
      .more svg {
        width: 20px;
        fill: currentColor;
      }
      .tile-wrap .more {
        position: absolute;
        top: 6px;
        right: 4px;
        color: white;
        background: var(--sb-frost, rgba(12, 15, 21, 0.62));
        border-radius: var(--ss-radius, 4px);
        width: 36px;
        height: 36px;
      }
      .back {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: var(--sb-button-height, 38px);
        height: var(--sb-button-height, 38px);
        flex: none;
        border: 1px solid var(--sb-line, var(--_line));
        border-radius: var(--ss-radius, 4px);
        background: transparent;
        color: var(--sb-ink-dim, var(--_secondary));
        cursor: pointer;
        transition:
          color 0.15s ease,
          background 0.15s ease,
          border-color 0.15s ease;
      }
      .back:hover {
        color: var(--sb-ink, var(--_text));
        background: var(--sb-elev-2, var(--_tint));
      }
      .back svg {
        width: 18px;
        height: 18px;
        fill: none;
        stroke: currentColor;
        stroke-width: 2;
        stroke-linecap: round;
        stroke-linejoin: round;
      }
      .nav-title {
        min-width: 0;
        font-size: 15px;
        font-weight: 600;
        color: var(--sb-ink, var(--_text));
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .view {
        position: relative;
        margin-top: 14px;
      }
      .rows {
        display: flex;
        flex-direction: column;
        gap: 2px;
      }
      .sections {
        display: flex;
        flex-direction: column;
        gap: 22px;
      }
      .section-title {
        margin: 0 0 10px;
        font-size: 11px;
        font-weight: 600;
        text-transform: uppercase;
        letter-spacing: 0.14em;
        color: var(--sb-ink-dim, var(--_secondary));
      }

      .shelf {
        display: flex;
        gap: 12px;
        overflow-x: auto;
        padding-bottom: 6px;
        scrollbar-width: thin;
        scrollbar-color: var(--sb-line, var(--_line)) transparent;
        scroll-snap-type: x proximity;
      }
      .entity {
        display: flex;
        gap: 18px;
        align-items: center;
        margin-bottom: 22px;
        padding: 10px;
        border-radius: var(--ss-radius, 4px);
        background: linear-gradient(
          90deg,
          color-mix(in srgb, var(--art-color, transparent) 16%, transparent),
          transparent
        );
      }
      .entity .controls {
        margin: 0;
      }
      .entity .play-pill {
        margin-top: 0;
      }
      .entity .entity-name {
        overflow-wrap: anywhere;
      }
      .entity-art {
        width: 132px;
        height: 132px;
        flex: none;
        object-fit: cover;
        background: var(--sb-elev-2, var(--_tint));
        box-shadow: 0 8px 24px rgba(0, 0, 0, 0.35);
      }
      .entity-meta {
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 6px;
        padding-bottom: 2px;
      }
      .entity-kind {
        font-size: 11px;
        font-weight: 600;
        text-transform: uppercase;
        letter-spacing: 0.14em;
        color: var(--sb-ink-dim, var(--_secondary));
      }
      .entity-name {
        margin: 0;
        font-family: var(--sb-disp, 'SF Pro Display', 'Inter', system-ui, sans-serif);
        font-size: 26px;
        font-weight: 700;
        letter-spacing: -0.02em;
        line-height: 1.1;
        color: var(--sb-ink, var(--_text));
        overflow: hidden;
        text-overflow: ellipsis;
        display: -webkit-box;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
      }
      .entity-sub {
        font-size: 13px;
        color: var(--sb-ink-dim, var(--_secondary));
        overflow-wrap: anywhere;
      }
      .play-pill {
        align-self: flex-start;
        margin-top: 6px;
        display: inline-flex;
        align-items: center;
        gap: 8px;
        padding: 9px 18px 9px 14px;
        border: none;
        border-radius: var(--ss-radius-sm, 3px);
        background: var(--sb-accent, var(--_accent));
        color: var(--sb-stage, var(--_surface));
        font-size: 14px;
        font-weight: 700;
        font-family: inherit;
        cursor: pointer;
        box-shadow: 0 6px 18px var(--sb-glow-soft);
        transition:
          transform 0.15s ease,
          filter 0.15s ease;
      }
      .play-pill:hover {
        transform: translateY(-1px);
        filter: brightness(1.08);
      }
      .play-pill:active {
        transform: translateY(0);
      }
      .play-pill svg {
        width: 16px;
        height: 16px;
        fill: currentColor;
      }
      .empty {
        padding: 26px 8px 30px;
        text-align: center;
        color: var(--sb-ink-faint, var(--_secondary));
        font-size: 13px;
      }
      .spinner {
        margin: 30px auto;
        width: 26px;
        height: 26px;
        border-radius: var(--ss-radius, 4px);
        border: 2.5px solid var(--sb-line, var(--_line));
        border-top-color: var(--sb-accent, var(--_accent));
        animation: spin 0.8s linear infinite;
      }
      @keyframes spin {
        to {
          transform: rotate(360deg);
        }
      }

      :focus-visible {
        outline: 2px solid var(--sb-accent, var(--_accent));
        outline-offset: 2px;
      }
      input:focus-visible {
        outline: none;
      }
      @media (prefers-reduced-motion: reduce) {
        input,
        .back,
        .clear,
        .play-pill {
          transition: none;
        }
        .play-pill:hover {
          transform: none;
        }
        .spinner {
          animation: none;
        }
      }

      @container (max-width: 480px) {
        .entity {
          gap: 14px;
        }
        .entity-art {
          width: min(96px, 31cqw);
          height: min(96px, 31cqw);
        }
        .entity-name {
          font-size: 21px;
        }
      }
      @container (max-width: 310px) {
        .entity {
          gap: 10px;
          padding: 6px;
        }
        .entity .play-pill {
          padding-inline: 9px;
          gap: 4px;
        }
        .more {
          width: 36px;
        }
        input[type='search'] {
          font-size: 14px;
          padding-inline: 36px;
        }
        .search-icon {
          left: 10px;
        }
      }
      @container (max-width: 260px) {
        .entity {
          align-items: flex-start;
        }
      }
      button {
        cursor: pointer;
        font-family: inherit;
      }
      button:disabled {
        opacity: 0.58;
        cursor: default;
      }
      .view {
        max-height: min(76dvh, 960px);
        overflow: auto;
        scrollbar-width: thin;
        scrollbar-color: var(--sb-line, var(--_line)) transparent;
      }
      .tile-wrap {
        flex: none;
      }
      .empty svg {
        margin: auto;
        width: 36px;
        height: 36px;
      }
      .artist-link {
        border: 0;
        padding: 0;
        background: none;
        color: inherit;
        font: inherit;
      }
      .artist-link:hover {
        text-decoration: underline;
        color: var(--sb-ink, var(--_text));
      }
      .artist-link:focus-visible {
        outline-offset: -2px;
      }
      .direct {
        position: absolute;
        top: 50%;
        right: 6px;
        transform: translateY(-50%);
        background: var(--sb-accent, var(--_accent));
        color: var(--sb-stage, var(--_surface));
        padding: 8px 10px;
        width: 88px;
        border: none;
        border-radius: var(--ss-radius, 4px);
        font-weight: 600;
      }
      form:has(.direct) .clear {
        right: 94px;
      }
      form:has(.direct) input {
        padding-right: 126px;
      }
      .action {
        color: var(--sb-ink, var(--_text));
        background: var(--sb-elev-2, var(--_tint));
        padding: 10px 14px;
        border-radius: var(--ss-radius, 4px);
        font: var(--sb-control-font, inherit);
        border: 0;
      }
      .action:hover {
        color: var(--sb-accent, var(--_accent));
      }
      small {
        color: var(--sb-ink-dim, var(--_secondary));
        font-size: 12px;
      }
    `,
  ];
}

define('sberstack-explorer', Explorer);
