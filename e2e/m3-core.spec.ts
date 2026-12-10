import { expect, test } from '@playwright/test';
import { log, mountScene, open, player, ready, sample, stats, waitFrames } from './helpers.js';

// Page-local plugins: the core particle path with no @flecker/std (FR-014: a shape without runtime changes).
const PLUGINS = `
  const { p } = pp;
  const ring = pp.defineShape({
    name: 'test/ring',
    params: { squash: p.float(1) },
    glsl: 'vec3 $fn(float r, float t, vec2 uv) { return r * vec3(cos(uv.x), sin(uv.x) * $p.squash, 0.0); }',
  });
  const place = pp.defineOperator({
    name: 'test/place',
    params: { radius: p.float(60) },
    children: { shape: { kind: 'shape' } },
    glsl: 'vec3 $fn(vec3 q, Attribs a, inout Extra x) { return $c.shape($p.radius, $time, $a.uv); }',
  });
  const dot = pp.defineLook({
    name: 'test/dot',
    params: { size: p.float(3), color: p.color('#ff0000') },
    vertex: 'float $fn(vec3 w, Attribs a, Extra x, out float depth) { depth = 0.5; return $p.size; }',
    fragment: 'vec4 $fn(vec2 c, float d, float j, Extra x) { float m = step(dot(c, c), 1.0); return vec4($p.color * m, m); }',
  });
`;

test.describe('M3 core particle path', () => {
  test.beforeEach(async ({ page }) => {
    await open(page);
  });

  test('a set draws points on its shape and capture returns its positions (FR-010, FR-045)', async ({
    page,
  }) => {
    await mountScene(
      page,
      `${PLUGINS}
       return pp.defineScene({
         particles: { main: pp.particles({ count: 4000, position: pp.pipe(place({ shape: ring() })) }) },
         passes: [pp.draw('main', dot()), L.probe()],
       });`,
      { reveal: false, capture: true },
    );
    await ready(page);
    expect((await log(page)).errors).toEqual([]);
    const [onRing, centre] = await sample(page, [
      [60, 0],
      [0, 0],
    ]);
    expect(onRing?.[0]).toBeGreaterThan(200);
    expect(onRing?.[3]).toBeGreaterThan(200);
    expect(centre).toEqual([0, 0, 0, 0]);

    const pos = await player<number[]>(page, 'Array.from(p.capture("main") ?? [])');
    expect(pos).toHaveLength(4000 * 3);
    for (let i = 0; i < 4000; i++) {
      const [x, y, z] = [pos[i * 3] ?? Number.NaN, pos[i * 3 + 1] ?? Number.NaN, pos[i * 3 + 2]];
      expect(Math.abs(Math.hypot(x, y) - 60)).toBeLessThan(0.05); // GPU sin/cos precision
      expect(z).toBe(0);
    }
    expect(await player(page, 'p.capture("nope")')).toBeNull();
  });

  test('set params bind to every pass of the set and never recompile (FR-061)', async ({
    page,
  }) => {
    await mountScene(
      page,
      `${PLUGINS}
       return pp.defineScene({
         particles: { main: pp.particles({ count: 2000, position: pp.pipe(place({ shape: ring() })) }) },
         passes: [pp.draw('main', dot()), pp.draw('main', dot({ size: 1, color: '#00ff00' })), L.probe()],
       });`,
      { reveal: false, capture: true },
    );
    await ready(page);
    const compiles = (await stats(page)).compiles;
    await player(page, 'p.params.set("particles.main.position.0.radius", 40)');
    await player(page, 'p.params.set("particles.main.position.0.shape.squash", 0.5)');
    await waitFrames(page, 1);
    expect((await stats(page)).compiles).toBe(compiles);
    const pos = await player<number[]>(page, 'Array.from(p.capture("main"))');
    // x = 40 cos θ, y = 20 sin θ: on the ellipse.
    for (let i = 0; i < 2000; i += 7) {
      const x = (pos[i * 3] ?? 0) / 40;
      const y = (pos[i * 3 + 1] ?? 0) / 20;
      expect(Math.abs(x * x + y * y - 1)).toBeLessThan(1e-3);
    }
    const [px] = await sample(page, [[40, 0]]);
    expect(px?.[3]).toBeGreaterThan(200);
  });

  test('attribute params are structural: the buffer is rebuilt', async ({ page }) => {
    await mountScene(
      page,
      `${PLUGINS}
       return pp.defineScene({
         particles: { main: pp.particles({ count: 500, position: pp.pipe(place({ shape: ring() })) }) },
         passes: [pp.draw('main', dot())],
       });`,
      { reveal: false, capture: true },
    );
    await ready(page);
    const before = await player<number[]>(page, 'Array.from(p.capture("main"))');
    // Halton scale.x = π: only the upper half of the ring.
    await player(page, 'p.params.set("particles.main.attributes.uv.scale", [Math.PI, Math.PI])');
    // The rebuild is a background re-prepare (M6): wait for it rather than racing it.
    const capture = () => player<number[]>(page, 'Array.from(p.capture("main"))');
    await expect.poll(capture).not.toEqual(before);
    const after = await capture();
    for (let i = 0; i < 500; i++) expect(after[i * 3 + 1] ?? -1).toBeGreaterThanOrEqual(-1e-3);
    expect((await log(page)).errors).toEqual([]);
  });

  test('destroy releases buffers, vertex arrays and capture objects (NFR-041)', async ({
    page,
  }) => {
    const base = (await stats(page)).live;
    for (let i = 0; i < 5; i++) {
      await mountScene(
        page,
        `${PLUGINS}
         return pp.defineScene({
           particles: { main: pp.particles({ count: 70000, position: pp.pipe(place({ shape: ring() })) }) },
           passes: [pp.draw('main', dot())],
         });`,
        { reveal: false, capture: true },
      );
      await ready(page);
      await player(page, 'p.capture("main") && p.destroy()');
    }
    expect((await stats(page)).live).toBe(base);
  });
});

test('a 70k start-up with point programs has no task over 50 ms (NFR-004)', async ({
  page,
  browserName,
}) => {
  await open(page);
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
  // Four distinct point programs over one 70k set.
  await mountScene(
    page,
    `${PLUGINS}
     const looks = [0, 1, 2, 3].map((i) => pp.defineLook({
       name: 'test/look' + i,
       params: { size: p.float(2) },
       vertex: 'float $fn(vec3 w, Attribs a, Extra x, out float depth) { depth = 0.5; return $p.size + float(' + i + '); }',
       fragment: 'vec4 $fn(vec2 c, float d, float j, Extra x) { return vec4(0.5); }',
     }));
     return pp.defineScene({
       particles: { main: pp.particles({ count: 70000, position: pp.pipe(place({ shape: ring() })) }) },
       passes: looks.map((l) => pp.draw('main', l())),
     });`,
    { reveal: false },
  );
  await ready(page);
  await waitFrames(page, 1);
  // Start-up only: tasks that began before ready. Steady frames of 280k points under software
  // GL are frame cost (NFR-001, measured on real devices in M5), not start-up.
  const longest = await page.evaluate(() => {
    const w = window as unknown as { longtasks: [number, number][]; log: { ready: number[] } };
    const at = w.log.ready[0] ?? 0;
    return Math.max(0, ...w.longtasks.filter(([start]) => start < at).map(([, d]) => d));
  });
  expect(longest).toBeLessThanOrEqual(50);
});
