import { describe, expect, expectTypeOf, it } from 'vitest';
import { defineAttribute, random } from '../src/attributes/define.js';
import {
  defineLook,
  defineMorph,
  defineOperator,
  defineShape,
  draw,
  particles,
  pipe,
} from '../src/define/define.js';
import { defineScene, type ParamMap } from '../src/define/scene.js';
import { DEF } from '../src/define/types.js';
import { p } from '../src/params/builders.js';

const ring = defineShape({
  name: 'test/ring',
  params: { tilt: p.angle(20), radius: p.float(1) },
  glsl: 'vec3 $fn(float r, float t, vec2 uv) { return vec3(r * cos(uv.x), r * sin(uv.x) * cos($p.tilt), $p.radius); }',
});
const knot = defineShape({
  name: 'test/knot',
  params: { q: p.int(5) },
  glsl: 'vec3 $fn(float r, float t, vec2 uv) { return vec3(float($p.q)); }',
});
const mixer = defineMorph({
  name: 'test/mix',
  params: { bias: p.float(0) },
  glsl: 'vec3 $fn(vec3 a, vec3 b, float k) { return mix(a, b, k + $p.bias); }',
});
const cycle = defineOperator({
  name: 'test/cycle',
  params: { hold: p.float(6), mode: p.enum(['a', 'b'], 'a') },
  children: { shapes: { kind: 'shape', many: true }, morph: { kind: 'morph' } },
  glsl: 'vec3 $fn(vec3 p, Attribs a, inout Extra x) { return $c.morph($c.shapes(0, 1.0, $time, $a.uv), p, $p.hold); }',
});
const grow = defineOperator({
  name: 'test/grow',
  params: { by: p.float(2) },
  glsl: 'vec3 $fn(vec3 p, Attribs a, inout Extra x) { return p * $p.by; }',
});
const dot = defineLook({
  name: 'test/dot',
  params: { size: p.float(3), color: p.color('#5E8484') },
  vertex: 'float $fn(vec3 w, Attribs a, Extra x, out float depth) { depth = 0.5; return $p.size; }',
  fragment: 'vec4 $fn(vec2 c, float d, float j, Extra x) { return vec4($p.color, 1.0); }',
});
const ramp = defineAttribute({
  name: 'test/ramp',
  size: 1,
  params: { to: p.float(1) },
  generate: (n, _r, v) => Float32Array.from({ length: n }, (_, i) => (i / n) * v.to),
});

const scene = defineScene({
  seed: 7,
  particles: {
    main: particles({
      count: 100,
      attributes: { t: ramp({ to: 2 }), jitter: random() },
      position: pipe(cycle({ hold: 4, shapes: [ring(), knot({ q: 3 })], morph: mixer() }), grow()),
    }),
  },
  passes: [draw('main', dot({ color: '#ffffff' }))],
});

describe('scene model (FR-011, ADR-0021)', () => {
  it('splits children from params and keeps refs as data', () => {
    const op = scene.particles.main?.position[0];
    expect(op?.params).toEqual({ hold: 4 });
    const ch = op?.children as { shapes: unknown[]; morph: unknown };
    expect(ch.shapes).toHaveLength(2);
    expect((ch.morph as { name: string }).name).toBe('test/mix');
    expect(scene.seed).toBe(7);
    const json = JSON.parse(JSON.stringify(scene));
    expect(json.particles.main.position[0].children.shapes[1]).toEqual({
      kind: 'shape',
      name: 'test/knot',
      params: { q: 3 },
    });
    expect(json.passes[0]).toMatchObject({
      name: 'std/draw',
      set: 'main',
      look: { name: 'test/dot' },
    });
    expect(grow()[DEF]).toBe(grow.definition);
    expect('children' in grow()).toBe(false);
  });

  it('types every path through sets, children, attributes and looks (NFR-050)', () => {
    type M = typeof scene extends { __params?: infer X } ? X : never;
    expectTypeOf<M['particles.main.position.0.hold']>().toEqualTypeOf<number>();
    expectTypeOf<M['particles.main.position.0.mode']>().toEqualTypeOf<'a' | 'b'>();
    expectTypeOf<M['particles.main.position.0.shapes.0.tilt']>().toEqualTypeOf<number>();
    expectTypeOf<M['particles.main.position.0.shapes.1.q']>().toEqualTypeOf<number>();
    expectTypeOf<M['particles.main.position.0.morph.bias']>().toEqualTypeOf<number>();
    expectTypeOf<M['particles.main.position.1.by']>().toEqualTypeOf<number>();
    expectTypeOf<M['particles.main.attributes.t.to']>().toEqualTypeOf<number>();
    expectTypeOf<M['passes.0.look.color']>().toEqualTypeOf<string>();
    type Keys = keyof M;
    expectTypeOf<'particles.main.position.0.shapes.1.tilt'>().not.toExtend<Keys>();
    expectTypeOf<'particles.main.position.2.by'>().not.toExtend<Keys>();
    expectTypeOf<ParamMap<readonly []>>().toEqualTypeOf<Record<never, never>>();
  });

  it('rejects wrong children and overrides at the call site', () => {
    // @ts-expect-error a morph is not a shape
    cycle({ shapes: [mixer()] });
    // @ts-expect-error wrong param type
    cycle({ hold: 'long' });
    // @ts-expect-error misspelt key beside a valid one (NFR-050)
    cycle({ hold: 1, hodl: 2 });
    // @ts-expect-error misspelt key on a plugin without children
    grow({ by: 1, bye: 2 });
    expect(true).toBe(true);
  });
});
