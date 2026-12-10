import { p } from '@flecker/core';
import { defineStdLook } from './std.js';

/**
 * Round points of one size and colour (FR-043).
 *
 * @example
 * ```ts
 * draw('main', flatPoint({ color: '#5E8484', size: 2 }))
 * ```
 */
export const flatPoint = /* @__PURE__ */ defineStdLook({
  name: 'std/flatPoint',
  params: {
    /** Point colour, as sRGB hex. */
    color: /* @__PURE__ */ p.color('#5E8484'),
    /** Point opacity. */
    alpha: /* @__PURE__ */ p.float(1, { min: 0, max: 1 }),
    /** Point size on screen. */
    size: /* @__PURE__ */ p.float(2, { min: 0, unit: 'px' }),
  },
  vertex: 'float $fn(vec3 w, Attribs a, Extra x, out float depth) { depth = 0.5; return $p.size; }',
  fragment: /* glsl */ `
vec4 $fn(vec2 c, float depth, float jitter, Extra x) {
  float m = step(dot(c, c), 1.0) * $p.alpha;
  return vec4($p.color * m, m);
}`,
});

/**
 * Soft round points with depth cues: nearer points are larger and more opaque, each point's
 * size varies by its `jitter`, and points fade in with `Extra.intro` (FR-043). Depth runs
 * 0 (near) to 1 (far) across ±`depthRange` × minSide, matching `scale(0.48, { of: 'minSide' })`.
 * With a `density` pass, dense regions brighten by `1 + boost·log(1 + densityScale·density)`,
 * where boost goes from `introDensityBoost` to `densityBoost` as each particle arrives
 * (FR-041). `x.highlight` (from `displace`) tints towards `touchAccent` and brightens.
 * Colours clamp at white, so the glow shows on colours darker than white.
 *
 * @example
 * ```ts
 * draw('main', depthPoint({ color: '#5E8484', size: 1.6, depthRange: 0.48 }))
 * ```
 */
export const depthPoint = /* @__PURE__ */ defineStdLook({
  name: 'std/depthPoint',
  params: {
    /** Point colour, as sRGB hex. */
    color: /* @__PURE__ */ p.color('#5E8484'),
    /** Overall point opacity. */
    alpha: /* @__PURE__ */ p.float(0.9, { min: 0, max: 1 }),
    /** Base point size, before depth and jitter scaling. */
    size: /* @__PURE__ */ p.float(1.6, { min: 0, unit: 'px' }),
    /** Depth from the centre to the near or far end, relative to minSide. */
    depthRange: /* @__PURE__ */ p.float(0.48, { min: 0.01 }),
    /** Size multiplier for the nearest points; the farthest use 1. */
    sizeNear: /* @__PURE__ */ p.float(1.3, { min: 0 }),
    /** Size factor every point gets, before its random `jitter` adds more. */
    jitterBase: /* @__PURE__ */ p.float(0.8, { min: 0 }),
    /** How much each point's random `jitter` adds to its size factor. */
    jitterAmp: /* @__PURE__ */ p.float(0.6, { min: 0 }),
    /** Opacity multiplier for the nearest points. */
    alphaNear: /* @__PURE__ */ p.float(0.85, { min: 0, max: 1 }),
    /** Fraction of the near opacity left at the far end of the depth range. */
    alphaFalloff: /* @__PURE__ */ p.float(0.5, { min: 0, max: 1 }),
    /** Opacity multiplier before the intro runs; rises to 1 with `x.intro`. */
    introOpacity: /* @__PURE__ */ p.float(0.82, { min: 0, max: 1 }),
    /** Glow strength in dense regions once the particle has arrived. */
    densityBoost: /* @__PURE__ */ p.float(1.4, { min: 0 }),
    /** Scale on density inside the glow's logarithm. */
    densityScale: /* @__PURE__ */ p.float(6, { min: 0 }),
    /** Glow strength in dense regions before the particle has arrived. */
    introDensityBoost: /* @__PURE__ */ p.float(0.6, { min: 0 }),
    /** Colour touched points tint towards, as sRGB hex. */
    touchAccent: /* @__PURE__ */ p.color('#FFFFFF'),
    /** How far touched points tint towards `touchAccent`, scaled by `x.highlight`. */
    touchTint: /* @__PURE__ */ p.float(0.045, { min: 0, max: 1 }),
    /** Extra brightness on touched points, scaled by `x.highlight`. */
    touchBrightness: /* @__PURE__ */ p.float(0.85, { min: 0 }),
  },
  vertex: /* glsl */ `
float $fn(vec3 w, Attribs a, Extra x, out float depth) {
  depth = clamp(0.5 - 0.5 * w.z / ($p.depthRange * $view.z), 0.0, 1.0);
  float near = mix($p.sizeNear, 1.0, depth);
  return $p.size * near * ($p.jitterBase + $p.jitterAmp * $a.jitter);
}`,
  fragment: /* glsl */ `
vec4 $fn(vec2 c, float depth, float jitter, Extra x) {
  float m = 1.0 - smoothstep(0.5, 1.0, length(c));
  float fade = $p.alphaNear * mix(1.0, $p.alphaFalloff, depth);
  float a = m * $p.alpha * fade * mix($p.introOpacity, 1.0, x.intro);
  float boost = mix($p.introDensityBoost, $p.densityBoost, x.intro);
  float glow = 1.0 + boost * log(1.0 + $p.densityScale * x.density);
  vec3 col = mix($p.color, $p.touchAccent, x.highlight * $p.touchTint);
  col *= glow * (1.0 + x.highlight * $p.touchBrightness);
  return vec4(col * a, a);
}`,
});

/**
 * Soft glowing points for short-lived particles such as sparks (FR-042). Each point has a
 * solid `core` (a fraction of its radius) and a halo that falls off to its edge, so it shows
 * around bright neighbours too. It fades in over the first `fadeIn` of its life and out
 * between `fadeOut[0]` and `fadeOut[1]`, reading `x.life` from `drift` (ADR-0026), and is
 * hidden until its intro has run (`x.intro`). `additive` 1 adds light (premultiplied with
 * zero alpha); 0 paints over like `depthPoint`. Without a lifetime operator set
 * `fadeIn: 0` so `x.life = 0` doesn't hide every point.
 *
 * @example
 * ```ts
 * draw('sparks', glowPoint({ color: '#E0E0E0', alpha: 0.45, fadeIn: 0.04, fadeOut: [0.3, 1] }))
 * ```
 */
export const glowPoint = /* @__PURE__ */ defineStdLook({
  name: 'std/glowPoint',
  params: {
    /** Point colour, as sRGB hex. */
    color: /* @__PURE__ */ p.color('#E0E0E0'),
    /** Overall point opacity. */
    alpha: /* @__PURE__ */ p.float(0.45, { min: 0, max: 1 }),
    /** Base point size, before jitter scaling. */
    size: /* @__PURE__ */ p.float(4, { min: 0, unit: 'px' }),
    /** Fraction of the radius that stays solid before the halo falls off. */
    core: /* @__PURE__ */ p.float(0.2, { min: 0, max: 1 }),
    /** Size factor every point gets, before its random `jitter` adds more. */
    jitterBase: /* @__PURE__ */ p.float(0.8, { min: 0 }),
    /** How much each point's random `jitter` adds to its size factor. */
    jitterAmp: /* @__PURE__ */ p.float(0.6, { min: 0 }),
    /** Fraction of `x.life` over which the point fades in; 0 turns it off. */
    fadeIn: /* @__PURE__ */ p.float(0.04, { min: 0, max: 1 }),
    /** Start and end of the fade-out, as fractions of `x.life`. */
    fadeOut: /* @__PURE__ */ p.vec2([0.3, 1], { min: 0, max: 1 }),
    /** Blends from painting over (0) to adding light (1). */
    additive: /* @__PURE__ */ p.float(1, { min: 0, max: 1 }),
  },
  vertex: /* glsl */ `
float $fn(vec3 w, Attribs a, Extra x, out float depth) {
  depth = 0.5;
  return $p.size * ($p.jitterBase + $p.jitterAmp * $a.jitter);
}`,
  fragment: /* glsl */ `
vec4 $fn(vec2 c, float depth, float jitter, Extra x) {
  float h = 1.0 - smoothstep($p.core, 1.0, length(c));
  float fin = $p.fadeIn > 0.0 ? smoothstep(0.0, $p.fadeIn, x.life) : 1.0;
  float fout = 1.0 - smoothstep($p.fadeOut.x, max($p.fadeOut.y, $p.fadeOut.x), x.life);
  float a = h * h * $p.alpha * fin * fout * x.intro;
  return vec4($p.color * a, a * (1.0 - $p.additive));
}`,
});

/**
 * Soft points coloured from a three-stop ramp (FR-102). Each particle's place on the ramp,
 * 0 to 1, comes from `by`: `radius` (distance from the origin over `extent` × minSide),
 * `depth` (near 0 to far 1 across ±`extent` × minSide) or `life` (`x.life` from a lifetime
 * operator). The ramp runs `from` → `mid` (at `midAt`) → `to`, mixed in linear light
 * (ADR-0007), and point size runs `sizeFrom` → `sizeTo` along it. `glint` brightens points by
 * `x.highlight` (wave crests, ripples); `fade` fades points in over the first and out over
 * the last `fade` of `x.life` (0 turns it off). `additive` 1 adds light;
 * 0 paints over. Points fade in with `x.intro`.
 *
 * @example
 * ```ts
 * draw('stars', ramp({ by: 'radius', extent: 0.45, from: '#FFE7C2', mid: '#FF8FA3', to: '#6A8CFF' }))
 * ```
 */
export const ramp = /* @__PURE__ */ defineStdLook({
  name: 'std/ramp',
  params: {
    /** What places each point on the ramp: radius, depth or life. */
    by: /* @__PURE__ */ p.enum(['radius', 'depth', 'life'], 'radius'),
    /** Distance the ramp spans for `radius` and `depth`, relative to minSide. */
    extent: /* @__PURE__ */ p.float(0.5, { min: 0.01 }),
    /** Ramp colour at the start, as sRGB hex. */
    from: /* @__PURE__ */ p.color('#FFE7C2'),
    /** Ramp colour at `midAt`, as sRGB hex. */
    mid: /* @__PURE__ */ p.color('#FF8FA3'),
    /** Ramp colour at the end, as sRGB hex. */
    to: /* @__PURE__ */ p.color('#6A8CFF'),
    /** Place on the ramp where `mid` sits. */
    midAt: /* @__PURE__ */ p.float(0.35, { min: 0.01, max: 0.99 }),
    /** Overall point opacity. */
    alpha: /* @__PURE__ */ p.float(0.6, { min: 0, max: 1 }),
    /** Base point size, before ramp and jitter scaling. */
    size: /* @__PURE__ */ p.float(1.6, { min: 0, unit: 'px' }),
    /** Size multiplier at the start of the ramp. */
    sizeFrom: /* @__PURE__ */ p.float(1, { min: 0 }),
    /** Size multiplier at the end of the ramp. */
    sizeTo: /* @__PURE__ */ p.float(1, { min: 0 }),
    /** Size factor every point gets, before its random `jitter` adds more. */
    jitterBase: /* @__PURE__ */ p.float(0.8, { min: 0 }),
    /** How much each point's random `jitter` adds to its size factor. */
    jitterAmp: /* @__PURE__ */ p.float(0.6, { min: 0 }),
    /** Fraction of the radius over which the point's edge fades out. */
    softness: /* @__PURE__ */ p.float(0.5, { min: 0, max: 1 }),
    /** How much `x.highlight` brightens points. */
    glint: /* @__PURE__ */ p.float(0, { min: 0 }),
    /** Fraction of `x.life` to fade in over at the start and out at the end. */
    fade: /* @__PURE__ */ p.float(0, { min: 0, max: 0.5 }),
    /** Blends from painting over (0) to adding light (1). */
    additive: /* @__PURE__ */ p.float(1, { min: 0, max: 1 }),
  },
  // The ramp position travels to the fragment in `depth`, the look's own varying.
  vertex: /* glsl */ `
float $fn(vec3 w, Attribs a, Extra x, out float depth) {
  float span = $p.extent * $view.z;
  float t = $p.by == 0 ? length(w) / span : ($p.by == 1 ? 0.5 - 0.5 * w.z / span : x.life);
  depth = clamp(t, 0.0, 1.0);
  return $p.size * mix($p.sizeFrom, $p.sizeTo, depth) * ($p.jitterBase + $p.jitterAmp * $a.jitter);
}`,
  fragment: /* glsl */ `
vec4 $fn(vec2 c, float t, float jitter, Extra x) {
  float m = 1.0 - smoothstep(1.0 - $p.softness, 1.0, length(c));
  vec3 col = t < $p.midAt
    ? mix($p.from, $p.mid, t / $p.midAt)
    : mix($p.mid, $p.to, (t - $p.midAt) / (1.0 - $p.midAt));
  float f = $p.fade > 0.0 ? smoothstep(0.0, $p.fade, x.life) * (1.0 - smoothstep(1.0 - $p.fade, 1.0, x.life)) : 1.0;
  float a = m * $p.alpha * x.intro * f;
  return vec4(col * a * (1.0 + $p.glint * x.highlight), a * (1.0 - $p.additive));
}`,
});
