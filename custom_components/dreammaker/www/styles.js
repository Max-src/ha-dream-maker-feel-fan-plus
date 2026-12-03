/**
 * The card's own layout and look. Controls (controls.js) and the two fan
 * drawings (fan-visual-*.js) bring their own styles; the card puts them all in
 * its shadow root once.
 *
 * Theming: --dm-accent-color (default: the theme's primary colour) can be set
 * by a theme or card-mod; text on it uses the theme's --text-primary-color.
 */

export const cardStyles = `
  :host { display:block; }
  [hidden] { display:none !important; }
  ha-card { overflow:hidden; height:100%; box-sizing:border-box; }
  .wrap { --dm-accent:var(--dm-accent-color, var(--primary-color, #48aaeb)); --dm-on-accent:var(--text-primary-color, #fff);
    padding:16px; display:flex; flex-direction:column; gap:12px; container-type:inline-size; }
  .wrap.offline .visual { filter:grayscale(1); opacity:.6; }

  .head { display:flex; align-items:center; gap:10px; min-width:0; }
  .dot { width:9px; height:9px; border-radius:50%; background:#7a8089; flex:0 0 auto; }
  .dot.on { background:#4ac36b; box-shadow:0 0 7px #4ac36b88; }
  .name { font-size:1.15rem; font-weight:600; color:var(--primary-text-color); flex:1 1 auto;
    overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
  .sub { font-size:.8rem; color:var(--secondary-text-color); flex:0 0 auto; }

  .stage { display:flex; gap:14px; align-items:center; flex-wrap:wrap; }
  /* no wrap when stacked: a wrapping column sizes the readout's height as if
     its values were in one column, leaving a gap under it */
  .layout-stacked .stage { flex-direction:column; flex-wrap:nowrap; align-items:stretch; }
  .visual { flex:0 0 auto; display:flex; justify-content:center; cursor:pointer; }
  .visual.notap { cursor:default; }
  .layout-stacked .visual { --dm-3d-height:260px; }
  .layout-side .visual { --dm-3d-height:190px; width:190px; }

  .readout { flex:1 1 150px; display:grid; grid-template-columns:repeat(2, minmax(0, 1fr)); gap:4px 8px; }
  /* stacked: the stage is a column, where a flex-basis would become a height */
  .layout-stacked .readout { flex:0 0 auto; display:flex; flex-wrap:wrap; }
  .layout-stacked .stat { flex:1 0 auto; }
  /* the settings gear takes only its own width, so it stays on the values' line */
  .layout-stacked .stat.icon { flex:0 0 auto; }
  .stat { display:flex; flex-direction:column; align-items:flex-start; min-width:0; padding:4px 6px; margin:0;
    border:none; border-radius:8px; background:none; font:inherit; text-align:left; }
  /* readout_opens_controls: a value is a button that reaches (or shows) its controls */
  .stat.tappable { cursor:pointer; -webkit-tap-highlight-color:transparent; transition:background .2s; }
  @media (hover:hover) { .stat.tappable:hover { background:var(--secondary-background-color); } }
  .stat.tappable:focus-visible { outline:2px solid var(--dm-accent); outline-offset:1px; }
  .stat[aria-expanded="true"] { background:color-mix(in srgb, var(--dm-accent) 10%, transparent); }
  .stat[aria-expanded="true"] .k { color:var(--dm-accent); }
  .stat .v { font-size:1.35rem; font-weight:600; color:var(--primary-text-color); line-height:1.15; max-width:100%;
    overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
  .stat .k { font-size:.72rem; color:var(--secondary-text-color); }
  .stat .v ha-icon { --mdc-icon-size:26px; color:var(--secondary-text-color); display:block; }
  .stat[aria-expanded="true"] .v ha-icon { color:var(--dm-accent); }

  /* quick buttons: a button group (controls.js) sharing the line's width, so they
     read as actions, not values. The settings gear ends the line, as a round icon. */
  .quick { grid-column:1 / -1; flex:1 0 100%; display:flex; align-items:center; gap:8px; padding:4px 0 0; }
  .quick-btns { flex:1 1 auto; min-width:0; }
  .quick-btns .dm-btns { flex-wrap:nowrap; }
  .quick .stat { flex:0 0 auto; width:40px; height:40px; padding:0; border-radius:50%; justify-content:center; align-items:center; }
  .quick .stat .k { display:none; }

  .row { position:relative; isolation:isolate; display:flex; flex-direction:column; gap:6px; }
  /* reached from its readout value: a soft wash of the accent behind the row
     that fades away, and its title in the accent for a moment (no outline) */
  .row::before { content:""; position:absolute; z-index:-1; inset:-6px -8px; border-radius:14px; pointer-events:none;
    background:color-mix(in srgb, var(--dm-accent) 9%, transparent); opacity:0; }
  .row.flash::before { animation:dm-wash 1.2s ease-out; }
  .row.flash .label { animation:dm-title 1.2s ease-out; }
  @keyframes dm-wash { 0% { opacity:0; } 15% { opacity:1; } 100% { opacity:0; } }
  @keyframes dm-title { 0%, 40% { color:var(--dm-accent); } 100% { color:var(--secondary-text-color); } }
  .label { font-size:.8rem; color:var(--secondary-text-color); display:flex; justify-content:space-between; gap:8px; }
  .osc-line { display:flex; gap:6px; flex-wrap:wrap; align-items:center; }
  .osc-line:has(.s-icon) { justify-content:center; gap:10px; }
  .osc-line:has(.s-icon) > .dm-btns { flex:0 1 auto; }
  .osc-line > .dm-btns:first-child:not(:only-child) { flex:0 0 auto; }
  .osc-line > .dm-btns:last-child { flex:1 1 220px; }
  .note { font-size:.72rem; color:var(--secondary-text-color); }
  .note:empty { display:none; }

  .fault { padding:9px 12px; border-radius:10px; font-size:.84rem; background:#c6282822; color:#e2574a;
    display:flex; align-items:center; gap:8px; }
  .fault ha-icon { --mdc-icon-size:20px; }

  /* a narrow card (a phone column): tighter buttons, so that labels fit
     (a button never cuts its label short: its row wraps instead) */
  @container (max-width: 360px) {
    .wrap .dm-btn { padding:7px 6px; gap:4px; font-size:.8rem; }
    .wrap .stat .v { font-size:1.2rem; }
  }

  @media (prefers-reduced-motion: reduce) {
    * { transition:none !important; }
    .row.flash::before, .row.flash .label { animation:none; }
  }
`;
