import { expect, test } from '@playwright/test';
import { log, mountScene, open, player, ready, stats, waitFrames } from './helpers.js';

// An M4 scene: pointer scatter, a stateless repel, a density pass and two draws.
const M4 = (count: number) => `
  const { shape, sphere, scale, displace, repel, scatter, pointerTrail, depthPoint } = std;
  return pp.defineScene({
    particles: {
      main: pp.particles({
        count: ${count},
        position: pp.pipe(shape(sphere()), scale(0.48, { of: 'minSide' }), displace(pp.state('scatter'))),
      }),
      sparks: pp.particles({
        count: ${Math.round(count / 10)},
        position: pp.pipe(shape(sphere()), scale(0.3, { of: 'minSide' }), repel(pp.signal('pointer'))),
      }),
    },
    signals: { pointer: pointerTrail() },
    state: { scatter: pp.simulate('main', scatter({ trail: pp.signal('pointer'), sleepAfter: 0.3 })) },
    passes: [pp.density('main'), pp.draw('sparks', depthPoint()), pp.draw('main', depthPoint())],
  });`;

test.describe('M4 non-functional checks', () => {
  test.beforeEach(async ({ page }) => {
    await open(page);
  });

  test('an idle scene runs no simulate pass: density and draws only (NFR-005)', async ({
    page,
  }) => {
    await mountScene(page, M4(5000), { reveal: false });
    await ready(page);
    await waitFrames(page, 3);
    // Read frames and draws in one evaluate so no frame lands between the two counts.
    const snap = () =>
      page.evaluate(() => {
        const w = window as unknown as { log: { frames: number }; __stats: { draws: number } };
        return { frames: w.log.frames, draws: w.__stats.draws };
      });
    const a = await snap();
    await waitFrames(page, 10);
    const b = await snap();
    // Four draw calls a frame: density, sparks, main and the present pass (ADR-0007). A
    // simulate step would be a fifth.
    expect((b.draws - a.draws) / (b.frames - a.frames)).toBe(4);
    expect(await player<boolean>(page, 'p.awake.scatter')).toBe(false);
  });

  test('destroy and setScene release state buffers, targets, feedback objects and listeners (NFR-041)', async ({
    page,
  }) => {
    const base = await stats(page);
    for (let i = 0; i < 4; i++) {
      await mountScene(page, M4(5000), { reveal: false, capture: true });
      await ready(page);
      for (let x = 0; x < 6; x++) {
        await page.mouse.move(100 + x * 20, 100);
        await waitFrames(page, 1);
      }
      await player(page, 'p.capture("main", "screen") && p.readState("scatter")');
      // Swap in a scene with different state and target sizes, then destroy.
      await page.evaluate(`(() => {
        const scene = new Function('pp', 'L', ${JSON.stringify(M4(3000))})(window.pp, window.layers);
        return window.player.setScene(scene);
      })()`);
      await waitFrames(page, 2);
      await player(page, 'p.destroy()');
    }
    const after = await stats(page);
    expect({ live: after.live, listeners: after.listeners, observers: after.observers }).toEqual({
      live: base.live,
      listeners: base.listeners,
      observers: base.observers,
    });
  });

  test('a 70k M4 start-up has no task over 50 ms (NFR-004)', async ({ page, browserName }) => {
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
    await mountScene(page, M4(70000), { reveal: false });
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
});
