import type { Player } from '@flecker/core';
import { h } from './dom.js';

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * The Presets panel (FR-092): export the current params as preset JSON (`params.toJSON`),
 * download it, load one back (`params.load`), and list the params that differ from the
 * scene's own values, each with a reset. Those values are taken the first time a scene's
 * param is seen and kept across its structural rebuilds; a different scene starts afresh.
 */
export function presetsPanel(player: Player): {
  el: HTMLElement;
  refresh(): void;
  dispose(): void;
} {
  const text = h('textarea', { rows: 8, spellcheck: false, 'data-out': 'preset' });
  const changed = h('ul', { class: 'changed', 'data-out': 'changed' });
  const exportNow = () => {
    text.value = JSON.stringify(player.params.toJSON(), null, 2);
  };
  const download = () => {
    exportNow();
    const preset = player.params.toJSON();
    const name = `${(preset.scene ?? 'scene').replace(/[^\w-]+/g, '-')}-preset.json`;
    const url = URL.createObjectURL(new Blob([text.value], { type: 'application/json' }));
    h('a', { href: url, download: name }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  let scene: string | undefined;
  const authored = new Map<string, unknown>();
  const refresh = () => {
    const info = player.debug.inspect();
    changed.replaceChildren();
    if (!info) return;
    const name = player.params.toJSON().scene;
    if (name !== scene) {
      scene = name;
      authored.clear();
    }
    for (const p of info.params) {
      if (!authored.has(p.path)) authored.set(p.path, p.value);
      const base = authored.get(p.path);
      const value = player.params.get(p.path as never);
      if (same(value, base)) continue;
      changed.append(
        h(
          'li',
          { 'data-path': p.path },
          h('code', {}, p.path),
          h(
            'button',
            {
              type: 'button',
              title: `Reset to ${JSON.stringify(base)}`,
              onclick: () => {
                player.params.set(p.path as never, base as never);
                refresh();
              },
            },
            'Reset',
          ),
        ),
      );
    }
    if (changed.childElementCount === 0)
      changed.append(h('li', { class: 'muted' }, 'As the scene sets them'));
  };
  const el = h(
    'div',
    { class: 'panel', 'data-panel': 'presets' },
    h(
      'div',
      { class: 'row' },
      h('button', { type: 'button', 'data-action': 'export', onclick: exportNow }, 'Export'),
      h('button', { type: 'button', 'data-action': 'download', onclick: download }, 'Download'),
      h(
        'button',
        {
          type: 'button',
          'data-action': 'load',
          onclick: () => {
            player.params.load(text.value);
            refresh();
          },
        },
        'Load',
      ),
    ),
    text,
    h('p', { class: 'muted' }, 'Changed from the scene'),
    changed,
  );
  return { el, refresh, dispose: () => {} };
}
