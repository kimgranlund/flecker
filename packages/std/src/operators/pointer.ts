import { p, type SignalRef, type StateRef } from '@flecker/core';
import { defineStdOperator, withDefinition } from '../std.js';

const displaceDef = /* @__PURE__ */ defineStdOperator({
  name: 'std/displace',
  stage: 'clip',
  params: {
    /** Multiplier on the simulation's `xy` offset. */
    amount: /* @__PURE__ */ p.float(1),
    /**
     * 0 takes the highlight from the state's `z` (`scatter`); above 0, from the speed in
     * `zw` (`spring`), full at this many px/s.
     */
    speedHighlight: /* @__PURE__ */ p.float(0, { min: 0 }),
  },
  children: { by: { kind: 'state' } },
  glsl: /* glsl */ `
vec3 $fn(vec3 s, Attribs a, inout Extra x) {
  vec4 st = $st.by;
  float hl = $p.speedHighlight > 0.0 ? min(length(st.zw) / $p.speedHighlight, 1.0) : st.z;
  x.highlight = max(x.highlight, hl);
  return s + vec3(st.xy * $p.amount, 0.0);
}`,
});

/**
 * Offset screen positions by a simulation's state `xy` (CSS px) and raise `x.highlight` to
 * its `z` (FR-032), or with `speedHighlight` to its speed in `zw` (FR-039). A screen-stage
 * operator: it runs after the world pipe.
 *
 * @example
 * ```ts
 * pipe(sequence([shell(), braid()]), scale(0.48, { of: 'minSide' }), displace(state('scatter')))
 * ```
 */
export const displace = /* @__PURE__ */ withDefinition(
  displaceDef,
  (by: StateRef, opts: { readonly amount?: number; readonly speedHighlight?: number } = {}) =>
    displaceDef({ ...opts, by }),
);

const repelDef = /* @__PURE__ */ defineStdOperator({
  name: 'std/repel',
  stage: 'clip',
  params: {
    /** Largest push from one trail point, scaled by that point's strength. */
    impulsePx: /* @__PURE__ */ p.float(6, { min: 0, unit: 'px' }),
    /** Width of each trail point's Gaussian push, relative to minSide. */
    radius: /* @__PURE__ */ p.float(0.0625, { min: 0.001 }),
  },
  children: { trail: { kind: 'signal', type: 'std/pointerTrail' } },
  glsl: /* glsl */ `
vec3 $fn(vec3 s, Attribs a, inout Extra x) {
  float r = $p.radius * $view.z;
  vec2 push = vec2(0.0);
  for (int i = 0; i < $s.trail.points.length(); i++) {
    vec3 q = $s.trail.points[i].xyz;
    vec2 d = s.xy - q.xy;
    float w = q.z * exp(-0.5 * dot(d, d) / (r * r));
    push += d / max(length(d), 1.0) * w;
  }
  return s + vec3(push * $p.impulsePx, 0.0);
}`,
});

/**
 * Push screen positions away from the pointer trail, without state (FR-033): each trail
 * point pushes up to `impulsePx` within a Gaussian of `radius` × minSide.
 *
 * @example
 * ```ts
 * pipe(emitFrom('main'), repel(signal('pointer'), { impulsePx: 6 }))
 * ```
 */
export const repel = /* @__PURE__ */ withDefinition(
  repelDef,
  (trail: SignalRef, opts: { readonly impulsePx?: number; readonly radius?: number } = {}) =>
    repelDef({ ...opts, trail }),
);
