import { p } from '@flecker/core';
import { pi, rotateX } from '../helpers.js';
import { defineStdShape } from '../std.js';

/**
 * A saddle surface (height ∝ x² − y²) over an annulus, with a warp and a radial curl
 * (the reference's "Reissner" shape). `hole` keeps particles off the centre.
 *
 * @example
 * ```ts
 * shape(saddle({ saddle: 1.15, curl: 1.15 }))
 * ```
 */
export const saddle = /* @__PURE__ */ defineStdShape({
  name: 'std/saddle',
  params: {
    /** Height of the saddle's two rises and two dips. */
    saddle: /* @__PURE__ */ p.float(1.15),
    /** Disc radius against the height; larger gives a steeper saddle. */
    spread: /* @__PURE__ */ p.float(0.8, { min: 0, max: 2 }),
    /** Inner radius of the annulus, as a fraction of the outer radius. */
    hole: /* @__PURE__ */ p.float(0.45, { min: 0, max: 1 }),
    /** Height of a second saddle, turned 45 degrees, that ripples over time. */
    warp: /* @__PURE__ */ p.float(0.35),
    /** How far the rim is turned against the inner edge, in radians. */
    curl: /* @__PURE__ */ p.float(1.15, { unit: 'rad' }),
    /** Rotation speed about the surface's own axis, in radians per second. */
    spin: /* @__PURE__ */ p.float(0.3, { unit: 'rad' }),
    /** Rotation speed about the x axis, in radians per second. */
    tumble: /* @__PURE__ */ p.float(0.45, { unit: 'rad' }),
  },
  requires: [pi, rotateX],
  glsl: /* glsl */ `
vec3 $fn(float r, float t, vec2 uv) {
  float k = sqrt(uv.y / ($helper(pi)() * 2.0));
  float n = $p.spread * mix($p.hole, 1.0, k);
  float ang = uv.x + t * $p.spin + $p.curl * k;
  float lift = (abs($p.saddle) + abs($p.warp)) * 0.5;
  float z = n * n * ($p.saddle * cos(ang * 2.0) + $p.warp * sin(ang * 2.0 + t)) * 0.5;
  // Fit the rim at its highest lift to r.
  float bound = $p.spread * length(vec2(1.0, $p.spread * lift));
  vec3 q = vec3(n * cos(ang), n * sin(ang), z) * (r / bound);
  return $helper(rotateX)(q, t * $p.tumble);
}`,
});
