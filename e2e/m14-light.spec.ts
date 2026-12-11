import { expect, type Page, test } from '@playwright/test';
import { log, open, ready } from './helpers.js';

// FR-046, FR-047, ADR-0044: a particle carries its surface normal through the pipe in
// `x.normal`; `std/mesh` writes it from `std/meshNormals`, `std/rotate` turns it, and
// `std/light` shades by it. Test operators write a vector to the captured position, so
// the GPU's values can be read back. The model is the gallery's seashell.
const MODEL = '/examples/m7/seashell.glb';

/**
 * Mount 2000 particles on the model, with `surface` and `normals` from it, after awaiting
 * `loadSources`; `pipe` is an expression on `std`, `pt` (puts each particle on its point),
 * `nrm` (writes `x.normal` as the position) and `shade` (writes `x.life` as x). Returns the
 * captured vectors at scene time `t`.
 */
async function capture(page: Page, pipe: string, t = 0): Promise<number[][]> {
  await open(page);
  await page.evaluate(
    async ([pipe, model]) => {
      // biome-ignore lint/suspicious/noExplicitAny: the fixture page's globals
      const w = window as any;
      const { pp, std } = w;
      const op = (name: string, body: string) =>
        pp.defineOperator({
          name,
          attributes: { surface: std.meshPoints() },
          glsl: `vec3 $fn(vec3 p, Attribs a, inout Extra x) { ${body} }`,
        });
      const pt = op('test/pt', 'return $a.surface.xyz;');
      const nrm = op('test/nrm', 'return x.normal;');
      const shade = op('test/shade', 'return vec3(x.life, 0.0, 0.0);');
      const position = new Function('std', 'pt', 'nrm', 'shade', `return ${pipe}`)(
        std,
        pt,
        nrm,
        shade,
      );
      const scene = pp.defineScene({
        seed: 5,
        particles: {
          main: pp.particles({
            count: 2000,
            attributes: {
              surface: std.meshPoints({ src: model }),
              normals: std.meshNormals({ src: model }),
            },
            position: pp.pipe(...position),
          }),
        },
        passes: [pp.draw('main', std.flatPoint())],
      });
      const sources = '/packages/std/dist/sources.js';
      const { loadSources } = await import(sources);
      const failed = await loadSources(scene);
      if (failed.length) throw new Error(JSON.stringify(failed));
      w.mountScene(scene, { reveal: false, capture: true });
    },
    [pipe, MODEL] as const,
  );
  await ready(page);
  expect((await log(page)).errors).toEqual([]);
  const flat = (await page.evaluate(`(() => {
    const p = window.player; p.pause(); p.seek(${t});
    return Array.from(p.capture('main'));
  })()`)) as number[];
  const out: number[][] = [];
  for (let i = 0; i < flat.length; i += 3) out.push(flat.slice(i, i + 3));
  return out;
}

const dot = (a: number[], b: number[]) => a.reduce((s, v, k) => s + v * (b[k] as number), 0);

test('std/mesh carries each unit normal to x.normal, and rotate turns it (FR-046)', async ({
  page,
}) => {
  const turn = 'std.rotate({ x: 0.7, y: -1.1, z: 0.4, spin: 0.5 })';
  const points = await capture(page, `[std.mesh({ arrive: 0 }), ${turn}]`, 1.5);
  const normals = await capture(page, `[std.mesh({ arrive: 0 }), nrm()]`, 1.5);
  const turned = await capture(page, `[std.mesh({ arrive: 0 }), ${turn}, nrm()]`, 1.5);
  const home = await capture(page, '[pt()]');
  let moved = 0;
  for (let i = 0; i < home.length; i++) {
    const n = normals[i] as number[];
    const m = turned[i] as number[];
    expect(Math.hypot(...n)).toBeCloseTo(1, 3);
    expect(Math.hypot(...m)).toBeCloseTo(1, 3);
    // A rotation keeps dot products: the turned normal against the turned point.
    expect(dot(m, points[i] as number[])).toBeCloseTo(dot(n, home[i] as number[]), 3);
    moved = Math.max(moved, Math.hypot(...m.map((v, k) => v - (n[k] as number))));
  }
  expect(moved).toBeGreaterThan(0.5);
});

test('x.normal grows from the incoming zero as each particle lands (FR-046)', async ({ page }) => {
  const op = '[std.shape(std.sphere()), std.mesh({ arrive: 2, stagger: 0 }), nrm()]';
  const lengths = async (t: number) => (await capture(page, op, t)).map((n) => Math.hypot(...n));
  const max = (a: number[]) => Math.max(...a);
  expect(max(await lengths(0))).toBeLessThan(1e-6);
  const mid = await lengths(1);
  expect(Math.min(...mid)).toBeGreaterThan(0.3);
  expect(max(mid)).toBeLessThan(0.7);
  for (const v of await lengths(2.5)) expect(v).toBeCloseTo(1, 3);
});

test('without std/meshNormals the normal is zero and nothing fails (FR-046)', async ({ page }) => {
  await open(page);
  const errors = await page.evaluate(async (model) => {
    // biome-ignore lint/suspicious/noExplicitAny: the fixture page's globals
    const w = window as any;
    const { pp, std } = w;
    const scene = pp.defineScene({
      particles: {
        main: pp.particles({
          count: 100,
          attributes: { surface: std.meshPoints({ src: model }) },
          position: pp.pipe(std.mesh({ arrive: 0 }), std.scale(100)),
        }),
      },
      passes: [pp.draw('main', std.flatPoint())],
    });
    const sources = '/packages/std/dist/sources.js';
    const { loadSources } = await import(sources);
    return loadSources(scene);
  }, MODEL);
  expect(errors).toEqual([]);
});

test('std/light shades by the turned normal against a fixed direction (FR-047)', async ({
  page,
}) => {
  const dir = [-0.4, 0.6, 0.7];
  const len = Math.hypot(...dir);
  const lit = (n: number[]) =>
    0.15 + 0.85 * Math.min(Math.max((dot(n, dir) / len + 0.3 * Math.hypot(...n)) / 1.3, 0), 1);
  const turn = 'std.rotate({ x: 0.4, spin: 0.8 })';
  const at = async (t: number) => ({
    normals: await capture(page, `[std.mesh({ arrive: 0 }), ${turn}, nrm()]`, t),
    shades: (
      await capture(page, `[std.mesh({ arrive: 0 }), ${turn}, std.light(), shade()]`, t)
    ).map((v) => v[0] as number),
  });
  const a = await at(0);
  const b = await at(2);
  let changed = 0;
  for (let i = 0; i < a.shades.length; i++) {
    expect(a.shades[i]).toBeCloseTo(lit(a.normals[i] as number[]), 3);
    expect(b.shades[i]).toBeCloseTo(lit(b.normals[i] as number[]), 3);
    changed = Math.max(changed, Math.abs((a.shades[i] as number) - (b.shades[i] as number)));
  }
  expect(changed).toBeGreaterThan(0.3);
  // In shadow, ambient; facing the light, 1.
  expect(Math.min(...a.shades)).toBeCloseTo(0.15, 2);
  expect(Math.max(...a.shades)).toBeGreaterThan(0.98);
});
