/** Точный адрес каталога Zvuk и адрес HA используются и в YAML, и для запуска. */
export function musicItem(item, kind = item.type === 'chapter' ? 'chapter' : item.pt || item.kind || 'track') {
  const id = String(item.id ?? item.track_id ?? '');
  if (
    !/^\d{1,64}$/.test(id) ||
    !['track', 'artist', 'release', 'playlist', 'podcast', 'abook', 'chapter'].includes(kind)
  ) {
    return null;
  }
  const artists = Array.isArray(item.artists)
    ? item.artists
        .map((a) => (typeof a === 'string' ? a : a?.title || a?.name))
        .filter(Boolean)
        .join(', ')
    : item.artists;
  return {
    id,
    kind,
    title: String(item.title || id).slice(0, 256),
    subtitle: String(item.subtitle || item.artist || artists || '').slice(0, 256),
  };
}

// Resolve the same occurrence when a page omits unavailable tracks.
function occurrenceIndex(from, index, to, id) {
  const key = (item) => String(item?.id ?? item?.track_id ?? item);
  let left = 0;
  for (let i = 0; i < index; i++) if (key(from[i]) === id) left++;
  return to.findIndex((item) => key(item) === id && left-- === 0);
}

// Bind the server occurrence to the displayed row without serializing UI references.
const sequences = new WeakMap(),
  entries = new WeakMap();
export function bindEntries(result, rows) {
  if (!Array.isArray(rows) || !result?.entry_ids || !result.track_ids) return;
  const byId = new Map();
  result.track_ids.forEach((value, i) => {
    const id = String(value);
    if (!byId.has(id)) byId.set(id, []);
    byId.get(id).push(result.entry_ids[i]);
  });
  for (const row of rows) {
    const key = byId.get(String(row.id ?? row.track_id))?.shift();
    if (key) entries.set(row, key);
  }
}

// Preserve the exact occurrence, even if a playlist repeats the same track.
export function sequenceFrom(rows, selected, order) {
  const tracks = (rows || []).filter((t) => /^[1-9]\d{0,19}$/.test(t?.id ?? t?.track_id));
  const index = tracks.indexOf(selected);
  if (index < 0) return null;
  if (
    order?.length > tracks.length &&
    order.length <= 2000 &&
    order.every((id) => /^[1-9]\d{0,19}$/.test(id))
  ) {
    const ids = order.map(String);
    // Disabled/removed entries can leave gaps in the catalogue page.
    const expected = String(selected.id ?? selected.track_id);
    const pos = occurrenceIndex(tracks, index, ids, expected);
    if (pos >= 0) {
      const sequence = { track_ids: ids, index: pos };
      sequences.set(sequence, tracks);
      return sequence;
    }
  }
  if (tracks.length < 2) return null;
  const start = tracks.length <= 2000 ? 0 : Math.min(index, tracks.length - 2000);
  const sequence = {
    track_ids: tracks.slice(start, start + 2000).map((t) => String(t.id ?? t.track_id)),
    index: index - start,
  };
  sequences.set(sequence, tracks.slice(start, start + 2000));
  return sequence;
}

export function isCurrent(current, row, rows, order) {
  if (!current || String(row.id ?? row.track_id) !== current.id) return false;
  if (current.entryId && rows?.some((item) => entries.get(item) === current.entryId))
    return entries.get(row) === current.entryId;
  if (rows && order && Number.isInteger(current.index) && String(order[current.index]) === current.id)
    return rows[occurrenceIndex(order, current.index, rows, current.id)] === row;
  const entry = rows?.[current.index];
  if (entry && String(entry.id ?? entry.track_id) === current.id) return entry === row;
  return !rows || rows.find((t) => String(t.id ?? t.track_id) === current.id) === row;
}

export async function playZvukTrack(hass, player, id, transcode, sequence, origin = {}) {
  const extra = transcode ? { transcode: true } : {};
  if (sequence && sequence.track_ids[sequence.index] === id) {
    const result = await hass.callWS({
      type: 'zvuk/queue',
      action: 'start',
      player,
      ...sequence,
      ...extra,
      ...origin,
    });
    bindEntries(result, sequences.get(sequence));
    return result;
  }
  return hass.callService('zvuk', 'play_track', { player, track_id: id, ...extra });
}

export function playData(item, deviceId) {
  const content = musicItem(item);
  if (!content || typeof deviceId !== 'string' || !deviceId.trim()) return null;
  return { device_id: deviceId, kind: content.kind, id: content.id };
}

export async function playOnDevice(hass, target, item, deviceId, stillSelected) {
  const data = playData(item, deviceId);
  if (!data || !target) return false;
  const latest = await hass.callWS({ type: 'sboom/tools', ...target });
  if (!stillSelected()) return false;
  if (!latest.connected || data.device_id !== latest.device_id) {
    throw new Error('Устройство недоступно или изменилось. Выберите его заново.');
  }
  await hass.callService('sboom_ha', 'play_music', data);
  return true;
}

export const weekdays = { mon: 'Пн', tue: 'Вт', wed: 'Ср', thu: 'Чт', fri: 'Пт', sat: 'Сб', sun: 'Вс' };

export function musicYaml(item, deviceId, time = null, days = []) {
  const data = playData(item, deviceId);
  if (!data) return '';
  const action = [
    'action: sboom_ha.play_music',
    'data:',
    ...Object.entries(data).map(([key, value]) => `  ${key}: ${JSON.stringify(value)}`),
  ].join('\n');
  if (time === null) return action;
  const selected = Object.keys(weekdays).filter((day) => days.includes(day));
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time) || !selected.length) return '';
  return [
    `alias: ${JSON.stringify('Музыка · ' + item.title)}`,
    'triggers:',
    '  - trigger: time',
    `    at: "${time}:00"`,
    'conditions:',
    '  - condition: time',
    `    weekday: [${selected.join(', ')}]`,
    'actions:',
    '  - ' + action.replaceAll('\n', '\n    '),
    'mode: single',
  ].join('\n');
}

// For a device snapshot there is no index. Only an unambiguous match proves
// where the current song is. An SBoom radio session has its own cursor.
export async function speakerOrder(hass, player, stream, resolve) {
  const { shuffle, repeat } = hass.states[player].attributes;
  if (shuffle || (repeat && repeat !== 'off')) return [];
  try {
    const address = await resolve(hass, player);
    const radio = await hass.callWS({ type: 'sboom/radio', action: 'status', ...address });
    let ids, index;
    if (radio?.active) {
      if (String(radio.current_id) !== stream) return [];
      ids = radio.tracks.map((t) => String(t.id ?? t.track_id));
      index = radio.current_index;
    } else {
      const data = await hass.callWS({ type: 'sboom/queue', ...address });
      ids = data.queue.map((t) => String(t.track_id ?? t.id));
      index = ids.indexOf(stream);
      if (ids.lastIndexOf(stream) !== index) return [];
    }
    if (!Number.isInteger(index) || index < 0 || ids[index] !== stream) return [];
    const remaining = ids.slice(index, index + 2000);
    return remaining.length > 1 && remaining.every((id) => /^[1-9]\d{0,19}$/.test(id)) ? remaining : [];
  } catch {
    return [];
  }
}
