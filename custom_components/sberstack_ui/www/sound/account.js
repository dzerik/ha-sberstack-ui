await import('./item.js' + new URL(import.meta.url).search);
/** Личный Zvuk. Панель и карточка используют одну сессию текущего пользователя HA. */
const version = new URL(import.meta.url).search;
const { LitElement, html, css, nothing, base, controls, define, brand } = await import('../ui.js' + version);
const { flowAutomation } = await import('./automation.js' + version);
const { choiceStyles } = await import('./styles.js' + version);

const { sequenceFrom, isCurrent } = await import('./music.js' + version);
const sections = [
  ['recommendations', 'Для вас'],
  ['playlists', 'Мои плейлисты'],
];
const moreSections = [
  ['statistics', 'Статистика'],
  ['hidden', 'Чёрный список'],
  ['podcasts', 'Подкасты'],
  ['episodes', 'Выпуски'],
];
const countLabels = [
  ['tracks', 'Треки'],
  ['artists', 'Артисты'],
  ['releases', 'Релизы'],
  ['playlists', 'Плейлисты'],
  ['history', 'Недавние'],
];

function dateLabel(value, time = false) {
  if (!value) return '';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '';
  return date.toLocaleString(
    'ru-RU',
    time ? { dateStyle: 'short', timeStyle: 'short' } : { dateStyle: 'medium', timeZone: 'UTC' },
  );
}

function metrics(data, labels) {
  const present = labels.filter(([key]) => Number.isInteger(data?.[key]) && data[key] >= 0);
  return present.length
    ? html`<dl class="metrics">
        ${present.map(
          ([key, title]) =>
            html`<div>
              <dt>${title}</dt>
              <dd>${data[key].toLocaleString('ru-RU')}</dd>
            </div>`,
        )}
      </dl>`
    : nothing;
}

// Позиции Zvuk отсчитываются от 1. В tracks могут отсутствовать недоступные
// песни. Слоты сохраняют и их, и каждое отдельное вхождение одного трека.
function editSlots(playlist) {
  if (
    playlist?.owned !== true ||
    playlist.next_offset != null ||
    !playlist.edit_revision ||
    !Array.isArray(playlist.edit_ids)
  )
    return null;
  const slots = playlist.edit_ids.map((id) => ({ id: String(id) }));
  for (const track of playlist.tracks) {
    const slot = slots[track.position - 1];
    if (!slot || slot.track || slot.id !== String(track.id)) return null;
    slot.track = track;
  }
  return slots;
}

class StackAccount extends LitElement {
  static get properties() {
    return {
      hass: { attribute: false },
      account: { attribute: false },
      resume: { attribute: false },
      addTrackId: { attribute: false },
      native: { attribute: false },
      playable: { attribute: false },
      playing: { attribute: false },
      canOpenActions: { type: Boolean, attribute: false },
      refreshToken: { attribute: false },
      _profileState: { state: true },
      _more: { state: true },
      _panel: { state: true },
      _busy: { state: true },
      _qr: { state: true },
      _error: { state: true },
      _notice: { state: true },
      _dialog: { state: true },
      _section: { state: true },
      _lists: { state: true },
      _playlist: { state: true },
      _draft: { state: true },
    };
  }

  constructor() {
    super();
    this._requestId = 0;
    this._reset();
  }

  get _connected() {
    return this.account?.connected && !this.account.expired;
  }

  _clearPassword() {
    const input = this.renderRoot?.querySelector('input[type="password"]');
    if (input) input.value = '';
  }

  _reset(notice = '') {
    this._endLogin();
    this._clearPassword();
    this._requestId++;
    this._busy = this._dialog = this._section = '';
    this._error = '';
    this._notice = notice;
    this._lists = this._playlist = this._draft = this._panel = null;
    this._more = false;
  }

  disconnectedCallback() {
    this._profileState = null;
    this._reset();
    super.disconnectedCallback();
  }

  connectedCallback() {
    super.connectedCallback();
    if (this.hasUpdated) this.requestUpdate();
  }

  willUpdate(changed) {
    // Lit продолжает запланированные обновления после удаления элемента.
    // Сброс выбора при уходе из каталога не должен снова запросить списки.
    if (this.isConnected === false) return;
    if (this._qr && this._qr.connection !== this.hass?.connection) this._endLogin();
    const old = changed.get('account');
    const switched = this._owner && this._owner !== this.hass?.user?.id;
    this._owner = this.hass?.user?.id;
    const relinked =
      changed.has('account') &&
      (old?.revision !== this.account?.revision ||
        old?.connected !== this.account?.connected ||
        old?.expired !== this.account?.expired);
    if (switched || relinked) {
      this._reset();
      // При смене HA-пользователя ждём статус его аккаунта от родителя.
      this._profileState = switched && !relinked ? { waiting: true } : null;
    } else if (changed.has('addTrackId')) this._reset(this.addTrackId ? '' : this._notice);
    if (changed.has('resume') && this.resume && this._connected && !this.addTrackId && !this._draft) {
      this._restore(this.resume);
    }
    if (changed.has('refreshToken') && this.addTrackId) this._profileState = null;
    if (switched && this.addTrackId) this._emit('add-done');
    else if (this.addTrackId && this._connected && !this._section) this._loadLists('playlists');
  }

  async _restore(src) {
    const same = () => this.isConnected && this.resume === src && this._section === src.kind && !this._draft;
    if (sections.some(([id]) => id === src.kind)) {
      await this._loadLists(src.kind);
      if (!same() || !this._lists || !src.id) return;
      await this._open(src.id);
    } else if (['favorites', ...moreSections.map(([k]) => k)].includes(src.kind)) {
      await this._loadPanel(src.kind);
    }
    if (!['favorites', 'playlists', 'recommendations'].includes(src.kind)) return;
    while (same() && !this._error) {
      const page = this._playlist || this._panel;
      if (!page?.tracks) return;
      const target = page.playback_ids?.includes(this.playing?.id) ? this.playing.id : src.track;
      const offset = page.next_offset;
      const found =
        target === this.playing?.id
          ? page.tracks.some((row) => isCurrent(this.playing, row, page.tracks, page.playback_ids))
          : page.tracks.some((row) => String(row.id) === target);
      if (!target || offset == null || offset >= 2000 || found) break;
      if (this._playlist) await this._open(src.id, offset);
      else await this._loadPanel(src.kind, offset);
      const next = (this._playlist || this._panel)?.next_offset;
      if (next == null || next <= offset) break;
    }
    if (!same()) return;
    await this.updateComplete;
    if (!same()) return;
    const rows = [...this.renderRoot.querySelectorAll('[data-track]')];
    const row =
      rows.find((el) => el.active || el.getAttribute('aria-current') === 'true') ||
      rows.find((el) => el.dataset.track === src.track);
    row?.scrollIntoView({ block: 'nearest' });
  }

  updated(changed) {
    if (changed.has('refreshToken') || !this._profileState) return this._loadProfile();
  }

  // Фоновый запрос не занимает _busy и не отменяет команды пользователя.
  // Сброс сессии и следующее обновление заменяют объект ожидающего запроса.
  async _loadProfile() {
    const user = this.hass?.user?.id;
    const revision = this.account?.revision;
    if (
      this.isConnected === false ||
      !this._connected ||
      !user ||
      !revision ||
      this._profileState?.waiting ||
      this.addTrackId
    )
      return;
    const request = (this._profileState = { loading: true, data: this._profileState?.data });
    const current = () =>
      this._profileState === request &&
      user === this.hass?.user?.id &&
      revision === this.account?.revision &&
      this._connected;
    try {
      const data = await this.hass.callWS({ type: 'zvuk/account', action: 'profile', revision });
      if (current()) this._profileState = data ? { data } : { error: true };
    } catch (error) {
      if (!current()) return;
      this._profileState = { error: true };
      if (['expired', 'account_changed'].includes(error?.code)) this._emit('changed');
    }
  }

  _emit(name, detail = null) {
    this.dispatchEvent(
      new CustomEvent('sberstack-sound-account-' + name, { bubbles: true, composed: true, detail }),
    );
  }

  async _run(action, fields, done) {
    if (
      this.isConnected === false ||
      this._busy ||
      !this.hass ||
      !this.account ||
      (!this._connected && !['connect', 'disconnect', 'import_sboom'].includes(action))
    )
      return;
    this._busy = action;
    this._error = this._notice = '';
    const request = ++this._requestId;
    const user = this.hass.user?.id;
    const revision = this.account.revision;
    const current = () =>
      this._requestId === request && user === this.hass?.user?.id && revision === this.account?.revision;
    let result;
    try {
      result =
        action === 'connect'
          ? await this.hass.callApi('POST', 'zvuk/account', { token: fields.token, revision: revision || '' })
          : action === 'favorites'
            ? await this.hass.callWS({
                type: 'zvuk/music',
                action: 'library',
                section: 'favorites',
                ...fields,
              })
            : await this.hass.callWS({
                type: 'zvuk/account',
                action,
                ...fields,
                ...(revision ? { revision } : {}),
              });
    } catch (error) {
      if (!current()) return;
      this._busy = '';
      const unavailable =
        error?.status === 503 ||
        error?.message === 'zvuk_unavailable' ||
        error?.body?.message === 'zvuk_unavailable';
      this._error =
        action === 'connect' && unavailable
          ? 'Zvuk сейчас недоступен. Попробуйте подключиться позже.'
          : action === 'connect'
            ? 'Не удалось подключить Zvuk. Проверьте токен в профиле и вставьте его снова.'
            : action === 'update'
              ? 'Не удалось сохранить изменения. Откройте плейлист заново и проверьте его состав.'
              : 'Zvuk не выполнил запрос. Проверьте подключение и повторите попытку.';
      this._emit('changed');
      return;
    }
    if (!current()) return;
    this._busy = '';
    return done(result);
  }

  _status(action, fields = {}) {
    return this._run(action, fields, ({ connected, expired, revision }) => {
      this._reset();
      if (action === 'sync') {
        this._profileState = null;
        this._notice = 'Библиотека обновлена';
      } else this._profileState = { waiting: true };
      this._emit('changed', { connected, expired, revision });
    });
  }

  _connect() {
    const input = this.renderRoot.querySelector('input[type="password"]');
    const token = input.value.trim();
    input.value = '';
    if (!token || /[\s"{}]/.test(token)) {
      this._error = 'Вставьте только значение token без кавычек.';
      return;
    }
    return this._status('connect', { token });
  }

  _loadLists(section) {
    this._more = false;
    this._panel = null;
    this._section = section;
    this._dialog = '';
    this._playlist = this._lists = null;
    return this._run(section, {}, (data) => {
      this._lists = data.playlists.filter((item) => !this.addTrackId || item.owned === true);
    });
  }

  _loadPanel(section, offset = 0) {
    if (this._busy || this._draft || !this._connected) return;
    const previous = offset ? this._panel : null;
    this._more = true;
    this._section = section;
    this._dialog = '';
    this._playlist = this._lists = null;
    this._panel = previous;
    return this._run(section, offset ? { offset } : {}, (data) => {
      if (!previous) {
        this._panel = data;
        return;
      }
      const merged = { ...data };
      for (const key of ['tracks', 'artists', 'releases']) {
        const items = [...(previous[key] || []), ...(data[key] || [])];
        merged[key] = [...new Map(items.map((item) => [String(item.id), item])).values()];
      }
      this._panel = merged;
    });
  }

  _remove(kind, item) {
    const key = kind + 's';
    if (!this._panel?.[key]?.includes(item)) return;
    const podcast = kind === 'podcast';
    const favorite = this._section === 'favorites';
    return this._run(
      podcast || favorite ? 'favorite' : 'hide',
      {
        kind,
        content_id: String(item.id),
        enabled: false,
      },
      () => {
        const panel = { ...this._panel, [key]: this._panel[key].filter((row) => row !== item) };
        if (favorite && kind === 'track' && Array.isArray(panel.playback_ids))
          panel.playback_ids = panel.playback_ids.filter((id) => String(id) !== String(item.id));
        // Общий offset у скрытых треков и артистов. После удаления берём страницу
        // с перекрытием, а повтор другой группы отбрасываем при объединении.
        if (!podcast && panel.next_offset != null) panel.next_offset = Math.max(0, panel.next_offset - 1);
        this._panel = panel;
        this._notice = favorite
          ? 'Убрано из избранного Zvuk'
          : podcast
            ? 'Подкаст убран из коллекции'
            : kind === 'track'
              ? 'Трек убран из скрытых'
              : 'Артист убран из скрытых';
      },
    );
  }

  _open(id, offset = 0) {
    const previous = offset ? this._playlist : null;
    return this._run('playlist', { content_id: String(id), offset }, (data) => {
      if (previous?.edit_revision && data.edit_revision && previous.edit_revision !== data.edit_revision) {
        this._error = 'Плейлист изменился. Откройте его заново.';
        this._playlist = null;
        return;
      }
      this._playlist = previous
        ? {
            ...data,
            tracks: [...previous.tracks, ...data.tracks],
            // Если одна из страниц не была пригодна для записи, не разрешаем её задним числом.
            edit_revision: previous.edit_revision && data.edit_revision,
          }
        : data;
      this._dialog = '';
    });
  }

  _edit() {
    this._draft = editSlots(this._playlist);
  }

  _move(from, to) {
    const slots = [...this._draft];
    if (!slots[from]?.track) return;
    if (to == null) slots.splice(from, 1);
    else if (slots[to]?.track) [slots[from], slots[to]] = [slots[to], slots[from]];
    this._draft = slots;
  }

  _save() {
    if (!this._draft) return;
    const { id, edit_revision } = this._playlist;
    return this._run(
      'update',
      {
        content_id: String(id),
        edit_revision,
        track_ids: this._draft.map((slot) => slot.id),
      },
      () => {
        this._draft = this._playlist = null;
        return this._open(id);
      },
    );
  }

  _add(item) {
    if (!this.addTrackId || item.owned !== true) return;
    return this._run('add', { content_id: String(item.id), track_ids: [String(this.addTrackId)] }, () => {
      this._finishAdd();
    });
  }

  _finishAdd() {
    this._notice = 'Трек добавлен в плейлист';
    this._emit('add-done', { added: true });
  }

  _submitTitle(event) {
    event.preventDefault();
    const title = event.currentTarget.elements.title.value.trim();
    if (!title || title.length > 100) {
      this._error = 'Введите название от 1 до 100 символов.';
      return;
    }
    const rename = this._dialog === 'rename';
    if (rename && this._playlist?.owned !== true) return;
    const fields = { title };
    if (rename) fields.content_id = String(this._playlist.id);
    else if (this.addTrackId) fields.track_ids = [String(this.addTrackId)];
    return this._run(rename ? 'rename' : 'create', fields, ({ id }) => {
      this._dialog = '';
      if (!rename) this._profileState = null;
      if (this.addTrackId) return this._finishAdd();
      const item = { id, title, owned: true };
      this._lists = rename
        ? this._lists.map((list) => (String(list.id) === String(id) ? { ...list, title } : list))
        : [item, ...this._lists];
      this._playlist = null;
      return this._open(id);
    });
  }

  _visibility() {
    const list = this._playlist;
    if (
      this._dialog !== 'visibility' ||
      this._draft ||
      list?.owned !== true ||
      typeof list.is_public !== 'boolean'
    )
      return;
    const enabled = !list.is_public;
    return this._run('visibility', { content_id: String(list.id), enabled }, () => {
      this._playlist = { ...list, is_public: enabled };
      this._show();
      this._notice = enabled ? 'Плейлист опубликован' : 'Плейлист скрыт';
    });
  }

  _delete() {
    if (this._dialog !== 'delete' || this._playlist?.owned !== true) return;
    const content_id = String(this._playlist.id);
    return this._run('delete', { content_id }, () => {
      this._profileState = null;
      this._lists = this._lists.filter((item) => String(item.id) !== content_id);
      this._playlist = null;
      this._dialog = '';
      this._notice = 'Плейлист удалён';
    });
  }

  _button(text, click, primary = false, disabled = false) {
    return html`<button
      class=${primary ? 'action primary' : 'action'}
      ?disabled=${!!this._busy || disabled}
      @click=${click}
    >
      ${text}
    </button>`;
  }

  _icon(label, path, click, disabled = false) {
    return html`<button
      class="icon"
      title=${label}
      aria-label=${label}
      ?disabled=${!!this._busy || disabled}
      @click=${click}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d=${path}></path></svg>
    </button>`;
  }

  _show(dialog = '') {
    this._endLogin();
    this._clearPassword();
    this._dialog = dialog;
    this._error = this._notice = '';
  }

  _endLogin(confirmed = false) {
    const qr = this._qr;
    if (!qr) return;
    clearTimeout(qr.timer);
    this._qr = null;
    if (!confirmed && qr.session) qr.cancel();
  }

  async _startLogin() {
    this._endLogin();
    this._clearPassword();
    this._error = '';
    const hass = this.hass,
      user = hass.user?.id,
      revision = this.account?.revision || '';
    const qr = { connection: hass.connection };
    this._qr = qr;
    const valid = () =>
      this.isConnected &&
      this._qr === qr &&
      user === this.hass?.user?.id &&
      (this.account?.revision || '') === revision &&
      this.hass.connection === hass.connection;
    const send = (action) =>
      hass.callApi('POST', 'zvuk/account', {
        action,
        revision,
        ...(qr.session ? { session: qr.session } : {}),
      });
    const fail = () => {
      if (!valid()) return;
      this._endLogin();
      this._error = 'Вход не подтверждён или срок кода истёк. Запросите новый код.';
    };
    const poll = async () => {
      if (!valid()) return this._qr === qr && this._endLogin();
      if (Date.now() >= qr.deadline) return fail();
      try {
        const status = await send('poll');
        if (!valid()) return;
        if (status.pending) qr.timer = setTimeout(poll, qr.delay);
        else if (status.connected) {
          this._endLogin(true);
          this._emit('changed', status);
        } else fail();
      } catch {
        fail();
      }
    };
    try {
      const result = await send('start');
      qr.session = result.session;
      qr.cancel = () =>
        send('cancel').catch(async () => {
          // Confirmation may have committed just before the cancellation reached HA.
          if (!this.isConnected || this._qr || this.hass?.user?.id !== user) return;
          const status = await this.hass.callWS({ type: 'zvuk/account', action: 'status' }).catch(() => null);
          if (
            this.isConnected &&
            !this._qr &&
            this.hass?.user?.id === user &&
            status &&
            status.revision !== revision
          )
            this._emit('changed', status);
        });
      if (!valid()) return qr.cancel();
      const url = new URL(result.url);
      if (
        url.origin !== 'https://id.zvuk.com' ||
        url.username ||
        url.password ||
        !result.image?.startsWith('data:image/png;base64,')
      )
        return fail();
      qr.image = result.image;
      qr.url = url.href;
      qr.deadline = Date.now() + result.expires_in * 1000;
      qr.delay = Math.max(2, result.interval) * 1000;
      qr.timer = setTimeout(poll, qr.delay);
      this.requestUpdate();
    } catch {
      fail();
    }
  }

  _login() {
    const qr = this._qr;
    if (qr)
      return html`<div class="signin">
        ${
          qr.image
            ? html`<img alt="QR-код для входа в Zvuk" src=${qr.image} />
                <p>Отсканируйте код камерой телефона или откройте ссылку и подтвердите вход.</p>
                <a href=${qr.url} target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer"
                  >Открыть Zvuk</a
                >`
            : html`<span role="status">Получаем код…</span>`
        }
        ${this._button('Отменить вход', () => this._endLogin())}
      </div>`;
    return html`<div class="line">${this._button('Войти по QR-коду', this._startLogin, true)}</div>
      <p>
        Для входа по токену войдите на
        <a href="https://zvuk.com/" target="_blank" rel="noopener noreferrer">zvuk.com</a>, откройте
        <a href="https://zvuk.com/api/tiny/profile" target="_blank" rel="noopener noreferrer"
          >данные профиля</a
        >
        и скопируйте значение <code>token</code> без кавычек.
      </p>
      <p>
        Home Assistant сохранит токен для вашего пользователя без отдельного шифрования. Он может попасть в
        резервные копии.
      </p>
      <div class="line">
        <input
          type="password"
          autocomplete="off"
          spellcheck="false"
          placeholder="Токен Zvuk"
          aria-label="Токен Zvuk"
          ?disabled=${!!this._busy}
          @keydown=${(e) => {
            if (e.key === 'Enter' && !e.isComposing) {
              e.preventDefault();
              this._connect();
            }
          }}
        />
        ${this._button(this.account.expired || this._connected ? 'Заменить' : 'Подключить', this._connect)}
        ${this._connected ? this._button('Отмена', () => this._show()) : nothing}
      </div>`;
  }

  _profileError() {
    return this._profileState?.error
      ? html`<div class="line">
          <span class="grow" role="status">Не удалось загрузить профиль</span>
          ${this._button('Повторить', this._loadProfile)}
        </div>`
      : nothing;
  }

  _settings() {
    const data = this._profileState?.data || {};
    const registered = dateLabel(data.registered);
    const synced = dateLabel(data.synced_at, true);
    const until = dateLabel(data.subscription_until);
    return html`
      <div class="line">
        <strong class="grow">Настройки профиля Zvuk</strong>
        ${this._icon('Закрыть', 'M6 6l12 12M6 18L18 6', () => this._show())}
      </div>
      ${this._profileError()} ${registered ? html`<p>В Zvuk с ${registered}</p>` : nothing}
      ${
        typeof data.is_active === 'boolean'
          ? html`<p>Профиль ${data.is_active ? 'активен' : 'неактивен'}</p>`
          : nothing
      }
      ${data.subscription || until ? html`<p>${data.subscription || 'Подписка'}${until ? ' до ' + until : ''}</p>` : nothing}
      ${
        typeof data.allow_explicit === 'boolean'
          ? html`<p>Контент 18+ ${data.allow_explicit ? 'разрешён' : 'скрыт'}</p>`
          : nothing
      }
      ${synced ? html`<p>Библиотека обновлена ${synced}</p>` : nothing}
      <div class="line">
        ${this._button('Заменить токен', () => this._show('replace'))}
        ${this._button('Отключить', () => this._show('disconnect'))}
      </div>
    `;
  }

  _summary() {
    const state = this._profileState;
    const data = state?.data || {};
    return html` <div class="line profile">
        <div class="avatar" aria-hidden="true">
          <svg viewBox="0 0 24 24"><path d="M3 10v4m4-8v12m5-15v18m5-15v12m4-8v4"></path></svg>
          ${
            data.avatar_url?.startsWith('https://')
              ? html`<img
                  alt=""
                  referrerpolicy="no-referrer"
                  loading="lazy"
                  src=${data.avatar_url}
                  @error=${(event) => {
                    event.target.hidden = true;
                  }}
                  @load=${(event) => {
                    event.target.hidden = false;
                  }}
                />`
              : nothing
          }
        </div>
        <div class="identity grow">
          <strong title=${data.name || nothing}>${data.name || 'Профиль Zvuk подключён'}</strong>
          ${data.subscription ? html`<span>${data.subscription}</span>` : nothing}
        </div>
        ${this._icon(
          'Обновить библиотеку',
          'M20 5v6h-6M4 19v-6h6M5 8a8 8 0 0 1 15 3M19 16a8 8 0 0 1-15-3',
          () => this._status('sync'),
          !!this._draft,
        )}
        ${this._icon('Настройки профиля Zvuk', 'M4 12h.5M12 12h.5M20 12h.5', () => this._show('settings'), !!this._draft)}
      </div>
      ${metrics(data.counts, countLabels)} ${this._profileError()}`;
  }

  _profile() {
    if (!this.account)
      return html`<div class="line">
        <strong class="grow">Подключение профиля Zvuk</strong>
        ${this._button('Проверить', () => this._emit('changed'))}
      </div>`;
    if (this._dialog === 'disconnect')
      return html` <p>Отключить профиль Zvuk и удалить токен из Home Assistant?</p>
        <div class="line">
          ${this._button('Отключить и удалить', () => this._status('disconnect'))}
          ${this._button('Отмена', () => this._show())}
        </div>`;
    if (this._dialog === 'settings') return this._settings();
    if (this._dialog === 'replace') return this._login();
    if (this._connected) return this._summary();
    return html` <div class="line">
        ${brand('music', 24)}<strong class="grow"
          >${this.account.expired ? 'Токен Zvuk истёк' : 'Подключить Zvuk'}</strong
        >
        ${this.account.expired ? this._button('Отключить', () => this._show('disconnect')) : nothing}
      </div>
      ${
        this.account.can_import
          ? html`<sberstack-confirm
              .hass=${this.hass}
              .disabled=${!!this._busy}
              label="Перенести профиль из SBoom"
              target="Мой профиль Zvuk"
              message="Подключить профиль, сохранённый для вашего пользователя Home Assistant? Прежняя запись останется в резерве."
              @sberstack-confirm=${() => this._status('import_sboom')}
            ></sberstack-confirm>`
          : nothing
      }
      ${this._login()}`;
  }

  get source() {
    const kind = this._section;
    const label = [...sections, ...moreSections, ['favorites', 'Избранное']].find(([id]) => id === kind)?.[1];
    return { section: 'library', kind, title: this._playlist?.title || label, id: this._playlist?.id };
  }
  _navigation() {
    if (!this._connected) return nothing;
    const items = [['summary', 'Обзор'], ...sections, ['favorites', 'Избранное'], ...moreSections].map(
      ([id, label]) => ({ id, label }),
    );
    return html`<button
        class="action"
        ?disabled=${!!this._busy || !!this._draft}
        ?hidden=${!this.playable}
        @click=${() => this.playable && this._emit('flow')}
      >
        ${brand('music', 20)} Мой поток
      </button>
      ${this.playable && this.canOpenActions ? flowAutomation(this) : nothing}
      <sberstack-tabs
        label="Личная музыка"
        .items=${items}
        .current=${this._section || 'summary'}
        .disabled=${!!this._busy || !!this._draft}
        @sberstack-tab=${(e) => {
          const key = e.detail.id;
          if (key === 'summary') this._reset();
          else if (sections.some(([id]) => id === key)) this._loadLists(key);
          else this._loadPanel(key);
        }}
        ><div slot=${this._section || 'summary'}>
          ${this._section ? this._view() : html`<p>Выберите раздел своей библиотеки.</p>`}
        </div></sberstack-tabs
      >`;
  }
  _view() {
    return this._more ? this._renderPanel() : this._playlist ? this._renderPlaylist() : this._renderLists();
  }

  _statistics(data) {
    const groups = [
      ['artists', 'Артисты'],
      ['tracks', 'Треки'],
    ];
    return html` <p>Последние прослушивания в Zvuk (до 100 записей)</p>
      ${metrics(data, [
        ['total', 'Прослушивания'],
        ['unique', 'Разных треков'],
        ['followers', 'Подписчики'],
        ['following', 'Подписки'],
      ])}
      <div class="charts">
        ${groups.map(([key, title]) => {
          const rows = data[key];
          if (!rows?.length) return nothing;
          const max = Math.max(1, ...rows.map((row) => row.count));
          return html`<div>
            <strong>${title}</strong>
            <ol>
              ${rows.map(
                (row) =>
                  html`<li>
                    <sberstack-music-item
                      class="grow"
                      layout="compact"
                      .kind=${key.slice(0, -1)}
                      .item=${row}
                    ></sberstack-music-item
                    ><b>${row.count}</b>
                    <meter min="0" max=${max} value=${row.count} aria-hidden="true"></meter>
                  </li>`,
              )}
            </ol>
          </div>`;
        })}
      </div>
      ${data.total === 0 ? html`<p>В истории пока нет прослушиваний.</p>` : nothing}`;
  }

  _caption(item, kind) {
    return html`<sberstack-music-item
      class="grow"
      .kind=${kind}
      .item=${item}
      ?wrap=${!!this.addTrackId}
    ></sberstack-music-item>`;
  }
  _favorites(data) {
    const labels = { track: 'Треки', artist: 'Артисты', release: 'Альбомы' };
    return html`${Object.entries(labels).map(([kind, title]) => {
      const rows = data[kind + 's'];
      if (!rows?.length) return nothing;
      return html`<strong>${title}</strong>${rows.map(
          (item) =>
            html`<div class="item">
              <button
                class="open grow"
                data-track=${kind === 'track' ? item.id : nothing}
                aria-current=${kind === 'track' && isCurrent(this.playing, item, rows, data.playback_ids) ? 'true' : nothing}
                ?disabled=${!!this._busy || (kind === 'track' && !this.playable)}
                @click=${() => this._emit(kind === 'track' ? 'play' : 'browse', { ...item, type: kind, sequence: kind === 'track' ? sequenceFrom(rows, item, data.playback_ids) : null })}
              >
                ${this._caption(item, kind)}
              </button>
              ${this._icon('Действия · ' + item.title, 'M4 12h2m5 0h2m5 0h2', (event) => this._emit('actions', { ...item, kind, trigger: event.currentTarget, sequence: kind === 'track' ? sequenceFrom(rows, item, data.playback_ids) : null }))}
              ${this._icon('Убрать из избранного · ' + item.title, 'M5 12h14', () => this._remove(kind, item))}
            </div>`,
        )}`;
    })}${
      data.next_offset != null
        ? this._button('Показать ещё', () => this._loadPanel('favorites', data.next_offset))
        : !Object.keys(labels).some((k) => data[k + 's']?.length)
          ? html`<p>В избранном пока нет музыки.</p>`
          : nothing
    }`;
  }
  _hidden(data) {
    const groups = [
      ['track', 'Треки'],
      ['artist', 'Артисты'],
    ];
    return html` ${groups.map(([kind, title]) => {
      const rows = data[kind + 's'];
      return rows?.length
        ? html`<strong>${title}</strong> ${rows.map(
              (item) =>
                html`<div class="item">
                  ${this._caption(item, kind)}
                  <button
                    class="action"
                    aria-label=${'Вернуть из скрытых — ' + item.title}
                    ?disabled=${!!this._busy}
                    @click=${() => this._remove(kind, item)}
                  >
                    Вернуть
                  </button>
                </div>`,
            )}`
        : nothing;
    })}
    ${
      data.next_offset != null
        ? this._button('Показать ещё', () => this._loadPanel('hidden', data.next_offset))
        : !data.tracks?.length && !data.artists?.length
          ? html`<p>Нет скрытых треков и артистов.</p>`
          : nothing
    }`;
  }

  _podcasts(data) {
    const episodes = this._section === 'episodes';
    const rows = data[this._section];
    if (!rows?.length)
      return html`<p>${episodes ? 'В истории пока нет выпусков.' : 'В коллекции пока нет подкастов.'}</p>`;
    return html` ${episodes ? html`<p>Выпуски из истории Zvuk.</p>` : nothing}
    ${rows.map(
      (item) =>
        html`<div class="item">
          <button
            class="open grow"
            ?disabled=${!!this._busy || (episodes && !this.playable)}
            aria-label=${(episodes ? 'Воспроизвести выпуск ' : 'Открыть подкаст ') + item.title}
            @click=${() => this._emit(episodes ? 'play' : 'podcast', episodes ? { ...item, type: 'episode' } : item)}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d=${episodes ? 'M7 5l11 7-11 7Z' : 'M9 5l7 7-7 7'}></path>
            </svg>
            ${this._caption(item, episodes ? 'episode' : 'podcast')}
            ${
              episodes && item.duration > 0
                ? html`<small>
                    ${Math.floor(item.duration / 60)}:${String(Math.floor(item.duration % 60)).padStart(2, '0')}
                  </small>`
                : nothing
            }
          </button>
          ${
            episodes
              ? nothing
              : this._icon('Убрать из коллекции — ' + item.title, 'M5 12h14', () =>
                  this._remove('podcast', item),
                )
          }
        </div>`,
    )}`;
  }

  _renderPanel() {
    if (!this._panel)
      return this._busy ? nothing : this._button('Повторить', () => this._loadPanel(this._section));
    if (this._section === 'statistics') return this._statistics(this._panel);
    if (this._section === 'favorites') return this._favorites(this._panel);
    if (this._section === 'hidden') return this._hidden(this._panel);
    return this._podcasts(this._panel);
  }

  _titleForm() {
    const rename = this._dialog === 'rename';
    const label = rename ? 'Сохранить' : this.addTrackId ? 'Создать и добавить' : 'Создать';
    return html` <form class="line" @submit=${this._submitTitle}>
      <input
        name="title"
        type="text"
        maxlength="100"
        required
        placeholder="Название плейлиста"
        aria-label="Название плейлиста"
        .value=${rename ? this._playlist.title : ''}
        ?disabled=${!!this._busy}
      />
      <button class="action primary" type="submit" ?disabled=${!!this._busy}>${label}</button>
      <button class="action" type="button" ?disabled=${!!this._busy} @click=${() => this._show()}>
        Отмена
      </button>
    </form>`;
  }

  _choose(event) {
    event.stopPropagation();
    if (this._busy) return;
    const { item } = event.detail;
    return this.addTrackId ? this._add(item) : this._open(item.id);
  }

  _renderLists() {
    if (!this._lists)
      return this._busy ? nothing : this._button('Повторить', () => this._loadLists(this._section));
    if (this.addTrackId)
      return html`<div class="add-list">
        ${
          this._dialog === 'create'
            ? this._titleForm()
            : html` ${this._button('Создать плейлист', () => this._show('create'))}
              ${
                this._lists.length
                  ? this._lists.map(
                      (item) =>
                        html`<button
                          class="open"
                          ?disabled=${!!this._busy}
                          aria-label=${'Добавить в ' + item.title}
                          @click=${() => this._add(item)}
                        >
                          ${this._caption(item, 'playlist')}
                        </button>`,
                    )
                  : html`<p>У вас пока нет своих плейлистов.</p>`
              }`
        }
      </div>`;
    const own = this._section === 'playlists';
    return html`
      ${
        own
          ? this._dialog === 'create'
            ? this._titleForm()
            : this._button('Создать плейлист', () => this._show('create'))
          : nothing
      }
      ${
        this._lists.length
          ? html` <div class="covers" ?inert=${!!this._busy} @open=${this._choose}>
              ${this._lists.map((item) => html`<sberstack-sound-tile .item=${item} shape="square"></sberstack-sound-tile>`)}
            </div>`
          : html`<p>${own ? 'У вас пока нет своих плейлистов.' : 'Рекомендаций пока нет.'}</p>`
      }
    `;
  }

  _playlistTools() {
    const list = this._playlist;
    if (list.owned !== true) return nothing;
    const visibility = typeof list.is_public === 'boolean';
    const action = list.is_public ? 'Скрыть' : 'Опубликовать';
    if (visibility && this._dialog === 'visibility')
      return html` <p>
          ${action} плейлист «${list.title}»?
          ${list.is_public ? 'Он больше не будет общедоступным.' : 'Другие пользователи Zvuk смогут его открыть.'}
        </p>
        <div class="line">
          ${this._button(action, this._visibility, true)} ${this._button('Отмена', () => this._show())}
        </div>`;
    if (this._dialog === 'rename') return this._titleForm();
    if (this._dialog === 'delete')
      return html` <p>Удалить плейлист «${list.title}» из Zvuk? Это действие нельзя отменить.</p>
        <div class="line">
          ${this._button('Удалить навсегда', this._delete)} ${this._button('Отмена', () => this._show())}
        </div>`;
    if (this._draft)
      return html` <div class="line">
        ${this._button('Сохранить', this._save, true)}
        ${this._button('Отмена', () => {
          this._draft = null;
          this._show();
        })}
      </div>`;
    const editable = list.tracks.length && editSlots(list);
    return html` <div class="line playlist-tools">
        ${this._button('Изменить треки', this._edit, false, !editable)}
        ${this._button('Переименовать', () => this._show('rename'))}
        ${visibility ? this._button(action, () => this._show('visibility')) : nothing}
        ${this._icon('Удалить плейлист', 'M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7', () =>
          this._show('delete'),
        )}
      </div>
      ${
        !editable && list.tracks.length
          ? html`<p>
              ${
                list.next_offset != null
                  ? 'Чтобы изменить порядок, загрузите все треки.'
                  : 'Изменение треков для этого плейлиста недоступно.'
              }
            </p>`
          : nothing
      }`;
  }

  _renderPlaylist() {
    const list = this._playlist;
    const rows = this._draft
      ? this._draft.map((slot, index) => ({ ...slot, index })).filter((row) => row.track)
      : list.tracks.map((track, index) => ({ track, index }));
    return html` <div class="line">
        ${this._icon(
          'Назад к плейлистам',
          'M15 5l-7 7 7 7',
          () => {
            this._playlist = null;
            this._show();
          },
          !!this._draft,
        )}
        ${this._caption(list, 'playlist')}
      </div>
      ${this.hass?.services?.zvuk?.play && !this._draft ? html`<button class="action" @click=${()=>this.dispatchEvent(new CustomEvent('zvuk-automation',{detail:{...list,kind:'personal_playlist'},bubbles:true,composed:true}))}>В автоматизацию</button>` : nothing}
      ${this._playlistTools()}
      <div
        @open=${(event) => {
          event.stopPropagation();
          if (this.playable)
            this._emit('play', {
              ...event.detail.track,
              sequence: sequenceFrom(
                rows.map((row) => row.track),
                event.detail.track,
                this._draft ? null : list.playback_ids,
              ),
            });
        }}
      >
        ${rows.map(
          ({ track, index }, n) =>
            html` <div class="track">
              <sberstack-sound-track-row
                class="grow"
                .disabled=${!this.playable}
                .track=${track}
                data-track=${track.id}
                .active=${isCurrent(this.playing, track, list.tracks, list.playback_ids)}
                .index=${this._draft ? index + 1 : track.position}
              >
              </sberstack-sound-track-row>
              ${
                this._draft
                  ? html`
                      ${this._icon(
                        'Выше — ' + track.title,
                        'M5 15l7-7 7 7',
                        () => this._move(index, rows[n - 1].index),
                        n === 0,
                      )}
                      ${this._icon(
                        'Ниже — ' + track.title,
                        'M5 9l7 7 7-7',
                        () => this._move(index, rows[n + 1].index),
                        n === rows.length - 1,
                      )}
                      ${this._icon('Убрать — ' + track.title, 'M6 6l12 12M6 18L18 6', () =>
                        this._move(index, null),
                      )}
                    `
                  : this.canOpenActions && !this._dialog
                    ? this._icon(
                        'Действия с треком — ' + (track.title || track.position),
                        'M4 12h.5M12 12h.5M20 12h.5',
                        (event) =>
                          this._emit('actions', {
                            ...track,
                            trigger: event.currentTarget,
                            sequence: sequenceFrom(
                              rows.map((row) => row.track),
                              track,
                              this._draft ? null : list.playback_ids,
                            ),
                          }),
                      )
                    : nothing
              }
            </div>`,
        )}
      </div>
      ${
        list.next_offset != null
          ? this._button('Ещё треки', () => this._open(list.id, list.next_offset))
          : rows.length
            ? nothing
            : html`<p>В плейлисте нет доступных треков.</p>`
      }`;
  }

  render() {
    const adding = this.addTrackId && this._connected;
    const configuring = ['settings', 'replace', 'disconnect'].includes(this._dialog);
    return html`
      ${
        this.addTrackId
          ? html` <div class="line">
              <strong class="grow">Добавить в плейлист</strong>
              ${this._dialog === 'create' ? nothing : this._button('Отмена', () => this._emit('add-done'))}
            </div>`
          : nothing
      }
      ${adding ? nothing : this._profile()}
      ${this._busy ? html`<p role="status">${this._busy === 'connect' ? 'Проверяем токен…' : 'Загрузка…'}</p>` : nothing}
      ${this._error ? html`<p role="alert">${this._error}</p>` : nothing}
      ${this._notice ? html`<p role="status">${this._notice}</p>` : nothing}
      ${!adding && !configuring ? this._navigation() : nothing}
      ${adding && this._section ? this._view() : nothing}
    `;
  }

  static get styles() {
    return [
      choiceStyles,
      css`
        .signin {
          display: grid;
          justify-items: center;
          gap: 10px;
          text-align: center;
        }
        .signin img {
          width: min(240px, 100%);
          height: auto;
          border-radius: 4px;
        }
        .signin p {
          max-width: 32em;
          margin: 0;
        }
        :host {
          display: block;
          min-width: 0;
          container-type: inline-size;
          color: var(--_text);
          font: inherit;
          margin: 10px 0;
        }
        p {
          margin: 7px 0;
          max-width: 74ch;
          overflow-wrap: anywhere;
          font-weight: 400;
          line-height: 1.45;
          color: var(--_secondary);
        }
        strong {
          font: 600 15px/1.3 inherit;
          overflow-wrap: anywhere;
        }
        p[role='alert'],
        a {
          color: var(--_text);
        }
        a {
          text-decoration-color: var(--_accent);
          text-underline-offset: 0.2em;
        }
        code {
          font:
            500 13px ui-monospace,
            monospace;
        }
        .line,
        .track {
          display: flex;
          align-items: center;
        }
        .line {
          flex-wrap: wrap;
          gap: 6px;
          margin-block: 8px;
        }
        .grow {
          flex: 1;
          min-width: 0;
        }
        .profile {
          flex-wrap: nowrap;
        }
        .avatar {
          position: relative;
          width: 38px;
          height: 38px;
          border-radius: var(--ss-radius-sm, 3px);
          overflow: hidden;
          display: grid;
          place-items: center;
          background: var(--_tint);
          color: var(--_text);
        }
        .avatar img {
          position: absolute;
          width: 100%;
          height: 100%;
          object-fit: cover;
        }
        .identity {
          display: grid;
          gap: 1px;
          margin-inline-start: 4px;
        }
        .identity > * {
          white-space: nowrap;
          text-overflow: ellipsis;
          overflow: hidden;
        }
        .identity strong {
          display: -webkit-box;
          -webkit-line-clamp: 2;
          -webkit-box-orient: vertical;
          white-space: normal;
        }
        .identity span,
        .metrics,
        small {
          font-size: 12px;
          color: var(--_secondary);
        }
        .metrics {
          display: flex;
          flex-wrap: wrap;
          gap: 5px 14px;
          margin: 10px 0;
        }
        .metrics div {
          display: flex;
          gap: 4px;
        }
        dd,
        li b {
          color: var(--_text);
          margin: 0;
          font-weight: 600;
          font-variant-numeric: tabular-nums;
        }
        .sections button {
          flex: 1 1 auto;
          padding-inline: 5px;
        }
        .sections button svg {
          width: 14px;
          vertical-align: middle;
        }
        button[aria-expanded='true'] svg {
          transform: rotate(180deg);
        }
        .charts {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(min(224px, 100%), 1fr));
          gap: 14px;
        }
        .charts ol {
          padding: 0;
          margin: 0;
        }
        .charts li {
          display: flex;
          gap: 8px;
          position: relative;
          padding: 8px 0;
          overflow-wrap: anywhere;
        }
        .charts meter {
          position: absolute;
          bottom: 0;
          width: 100%;
          height: 4px;
        }
        .charts meter::-webkit-meter-bar {
          background: var(--_line);
          border: none;
        }
        .charts meter::-webkit-meter-optimum-value {
          background: var(--_accent);
        }
        .item,
        .open {
          display: flex;
          gap: 8px;
          align-items: center;
        }
        .item {
          padding-block: 4px;
        }
        .item + .item {
          border-top: 1px solid var(--_line);
        }
        .open {
          border: 0;
          border-radius: var(--ss-radius, 4px);
          background: transparent;
          color: var(--_text);
          padding: 4px 0;
          min-height: 44px;
          font: inherit;
          text-align: left;
          cursor: pointer;
        }
        .open:enabled:hover {
          background: var(--_tint);
        }
        .open[aria-current='true'] {
          color: var(--_accent);
          background: var(--_tint);
          box-shadow: inset 3px 0 var(--_accent);
          padding-left: 7px;
        }
        .open svg {
          width: 16px;
        }
        .add-list {
          display: grid;
          grid-template-columns: minmax(0, 1fr);
          gap: 4px;
          max-height: min(350px, 50dvh);
          overflow: auto;
        }
        .add-list .open {
          padding: 4px;
        }
        .add-list form.line {
          display: grid;
          grid-template-columns: minmax(0, 1fr) auto;
          gap: 6px;
          padding: 5px;
        }
        .add-list form input {
          grid-column: 1/-1;
          width: 100%;
          min-width: 0;
          box-sizing: border-box;
        }
        @container (width < 310px) {
          .add-list form.line {
            grid-template-columns: minmax(0, 1fr);
          }
        }
        .add-list button.action {
          white-space: normal;
          line-height: 1.2;
          min-height: 44px;
        }
        .action.primary {
          color: var(--_text);
          border-color: var(--_accent);
          background: var(--_tint);
        }
        input {
          flex: 1 1 130px;
          min-width: 0;
          box-sizing: border-box;
          padding: 6px 10px;
          font-size: 16px;
          min-height: 44px;
          border-radius: var(--ss-radius, 4px);
          border: 1px solid var(--_line);
          background: var(--_surface);
          color: var(--_text);
        }
        :is(input, a):focus-visible {
          outline: 2px solid var(--_accent);
          outline-offset: 2px;
        }
        .icon {
          border: 0;
          padding: 0;
          width: 44px;
          height: 44px;
          border-radius: var(--ss-radius-sm, 3px);
          color: var(--_secondary);
          background: transparent;
          display: grid;
          place-items: center;
          cursor: pointer;
        }
        .icon:enabled:hover {
          background: var(--_tint);
          color: var(--_text);
        }
        svg {
          width: 20px;
          fill: none;
          stroke: currentColor;
          stroke-width: 2.4;
          stroke-linecap: round;
        }
        .covers {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(min(126px, 45%), 1fr));
          gap: 6px;
          --tile-width: 100%;
        }
        @container (max-width: 390px) {
          .sections button {
            flex-basis: calc(50% - 3px);
          }
          .playlist-tools .action {
            padding-inline: 5px;
          }
        }
      `,
    ];
  }
}

define('sberstack-sound-account', StackAccount);
