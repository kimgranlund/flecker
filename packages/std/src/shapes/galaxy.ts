import { p } from '@flecker/core';
import { hash, pi } from '../helpers.js';
import { defineStdShape } from '../std.js';

/**
 * A spiral galaxy in the xy plane, unit-sized when `r` is 1: `arms` logarithmic-looking arms
 * that turn `wind` radians from `inner` to the rim, each particle off its arm's centre line
 * by up to `spread` radians (bunched to the centre by `spreadPow`) and `radialJitter` of its
 * radius. A `field` fraction is spread evenly between the arms instead, and a `bulge`
 * fraction fills a core ellipsoid of radius `bulgeSize`, flattened by `bulgeFlat`. The
 * pattern turns at `spin` rad/s and the core `coreSpin` times faster again, so the middle
 * visibly outruns the arms without winding them up. Extra random values per particle come
 * from `std/hash` (ADR-0031). `thickness` puffs the disc, thinning to half at the rim. Tilt it with
 * `rotate({ x })`.
 *
 * @example
 * ```ts
 * pipe(shape(galaxy({ arms: 2, wind: 4.5 })), rotate({ x: -1.1 }), scale(0.45, { of: 'minSide' }))
 * ```
 */
export const galaxy = /* @__PURE__ */ defineStdShape({
  name: 'std/galaxy',
  params: {
    /** Number of spiral arms, rounded down. */
    arms: /* @__PURE__ */ p.float(2, { min: 1, max: 8 }),
    /** How far each arm turns from the inner edge to the rim, in radians. */
    wind: /* @__PURE__ */ p.float(4.5, { unit: 'rad' }),
    /** How far particles stray from an arm's centre line, in radians. */
    spread: /* @__PURE__ */ p.float(0.55, { min: 0, unit: 'rad' }),
    /** Bunches particles toward each arm's centre line; higher is tighter. */
    spreadPow: /* @__PURE__ */ p.float(2.2, { min: 1 }),
    /** Fraction of disc particles spread evenly between the arms instead. */
    field: /* @__PURE__ */ p.float(0.2, { min: 0, max: 1 }),
    /** Random radial scatter, as a fraction of each particle's radius. */
    radialJitter: /* @__PURE__ */ p.float(0.06, { min: 0 }),
    /** Radius where the arms start, as a fraction of the rim. */
    inner: /* @__PURE__ */ p.float(0.12, { min: 0, max: 1 }),
    /** Crowds disc and bulge particles toward the centre; higher is denser there. */
    falloff: /* @__PURE__ */ p.float(1.3, { min: 0.1 }),
    /** Fraction of particles in the central bulge. */
    bulge: /* @__PURE__ */ p.float(0.18, { min: 0, max: 1 }),
    /** Radius of the central bulge, as a fraction of the disc. */
    bulgeSize: /* @__PURE__ */ p.float(0.22, { min: 0 }),
    /** How much the bulge is squashed toward the disc plane; 1 is flat. */
    bulgeFlat: /* @__PURE__ */ p.float(0.6, { min: 0, max: 1 }),
    /** Disc thickness, thinning to half at the rim. */
    thickness: /* @__PURE__ */ p.float(0.05, { min: 0 }),
    /** Rotation speed of the spiral pattern, in radians per second. */
    spin: /* @__PURE__ */ p.float(0.12, { unit: 'rad' }),
    /** Extra bulge speed as a multiple of `spin`, so the core outruns the arms. */
    coreSpin: /* @__PURE__ */ p.float(1.5, { min: 0 }),
  },
  requires: [pi, hash],
  glsl: /* glsl */ `
vec3 $fn(float r, float t, vec2 uv) {
  float tau = $helper(pi)() * 2.0;
  float u = uv.x / tau;
  float v = uv.y / tau;
  float n = max(floor($p.arms), 1.0);
  float s = fract(u * n);
  float h = $helper(hash)(vec3(uv, 1.0)) * 2.0 - 1.0;
  if (v < $p.bulge) {
    float br = $p.bulgeSize * pow(v / $p.bulge, $p.falloff);
    float lon = u * tau - t * $p.spin * (1.0 + $p.coreSpin);
    float cap = sqrt(max(1.0 - br * br / ($p.bulgeSize * $p.bulgeSize), 0.0));
    float z = h * cap * $p.bulgeSize * (1.0 - $p.bulgeFlat);
    return r * vec3(br * cos(lon), br * sin(lon), z);
  }
  float w = (v - $p.bulge) / (1.0 - $p.bulge);
  float rho = mix($p.inner, 1.0, pow(w, $p.falloff)) * (1.0 + $p.radialJitter * h);
  float d = s * 2.0 - 1.0;
  float field = step($helper(hash)(vec3(uv, 2.0)), $p.field);
  float off = sign(d) * pow(abs(d), mix($p.spreadPow, 1.0, field)) * mix($p.spread, $helper(pi)() / n, field);
  float ang = floor(u * n) / n * tau + rho * $p.wind + off - t * $p.spin;
  float z = $p.thickness * (1.0 - 0.5 * rho) * h;
  return r * vec3(rho * cos(ang), rho * sin(ang), z);
}`,
});
