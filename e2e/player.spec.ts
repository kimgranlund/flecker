import { expect, test } from '@playwright/test';
import { log, mount, open, player, probePixel, stats, waitFrames } from './helpers.js';

test.describe('M1 runtime shell', () => {
  test.beforeEach(async ({ page }) => {
    await open(page);
  });

  test('draws a raw-pass gradient and fires ready once (FR-001, FR-044, FR-050)', async ({
    page,
  }) => {
    await mount(page);
    await waitFrames(page, 3);
    const px = await probePixel(page);
    expect(px[1]).toBeGreaterThan(100); // green = uv.x ≈ 0.5
    expect(px[2]).toBeGreaterThan(100); // blue = uv.y ≈ 0.5
    expect(px[3]).toBe(255);
    const l = await log(page);
    expect(l.ready).toHaveLength(1);
    expect(typeof l.ready[0]).toBe('number');
    // One tier from the probe; a touch phone emulation probes `medium` (quality-tiers spec).
    expect(l.tiers).toHaveLength(1);
    expect(['high', 'medium']).toContain(l.tiers[0]);
    expect(l.errors).toEqual([]);
    expect(await player(page, 'p.state')).toBe('running');
  });
});

test.describe('M1 lifecycle', () => {
  test.beforeEach(async ({ page }) => {
    await open(page);
  });

  test('canvas is decorative: aria-hidden and not focusable (NFR-030)', async ({ page }) => {
    await mount(page);
    await waitFrames(page, 1);
    const attrs = await page.evaluate(() => {
      const c = document.getElementById('c') as HTMLCanvasElement;
      return { hidden: c.getAttribute('aria-hidden'), tab: c.tabIndex };
    });
    expect(attrs).toEqual({ hidden: 'true', tab: -1 });
  });

  test('reveal runs as a compositor animation, or not at all (FR-055)', async ({ page }) => {
    await mount(page);
    await waitFrames(page, 1);
    const anims = await page.evaluate(() =>
      (document.getElementById('c') as HTMLCanvasElement)
        .getAnimations()
        .map((a) => (a.effect as KeyframeEffect).getTiming().duration),
    );
    expect(anims).toHaveLength(1);
    expect(anims[0]).toBeCloseTo(2100, 3);
    expect((await log(page)).ready[0]).toBeCloseTo(
      await page.evaluate(() =>
        Number((document.getElementById('c') as HTMLCanvasElement).getAnimations()[0]?.startTime),
      ),
      // Firefox rounds timeline times to 20 µs, so allow 0.05 ms.
      1,
    );

    await player(page, 'p.destroy()');
    await mount(page, { reveal: false });
    await waitFrames(page, 1);
    const none = await page.evaluate(() => {
      const c = document.getElementById('c') as HTMLCanvasElement;
      return { count: c.getAnimations().length, opacity: c.style.opacity };
    });
    expect(none).toEqual({ count: 0, opacity: '1' });
  });

  test('sizes the buffer to CSS size × clamped DPR and follows resizes (FR-003)', async ({
    page,
  }) => {
    // Force high so the tier's DPR cap (quality-tiers spec) doesn't apply on a touch phone.
    await mount(page, { reveal: false, tier: 'high' });
    await waitFrames(page, 1);
    const dpr = await page.evaluate(() => devicePixelRatio);
    const scale = Math.min(Math.max(dpr, 1), 2);
    const size = () =>
      page.evaluate(() => {
        const c = document.getElementById('c') as HTMLCanvasElement;
        return [c.width, c.height];
      });
    expect(await size()).toEqual([Math.round(300 * scale), Math.round(200 * scale)]);
    await page.evaluate(() => {
      (document.getElementById('stage') as HTMLElement).style.width = '150px';
    });
    await expect.poll(size).toEqual([Math.round(150 * scale), Math.round(200 * scale)]);
  });

  test('stops drawing off-screen and while the page is hidden (FR-051)', async ({ page }) => {
    await mount(page, { reveal: false, snapshotOnHide: false });
    await waitFrames(page, 3);

    await page.evaluate(() => {
      const s = (document.getElementById('stage') as HTMLElement).style;
      s.position = 'absolute';
      s.top = '-5000px';
    });
    await page.waitForTimeout(300);
    const offA = (await stats(page)).draws;
    await page.waitForTimeout(300);
    expect((await stats(page)).draws).toBe(offA);

    await page.evaluate(() => {
      (document.getElementById('stage') as HTMLElement).style.top = '0px';
    });
    await waitFrames(page, 3);

    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        get: () => 'hidden',
      });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    const hidA = (await stats(page)).draws;
    await page.waitForTimeout(300);
    expect((await stats(page)).draws).toBe(hidA);

    await page.evaluate(() => {
      delete (document as unknown as { visibilityState?: string }).visibilityState;
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await waitFrames(page, 3);
  });

  test('reduced motion freezes time and applies live (FR-052, NFR-031)', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await mount(page, { reveal: false }, ['gradient'], {
      phases: { intro: { delay: 1, duration: 2 } },
    });
    await page.waitForFunction(
      () => (window as unknown as { log: { frames: number } }).log.frames >= 1,
    );
    await page.waitForTimeout(300);
    const frozen = await player<number>(page, 'p.clock.elapsed');
    expect(frozen).toBe(3); // end of the last phase
    const framesA = (await log(page)).frames;
    await page.waitForTimeout(300);
    expect((await log(page)).frames).toBe(framesA);

    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await waitFrames(page, 5);
    expect(await player<number>(page, 'p.clock.elapsed')).toBeGreaterThan(frozen);

    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.waitForTimeout(200);
    const t = await player<number>(page, 'p.clock.elapsed');
    await page.waitForTimeout(300);
    expect(await player<number>(page, 'p.clock.elapsed')).toBe(t);
  });

  test("reducedMotion 'ignore' keeps playing under reduce (NFR-031)", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await mount(page, { reveal: false, reducedMotion: 'ignore' });
    await waitFrames(page, 5);
    expect(await player<number>(page, 'p.clock.elapsed')).toBeGreaterThan(0);
  });

  test('pause, play and seek; seeking twice gives the same frame (FR-002, FR-021)', async ({
    page,
  }) => {
    await mount(page, { reveal: false });
    await waitFrames(page, 3);
    await player(page, 'p.pause()');
    expect(await player(page, 'p.state')).toBe('paused');
    await page.waitForTimeout(100);
    const framesA = (await log(page)).frames;
    await page.waitForTimeout(300);
    expect((await log(page)).frames).toBe(framesA);

    const a = await probePixel(page, 'p.seek(7.3)');
    const zero = await probePixel(page, 'p.seek(0)');
    const b = await probePixel(page, 'p.seek(7.3)');
    expect(zero).not.toEqual(a);
    expect(b).toEqual(a);
    expect(await player<number>(page, 'p.clock.elapsed')).toBe(7.3);

    await player(page, 'p.play()');
    await waitFrames(page, 3);
    expect(await player<number>(page, 'p.clock.elapsed')).toBeGreaterThan(7.3);
  });

  test('seeking to a time gives the frame continuous play drew there (FR-021)', async ({
    page,
  }) => {
    await mount(page, { reveal: false });
    await waitFrames(page, 10);
    const played = await probePixel(page);
    const t = await page.evaluate(() => (window as unknown as { __pixelTime: number }).__pixelTime);
    expect(t).toBeGreaterThan(0);
    await player(page, 'p.pause()');
    await probePixel(page, 'p.seek(0)');
    const sought = await probePixel(page, `p.seek(${t})`);
    // Pixel difference under 1 % per channel (≤ 2 of 255).
    for (let i = 0; i < 4; i++) {
      expect(Math.abs((sought[i] as number) - (played[i] as number))).toBeLessThanOrEqual(2);
    }
  });

  test('switching to reduced motion mid-intro freezes at the intro end (FR-052)', async ({
    page,
  }) => {
    await mount(page, { reveal: false }, ['gradient'], {
      phases: { intro: { delay: 0, duration: 5 } },
    });
    await waitFrames(page, 5);
    expect(await player<number>(page, 'p.clock.elapsed')).toBeLessThan(5);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect.poll(() => player<number>(page, 'p.clock.elapsed')).toBe(5);
    expect(await player<number>(page, 'p.clock.phases.intro')).toBe(1);
  });

  test('setScene while the context is lost sets up after restore (FR-002, FR-054)', async ({
    page,
  }) => {
    await mount(page, { reveal: false });
    await waitFrames(page, 2);
    await page.evaluate(async () => {
      const w = window as unknown as {
        pp: typeof import('../packages/core/src/index.js');
        fx: { gradient: () => never };
        player: { setScene(s: unknown): Promise<void> };
        ext: WEBGL_lose_context;
      };
      const gl = (document.getElementById('c') as HTMLCanvasElement).getContext('webgl2');
      w.ext = gl?.getExtension('WEBGL_lose_context') as WEBGL_lose_context;
      w.ext.loseContext();
      await new Promise((r) => setTimeout(r, 50));
      await w.player.setScene(w.pp.defineScene({ passes: [w.fx.gradient()] }));
      w.ext.restoreContext();
    });
    await expect.poll(() => player(page, 'p.state')).toBe('running');
    const px = await probePixel(page);
    expect(px[3]).toBe(255);
    expect((await log(page)).errors).toEqual([]);
  });

  test('null options are treated as defaults and never throw (NFR-032)', async ({ page }) => {
    const ok = await page.evaluate(async () => {
      const w = window as unknown as { pp: typeof import('../packages/core/src/index.js') };
      const canvas = document.getElementById('c') as HTMLCanvasElement;
      const p = w.pp.createPlayer(canvas, w.pp.defineScene(), null as unknown as undefined);
      const ready = await new Promise<number>((r) => p.on('ready', r));
      const state = p.state;
      p.destroy();
      return { ready: typeof ready, state };
    });
    expect(ok).toEqual({ ready: 'number', state: 'running' });
  });

  test('autoplay false starts paused with one frame drawn (FR-002)', async ({ page }) => {
    await mount(page, { reveal: false, autoplay: false });
    await page.waitForFunction(
      () => (window as unknown as { log: { frames: number } }).log.frames >= 1,
    );
    await page.waitForTimeout(200);
    expect((await log(page)).frames).toBe(1);
    expect(await player(page, 'p.state')).toBe('paused');
    expect(await player<number>(page, 'p.clock.elapsed')).toBe(0);
  });

  test('shows a snapshot on pagehide and removes it on pageshow (FR-053)', async ({ page }) => {
    await mount(page, { reveal: false });
    await waitFrames(page, 3);
    // Read the overlay in the same task as the event: no await in between (ADR-0014).
    const shown = await page.evaluate(() => {
      window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }));
      const o = document.querySelector('canvas[data-pp-snapshot]') as HTMLCanvasElement | null;
      if (!o) return null;
      const d = o.getContext('2d')?.getImageData(o.width >> 1, o.height >> 1, 1, 1).data;
      return {
        display: o.style.display,
        alpha: d?.[3],
        green: d?.[1],
        aria: o.getAttribute('aria-hidden'),
      };
    });
    expect(shown).not.toBeNull();
    expect(shown?.display).toBe('');
    expect(shown?.alpha).toBe(255);
    expect(shown?.green).toBeGreaterThan(100);
    expect(shown?.aria).toBe('true');

    const hidden = await page.evaluate(() => {
      window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
      return (document.querySelector('canvas[data-pp-snapshot]') as HTMLCanvasElement).style
        .display;
    });
    expect(hidden).toBe('none');
  });

  test('survives context loss and keeps scene time (FR-054)', async ({ page }) => {
    await mount(page, { reveal: false });
    await waitFrames(page, 5);
    await page.evaluate(() => {
      const gl = (document.getElementById('c') as HTMLCanvasElement).getContext('webgl2');
      (window as unknown as { ext: WEBGL_lose_context | null }).ext =
        gl?.getExtension('WEBGL_lose_context') ?? null;
      (window as unknown as { ext: WEBGL_lose_context }).ext.loseContext();
    });
    await expect.poll(() => player(page, 'p.state')).toBe('lost');
    const before = await player<number>(page, 'p.clock.elapsed');
    expect((await log(page)).lost).toBe(1);

    await page.evaluate(() =>
      (window as unknown as { ext: WEBGL_lose_context }).ext.restoreContext(),
    );
    await expect.poll(() => player(page, 'p.state')).toBe('running');
    await waitFrames(page, 3);
    const l = await log(page);
    expect(l.restored).toBe(1);
    expect(l.ready).toHaveLength(1);
    expect(await player<number>(page, 'p.clock.elapsed')).toBeGreaterThanOrEqual(before);
    expect(
      await page.evaluate(
        () => (window as unknown as { fx: { fxStats: { setup: number } } }).fx.fxStats.setup,
      ),
    ).toBe(2);
    const px = await probePixel(page);
    expect(px[3]).toBe(255);
  });

  test('a pass that throws is reported once and skipped (ADR-0018)', async ({ page }) => {
    await mount(page, { reveal: false }, ['throwing', 'gradient']);
    await waitFrames(page, 5);
    const l = await log(page);
    expect(l.errors).toEqual([{ path: 'passes.0', message: 'raw pass failed' }]);
    const px = await probePixel(page);
    expect(px[3]).toBe(255);
  });

  test('never throws into host code; bad input falls back and still fires ready (NFR-032)', async ({
    page,
  }) => {
    const result = await page.evaluate(async () => {
      const w = window as unknown as { pp: typeof import('../packages/core/src/index.js') };
      const errors: string[] = [];
      const ready: number[] = [];
      const p = w.pp.createPlayer(null as unknown as HTMLCanvasElement, w.pp.defineScene());
      p.on('error', (e) => errors.push(e.path));
      p.on('ready', (t) => ready.push(t));
      p.play();
      p.seek(Number.NaN);
      await new Promise((r) => setTimeout(r, 50));
      return { errors, ready: ready.length, state: p.state };
    });
    expect(result).toEqual({ errors: ['seek', 'canvas'], ready: 1, state: 'fallback' });

    await page.evaluate(() => {
      const w = window as unknown as {
        mount: (o: object) => void;
        player: { on: (e: string, cb: () => void) => void };
      };
      w.mount({ reveal: false });
      w.player.on('ready', () => {
        throw new Error('listener failed');
      });
    });
    await waitFrames(page, 2);
    expect((await log(page)).errors).toEqual([{ path: 'on.ready', message: 'listener failed' }]);
  });

  test('destroy during preparing emits nothing (FR-050)', async ({ page }) => {
    await page.evaluate(() => {
      const w = window as unknown as { mount: () => void; player: { destroy(): void } };
      w.mount();
      w.player.destroy();
    });
    await page.waitForTimeout(200);
    const l = await log(page);
    expect(l.ready).toEqual([]);
    expect(l.tiers).toEqual([]);
    expect(l.frames).toBe(0);
    expect(await player(page, 'p.state')).toBe('destroyed');
  });

  test('setScene replaces the passes and releases the old ones (FR-002)', async ({ page }) => {
    await mount(page, { reveal: false });
    await waitFrames(page, 2);
    await page.evaluate(async () => {
      const w = window as unknown as {
        pp: typeof import('../packages/core/src/index.js');
        fx: { gradient: (o?: { cycle: number }) => never };
        player: { setScene(s: unknown): Promise<void> };
      };
      await w.player.setScene(
        w.pp.defineScene({ clock: { startOffset: 2 }, passes: [w.fx.gradient({ cycle: 4 })] }),
      );
    });
    await waitFrames(page, 2);
    const fx = await page.evaluate(
      () =>
        (window as unknown as { fx: { fxStats: { setup: number; dispose: number } } }).fx.fxStats,
    );
    expect(fx).toEqual({ setup: 2, dispose: 1 });
    expect(await player<number>(page, 'p.clock.time')).toBeGreaterThanOrEqual(2);
  });
});

test.describe('M1 without WebGL2', () => {
  test('falls back, shows the poster and fires ready within a frame (FR-050)', async ({ page }) => {
    await open(
      page,
      `(() => {
        const get = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
          return type === 'webgl2' ? null : get.call(this, type, ...rest);
        };
      })();`,
    );
    const poster =
      'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/%3E';
    await mount(page, { poster });
    await page.waitForFunction(
      () => (window as unknown as { log: { ready: number[] } }).log.ready.length > 0,
    );
    const l = await log(page);
    expect(l.ready).toHaveLength(1);
    expect(l.readyAt).toBeLessThan(50);
    expect(l.tiers).toEqual(['none']);
    expect(await player(page, 'p.state')).toBe('fallback');
    expect(
      await page.evaluate(() => document.querySelector('#stage img')?.getAttribute('src')),
    ).toBe(poster);
  });
});

test.describe('M1 cleanup', () => {
  test('destroy releases every GL object, observer and listener over 100 remounts (NFR-041)', async ({
    page,
  }) => {
    await open(page);
    const base = await stats(page);
    await page.evaluate(async () => {
      const w = window as unknown as {
        mount: (o: object) => { ready: number[] };
        player: { destroy(): void };
      };
      for (let i = 0; i < 100; i++) {
        const l = w.mount({ reveal: false });
        while (l.ready.length === 0) await new Promise((r) => setTimeout(r, 0));
        w.player.destroy();
      }
    });
    const after = await stats(page);
    expect({ live: after.live, listeners: after.listeners, observers: after.observers }).toEqual({
      live: base.live,
      listeners: base.listeners,
      observers: base.observers,
    });
    const draws = after.draws;
    await page.waitForTimeout(200);
    expect((await stats(page)).draws).toBe(draws);
  });

  test('mounts on fresh canvases clean up too (NFR-041)', async ({ page }) => {
    await open(page);
    const base = await stats(page);
    const errors = await page.evaluate(async () => {
      const w = window as unknown as {
        mount: (
          o: object,
          p?: string[],
          c?: object,
          canvas?: HTMLCanvasElement,
        ) => { ready: number[]; errors: unknown[] };
        player: { destroy(): void };
      };
      const stage = document.getElementById('stage') as HTMLElement;
      const all: unknown[] = [];
      for (let i = 0; i < 20; i++) {
        const canvas = document.createElement('canvas');
        stage.append(canvas);
        const l = w.mount({ reveal: false }, ['gradient'], {}, canvas);
        while (l.ready.length === 0) await new Promise((r) => setTimeout(r, 0));
        all.push(...l.errors);
        w.player.destroy();
        canvas.remove();
      }
      return all;
    });
    expect(errors).toEqual([]);
    const after = await stats(page);
    expect({ live: after.live, listeners: after.listeners, observers: after.observers }).toEqual({
      live: base.live,
      listeners: base.listeners,
      observers: base.observers,
    });
  });
});
