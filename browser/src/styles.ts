import { PLAN_CSS } from './plan-styles.js'
import { SKIN_CSS } from './skin-styles.js'

/** Component-local styles. Containers and controls inherit the host theme variables. */
export const CSS = `
${PLAN_CSS}
.sqr-root { container: sqr-panel / inline-size; display: grid; grid-template-columns: auto minmax(0, 1fr); grid-template-rows: auto minmax(0, 1fr); height: 100%; min-height: 0; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font-size: 13px; }
.sqr-sidebar { grid-area: 1 / 1 / -1 / 2; width: 220px; display: flex; flex-direction: column; border-right: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-specific-sidebar-fill, var(--dsw-alias-bg-layer-1)); min-height: 0; }
.sqr-sidebar[hidden] { display: none; }
.sqr-sidebar[hidden] + .sqr-main { grid-area: 1 / 1 / -1 / -1; }
.sqr-sidebar-head { display: flex; align-items: center; padding: 10px 12px 10px 8px; gap: 6px; }
.sqr-sidebar-title { margin-right: auto; font-weight: 600; font-size: 12px; letter-spacing: .04em; text-transform: uppercase; color: var(--dsw-alias-label-secondary); }
.sqr-sidebar-toggle, .sqr-tools-open {
  display: inline-grid; place-items: center; flex: none; width: 30px; height: 30px; padding: 0;
  background: transparent; color: var(--dsw-alias-label-secondary); border: 0; border-radius: 7px; cursor: pointer;
}
.sqr-sidebar-toggle:hover, .sqr-tools-open:enabled:hover { color: var(--dsw-alias-label-primary); background: var(--sqr-raised, var(--dsw-alias-bg-layer-2)); }
.sqr-sidebar-toggle:focus-visible, .sqr-tools-open:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
.sqr-header:has(> .sqr-tools-open) { position: relative; padding-right: 50px; }
.sqr-tools-open { position: absolute; right: 10px; top: 10px; }
.sqr-tools-open:disabled { opacity: .55; cursor: default; }
.sqr-tools-open[aria-busy=true] { cursor: progress; }
.sqr-header > .sqr-sidebar-toggle { margin: -4px -4px 0 -8px; }
.sqr-main > .sqr-sidebar-toggle { align-self: flex-start; margin: 10px 0 0 8px; }
.sqr-create { min-width: 0; margin: 0; border: 0; max-height: 62vh; overflow-y: auto; padding: 0 12px 8px; display: flex; flex-direction: column; gap: 8px; }
.sqr-create-actions { display: flex; gap: 8px; }
.sqr-room-list { flex: 1; overflow-y: auto; padding: 4px 8px 12px; display: flex; flex-direction: column; gap: 2px; min-height: 0; }
.sqr-room { text-align: left; border: 1px solid transparent; background: transparent; color: inherit; padding: 8px 10px; border-radius: 8px; cursor: pointer; font: inherit; }
.sqr-room:hover { background: var(--dsw-alias-bg-layer-2); }
.sqr-room-active { background: var(--dsw-alias-bg-layer-2); border-color: var(--dsw-alias-border-l1); }
.sqr-main { grid-area: 1 / 2 / -1 / -1; min-width: 0; min-height: 0; display: flex; flex-direction: column; overflow-y: auto; }
.sqr-banner { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin: 10px 16px 0; padding: 8px 12px; border-radius: 8px; border: 1px solid var(--dsw-alias-state-error-primary); color: var(--dsw-alias-state-error-primary); background: var(--dsw-alias-bg-layer-1); }
.sqr-banner-close { border: 0; background: transparent; color: inherit; cursor: pointer; font: inherit; }
.sqr-header { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 12px; padding: 14px 16px 8px; }
.sqr-header-title { flex: 1 1 min(240px, 100% - 36px); min-width: 0; }
.sqr-title { margin: 0; font-size: 16px; font-weight: 600; overflow-wrap: anywhere; }
.sqr-subtitle { display: block; margin-top: 2px; color: var(--dsw-alias-label-secondary); font-size: 12px; }
.sqr-room-cwd { display: flex; align-items: baseline; gap: 6px; margin-top: 2px; white-space: nowrap; color: var(--dsw-alias-label-secondary); font-size: 12px; }
.sqr-room-cwd > span { overflow: hidden; text-overflow: ellipsis; user-select: all; }
.sqr-cwd-trigger { flex: none; padding: 2px 4px; border: 0; border-radius: 4px; background: transparent; color: var(--dsw-alias-brand-primary); font: inherit; cursor: pointer; }
.sqr-cwd-trigger:hover, .sqr-cwd-trigger[aria-expanded=true] { background: var(--dsw-alias-bg-layer-2); text-decoration: underline; }
.sqr-cwd-trigger:disabled { cursor: default; opacity: .55; }
.sqr-badge { display: inline-block; margin-top: 4px; padding: 1px 6px; border-radius: 999px; border: 1px solid var(--dsw-alias-border-l1); color: var(--dsw-alias-label-secondary); font-size: 11px; }
.sqr-limit-summary { max-width: 100%; margin: 4px 0 0 6px; padding: 2px 7px; font: inherit; font-size: 11px; cursor: pointer; border: 1px solid var(--dsw-alias-border-l1); border-radius: 12px; color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-layer-1); overflow-wrap: anywhere; }
.sqr-limit-summary:hover, .sqr-limit-summary[aria-expanded=true] { border-color: var(--dsw-alias-brand-primary); }
.sqr-limit-fields { display: grid; min-width: 0; gap: 6px 12px; grid-template-columns: repeat(auto-fit, minmax(min(100%, 145px), 1fr)); }
.sqr-limit-fields .sqr-field-note, .sqr-limit-fields .sqr-form-error { grid-column: 1 / -1; font-size: 11px; line-height: 1.5; }
.sqr-limit-fields [aria-invalid=true] { border-color: var(--dsw-alias-state-error-primary); }
.sqr-limit-footer { margin-top: 10px; display: flex; align-items: center; flex-wrap: wrap; gap: 8px; font-size: 12px; }
.sqr-limit-footer .sqr-actions { margin-left: auto; }
.sqr-history-cut { font-size: 11px; color: var(--dsw-alias-label-secondary); }
.sqr-header-actions { display: flex; gap: 8px; flex-wrap: wrap; }
.sqr-members { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; padding: 4px 16px 10px; border-bottom: 1px solid var(--dsw-alias-border-l1); max-height: min(24%, 152px); overflow-y: auto; flex: none; }
.sqr-members-title { font-size: 12px; color: var(--dsw-alias-label-secondary); margin-right: 2px; }
.sqr-chip { display: inline-flex; align-items: center; border: 1px solid var(--dsw-alias-border-l1); border-radius: 999px; background: var(--dsw-alias-bg-layer-1); overflow: hidden; }
.sqr-chip-name { display: inline-flex; align-items: center; gap: 6px; border: 0; background: transparent; color: inherit; font: inherit; padding: 4px 4px 4px 8px; cursor: pointer; }
.sqr-chip { max-width: 100%; }
.sqr-chip-name { min-width: 0; flex-wrap: wrap; overflow-wrap: anywhere; }
.sqr-tags { display: inline-flex; min-width: 0; max-width: 100%; align-items: center; gap: 4px; vertical-align: middle; }
.sqr-model, .sqr-effort { border-radius: 5px; font-size: 11px; font-weight: 500; padding: 2px 6px; line-height: 1.35; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.sqr-model { max-width: 21ch; color: var(--dsw-alias-brand-primary); background: color-mix(in srgb, currentColor 9%, transparent); }
.sqr-effort { max-width: 13ch; color: var(--dsw-alias-label-secondary); background: var(--dsw-alias-bg-layer-2); }
.sqr-configured { color: var(--dsw-alias-label-secondary); outline: 1px dashed currentColor; outline-offset: -1px; }
.sqr-chip-role { color: var(--dsw-alias-label-secondary); font-size: 11px; }
.sqr-chip-bypass { color: var(--dsw-alias-state-error-primary); font-size: 11px; font-weight: 600; }
.sqr-chip:has(.sqr-confirm) { flex-wrap: wrap; overflow: visible; border-radius: 12px; padding: 4px; }
.sqr-chip .sqr-confirm { flex-wrap: wrap; overflow-wrap: anywhere; }
.sqr-chip-remove { border: 0; background: transparent; color: var(--dsw-alias-label-secondary); font: inherit; padding: 2px 8px 2px 4px; cursor: pointer; }
.sqr-chip-remove:hover { color: var(--dsw-alias-state-error-primary); }
.sqr-chip-permission { align-self: stretch; flex: none; border: 0; border-left: 1px solid var(--dsw-alias-border-l1); background: transparent; font: inherit; font-size: 11px; color: var(--dsw-alias-label-secondary); padding: 3px 7px; cursor: pointer; }
.sqr-chip-permission:hover, .sqr-chip-permission[aria-expanded=true] { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-brand-primary); }
.sqr-chip-permission[data-state=pending], .sqr-permission-status[data-state=pending] { color: var(--dsw-alias-brand-primary); }
.sqr-chip-permission[data-state=rejected], .sqr-permission-status[data-state=rejected] { color: var(--dsw-alias-state-error-primary); }
.sqr-permissions { padding: 12px 16px; background: var(--dsw-alias-bg-layer-1); border-bottom: 1px solid var(--dsw-alias-border-l1); overflow-y: auto; overflow-wrap: anywhere; }
.sqr-permission-head, .sqr-permission-actions { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.sqr-permission-actions { align-items: end; }
.sqr-permission-head .sqr-ghost-button { margin-left: auto; }
.sqr-permission-status { font-size: 12px; color: var(--dsw-alias-label-secondary); }
.sqr-permission-body, .sqr-permission-values > div { display: flex; flex-direction: column; gap: 6px; }
.sqr-permission-body { gap: 10px; margin-top: 8px; }
.sqr-permission-values { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 155px), 1fr)); gap: 10px; }
.sqr-permission-actions .sqr-field { flex: 1 1 180px; }
.sqr-permissions button:disabled { cursor: default; opacity: .55; }
.sqr-permissions .sqr-field-label { font-size: 12px; }
.sqr-full-access, .sqr-permission-conflict { display: grid; gap: 5px; padding: 9px 11px; border: 1px solid var(--dsw-alias-state-error-primary); border-radius: 8px; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font-size: 12px; line-height: 1.5; overflow-wrap: anywhere; }
.sqr-full-access strong, .sqr-permission-conflict strong { color: var(--dsw-alias-state-error-primary); }
.sqr-full-access .sqr-check { cursor: pointer; }
.sqr-receipt .sqr-permission-conflict { flex: 1 0 100%; box-sizing: border-box; min-width: 0; }
.sqr-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--dsw-alias-state-idle-primary); display: inline-block; }
.sqr-dot-running { background: var(--dsw-alias-brand-primary); }
.sqr-dot-error { background: var(--dsw-alias-state-error-primary); }
.sqr-add { margin: 0; min-width: 0; padding: 10px 16px; border: 0; border-bottom: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-1); display: flex; flex-direction: column; gap: 8px; }
.sqr-fork { grid-column: 1 / -1; min-width: 0; }
.sqr-fork-source, .sqr-fork-input { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.sqr-fork-source [role=group] { display: flex; padding: 2px; background: var(--dsw-alias-bg-layer-2); border-radius: 7px; }
.sqr-fork-source button { color: inherit; background: transparent; border: 0; border-radius: 5px; padding: 5px 9px; cursor: pointer; font: inherit; font-size: 12px; }
.sqr-fork-source button[aria-pressed=true] { background: var(--dsw-alias-bg-base); color: var(--dsw-alias-brand-primary); box-shadow: 0 1px 3px #0001; font-weight: 600; }
.sqr-fork-body { display: grid; gap: 8px; margin-top: 8px; padding: 12px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 9px; background: var(--dsw-alias-bg-base); font-size: 12px; line-height: 1.5; overflow-wrap: anywhere; }
.sqr-fork-input { align-items: flex-end; }
.sqr-fork-input .sqr-field { min-width: 0; flex: 1 1 170px; }
.sqr-fork-body .sqr-check { flex-wrap: nowrap; }
.sqr-fork-preview { display: flex; flex-wrap: wrap; gap: 4px 12px; color: var(--dsw-alias-brand-primary); }
.sqr-fork-notice { color: var(--dsw-alias-label-secondary); }
.sqr-add:has(.sqr-fork-body) { scroll-padding-bottom: 58px; }
.sqr-add:has(.sqr-fork-body) > .sqr-create-actions { position: sticky; bottom: -10px; padding: 8px 0 10px; background: var(--dsw-alias-bg-base); border-top: 1px solid var(--dsw-alias-border-l1); }
.sqr-add, .sqr-permissions { overflow-y: auto; min-height: min(128px, 35%); }
.sqr-add > * { flex: none; }
.sqr-add-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
.sqr-model-picker { min-width: 0; grid-column: 1 / -1; padding: 10px 12px; border-radius: 10px; background: var(--dsw-alias-bg-layer-2); }
.sqr-model-panel .sqr-model-picker { margin: 10px 0; }
.sqr-model-fields { display: grid; grid-template-columns: repeat(auto-fit,minmax(min(100%, 148px),1fr)); gap: 8px 12px; }
.sqr-model-fields .sqr-input { text-overflow: ellipsis; min-width: 0; }
.sqr-model-meta { display: flex; gap: 5px 12px; flex-wrap: wrap; align-items: center; margin-top: 8px; }
.sqr-model-meta .sqr-field-note { font-size: 11px; }
.sqr-model-meta .sqr-action { font-size: 12px; }
.sqr-model-panel .sqr-actions { justify-content: flex-end; }
.sqr-field { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.sqr-field-label { font-size: 11px; color: var(--dsw-alias-label-secondary); }
.sqr-field-note { font-size: 10px; line-height: 1.35; color: var(--dsw-alias-label-secondary); overflow-wrap: anywhere; }
.sqr-field:has([data-field$="-cwd"]) .sqr-field-note { font-size: 11px; }
@container sqr-panel (width > 375px) {
  .sqr-add-grid .sqr-field:has([data-field=member-cwd]) { grid-column: span 2; }
}
.sqr-add-state { display: flex; flex-direction: column; gap: 8px; }
.sqr-input, .sqr-textarea { width: 100%; box-sizing: border-box; border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font: inherit; padding: 7px 9px; outline: none; }
.sqr-input:focus, .sqr-textarea:focus { border-color: var(--dsw-alias-brand-primary); }
.sqr-field .sqr-input[aria-invalid=true] { border-color: var(--dsw-alias-state-error-primary); }
.sqr-textarea { resize: none; min-height: 38px; max-height: 160px; }
.sqr-brief { min-height: 54px; }
.sqr-button { border: 1px solid var(--dsw-alias-brand-primary); background: var(--dsw-alias-brand-primary); color: var(--dsw-alias-label-primary-foreground, #fff); border-radius: 8px; padding: 7px 14px; font: inherit; cursor: pointer; }
.sqr-button:disabled { opacity: .5; cursor: default; }
.sqr-ghost-button { border: 1px solid var(--dsw-alias-border-l1); background: transparent; color: var(--dsw-alias-label-primary); border-radius: 8px; padding: 6px 10px; font: inherit; font-size: 12px; cursor: pointer; }
.sqr-ghost-button:hover { background: var(--dsw-alias-bg-layer-2); }
.sqr-offline { margin: 8px 16px 0; padding: 6px 10px; border-radius: 8px; border: 1px dashed var(--dsw-alias-border-l1); color: var(--dsw-alias-label-secondary); font-size: 12px; }
.sqr-transcript { position: relative; flex: 1; min-height: 0; container: sqr-transcript / size; isolation: isolate; overflow: hidden; }
.sqr-messages { position: absolute; inset: 0; overflow-y: auto; }
.sqr-message-flow { position: relative; box-sizing: border-box; min-height: 100%; padding: 14px 16px; display: flex; flex-direction: column; gap: 10px; }
.sqr-transcript:has(.sqr-message-nav) .sqr-message-flow { padding-left: 44px; }
.sqr-message-nav { position: absolute; inset: 0 auto 0 10px; width: 28px; display: flex; align-items: center; pointer-events: none; }
.sqr-nav-track {
  position: relative; width: 100%; max-height: min(420px, 100% - 24px); padding: 6px 0; box-sizing: border-box;
  overflow-y: auto; scrollbar-width: none; overscroll-behavior: contain; pointer-events: auto;
}
.sqr-nav-track::-webkit-scrollbar { display: none; }
.sqr-nav-mark {
  display: flex; align-items: center; width: 100%; height: 10px; padding: 0; border: 0;
  background: transparent; cursor: pointer; color: var(--dsw-alias-border-l4, var(--dsw-alias-label-secondary));
}
.sqr-nav-mark::before {
  content: ''; width: 20px; height: 2px; border-radius: 2px; background-color: currentColor;
  transform-origin: left; transform: scaleX(.6); transition: transform .14s, background-color .14s;
}
.sqr-nav-mark:is(:hover, :focus-visible) { color: var(--dsw-alias-label-secondary); }
.sqr-nav-mark:is(:hover, :focus-visible)::before { transform: scaleX(.9); }
.sqr-nav-mark[aria-current] { color: var(--dsw-alias-label-primary); }
.sqr-nav-mark[aria-current]::before { transform: scaleX(1); }
.sqr-nav-mark:focus-visible, .sqr-to-bottom:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary, #4b81ff); outline-offset: -2px; }
.sqr-nav-preview, .sqr-to-bottom {
  box-sizing: border-box; position: absolute; color: var(--dsw-alias-label-primary);
  border: 1px solid var(--sqr-line, var(--dsw-alias-border-l1)); box-shadow: var(--dsw-elevation-panel, 0 3px 14px #0002);
}
.sqr-nav-preview {
  left: calc(100% + 8px); transform: translateY(-50%); width: min(300px, 100cqi - 56px); max-height: min(100px, 100cqh);
  background: var(--sqr-solid, var(--dsw-alias-bg-layer-1, Canvas)); border-radius: 12px; padding: 10px 12px; overflow: hidden;
}
.sqr-nav-preview strong { display: block; white-space: nowrap; text-overflow: ellipsis; overflow: hidden; font-weight: 600; line-height: 18px; }
.sqr-nav-preview div {
  margin-top: 4px; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); white-space: pre-line;
  display: -webkit-box; overflow: hidden; overflow-wrap: anywhere; -webkit-box-orient: vertical; -webkit-line-clamp: 3;
}
.sqr-to-bottom {
  bottom: 16px; right: 16px; display: grid; place-items: center; width: 34px; height: 34px;
  border-radius: 50%; padding: 0; cursor: pointer;
  background: var(--sqr-solid, var(--dsw-alias-button-floating-fill, var(--dsw-alias-bg-layer-1, Canvas)));
}
.sqr-to-bottom:hover { background: var(--sqr-raised, var(--dsw-alias-button-floating-hover, var(--dsw-alias-bg-layer-2))); }
@container sqr-transcript (max-width: 480px) {
  .sqr-message-nav { left: 5px; width: 24px; }
  .sqr-transcript:has(.sqr-message-nav) .sqr-message-flow { padding-inline: 32px 10px; }
  .sqr-nav-mark::before { width: 17px; }
  .sqr-to-bottom { right: 10px; bottom: 10px; }
}
@media (pointer: coarse) { .sqr-nav-mark { height: 24px; } }
@media (prefers-reduced-motion: reduce) { .sqr-nav-mark::before { transition: none; } }
.sqr-message { box-sizing: border-box; max-width: 78%; border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px; background: var(--dsw-alias-bg-layer-1); padding: 8px 10px; align-self: flex-start; }
.sqr-mine { align-self: flex-end; background: var(--dsw-alias-bg-layer-2); }
.sqr-system { align-self: center; max-width: 92%; background: transparent; border-style: dashed; color: var(--dsw-alias-label-secondary); font-size: 12px; }
.sqr-message-meta { display: flex; flex-wrap: wrap; overflow-wrap: anywhere; align-items: baseline; gap: 6px; margin-bottom: 3px; font-size: 11px; color: var(--dsw-alias-label-secondary); }
.sqr-message-from { font-weight: 600; color: var(--dsw-alias-label-primary); }
.sqr-message-role { opacity: .8; }
.sqr-message-time { margin-left: auto; }
.sqr-message-text { white-space: pre-wrap; word-break: break-word; line-height: 1.5; }
.sqr-md-toggle { cursor: pointer; font: inherit; font-size: 11px; padding: 2px 4px; border: 0; border-radius: 4px; color: var(--dsw-alias-label-secondary); background: transparent; }
.sqr-md-toggle:is(:hover, :focus-visible) { color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-layer-2); }
.sqr-markdown { white-space: normal; word-break: normal; overflow-wrap: anywhere; line-height: 1.65; }
.sqr-markdown :is(p, ul, ol, blockquote, pre, .sqr-table-scroll, .sqr-literal) { margin: .7em 0; }
.sqr-markdown :is(h1, h2, h3, h4, h5, h6) { margin: 1em 0 .4em; font-size: 1em; font-weight: 650; line-height: 1.4; }
.sqr-markdown h1 { font-size: 1.45em; }
.sqr-markdown h2 { font-size: 1.28em; }
.sqr-markdown h3 { font-size: 1.12em; }
.sqr-markdown :is(ul, ol) { padding-inline-start: 1.7em; }
.sqr-markdown li > :is(ul, ol), .sqr-markdown li + li { margin-top: .2em; }
.sqr-markdown li:has(> input[type=checkbox]) { list-style: none; }
.sqr-markdown input[type=checkbox] { margin: 0 .45em 0 -1.5em; vertical-align: middle; }
.sqr-markdown blockquote { padding-inline-start: .85em; border-inline-start: 3px solid var(--dsw-alias-border-l1); color: var(--dsw-alias-label-secondary); }
.sqr-file-link { appearance: none; display: inline; max-width: 100%; padding: 0; border: 0; background: transparent; cursor: pointer; font: inherit; text-align: inherit; overflow-wrap: anywhere; }
.sqr-markdown a, .sqr-file-link { color: var(--dsw-alias-link, var(--dsw-alias-brand-primary)); text-decoration: underline; text-underline-offset: .18em; }
.sqr-file-link:is(:hover, :focus-visible) { text-decoration-thickness: 2px; }
.sqr-markdown hr { border: 0; border-top: 1px solid var(--dsw-alias-border-l1); margin: 1em 0; }
.sqr-markdown code { font: .93em/1.55 var(--ds-font-family-code, ui-monospace, monospace); }
.sqr-markdown :not(pre) > code { white-space: pre-wrap; padding: .1em .3em; border-radius: 4px; background: var(--dsw-alias-markdown-inline-code, var(--dsw-alias-bg-layer-2)); }
.sqr-markdown pre, .sqr-table-scroll { overflow-x: auto; border: 1px solid var(--dsw-alias-border-l1); border-radius: 7px; background: var(--dsw-alias-bg-base); }
.sqr-markdown pre { padding: .75em 1em; white-space: pre; overflow-wrap: normal; tab-size: 4; }
.sqr-markdown table { width: 100%; border-collapse: collapse; line-height: 1.45; overflow-wrap: normal; }
.sqr-markdown :is(th, td) { padding: .45em .75em; border-bottom: 1px solid var(--dsw-alias-border-l1); vertical-align: top; }
.sqr-markdown th { background: var(--dsw-alias-bg-layer-2); font-weight: 600; }
.sqr-markdown tbody tr:last-child td { border-bottom: 0; }
.sqr-markdown :is(li, blockquote) > :first-child, .sqr-markdown > :first-child { margin-top: 0; }
.sqr-markdown :is(li, blockquote) > :last-child, .sqr-markdown > :last-child { margin-bottom: 0; }
.sqr-literal { white-space: pre-wrap; overflow-wrap: anywhere; }
.sqr-receipts { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 6px; }
.sqr-receipt { font-size: 10px; line-height: 1; padding: 3px 6px; border-radius: 999px; border: 1px solid var(--dsw-alias-border-l1); color: var(--dsw-alias-label-secondary); }
.sqr-receipt-running { border-color: var(--dsw-alias-brand-primary); color: var(--dsw-alias-brand-primary); }
.sqr-groups { display: flex; flex-direction: column; gap: 6px; margin-top: 6px; }
.sqr-group { border-left: 2px solid var(--dsw-alias-border-l1); padding-left: 6px; }
.sqr-group-head { font-size: 10px; color: var(--dsw-alias-label-secondary); margin-bottom: 2px; }
.sqr-receipt { display: inline-flex; align-items: center; gap: 5px; flex-wrap: wrap; max-width: 100%; border-radius: 12px; font-size: 11px; line-height: 1.4; overflow-wrap: anywhere; }
.sqr-progress { font-variant-numeric: tabular-nums; }
.sqr-shared { padding: 2px 5px; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); border-radius: 5px; }
.sqr-progress:empty { display: none; }
.sqr-receipt:has(.sqr-inspection) { flex-basis: 100%; padding: 6px 8px; }
.sqr-receipt:has(> .sqr-native-failure) { padding: 7px 9px; }
.sqr-native-failure { display: block; flex-basis: 100%; min-width: 0; font-size: 12px; line-height: 1.55; }
.sqr-native-failure code { display: inline-block; max-width: 100%; }
.sqr-native-failure > span { display: block; color: var(--dsw-alias-label-primary); }
.sqr-inspection { flex-basis: 100%; display: grid; gap: 5px; padding: 8px; border-radius: 8px; color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-base); font-size: 12px; min-width: 0; }
.sqr-check, .sqr-actions { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
.sqr-check { font-size: 12px; }
.sqr-actions [aria-pressed=true] { border-color: var(--dsw-alias-brand-primary); color: var(--dsw-alias-brand-primary); }
.sqr-receipt:has(.sqr-interaction) { flex-basis: 100%; padding: 7px; }
.sqr-interaction, .sqr-questions { display: grid; min-width: 0; gap: 8px; }
.sqr-interaction { flex-basis: 100%; box-sizing: border-box; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); padding: 10px; border-radius: 8px; font-size: 13px; line-height: 1.55; white-space: pre-wrap; }
.sqr-interaction, .sqr-command-review { grid-template-columns: minmax(0, 1fr); }
.sqr-command-review { display: grid; gap: 5px; overflow-wrap: anywhere; }
.sqr-command-text, .sqr-approval-scope { min-width: 0; white-space: pre-wrap; overflow-wrap: anywhere; max-height: 45vh; overflow: auto; }
.sqr-command-text { padding: 8px 10px; border-radius: 6px; background: var(--dsw-alias-bg-layer-2); font: 12px/1.55 ui-monospace, monospace; user-select: text; }
.sqr-between { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
.sqr-receipt-exec { opacity: .7; font-family: ui-monospace, monospace; }
.sqr-receipt-cancelling { border-style: dashed; }
.sqr-uncertain { color: var(--dsw-alias-state-error-primary); }
.sqr-action { border: 1px solid var(--dsw-alias-border-l1); background: transparent; color: inherit; border-radius: 999px; font: inherit; font-size: 10px; line-height: 1; padding: 2px 6px; cursor: pointer; }
.sqr-action:disabled { opacity: .5; cursor: default; }
.sqr-confirm { display: inline-flex; align-items: center; gap: 4px; padding: 0 6px; font-size: 11px; color: var(--dsw-alias-label-secondary); }
.sqr-reply { color: var(--dsw-alias-label-secondary); }
.sqr-form-error { color: var(--dsw-alias-state-error-primary); font-size: 12px; }
.sqr-mode { min-width: 120px; }
.sqr-receipt-replied { border-color: var(--dsw-alias-state-success-primary); color: var(--dsw-alias-state-success-primary); }
.sqr-receipt-failed { border-color: var(--dsw-alias-state-error-primary); color: var(--dsw-alias-state-error-primary); }
.sqr-stream { border-style: dashed; }
.sqr-stream .sqr-message-text::after { content: '▍'; margin-left: 2px; color: var(--dsw-alias-brand-primary); animation: sqr-blink 1s steps(2, start) infinite; }
@keyframes sqr-blink { 0%, 49% { opacity: 1; } 50%, 100% { opacity: 0; } }
.sqr-composer { border-top: 1px solid var(--dsw-alias-border-l1); padding: 10px 16px 14px; display: flex; flex-direction: column; gap: 8px; background: var(--dsw-alias-bg-base); }
.sqr-editor-wrap { display: flex; flex-direction: column; gap: 8px; }
.sqr-editor { box-sizing: border-box; min-height: 38px; max-height: 160px; overflow-y: auto; border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font: inherit; padding: 7px 9px; outline: none; white-space: pre-wrap; word-break: break-word; line-height: 1.6; }
.sqr-editor:focus { border-color: var(--dsw-alias-brand-primary); }
.sqr-editor:empty::before { content: attr(data-placeholder); color: var(--dsw-alias-label-secondary); }
.sqr-token { display: inline-block; padding: 0 5px; margin: 0 1px; border-radius: 6px; color: var(--dsw-alias-brand-primary); background: color-mix(in srgb, currentColor 12%, transparent); font-weight: 500; white-space: nowrap; }
.sqr-token-stale { color: var(--dsw-alias-state-error-primary); text-decoration: line-through; }
.sqr-editor-wrap { position: relative; }
.sqr-options { position: absolute; left: 0; right: 0; bottom: 100%; z-index: 5; margin: 0 0 4px; padding: 4px; list-style: none; max-height: 180px; overflow-y: auto; border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; background: var(--dsw-alias-bg-base); box-shadow: 0 6px 18px rgba(0, 0, 0, .12); }
.sqr-option { display: flex; align-items: baseline; gap: 8px; padding: 5px 8px; border-radius: 6px; cursor: pointer; }
.sqr-option-active { background: var(--dsw-alias-bg-layer-2); }
.sqr-option-handle { font-weight: 600; color: var(--dsw-alias-brand-primary); }
.sqr-option-name, .sqr-option-role { color: var(--dsw-alias-label-secondary); font-size: 12px; }
.sqr-composer-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; }
.sqr-composer-actions .sqr-hint { flex: 1 1 200px; overflow-wrap: anywhere; }
.sqr-send-actions { margin-left: auto; display: flex; align-items: center; gap: 12px; }
.sqr-single-round { display: inline-flex; align-items: center; gap: 6px; min-height: 30px; color: var(--dsw-alias-label-primary); font-size: 12px; cursor: pointer; }
.sqr-single-round input { margin: 0; width: 15px; height: 15px; accent-color: var(--dsw-alias-brand-primary); cursor: inherit; }
.sqr-message-meta .sqr-badge { margin-top: 0; }
.sqr-composer-actions .sqr-button { flex: none; }
.sqr-hint { color: var(--dsw-alias-label-secondary); font-size: 11px; }
.sqr-warn { color: var(--dsw-alias-state-error-primary); }
.sqr-empty { padding: 12px; color: var(--dsw-alias-label-secondary); line-height: 1.6; }
.sqr-muted { color: var(--dsw-alias-label-secondary); }
.sqr-center { flex: 1; display: flex; align-items: center; justify-content: center; color: var(--dsw-alias-label-secondary); padding: 24px; text-align: center; }
.sqr-probe-open { flex: none; margin: 8px; white-space: nowrap; }
.sqr-probe { box-sizing: border-box; width: min(460px, calc(100vw - 24px)); max-height: calc(100dvh - 32px); margin: auto; padding: 18px 20px; overflow: auto; background: var(--dsw-alias-bg-base, Canvas); color: inherit; border: 1px solid var(--dsw-alias-border-l1); border-radius: 14px; box-shadow: 0 16px 60px #0002; }
.sqr-probe::backdrop { background: #12151c52; }
.sqr-probe-title { margin: 0; font-size: 16px; font-weight: 600; }
.sqr-probe h3 { font-size: 12px; font-weight: 500; letter-spacing: .04em; margin: 18px 0 5px; color: var(--dsw-alias-label-secondary); }
.sqr-probe dl { padding: 0; margin: 0; }
.sqr-probe p { font-size: 12px; line-height: 1.6; margin: 12px 0; }
.sqr-probe-line { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; padding: 9px 0; border-bottom: 1px solid var(--dsw-alias-border-l1); }
.sqr-probe-line dd { margin: 0; text-align: right; font-variant-numeric: tabular-nums; }
.sqr-probe-line[data-health=unknown] dd { color: var(--dsw-alias-label-secondary); }
.sqr-probe-line dd::before { content: ''; display: inline-block; width: 6px; height: 6px; border-radius: 50%; background: currentColor; vertical-align: 2px; margin-right: 6px; }
.sqr-probe-line[data-health=ok] dd::before { background: #219663; }
.sqr-probe-line[data-health=attention] dd::before { background: #da8412; }
.sqr-probe-warning { padding: 8px 12px; border-inline-start: 2px solid #da8412; background: var(--dsw-alias-bg-layer-2); }
.sqr-archives-button { text-align: left; flex: none; padding: 8px 10px; border: 1px solid var(--dsw-alias-border-l1); background: transparent; border-radius: 8px; font: inherit; color: inherit; cursor: pointer; white-space: nowrap; margin-bottom: 6px; }
.sqr-history { display: flex; flex-direction: column; height: 100%; min-height: 0; }
.sqr-history-toolbar,.sqr-history-line { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; }
.sqr-history-toolbar { padding: 8px 16px 12px; border-bottom: 1px solid var(--dsw-alias-border-l1); }
.sqr-history-toolbar small,.sqr-history-line time { margin-left: auto; }
.sqr-history-toolbar [aria-pressed=true],.sqr-archives-button[aria-pressed=true] { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-brand-primary); font-weight: 600; }
.sqr-history-scroll { min-height: 0; flex: 1; overflow: auto; padding: 8px 18px 24px; }
.sqr-history-list { padding: 0 0 0 7px; margin: 0; list-style: none; }
.sqr-history-row { padding: 10px 0 12px 18px; border-left: 1px solid var(--dsw-alias-border-l1); position: relative; overflow-wrap: anywhere; font-size: 13px; }
.sqr-history-row::before { content: ''; width: 7px; height: 7px; background: var(--dsw-alias-label-tertiary,currentColor); border-radius: 50%; position: absolute; left: -4px; top: 18px; }
.sqr-history-message::before { background: var(--dsw-alias-brand-primary,currentColor); }
.sqr-history-warning .sqr-history-kind { color: var(--dsw-alias-state-error-primary); }
.sqr-history-line time,.sqr-history-seq,.sqr-history-links,.sqr-archive-row time { font-size: 11px; color: var(--dsw-alias-label-secondary); }
.sqr-history-kind { font-size: 12px; }
.sqr-history-trigger { white-space: pre-wrap; padding: 8px 10px; margin: 8px 0; line-height: 1.65; background: var(--dsw-alias-bg-layer-2); border-radius: 8px; }
.sqr-history-body { margin: 7px 0; white-space: pre-wrap; line-height: 1.65; font-size: 14px; }
.sqr-history-actions:not(:empty) { margin: 5px 0; }
.sqr-history-actions code { color: var(--dsw-alias-label-secondary); font-size: 11px; }
.sqr-history-links summary { cursor: pointer; width: fit-content; }
.sqr-history-links dl { display: grid; grid-template-columns: max-content 1fr; gap: 4px 12px; padding: 9px; border-radius: 8px; background: var(--dsw-alias-bg-layer-2); }
.sqr-history-links dd { margin: 0; font-family: ui-monospace,monospace; }
.sqr-archive-row { width: 100%; font: inherit; color: inherit; cursor: pointer; display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 8px; padding: 14px; margin: 6px 0; background: transparent; border-radius: 10px; border: 1px solid var(--dsw-alias-border-l1); text-align: left; overflow-wrap: anywhere; }
.sqr-archive-row:hover,.sqr-archives-button:hover { background: var(--dsw-alias-bg-layer-2); }
.sqr-queue-review { flex: none; margin: 6px 16px; padding: 10px 12px; line-height: 1.6; border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px; background: var(--dsw-alias-bg-layer-2); overflow-wrap: anywhere; }
.sqr-queue-review ol { padding-left: 20px; max-height: 165px; overflow-y: auto; }
.sqr-queue-review li { white-space: pre-wrap; }
.sqr-queue-review p { margin: 6px 0; }
@container sqr-panel (max-width: 800px) {
  .sqr-sidebar { width: 168px; }
  .sqr-sidebar-title { display: none; }
  .sqr-sidebar-head { justify-content: space-between; }
  .sqr-add-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .sqr-message { max-width: 92%; }
}
@container sqr-panel (max-width: 640px) {
  .sqr-fork-input .sqr-field { flex-basis: 100%; }
  .sqr-fork-input .sqr-ghost-button { width: 100%; }
  .sqr-sidebar { grid-area: 1 / 1 / 2 / -1; width: auto; display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: center; border-right: 0; border-bottom: 1px solid var(--dsw-alias-border-l1); }
  .sqr-sidebar-head { padding: 8px 4px; }
  .sqr-sidebar-toggle svg { transform: rotate(90deg); }
  .sqr-tools-open { right: 5px; top: 6px; }
  .sqr-header > .sqr-sidebar-toggle { margin-right: 0; }
  .sqr-main > .sqr-sidebar-toggle { margin: 6px 0 0 4px; }
  .sqr-sidebar:has(.sqr-probe-open) { grid-template-columns: auto minmax(0, 1fr) auto; }
  .sqr-probe-open { grid-row: 1; grid-column: 3; }
  .sqr-probe-line { flex-wrap: wrap; gap: 4px; }
  .sqr-room-list { flex-direction: row; padding: 6px; overflow-x: auto; }
  .sqr-room { white-space: nowrap; }
  .sqr-sidebar .sqr-empty { padding: 0; }
  .sqr-sidebar .sqr-empty .sqr-muted, .sqr-sidebar .sqr-empty br { display: none; }
  .sqr-create { grid-column: 1 / -1; grid-row: 2; }
  .sqr-main { grid-area: 2 / 1 / -1 / -1; }
  .sqr-header { padding: 10px 12px 6px; gap: 6px; }
  .sqr-subtitle { display: none; }
  .sqr-header-actions { flex-shrink: 1; }
  .sqr-add, .sqr-permissions, .sqr-members, .sqr-composer { padding-inline: 12px; }
}
@container sqr-panel (max-width: 375px) {
  .sqr-add-grid { grid-template-columns: minmax(0, 1fr); }
  .sqr-create-actions { flex-wrap: wrap; }
}
@container sqr-panel (max-width: 570px) {
  /* Only the title row needs room for the right sidebar button. */
  .sqr-header:has(> .sqr-tools-open) { padding-right: 12px; }
  .sqr-header:has(> .sqr-tools-open) .sqr-header-title { margin-right: 34px; flex-basis: calc(100% - 70px); }
  .sqr-header:has(> .sqr-tools-open) .sqr-header-actions { flex-basis: 100%; }
}
${SKIN_CSS}
`
