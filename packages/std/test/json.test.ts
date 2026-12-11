import {
  defineAttribute,
  defineScene,
  draw,
  loadScene,
  p,
  particles,
  pipe,
  Registry,
  type Scene,
  sceneToJSON,
  tier,
} from '@flecker/core';
import { describe, expect, it } from 'vitest';
// Test-only: the compiler isn't public API.
import { compile } from '../../core/src/compile/compile.js';
import * as std from '../src/index.js';
import { flatPoint, shape, sphere } from '../src/index.js';
import { registerStd } from '../src/register.js';

// A variable URL keeps `scenes/` (which imports the packages by name) out of this typecheck.
const heroUrl = new URL('../../../scenes/reference-hero.ts', import.meta.url).href;
const hero = ((await import(/* @vite-ignore */ heroUrl)) as { default: Scene }).default;
const galaxyUrl = new URL('../../../scenes/galaxy.ts', import.meta.url).href;
const galaxyScene = ((await import(/* @vite-ignore */ galaxyUrl)) as { default: Scene }).default;
const currentsUrl = new URL('../../../scenes/currents.ts', import.meta.url).href;
const tideUrl = new URL('../../../scenes/tide.ts', import.meta.url).href;
const tideScene = ((await import(/* @vite-ignore */ tideUrl)) as { default: Scene }).default;
const attractorUrl = new URL('../../../scenes/attractor.ts', import.meta.url).href;
const attractorScene = ((await import(/* @vite-ignore */ attractorUrl)) as { default: Scene })
  .default;
const wordmarkUrl = new URL('../../../scenes/wordmark.ts', import.meta.url).href;
const wordmarkScene = ((await import(/* @vite-ignore */ wordmarkUrl)) as { default: Scene })
  .default;
const dandelionUrl = new URL('../../../scenes/dandelion.ts', import.meta.url).href;
const dandelionScene = ((await import(/* @vite-ignore */ dandelionUrl)) as { default: Scene })
  .default;
const seashellUrl = new URL('../../../scenes/seashell.ts', import.meta.url).href;
const seashellScene = ((await import(/* @vite-ignore */ seashellUrl)) as { default: Scene })
  .default;
const portraitUrl = new URL('../../../scenes/portrait.ts', import.meta.url).href;
const portrait = (await import(/* @vite-ignore */ portraitUrl)) as {
  default: Scene;
  facePoints: Parameters<Registry['register']>[0];
  facePose: Parameters<Registry['register']>[0];
  addFaceMap(url: string, map: { width: number; height: number; data: Uint8ClampedArray }): void;
};
const currentsScene = ((await import(/* @vite-ignore */ currentsUrl)) as { default: Scene })
  .default;

const ir = (scene: Scene, reg: Registry, t: 'low' | 'high' = 'high') => {
  const r = compile(scene as never, reg as never, { tier: t });
  expect(r.errors).toEqual([]);
  return JSON.stringify(r.ir);
};

describe('JSON scenes (FR-063)', () => {
  it('registerStd registers every std plugin', () => {
    const reg = new Registry();
    registerStd(reg);
    for (const f of Object.values(std)) {
      const def = (f as { definition: { name: string } }).definition;
      expect(reg.get(def.name), def.name).toBe(def);
    }
  });

  it('round-trips the reference scene to an identical IR on every tier', () => {
    const reg = new Registry();
    registerStd(reg);
    const text = JSON.stringify(sceneToJSON(hero));
    expect(text).toContain('"$tier"');
    const r = loadScene(text, { registry: reg });
    if (!r.ok) throw new Error(JSON.stringify(r.issues));
    expect(ir(r.scene, reg)).toBe(ir(hero, new Registry()));
    expect(ir(r.scene, reg, 'low')).toBe(ir(hero, new Registry(), 'low'));
    expect(sceneToJSON(r.scene)).toEqual(sceneToJSON(hero));
  });

  it('round-trips the image and path examples to an identical IR (FR-104, FR-105)', async () => {
    const reg = new Registry();
    registerStd(reg);
    for (const file of ['13-image.js', '14-path.js']) {
      const url = new URL(`../../../site/examples/${file}`, import.meta.url).href;
      const scene = ((await import(/* @vite-ignore */ url)) as { default: Scene }).default;
      const r = loadScene(JSON.stringify(sceneToJSON(scene)), { registry: reg });
      if (!r.ok) throw new Error(JSON.stringify(r.issues));
      expect(ir(r.scene, reg), file).toBe(ir(scene, new Registry()));
    }
  });

  it('round-trips a lit mesh scene, with its shape and morph, to an identical IR (FR-107, FR-109, FR-047)', () => {
    const reg = new Registry();
    registerStd(reg);
    const scene = defineScene({
      particles: {
        model: particles({
          count: 200,
          attributes: {
            surface: std.meshPoints({ src: 'model.glb', seed: 3 }),
            normals: std.meshNormals({ src: 'model.glb', seed: 3 }),
          },
          position: pipe(
            std.shape(std.sphere()),
            std.mesh({ morph: std.linear() }),
            std.rotate({ spin: 0.2 }),
            std.light({ direction: [1, 0, 0] }),
            std.scale(0.5),
          ),
        }),
      },
      passes: [draw('model', std.ramp({ by: 'life' }))],
    });
    const r = loadScene(JSON.stringify(sceneToJSON(scene)), { registry: reg });
    if (!r.ok) throw new Error(JSON.stringify(r.issues));
    expect(ir(r.scene, reg)).toBe(ir(scene, new Registry()));
  });

  it('examples/m7/reference-hero.json matches the scene (re-run tools/export-scene.mjs)', async () => {
    const file = new URL('../../../examples/m7/reference-hero.json', import.meta.url).href;
    const json = (await import(/* @vite-ignore */ file, { with: { type: 'json' } })) as {
      default: unknown;
    };
    expect(json.default).toEqual(sceneToJSON(hero));
  });

  for (const [file, scene] of [
    ['galaxy', galaxyScene],
    ['currents', currentsScene],
    ['tide', tideScene],
    ['attractor', attractorScene],
    ['wordmark', wordmarkScene],
    ['dandelion', dandelionScene],
    ['seashell', seashellScene],
  ] as const) {
    it(`examples/m7/${file}.json matches its scene and loads with std (FR-063, FR-100)`, async () => {
      const url = new URL(`../../../examples/m7/${file}.json`, import.meta.url).href;
      const json = (await import(/* @vite-ignore */ url, { with: { type: 'json' } })) as {
        default: unknown;
      };
      expect(json.default).toEqual(sceneToJSON(scene));
      const reg = new Registry();
      registerStd(reg);
      const r = loadScene(JSON.stringify(json.default), { registry: reg });
      expect(r.ok).toBe(true);
      if (r.ok) expect(compile(r.scene as never, reg as never).errors).toEqual([]);
    });
  }

  it('examples/m7/portrait.json matches its scene and loads with std and its face/* plugins', async () => {
    const url = new URL('../../../examples/m7/portrait.json', import.meta.url).href;
    const json = (await import(/* @vite-ignore */ url, { with: { type: 'json' } })) as {
      default: unknown;
    };
    expect(json.default).toEqual(sceneToJSON(portrait.default));
    const reg = new Registry();
    registerStd(reg);
    reg.register(portrait.facePoints);
    reg.register(portrait.facePose);
    const r = loadScene(JSON.stringify(json.default), { registry: reg });
    expect(r.ok).toBe(true);
    if (r.ok) expect(compile(r.scene as never, reg as never).errors).toEqual([]);
  });

  it('face/points samples only the cut-out, by weight, packs depth, tone and slope, and is empty without its map', () => {
    // 4×2 map: one masked pixel with all the weight, one masked with none, the rest background.
    const data = new Uint8ClampedArray(4 * 2 * 4);
    data.set([200, 128, 255, 255], 1 * 4); // x 1, y 0
    data.set([90, 255, 0, 255], 6 * 4); // x 2, y 1: masked, zero weight
    portrait.addFaceMap('mem:test', { width: 4, height: 2, data });
    const def = (
      portrait.facePoints as unknown as {
        definition: { generate(n: number, rng: () => number, v: object): Float32Array };
      }
    ).definition;
    let s = 1;
    const rng = () => {
      s = (s * 16807) % 2147483647;
      return s / 2147483647;
    };
    const out = def.generate(64, rng, { map: 'mem:test', jitter: 0, edge: 0 });
    for (let i = 0; i < 64; i++) {
      expect(out[i * 4]).toBeCloseTo((1.5 - 2) / 2); // x in map heights from the centre
      expect(out[i * 4 + 1]).toBeCloseTo((1 - 0.5) / 2);
      // Depth and tone share z; the depth's slopes share w (12 bits each over ±8).
      expect(out[i * 4 + 2]).toBe(128 * 256 + 200);
      const w = out[i * 4 + 3] as number;
      const qy = Math.floor(w / 4096);
      const slope = (q: number) => (q / 4095) * 16 - 8;
      expect(slope(w - qy * 4096)).toBeCloseTo(0, 2); // background either side in x
      // Above (clamped to itself) 128/255, below background: (0.502 − 0) / 6 px × 2 px height.
      expect(slope(qy)).toBeCloseTo(128 / 255 / 3, 2);
    }
    const none = def.generate(8, rng, { map: 'mem:missing', jitter: 0, edge: 0 });
    expect([...none].every((v) => v === 0)).toBe(true);
  });

  it('loads a scene that names a custom plugin registered by name', () => {
    const reg = new Registry();
    registerStd(reg);
    const ramp = defineAttribute({
      name: 'acme/ramp',
      size: 1,
      params: { to: p.float(1) },
      generate: (count, _rng, v) =>
        Float32Array.from({ length: count }, (_, i) => (i / count) * v.to),
    });
    const scene = defineScene({
      name: 'acme/test',
      plugins: [ramp],
      particles: {
        main: particles({
          count: tier({ low: 10, medium: 20, high: 30 }),
          attributes: { r: ramp({ to: 2 }) },
          position: pipe(shape(sphere())),
        }),
      },
      passes: [draw('main', flatPoint())],
    });
    const json = sceneToJSON(scene);
    expect(json.plugins).toEqual(['acme/ramp']);
    expect(loadScene(json, { registry: reg })).toMatchObject({
      ok: false,
      issues: [{ path: 'plugins.0' }],
    });
    reg.register(ramp);
    const r = loadScene(json, { registry: reg });
    if (!r.ok) throw new Error(JSON.stringify(r.issues));
    expect(r.scene.name).toBe('acme/test');
    expect(ir(r.scene, reg)).toBe(ir(scene, reg));
  });

  it('reports bad input with paths and never throws', () => {
    expect(loadScene('{')).toMatchObject({ ok: false, issues: [{ path: '' }] });
    expect(loadScene({ kind: 'x' })).toMatchObject({ ok: false, issues: [{ path: 'kind' }] });
    expect(loadScene({ kind: 'scene', version: 2, passes: {} })).toMatchObject({
      ok: false,
      issues: [{ path: 'version' }, { path: 'passes' }],
    });
  });
});
