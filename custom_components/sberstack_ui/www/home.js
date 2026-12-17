const q = new URL(import.meta.url).search;
const { html, css, base, define, LitElement, nothing, icon } = await import('./ui.js' + q);
const { tr, issue } = await import('./card-config.js' + q);
const { sections } = await import('./model.js' + q);

define(
  'sberstack-home-block',
  class extends LitElement {
    static properties = {
      hass: { attribute: false },
      config: { attribute: false },
      kind: { attribute: false },
      confirming: { state: true },
      pending: { state: true },
      failed: { state: true },
    };
    static styles = [
      base,
      css`
        :host {
          container-type: inline-size;
        }
        .row {
          display: flex;
          align-items: center;
          width: 100%;
          padding: 12px 0;
          gap: 12px;
          background: none;
          border: 0;
          text-align: start;
        }
        .row + .row {
          border-top: 1px solid var(--_line);
        }
        button,
        a {
          font: inherit;
          color: inherit;
          cursor: pointer;
        }
        .row:hover b {
          color: var(--_accent);
        }
        b {
          flex: 1;
          min-width: 0;
          font-weight: 550;
        }
        .state {
          max-width: 45%;
          color: var(--_secondary);
          font-size: 14px;
          font-variant-numeric: tabular-nums;
        }
        .tile {
          display: grid;
          place-items: center;
          flex: none;
          width: 38px;
          height: 38px;
          border-radius: 12px;
          background: var(--_tint);
          color: var(--_accent);
        }
        .tile.on {
          background: #d7f6e5;
          color: #005143;
        }
        .area {
          font-size: 17px;
          font-weight: 600;
          letter-spacing: -0.02em;
        }
        .actions {
          display: flex;
          gap: 8px;
          flex-wrap: wrap;
          margin-top: 12px;
        }
        .actions button {
          min-height: 44px;
          background: var(--_tint);
          border-radius: 12px;
          padding: 8px 14px;
          border: 0;
        }
        .actions button.primary {
          background: var(--_accent);
          color: var(--text-primary-color, #fff);
        }
      `,
    ];
    t(ru, en) {
      return tr(this.hass, ru, en);
    }
    identity() {
      return JSON.stringify([
        this.hass.user?.id,
        this.config.entity,
        this.hass.states?.[this.config.entity]?.attributes.friendly_name,
      ]);
    }
    willUpdate() {
      const key = this.identity();
      if (this.key !== key) {
        this.key = key;
        this.confirming = false;
        this.pending = false;
        this.failed = false;
      }
    }
    async run() {
      const key = this.key;
      if (
        !this.confirming ||
        this.pending ||
        this.identity() !== key ||
        issue(this.hass, 'scenario', this.config)
      )
        return;
      this.confirming = false;
      this.pending = true;
      this.failed = false;
      try {
        await this.hass.callService('button', 'press', { entity_id: this.config.entity });
      } catch {
        if (this.key === key) this.failed = true;
      } finally {
        if (this.key === key) this.pending = false;
      }
    }
    scenario() {
      const state = this.hass.states[this.config.entity];
      return html`<div class="area">${state.attributes.friendly_name || this.config.entity}</div>
        <div class="actions">
          ${
   this.confirming
     ? html`<button class="primary" @click=${this.run}>${this.t('Подтвердить', 'Confirm')}</button>
         <button @click=${() => (this.confirming = false)}>${this.t('Отмена', 'Cancel')}</button>`
     : html`<button class="primary" ?disabled=${this.pending} @click=${() => (this.confirming = true)}>
         ${this.t('Запустить', 'Run')}
       </button>`
 }
        </div>
        ${this.failed ? html`<sberstack-state kind="error" .message=${this.t('Не удалось запустить сценарий', 'Could not run scenario')}></sberstack-state>` : nothing}`;
    }
    overview() {
      const panels = this.hass.panels ?? {};
      const music = panels.sberstack?.config?.music ?? {};
      const ids = sections({
        admin: this.hass.user?.is_admin,
        music:
          panels.sboom?.require_admin && !this.hass.user?.is_admin ? { ...music, sboom_ha: false } : music,
        panels,
      }).slice(1);
      const labels = {
        music: this.t('Музыка', 'Music'),
        home: this.t('Дом', 'Home'),
        bridge: this.t('Мост', 'Bridge'),
      };
      return ids.length
        ? ids.map(
            (id) =>
              html`<a class="row" href=${'/sberstack/' + id}
                ><span class="tile">${icon(id)}</span><b>${labels[id]}</b>${icon('arrow')}</a
              >`,
          )
        : html`<a class="row" href="/sberstack">SberStack ${icon('arrow')}</a>`;
    }
    row(id) {
      const state = this.hass.states[id];
      const label =
        this.hass.formatEntityState?.(state) ??
        [state.state, state.attributes.unit_of_measurement].filter(Boolean).join(' ');
      return html`<button
        class="row"
        @click=${() => this.dispatchEvent(new CustomEvent('hass-more-info', { detail: { entityId: id }, bubbles: true, composed: true }))}
      >
        <span class=${'tile ' + (state.state === 'on' ? 'on' : '')}
          ><ha-state-icon .hass=${this.hass} .stateObj=${state}></ha-state-icon
        ></span>
        <b>${state.attributes.friendly_name || id}</b><span class="state">${label}</span>${icon('arrow')}
      </button>`;
    }
    render() {
      const { hass: h, config: c, kind: k } = this;
      if (!h || !c || issue(h, k, c)) return nothing;
      if (k === 'overview') return this.overview();
      if (k === 'scenario') return this.scenario();
      if (k === 'device') return this.row(c.entity);
      const ids = Object.keys(h.states ?? {}).filter((id) => {
        const e = h.entities?.[id];
        if (k === 'bridge')
          return (
            h.user?.is_admin && e?.platform === 'sber_mqtt_bridge' && /^(binary_sensor|sensor)\./.test(id)
          );
        return (
          e?.platform === 'sberhome' &&
          !e.hidden &&
          (e.area_id ?? h.devices?.[e.device_id]?.area_id) === c.area
        );
      });
      return html`${k === 'room' ? html`<div class="area">${h.areas[c.area].name}</div>` : nothing}
      ${ids.length ? ids.map((id) => this.row(id)) : html`<sberstack-state kind="empty" .message=${this.t('Нет доступных сущностей', 'No accessible entities')}></sberstack-state>`}`;
    }
  },
);
