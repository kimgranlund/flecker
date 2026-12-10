import { expect, test } from '@playwright/test';
import { log, mountScene, open, player, ready, sample, waitFrames } from './helpers.js';

const TIERED = `
  const { shape, sphere, scale, depthPoint } = std;
  return pp.defineScene({
    particles: {
      main: pp.particles({
        count: pp.tier({ low: 1000, medium: 2000, high: 3000 }),
        position: pp.pipe(shape(sphere()), scale(0.4, { of: 'minSide' })),
      }),
    },
    passes: [pp.draw('main', depthPoint({ size: pp.tier({ low: 1, medium: 2, high: 3 }) }))],
  });`;

test.describe('M5 quality tiers (FR-013, quality-tiers spec)', () => {
  test.beforeEach(async ({ page }) => {
    await open(page);
  });

  for (const [tier, count, size] of [
    ['low', 1000, 1],
    ['medium', 2000, 2],
    ['high', 3000, 3],
  ] as const) {
    test(`a forced ${tier} tier picks its counts, params and DPR cap`, async ({ page }) => {
      await mountScene(page, TIERED, { reveal: false, capture: true, tier });
      await ready(page);
      await waitFrames(page, 1);
      const l = await log(page);
      expect(l.errors).toEqual([]);
      expect(l.tiers).toEqual([tier]);
      expect(await player<number>(page, 'p.capture("main").length / 3')).toBe(count);
      expect(await player<number>(page, 'p.params.get("passes.0.look.size")')).toBe(size);
      // Drawing-buffer DPR is min(devicePixelRatio, options max 2, tier cap).
      const dpr = await page.evaluate(() => {
        const c = document.querySelector('canvas') as HTMLCanvasElement;
        return { ratio: c.width / c.clientWidth, device: devicePixelRatio };
      });
      const cap = { low: 1, medium: 1.5, high: 2 }[tier];
      expect(dpr.ratio).toBeCloseTo(Math.min(Math.max(dpr.device, 1), cap), 2);
    });
  }
});

test.describe('M5 adaptive downgrade (ADR-0015)', () => {
  test.beforeEach(async ({ page }) => {
    await open(page);
  });

  /** Make every frame take about `ms` of main-thread time. */
  const slowFrames = (ms: number) => `(() => {
    window.__slow = p.on('frame', () => { const end = performance.now() + ${ms}; while (performance.now() < end) {} });
  })()`;

  test('sustained slow frames step down one tier at a time to low, then stop', async ({ page }) => {
    await mountScene(page, TIERED, {
      reveal: false,
      capture: true,
      tier: 'high',
      adaptive: { warmup: 0.2, window: 0.4 },
    });
    await ready(page);
    await player(page, slowFrames(30));
    await expect
      .poll(async () => (await log(page)).tiers, { timeout: 8000 })
      .toEqual(['high', 'medium', 'low']);
    // The step-down recompiled with the low entries once its prepare finished.
    await expect
      .poll(() => player<number>(page, 'p.capture("main").length / 3'), { timeout: 4000 })
      .toBe(1000);
    expect(await player<number>(page, 'p.params.get("passes.0.look.size")')).toBe(1);
    await page.waitForTimeout(1200);
    expect((await log(page)).tiers).toEqual(['high', 'medium', 'low']);
    expect((await log(page)).errors).toEqual([]);
  });

  test('one long stall or fast frames never step down; adaptive: false never does', async ({
    page,
  }) => {
    await mountScene(page, TIERED, {
      reveal: false,
      tier: 'high',
      // minFps 3: frames under parallel test load stay well inside 333 ms, while the 400 ms
      // stall would push a window's average over it if it were counted.
      adaptive: { warmup: 0.2, window: 0.4, minFps: 3 },
    });
    await ready(page);
    // A single 400 ms stall (like a tab switch or GC pause) resets the window.
    await player(
      page,
      '(() => { const end = performance.now() + 400; while (performance.now() < end) {} })()',
    );
    await page.waitForTimeout(1500);
    expect((await log(page)).tiers).toEqual(['high']);

    await mountScene(page, TIERED, { reveal: false, tier: 'high', adaptive: false });
    await ready(page);
    await player(page, slowFrames(30));
    await page.waitForTimeout(1500);
    expect((await log(page)).tiers).toEqual(['high']);
    await player(page, 'p.destroy()');
  });

  test('the step-down adds no task over 50 ms (NFR-004)', async ({ page, browserName }) => {
    const supported = await page.evaluate(() =>
      (PerformanceObserver.supportedEntryTypes ?? []).includes('longtask'),
    );
    test.skip(!supported, `longtask entries aren't supported in ${browserName}`);
    const big = TIERED.replace('high: 3000', 'high: 70000').replace(
      'medium: 2000',
      'medium: 45000',
    );
    // minFps 1000 calls every frame slow, so the player steps down without busy frames of
    // ours in the way: any long task seen is the step-down's own.
    await mountScene(page, big, {
      reveal: false,
      capture: true,
      tier: 'high',
      adaptive: { warmup: 0.2, window: 0.4, minFps: 1000 },
    });
    await ready(page);
    // Record long tasks and frame times. A task holding a frame is drawing, not stepping
    // down; under parallel test load the GPU makes those slow on their own (perf, task 8).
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
    await expect
      .poll(async () => (await log(page)).tiers, { timeout: 8000 })
      .toEqual(['high', 'medium', 'low']);
    await expect
      .poll(() => player<number>(page, 'p.capture("main").length / 3'), { timeout: 4000 })
      .toBe(1000);
    const longest = await page.evaluate(() => {
      const w = window as unknown as { longtasks: [number, number][]; frameAt: number[] };
      const work = w.longtasks.filter(([s, d]) => !w.frameAt.some((f) => f >= s && f <= s + d));
      return Math.max(0, ...work.map(([, d]) => d));
    });
    expect(longest).toBeLessThanOrEqual(50);
  });
});

const NO_WEBGL2 = `(() => {
  const get = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
    return type === 'webgl2' ? null : get.call(this, type, ...rest);
  };
})();`;

// Hide the float render-target extensions, as on some mobile GPUs.
const NO_FLOAT = `(() => {
  const get = WebGL2RenderingContext.prototype.getExtension;
  WebGL2RenderingContext.prototype.getExtension = function (name) {
    return /color_buffer_(half_)?float|texture_float_linear/.test(name) ? null : get.call(this, name);
  };
})();`;

test.describe('M5 fallback (FR-056, FR-050)', () => {
  test('without WebGL2 and no poster the canvas stays transparent; tier none, ready once', async ({
    page,
  }) => {
    await open(page, NO_WEBGL2);
    await mountScene(page, TIERED, {});
    await ready(page);
    await page.waitForTimeout(100);
    const l = await log(page);
    expect(l.ready).toHaveLength(1);
    expect(l.tiers).toEqual(['none']);
    expect(l.errors).toEqual([]);
    expect(await player(page, 'p.state')).toBe('fallback');
    expect(await page.evaluate(() => document.querySelectorAll('#stage img').length)).toBe(0);
  });

  test('a poster given as a function is shown from its blob, then released on destroy', async ({
    page,
  }) => {
    await open(page, NO_WEBGL2);
    await page.evaluate(() => {
      (window as unknown as { posterFn: () => Promise<Blob> }).posterFn = () =>
        Promise.resolve(
          new Blob(['<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>'], {
            type: 'image/svg+xml',
          }),
        );
    });
    await page.evaluate(`(() => {
      const scene = new Function('pp', 'L', ${JSON.stringify(TIERED)})(window.pp, window.layers);
      window.mountScene(scene, { poster: window.posterFn });
    })()`);
    await ready(page);
    await expect
      .poll(() => page.evaluate(() => document.querySelector('#stage img')?.getAttribute('src')))
      .toMatch(/^blob:/);
    expect((await log(page)).tiers).toEqual(['none']);
    await player(page, 'p.destroy()');
    expect(await page.evaluate(() => document.querySelectorAll('#stage img').length)).toBe(0);
  });

  test('without float render targets an M4 scene still runs, with 8-bit density', async ({
    page,
  }) => {
    await open(page, NO_FLOAT);
    await mountScene(
      page,
      `const { shape, sphere, scale, displace, scatter, pointerTrail, depthPoint } = std;
       return pp.defineScene({
         particles: { main: pp.particles({ count: 5000, position: pp.pipe(shape(sphere()), scale(0.4, { of: 'minSide' }), displace(pp.state('scatter'))) }) },
         signals: { pointer: pointerTrail() },
         state: { scatter: pp.simulate('main', scatter({ trail: pp.signal('pointer') })) },
         passes: [pp.density('main'), pp.draw('main', depthPoint())],
       });`,
      { reveal: false },
    );
    await ready(page);
    await waitFrames(page, 3);
    const l = await log(page);
    expect(l.ready).toHaveLength(1);
    expect(l.errors).toEqual([]);
    expect(l.tiers).toHaveLength(1);
    expect(l.tiers[0]).not.toBe('none');
    expect(await player(page, 'p.state')).toBe('running');
    expect(await player(page, 'p.readState("scatter").length')).toBe(5000 * 4);
  });
});

test.describe('M5 emitFrom and drift (FR-018, ADR-0026)', () => {
  test.beforeEach(async ({ page }) => {
    await open(page);
  });

  // main: a sphere of radius 0.4 × minSide (80 px in the 300 × 200 fixture), pushed 30 px
  // right on screen; sparks start on main's sphere and drift outward.
  const SPARKS = (distance: number) => `
    const { shape, sphere, scale, translate, drift, depthPoint } = std;
    const nudge = pp.defineOperator({
      name: 'test/nudge', stage: 'clip',
      glsl: 'vec3 $fn(vec3 s, Attribs a, inout Extra x) { return s + vec3(30.0, 0.0, 0.0); }',
    });
    return pp.defineScene({
      particles: {
        main: pp.particles({ count: 2000, position: pp.pipe(shape(sphere()), scale(0.4, { of: 'minSide' }), nudge()) }),
        sparks: pp.particles({ count: 500, position: pp.pipe(pp.emitFrom('main'), drift({ life: 5, distance: ${distance} })) }),
      },
      passes: [pp.draw('main', depthPoint()), pp.draw('sparks', depthPoint())],
    });`;

  const radii = (page: import('@playwright/test').Page, stage = 'world') =>
    player<number[]>(
      page,
      `(() => { const w = p.capture('sparks', '${stage}'); const r = [];
        for (let i = 0; i < w.length; i += 3) r.push(Math.hypot(w[i], w[i + 1], w[i + 2]));
        return r; })()`,
    );

  test("sparks start on main's shape and skip its screen-stage operators", async ({ page }) => {
    await mountScene(page, SPARKS(0), { reveal: false, capture: true });
    await ready(page);
    expect((await log(page)).errors).toEqual([]);
    const r = await radii(page);
    expect(r).toHaveLength(500);
    for (const x of r) expect(x).toBeCloseTo(80, 1);
    // main is nudged 30 px on screen; sparks are not.
    const shift = await player<number[]>(
      page,
      `[p.capture('main', 'screen')[0] - p.capture('main')[0], p.capture('sparks', 'screen')[0] - p.capture('sparks')[0]]`,
    );
    expect(shift[0]).toBeCloseTo(30, 3);
    expect(shift[1]).toBeCloseTo(0, 3);
    // One param path moves both sets.
    await player(page, 'p.params.set("particles.main.position.1.factor", 0.2)');
    const after = await radii(page);
    expect(after[0]).toBeCloseTo(40, 1);
  });

  test('drift moves sparks outward over their life, up to distance × radius', async ({ page }) => {
    await mountScene(page, SPARKS(1.4), { reveal: false, capture: true });
    await ready(page);
    const r = await radii(page);
    const min = Math.min(...r);
    const max = Math.max(...r);
    expect(min).toBeGreaterThanOrEqual(80 - 0.5);
    // Staggered phases: some near birth, some far out, none past (1 + 1.4) × 80.
    expect(min).toBeLessThan(100);
    expect(max).toBeGreaterThan(150);
    expect(max).toBeLessThanOrEqual(2.4 * 80 + 0.5);
    // Half a second later most sparks are further out (those that wrapped start again).
    await player(page, 'p.pause(); p.seek(p.clock.elapsed)');
    const t0 = await radii(page);
    await player(page, 'p.seek(p.clock.elapsed + 0.5)');
    const t1 = await radii(page);
    const out = t1.filter((x, i) => x > (t0[i] ?? 0)).length;
    expect(out).toBeGreaterThan(400);
  });
});

test.describe('M5 glowPoint (FR-042)', () => {
  test.beforeEach(async ({ page }) => {
    await open(page);
  });

  // One spark at the centre with a set life and intro, drawn by glowPoint over black.
  const GLOW = (look: string) => `
    const { glowPoint } = std;
    const at = pp.defineOperator({
      name: 'test/spark',
      params: { life: pp.p.float(0.2), intro: pp.p.float(1) },
      glsl: 'vec3 $fn(vec3 p, Attribs a, inout Extra x) { x.life = $p.life; x.intro = $p.intro; return vec3(0.0); }',
    });
    return pp.defineScene({
      particles: { s: pp.particles({ count: 1, position: pp.pipe(at()) }) },
      passes: [pp.draw('s', glowPoint(${look})), L.probe()],
    });`;
  const red = async (page: import('@playwright/test').Page, action: string) =>
    ((await sample(page, [[0, 0]], `p.pause(); ${action}; p.seek(p.clock.elapsed)`))[0] ?? [])[0] ??
    0;

  test('fades in and out by x.life and hides until the intro has run', async ({ page }) => {
    await mountScene(
      page,
      GLOW("{ color: '#FFFFFF', alpha: 1, size: 20, core: 0.5, jitterAmp: 0, jitterBase: 1 }"),
      { reveal: false },
    );
    await ready(page);
    expect((await log(page)).errors).toEqual([]);
    const at = (life: number) => red(page, `p.params.set('particles.s.position.0.life', ${life})`);
    const full = await at(0.2);
    expect(full).toBeGreaterThan(250);
    expect(await at(0)).toBeLessThan(5); // born: fade-in starts at 0
    const rising = await at(0.02); // half way through the 4 % fade-in, in linear light
    expect(rising).toBeGreaterThan(100);
    expect(rising).toBeLessThan(230);
    const falling = await at(0.65); // half way through the 30–100 % fade-out
    expect(falling).toBeGreaterThan(100);
    expect(falling).toBeLessThan(230);
    expect(await at(0.999)).toBeLessThan(5);
    await at(0.2);
    expect(await red(page, "p.params.set('particles.s.position.0.intro', 0)")).toBeLessThan(5);
  });

  test('has a halo beyond its core, and additive light keeps a white point white', async ({
    page,
  }) => {
    await mountScene(
      page,
      GLOW("{ color: '#FFFFFF', alpha: 1, size: 40, core: 0.25, jitterAmp: 0, jitterBase: 1 }"),
      { reveal: false },
    );
    await ready(page);
    // 40 px across: core within 5 px of the centre, halo out to 20 px.
    const [core, halo, outside] = await sample(page, [
      [0, 0],
      [9, 0],
      [24, 0],
    ]);
    expect(core?.[0]).toBeGreaterThan(250);
    expect(halo?.[0]).toBeGreaterThan(20);
    expect(halo?.[0]).toBeLessThan(core?.[0] ?? 0);
    expect(outside?.[0]).toBe(0);
    // Additive (alpha 0) leaves destination alpha alone; additive 0 paints over.
    expect(core?.[3]).toBe(0);
    const [over] = await sample(page, [[0, 0]], "p.params.set('passes.0.look.additive', 0)");
    expect(over?.[3]).toBeGreaterThan(250);
  });
});

test.describe('M5 present pass (ADR-0007, FR-043)', () => {
  // Two additive glowPoint draws of one dim spark: in the linear path the light adds before
  // encoding, sRGB(2v) = 122; encoded per draw it adds after, 2 × sRGB(v) = 176.
  const OVERLAP = `
    const { glowPoint } = std;
    const look = () => glowPoint({ color: '#808080', alpha: 0.45, size: 40, core: 0.5, jitterAmp: 0, jitterBase: 1 });
    const at = pp.defineOperator({
      name: 'test/spark',
      params: {},
      glsl: 'vec3 $fn(vec3 p, Attribs a, inout Extra x) { x.life = 0.2; x.intro = 1.0; return vec3(0.0); }',
    });
    return pp.defineScene({
      particles: { s: pp.particles({ count: 1, position: pp.pipe(at()) }) },
      passes: [pp.draw('s', look()), pp.draw('s', look()), L.probe()],
    });`;
  const SWATCH = `return pp.defineScene({ passes: [pp.screen(L.disc({ radius: 2000, color: '#5E8484' })), L.probe()] });`;

  for (const [name, tier, script, overlap] of [
    ['linear on high', 'high', undefined, 122],
    ['linear on medium', 'medium', undefined, 122],
    ['per draw on low', 'low', undefined, 176],
    ['per draw without float targets', 'high', NO_FLOAT, 176],
  ] as const) {
    test(`${name}: #5E8484 reads back within 2`, async ({ page }) => {
      await open(page, script);
      await mountScene(page, SWATCH, { reveal: false, tier });
      await ready(page);
      expect((await log(page)).errors).toEqual([]);
      const [swatch] = await sample(page, [[0, 0]]);
      for (const [i, want] of [94, 132, 132, 255].entries())
        expect(Math.abs((swatch?.[i] ?? -999) - want)).toBeLessThanOrEqual(2);
    });

    test(`${name}: additive overlaps add in its colour space`, async ({ page }) => {
      await open(page, script);
      await mountScene(page, OVERLAP, { reveal: false, tier });
      await ready(page);
      expect((await log(page)).errors).toEqual([]);
      const [px] = await sample(page, [[0, 0]]);
      expect(Math.abs((px?.[0] ?? -999) - overlap)).toBeLessThanOrEqual(3);
    });
  }
});
