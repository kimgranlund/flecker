import { p, type SignalRef } from '@flecker/core';
import { hash, pi } from '../helpers.js';
import { defineStdOperator, withDefinition } from '../std.js';

/**
 * A flat lattice of `cols` × `rows` points, `width` × `depth` across, centred on the origin
 * in the x–y plane (z = 0), by particle index: give the set `cols × rows` particles. An
 * operator, not a shape, because shapes see `uv` but not the index. Ignores the incoming
 * position.
 *
 * @example
 * ```ts
 * sheet: particles({ count: 200 * 120, position: pipe(grid({ cols: 200, rows: 120 })) })
 * ```
 */
export const grid = /* @__PURE__ */ defineStdOperator({
  name: 'std/grid',
  params: {
    /** Points per row of the lattice. */
    cols: /* @__PURE__ */ p.int(200, { min: 1 }),
    /** Rows of the lattice. */
    rows: /* @__PURE__ */ p.int(120, { min: 1 }),
    /** Width of the lattice along x. */
    width: /* @__PURE__ */ p.float(2, { min: 0 }),
    /** Height of the lattice along y. */
    depth: /* @__PURE__ */ p.float(1.2, { min: 0 }),
  },
  glsl: /* glsl */ `
vec3 $fn(vec3 p, Attribs a, inout Extra x) {
  float c = float($p.cols);
  float r = float($p.rows);
  float row = floor($a.index / c);
  float col = $a.index - row * c;
  vec2 f = vec2(col / max(c - 1.0, 1.0), row / max(r - 1.0, 1.0)) - 0.5;
  return vec3(f.x * $p.width, f.y * $p.depth, 0.0);
}`,
});

/**
 * Roll a plane with `count` directional Gerstner waves (FR-103's stateless motion). Wave `k`
 * has `falloff^k` of the first one's `amplitude` and `wavelength`, a direction within
 * `spread` radians of `direction` (fixed per `k` by `std/hash`), and the deep-water speed
 * for its length (`speed` for the first). `choppy` pulls points towards the crests. Lifts
 * along z, in the units of the incoming position; place it before `rotate` and `scale`.
 * Writes the crest height (0 to 1) to `x.highlight`.
 *
 * @example
 * ```ts
 * pipe(grid(), waves({ amplitude: 0.04 }), rotate({ x: -1.1 }), scale(0.5, { of: 'minSide' }))
 * ```
 */
export const waves = /* @__PURE__ */ defineStdOperator({
  name: 'std/waves',
  params: {
    /** Number of waves summed. */
    count: /* @__PURE__ */ p.int(4, { min: 0, max: 8 }),
    /** Height of the first wave; each later wave scales it by `falloff`. */
    amplitude: /* @__PURE__ */ p.float(0.035, { min: 0 }),
    /** Length of the first wave; each later wave scales it by `falloff`. */
    wavelength: /* @__PURE__ */ p.float(0.6, { min: 0.001 }),
    /** Factor applied to amplitude and wavelength from one wave to the next. */
    falloff: /* @__PURE__ */ p.float(0.62, { min: 0, max: 1 }),
    /** Speed of the first wave; shorter waves move slower, as in deep water. */
    speed: /* @__PURE__ */ p.float(0.25, { min: 0 }),
    /** Mean heading of the waves in the x–y plane. */
    direction: /* @__PURE__ */ p.float(1.2, { unit: 'rad' }),
    /** How far each wave's heading may turn from `direction`. */
    spread: /* @__PURE__ */ p.float(1.1, { min: 0, unit: 'rad' }),
    /** How strongly points are pulled towards the crests, sharpening them. */
    choppy: /* @__PURE__ */ p.float(0.6, { min: 0, max: 1 }),
  },
  requires: [hash, pi],
  glsl: /* glsl */ `
vec3 $fn(vec3 p, Attribs a, inout Extra x) {
  vec3 o = p;
  float amp = $p.amplitude;
  float len = $p.wavelength;
  float total = 0.0;
  for (int k = 0; k < $p.count; k++) {
    float fk = float(k);
    float ang = $p.direction + $p.spread * ($helper(hash)(vec3(fk, 1.0, 2.0)) - 0.5) * 2.0;
    vec2 d = vec2(cos(ang), sin(ang));
    float w = 2.0 * $helper(pi)() / len;
    float c = $p.speed * sqrt(len / $p.wavelength);
    float ph = w * (dot(d, p.xy) - c * $time) + 2.0 * $helper(pi)() * $helper(hash)(vec3(fk, 2.0, 1.0));
    o.xy -= d * ($p.choppy * amp * cos(ph));
    o.z += amp * sin(ph);
    total += amp;
    amp *= $p.falloff;
    len *= $p.falloff;
  }
  x.highlight = max(x.highlight, total > 0.0 ? 0.5 + 0.5 * (o.z - p.z) / total : 0.0);
  return o;
}`,
});

const rippleDef = /* @__PURE__ */ defineStdOperator({
  name: 'std/ripple',
  stage: 'clip',
  params: {
    /** Largest screen-y lift of the rings. */
    amplitude: /* @__PURE__ */ p.float(14, { unit: 'px' }),
    /** Distance between rings, as a fraction of the canvas's shorter side. */
    wavelength: /* @__PURE__ */ p.float(0.06, { min: 0.001 }),
    /** How fast the rings spread, in fractions of the shorter side per second. */
    speed: /* @__PURE__ */ p.float(0.22, { min: 0 }),
    /** Number of wavelengths behind the front over which the rings decay. */
    rings: /* @__PURE__ */ p.float(2.5, { min: 0.1 }),
    /** Seconds over which each drop's rings fade out. */
    life: /* @__PURE__ */ p.float(3, { min: 0.01, unit: 's' }),
    /** Squash of the rings in y, the cosine of the sheet's tilt. */
    squash: /* @__PURE__ */ p.float(0.45, { min: 0.01, max: 1 }),
  },
  children: { drops: { kind: 'signal', type: 'std/drops' } },
  requires: [pi],
  glsl: /* glsl */ `
vec3 $fn(vec3 s, Attribs a, inout Extra x) {
  float side = $view.z;
  float lambda = $p.wavelength * side;
  float lift = 0.0;
  for (int i = 0; i < $s.drops.points.length(); i++) {
    vec4 q = $s.drops.points[i];
    vec2 d = s.xy - q.xy;
    float dist = length(vec2(d.x, d.y / $p.squash));
    float front = q.z * $p.speed * side;
    float behind = (front - dist) / lambda;
    float env = step(0.0, behind) * exp(-behind / $p.rings) * max(1.0 - q.z / $p.life, 0.0);
    float wave = sin(2.0 * $helper(pi)() * behind);
    float fade = side / (side + dist);
    lift += q.w * env * fade * wave;
  }
  x.highlight = max(x.highlight, clamp(abs(lift), 0.0, 1.0));
  return s + vec3(0.0, lift * $p.amplitude, 0.0);
}`,
});

/**
 * Rings that spread from each `std/drops` point (FR-033's pointer, stateless): a train of
 * `rings` waves of `wavelength` × minSide moving out at `speed` × minSide per second, fading
 * over `life` seconds and with distance. Rings are ellipses squashed by `squash` in y (the
 * cosine of the sheet's tilt), so on a tilted plane they lie flat on it; the lift moves
 * screen y by up to `amplitude` px. Raises `x.highlight` on the rings. A screen-stage
 * operator.
 *
 * @example
 * ```ts
 * pipe(grid(), rotate({ x: -1.1 }), scale(0.5, { of: 'minSide' }), ripple(signal('drops')))
 * ```
 */
export const ripple = /* @__PURE__ */ withDefinition(
  rippleDef,
  (
    drops: SignalRef,
    opts: {
      readonly amplitude?: number;
      readonly wavelength?: number;
      readonly speed?: number;
      readonly rings?: number;
      readonly life?: number;
      readonly squash?: number;
    } = {},
  ) => rippleDef({ ...opts, drops }),
);
