/** Shared navigation and controls for the panel's separate Lit shadow roots. */
const { html, css, base, controls } = await import("../ui.js" + new URL(import.meta.url).search);

const paths = {
  scenarios: "M5 8v8m14-8v2a2 2 0 0 1-2 2H5M2 5a3 3 0 1 0 6 0 3 3 0 1 0-6 0M16 5a3 3 0 1 0 6 0 3 3 0 1 0-6 0M2 19a3 3 0 1 0 6 0 3 3 0 1 0-6 0",
  listeners: "M10 12a2 2 0 1 0 4 0 2 2 0 1 0-4 0M7.8 7.8a6 6 0 0 0 0 8.4m8.4 0a6 6 0 0 0 0-8.4M5 5a10 10 0 0 0 0 14m14 0a10 10 0 0 0 0-14",
  tts: "M3 9h4l5-4v14l-5-4H3zM16 9a5 5 0 0 1 0 6m3-9a9 9 0 0 1 0 12",
  ttc: "M5 4h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-9l-5 3v-3a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM8 8l3 3-3 3m5 0h3",
  voice: "M3 10v4m4-8v12m5-15v18m5-14v10m4-7v4",
  home: "M3 10l9-7 9 7v9a2 2 0 0 1-2 2h-5v-7h-4v7H5a2 2 0 0 1-2-2z",
  search: "M3 10a7 7 0 1 0 14 0 7 7 0 1 0-14 0M15 15l6 6",
  plus: "M12 5v14M5 12h14",
  refresh: "M20 5v5h-5M4 19v-5h5M4.6 9a8 8 0 0 1 15-1l.4 2M4 14l.4 2a8 8 0 0 0 15-1",
  edit: "M4 15L16 3a2 2 0 0 1 3 0l2 2a2 2 0 0 1 0 3L9 20l-6 1zM14 5l5 5",
  play: "M7 4v16l13-8z",
  trash: "M3 6h18M9 6V3h6v3m-10 0 1 13a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2l1-13m-9 5v5m4-5v5",
  copy: "M8 8h12v13H8zM4 16H3V3h12v1",
  down: "M6 9l6 6 6-6",
};

export function icon(name) {
  return html`<svg aria-hidden="true" focusable="false" width="19" height="19"
    viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"
    stroke-linecap="round" stroke-linejoin="round"><path d=${paths[name]}></path></svg>`;
}

export function tabList({label, tabs, active, select, content}) {
  const items = tabs.map(({id, label, count}) => ({id, path: paths[id === "intents" ? "scenarios" : id], label: count ? label + " (" + count + ")" : label}));
  return html`<sberstack-tabs .label=${label} .items=${items} .current=${active}
    @sberstack-tab=${event => {
      if (event.target === event.currentTarget) select(event.detail.id);
    }}>
    <div slot=${active}>${content}</div>
  </sberstack-tabs>`;
}

export function searchField(label, value, onInput, visible, total) {
  return html`<div class="sh-search">
    <sberstack-search .label=${label} .value=${value}
      @sberstack-query=${event => onInput(event.detail.value)}></sberstack-search>
    <span class="sh-count" aria-live="polite">${visible === total ? total : visible + " / " + total}</span>
  </div>`;
}

export const listStyles = css`
  :host { display: block; container-type: inline-size; }
  .toolbar { display: flex; align-items: center; gap: 12px; margin-bottom: 16px; }
  .sh-search { display: flex; align-items: center; flex: 1 1 150px; min-width: 0; gap: 8px; }
  sberstack-search { flex: 1; min-width: 0; }
  .sh-count { white-space: nowrap; }
  .sh-list, .empty {
    background: var(--sh-surface); border: 1px solid var(--sh-line); border-radius: var(--ss-radius, 4px);
  }
  .empty { color: var(--sh-muted); text-align: center; padding: 24px 12px; overflow-wrap: anywhere; }
  .empty pre { display: block; text-align: start; width: fit-content; max-width: 100%; margin: 12px auto 0; overflow-x: auto; }
  .item { display: flex; align-items: center; gap: 10px; padding: 14px 16px; }
  .item + .item { border-top: 1px solid var(--sh-line); }
  .item-body { flex: 1; min-width: 0; overflow-wrap: anywhere; }
  .item-title { font-weight: 600; font-size: 15px; }
  .item-detail { font-size: 14px; margin-top: 3px; }
  .item-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px;
    color: var(--sh-muted); font-size: 12px; margin-top: 5px; }
  .item-meta svg { height: 15px; width: 15px; margin-inline-end: 4px; }
  .status { font-size: 12px; color: var(--sh-muted); }
  .off { color: var(--error-color, #b3261e); }
  @container (max-width: 480px) {
    .item { padding: 12px; gap: 4px; }
    .sh-search { min-height: 44px; }
    .toolbar { gap: 8px; margin-bottom: 12px; }
  }
`;

export const monitorStyles = css`
  :host { display: block; }
  .section {
    background: var(--sh-surface); border: 1px solid var(--sh-line);
    border-radius: var(--ss-radius, 4px); padding: 16px;
  }
  .header, .toolbar, .btn-bar {
    display: flex; align-items: center; gap: 8px; flex-wrap: wrap; min-width: 0;
  }
  .header { justify-content: space-between; margin-bottom: 8px; }
  h2 { margin: 0; font-size: 16px; font-weight: 600; }
  select { max-width: 100%; }
  .hint { color: var(--sh-muted); font-size: 13px; margin-bottom: 10px; }
  .sh-action.danger { color: var(--error-color, #b3261e); }
  .sh-action.danger:enabled:hover {
    color: var(--error-color, #b3261e);
    background: color-mix(in srgb, currentColor 8%, transparent);
  }
  @media (max-width: 720px) { .section { padding: 12px; } }
`;

export const panelBase = [base, controls, css`
  :host {
    --sh-line: var(--_line);
    --sh-ink: var(--ss-text, var(--primary-text-color, #162d2c));
    --sh-muted: var(--_secondary);
    --sh-surface: var(--_surface);
    --sh-color: var(--_accent);
    --sh-accent: var(--_accent);
    --sh-hover: color-mix(in srgb, var(--sh-ink) 5%, transparent);
    --sh-tint: var(--_tint);
    --sh-radius: var(--ss-radius, 4px);
    font-size: 14px;
  }
  [hidden] { display: none !important; }
  textarea { color: inherit; font: inherit; }
  select, textarea, input { max-width: 100%; }
  .sh-field { min-height: 44px; background: var(--_surface); border-radius: var(--ss-radius, 4px);
    border: 1px solid var(--_line); padding: 8px 12px; }
  .sh-icon { background: transparent; padding: 0; width: 44px; color: var(--_secondary); }
  .sh-count { font-size: 12px; font-variant-numeric: tabular-nums; color: var(--sh-muted); }
`];
