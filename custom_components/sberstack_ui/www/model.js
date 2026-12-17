// A loaded provider is a navigation hint. It does not grant permission to execute commands.
export function modulesFor(hass, panel) {
  const admin = hass.user?.is_admin === true;
  const current = hass.panels?.sberstack;
  if (!admin && (current?.require_admin || panel?.require_admin)) return {};
  const flags = (current ?? panel)?.config?.modules ?? {};
  return {
    sboom_ha: flags.sboom_ha === true,
    zvuk: flags.zvuk === true,
    sberhome: admin && flags.sberhome === true,
    sber_mqtt_bridge: admin && flags.sber_mqtt_bridge === true,
  };
}

export function sections({ admin, modules = {} }) {
  const ids = ['overview'];
  if (modules.sboom_ha === true || modules.zvuk === true) ids.push('music');
  if (admin === true && modules.sberhome === true) ids.push('home');
  if (admin === true && modules.sber_mqtt_bridge === true) ids.push('bridge');
  return ids;
}
// HA normally passes the part after /sberstack. Accept a full path on initial navigation too.
export function selectPage(ids, path = '', saved) {
  const requested = path.split(/[?#]/)[0].split('/').filter(Boolean).at(-1);
  if (ids.includes(requested)) return requested;
  if (ids.length === 2) return ids[1];
  return ids.includes(saved) ? saved : 'overview';
}
