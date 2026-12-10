import { defineStdMorph } from './std.js';

/**
 * Blend direction and distance separately (normalise, mix, renormalise, scale by the mixed
 * length), so a morph never collapses through the centre. The default morph.
 *
 * @example
 * ```ts
 * sequence([shell(), braid()], { morph: polarLerp() })
 * ```
 */
export const polarLerp = /* @__PURE__ */ defineStdMorph({
  name: 'std/polarLerp',
  glsl: /* glsl */ `
vec3 $fn(vec3 a, vec3 b, float k) {
  float la = length(a);
  float lb = length(b);
  vec3 da = la > 0.0 ? a / la : vec3(0.0);
  vec3 db = lb > 0.0 ? b / lb : vec3(0.0);
  vec3 d = mix(da, db, k);
  float ld = length(d);
  d = ld > 0.0 ? d / ld : da;
  return d * mix(la, lb, k);
}`,
});

/**
 * Straight-line blend between positions.
 *
 * @example
 * ```ts
 * sequence([shell(), braid()], { morph: linear() })
 * ```
 */
export const linear = /* @__PURE__ */ defineStdMorph({
  name: 'std/linear',
  glsl: 'vec3 $fn(vec3 a, vec3 b, float k) { return mix(a, b, k); }',
});
