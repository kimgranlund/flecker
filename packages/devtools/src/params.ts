import type { Param, ParamInfo, Player } from '@flecker/core';
import { fmt, h } from './dom.js';

type Set = (value: unknown) => void;

/** A control for one param: an element, and a way to show a value set elsewhere. */
interface Control {
  readonly el: HTMLElement;
  show(value: unknown): void;
}

const num = (v: unknown): number => (typeof v === 'number' ? v : Number(v));
const scalar = (p: Param, key: 'min' | 'max'): number | undefined => {
  const v = (p as { min?: unknown; max?: unknown })[key];
  return typeof v === 'number' ? v : undefined;
};

// A number field, with a slider beside it when the param has a range.
function numberControl(p: Param, set: Set, step: number | 'any'): Control {
  const min = scalar(p, 'min');
  const max = scalar(p, 'max');
  const range =
    min !== undefined && max !== undefined
      ? h('input', {
          type: 'range',
          min,
          max,
          step: step === 'any' ? (max - min) / 200 : step,
          oninput: () => set(Number(range?.value)),
        })
      : null;
  const field = h('input', {
    type: 'number',
    step,
    min,
    max,
    onchange: () => set(Number(field.value)),
  });
  const unit = p.type === 'angle' ? '°' : ((p as { unit?: string }).unit ?? '');
  return {
    el: h('span', { class: 'row' }, range, field, unit && h('span', { class: 'unit' }, unit)),
    show(v) {
      field.value = fmt(num(v));
      if (range) range.value = String(v);
    },
  };
}

function vecControl(set: Set, n: number): Control {
  const fields = Array.from({ length: n }, () =>
    h('input', {
      type: 'number',
      step: 'any',
      onchange: () => set(fields.map((f) => Number(f.value))),
    }),
  );
  return {
    el: h('span', { class: 'row vec' }, ...fields),
    show(v) {
      const a = v as number[];
      fields.forEach((f, i) => {
        f.value = fmt(a[i] ?? 0);
      });
    },
  };
}

function colorControl(set: Set): Control {
  let alpha = '';
  const pick = h('input', { type: 'color', oninput: () => set(pick.value + alpha) });
  const hex = h('code', {});
  return {
    el: h('span', { class: 'row' }, pick, hex),
    show(v) {
      const s = String(v);
      const long =
        s.length === 4 || s.length === 5 ? `#${[...s.slice(1)].map((c) => c + c).join('')}` : s;
      pick.value = long.slice(0, 7);
      alpha = long.slice(7, 9);
      hex.textContent = s;
    },
  };
}

function control(info: ParamInfo, set: Set): Control {
  const p = info.param;
  switch (p.type) {
    case 'float':
    case 'angle':
      return numberControl(p, set, 'any');
    case 'int':
    case 'count':
      return numberControl(p, set, 1);
    case 'vec2':
    case 'vec3':
    case 'vec4':
      return vecControl(set, Number(p.type.slice(3)));
    case 'color':
      return colorControl(set);
    case 'bool': {
      const box = h('input', { type: 'checkbox', onchange: () => set(box.checked) });
      return {
        el: box,
        show: (v) => {
          box.checked = v === true;
        },
      };
    }
    case 'enum': {
      const sel = h(
        'select',
        { onchange: () => set(sel.value) },
        ...p.values.map((v) => h('option', { value: String(v) }, String(v))),
      );
      return {
        el: sel,
        show: (v) => {
          sel.value = String(v);
        },
      };
    }
    case 'text': {
      const field = h('input', { type: 'text', onchange: () => set(field.value) });
      return {
        el: field,
        show: (v) => {
          field.value = String(v);
        },
      };
    }
    default: {
      // Refs (plugins chosen by name) are shown, not edited here.
      const code = h('code', {});
      const name = (v: unknown) => (v as { name?: string } | null)?.name ?? JSON.stringify(v);
      return {
        el: code,
        show: (v) => {
          code.textContent = name(v);
        },
      };
    }
  }
}

/** The group a path belongs to: everything before its last dot. */
const groupOf = (path: string) => path.slice(0, path.lastIndexOf('.'));

/**
 * The Params panel (FR-090): one control per param of the current scene, grouped by scene
 * path, built from the schemas `player.debug.inspect()` returns. Edits go through
 * `player.params.set`; a value changed elsewhere (a preset, a script) shows here too.
 */
export function paramsPanel(player: Player): { el: HTMLElement; refresh(): void; dispose(): void } {
  const el = h('div', { class: 'panel', 'data-panel': 'params' });
  let unsubs: (() => void)[] = [];
  const clear = () => {
    for (const u of unsubs) u();
    unsubs = [];
  };
  const refresh = () => {
    clear();
    const info = player.debug.inspect();
    const open = new Set(
      [...el.querySelectorAll('details[open]')].map((d) => (d as HTMLElement).dataset.group),
    );
    const first = el.childElementCount === 0;
    el.replaceChildren();
    if (!info) {
      el.append(h('p', { class: 'muted' }, 'Waiting for the scene to compile…'));
      return;
    }
    const groups = new Map<string, ParamInfo[]>();
    for (const p of info.params) {
      if (p.param.hidden) continue;
      const g = groupOf(p.path);
      groups.set(g, [...(groups.get(g) ?? []), p]);
    }
    for (const [group, list] of groups) {
      const details = h(
        'details',
        { 'data-group': group, open: first || open.has(group) },
        h('summary', {}, group),
      );
      for (const p of list) {
        const set: Set = (v) => player.params.set(p.path as never, v as never);
        const c = control(p, set);
        c.show(player.params.get(p.path as never) ?? p.value);
        unsubs.push(player.params.subscribe(p.path as never, (v) => c.show(v)));
        const label = p.param.label ?? p.path.slice(group.length + 1);
        details.append(
          h(
            'label',
            { class: 'param', 'data-path': p.path, 'data-type': p.param.type, title: p.path },
            h(
              'span',
              { class: 'name' },
              label,
              p.structural && h('span', { class: 'badge' }, 'rebuilds'),
            ),
            c.el,
          ),
        );
      }
      el.append(details);
    }
  };
  return { el, refresh, dispose: clear };
}
