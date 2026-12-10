import { describe, expect, it } from 'vitest';
import { random } from '../src/attributes/define.js';
import { compile } from '../src/compile/compile.js';
import {
  defineLook,
  defineOperator,
  defineShape,
  draw,
  emitFrom,
  particles,
  pipe,
} from '../src/define/define.js';
import { Registry } from '../src/define/registry.js';
import { defineScene } from '../src/define/scene.js';
import { p } from '../src/params/builders.js';

const dot = defineShape({
  name: 'test/dot',
  glsl: 'vec3 $fn(float r, float t, vec2 uv) { return vec3(r * cos(uv.x), r * sin(uv.x), 0.0); }',
});
const place = defineOperator({
  name: 'test/place',
  params: { r: p.float(100) },
  children: { shape: { kind: 'shape', default: dot() } },
  attributes: { wobble: random() },
  glsl: 'vec3 $fn(vec3 p, Attribs a, inout Extra x) { return $c.shape($p.r * (1.0 + 0.1 * $a.wobble), 0.0, a.uv); }',
});
const nudge = defineOperator({
  name: 'test/nudge',
  stage: 'clip',
  params: { dx: p.float(3) },
  glsl: 'vec3 $fn(vec3 s, Attribs a, inout Extra x) { return s + vec3($p.dx, 0.0, 0.0); }',
});
const age = defineOperator({
  name: 'test/age',
  glsl: 'vec3 $fn(vec3 p, Attribs a, inout Extra x) { x.life = fract($time); return p; }',
});
const look = defineLook({
  name: 'test/look',
  vertex: 'float $fn(vec3 world, Attribs a, Extra x, out float depth) { depth = 0.5; return 2.0; }',
  fragment: 'vec4 $fn(vec2 c, float depth, float jitter, Extra x) { return vec4(x.life); }',
});

const scene = (sparks: unknown[]) =>
  defineScene({
    particles: {
      main: particles({ count: 100, position: pipe(place({ r: 120 }), nudge()) }),
      sparks: particles({ count: 10, position: pipe(...(sparks as [])) }),
    },
    passes: [draw('main', look()), draw('sparks', look())],
  });

describe('emitFrom (FR-018, ADR-0026)', () => {
  const r = compile(scene([emitFrom('main'), age()]), new Registry());
  const sparksProgram = () =>
    r.ir.programs.find((x) => x.id === r.ir.passes.find((q) => q.id === 'passes.1')?.program)
      ?.vertex ?? '';

  it("runs the source's world-stage operators on the set's own attributes, not its clip stage", () => {
    expect(r.errors).toEqual([]);
    const v = sparksProgram();
    expect(v).toMatch(/p = src_0_place\(p, a, x\);/);
    expect(v).toMatch(/p = op_1_age\(p, a, x\);/);
    expect(v).not.toContain('nudge');
    // The source operator's attribute is generated for the sparks with their own count.
    expect(r.ir.buffers.find((b) => b.id === 'sparks.wobble')?.count).toBe(10);
    expect(r.ir.buffers.find((b) => b.id === 'main.wobble')?.count).toBe(100);
  });

  it("keeps the source's param paths, bound in both sets' passes", () => {
    const entry = r.params.get('particles.main.position.0.r');
    expect(entry?.value).toBe(120);
    expect(entry?.bindings.map((b) => b.pass).sort()).toEqual(['passes.0', 'passes.1']);
    expect([...r.params.keys()].some((k) => k.startsWith('particles.sparks.position.0'))).toBe(
      false,
    );
  });

  it('passes x.life through to the look', () => {
    expect(sparksProgram()).toContain('vExtra = vec4(x.intro, x.highlight, x.density, x.life);');
  });

  it('reports bad sources and positions with paths', () => {
    const at = (ops: unknown[]) => compile(scene(ops), new Registry()).errors;
    expect(at([emitFrom('nope')])).toEqual([
      { path: 'particles.sparks.position.0', message: 'unknown particle set "nope"' },
    ]);
    expect(at([emitFrom('sparks')])[0]?.message).toMatch(/can't emit from itself/);
    expect(at([age(), emitFrom('main')])).toEqual([
      { path: 'particles.sparks.position.1', message: 'emitFrom must be first in the pipe' },
    ]);
  });
});
