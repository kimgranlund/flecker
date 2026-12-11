import { p } from '@flecker/core';
import { defineStdOperator } from '../std.js';

/**
 * A light that stays where it is while the set turns (FR-047, ADR-0044): shades each
 * particle by its surface normal `x.normal` against `direction`, the way the light comes
 * from (x right, y up, z towards the viewer), and writes the shade, `ambient` in shadow to 1
 * facing the light, to `x.life`, for `std/ramp` with `by: 'life'`. `wrap` lets the light
 * reach round the edge (0 is a hard terminator, 1 lights all but the far side). Put it
 * after the operators that turn the set (`rotate`), so the normal is turned first; a
 * particle with no normal (zero) gets `ambient`, and one still landing on a mesh is lit in
 * proportion to how far it has come. Leaves the position as it is.
 *
 * @example
 * ```ts
 * pipe(shape(sphere()), mesh(), rotate({ spin: 0.2 }), light({ direction: [-0.4, 0.6, 0.7] }))
 * ```
 */
export const light = /* @__PURE__ */ defineStdOperator({
  name: 'std/light',
  params: {
    /** The way the light comes from (x right, y up, z towards the viewer); any length. */
    direction: /* @__PURE__ */ p.vec3([-0.4, 0.6, 0.7]),
    /** The shade in shadow, and of particles with no normal. */
    ambient: /* @__PURE__ */ p.float(0.15, { min: 0, max: 1 }),
    /** How far the light reaches round the edge: 0 a hard edge, 1 all but the far side. */
    wrap: /* @__PURE__ */ p.float(0.3, { min: 0, max: 1 }),
  },
  glsl: /* glsl */ `
vec3 $fn(vec3 p, Attribs a, inout Extra x) {
  float d = dot(x.normal, normalize($p.direction));
  float lit = clamp((d + $p.wrap * length(x.normal)) / (1.0 + $p.wrap), 0.0, 1.0);
  x.life = $p.ambient + (1.0 - $p.ambient) * lit;
  return p;
}`,
});
