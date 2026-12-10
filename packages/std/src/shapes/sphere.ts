import { p } from '@flecker/core';
import { defineStdShape } from '../std.js';

/**
 * A sphere of radius `r`, with optional spin about the vertical axis.
 *
 * @example
 * ```ts
 * pipe(shape(sphere({ spin: 0.2 })), scale(0.4, { of: 'minSide' }))
 * ```
 */
export const sphere = /* @__PURE__ */ defineStdShape({
  name: 'std/sphere',
  params: {
    /** Rotation speed about the vertical axis, in radians per second. */
    spin: /* @__PURE__ */ p.float(0, { unit: 'rad' }),
  },
  glsl: /* glsl */ `
    vec3 $fn(float r, float t, vec2 uv) {
      float lon = uv.x + t * $p.spin;
      float lat = uv.y * 0.5;
      return r * vec3(sin(lat) * cos(lon), cos(lat), sin(lat) * sin(lon));
    }`,
});
