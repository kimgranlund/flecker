import { p, random } from '@flecker/core';
import { oscillate, pi } from './helpers.js';
import { defineStdSimulation } from './std.js';

/**
 * Pointer scatter (FR-032): particles near the trail get an impulse along a per-particle
 * random direction, then drift back as the offset decays. State: `xy` = offset in CSS px,
 * `z` = highlight. The trail is a Gaussian of `radius` × minSide around each point;
 * `damping` and `highlightDecay` are per `1/rate` s, so the feel holds at any frame rate.
 * Sleeps after `sleepAfter` s without pointer movement (NFR-005). Read it with `displace`.
 *
 * @example
 * ```ts
 * signals: { pointer: pointerTrail() },
 * state: { scatter: simulate('main', scatter({ trail: signal('pointer'), impulsePx: 1.5 })) },
 * ```
 */
export const scatter = /* @__PURE__ */ defineStdSimulation({
  name: 'std/scatter',
  params: {
    /** Push a full touch gives per `1/rate` s, before jitter scaling. */
    impulsePx: /* @__PURE__ */ p.float(1.5, { min: 0, unit: 'px' }),
    /** Width of the Gaussian around each trail point, relative to minSide. */
    radius: /* @__PURE__ */ p.float(0.0625, { min: 0.001 }),
    /** Impulse factor every particle gets, before its random `jitter` adds more. */
    jitterBase: /* @__PURE__ */ p.float(0.5, { min: 0 }),
    /** Fraction of the offset kept per `1/rate` s. */
    damping: /* @__PURE__ */ p.float(0.96, { min: 0, max: 1 }),
    /** Fraction of the highlight kept per `1/rate` s. */
    highlightDecay: /* @__PURE__ */ p.float(0.95, { min: 0, max: 1 }),
    /** Frames per second that `damping`, `highlightDecay` and `impulsePx` are measured in. */
    rate: /* @__PURE__ */ p.float(60, { min: 1 }),
    /** Time without pointer movement before the simulation sleeps. */
    sleepAfter: /* @__PURE__ */ p.float(3, { min: 0, unit: 's' }),
  },
  children: { trail: { kind: 'signal', type: 'std/pointerTrail' } },
  attributes: { scatterAngle: /* @__PURE__ */ random() },
  requires: [pi],
  hooks: {
    sleepWhen: ({ values, signals }) =>
      (signals.trail?.idleFor ?? Number.POSITIVE_INFINITY) > values.sleepAfter,
  },
  glsl: /* glsl */ `
vec4 $fn(vec4 prev, Attribs a, vec2 s, float dt) {
  float r = $p.radius * $view.z;
  float touch = 0.0;
  for (int i = 0; i < $s.trail.points.length(); i++) {
    vec3 q = $s.trail.points[i].xyz;
    vec2 d = (s - q.xy) / r;
    touch += q.z * exp(-0.5 * dot(d, d));
  }
  touch = min(touch, 1.0);
  float k = dt * $p.rate;
  float ang = $a.scatterAngle * 2.0 * $helper(pi)();
  vec2 dir = vec2(cos(ang), sin(ang));
  vec2 off = prev.xy * pow($p.damping, k) + dir * touch * ($p.jitterBase + $a.jitter) * $p.impulsePx * k;
  float hl = max(touch, prev.z * pow($p.highlightDecay, k));
  return vec4(off, hl, 0.0);
}`,
});

interface SpringValues {
  frequency: number;
  dampingRatio: number;
  massSpread: number;
  maxSpeed: number;
  settlePx: number;
}

/**
 * Seconds a spring with these values takes to settle under `settlePx` from the farthest a
 * particle at `maxSpeed` can swing (`maxSpeed / ω` of the heaviest mass): its slowest
 * envelope's time to fall that far (FR-039).
 */
export function settleTime(v: SpringValues): number {
  const w = (2 * Math.PI * v.frequency) / 2 ** (v.massSpread / 4);
  const z = v.dampingRatio;
  const rate = z < 1 ? z * w : w * (z - Math.sqrt(z * z - 1));
  const reach = v.maxSpeed / w;
  return Math.log(Math.max(reach / v.settlePx, 1)) / Math.max(rate, 1e-9);
}

/**
 * Pointer springs (FR-036 – FR-039, ADR-0041): each particle is pulled home by a damped spring
 * and pushed by the pointer's recent path. State: `xy` = offset in CSS px, `zw` = velocity in
 * px/s. The spring is stepped exactly, so it moves the same at any frame rate and survives a
 * stall; the pointer's force is integrated along the trail's segments and held over sub-steps
 * of at most `1 / subRate` s. Seeded masses (`massSpread`) make heavy particles move less and
 * later. Sleeps once the pointer has been idle for the trail's life plus the settle time. Read
 * it with `displace`, with `speedHighlight` set for a glow while particles move.
 *
 * @example
 * ```ts
 * signals: { pointer: pointerTrail({ every: 1 / 60, life: 24 }) },
 * state: { spring: simulate('main', spring({ trail: signal('pointer') })) },
 * ```
 */
export const spring = /* @__PURE__ */ defineStdSimulation({
  name: 'std/spring',
  params: {
    /** How fast the spring answers, in Hz, for a particle of mass 1. */
    frequency: /* @__PURE__ */ p.float(3, { min: 0.01 }),
    /** 1 returns without overshoot; below 1 overshoots and wobbles; above 1 creeps. */
    dampingRatio: /* @__PURE__ */ p.float(0.5, { min: 0 }),
    /** Acceleration away from the pointer's path, per unit of trail strength. */
    push: /* @__PURE__ */ p.float(2e4, { min: 0 }),
    /** Width of the path's reach, relative to minSide. */
    falloff: /* @__PURE__ */ p.float(0.06, { min: 0.001 }),
    /** Acceleration along the pointer's motion: the wake. */
    drag: /* @__PURE__ */ p.float(1e4, { min: 0 }),
    /** Acceleration away from the path on each side, across the pointer's motion: eddies. */
    swirl: /* @__PURE__ */ p.float(6e3, { min: 0 }),
    /** Spread of seeded masses: 0 gives every particle mass 1; s gives 2^−s to 2^s. */
    massSpread: /* @__PURE__ */ p.float(0.5, { min: 0 }),
    /** Cap on a particle's speed. */
    maxSpeed: /* @__PURE__ */ p.float(4000, { min: 0 }),
    /** Trail points recorded further apart than this are not joined into a segment. */
    maxGap: /* @__PURE__ */ p.float(0.1, { min: 0, unit: 's' }),
    /** Sub-steps per second the pointer's force is held over (each at most `1 / subRate` s). */
    subRate: /* @__PURE__ */ p.float(120, { min: 1 }),
    /** Most sub-steps in a frame. */
    subSteps: /* @__PURE__ */ p.int(4, { min: 1, max: 8 }),
    /** Longest frame a step integrates; a stalled tab resumes from here. */
    dtMax: /* @__PURE__ */ p.float(0.1, { min: 0, unit: 's' }),
    /** Offset under which a particle counts as settled, for sleeping. */
    settlePx: /* @__PURE__ */ p.float(0.5, { min: 0.001, unit: 'px' }),
    /** Distance of the damping ratio from 1 inside which the critically damped step is used. */
    criticalBand: /* @__PURE__ */ p.float(1e-3, { min: 0 }),
  },
  children: { trail: { kind: 'signal', type: 'std/pointerTrail' } },
  attributes: { springMass: /* @__PURE__ */ random() },
  requires: [pi, oscillate],
  hooks: {
    sleepWhen: ({ values, signals }) =>
      (signals.trail?.idleFor ?? Number.POSITIVE_INFINITY) >
      (signals.trail?.lifetime ?? 0) + settleTime(values as unknown as SpringValues),
  },
  glsl: /* glsl */ `
vec4 $fn(vec4 prev, Attribs a, vec2 s, float dt) {
  float t = clamp(dt, 0.0, $p.dtMax);
  int n = int(clamp(ceil(t * $p.subRate), 1.0, float($p.subSteps)));
  float h = t / float(n);
  float mass = exp2($p.massSpread * (2.0 * $a.springMass - 1.0));
  // ω falls with the fourth root of mass: a held push moves heavy particles less.
  float w = 2.0 * $helper(pi)() * $p.frequency / sqrt(sqrt(mass));
  float r = $p.falloff * $view.z;
  int m = $s.trail.points.length();
  vec2 x = prev.xy;
  vec2 v = prev.zw;
  for (int i = 0; i < n; i++) {
    vec2 q = s + x;
    vec2 acc = vec2(0.0);
    // Each segment runs from a point back to the one recorded before it (the previous slot).
    for (int k = 0; k < m; k++) {
      vec4 p1 = $s.trail.points[k];
      vec4 p0 = $s.trail.points[(k + m - 1) % m];
      float gap = p0.w - p1.w;
      float st = (p0.z + p1.z) / 2.0;
      vec2 sg = p1.xy - p0.xy;
      float len = length(sg);
      if (gap <= 0.0 || gap > $p.maxGap || st <= 0.0 || len <= 0.0) continue;
      vec2 hd = sg / len;
      vec2 rel = q - p0.xy;
      float along = dot(rel, hd);
      float across = hd.x * rel.y - hd.y * rel.x;
      float aa = sqrt(across * across + r * r);
      float wgt = st * (r / aa) * (atan((len - along) / aa) + atan(along / aa));
      vec2 dd = q - (p0.xy + clamp(along, 0.0, len) * hd);
      vec2 away = dd / max(length(dd), 1.0);
      acc += wgt * ($p.push * away + $p.drag * hd + $p.swirl * sign(across) * vec2(-hd.y, hd.x));
    }
    vec2 eq = acc / mass / (w * w);
    vec2 ox = $helper(oscillate)(x.x, v.x, eq.x, w, $p.dampingRatio, h, $p.criticalBand);
    vec2 oy = $helper(oscillate)(x.y, v.y, eq.y, w, $p.dampingRatio, h, $p.criticalBand);
    x = vec2(ox.x, oy.x);
    v = vec2(ox.y, oy.y);
    float sp = length(v);
    if (sp > $p.maxSpeed) v *= $p.maxSpeed / sp;
  }
  return vec4(x, v);
}`,
});
