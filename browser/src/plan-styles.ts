/** The room stays usable beside the plan inspector on wider hosts. */
export const PLAN_CSS = `
.sqr-main { position: relative; }
.sqr-plan-trigger { display: inline-flex; gap: 6px; align-items: center; }
.sqr-plan-trigger svg { color: var(--dsw-alias-brand-primary); }
.sqr-plan-trigger[aria-expanded=true] { border-color: var(--dsw-alias-brand-primary); }
.sqr-plan-bar, .sqr-plan-side, .sqr-coordinator {
  --coord: var(--dsw-alias-brand-primary, #267096);
  --coord-soft: color-mix(in srgb, var(--coord) 8%, transparent);
  --coord-line: var(--dsw-alias-border-l1, #88919d40);
  --coord-quiet: var(--dsw-alias-label-secondary, #6e7985);
}
.sqr-plan-bar { flex: none; padding: 7px 16px; font-size: 12px; background: var(--coord-soft); border-bottom: 1px solid var(--coord-line); }
.sqr-plan-open, .sqr-question-link, .sqr-plan-link, .sqr-plan-tabs button {
  cursor: pointer; background: transparent; font: inherit; color: inherit; border: none; padding: 0;
}
.sqr-plan-open { display: flex; align-items: center; gap: 5px 10px; flex-wrap: wrap; width: 100%; color: var(--coord-quiet); }
.sqr-plan-open strong { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; max-width: min(64ch, calc(100% - 18px)); color: var(--dsw-alias-label-primary); }
.sqr-plan-more { margin-left: auto; color: var(--coord); }
.sqr-plan-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--coord); flex: none; }
.sqr-plan-bar[data-warning=yes] .sqr-plan-dot { background: var(--dsw-alias-state-error-primary, #c16235); }
.sqr-plan-preview { margin-top: 6px; line-height: 1.55; max-height: 6em; overflow-y: auto; white-space: pre-wrap; overflow-wrap: anywhere; }
.sqr-question-link { display: block; width: 100%; margin-top: 6px; text-align: left; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.sqr-plan-side, .sqr-plan-side * { box-sizing: border-box; }
.sqr-plan-side {
  position: absolute; z-index: 12; inset: 0 0 0 auto; width: min(390px,100%);
  display: flex; flex-direction: column; background: var(--sqr-solid, var(--dsw-alias-bg-base));
  border-left: 1px solid var(--coord-line); line-height: 1.55; outline: 0;
}
.sqr-plan-backdrop { position: absolute; z-index: 11; inset: 0; cursor: pointer; border: 0; background: #10203329; }
@container sqr-panel (min-width: 1120px) {
  .sqr-main:has(.sqr-plan-side) { padding-right: 390px; }
  .sqr-plan-backdrop { display:none }
}
.sqr-plan-tabs { display: flex; gap: 18px; flex: none; border-bottom: 1px solid var(--coord-line); padding: 0 17px; }
.sqr-plan-tabs button { padding: 14px 0 12px; font-weight: 550; border-bottom: 2px solid transparent; color: var(--coord-quiet); }
.sqr-plan-tabs button[aria-pressed=true] { color: var(--coord); border-color: currentColor; }
.sqr-plan-tabs .sqr-plan-close { margin-left: auto; padding: 0 4px; font-size: 20px; }
.sqr-plan-body { padding: 14px 16px 24px; overflow-y: auto; overflow-wrap: anywhere; min-height: 0; }
.sqr-plan-side p { margin: 0 0 10px; }
.sqr-plan-side h3 { margin: 0; font-size: 14px; }
.sqr-plan-side summary { cursor: pointer; }
.sqr-plan-side button:disabled { opacity: .5; cursor: default; }
.sqr-plan-side button:focus-visible, .sqr-plan-bar button:focus-visible, .sqr-plan-side summary:focus-visible { outline: 2px solid var(--coord); outline-offset: 3px; }
.sqr-plan-settings { display: flex; flex-direction: column; gap: 12px; }
.sqr-plan-body:has(.sqr-plan-settings) { padding-bottom: 0; scroll-padding-bottom: 72px; }
.sqr-plan-settings > .sqr-plan-buttons:has(+ .sqr-plan-confirm) { display: none; }
.sqr-plan-settings > :is(.sqr-plan-buttons, .sqr-plan-confirm) {
  position: sticky; bottom: 0; z-index: 1; margin-inline: -16px; padding: 12px 16px;
  background: var(--sqr-solid, var(--dsw-alias-bg-base)); border-top: 1px solid var(--coord-line); border-radius: 0;
}
.sqr-plan-change div { margin: 4px 0; padding: 6px 8px; border-radius: 5px; font-size: 12px; white-space: pre-wrap; }
.sqr-plan-added { background: color-mix(in srgb,#279870 14%,transparent); }
.sqr-plan-removed { background: color-mix(in srgb,#d24849 10%,transparent); }
.sqr-plan-settings .sqr-model-fields { display: flex; flex-direction: column; gap: 12px; }
.sqr-plan-settings .sqr-input { width: 100%; max-width: 100%; }
.sqr-plan-settings p, .sqr-plan-note, .sqr-plan-interrupt { color: var(--coord-quiet); font-size: 12px; }
.sqr-plan-note, .sqr-plan-confirm { padding: 10px 12px; background: var(--coord-soft); border-radius: 9px; }
.sqr-plan-interrupt { display: flex; align-items: center; gap: 6px; }
.sqr-plan-buttons { display: flex; align-items: center; flex-wrap: wrap; gap: 7px; }
.sqr-plan-buttons button { max-width: 100%; white-space: normal; overflow-wrap: anywhere; }
.sqr-plan-side .sqr-destructive { color: var(--dsw-alias-state-error-primary); }
.sqr-plan-card,.sqr-plan-question { margin-bottom: 12px; border-radius: 12px; border: 1px solid var(--coord-line); background: var(--dsw-alias-bg-layer-1); }
.sqr-plan-card > summary { display: block; padding: 10px 12px; }
.sqr-plan-overline, .sqr-step-head { display:flex; align-items:baseline; flex-wrap:wrap; gap:6px; }
.sqr-plan-overline { color: var(--coord-quiet); font-size:11px; font-weight:550; }
.sqr-plan-overline::before { content: '›'; font-size:15px; line-height:1; align-self:center; }
.sqr-plan-card[open] .sqr-plan-overline::before { transform:rotate(90deg); }
.sqr-plan-source { color:inherit; display:block; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; margin-top:4px; }
.sqr-phase { font-size:11px; font-weight:500; margin-left:auto; color:var(--coord-quiet); }
.sqr-step-number { font-size:11px; font-weight:500; color:var(--coord-quiet); }
.sqr-phase[data-phase=active], .sqr-plan-step[data-phase=running] .sqr-phase { color:var(--coord); }
.sqr-phase[data-phase=held],.sqr-phase[data-phase=blocked], .sqr-plan-step[data-phase=blocked] .sqr-phase { color:var(--dsw-alias-state-error-primary); }
.sqr-plan-steps { border-block: 1px solid var(--coord-line); padding: 10px 13px 8px; list-style:none; margin:0; }
.sqr-plan-step { display:flex; align-items:stretch; gap:8px; min-height:34px; position:relative; }
.sqr-step-dot { flex:none; position:relative; width:12px; }
.sqr-step-dot::before { content:''; display:block; box-sizing:border-box; width:9px; height:9px; position:absolute; left:2px; top:6px; border:1px solid var(--coord-quiet); border-radius:50%; }
.sqr-plan-step:not(:last-child) .sqr-step-dot::after { content:''; position:absolute; left:6px; top:17px; bottom:-3px; width:1px; background:var(--coord-line); }
.sqr-plan-step[data-phase=completed] .sqr-step-dot::before { border-color:#279870; background:#279870; }
.sqr-plan-step[data-phase=running] .sqr-step-dot::before { border-color:var(--coord); background:var(--coord); box-shadow:0 0 0 3px var(--coord-soft); }
.sqr-plan-step[data-phase=blocked] .sqr-step-dot::before { background:var(--dsw-alias-state-error-primary); border-color:transparent; }
.sqr-plan-step[data-phase=skipped] { opacity:.65; }
.sqr-step-copy { min-width:0; flex:1; padding-bottom:11px; }
.sqr-step-prompt { font-size:12px; color:var(--coord-quiet); white-space:pre-wrap; max-height:8em; overflow:auto; }
.sqr-step-refs { font-size:11px; color:var(--coord-quiet); }
.sqr-step-refs code { display:block; overflow-wrap:anywhere; }
.sqr-plan-card > .sqr-plan-buttons, .sqr-plan-card > .sqr-plan-confirm, .sqr-plan-change { margin:9px 12px; }
.sqr-plan-question { border-color:var(--coord); padding:12px; }
.sqr-plan-question strong { display:block; color:var(--coord); margin-bottom:6px; }
.sqr-plan-question .sqr-plan-source { color:var(--coord-quiet); font-size:12px; margin-bottom:10px; }
.sqr-plan-review { display:flex; flex-direction:column; gap:8px; }
.sqr-plan-review strong,.sqr-plan-review p { margin:0; }
.sqr-review-issue { padding:7px 9px; border-radius:7px; background:var(--coord-soft); font-weight:550; }
.sqr-review-source,.sqr-review-text { white-space:pre-wrap; max-height:12em; overflow:auto; }
.sqr-review-source,.sqr-plan-review .sqr-muted { color:var(--coord-quiet); font-size:12px; }
.sqr-plan-review .sqr-review-group { padding-block:0; color:var(--coord-quiet); font-weight:550; }
.sqr-plan-review .sqr-plan-change { max-height:40vh; overflow:auto; }
.sqr-plan-answer { display:flex; gap:6px; padding:8px 0; }
.sqr-plan-answer input { flex:1; min-width:0; }
.sqr-plan-link { color:var(--coord-quiet); font-size:12px; margin:5px; }
.sqr-plan-decisions { margin-top:18px; }
.sqr-plan-decisions details { margin-top:6px; padding-block:6px; border-bottom:1px solid var(--coord-line); }
.sqr-plan-decisions .sqr-plan-source { color:var(--coord-quiet); font-size:12px; }
.sqr-plan-decisions p { margin-top:8px; white-space:pre-wrap; }
.sqr-message.sqr-coordinator { border-left:3px solid var(--coord); background:var(--coord-soft); }
.sqr-coordinator .sqr-message-from { color:var(--coord); }
`
