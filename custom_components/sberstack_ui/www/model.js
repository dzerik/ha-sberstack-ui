export function sections({ admin, music = {}, panels = {} }) {
  const ids = ['overview'];
  if (music.sboom_ha || music.zvuk) ids.push('music');
  if (admin === true && panels.sberhome) ids.push('home');
  if (admin === true && panels['sber-mqtt-bridge']) ids.push('bridge');
  return ids;
}
// HA normally passes the part after /sberstack. Accept a full path on initial navigation too.
export function selectPage(ids, path = '', saved) {
  const requested = path.split(/[?#]/)[0].split('/').filter(Boolean).at(-1);
  if (ids.includes(requested)) return requested;
  if (ids.length === 2) return ids[1];
  return ids.includes(saved) ? saved : 'overview';
}
