// @flecker/devtools: a dev-only overlay generated from what a player already knows (devtools
// spec, FR-090 – FR-092). Plain DOM in a shadow root with its own styles, no framework and
// no Nowind (ADR-0025); it reads the player through `player.debug` and the `scene` event
// (ADR-0034) and makes no GL calls.
import type { Player } from '@flecker/core';
import { h } from './dom.js';
import { glslPanel } from './glsl.js';
import { graphPanel } from './graph.js';
import { paramsPanel } from './params.js';
import { perfPanel } from './perf.js';
import { presetsPanel } from './presets.js';
import { STYLE } from './style.js';
import { timelinePanel } from './timeline.js';

/** A panel of the overlay. */
export type PanelName = 'params' | 'timeline' | 'presets' | 'graph' | 'perf' | 'glsl';

/** Options for `attachDevtools`. */
export interface DevtoolsOptions {
  /** Element the overlay is added to. Default `document.body`. */
  readonly parent?: HTMLElement;
  /** Panel shown first. Default `params`. */
  readonly panel?: PanelName;
  /** Start collapsed to the tab bar. Default `false`. */
  readonly collapsed?: boolean;
  /**
   * Where the overlay sits, as CSS lengths from the viewport's top and right edges. Default
   * `12px` each. Sets `--flecker-devtools-top` and `--flecker-devtools-right` on the host element,
   * which a page may also set in its own CSS.
   */
  readonly position?: { readonly top?: string; readonly right?: string };
}

/** What `attachDevtools` returns. */
export interface Devtools {
  /** The overlay's host element; its panels are in an open shadow root. */
  readonly element: HTMLElement;
  /** Show a panel. */
  show(panel: PanelName): void;
  /** Remove the overlay and every listener it added. Safe to call twice. */
  detach(): void;
}

const TITLES: Record<PanelName, string> = {
  params: 'Params',
  timeline: 'Timeline',
  presets: 'Presets',
  graph: 'Graph',
  perf: 'Perf',
  glsl: 'GLSL',
};

/**
 * Attach the devtools overlay to `player`: a Params panel generated from the scene's param
 * schemas (FR-090), a Timeline panel, a Presets panel that exports and loads preset JSON
 * (FR-092), and Graph, Perf and GLSL panels for the pass graph, per-pass GPU time and the
 * generated shaders (FR-091). Panels rebuild when a new compile becomes current. Costs nothing until called,
 * and nothing after `detach`.
 *
 * @example
 * ```ts
 * import { attachDevtools } from '@flecker/devtools';
 * if (location.search.includes('devtools')) attachDevtools(player);
 * ```
 */
export function attachDevtools(player: Player, options: DevtoolsOptions = {}): Devtools {
  const host = h('div', { 'data-flecker-devtools': '' });
  const { top, right } = options.position ?? {};
  if (top) host.style.setProperty('--flecker-devtools-top', top);
  if (right) host.style.setProperty('--flecker-devtools-right', right);
  const root = host.attachShadow({ mode: 'open' });
  const panels = {
    params: paramsPanel(player),
    timeline: timelinePanel(player),
    presets: presetsPanel(player),
    graph: graphPanel(player),
    perf: perfPanel(player),
    glsl: glslPanel(player),
  };
  const names = Object.keys(panels) as PanelName[];
  const tabs = names.map((name) =>
    h(
      'button',
      { type: 'button', role: 'tab', 'data-tab': name, onclick: () => show(name) },
      TITLES[name],
    ),
  );
  const status = h('p', { class: 'status', role: 'status', 'data-out': 'status' });
  const body = h('div', { class: 'body' });
  const fold = h('button', {
    type: 'button',
    class: 'fold',
    'aria-label': 'Collapse',
    onclick: () => {
      const shut = shell.toggleAttribute('data-collapsed');
      fold.setAttribute('aria-label', shut ? 'Expand' : 'Collapse');
    },
  });
  const shell = h(
    'section',
    {
      class: 'shell',
      'aria-label': 'Flecker devtools',
      'data-collapsed': options.collapsed,
    },
    h(
      'header',
      {},
      h('span', { class: 'label' }, 'Devtools'),
      h('nav', { role: 'tablist' }, ...tabs),
      fold,
    ),
    body,
    status,
  );
  root.append(h('style', {}, STYLE), shell);

  let current: PanelName = options.panel ?? 'params';
  function show(name: PanelName): void {
    current = name;
    shell.dataset.panel = name;
    for (const t of tabs) t.setAttribute('aria-selected', String(t.dataset.tab === name));
    panels[name].refresh();
    body.replaceChildren(panels[name].el);
  }
  const off = [
    player.on('scene', () => panels[current].refresh()),
    player.on('error', (e) => {
      status.textContent = `${e.path}: ${e.message}`;
      status.dataset.kind = 'error';
    }),
    player.on('warn', (w) => {
      status.textContent = `${w.path}: ${w.message}`;
      status.dataset.kind = 'warn';
    }),
  ];
  show(current);
  (options.parent ?? document.body).append(host);

  let attached = true;
  return {
    element: host,
    show,
    detach() {
      if (!attached) return;
      attached = false;
      for (const f of off) f();
      for (const p of Object.values(panels)) p.dispose();
      host.remove();
    },
  };
}
