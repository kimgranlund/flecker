import { expect, test } from '@playwright/test';
import { log, mountScene, open, player, ready, sample, waitFrames } from './helpers.js';

// Plugins defined in the page: a set of N particles at fixed spots, a simulation that
// records time, index and position, a constant signal and a screen-stage displacement.
const N = 64;
const DEFS = `
  const { p } = pp;
  const at = pp.defineOperator({
    name: 'test/at',
    params: { x: p.float(0), y: p.float(0), spread: p.float(0) },
    glsl: 'vec3 $fn(vec3 q, Attribs a, inout Extra x) { return vec3($p.x + a.index * $p.spread, $p.y, 0.0); }',
  });
  const level = pp.defineSignal({
    name: 'test/level',
    params: { x: p.float(42), y: p.float(-7) },
    uniforms: () => ({ pos: 'vec2', many: { type: 'float', array: 3 } }),
    cpu: { calls: 0 },
    hooks: {
      enabled: (env) => !env.reducedMotion,
      update: (_s, ctx, u, cpu) => { u.pos[0] = ctx.values.x; u.pos[1] = ctx.values.y; u.many[2] = 5; cpu.calls++; },
    },
  });
  const record = pp.defineSimulation({
    name: 'test/record',
    params: { sleep: p.float(0) },
    hooks: { sleepWhen: ({ values }) => values.sleep > 0.5 },
    glsl: 'vec4 $fn(vec4 prev, Attribs a, vec2 s, float dt) { return vec4(prev.x + dt, a.index, s); }',
  });
  const follow = pp.defineSimulation({
    name: 'test/follow',
    children: { sig: { kind: 'signal', type: 'test/level' } },
    glsl: 'vec4 $fn(vec4 prev, Attribs a, vec2 s, float dt) { return vec4($s.sig.pos, $s.sig.many[2], 1.0); }',
  });
  const shift = pp.defineOperator({
    name: 'test/shift',
    stage: 'clip',
    children: { by: { kind: 'state' } },
    glsl: 'vec3 $fn(vec3 s, Attribs a, inout Extra x) { return s + vec3($st.by.xy, 0.0); }',
  });
  const shade = pp.defineLook({
    name: 'test/shade',
    params: { size: p.float(4) },
    vertex: 'float $fn(vec3 world, Attribs a, Extra x, out float depth) { depth = 0.5; return $p.size; }',
    fragment: 'vec4 $fn(vec2 c, float depth, float jitter, Extra x) { float d = clamp(x.density, 0.0, 1.0); return vec4(d, d, d, 1.0); }',
  });
`;

test.describe('simulations, signals and density (M4, ADR-0024)', () => {
  test.beforeEach(async ({ page }) => {
    await open(page);
  });

  test('a simulation steps per frame on elapsed time, freezes on pause and clears on seek (FR-030)', async ({
    page,
  }) => {
    await mountScene(
      page,
      `${DEFS}
       return pp.defineScene({
         clock: { timeScale: 0.25 },
         particles: { main: pp.particles({ count: ${N}, position: pp.pipe(at({ x: -50, y: 10, spread: 1 })) }) },
         state: { rec: pp.simulate('main', record()) },
         passes: [pp.draw('main', shade())],
       });`,
      { reveal: false },
    );
    await ready(page);
    await waitFrames(page, 10);
    const s = await player<number[]>(page, 'Array.from(p.readState("rec"))');
    const elapsed = await player<number>(page, 'p.clock.elapsed');
    expect((await log(page)).errors).toEqual([]);
    expect(s).toHaveLength(N * 4);
    for (let i = 0; i < N; i++) {
      expect(s[i * 4 + 1]).toBe(i);
      expect(s[i * 4 + 2]).toBeCloseTo(-50 + i, 3);
      expect(s[i * 4 + 3]).toBeCloseTo(10, 3);
    }
    // dt is elapsed time, not scene time: the sum matches elapsed (not × 0.25).
    const sum = s[0] as number;
    expect(sum).toBeGreaterThan(0);
    expect(sum).toBeLessThanOrEqual(elapsed + 1e-3);
    expect(sum).toBeGreaterThan(elapsed * 0.5);
    expect(await player<boolean>(page, 'p.awake.rec')).toBe(true);

    await player(page, 'p.pause()');
    await page.waitForTimeout(50);
    const paused = await player<number>(page, 'p.readState("rec")[0]');
    await page.waitForTimeout(100);
    expect(await player<number>(page, 'p.readState("rec")[0]')).toBe(paused);
    expect(await player<boolean>(page, 'p.awake.rec')).toBe(false);

    await player(page, 'p.seek(2)');
    expect(await player<number[]>(page, 'Array.from(p.readState("rec").slice(0, 8))')).toEqual([
      0, 0, 0, 0, 0, 0, 0, 0,
    ]);
  });

  test('sleepWhen skips the simulate pass and readers keep the last state (NFR-005)', async ({
    page,
  }) => {
    await mountScene(
      page,
      `${DEFS}
       return pp.defineScene({
         particles: { main: pp.particles({ count: ${N}, position: pp.pipe(at()) }) },
         state: { rec: pp.simulate('main', record()) },
         passes: [pp.draw('main', shade())],
       });`,
      { reveal: false },
    );
    await ready(page);
    await waitFrames(page, 3);
    await player(page, 'p.params.set("state.rec.sleep", 1)');
    await waitFrames(page, 2);
    expect(await player<boolean>(page, 'p.awake.rec')).toBe(false);
    const asleep = await player<number>(page, 'p.readState("rec")[0]');
    await waitFrames(page, 5);
    expect(await player<number>(page, 'p.readState("rec")[0]')).toBe(asleep);
    await player(page, 'p.params.set("state.rec.sleep", 0)');
    await waitFrames(page, 3);
    expect(await player<boolean>(page, 'p.awake.rec')).toBe(true);
    expect(await player<number>(page, 'p.readState("rec")[0]')).toBeGreaterThan(asleep);
  });

  test('signals feed uniforms and arrays; state displaces screen-stage positions (FR-032, FR-033, FR-035)', async ({
    page,
  }) => {
    await mountScene(
      page,
      `${DEFS}
       return pp.defineScene({
         particles: {
           main: pp.particles({ count: ${N}, position: pp.pipe(at({ spread: 1 }), shift({ by: pp.state('follow') })) }),
         },
         signals: { level: level({ x: 12, y: -5 }) },
         state: { follow: pp.simulate('main', follow({ sig: pp.signal('level') })) },
         passes: [pp.draw('main', shade())],
       });`,
      { reveal: false, capture: true },
    );
    await ready(page);
    await waitFrames(page, 3);
    expect((await log(page)).errors).toEqual([]);
    const st = await player<number[]>(page, 'Array.from(p.readState("follow").slice(0, 4))');
    expect(st).toEqual([12, -5, 5, 1]);
    const d = await player<number[]>(
      page,
      `(() => { const w = p.capture('main'), s = p.capture('main', 'screen'); return [s[0] - w[0], s[1] - w[1], s[30] - w[30]]; })()`,
    );
    expect(d[0]).toBeCloseTo(12, 4);
    expect(d[1]).toBeCloseTo(-5, 4);
    expect(d[2]).toBeCloseTo(12, 4);
    // Signal params update the arrays without recompiling.
    await player(page, 'p.params.set("signals.level.x", 30)');
    await waitFrames(page, 2);
    expect(await player<number>(page, 'p.readState("follow")[0]')).toBe(30);
  });

  test('reduced motion disables a signal and clears state (FR-034, FR-052)', async ({ page }) => {
    await mountScene(
      page,
      `${DEFS}
       return pp.defineScene({
         particles: { main: pp.particles({ count: ${N}, position: pp.pipe(at()) }) },
         signals: { level: level() },
         state: { follow: pp.simulate('main', follow({ sig: pp.signal('level') })) },
         passes: [pp.draw('main', shade())],
       });`,
      { reveal: false },
    );
    await ready(page);
    await waitFrames(page, 3);
    expect(await player<number>(page, 'p.readState("follow")[0]')).toBe(42);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.waitForFunction(() => {
      const s = (
        window as unknown as { player: { readState(n: string): Float32Array } }
      ).player.readState('follow');
      return s[0] === 0 && s[3] === 0;
    });
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await waitFrames(page, 3);
    expect(await player<number>(page, 'p.readState("follow")[0]')).toBe(42);
  });

  for (const float of [true, false]) {
    test(`density counts particles into ${float ? 'an RG16F' : 'the RGBA8 fallback'} target read by the draw (FR-041)`, async ({
      page,
    }) => {
      // The point lands on a texel centre of the 128² target: 1.171875 = 0.5/128 × 300 px.
      const scene = (contribution: number) => `${DEFS}
         return pp.defineScene({
           particles: { main: pp.particles({ count: 10, position: pp.pipe(at({ x: 1.171875, y: 0.78125 })) }) },
           passes: [pp.density('main', { contribution: ${contribution} }), pp.draw('main', shade()), L.probe()],
         });`;
      await page.evaluate(
        `window.__backend = () => new window.pp.WebGL2Backend({ floatTargets: ${float} })`,
      );
      await page.evaluate(
        ([body]) => {
          const w = window as unknown as {
            pp: unknown;
            layers: unknown;
            __backend: () => unknown;
            mountScene: (scene: unknown, o: unknown) => void;
          };
          const s = new Function('pp', 'L', body as string)(w.pp, w.layers);
          // high: the 128² target lines up with the probe point (medium shrinks it).
          w.mountScene(s, { reveal: false, tier: 'high', backend: w.__backend() });
        },
        [scene(0.1)],
      );
      await ready(page);
      expect((await log(page)).errors).toEqual([]);
      const [full] = await sample(page, [[1.17, 0.78]]);
      // 10 × 0.1 = 1: white (8-bit storage rounds each add to 6/255, so a little less).
      expect(full?.[0]).toBeGreaterThan(float ? 250 : 235);
      await player(page, 'p.params.set("passes.0.contribution", 0.01)');
      const [low] = await sample(page, [[1.17, 0.78]]);
      // 10 × 0.01 = 0.1 linear ≈ 89 in sRGB.
      expect(low?.[0]).toBeGreaterThan(float ? 80 : 40);
      expect(low?.[0]).toBeLessThan(float ? 100 : 130);
    });
  }
});
