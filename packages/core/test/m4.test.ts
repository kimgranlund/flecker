import { describe, expect, it } from 'vitest';
import { compile } from '../src/compile/compile.js';
import { orderPasses } from '../src/compile/graph.js';
import type { PassIR } from '../src/compile/ir.js';
import {
  defineLook,
  defineOperator,
  defineShape,
  defineSignal,
  defineSimulation,
  density,
  draw,
  particles,
  pipe,
  signal,
  simulate,
  state,
} from '../src/define/define.js';
import { Registry } from '../src/define/registry.js';
import type { Issue } from '../src/define/resolve.js';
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
  glsl: 'vec3 $fn(vec3 p, Attribs a, inout Extra x) { return $c.shape($p.r, 0.0, a.uv); }',
});
const trail = defineSignal({
  name: 'test/trail',
  params: { size: p.int(8, { structural: true }), gain: p.float(1) },
  uniforms: (v) => ({ points: { type: 'vec3', array: v.size }, pos: 'vec2' }),
  cpu: { idleFor: Number.POSITIVE_INFINITY },
});
const other = defineSignal({ name: 'test/other', uniforms: () => ({ level: 'float' }) });
const push = defineSimulation({
  name: 'test/push',
  params: { decay: p.float(0.5), sleepAfter: p.float(3) },
  children: { trail: { kind: 'signal', type: 'test/trail' } },
  hooks: { sleepWhen: ({ values, signals }) => (signals.trail?.idleFor ?? 0) > values.sleepAfter },
  glsl: `vec4 $fn(vec4 prev, Attribs a, vec2 s, float dt) {
  vec3 q = $s.trail.points[0];
  return prev * $p.decay + vec4(q.xy - s, 0.0, 0.0) * dt;
}`,
});
const displace = defineOperator({
  name: 'test/displace',
  stage: 'clip',
  children: { by: { kind: 'state' } },
  glsl: 'vec3 $fn(vec3 s, Attribs a, inout Extra x) { x.highlight = $st.by.z; return s + vec3($st.by.xy, 0.0); }',
});
const look = defineLook({
  name: 'test/look',
  params: { size: p.float(2) },
  vertex:
    'float $fn(vec3 world, Attribs a, Extra x, out float depth) { depth = 0.5; return $p.size * (1.0 + x.density); }',
  fragment: 'vec4 $fn(vec2 c, float depth, float jitter, Extra x) { return vec4(1.0); }',
});

const scene = (extra: { passes?: unknown[]; byState?: string } = {}) =>
  defineScene({
    particles: {
      main: particles({
        count: 100,
        position: pipe(place(), displace({ by: state(extra.byState ?? 'scatter') })),
      }),
      other: particles({ count: 10, position: pipe(place()) }),
    },
    signals: { pointer: trail({ size: 4 }) },
    state: { scatter: simulate('main', push({ trail: signal('pointer') })) },
    passes: (extra.passes ?? [draw('main', look()), density('main')]) as never,
  });

const pass = (id: string, reads: string[], writes: string[]): PassIR => ({
  id,
  kind: 'draw',
  blend: 'none',
  uniforms: [],
  builtins: [],
  phases: [],
  reads,
  writes,
});

describe('pass graph (FR-040)', () => {
  it('orders writers before readers, keeps painter order and ties stable', () => {
    const passes = [
      pass('draw.a', ['density:a', 'state:s'], ['screen']),
      pass('screen.b', [], ['screen']),
      pass('density.a', ['state:s'], ['density:a']),
      pass('sim.s', ['state:s'], ['state:s']),
    ];
    const errors: Issue[] = [];
    const ids = orderPasses(passes, errors).map((x) => x.id);
    expect(errors).toEqual([]);
    expect(ids).toEqual(['sim.s', 'density.a', 'draw.a', 'screen.b']);
    // Any declaration order gives the same dependency order.
    const shuffled = [passes[2], passes[0], passes[3], passes[1]] as PassIR[];
    expect(orderPasses(shuffled, []).map((x) => x.id)).toEqual(ids);
  });

  it('reports a cycle with the paths and leaves those passes out', () => {
    const errors: Issue[] = [];
    const out = orderPasses(
      [pass('a', ['t:b'], ['t:a']), pass('b', ['t:a'], ['t:b']), pass('c', [], ['screen'])],
      errors,
    );
    expect(out.map((x) => x.id)).toEqual(['c']);
    expect(errors.map((e) => e.path)).toEqual(['a', 'b']);
    expect(errors[0]?.message).toMatch(/cycle/);
  });
});

describe('simulations, signals, density (ADR-0024)', () => {
  const r = compile(scene(), new Registry());

  it('compiles and orders simulate → density → draw', () => {
    expect(r.errors).toEqual([]);
    expect(r.ir.passes.map((x) => [x.id, x.kind])).toEqual([
      ['state.scatter', 'simulate'],
      ['passes.1', 'density'],
      ['passes.0', 'draw'],
    ]);
    expect(r.ir.states).toEqual([
      { id: 'state:scatter', name: 'scatter', set: 'main', count: 100 },
    ]);
    expect(r.ir.targets).toEqual([{ id: 'density:main', size: 128, format: 'density' }]);
  });

  it('adds the state to Attribs and reads it in screen-stage operators', () => {
    const drawProg = r.ir.programs.find((x) => x.id === r.ir.passes[2]?.program);
    const v = drawProg?.vertex ?? '';
    expect(v).toContain('in vec4 a_state_scatter;');
    expect(v).toContain('vec4 state_scatter;');
    expect(v).toContain(
      'struct Extra { float intro; float highlight; float density; float life; vec3 normal; };',
    );
    expect(v).toContain('vec3 screen_main(vec3 s, Attribs a, inout Extra x) {');
    expect(v).toMatch(/x\.highlight = a\.state_scatter\.z;/);
    expect(v).toContain('x.density = texture(uDensity, clip.xy * 0.5 + 0.5).r * uDensityDecode;');
    expect(r.ir.passes[2]?.textures).toEqual([{ uniform: 'uDensity', target: 'density:main' }]);
    const attrs = r.ir.passes[2]?.attributes ?? [];
    expect(attrs.find((a) => a.name === 'state_scatter')).toEqual({
      name: 'state_scatter',
      buffer: '',
      size: 4,
      state: 'state:scatter',
    });
  });

  it('writes the next state by feedback with signal arrays as uniforms', () => {
    const sim = r.ir.passes[0];
    const prog = r.ir.programs.find((x) => x.id === sim?.program);
    expect(prog?.feedback).toEqual(['vNext']);
    expect(prog?.vertex).toContain('uniform vec3 uSig_pointer_points[4];');
    expect(prog?.vertex).toContain('uniform float uDt;');
    expect(prog?.vertex).toMatch(
      /vNext = sim_scatter_push\(a\.state_scatter, a, world\.xy, uDt\);/,
    );
    expect(sim?.signals).toEqual([{ uniform: 'uSig_pointer_points', type: 'vec3', array: 4 }]);
    expect(sim?.writes).toEqual(['state:scatter']);
    expect(r.signalData.get('uSig_pointer_points')).toHaveLength(12);
  });

  it('puts params at state.<name> and signals.<name>, with sleepWhen inputs', () => {
    expect(r.params.get('state.scatter.decay')?.value).toBe(0.5);
    expect(r.params.get('signals.pointer.size')?.structural).toBe(true);
    expect(r.params.get('passes.1.contribution')?.bindings).toEqual([
      { pass: 'passes.1', uniform: 'uContribution' },
    ]);
    const sim = r.sims[0];
    expect(sim?.pass).toBe('state.scatter');
    expect(sim?.sleepWhen?.(sim.ctx)).toBe(true); // idleFor defaults to ∞
    expect(r.warnings.filter((w) => w.path.startsWith('state.'))).toEqual([]);
  });

  it('reports bad state and signal children with their paths', () => {
    const wrongSet = compile(
      defineScene({
        particles: {
          main: particles({ count: 4, position: pipe(place()) }),
          other: particles({ count: 4, position: pipe(place(), displace({ by: state('s') })) }),
        },
        signals: { pointer: trail(), level: other() },
        state: {
          s: simulate('main', push({ trail: signal('pointer') })),
          t: simulate('main', push({ trail: signal('level') })),
          u: simulate('main', push({ trail: signal('nope') })),
          v: simulate('missing', push({ trail: signal('pointer') })),
        },
        passes: [],
      }),
      new Registry(),
    );
    const byPath = Object.fromEntries(wrongSet.errors.map((e) => [e.path, e.message]));
    expect(byPath['particles.other.position.1.by']).toMatch(/belongs to set "main"/);
    expect(byPath['state.t.trail']).toMatch(/is test\/other, expected test\/trail/);
    expect(byPath['state.u.trail']).toMatch(/unknown signal "nope"/);
    expect(byPath['state.v.set']).toMatch(/unknown particle set/);
    const unknown = compile(scene({ byState: 'nope' }), new Registry());
    expect(unknown.errors.map((e) => e.path)).toContain('particles.main.position.1.by');
  });

  it('reports a second density pass for the same set', () => {
    const twice = compile(scene({ passes: [density('main'), density('main')] }), new Registry());
    expect(twice.errors).toEqual([
      { path: 'passes.1', message: 'set "main" already has a density pass' },
    ]);
  });
});
