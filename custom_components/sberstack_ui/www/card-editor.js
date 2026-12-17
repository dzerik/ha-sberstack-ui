const q = new URL(import.meta.url).search;
const { html, css, base, controls, define, LitElement, nothing } = await import('./ui.js' + q);
const { modulesFor } = await import('./model.js' + q);
const { tr, keyFor, choices, outputs, validate } = await import('./card-config.js' + q);

define(
  'sberstack-card-editor',
  class extends LitElement {
    static properties = {
      hass: { attribute: false },
      config: { state: true },
      hideTarget: { attribute: false },
      kind: { attribute: false },
      disabled: { type: Boolean },
    };
    static styles = [
      base,
      controls,
      css`
        :host {
          display: grid;
          grid-template-columns: minmax(0, 1fr);
          gap: 14px;
          padding-block: 6px;
        }
        .check {
          display: flex;
          align-items: center;
          gap: 8px;
        }
        .check input {
          width: 18px;
          min-height: 18px;
          accent-color: var(--_accent);
        }
      `,
    ];
    setConfig(config) {
      this.config = validate(this.kind, config);
    }
    updated() {
      // Browser selection can diverge from option attributes after manual edits.
      const select = this.renderRoot.querySelector('select');
      if (select) select.value = this.config[keyFor(this.kind)] ?? '';
    }
    change(field, value) {
      if (this.disabled) return;
      const config = { ...this.config, [field]: value };
      if (!value) delete config[field];
      this.config = config;
      this.dispatchEvent(
        new CustomEvent('config-changed', { detail: { config }, bubbles: true, composed: true }),
      );
    }
    render() {
      const { config: c, hass: h, kind: k } = this;
      if (!c || !h) return nothing;
      const key = keyFor(k),
        id = c[key];
      const options = k === 'music' ? outputs(h, modulesFor(h)) : key ? choices(h, k) : [];
      const label = key === 'area' ? tr(h, 'Комната', 'Room') : tr(h, 'Сущность', 'Entity');
      return html`
        ${
          key && !this.hideTarget
            ? html`<label
                >${label}<select
                  ?disabled=${this.disabled}
                  @change=${(e) => this.change(key, e.target.value)}
                >
                  <option value="" ?selected=${!id}>${tr(h, 'Выберите из списка', 'Choose a target')}</option>
                  ${id && !options.some(([value]) => id === value) ? html`<option selected value=${id}>${id} · ${tr(h, 'Недоступно', 'Unavailable')}</option>` : nothing}
                  ${options.map(([value, name]) => html`<option value=${value} ?selected=${id === value}>${name} · ${value}</option>`)}
                </select></label
              >`
            : nothing
        }
        <label
          >${tr(h, 'Название', 'Name')}<input
            ?disabled=${this.disabled}
            .value=${c.name ?? ''}
            @input=${(e) => this.change('name', e.target.value)}
        /></label>
        ${k === 'player' ? html`<label class="check"><input ?disabled=${this.disabled} type="checkbox" .checked=${!!c.compact} @change=${(e) => this.change('compact', e.target.checked)} />${tr(h, 'Компактный вид', 'Compact view')}</label>` : nothing}
      `;
    }
  },
);
