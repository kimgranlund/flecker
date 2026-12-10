import { p } from '@flecker/core';
import { defineStdLayer } from './std.js';

/**
 * An opaque radial gradient from `inner` at the canvas centre to `outer` at `radius` ×
 * maxSide, shaped by `falloff`. Put it first in a `screen` pass under additive looks:
 * light added onto a transparent canvas has alpha 0, and the page composites it away
 * ([color-and-blending](../../../docs/03-specs/color-and-blending.md)).
 *
 * @example
 * ```ts
 * passes: [screen(backdrop({ inner: '#1A1430', outer: '#05050A' })), draw('stars', ramp())]
 * ```
 */
export const backdrop = /* @__PURE__ */ defineStdLayer({
  name: 'std/backdrop',
  params: {
    /** Colour at the canvas centre, as sRGB hex. */
    inner: /* @__PURE__ */ p.color('#1A1430'),
    /** Colour at `radius` and beyond, as sRGB hex. */
    outer: /* @__PURE__ */ p.color('#05050A'),
    /** Distance where the gradient reaches `outer`, relative to maxSide. */
    radius: /* @__PURE__ */ p.float(0.7, { min: 0.01 }),
    /** Exponent on the gradient; higher values keep `inner` further out. */
    falloff: /* @__PURE__ */ p.float(1.5, { min: 0.1 }),
  },
  glsl: /* glsl */ `
vec4 $fn(vec2 p) {
  float d = clamp(length(p) / ($p.radius * max($view.x, $view.y)), 0.0, 1.0);
  return vec4(mix($p.inner, $p.outer, pow(d, $p.falloff)), 1.0);
}`,
});
