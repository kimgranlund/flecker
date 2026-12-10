import { describe, expect, it } from 'vitest';
import { compile } from '../src/compile/compile.js';
import { tokenize } from '../src/compile/tokenize.js';
import { defineHelper, defineLayer, definePass, screen } from '../src/define/define.js';
import { Registry } from '../src/define/registry.js';
import { defineScene } from '../src/define/scene.js';
import type { PassRef } from '../src/define/types.js';
import { p } from '../src/params/builders.js';
import type { ClockOptions } from '../src/types.js';

const half = defineHelper({ name: 'test/half', glsl: 'float $fn(float x) { return x * 0.5; }' });
const disc = defineLayer({
  name: 'test/disc',
  params: { radius: p.float(80, { min: 0 }), color: p.color('#5E8484'), x: p.float(0) },
  requires: [half],
  glsl: `// $p.nothing in a comment is ignored
float edge(float d) { return step(d, 0.0); }
vec4 $fn(vec2 p) {
  float a = edge(length(p - vec2($p.x, 0.0)) - $helper(half)($p.radius * 2.0));
  return vec4($p.color.rgb * a, a);
}`,
});
const fx = definePass({ name: 'test/fx', params: { k: p.float(1) }, hooks: { execute: () => {} } });

const run = (passes: readonly PassRef[], clock: ClockOptions = {}) =>
  compile(defineScene({ passes, clock }), new Registry());

const count = (s: string, needle: string) => s.split(needle).length - 1;

describe('tokenize', () => {
  it('keeps comments, preprocessor lines and placeholders whole', () => {
    const t = tokenize('#define X 1\nfloat a = $p.r; // $fn\n/* $p.y */');
    expect(t.filter((x) => x.kind === 'pp').map((x) => x.value)).toEqual(['#define X 1']);
    expect(t.filter((x) => x.kind === 'ph').map((x) => x.value)).toEqual(['$p']);
    expect(t.filter((x) => x.kind === 'comment')).toHaveLength(2);
    expect(t.map((x) => x.value).join('')).toBe('#define X 1\nfloat a = $p.r; // $fn\n/* $p.y */');
  });
});

describe('linker', () => {
  it('namespaces two instances of one layer and includes the helper once (FR-072, FR-073)', () => {
    const r = run([screen(disc(), disc({ x: 100 }))]);
    expect(r.errors).toEqual([]);
    const frag = r.ir.programs[0]?.fragment ?? '';
    expect(frag).toContain('vec4 layer_0_disc(vec2 p)');
    expect(frag).toContain('vec4 layer_1_disc(vec2 p)');
    expect(frag).toContain('float layer_0_disc_edge(float d)');
    expect(frag).toContain('float layer_1_disc_edge(float d)');
    expect(frag).toContain('uniform S_layer_1 u_layer_1;');
    expect(frag).toContain('u_layer_0.color.rgb');
    expect(count(frag, 'float h_test_half(float x)')).toBe(1);
    expect(frag).not.toContain('$');
    expect(frag).not.toContain('nothing');
    expect(r.ir.passes[0]?.uniforms.map((u) => u.name)).toContain('u_layer_1.x');
  });

  it('shares one program between identical passes but keeps their uniforms apart', () => {
    const r = run([screen(disc({ color: '#ff0000' })), screen(disc({ color: '#00ff00' }))]);
    expect(r.ir.programs).toHaveLength(1);
    expect(r.ir.passes.map((x) => x.program)).toEqual([r.ir.programs[0]?.id, r.ir.programs[0]?.id]);
    expect(r.params.get('passes.0.layers.0.color')?.value).toBe('#ff0000');
    expect(r.params.get('passes.1.layers.0.color')?.value).toBe('#00ff00');
  });

  it('is deterministic', () => {
    const a = run([screen(disc())]);
    const b = run([screen(disc())]);
    expect(a.ir.hash).toBe(b.ir.hash);
    expect(a.ir.programs[0]?.id).toBe(b.ir.programs[0]?.id);
  });

  it('rejects file-scope uniforms and unknown placeholders, with paths; skips only that pass', () => {
    const bad = defineLayer({
      name: 'test/bad',
      glsl: 'uniform float u;\nvec4 $fn(vec2 p) { return vec4($p.nope + $q); }',
    });
    const r = run([screen(bad()), fx(), screen(disc())]);
    expect(r.errors.map((e) => e.path)).toEqual([
      'passes.0.layers.0',
      'passes.0.layers.0',
      'passes.0.layers.0',
    ]);
    expect(r.errors[0]?.message).toMatch(/test\/bad, line 1: .*"uniform"/);
    expect(r.errors[1]?.message).toMatch(/line 2: unknown param "\$p.nope"/);
    expect(r.ir.passes.map((x) => x.id)).toEqual(['passes.1', 'passes.2']);
  });

  it('allows in/out as parameter qualifiers', () => {
    const ok = defineLayer({
      name: 'test/qual',
      glsl: 'void f(in float a, out float b) { b = a; }\nvec4 $fn(vec2 p) { float b; f(1.0, b); return vec4(b); }',
    });
    expect(run([screen(ok())]).errors).toEqual([]);
  });

  it('warns about params the GLSL never reads', () => {
    const lazy = defineLayer({
      name: 'test/lazy',
      params: { unused: p.float(1) },
      glsl: 'vec4 $fn(vec2 p) { return vec4(0.0); }',
    });
    const r = run([screen(lazy())]);
    expect(r.warnings.map((w) => w.path)).toEqual(['passes.0.layers.0.unused']);
    expect(r.ir.programs[0]?.fragment).not.toContain('S_layer_0');
  });

  it('declares only the built-ins used and checks phases', () => {
    const timed = defineLayer({
      name: 'test/timed',
      glsl: 'vec4 $fn(vec2 p) { return vec4($time * $phase(intro)); }',
    });
    const r = run([screen(timed())], { phases: { intro: { delay: 0, duration: 1 } } });
    expect(r.errors).toEqual([]);
    expect(r.ir.passes[0]?.builtins).toEqual(['uTime', 'uView']);
    expect(r.ir.passes[0]?.phases).toEqual([{ uniform: 'uPhase_intro', name: 'intro' }]);
    const missing = run([screen(timed())]);
    expect(missing.errors[0]?.message).toMatch(/unknown phase "intro"/);
  });

  it('maps program lines back to the layer that wrote them', () => {
    const r = run([screen(disc(), disc())]);
    const prog = r.ir.programs[0];
    const lines = prog?.fragment.split('\n') ?? [];
    const line = lines.findIndex((l) => l.includes('vec4 layer_1_disc(')) + 1;
    const entry = prog?.sourceMap.find((m) => line >= m.start && line <= m.end);
    expect(entry).toMatchObject({ path: 'passes.0.layers.1', plugin: 'test/disc' });
    expect(line - (entry?.start ?? 0) + 1).toBe(3); // chunk line 3
  });

  it('keeps raw passes beside the IR with live param objects', () => {
    const r = run([fx({ k: 3 })]);
    expect(r.ir.passes).toEqual([
      {
        id: 'passes.0',
        kind: 'raw',
        blend: 'none',
        uniforms: [],
        builtins: [],
        phases: [],
        reads: [],
        writes: ['screen'],
      },
    ]);
    expect(r.raw.get('passes.0')?.params).toEqual({ k: 3 });
    expect(r.params.get('passes.0.k')?.target).toBe(r.raw.get('passes.0')?.params);
  });

  it('applies carried-over values on recompile', () => {
    const r = compile(defineScene({ passes: [screen(disc())] }), new Registry(), {
      values: new Map([['passes.0.layers.0.radius', 5]]),
    });
    expect(r.params.get('passes.0.layers.0.radius')?.value).toBe(5);
  });
});
