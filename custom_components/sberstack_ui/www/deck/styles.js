// Shared SBoom stage and original theme defaults for independent embedding.
const { css } = await import('../ui.js' + new URL(import.meta.url).search);
export const styles = css`
  :host {
    display: block;
    min-width: 0;
    --sb-stage: var(--primary-background-color, #111418);
    --sb-elev: var(--card-background-color, var(--ha-card-background, #1c1f26));
    --sb-elev-2: var(--secondary-background-color, var(--state-icon-hover-color, #2a2f3a));
    --sb-line: var(--divider-color, rgba(127, 127, 127, 0.2));
    --sb-ink: var(--primary-text-color, #e8eaed);
    --sb-ink-dim: var(--secondary-text-color, rgba(232, 234, 237, 0.65));
    --sb-ink-faint: var(--disabled-text-color, var(--secondary-text-color, rgba(232, 234, 237, 0.42)));
    --sb-accent: var(--primary-color, #03a9f4);
    --sb-glow: var(--primary-color, #03a9f4);
    --sb-glow-soft: color-mix(in srgb, var(--sb-glow) 20%, transparent);
    --sb-like: var(--primary-color, #ff5c8a);
    --sb-radius: var(--ss-radius, 4px);
    --sb-radius-sm: var(--ss-radius-sm, 3px);
    --sb-button-height: 36px;
    --sb-head-height: 44px;
    --sb-frost: rgba(12, 15, 21, 0.62);
    --sb-frost-edge: inset 0 0 0 1px rgba(255, 255, 255, 0.14);
    --sb-control-font: 500 13px/1.35 system-ui, 'Segoe UI', Roboto, sans-serif;
    --sb-gap: 16px;
    --sb-disp: 'SF Pro Display', 'Inter', system-ui, sans-serif;
    --sb-mono: ui-monospace, 'SF Mono', 'Roboto Mono', monospace;
  }
  * {
    box-sizing: border-box;
  }

  .root {
    --sb-glow-soft: color-mix(in srgb, var(--sb-glow) 20%, transparent);
    display: block;
    container-type: inline-size;
    transition: --sb-glow 0.6s ease;
  }

  /* .stage = .player панели: обложка-фон + вуаль + фрост-стекло снизу */
  .stage {
    position: relative;
    width: 100%;
    display: flex;
    flex-direction: column;
    border-radius: var(--ss-radius-sm, 3px);
    overflow: hidden;
    isolation: isolate; /* свой stacking-context для z-index слоёв */
    /* компактная адаптивная высота: не жёсткий квадрат — обложка проступает над стеклом */
    aspect-ratio: 5 / 6;
    min-height: 360px;
    max-height: 560px;
    color: #fff;
    font-family: system-ui, 'Segoe UI', Roboto, sans-serif;
    background: radial-gradient(120% 90% at 30% 12%, var(--sb-glow-soft), transparent 60%), var(--sb-elev);
    transition: box-shadow 0.6s ease;
    box-shadow:
      0 12px 44px -12px var(--sb-glow-soft),
      0 12px 30px -18px rgba(0, 0, 0, 0.48),
      inset 0 0 0 1px rgba(255, 255, 255, 0.06);
  }
  .stage.pair .glass {
    background: linear-gradient(to top, rgba(8, 8, 12, 0.8), rgba(8, 8, 12, 0.55));
  }
  /* .art (z0): обложка cover / фолбэк-градиент glow-soft+elev */
  .art {
    position: absolute;
    inset: 0;
    z-index: 0;
    background: radial-gradient(120% 90% at 30% 12%, var(--sb-glow-soft), transparent 60%), var(--sb-elev);
  }
  .art img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }

  /* .veil (z1): верхняя вуаль под .head, чтобы белый текст читался поверх любой обложки */
  .veil {
    position: absolute;
    inset: 0;
    z-index: 1;
    pointer-events: none;
    background: linear-gradient(to bottom, rgba(6, 6, 10, 0.5), transparent 24%);
  }

  .head {
    position: absolute;
    inset: 0 0 auto 0;
    z-index: 3;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 14px 16px;
  }
  slot[name='output'] {
    display: block;
    width: 100%;
    min-width: 0;
  }
  .brand {
    display: inline-flex;
    align-items: center;
    gap: 9px;
    max-width: 100%;
    border: none;
    min-height: var(--sb-head-height, 44px);
    background: var(--sb-frost, rgba(12, 15, 21, 0.62));
    box-shadow: var(--sb-frost-edge);
    backdrop-filter: blur(8px);
    -webkit-backdrop-filter: blur(8px);
    color: #fff;
    font: inherit;
    font-weight: 600;
    font-size: 13px;
    padding: 7px 12px;
    border-radius: var(--ss-radius, 4px);
    cursor: default;
  }
  .brand .nm {
    min-width: 0;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .dot {
    width: 8px;
    height: 8px;
    flex: none;
    border-radius: var(--ss-radius-sm, 3px);
    background: var(--sb-glow);
    box-shadow: 0 0 10px var(--sb-glow);
  }
  .dot.off {
    background: rgba(255, 255, 255, 0.5);
    box-shadow: none;
  }
  /* .glass (z2): фрост-стекло снизу — контейнер nowplaying + controls */
  .glass {
    position: relative;
    z-index: 2;
    margin-top: auto; /* прижимает стекло к низу flex-колонки .stage */
    width: 100%;
    padding: 16px 22px;
    background: linear-gradient(
      to top,
      rgba(8, 8, 12, 0.78) 0%,
      rgba(8, 8, 12, 0.5) 60%,
      rgba(8, 8, 12, 0.48) 100%
    );
    backdrop-filter: blur(18px) saturate(1.6);
    -webkit-backdrop-filter: blur(18px) saturate(1.6);
    transition:
      padding 0.45s ease,
      opacity 0.45s ease;
  }
  sberstack-deck-nowplaying {
    display: block;
  }
  sberstack-deck-controls {
    display: block;
    margin-top: 16px;
    overflow: hidden;
    max-height: 260px;
    opacity: 1;
    transition:
      max-height 0.45s ease,
      opacity 0.35s ease,
      margin-top 0.45s ease;
  }
  /* idle: контролы+громкость сворачиваются, стекло приседает — обложка
           виднее (как в панели). .stage держит высоту → без reflow дашборда. */
  .stage.idle sberstack-deck-controls {
    max-height: 0;
    opacity: 0;
    margin-top: 0;
    pointer-events: none;
  }
  .stage.idle .glass {
    padding-bottom: 12px;
    opacity: 0.92;
  }

  :host([panel]) .stage {
    aspect-ratio: 1;
    min-height: 520px;
    max-height: none;
    padding-top: 72px;
  }
  :host([panel]) .stage.idle .glass {
    padding-bottom: 14px;
    opacity: 0.82;
  }
  @media (max-width: 820px) {
    :host([panel]) .stage {
      min-height: 392px;
    }
    :host([panel]) .glass {
      padding: 24px 18px 18px;
    }
  }
  .stage.compact {
    aspect-ratio: 6 / 5;
    min-height: 360px;
    max-height: 410px;
  }
  .art.empty {
    background:
      radial-gradient(ellipse at 30% 10%, var(--sb-glow-soft), transparent 80%),
      linear-gradient(135deg, #36394a, #11151e);
  }
  .empty-icon {
    position: relative;
    pointer-events: none;
    flex: 1;
    min-height: 0;
    overflow: hidden;
  }
  :host(:not([panel])) .head ~ .empty-icon {
    margin-top: 68px;
  }
  .empty-icon svg {
    position: absolute;
    inset: 0;
    margin: auto;
    width: min(21%, 88px);
    height: min(75%, 88px);
    color: #ffffff52;
    stroke-width: 1.25;
  }
  .placeholder {
    font: 600 20px/1.3 var(--sb-disp);
    text-align: center;
    padding: 8px;
  }
  .notice {
    position: absolute;
    inset: 70px 12px auto;
    z-index: 4;
    margin: auto;
    width: fit-content;
    max-width: calc(100% - 24px);
    padding: 9px 15px;
    background: rgba(12, 15, 21, 0.91);
    border-radius: var(--ss-radius, 4px);
    font: var(--sb-control-font);
    overflow-wrap: anywhere;
    pointer-events: none;
  }
  .notice[role='alert'] {
    color: #ffcdcb;
  }
  @container (max-width: 480px) {
    .stage {
      aspect-ratio: 4 / 5;
      min-height: 370px;
    }
    .glass {
      padding: 14px 16px;
    }
  }
  @container (max-width: 300px) {
    .glass {
      padding: 12px;
    }
    .head {
      padding: 10px 12px;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .root,
    .stage,
    .glass,
    sberstack-deck-controls {
      transition: none;
    }
  }
`;
