import { expect, type Page, test } from '@playwright/test';
import { log, open, ready, waitFrames } from './helpers.js';

// FR-107 – FR-109, ADR-0043: `loadSources` reads the glTF a `std/meshPoints` names, through
// `@flecker/std/sources/mesh`; `std/mesh` moves a set from its incoming position onto the
// mesh. The model is the gallery's original seashell (tools/make-mesh.mjs).
const MODEL = '/examples/m7/seashell.glb';

/**
 * Mount one set of 2000 particles reading `src` (a URL, or `truncated` / `draco` for a bad
 * file made in the page) as the attribute `surface`, after awaiting `loadSources`. `pipe`
 * is an expression on `std` and `at` (an operator that puts each particle on its point);
 * world units are mesh heights × 100. Returns what `loadSources` reported.
 */
async function mountMesh(
  page: Page,
  src: string,
  pipe: string,
): Promise<{ src: string; message: string }[]> {
  return page.evaluate(
    async ([src, pipe, model]) => {
      // biome-ignore lint/suspicious/noExplicitAny: the fixture page's globals
      const w = window as any;
      const { pp, std } = w;
      let url = src;
      if (src === 'truncated') {
        const bytes = await (await fetch(model)).arrayBuffer();
        url = URL.createObjectURL(new Blob([bytes.slice(0, 4000)]));
      } else if (src === 'draco') {
        const json = {
          asset: { version: '2.0' },
          extensionsRequired: ['KHR_draco_mesh_compression'],
        };
        url = `data:model/gltf+json;base64,${btoa(JSON.stringify(json))}`;
      }
      const at = pp.defineOperator({
        name: 'test/at',
        attributes: { surface: std.meshPoints() },
        glsl: 'vec3 $fn(vec3 p, Attribs a, inout Extra x) { return $a.surface.xyz; }',
      });
      const position = new Function('std', 'at', `return ${pipe}`)(std, at);
      const scene = pp.defineScene({
        seed: 5,
        particles: {
          main: pp.particles({
            count: 2000,
            attributes: { surface: std.meshPoints({ src: url }) },
            position: pp.pipe(...position, std.scale(100)),
          }),
        },
        passes: [pp.draw('main', std.flatPoint())],
      });
      const sources = '/packages/std/dist/sources.js';
      const { loadSources } = await import(sources);
      const failed = await loadSources(scene);
      w.mountScene(scene, { reveal: false, capture: true });
      return failed.map((f: { src: string; message: string }) => ({
        src: f.src === url ? src : f.src,
        message: f.message,
      }));
    },
    [src, pipe, MODEL] as const,
  );
}

/** World positions of the set at scene time `t`, in mesh heights (÷ 100). */
async function points(page: Page, t = 0): Promise<number[][]> {
  const flat = (await page.evaluate(`(() => {
    const p = window.player; p.pause(); p.seek(${t});
    return Array.from(p.capture('main'));
  })()`)) as number[];
  const out: number[][] = [];
  for (let i = 0; i < flat.length; i += 3)
    out.push([flat[i] as number, flat[i + 1] as number, flat[i + 2] as number].map((v) => v / 100));
  return out;
}

/** The largest distance between matching points. */
const furthest = (a: number[][], b: number[][]) =>
  Math.max(
    ...a.map((p, i) => Math.hypot(...p.map((v, k) => v - ((b[i] as number[])[k] as number)))),
  );

/** Mounts `pipe` on the model and returns its points at each of `times`, with no errors. */
async function run(page: Page, pipe: string, times: number[]): Promise<number[][][]> {
  await open(page);
  expect(await mountMesh(page, MODEL, pipe)).toEqual([]);
  await ready(page);
  expect((await log(page)).errors).toEqual([]);
  const out = [];
  for (const t of times) out.push(await points(page, t));
  return out;
}

test('meshPoints covers the model and gives the same points on every load (FR-107)', async ({
  page,
}) => {
  const [first] = await run(page, '[at()]', [0]);
  const [again] = await run(page, '[at()]', [0]);
  expect(furthest(first as number[][], again as number[][])).toBe(0);
  // Mesh heights from the centre of the bounds: the shell is one high.
  const ys = (first as number[][]).map((p) => p[1] as number);
  expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(0.9);
  expect(Math.max(...ys) - Math.min(...ys)).toBeLessThanOrEqual(1 + 1e-4);
  expect(new Set((first as number[][]).map((p) => p.join())).size).toBeGreaterThan(1900);
});

test('std/mesh starts on the incoming shape and ends on the model (FR-107, FR-109)', async ({
  page,
}) => {
  const [home] = await run(page, '[at()]', [0]);
  const [sphere] = await run(page, '[std.shape(std.sphere())]', [0]);
  const op = '[std.shape(std.sphere()), std.mesh({ arrive: 2, stagger: 0 })]';
  const [start, mid, done] = (await run(page, op, [0, 1, 2.5])) as number[][][];
  expect(furthest(start as number[][], sphere as number[][])).toBeLessThan(1e-3);
  expect(furthest(done as number[][], home as number[][])).toBeLessThan(1e-3);
  // Halfway it is neither.
  expect(furthest(mid as number[][], home as number[][])).toBeGreaterThan(0.05);
  expect(furthest(mid as number[][], sphere as number[][])).toBeGreaterThan(0.05);
});

for (const [name, src, reason] of [
  ['a missing file (HTTP 404)', '/e2e/fixtures/data/missing.glb', /HTTP 404/],
  ['a truncated .glb', 'truncated', /cut short/],
  ['a file that requires Draco', 'draco', /needs KHR_draco_mesh_compression/],
] as const)
  test(`${name} is one error with its path, and ready fires once (FR-108)`, async ({ page }) => {
    await open(page);
    const failed = await mountMesh(page, src, '[at()]');
    expect(failed).toEqual([{ src, message: expect.stringMatching(reason) }]);
    await ready(page);
    await waitFrames(page, 3);
    const l = await log(page);
    expect(l.ready).toHaveLength(1);
    expect(l.errors).toEqual([
      { path: 'particles.main.attributes.surface', message: expect.stringMatching(reason) },
    ]);
  });
