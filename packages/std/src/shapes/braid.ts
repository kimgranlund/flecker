import { p } from '@flecker/core';
import { rotateX } from '../helpers.js';
import { defineStdShape } from '../std.js';

/**
 * A (p, q) torus knot with a round tube, spinning along the knot and tumbling.
 *
 * @example
 * ```ts
 * shape(braid({ knotP: 2, knotQ: 5, tube: 0.43 }))
 * ```
 */
export const braid = /* @__PURE__ */ defineStdShape({
  name: 'std/braid',
  params: {
    /** Times the knot winds around the ring's central axis. */
    knotP: /* @__PURE__ */ p.int(2, { min: 1, max: 9 }),
    /** Times the knot loops through the ring's hole. */
    knotQ: /* @__PURE__ */ p.int(5, { min: 1, max: 15 }),
    /** Tube thickness against the ring; the whole knot is refitted to `r`. */
    tube: /* @__PURE__ */ p.float(0.43, { min: 0, max: 1 }),
    /** Ring radius against the tube; the whole knot is refitted to `r`. */
    majorR: /* @__PURE__ */ p.float(0.95, { min: 0, max: 2 }),
    /** Speed particles travel along the knot, in radians per second. */
    spin: /* @__PURE__ */ p.float(0.4, { unit: 'rad' }),
    /** Rotation speed about the x axis, in radians per second. */
    tumble: /* @__PURE__ */ p.float(0.5, { unit: 'rad' }),
  },
  requires: [rotateX],
  glsl: /* glsl */ `
vec3 $fn(float r, float t, vec2 uv) {
  float a = uv.x + t * $p.spin;
  float kp = float($p.knotP) * a;
  float kq = float($p.knotQ) * a;
  // Fit the furthest point (ring + wobble + tube) to r.
  float k = r / ($p.majorR * 0.5 * (1.0 + 0.5) + $p.tube * 0.5);
  float R = k * $p.majorR * 0.5;
  float m = R * 0.5;
  float ring = R + m * cos(kq);
  vec3 radial = vec3(cos(kp), sin(kp), 0.0);
  vec3 c = vec3(ring * radial.xy, m * sin(kq));
  vec3 off = (cos(uv.y) * radial + sin(uv.y) * vec3(0.0, 0.0, 1.0)) * k * $p.tube * 0.5;
  return $helper(rotateX)(c + off, t * $p.tumble);
}`,
});
