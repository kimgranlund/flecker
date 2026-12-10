import type { Player } from '@flecker/core';
import { h } from './dom.js';

/**
 * The Graph panel (FR-091): passes in execution order with what each reads and writes, the
 * particle set it draws, its program, the offscreen targets with their sizes and formats,
 * and whether each simulation stepped on the last frame.
 */
export function graphPanel(player: Player): {
  el: HTMLElement;
  refresh(): void;
  dispose(): void;
} {
  const el = h('div', { class: 'panel', 'data-panel': 'graph' });
  const sleep = new Map<string, HTMLElement>();
  const refresh = () => {
    sleep.clear();
    el.replaceChildren();
    const info = player.debug.inspect();
    if (!info) {
      el.append(h('p', { class: 'muted' }, 'Waiting for the scene to compile…'));
      return;
    }
    const { ir } = info;
    const list = h('ol', { class: 'passes' });
    for (const pass of ir.passes) {
      const state = pass.state ? ir.states.find((s) => s.id === pass.state) : undefined;
      const awake = state ? h('span', { class: 'badge', 'data-out': 'awake' }) : null;
      if (state && awake) sleep.set(state.name, awake);
      const io = [
        pass.reads.length ? `reads ${pass.reads.join(', ')}` : '',
        pass.writes.length ? `writes ${pass.writes.join(', ')}` : '',
      ].filter(Boolean);
      list.append(
        h(
          'li',
          { 'data-pass': pass.id, 'data-kind': pass.kind },
          h(
            'div',
            { class: 'row' },
            h('code', {}, pass.id),
            h('span', { class: 'kind' }, pass.kind),
            awake,
          ),
          pass.set &&
            h(
              'div',
              { class: 'muted' },
              `${pass.set} · ${(pass.count ?? 0).toLocaleString()} points`,
            ),
          io.length > 0 && h('div', { class: 'io' }, io.join(' · ')),
          pass.program && h('div', { class: 'muted' }, `program ${pass.program}`),
        ),
      );
    }
    el.append(h('p', { class: 'muted' }, `${ir.passes.length} passes in order`), list);
    if (ir.targets.length > 0) {
      el.append(
        h('p', { class: 'muted' }, 'Targets'),
        h(
          'ul',
          { class: 'changed' },
          ...ir.targets.map((t) =>
            h('li', { 'data-target': t.id }, h('code', {}, t.id), `${t.size}² ${t.format}`),
          ),
        ),
      );
    }
    if (ir.states.length > 0) {
      el.append(
        h('p', { class: 'muted' }, 'Simulation state'),
        h(
          'ul',
          { class: 'changed' },
          ...ir.states.map((s) =>
            h(
              'li',
              { 'data-state': s.id },
              h('code', {}, s.id),
              `${s.set} · ${s.count.toLocaleString()} × 2 vec4`,
            ),
          ),
        ),
      );
    }
    update(true);
  };
  let last = 0;
  const update = (force = false) => {
    const now = performance.now();
    if (!force && now - last < 250) return;
    last = now;
    for (const [name, badge] of sleep) {
      const on = player.awake[name] === true;
      badge.textContent = on ? 'awake' : 'asleep';
      badge.dataset.on = String(on);
    }
  };
  const off = player.on('frame', () => update());
  return { el, refresh, dispose: off };
}
