const q = new URL(import.meta.url).search;
const { css } = await import('./ui.js' + q);

export const styles = css`
  :host {
    container-type: inline-size;
  }
  button,
  input,
  select {
    font: inherit;
    color: inherit;
    min-width: 0;
  }
  button,
  select {
    background: var(--_tint);
    border: 0;
    border-radius: 12px;
    padding: 10px 14px;
    cursor: pointer;
    min-height: 42px;
  }
  button {
    transition:
      background 0.16s,
      transform 0.15s;
  }
  button:hover {
    background: color-mix(in srgb, var(--_accent) 18%, transparent);
  }
  button:active {
    transform: scale(0.97);
  }
  button:disabled {
    opacity: 0.55;
    cursor: default;
  }
  .primary {
    background: var(--_accent);
    color: var(--text-primary-color, white);
  }
  .row,
  .controls,
  form,
  .actions {
    display: flex;
    align-items: center;
    gap: 12px;
    min-width: 0;
  }
  .row {
    justify-content: space-between;
    padding: 8px 0;
  }
  .actions {
    flex-wrap: wrap;
  }
  .meta {
    min-width: 0;
    flex: 1;
  }
  small {
    display: block;
    color: var(--_secondary);
    font-size: 14px;
  }
  b {
    font-weight: 600;
    display: block;
  }
  .art {
    width: clamp(70px, 30cqw, 148px);
    aspect-ratio: 1;
    object-fit: cover;
    border-radius: 12px;
    display: grid;
    place-items: center;
    flex: none;
    background: #ffffff1a;
    box-shadow: 0 6px 21px #0003;
  }
  .deck {
    position: relative;
    isolation: isolate;
    overflow: hidden;
    padding: clamp(15px, 5cqw, 24px);
    border-radius: 16px;
    background: linear-gradient(130deg, #22545a, #112432 85%);
    color: white;
  }
  .deck::after,
  .glow {
    position: absolute;
    inset: 0;
    z-index: -1;
    width: 100%;
    height: 100%;
    object-fit: cover;
    pointer-events: none;
  }
  .glow {
    filter: blur(32px);
    transform: scale(1.4);
    opacity: 0.85;
  }
  .deck::after {
    content: '';
    background: linear-gradient(145deg, #0005, #041017ca);
  }
  .deck .row {
    padding: 0;
    gap: 16px;
  }
  .deck b {
    font-size: clamp(20px, 6cqw, 28px);
    line-height: 1.15;
    letter-spacing: -0.03em;
  }
  .deck small {
    color: #ffffffe5;
    margin-top: 5px;
  }
  .destination {
    margin-bottom: 14px;
    font-size: 13px;
    font-weight: 600;
    display: flex;
    gap: 7px;
    align-items: center;
  }
  .controls {
    justify-content: center;
    gap: clamp(6px, 5cqw, 24px);
    margin: 14px 0 8px;
  }
  .controls button {
    width: 44px;
    height: 44px;
    border-radius: 50%;
    display: grid;
    place-items: center;
    padding: 0;
    background: #ffffff10;
    color: white;
  }
  .controls button.main {
    background: white;
    color: #14282d;
    width: 54px;
    height: 54px;
  }
  .controls button:hover {
    box-shadow: 0 0 0 4px #ffffff38;
  }
  .deck svg {
    width: 22px;
    height: 22px;
    fill: currentColor;
  }
  .deck .destination svg {
    fill: none;
    width: 16px;
    height: 16px;
  }
  input[type='range'] {
    accent-color: var(--_accent);
    width: 100%;
    margin: 0;
    cursor: pointer;
    min-height: 30px;
  }
  .deck input {
    accent-color: white;
  }
  .time {
    display: flex;
    justify-content: space-between;
    font-size: 12px;
    font-variant-numeric: tabular-nums;
  }
  .timeline {
    margin-top: 12px;
  }
  .volume {
    white-space: nowrap;
    font-size: 13px;
    gap: 10px;
    display: flex;
    align-items: center;
    font-variant-numeric: tabular-nums;
  }
  .volume output {
    min-width: 4ch;
    text-align: right;
  }
  .compact .art {
    width: 54px;
  }
  .compact b {
    font-size: 18px;
  }
  form {
    margin: 12px 0;
  }
  input[type='search'] {
    flex: 1;
    background: var(--_surface);
    border: 1px solid var(--_line);
    border-radius: 12px;
    padding: 11px;
  }
  .result,
  .line {
    display: block;
    width: 100%;
    text-align: left;
    background: transparent;
  }
  .line {
    font-weight: 550;
    font-size: 18px;
    line-height: 1.4;
    color: var(--_secondary);
    padding: 7px;
  }
  .line.active {
    font-size: 21px;
    color: inherit;
    background: var(--_tint);
  }
  .line mark {
    color: var(--_accent);
    background: none;
  }
  .verses {
    margin-top: 12px;
    max-height: 300px;
    overflow: auto;
    overscroll-behavior: contain;
  }
  @media (prefers-reduced-motion: reduce) {
    button {
      transition: none;
    }
  }
`;
