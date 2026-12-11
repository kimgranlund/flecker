import { p, type Rng } from '@flecker/core';
import { pi } from '../helpers.js';
import { polarLerp } from '../morphs.js';
import { cached } from '../sources/cache.js';
import { type Mesh, meshStream, sampleMesh } from '../sources/mesh.js';
import { defineStdAttribute, defineStdOperator } from '../std.js';

/**
 * Particles on the surface of a glTF mesh (FR-107, ADR-0043): `src` (a `.glb`, or a `.gltf`
 * with embedded buffers) is read with node transforms applied, and each particle takes a
 * seeded triangle, drawn in proportion to its area, then a seeded point inside it, so any
 * count covers the surface evenly. `xyz` is in mesh heights from the centre of the mesh's
 * bounds, y up; `w` the triangle's normal packed into one float, which no look reads yet.
 * The page must `await loadSources(scene)` from `@flecker/std/sources` first; a source not
 * loaded, or one that failed, is an `error` with this attribute's path. Without a DOM (in
 * Node) every point is 0.
 *
 * @example
 * ```ts
 * attributes: { surface: meshPoints({ src: '/models/kettle.glb' }) }
 * ```
 */
export const meshPoints = /* @__PURE__ */ defineStdAttribute({
  name: 'std/meshPoints',
  size: 4,
  params: {
    /** URL of the model: a `.glb`, or a `.gltf` with embedded buffers; another origin needs CORS. */
    src: /* @__PURE__ */ p.text('', { maxLength: 16_777_216 }),
    /** Seed of the picks; give `std/meshNormals` the same to get these points' normals. */
    seed: /* @__PURE__ */ p.int(1, { structural: true }),
  },
  generate(count, _rng: Rng, v) {
    if (!v.src || typeof document === 'undefined') return new Float32Array(count * 4);
    return sampleMesh(cached('mesh', v.src).mesh as Mesh, count, meshStream(v.src, v.seed));
  },
});

/**
 * The surface normal of each point `std/meshPoints` gives (FR-046, ADR-0044): three floats,
 * a unit vector in the model's own frame. It draws from the same stream as `meshPoints`,
 * seeded by `src` and `seed`, so give both the same: the normal at index i is that of the
 * point at index i. `std/mesh` reads it as `normals` and carries it to `x.normal`. Without
 * a DOM (in Node) every normal is 0.
 *
 * @example
 * ```ts
 * attributes: {
 *   surface: meshPoints({ src: '/models/kettle.glb' }),
 *   normals: meshNormals({ src: '/models/kettle.glb' }),
 * }
 * ```
 */
export const meshNormals = /* @__PURE__ */ defineStdAttribute({
  name: 'std/meshNormals',
  size: 3,
  params: {
    /** URL of the model, the same as its `std/meshPoints`. */
    src: /* @__PURE__ */ p.text('', { maxLength: 16_777_216 }),
    /** Seed of the picks, the same as its `std/meshPoints`. */
    seed: /* @__PURE__ */ p.int(1, { structural: true }),
  },
  generate(count, _rng: Rng, v) {
    if (!v.src || typeof document === 'undefined') return new Float32Array(count * 3);
    return sampleMesh(cached('mesh', v.src).mesh as Mesh, count, meshStream(v.src, v.seed), 3);
  },
});

/**
 * A model that particles gather into (FR-107, FR-109, ADR-0043): each particle moves from
 * its incoming position to its point of `surface`, a `std/meshPoints` the set must give,
 * over `arrive` seconds from scene time 0, each starting up to `stagger` seconds late, along
 * `morph` (`polarLerp` by default). So `pipe(shape(sphere()), mesh(...))` turns a sphere into
 * the model; with nothing before it the particles start at the centre. Writes the model's
 * own depth, 0 at its back to 1 at its front, to `x.life` (it turns with the model: use
 * `std/ramp` with `by: 'depth'` for depth as seen), and the move (rising and falling) to
 * `x.highlight`. Carries the model's normal from `normals`, a `std/meshNormals` (zeros if the
 * set leaves it out), to `x.normal`, growing from the incoming one as each particle lands,
 * for `std/light` (ADR-0044). Output is in mesh heights from the centre; follow with `scale`
 * and `rotate`.
 *
 * @example
 * ```ts
 * particles({
 *   attributes: { surface: meshPoints({ src: '/models/kettle.glb' }) },
 *   position: pipe(shape(sphere()), mesh({ arrive: 3 }), rotate({ spin: 0.2 }), scale(0.5)),
 * })
 * ```
 */
export const mesh = /* @__PURE__ */ defineStdOperator({
  name: 'std/mesh',
  params: {
    /** Seconds each particle takes to reach the model; 0 starts it in place. */
    arrive: /* @__PURE__ */ p.float(2.4, { min: 0, unit: 's' }),
    /** Longest delay before a particle sets off, in seconds, varied per particle. */
    stagger: /* @__PURE__ */ p.float(1.2, { min: 0, unit: 's' }),
    /** The model's depth in mesh heights that `x.life` spans, from back to front. */
    depth: /* @__PURE__ */ p.float(1, { min: 0 }),
  },
  // `surface` by name only, so this operator's size leaves out the sampler (NFR-011);
  // `normals` with a default, so a set that leaves it out gets zeros, not an error.
  attributes: {
    surface: { kind: 'attribute', name: 'std/meshPoints', params: {} },
    normals: /* @__PURE__ */ meshNormals(),
  },
  children: { morph: { kind: 'morph', default: /* @__PURE__ */ polarLerp() } },
  requires: [pi],
  glsl: /* glsl */ `
vec3 $fn(vec3 p, Attribs a, inout Extra x) {
  vec3 home = $a.surface.xyz;
  x.life = $p.depth > 0.0 ? clamp(home.z / $p.depth + 0.5, 0.0, 1.0) : 0.5;
  float k = $p.arrive > 0.0 ? clamp(($time - $p.stagger * $a.jitter) / $p.arrive, 0.0, 1.0) : 1.0;
  float e = smoothstep(0.0, 1.0, k);
  x.highlight = max(x.highlight, sin($helper(pi)() * e));
  x.normal = mix(x.normal, $a.normals, e);
  return e >= 1.0 ? home : $c.morph(p, home, e);
}`,
});
