import type { Player } from '@flecker/core';
import { fmt, h } from './dom.js';

/**
 * The Perf panel (FR-091): frames per second and the mean frame interval from `frame`
 * events, the tier, and per-pass GPU milliseconds while timing is switched on
 * (`player.debug.timePasses`, ADR-0034). Timing is off until the box is ticked, and
 * `dispose` switches it off again.
 */
export function perfPanel(player: Player): {
  el: HTMLElement;
  refresh(): void;
  dispose(): void;
} {
  const fps = h('code', { 'data-out': 'fps' });
  const interval = h('code', { 'data-out': 'interval' });
  const tier = h('code', { 'data-out': 'tier' });
  const note = h('p', { class: 'muted', 'data-out': 'gpu-note' });
  const rows = h('tbody', {});
  const total = h('code', { 'data-out': 'gpu-total' });
  let timing = false;
  const toggle = h('input', {
    type: 'checkbox',
    'data-action': 'timing',
    onchange: () => {
      timing = player.debug.timePasses(toggle.checked);
      const refused = toggle.checked && !timing;
      if (refused) toggle.checked = false;
      note.textContent = refused
        ? 'GPU timing is not available here (needs EXT_disjoint_timer_query_webgl2).'
        : '';
      showTimes();
    },
  });
  const el = h(
    'div',
    { class: 'panel', 'data-panel': 'perf' },
    h(
      'dl',
      { class: 'readout' },
      h('dt', {}, 'fps'),
      h('dd', {}, fps),
      h('dt', {}, 'frame'),
      h('dd', {}, interval),
      h('dt', {}, 'tier'),
      h('dd', {}, tier),
    ),
    h('label', { class: 'row' }, toggle, 'Time each pass on the GPU'),
    note,
    h(
      'table',
      { class: 'times' },
      h('thead', {}, h('tr', {}, h('th', {}, 'pass'), h('th', {}, 'GPU ms'))),
      rows,
      h('tfoot', {}, h('tr', {}, h('th', {}, 'total'), h('td', {}, total))),
    ),
  );
  const cells = new Map<string, HTMLElement>();
  const showTimes = () => {
    const times = player.debug.passTimes();
    if (times.size === 0) {
      cells.clear();
      rows.replaceChildren();
    }
    let sum = 0;
    for (const [id, ms] of times) {
      let cell = cells.get(id);
      if (!cell) {
        cell = h('td', {});
        cells.set(id, cell);
        rows.append(h('tr', { 'data-pass': id }, h('td', {}, h('code', {}, id)), cell));
      }
      cell.textContent = fmt(ms);
      sum += ms;
    }
    total.textContent = times.size > 0 ? fmt(sum) : '–';
  };
  // Frame rate over a sliding second of frame events.
  let windowStart = 0;
  let frames = 0;
  let lastAt = 0;
  let intervals = 0;
  const onFrame = () => {
    const now = performance.now();
    if (lastAt > 0) intervals += now - lastAt;
    lastAt = now;
    frames++;
    if (windowStart === 0) windowStart = now;
    const span = now - windowStart;
    if (span < 500) return;
    fps.textContent = fmt(Math.round((frames * 10000) / span) / 10);
    interval.textContent = `${fmt(intervals / Math.max(1, frames - 1))} ms`;
    tier.textContent = player.tier;
    if (timing) showTimes();
    windowStart = now;
    frames = 0;
    intervals = 0;
    lastAt = now;
  };
  const off = player.on('frame', onFrame);
  const refresh = () => {
    cells.clear();
    rows.replaceChildren();
    tier.textContent = player.tier;
    if (!fps.textContent) fps.textContent = '–';
    if (!interval.textContent) interval.textContent = '–';
    showTimes();
  };
  return {
    el,
    refresh,
    dispose: () => {
      off();
      if (timing) player.debug.timePasses(false);
      timing = false;
    },
  };
}
