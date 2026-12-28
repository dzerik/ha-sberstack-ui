/** Owner-scoped actions in the album, podcast and track menus. */
const version = new URL(import.meta.url).search;
const { LitElement, html, css, nothing, base, controls, icon, define } = await import('../ui.js' + version);
const { choiceStyles } = await import('./styles.js' + version);

class StackZvukActions extends LitElement {
  static get properties() {
    return {
      hass: { attribute: false },
      item: { attribute: false },
      account: { attribute: false },
      player: { attribute: false },
      stream: { attribute: false },
      _busy: { state: true },
      _notice: { state: true },
      _state: { state: true },
    };
  }

  get _key() {
    if (
      !this.account?.connected ||
      this.account.expired ||
      !this.hass?.user?.id ||
      !this.account.revision ||
      !['track', 'artist', 'release', 'playlist', 'podcast'].includes(this.item?.kind) ||
      !/^[1-9][0-9]{0,19}$/.test(this.item?.id)
    )
      return '';
    return JSON.stringify([this.hass.user.id, this.account.revision, this.item.kind, this.item.id]);
  }

  willUpdate(changed) {
    if (!this.player) return;
    const prev = changed.get('hass');
    if (
      changed.has('stream') ||
      changed.has('player') ||
      (changed.has('hass') &&
        (prev?.user?.id !== this.hass.user?.id || prev?.connection !== this.hass.connection))
    ) {
      this._resolveStream();
    }
  }

  async _currentTrack() {
    const state = this.hass.states[this.player];
    if (!['playing', 'paused'].includes(state?.state) || state.attributes.media_content_id !== this.stream)
      return {};
    return this.hass.callWS({ type: 'zvuk/current', player: this.player });
  }

  async _resolveStream(retry = true) {
    clearTimeout(this._retry);
    const lookup = (this._lookup = {});
    this.item = this.account = null;
    this._loaded = this._request = null;
    try {
      const current = await this._currentTrack();
      if (lookup !== this._lookup) return;
      if (current?.track_id && current.revision) {
        this.item = { kind: 'track', id: String(current.track_id) };
        this.dispatchEvent(
          new CustomEvent('zvuk-identified', {
            bubbles: true,
            composed: true,
            detail: {
              id: this.item.id,
              player: this.player,
              index: current.index,
              entryId: current.entry_id,
              source: current.source,
              canNext: current.can_next,
            },
          }),
        );
        this.account = { connected: true, revision: current.revision };
        return;
      }
    } catch {
      /* Optional endpoint unavailable. */
    }
    if (retry && lookup === this._lookup) this._retry = setTimeout(() => this._resolveStream(false), 1200);
  }

  updated() {
    if (this._key !== this._loaded) this._load();
  }

  disconnectedCallback() {
    clearTimeout(this._retry);
    this._lookup = null;
    this._loaded = this._request = this._state = null;
    super.disconnectedCallback();
  }

  _signal(detail) {
    this.dispatchEvent(new CustomEvent('zvuk-item-changed', { detail, bubbles: true, composed: true }));
  }

  async _load() {
    this._loaded = this._key;
    this._state = null;
    this._notice = this._busy = '';
    if (this._key) await this._send('membership', { kind: this.item.kind });
  }

  async _change(action) {
    if (!this._state || !this._key || this._loaded !== this._key || this._busy) return;
    if (action === 'export') {
      if (!this.hass.user.is_admin || this.item.kind !== 'track' || !this._state.export?.available) return;
      return this._send('export', {});
    }
    const key = action === 'hide' ? 'hidden' : 'favorite';
    if (typeof this._state[key] !== 'boolean') return;
    await this._send(action, { kind: this.item.kind, enabled: !this._state[key] });
  }

  async _send(action, fields) {
    const key = this._key;
    const request = (this._request = {});
    const current = () => this._key === key && request === this._request;
    this._busy = action;
    this._notice = '';
    try {
      if (this.player && action !== 'membership') {
        const active = await this._currentTrack();
        if (!current()) return;
        if (String(active?.track_id) !== String(this.item.id) || active?.revision !== this.account.revision) {
          this._resolveStream(false);
          return;
        }
      }
      const result = await this.hass.callWS({
        type: 'zvuk/account',
        revision: this.account.revision,
        action,
        content_id: String(this.item.id),
        ...fields,
      });
      if (!current()) return;
      if (action === 'membership') {
        this._state = result;
      } else if (action === 'export') {
        this._state = { ...this._state, export: { exists: true } };
        this._notice = 'Сохранено в «Мои медиа → SBoom»';
      } else {
        const prop = action === 'hide' ? 'hidden' : 'favorite';
        this._state = { ...this._state, [prop]: fields.enabled };
        this._notice =
          action === 'hide'
            ? fields.enabled
              ? 'Скрыто в рекомендациях Zvuk'
              : 'Возвращено в рекомендации'
            : fields.enabled
              ? 'Добавлено в коллекцию Zvuk'
              : 'Убрано из коллекции Zvuk';
        this._signal(action);
      }
    } catch (error) {
      if (!current()) return;
      if (action === 'export' && error?.code === 'export_exists') {
        this._state = { ...this._state, export: { exists: true } };
      }
      this._notice = action === 'export' ? 'Проверьте источник и медиатеку HA.' : 'Не удалось обновить Zvuk.';
      if (['expired', 'account_changed', 'not_connected'].includes(error?.code)) this._signal('stale');
    } finally {
      if (current()) {
        this._busy = '';
        if (this.player && action !== 'membership' && this._notice)
          this.dispatchEvent(
            new CustomEvent('toast', { detail: { message: this._notice }, bubbles: true, composed: true }),
          );
      }
    }
  }

  render() {
    if (!this._key || this._key !== this._loaded) return nothing;
    const state = this._state;
    if (this.player) {
      if (!state) return nothing;
      const ru = this.hass.language !== 'en';
      return html`<div class="ratings">
        ${[
          ['favorite', 'favorite', ru ? 'Лайк' : 'Like'],
          ['hidden', 'hide', ru ? 'Дизлайк' : 'Dislike'],
        ].map(([key, action, label]) =>
          typeof state[key] === 'boolean'
            ? html`<button
                aria-label=${state[key] ? (ru ? 'Убрать ' + label.toLowerCase() : 'Remove ' + label.toLowerCase()) : label}
                aria-pressed=${String(state[key])}
                title=${action === 'hide' ? (state.hidden ? 'Вернуть в рекомендации Zvuk' : 'Скрыть в рекомендациях Zvuk') : state.favorite ? 'Убрать из коллекции Zvuk' : 'Добавить в коллекцию Zvuk'}
                ?disabled=${!!this._busy}
                @click=${() => this._change(action)}
              >
                <slot name=${key === 'favorite' && !state[key] ? 'empty' : action}></slot>
              </button>`
            : nothing,
        )}
      </div>`;
    }
    const save = state?.export;
    const explain = save && !save.available && !save.exists;
    return html`<section aria-label="Личная коллекция Zvuk">
      ${
        state
          ? html`<div>
              <button class="action" ?disabled=${!!this._busy} @click=${() => this._change('favorite')}>
                ${icon('heart', 'M12 21 3 12C-2 5 7 0 12 6c5-6 14-1 9 6Z')}
                ${state.favorite ? 'Убрать из Zvuk' : 'В коллекцию Zvuk'}
              </button>
              ${
                typeof state.hidden === 'boolean'
                  ? html`<button
                      class="action"
                      ?disabled=${!!this._busy}
                      @click=${() => this._change('hide')}
                    >
                      ${icon('hide', 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M5 5l14 14')}
                      ${state.hidden ? 'Вернуть в рекомендации' : 'Скрыть в Zvuk'}
                    </button>`
                  : nothing
              }
              ${
                save && this.hass.user.is_admin
                  ? html`<span
                      class="download"
                      tabindex=${explain ? '0' : nothing}
                      aria-describedby=${explain ? 'unavailable' : nothing}
                      aria-label=${explain ? 'Скачать в HA' : nothing}
                      @click=${(e) => {
                        if (explain) e.currentTarget.focus();
                      }}
                    >
                      <button
                        class="action"
                        aria-describedby=${explain ? 'unavailable' : nothing}
                        ?disabled=${!!this._busy || !save.available}
                        @click=${() => this._change('export')}
                      >
                        ${icon('save', 'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5')}
                        ${save.exists ? 'Файл в HA' : this._busy === 'export' ? 'Скачивание…' : 'Скачать в HA'}
                      </button>
                      ${explain ? html`<span id="unavailable" role="tooltip">Для этого трека нет разрешённого источника файла.</span>` : nothing}</span
                    >`
                  : nothing
              }
            </div>`
          : this._busy
            ? html`<small>Проверяю коллекцию Zvuk…</small>`
            : html`<button class="action" @click=${this._load}>Обновить Zvuk</button>`
      }
      ${this._notice ? html`<small role="status">${this._notice}</small>` : nothing}
    </section>`;
  }

  static get styles() {
    return [
      choiceStyles,
      css`
        :host {
          display: block;
          min-width: 0;
        }
        .download {
          position: relative;
          display: flex;
          flex: 1 1 auto;
        }
        .download:has([role='tooltip']) button {
          pointer-events: none;
        }
        [role='tooltip'] {
          display: none;
          position: absolute;
          z-index: 2;
          bottom: calc(100% + 3px);
          right: 0;
          width: min(224px, 100%);
          box-sizing: border-box;
          line-height: 1.35;
          font-size: 12px;
          color: #fff;
          background: #161818;
          border: 1px solid #ffffff36;
          box-shadow: 0 2px 6px #0003;
          border-radius: 4px;
          padding: 7px 10px;
          pointer-events: none;
        }
        .download:is(:hover, :focus-within) [role='tooltip'] {
          display: block;
        }
        :host([compact]) section {
          border: none;
          margin: 0;
          padding: 4px 0 0;
        }
        :host([compact]) section div {
          display: grid;
          grid-template-columns: minmax(0, 1fr);
          gap: 0;
        }
        section button.action {
          display: flex;
          align-items: center;
          gap: 10px;
          min-height: 44px;
        }
        :host([compact]) button.action {
          padding: 0 12px;
          font-weight: 400;
          border: 0;
          background: none;
          justify-content: flex-start;
          gap: 12px;
        }
        :host([compact]) button.action:enabled:hover {
          background: var(--_tint);
        }
        :host([compact]) small {
          padding: 6px 12px;
        }
        .ratings {
          justify-content: center;
          gap: 12px;
        }
        .ratings button {
          appearance: none;
          padding: 5px;
          background: none;
          border: none;
          color: rgba(255, 255, 255, 0.92);
          cursor: pointer;
          line-height: 0;
          border-radius: var(--ss-radius, 4px);
        }
        .ratings button[aria-pressed='true'] {
          box-shadow: none;
          color: var(--sb-like, #ff5c8a);
        }
        .ratings button:disabled {
          opacity: 0.55;
        }
        section {
          margin-block: 10px;
          padding-block: 10px;
          border-block: 1px solid var(--_line);
        }
        div {
          display: flex;
          flex-wrap: wrap;
          gap: 6px;
        }
        button.action {
          flex: 1 1 auto;
          color: var(--_text);
          padding: 6px 9px;
        }
        small {
          display: block;
          margin-top: 6px;
          color: var(--_secondary);
          line-height: 1.4;
        }
      `,
    ];
  }
}

define('sberstack-sound-zvuk-actions', StackZvukActions);
