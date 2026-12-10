import { expect, type Page, test } from '@playwright/test';
import { SPRING_DEFAULTS, type State, springFrame } from '../packages/std/test/spring-port.js';
import { log, mountScene, open, player, ready, waitFrames } from './helpers.js';

// M11 task 4 (FR-036, FR-038, FR-039, ADR-0041): `std/spring` on the GPU against its CPU port.
// An init script records, for every simulate draw, the `dt`, view and trail uniforms the
// shader saw; the port replays those exact steps from rest and must land where the GPU did.
// The fixture canvas is 300 × 200 CSS px.

const RECORD = `
(() => {
  const P = WebGL2RenderingContext.prototype;
  const names = new WeakMap();
  const values = new Map();
  let program = null;
  window.__rec = false;
  window.__steps = [];
  window.__simDraws = 0;
  const getLoc = P.getUniformLocation;
  P.getUniformLocation = function (prog, name) {
    const loc = getLoc.call(this, prog, name);
    if (loc) names.set(loc, name.replace(/\\[0\\]$/, ''));
    return loc;
  };
  const use = P.useProgram;
  P.useProgram = function (prog) { program = prog; return use.call(this, prog); };
  const keep = (fn) => function (loc, ...a) {
    const name = loc && names.get(loc);
    if (name) {
      let m = values.get(program);
      if (!m) values.set(program, (m = new Map()));
      m.set(name, a.length === 1 && a[0] && a[0].length !== undefined ? Array.from(a[0]) : a);
    }
    return fn.call(this, loc, ...a);
  };
  P.uniform1f = keep(P.uniform1f);
  P.uniform4f = keep(P.uniform4f);
  P.uniform4fv = keep(P.uniform4fv);
  // clearStates re-allocates the state buffers (bufferData with a size, DYNAMIC_COPY): the
  // next step starts from rest.
  let cleared = false;
  const data = P.bufferData;
  P.bufferData = function (target, size, usage, ...rest) {
    if (typeof size === 'number' && usage === this.DYNAMIC_COPY) cleared = true;
    return data.call(this, target, size, usage, ...rest);
  };
  const begin = P.beginTransformFeedback;
  P.beginTransformFeedback = function (mode) {
    const m = values.get(program);
    if (m && m.has('uDt')) {
      window.__simDraws++;
      const wasCleared = cleared;
      cleared = false;
      if (window.__rec) {
        const pts = [...m.keys()].find((k) => k.startsWith('uSig_') && k.endsWith('_points'));
        window.__steps.push({ dt: m.get('uDt')[0], view: m.get('uView'), points: m.get(pts), reset: wasCleared });
      }
    }
    return begin.call(this, mode);
  };
})();`;

const COUNT = 300;

const SCENE = scene('massSpread: 0', COUNT);

/** The test scene, with extra `spring` options (as source). */
function scene(opts: string, count: number): string {
  return `
  const { shape, sphere, scale, displace, spring, pointerTrail, depthPoint } = std;
  return pp.defineScene({
    particles: {
      main: pp.particles({
        count: ${count},
        position: pp.pipe(shape(sphere()), scale(0.4, { of: 'minSide' }), displace(pp.state('spring'), { speedHighlight: 400 })),
      }),
    },
    signals: { pointer: pointerTrail({ size: 24, life: 24, every: 1 / 60 }) },
    state: { spring: pp.simulate('main', spring({ trail: pp.signal('pointer'), ${opts} })) },
    passes: [pp.draw('main', depthPoint())],
  });`;
}

/** Sweep the mouse left to right along the canvas centre line, `step` CSS px a frame. */
async function sweep(page: Page, step = 10, from = 30, to = 270): Promise<void> {
  for (let x = from; x <= to; x += step) {
    await page.mouse.move(x, 100);
    await waitFrames(page, 1);
  }
}

/**
 * After a sweep, the mean offset of particles whose home is within 10 – 40 px above and below
 * the path, between x = −60 and 60 (CSS px from the centre), and the largest offset of all.
 */
async function sides(page: Page, home: number[]) {
  const st = await player<number[]>(page, 'Array.from(p.readState("spring"))');
  const above = { x: 0, y: 0, n: 0 };
  const below = { x: 0, y: 0, n: 0 };
  let most = 0;
  for (let i = 0; i < st.length / 4; i++) {
    const hx = home[i * 3] as number;
    const hy = home[i * 3 + 1] as number;
    const ox = st[i * 4] as number;
    const oy = st[i * 4 + 1] as number;
    most = Math.max(most, Math.hypot(ox, oy));
    if (Math.abs(hx) > 60 || Math.abs(hy) < 10 || Math.abs(hy) > 40) continue;
    const side = hy > 0 ? above : below;
    side.x += ox;
    side.y += oy;
    side.n++;
  }
  const mean = (g: typeof above) => ({ x: g.x / g.n, y: g.y / g.n, n: g.n });
  return { above: mean(above), below: mean(below), most };
}

const WAKE_COUNT = 2000;

test.describe('std/spring (M11)', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript({ content: RECORD });
    await open(page);
    // Start each test with the mouse already on the page, outside the sphere.
    await page.mouse.move(5, 195);
    await page.mouse.move(6, 196);
  });

  test('the GPU step matches the CPU port over a pointer pass (FR-036, ADR-0041)', async ({
    page,
  }, info) => {
    test.skip(info.project.name === 'webkit-iphone', 'no fine pointer: the trail is off (FR-034)');
    await mountScene(page, SCENE, { reveal: false, capture: true });
    await ready(page);
    expect((await log(page)).errors).toEqual([]);
    await waitFrames(page, 2);
    const home = await player<number[]>(page, 'Array.from(p.capture("main", "world"))');
    await page.evaluate(() => {
      (window as unknown as { __rec: boolean }).__rec = true;
    });
    await sweep(page);
    await waitFrames(page, 3);
    const run = await page.evaluate(() => {
      const w = window as unknown as {
        __rec: boolean;
        __steps: { dt: number; view: number[]; points: number[]; reset: boolean }[];
        player: { readState(n: string): Float32Array };
      };
      w.__rec = false;
      return { steps: w.__steps, state: Array.from(w.player.readState('spring')) };
    });
    expect((await log(page)).errors).toEqual([]);
    expect(run.steps.length).toBeGreaterThan(20);

    // A change of (hover: hover) or reduced motion re-attaches the signals and clears the
    // simulation (signals spec); headless Firefox reports such changes now and then. The
    // recording marks the step after a clear: the replay restarts from rest there too.
    const resets = run.steps.map((st) => st.reset);
    let worst = 0;
    let moved = 0;
    for (let i = 0; i < COUNT; i++) {
      const at: [number, number] = [home[i * 3] as number, home[i * 3 + 1] as number];
      let s: State = { x: 0, y: 0, vx: 0, vy: 0 };
      for (const [k, st] of run.steps.entries()) {
        if (resets[k]) s = { x: 0, y: 0, vx: 0, vy: 0 };
        s = springFrame(
          s,
          at,
          st.points,
          SPRING_DEFAULTS_NO_MASS,
          0.5,
          st.dt,
          st.view[2] as number,
        );
      }
      const gx = run.state[i * 4] as number;
      const gy = run.state[i * 4 + 1] as number;
      worst = Math.max(worst, Math.hypot(gx - s.x, gy - s.y));
      moved = Math.max(moved, Math.hypot(gx, gy));
    }
    info.annotations.push({
      type: 'spring',
      description: `largest offset ${moved.toFixed(2)} px; largest GPU − CPU gap ${worst.toFixed(4)} px; resets ${resets.filter(Boolean).length}; steps ${run.steps.length}`,
    });
    expect(moved).toBeGreaterThan(5);
    // Firefox and WebKit agree within 1e-4 px. SwiftShader (chromium) differs by up to about
    // 0.2 px, at particles on the path itself, where the swirl's side flips on a rounding.
    expect(worst).toBeLessThan(0.5);
  });

  test('a fast pass drags particles along the path and swirls them apart across it (FR-037)', async ({
    page,
  }, info) => {
    test.skip(info.project.name === 'webkit-iphone', 'no fine pointer: the trail is off (FR-034)');
    // The wake alone: no push away from the path, so movement along it is drag and movement
    // across it is swirl.
    await mountScene(page, scene('push: 0, massSpread: 0', WAKE_COUNT), {
      reveal: false,
      capture: true,
    });
    await ready(page);
    await waitFrames(page, 2);
    const home = await player<number[]>(page, 'Array.from(p.capture("main", "world"))');
    await sweep(page);
    const r = await sides(page, home);
    const { above, below } = r;
    info.annotations.push({ type: 'wake', description: JSON.stringify({ above, below }) });
    expect(above.n).toBeGreaterThan(10);
    expect(below.n).toBeGreaterThan(10);
    // Along the pointer's motion (+x) on both sides; across it, opposite ways.
    // Directions, not sizes: how far they move depends on the browser's frame pacing.
    expect(above.x).toBeGreaterThan(0.3);
    expect(below.x).toBeGreaterThan(0.3);
    expect(above.y).toBeGreaterThan(0.15);
    expect(below.y).toBeLessThan(-0.15);
  });

  test('a slow pass moves particles less than a fast one (FR-037)', async ({ page }, info) => {
    test.skip(info.project.name === 'webkit-iphone', 'no fine pointer: the trail is off (FR-034)');
    // Headless Firefox delivers scripted mouse moves unevenly across frames, and the trail's
    // speed is measured per frame: over five identical runs the slow pass moved particles
    // 0 – 7.5 px and the fast one 8 – 25 px (Chromium and WebKit: within 0.1 px each time).
    test.skip(info.project.name === 'firefox', 'scripted mouse moves are unevenly paced');
    const run = async (step: number) => {
      await mountScene(page, scene('massSpread: 0', WAKE_COUNT), {
        reveal: false,
        capture: true,
      });
      await ready(page);
      await waitFrames(page, 2);
      const home = await player<number[]>(page, 'Array.from(p.capture("main", "world"))');
      // The same 60 px of path through the middle, at 10 and at 0.25 CSS px a frame: the
      // trail's strength rises with speed (speedGain 1e4), and the slow pass leaves margin for
      // uneven frames under load.
      await sweep(page, step, 120, 180);
      const r = await sides(page, home);
      await page.mouse.move(0, 0);
      return r.most;
    };
    const fast = await run(10);
    await open(page);
    await page.mouse.move(5, 195);
    await page.mouse.move(6, 196);
    const slow = await run(0.25);
    info.annotations.push({
      type: 'wake',
      description: `largest offset: fast ${fast.toFixed(2)} px, slow ${slow.toFixed(2)} px`,
    });
    expect(fast).toBeGreaterThan(2);
    expect(slow).toBeLessThan(fast / 2);
  });

  test('sleeps after the trail life and settle time, settled under 0.5 px (FR-039)', async ({
    page,
  }, info) => {
    await mountScene(page, SCENE, { reveal: false });
    await ready(page);
    await waitFrames(page, 2);
    // No pointer yet: asleep from the start.
    expect(await player<boolean>(page, 'p.awake.spring')).toBe(false);
    if (info.project.name === 'webkit-iphone') return;
    await sweep(page);
    expect(await player<boolean>(page, 'p.awake.spring')).toBe(true);
    // Trail life 0.4 s plus the settle time of the defaults (about 0.64 s).
    await page.waitForTimeout(1600);
    expect(await player<boolean>(page, 'p.awake.spring')).toBe(false);
    const draws = await page.evaluate(
      () => (window as unknown as { __simDraws: number }).__simDraws,
    );
    await waitFrames(page, 10);
    expect(
      await page.evaluate(() => (window as unknown as { __simDraws: number }).__simDraws),
    ).toBe(draws);
    const state = await player<number[]>(page, 'Array.from(p.readState("spring"))');
    let most = 0;
    for (let i = 0; i < state.length; i += 4)
      most = Math.max(most, Math.hypot(state[i] as number, state[i + 1] as number));
    expect(most).toBeLessThan(0.5);
  });
});

const SPRING_DEFAULTS_NO_MASS = { ...SPRING_DEFAULTS, massSpread: 0 };
