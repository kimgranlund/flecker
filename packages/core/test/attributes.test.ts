import { describe, expect, it } from 'vitest';
import { halton, random, random2, unitVector } from '../src/attributes/define.js';
import { halton as haltonAt, mulberry32, seedFor } from '../src/attributes/rng.js';
import { DEF, STD } from '../src/define/types.js';

const gen = (
  f: { definition: { generate?: unknown; params: object } },
  count: number,
  seed: number,
  values: object = {},
) => {
  const def = f.definition as unknown as {
    generate: (n: number, r: () => number, v: object) => Float32Array;
    params: Record<string, { default: unknown }>;
  };
  const defaults = Object.fromEntries(Object.entries(def.params).map(([k, v]) => [k, v.default]));
  return def.generate(count, mulberry32(seed), { ...defaults, ...values });
};

describe('seeded attributes (FR-012, NFR-042, ADR-0008)', () => {
  it('mulberry32 is stable across runs', () => {
    const a = mulberry32(1);
    const b = mulberry32(1);
    const xs = [a(), a(), a()];
    expect([b(), b(), b()]).toEqual(xs);
    expect(xs.every((x) => x >= 0 && x < 1)).toBe(true);
    expect(mulberry32(2)()).not.toBe(xs[0]);
  });

  it('seeds differ per set and attribute, and are stable', () => {
    expect(seedFor(1, 'main', 'jitter')).toBe(seedFor(1, 'main', 'jitter'));
    expect(seedFor(1, 'main', 'jitter')).not.toBe(seedFor(1, 'sparks', 'jitter'));
    expect(seedFor(1, 'main', 'jitter')).not.toBe(seedFor(1, 'main', 'home'));
    expect(seedFor(1, 'main', 'jitter')).not.toBe(seedFor(2, 'main', 'jitter'));
  });

  it('the same seed gives identical buffers', () => {
    for (const f of [random, random2, unitVector, halton]) {
      const a = gen(f, 500, seedFor(1, 'main', 'x'));
      const b = gen(f, 500, seedFor(1, 'main', 'x'));
      expect(a).toEqual(b);
      expect(a.length).toBe(500 * (f.definition.size ?? 0));
    }
  });

  it("changing one set's count leaves another set's data unchanged", () => {
    const sparks = gen(random, 100, seedFor(1, 'sparks', 'jitter'));
    gen(random, 9_999, seedFor(1, 'main', 'jitter'));
    expect(gen(random, 100, seedFor(1, 'sparks', 'jitter'))).toEqual(sparks);
  });

  it('generators honour their params', () => {
    const r = gen(random, 1000, 7, { min: 2, max: 3 });
    expect(Math.min(...r)).toBeGreaterThanOrEqual(2);
    expect(Math.max(...r)).toBeLessThan(3);
    const v = gen(unitVector, 200, 3);
    for (let i = 0; i < 200; i++) {
      const len = Math.hypot(v[i * 3] ?? 0, v[i * 3 + 1] ?? 0, v[i * 3 + 2] ?? 0);
      expect(len).toBeCloseTo(1, 5);
    }
    const h = gen(halton, 4, 1);
    expect(h[0]).toBeCloseTo(haltonAt(1, 2) * Math.PI * 2);
    expect(haltonAt(1, 2)).toBe(0.5);
    expect(haltonAt(2, 3)).toBeCloseTo(2 / 3);
  });

  it('generators are standard plugins', () => {
    for (const f of [halton, random, random2, unitVector]) {
      expect(f.definition.kind).toBe('attribute');
      expect(f.definition[STD]).toBe(true);
      expect(f()[DEF]).toBe(f.definition);
    }
  });
});
