import { describe, expect, it } from 'vitest';
import { defineAttribute, random2 } from '../src/attributes/define.js';
import { compile } from '../src/compile/compile.js';
import {
  defineLook,
  defineMorph,
  defineOperator,
  defineShape,
  draw,
  particles,
  pipe,
} from '../src/define/define.js';
import { Registry } from '../src/define/registry.js';
import { defineScene } from '../src/define/scene.js';
import { p } from '../src/params/builders.js';

const count = (s: string, sub: string) => s.split(sub).length - 1;

const ring = defineShape({
  name: 'test/ring',
  params: { tilt: p.float(0.3) },
  glsl: 'vec3 $fn(float r, float t, vec2 uv) { return r * vec3(cos(uv.x), sin(uv.x) * cos($p.tilt), 0.0); }',
});
const blob = defineShape({
  name: 'test/blob',
  params: { k: p.float(1) },
  glsl: 'vec3 $fn(float r, float t, vec2 uv) { return vec3(r * $p.k); }',
});
const lerp = defineMorph({
  name: 'test/lerp',
  glsl: 'vec3 $fn(vec3 a, vec3 b, float k) { return mix(a, b, k); }',
});
const cycle = defineOperator({
  name: 'test/cycle',
  params: { hold: p.float(6), radius: p.float(1) },
  children: { shapes: { kind: 'shape', many: true }, morph: { kind: 'morph', default: lerp() } },
  outputs: { from: 'int', to: 'int', k: 'float' },
  hooks: {
    frame: ({ time, values, children }, out) => {
      out.from = Math.floor(time / values.hold) % (children.shapes ?? 1);
      out.to = 1;
      out.k = 0.25;
    },
  },
  glsl: `vec3 $fn(vec3 p, Attribs a, inout Extra x) {
  vec3 f = $c.shapes($o.from, $p.radius, $time, $a.uv);
  vec3 g = $c.shapes($o.to, $p.radius, $time, $a.uv);
  return $c.morph(f, g, $o.k);
}`,
});
const arrive = defineOperator({
  name: 'test/arrive',
  params: { delay: p.float(3), duration: p.float(0.75) },
  attributes: { home: random2() },
  hooks: { phases: (v) => ({ intro: { delay: v.delay, duration: v.duration } }) },
  glsl: `vec3 $fn(vec3 p, Attribs a, inout Extra x) {
  x.intro = $phase(intro);
  return mix(vec3($a.home, 0.0), p, x.intro);
}`,
});
const flat = defineLook({
  name: 'test/flat',
  params: { size: p.float(2), color: p.color('#5E8484'), alpha: p.float(1) },
  vertex: 'float $fn(vec3 w, Attribs a, Extra x, out float depth) { depth = 0.5; return $p.size; }',
  fragment:
    'vec4 $fn(vec2 c, float d, float j, Extra x) { float m = step(dot(c, c), 1.0) * $p.alpha; return vec4($p.color * m, m); }',
});

const main = particles({
  count: 1000,
  position: pipe(cycle({ hold: 4, shapes: [ring(), blob()] }), arrive()),
});
const scene = defineScene({
  particles: { main },
  passes: [draw('main', flat()), draw('main', flat({ size: 3 }))],
});

describe('particle sets (FR-011, FR-017)', () => {
  const r = compile(scene, new Registry(), { capture: true });

  it('compiles with no errors and one draw per pass plus a capture pass', () => {
    expect(r.errors).toEqual([]);
    expect(r.ir.passes.map((x) => [x.id, x.kind])).toEqual([
      ['passes.0', 'draw'],
      ['passes.1', 'draw'],
      ['capture.main', 'capture'],
      ['capture.main.screen', 'capture'],
    ]);
  });

  it('has exactly one position_main() per program, the same in every pass', () => {
    const progs = r.ir.programs;
    expect(progs).toHaveLength(3); // both draws share a program; each capture stage is separate
    for (const prog of progs)
      expect(count(prog.vertex, 'vec3 position_main(Attribs a, inout Extra x) {')).toBe(1);
    const fn = (src: string) => src.slice(src.indexOf('vec3 position_main('));
    const [a, b] = progs.map((x) => fn(x.vertex).split('}\n')[0]);
    expect(a).toBe(b);
  });

  it('dispatches only over the listed shapes, children before callers', () => {
    const vs = r.ir.programs[0]?.vertex ?? '';
    expect(vs).toContain('vec3 op_0_shapes(int i, float r, float t, vec2 uv)');
    expect(vs).toContain('if (i == 0) return op_0_shapes_0_ring(r, t, uv);');
    expect(vs).toContain('return op_0_shapes_1_blob(r, t, uv);');
    expect(count(vs, 'vec3 op_0_shapes_')).toBe(2); // only the two listed shapes
    expect(vs.indexOf('op_0_morph_lerp(')).toBeLessThan(vs.indexOf('vec3 op_0_cycle('));
    expect(vs).toContain('u_op_0.o_from');
  });

  it('binds one set param to every pass that draws the set (1:N)', () => {
    const e = r.params.get('particles.main.position.0.radius');
    expect(e?.bindings).toEqual([
      { pass: 'passes.0', uniform: 'u_op_0.radius' },
      { pass: 'passes.1', uniform: 'u_op_0.radius' },
      { pass: 'capture.main', uniform: 'u_op_0.radius' },
      { pass: 'capture.main.screen', uniform: 'u_op_0.radius' },
    ]);
    expect(r.params.get('particles.main.position.0.shapes.0.tilt')?.bindings).toHaveLength(4);
    expect(r.params.get('passes.1.look.size')?.bindings).toEqual([
      { pass: 'passes.1', uniform: 'u_look.size' },
    ]);
    expect(r.params.get('passes.1.look.size')?.value).toBe(3);
  });

  it('runs frame hooks into preallocated outputs bound to each pass', () => {
    expect(r.frames).toHaveLength(1);
    const op = r.frames[0];
    expect(op?.passes).toEqual(['passes.0', 'passes.1', 'capture.main', 'capture.main.screen']);
    expect(op?.ctx.children).toEqual({ shapes: 2 });
    if (!op) return;
    op.ctx.time = 9;
    op.hook(op.ctx, op.out);
    expect(op.out).toEqual({ from: 0, to: 1, k: 0.25 });
    expect(r.outputs.get('particles.main.position.0#k')?.name).toBe('k');
  });

  it('adds operator phases to the clock as <set>.<name>', () => {
    expect(r.phases).toEqual({ 'main.intro': { delay: 3, duration: 0.75 } });
    expect(r.ir.passes[0]?.phases).toEqual([{ uniform: 'uPhase_main_intro', name: 'main.intro' }]);
    expect(r.params.get('particles.main.position.1.delay')?.phases).toBe(true);
    expect(r.phaseSources[0]?.path).toBe('particles.main.position.1');
  });

  it('adds declared attributes and builds seeded buffers', () => {
    expect(r.ir.buffers.map((b) => [b.id, b.size, b.count])).toEqual([
      ['main.home', 2, 1000],
      ['main.jitter', 1, 1000],
      ['main.uv', 2, 1000],
    ]);
    const vs = r.ir.programs[0]?.vertex ?? '';
    expect(vs).toContain(
      'Attribs readAttribs() { return Attribs(float(gl_VertexID), a_home, a_jitter, a_uv); }',
    );
    const again = compile(scene, new Registry());
    expect(again.ir.buffers.map((b) => b.key)).toEqual(r.ir.buffers.map((b) => b.key));
    expect(again.buffers.get('main.home')?.()).toEqual(r.buffers.get('main.home')?.());
    expect(r.params.get('particles.main.attributes.home.max')?.structural).toBe(true);
  });

  it('changing one set leaves the other set’s buffers alone', () => {
    const two = (n: number) =>
      compile(
        defineScene({
          particles: {
            a: particles({ count: n, position: pipe(arrive()) }),
            b: particles({ count: 50, position: pipe(arrive()) }),
          },
          passes: [draw('a', flat()), draw('b', flat())],
        }),
        new Registry(),
      );
    const x = two(100);
    const y = two(200);
    const keys = (c: typeof x, set: string) =>
      c.ir.buffers.filter((b) => b.id.startsWith(`${set}.`)).map((b) => b.key);
    expect(keys(y, 'b')).toEqual(keys(x, 'b'));
    expect(keys(y, 'a')).not.toEqual(keys(x, 'a'));
    expect(y.buffers.get('b.jitter')?.()).toEqual(x.buffers.get('b.jitter')?.());
  });
});

describe('particle errors carry scene paths (NFR-053)', () => {
  const run = (s: Parameters<typeof compile>[0]) => compile(s, new Registry());

  it('reports an unknown set, a missing child and a wrong child kind', () => {
    const r = run(
      defineScene({
        particles: {
          main: particles({ count: 10, position: pipe(cycle({ shapes: [] })) }),
          other: particles({ count: 10, position: pipe(cycle({ shapes: [lerp() as never] })) }),
        },
        passes: [draw('nope', flat())],
      }),
    );
    const paths = r.errors.map((e) => e.path);
    expect(paths).toContain('particles.main.position.0.shapes');
    expect(paths).toContain('particles.other.position.0.shapes.0');
    expect(paths).toContain('passes.0.set');
    expect(r.ir.passes).toEqual([]);
  });

  it('reports unknown attributes and size mismatches', () => {
    const reads = defineOperator({
      name: 'test/reads',
      glsl: 'vec3 $fn(vec3 p, Attribs a, inout Extra x) { return p + vec3($a.missing); }',
    });
    const wide = defineAttribute({
      name: 'test/wide',
      size: 3,
      generate: (n) => new Float32Array(n * 3),
    });
    const r = run(
      defineScene({
        particles: {
          a: particles({ count: 5, position: pipe(reads()) }),
          b: particles({ count: 5, attributes: { home: wide() }, position: pipe(arrive()) }),
        },
        passes: [],
      }),
    );
    expect(r.errors.map((e) => e.path)).toEqual([
      'particles.a.position.0',
      'particles.b.attributes.home',
    ]);
  });

  it('text params reach attribute generators, never GLSL (ADR-0033)', () => {
    const seen: string[] = [];
    const word = defineAttribute({
      name: 'test/word',
      size: 1,
      params: { text: p.text('HI') },
      generate: (n, _rng, v) => {
        seen.push(v.text);
        return new Float32Array(n);
      },
    });
    const ok = run(
      defineScene({
        particles: {
          a: particles({
            count: 4,
            attributes: { w: word({ text: 'WAVE' }) },
            position: pipe(arrive()),
          }),
        },
      }),
    );
    expect(ok.errors).toEqual([]);
    expect(ok.params.get('particles.a.attributes.w.text')).toMatchObject({ structural: true });
    const reads = defineOperator({
      name: 'test/readsText',
      params: { label: p.text('x') },
      glsl: 'vec3 $fn(vec3 p, Attribs a, inout Extra x) { return p * float($p.label); }',
    });
    const bad = run(
      defineScene({ particles: { a: particles({ count: 4, position: pipe(reads()) }) } }),
    );
    expect(bad.errors[0]).toMatchObject({ path: 'particles.a.position.0' });
    expect(bad.errors[0]?.message).toContain('structural');
  });

  it('reports bad counts and empty pipes', () => {
    const r = run(
      defineScene({
        particles: {
          a: particles({ count: 0, position: pipe(arrive()) }),
          b: particles({ count: 3, position: pipe() }),
        },
      }),
    );
    expect(r.errors.map((e) => e.path)).toEqual(['particles.a.count', 'particles.b.position']);
  });

  it('a name-only attribute the set gives under another key is an error, registered or not (ADR-0038)', () => {
    const shade = defineAttribute({
      name: 'test/shade',
      size: 2,
      generate: (n) => new Float32Array(n * 2).fill(1),
    });
    const sample = defineOperator({
      name: 'test/sample',
      // By name only, as std/image does: the set must give it.
      attributes: { pixels: { kind: 'attribute', name: 'test/shade', params: {} } },
      glsl: 'vec3 $fn(vec3 p, Attribs a, inout Extra x) { return vec3($a.pixels, 0.0); }',
    });
    const scene = (attributes: Record<string, ReturnType<typeof shade>>) =>
      defineScene({
        particles: { a: particles({ count: 4, attributes, position: pipe(sample()) }) },
      });
    const want = {
      path: 'particles.a.attributes.pixels',
      message: expect.stringMatching(
        /test\/sample reads "pixels", a test\/shade .*attributes\.pixels/,
      ),
    };
    const registered = new Registry();
    registered.register(shade);
    for (const reg of [new Registry(), registered]) {
      const r = compile(scene({ shade: shade() }), reg);
      expect(r.errors).toEqual([want]);
    }
    expect(compile(scene({ pixels: shade() }), registered).errors).toEqual([]);
    expect(compile(scene({ pixels: shade() }), new Registry()).errors).toEqual([]);
    // A declaration made by a factory brings its own generator: the default still applies.
    expect(
      run(defineScene({ particles: { a: particles({ count: 4, position: pipe(arrive()) }) } }))
        .errors,
    ).toEqual([]);
  });
});
