// Remember explicit choices, never commands, playback URLs or login details.
const valid = (id) => typeof id === 'string' && /^media_player\.[a-z0-9_]+$/.test(id);
const limit = 5;

export function outputMemory(hass) {
  const user = hass?.user?.id;
  const empty = { selected: '', recent: [] };
  if (!user) return empty;
  const key = 'sberstack.output.' + user;
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    if (saved && Array.isArray(saved.recent))
      return {
        selected: valid(saved.selected) ? saved.selected : '',
        recent: [...new Set(saved.recent.filter(valid))].slice(0, limit),
      };
    const previous = sessionStorage.getItem(key);
    if (valid(previous)) return rememberOutput(hass, previous, empty);
  } catch {
    /* Storage can be disabled. */
  }
  return empty;
}

export function rememberOutput(hass, id, memory = outputMemory(hass)) {
  const user = hass?.user?.id;
  if (!user || (id && !valid(id))) return memory;
  const recent = id ? [id, ...memory.recent.filter((other) => other !== id)].slice(0, limit) : memory.recent;
  const saved = { selected: id || '', recent };
  try {
    localStorage.setItem('sberstack.output.' + user, JSON.stringify(saved));
  } catch {}
  return saved;
}

// Keep navigation descriptors only. Never persist a stream, profile or service payload.
const sections = {
  catalog: ['grid', 'related', 'discover', 'search', 'release', 'artist', 'playlist'],
  library: [
    'recommendations',
    'playlists',
    'statistics',
    'favorites',
    'episodes',
    'podcasts',
    'podcast',
    'artist',
    'release',
    'playlist',
  ],
  history: ['played', 'launches', 'profile'],
  spoken: ['book', 'podcast'],
  queue: ['queue'],
  radio: ['atlas', 'gigamix', 'wave', 'personal', 'track', 'artist'],
  tools: ['favorites'],
};
const digits = (id) => (/^[1-9]\d{0,19}$/.test(id) ? String(id) : '');
const caption = (value) =>
  typeof value === 'string' &&
  !/(?:\w+:\/\/|zvuk\.com\/|zvk\.onelink|[?&](?:token|auth|key|sig)=)/i.test(value)
    ? value.trim().slice(0, 200)
    : '';
function clean(source) {
  if (!Object.hasOwn(sections, source?.section) || !sections[source.section].includes(source.kind))
    return null;
  const { section, kind } = source;
  const title = caption(source.title),
    id =
      kind === 'grid' && /^(?:main|new|genres|editorial|radio|[a-z0-9_]{1,48}_grid)$/.test(source.id)
        ? source.id
        : digits(source.id),
    query = caption(source.query),
    track = digits(source.track);
  if (
    !title ||
    (kind === 'search' && !query) ||
    (['playlist', 'release', 'artist', 'book', 'podcast', 'track'].includes(kind) && !id)
  )
    return null;
  const row = { section, kind, title, id, query, track, song: caption(source.song) };
  if (section === 'queue' && valid(source.speaker)) row.speaker = source.speaker;
  if (section === 'radio' && Array.isArray(source.ids))
    row.ids = source.ids.slice(0, 100).map(digits).filter(Boolean);
  if (kind === 'wave')
    for (const k of ['mood', 'energy', 'popular'])
      if (Number.isFinite(source[k]) && source[k] >= 0 && source[k] <= 1) row[k] = source[k];
  return row;
}
export function queueOrigin(source) {
  if (!source || typeof source.kind !== 'string') return null;
  const { kind, id, title } = source;
  if (kind === 'grid' && !/^(?:main|new|genres|editorial|radio|[a-z0-9_]{1,48}_grid)$/.test(id)) return null;
  if (kind === 'related' && !digits(id)) return null;
  const section = Object.keys(sections).find((key) => sections[key].includes(kind));
  if (!section || section === 'queue') return null;
  return clean({
    kind,
    id,
    title,
    section,
    query: kind === 'search' && title?.startsWith('Поиск · ') ? title.slice(8) : '',
  });
}

export function queueSource(source) {
  if (!source || !/^[a-z][a-z0-9_]{0,31}$/.test(source.kind)) return {};
  const title = caption(source.title);
  const id =
    typeof source.id === 'string' && /^[A-Za-z0-9_.-]{1,128}$/.test(source.id)
      ? source.id
      : digits(source.id);
  return {
    source: {
      kind: source.kind,
      ...(title && !/[\r\n]/.test(title) ? { title } : {}),
      ...(id ? { id } : {}),
    },
  };
}

function historyKey(hass, entity) {
  const user = hass?.user?.id;
  return user && valid(entity) ? 'sberstack.sources.' + user + '.' + entity : '';
}
export function sources(hass, entity) {
  const key = historyKey(hass, entity);
  try {
    if (key) return JSON.parse(localStorage.getItem(key)).slice(0, 30).map(clean).filter(Boolean);
  } catch {}
  return [];
}
export function recordSource(host, source, entity = host.entity) {
  const key = historyKey(host.hass, entity),
    row = clean(
      source.section === 'queue' && host.hass.entities?.[host.entity]?.platform === 'sboom_ha'
        ? { ...source, speaker: host.entity }
        : source,
    );
  if (!key || !row) return;
  const history = [row, ...sources(host.hass, entity)].slice(0, 30);
  try {
    localStorage.setItem(key, JSON.stringify(history));
  } catch {}
  host.dispatchEvent(
    new CustomEvent('play-origin', { detail: { entity, source: row }, bubbles: true, composed: true }),
  );
}
