/** Сохранённые ссылки на сущности, отсутствующие в Home Assistant. */
const query = new URL(import.meta.url).search;
const { html, css } = await import(`../ui.js${query}`);
const { t } = await import(`./localize.js${query}`);

export const exportIssueStyles = css`
  .export-review {
    border: 1px solid var(--_line);
    border-inline-start: 4px solid var(--warning-color, #d98200);
    border-radius: var(--ss-radius, 4px);
    background: color-mix(in srgb, var(--warning-color, #d98200) 7%, var(--_surface));
    padding-inline: 14px;
    color: var(--_text);
    font-size: 14px;
    line-height: 1.5;
    overflow-wrap: anywhere;
  }
  .paused-exports {
    background: var(--_surface);
    border-inline-start-color: var(--_secondary);
  }
  .issue-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .export-review summary {
    cursor: pointer;
    padding-block: 12px;
  }
  .export-review summary span {
    display: block;
    margin-top: 2px;
    color: var(--_secondary);
    font-size: 13px;
  }
  .export-review .issue-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 16px;
    padding-block: 12px;
    border-top: 1px solid var(--_line);
  }
  .export-review .issue-row > div:first-child {
    flex: 1 1 22em;
    min-width: 0;
  }
  .export-review code {
    font-size: 0.94em;
  }
  .export-review .issue-hint {
    color: var(--_secondary);
    font-size: 13px;
  }
`;

export function repairRequest(issue) {
  if (issue.kind !== 'missing_link') {
    return {
      type: 'sber_mqtt_bridge/remove_entities',
      entity_ids: [issue.entity_id],
      expected_issue: issue,
    };
  }
  const links = { ...issue.links };
  delete links[issue.role];
  return {
    type: 'sber_mqtt_bridge/set_entity_links',
    entity_id: issue.entity_id,
    links,
    expected_issue: issue,
  };
}

function roleLabel(hass, role) {
  const key = `link_role.${role}`;
  const label = t(hass, key);
  return label === key ? role : label;
}

export function publicationWarning(hass, count) {
  const warning = count === 1 ? t(hass, 'export.last') + ' ' : '';
  return warning + t(hass, 'export.pause_message');
}

function renderIssue(hass, issue, activeCount, busy, onRepair, onToggle) {
  const paused = issue.kind === 'paused';
  const link = issue.kind === 'missing_link';
  const room = issue.room && t(hass, 'export.room', { room: issue.room });
  const label = link ? 'export.unlink' : 'export.remove';
  const message = link
    ? t(hass, 'export.confirm_unlink', { owner: issue.entity_id, role: roleLabel(hass, issue.role) })
    : paused ? t(hass, 'export.remove_paused')
      : (issue.last ? t(hass, 'export.last') + ' ' : '') + t(hass, 'export.confirm_remove');
  const key = JSON.stringify([issue, activeCount]);
  return html`
    <div class="issue-row">
      <div>
        <strong>${issue.name || issue.entity_id}</strong> ${room || ''}
        ${issue.name ? html`<div><code>${issue.entity_id}</code></div>` : ''}
        ${!paused && !link ? html`<div>${t(hass, 'export.absent')}</div>` : ''}
        ${link ? html`
          <div>${t(hass, 'export.target')} · ${roleLabel(hass, issue.role)}</div>
          <code>${issue.linked_id}</code>
          <div class="issue-hint">${t(hass, 'export.replace')}</div>
        ` : Object.entries(issue.links).map(([role, id]) => html`
            <div>${issue.missing_roles?.includes(role) ? t(hass, 'export.target') + ' · ' : ''}
              ${roleLabel(hass, role)} · <code>${id}</code></div>
        `)}
        ${paused && issue.absent ? html`<div>${t(hass, 'export.resume_hint')}</div>` : ''}
      </div>
      <div class="issue-actions">
        ${Number.isInteger(activeCount) && !link ? html`
          <sberstack-confirm
            .hass=${hass}
            .label=${t(hass, paused ? 'export.resume' : 'export.pause')}
            .target=${issue.entity_id}
            .message=${paused ? t(hass, 'export.resume_message') : publicationWarning(hass, activeCount)}
            .requestKey=${key}
            .disabled=${busy || !!issue.absent}
            @sberstack-confirm=${() => onToggle(issue.entity_id, paused, issue)}
          ></sberstack-confirm>
        ` : ''}
        <sberstack-confirm
          .hass=${hass}
          .label=${t(hass, label)}
          .target=${link ? issue.linked_id : issue.entity_id}
          .message=${message}
          .requestKey=${key}
          .disabled=${busy}
          @sberstack-confirm=${() => onRepair(issue)}
        ></sberstack-confirm>
      </div>
    </div>
  `;
}

export function renderExportIssues(hass, status, busy, onRepair, onToggle, refresh) {
  const issues = status?.export_issues?.filter(
    (issue) => issue.kind === 'missing_entity' || issue.kind === 'missing_link',
  ) || [];
  const paused = status?.paused_entities || [];
  const blocked = issues.some((issue) => issue.kind === 'missing_entity');
  const row = (issue) => renderIssue(hass, issue, status.active_count, busy, onRepair, onToggle);
  const check = (hint) => html`
    <div class="issue-row">
      <div class="issue-hint">${t(hass, hint)}</div>
      <button type="button" @click=${refresh}>${t(hass, 'export.check')}</button>
    </div>
  `;
  return html`
    ${issues.length ? html`
      <details class="export-review export-issues">
        <summary>
          <strong>${t(hass, blocked ? 'export.blocked' : 'export.links')}</strong>
          <span>${t(hass, 'export.counts', {
            saved: status.active_count ?? status.configured_count, loaded: status.entities_count, count: issues.length,
          })}</span>
        </summary>
        ${check('export.help')}
        ${issues.map(row)}
      </details>
    ` : ''}
    ${paused.length ? html`
      <details class="export-review paused-exports">
        <summary><strong>${t(hass, 'export.paused_title', { count: paused.length })}</strong></summary>
        ${check('export.paused_help')}
        ${paused.map(row)}
      </details>
    ` : ''}
  `;
}
