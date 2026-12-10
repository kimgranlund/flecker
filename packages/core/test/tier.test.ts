import { describe, expect, it } from 'vitest';
import { compile } from '../src/compile/compile.js';
import {
  defineLook,
  defineOperator,
  defineShape,
  density,
  draw,
  particles,
  pipe,
} from '../src/define/define.js';
import { Registry } from '../src/define/registry.js';
import { defineScene } from '../src/define/scene.js';
import { byTier, tier } from '../src/define/tier.js';
import { p } from '../src/params/builders.js';
import { minTier, probeTier, stepDown } from '../src/runtime/tier.js';

describe('tier probe (quality-tiers spec)', () => {
  it('picks high, medium or low from the probe table', () => {
    expect(probeTier({ maxTextureSize: 16384, cores: 10, memory: 8 })).toBe('high');
    expect(probeTier({ maxTextureSize: 16384 })).toBe('high'); // unknowns don't lower it
    expect(probeTier({ maxTextureSize: 16384, cores: 4 })).toBe('medium');
    expect(probeTier({ maxTextureSize: 16384, memory: 4 })).toBe('medium');
    expect(probeTier({ maxTextureSize: 16384, smallTouch: true })).toBe('medium');
    expect(probeTier({ maxTextureSize: 1024, cores: 16 })).toBe('low');
    expect(probeTier({ maxTextureSize: 16384, saveData: true })).toBe('low');
  });

  it('orders tiers', () => {
    expect(minTier('high', 'medium')).toBe('medium');
    expect(stepDown('high')).toBe('medium');
    expect(stepDown('medium')).toBe('low');
    expect(stepDown('low')).toBeNull();
  });
});

describe('tier() values (FR-013)', () => {
  const dot = defineShape({
    name: 'test/dot',
    glsl: 'vec3 $fn(float r, float t, vec2 uv) { return vec3(r * cos(uv.x), r * sin(uv.x), 0.0); }',
  });
  const place = defineOperator({
    name: 'test/place',
    children: { shape: { kind: 'shape', default: dot() } },
    glsl: 'vec3 $fn(vec3 p, Attribs a, inout Extra x) { return $c.shape(100.0, 0.0, a.uv); }',
  });
  const look = defineLook({
    name: 'test/look',
    params: { size: p.float(2) },
    vertex:
      'float $fn(vec3 world, Attribs a, Extra x, out float depth) { depth = 0.5; return $p.size; }',
    fragment: 'vec4 $fn(vec2 c, float depth, float jitter, Extra x) { return vec4(1.0); }',
  });
  const scene = defineScene({
    particles: {
      main: particles({
        count: tier({ low: 100, medium: 200, high: 300 }),
        position: pipe(place()),
      }),
    },
    passes: [
      density('main', { size: 128 }),
      draw('main', look({ size: tier({ low: 1, medium: 2, high: 3 }) })),
    ],
  });

  it('resolves to the entry for the compile tier: counts, params, density size', () => {
    for (const [t, count, size, target] of [
      ['high', 300, 3, 128],
      // ADR-0028: density targets keep the pass's size on every tier.
      ['medium', 200, 2, 128],
      ['low', 100, 1, 128],
    ] as const) {
      const r = compile(scene, new Registry(), { tier: t });
      expect(r.errors).toEqual([]);
      expect(r.ir.buffers.every((b) => b.count === count)).toBe(true);
      expect(r.params.get('passes.1.look.size')?.value).toBe(size);
      expect(r.ir.targets[0]?.size).toBe(target);
    }
  });

  it('leaves plain values alone', () => {
    expect(byTier(5, 'low')).toBe(5);
    expect(byTier({ a: 1 }, 'low')).toEqual({ a: 1 });
    expect(byTier(null, 'low')).toBeNull();
  });
});
