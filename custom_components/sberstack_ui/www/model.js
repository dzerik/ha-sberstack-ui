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
  if (
    admin &&
    (modules.sboom_ha || (modules.homeChecks ?? modules.sberhome) || (modules.bridgeChecks ?? modules.sber_mqtt_bridge) || modules.zvukChecks)
  )
    ids.push('diagnostics');
  return ids;
}
// HA normally passes the part after /sberstack. Accept a full path on initial navigation too.
export function selectPage(ids, path = '', saved) {
  const requested = routeParts(path)[0];
  if (ids.includes(requested)) return requested;
  const work = ids.filter((id) => !['diagnostics', 'overview'].includes(id));
  if (work.length === 1) return work[0];
  return ids.includes(saved) ? saved : 'overview';
}

export function routeParts(path = '') {
  const ids = path.split(/[?#]/)[0].split('/').filter(Boolean);
  if (ids[0] === 'sberstack') ids.shift();
  return ids;
}
const checks = {
  sboom_ha: ['sboom', 'music'],
  zvuk: ['zvuk', 'music', 'zvukChecks'],
  sberhome: ['sberhome', 'home', 'homeChecks'],
  sber_mqtt_bridge: ['sber_mqtt_bridge', 'bridge', 'bridgeChecks'],
};
export async function inspectModules(hass, flags) {
  const result = { homeChecks: false, bridgeChecks: false },
    problems = [];
  await Promise.all(
    Object.keys(checks)
      .filter((key) => flags[key])
      .map(async (key) => {
        const [api, feature, diagnostics] = checks[key];
        let timer;
        try {
          const response = await Promise.race([
            hass.callWS({ type: api + '/capabilities' }),
            new Promise((_, reject) => {
              timer = setTimeout(() => reject(new Error('timeout')), 8000);
            }),
          ]);
          if (response?.version !== 1 || !Array.isArray(response.features)) throw Error('version');
          if (response.ready === true && response.features.includes(feature)) {
            result[key] = true;
            if (diagnostics) result[diagnostics] = response.features.includes('diagnostics');
          } else if (hass.user.is_admin) problems.push(key);
        } catch {
          problems.push(key);
        } finally {
          clearTimeout(timer);
        }
      }),
  );
  return { modules: result, problems: problems.sort() };
}
