const { digits } = await import('./automation-yaml.js' + new URL(import.meta.url).search);
const lists = {
  track: 'tracks',
  artist: 'artists',
  release: 'releases',
  playlist: 'playlists',
  book: 'books',
  podcast: 'podcasts',
};
export function searchKind(kind) {
  return kind === 'tracks' || kind === 'related'
    ? 'track'
    : kind === 'chapter'
      ? 'book'
      : kind === 'episode'
        ? 'podcast'
        : kind.replace('radio_', '');
}
function asItems(data, kind) {
  return (data || [])
    .filter((i) => digits.test(i.id ?? i.track_id))
    .map((i) => ({ ...i, kind, id: String(i.id ?? i.track_id) }));
}
export async function catalogue(hass, kind, query, category, parent, offset = 0) {
  const ws = (type, fields = {}) => hass.callWS({ type: 'zvuk/' + type, ...fields });
  const k = searchKind(kind);
  if (parent) {
    const page = await ws('music', { action: k, content_id: parent.id, offset });
    return { items: asItems(page.items, kind), next: page.next_offset };
  }
  if (kind === 'station') {
    const page = await ws('discover', { section: 'radio', offset });
    return { items: asItems(page.stations, kind), next: page.stations?.length === 50 ? offset + 50 : null };
  }
  if (kind === 'personal_playlist' || kind === 'recommendations') {
    const status = await ws('account', { action: 'status' });
    if (!status.connected || status.expired) throw Error('profile');
    const data = await ws('account', {
      action: kind === 'personal_playlist' ? 'playlists' : kind,
      revision: status.revision,
    });
    return { items: asItems(data.playlists, kind) };
  }
  if (query && /^https?:\/\//i.test(query)) {
    const item = await ws('music', { action: 'resolve', url: query });
    return { items: asItems([(item.type || item.pt) === k ? item : {}], k) };
  }
  if (query && digits.test(query)) {
    const r =
      k === 'track'
        ? (await ws('track_meta', { ids: [query] })).tracks?.[0]
        : ['artist', 'release'].includes(k)
          ? await ws(k, { content_id: query })
          : await ws('music', { action: k, content_id: query });
    return { items: asItems(r ? [r] : [], k) };
  }
  if (query) {
    const results = ['book', 'podcast'].includes(k)
      ? await ws('music', { action: 'spoken_search', query })
      : await ws('search', { query, limit: 40 });
    return { items: asItems(results[lists[k]], k) };
  }
  if (category === 'favorites' || category === 'history') {
    const page = await ws('music', { action: 'library', section: category, offset });
    return { items: asItems(page[lists[k]], k), next: page.next_offset };
  }
  if (category && category !== 'discover') {
    const page = await ws('discover', { section: category });
    const rows = (page.sections || []).flatMap((s) => s.items || []);
    return {
      items: rows.filter((i) => i.type === 'grid' || i.type === k).map((i) => ({ ...i, kind: i.type })),
    };
  }
  if (['book', 'podcast'].includes(k)) return { items: [] };
  const page = await ws('music', { action: 'discover' });
  return { items: asItems(page[lists[k]], k) };
}

export async function snapshot(hass, source, id) {
  const ids = [];
  if (source === 'queue') {
    if (hass.entities?.[id]?.platform === 'sboom_ha') {
      const { destination } = await import('../music.js' + new URL(import.meta.url).search);
      const target = await destination(hass, id);
      const queue = await hass.callWS({ type: 'sboom/radio', action: 'status', ...target });
      return (queue.tracks || []).map((row) => String(row.id));
    }
    const current = await hass.callWS({ type: 'zvuk/queue', action: 'status', player: id });
    if (current.media_kind !== 'track') throw Error('not_music');
    return current.track_ids;
  }
  if (source === 'favorites' || source === 'history') {
    const status = await hass.callWS({ type: 'zvuk/account', action: 'status' });
    if (!status.connected || status.expired) throw Error();
    await hass.callWS({ type: 'zvuk/account', action: 'sync', revision: status.revision });
    return (await hass.callWS({ type: 'zvuk/music', action: 'library', section: source })).playback_ids;
  }
  if (source === 'personal_playlist' || source === 'recommendations') {
    const status = await hass.callWS({ type: 'zvuk/account', action: 'status' });
    return (
      await hass.callWS({
        type: 'zvuk/account',
        action: 'playlist',
        revision: status.revision,
        content_id: id,
      })
    ).playback_ids;
  }
  if (source === 'playlist') {
    let offset = 0;
    for (let page = 0; page < 50; page++) {
      const data = await hass.callWS({ type: 'zvuk/music', action: 'playlist', content_id: id, offset });
      for (const row of data.tracks || []) ids.push(String(row.id ?? row.track_id));
      if (data.next_offset == null || ids.length >= 2000) return ids.slice(0, 2000);
      if (data.next_offset <= offset) throw Error();
      offset = data.next_offset;
    }
    throw Error();
  }
  const key =
    source === 'search'
      ? { type: 'zvuk/search', query: id, limit: 100 }
      : { type: 'zvuk/' + source, content_id: id };
  return (await hass.callWS(key)).tracks.map((row) => String(row.id ?? row.track_id));
}
