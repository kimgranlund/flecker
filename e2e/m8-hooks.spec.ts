import { expect, type Page, test } from '@playwright/test';
import { log, mountScene, open, player, ready, waitFrames } from './helpers.js';

// ADR-0034: what devtools reads from a player (FR-090, FR-091). `inspect` and the `scene`
// event expose the compiled scene; pass timing makes no GL query until it is switched on.

const COUNT_QUERIES = `(() => {
  const P = WebGL2RenderingContext.prototype;
  const begin = P.beginQuery;
  window.__queries = 0;
  P.beginQuery = function (...a) { window.__queries++; return begin.apply(this, a); };
})();`;

const SCENE = `const { shape, sphere, scale, flatPoint } = std;
  return pp.defineScene({ name: 'test/hooks',
    particles: { main: pp.particles({ count: 2000,
      position: pp.pipe(shape(sphere()), scale(100)) }) },
    passes: [pp.draw('main', flatPoint())],
  });`;

type Info = {
  passes: { id: string; kind: string; program?: string }[];
  programs: { id: string; vertex: string; fragment: string; sources: number }[];
  params: { path: string; type: string; structural: boolean }[];
  tier: string;
};

const inspect = (page: Page) =>
  player<Info | null>(
    page,
    `(() => { const i = p.debug.inspect(); if (!i) return null; return {
      passes: i.ir.passes.map((x) => ({ id: x.id, kind: x.kind, program: x.program })),
      programs: i.ir.programs.map((x) => ({ id: x.id, vertex: x.vertex, fragment: x.fragment,
        sources: x.sourceMap.length })),
      params: i.params.map((x) => ({ path: x.path, type: x.param.type, structural: x.structural })),
      tier: i.tier }; })()`,
  );

test('inspect returns the compiled passes, GLSL and every param with its schema (ADR-0034)', async ({
  page,
}) => {
  await open(page, COUNT_QUERIES);
  await mountScene(page, `const std = window.std; ${SCENE}`);
  await ready(page);
  const info = await inspect(page);
  expect(info).not.toBeNull();
  const i = info as Info;
  const draw = i.passes.find((x) => x.kind === 'draw');
  expect(draw?.id).toBe('passes.0');
  const prog = i.programs.find((x) => x.id === draw?.program);
  expect(prog?.vertex).toContain('#version 300 es');
  expect(prog?.fragment).toContain('#version 300 es');
  expect(prog?.sources).toBeGreaterThan(0);
  // A uniform param and a structural one, with their schemas.
  expect(i.params.find((x) => x.path === 'passes.0.look.color')).toEqual({
    path: 'passes.0.look.color',
    type: 'color',
    structural: false,
  });
  expect(i.params.find((x) => x.path === 'particles.main.attributes.uv.scale')).toEqual({
    path: 'particles.main.attributes.uv.scale',
    type: 'vec2',
    structural: true,
  });
  expect(i.tier).toMatch(/high|medium|low/);
  expect((await log(page)).errors).toEqual([]);
});

test('the scene event fires once per compile that becomes current (ADR-0034)', async ({ page }) => {
  await open(page, COUNT_QUERIES);
  await mountScene(page, `const std = window.std; ${SCENE}`);
  await ready(page);
  await page.evaluate(() => {
    const w = window as unknown as {
      player: { on(e: string, cb: () => void): void };
      scenes: number;
    };
    w.scenes = 0;
    w.player.on('scene', () => w.scenes++);
  });
  const scenes = () => page.evaluate(() => (window as unknown as { scenes: number }).scenes);
  // A value param sets a uniform: no new compile.
  await player(page, 'p.params.set("passes.0.look.color", "#ff8800")');
  await waitFrames(page, 2);
  expect(await scenes()).toBe(0);
  // A structural param rebuilds in the background, then swaps.
  await player(page, 'p.params.set("particles.main.attributes.uv.scale", [3, 3])');
  await expect.poll(scenes).toBe(1);
  // setScene swaps in a new compile.
  await page.evaluate(
    `window.player.setScene(new Function('pp', 'std', ${JSON.stringify(SCENE)})(window.pp, window.std))`,
  );
  await expect.poll(scenes).toBe(2);
  expect((await log(page)).errors).toEqual([]);
});

test('pass timing makes no query until switched on, and stops when switched off (ADR-0034)', async ({
  page,
}) => {
  await open(page, COUNT_QUERIES);
  await mountScene(page, `const std = window.std; ${SCENE}`);
  await ready(page);
  await waitFrames(page, 10);
  const queries = () => page.evaluate(() => (window as unknown as { __queries: number }).__queries);
  expect(await queries()).toBe(0);
  expect(await player<number>(page, 'p.debug.passTimes().size')).toBe(0);

  const can = await player<boolean>(page, 'p.debug.timePasses(true)');
  const ext = await page.evaluate(
    () =>
      (document.querySelector('canvas') as HTMLCanvasElement)
        .getContext('webgl2')
        ?.getExtension('EXT_disjoint_timer_query_webgl2') != null,
  );
  expect(can).toBe(ext);
  await waitFrames(page, 10);
  if (can) {
    expect(await queries()).toBeGreaterThan(0);
    // Results arrive a few frames late; every timed id is a pass of the scene.
    await expect
      .poll(() => player<string[]>(page, 'Array.from(p.debug.passTimes().keys())'), {
        timeout: 10_000,
      })
      .toContain('passes.0');
    const ms = await player<number>(page, 'p.debug.passTimes().get("passes.0")');
    expect(ms).toBeGreaterThanOrEqual(0);
  } else {
    expect(await queries()).toBe(0);
  }

  await player(page, 'p.debug.timePasses(false)');
  const after = await queries();
  await waitFrames(page, 10);
  expect(await queries()).toBe(after);
  expect(await player<number>(page, 'p.debug.passTimes().size')).toBe(0);
  expect((await log(page)).errors).toEqual([]);
});

test('timing survives a context loss and restore (ADR-0034)', async ({ page }) => {
  await open(page, COUNT_QUERIES);
  await mountScene(page, `const std = window.std; ${SCENE}`);
  await ready(page);
  const can = await player<boolean>(page, 'p.debug.timePasses(true)');
  test.skip(!can, 'no EXT_disjoint_timer_query_webgl2 in this browser');
  await page.evaluate(async () => {
    const gl = (document.querySelector('canvas') as HTMLCanvasElement).getContext('webgl2');
    const lose = gl?.getExtension('WEBGL_lose_context');
    lose?.loseContext();
    await new Promise((r) => setTimeout(r, 100));
    lose?.restoreContext();
  });
  await expect.poll(async () => (await log(page)).restored).toBe(1);
  const before = await page.evaluate(() => (window as unknown as { __queries: number }).__queries);
  await waitFrames(page, 10);
  expect(
    await page.evaluate(() => (window as unknown as { __queries: number }).__queries),
  ).toBeGreaterThan(before);
  expect((await log(page)).errors).toEqual([]);
});
