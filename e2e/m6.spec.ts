import { expect, test } from '@playwright/test';
import { log, mountScene, open, player, ready, waitFrames } from './helpers.js';

// Counts draws into the canvas made outside an animation frame: after reveal, each would
// present a cleared drawing buffer (a blank frame), so background swaps must make none.
const STRAY_DRAWS = `(() => {
  window.__stray = 0;
  window.__inFrame = false;
  window.__watchStray = false;
  const raf = window.requestAnimationFrame;
  window.requestAnimationFrame = (cb) => raf((t) => {
    window.__inFrame = true;
    try { cb(t); } finally { window.__inFrame = false; }
  });
  const P = WebGL2RenderingContext.prototype;
  for (const name of ['drawArrays', 'drawArraysInstanced', 'drawElements', 'clear']) {
    const f = P[name];
    P[name] = function (...args) {
      if (window.__watchStray && !window.__inFrame && this.getParameter(this.DRAW_FRAMEBUFFER_BINDING) === null)
        window.__stray++;
      return f.apply(this, args);
    };
  }
})();`;

// A scene of `count` points; `look` is the draw's look params, `extra` more passes first.
const scene = (count: number, look = '{}', extra = '') => `
  const { shape, sphere, scale, depthPoint } = std;
  return pp.defineScene({
    name: 'test/m6',
    particles: {
      main: pp.particles({ count: ${count}, position: pp.pipe(shape(sphere()), scale(0.4, { of: 'minSide' })) }),
    },
    passes: [${extra} pp.draw('main', depthPoint(${look}))],
  });`;

// Build a scene in the page without mounting it.
const build = (body: string) =>
  `new Function('pp', 'L', ${JSON.stringify(body)})(window.pp, window.layers)`;

test.describe('M6 background swap (FR-005, FR-062)', () => {
  for (const tier of ['high', 'low'] as const) {
    test(`setScene keeps drawing the old scene, then swaps with no stray canvas draws (${tier})`, async ({
      page,
    }) => {
      await open(page, STRAY_DRAWS);
      await mountScene(page, scene(2000, "{ color: '#ff0000' }"), { reveal: false, tier });
      await ready(page);
      await waitFrames(page, 2);
      await page.evaluate(() => {
        (window as unknown as { __watchStray: boolean }).__watchStray = true;
      });
      const result = await page.evaluate(`(async () => {
        const p = window.player;
        const next = ${build(scene(5000, "{ color: '#00ff00' }", "pp.density('main', { size: 64 }),"))};
        const before = window.log.frames;
        const done = p.setScene(next);
        // While the new scene prepares, params address it: gets wait for the swap.
        const oldColor = p.params.get('passes.0.look.color');
        await done;
        return { oldColor, framesDuring: window.log.frames - before,
                 newColor: p.params.get('passes.1.look.color'), size: p.params.get('passes.0.size') };
      })()`);
      expect(result).toMatchObject({ oldColor: undefined, newColor: '#00ff00', size: 64 });
      await waitFrames(page, 2);
      expect(await page.evaluate(() => (window as unknown as { __stray: number }).__stray)).toBe(0);
      expect((await log(page)).errors).toEqual([]);
    });
  }

  test('the last of several quick edits wins; every promise settles', async ({ page }) => {
    await open(page);
    await mountScene(page, scene(1000), { reveal: false });
    await ready(page);
    const out = await page.evaluate(`(async () => {
      const p = window.player;
      const a = ${build(scene(1500, "{ color: '#110000' }"))};
      const b = ${build(scene(1500, "{ color: '#220000' }"))};
      const c = ${build(scene(1500, "{ color: '#330000' }"))};
      await Promise.all([p.setScene(a), p.setScene(b), p.setScene(c)]);
      return p.params.get('passes.0.look.color');
    })()`);
    expect(out).toBe('#330000');
    expect((await log(page)).errors).toEqual([]);
  });

  test('params set during a swap survive a later tier step-down', async ({ page }) => {
    await open(page);
    // minFps 1000 calls every frame slow: the player steps down once the warm-up is over.
    await mountScene(page, scene(1000), {
      reveal: false,
      tier: 'high',
      adaptive: { warmup: 1, window: 0.3, minFps: 1000 },
    });
    await ready(page);
    await page.evaluate(`(async () => {
      const p = window.player;
      const done = p.setScene(${build(scene(1200, "{ color: '#123456' }"))});
      p.params.set('passes.0.look.alpha', 0.3);
      await done;
    })()`);
    await expect.poll(async () => (await log(page)).tiers, { timeout: 8000 }).toContain('medium');
    await expect.poll(() => player(page, "p.params.get('passes.0.look.alpha')")).toBe(0.3);
    expect(await player(page, "p.params.get('passes.0.look.color')")).toBe('#123456');
  });

  test('a structural param recompiles in the background; values set meanwhile carry over', async ({
    page,
  }) => {
    await open(page, STRAY_DRAWS);
    await mountScene(page, scene(3000, '{}', "pp.density('main', { size: 128 }),"), {
      reveal: false,
      tier: 'low',
    });
    await ready(page);
    await waitFrames(page, 1);
    await page.evaluate(() => {
      (window as unknown as { __watchStray: boolean }).__watchStray = true;
    });
    await player(
      page,
      "(p.params.set('passes.0.size', 32), p.params.set('passes.1.look.alpha', 0.25))",
    );
    await expect.poll(() => player(page, "p.params.get('passes.0.size')")).toBe(32);
    expect(await player(page, "p.params.get('passes.1.look.alpha')")).toBe(0.25);
    expect(await page.evaluate(() => (window as unknown as { __stray: number }).__stray)).toBe(0);
    expect((await log(page)).errors).toEqual([]);
  });

  test('swapping a 70k scene adds no task over 50 ms (FR-062, NFR-004)', async ({
    page,
    browserName,
  }) => {
    await open(page);
    const supported = await page.evaluate(() =>
      (PerformanceObserver.supportedEntryTypes ?? []).includes('longtask'),
    );
    test.skip(!supported, `longtask entries aren't supported in ${browserName}`);
    await mountScene(page, scene(2000), { reveal: false, tier: 'high' });
    await ready(page);
    await page.evaluate(() => {
      const w = window as unknown as {
        longtasks: [number, number][];
        frameAt: number[];
        player: { on(e: string, cb: () => void): void };
      };
      w.longtasks = [];
      w.frameAt = [];
      w.player.on('frame', () => w.frameAt.push(performance.now()));
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) w.longtasks.push([e.startTime, e.duration]);
      }).observe({ type: 'longtask' });
    });
    await page.evaluate(
      `window.player.setScene(${build(scene(70_000, '{}', "pp.density('main', { size: 128 }),"))})`,
    );
    await waitFrames(page, 10);
    // A task holding a frame is drawing (70k points under test load), not swapping.
    const longest = await page.evaluate(() => {
      const w = window as unknown as { longtasks: [number, number][]; frameAt: number[] };
      const work = w.longtasks.filter(([s, d]) => !w.frameAt.some((f) => f >= s && f <= s + d));
      return Math.max(0, ...work.map(([, d]) => d));
    });
    expect(longest).toBeLessThanOrEqual(50);
  });
});

test.describe('M6 JSON scenes and presets (FR-063)', () => {
  test('a JSON scene with a custom plugin loads by registered name and renders', async ({
    page,
  }) => {
    await open(page);
    const out = await page.evaluate(`(async () => {
      const { registerStd } = await import('/packages/std/dist/register.js');
      registerStd(pp.registry);
      const tint = pp.defineLook({
        name: 'acme/tint',
        params: { color: pp.p.color('#ff8800') },
        vertex: 'float $fn(vec3 w, Attribs a, Extra x, out float depth) { depth = 0.5; return 3.0; }',
        fragment: 'vec4 $fn(vec2 c, float depth, float jitter, Extra x) { return vec4($p.color, 1.0); }',
      });
      // Saved from a code-built scene, then loaded with the plugin known only by name.
      const json = JSON.stringify(pp.sceneToJSON(pp.defineScene({
        name: 'acme/json',
        plugins: [tint],
        particles: { main: pp.particles({ count: pp.tier({ low: 100, medium: 200, high: 300 }),
          position: pp.pipe(std.shape(std.sphere()), std.scale(100)) }) },
        passes: [pp.draw('main', tint({ color: '#00ff00' }))],
      })));
      const before = pp.loadScene(json);
      pp.registry.register(tint);
      const r = pp.loadScene(json);
      if (!r.ok) return { issues: r.issues };
      window.mountScene(r.scene, { reveal: false, tier: 'low', capture: true });
      return { before: before.ok ? 'ok' : before.issues[0].path, name: r.scene.name };
    })()`);
    expect(out).toEqual({ before: 'plugins.0', name: 'acme/json' });
    await ready(page);
    await waitFrames(page, 1);
    expect(await player(page, "p.params.get('passes.0.look.color')")).toBe('#00ff00');
    expect(await player(page, 'p.capture("main").length / 3')).toBe(100);
    expect((await log(page)).errors).toEqual([]);
  });

  test('a preset saves every value and loads back with one recompile', async ({ page }) => {
    await open(page);
    await mountScene(page, scene(1000, '{}', "pp.density('main', { size: 128 }),"), {
      reveal: false,
    });
    await ready(page);
    const preset = await player<{
      version: number;
      scene: string;
      params: Record<string, unknown>;
    }>(page, 'p.params.toJSON()');
    expect(preset).toMatchObject({ version: 1, scene: 'test/m6' });
    expect(preset.params['passes.0.size']).toBe(128);
    const compiles = await page.evaluate(
      () => (window as unknown as { __stats: { compiles: number } }).__stats.compiles,
    );
    const edited = {
      ...preset,
      params: { ...preset.params, 'passes.0.size': 64, 'passes.1.look.alpha': 0.3, 'gone.path': 1 },
    };
    await page.evaluate(`window.player.params.load(${JSON.stringify(JSON.stringify(edited))})`);
    await expect.poll(() => player(page, "p.params.get('passes.0.size')")).toBe(64);
    expect(await player(page, "p.params.get('passes.1.look.alpha')")).toBe(0.3);
    const l = await log(page);
    expect(l.errors).toEqual([]);
    expect(l.warnings.map((w) => w.path)).toEqual(['gone.path']);
    // One recompile: at most each program of the scene once more.
    const after = await page.evaluate(
      () => (window as unknown as { __stats: { compiles: number } }).__stats.compiles,
    );
    expect(after - compiles).toBeLessThanOrEqual(compiles);
  });

  test('params set right after createPlayer apply to the first compile', async ({ page }) => {
    await open(page);
    await page.evaluate(`(() => {
      window.mountScene(${build(scene(500))}, { reveal: false });
      window.player.params.set('passes.0.look.alpha', 0.2);
      window.player.params.set('nope.x', 1);
    })()`);
    await ready(page);
    expect(await player(page, "p.params.get('passes.0.look.alpha')")).toBe(0.2);
    expect((await log(page)).errors.map((e) => e.path)).toEqual(['nope.x']);
  });
});
