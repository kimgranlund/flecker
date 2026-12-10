import { p } from '@flecker/core';
import { rotateY } from '../helpers.js';
import { defineStdShape } from '../std.js';

/**
 * A Bernoulli figure-eight swept into a twisted tube; the two crossings pass over each
 * other by `cross`.
 *
 * @example
 * ```ts
 * shape(lemniscate({ lobeSize: 1.05, thickness: 0.35 }))
 * ```
 */
export const lemniscate = /* @__PURE__ */ defineStdShape({
  name: 'std/lemniscate',
  params: {
    /** Depth gap where the figure-eight crosses itself, relative to the lobe size. */
    cross: /* @__PURE__ */ p.float(0.8),
    /** Figure-eight size against the tube; the whole shape is refitted to `r`. */
    lobeSize: /* @__PURE__ */ p.float(1.05, { min: 0 }),
    /** Tube thickness against the lobes; the whole shape is refitted to `r`. */
    thickness: /* @__PURE__ */ p.float(0.35, { min: 0 }),
    /** How far the tube twists per radian along the curve. */
    twist: /* @__PURE__ */ p.float(0.8),
    /** Speed particles travel along the curve, in radians per second. */
    spin: /* @__PURE__ */ p.float(0.75, { unit: 'rad' }),
    /** Rotation speed about the y axis, in radians per second. */
    tumble: /* @__PURE__ */ p.float(0.65, { unit: 'rad' }),
  },
  requires: [rotateY],
  glsl: /* glsl */ `
vec3 $fn(float r, float t, vec2 uv) {
  float s = uv.x + t * $p.spin;
  float sn = sin(s);
  float cs = cos(s);
  float d = 1.0 + sn * sn;
  // Fit the lobe tips plus the tube to r.
  float k = r / ($p.lobeSize + $p.thickness * 0.5);
  float a = k * $p.lobeSize;
  vec2 c = a * vec2(cs, sn * cs) / d;
  vec2 dc = vec2(-sn * (d + 2.0 * cs * cs), cos(s * 2.0) * d - 2.0 * sn * sn * cs * cs);
  vec2 n = length(dc) > 0.0 ? normalize(vec2(-dc.y, dc.x)) : vec2(0.0, 1.0);
  float b = uv.y + s * $p.twist;
  vec3 spine = vec3(c, a * $p.cross * 0.5 * sn / d);
  vec3 off = (cos(b) * vec3(0.0, 0.0, 1.0) + sin(b) * vec3(n, 0.0)) * k * $p.thickness * 0.5;
  return $helper(rotateY)(spine + off, t * $p.tumble);
}`,
});
