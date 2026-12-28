/** Shared contextual actions. The account picker lives here, so opening it
 * leaves the source list, scroll position and selected tab intact. */
const q = new URL(import.meta.url).search;
const { LitElement, html, css, base, controls, define, icon, nothing } = await import('../ui.js' + q);
await Promise.all(['item', 'account', 'zvuk-actions'].map((name) => import('./' + name + '.js' + q)));

const {requestAutomation, automationIcon} = await import('./automation.js'+q);
class MusicMenu extends LitElement {
  static properties = {
    hass: { attribute: false },
    account: { attribute: false },
    item: { attribute: false },
    anchor: { attribute: false },
    play: { attribute: false },
    openItem: { attribute: false },
    enqueue: { attribute: false },
    related: { attribute: false },
    adding: { state: true },
  };
  connectedCallback() {
    super.connectedCallback();
    this.size = new ResizeObserver(this.position);
    window.addEventListener('resize', this.position);
    window.addEventListener('scroll', this.position, true);
    this.requestUpdate();
  }
  disconnectedCallback() {
    this.size.disconnect();
    window.removeEventListener('resize', this.position);
    window.removeEventListener('scroll', this.position, true);
    super.disconnectedCallback();
  }
  updated(changes) {
    const menu = this.renderRoot.querySelector('[popover]');
    if (!menu || !this.isConnected) return;
    if (!menu.matches(':popover-open') && (changes.has('item') || !this.shown)) {
      menu.showPopover();
      this.shown = true;
      this.size.observe(menu);
      menu.querySelector('.close').focus({ preventScroll: true });
    }
    this.position();
  }
  position = () => {
    const menu = this.renderRoot.querySelector('[popover]');
    if (!menu?.matches(':popover-open')) return;
    const rect = this.anchor?.getBoundingClientRect();
    const w = menu.offsetWidth,
      h = menu.offsetHeight;
    const x = rect ? rect.right - w : (innerWidth - w) / 2;
    const y = !rect
      ? (innerHeight - h) / 2
      : rect.bottom + 6 + h <= innerHeight - 8
        ? rect.bottom + 6
        : rect.top - h - 6;
    menu.style.left = Math.max(8, Math.min(x, innerWidth - w - 8)) + 'px';
    menu.style.top = Math.max(8, Math.min(y, innerHeight - h - 8)) + 'px';
  };
  close() {
    this.dispatchEvent(new CustomEvent('dismiss'));
    this.anchor?.focus({ preventScroll: true });
  }
  command(label, path, action) {
    return html`<button
      ?disabled=${!action}
      @click=${() => {
        this.close();
        action();
      }}
    >
      ${icon('', path)}${label}
    </button>`;
  }
  render() {
    const item = this.item;
    const track = item.kind === 'track',
      connected = this.account?.connected && !this.account.expired;
    return html`<div
      popover="auto"
      role="dialog"
      class="track-menu"
      aria-label=${'Действия · ' + item.title}
      @toggle=${(e) => {
        if (e.newState === 'closed' && e.target.isConnected && !e.target.matches(':popover-open'))
          this.close();
      }}
    >
      <header>
        <sberstack-music-item .item=${item}></sberstack-music-item>
        <button class="close" aria-label="Закрыть" @click=${this.close}>
          ${icon('close', 'M6 6l12 12M6 18 18 6')}
        </button>
      </header>
      ${
        this.adding && connected
          ? html`<sberstack-sound-account
              .hass=${this.hass}
              .account=${this.account}
              .addTrackId=${item.id}
              @sberstack-sound-account-changed=${this.close}
              @sberstack-sound-account-add-done=${(e) => {
                if (e.detail?.added)
                  this.dispatchEvent(
                    new CustomEvent('toast', {
                      detail: { message: 'Трек добавлен в плейлист', type: 'success' },
                      bubbles: true,
                      composed: true,
                    }),
                  );
                this.close();
              }}
            ></sberstack-sound-account>`
          : html`
              ${track ? this.command('Слушать', 'M7 4v16l13-8Z', this.play) : this.command('Открыть', 'M8 5l7 7-7 7', this.openItem)}
              ${this.hass?.services?.zvuk?.play ? this.command('В автоматизацию', automationIcon, () => requestAutomation(this,item)) : nothing}
              ${track && this.related ? this.command('Похожие треки', 'M3 9v6m4-10v14M11 3v18m4-13v8m4-10v12', this.related) : nothing}
              ${track && this.enqueue ? this.command('В очередь', 'M3 5h14M3 10h10M3 15h7m7-3v9m-4-4h8', this.enqueue) : nothing}
              ${
                connected
                  ? html`<sberstack-sound-zvuk-actions
                        compact
                        .hass=${this.hass}
                        .account=${this.account}
                        .item=${item}
                      ></sberstack-sound-zvuk-actions>
                      ${
                        track
                          ? html`<button
                              @click=${async () => {
                                this.adding = true;
                                await this.updateComplete;
                                this.renderRoot.querySelector('.close')?.focus({ preventScroll: true });
                              }}
                            >
                              ${icon('playlist', 'M3 5h14M3 10h10M3 15h7m7-3v9m-4-4h8')}В плейлист
                            </button>`
                          : nothing
                      }`
                  : html`<small>Подключите профиль Zvuk в «Библиотеке»</small>`
              }
            `
      }
    </div>`;
  }
  static styles = [
    base,
    controls,
    css`
      .track-menu {
        position: fixed;
        inset: auto;
        margin: 0;
        box-sizing: border-box;
        width: min(294px, calc(100vw - 16px));
        max-height: calc(100dvh - 16px);
        border: 1px solid var(--_line);
        border-radius: var(--ss-radius, 4px);
        color: var(--_text);
        background: var(--_surface);
        padding: 5px;
        box-shadow: 0 6px 26px #0004;
        overflow: auto;
      }
      .track-menu header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
        padding: 4px 0 7px 7px;
        border-bottom: 1px solid var(--_line);
      }
      .track-menu button {
        display: flex;
        gap: 12px;
        align-items: center;
        justify-content: flex-start;
        background: none;
        border: none;
        width: 100%;
        padding: 0 12px;
        font-weight: 400;
        min-height: 44px;
      }
      .track-menu button:hover {
        background: var(--_tint);
      }
      .track-menu .close {
        flex: 0 0 44px;
      }
      .track-menu small {
        display: block;
        padding: 12px;
      }

      :host {
        display: contents;
      }
      sberstack-sound-account {
        padding: 0 6px;
      }
      @media (max-width: 480px) {
        .track-menu {
          width: min(330px, calc(100vw - 16px));
        }
      }
    `,
  ];
}
define('sberstack-music-menu', MusicMenu);
