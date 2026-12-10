// The overlay's own styles, scoped by its shadow root (devtools spec; ADR-0025 keeps Nowind
// page-only). Dark, compact, system fonts; numbers in monospace.
export const STYLE = `
:host { all: initial; }
.shell {
  position: fixed; top: var(--flecker-devtools-top, 12px); right: var(--flecker-devtools-right, 12px);
  z-index: 2147483000;
  width: min(400px, calc(100vw - 24px)); max-height: calc(100vh - var(--flecker-devtools-top, 12px) - 12px);
  display: flex; flex-direction: column;
  font: 12px/1.4 system-ui, sans-serif; color: #e7e7ee;
  background: rgb(20 20 28 / 0.94); border: 1px solid #3a3a4a; border-radius: 10px;
  box-shadow: 0 8px 28px rgb(0 0 0 / 0.45); overflow: hidden;
  backdrop-filter: blur(8px);
}
header { display: flex; align-items: center; gap: 8px; padding: 8px 10px; border-bottom: 1px solid #2c2c3a; }
nav { display: flex; flex-wrap: wrap; gap: 2px; flex: 1; }
button {
  font: inherit; color: inherit; background: #2a2a38; border: 1px solid #3a3a4a;
  border-radius: 6px; padding: 3px 8px; cursor: pointer;
}
button:hover { background: #34344a; }
button:focus-visible, input:focus-visible, select:focus-visible, textarea:focus-visible, summary:focus-visible {
  outline: 2px solid #8ab4ff; outline-offset: 1px;
}
[role=tab] { background: transparent; border-color: transparent; padding: 3px 6px; }
[role=tab][aria-selected=true] { background: #34344a; border-color: #4a4a5e; }
.fold { width: 26px; padding: 3px 0; }
.fold::before { content: '–'; }
[data-collapsed] .fold::before { content: '+'; }
[data-collapsed] .body, [data-collapsed] .status, [data-collapsed] nav { display: none; }
/* Collapsed, it shrinks to a small labelled button in its corner. */
.shell[data-collapsed] { width: auto; }
[data-collapsed] header { border-bottom: 0; }
.label { display: none; font-weight: 600; }
[data-collapsed] .label { display: inline; }
.body { overflow: auto; padding: 4px 10px 10px; }
details { border-bottom: 1px solid #2c2c3a; padding: 4px 0; }
summary { cursor: pointer; color: #a9a9c0; font-family: ui-monospace, monospace; font-size: 11px; padding: 2px 0; }
.param { display: grid; grid-template-columns: 38% 1fr; align-items: center; gap: 6px; padding: 2px 0; }
.name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.badge { margin-left: 4px; font-size: 10px; color: #ffcf7a; border: 1px solid #6b5527; border-radius: 4px; padding: 0 3px; }
.row { display: flex; align-items: center; gap: 4px; min-width: 0; }
.vec input { width: 0; flex: 1; }
input, select, textarea {
  font: 11px ui-monospace, monospace; color: inherit; background: #15151e;
  border: 1px solid #3a3a4a; border-radius: 4px; padding: 2px 4px; min-width: 0;
}
input[type=range] { flex: 1; padding: 0; accent-color: #8ab4ff; }
input[type=number] { width: 64px; }
input[type=color] { width: 28px; height: 20px; padding: 0; }
input[type=checkbox] { justify-self: start; accent-color: #8ab4ff; }
textarea { width: 100%; box-sizing: border-box; margin-top: 6px; resize: vertical; }
code { font: 11px ui-monospace, monospace; color: #c9c9da; }
.unit { color: #8a8aa0; }
.muted { color: #8a8aa0; margin: 8px 0 4px; }
.readout { display: grid; grid-template-columns: auto 1fr; gap: 2px 10px; margin: 8px 0; }
.readout dd { margin: 0; }
progress { width: 100%; accent-color: #8ab4ff; }
.changed { list-style: none; padding: 0; margin: 0; }
.changed li { display: flex; justify-content: space-between; align-items: center; gap: 6px; padding: 2px 0; }
.status { margin: 0; padding: 6px 10px; border-top: 1px solid #2c2c3a; color: #8a8aa0; min-height: 1.4em; }
.status[data-kind=error] { color: #ff8a8a; }
.status[data-kind=warn] { color: #ffcf7a; }
[data-panel=glsl].shell { width: min(620px, calc(100vw - 24px)); }
.passes { list-style: none; padding: 0; margin: 0; }
.passes li { padding: 5px 0; border-bottom: 1px solid #2c2c3a; }
.kind { color: #8ab4ff; font-size: 11px; }
.io { font: 11px ui-monospace, monospace; color: #c9c9da; overflow-wrap: anywhere; }
.badge[data-on=true] { color: #8fe3a8; border-color: #2f6b45; }
.badge[data-on=false] { color: #8a8aa0; border-color: #3a3a4a; }
table.times { width: 100%; border-collapse: collapse; margin-top: 6px; font-variant-numeric: tabular-nums; }
.times th, .times td { text-align: left; padding: 2px 4px; border-bottom: 1px solid #2c2c3a; font-weight: normal; }
.times td:last-child, .times th:last-child { text-align: right; }
pre.glsl { margin: 6px 0 0; font: 11px/1.45 ui-monospace, monospace; white-space: pre; overflow: auto; max-height: 60vh; background: #15151e; border: 1px solid #3a3a4a; border-radius: 4px; padding: 4px 0; }
.glsl .line { display: block; padding: 0 6px; }
.glsl .line[data-plugin] { background: rgb(138 180 255 / 0.06); box-shadow: inset 2px 0 #4a6aa8; }
.glsl .n { color: #5a5a70; margin-right: 10px; user-select: none; }
.glsl .use { display: block; padding: 2px 6px; color: #8ab4ff; background: rgb(138 180 255 / 0.12); }
.glsl [data-error].use { color: #ff8a8a; background: rgb(255 120 120 / 0.14); }
.glsl [data-error].line { box-shadow: inset 2px 0 #ff8a8a; }
`;
