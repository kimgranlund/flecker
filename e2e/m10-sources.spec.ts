import { expect, type Page, test } from '@playwright/test';
import { log, open, ready, waitFrames } from './helpers.js';

// FR-106, ADR-0038: `loadSources` from `@flecker/std/sources` loads what a scene's
// `std/imagePoints` and `std/pathPoints` name; a source that fails is one `error` with the
// attribute's path, and `ready` still fires once. The SVGs are fixtures made for this test.

const DATA = '/e2e/fixtures/data';

/**
 * Mount one set whose position is its `src` attribute (`attr`, an expression on `std`), in
 * world units × 100, after awaiting `loadSources` (unless `load` is false). `op`, an
 * expression on `std`, replaces that with an operator, which then reads the attribute as
 * `name`. Returns what `loadSources` reported.
 */
async function mountSource(
  page: Page,
  kind: 'imagePoints' | 'pathPoints',
  attr: string,
  load = true,
  op = '',
  name = 'src',
): Promise<{ src: string; message: string }[]> {
  return page.evaluate(
    async ([kind, attr, load, op, name]) => {
      // biome-ignore lint/suspicious/noExplicitAny: the fixture page's globals
      const w = window as any;
      const { pp, std } = w;
      const url = '/packages/std/dist/sources.js';
      const { loadSources } = await import(url);
      const at = pp.defineOperator({
        name: 'test/at',
        attributes: { [name]: std[kind]() },
        glsl: `vec3 $fn(vec3 p, Attribs a, inout Extra x) { return vec3($a.${name}.xy * 100.0, 0.0); }`,
      });
      const scene = pp.defineScene({
        seed: 3,
        particles: {
          main: pp.particles({
            count: 2000,
            attributes: { [name]: new Function('std', `return ${attr}`)(std) },
            position: op
              ? pp.pipe(new Function('std', `return ${op}`)(std), std.scale(100))
              : pp.pipe(at()),
          }),
        },
        passes: [pp.draw('main', std.flatPoint())],
      });
      const failed = load ? await loadSources(scene) : [];
      w.mountScene(scene, { reveal: false, capture: true });
      return failed;
    },
    [kind, attr, load, op, name] as const,
  );
}

/** World positions of the set at scene time `t`, back in source units (÷ 100). */
async function points(page: Page, t = 0): Promise<[number, number, number][]> {
  const flat = (await page.evaluate(`(() => {
    const p = window.player; p.pause(); p.seek(${t});
    return Array.from(p.capture('main'));
  })()`)) as number[];
  const out: [number, number, number][] = [];
  for (let i = 0; i < flat.length; i += 3)
    out.push([
      (flat[i] as number) / 100,
      (flat[i + 1] as number) / 100,
      (flat[i + 2] as number) / 100,
    ]);
  return out;
}

/** The largest distance between matching points of `a` and `b`. */
const furthest = (a: number[][], b: number[][]) =>
  Math.max(
    ...a.map((p, i) => Math.hypot(...p.map((v, k) => v - ((b[i] as number[])[k] as number)))),
  );

/** The attribute's own points (the `at` operator), then the operator's, at each of `times`. */
async function compare(
  page: Page,
  kind: 'imagePoints' | 'pathPoints',
  attr: string,
  op: string,
  name: string,
  times: number[],
): Promise<{ home: [number, number, number][]; at: [number, number, number][][] }> {
  await mountSource(page, kind, attr, true, '', name);
  await ready(page);
  const home = await points(page);
  await open(page);
  await mountSource(page, kind, attr, true, op, name);
  await ready(page);
  expect((await log(page)).errors).toEqual([]);
  const at = [];
  for (const t of times) at.push(await points(page, t));
  return { home, at };
}

test.beforeEach(async ({ page }) => {
  await open(page);
});

test('an SVG with only a viewBox is sampled in its own shape (FR-104)', async ({ page }) => {
  // 100 × 200, filled on its top half: half a height wide, so |x| ≤ 0.25 and 0 ≤ y ≤ 0.5.
  const failed = await mountSource(
    page,
    'imagePoints',
    `std.imagePoints({ src: '${DATA}/tall.svg', by: 'alpha', size: 64, jitter: 0 })`,
  );
  expect(failed).toEqual([]);
  await ready(page);
  expect((await log(page)).errors).toEqual([]);
  const pts = await points(page);
  expect(pts.length).toBe(2000);
  for (const [x, y] of pts) {
    expect(Math.abs(x)).toBeLessThanOrEqual(0.25 + 1e-3);
    expect(y).toBeGreaterThanOrEqual(-1e-3);
    expect(y).toBeLessThanOrEqual(0.5 + 1e-3);
  }
  expect(Math.max(...pts.map((p) => p[0]))).toBeGreaterThan(0.2);
  expect(Math.min(...pts.map((p) => p[1]))).toBeLessThan(0.05);
});

test('a PNG data: URL is sampled by darkness (FR-104)', async ({ page }) => {
  // 40 × 20, black on its left half: |x| ≤ 1, and every dark pick has x < 0.
  const png = await page.evaluate(() => {
    const c = Object.assign(document.createElement('canvas'), { width: 40, height: 20 });
    const g = c.getContext('2d') as CanvasRenderingContext2D;
    g.fillStyle = '#fff';
    g.fillRect(0, 0, 40, 20);
    g.fillStyle = '#000';
    g.fillRect(0, 0, 20, 20);
    return c.toDataURL('image/png');
  });
  const failed = await mountSource(
    page,
    'imagePoints',
    `std.imagePoints({ src: '${png}', by: 'dark', size: 40, threshold: 0.5, jitter: 0 })`,
  );
  expect(failed).toEqual([]);
  await ready(page);
  expect((await log(page)).errors).toEqual([]);
  const pts = await points(page);
  for (const [x, y] of pts) {
    expect(x).toBeGreaterThanOrEqual(-1 - 1e-3);
    expect(x).toBeLessThan(0);
    expect(Math.abs(y)).toBeLessThanOrEqual(0.5 + 1e-3);
  }
});

test('an .svg file gives its shapes as path points, not its defs (FR-105)', async ({ page }) => {
  // A square from 10 to 90 in a 100 viewBox: every point 0.4 from the centre on x or y.
  const failed = await mountSource(
    page,
    'pathPoints',
    `std.pathPoints({ src: '${DATA}/square.svg' })`,
  );
  expect(failed).toEqual([]);
  await ready(page);
  expect((await log(page)).errors).toEqual([]);
  for (const [x, y] of await points(page))
    expect(Math.max(Math.abs(x), Math.abs(y))).toBeCloseTo(0.4, 3);
});

test('a missing file is one error with its path, and ready fires once (FR-106)', async ({
  page,
}) => {
  const failed = await mountSource(
    page,
    'imagePoints',
    `std.imagePoints({ src: '${DATA}/missing.png' })`,
  );
  expect(failed).toEqual([
    { src: `${DATA}/missing.png`, message: expect.stringContaining('missing.png') },
  ]);
  await ready(page);
  await waitFrames(page, 3);
  const l = await log(page);
  expect(l.ready).toHaveLength(1);
  expect(l.errors).toEqual([
    { path: 'particles.main.attributes.src', message: expect.stringContaining('missing.png') },
  ]);
});

test('an SVG element with a transform is one error naming it (FR-106)', async ({ page }) => {
  const failed = await mountSource(
    page,
    'pathPoints',
    `std.pathPoints({ src: '${DATA}/transformed.svg' })`,
  );
  expect(failed).toHaveLength(1);
  expect(failed[0]?.message).toMatch(/#moved has a transform/);
  await ready(page);
  await waitFrames(page, 3);
  const l = await log(page);
  expect(l.ready).toHaveLength(1);
  expect(l.errors).toEqual([
    {
      path: 'particles.main.attributes.src',
      message: expect.stringMatching(/#moved has a transform/),
    },
  ]);
});

test('a source that was never loaded says to call loadSources (FR-106)', async ({ page }) => {
  await mountSource(page, 'pathPoints', `std.pathPoints({ src: '${DATA}/square.svg' })`, false);
  await ready(page);
  const l = await log(page);
  expect(l.ready).toHaveLength(1);
  expect(l.errors).toEqual([
    { path: 'particles.main.attributes.src', message: expect.stringContaining('loadSources') },
  ]);
});

test('std/image puts each particle on its pixel once assembled, from a cloud before (FR-104)', async ({
  page,
}) => {
  const attr = `std.imagePoints({ src: '${DATA}/tall.svg', by: 'alpha', size: 64 })`;
  const op = 'std.image({ assemble: 2, stagger: 0, scatter: 1, relief: 0, breathe: 0 })';
  const { home, at } = await compare(page, 'imagePoints', attr, op, 'pixels', [0, 1, 2.5]);
  const [start, mid, done] = at as [
    [number, number, number][],
    [number, number, number][],
    [number, number, number][],
  ];
  expect(furthest(done, home)).toBeLessThan(1e-3);
  // At 0 each is up to `scatter` from home; halfway, closer; the cloud is not a point.
  expect(furthest(start, home)).toBeLessThanOrEqual(1 + 1e-3);
  const off = (q: number[][]) =>
    q.reduce((s, p, i) => s + furthest([p], [home[i] as number[]]), 0) / q.length;
  expect(off(start)).toBeGreaterThan(0.2);
  expect(off(mid)).toBeLessThan(off(start));
});

test('std/path keeps every particle on the line while drawing, then lets go (FR-105)', async ({
  page,
}) => {
  const attr = `std.pathPoints({ src: '${DATA}/square.svg' })`;
  const op = 'std.path({ draw: 2, hold: 2, release: 1, drift: 0.1 })';
  const { home, at } = await compare(page, 'pathPoints', attr, op, 'line', [1, 3, 4.5]);
  const [drawing, held, going] = at as [
    [number, number, number][],
    [number, number, number][],
    [number, number, number][],
  ];
  expect(furthest(drawing, home)).toBeLessThan(1e-3);
  expect(furthest(held, home)).toBeLessThan(1e-3);
  // Halfway through letting go: up to half of `drift` on each axis.
  expect(furthest(going, home)).toBeLessThanOrEqual(0.05 * Math.sqrt(3) + 1e-3);
  expect(furthest(going, home)).toBeGreaterThan(0.01);
});
