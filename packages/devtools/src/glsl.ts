import type { Player } from '@flecker/core';
import { h } from './dom.js';

interface Entry {
  readonly start: number;
  readonly end: number;
  readonly path: string;
  readonly plugin: string;
}

/** `passes[1].layers[0]` and `passes.1.layers.0` name the same place. */
const norm = (path: string) => path.replace(/\[(\d+)\]/g, '.$1');

/** Does an error at `error` concern the plugin use at `use`? */
const concerns = (error: string, use: string) =>
  error === use || error.startsWith(`${use}.`) || use.startsWith(`${error}.`);

/**
 * The GLSL panel (FR-091): the generated source of each program, vertex or fragment, with
 * line numbers. Lines are marked by the plugin use they came from (the program's source
 * map), with a label where each use starts; uses named by an `error` event are marked too,
 * with the message.
 */
export function glslPanel(player: Player): {
  el: HTMLElement;
  refresh(): void;
  dispose(): void;
} {
  const pick = h('select', { 'data-action': 'program', onchange: () => render() });
  let stage: 'vertex' | 'fragment' = 'fragment';
  const stages = (['vertex', 'fragment'] as const).map((s) =>
    h(
      'button',
      {
        type: 'button',
        role: 'tab',
        'data-stage': s,
        onclick: () => {
          stage = s;
          render();
        },
      },
      s,
    ),
  );
  const code = h('pre', { class: 'glsl', 'data-out': 'glsl' });
  const el = h(
    'div',
    { class: 'panel', 'data-panel': 'glsl' },
    h('div', { class: 'row' }, pick, ...stages),
    code,
  );
  const errors: { path: string; message: string }[] = [];

  const render = () => {
    for (const b of stages) b.setAttribute('aria-selected', String(b.dataset.stage === stage));
    const info = player.debug.inspect();
    const program = info?.ir.programs.find((p) => p.id === pick.value);
    code.replaceChildren();
    if (!program) return;
    const source = stage === 'vertex' ? program.vertex : program.fragment;
    const map: readonly Entry[] =
      (stage === 'vertex' ? program.vertexSourceMap : program.sourceMap) ?? [];
    const lines = source.split('\n');
    const width = String(lines.length).length;
    for (let i = 0; i < lines.length; i++) {
      const n = i + 1;
      // The innermost plugin use that holds this line.
      let use: Entry | undefined;
      for (const e of map)
        if (e.start <= n && n <= e.end && (!use || e.end - e.start < use.end - use.start)) use = e;
      const failed = use && errors.find((x) => concerns(norm(x.path), norm(use.path)));
      for (const e of map)
        if (e.start === n) {
          const bad = errors.find((x) => concerns(norm(x.path), norm(e.path)));
          code.append(
            h(
              'span',
              {
                class: 'use',
                'data-plugin': e.plugin,
                'data-path': e.path,
                'data-error': bad ? '' : undefined,
                title: bad?.message,
              },
              `${e.plugin} · ${e.path}${bad ? ` · ${bad.message}` : ''}`,
            ),
          );
        }
      code.append(
        h(
          'span',
          {
            class: 'line',
            'data-line': n,
            'data-plugin': use?.plugin,
            'data-path': use?.path,
            'data-error': failed ? '' : undefined,
          },
          h('span', { class: 'n' }, String(n).padStart(width)),
          `${lines[i]}\n`,
        ),
      );
    }
  };

  const refresh = () => {
    const info = player.debug.inspect();
    const keep = pick.value;
    pick.replaceChildren();
    if (!info) return render();
    for (const program of info.ir.programs) {
      const users = info.ir.passes.filter((p) => p.program === program.id);
      const label = users.map((p) => `${p.id} ${p.kind}`).join(', ') || program.id;
      pick.append(h('option', { value: program.id }, label));
    }
    // Keep the program shown across rebuilds; otherwise open one with plugin code in it.
    if (info.ir.programs.some((p) => p.id === keep)) pick.value = keep;
    else {
      const first = info.ir.programs.find((p) => p.sourceMap.length > 0) ?? info.ir.programs[0];
      if (first) pick.value = first.id;
    }
    render();
  };

  const off = player.on('error', (e) => {
    errors.push({ path: e.path, message: e.message });
    if (errors.length > 20) errors.shift();
    if (el.isConnected) render();
  });
  return { el, refresh, dispose: off };
}
