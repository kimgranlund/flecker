import { p, type Rng } from '@flecker/core';
import { hash, pi } from '../helpers.js';
import { cached } from '../sources/cache.js';
import { samplePixels } from '../sources/pixels.js';
import { defineStdAttribute, defineStdOperator } from '../std.js';

/** The pixels of `img` drawn at `size` px on its long side, or null without a 2D canvas. */
function raster(img: HTMLImageElement, size: number) {
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  const s = size / Math.max(iw, ih, 1);
  const w = Math.max(1, Math.round(iw * s));
  const h = Math.max(1, Math.round(ih * s));
  const c = Object.assign(document.createElement('canvas'), { width: w, height: h });
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0, w, h);
  return { width: w, height: h, data: ctx.getImageData(0, 0, w, h).data };
}

/**
 * Particles sampled from an image (FR-104, ADR-0038): `src` (a PNG, JPG, SVG or `data:` URL)
 * is drawn at `size` px on its long side, and each particle takes a seeded pixel, drawn in
 * proportion to its weight: brightness (`luma`), darkness (`dark`) or coverage (`alpha`),
 * counted from `threshold` and raised to `gamma`. `xy` is in image heights from the centre,
 * y up; `z` the pixel's tone, 0–1; `w` its sRGB packed as one integer (R × 65536 + G × 256
 * + B). The page must `await loadSources(scene)` from `@flecker/std/sources` first; a source not
 * loaded, or one that failed, is an `error` with this attribute's path. Without a DOM (in
 * Node) every point is 0.
 *
 * @example
 * ```ts
 * attributes: { pixels: imagePoints({ src: '/art/moth.png', by: 'dark' }) }
 * ```
 */
export const imagePoints = /* @__PURE__ */ defineStdAttribute({
  name: 'std/imagePoints',
  size: 4,
  params: {
    /** URL of the image: PNG, JPG, SVG or a `data:` URL; another origin needs CORS. */
    src: /* @__PURE__ */ p.text('', { maxLength: 16_777_216 }),
    /** Pixels on the image's long side when it is sampled; larger is finer. */
    size: /* @__PURE__ */ p.int(256, { min: 8, max: 1024 }),
    /** What draws particles to a pixel: its brightness, its darkness, or its coverage. */
    by: /* @__PURE__ */ p.enum(['luma', 'dark', 'alpha'], 'luma'),
    /** Weights below this, 0–1, draw no particles. */
    threshold: /* @__PURE__ */ p.float(0.05, { min: 0, max: 1 }),
    /** Power applied to each weight: above 1 favours the strongest pixels. */
    gamma: /* @__PURE__ */ p.float(1, { min: 0.1, max: 8 }),
    /** Random offset of each particle within its pixel and around it, in pixels. */
    jitter: /* @__PURE__ */ p.float(1, { min: 0, unit: 'px' }),
  },
  generate(count, rng: Rng, v) {
    const out = new Float32Array(count * 4);
    if (!v.src || typeof document === 'undefined') return out;
    const px = raster(cached('image', v.src).img as HTMLImageElement, v.size);
    return px ? samplePixels(px, count, rng, v) : out;
  },
});

/**
 * A picture that assembles out of a cloud (FR-104, ADR-0038): each particle flies from a
 * seeded point up to `scatter` image heights away to its pixel of `pixels`, a
 * `std/imagePoints` the set must give, over `assemble` seconds from scene time 0, each
 * starting up to `stagger` seconds late. Once home it is lifted by `relief` × its tone in
 * depth and drifts by `breathe` at `breatheSpeed` rad/s. Writes the tone to `x.life`, for
 * `std/ramp` with `by: 'life'`, and the flight (rising and falling) to `x.highlight`. Output
 * is in image heights from the centre; follow with `scale`. Ignores the incoming position.
 *
 * @example
 * ```ts
 * particles({
 *   attributes: { pixels: imagePoints({ src: '/art/moth.png', by: 'dark' }) },
 *   position: pipe(image({ assemble: 3 }), scale(0.8, { of: 'height' })),
 * })
 * ```
 */
export const image = /* @__PURE__ */ defineStdOperator({
  name: 'std/image',
  params: {
    /** Depth each particle is lifted by its tone, in image heights (light comes forward). */
    relief: /* @__PURE__ */ p.float(0.1),
    /** Radius of the cloud particles assemble from, in image heights. */
    scatter: /* @__PURE__ */ p.float(1.2, { min: 0 }),
    /** Seconds each particle takes to fly home; 0 starts the picture assembled. */
    assemble: /* @__PURE__ */ p.float(2.4, { min: 0, unit: 's' }),
    /** Longest delay before a particle sets off, in seconds, varied per particle. */
    stagger: /* @__PURE__ */ p.float(1.2, { min: 0, unit: 's' }),
    /** Depth of the slow motion that keeps the picture alive, in image heights. */
    breathe: /* @__PURE__ */ p.float(0.01, { min: 0 }),
    /** Speed of the breathing motion, in radians per second. */
    breatheSpeed: /* @__PURE__ */ p.float(0.8, { unit: 'rad' }),
  },
  // By name only, so this operator's size leaves out the sampler (NFR-011).
  attributes: { pixels: { kind: 'attribute', name: 'std/imagePoints', params: {} } },
  requires: [hash, pi],
  glsl: /* glsl */ `
vec3 $fn(vec3 p, Attribs a, inout Extra x) {
  vec4 s = $a.pixels;
  x.life = s.z;
  float ph = $time * $p.breatheSpeed + $a.jitter * 2.0 * $helper(pi)();
  vec3 home = vec3(s.xy, $p.relief * s.z + $p.breathe * sin(ph));
  float k = $p.assemble > 0.0 ? clamp(($time - $p.stagger * $a.jitter) / $p.assemble, 0.0, 1.0) : 1.0;
  float e = smoothstep(0.0, 1.0, k);
  vec3 dir = normalize(vec3(
    $helper(hash)(vec3($a.uv, 1.0)),
    $helper(hash)(vec3($a.uv, 2.0)),
    $helper(hash)(vec3($a.uv, 1.0 + 2.0))) * 2.0 - 1.0) * $helper(hash)(vec3($a.uv, 2.0 + 2.0));
  x.highlight = max(x.highlight, sin($helper(pi)() * e));
  return home + dir * $p.scatter * (1.0 - e);
}`,
});
