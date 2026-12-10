import { expect, test } from '@playwright/test';
import { log, mountScene, open, ready } from './helpers.js';

// FR-103 for the attractors: each particle slides along its system's orbit from a sample, in
// midpoint steps over its age, so its position at a fixed time is a function of time that a
// CPU port reproduces. Samples come from a page attribute with known values, named in place
// of the one the operator declares.

type V3 = [number, number, number];
const SYSTEMS: Record<
  string,
  { attr: string; opts: Record<string, number>; f: (q: V3) => V3; start: V3 }
> = {
  lorenz: {
    attr: 'lorenzOrbit',
    opts: { sigma: 10, rho: 28, beta: 8 / 3, life: 3, speed: 0.35, steps: 28, size: 0.042 },
    f: ([x, y, z]) => [10 * (y - x), x * (28 - z) - y, x * y - (8 / 3) * z],
    start: [-6, -8, 22],
  },
  aizawa: {
    attr: 'aizawaOrbit',
    opts: { life: 3, speed: 1, steps: 12, size: 0.75 },
    f: ([x, y, z]) => [
      (z - 0.7) * x - 3.5 * y,
      3.5 * x + (z - 0.7) * y,
      0.6 + 0.95 * z - (z * z * z) / 3 - (x * x + y * y) * (1 + 0.25 * z) + 0.1 * z * x * x * x,
    ],
    start: [0.4, 0.3, 0.5],
  },
  thomas: {
    attr: 'thomasOrbit',
    opts: { b: 0.19, life: 3, speed: 2, steps: 12, size: 0.2 },
    f: ([x, y, z]) => [Math.sin(y) - 0.19 * x, Math.sin(z) - 0.19 * y, Math.sin(x) - 0.19 * z],
    start: [1.2, -0.4, 2],
  },
};
const CENTER: Record<string, V3> = { lorenz: [0, 0, 25], aizawa: [0, 0, 0.6], thomas: [0, 0, 0] };
const N = 32;

function slide(name: string, s: number[], time: number): V3 {
  const { opts, f } = SYSTEMS[name] as (typeof SYSTEMS)[string];
  const u = (((time / (opts.life as number) + (s[3] as number)) % 1) + 1) % 1;
  const h = (u * (opts.life as number) * (opts.speed as number)) / (opts.steps as number);
  let q: V3 = [s[0] as number, s[1] as number, s[2] as number];
  for (let i = 0; i < (opts.steps as number); i++) {
    const d = f(q);
    const m: V3 = [q[0] + 0.5 * h * d[0], q[1] + 0.5 * h * d[1], q[2] + 0.5 * h * d[2]];
    const e = f(m);
    q = [q[0] + h * e[0], q[1] + h * e[1], q[2] + h * e[2]];
  }
  const c = CENTER[name] as V3;
  const k = opts.size as number;
  return [(q[0] - c[0]) * k, (q[1] - c[1]) * k, (q[2] - c[2]) * k];
}

for (const name of Object.keys(SYSTEMS)) {
  test(`std/${name} positions match a CPU reference at fixed times (FR-103)`, async ({ page }) => {
    const sys = SYSTEMS[name] as (typeof SYSTEMS)[string];
    // Known samples near the attractor: small offsets from a start, phases spread over [0, 1).
    const values: number[] = [];
    for (let i = 0; i < N; i++)
      values.push(
        sys.start[0] + 0.05 * Math.sin(i),
        sys.start[1] + 0.05 * Math.cos(i * 1.3),
        sys.start[2] + 0.05 * Math.sin(i * 0.7),
        (i * 0.618) % 1,
      );
    await open(page);
    await mountScene(
      page,
      `const known = pp.defineAttribute({ name: 'test/known', size: 4,
         generate: () => new Float32Array(${JSON.stringify(values)}) });
       return pp.defineScene({
         particles: { main: pp.particles({ count: ${N},
           attributes: { ${sys.attr}: known() },
           position: pp.pipe(std.${name}(${JSON.stringify(sys.opts)})) }) },
         passes: [pp.draw('main', std.flatPoint())],
       });`,
      { reveal: false, capture: true },
    );
    await ready(page);
    expect((await log(page)).errors).toEqual([]);
    for (const t of [0.8, 4.35]) {
      const pos = (await page.evaluate(`(() => {
        const p = window.player; p.pause(); p.seek(${t});
        return Array.from(p.capture('main'));
      })()`)) as number[];
      let worst = 0;
      for (let i = 0; i < N; i++) {
        const want = slide(name, values.slice(i * 4, i * 4 + 4), t);
        for (let j = 0; j < 3; j++)
          worst = Math.max(worst, Math.abs((want[j] as number) - (pos[i * 3 + j] as number)));
      }
      // Chaos amplifies float32 rounding a little over the slide; the output is ~unit size.
      expect(worst, `max error at t = ${t}`).toBeLessThan(2e-3);
    }
  });

  test(`std/${name}: its default orbit stays bounded and spread over a whole lifetime`, async ({
    page,
  }) => {
    await open(page);
    await mountScene(
      page,
      `return pp.defineScene({ seed: 4,
         particles: { main: pp.particles({ count: 4000, position: pp.pipe(std.${name}()) }) },
         passes: [pp.draw('main', std.flatPoint())],
       });`,
      { reveal: false, capture: true },
    );
    await ready(page);
    expect((await log(page)).errors).toEqual([]);
    for (const t of [0, 1.5, 2.95]) {
      const out = (await page.evaluate(`(() => {
        const p = window.player; p.pause(); p.seek(${t});
        const a = p.capture('main');
        let max = 0, finite = true, sum = 0, sum2 = 0;
        for (let i = 0; i < a.length; i++) {
          finite = finite && Number.isFinite(a[i]);
          max = Math.max(max, Math.abs(a[i]));
          sum += a[i]; sum2 += a[i] * a[i];
        }
        const mean = sum / a.length;
        return { finite, max, sd: Math.sqrt(sum2 / a.length - mean * mean) };
      })()`)) as { finite: boolean; max: number; sd: number };
      expect(out.finite).toBe(true);
      expect(out.max).toBeLessThan(2.5);
      expect(out.sd).toBeGreaterThan(0.15);
    }
  });
}

test('Attractor loads in the gallery and draws without errors (FR-100)', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/examples/m7/#attractor');
  await expect(page.locator('#log')).toContainText('ready at');
  await expect(page.locator('#title')).toHaveText('Attractor');
  await expect(page.locator('#log')).not.toContainText('error');
  await expect(page.locator('#log')).not.toContainText('warn');
  expect(errors).toEqual([]);
});
