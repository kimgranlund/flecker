import { p } from '@flecker/core';
import { rotateX, rotateY, rotateZ } from '../helpers.js';
import { defineStdOperator } from '../std.js';

/**
 * Rotate positions about the x, then y, then z axis (radians), plus a steady `spin` about y
 * in rad/s. Turns `x.normal` the same way, so `std/light` after it stays fixed (ADR-0044).
 *
 * @example
 * ```ts
 * pipe(shape(sphere()), rotate({ x: 0.3, spin: 0.2 }), scale(200))
 * ```
 */
export const rotate = /* @__PURE__ */ defineStdOperator({
  name: 'std/rotate',
  params: {
    /** Rotation about the x axis, applied first. */
    x: /* @__PURE__ */ p.float(0, { unit: 'rad' }),
    /** Rotation about the y axis, applied after x. */
    y: /* @__PURE__ */ p.float(0, { unit: 'rad' }),
    /** Rotation about the z axis, applied last. */
    z: /* @__PURE__ */ p.float(0, { unit: 'rad' }),
    /** Steady rotation about y, in radians per second of scene time. */
    spin: /* @__PURE__ */ p.float(0, { unit: 'rad' }),
  },
  requires: [rotateX, rotateY, rotateZ],
  glsl: /* glsl */ `
vec3 $fn(vec3 p, Attribs a, inout Extra x) {
  float y = $p.y + $p.spin * $time;
  x.normal = $helper(rotateZ)($helper(rotateY)($helper(rotateX)(x.normal, $p.x), y), $p.z);
  return $helper(rotateZ)($helper(rotateY)($helper(rotateX)(p, $p.x), y), $p.z);
}`,
});

/**
 * Move positions by (x, y, z) CSS px (ADR-0005: origin at the canvas centre, y up).
 *
 * @example
 * ```ts
 * pipe(shape(sphere()), scale(120), translate({ x: -200 }))
 * ```
 */
export const translate = /* @__PURE__ */ defineStdOperator({
  name: 'std/translate',
  params: {
    /** Offset to the right. */
    x: /* @__PURE__ */ p.float(0, { unit: 'px' }),
    /** Offset upwards. */
    y: /* @__PURE__ */ p.float(0, { unit: 'px' }),
    /** Offset along the z axis. */
    z: /* @__PURE__ */ p.float(0, { unit: 'px' }),
  },
  glsl: 'vec3 $fn(vec3 p, Attribs a, inout Extra x) { return p + vec3($p.x, $p.y, $p.z); }',
});
