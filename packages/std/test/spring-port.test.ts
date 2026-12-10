// M11 spike (task 2): the spring's CPU port against the plan's limits (FR-036 – FR-039,
// ADR-0041). Numbers it prints go into docs/01-research/m11-spring-spike.md.
import { describe, expect, it } from 'vitest';
import {
  ClockTrail,
  DT_MAX,
  massOf,
  type SpringParams,
  type State,
  settleTime,
  step,
  stepEuler,
  stepPath,
  type TrailPoint,
} from './spring-port.js';

const MIN_SIDE = 800;
const bouncy: SpringParams = {
  frequency: 3,
  dampingRatio: 0.35,
  push: 60_000,
  falloff: 0.06,
  drag: 30_000,
  swirl: 20_000,
  maxSpeed: 4000,
};
const still: SpringParams = { ...bouncy, push: 0, drag: 0, swirl: 0 };
const FPS = [30, 60, 120, 240] as const;
const zero = (): State => ({ x: 0, y: 0, vx: 0, vy: 0 });
const report = (label: string, value: unknown) => console.log(`[m11 spike] ${label}: ${value}`);

/** Largest distance between matching particles at matching times. */
const gapOf = (a: State[][], b: State[][]) => {
  let d = 0;
  for (const [k, row] of a.entries())
    for (const [i, s] of row.entries()) {
      const r = b[k]?.[i] as State;
      d = Math.max(d, Math.hypot(s.x - r.x, s.y - r.y));
    }
  return d;
};

type Stepper = (
  s: State,
  home: readonly [number, number],
  trail: readonly TrailPoint[],
  p: SpringParams,
  mass: number,
  dt: number,
  minSide: number,
) => State;

/** Positions every 1/30 s over `seconds`, stepping at `fps` (common sample times). */
function released(stepper: Stepper, p: SpringParams, fps: number, seconds = 3): number[] {
  let s: State = { x: 40, y: 0, vx: 0, vy: 0 };
  const out: number[] = [];
  const per = fps / 30;
  for (let f = 1; f <= seconds * fps; f++) {
    s = stepper(s, [0, 0], [], p, 1, 1 / fps, MIN_SIDE);
    if (f % per === 0) out.push(s.x);
  }
  return out;
}

const maxDiff = (a: number[], b: number[]) =>
  Math.max(...a.map((v, i) => Math.abs(v - (b[i] ?? 0))));

describe('spring release (FR-036)', () => {
  it('is the same at 30, 60, 120 and 240 fps when stepped exactly', () => {
    for (const zeta of [0.35, 1, 1.8]) {
      const p = { ...still, dampingRatio: zeta };
      const ref = released(step, p, 240);
      for (const fps of FPS) {
        const d = maxDiff(released(step, p, fps), ref);
        report(`exact, ζ ${zeta}, ${fps} fps vs 240`, `${d.toExponential(2)} px`);
        expect(d).toBeLessThan(1e-6);
      }
    }
  });

  it('drifts with frame rate under semi-implicit Euler (the rejected option)', () => {
    const ref = released(step, still, 240);
    for (const fps of FPS) {
      const d = maxDiff(released(stepEuler, still, fps), ref);
      report(`Euler, ζ 0.35, ${fps} fps vs exact`, `${d.toFixed(2)} px`);
    }
    expect(maxDiff(released(stepEuler, still, 30), ref)).toBeGreaterThan(0.5);
  });

  it('stays bounded after a 250 ms stall; Euler at that frame time does not', () => {
    const stiff = { ...still, frequency: 4 };
    let s: State = { x: 40, y: 0, vx: 0, vy: 0 };
    let e: State = { ...s };
    for (let f = 0; f < 6; f++) {
      s = step(s, [0, 0], [], stiff, 1, 0.25, MIN_SIDE);
      e = stepEuler(e, [0, 0], [], stiff, 1, Math.min(0.25, DT_MAX), MIN_SIDE);
    }
    report('after six 250 ms frames, exact |x|', `${Math.abs(s.x).toFixed(3)} px`);
    report(
      'after six 250 ms frames (capped to 100 ms), Euler |x|',
      `${Math.abs(e.x).toFixed(1)} px`,
    );
    expect(Math.abs(s.x)).toBeLessThan(40);
    expect(Math.abs(e.x)).toBeGreaterThan(40);
  });
});

/** A pointer crossing the canvas left to right at `speed` px/s along y = 0. */
function pass(
  p: SpringParams,
  fps: number,
  homes: [number, number][],
  masses: number[],
  speed = 1200,
  seconds = 2,
  sweep = false,
): { at: State[][]; peak: number } {
  const states = homes.map(zero);
  const at: State[][] = [];
  let peak = 0;
  const per = fps / 30;
  for (let f = 0; f < seconds * fps; f++) {
    const t = f / fps;
    const at0 = (u: number): TrailPoint[] => {
      // The pointer as the trail records it: at the frame's start, or swept across the frame.
      const x = -600 + speed * (t + (sweep ? u / fps : 0));
      return x < 600 ? [[x, 0, 1, 0]] : [];
    };
    const trail = sweep ? at0 : at0(0);
    for (let i = 0; i < states.length; i++) {
      states[i] = step(
        states[i] as State,
        homes[i] as [number, number],
        trail,
        p,
        masses[i] ?? 1,
        1 / fps,
        MIN_SIDE,
      );
      peak = Math.max(peak, Math.hypot((states[i] as State).x, (states[i] as State).y));
    }
    if ((f + 1) % per === 0) at.push(states.map((s) => ({ ...s })));
  }
  return { at, peak };
}

const grid: [number, number][] = [];
for (let y = -120; y <= 120; y += 30) for (let x = -200; x <= 200; x += 50) grid.push([x, y]);

describe('pointer pass (FR-037)', () => {
  it('changes little with frame rate when sub-steps sweep the pointer along its path', () => {
    const ones = grid.map(() => 1);
    const gap = (sweep: boolean, fps: number, refFps = 240) => {
      const ref = pass(bouncy, refFps, grid, ones, 1200, 2, true).at;
      const got = pass(bouncy, fps, grid, ones, 1200, 2, sweep).at;
      const d = gapOf(got, ref);
      return d;
    };
    for (const fps of FPS) {
      report(`pass at ${fps} fps vs 240, pointer once a frame`, `${gap(false, fps).toFixed(2)} px`);
      report(`pass at ${fps} fps vs 240, pointer swept`, `${gap(true, fps).toFixed(2)} px`);
    }
    // At or below 120 fps every frame is split into 1/120 s sub-steps, so with the pointer
    // known at each sub-step 30 and 60 fps match 120 exactly. 240 fps steps at 1/240 s and
    // differs by 2.6 px (about 2.5% of the reach): over FR-036's 0.5 px for a driven pass.
    for (const fps of [30, 60]) {
      const d = gap(true, fps, 120);
      report(`pass at ${fps} fps vs 120, pointer swept`, `${d.toFixed(3)} px`);
      expect(d).toBeLessThan(0.5);
    }
  });

  it('moves particles along the pointer and apart on its two sides', () => {
    const near: [number, number][] = [
      [0, 30],
      [0, -30],
    ];
    const { at, peak } = pass(bouncy, 60, near, [1, 1], 1200, 0.55);
    const [above, below] = at.at(-1) as State[];
    report(
      'just after the pass, above (x, y)',
      `${above?.x.toFixed(1)}, ${above?.y.toFixed(1)} px`,
    );
    report(
      'just after the pass, below (x, y)',
      `${below?.x.toFixed(1)}, ${below?.y.toFixed(1)} px`,
    );
    report('largest offset during a 1200 px/s pass', `${peak.toFixed(1)} px`);
    expect(above?.x).toBeGreaterThan(0);
    expect(below?.x).toBeGreaterThan(0);
    expect(above?.y).toBeGreaterThan(0);
    expect(below?.y).toBeLessThan(0);
  });

  it('moves particles less for a slow pass than a fast one', () => {
    // The trail's strength is min(speed² × speedGain, 1): a slow pointer gives weak points.
    const weak = {
      ...bouncy,
      push: bouncy.push * 0.1,
      drag: bouncy.drag * 0.1,
      swirl: bouncy.swirl * 0.1,
    };
    const fast = pass(
      bouncy,
      60,
      grid,
      grid.map(() => 1),
    ).peak;
    const slow = pass(
      weak,
      60,
      grid,
      grid.map(() => 1),
      300,
      4,
    ).peak;
    report('largest offset, fast pass vs slow pass', `${fast.toFixed(1)} vs ${slow.toFixed(1)} px`);
    expect(slow).toBeLessThan(fast);
  });
});

describe('mass (FR-038)', () => {
  it('heavier particles move less; with no spread every particle moves the same', () => {
    const homes: [number, number][] = Array.from({ length: 200 }, () => [0, 40]);
    const us = homes.map((_, i) => (i + 0.5) / homes.length);
    // Each particle's largest offset over a pass and its aftermath.
    const offsets = (spread: number) => {
      const masses = us.map((u) => massOf(u, spread));
      let states = homes.map(zero);
      const peak = homes.map(() => 0);
      for (let f = 0; f < 120; f++) {
        const x = -600 + 1200 * (f / 60);
        const trail: TrailPoint[] = x < 600 ? [[x, 0, 1, 0]] : [];
        states = states.map((s, i) =>
          step(
            s,
            homes[i] as [number, number],
            trail,
            bouncy,
            masses[i] as number,
            1 / 60,
            MIN_SIDE,
          ),
        );
        states.forEach((s, i) => {
          peak[i] = Math.max(peak[i] as number, Math.hypot(s.x, s.y));
        });
      }
      return peak;
    };
    const spread = offsets(1);
    const light = spread.slice(0, 20).reduce((a, b) => a + b) / 20;
    const heavy = spread.slice(-20).reduce((a, b) => a + b) / 20;
    report(
      'mean largest offset, lightest vs heaviest tenth (spread 1)',
      `${light.toFixed(1)} vs ${heavy.toFixed(1)} px`,
    );
    expect(light).toBeGreaterThan(heavy * 1.2);
    const same = offsets(0);
    expect(Math.max(...same) - Math.min(...same)).toBeLessThan(1e-9);
  });
});

describe('settling (FR-039)', () => {
  it('is under 0.5 px once the settle time has passed', () => {
    for (const zeta of [0.35, 1, 1.8]) {
      const p = { ...bouncy, dampingRatio: zeta };
      const { peak } = pass(
        p,
        60,
        grid,
        grid.map(() => 1),
      );
      // The pass ended at 1 s of the 2 s run; step on, pointer gone, for the settle time.
      const wait = settleTime(p, peak, massOf(1, 1));
      let states = pass(
        p,
        60,
        grid,
        grid.map(() => 1),
        1200,
        1,
      ).at.at(-1) as State[];
      for (let f = 0; f < Math.ceil(wait * 60); f++)
        states = states.map((s, i) =>
          step(s, grid[i] as [number, number], [], p, 1, 1 / 60, MIN_SIDE),
        );
      const left = Math.max(...states.map((s) => Math.hypot(s.x, s.y)));
      report(
        `ζ ${zeta}: settle time from a ${peak.toFixed(0)} px reach`,
        `${wait.toFixed(2)} s, ${left.toFixed(3)} px left`,
      );
      expect(left).toBeLessThan(0.5);
    }
  });
});

/** A pass through a trail on a fixed clock, with the path force. */
function clockPass(
  fps: number,
  p: SpringParams,
  interval = 1 / 60,
  stepper: Stepper = stepPath,
  seconds = 2.5,
  life = 100 / 60,
  rise = 0.3,
): { at: State[][]; peak: number } {
  // The ring holds the same 0.4 s whatever the interval (24 points at 1/60 s).
  const trail = new ClockTrail(interval, Math.round(0.4 / interval), life, rise);
  let states = grid.map(zero);
  const at: State[][] = [];
  let peak = 0;
  const per = fps / 30;
  const pointer = (t: number): [number, number] | null => {
    const x = -600 + 1200 * t;
    return x < 600 ? [x, 0] : null;
  };
  for (let f = 0; f < seconds * fps; f++) {
    trail.advance(1 / fps, pointer);
    const pts = trail.points();
    states = states.map((s, i) =>
      stepper(s, grid[i] as [number, number], pts, p, 1, 1 / fps, MIN_SIDE),
    );
    for (const s of states) peak = Math.max(peak, Math.hypot(s.x, s.y));
    if ((f + 1) % per === 0) at.push(states.map((s) => ({ ...s })));
  }
  return { at, peak };
}

describe('pointer pass through a trail on a fixed clock (task 3 input)', () => {
  const path: SpringParams = { ...bouncy, push: 20_000, drag: 10_000, swirl: 6000 };
  it('a sum over trail points grows with how many points the path holds; the path force does not', () => {
    const peak = (stepper: Stepper, interval: number) =>
      clockPass(120, path, interval, stepper).peak;
    const points = [peak(step, 1 / 60), peak(step, 1 / 120)];
    const segments = [peak(stepPath, 1 / 60), peak(stepPath, 1 / 120)];
    report(
      'largest offset, point sum, a point every 1/60 vs 1/120 s',
      `${points[0]?.toFixed(1)} vs ${points[1]?.toFixed(1)} px`,
    );
    report(
      'largest offset, path force, a point every 1/60 vs 1/120 s',
      `${segments[0]?.toFixed(1)} vs ${segments[1]?.toFixed(1)} px`,
    );
    expect((points[1] as number) / (points[0] as number)).toBeGreaterThan(2);
    expect(Math.abs((segments[1] as number) / (segments[0] as number) - 1)).toBeLessThan(0.05);
  });
  it('reports how frame rate changes a pass', () => {
    const offPath = (rows: State[][]) =>
      rows.map((row) => row.filter((_, i) => (grid[i] as number[])[1] !== 0));
    for (const [life, rise] of [
      [0.4, 0.3],
      [0.4, 0.05],
    ] as const) {
      const ref = clockPass(240, path, 1 / 60, stepPath, 2.5, life, rise);
      for (const fps of [30, 60, 120]) {
        const got = clockPass(fps, path, 1 / 60, stepPath, 2.5, life, rise).at;
        report(
          `clock trail, life ${life} s, rise ${rise}, ${fps} fps vs 240 (peak ${ref.peak.toFixed(1)} px)`,
          `${gapOf(got, ref.at).toFixed(2)} px (off the path: ${gapOf(offPath(got), offPath(ref.at)).toFixed(2)} px)`,
        );
      }
    }
    for (const interval of [1 / 60, 1 / 120]) {
      const ref = clockPass(240, path, interval);
      report(
        `clock trail every 1/${Math.round(1 / interval)} s: largest offset at 240 fps`,
        `${ref.peak.toFixed(1)} px`,
      );
      for (const fps of [30, 60, 120]) {
        const got = clockPass(fps, path, interval).at;
        report(
          `clock trail every 1/${Math.round(1 / interval)} s, ${fps} fps vs 240`,
          `${gapOf(got, ref.at).toFixed(2)} px (off the path: ${gapOf(offPath(got), offPath(ref.at)).toFixed(2)} px)`,
        );
      }
    }
  });
});

describe('settling after the pointer stops on the canvas (FR-039)', () => {
  it('reports how long after the last move particles are still', () => {
    const path: SpringParams = { ...bouncy, push: 20_000, drag: 10_000, swirl: 6000 };
    const trail = new ClockTrail(1 / 60);
    let states = grid.map(zero);
    // The pointer moves for 0.5 s, then stops at the centre and stays there.
    const pointer = (t: number): [number, number] => [-600 + 1200 * Math.min(t, 0.5), 0];
    let still = 0;
    for (let f = 0; f < 6 * 60; f++) {
      const t = (f + 1) / 60;
      // A point is recorded only while the pointer moves (as std/pointerTrail does).
      trail.advance(1 / 60, (tt) => (tt <= 0.5 ? pointer(tt) : null));
      const pts = trail.points();
      states = states.map((s, i) =>
        stepPath(s, grid[i] as [number, number], pts, path, 1, 1 / 60, MIN_SIDE),
      );
      const moving = states.some((s) => Math.hypot(s.x, s.y) > 0.5 || Math.hypot(s.vx, s.vy) > 0.5);
      if (moving) still = t;
    }
    const wait = settleTime(path, 100, massOf(1, 1));
    report(
      'pointer stopped at 0.5 s: last particle still at',
      `${(still - 0.5).toFixed(2)} s after the last move`,
    );
    report('settle time from the spring alone (100 px reach)', `${wait.toFixed(2)} s`);
    report('trail life', `${(100 / 60).toFixed(2)} s`);
    // The spring alone is not enough: the trail keeps pushing for its life.
    expect(still - 0.5).toBeGreaterThan(wait);
    expect(still - 0.5).toBeLessThanOrEqual(100 / 60 + wait);
  });
});
