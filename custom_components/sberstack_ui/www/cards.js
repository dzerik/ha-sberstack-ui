const q = new URL(import.meta.url).search;
const { html, css, base, controls, define, LitElement, nothing } = await import('./ui.js' + q);
const { kinds, title, tr, choices, issue, validate } = await import('./card-config.js' + q);
await import('./card-editor.js' + q);

class StackCard extends LitElement {
  static properties = {
    hass: { attribute: false },
    config: { state: true },
    failed: { state: true },
    selected: { state: true },
    inPanel: { attribute: false },
  };
  static styles = [
    base,
    controls,
    css`
      ha-card {
        display: block;
        background: var(--_surface);
        border-radius: var(--ha-card-border-radius, var(--_radius));
        overflow: hidden;
      }
      .body {
        padding: 18px;
      }
      h2 {
        margin: 0 0 12px;
        font-size: 19px;
        line-height: 1.3;
        font-weight: 600;
        letter-spacing: -0.02em;
      }
    `,
  ];
  static getStubConfig() {
    return {};
  }
  static getConfigElement() {
    const editor = document.createElement('sberstack-card-editor');
    editor.kind = this.kind;
    return editor;
  }
  setConfig(config) {
    if (this.config?.entity !== config.entity) this.selected = null;
    this.config = validate(this.constructor.kind, config);
  }
  getCardSize() {
    return this.config?.compact ? 2 : 4;
  }
  render() {
    const { hass, config } = this;
    if (!hass || !config) return nothing;
    const kind = this.constructor.kind;
    const choose = kind === 'player' && !config.entity && !this.inPanel;
    if (this.owner !== hass.user?.id) {
      this.selected = null;
      this.owner = hass.user?.id;
    }
    const data = choose ? { ...config, entity: this.selected } : config;
    const message = issue(hass, kind, data);
    return html`<ha-card
      ><div class="body">
        <h2>${config.name || title(hass, kind)}</h2>
        ${
          choose
            ? html`<label
                >${tr(hass, 'Куда воспроизводить', 'Play on')}<select
                  @change=${(e) => (this.selected = e.target.value)}
                >
                  <option value="" ?selected=${!this.selected}>
                    ${tr(hass, 'Выберите плеер', 'Choose player')}
                  </option>
                  ${choices(hass, 'player').map(([id, name]) => html`<option value=${id} ?selected=${this.selected === id}>${name}</option>`)}
                </select></label
              >`
            : nothing
        }
        ${choose && !this.selected ? nothing : message ? html`<sberstack-state .message=${message}></sberstack-state>` : this.content(kind, data)}
      </div></ha-card
    >`;
  }
  content(kind, data) {
    const music = ['player', 'lyrics', 'music', 'speaker'].includes(kind);
    this._module ??= import((music ? './music.js' : './home.js') + q).catch(() => {
      this.failed = true;
    });
    if (this.failed)
      return html`<sberstack-state kind="error" message="SberStack · Reload"></sberstack-state>`;
    return music
      ? html`<sberstack-music-block .kind=${kind} .hass=${this.hass} .config=${data}></sberstack-music-block>`
      : html`<sberstack-home-block
          .kind=${kind}
          .hass=${this.hass}
          .config=${this.config}
        ></sberstack-home-block>`;
  }
}
window.customCards ??= [];
for (const kind of Object.keys(kinds)) {
  const tag = 'sberstack-' + kind;
  define(
    tag,
    class extends StackCard {
      static kind = kind;
    },
  );
  if (!window.customCards.some((card) => card.type === tag)) {
    window.customCards.push({
      type: tag,
      name: 'SberStack · ' + title({ language: document.documentElement.lang || navigator.language }, kind),
      preview: true,
    });
  }
}
