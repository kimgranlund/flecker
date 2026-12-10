import { describe, expect, it } from 'vitest';
import type { ParamEntry } from '../src/compile/compile.js';
import { p } from '../src/params/builders.js';
import type { Param } from '../src/params/types.js';
import { ParamStore } from '../src/runtime/params.js';

function host(ready = true) {
  const log: string[] = [];
  const entries = new Map<string, ParamEntry>();
  const add = (path: string, param: Param) =>
    entries.set(path, {
      param,
      value: param.default,
      bindings: [],
      target: null,
      key: path,
    } as never);
  add('passes.0.look.alpha', p.float(0.5, { min: 0, max: 1 }));
  add('passes.0.look.color', p.color('#ffffff'));
  add('passes.1.size', p.int(128, { min: 8, structural: true }));
  let live = ready;
  const store = new ParamStore({
    entries: () => (live ? entries : null),
    apply: (path) => log.push(`apply ${path}`),
    restructure: () => log.push('restructure'),
    warn: (path, m) => log.push(`warn ${path}: ${m}`),
    error: (path, m) => log.push(`error ${path}: ${m}`),
    sceneName: () => 'acme/hero',
  });
  return { store, log, entries, compile: () => (live = true) };
}

describe('presets (FR-063)', () => {
  it('saves every value with the scene name and loads it back in one batch', () => {
    const a = host();
    a.store.set('passes.0.look.alpha', 0.25);
    a.store.set('passes.1.size', 64);
    const preset = JSON.parse(JSON.stringify(a.store.toJSON()));
    expect(preset).toEqual({
      version: 1,
      scene: 'acme/hero',
      params: {
        'passes.0.look.alpha': 0.25,
        'passes.0.look.color': '#ffffff',
        'passes.1.size': 64,
      },
    });
    const b = host();
    b.store.load(JSON.stringify(preset));
    expect(b.store.get('passes.0.look.alpha')).toBe(0.25);
    expect(b.store.get('passes.1.size')).toBe(64);
    expect(b.log.filter((l) => l === 'restructure')).toHaveLength(1);
    expect(b.log.filter((l) => l.startsWith('warn') || l.startsWith('error'))).toEqual([]);
  });

  it('warns and skips unknown paths, rejects bad values and bad presets', () => {
    const a = host();
    a.store.load({ version: 1, scene: 'other', params: { 'x.y': 1, 'passes.0.look.alpha': 'no' } });
    expect(a.log).toEqual([
      'warn params.load: preset is for scene "other", not "acme/hero"',
      'warn x.y: preset path "x.y" is not in this scene; skipped',
      expect.stringMatching(/^error passes\.0\.look\.alpha/),
    ]);
    expect(a.store.get('passes.0.look.alpha')).toBe(0.5);
    a.store.load('{');
    a.store.load({ version: 2, params: {} } as never);
    expect(a.log.slice(-2)).toEqual([
      expect.stringMatching(/^error params\.load: invalid preset JSON/),
      expect.stringMatching(/^error params\.load: expected a preset/),
    ]);
  });

  it('queues sets made before the scene compiles', () => {
    const a = host(false);
    a.store.set('passes.0.look.alpha', 0.1);
    a.store.load({ version: 1, params: { 'passes.1.size': 32 } });
    expect(a.log).toEqual([]);
    expect([...(a.store.takePending() ?? [])]).toEqual([
      ['passes.0.look.alpha', 0.1],
      ['passes.1.size', 32],
    ]);
    expect(a.store.takePending()).toBeNull();
    a.compile();
    expect([...a.store.changed().keys()]).toEqual(['passes.0.look.alpha', 'passes.1.size']);
  });
});
