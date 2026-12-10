import { describe, expect, it } from 'vitest';
import type { ParamEntry } from '../src/compile/compile.js';
import { compile } from '../src/compile/compile.js';
import { defineLayer, screen } from '../src/define/define.js';
import { Registry } from '../src/define/registry.js';
import { type Issue, resolveValues } from '../src/define/resolve.js';
import { defineScene } from '../src/define/scene.js';
import { p } from '../src/params/builders.js';
import { coerce } from '../src/params/coerce.js';
import type { Param, ParamSchema } from '../src/params/types.js';
import { ParamStore } from '../src/runtime/params.js';

// Seeded PRNG (ADR-0008): failures reproduce from the seed.
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const schema: ParamSchema = {
  f: p.float(1, { min: -2, max: 2 }),
  i: p.int(3, { min: 0, max: 10 }),
  b: p.bool(true),
  v2: p.vec2([0, 0], { min: -1, max: 1 }),
  v3: p.vec3([0, 0, 0]),
  v4: p.vec4([0, 0, 0, 1], { min: [0, 0, 0, 0], max: [1, 1, 1, 1] }),
  c: p.color('#5E8484'),
  ca: p.color('#5E848480', { alpha: true }),
  e: p.enum(['a', 'b', 'c'], 'a'),
  a: p.angle(45, { min: 0, max: 360 }),
  n: p.count(4, { min: 1, max: 100 }),
};

function randomValue(r: () => number): unknown {
  const pick = <T>(xs: T[]): T => xs[Math.floor(r() * xs.length)] as T;
  const num = () =>
    pick([
      r() * 1e6 - 5e5,
      r() * 4 - 2,
      0,
      -0,
      Number.NaN,
      Number.POSITIVE_INFINITY,
      -1e308,
      1e-320,
    ]);
  return pick<() => unknown>([
    num,
    () => Math.floor(r() * 20) - 5,
    () => r() > 0.5,
    () =>
      pick([
        '',
        'a',
        'b',
        'c',
        'd',
        '#fff',
        '#5E8484',
        '#5E848480',
        '#ggg',
        'red',
        '#12345',
        '#1234567',
      ]),
    () => Array.from({ length: Math.floor(r() * 6) }, num),
    () => null,
    () => undefined,
    () => ({}),
    () => ({ name: 'x/y' }),
    () => Symbol('s'),
    () => 10n,
  ])();
}

/** A value is valid for a param if coercing it again changes nothing. */
function valid(param: Param, value: unknown): boolean {
  const r = coerce(param, value);
  return r.ok && !r.clamped && JSON.stringify(r.value) === JSON.stringify(value);
}

describe('param fuzz (FR-064)', () => {
  it('coerce never throws and only ever returns valid values', () => {
    const r = mulberry32(1);
    for (let n = 0; n < 20000; n++) {
      const param = Object.values(schema)[Math.floor(r() * Object.keys(schema).length)] as Param;
      const value = randomValue(r);
      const out = coerce(param, value);
      if (out.ok) expect(valid(param, out.value), `${param.type} ← ${String(value)}`).toBe(true);
      else expect(typeof out.reason).toBe('string');
    }
  });

  it('resolveValues always yields a complete, valid value set', () => {
    const r = mulberry32(2);
    for (let n = 0; n < 2000; n++) {
      const overrides: Record<string, unknown> = {};
      for (const key of [...Object.keys(schema), 'extra'])
        if (r() < 0.5) overrides[key] = randomValue(r);
      const errors: Issue[] = [];
      const warnings: Issue[] = [];
      const v = resolveValues(schema, overrides, 'passes.0', errors, warnings);
      for (const [key, param] of Object.entries(schema))
        expect(valid(param, v[key]), key).toBe(true);
      for (const e of [...errors, ...warnings]) expect(e.path.startsWith('passes.0.')).toBe(true);
    }
  });

  it('ParamStore.set keeps every stored value valid and reports instead of throwing', () => {
    const r = mulberry32(3);
    const entries = new Map<string, ParamEntry>();
    for (const [key, param] of Object.entries(schema)) {
      entries.set(`passes.0.${key}`, {
        param,
        value: param.default,
        bindings: [],
        target: null,
        key,
      });
    }
    let reports = 0;
    const store = new ParamStore({
      entries: () => entries,
      apply: () => {},
      restructure: () => {},
      warn: () => reports++,
      error: () => reports++,
      sceneName: () => undefined,
    });
    const paths = [...entries.keys(), 'passes.0.nope', '', 'passes'];
    for (let n = 0; n < 20000; n++) {
      store.set(paths[Math.floor(r() * paths.length)] as string, randomValue(r));
    }
    for (const e of entries.values()) expect(valid(e.param, e.value), e.key).toBe(true);
    expect(reports).toBeGreaterThan(0);
  });

  it('a plugin with an invalid default is skipped with an error, not drawn', () => {
    const bad = defineLayer({
      name: 'test/bad-default',
      params: { c: p.color('red'), f: p.float(5, { max: 2 }) },
      glsl: 'vec4 $fn(vec2 p) { return vec4($p.c * $p.f, 1.0); }',
    });
    const out = compile(defineScene({ passes: [screen(bad())] }), new Registry());
    expect(out.ir.passes).toEqual([]);
    expect(out.errors.map((e) => e.path)).toContain('passes.0.layers.0.c');
    expect(out.warnings.map((e) => e.path)).toContain('passes.0.layers.0.f');
  });
});
