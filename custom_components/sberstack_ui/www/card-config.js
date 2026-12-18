export const sectionNames = {
  ru: { home: 'Салют', bridge: 'MQTT Bridge' },
  en: { home: 'Salute', bridge: 'MQTT Bridge' },
};
export function sectionName(hass, id) {
  return tr(hass, sectionNames.ru[id], sectionNames.en[id]);
}
export const kinds = {
  player: ['Плеер', 'Player', 'media_player'],
  lyrics: ['Караоке', 'Lyrics', 'media_player'],
  music: ['Музыка', 'Music', 'media_player'],
  speaker: ['Колонка', 'Speaker', 'media_player'],
  device: ['Устройство', 'Device', 'entity'],
  room: ['Комната', 'Room', 'area'],
  scenario: ['Сценарий', 'Scenario', 'button'],
  bridge: [sectionNames.ru.bridge, sectionNames.en.bridge],
  overview: ['Обзор', 'Overview'],
};
export function tr(hass, ru, en) {
  return hass?.language?.startsWith('ru') ? ru : en;
}
export function title(hass, kind) {
  return tr(hass, ...kinds[kind]);
}
export function keyFor(kind) {
  const domain = kinds[kind][2];
  return domain === 'area' ? 'area' : domain ? 'entity' : null;
}
export function validate(kind, config) {
  const domain = kinds[kind][2],
    key = keyFor(kind);
  if (!config || typeof config !== 'object' || Array.isArray(config))
    throw Error('Invalid SberStack configuration');
  const id = config[key];
  if (
    id != null &&
    (typeof id !== 'string' ||
      !id.trim() ||
      (key === 'entity' &&
        (!/^[a-z0-9_]+\.[a-z0-9_]+$/.test(id) || (domain !== 'entity' && !id.startsWith(domain + '.')))))
  )
    throw Error('Invalid ' + domain);
  if (config.name != null && typeof config.name !== 'string') throw Error('Invalid name');
  return { ...config, type: 'custom:sberstack-' + kind };
}
export function matches(hass, kind, id) {
  const e = hass.entities?.[id];
  const domain = kinds[kind][2];
  if (!hass.states?.[id] || (domain !== 'entity' && !id.startsWith(domain + '.'))) return false;
  if (kind === 'scenario')
    return (
      e?.platform === 'sberhome' &&
      hass.devices?.[e.device_id]?.model === 'Cloud Scenarios' &&
      !e.translation_key
    );
  if (kind === 'device') return e?.platform === 'sberhome';
  if (kind === 'lyrics')
    return (
      e?.platform === 'sboom_ha' ||
      (!!e?.platform && !!(hass.states[id]?.attributes.supported_features & 512))
    );
  if (kind === 'speaker') return e?.platform === 'sboom_ha';
  return true;
}
export function availablePlayer(hass, id) {
  const player = hass?.states?.[id];
  return !!player && id.startsWith('media_player.') && !['unknown', 'unavailable'].includes(player.state);
}

export function isZvukStream(media) {
  if (typeof media !== 'string' || !media.includes('/api/zvuk/')) return false;
  try {
    const url = new URL(media, 'http://home-assistant.local');
    return ['https:', 'http:'].includes(url.protocol) && url.pathname === '/api/zvuk/stream.mp3';
  } catch {
    return false;
  }
}

export function playbackFor(hass, id, modules) {
  const player = hass?.states?.[id],
    platform = hass?.entities?.[id]?.platform;
  const ready = !!platform && availablePlayer(hass, id);
  const local = ready && platform === 'sboom_ha' && !!modules?.sboom_ha;
  const stream =
    ready && platform !== 'sboom_ha' && !!modules?.zvuk && !!(player.attributes.supported_features & 512);
  return { local, stream, playable: local || stream, pair: local && !!player.attributes.pair_id };
}
export function outputs(hass, modules) {
  return choices(hass, 'player').filter(([id]) => playbackFor(hass, id, modules).playable);
}
// Never pair speakers by display name. Only a unique shared registry identifier
// or a single HA device can establish that both routes belong to the same box.
export function outputGroups(hass, opts) {
  const identities = new Map(),
    routes = new Map();
  for (const option of opts) {
    const [id] = option;
    const record = hass.entities?.[id];
    if (
      !['sboom_ha', 'sberhome'].includes(record?.platform) ||
      !record.device_id ||
      hass.states[id]?.attributes.pair_id
    )
      continue;
    const refs = hass.devices?.[record.device_id]?.identifiers || [];
    const links = refs.filter(([domain, value]) => domain === 'sber_speaker' && value);
    if (links.length > 1) continue;
    const identity = links.length ? 'speaker:' + links[0][1] : 'device:' + record.device_id;
    if (!identities.has(identity)) identities.set(identity, []);
    const group = identities.get(identity);
    group.push(option);
    routes.set(id, group);
  }
  const groups = [];
  for (const option of opts) {
    const group = routes.get(option[0]);
    const native = group?.filter(([id]) => hass.entities[id].platform === 'sboom_ha');
    if (group?.length !== 2 || native.length !== 1) groups.push([option]);
    else if (group[0] === option) {
      const [id, name] = native[0];
      const cast = group.find(([route]) => route !== id);
      groups.push([
        [id, name],
        [cast[0], name],
      ]);
    }
  }
  return groups;
}

export function choices(hass, kind) {
  if (kind === 'area' || kind === 'room')
    return Object.entries(hass.areas ?? {}).map(([id, a]) => [id, a.name]);
  return Object.keys(hass.states ?? {})
    .filter((id) => matches(hass, kind, id))
    .map((id) => [id, hass.states[id].attributes.friendly_name ?? id]);
}
export function issue(hass, kind, config) {
  if (kind === 'bridge' && !hass.user?.is_admin)
    return tr(hass, 'Только для администратора', 'Administrator only');
  const key = keyFor(kind);
  if (!key) return '';
  const id = config[key];
  if (!id) return tr(hass, 'Выберите цель в настройках карточки', 'Select a target in the card editor');
  if (
    key === 'area'
      ? !Object.hasOwn(hass.areas ?? {}, id)
      : !matches(hass, kind, id) || hass.states[id].state === 'unavailable'
  ) {
    return tr(hass, 'Недоступно · ', 'Unavailable · ') + id;
  }
  return '';
}
