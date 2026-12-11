import {
  DEF,
  type Definition,
  defineScene,
  draw,
  particles,
  pipe,
  screen,
  signal,
  simulate,
  state,
} from '@flecker/core';
import { describe, expect, it } from 'vitest';
// Test-only: the compiler isn't public API; compiling here checks every plugin links.
import { compile } from '../../core/src/compile/compile.js';
import { Registry } from '../../core/src/define/registry.js';
import * as std from '../src/index.js';

const {
  braid,
  displace,
  pointerTrail,
  spring,
  depthPoint,
  flatPoint,
  intro,
  lemniscate,
  rotate,
  saddle,
  scale,
  screenField,
  sequence,
  shape,
  shell,
  sphere,
  translate,
  point,
  linear,
} = std;

const reference = defineScene({
  particles: {
    main: particles({
      count: 1000,
      position: pipe(
        sequence([shell(), braid(), saddle(), lemniscate()], { hold: 6, blend: 0.5 }),
        scale(0.48, { of: 'minSide' }),
        intro(screenField({ tideAmp: 24 }), { delay: 2.8, duration: 1.2 }),
      ),
    }),
    other: particles({
      count: 50,
      position: pipe(
        shape(sphere(), { radius: 0.5 }),
        rotate({ x: 0.3, spin: 0.2 }),
        scale(100),
        translate({ x: 10 }),
        intro(point({ y: -40 }), { order: 'linear' }),
      ),
    }),
    third: particles({
      count: 10,
      position: pipe(sequence([sphere(), shell()], { morph: linear() })),
    }),
  },
  passes: [draw('main', depthPoint()), draw('other', flatPoint()), draw('third', flatPoint())],
});

describe('@flecker/std compiles in a scene (FR-014–016, FR-042, FR-043)', () => {
  const r = compile(reference, new Registry());

  it('links every plugin with no errors or warnings', () => {
    expect(r.errors).toEqual([]);
    expect(r.warnings).toEqual([]);
  });

  it('exposes shape params inside sequence by path (NFR-053)', () => {
    expect(r.params.has('particles.main.position.0.shapes.1.knotQ')).toBe(true);
    expect(r.params.has('particles.main.position.2.field.tideAmp')).toBe(true);
    expect(r.params.has('passes.0.look.depthRange')).toBe(true);
  });

  it('adds the intro phase per set', () => {
    expect(r.phases['main.intro']).toEqual({ delay: 2.8, duration: 1.2 });
    expect(r.phases['other.intro']).toBeDefined();
  });
});

describe('M7 showcase plugins compile (FR-100, FR-102)', () => {
  const { backdrop, galaxy, ramp } = std;
  const scene = defineScene({
    particles: {
      stars: particles({
        count: 500,
        position: pipe(shape(galaxy()), rotate({ x: -1 }), scale(200)),
      }),
    },
    passes: [
      screen(backdrop()),
      draw('stars', ramp({ by: 'radius' })),
      draw('stars', ramp({ by: 'depth', additive: 0 })),
      draw('stars', ramp({ by: 'life' })),
    ],
  });
  const r = compile(scene, new Registry());

  it('links galaxy, ramp, backdrop and hash with no errors or warnings', () => {
    expect(r.errors).toEqual([]);
    expect(r.warnings).toEqual([]);
    expect(r.params.has('particles.stars.position.0.shape.field')).toBe(true);
    expect(r.params.has('passes.1.look.midAt')).toBe(true);
    expect(r.params.has('passes.0.layers.0.inner')).toBe(true);
  });
});

describe('Currents plugins compile (FR-100, FR-103)', () => {
  const { flow, glowPoint, pointerTrail, streams, vortex } = std;
  const scene = defineScene({
    particles: {
      main: particles({
        count: 500,
        attributes: { flowStream: streams({ group: 10 }) },
        position: pipe(flow({ trail: 0.5 }), vortex(signal('pointer'))),
      }),
    },
    signals: { pointer: pointerTrail() },
    passes: [draw('main', glowPoint())],
  });
  const r = compile(scene, new Registry());

  it('links flow, vortex, streams, curl and noise with no errors or warnings', () => {
    expect(r.errors).toEqual([]);
    expect(r.warnings).toEqual([]);
    expect(r.params.has('particles.main.position.0.evolve')).toBe(true);
    expect(r.params.has('particles.main.position.1.strength')).toBe(true);
    expect(r.params.has('particles.main.attributes.flowStream.group')).toBe(true);
  });

  it('streams gives runs of `group` particles one seed and phase, and w = k / group', () => {
    let n = 0;
    const rng = () => {
      n = (n * 9301 + 49297) % 233280;
      return n / 233280;
    };
    const v = (
      streams.definition as unknown as {
        generate: (c: number, r: () => number, o: { group: number }) => Float32Array;
      }
    ).generate(10, rng, { group: 4 });
    expect(Array.from(v.slice(0, 3))).toEqual(Array.from(v.slice(4, 7)));
    expect(v[3]).toBe(0);
    expect(v[7]).toBe(0.25);
    expect(v[8 * 4 + 3]).toBe(0); // the last run is cut short at count
    expect(Array.from(v.slice(0, 3))).not.toEqual(Array.from(v.slice(16, 19)));
  });
});

describe('Tide plugins compile (FR-100)', () => {
  const { drops, grid, ramp, ripple, rotate, scale, waves } = std;
  const scene = defineScene({
    particles: {
      sheet: particles({
        count: 600,
        position: pipe(
          grid({ cols: 30, rows: 20 }),
          waves(),
          rotate({ x: -1 }),
          scale(0.5, { of: 'maxSide' }),
          ripple(signal('drops')),
        ),
      }),
    },
    signals: { drops: drops() },
    passes: [draw('sheet', ramp({ by: 'depth', glint: 1 }))],
  });
  const r = compile(scene, new Registry());

  it('links grid, waves, ripple and drops with no errors or warnings', () => {
    expect(r.errors).toEqual([]);
    expect(r.warnings).toEqual([]);
    expect(r.params.has('particles.sheet.position.1.choppy')).toBe(true);
    expect(r.params.has('particles.sheet.position.4.squash')).toBe(true);
    expect(r.params.has('signals.drops.interval')).toBe(true);
    expect(r.params.has('passes.0.look.glint')).toBe(true);
  });
});

describe('Attractor plugins compile (FR-100, FR-103)', () => {
  const { aizawa, lorenz, ramp, thomas } = std;
  const scene = defineScene({
    particles: {
      l: particles({ count: 300, position: pipe(lorenz()) }),
      a: particles({ count: 300, position: pipe(aizawa()) }),
      t: particles({ count: 300, position: pipe(thomas()) }),
    },
    passes: [
      draw('l', ramp({ by: 'life', fade: 0.2 })),
      draw('a', ramp({ by: 'depth' })),
      draw('t', ramp()),
    ],
  });
  const r = compile(scene, new Registry());

  it('links lorenz, aizawa and thomas with their orbit attributes', () => {
    expect(r.errors).toEqual([]);
    expect(r.warnings).toEqual([]);
    expect(r.params.has('particles.l.position.0.rho')).toBe(true);
    expect(r.params.has('particles.a.attributes.aizawaOrbit.d')).toBe(true);
    expect(r.params.has('particles.t.position.0.steps')).toBe(true);
    expect(r.params.has('passes.0.look.fade')).toBe(true);
  });

  it('orbit samples are seeded, finite and on the attractor', () => {
    let n = 7;
    const rng = () => {
      n = (n * 9301 + 49297) % 233280;
      return n / 233280;
    };
    const gen = (def: unknown) =>
      (def as { generate: (c: number, r: () => number, k: object) => Float32Array }).generate;
    const v = gen(std.lorenzOrbit.definition)(2000, rng, { sigma: 10, rho: 28, beta: 8 / 3 });
    let zMin = Number.POSITIVE_INFINITY;
    let zMax = Number.NEGATIVE_INFINITY;
    for (let i = 0; i < 2000; i++) {
      expect(Number.isFinite(v[i * 4] as number)).toBe(true);
      zMin = Math.min(zMin, v[i * 4 + 2] as number);
      zMax = Math.max(zMax, v[i * 4 + 2] as number);
      expect(v[i * 4 + 3]).toBeGreaterThanOrEqual(0);
      expect(v[i * 4 + 3]).toBeLessThan(1);
    }
    // The Lorenz butterfly spans z ≈ 2 to 48 for the classic coefficients.
    expect(zMin).toBeGreaterThan(0);
    expect(zMax).toBeLessThan(55);
    expect(zMax - zMin).toBeGreaterThan(30);
  });
});

describe('Wordmark plugins compile (FR-100, FR-101)', () => {
  const { ramp, text, textPoints } = std;
  const scene = defineScene({
    particles: {
      w: particles({
        count: 300,
        attributes: { textA: textPoints({ text: 'ONE TWO THREE' }) },
        position: pipe(text()),
      }),
    },
    passes: [draw('w', ramp({ glint: 1 }))],
  });
  const r = compile(scene, new Registry());

  it('links text with its two textPoints attributes; words are structural', () => {
    expect(r.errors).toEqual([]);
    expect(r.warnings).toEqual([]);
    expect(r.params.get('particles.w.attributes.textA.text')).toMatchObject({ structural: true });
    expect(r.params.has('particles.w.attributes.textB.pair')).toBe(true);
    expect(r.params.has('particles.w.position.0.swirl')).toBe(true);
  });

  it('textPoints never throws without a canvas: finite zeros', () => {
    const gen = (
      std.textPoints.definition as unknown as {
        generate: (c: number, r: () => number, v: object) => Float32Array;
      }
    ).generate;
    const v = { font: '700 {px} sans-serif', pair: 0, px: 40, jitter: 0 };
    expect(Array.from(gen(4, Math.random, { ...v, text: 'HI' }))).toEqual(Array(16).fill(0));
    expect(Array.from(gen(2, Math.random, { ...v, text: '   ' }))).toEqual(Array(8).fill(0));
  });
});

describe('Sources plugins compile (FR-104, FR-105, ADR-0038)', () => {
  const { image, imagePoints, path, pathPoints, ramp } = std;
  const scene = defineScene({
    particles: {
      pic: particles({
        count: 300,
        attributes: { pixels: imagePoints({ src: '/a.png' }) },
        position: pipe(image(), scale(0.8, { of: 'height' })),
      }),
      line: particles({
        count: 300,
        attributes: { line: pathPoints({ d: 'M0 0L10 10', viewBox: '0 0 10 10' }) },
        position: pipe(path(), scale(0.8, { of: 'height' })),
      }),
    },
    passes: [draw('pic', ramp({ by: 'life' })), draw('line', ramp({ by: 'life', glint: 1 }))],
  });

  it('links image and path with the attributes the set gives', () => {
    const r = compile(scene, new Registry());
    expect(r.errors).toEqual([]);
    expect(r.warnings).toEqual([]);
    expect(r.params.get('particles.pic.attributes.pixels.src')).toMatchObject({ structural: true });
    expect(r.params.has('particles.line.position.0.draw')).toBe(true);
  });

  it('names the attribute a set leaves out, which the operators do not bundle (NFR-011)', () => {
    const bare = defineScene({
      particles: { line: particles({ count: 10, position: pipe(path()) }) },
      passes: [draw('line', ramp())],
    });
    const r = compile(bare, new Registry());
    expect(r.errors).toContainEqual({
      path: 'particles.line.attributes.line',
      message: expect.stringContaining('std/pathPoints'),
    });
  });

  it('errors when a set gives the attribute under another key, even with std registered', () => {
    const misnamed = defineScene({
      particles: {
        pic: particles({
          count: 10,
          attributes: { shade: imagePoints({ src: '/a.png' }) },
          position: pipe(image()),
        }),
      },
      passes: [draw('pic', ramp())],
    });
    const reg = new Registry();
    reg.register(imagePoints);
    for (const registry of [new Registry(), reg]) {
      const r = compile(misnamed, registry);
      expect(r.errors).toContainEqual({
        path: 'particles.pic.attributes.pixels',
        message: expect.stringMatching(/std\/image reads "pixels", a std\/imagePoints/),
      });
    }
  });
});

describe('Mesh plugins compile (FR-107, FR-109, FR-046, FR-047, ADR-0043, ADR-0044)', () => {
  const { mesh, meshPoints, meshNormals, light, ramp, linear, shape, sphere, rotate } = std;
  const scene = defineScene({
    particles: {
      model: particles({
        count: 300,
        attributes: {
          surface: meshPoints({ src: '/a.glb' }),
          normals: meshNormals({ src: '/a.glb' }),
        },
        position: pipe(
          shape(sphere()),
          mesh({ morph: linear() }),
          rotate({ spin: 0.2 }),
          light({ ambient: 0.2 }),
          scale(0.5),
        ),
      }),
    },
    passes: [draw('model', ramp({ by: 'life' }))],
  });

  it('links mesh after a shape, with its morph, from the attribute the set gives', () => {
    const r = compile(scene, new Registry());
    expect(r.errors).toEqual([]);
    expect(r.warnings).toEqual([]);
    expect(r.params.get('particles.model.attributes.surface.src')).toMatchObject({
      structural: true,
    });
    expect(r.params.has('particles.model.position.1.arrive')).toBe(true);
    expect(r.params.has('particles.model.position.3.direction')).toBe(true);
    expect(r.params.get('particles.model.attributes.normals.seed')).toMatchObject({
      structural: true,
    });
  });

  it('names the attribute a set leaves out, which the operator does not bundle (NFR-011)', () => {
    const bare = defineScene({
      particles: { model: particles({ count: 10, position: pipe(mesh()) }) },
      passes: [draw('model', ramp())],
    });
    expect(compile(bare, new Registry()).errors).toContainEqual({
      path: 'particles.model.attributes.surface',
      message: expect.stringContaining('std/meshPoints'),
    });
  });

  it('gives zeros in Node, where there is no DOM to load the model', () => {
    const def = meshPoints.definition as unknown as {
      generate: (n: number, r: () => number, v: object) => Float32Array;
    };
    expect(Array.from(def.generate(2, Math.random, { src: '/a.glb' }))).toEqual(Array(8).fill(0));
  });
});

describe('sequence timing (FR-015)', () => {
  const def = (std.sequence.definition as Definition).hooks as {
    frame: (ctx: unknown, out: Record<string, number>) => void;
  };
  const at = (time: number, ease = 'linear') => {
    const out = { from: -1, to: -1, k: -1 };
    def.frame({ time, values: { hold: 6, blend: 0.5, ease }, children: { shapes: 4 } }, out);
    // k is -0 during the hold, so it stays a double for V8 (Q-016); + 0 makes it 0.
    return { ...out, k: out.k + 0 };
  };

  it('holds, then blends, then wraps after 4 × 6.5 s = 26 s', () => {
    expect(at(1)).toEqual({ from: 0, to: 1, k: 0 });
    expect(at(6.25)).toEqual({ from: 0, to: 1, k: 0.5 });
    expect(at(6.5 * 3 + 6.5 - 0.0001).to).toBe(0);
    expect(at(26 + 1)).toEqual({ from: 0, to: 1, k: 0 });
    expect(at(6.125, 'smoothstep').k).toBeCloseTo(0.25 * 0.25 * (3 - 0.5), 6);
  });
});

// FR-060: plugin GLSL carries no magic numbers; only 0, 1, 2 and 0.5 are allowed.
const ALLOWED = new Set([0, 1, 2, 0.5]);
// ADR-0031: std/hash's constants are part of the hash, not tunable.
const EXEMPT = new Set(['std/hash']);
const LITERAL = /(?<![\w.$])(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?(?![\w.])/g;

describe('std/spring (FR-036 – FR-039, ADR-0041)', () => {
  const scene = defineScene({
    particles: {
      main: particles({
        count: 300,
        position: pipe(
          shape(sphere()),
          scale(0.4, { of: 'minSide' }),
          displace(state('spring'), { speedHighlight: 400 }),
        ),
      }),
    },
    signals: { pointer: pointerTrail({ every: 1 / 60, life: 24 }) },
    state: { spring: simulate('main', spring({ trail: signal('pointer') })) },
    passes: [draw('main', depthPoint())],
  });
  const r = compile(scene, new Registry());

  it('links with its trail, seeded mass and the speed highlight', () => {
    expect(r.errors).toEqual([]);
    expect(r.warnings).toEqual([]);
    expect(r.params.get('state.spring.frequency')?.value).toBe(3);
    expect(r.params.get('state.spring.subRate')?.value).toBe(120);
    expect(r.params.get('signals.pointer.every')?.value).toBeCloseTo(1 / 60, 9);
    expect(r.params.has('particles.main.position.2.speedHighlight')).toBe(true);
  });
});

describe('literal lint (FR-060)', () => {
  for (const [name, factory] of Object.entries(std)) {
    const d = (factory as { definition: Definition }).definition;
    it(`${name} uses only allowed literals`, () => {
      const src = [d.glsl, d.vertex, d.fragment].filter(Boolean).join('\n');
      const bad = (src.match(LITERAL) ?? []).filter((n) => !ALLOWED.has(Number.parseFloat(n)));
      expect(EXEMPT.has(d.name) ? [] : bad).toEqual([]);
      expect((factory as () => { [DEF]?: unknown })()[DEF]).toBe(d);
    });
  }
});
