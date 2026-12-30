/** The skin center publishes live settings on body, including while previewing a skin. */
const skin = ':where([data-dsh-skin], [data-dsh-custom-theme], [data-dsh-backdrop-active], [data-we-wallpaper])'

export const SKIN_CSS = `
${skin} .sqr-root {
  /* bg-base may be fully transparent. Use a surface paired with the skin's text colors. */
  --sqr-solid: Canvas;
  --sqr-glass: color-mix(in srgb, var(--sqr-solid) 84%, transparent);
  --sqr-raised: color-mix(in srgb, var(--dsw-alias-label-primary) 6%, var(--sqr-solid));
  --sqr-line: color-mix(in srgb, var(--dsw-alias-label-primary) 21%, transparent);
  --sqr-accent: color-mix(in srgb, var(--dsw-alias-brand-primary) 9%, var(--sqr-solid));
  --sqr-input: var(--dsw-specific-input-major, var(--dsw-alias-specific-input-major, var(--sqr-solid)));
}
${skin} :is(.sqr-sidebar, .sqr-header, .sqr-members, .sqr-history, .sqr-center, .sqr-offline) {
  background-color: var(--sqr-glass);
}
${skin} .sqr-center { flex: none; margin: auto; border-radius: 10px; padding: 12px 16px; }
${skin} .sqr-plan-bar { background-color: var(--sqr-accent); }
${skin} :is(.sqr-room-active, .sqr-room:hover, .sqr-chip, .sqr-model-picker, .sqr-plan-card, .sqr-plan-question,
            .sqr-inspection, .sqr-interaction, .sqr-markdown pre, .sqr-table-scroll) {
  background-color: var(--sqr-raised);
}
/* These can cover other text. They must stay opaque even at zero scrim and bubble alpha. */
${skin} :is(.sqr-options, .sqr-probe, .sqr-add, .sqr-add:has(.sqr-fork-body) > .sqr-create-actions, .sqr-permissions,
            .sqr-banner, .sqr-queue-review, .sqr-input option) {
  background-color: var(--sqr-solid);
}
${skin} :is(.sqr-input, .sqr-textarea, .sqr-editor) {
  background-color: var(--sqr-raised);
  border-color: var(--sqr-line);
}
${skin} .sqr-composer {
  background-color: var(--sqr-glass);
  -webkit-backdrop-filter: blur(var(--dsh-input-card-blur, 0px));
  backdrop-filter: blur(var(--dsh-input-card-blur, 0px));
}
${skin} .sqr-editor { background-color: color-mix(in srgb, var(--sqr-raised) 45%, transparent); }

${skin} .sqr-message {
  --sqr-bubble: var(--dsw-specific-bubble, var(--dsw-alias-specific-bubble, var(--sqr-solid)));
  background-color: var(--sqr-glass);
  -webkit-backdrop-filter: blur(var(--dsh-skin-bubble-blur, 0px));
  backdrop-filter: blur(var(--dsh-skin-bubble-blur, 0px));
}
${skin} .sqr-mine { --sqr-bubble: var(--dsw-alias-bg-layer-2, var(--sqr-raised)); }
${skin} .sqr-message.sqr-coordinator { --sqr-bubble: var(--sqr-accent); background-color: var(--sqr-accent); }

/* Replace the skin's original alpha once. Text, receipts and controls stay at full strength. */
@supports (color: rgb(from red r g b / 1)) {
  ${skin} .sqr-root {
    --sqr-solid: rgb(from var(--dsw-alias-bg-layer-1, Canvas) r g b / 1);
    --sqr-scrim: rgb(from var(--sqr-solid) r g b / var(--dsw-skin-scrim));
    background-color: var(--sqr-scrim, var(--dsw-alias-bg-base));
  }
  ${skin} .sqr-composer {
    background-color: rgb(from var(--sqr-input) r g b / clamp(0.68, alpha, 0.86));
  }
  ${skin} .sqr-root .sqr-message {
    background-color: rgb(from var(--sqr-bubble) r g b / var(--dsh-skin-bubble-alpha, 0.84));
  }
}
`
