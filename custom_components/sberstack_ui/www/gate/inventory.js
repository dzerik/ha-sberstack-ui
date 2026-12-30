/** Read-only snapshot of SberHome inventory, requested explicitly by the administrator. */
const q = new URL(import.meta.url).search;
const { html, nothing } = await import('../ui.js' + q);
const { tr } = await import('../card-config.js' + q);

const unavailable = {
  pending: ['SberHome обновляет инвентарь дома', 'Polling home inventory'],
  partial: ['SberHome получил неполный список', 'SberHome received a partial list'],
  failed: ['Последний опрос SberHome завершился ошибкой', 'The last SberHome poll failed'],
  stale: ['Список устарел. Дождитесь полного опроса SberHome', 'Inventory expired. Wait for a full SberHome poll'],
  controller: ['Контроллер не найден или неоднозначен', 'Missing or ambiguous controller'],
  bridge: ['Для сверки нужен один активный MQTT Bridge', 'One active MQTT Bridge is required'],
  not_loaded: ['SberHome не загружен', 'SberHome is not loaded'],
  unknown_command: ['Установите или обновите SberHome для сверки', 'Install or update SberHome to check the inventory'],
  invalid: ['Не удалось получить инвентарь дома', 'Could not retrieve the home inventory'],
};

export async function fetchInventory(hass) {
  let timer;
  const start = Date.now();
  try {
    const data = await Promise.race([
      hass.callWS({ type: 'sberhome/bridge_inventory' }),
      new Promise((_, reject) => { timer = setTimeout(reject, 8000); }),
    ]);
    if (data.reason) return { reason: Object.hasOwn(unavailable, data.reason) ? data.reason : 'invalid',
      checked_at: data.checked_at };
    if (!data.homes?.length || !data.found || !Array.isArray(data.missing) ||
        !Number.isFinite(data.checked_at) || !Number.isFinite(data.valid_for))
      return { reason: 'invalid' };
    return { ...data, expires: start + data.valid_for * 1000, missing: new Set(data.missing) };
  } catch (error) {
    return { reason: ['unknown_command', 'not_loaded'].includes(error?.code) ? error.code : 'invalid' };
  } finally {
    clearTimeout(timer);
  }
}

export function inventoryStatus(snapshot, home, id) {
  if (!snapshot) return '';
  if (snapshot.reason || snapshot.expires <= Date.now() || !home) return 'unavailable';
  const located = snapshot.found[id];
  if (located && snapshot.homes.some(h => h.id === located))
    return located === home ? 'present' : 'missing';
  return snapshot.missing.has(id) ? 'missing' : 'ambiguous';
}

export function rowReport(hass, device, status) {
  const t = (ru, en) => tr(hass, ru, en);
  const mqtt = device.acknowledged === true ? t('MQTT подтверждено', 'MQTT acknowledged') :
    device.cloud_known ? t('MQTT подтверждалось ранее', 'MQTT acknowledged previously') :
    device.acknowledged === false ? t('Нет подтверждения MQTT', 'MQTT unconfirmed') :
    t('Нет данных MQTT', 'MQTT status unavailable');
  const label = {
    present: t('Есть в инвентаре', 'In inventory'),
    missing: t('Нет в инвентаре', 'Absent from inventory'),
    ambiguous: t('Не удалось проверить, связь неоднозначна', 'Could not verify, ambiguous match'),
    unavailable: t('Не удалось проверить', 'Could not verify'),
  }[status];
  return html`<div class="export-source">${mqtt}</div>
    ${label ? html`<div class="export-source" data-inventory=${status}>${label}</div>` : nothing}`;
}

export function inventoryControls({hass, data, home, busy, onlyMissing, onCheck, onHome, onFilter}) {
  if (!hass?.user?.is_admin || (!busy && !data)) return nothing;
  const t = (ru, en) => tr(hass, ru, en);
  const reason = data?.reason;
  const checked = data?.checked_at ? new Date(data.checked_at * 1000).toLocaleString(hass.language) : '';
  return html`<div class="inventory">
    <button class="btn-sm" ?disabled=${busy} @click=${onCheck}>
      ${busy ? t('Сверяем…', 'Checking…') : t('Сверить с домом', 'Check home inventory')}
    </button>
    ${data?.homes ? html`<label>${t('Дом для сверки', 'Home to check')}
      <select aria-label=${t('Дом для сверки', 'Home to check')} @change=${e => onHome(e.target.value)}>
        ${data.homes.map(h => html`<option value=${h.id} .selected=${h.id === home}>${h.name}</option>`)}
      </select>
    </label>` : nothing}
    ${checked ? html`<small>${t('Инвентарь дома на', 'Home inventory as of')} ${checked}</small>` : nothing}
    ${reason ? html`<span role="status">${tr(hass, ...(unavailable[reason] ?? unavailable.invalid))}</span>` :
      data ? html`<label><input type="checkbox" .checked=${onlyMissing}
        @change=${e => onFilter(e.target.checked)} />
        ${t('Подтверждены MQTT, отсутствуют в доме', 'MQTT acknowledged but absent from home')}
      </label>` : nothing}
  </div>`;
}
