import { expect, test } from '@playwright/test';
import { log, mountScene, open, player, ready, sample, stats } from './helpers.js';

// The fixture canvas is 300 × 200 CSS px, so r = 0.48 × minSide = 96 px.
const R = 0.48 * 200;
const N = 5000;

/** Sets that share `uv` (Halton, index-based), so particle i is the same point in each. */
const SHAPES = `
  const { sequence, shape, shell, braid, saddle, lemniscate, scale, linear, flatPoint } = std;
  const four = () => [shell(), braid(), saddle(), lemniscate()];
  const set = (op) => pp.particles({ count: ${N}, position: pp.pipe(op, scale(0.48, { of: 'minSide' })) });
`;

/** Pause, seek to `t` and capture `sets`; returns a summary computed in the page. */
async function captureAt<T>(
  page: import('@playwright/test').Page,
  t: number,
  sets: string[],
  summarise: string,
): Promise<T> {
  return page.evaluate(`(() => {
    const p = window.player;
    p.pause();
    p.seek(${t});
    const c = {};
    for (const s of ${JSON.stringify(sets)}) c[s] = p.capture(s);
    const len = (a, i) => Math.hypot(a[i * 3], a[i * 3 + 1], a[i * 3 + 2]);
    const maxDiff = (a, b) => { let m = 0; for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i] - b[i])); return m; };
    return (${summarise})(c, len, maxDiff);
  })()`) as Promise<T>;
}

test.describe('@flecker/std in the browser (M3)', () => {
  test.beforeEach(async ({ page }) => {
    await open(page);
  });

  test('the M3 reference scene links, compiles and draws (FR-014–016, FR-042, FR-043)', async ({
    page,
  }) => {
    await mountScene(
      page,
      `const { sequence, shell, braid, saddle, lemniscate, scale, intro, screenField, depthPoint } = std;
       return pp.defineScene({
         particles: {
           main: pp.particles({
             count: 20000,
             position: pp.pipe(
               sequence([shell(), braid(), saddle(), lemniscate()], { hold: 6, blend: 0.5 }),
               scale(0.48, { of: 'minSide' }),
               intro(screenField({ tideAmp: 90, tideWavelength: 250, tideSpeed: 0.49, tideHarmonics: 1 }),
                     { delay: 3, duration: 0.75, orderSpread: 0.4 }),
             ),
           }),
         },
         passes: [pp.draw('main', depthPoint({ color: '#5E8484', alpha: 0.65 }))],
       });`,
      { reveal: false, capture: true },
    );
    await ready(page);
    const l = await log(page);
    expect(l.errors).toEqual([]);
    expect(l.warnings).toEqual([]);
    const pos = await captureAt<number>(page, 10, ['main'], '(c) => c.main.length');
    expect(pos).toBe(20000 * 3);
  });

  test('parity 1 and 2: shapes fill 0.48 × minSide; the cycle repeats every 26 s', async ({
    page,
  }) => {
    await mountScene(
      page,
      `${SHAPES}
       return pp.defineScene({
         particles: {
           main: set(sequence(four(), { hold: 6, blend: 0.5 })),
           s0: set(shape(shell())), s1: set(shape(braid())), s2: set(shape(saddle())), s3: set(shape(lemniscate())),
         },
         passes: [pp.draw('main', flatPoint())],
       });`,
      { reveal: false, capture: true },
    );
    await ready(page);
    expect((await log(page)).errors).toEqual([]);

    // Parity 1: each shape reaches r (its furthest particle, so tumbling doesn't matter),
    // within 15 % below and 5 % above, at several times.
    const extents: number[][] = [];
    for (const t of [0, 1.5, 3, 4.5]) {
      extents.push(
        await captureAt<number[]>(
          page,
          t,
          ['s0', 's1', 's2', 's3'],
          `(c, len) => ['s0', 's1', 's2', 's3'].map((s) => {
            let m = 0;
            for (let i = 0; i < ${N}; i++) m = Math.max(m, len(c[s], i));
            return m;
          })`,
        ),
      );
    }
    for (const e of extents.flat()) {
      expect(e / R).toBeGreaterThan(0.85);
      expect(e / R).toBeLessThan(1.05);
    }

    // Parity 2: during each hold, main is exactly the shape the 26 s cycle says it should be.
    for (const [t, i] of [
      [3.5, 0],
      [10, 1],
      [16.5, 2],
      [23, 3],
      [29.5, 0],
      [36, 1],
    ] as const) {
      const err = await captureAt<number>(
        page,
        t,
        ['main', `s${i}`],
        `(c, len, maxDiff) => maxDiff(c.main, c.s${i})`,
      );
      expect(err, `t = ${t}`).toBeLessThan(0.05);
    }
  });

  test('parity 4: polarLerp never passes through the centre; linear does (control)', async ({
    page,
  }) => {
    await mountScene(
      page,
      `${SHAPES}
       return pp.defineScene({
         particles: {
           main: set(sequence(four(), { hold: 6, blend: 0.5 })),
           lin: set(sequence(four(), { hold: 6, blend: 0.5, morph: linear() })),
           s0: set(shape(shell())), s1: set(shape(braid())), s2: set(shape(saddle())), s3: set(shape(lemniscate())),
         },
         passes: [pp.draw('main', flatPoint())],
       });`,
      { reveal: false, capture: true },
    );
    await ready(page);
    expect((await log(page)).errors).toEqual([]);

    // Mid-blend (k = 0.5) between each pair: |p| relative to the larger endpoint radius.
    for (const [t, a, b] of [
      [6.25, 0, 1],
      [12.75, 1, 2],
      [19.25, 2, 3],
      [25.75, 3, 0],
    ] as const) {
      const [polar, lin] = await captureAt<[number, number]>(
        page,
        t,
        ['main', 'lin', `s${a}`, `s${b}`],
        `(c, len) => ['main', 'lin'].map((s) => {
          let m = Infinity;
          for (let i = 0; i < ${N}; i++) {
            const end = Math.max(len(c.s${a}, i), len(c.s${b}, i));
            if (end > 1) m = Math.min(m, len(c[s], i) / end);
          }
          return m;
        })`,
      );
      expect(polar, `polarLerp at t = ${t}`).toBeGreaterThan(0.3);
      expect(lin, `linear at t = ${t}`).toBeLessThan(0.3);
    }
  });

  test('parity 3: intro holds the field, converges centre-first, then lands', async ({ page }) => {
    await mountScene(
      page,
      `${SHAPES}
       const { intro, screenField } = std;
       return pp.defineScene({
         particles: {
           main: set(sequence(four(), { hold: 6, blend: 0.5 })),
           intro: pp.particles({
             count: ${N},
             position: pp.pipe(
               sequence(four(), { hold: 6, blend: 0.5 }),
               scale(0.48, { of: 'minSide' }),
               intro(screenField({ tideAmp: 30 }), { delay: 3, duration: 0.75, order: 'center-out', orderSpread: 0.4 }),
             ),
           }),
         },
         passes: [pp.draw('intro', flatPoint())],
       });`,
      { reveal: false, capture: true },
    );
    await ready(page);
    expect((await log(page)).errors).toEqual([]);

    // Mean distance from the landed position for the inner and outer fifth (by landed radius).
    const split = `(c, len) => {
      const idx = Array.from({ length: ${N} }, (_, i) => i).sort((a, b) => len(c.main, a) - len(c.main, b));
      const dist = (i) => Math.hypot(c.intro[i * 3] - c.main[i * 3], c.intro[i * 3 + 1] - c.main[i * 3 + 1], c.intro[i * 3 + 2] - c.main[i * 3 + 2]);
      const mean = (list) => list.reduce((s, i) => s + dist(i), 0) / list.length;
      const k = Math.floor(${N} / 5);
      return [mean(idx.slice(0, k)), mean(idx.slice(-k))];
    }`;
    const [inner29, outer29] = await captureAt<[number, number]>(
      page,
      2.9,
      ['main', 'intro'],
      split,
    );
    const [inner33, outer33] = await captureAt<[number, number]>(
      page,
      3.3,
      ['main', 'intro'],
      split,
    );
    const landed = await captureAt<number>(
      page,
      3.8,
      ['main', 'intro'],
      '(c, len, maxDiff) => maxDiff(c.main, c.intro)',
    );
    // 2.9 s: still the field, far from the shape everywhere.
    expect(inner29).toBeGreaterThan(20);
    expect(outer29).toBeGreaterThan(20);
    // 3.3 s: the centre has mostly arrived, the rim has barely moved.
    expect(inner33).toBeLessThan(inner29 * 0.7);
    expect(outer33).toBeGreaterThan(outer29 * 0.8);
    expect(inner33).toBeLessThan(outer33 * 0.5);
    // 3.8 s: everything has landed.
    expect(landed).toBeLessThan(0.05);
  });

  test('flatPoint draws #5E8484 (parity 8, FR-043)', async ({ page }) => {
    await mountScene(
      page,
      `const { point, flatPoint } = std;
       return pp.defineScene({
         particles: { dot: pp.particles({ count: 1, position: pp.pipe(point()) }) },
         passes: [pp.draw('dot', flatPoint({ color: '#5E8484', size: 24 })), L.probe()],
       });`,
      { reveal: false },
    );
    await ready(page);
    const [centre, outside] = await sample(page, [
      [0, 0],
      [40, 0],
    ]);
    for (const [got, want] of (centre ?? []).map((v, i) => [v, [0x5e, 0x84, 0x84, 255][i]])) {
      expect(Math.abs((got ?? 0) - (want ?? 0))).toBeLessThanOrEqual(2);
    }
    expect(outside).toEqual([0, 0, 0, 0]);
  });

  test('sequence, shape and look params update without recompiling (FR-061, NFR-053)', async ({
    page,
  }) => {
    await mountScene(
      page,
      `${SHAPES}
       return pp.defineScene({
         particles: { main: set(sequence(four(), { hold: 6, blend: 0.5 })), s1: set(shape(braid())) },
         passes: [pp.draw('main', flatPoint())],
       });`,
      { reveal: false, capture: true },
    );
    await ready(page);
    const before = (await stats(page)).compiles;
    // Shorter holds move braid's hold window: at t = 4 it is braid with hold 3.5.
    await player(page, `p.params.set('particles.main.position.0.hold', 3.5)`);
    await player(page, `p.params.set('particles.main.position.0.shapes.1.knotQ', 7)`);
    await player(page, `p.params.set('particles.s1.position.0.shape.knotQ', 7)`);
    await player(page, `p.params.set('passes.0.look.size', 3)`);
    const err = await captureAt<number>(
      page,
      5,
      ['main', 's1'],
      '(c, len, maxDiff) => maxDiff(c.main, c.s1)',
    );
    expect(err).toBeLessThan(0.05);
    expect((await stats(page)).compiles).toBe(before);
    expect((await log(page)).errors).toEqual([]);
  });

  test('same seed, same positions: across mounts, and seek matches play (NFR-042)', async ({
    page,
  }) => {
    const build = `${SHAPES}
      const { intro, screenField } = std;
      return pp.defineScene({
        seed: 7,
        particles: { main: set(intro(screenField({ tideAmp: 30 }), { delay: 0, duration: 60, order: 'random' })) },
        passes: [pp.draw('main', flatPoint())],
      });`;
    await mountScene(page, build, { reveal: false, capture: true });
    await ready(page);
    await page.waitForTimeout(300);
    const played = await page.evaluate(`(() => {
      const p = window.player;
      p.pause();
      return { t: p.clock.time, pos: Array.from(p.capture('main')) };
    })()`);
    const { t, pos } = played as { t: number; pos: number[] };
    expect(t).toBeGreaterThan(0);
    await player(page, 'p.destroy()');

    await mountScene(page, build, { reveal: false, capture: true });
    await ready(page);
    const err = await page.evaluate(
      `(() => {
        const p = window.player;
        p.pause();
        p.seek(${t});
        const b = p.capture('main');
        const a = ${JSON.stringify(pos)};
        let m = 0;
        for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i] - b[i]));
        return m;
      })()`,
    );
    expect(err).toBe(0);
  });

  test('golden frames of the reference scene are stable (NFR-042)', async ({ page }) => {
    await mountScene(
      page,
      `const { sequence, shell, braid, saddle, lemniscate, scale, intro, screenField, depthPoint } = std;
       return pp.defineScene({
         particles: {
           main: pp.particles({
             count: 20000,
             position: pp.pipe(
               sequence([shell(), braid(), saddle(), lemniscate()], { hold: 6, blend: 0.5 }),
               scale(0.48, { of: 'minSide' }),
               intro(screenField({ tideAmp: 30 }), { delay: 3, duration: 0.75, orderSpread: 0.4 }),
             ),
           }),
         },
         passes: [pp.draw('main', depthPoint({ color: '#5E8484', alpha: 0.65 }))],
       });`,
      { reveal: false },
    );
    await ready(page);
    for (const t of [3.3, 6.25, 10]) {
      const frames = (await log(page)).frames;
      await player(page, `(p.pause(), p.seek(${t}))`);
      await page.waitForFunction(
        (n) => (window as unknown as { log: { frames: number } }).log.frames > n,
        frames,
      );
      await expect(page.locator('#stage')).toHaveScreenshot(`reference-${t}.png`, {
        maxDiffPixelRatio: 0.01,
      });
    }
  });

  test('rotate and translate move positions as documented', async ({ page }) => {
    await mountScene(
      page,
      `const { point, rotate, translate, flatPoint } = std;
       return pp.defineScene({
         particles: {
           a: pp.particles({ count: 4, position: pp.pipe(point({ x: 10 }), rotate({ z: Math.PI / 2 }), translate({ x: 5, y: -3, z: 2 })) }),
           b: pp.particles({ count: 4, position: pp.pipe(point({ y: 10 }), rotate({ x: Math.PI / 2, spin: 1 })) }),
         },
         passes: [pp.draw('a', flatPoint())],
       });`,
      { reveal: false, capture: true },
    );
    await ready(page);
    expect((await log(page)).errors).toEqual([]);
    // a: (10, 0, 0) turned 90° about z is (0, 10, 0), then moved by (5, −3, 2).
    // b: (0, 10, 0) turned 90° about x is (0, 0, 10); spin turns it about y by t rad.
    const [a, b] = await captureAt<number[][]>(
      page,
      0.5,
      ['a', 'b'],
      '(c) => [Array.from(c.a.slice(0, 3)), Array.from(c.b.slice(0, 3))]',
    );
    const close = (got: number[] | undefined, want: number[]) => {
      for (const [i, w] of want.entries())
        expect(Math.abs((got?.[i] ?? Number.NaN) - w)).toBeLessThan(0.01);
    };
    close(a, [5, 7, 2]);
    close(b, [10 * Math.sin(0.5), 0, 10 * Math.cos(0.5)]);
  });

  test('buffers come back after a context restore', async ({ page }) => {
    await mountScene(
      page,
      `const { shape, sphere, scale, flatPoint } = std;
       return pp.defineScene({
         particles: { main: pp.particles({ count: 4000, position: pp.pipe(shape(sphere()), scale(60)) }) },
         passes: [pp.draw('main', flatPoint({ color: '#ff0000', size: 3 })), L.probe()],
       });`,
      { reveal: false, capture: true },
    );
    await ready(page);
    const before = await captureAt<number[]>(page, 1, ['main'], '(c) => Array.from(c.main)');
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
    const after = await captureAt<number[]>(page, 1, ['main'], '(c) => Array.from(c.main)');
    expect(after).toEqual(before);
    // The sphere's rim (radius 60) is dense when seen edge-on: some of these points are lit.
    const rim = await sample(page, [
      [59, 0],
      [-59, 0],
      [0, 59],
      [0, -59],
    ]);
    expect(rim.some((px) => (px[0] ?? 0) > 0)).toBe(true);
    expect((await log(page)).errors).toEqual([]);
  });
});
