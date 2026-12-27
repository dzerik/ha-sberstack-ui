const { css } = await import('../ui.js' + new URL(import.meta.url).search);

export const styles = css`
  :host {
    container-type: inline-size;
  }
  .caption {
    display: grid;
    min-width: 0;
    gap: 2px;
  }
  .caption b,
  .caption small {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .caption small {
    color: var(--_secondary);
  }
  .toolbar,
  header,
  .adjust-controls,
  .adjustment {
    display: flex;
    align-items: center;
    gap: 4px;
    flex-wrap: wrap;
  }
  .toolbar {
    padding: 8px 0;
    border-bottom: 1px solid var(--_line);
    margin-bottom: 8px;
  }
  button,
  .tool {
    background: transparent;
    padding: 8px 10px;
    min-height: 40px;
  }
  button[aria-pressed='true'],
  button[aria-expanded='true'] {
    background: var(--_tint);
    color: var(--_accent);
  }
  .tool,
  .adjust-controls button {
    width: 40px;
    height: 40px;
    padding: 0;
  }
  .toolbar .tool:not(.expand) {
    margin-inline-start: auto;
  }
  .toolbar .expand:first-of-type,
  .toolbar button:nth-child(3).expand {
    margin-inline-start: auto;
  }
  .adjustment {
    order: 3;
    width: 100%;
    padding-top: 6px;
    justify-content: space-between;
  }
  output {
    min-width: 76px;
    text-align: center;
    font-variant-numeric: tabular-nums;
  }
  .reader,
  .plain,
  .duet {
    height: clamp(270px, 51vh, 590px);
  }
  .plain {
    overflow: auto;
    font-size: clamp(17px, 4cqi, 25px);
  }
  .plain p {
    margin: 0.6em 0;
  }
  .reader {
    position: relative;
    overflow: hidden;
  }
  .reader .lyra-root {
    --lyra-text: var(--_text);
    --lyra-dim: var(--_text);
    --lyra-sung: var(--_accent);
    --lyra-unsung: var(--_text);
    mask-image: linear-gradient(transparent, black 6%, black 97%, transparent);
  }
  .lyra-content {
    max-width: 100%;
    padding-inline: clamp(8px, 3cqi, 26px);
  }
  .lyra-line {
    font-size: clamp(19px, 4.7cqi, 34px);
    line-height: 1.28;
    margin-bottom: 0.82em;
    font-weight: 650;
    cursor: default;
  }
  .lyra-line .lyra-w {
    max-width: 100%;
  }
  .reader[data-seek] .lyra-line {
    cursor: pointer;
  }
  .lyra-line:focus-visible {
    outline: 2px solid var(--_accent);
  }
  .lyra-line.lyra-whole-line.lyra-active .lyra-s {
    background: none;
    color: var(--_accent);
    -webkit-text-fill-color: currentColor;
  }
  .lyra-resume,
  .lyra-resume:hover {
    padding: 7px 12px;
    color: var(--_text);
    background: var(--_surface);
    border: 1px solid var(--_line);
    border-radius: var(--ss-radius);
    white-space: nowrap;
    box-shadow: 0 2px 8px #0002;
  }
  .lyra-resume:not(.lyra-resume-on) {
    visibility: hidden;
  }
  .lyra-dot {
    font-size: 30px;
    background: var(--_accent);
  }
  .duet {
    display: grid;
    grid-template-rows: repeat(2, minmax(0, 1fr));
    gap: 12px;
    width: 100%;
  }
  .slot {
    display: grid;
    grid-template: minmax(0, 1fr) / minmax(0, 1fr);
    align-items: center;
    min-width: 0;
  }
  .sing-line,
  .sing-line:disabled,
  .sing-line:hover {
    font: inherit;
    font-size: clamp(20px, 5.8cqi, 44px);
    font-weight: 680;
    width: 100%;
    height: 100%;
    min-width: 0;
    min-height: 0;
    padding: 0 0.28em;
    overflow-wrap: anywhere;
    line-height: 1.19;
    color: var(--_secondary);
    background: none;
    opacity: 1;
    letter-spacing: -0.025em;
    text-align: center;
  }
  .sing-line > span {
    min-width: 0;
  }
  .sing-line[data-side='left'] {
    justify-content: flex-start;
    text-align: start;
  }
  .sing-line[data-side='right'] {
    justify-content: flex-end;
    text-align: end;
  }
  .sing-line.current {
    color: var(--_accent);
  }
  .current .segment {
    color: transparent;
    background: linear-gradient(to right, var(--_accent) var(--swept, 0%), var(--_text) var(--swept, 0%));
    -webkit-background-clip: text;
    background-clip: text;
  }
  .count,
  .interval {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 16px;
  }
  .count {
    font-size: clamp(44px, 11cqi, 100px);
    color: var(--_accent);
    line-height: 1;
  }
  .interval {
    color: var(--_secondary);
    font-size: clamp(16px, 3cqi, 26px);
  }
  .beats {
    display: flex;
    align-items: center;
    height: 1.6em;
    gap: 4px;
  }
  .beats i {
    height: 100%;
    width: 3px;
    border-radius: 2px;
    background: var(--_accent);
    animation: pulse 0.64s ease-in-out infinite alternate;
  }
  .beats i:nth-child(2n) {
    animation-delay: -0.35s;
    height: 65%;
  }
  .beats i:nth-child(3n) {
    animation-delay: -0.55s;
  }
  .duet[data-paused] i {
    animation-play-state: paused;
  }
  @keyframes pulse {
    from {
      transform: scaleY(0.18);
    }
    to {
      transform: scaleY(1);
    }
  }
  dialog {
    position: fixed;
    inset: 0;
    margin: 0;
    border: 0;
    padding: 0;
    overflow: hidden;
    width: 100%;
    max-width: none;
    height: 100%;
    max-height: none;
    background: #0c1416;
  }
  dialog::backdrop {
    background: #0c1416;
  }
  .cinema {
    container-type: inline-size;
    isolation: isolate;
    position: relative;
    display: flex;
    flex-direction: column;
    width: 100%;
    height: 100%;
    overflow: hidden;
    box-sizing: border-box;
    background: linear-gradient(145deg, #193134 0%, #11181d 56%, #16201c);
    --_text: #fff;
    --_secondary: #ffffffb3;
    --_accent: #87efca;
    --_tint: #ffffff18;
    color: white;
    padding: max(14px, env(safe-area-inset-top)) 5% max(14px, env(safe-area-inset-bottom));
  }
  .cinema header {
    gap: 8px;
  }
  .cinema .caption {
    flex: 1;
    font-size: clamp(15px, 1.65cqi, 28px);
  }
  .cinema .tool:hover,
  .cinema .adjust-controls button:hover {
    background: #ffffff1a;
  }
  .cinema .duet,
  .cinema .plain {
    flex: 1;
    min-height: 0;
    height: auto;
    padding: 4vh 0;
  }
  .cinema .plain {
    font-size: clamp(23px, 3cqi, 52px);
    text-align: center;
  }
  .cinema .sing-line {
    font-size: clamp(23px, min(5.8cqi, 10vh), 108px);
  }
  .cinema .wash {
    position: absolute;
    z-index: -1;
    inset: -18%;
    width: 136%;
    height: 136%;
    object-fit: cover;
    filter: blur(60px) saturate(1.45);
    opacity: 0.43;
    animation: drift 26s ease-in-out infinite alternate;
  }
  @keyframes drift {
    from {
      transform: translate(-4%, 0);
    }
    to {
      transform: translate(4%, 5%) scale(1.08);
    }
  }
  @container (max-width: 385px) {
    .toolbar {
      gap: 2px;
    }
    .toolbar button {
      padding: 7px;
      font-size: 14px;
      gap: 5px;
    }
    .toolbar button[aria-pressed] svg {
      display: none;
    }
    .adjustment {
      justify-content: center;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .beats i,
    .cinema .wash {
      animation: none;
    }
    .reader .lyra-line {
      transition: none;
    }
  }
`;
