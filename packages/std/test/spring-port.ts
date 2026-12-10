// A CPU port of the M11 spring simulation (ADR-0041), for the spike and, from M11 task 4, as
// the reference the GPU is checked against. One particle at a time, in CSS px and seconds;
// the GLSL of `std/spring` is meant to be a line-for-line copy of `step`.

/** The spring's params, as `std/spring` takes them. */
export interface SpringParams {
  /** Natural frequency of the spring toward home, in Hz. */
  frequency: number;
  /** 1 returns without overshoot; below 1 wobbles; above 1 creeps. */
  dampingRatio: number;
  /** Peak outward acceleration from a full-strength trail point, px/s². */
  push: number;
  /** Width of the pointer's reach, relative to minSide. */
  falloff: number;
  /** Acceleration along the pointer's heading, px/s². */
  drag: number;
  /** Acceleration away from the pointer's path, on each side, px/s². */
  swirl: number;
  /** Cap on speed, px/s. */
  maxSpeed: number;
}

/** A trail point as `std/pointerTrail` gives it from M11: x, y, strength, heading (rad). */
export type TrailPoint = readonly [number, number, number, number];

/** A particle's state: offset from home and velocity (CSS px, px/s). */
export interface State {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

/** Longest frame a step integrates; a stalled tab resumes from here. */
export const DT_MAX = 0.1;
/** Longest sub-step for the pointer forces, and the most sub-steps a frame. */
export const SUB_MAX = 1 / 120;
export const SUBSTEPS_MAX = 4;
/** Peak of x / (x² + 1)^1.5, at x = 1/√2: divides the Plummer kernel to a peak of 1. */
const PLUMMER_PEAK = 2 / (3 * Math.sqrt(3));

/**
 * Advance one coordinate of a damped oscillator exactly over `h` seconds, toward `eq`
 * (the equilibrium the constant force over the step moves it to): returns [x, v].
 */
export function oscillate(
  x0: number,
  v0: number,
  eq: number,
  omega: number,
  zeta: number,
  h: number,
): [number, number] {
  const y0 = x0 - eq;
  if (Math.abs(zeta - 1) < 1e-3) {
    const e = Math.exp(-omega * h);
    const c = v0 + omega * y0;
    return [eq + e * (y0 + c * h), e * (v0 - omega * h * c)];
  }
  if (zeta < 1) {
    const sigma = zeta * omega;
    const wd = omega * Math.sqrt(1 - zeta * zeta);
    const e = Math.exp(-sigma * h);
    const co = Math.cos(wd * h);
    const si = Math.sin(wd * h);
    return [
      eq + e * (y0 * co + ((v0 + sigma * y0) / wd) * si),
      e * (v0 * co - ((sigma * v0 + omega * omega * y0) / wd) * si),
    ];
  }
  const root = Math.sqrt(zeta * zeta - 1);
  const r1 = -omega * (zeta - root);
  const r2 = -omega * (zeta + root);
  const c2 = (v0 - r1 * y0) / (r2 - r1);
  const c1 = y0 - c2;
  const e1 = Math.exp(r1 * h);
  const e2 = Math.exp(r2 * h);
  return [eq + c1 * e1 + c2 * e2, r1 * c1 * e1 + r2 * c2 * e2];
}

/** The pointer's acceleration on a particle at `px, py` (CSS px from the centre): a sum over points. */
export function pointerForce(
  px: number,
  py: number,
  trail: readonly TrailPoint[],
  p: SpringParams,
  minSide: number,
): [number, number] {
  const r = p.falloff * minSide;
  let ax = 0;
  let ay = 0;
  for (const [qx, qy, strength, heading] of trail) {
    if (strength <= 0) continue;
    const dx = px - qx;
    const dy = py - qy;
    const d2 = dx * dx + dy * dy;
    // Softened inverse square (Plummer), peak 1 at r/√2, ~0.4 r²/d² far away.
    const plummer = (r * r) / (PLUMMER_PEAK * (d2 + r * r) ** 1.5);
    ax += p.push * strength * dx * plummer;
    ay += p.push * strength * dy * plummer;
    // The wake: a Lorentzian reach, 1 at the point.
    const reach = (strength * r * r) / (d2 + r * r);
    const hx = Math.cos(heading);
    const hy = Math.sin(heading);
    const side = Math.sign(hx * dy - hy * dx);
    ax += reach * (p.drag * hx - p.swirl * side * hy);
    ay += reach * (p.drag * hy + p.swirl * side * hx);
  }
  return [ax, ay];
}

/**
 * One frame of the spring for one particle of mass `mass` (1 is the mean): `dt` capped at
 * DT_MAX, split into equal sub-steps of at most SUB_MAX (at most SUBSTEPS_MAX). In each,
 * the pointer's force is held constant and the oscillator is stepped exactly toward the
 * equilibrium that force gives. Home is `hx, hy`; the trail is constant over the frame,
 * as a uniform is on the GPU.
 */
export function step(
  s: State,
  home: readonly [number, number],
  trail: readonly TrailPoint[] | ((u: number) => readonly TrailPoint[]),
  p: SpringParams,
  mass: number,
  dt: number,
  minSide: number,
): State {
  const t = Math.min(Math.max(dt, 0), DT_MAX);
  const n = Math.min(Math.max(Math.ceil(t / SUB_MAX), 1), SUBSTEPS_MAX);
  const h = t / n;
  // Heavier particles move less and later. With ω ∝ 1/√mass (one spring for all) the force
  // per mass and the stiffness cancel, so a held push moves every mass the same distance, and
  // in a pass the heavier ones went further (they keep moving longer). ω ∝ mass^-¼ makes a
  // held push ∝ mass^-½; in a 1200 px/s pass the lightest tenth went 1.28× as far as the
  // heaviest (spread 1, masses 0.5 – 2).
  const omega = (2 * Math.PI * p.frequency) / mass ** 0.25;
  let { x, y, vx, vy } = s;
  for (let i = 0; i < n; i++) {
    // A function gives the trail at the middle of each sub-step (u in 0–1 across the frame),
    // as the shader can by moving the newest point back along its segment to the one before.
    const points = typeof trail === 'function' ? trail((i + 0.5) / n) : trail;
    const [ax, ay] = pointerForce(home[0] + x, home[1] + y, points, p, minSide);
    const w2 = omega * omega;
    [x, vx] = oscillate(x, vx, ax / mass / w2, omega, p.dampingRatio, h);
    [y, vy] = oscillate(y, vy, ay / mass / w2, omega, p.dampingRatio, h);
    const speed = Math.hypot(vx, vy);
    if (speed > p.maxSpeed) {
      vx *= p.maxSpeed / speed;
      vy *= p.maxSpeed / speed;
    }
  }
  return { x, y, vx, vy };
}

/** The same spring stepped by semi-implicit Euler at the frame rate: the rejected option. */
export function stepEuler(
  s: State,
  home: readonly [number, number],
  trail: readonly TrailPoint[],
  p: SpringParams,
  mass: number,
  dt: number,
  minSide: number,
): State {
  const omega = (2 * Math.PI * p.frequency) / mass ** 0.25;
  const [ax, ay] = pointerForce(home[0] + s.x, home[1] + s.y, trail, p, minSide);
  const vx = s.vx + dt * (ax / mass - omega * omega * s.x - 2 * p.dampingRatio * omega * s.vx);
  const vy = s.vy + dt * (ay / mass - omega * omega * s.y - 2 * p.dampingRatio * omega * s.vy);
  return { x: s.x + dt * vx, y: s.y + dt * vy, vx, vy };
}

/**
 * Seconds until a spring of these params settles under 0.5 px from `reach` px away: the
 * time its slowest envelope takes to fall that far. `sleepWhen` waits this long.
 */
export function settleTime(p: SpringParams, reach: number, massMax = 1): number {
  const omega = (2 * Math.PI * p.frequency) / massMax ** 0.25;
  const z = p.dampingRatio;
  const rate = z < 1 ? z * omega : omega * (z - Math.sqrt(z * z - 1));
  return Math.log(Math.max(reach, 0.5) / 0.5) / rate;
}

/** A seeded mass in [2^-spread, 2^spread] (log-uniform), from a 0–1 random attribute. */
export const massOf = (u: number, spread: number): number => 2 ** (spread * (2 * u - 1));

/**
 * The pointer's acceleration from the trail as a path: each segment (a point back to the one
 * before it, newest first) contributes the integral of a softened kernel along its length, so
 * the force does not depend on how many points the frame rate put along the path. For a
 * segment at perpendicular distance `d` with ends at `s0`, `s1` along it and `a² = d² + r²`:
 * ∫ r² / (a² + s²) ds / r = (r / a) (atan(s1 / a) − atan(s0 / a)). Push points away from the
 * nearest point of the segment; the wake runs along it and away from it on each side.
 */
export function pathForce(
  px: number,
  py: number,
  trail: readonly TrailPoint[],
  p: SpringParams,
  minSide: number,
): [number, number] {
  const r = p.falloff * minSide;
  let ax = 0;
  let ay = 0;
  for (let k = 0; k + 1 < trail.length; k++) {
    const [x1, y1, s1] = trail[k] as TrailPoint;
    const [x0, y0, s0] = trail[k + 1] as TrailPoint;
    // The segment's weight is the mean of its ends: the newest point is born at strength 0,
    // and weighting by the newer end alone would drop the segment the pointer is on.
    const strength = (s0 + s1) / 2;
    if (strength <= 0) continue;
    const sx = x1 - x0;
    const sy = y1 - y0;
    const len = Math.hypot(sx, sy);
    if (len < 1e-6) continue;
    const hx = sx / len;
    const hy = sy / len;
    // Along (t) and across (n) the segment, from its older end.
    const t = (px - x0) * hx + (py - y0) * hy;
    const n = (py - y0) * hx - (px - x0) * hy;
    const a = Math.sqrt(n * n + r * r);
    const along = (r / a) * (Math.atan((len - t) / a) - Math.atan(-t / a));
    const w = strength * along;
    // Away from the nearest point of the segment.
    const u = Math.min(Math.max(t, 0), len);
    const dx = px - (x0 + u * hx);
    const dy = py - (y0 + u * hy);
    const dl = Math.max(Math.hypot(dx, dy), 1);
    const side = Math.sign(n);
    ax += w * (p.push * (dx / dl) + p.drag * hx - p.swirl * side * hy);
    ay += w * (p.push * (dy / dl) + p.drag * hy + p.swirl * side * hx);
  }
  return [ax, ay];
}

/** `step` with the path force (`pathForce`) in place of the point force. */
export function stepPath(
  s: State,
  home: readonly [number, number],
  trail: readonly TrailPoint[],
  p: SpringParams,
  mass: number,
  dt: number,
  minSide: number,
): State {
  const t = Math.min(Math.max(dt, 0), DT_MAX);
  const n = Math.min(Math.max(Math.ceil(t / SUB_MAX), 1), SUBSTEPS_MAX);
  const h = t / n;
  const omega = (2 * Math.PI * p.frequency) / mass ** 0.25;
  let { x, y, vx, vy } = s;
  for (let i = 0; i < n; i++) {
    const [ax, ay] = pathForce(home[0] + x, home[1] + y, trail, p, minSide);
    const w2 = omega * omega;
    [x, vx] = oscillate(x, vx, ax / mass / w2, omega, p.dampingRatio, h);
    [y, vy] = oscillate(y, vy, ay / mass / w2, omega, p.dampingRatio, h);
    const speed = Math.hypot(vx, vy);
    if (speed > p.maxSpeed) {
      vx *= p.maxSpeed / speed;
      vy *= p.maxSpeed / speed;
    }
  }
  return { x, y, vx, vy };
}

/**
 * A trail that records the pointer on a fixed clock instead of once a frame: a point every
 * `interval` s, at where the pointer was at that moment (`at(t)` gives it, t from the start),
 * aged continuously. The ring then holds the same stretch of time at any frame rate.
 */
export class ClockTrail {
  private readonly pts: { x: number; y: number; born: number }[] = [];
  private now = 0;
  private next = 0;
  constructor(
    private readonly interval = 1 / 60,
    private readonly size = 24,
    private readonly life = 100 / 60,
    private readonly rise = 0.3,
  ) {}
  /** Advance by `dt` s; `at(t)` is the pointer at time t, or null off the canvas. */
  advance(dt: number, at: (t: number) => readonly [number, number] | null): void {
    this.now += dt;
    while (this.next <= this.now) {
      const q = at(this.next);
      if (q) this.pts.unshift({ x: q[0], y: q[1], born: this.next });
      this.next += this.interval;
    }
    if (this.pts.length > this.size) this.pts.length = this.size;
  }
  points(): TrailPoint[] {
    return this.pts.map((p, i) => {
      const a = (this.now - p.born) / this.life;
      const env = Math.sin(
        Math.max(Math.min(a / this.rise, (1 - a) / (1 - this.rise)), 0) * (Math.PI / 2),
      );
      const before = this.pts[i + 1];
      const heading = before ? Math.atan2(p.y - before.y, p.x - before.x) : 0;
      return [p.x, p.y, env, heading] as const;
    });
  }
}

/** `std/spring`'s params as the plugin takes them (ADR-0041, as amended). */
export interface SpringPluginParams {
  frequency: number;
  dampingRatio: number;
  push: number;
  falloff: number;
  drag: number;
  swirl: number;
  massSpread: number;
  maxSpeed: number;
  maxGap: number;
  subRate: number;
  subSteps: number;
  dtMax: number;
  criticalBand: number;
}

/** `std/spring`'s defaults. */
export const SPRING_DEFAULTS: SpringPluginParams = {
  frequency: 3,
  dampingRatio: 0.5,
  push: 2e4,
  falloff: 0.06,
  drag: 1e4,
  swirl: 6e3,
  massSpread: 0.5,
  maxSpeed: 4000,
  maxGap: 0.1,
  subRate: 120,
  subSteps: 4,
  dtMax: 0.1,
  criticalBand: 1e-3,
};

/**
 * One frame of `std/spring` for one particle, a line-for-line copy of its GLSL: `ring` is the
 * trail's `points` uniform (x, y, strength, age per slot); `u` is the particle's `springMass`
 * attribute; `home` is its world position.
 */
export function springFrame(
  s: State,
  home: readonly [number, number],
  ring: ArrayLike<number>,
  p: SpringPluginParams,
  u: number,
  dt: number,
  minSide: number,
): State {
  const t = Math.min(Math.max(dt, 0), p.dtMax);
  const n = Math.trunc(Math.min(Math.max(Math.ceil(t * p.subRate), 1), p.subSteps));
  const h = t / n;
  const mass = 2 ** (p.massSpread * (2 * u - 1));
  const w = (2 * Math.PI * p.frequency) / Math.sqrt(Math.sqrt(mass));
  const r = p.falloff * minSide;
  const m = ring.length / 4;
  let { x, y, vx, vy } = s;
  for (let i = 0; i < n; i++) {
    const qx = home[0] + x;
    const qy = home[1] + y;
    let ax = 0;
    let ay = 0;
    for (let k = 0; k < m; k++) {
      const j = (k + m - 1) % m;
      const x1 = ring[k * 4] as number;
      const y1 = ring[k * 4 + 1] as number;
      const x0 = ring[j * 4] as number;
      const y0 = ring[j * 4 + 1] as number;
      // In float32, as the shader computes it: a pause of a whole number of trail ticks can
      // put the gap exactly on maxGap, where float64 and float32 decide differently.
      const gap = Math.fround((ring[j * 4 + 3] as number) - (ring[k * 4 + 3] as number));
      const st = ((ring[j * 4 + 2] as number) + (ring[k * 4 + 2] as number)) / 2;
      const sx = x1 - x0;
      const sy = y1 - y0;
      const len = Math.hypot(sx, sy);
      if (gap <= 0 || gap > Math.fround(p.maxGap) || st <= 0 || len <= 0) continue;
      const hx = sx / len;
      const hy = sy / len;
      const rx = qx - x0;
      const ry = qy - y0;
      const along = rx * hx + ry * hy;
      const across = hx * ry - hy * rx;
      const aa = Math.sqrt(across * across + r * r);
      const wgt = st * (r / aa) * (Math.atan((len - along) / aa) + Math.atan(along / aa));
      const c = Math.min(Math.max(along, 0), len);
      const dx = qx - (x0 + c * hx);
      const dy = qy - (y0 + c * hy);
      const dl = Math.max(Math.hypot(dx, dy), 1);
      const side = Math.sign(across);
      ax += wgt * ((p.push * dx) / dl + p.drag * hx - p.swirl * side * hy);
      ay += wgt * ((p.push * dy) / dl + p.drag * hy + p.swirl * side * hx);
    }
    const ex = ax / mass / (w * w);
    const ey = ay / mass / (w * w);
    const z = p.dampingRatio;
    const ox =
      Math.abs(z - 1) < p.criticalBand ? critical(x, vx, ex, w, h) : oscillate(x, vx, ex, w, z, h);
    const oy =
      Math.abs(z - 1) < p.criticalBand ? critical(y, vy, ey, w, h) : oscillate(y, vy, ey, w, z, h);
    [x, vx] = ox;
    [y, vy] = oy;
    const sp = Math.hypot(vx, vy);
    if (sp > p.maxSpeed) {
      vx *= p.maxSpeed / sp;
      vy *= p.maxSpeed / sp;
    }
  }
  return { x, y, vx, vy };
}

/** The critically damped step, for a band set by a param rather than `oscillate`'s 1e-3. */
function critical(x0: number, v0: number, eq: number, w: number, h: number): [number, number] {
  return oscillate(x0, v0, eq, w, 1, h);
}
