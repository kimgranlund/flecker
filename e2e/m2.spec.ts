import { expect, test } from '@playwright/test';
import { log, mountScene, open, player, ready, sample, stats, waitFrames } from './helpers.js';

const close = (got: number[] | undefined, want: number[], tol = 1) => {
  expect(got).toHaveLength(want.length);
  for (const [i, w] of want.entries())
    expect(Math.abs((got?.[i] ?? -999) - w)).toBeLessThanOrEqual(tol);
};

test.describe('M2 linked screen passes', () => {
  test.beforeEach(async ({ page }) => {
    await open(page);
  });

  test('authored sRGB hex reads back exactly, opaque and at half alpha (ADR-0007)', async ({
    page,
  }) => {
    await mountScene(page, 'return pp.defineScene({ passes: [pp.screen(L.fill()), L.probe()] })', {
      reveal: false,
    });
    await ready(page);
    close((await sample(page, [[0, 0]]))[0], [0x5e, 0x84, 0x84, 255]);

    await player(
      page,
      'p.setScene(window.pp.defineScene({ passes: [window.pp.screen(window.layers.tint()), window.layers.probe()] }))',
    );
    // Premultiplied canvas: rgb × alpha (128/255).
    close((await sample(page, [[0, 0]]))[0], [47, 66, 66, 128]);
    expect((await log(page)).errors).toEqual([]);
  });

  test('two instances of one layer are namespaced and draw independently (FR-072)', async ({
    page,
  }) => {
    await mountScene(
      page,
      `return pp.defineScene({ passes: [
        pp.screen(L.disc({ center: [-60, 0], radius: 20, color: '#ff0000' }), L.disc({ center: [60, 0], radius: 20, color: '#0000ff' })),
        L.probe(),
      ] })`,
      { reveal: false },
    );
    await ready(page);
    const [left, mid, right] = await sample(page, [
      [-60, 0],
      [0, 0],
      [60, 0],
    ]);
    close(left, [255, 0, 0, 255]);
    close(mid, [0, 0, 0, 0]);
    close(right, [0, 0, 255, 255]);
  });

  test('identical passes share a program but keep their own uniforms; set never recompiles (FR-061)', async ({
    page,
  }) => {
    await mountScene(
      page,
      `return pp.defineScene({ passes: [
        pp.screen(L.disc({ radius: 2000, color: '#ff0000' })),
        pp.screen(L.disc({ radius: 20, color: '#00ff00' })),
        L.probe(),
      ] })`,
      { reveal: false },
    );
    await ready(page);
    const compiles = (await stats(page)).compiles;
    // One vertex + one fragment shader for both passes, plus the present pass's two (ADR-0007).
    expect(compiles).toBe(4);
    let [centre, edge] = await sample(page, [
      [0, 0],
      [60, 0],
    ]);
    close(centre, [0, 255, 0, 255]);
    close(edge, [255, 0, 0, 255]);

    [centre, edge] = await sample(
      page,
      [
        [0, 0],
        [60, 0],
      ],
      `p.params.set('passes.1.layers.0.color', '#0000ff')`,
    );
    close(centre, [0, 0, 255, 255]);
    close(edge, [255, 0, 0, 255]);
    expect(await player(page, `p.params.get('passes.1.layers.0.color')`)).toBe('#0000ff');
    expect((await stats(page)).compiles).toBe(compiles);
  });

  test('a shader that fails to compile is reported with its plugin path and line; the rest still draws (NFR-040, NFR-053)', async ({
    page,
  }) => {
    await mountScene(
      page,
      `return pp.defineScene({ passes: [pp.screen(L.fill(), L.broken()), pp.screen(L.fill({ color: '#00ff00' })), L.probe()] })`,
      { reveal: false },
    );
    await ready(page);
    const l = await log(page);
    expect(l.errors.length).toBeGreaterThanOrEqual(1);
    expect(l.errors[0]?.path).toBe('passes.0.layers.1');
    expect(l.errors[0]?.message).toMatch(/^demo\/broken, line 3: /);
    expect(await player(page, 'p.state')).toBe('running');
    close((await sample(page, [[0, 0]]))[0], [0, 255, 0, 255]);
  });

  test('when no pass can render, the player falls back and ready still fires once (ADR-0019)', async ({
    page,
  }) => {
    await mountScene(page, 'return pp.defineScene({ passes: [pp.screen(L.broken())] })', {
      reveal: false,
    });
    await ready(page);
    expect(await player(page, 'p.state')).toBe('fallback');
    const l = await log(page);
    expect(l.ready).toHaveLength(1);
    expect(l.errors[0]?.path).toBe('passes.0.layers.0');
  });

  test('JSON scenes resolve registered plugins by name; unknown ones error with a path (FR-063, FR-071)', async ({
    page,
  }) => {
    await mountScene(
      page,
      `pp.registry.register(L.fill);
       const json = JSON.stringify({ passes: [pp.screen(L.fill({ color: '#ff0000' })), { kind: 'pass', name: 'acme/missing', params: {} }] });
       const passes = JSON.parse(json).passes;
       passes.push(L.probe());
       return pp.defineScene({ passes });`,
      { reveal: false },
    );
    await ready(page);
    const l = await log(page);
    expect(l.errors).toEqual([
      { path: 'passes.1', message: expect.stringContaining('unknown plugin "acme/missing"') },
    ]);
    close((await sample(page, [[0, 0]]))[0], [255, 0, 0, 255]);
    await page.evaluate(() =>
      (
        window as unknown as { pp: { registry: { unregister(n: string): void } } }
      ).pp.registry.unregister('demo/fill'),
    );
  });

  test('bad values are rejected, out-of-range ones clamped with one warn, unknown paths reported (FR-064)', async ({
    page,
  }) => {
    await mountScene(page, 'return pp.defineScene({ passes: [pp.screen(L.disc())] })', {
      reveal: false,
    });
    await ready(page);
    await player(
      page,
      `(p.params.set('passes.0.layers.0.radius', 'big'), p.params.set('passes.0.layers.0.radius', -5), p.params.set('passes.0.layers.0.radius', -6), p.params.set('nope.x', 1))`,
    );
    const l = await log(page);
    expect(l.errors.map((e) => e.path)).toEqual(['passes.0.layers.0.radius', 'nope.x']);
    expect(l.warnings).toEqual([
      { path: 'passes.0.layers.0.radius', message: 'value clamped to 0' },
    ]);
    expect(await player(page, `p.params.get('passes.0.layers.0.radius')`)).toBe(0);
  });

  test('a structural param re-prepares the scene and keeps other values (FR-062)', async ({
    page,
  }) => {
    await mountScene(
      page,
      'return pp.defineScene({ passes: [L.counted(), pp.screen(L.disc())] })',
      { reveal: false },
    );
    await ready(page);
    const before = await page.evaluate(
      () =>
        (window as unknown as { layers: { fxStats: { counted: number } } }).layers.fxStats.counted,
    );
    await player(
      page,
      `(p.params.set('passes.1.layers.0.radius', 33), p.params.batch(() => { p.params.set('passes.0.n', 3); p.params.set('passes.0.n', 4); }))`,
    );
    const after = await page.evaluate(
      () =>
        (window as unknown as { layers: { fxStats: { counted: number } } }).layers.fxStats.counted,
    );
    expect(after).toBe(before + 1);
    expect(await player(page, `p.params.get('passes.0.n')`)).toBe(4);
    expect(await player(page, `p.params.get('passes.1.layers.0.radius')`)).toBe(33);
    expect((await log(page)).errors).toEqual([]);
  });

  test('a param set before context loss survives the restore (FR-054)', async ({ page }) => {
    await mountScene(page, 'return pp.defineScene({ passes: [pp.screen(L.fill()), L.probe()] })', {
      reveal: false,
    });
    await ready(page);
    await player(page, `p.params.set('passes.0.layers.0.color', '#ff0000')`);
    await page.evaluate(() => {
      const c = document.getElementById('c') as HTMLCanvasElement;
      const ext = (c.getContext('webgl2') as WebGL2RenderingContext).getExtension(
        'WEBGL_lose_context',
      );
      (window as unknown as { ext: WEBGL_lose_context | null }).ext = ext;
      ext?.loseContext();
    });
    await page.waitForFunction(
      () => (window as unknown as { log: { lost: number } }).log.lost === 1,
    );
    await page.evaluate(() =>
      (window as unknown as { ext: WEBGL_lose_context }).ext.restoreContext(),
    );
    await page.waitForFunction(
      () => (window as unknown as { log: { restored: number } }).log.restored === 1,
    );
    close((await sample(page, [[0, 0]]))[0], [255, 0, 0, 255]);
  });

  test('reaches ready without animation frames, as in a hidden tab (scheduler)', async ({
    page,
  }) => {
    await page.evaluate(() => {
      window.requestAnimationFrame = () => 0;
    });
    await mountScene(
      page,
      'return pp.defineScene({ passes: [pp.screen(L.fill(), L.disc(), L.pulse())] })',
      { reveal: false },
    );
    await ready(page);
    expect((await log(page)).ready).toHaveLength(1);
  });

  test('no start-up task exceeds 50 ms (NFR-004)', async ({ page, browserName }) => {
    const supported = await page.evaluate(() =>
      (PerformanceObserver.supportedEntryTypes ?? []).includes('longtask'),
    );
    test.skip(!supported, `longtask entries aren't supported in ${browserName}`);
    await page.evaluate(() => {
      const w = window as unknown as { longtasks: number[] };
      w.longtasks = [];
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) w.longtasks.push(e.duration);
      }).observe({ type: 'longtask' });
    });
    // Eight distinct programs.
    await mountScene(
      page,
      `const passes = [];
       for (let i = 0; i < 8; i++) passes.push(pp.screen(...Array.from({ length: i + 1 }, () => L.disc({ radius: 10 + i }))));
       return pp.defineScene({ passes });`,
      { reveal: false },
    );
    await ready(page);
    await waitFrames(page, 2);
    const longest = await page.evaluate(() =>
      Math.max(0, ...(window as unknown as { longtasks: number[] }).longtasks),
    );
    expect(longest).toBeLessThanOrEqual(50);
  });
});

test.describe('M2 re-entrancy', () => {
  test.beforeEach(async ({ page }) => {
    await open(page);
  });

  test('destroy from an error listener during start-up releases everything (NFR-041)', async ({
    page,
  }) => {
    const base = await stats(page);
    const outcome = await page.evaluate(async () => {
      const w = window as unknown as {
        pp: {
          defineScene(i: object): unknown;
          screen(...l: unknown[]): unknown;
          createPlayer(
            c: unknown,
            s: unknown,
            o: object,
          ): { on(e: string, cb: (x?: unknown) => void): void; destroy(): void; state: string };
        };
        layers: Record<string, (o?: object) => unknown>;
      };
      const { pp, layers: L } = w;
      const scene = pp.defineScene({
        passes: [pp.screen(L.fill?.()), pp.screen(L.disc?.(), L.broken?.()), L.counted?.()],
      });
      const player = pp.createPlayer(document.getElementById('c'), scene, { reveal: false });
      const seen: string[] = [];
      player.on('error', () => {
        seen.push('error');
        player.destroy();
      });
      player.on('ready', () => seen.push('ready'));
      await new Promise((r) => setTimeout(r, 300));
      return { seen, state: player.state };
    });
    expect(outcome).toEqual({ seen: ['error'], state: 'destroyed' });
    const after = await stats(page);
    expect({ live: after.live, listeners: after.listeners, observers: after.observers }).toEqual({
      live: base.live,
      listeners: base.listeners,
      observers: base.observers,
    });
  });

  test('setScene from an error listener during setScene runs after it, and wins', async ({
    page,
  }) => {
    await mountScene(page, 'return pp.defineScene({ passes: [pp.screen(L.fill()), L.probe()] })', {
      reveal: false,
    });
    await ready(page);
    await page.evaluate(async () => {
      const w = window as unknown as {
        pp: { defineScene(i: object): unknown; screen(...l: unknown[]): unknown };
        layers: Record<string, (o?: object) => unknown>;
        player: { on(e: string, cb: () => void): () => void; setScene(s: unknown): Promise<void> };
      };
      const { pp, layers: L, player } = w;
      let pending: Promise<void> | null = null;
      const off = player.on('error', () => {
        off();
        pending = player.setScene(
          pp.defineScene({ passes: [pp.screen(L.fill?.({ color: '#00ff00' })), L.probe?.()] }),
        );
      });
      await player.setScene(pp.defineScene({ passes: [pp.screen(L.broken?.()), L.probe?.()] }));
      await pending;
    });
    close((await sample(page, [[0, 0]]))[0], [0, 255, 0, 255]);
  });

  test('losing and restoring the context right after mount still ends ready and drawing (FR-050, FR-054)', async ({
    page,
  }) => {
    await page.evaluate(() => {
      const w = window as unknown as {
        pp: { defineScene(i: object): unknown; screen(...l: unknown[]): unknown };
        layers: Record<string, (o?: object) => unknown>;
        mountScene: (s: unknown, o: object) => void;
      };
      const { pp, layers: L } = w;
      w.mountScene(
        pp.defineScene({
          passes: [pp.screen(L.fill?.({ color: '#ff0000' }), L.disc?.(), L.pulse?.()), L.probe?.()],
        }),
        { reveal: false },
      );
      queueMicrotask(() => {
        const c = document.getElementById('c') as HTMLCanvasElement;
        const ext = (c.getContext('webgl2') as WebGL2RenderingContext).getExtension(
          'WEBGL_lose_context',
        );
        ext?.loseContext();
        setTimeout(() => ext?.restoreContext(), 0);
      });
    });
    await ready(page);
    await page.waitForFunction(
      () => (window as unknown as { log: { restored: number; lost: number } }).log.lost === 1,
    );
    await page.waitForFunction(
      () => (window as unknown as { log: { restored: number } }).log.restored === 1,
    );
    close((await sample(page, [[130, 70]]))[0], [255, 0, 0, 255]);
    expect((await log(page)).errors).toEqual([]);
  });
});

test.describe('M2 cleanup', () => {
  test('linked programs are released over 50 remounts and scene swaps (NFR-041)', async ({
    page,
  }) => {
    await open(page);
    const base = await stats(page);
    await page.evaluate(async () => {
      const w = window as unknown as {
        pp: {
          defineScene(i: object): unknown;
          screen(...l: unknown[]): unknown;
        };
        layers: Record<string, (o?: object) => unknown>;
        mountScene: (s: unknown, o: object) => { ready: number[] };
        player: { destroy(): void; setScene(s: unknown): Promise<void> };
      };
      const { pp, layers: L } = w;
      for (let i = 0; i < 50; i++) {
        const l = w.mountScene(
          pp.defineScene({ passes: [pp.screen(L.fill?.(), L.disc?.()), L.probe?.()] }),
          { reveal: false },
        );
        while (l.ready.length === 0) await new Promise((r) => setTimeout(r, 0));
        await w.player.setScene(
          pp.defineScene({ passes: [pp.screen(L.pulse?.()), pp.screen(L.disc?.({ radius: i }))] }),
        );
        w.player.destroy();
      }
    });
    const after = await stats(page);
    expect({ live: after.live, listeners: after.listeners, observers: after.observers }).toEqual({
      live: base.live,
      listeners: base.listeners,
      observers: base.observers,
    });
  });
});
