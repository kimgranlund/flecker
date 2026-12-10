import { defineStdHelper } from './std.js';

/**
 * π, without a literal in plugin GLSL (FR-060).
 *
 * @example
 * ```glsl
 * float a = 2.0 * $helper(pi)() * $a.uv.x;
 * ```
 */
export const pi = /* @__PURE__ */ defineStdHelper({
  name: 'std/pi',
  glsl: 'float $fn() { return acos(-1.0); }',
});

/**
 * Rotate `p` by `a` radians about the x axis.
 *
 * @example
 * ```glsl
 * p = $helper(rotateX)(p, $p.tilt);
 * ```
 */
export const rotateX = /* @__PURE__ */ defineStdHelper({
  name: 'std/rotateX',
  glsl: 'vec3 $fn(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(p.x, c * p.y - s * p.z, s * p.y + c * p.z); }',
});

/**
 * Rotate `p` by `a` radians about the y axis.
 *
 * @example
 * ```glsl
 * p = $helper(rotateY)(p, $time * $p.spin);
 * ```
 */
export const rotateY = /* @__PURE__ */ defineStdHelper({
  name: 'std/rotateY',
  glsl: 'vec3 $fn(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(c * p.x + s * p.z, p.y, c * p.z - s * p.x); }',
});

/**
 * Rotate `p` by `a` radians about the z axis.
 *
 * @example
 * ```glsl
 * p = $helper(rotateZ)(p, $p.roll);
 * ```
 */
export const rotateZ = /* @__PURE__ */ defineStdHelper({
  name: 'std/rotateZ',
  glsl: 'vec3 $fn(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(c * p.x - s * p.y, s * p.x + c * p.y, p.z); }',
});

/**
 * A hash of `p` in `[0, 1)`: the public-domain lowbias32 integer hash over the bits of each
 * component. Salt the third component for independent values per particle:
 * `$helper(hash)(vec3(uv, 1.0))`. Its constants are exempt from the literal lint (ADR-0031).
 *
 * @example
 * ```glsl
 * float r = $helper(hash)(vec3($a.uv, $p.salt));
 * ```
 */
export const hash = /* @__PURE__ */ defineStdHelper({
  name: 'std/hash',
  glsl: `uint pp_lowbias32(uint x) {
  x ^= x >> 16u; x *= 0x7feb352du; x ^= x >> 15u; x *= 0x846ca68bu; x ^= x >> 16u;
  return x;
}
float $fn(vec3 p) {
  uint h = pp_lowbias32(floatBitsToUint(p.x));
  h = pp_lowbias32(h ^ floatBitsToUint(p.y));
  h = pp_lowbias32(h ^ floatBitsToUint(p.z));
  return float(h >> 8u) / 16777216.0;
}`,
});

/**
 * 2D value noise with its gradient, smooth (C1) between lattice points: returns
 * `vec3(n, dn/dx, dn/dy)` with `n` in `[0, 1]`, for lattice coordinates `q`. `salt` picks an
 * independent field. Built on `std/hash`.
 *
 * @example
 * ```glsl
 * vec3 n = $helper(noise)(q, 1.0); vec2 curl = vec2(n.z, -n.y);
 * ```
 */
export const noise = /* @__PURE__ */ defineStdHelper({
  name: 'std/noise',
  requires: [hash],
  glsl: `vec3 $fn(vec2 q, float salt) {
  vec2 i = floor(q);
  vec2 f = q - i;
  float a = $helper(hash)(vec3(i, salt));
  float b = $helper(hash)(vec3(i + vec2(1.0, 0.0), salt));
  float c = $helper(hash)(vec3(i + vec2(0.0, 1.0), salt));
  float d = $helper(hash)(vec3(i + vec2(1.0, 1.0), salt));
  vec2 u = f * f * (1.0 + 2.0 * (1.0 - f));
  vec2 du = (2.0 + 2.0 + 2.0) * f * (1.0 - f);
  float k = a - b - c + d;
  return vec3(a + (b - a) * u.x + (c - a) * u.y + k * u.x * u.y,
              du * vec2(b - a + k * u.y, c - a + k * u.x));
}`,
});

/**
 * A divergence-free 2D field: the curl of two octaves of `std/noise` at lattice coordinates
 * `q`, the octaves sliding apart by `shift` cells; `detail` weighs the finer octave. Streams
 * that follow it swirl without bunching up (FR-103).
 *
 * @example
 * ```glsl
 * q += dt * $helper(curl)(q, $time * 0.5, 0.5);
 * ```
 */
export const curl = /* @__PURE__ */ defineStdHelper({
  name: 'std/curl',
  requires: [noise],
  glsl: `vec2 $fn(vec2 q, float shift, float detail) {
  vec2 o = vec2(shift, -shift * 0.5);
  vec3 n1 = $helper(noise)(q + o, 1.0);
  vec3 n2 = $helper(noise)(q * 2.0 - o, 2.0);
  vec2 g = n1.yz + detail * 2.0 * n2.yz;
  return vec2(g.y, -g.x);
}`,
});

/**
 * One coordinate of a damped harmonic oscillator stepped exactly over `h` s: from position
 * `x0` and velocity `v0`, toward the rest point `eq`, at natural frequency `w` (rad/s) and
 * damping ratio `z`. Returns (x, v). Critically damped within `band` of 1. Stable for any `h`,
 * so the motion does not depend on frame rate (ADR-0041).
 *
 * @example
 * ```glsl
 * vec2 xv = $helper(oscillate)(prev.x, prev.z, 0.0, $p.omega, $p.damping, dt, $p.band);
 * ```
 */
export const oscillate = /* @__PURE__ */ defineStdHelper({
  name: 'std/oscillate',
  glsl: /* glsl */ `
vec2 $fn(float x0, float v0, float eq, float w, float z, float h, float band) {
  float y0 = x0 - eq;
  if (abs(z - 1.0) < band) {
    float e = exp(-w * h);
    float c = v0 + w * y0;
    return vec2(eq + e * (y0 + c * h), e * (v0 - w * h * c));
  }
  if (z < 1.0) {
    float sg = z * w;
    float wd = w * sqrt(1.0 - z * z);
    float e = exp(-sg * h);
    float co = cos(wd * h);
    float si = sin(wd * h);
    return vec2(eq + e * (y0 * co + (v0 + sg * y0) / wd * si), e * (v0 * co - (sg * v0 + w * w * y0) / wd * si));
  }
  float rt = sqrt(z * z - 1.0);
  float r1 = -w * (z - rt);
  float r2 = -w * (z + rt);
  float c2 = (v0 - r1 * y0) / (r2 - r1);
  float c1 = y0 - c2;
  float e1 = exp(r1 * h);
  float e2 = exp(r2 * h);
  return vec2(eq + c1 * e1 + c2 * e2, r1 * c1 * e1 + r2 * c2 * e2);
}`,
});
