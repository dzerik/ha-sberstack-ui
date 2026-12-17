const { css, base, controls } = await import('../ui.js' + new URL(import.meta.url).search);
export const choiceStyles = css`
  ${base} ${controls}
:host {
    --_text: var(--ss-text, var(--primary-text-color, #162d2c));
    container-type: inline-size;
  }
  button[aria-pressed='true'] {
    color: var(--_accent);
    background: var(--_tint);
    box-shadow: inset 3px 0 var(--_accent);
  }
  sberstack-tabs {
    margin-top: 12px;
  }
`;
