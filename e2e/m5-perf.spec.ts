import { readFileSync } from 'node:fs';
import { expect, type Page, test } from '@playwright/test';
import { log, open, player, ready, waitFrames } from './helpers.js';

// Perf checks on the reference scene (NFR-001, NFR-003, NFR-004, NFR-006). These run on
// this machine's GPU unthrottled; the throttled profile for ADR-0007 and Q-012 is
// `node tools/profile.mjs` (M5 task 9). PP_SOAK=1 runs the allocation check for 60 s.
const perfScript = readFileSync(new URL('./perf.js', import.meta.url), 'utf8');
const SOAK = process.env.PP_SOAK === '1';
/** Bytes a frame that core and std may allocate: V8's number boxing only (ADR-0027). */
const BOXING_BUDGET = 1024;

async function mountReference(
  page: Page,
  options: Record<string, unknown> = {},
  fullViewport = false,
): Promise<void> {
  await page.evaluate(
    async ([o, full]) => {
      if (full) {
        const stage = document.getElementById('stage') as HTMLElement;
        stage.style.width = '100vw';
        stage.style.height = '100vh';
      }
      // A URL the test server serves, not a module path TypeScript resolves.
      const url = '/scenes/reference-hero.ts';
      const { default: scene } = await import(url);
      (window as unknown as { mountScene: (s: unknown, o: unknown) => void }).mountScene(scene, o);
    },
    [options, fullViewport] as const,
  );
}

// Sweep the pointer across the canvas so the scatter sim and repel stay awake.
async function sweep(page: Page, ms: number): Promise<void> {
  const box = await page.locator('canvas').first().boundingBox();
  if (!box) throw new Error('no canvas');
  const end = Date.now() + ms;
  for (let i = 0; Date.now() < end; i++) {
    const t = i / 20;
    await page.mouse.move(
      box.x + box.width * (0.5 + 0.35 * Math.cos(t)),
      box.y + box.height * (0.5 + 0.35 * Math.sin(t * 1.3)),
    );
    await page.waitForTimeout(16);
  }
}

const pct = (xs: number[], q: number) => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))] ?? Number.NaN;
};

// Tagged @perf: `pnpm e2e` runs these alone, one worker, after the rest (frame rates under a
// full parallel run say nothing about the player).
test.describe('M5 perf on the reference scene @perf', () => {
  test.beforeEach(async ({ page }, info) => {
    test.skip(
      info.project.name === 'chromium-gpu' && !info.title.includes('GPU time'),
      'the GPU project only times frames',
    );
    await page.addInitScript({ content: perfScript });
    await open(page);
  });

  test('start-up of 70k + 4k on high has no task over 50 ms (NFR-004)', async ({
    page,
    browserName,
  }) => {
    const supported = await page.evaluate(() =>
      (PerformanceObserver.supportedEntryTypes ?? []).includes('longtask'),
    );
    test.skip(!supported, `longtask entries aren't supported in ${browserName}`);
    await page.evaluate(() => {
      const w = window as unknown as { longtasks: [number, number][] };
      w.longtasks = [];
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) w.longtasks.push([e.startTime, e.duration]);
      }).observe({ type: 'longtask' });
    });
    await mountReference(page, { reveal: false, tier: 'high' });
    await ready(page);
    await waitFrames(page, 1);
    expect((await log(page)).errors).toEqual([]);
    const longest = await page.evaluate(() => {
      const w = window as unknown as { longtasks: [number, number][]; log: { ready: number[] } };
      const at = w.log.ready[0] ?? 0;
      return Math.max(0, ...w.longtasks.filter(([start]) => start < at).map(([, d]) => d));
    });
    expect(longest).toBeLessThanOrEqual(50);
  });

  test('per-frame JS stays within 1 ms and GPU time within 6 ms (NFR-003, NFR-001)', async ({
    page,
    browserName,
  }, info) => {
    // The GPU project measures the full 1440×900 @2 canvas; SwiftShader projects keep it small.
    await mountReference(
      page,
      { reveal: false, tier: 'high' },
      info.project.name === 'chromium-gpu',
    );
    await ready(page);
    await waitFrames(page, 30);
    await page.evaluate(() =>
      (window as unknown as { __perf: { start(c: unknown): void } }).__perf.start(
        document.querySelector('canvas'),
      ),
    );
    await sweep(page, 3000);
    const r = await page.evaluate(() => {
      const p = (
        window as unknown as {
          __perf: { js: number[]; gpu: number[]; gpuTimer: boolean; stop(): void };
        }
      ).__perf;
      p.stop();
      return { js: p.js, gpu: p.gpu, gpuTimer: p.gpuTimer };
    });
    expect((await log(page)).errors).toEqual([]);
    const js = { median: pct(r.js, 0.5), p95: pct(r.js, 0.95), frames: r.js.length };
    const gpu = { median: pct(r.gpu, 0.5), p95: pct(r.gpu, 0.95), samples: r.gpu.length };
    info.annotations.push({
      type: 'perf',
      description: `${browserName}: JS ms ${JSON.stringify(js)}; GPU ms ${r.gpuTimer ? JSON.stringify(gpu) : 'no timer query'}`,
    });
    console.log(info.annotations.at(-1)?.description);
    expect(js.frames).toBeGreaterThan(60);
    expect(js.median).toBeLessThanOrEqual(1);
    if (info.project.name === 'chromium-gpu') expect(r.gpuTimer).toBe(true);
    if (r.gpuTimer && gpu.samples > 10) expect(gpu.median).toBeLessThanOrEqual(6);
  });

  test('parity 10: 60 fps at laptop size, 50 fps on a throttled phone at medium (GPU time)', async ({
    browser,
  }, info) => {
    test.skip(info.project.name !== 'chromium-gpu', 'needs the real GPU');
    // This Mac only: the GPU is far faster than the reference devices; M6 confirms on them.
    const fps = async (device: Record<string, unknown>, tier: string, cpu: number) => {
      const context = await browser.newContext(device);
      const page = await context.newPage();
      await page.addInitScript({ content: perfScript });
      await open(page);
      const cdp = await context.newCDPSession(page);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpu });
      await page.evaluate(() => {
        const meta = document.createElement('meta');
        meta.name = 'viewport';
        meta.content = 'width=device-width, initial-scale=1';
        document.head.append(meta);
      });
      await mountReference(page, { reveal: false, tier }, true);
      await ready(page);
      await sweep(page, 1000);
      await page.evaluate(() => {
        const w = window as unknown as {
          __intervals: number[];
          player: { on(e: string, f: () => void): void };
        };
        w.__intervals = [];
        let last = 0;
        w.player.on('frame', () => {
          const now = performance.now();
          if (last) w.__intervals.push(now - last);
          last = now;
        });
      });
      await sweep(page, 3000);
      const intervals = await page.evaluate(
        () => (window as unknown as { __intervals: number[] }).__intervals,
      );
      expect((await log(page)).errors).toEqual([]);
      await context.close();
      return 1000 / pct(intervals, 0.5);
    };
    const laptop = await fps(
      { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 },
      'high',
      4,
    );
    const phone = await fps(
      {
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: 3,
        isMobile: true,
        hasTouch: true,
      },
      'medium',
      6,
    );
    info.annotations.push({
      type: 'perf',
      description: `laptop ${laptop.toFixed(1)} fps, phone ${phone.toFixed(1)} fps`,
    });
    console.log(info.annotations.at(-1)?.description);
    expect(laptop).toBeGreaterThanOrEqual(58);
    expect(phone).toBeGreaterThanOrEqual(50);
  });

  test('a param set uploads one uniform once; steady frames upload no params (NFR-003)', async ({
    page,
  }) => {
    await page.evaluate(() => {
      const w = window as unknown as { __uniforms: number };
      w.__uniforms = 0;
      const P = WebGL2RenderingContext.prototype as unknown as Record<string, unknown>;
      for (const name of Object.getOwnPropertyNames(P)) {
        if (!/^uniform(\d|Matrix)/.test(name)) continue;
        const f = P[name] as (...a: unknown[]) => unknown;
        P[name] = function (this: unknown, ...a: unknown[]) {
          w.__uniforms++;
          return f.apply(this, a);
        };
      }
    });
    await mountReference(page, { reveal: false, tier: 'high', reducedMotion: 'ignore' });
    await ready(page);
    // Let the intro finish and the scatter sim fall asleep, so the passes that run are stable.
    await page.waitForFunction(
      () =>
        (window as unknown as { player: { awake: Record<string, boolean> } }).player.awake
          .scatter === false,
    );
    await waitFrames(page, 5);
    // Uniform calls per frame, for `n` frames, after `action` runs.
    const perFrame = (n: number, action = '') =>
      page.evaluate(
        ([count, act]) =>
          new Promise<number[]>((resolve) => {
            const w = window as unknown as {
              __uniforms: number;
              player: { on(e: string, f: () => void): () => void };
            };
            const out: number[] = [];
            let last = w.__uniforms;
            const off = w.player.on('frame', () => {
              out.push(w.__uniforms - last);
              last = w.__uniforms;
              if (out.length === count) {
                off();
                resolve(out);
              }
            });
            if (act) new Function('p', act)(w.player);
          }),
        [n, action] as const,
      );
    const steady = await perFrame(6);
    const base = steady[0] ?? 0;
    expect(steady.every((c) => c === base)).toBe(true);
    const after = await perFrame(3, "p.params.set('passes.2.look.alpha', 0.8)");
    expect(after).toEqual([base + 1, base, base]);
  });

  test('the frame loop allocates nothing in core or std (NFR-006)', async ({
    page,
    browserName,
  }, info) => {
    test.skip(browserName !== 'chromium', 'the sampling heap profiler needs CDP (Chromium)');
    test.setTimeout(SOAK ? 120_000 : 40_000);
    await mountReference(page, { reveal: false, tier: 'high' });
    await ready(page);
    // Keyframe a colour and a float too, so timeline tracks are measured (ADR-0035).
    const tracks = await page.evaluate(async () => {
      const w = window as unknown as {
        pp: { defineScene(s: unknown): unknown };
        player: {
          debug: {
            inspect(): { params: { path: string; param: { type: string }; structural: boolean }[] };
          };
          setScene(s: unknown): Promise<void>;
        };
        __scene: unknown;
      };
      const params = w.player.debug.inspect().params.filter((x) => !x.structural);
      const color = params.find((x) => x.param.type === 'color')?.path as string;
      const float = params.find((x) => x.param.type === 'float')?.path as string;
      const { default: scene } = await import('/scenes/reference-hero.ts' as string);
      await w.player.setScene(
        w.pp.defineScene({
          ...(scene as object),
          timeline: {
            [color]: [
              [0, '#ff8800'],
              [2, '#0088ff'],
              [4, '#ff8800'],
            ],
            [float]: [
              [0, 0.5],
              [3, 1],
            ],
          },
        }),
      );
      return [color, float];
    });
    expect(tracks.every(Boolean)).toBe(true);
    // Warm every path the sweep takes until V8 has optimised the hot functions: unoptimised
    // code boxes intermediate doubles, which is the engine's start-up cost, not the loop's.
    await sweep(page, 6000);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('HeapProfiler.enable');
    await cdp.send('HeapProfiler.collectGarbage');
    const heap0 = (await cdp.send('Runtime.getHeapUsage')) as { usedSize: number };
    await cdp.send('HeapProfiler.startSampling', {
      samplingInterval: 32,
      includeObjectsCollectedByMajorGC: true,
      includeObjectsCollectedByMinorGC: true,
    });
    const frames0 = (await log(page)).frames;
    await sweep(page, SOAK ? 60_000 : 5000);
    const { profile } = (await cdp.send('HeapProfiler.stopSampling')) as {
      profile: { head: Node };
    };
    const frames = (await log(page)).frames - frames0;
    await cdp.send('HeapProfiler.collectGarbage');
    const heap1 = (await cdp.send('Runtime.getHeapUsage')) as { usedSize: number };
    interface Node {
      callFrame: { functionName: string; url: string; lineNumber: number };
      selfSize: number;
      children: Node[];
    }
    const sites = new Map<string, number>();
    let bytes = 0;
    const walk = (n: Node) => {
      const url = n.callFrame.url;
      if (n.selfSize > 0 && /\/packages\/(core|std)\/dist\//.test(url)) {
        bytes += n.selfSize;
        const site = `${n.callFrame.functionName || '(anonymous)'} ${url.split('/packages/')[1]}:${n.callFrame.lineNumber + 1}`;
        sites.set(site, (sites.get(site) ?? 0) + n.selfSize);
      }
      for (const c of n.children) walk(c);
    };
    walk(profile.head);
    const perFrame = bytes / Math.max(frames, 1);
    const growth = heap1.usedSize - heap0.usedSize;
    info.annotations.push({
      type: 'perf',
      description: `${frames} frames, ${perFrame.toFixed(0)} B/frame in core/std, heap growth ${growth} B; ${JSON.stringify(Object.fromEntries([...sites].sort((x, y) => y[1] - x[1]).map(([k, v]) => [k, Math.round(v / Math.max(frames, 1))])))}`,
    });
    console.log(info.annotations.at(-1)?.description);
    expect(frames).toBeGreaterThan(SOAK ? 1000 : 100);
    // ADR-0027: what is left is V8 boxing doubles at call boundaries (rAF timestamps, event
    // coordinates, uniform arguments), a few hundred bytes a frame. An object, array or
    // closure per frame per pass would exceed the budget; the heap must not grow either.
    expect(perFrame).toBeLessThanOrEqual(BOXING_BUDGET);
    expect(growth).toBeLessThan(256 * 1024);
  });
});
