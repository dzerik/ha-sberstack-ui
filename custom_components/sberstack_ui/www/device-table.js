/** A single column order and mobile card layout, independent of the provider's row model. */
const { html, css, nothing } = await import('./ui.js' + new URL(import.meta.url).search);

export function deviceTable({ lead, columns, sort, ascending, onSort, sortLabel, rows }) {
  const button = ([key, label]) =>
    html`<button type="button" title=${sortLabel(label)} @click=${() => onSort(key)}>
      ${label}<span aria-hidden="true">${key === sort ? (ascending ? '▲' : '▼') : ''}</span>
    </button>`;
  return html`<div class="table-wrapper">
    <table>
      <thead>
        <tr>
          <th class="lead" scope="col">${lead ?? nothing}</th>
          ${columns.map(([id, label, key]) => {
        const fields = Array.isArray(label) ? label : [[key, label]];
        const active = fields.some(([id]) => id && id === sort);
        return html`<th
          class=${id}
          scope="col"
          aria-sort=${active ? (ascending ? 'ascending' : 'descending') : nothing}
        >
          ${fields.map((field) => (field[0] ? button(field) : field[1]))}
        </th>`;
      })}
        </tr>
      </thead>
      <tbody>
        ${rows}
      </tbody>
    </table>
  </div>`;
}

export function deviceRow({
  hass,
  lead,
  name,
  identifier,
  extra,
  category,
  room,
  details,
  state,
  status,
  actions,
}) {
  return html` <td class="cell-lead">${lead}</td>
    <td class="cell-name">
      ${name}
      <div class="identifier">
        <code>${identifier}</code>
        <sberstack-copy-button
          compact
          .hass=${hass}
          .value=${identifier}
          .label=${(hass?.language?.startsWith('ru') ? 'Копировать ID ' : 'Copy ID ') + identifier}
        ></sberstack-copy-button>
      </div>
      ${extra ?? nothing}
    </td>
    <td class="cell-cat" data-label=${category[0]}><span class="tag">${category[1]}</span></td>
    <td class="cell-room" data-label=${room[0]}>${room[1] || '—'}</td>
    <td class="cell-details" data-label=${details[0]}>${details[1]}</td>
    <td class="cell-state" data-label=${state[0]}>${state[1] ?? '—'}</td>
    <td class="cell-status">${status}</td>
    <td class="cell-actions">${actions}</td>`;
}

export const tableStyles = css`
  :host {
    container-name: devices;
  }
  .table-wrapper {
    overflow-x: auto;
    border: 1px solid var(--_line);
    border-radius: var(--ss-radius);
    background: var(--_surface);
  }
  table {
    width: 100%;
    table-layout: fixed;
    border-collapse: collapse;
    font-size: 13px;
  }
  th {
    text-align: start;
    font-weight: 550;
    font-size: 13px;
    height: 54px;
    padding: 2px 8px;
    line-height: 1.3;
    color: var(--_secondary);
    background: var(--ss-neutral, color-mix(in srgb, var(--_text) 4%, var(--_surface)));
    border-bottom: 1px solid var(--_line);
  }
  th button {
    min-height: 24px;
    padding: 0;
    gap: 4px;
    display: flex;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    text-align: start;
    justify-content: start;
    max-width: 100%;
  }
  th button:hover:enabled {
    color: var(--_accent);
    box-shadow: none;
    text-decoration: underline;
  }
  th button span {
    font-size: 10px;
  }
  th.identity button:first-child {
    color: var(--_text);
  }
  th.identity button + button {
    font-size: 12px;
    font-weight: 400;
  }
  .lead {
    width: 48px;
    text-align: center;
    padding: 0;
  }
  .lead input {
    vertical-align: middle;
  }
  .identity {
    width: 21%;
  }
  .category {
    width: 12%;
  }
  .room {
    width: 11%;
  }
  .online {
    width: 10%;
  }
  .commands {
    width: clamp(212px, 18cqw, 270px);
  }
  @container devices (max-width:960px) {
    .table-wrapper {
      overflow: visible;
      background: none;
      border: 0;
    }
    table,
    tbody {
      display: block;
    }
    thead {
      display: none;
    }
  }
`;

export const rowStyles = css`
  td {
    padding: 4px 8px;
    vertical-align: middle;
    text-align: start;
    height: 48px;
    font-size: 13px;
    overflow-wrap: anywhere;
    border-bottom: 1px solid var(--_line);
  }
  .cell-lead {
    padding: 4px;
    text-align: center;
  }
  .cell-lead > * {
    margin: auto;
    vertical-align: middle;
  }
  .cell-name {
    line-height: 1.35;
    padding-block: 2px;
  }
  .identifier {
    display: flex;
    align-items: center;
    gap: 4px;
    margin-block: -2px;
  }
  .identifier sberstack-copy-button {
    flex: none;
  }
  .cell-name code {
    min-width: 0;
    display: block;
    color: var(--_secondary);
    font:
      400 12px/1.35 ui-monospace,
      monospace;
    white-space: normal;
    overflow-wrap: anywhere;
    user-select: text;
  }
  .name-link {
    font-size: 14px;
    font-weight: 600;
    cursor: pointer;
    color: var(--_accent);
    text-decoration: none;
    padding: 0;
    background: none;
    min-height: 0;
    border: 0;
    display: inline;
    text-align: start;
    overflow-wrap: anywhere;
  }
  .name-link:hover,
  .name-link:hover:enabled {
    text-decoration: underline;
    box-shadow: none;
  }
  .tag,
  .feature-tag,
  .badge {
    display: inline-block;
    font-size: 12px;
    padding: 2px 6px;
    border-radius: var(--ss-radius-sm);
    max-width: 100%;
    background: var(--ss-neutral, color-mix(in srgb, var(--_text) 6%, var(--_surface)));
    color: var(--_secondary);
  }
  .badge {
    font-weight: 550;
  }
  .badge.good {
    background: var(--_tint);
    color: var(--_accent);
  }
  .badge.off {
    color: var(--error-color, #c43b35);
    background: color-mix(in srgb, currentColor 10%, var(--_surface));
  }
  .cell-actions {
    padding-block: 0;
  }
  tr:hover td,
  :host(sberstack-gate-entity-row:hover) td {
    background: color-mix(in srgb, var(--_text) 3%, var(--_surface));
  }
  @container devices (max-width:960px) {
    tbody tr,
    :host(sberstack-gate-entity-row) {
      display: grid;
      grid-template-columns: 40px minmax(0, 1fr) auto;
      grid-template-areas: 'lead name name' 'meta meta meta' 'room room room' 'details details details' 'state state state' 'actions actions actions';
      gap: 6px 10px;
      align-items: center;
      padding: 12px;
      margin-bottom: 8px;
      border: 1px solid var(--_line);
      border-radius: var(--ss-radius);
      background: var(--_surface);
    }
    td {
      display: block;
      padding: 0;
      min-width: 0;
      height: auto;
      border: 0;
      font-size: 13px;
    }
    .cell-lead {
      grid-area: lead;
      padding: 0;
    }
    .cell-name {
      grid-area: name;
    }
    .cell-cat {
      grid-row: 2;
      grid-column: 1/3;
    }
    .cell-status {
      grid-row: 2;
      grid-column: 3;
      text-align: end;
    }
    .cell-room {
      grid-area: room;
    }
    .cell-details {
      grid-area: details;
    }
    .cell-state {
      grid-area: state;
    }
    td[data-label] {
      display: flex;
      gap: 6px;
      align-items: baseline;
      overflow-wrap: anywhere;
    }
    td[data-label]::before {
      content: attr(data-label);
      font-size: 12px;
      color: var(--_secondary);
      flex: none;
    }
    .cell-actions {
      grid-area: actions;
      border-top: 1px solid var(--_line);
      padding-top: 8px;
    }
    .cell-actions > button {
      width: 100%;
    }
  }
`;
