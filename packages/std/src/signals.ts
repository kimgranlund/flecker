import { p, type SignalContext } from '@flecker/core';
import { defineStdSignal } from './std.js';

type Ctx = SignalContext<unknown>;

// `NEVER` would read a global inside the pure definitions and keep every
// signal in every bundle (NFR-011).
const NEVER = 1 / 0;

/**
 * Pointer position in CSS px from the canvas centre (y up), from a passive listener and a
 * cached `getBoundingClientRect` refreshed after resize and scroll (signals spec).
 */
interface Tracker {
  x: number;
  y: number;
  /** A move arrived since the last `take`. */
  moved: boolean;
  down: boolean;
  inside: boolean;
  readonly off: () => void;
}

function track(canvas: HTMLCanvasElement): Tracker {
  let rect: DOMRect | null = null;
  const stale = () => {
    rect = null;
  };
  const t: Tracker = {
    x: 0,
    y: 0,
    moved: false,
    down: false,
    inside: false,
    off: () => {
      canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerdown', down);
      canvas.removeEventListener('pointerup', up);
      canvas.removeEventListener('pointerleave', leave);
      removeEventListener('resize', stale);
      removeEventListener('scroll', stale, true);
    },
  };
  const move = (e: PointerEvent) => {
    if (!rect) rect = canvas.getBoundingClientRect();
    t.x = e.clientX - rect.left - rect.width / 2;
    t.y = rect.height / 2 - (e.clientY - rect.top);
    t.moved = true;
    t.inside = true;
  };
  const down = (e: PointerEvent) => {
    move(e);
    t.down = true;
  };
  const up = () => {
    t.down = false;
  };
  const leave = () => {
    t.inside = false;
    t.down = false;
  };
  const opts = { passive: true };
  canvas.addEventListener('pointermove', move, opts);
  canvas.addEventListener('pointerdown', down, opts);
  canvas.addEventListener('pointerup', up, opts);
  canvas.addEventListener('pointerleave', leave, opts);
  addEventListener('resize', stale, opts);
  addEventListener('scroll', stale, { passive: true, capture: true });
  return t;
}

const finePointer = (env: { finePointer: boolean; reducedMotion: boolean }) =>
  env.finePointer && !env.reducedMotion;

/**
 * The canvas size as a signal: `size` = (width, height, minSide, dpr), the same values as
 * `$view` (FR-033).
 *
 * @example
 * ```ts
 * signals: { view: viewport() }
 * ```
 */
export const viewport = /* @__PURE__ */ defineStdSignal({
  name: 'std/viewport',
  uniforms: () => ({ size: 'vec4' }),
  cpu: { width: 0, height: 0 },
  hooks: {
    update: (_s: undefined, ctx: Ctx, u, cpu) => {
      const v = ctx.view;
      const size = u.size as Float32Array;
      size[0] = v.width;
      size[1] = v.height;
      size[2] = v.minSide;
      size[3] = v.dpr;
      cpu.width = v.width;
      cpu.height = v.height;
    },
  },
});

/**
 * The pointer over the canvas (FR-033): `pos` in CSS px from the centre (y up), `down`
 * (0 or 1) and `velocity` in px/s. CPU values `active` and `idleFor` (s). Only with a fine
 * pointer and without reduced motion (FR-034).
 *
 * @example
 * ```ts
 * signals: { mouse: pointer() }
 * ```
 */
export const pointer = /* @__PURE__ */ defineStdSignal({
  name: 'std/pointer',
  uniforms: () => ({ pos: 'vec2', down: 'float', velocity: 'vec2' }),
  cpu: { active: 0, idleFor: NEVER },
  hooks: {
    enabled: finePointer,
    attach: (ctx: Ctx) => track(ctx.canvas),
    update: (t: Tracker, ctx: Ctx, u, cpu) => {
      const pos = u.pos as Float32Array;
      const vel = u.velocity as Float32Array;
      const dt = ctx.dt;
      if (t.moved && dt > 0) {
        vel[0] = (t.x - (pos[0] as number)) / dt;
        vel[1] = (t.y - (pos[1] as number)) / dt;
        cpu.idleFor = 0;
      } else {
        vel[0] = vel[1] = 0;
        cpu.idleFor = (cpu.idleFor as number) + dt;
      }
      t.moved = false;
      pos[0] = t.x;
      pos[1] = t.y;
      (u.down as Float32Array)[0] = t.down ? 1 : 0;
      cpu.active = t.inside ? 1 : 0;
    },
    detach: (t: Tracker) => t.off(),
  },
});

/** Ages (frames) a slot never written starts at: far past any `life`, so it reads as expired. */
const UNWRITTEN_AGE = 1e6;

/** A ring of `size` slots (x, y, age, strength), all unwritten. */
function unwritten(size: number): Float32Array {
  const ring = new Float32Array(size * 4);
  for (let i = 0; i < size; i++) ring[i * 4 + 2] = UNWRITTEN_AGE;
  return ring;
}

interface Trail {
  readonly t: Tracker;
  /** Per slot: x, y, age (frames), strength. A slot never written reads as long expired. */
  readonly ring: Float32Array;
  head: number;
  /**
   * Last x, last y, seconds idle, seconds until the clock records (`every` > 0). A typed
   * array, not fields: the frame loop must not box
   * doubles into heap numbers (ADR-0027), which V8 does for object fields it hasn't settled
   * on a double representation for.
   */
  readonly num: Float64Array;
  hasLast: boolean;
}

/**
 * A ring buffer of recent pointer points (FR-033, FR-037): `points[size]` = (x, y in CSS px
 * from the centre, strength × envelope, age in s). Strength is `min(speed² × speedGain, 1)`
 * with speed in min-side units per `1/rate` s; each point lives `life` frames (at `rate` per
 * second), rising over the first `rise` of its life. With `every` 0 it records at most one
 * point a frame; with `every` > 0 it records on that clock, placing each point along the
 * frame's move, so the ring holds the same stretch of time at any frame rate (ADR-0041). CPU
 * values: `idleFor` (s) drives `scatter`'s sleep, `lifetime` is `life` in seconds. Fine
 * pointers only, not under reduced motion (FR-034).
 *
 * @example
 * ```ts
 * signals: { pointer: pointerTrail({ size: 24, life: 100 }) }
 * ```
 */
export const pointerTrail = /* @__PURE__ */ defineStdSignal({
  name: 'std/pointerTrail',
  params: {
    /** Number of trail points kept in the ring buffer. */
    size: /* @__PURE__ */ p.int(24, { min: 1, max: 64, structural: true }),
    /** Lifetime of each trail point, in frames at `rate`. */
    life: /* @__PURE__ */ p.float(100, { min: 1 }),
    /** Fraction of a point's life spent rising to full strength. */
    rise: /* @__PURE__ */ p.float(0.3, { min: 0.01, max: 0.99 }),
    /** Multiplier on squared pointer speed that gives a point's strength. */
    speedGain: /* @__PURE__ */ p.float(1e4, { min: 0 }),
    /** Frames per second that `life` and pointer speed are measured in. */
    rate: /* @__PURE__ */ p.float(60, { min: 1 }),
    /** Seconds between recorded points; 0 records once a frame the pointer moves. */
    every: /* @__PURE__ */ p.float(0, { min: 0, unit: 's' }),
  },
  uniforms: (v) => ({ points: { type: 'vec4', array: v.size } }),
  cpu: { idleFor: NEVER, lifetime: 0 },
  hooks: {
    enabled: finePointer,
    attach: (ctx: SignalContext<{ size: number }>): Trail => ({
      t: track(ctx.canvas),
      ring: unwritten(ctx.values.size),
      head: 0,
      num: Float64Array.of(0, 0, NEVER, 0),
      hasLast: false,
    }),
    // Straight-line code on purpose: a path that steady pointer motion never takes (the fade's
    // falling half, a frame with no move) deopts the optimised function the first time it
    // runs, and unoptimised code boxes every double for ~100 frames (ADR-0027, Q-016).
    update: (s: Trail, ctx, u, cpu) => {
      const v = ctx.values;
      const ring = s.ring;
      const n = ring.length / 4;
      const num = s.num;
      const frames = ctx.dt * v.rate;
      const life = v.life;
      const rise = v.rise;
      const fall = 1 - rise;
      for (let i = 0; i < n; i++) ring[i * 4 + 2] = (ring[i * 4 + 2] as number) + frames;
      const moved = s.t.moved && ctx.dt > 0;
      s.t.moved = false;
      const side = Math.max(ctx.view.minSide, 1);
      const x0 = num[0] as number;
      const y0 = num[1] as number;
      const speed = s.hasLast
        ? Math.hypot(s.t.x - x0, s.t.y - y0) / side / Math.max(frames, 1e-6)
        : 0;
      const strength = Math.min(speed * speed * v.speedGain, 1);
      // Seconds before the frame's end of each point to record: one at 0 with no clock, else
      // every tick of the clock that fell in this frame (at most the ring's size).
      const every = v.every;
      const clock = every > 0;
      let due = clock ? (num[3] as number) - ctx.dt : 0;
      for (let k = 0; k < n && due <= 0 && (moved || clock); k++) {
        // The first point ever is recorded at the frame's end; there is no move to place it on.
        const before = s.hasLast ? Math.max(-due, 0) : 0;
        const f = 1 - Math.min(before / Math.max(ctx.dt, 1e-6), 1);
        if (moved) {
          const i = s.head;
          const g = s.hasLast ? f : 1;
          ring[i * 4] = g >= 1 ? s.t.x : x0 + (s.t.x - x0) * g;
          ring[i * 4 + 1] = g >= 1 ? s.t.y : y0 + (s.t.y - y0) * g;
          ring[i * 4 + 2] = before * v.rate;
          ring[i * 4 + 3] = strength;
          s.head = (i + 1) % n;
        }
        due = clock && s.hasLast ? due + every : clock ? every : 1;
      }
      // A clock that fell more than a ring behind (a stalled tab) restarts from now.
      num[3] = clock ? Math.max(due, 0) : 0;
      if (moved) {
        num[0] = s.t.x;
        num[1] = s.t.y;
        s.hasLast = true;
      }
      num[2] = moved ? 0 : (num[2] as number) + ctx.dt;
      const out = u.points as Float32Array;
      for (let i = 0; i < n; i++) {
        const age = (ring[i * 4 + 2] as number) / life;
        // Rises over [0, rise], falls over [rise, 1], 0 from 1 on: one expression, no branch.
        const env = Math.sin(Math.max(Math.min(age / rise, (1 - age) / fall), 0) * (Math.PI / 2));
        out[i * 4] = ring[i * 4] as number;
        out[i * 4 + 1] = ring[i * 4 + 1] as number;
        out[i * 4 + 2] = (ring[i * 4 + 3] as number) * env;
        out[i * 4 + 3] = (ring[i * 4 + 2] as number) / v.rate;
      }
      cpu.idleFor = num[2] as number;
      cpu.lifetime = life / v.rate;
    },
    detach: (s: Trail) => s.t.off(),
  },
});

interface ScrollState {
  dirty: boolean;
  first: boolean;
  readonly off: () => void;
}

/**
 * Scroll progress as the canvas crosses the viewport (FR-033): `progress` 0 (canvas below the
 * fold) → 1 (scrolled past the top) and `velocity` in progress per second.
 *
 * @example
 * ```ts
 * signals: { scroll: scroll() }
 * ```
 */
export const scroll = /* @__PURE__ */ defineStdSignal({
  name: 'std/scroll',
  uniforms: () => ({ progress: 'float', velocity: 'float' }),
  cpu: { progress: 0 },
  hooks: {
    attach: (): ScrollState => {
      const s: ScrollState = {
        dirty: true,
        first: true,
        off: () => {
          removeEventListener('scroll', mark);
          removeEventListener('resize', mark);
        },
      };
      const mark = () => {
        s.dirty = true;
      };
      addEventListener('scroll', mark, { passive: true });
      addEventListener('resize', mark, { passive: true });
      return s;
    },
    update: (s: ScrollState, ctx: Ctx, u, cpu) => {
      const progress = u.progress as Float32Array;
      const velocity = u.velocity as Float32Array;
      if (!s.dirty) {
        velocity[0] = 0;
        return;
      }
      s.dirty = false;
      const r = ctx.canvas.getBoundingClientRect();
      const h = innerHeight;
      const next = Math.min(Math.max((h - r.top) / (h + r.height), 0), 1);
      velocity[0] = !s.first && ctx.dt > 0 ? (next - (progress[0] as number)) / ctx.dt : 0;
      s.first = false;
      progress[0] = next;
      cpu.progress = next;
    },
    detach: (s: ScrollState) => s.off(),
  },
});

interface Drops {
  readonly t: Tracker;
  /** Per slot: x, y, age (s), strength; the uniform is a copy. */
  readonly ring: Float32Array;
  head: number;
  wasDown: boolean;
  /** Seconds since the last drop. A typed array so the frame loop boxes no doubles. */
  readonly since: Float64Array;
}

/**
 * Recent pointer drops for ripples: `points[size]` = (x, y in CSS px from the centre, age in
 * seconds, strength). A press drops one of strength 1; a move drops one of `moveStrength`
 * at most every `interval` seconds (0 turns move drops off). Unlike the other pointer
 * signals it stays on for touch, where taps are deliberate and the listeners passive
 * (ADR-0032); off under reduced motion (FR-034).
 *
 * @example
 * ```ts
 * signals: { drops: drops({ size: 8 }) }
 * ```
 */
export const drops = /* @__PURE__ */ defineStdSignal({
  name: 'std/drops',
  params: {
    /** Number of recent drops kept. */
    size: /* @__PURE__ */ p.int(8, { min: 1, max: 32, structural: true }),
    /** Shortest time between drops from pointer moves; 0 turns move drops off. */
    interval: /* @__PURE__ */ p.float(0.25, { min: 0, unit: 's' }),
    /** Strength of a drop made by moving the pointer; a press gives 1. */
    moveStrength: /* @__PURE__ */ p.float(0.35, { min: 0, max: 1 }),
  },
  uniforms: (v) => ({ points: { type: 'vec4', array: v.size } }),
  hooks: {
    enabled: (env: { reducedMotion: boolean }) => !env.reducedMotion,
    attach: (ctx: SignalContext<{ size: number }>): Drops => ({
      t: track(ctx.canvas),
      ring: new Float32Array(ctx.values.size * 4),
      head: 0,
      wasDown: false,
      since: Float64Array.of(NEVER),
    }),
    update: (s: Drops, ctx, u) => {
      const v = ctx.values;
      const ring = s.ring;
      const n = ring.length / 4;
      const t = s.t;
      for (let i = 0; i < n; i++) ring[i * 4 + 2] = (ring[i * 4 + 2] as number) + ctx.dt;
      s.since[0] = (s.since[0] as number) + ctx.dt;
      const press = t.down && !s.wasDown;
      const move = t.moved && t.inside && v.interval > 0 && (s.since[0] as number) >= v.interval;
      if (press || move) {
        const i = s.head;
        ring[i * 4] = t.x;
        ring[i * 4 + 1] = t.y;
        ring[i * 4 + 2] = 0;
        ring[i * 4 + 3] = press ? 1 : v.moveStrength;
        s.head = (i + 1) % n;
        s.since[0] = 0;
      }
      t.moved = false;
      s.wasDown = t.down;
      (u.points as Float32Array).set(ring);
    },
    detach: (s: Drops) => s.t.off(),
  },
});
