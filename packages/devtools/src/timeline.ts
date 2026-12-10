import type { Player } from '@flecker/core';
import { fmt, h } from './dom.js';

/**
 * The Timeline panel: play and pause, a scrubber over elapsed time (it seeks), the scene
 * time, and each phase's progress. Readouts refresh at most ten times a second.
 */
export function timelinePanel(player: Player): {
  el: HTMLElement;
  refresh(): void;
  dispose(): void;
} {
  const play = h('button', {
    type: 'button',
    'data-action': 'play',
    onclick: () => {
      if (player.state === 'running') player.pause();
      else player.play();
      update(true);
    },
  });
  const scrub = h('input', {
    type: 'range',
    min: 0,
    step: 0.01,
    'data-action': 'seek',
    oninput: () => {
      player.seek(Number(scrub.value));
      update(true);
    },
  });
  const elapsed = h('code', { 'data-out': 'elapsed' });
  const time = h('code', { 'data-out': 'time' });
  const tier = h('code', { 'data-out': 'tier' });
  const phases = h('div', { class: 'phases' });
  const bars = new Map<string, HTMLProgressElement>();
  const el = h(
    'div',
    { class: 'panel', 'data-panel': 'timeline' },
    h('div', { class: 'row' }, play, scrub),
    h(
      'dl',
      { class: 'readout' },
      h('dt', {}, 'elapsed'),
      h('dd', {}, elapsed),
      h('dt', {}, 'scene time'),
      h('dd', {}, time),
      h('dt', {}, 'tier'),
      h('dd', {}, tier),
    ),
    h('p', { class: 'muted' }, 'Phases'),
    phases,
  );
  let last = 0;
  const update = (force = false) => {
    const now = performance.now();
    if (!force && now - last < 100) return;
    last = now;
    const c = player.clock;
    play.textContent = player.state === 'running' ? 'Pause' : 'Play';
    // The scrubber reaches past the last phase and grows as time does.
    const max = Math.max(30, Math.ceil(c.end + 5), Math.ceil(c.elapsed * 1.25));
    if (Number(scrub.max) !== max) scrub.max = String(max);
    // Leave the scrubber alone while it is being dragged.
    if ((el.getRootNode() as Document | ShadowRoot).activeElement !== scrub)
      scrub.value = String(c.elapsed);
    elapsed.textContent = `${fmt(c.elapsed)} s`;
    time.textContent = `${fmt(c.time)} s`;
    tier.textContent = player.tier;
    for (const [name, v] of Object.entries(c.phases)) {
      let bar = bars.get(name);
      if (!bar) {
        bar = h('progress', { max: 1 });
        bars.set(name, bar);
        phases.append(
          h(
            'label',
            { class: 'param', 'data-phase': name },
            h('span', { class: 'name' }, name),
            bar,
          ),
        );
      }
      bar.value = v;
    }
  };
  const off = [player.on('frame', () => update()), player.on('scene', () => update(true))];
  const refresh = () => {
    bars.clear();
    phases.replaceChildren();
    update(true);
  };
  return {
    el,
    refresh,
    dispose: () => {
      for (const f of off) f();
    },
  };
}
