import { expect, test } from '@playwright/test';
import { log, mountScene, open, ready } from './helpers.js';

// FR-103: `flow` integrates its field over each particle's age without state, so its
// positions at a fixed time match a CPU port of the same steps. The fixture canvas is
// 300 × 200 CSS px. Streams come from a page attribute with known values, which the set
// names in place of the `std/streams` that `flow` declares.

const N = 48;
const GROUP = 4;
const F = {
  life: 3,
  steps: 6,
  speed: 0.15,
  scale: 0.4,
  evolve: 0.1,
  detail: 0.5,
  spread: 1,
  trail: 0.4,
};

/** The known stream values: runs of GROUP share xyz; w is k / GROUP. */
function streamValues(): number[] {
  const out: number[] = [];
  for (let i = 0; i < N; i++) {
    const g = Math.floor(i / GROUP);
    out.push(((g * 0.37) % 1) + 0.01, ((g * 0.61) % 1) + 0.02, (g * 0.23) % 1, (i % GROUP) / GROUP);
  }
  return out;
}

// --- CPU port of std/hash, std/noise, std/curl and std/flow (float32 where the GPU is exact).
const f32 = new Float32Array(1);
const u32 = new Uint32Array(f32.buffer);
const bits = (x: number) => {
  f32[0] = x;
  return u32[0] as number;
};
const lowbias32 = (x: number) => {
  let h = x >>> 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 0x846ca68b) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
};
const hash = (x: number, y: number, z: number) => {
  let h = lowbias32(bits(x));
  h = lowbias32((h ^ bits(y)) >>> 0);
  h = lowbias32((h ^ bits(z)) >>> 0);
  return (h >>> 8) / 16777216;
};
const noise = (x: number, y: number, salt: number): [number, number, number] => {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const a = hash(ix, iy, salt);
  const b = hash(ix + 1, iy, salt);
  const c = hash(ix, iy + 1, salt);
  const d = hash(ix + 1, iy + 1, salt);
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const k = a - b - c + d;
  return [
    a + (b - a) * ux + (c - a) * uy + k * ux * uy,
    6 * fx * (1 - fx) * (b - a + k * uy),
    6 * fy * (1 - fy) * (c - a + k * ux),
  ];
};
const curl = (x: number, y: number, shift: number, detail: number): [number, number] => {
  const n1 = noise(x + shift, y - shift * 0.5, 1);
  const n2 = noise(x * 2 - shift, y * 2 + shift * 0.5, 2);
  const gx = n1[1] + detail * 2 * n2[1];
  const gy = n1[2] + detail * 2 * n2[2];
  return [gy, -gx];
};
function flowAt(s: number[], time: number, view: [number, number, number]): [number, number] {
  const [sx, sy, sz, sw] = s.map(Math.fround) as [number, number, number, number];
  const c = time / F.life + sz - (sw * F.trail) / F.life;
  const n = Math.floor(c);
  const age = (c - n) * F.life;
  const born = (n - sz) * F.life;
  const spx = hash(sx, sy, n);
  const spy = hash(sy, sx, n);
  const cell = F.scale * view[2];
  let qx = ((spx - 0.5) * view[0] * F.spread) / cell;
  let qy = ((spy - 0.5) * view[1] * F.spread) / cell;
  const dt = age / F.steps;
  const k = F.speed / F.scale;
  for (let i = 0; i < F.steps; i++) {
    const t = born + dt * i;
    const v = curl(qx, qy, t * F.evolve, F.detail);
    const mx = qx + 0.5 * dt * k * v[0];
    const my = qy + 0.5 * dt * k * v[1];
    const w = curl(mx, my, (t + 0.5 * dt) * F.evolve, F.detail);
    qx += dt * k * w[0];
    qy += dt * k * w[1];
  }
  return [qx * cell, qy * cell];
}

test('std/flow positions match a CPU reference at fixed times (FR-103)', async ({ page }) => {
  await open(page);
  const values = streamValues();
  await mountScene(
    page,
    `const { flow, flatPoint } = std;
     const known = pp.defineAttribute({
       name: 'test/known',
       size: 4,
       generate: () => new Float32Array(${JSON.stringify(values)}),
     });
     return pp.defineScene({
       particles: {
         main: pp.particles({
           count: ${N},
           attributes: { flowStream: known() },
           position: pp.pipe(flow(${JSON.stringify(F)})),
         }),
       },
       passes: [pp.draw('main', flatPoint())],
     });`,
    { reveal: false, capture: true },
  );
  await ready(page);
  expect((await log(page)).errors).toEqual([]);
  for (const t of [1.25, 7.9]) {
    const pos = (await page.evaluate(`(() => {
      const p = window.player;
      p.pause();
      p.seek(${t});
      return Array.from(p.capture('main'));
    })()`)) as number[];
    expect(pos).toHaveLength(N * 3);
    let worst = 0;
    for (let i = 0; i < N; i++) {
      const [x, y] = flowAt(values.slice(i * 4, i * 4 + 4), t, [300, 200, 200]);
      worst = Math.max(
        worst,
        Math.abs(x - (pos[i * 3] as number)),
        Math.abs(y - (pos[i * 3 + 1] as number)),
      );
      expect(pos[i * 3 + 2]).toBe(0);
    }
    expect(worst, `max error at t = ${t}`).toBeLessThan(0.05);
  }
});

test('a run of std/streams draws one streamline: each point trails the one before (FR-103)', async ({
  page,
}) => {
  await open(page);
  await mountScene(
    page,
    `const { flow, streams, flatPoint } = std;
     return pp.defineScene({
       seed: 3,
       particles: {
         main: pp.particles({
           count: 400,
           attributes: { flowStream: streams({ group: 8 }) },
           position: pp.pipe(flow({ life: 4, trail: 0.4, speed: 0.15 })),
         }),
       },
       passes: [pp.draw('main', flatPoint())],
     });`,
    { reveal: false, capture: true },
  );
  await ready(page);
  // Point k of a run at time t is point 0 at time t - k × trail / group: same streamline.
  const [a, b] = (await page.evaluate(`(() => {
    const p = window.player;
    p.pause();
    p.seek(2.05);
    const a = Array.from(p.capture('main'));
    p.seek(2.0);
    const b = Array.from(p.capture('main'));
    return [a, b];
  })()`)) as [number[], number[]];
  let matched = 0;
  for (let g = 0; g < 50; g++) {
    const head = g * 8;
    const next = head + 1; // 0.05 s behind the head
    const d = Math.hypot(
      (a[next * 3] as number) - (b[head * 3] as number),
      (a[next * 3 + 1] as number) - (b[head * 3 + 1] as number),
    );
    if (d < 0.05) matched++;
  }
  // A run whose head was reborn in the last 0.05 s has no match; nearly all match.
  expect(matched).toBeGreaterThanOrEqual(48);
});
