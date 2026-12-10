import { p, random, unitVector } from '@flecker/core';
import { defineStdOperator } from '../std.js';

/**
 * Move each particle outward over a repeating lifetime and write its life fraction to
 * `x.life` (0 at birth, 1 at death; ADR-0026), for looks such as `glowPoint` to fade by.
 * Particles start where the pipe put them and travel `distance` × their distance from the
 * centre, along the outward direction bent by a per-particle random unit vector
 * (`dirJitter`). Lifetimes are staggered by a seeded phase, in seconds of scene time.
 *
 * @example
 * ```ts
 * sparks: particles({ count: 4000, position: pipe(emitFrom('main'), drift({ life: 5, distance: 1.4 })) })
 * ```
 */
export const drift = /* @__PURE__ */ defineStdOperator({
  name: 'std/drift',
  params: {
    /** Length of each particle's repeating lifetime. */
    life: /* @__PURE__ */ p.float(5, { min: 0.01, unit: 's' }),
    /** Distance travelled per lifetime, relative to the particle's distance from the centre. */
    distance: /* @__PURE__ */ p.float(1.4, { min: 0 }),
    /** How much a per-particle random direction bends the outward path. */
    dirJitter: /* @__PURE__ */ p.float(0.6, { min: 0 }),
  },
  attributes: { driftPhase: /* @__PURE__ */ random(), driftDir: /* @__PURE__ */ unitVector() },
  glsl: /* glsl */ `
vec3 $fn(vec3 p, Attribs a, inout Extra x) {
  float life = fract($time / $p.life + $a.driftPhase);
  x.life = life;
  float r = length(p);
  vec3 outward = r > 0.0 ? p / r : vec3(0.0, 1.0, 0.0);
  vec3 dir = normalize(outward + $p.dirJitter * $a.driftDir);
  return p + dir * r * $p.distance * life;
}`,
});
