/** Extra recommendation controls share the library's per-output request guard. */
const version = new URL(import.meta.url).search;
const { html, css, nothing } = await import('../ui.js' + version);
export const genres = {
  rock: 'Рок',
  metal: 'Метал',
  indie: 'Инди',
  electronic: 'Электроника',
  pop: 'Поп',
  hip_hop: 'Хип-хоп',
  jazz: 'Джаз',
  classical: 'Классика',
  latin: 'Латино',
  easy_listening_ambient: 'Эмбиент',
};

export const recommendationStyles = css`
  .settings,
  .suggest {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(150px, 100%), 1fr));
    gap: 10px;
  }
  .settings input[type='range'],
  .genres input {
    accent-color: var(--_accent);
  }
  .settings label,
  .suggest input {
    min-width: 0;
  }
  .genres {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 12px;
  }
  .genres label.check {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    white-space: nowrap;
    min-height: 32px;
  }
  .genres input[type='checkbox'] {
    flex: none;
    width: 17px;
    margin: 0;
  }
  .suggest input {
    grid-column: 1/-1;
  }
`;

function waveOptions(host) {
  const read = (id) => host.renderRoot.getElementById(id).value;
  const language = read('language'),
    vocal = read('vocal'),
    popular = read('popularity');
  return {
    mood: Number(read('mood')),
    energy: Number(read('energy')),
    ...(language ? { language } : {}),
    ...(vocal ? { vocal: Number(vocal) } : {}),
    ...(popular ? { popular: Number(popular) } : {}),
    genres: [...host.renderRoot.querySelectorAll('.genres input:checked')].map((e) => e.value),
  };
}

export function personal(host, options, automation) {
  return html`<h3>Личные рекомендации</h3>
    <small>Поток учитывает настроение, энергию, популярность и прослушанные или пропущенные треки.</small>
    <div class="settings">
      <label
        >Язык треков<select id="language">
          <option value="">Любой</option>
          <option value="russian" ?selected=${options.language === 'russian'}>Русский</option>
          <option value="foreign" ?selected=${options.language === 'foreign'}>Иностранный</option>
        </select></label
      >
      <label
        >Вокал<select id="vocal">
          <option value="">Любой</option>
          <option value="1" ?selected=${options.vocal === 1}>С вокалом</option>
          <option value="0" ?selected=${options.vocal === 0}>Без вокала</option>
        </select></label
      >
    </div>
    <div class="genres">
      ${Object.entries(genres).map(([id, label]) => html`<label class="check"><input type="checkbox" value=${id} .checked=${!!options.genres?.includes(id)} />${label}</label>`)}
    </div>
    <div class="row">
      <button
        class="primary"
        ?disabled=${host.busy}
        @click=${() => host.action('personal', { options: waveOptions(host) })}
      >
        Мой поток
      </button>
      ${automation?.(host, () => waveOptions(host)) ?? nothing}
      ${host.queue?.personal ? html`<button ?disabled=${host.busy} @click=${() => host.action('configure', { options: waveOptions(host) })}>Применить со следующего трека</button>` : nothing}
    </div>`;
}

export function suggestions(host) {
  const mix = host.mix;
  const load = (kind, fields = {}, more = false) =>
    host.run(async (wait) => {
      const profile = await wait(host.ws('zvuk/account', { action: 'status' }));
      if (!profile.connected) throw { code: 'not_connected' };
      if ((more || fields.island || fields.remake) && mix?.revision !== profile.revision)
        throw { code: 'account_changed' };
      const result = await wait(host.ws('zvuk/mix', { action: kind, revision: profile.revision, ...fields }));
      const title =
        result.title ||
        (fields.island ? mix?.islands?.find((i) => i.id === fields.island)?.title || mix?.title : null) ||
        (more ? mix?.title : null) ||
        (kind === 'atlas' ? 'Атлас вкуса' : 'ГигаМикс');
      host.mix = {
        ...result,
        kind,
        title,
        island: fields.island,
        revision: profile.revision,
        prompt: fields.prompt || (more ? mix?.prompt : null),
        wave: fields.wave,
      };
      const items = more ? [...(host.data?.tracks || []), ...(result.tracks || [])] : result.tracks;
      host.data = items ? { tracks: items.slice(0, 2000) } : null;
    });
  return html`<h3>ГигаМикс и Атлас вкуса</h3>
    <small>Экспериментальные подборки Zvuk. Доступность зависит от профиля.</small>
    <form
      class="suggest"
      @submit=${(e) => {
        e.preventDefault();
        const prompt = e.currentTarget.elements.prompt.value.trim();
        if (prompt) load('gigamix', { prompt, confirm: true, remake: prompt === mix?.prompt });
      }}
    >
      <input
        name="prompt"
        aria-label="Описание для ГигаМикса"
        placeholder="Например, рок для ночной дороги"
        required
        maxlength="500"
      />
      <button ?disabled=${host.busy}>
        ${mix?.kind === 'gigamix' ? 'Собрать заново' : 'Создать подборку'}
      </button>
      <button type="button" ?disabled=${host.busy} @click=${() => load('atlas')}>Атлас вкуса</button>
    </form>
    ${
      mix
        ? html`<h3>${mix.title}</h3>
            ${mix.islands?.map(
              (item) =>
                html`<div class="row">
                  <button
                    class="item"
                    ?disabled=${host.busy}
                    @click=${() => load('atlas', { island: item.id })}
                  >
                    <sberstack-music-item .item=${item}></sberstack-music-item>
                  </button>
                </div>`,
            )}
            ${mix.island && !mix.wave ? html`<button ?disabled=${host.busy} @click=${() => load('atlas', { island: mix.island, wave: true, confirm: true })}>Подобрать треки по острову</button>` : nothing}
            ${host.data?.tracks?.map((t) => host.row(t, 'track'))}
            ${!host.data?.tracks?.length && !mix.islands?.length ? html`<small>Пока нет музыки для этой подборки.</small>` : nothing}
            ${mix.cursor && host.data?.tracks?.length < 2000 ? html`<button ?disabled=${host.busy} @click=${() => load(mix.kind, { cursor: mix.cursor, ...(mix.island ? { wave: true, island: mix.island } : {}) }, true)}>Ещё треки</button>` : nothing}`
        : nothing
    }`;
}
