/** Serialize only the subset produced by the local Zvuk automation editor. */
export const names = {
  favorites: 'Избранное',
  history: 'История',
  personal: 'Мой поток',
  kids: 'Детская волна',
  recommendations: 'Для вас',
  personal_playlist: 'Мои плейлисты',
  search: 'Поиск при запуске',
  track: 'Трек',
  tracks: 'Список треков',
  playlist: 'Плейлист',
  artist: 'Исполнитель',
  release: 'Альбом',
  related: 'Похожие треки',
  radio_track: 'Радио по треку',
  radio_artist: 'Радио по артисту',
  radio_release: 'Радио по альбому',
  radio_playlist: 'Радио по плейлисту',
  wave: 'Подбор по настроению',
  named_wave: 'Волна Zvuk',
  station: 'Радиостанция',
  book: 'Аудиокнига',
  chapter: 'Глава',
  podcast: 'Подкаст',
  episode: 'Выпуск',
};
export const nativeTypes = Object.keys(names).filter((k) => !['station', 'chapter', 'episode'].includes(k));
export function directNative(data) {
  return (
    ['track', 'artist', 'release', 'playlist', 'book', 'podcast', 'search'].includes(data?.source) &&
    !data.content_ids &&
    !data.limit &&
    !data.shuffle &&
    !data.content_filter
  );
}
export const dedicated = ['book', 'chapter', 'podcast', 'episode', 'station'];
export const noId = [
  'favorites',
  'history',
  'personal',
  'wave',
  'kids',
  'search',
  'tracks',
  'recommendations',
];
export const digits = /^[1-9][0-9]{0,19}$/;
const keys = new Set(
  'id alias triggers trigger entity_id at weekday event event_type to above below conditions condition actions action data mode player sources source content_ids content_id track_ids query options mood energy popular language vocal genres limit content_filter shuffle transcode resume'.split(
    ' ',
  ),
);
function check(ok, msg) {
  if (!ok) throw new Error(msg);
}
export function chooseSource(item) {
  const k = item.kind || item.type || item.pt;
  const source = { abook: 'book', album: 'release', personal: 'personal_playlist' }[k] || k;
  const id = String(item.id ?? item.track_id ?? '');
  check(Object.hasOwn(names, source) && digits.test(id), 'Выберите объект из каталога');
  return { source, content_id: id };
}
function tokens(s) {
  return [
    ...new Set(
      String(s || '')
        .split(/[,\n]+/)
        .map((x) => x.trim())
        .filter(Boolean),
    ),
  ];
}
export function makeConfig(s) {
  check(/^media_player\.[a-z0-9_]+$/.test(s.player), 'Выберите плеер');
  check(s.alias?.trim() && s.id, 'Укажите имя автоматизации');
  const triggers = [],
    conditions = [];
  if (s.when === 'event') {
    for (const event_type of tokens(s.events)) {
      check(/^[A-Za-z0-9_.:-]{1,128}$/.test(event_type), 'Проверьте имя события');
      triggers.push({ trigger: 'event', event_type });
    }
  } else if (s.when === 'state' || s.when === 'numeric_state') {
    check(
      s.entities?.length && s.entities.every((x) => /^[a-z0-9_]+\.[a-z0-9_]+$/.test(x)),
      'Выберите сущность',
    );
    const row = { trigger: s.when, entity_id: s.entities };
    if (s.when === 'state') {
      const values = tokens(s.to || 'on');
      check(values.length, 'Укажите состояние');
      row.to = values.length === 1 ? values[0] : values;
    } else {
      check(s.threshold !== '' && Number.isFinite(+s.threshold), 'Укажите порог');
      row[s.below ? 'below' : 'above'] = Number(s.threshold);
    }
    triggers.push(row);
  } else if (s.when === 'time') {
    check(/^([01]\d|2[0-3]):[0-5]\d$/.test(s.time), 'Укажите время');
    triggers.push({ trigger: 'time', at: s.time + ':00' });
  } else if (s.when === 'sun') triggers.push({ trigger: 'sun', event: s.sun || 'sunset' });
  if (s.days?.length && s.days.length < 7) conditions.push({ condition: 'time', weekday: s.days });
  check(triggers.length, 'Укажите событие');
  const parts = s.parts || [];
  check(
    parts.length && parts.reduce((n, p) => n + (p.content_ids?.length || 1), 0) <= 20,
    'Выберите от 1 до 20 источников',
  );
  let single = false;
  for (const p of parts) {
    check(Object.hasOwn(names, p.source), 'Выберите источник');
    const ids = p.content_ids || p.track_ids || (p.content_id ? [p.content_id] : []);
    if (!noId.includes(p.source) || p.source === 'tracks' || ids.length)
      check(
        ids.length && ids.length <= 2000 && ids.every((v) => digits.test(v)),
        'Выберите объект или введите ID',
      );
    if (s.native) check(nativeTypes.includes(p.source) && !p.resume, 'Недоступно на Сберколонке');
    if (dedicated.includes(p.source)) single = true;
    if (p.source === 'search') check(p.query?.trim() && p.query.length <= 200, 'Введите поисковый запрос');
  }
  const data = { player: s.player, ...(parts.length === 1 ? parts[0] : { sources: parts }) };
  if (single)
    check(
      parts.length === 1 && !s.limit && !s.shuffle && (!s.policy || s.policy === 'default'),
      'Этому источнику нужен отдельный запуск без фильтров',
    );
  if (s.transcode) {
    check(!s.native && data.source !== 'station', 'Перекодирование недоступно');
    data.transcode = true;
  }
  if (s.policy && s.policy !== 'default') data.content_filter = s.policy;
  if (s.limit !== '' && s.limit != null) {
    check(Number.isInteger(+s.limit) && +s.limit >= 1 && +s.limit <= 2000, 'Ограничение от 1 до 2000');
    data.limit = +s.limit;
  }
  if (s.shuffle) data.shuffle = true;
  return {
    id: s.id,
    alias: s.alias.trim(),
    triggers,
    ...(conditions.length ? { conditions } : {}),
    actions: [{ action: 'zvuk.play', data }],
    mode: 'single',
  };
}
function encode(value, depth = 0) {
  const indent = ' '.repeat(depth);
  if (typeof value === 'string') {
    check(
      !/\{[\{%#]|[\u0085\u2028\u2029]/.test(value),
      'В значениях запрещены шаблоны и специальные разделители',
    );
    return JSON.stringify(value);
  }
  if (typeof value === 'boolean' || Number.isFinite(value)) return String(value);
  check(value && typeof value === 'object' && depth < 32, 'Недопустимое значение');
  const block = (v) => v && typeof v === 'object' && Object.keys(v).length;
  if (Array.isArray(value))
    return value.length
      ? value
          .map(
            (v) => indent + '- ' + (block(v) ? encode(v, depth + 2).slice(depth + 2) : encode(v, depth + 2)),
          )
          .join('\n')
      : '[]';
  return (
    Object.entries(value)
      .map(([k, v]) => {
        check(keys.has(k), 'Постороннее поле в YAML');
        return indent + k + ':' + (block(v) ? '\n' : ' ') + encode(v, depth + 2);
      })
      .join('\n') || '{}'
  );
}
export function automationYaml(config, mode = 'list') {
  return encode(mode === 'action' ? config.actions[0] : mode === 'editor' ? config : [config]) + '\n';
}
