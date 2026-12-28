const { css } = await import('../ui.js' + new URL(import.meta.url).search);
export const style = css`
  dialog {
    padding: 0;
    border: 1px solid var(--_line);
    background: var(--_surface);
    color: var(--_text);
    border-radius: 4px;
    box-shadow: 0 12px 64px #0005;
    width: min(1240px, 96vw);
    max-width: 100%;
    height: min(900px, 94dvh);
    max-height: 100%;
    overflow: auto;
    overscroll-behavior: contain;
  }
  dialog::backdrop {
    background: #060a12ad;
  }
  header,
  footer,
  .row,
  .toolbar,
  .labels {
    display: flex;
    align-items: center;
    gap: 10px;
    flex-wrap: wrap;
  }
  header {
    padding: 12px 20px;
    position: sticky;
    top: 0;
    background: var(--_surface);
    border-bottom: 1px solid var(--_line);
    z-index: 3;
  }
  header h2 {
    flex: 1;
    font-size: 19px;
    margin: 0;
  }
  header button,
  .bare {
    background: none;
    padding: 6px;
    min-width: 40px;
  }
  main {
    display: grid;
    grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr);
    height: calc(100% - 69px);
  }
  form,
  aside {
    padding: 18px 22px;
    display: flex;
    flex-direction: column;
    gap: 16px;
    min-width: 0;
    min-height: 0;
    overflow: auto;
    scrollbar-width: thin;
  }
  aside {
    border-left: 1px solid var(--_line);
    background: color-mix(in srgb, var(--_text) 3%, var(--_surface));
  }
  .row > label,
  .row > input,
  .row > select {
    flex: 1 1 152px;
  }
  .row > * {
    min-width: 0;
  }
  .row select {
    min-width: 0;
  }
  select,
  input {
    font: inherit;
  }
  option {
    background: var(--_surface);
    color: var(--_text);
  }
  select[multiple] {
    height: 125px;
  }
  h3 {
    font-size: 15px;
    margin: 0;
    display: flex;
    align-items: center;
    gap: 9px;
  }
  h3 svg,
  header svg {
    color: var(--_accent);
  }
  section {
    border-top: 1px solid var(--_line);
    padding-top: 15px;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
  }
  small,
  .hint {
    display: block;
    color: var(--_secondary);
    font-size: 13px;
    line-height: 1.55;
  }
  strong {
    font-weight: 600;
  }
  pre {
    margin: 0;
    flex: 1;
    min-height: 200px;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    overflow: auto;
    tab-size: 2;
    font:
      13px/1.65 ui-monospace,
      monospace;
    user-select: text;
    scrollbar-width: thin;
  }
  .toolbar > strong,
  .toolbar > label {
    flex: 1;
  }
  .toolbar select {
    font-size: 14px;
    max-width: 100%;
  }
  button svg,
  h3 svg {
    height: 20px;
    width: 20px;
  }
  footer {
    justify-content: space-between;
  }
  .toolbar {
    flex-wrap: nowrap;
  }
  .labels label {
    font-size: 14px;
    min-height: 32px;
  }
  .labels {
    gap: 4px 16px;
  }
  input[type='range'] {
    width: 100%;
    accent-color: var(--_accent);
    height: 28px;
  }
  .output {
    font-size: 12px;
    font-family: ui-monospace, monospace;
    color: var(--_secondary);
    margin-top: -10px;
  }
  .results {
    max-height: 220px;
    overflow: auto;
    border-block: 1px solid var(--_line);
    scrollbar-width: thin;
  }
  .result {
    display: flex;
    gap: 8px;
    align-items: center;
    width: 100%;
    padding: 6px 4px;
    min-height: 44px;
    background: transparent;
    text-align: left;
    justify-content: flex-start;
  }
  .result + .result {
    border-top: 1px solid var(--_line);
  }
  sberstack-music-item {
    flex: 1;
    min-width: 0;
  }
  .part {
    display: flex;
    gap: 6px;
    align-items: center;
    background: var(--_tint);
    padding-inline: 10px;
    border-radius: 4px;
  }
  .part span {
    flex: 1;
  }
  .part button {
    background: transparent;
    padding: 4px;
    min-width: 32px;
  }
  .alert {
    padding: 10px 12px;
    border-left: 3px solid var(--warning-color, #db963a);
    background: color-mix(in srgb, var(--warning-color, #db963a) 8%, transparent);
    font-size: 13px;
  }
  .row {
    align-items: flex-end;
  }
  summary {
    cursor: pointer;
  }
  @media (max-width: 440px) {
    .row > label {
      flex: 1 1 100%;
    }
  }
  @media (max-width: 800px) {
    dialog {
      width: 100%;
      height: 100dvh;
      border: none;
      border-radius: 0;
      margin: 0;
    }
    main {
      display: block;
      height: auto;
    }
    form,
    aside {
      padding: 16px;
      overflow: visible;
    }
    aside {
      border-left: 0;
      border-top: 1px solid var(--_line);
    }
    header {
      padding: 6px 14px;
    }
    header h2 {
      font-size: 16px;
    }
    pre {
      max-height: 55dvh;
      flex: auto;
    }
    .row {
      gap: 10px;
    }
    button {
      padding-inline: 9px;
    }
    footer {
      padding-bottom: env(safe-area-inset-bottom);
    }
  }
`;
