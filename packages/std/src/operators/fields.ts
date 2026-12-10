import { p, random2 } from '@flecker/core';
import { pi } from '../helpers.js';
import { defineStdOperator } from '../std.js';

/**
 * Spread particles over the canvas from a seeded `home` position, with an optional tide:
 * a sum of `tideHarmonics` sine waves moving across x. Ignores the incoming position; used
 * as an `intro` field.
 *
 * @example
 * ```ts
 * intro(screenField({ spread: 1.1, tideAmp: 24 }))
 * ```
 */
export const screenField = /* @__PURE__ */ defineStdOperator({
  name: 'std/screenField',
  params: {
    /** How far the home positions spread, as a multiple of the canvas size. */
    spread: /* @__PURE__ */ p.float(1, { min: 0 }),
    /** Height of the tide's vertical wave; 0 turns the tide off. */
    tideAmp: /* @__PURE__ */ p.float(0, { unit: 'px' }),
    /** Length across x of the tide's base wave. */
    tideWavelength: /* @__PURE__ */ p.float(480, { min: 1, unit: 'px' }),
    /** How fast the tide moves, in radians per second for the base wave. */
    tideSpeed: /* @__PURE__ */ p.float(0.6, { unit: 'rad' }),
    /** Number of sine harmonics summed into the tide, each smaller and faster. */
    tideHarmonics: /* @__PURE__ */ p.int(2, { min: 0, max: 6 }),
  },
  attributes: { home: /* @__PURE__ */ random2() },
  requires: [pi],
  glsl: /* glsl */ `
vec3 $fn(vec3 p, Attribs a, inout Extra x) {
  vec2 q = ($a.home - 0.5) * $view.xy * $p.spread;
  float w = $helper(pi)() * 2.0 * q.x / $p.tideWavelength;
  float tide = 0.0;
  for (int k = 1; k <= $p.tideHarmonics; k++) {
    float fk = float(k);
    tide += sin(w * fk + $time * $p.tideSpeed * fk) / fk;
  }
  return vec3(q.x, q.y + $p.tideAmp * tide, 0.0);
}`,
});

/**
 * Every particle at one point (CSS px). Ignores the incoming position; used as an `intro`
 * field or a placeholder.
 *
 * @example
 * ```ts
 * intro(point({ y: -300 }))
 * ```
 */
export const point = /* @__PURE__ */ defineStdOperator({
  name: 'std/point',
  params: {
    /** Horizontal position of the point from the canvas centre. */
    x: /* @__PURE__ */ p.float(0, { unit: 'px' }),
    /** Vertical position of the point from the canvas centre, y up. */
    y: /* @__PURE__ */ p.float(0, { unit: 'px' }),
  },
  glsl: 'vec3 $fn(vec3 p, Attribs a, inout Extra x) { return vec3($p.x, $p.y, 0.0); }',
});
