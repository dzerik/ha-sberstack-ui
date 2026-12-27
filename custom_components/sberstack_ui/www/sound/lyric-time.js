// The HA wire format uses seconds. Both renderers share a millisecond timeline.
const ms = (seconds) => (Number.isFinite(seconds) ? Math.round(seconds * 1000) : null);

function timedWords(row, text) {
  if (!Array.isArray(row.words) || !row.words.length) return [];
  const words = [];
  let cursor = 0;
  for (const part of row.words) {
    const start = ms(part?.start),
      end = ms(part?.end);
    const token = typeof part?.text === 'string' ? part.text.trim() : '';
    if (!token) continue;
    if (start === null || end === null || start < 0 || end <= start) return [];
    const at = text.indexOf(token, cursor);
    if (at < 0 || text.slice(cursor, at).trim()) return []; // Partial markup mustn't lose text.
    const syllable = { start, end, text: token };
    const previous = words.at(-1);
    if (previous && start < previous.start) return [];
    if (previous && at === cursor) {
      previous.syllables.push(syllable);
      previous.text += token;
      previous.end = end;
    } else words.push({ ...syllable, syllables: [syllable] });
    cursor = at + token.length;
  }
  return text.slice(cursor).trim() ? [] : words;
}

export function songModel(rows = [], seconds) {
  const duration = ms(seconds) || 0;
  const lines = [];
  const voices = new Set();
  for (const row of rows) {
    const text = typeof row?.text === 'string' ? row.text.trim() : '';
    const start = ms(row?.start);
    if (!text) {
      const prev = lines.at(-1);
      if (prev && prev.end == null && start > prev.start) prev.end = start;
      continue;
    }
    const words = timedWords(row, text);
    const voice = row.agent ?? row.speaker;
    if (voice != null) voices.add(voice);
    const end = ms(row.end);
    lines.push({ text, start, end: end > start ? end : words.at(-1)?.end, words, voice });
  }
  const timed = lines.length && lines.every((l) => l.start !== null && l.start >= 0);
  if (!timed) return { timing: 'none', lines, duration };
  lines.sort((a, b) => a.start - b.start);
  const [first] = voices;
  for (const [i, line] of lines.entries()) {
    if (voices.size === 2 && line.voice != null) line.align = line.voice === first ? 'start' : 'end';
    if (!(line.end > line.start))
      line.end = lines[i + 1]?.start ?? (duration > line.start ? duration : Infinity);
  }
  return { timing: lines.some((l) => l.words.length) ? 'word' : 'line', lines, duration };
}

export function positionMs(player, offset) {
  const a = player?.attributes ?? {};
  const timestamp = Date.parse(a.media_position_updated_at);
  const elapsed =
    player?.state === 'playing' && Number.isFinite(timestamp) ? Math.max(0, Date.now() - timestamp) : 0;
  const raw = Math.max(0, (ms(a.media_position) ?? 0) + elapsed);
  return Math.min(ms(a.media_duration) || Infinity, raw) + offset;
}

// The upcoming line keeps its slot when the vocalist comes in. A long rest
// replaces the finished line with the cue, never the one about to be sung.
export function cueAt(lines, time) {
  const index = lines.findLastIndex((l) => l.start <= time);
  const line = lines[index],
    next = lines[index + 1];
  const rest = !line || time >= line.end;
  const gap = (next?.start ?? Infinity) - (line?.end ?? 0);
  const until = (next?.start ?? Infinity) - time;
  const count = rest && gap >= 3000 && until <= 3000 ? Math.ceil(until / 1000) : 0;
  return { index, rest, count, instrumental: rest && gap >= 3000 && !count };
}
