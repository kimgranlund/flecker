import { expect, type Page, test } from '@playwright/test';
import { log, mountScene, open, player, ready, sample, waitFrames } from './helpers.js';

// The fixture canvas is 300 × 200 CSS px at the page's top-left, so minSide = 200 and the
// trail radius is 0.0625 × 200 = 12.5 px.
const SCENE = (extra = '') => `
  const { shape, sphere, scale, displace, repel, scatter, pointerTrail, depthPoint } = std;
  return pp.defineScene({
    particles: {
      main: pp.particles({
        count: 6000,
        position: pp.pipe(shape(sphere()), scale(0.48, { of: 'minSide' }), displace(pp.state('scatter'))),
      }),
      sparks: pp.particles({
        count: 2000,
        position: pp.pipe(shape(sphere()), scale(0.3, { of: 'minSide' }), repel(pp.signal('pointer'))),
      }),
    },
    signals: { pointer: pointerTrail() },
    state: { scatter: pp.simulate('main', scatter({ trail: pp.signal('pointer'), sleepAfter: 0.4 })) },
    passes: [pp.draw('sparks', depthPoint()), pp.draw('main', depthPoint())${extra}],
  });`;

/** Sweep the mouse along y = 0 (CSS px from the centre) from x = −100 to 100, one step a frame. */
async function sweep(page: Page): Promise<void> {
  for (let i = 0; i <= 20; i++) {
    await page.mouse.move(150 - 100 + i * 10, 100);
    await waitFrames(page, 1);
  }
}

/** Screen − world offsets of `set`: [count moved > 0.5 px near the line, max |offset| far from it]. */
function offsets(page: Page, set: string): Promise<[number, number]> {
  return player<[number, number]>(
    page,
    `(() => {
      const w = p.capture(${JSON.stringify(set)}), s = p.capture(${JSON.stringify(set)}, 'screen');
      let near = 0, far = 0;
      for (let i = 0; i < w.length / 3; i++) {
        const d = Math.hypot(s[i * 3] - w[i * 3], s[i * 3 + 1] - w[i * 3 + 1]);
        if (Math.abs(w[i * 3 + 1]) < 10 && Math.abs(w[i * 3]) < 90) { if (d > 0.5) near++; }
        else if (Math.abs(w[i * 3 + 1]) > 60) far = Math.max(far, d);
      }
      return [near, far];
    })()`,
  );
}

test.describe('@flecker/std pointer interaction and density (M4)', () => {
  test.beforeEach(async ({ page }) => {
    await open(page);
  });

  test('scatter displaces particles near the trail, then sleeps; touch devices get none (FR-032–034, NFR-005)', async ({
    page,
  }, info) => {
    await mountScene(page, SCENE(), { reveal: false, capture: true });
    await ready(page);
    expect((await log(page)).errors).toEqual([]);
    expect((await log(page)).warnings).toEqual([]);
    // No pointer yet: the simulation sleeps from the start.
    await waitFrames(page, 2);
    expect(await player<boolean>(page, 'p.awake.scatter')).toBe(false);

    await sweep(page);
    const touch = info.project.name === 'webkit-iphone';
    const awake = await player<boolean>(page, 'p.awake.scatter');
    const [near, far] = await offsets(page, 'main');
    const [sparksNear] = await offsets(page, 'sparks');
    if (touch) {
      // FR-034: no hover-capable fine pointer, so the trail is never attached.
      expect(awake).toBe(false);
      expect(near).toBe(0);
      expect(sparksNear).toBe(0);
      return;
    }
    expect(awake).toBe(true);
    expect(near).toBeGreaterThan(20);
    expect(far).toBeLessThan(0.01);
    expect(sparksNear).toBeGreaterThan(5);

    // Highlight is written to the state's z.
    const hl = await player<number>(
      page,
      'Math.max(...p.readState("scatter").filter((_, i) => i % 4 === 2))',
    );
    expect(hl).toBeGreaterThan(0.5);

    // Idle for sleepAfter (0.4 s): the pass stops and the state stops changing.
    // (A frame with dt = 0 also reports false, so wait past sleepAfter rather than for the first false.)
    await page.waitForTimeout(800);
    expect(await player<boolean>(page, 'p.awake.scatter')).toBe(false);
    const a = await player<number[]>(page, 'Array.from(p.readState("scatter").slice(0, 400))');
    await waitFrames(page, 5);
    expect(
      await player<number[]>(page, 'Array.from(p.readState("scatter").slice(0, 400))'),
    ).toEqual(a);
  });

  test('a density pass brightens depthPoint where particles are dense (FR-041)', async ({
    page,
  }) => {
    await mountScene(
      page,
      `const { shape, sphere, scale, depthPoint } = std;
       return pp.defineScene({
         particles: { main: pp.particles({ count: 20000, position: pp.pipe(shape(sphere()), scale(0.3, { of: 'minSide' })) }) },
         passes: [pp.density('main'), pp.draw('main', depthPoint({ color: '#303030', size: 3 })), L.probe()],
       });`,
      { reveal: false },
    );
    await ready(page);
    expect((await log(page)).errors).toEqual([]);
    const [lit] = await sample(page, [[0, 0]], 'p.pause(); p.seek(p.clock.elapsed)');
    const [flat] = await sample(page, [[0, 0]], 'p.params.set("passes.1.look.densityBoost", 0)');
    expect(lit?.[0]).toBeGreaterThan((flat?.[0] ?? 0) + 10);
  });
});
