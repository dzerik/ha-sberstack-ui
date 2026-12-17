const { css } = await import('./ui.js' + new URL(import.meta.url).search);
export const style = css`
  :host {
    container-type: inline-size;
    --sb-stage: var(--primary-background-color, #101116);
    --sb-elev: var(--_surface);
    --sb-elev-2: var(--secondary-background-color, #292b36);
    --sb-line: var(--_line);
    --sb-ink: var(--_text);
    --sb-ink-dim: var(--_secondary);
    --sb-ink-faint: color-mix(in srgb, var(--_text) 52%, transparent);
    --sb-accent: var(--_accent);
    --sb-glow: var(--_accent);
    --sb-glow-soft: color-mix(in srgb, var(--sb-glow) 20%, transparent);
    --sb-like: #ff709b;
    --sb-radius: var(--ss-radius, 4px);
    --sb-radius-sm: var(--ss-radius-sm, 3px);
    --sb-button-height: 38px;
    --sb-head-height: 46px;
    --sb-frost: rgba(12, 15, 21, 0.62);
    --sb-frost-edge: inset 0 0 0 1px rgba(255, 255, 255, 0.14);
    --sb-control-font: 500 14px/1.35 system-ui, 'Segoe UI', Roboto, sans-serif;
    --sb-gap: 16px;
    --sb-disp: 'SF Pro Display', 'Inter', system-ui, sans-serif;
    --sb-mono: ui-monospace, monospace;
  }
  .scene {
    font-family: var(--sb-disp);
    width: 100%;
  }
  .surface {
    display: grid;
    grid-template-columns: minmax(0, 0.92fr) minmax(0, 1.08fr);
    gap: clamp(18px, 2.4cqw, 44px);
    align-items: start;
  }
  .left {
    position: sticky;
    top: 18px;
  }
  .left,
  .right,
  .inline,
  .right > div {
    min-width: 0;
  }
  .right sberstack-music-block {
    padding: 18px;
    background: var(--sb-elev);
    border-radius: var(--ss-radius, 4px);
  }
  .bar {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    width: 100%;
    color: #fff;
    container-type: inline-size;
  }
  .bar .provider {
    display: flex;
    align-items: center;
    gap: 7px;
    white-space: nowrap;
    font-size: 12px;
    font-weight: 600;
    line-height: 1.2;
    padding: 8px 12px;
  }
  .bar .provider i {
    background: #96efc4;
    border-radius: var(--ss-radius, 4px);
    width: 7px;
    height: 7px;
    box-shadow: 0 0 12px #9fffc477;
  }
  .picker {
    position: relative;
    display: flex;
    align-items: center;
    min-width: 0;
    max-width: 60%;
    margin-right: auto;
  }
  .picker select,
  .bar .switch,
  .bar .cards,
  .provider {
    border-radius: var(--ss-radius, 4px);
    background: var(--sb-frost);
    box-shadow: none;
    backdrop-filter: blur(14px);
    border: 0;
    color: white;
  }
  .picker select {
    height: 44px;
    min-width: 0;
    appearance: none;
    field-sizing: content;
    max-width: 100%;
    padding: 0 38px;
    cursor: pointer;
    font-size: 14px;
    font-weight: 600;
    text-overflow: ellipsis;
  }
  .return-source {
    width: 100%;
    text-align: left;
    background: none;
    border: 0;
    color: var(--sb-ink-dim);
    padding: 10px 0;
    font: inherit;
    font-size: 13px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    cursor: pointer;
  }
  .return-source strong {
    color: var(--sb-ink);
  }
  .return-source:hover strong {
    text-decoration: underline;
  }
  .transfer summary {
    padding: 14px 0;
    cursor: pointer;
  }
  .transfer div {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    flex-wrap: wrap;
    padding: 8px 0;
    border-top: 1px solid var(--_line);
    overflow-wrap: anywhere;
  }
  .picker optgroup,
  .picker option {
    background: #1b1e28;
    color: #fff;
  }
  .picker svg {
    position: absolute;
    left: 12px;
    z-index: 1;
    pointer-events: none;
    width: 18px;
  }
  .picker svg:last-child {
    left: auto;
    right: 13px;
    width: 15px;
    transform: rotate(90deg);
  }
  .bar .cards,
  .bar .switch {
    flex: none;
    padding: 0;
    display: grid;
    place-items: center;
    width: 44px;
    height: 44px;
    min-height: 44px;
    font-size: 12px;
  }
  .bar .cards span {
    display: none;
  }
  .bar .switch[aria-pressed='true'] {
    color: #111820;
    background: var(--_accent);
  }
  .bar button:hover,
  .picker select:hover {
    box-shadow: inset 0 0 0 1px #ffffff90;
  }
  @container (width<520px) {
    .bar .provider {
      display: none;
    }
    .picker {
      max-width: 100%;
    }
  }
  @container (width < 1000px) {
    .surface {
      grid-template-columns: minmax(0, 1fr) minmax(0, 1.06fr);
      gap: 18px;
    }
  }
  @container (width<750px) {
    .surface {
      grid-template-columns: minmax(0, 1fr);
      gap: 14px;
    }
    .left {
      position: static;
    }
  }
`;
