/** Shared artwork, text and fallbacks. Commands belong to the enclosing control. */
const version = new URL(import.meta.url).search;
const { LitElement, html, css, define, icon, nothing, formatPosition } = await import('../ui.js' + version);
const paths = {
  track: 'M9 18V6l11-2v12M9 18a3 3 0 1 1-3-3h3m11 1a3 3 0 1 1-3-3h3',
  artist: 'M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0M4 21a8 7 0 0 1 16 0',
  release: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0M5 12a7 7 0 0 1 7-7',
  playlist: 'M3 5h12M3 10h10M3 15h6m9 2V9l4-1m-4 9a3 3 0 1 1-3-3h3',
  podcast: 'M9 6a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0ZM5 11a7 7 0 0 0 14 0m-7 7v4',
  book: 'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
};
const aliases = { album: 'release', chapter: 'book', abook: 'book', episode: 'podcast' };
const pool = new Map();
function publicCover(src) {
  const url = new URL(src);
  return (
    url.origin === 'https://cdn-image.zvuk.com' &&
    url.pathname === '/pic' &&
    !url.hash &&
    [...url.searchParams.keys()].every((k) => ['id', 'type', 'hash', 'size'].includes(k))
  );
}
function imageAddress(value) {
  if (typeof value !== 'string' || !value.startsWith('https://')) return '';
  try {
    const u = new URL(value);
    return u.username || u.password ? '' : u.href;
  } catch {
    return '';
  }
}

export class MusicItem extends LitElement {
  static properties = {
    item: { attribute: false },
    kind: { type: String },
    layout: { type: String, reflect: true },
    shape: { type: String },
    _failed: { state: true },
  };
  connectedCallback() {
    super.connectedCallback();
    this._failed = null;
    this.requestUpdate();
  }
  disconnectedCallback() {
    this._release();
    super.disconnectedCallback();
  }
  // Only detached, successfully loaded public artwork is reusable. Never move a live row's image.
  _release() {
    const image = this._image;
    if (!image) return;
    image.onerror = null;
    image.remove();
    this._image = null;
    if (
      image.complete &&
      image.naturalWidth &&
      image.naturalWidth * image.naturalHeight <= 512 * 512 &&
      publicCover(image.src)
    ) {
      pool.delete(image.src);
      pool.set(image.src, image);
      if (pool.size > 48) pool.delete(pool.keys().next().value);
    }
  }
  willUpdate() {
    if (this._failed && this._failed !== imageAddress(this.item?.cover_url)) this._failed = null;
  }
  updated() {
    const frame = this.renderRoot.querySelector('.image');
    if (!this.isConnected || !frame) {
      this._release();
      return;
    }
    const src = frame.dataset.src;
    if (this._image?.src !== src) {
      this._release();
      const image = (this._image = pool.get(src) || new Image());
      pool.delete(src);
      image.alt = '';
      image.loading = 'lazy';
      image.decoding = 'async';
      image.draggable = false;
      image.referrerPolicy = 'no-referrer';
      image.onerror = () => {
        this._failed = src;
      };
      if (image.src !== src) image.src = src;
      frame.replaceChildren(image);
    }
    this._image.className = frame.dataset.style;
  }
  render() {
    const item = this.item || {};
    const type = this.kind || item.kind || item.type || item.pt || 'track';
    const kind = aliases[type] || type;
    const title = String(item.title || item.name || item.id || item.track_id || '—');
    const description =
      item.subtitle ||
      item.artist ||
      (Array.isArray(item.artists)
        ? item.artists
            .map((a) => (typeof a === 'string' ? a : a?.title || a?.name))
            .filter(Boolean)
            .join(', ')
        : item.artists);
    const subtitle = type === 'chapter'
      ? [item.position > 0 && '№ ' + item.position, item.duration > 0 && formatPosition(item.duration), description]
          .filter(Boolean).join(' · ')
      : description;
    const artist = kind === 'artist' || this.shape === 'round';
    const shape = artist ? 'round' : 'square';
    const tile = this.layout === 'tile',
      hero = this.layout === 'hero';
    const style = (hero ? 'entity-art' : tile ? 'cover' : 'art') + ' ' + shape;
    const src = imageAddress(item.cover_url);
    const letter = artist && [...title.trim()][0]?.toUpperCase();
    return html`${
      src && this._failed !== src
        ? html`<span class="image" data-src=${src} data-style=${style}></span>`
        : html`<span class="${style} ph" aria-hidden="true"
            >${letter || icon('music', paths[kind] || paths.track)}</span
          >`
    }
    ${
      hero || this.layout === 'art'
        ? nothing
        : html`<span class="meta ${shape}" title=${[title, subtitle].filter(Boolean).join(' — ')}>
            <span class="title">${title}</span>${subtitle ? html`<small>${subtitle}</small>` : nothing}</span
          >`
    }`;
  }
  static styles = css`
    :host {
      display: flex;
      align-items: center;
      gap: 10px;
      min-width: 0;
      max-width: 100%;
      text-align: left;
      color: inherit;
      --edge: 40px;
    }
    :host([layout='compact']) {
      --edge: 28px;
      gap: 7px;
    }
    :host([layout='art']),
    :host([layout='hero']) {
      width: 100%;
      height: 100%;
      --edge: 100%;
    }
    :host([layout='tile']) {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: 8px;
      --edge: 100%;
      font-size: 13px;
    }
    .image,
    .ph {
      display: grid;
      place-items: center;
      width: var(--edge);
      aspect-ratio: 1;
      flex: none;
      overflow: hidden;
      border-radius: var(--ss-radius, 4px);
      color: var(--sb-ink-faint, var(--_secondary));
      background: var(--sb-elev-2, var(--_tint));
      font-weight: 600;
    }
    .image {
      position: relative;
    }
    img {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
    .ph svg {
      width: 52%;
      height: 52%;
      max-width: 44px;
      max-height: 44px;
    }
    .cover,
    .entity-art {
      font-size: 32px;
    }
    .meta {
      display: grid;
      min-width: 0;
      gap: 2px;
      line-height: 1.28;
      flex: auto;
    }
    .title,
    small {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    :host([wrap]) .title {
      white-space: normal;
      overflow-wrap: anywhere;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
    }
    .title {
      font-weight: 500;
    }
    small {
      font-size: 12px;
      font-weight: 400;
      color: var(--sb-ink-faint, var(--_secondary));
    }
    :host([layout='tile']) .round.meta {
      text-align: center;
    }
    :host([layout='tile']) .image {
      box-shadow: 0 4px 14px #0003;
    }
  `;
}
define('sberstack-music-item', MusicItem);
