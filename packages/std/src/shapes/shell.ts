import { p } from '@flecker/core';
import { pi, rotateX } from '../helpers.js';
import { defineStdShape } from '../std.js';

/**
 * A coiled shell: a ring swept along a twisting spine whose radius swells with `coils` and
 * pinches at its waist, folded and tumbling over time. Unit-sized when `r` is 1.
 *
 * @example
 * ```ts
 * sequence([shell({ coils: 0.95, pinch: 0.25 }), braid()])
 * ```
 */
export const shell = /* @__PURE__ */ defineStdShape({
  name: 'std/shell',
  params: {
    /** How many times the radius swells along the spine; the swells drift over time. */
    coils: /* @__PURE__ */ p.float(0.95, { min: 0, max: 4 }),
    /** How deeply the radius shrinks between swells. */
    radMod: /* @__PURE__ */ p.float(0.6, { min: 0, max: 1 }),
    /** How far the ring turns per radian along the spine. */
    twist: /* @__PURE__ */ p.float(1),
    /** Length of the spine relative to the ring radius. */
    height: /* @__PURE__ */ p.float(1.05),
    /** Speed particles travel around the ring, in radians per second. */
    spin: /* @__PURE__ */ p.float(1.05, { unit: 'rad' }),
    /** Rotation speed about the x axis, in radians per second. */
    tumble: /* @__PURE__ */ p.float(0.3, { unit: 'rad' }),
    /** How much the ring narrows toward the middle of the spine. */
    pinch: /* @__PURE__ */ p.float(0.25, { min: 0, max: 1 }),
    /** Depth of a wave that folds the ring, strongest mid-spine. */
    fold: /* @__PURE__ */ p.float(0.9),
  },
  requires: [pi, rotateX],
  glsl: /* glsl */ `
vec3 $fn(float r, float t, vec2 uv) {
  float u = uv.x + t * $p.spin;
  float v = uv.y;
  float s = sin(v * 0.5);
  float swell = 1.0 - $p.radMod * (0.5 + 0.5 * sin(v * $p.coils + t));
  float rr = swell * (1.0 - $p.pinch * s * s);
  float tw = v * $p.twist + u;
  vec3 q = vec3(rr * cos(tw), $p.height * (v / $helper(pi)() - 1.0) * 0.5, rr * sin(tw));
  q.z += $p.fold * 0.5 * sin(u * 2.0 + v) * s;
  // Fit the furthest point to r: the rim at either end, plus part of the fold.
  float bound = length(vec2(1.0, $p.height * 0.5)) + $p.fold * 0.5 * 0.5;
  return $helper(rotateX)(q * (r / bound), t * $p.tumble);
}`,
});
