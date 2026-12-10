import { p, type SignalRef } from '@flecker/core';
import { curl, hash } from '../helpers.js';
import { defineStdAttribute, defineStdOperator, withDefinition } from '../std.js';

/**
 * Seeded streams for `flow` (FR-103): particles in runs of `group` share a spawn seed and a
 * lifetime phase (`xyz`), and `w` is each one's place in its run (`k / group`), so a run
 * draws one streamline as a head and its trail.
 *
 * @example
 * ```ts
 * attributes: { flowStream: streams({ group: 12 }) }
 * ```
 */
export const streams = /* @__PURE__ */ defineStdAttribute({
  name: 'std/streams',
  size: 4,
  params: {
    /** Particles per run that share a spawn seed and draw one streamline. */
    group: /* @__PURE__ */ p.int(8, { min: 1, max: 64 }),
  },
  generate(count, rng, { group }) {
    const out = new Float32Array(count * 4);
    for (let g = 0; g * group < count; g++) {
      const u = rng();
      const v = rng();
      const ph = rng();
      for (let k = 0; k < group && g * group + k < count; k++) {
        const i = (g * group + k) * 4;
        out[i] = u;
        out[i + 1] = v;
        out[i + 2] = ph;
        out[i + 3] = k / group;
      }
    }
    return out;
  },
});

/**
 * Stream particles through a 2D curl-noise field without per-particle state (FR-103). Each
 * lifetime of `life` seconds starts at a seeded point spread over the view (`spread`), and
 * the position at age `t` integrates `steps` midpoint steps of the field over `[0, t]`, so it
 * is a function of scene time (ADR-0002). The field is two octaves of `std/noise` with
 * cells of `scale` × minSide, drifting by `evolve` cells a second; `speed` is in minSide per
 * second. Runs of particles from `std/streams` follow one streamline `trail` seconds apart
 * end to end, which draws a trail. Writes `x.life` for looks such as `glowPoint`. Ignores the
 * incoming position.
 *
 * @example
 * ```ts
 * currents: particles({ count: 24_000, position: pipe(flow({ life: 6, trail: 0.5 })) })
 * ```
 */
export const flow = /* @__PURE__ */ defineStdOperator({
  name: 'std/flow',
  params: {
    /** Seconds of each particle's lifetime before it respawns at a new point. */
    life: /* @__PURE__ */ p.float(6, { min: 0.1, unit: 's' }),
    /** Midpoint steps used to integrate the path over the particle's age. */
    steps: /* @__PURE__ */ p.int(8, { min: 1, max: 32 }),
    /** Speed along the field, in fractions of the shorter side per second. */
    speed: /* @__PURE__ */ p.float(0.12, { min: 0 }),
    /** Size of a noise cell, as a fraction of the canvas's shorter side. */
    scale: /* @__PURE__ */ p.float(0.4, { min: 0.01 }),
    /** How fast the noise field drifts, in cells per second. */
    evolve: /* @__PURE__ */ p.float(0.05, { min: 0 }),
    /** Weight of the finer noise octave in the field. */
    detail: /* @__PURE__ */ p.float(0.5, { min: 0, max: 1 }),
    /** Size of the spawn area relative to the view. */
    spread: /* @__PURE__ */ p.float(1.1, { min: 0 }),
    /** Seconds between the head and the tail of each stream's run. */
    trail: /* @__PURE__ */ p.float(0.6, { min: 0, unit: 's' }),
  },
  attributes: { flowStream: /* @__PURE__ */ streams() },
  requires: [hash, curl],
  glsl: /* glsl */ `
vec3 $fn(vec3 p, Attribs a, inout Extra x) {
  vec4 s = $a.flowStream;
  float c = $time / $p.life + s.z - s.w * $p.trail / $p.life;
  float n = floor(c);
  float age = (c - n) * $p.life;
  float born = (n - s.z) * $p.life;
  x.life = c - n;
  vec2 sp = vec2($helper(hash)(vec3(s.xy, n)), $helper(hash)(vec3(s.yx, n)));
  float cell = $p.scale * $view.z;
  vec2 q = (sp - 0.5) * $view.xy * $p.spread / cell;
  float dt = age / float($p.steps);
  float k = $p.speed / $p.scale;
  for (int i = 0; i < $p.steps; i++) {
    float t = born + dt * float(i);
    vec2 mid = q + 0.5 * dt * k * $helper(curl)(q, t * $p.evolve, $p.detail);
    q += dt * k * $helper(curl)(mid, (t + 0.5 * dt) * $p.evolve, $p.detail);
  }
  return vec3(q * cell, 0.0);
}`,
});

const vortexDef = /* @__PURE__ */ defineStdOperator({
  name: 'std/vortex',
  stage: 'clip',
  params: {
    /** Largest angle a trail point turns nearby positions by. */
    strength: /* @__PURE__ */ p.float(2.5, { unit: 'rad' }),
    /** Reach of each trail point's swirl, as a fraction of the shorter side. */
    radius: /* @__PURE__ */ p.float(0.12, { min: 0.001 }),
  },
  children: { trail: { kind: 'signal', type: 'std/pointerTrail' } },
  glsl: /* glsl */ `
vec3 $fn(vec3 s, Attribs a, inout Extra x) {
  float r = $p.radius * $view.z;
  vec2 off = vec2(0.0);
  for (int i = 0; i < $s.trail.points.length(); i++) {
    vec3 q = $s.trail.points[i].xyz;
    vec2 d = s.xy - q.xy;
    float w = q.z * exp(-0.5 * dot(d, d) / (r * r));
    float an = $p.strength * w;
    float co = cos(an), si = sin(an);
    off += vec2(co * d.x - si * d.y, si * d.x + co * d.y) - d;
    x.highlight = max(x.highlight, w);
  }
  return s + vec3(off, 0.0);
}`,
});

/**
 * Swirl screen positions around the pointer trail, without state: each trail point turns
 * the positions near it by up to `strength` radians, weighted by a Gaussian of `radius` ×
 * minSide and the point's own weight, so a moving pointer stirs and a still one lets go.
 * Raises `x.highlight` where it turns. A screen-stage operator.
 *
 * @example
 * ```ts
 * pipe(flow(), vortex(signal('pointer'), { strength: 3 }))
 * ```
 */
export const vortex = /* @__PURE__ */ withDefinition(
  vortexDef,
  (trail: SignalRef, opts: { readonly strength?: number; readonly radius?: number } = {}) =>
    vortexDef({ ...opts, trail }),
);
