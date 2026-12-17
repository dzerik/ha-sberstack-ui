/** Shared layout for the two administration sections. Providers own data and commands. */
const q = new URL(import.meta.url).search;
const { html, css, brand, icon, nothing } = await import('./ui.js' + q);
const { sectionName, tr } = await import('./card-config.js' + q);

export function sectionHeader({ hass, id, version, status, tone, hint, scope, refresh, refreshTitle, busy }) {
  const name = sectionName(hass, id);
  const label = tr(hass, 'Обновить', 'Refresh');
  return html`<div class="section-header">
    ${brand(id, 34)}
    <div class="section-info">
      <div class="section-name">${name} <span>${version ? 'v' + version : ''}</span></div>
      <div class="section-status" data-tone=${tone || 'unknown'} title=${hint || status || ''}>
        ${status || '…'}
      </div>
    </div>
    ${scope || nothing}
    <button
      class="section-refresh"
      type="button"
      aria-label=${label}
      title=${refreshTitle || label}
      ?disabled=${busy}
      @click=${refresh}
    >
      ${icon('refresh')}<span>${label}</span>
    </button>
  </div>`;
}

export function sectionTabs({ hass, id, items, current, select, content }) {
  return html`<sberstack-tabs
    section
    .label=${sectionName(hass, id)}
    .items=${items}
    .current=${current}
    @sberstack-tab=${(event) => {
      if (event.target === event.currentTarget && items.some((i) => i.id === event.detail.id))
        select(event.detail.id);
    }}
  >
    <div slot=${current}>${content}</div>
  </sberstack-tabs>`;
}

export const sectionStyles = css`
  :host {
    font-size: 14px;
    container-type: inline-size;
  }
  .section-header {
    display: flex;
    align-items: center;
    gap: 12px;
    min-width: 0;
    margin-bottom: 6px;
    min-height: 44px;
  }
  .section-info {
    min-width: 0;
    flex: 1;
  }
  .section-name,
  .section-status {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .section-name {
    font-size: 19px;
    line-height: 24px;
    font-weight: 600;
  }
  .section-name span {
    font-size: 13px;
    font-weight: 400;
    color: var(--_secondary);
    margin-inline-start: 5px;
  }
  .section-status {
    font-size: 12px;
    line-height: 18px;
    color: var(--_secondary);
  }
  .section-status::before {
    content: '';
    display: inline-block;
    width: 7px;
    height: 7px;
    margin: 0 6px 1px 0;
    background: currentColor;
    border-radius: 2px;
  }
  [data-tone='ok']::before {
    background: var(--success-color, #289855);
  }
  [data-tone='warn']::before {
    background: var(--warning-color, #eb9213);
  }
  [data-tone='error']::before {
    background: var(--error-color, #ce3e37);
  }
  .section-refresh {
    flex: none;
  }
  .section-refresh svg {
    width: 19px;
    height: 19px;
  }
  .section-alerts > * {
    margin-block-end: 10px;
  }
  @container (max-width:650px) {
    .section-header {
      gap: 8px;
      margin-bottom: 2px;
    }
    .section-name {
      font-size: 17px;
    }
    .section-refresh {
      width: 44px;
      padding: 0;
    }
    .section-refresh span {
      display: none;
    }
  }
  @container (max-width:460px) {
    .section-name span {
      display: none;
    }
    .section-header .brand-icon {
      width: 28px;
      height: 28px;
    }
    sberstack-house-home-switcher {
      max-width: 42%;
    }
  }
  @container (max-width:333px) {
    .section-header {
      gap: 5px;
    }
    .section-header .section-status {
      font-size: 11px;
      letter-spacing: -0.15px;
    }
  }
`;

export function deviceControls({
  metrics,
  search,
  query,
  onQuery,
  category,
  categories,
  all,
  onCategory,
  visible,
  total,
  actions,
  waiting,
}) {
  return html`
    <div class="metrics">
      ${metrics.map(
        ([label, count, tone, hint]) =>
          html`<div title=${hint || label}>
            <strong data-tone=${tone || ''}>${waiting ? '—' : count}</strong><span>${label}</span>
          </div>`,
      )}
    </div>
    <div class="list-actions">
      <div class="list-filters">
        <sberstack-search
          .label=${search}
          .value=${query}
          @sberstack-query=${(e) => onQuery(e.detail.value)}
        ></sberstack-search>
        <span class="result-count" aria-live="polite"
          >${waiting ? '—' : visible === total ? total : visible + ' / ' + total}</span
        >
        <select aria-label=${all} @change=${(e) => onCategory(e.target.value)}>
          <option value="" ?selected=${!category}>${all}</option>
          ${categories.map(([id, label]) => html`<option value=${id} ?selected=${category === id}>${label}</option>`)}
        </select>
      </div>
      ${actions}
    </div>
    <slot name="alerts"></slot>
  `;
}

export const deviceStyles = css`
  :host {
    display: block;
    container-type: inline-size;
    font-size: 14px;
  }
  .metrics,
  .list-filters {
    display: grid;
    align-items: center;
    gap: 8px;
    min-width: 0;
    margin-bottom: 10px;
  }
  .metrics {
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 4px 0;
    padding: 9px 0;
    background: var(--_surface);
    border: 1px solid var(--_line);
    border-radius: var(--ss-radius);
  }
  .metrics > div {
    display: flex;
    align-items: center;
    gap: 9px;
    padding-inline: clamp(10px, 1.4cqw, 20px);
    min-width: 0;
  }
  .metrics > div + div {
    border-inline-start: 1px solid var(--_line);
  }
  .metrics span {
    color: var(--_secondary);
    font-size: 13px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .metrics strong {
    font-variant-numeric: tabular-nums;
    font-size: 18px;
    line-height: 24px;
    font-weight: 600;
  }
  .metrics [data-tone='good'] {
    color: var(--_accent);
  }
  .metrics [data-tone='error'] {
    color: var(--error-color, #ce3e37);
  }
  .list-filters {
    grid-template-columns: minmax(0, 1fr) 8ch clamp(200px, 24%, 340px);
  }
  .result-count {
    text-align: center;
    white-space: nowrap;
    color: var(--_secondary);
    font-size: 13px;
    font-variant-numeric: tabular-nums;
  }
  .list-filters select {
    text-overflow: ellipsis;
  }
  .list-actions {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    align-items: start;
    gap: 10px;
    margin-bottom: 10px;
  }
  .list-actions .list-filters {
    margin: 0;
  }
  @container (width < 961px) {
    .list-actions {
      grid-template-rows: auto minmax(44px, auto);
    }
  }
  @container (min-width:961px) {
    .list-actions {
      grid-template-columns: minmax(0, 1fr) 518px;
    }
    .list-filters {
      grid-template-columns: minmax(0, 1fr) 7ch clamp(154px, 17cqw, 248px);
    }
  }
  @container (min-width:1340px) {
    .list-actions {
      grid-template-columns: minmax(0, 1fr) 798px;
    }
  }

  @container (max-width:768px) {
    .metrics {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 2px 0;
      padding-block: 6px;
    }
    .metrics > div {
      gap: 6px;
      padding-inline: 8px;
    }
    .metrics > div:nth-child(odd) {
      border: 0;
    }
    .metrics span {
      font-size: 12px;
    }
    .metrics strong {
      font-size: 15px;
      line-height: 20px;
    }
  }
  @container (max-width:530px) {
    .metrics,
    .list-actions {
      margin-bottom: 8px;
    }
    .list-actions {
      gap: 8px;
    }
    .list-filters {
      grid-template-columns: minmax(0, 1fr) 7ch;
    }
    .list-filters select {
      grid-column: 1/-1;
    }
  }
`;

export const actionStyles = css`
  .list-commands {
    display: flex;
    gap: 8px;
    align-items: center;
  }
  .list-commands button {
    font-size: 14px;
    white-space: nowrap;
    line-height: 1.2;
  }
  .list-commands svg {
    width: 18px;
    height: 18px;
  }
  @container devices (min-width:961px) {
    .list-commands {
      justify-content: flex-end;
    }
    .list-commands button {
      padding-inline: 10px;
    }
  }
  @container devices (max-width:540px) {
    .list-commands {
      display: grid;
      grid-template-columns: 1fr 1.1fr;
      gap: 6px;
    }
    .list-commands button {
      width: 100%;
      padding-inline: 4px;
      font-size: clamp(12px, 3.8cqw, 14px);
    }
  }
  @container devices (max-width:400px) {
    .list-commands > button svg,
    .list-commands > .dropdown > button svg {
      display: none;
    }
  }
`;

export function settingsActions({
  hass,
  save,
  reset,
  refresh,
  refreshLabel,
  busy,
  canSave,
  saveLabel,
  resetLabel,
}) {
  return html`<div class="settings-actions">
    <button class="primary" @click=${save} ?disabled=${busy || !canSave}>${saveLabel}</button>
    <button @click=${reset} ?disabled=${busy}>
      ${resetLabel || tr(hass, 'По умолчанию', 'Reset to defaults')}
    </button>
    <button
      class="read-settings"
      @click=${refresh}
      ?disabled=${busy}
      aria-label=${refreshLabel}
      title=${refreshLabel}
    >
      ${icon('refresh')} <span>${refreshLabel}</span>
    </button>
  </div>`;
}

export const settingsStyles = css`
  :host {
    container-type: inline-size;
  }
  .settings-actions,
  .actions {
    display: flex;
    gap: 8px;
    align-items: center;
    flex-wrap: wrap;
  }
  .settings-actions {
    margin-bottom: 12px;
  }
  .settings-actions .read-settings {
    margin-inline-start: auto;
    width: 228px;
  }
  .card {
    padding: 16px;
    background: var(--_surface);
    border: 1px solid var(--_line);
    border-radius: var(--ss-radius);
    margin-bottom: 12px;
  }
  .card h3 {
    margin: 0 0 8px;
    font-size: 16px;
    font-weight: 600;
  }
  .card .hint,
  .card .note {
    font-size: 13px;
    color: var(--_secondary);
    margin-bottom: 8px;
  }
  .card .field {
    display: flex;
    align-items: center;
    gap: 12px;
    justify-content: space-between;
    padding: 9px 0;
  }
  .card .field + .field {
    border-top: 1px solid var(--_line);
  }
  .field label {
    color: var(--_text);
    font-size: 14px;
    min-width: 0;
  }
  .field small {
    font-size: 12px;
    color: var(--_secondary);
    display: block;
    margin-top: 3px;
  }
  .field input[type='number'] {
    flex: none;
    width: 120px;
    padding: 6px 8px;
    font-size: 15px;
    text-align: right;
  }
  .field input[aria-invalid='true'] {
    border-color: var(--error-color, #ce3e37);
  }
  .actions {
    margin-top: 12px;
  }
  @container (max-width:670px) {
    .card {
      padding: 12px;
    }
    .settings-actions {
      display: grid;
      grid-template-columns: 1fr 1.4fr 44px;
      gap: 6px;
    }
    .settings-actions button {
      padding: 4px;
      font-size: 13px;
      line-height: 1.2;
    }
    .settings-actions .read-settings {
      width: 44px;
    }
    .read-settings span {
      display: none;
    }
    .field input[type='number'] {
      width: 96px;
      font-size: 16px;
    }
    .actions > * {
      flex: 1 1 auto;
    }
  }
`;
