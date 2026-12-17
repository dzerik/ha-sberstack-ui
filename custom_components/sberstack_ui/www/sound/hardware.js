const q = new URL(import.meta.url).search;
const { LitElement, html, css, base, define, nothing } = await import('../ui.js' + q);
const { modulesFor } = await import('../model.js' + q);
await Promise.all([import('./bluetooth.js' + q), import('../house/components/speaker-settings.js' + q)]);

function unique(items, test) {
  const found = items.filter(test);
  return found.length === 1 ? found[0] : null;
}

// A physical speaker keeps its own Bluetooth address. The confirmed parent
// owns the shared equalizer, even when opened from just one member.
function routes(native, cloud, { entry, pair, serial, deviceId }) {
  const { devices = [], pairs = [] } = native;
  const byEntry = (id) => unique(devices, (d) => d.entry_id === id);
  const bySerial = (id) => id && unique(devices, (d) => d.serial === id);
  const byCloud = (id) => id && unique(cloud, (d) => d.device_id === id);
  const byPair = (id) => id && unique(pairs, (p) => p.pair_id === id);
  const confirmed = (d) => d?.category === 'sber_stereo_pair' && d.stereo?.status === 'confirmed';
  let members = [],
    home;
  if (pair) {
    const team = byPair(pair);
    if (team) members = team.members.map((m) => byEntry(m.entry_id)).filter(Boolean);
    home = unique(cloud, (d) => confirmed(d) && d.stereo.pair_id === pair);
    serial = home?.serial_number;
  } else {
    if (entry) {
      const selected = byEntry(entry);
      if (selected) members = [selected];
      serial = selected?.serial;
      if (serial && bySerial(serial) !== selected) serial = null;
    }
    home = deviceId ? byCloud(deviceId) : serial && unique(cloud, (d) => d.serial_number === serial);
    if (home && serial && home.serial_number !== serial) return {};
    serial = serial || home?.serial_number;
    if (!entry) {
      if (confirmed(home)) {
        const team = byPair(home.stereo.pair_id);
        if (team) members = team.members.map((m) => byEntry(m.entry_id)).filter(Boolean);
      } else if (home?.category !== 'sber_stereo_pair' && bySerial(serial)) members = [bySerial(serial)];
    }
  }
  const parent = byCloud(home?.stereo?.parent_id);
  const shared = confirmed(parent) && parent.stereo.members?.some((m) => m.device_id === home.device_id);
  return {
    members,
    serial,
    settingsSerial: shared ? parent.serial_number : serial,
    shared: shared || confirmed(home),
  };
}

class Hardware extends LitElement {
  static properties = {
    hass: { attribute: false },
    entity: { attribute: false },
    serial: { attribute: false },
    deviceId: { attribute: false },
    pair: { attribute: false },
    info: { state: true },
    error: { state: true },
  };
  static styles = [
    base,
    css`
      :host {
        display: grid;
        min-width: 0;
        gap: 12px;
        --sb-ink: var(--primary-text-color);
        --sb-ink-dim: var(--secondary-text-color);
        --sb-ink-faint: var(--secondary-text-color);
        --sb-line: var(--divider-color);
        --sb-accent: var(--primary-color);
        --sb-radius-sm: var(--ss-radius-sm, 3px);
      }
      small {
        color: var(--secondary-text-color);
      }
      section {
        min-width: 0;
        border-bottom: 1px solid var(--divider-color);
      }
    `,
  ];
  connectedCallback() {
    super.connectedCallback();
    this.requestUpdate();
  }
  disconnectedCallback() {
    this.request = null;
    this.identity = null;
    super.disconnectedCallback();
  }
  willUpdate() {
    const h = this.hass,
      modules = modulesFor(h);
    const key = JSON.stringify([
      h?.user?.id,
      h?.user?.is_admin,
      this.entity,
      this.pair,
      this.deviceId,
      this.serial,
      h?.entities?.[this.entity]?.device_id,
      modules.sboom_ha,
      modules.sberhome,
    ]);
    if (this.identity === key && this.connection === h?.connection) return;
    this.identity = key;
    this.connection = h?.connection;
    this.info = null;
    this.error = false;
    this.request = null;
    if (h?.user?.is_admin && this.isConnected) this.load();
  }
  async load() {
    const req = (this.request = {}),
      h = this.hass,
      m = modulesFor(h);
    const { entity, pair, serial, deviceId } = this;
    this.error = false;
    try {
      let entry;
      if (entity && !pair) {
        const record = await h.callWS({ type: 'config/entity_registry/get', entity_id: entity });
        if (record?.entity_id !== entity || record.platform !== 'sboom_ha' || !record.config_entry_id)
          throw Error();
        entry = record.config_entry_id;
      }
      if (req !== this.request) return;
      const [native, home] = await Promise.all([
        m.sboom_ha || entity ? h.callWS({ type: 'sboom/devices' }).catch(() => null) : null,
        m.sberhome || deviceId ? h.callWS({ type: 'sberhome/get_devices' }).catch(() => null) : null,
      ]);
      if (req !== this.request) return;
      const info = routes(native || {}, home?.devices || [], { entry, pair, serial, deviceId });
      if (!m.sberhome && !deviceId) info.serial = null;
      this.info = info;
      this.error = !info.members?.length && !info.serial;
    } catch {
      if (req === this.request) this.error = true;
    }
  }
  render() {
    const r = this.info;
    if (!this.hass?.user?.is_admin) return nothing;
    if (this.error) return html`<button @click=${this.load}>Обновить настройки колонки</button>`;
    if (!r) return nothing;
    return html` ${r.members?.map(
         (d) =>
           html`<section>
             ${r.members.length > 1 ? html`<strong>${d.name}</strong>` : nothing}
             <sberstack-bluetooth
               .hass=${this.hass}
               .entryId=${d.entry_id}
               .connected=${d.connected !== false}
             ></sberstack-bluetooth>
           </section>`,
       )}
    ${
         r.serial
           ? html`${r.shared ? html`<small>Эквалайзер общий для стереопары</small>` : nothing}
               <sberstack-house-speaker-settings
                 .hass=${this.hass}
                 .serial=${r.serial}
                 .settingsSerial=${r.settingsSerial}
               ></sberstack-house-speaker-settings>`
           : nothing
       }`;
  }
}
define('sberstack-speaker-hardware', Hardware);
