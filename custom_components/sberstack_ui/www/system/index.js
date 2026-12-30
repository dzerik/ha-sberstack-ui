// Read-only administrator report. Never send raw states or manifest fields to the clipboard.
const q = new URL(import.meta.url).search;
const { LitElement, html, css, base, controls, define, nothing } = await import('../ui.js' + q);
const { tr } = await import('../card-config.js' + q);
await import('../kit.js' + q);

const integrations = {
  sberstack_ui: 'SberStack UI',
  sberhome: 'SberHome',
  sboom_ha: 'SBoom',
  sber_mqtt_bridge: 'Sber MQTT Bridge',
  zvuk: 'Zvuk',
};

function version(value) {
  return typeof value === 'string' && /^\d[0-9A-Za-z.+_-]{0,48}$/.test(value) ? value : null;
}

async function readVersion(hass, domain) {
  let timer;
  try {
    const data = await Promise.race([
      hass.callWS({ type: 'manifest/get', integration: domain }),
      new Promise((_, reject) => { timer = setTimeout(reject, 6000); }),
    ]);
    return (data?.domain === domain && version(data.version)) || 'unknown';
  } catch (error) {
    return error?.code === 'not_found' ? 'missing' : 'unknown';
  } finally {
    clearTimeout(timer);
  }
}

// Only protocol constants may leave the panel, never the device-supplied reason.
const blockCodes = new Set([
  'stereo_pair_incomplete', 'stereo_pair_conflict', 'stereo_pair_unresolved', 'stereo_route_unknown',
  ...['member', 'partner'].flatMap(role => ['offline', 'unknown', 'busy', 'stale']
    .map(state => `stereo_${role}_${state}`)),
]);

function speakers(hass) {
  const local = Object.entries(hass.states ?? {}).filter(
    ([id]) => id.startsWith('media_player.') && hass.entities?.[id]?.platform === 'sboom_ha',
  );
  const pairs = local.filter(([, player]) => player.attributes.pair_id);
  return local.filter(([, player]) => !player.attributes.pair_id).map(([id, player], i) => {
    const a = player.attributes;
    const channel = ['left', 'right'].includes(a.stereo_pair_channel) ? a.stereo_pair_channel : '-';
    const status = ['confirmed', 'incomplete', 'unresolved', 'conflict', 'unpaired']
      .includes(a.stereo_pair_status) ? a.stereo_pair_status : 'unknown';
    const match = pairs.filter(([, pair]) => Array.isArray(pair.attributes.stereo_members) &&
      pair.attributes.stereo_members.includes(id));
    const common = match.length === 1 ? match[0][1] : null;
    const playerState = !common ? 'missing' :
      ['unknown', 'unavailable'].includes(common.state) ? 'offline' :
      common.attributes.stereo_playback_blocked ? 'blocked' : 'available';
    const code = common?.attributes.stereo_playback_block_code;
    return {
      index: i + 1, channel, status, playerState,
      blockCode: playerState === 'blocked' && blockCodes.has(code) ? code : null,
      peer: Boolean(a.stereo_pair_device),
      name: a.friendly_name || id,
      online: !['unknown', 'unavailable'].includes(player.state),
    };
  });
}

function advice(hass, row) {
  const t = (ru, en) => tr(hass, ru, en);
  if (!row.online) return t('Нет связи с колонкой. Проверьте подключение SBoom.', 'Speaker offline. Check the SBoom connection.');
  switch (row.status) {
    case 'confirmed':
      if (row.playerState === 'blocked') {
        const code = row.blockCode || '';
        const hint = code.endsWith('_busy') ? t('Приостановите музыку на обеих колонках.', 'Pause both speakers.') :
          code.endsWith('_offline') ? t('Проверьте подключение обеих колонок.', 'Check both connections.') :
          code.startsWith('stereo_pair_') ? t('Проверьте состав пары в Салюте.', 'Check the pair in Salute.') :
          t('Дождитесь обновления состояния обеих колонок.', 'Wait for both speakers to update.');
        return t('Запуск заблокирован. ', 'Playback blocked. ') + hint;
      }
      if (row.playerState === 'available') return t('Общий плеер доступен', 'Pair player available');
      if (row.playerState === 'offline') return t('Общий плеер недоступен. Проверьте обе колонки.', 'Pair player offline. Check both speakers.');
      return t('Пара подтверждена. Проверьте, включена ли сущность «Стереопара SberBoom» в HA.', 'Pair confirmed. Check whether the SberBoom pair entity is enabled in HA.');
    case 'incomplete':
      return row.peer
        ? t('Вторая колонка не подтвердила связь. Проверьте её в SBoom.', 'The other speaker has not confirmed the link. Check it in SBoom.')
        : t('Эта колонка не передала идентификатор партнёра. Проверьте пару в Салюте.', 'This speaker did not report its partner. Check the pair in Salute.');
    case 'conflict': return t('Данные колонок расходятся. Проверьте состав пары в Салюте.', 'The speakers disagree. Check the pair in Salute.');
    case 'unresolved': return t('Партнёр не найден. Проверьте, что обе колонки добавлены в SBoom.', 'Partner not found. Check both speakers are added to SBoom.');
    case 'unpaired': return t('Без стереопары', 'Not paired');
    default: return t('Нет данных о паре', 'No pair data');
  }
}

define(
  'sberstack-system',
  class extends LitElement {
    static properties = { hass: { attribute: false }, versions: { state: true } };
    static styles = [base, controls, css`
      :host { display: block; min-width: 0; }
      section { margin-block: 12px; padding: 14px; background: var(--_surface);
        border: 1px solid var(--_line); border-radius: var(--ss-radius); }
      header, .row { display: flex; align-items: center; flex-wrap: wrap; gap: 6px 12px;
        justify-content: space-between; overflow-wrap: anywhere; }
      h3, p { margin: 0; }
      h3 { font-size: 16px; }
      p, small { color: var(--_secondary); line-height: 1.5; }
      .row { padding: 10px 0; border-top: 1px solid var(--_line); }
      .tools { display: flex; align-items: center; gap: 6px; }
      article { margin-top: 12px; border-left: 3px solid var(--_line); padding-left: 10px;
        overflow-wrap: anywhere; }
      article.warn { border-color: var(--warning-color, #e99c28); }
      a { display: inline-block; margin-top: 12px; color: var(--_accent); text-decoration: underline; }
      .value { font-variant-numeric: tabular-nums; }
    `];
    disconnectedCallback() {
      super.disconnectedCallback();
      this.pending = null;
      this.versions = null;
    }
    willUpdate() {
      const h = this.hass;
      if (!h?.user?.is_admin) {
        this.pending = null;
        this.versions = null;
        return;
      }
      if (!this.pending || this.pending.user !== h.user.id || this.pending.connection !== h.connection)
        this.refresh();
    }
    async refresh() {
      const h = this.hass;
      if (!h?.user?.is_admin) return;
      const request = (this.pending = { user: h.user.id, connection: h.connection });
      this.versions = null;
      const ui = version(h.panels?.sberstack?.config?.version);
      const results = await Promise.all(Object.keys(integrations).map(async (domain) =>
        [domain, domain === 'sberstack_ui' && ui ? ui : await readVersion(h, domain)]
      ));
      if (this.isConnected && this.pending === request && this.hass.user.is_admin)
        this.versions = Object.fromEntries(results);
    }
    render() {
      const h = this.hass;
      if (!h?.user?.is_admin) return nothing;
      const t = (ru, en) => tr(h, ru, en);
      const display = (v) => v === 'missing' ? t('Не установлена', 'Not installed') :
        v === 'unknown' ? t('Не удалось прочитать', 'Could not read') : v || '…';
      const versions = [
        ['Home Assistant', version(h.config?.version) || 'unknown'],
        ...Object.entries(integrations).map(([id, name]) => [name, this.versions?.[id]]),
      ];
      const rows = speakers(h);
      const report = [
        ...versions.map(([name, v]) => name + ' ' + v),
        ...rows.map((r) => `SBoom #${r.index} ${r.channel} ${r.online ? 'online' : 'offline'} ${r.status} peer=${r.peer}` +
          (r.status === 'confirmed' ? ' player=' + r.playerState : '') +
          (r.status === 'confirmed' && r.blockCode ? ' code=' + r.blockCode : '')),
      ].join('\n');
      return html`
        <section>
          <header>
            <h3>${t('Версии компонентов', 'Component versions')}</h3>
            <div class="tools">
              <button ?disabled=${!this.versions} @click=${this.refresh}>${t('Обновить', 'Refresh')}</button>
              <sberstack-copy-button .hass=${h} .disabled=${!this.versions} .value=${report}
                .label=${t('Скопировать отчёт', 'Copy report')}></sberstack-copy-button>
            </div>
          </header>
          ${versions.map(([name, v]) => html`<div class="row"><span>${name}</span><b class="value">${display(v)}</b></div>`)}
          <small>${t('В отчёте только версии и состояние колонок. Имена и идентификаторы не копируются.',
            'The report contains versions and speaker status only. Names and IDs are excluded.')}</small>
        </section>
        ${rows.length ? html`<section>
          <h3>${t('Стереопары SBoom', 'SBoom stereo pairs')}</h3>
          ${rows.map((r) => html`<article class=${r.online && (r.status === 'unpaired' ||
            (r.status === 'confirmed' && r.playerState === 'available')) ? '' : 'warn'}>
            <b>#${r.index} · ${r.name}</b>
            <small>${r.channel === 'left' ? t('Левый канал', 'Left') : r.channel === 'right' ? t('Правый канал', 'Right') : ''}</small>
            <p>${advice(h, r)}</p>
          </article>`)}
          ${rows.some((r) => r.status === 'confirmed' && r.playerState === 'missing')
            ? html`<a href="/config/entities?integration=sboom_ha">${t('Открыть сущности', 'Open entities')}</a>` : nothing}
        </section>` : nothing}
      `;
    }
  },
);
