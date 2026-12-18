const { tr, isZvukStream } = await import('../card-config.js' + new URL(import.meta.url).search);

// Home Assistant MediaPlayerEntityFeature and the corresponding service contracts.
const services = {
  play: [16384, 'media_play'],
  pause: [1, 'media_pause'],
  prev: [16, 'media_previous_track'],
  next: [32, 'media_next_track'],
  seek: [2, 'media_seek', (v) => ({ seek_position: v })],
  volume: [4, 'volume_set', (v) => ({ volume_level: v / 100 })],
  mute: [8, 'volume_mute', () => ({ is_volume_muted: true })],
  unmute: [8, 'volume_mute', () => ({ is_volume_muted: false })],
  shuffle: [32768, 'shuffle_set', (v) => ({ shuffle: v })],
  repeat: [262144, 'repeat_set', (v) => ({ repeat: v === 'none' ? 'off' : v })],
};

function fromEntity(player) {
  const a = player.attributes;
  const volume = Number.isFinite(a.volume_level) ? Math.round(a.volume_level * 100) : null;
  return {
    state: { muted: a.is_volume_muted, volume_percent: volume },
    track: {
      title: a.media_title,
      artist: a.media_artist,
      album: a.media_album_name,
      track_id: a.media_content_id,
      cover_url: a.entity_picture,
      duration_sec: a.media_duration,
      position_sec: a.media_position,
      received_ts_ms: Date.parse(a.media_position_updated_at),
      playing: player.state === 'playing',
      repeat: a.repeat,
      shuffle: a.shuffle,
    },
  };
}

export function coverURL(src) {
  if (typeof src !== 'string' || !src.trim()) return '';
  try {
    const url = new URL(src, location.href);
    if (['https:', 'http:'].includes(url.protocol)) return url.href;
  } catch {
    // Invalid album art must not break playback.
  }
  return '';
}

// The shell resolves the address and owns the feed. A pair snapshot can never
// be sent to a member, or a member snapshot to the pair's registry owner.
function nativeAddress({ address, snapshot, modules, hass, entity }, pair) {
  if (!modules?.sboom_ha || hass.entities?.[entity]?.platform !== 'sboom_ha') return null;
  if (
    !address ||
    !snapshot ||
    typeof snapshot !== 'object' ||
    snapshot.terminated ||
    snapshot.topology_changed
  )
    return null;
  if (!('connected' in snapshot || 'track' in snapshot || 'state' in snapshot)) return null;
  if (pair != null || address.pair_id != null || snapshot.pair_id != null) {
    if (
      typeof pair !== 'string' ||
      !pair.trim() ||
      address.entry_id != null ||
      address.pair_id !== pair ||
      snapshot.pair_id !== pair
    )
      return null;
    return { pair_id: pair };
  }
  const id = address.entry_id;
  if (typeof id !== 'string' || !id.trim() || (snapshot.entry_id && snapshot.entry_id !== id)) return null;
  const known = hass.entities[entity].config_entry_id;
  return known && known !== id ? null : { entry_id: id };
}

export function playback(deck) {
  const { hass, entity, snapshot } = deck;
  if (typeof entity !== 'string' || !/^media_player\.[a-z0-9_]+$/.test(entity)) return null;
  const player = hass?.states?.[entity];
  if (!player?.attributes || (player.entity_id && player.entity_id !== entity)) return null;
  const a = player.attributes;
  const target = nativeAddress(deck, a.pair_id);
  const state = target ? snapshot : fromEntity(player);
  const connected = !['unknown', 'unavailable'].includes(player.state) && state.connected !== false;
  const key = JSON.stringify([
    hass.user?.id,
    hass.user?.is_admin,
    entity,
    hass.entities?.[entity]?.platform,
    hass.entities?.[entity]?.device_id,
    target,
  ]);
  const track = state.track;
  const stereo = state.stereo;
  const pair = target?.pair_id;
  const control = stereo?.control_track_id;
  const trackId = control && control === String(track?.track_id) ? control : null;
  const full = !!target && (!pair || (stereo?.shared_volume && control !== undefined));
  const zvukStream = !target && isZvukStream(a.media_content_id);
  const can = (action) => {
    if (!connected) return false;
    if (action === 'volume' && !Number.isFinite(state.state?.volume_percent)) return false;
    if (action === 'seek' && !(track?.duration_sec > 0)) return false;
    if (
      !target &&
      hass.entities?.[entity]?.platform === 'yandex_station' &&
      !a.media_content_id &&
      ['prev', 'next', 'shuffle', 'repeat'].includes(action)
    )
      return false;
    if (zvukStream) {
      if (['prev', 'next'].includes(action))
        return !!deck.modules?.zvuk && ['playing', 'paused'].includes(player.state);
      if (['shuffle', 'repeat'].includes(action)) return false;
    }
    if (!target) return Boolean(a.supported_features & services[action]?.[0]);
    if (action === 'play') return !stereo?.stereo_playback_blocked;
    if (!pair || action === 'pause') return true;
    if (!stereo?.shared_volume) return false;
    if (action === 'volume') return true;
    if (['next', 'prev'].includes(action) && !stereo.can_skip_paused) return !!stereo.replace_track_id;
    return full && (['mute', 'unmute', 'find_remote'].includes(action) || !!trackId);
  };
  return {
    ...state,
    key,
    connected,
    target,
    entity,
    full,
    can,
    trackId,
    zvukStream,
    name: a.friendly_name || entity,
    cover: coverURL(track?.cover_url || a.entity_picture),
  };
}

// A Station's native skip can switch from the external stream to Yandex Music.
// Require the exact playing list item, including its index for duplicate tracks.
async function controlStream(hass, player, action, stillCurrent) {
  const [list, song] = await Promise.all([
    hass.callWS({ type: 'zvuk/queue', action: 'status', player }),
    hass.callWS({ type: 'zvuk/current', player }),
  ]);
  if (!stillCurrent()) return;
  if (action === 'play') {
    const source = list?.revision
      ? { revision: list.revision }
      : { track_id: song?.track_id ?? song?.content_id };
    if (!source.revision && !source.track_id)
      throw new Error(
        tr(hass, 'Станция не подтвердила поток Zvuk.', 'The Station did not confirm the Zvuk stream.'),
      );
    await hass.callWS({ type: 'zvuk/queue', action: 'resume', player, ...source });
    return;
  }
  const index = list?.index;
  if (
    !list?.revision ||
    !Number.isInteger(index) ||
    !Array.isArray(list.track_ids) ||
    !song?.track_id ||
    song.index !== index ||
    list.track_ids[index] !== song.track_id
  ) {
    throw new Error(
      tr(hass, 'У трека нет активного списка Zvuk.', 'There is no active Zvuk list for this track.'),
    );
  }
  if (action === 'prev' && index === 0)
    throw new Error(tr(hass, 'Это первый трек в списке.', 'This is the first track in the list.'));
  if (action === 'next' && !list.personal && index + 1 >= list.track_ids.length)
    throw new Error(tr(hass, 'Это последний трек в списке.', 'This is the last track in the list.'));
  await hass.callWS({
    type: 'zvuk/queue',
    action: action === 'prev' ? 'previous' : 'next',
    player,
    revision: list.revision,
  });
}

export async function send(hass, current, action, value, stillCurrent) {
  if (!current.can(action)) return;
  const resumeStation = action === 'play' && hass.entities?.[current.entity]?.platform === 'yandex_station';
  if (current.zvukStream && (resumeStation || ['prev', 'next'].includes(action)))
    return controlStream(hass, current.entity, action, stillCurrent);
  if (!current.target) {
    const [, service, data] = services[action];
    await hass.callService('media_player', service, { entity_id: current.entity, ...data?.(value) });
    return;
  }
  const msg = { type: 'sboom/command', action, ...current.target };
  if (value !== undefined) msg.value = value;
  const skip = ['next', 'prev'].includes(action) && !current.stereo?.can_skip_paused;
  if (
    current.pair_id &&
    !skip &&
    !['play', 'pause', 'volume', 'mute', 'unmute', 'find_remote'].includes(action)
  ) {
    msg.track_id = current.trackId;
  }
  const result = await hass.callWS(msg);
  if (result?.success === false) throw new Error(result.message || 'Колонка отклонила команду');
}
