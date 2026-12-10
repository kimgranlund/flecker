// Portrait (gallery, docs/04-plans/showcase-plan.md): a face as a field of particles. The
// geometry comes from a photo baked offline by tools/bake-face.mjs into a map (tone, depth,
// sampling weight, cut-out mask). Particles fly in from a loose cloud, settle on the face's
// surface, and the head turns slowly so its relief shows; the pointer's path pushes particles
// aside and a spring swings them back (std/spring). The two plugins are this scene's own (`face/*`): pages register them, and load the
// map with `loadFaceMap` before the scene mounts or swaps in, as Wordmark does its font
// (ADR-0033). An original scene.
import {
  defineAttribute,
  defineOperator,
  defineScene,
  draw,
  p,
  particles,
  pipe,
  screen,
  signal,
  simulate,
  state,
  tier,
} from '@flecker/core';
import {
  backdrop,
  displace,
  hash,
  pointerTrail,
  ramp,
  rotateX,
  rotateY,
  scale,
  spring,
} from '@flecker/std';

/** A baked geometry map: RGBA bytes, R tone, G depth, B weight, A mask (tools/bake-face.mjs). */
export interface FaceMap {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8ClampedArray;
}

const maps = new Map<string, FaceMap>();

/**
 * Make a decoded map available to `face/points` under `url` (what `loadFaceMap` does once it
 * has decoded one); for maps built in code and for tests.
 *
 * @example
 * ```ts
 * addFaceMap('mem:dot', { width: 1, height: 1, data: new Uint8ClampedArray([200, 255, 255, 255]) });
 * ```
 */
export function addFaceMap(url: string, map: FaceMap): void {
  maps.set(url, map);
}

/**
 * Load a baked map so `face/points` can sample it at prepare time; `url` is the value of its
 * `map` param. Reads the bytes as stored, with no colour conversion. Loads once per URL.
 *
 * @example
 * ```ts
 * await loadFaceMap('face-map.png');
 * ```
 */
export async function loadFaceMap(url: string): Promise<FaceMap> {
  const known = maps.get(url);
  if (known) return known;
  const blob = await (await fetch(url)).blob();
  const bmp = await createImageBitmap(blob, {
    colorSpaceConversion: 'none',
    premultiplyAlpha: 'none',
  });
  const c = new OffscreenCanvas(bmp.width, bmp.height);
  const ctx = c.getContext('2d', { willReadFrequently: true }) as OffscreenCanvasRenderingContext2D;
  ctx.drawImage(bmp, 0, 0);
  const map = {
    width: bmp.width,
    height: bmp.height,
    data: ctx.getImageData(0, 0, c.width, c.height).data,
  };
  maps.set(url, map);
  return map;
}

// Depth slopes are packed two to a float, 12 bits each over ±SLOPE: exact in a 32-bit float.
const SLOPE = 8;
const Q = 4095;

/**
 * Per particle, from the map loaded for `map`: x, y in map heights from the centre (y up);
 * then depth (0 at the edge … 1 nearest) and tone (0 … 1) packed into z as
 * `round(depth·255)·256 + round(tone·255)`; then the depth's slope along x and y (in depth per
 * map height, y up, clamped to ±8) packed into w as `qy·4096 + qx`, each `q` 0 … 4095.
 * `face/pose` unpacks them; the slope gives the surface normal for its light. Pixels are
 * drawn in proportion to their weight, then jittered inside the pixel. Every point is 0 until
 * the map has loaded.
 *
 * @example
 * ```ts
 * attributes: { face: facePoints({ map: 'face-map.png' }) }
 * ```
 */
export const facePoints = defineAttribute({
  name: 'face/points',
  size: 4,
  params: {
    map: p.text('face-map.png', { description: 'URL of a map loaded with loadFaceMap' }),
    jitter: p.float(0.9, { min: 0, unit: 'px', description: 'Spread inside a map pixel' }),
    edge: p.float(0.04, { min: 0, max: 1, description: 'Extra weight at the silhouette' }),
  },
  generate(count, rng, v) {
    const map = maps.get(v.map);
    // The page loads the map before the scene (loadFaceMap); without it, no face.
    if (!map) return new Float32Array(count * 4);
    const { width: W, height: H, data } = map;
    const cdf = new Float64Array(W * H);
    let total = 0;
    for (let i = 0; i < W * H; i++) {
      if ((data[i * 4 + 3] as number) > 127) {
        const depth = (data[i * 4 + 1] as number) / 255;
        total += (data[i * 4 + 2] as number) / 255 + v.edge * Math.max(0, 0.25 - depth);
      }
      cdf[i] = total;
    }
    const out = new Float32Array(count * 4);
    if (total === 0) return out;
    for (let n = 0; n < count; n++) {
      const r = rng() * total;
      let lo = 0;
      let hi = W * H - 1;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if ((cdf[mid] as number) < r) lo = mid + 1;
        else hi = mid;
      }
      const x = lo % W;
      const y = (lo / W) | 0;
      out[n * 4] = (x + 0.5 + (rng() - 0.5) * v.jitter - W / 2) / H;
      out[n * 4 + 1] = (H / 2 - (y + 0.5 + (rng() - 0.5) * v.jitter)) / H;
      out[n * 4 + 2] = (data[lo * 4 + 1] as number) * 256 + (data[lo * 4] as number);
      // Central differences over ±s pixels; outside the cut-out the depth is 0.
      const s = 3;
      const depthAt = (px: number, py: number) => {
        const cx = Math.min(W - 1, Math.max(0, px));
        const cy = Math.min(H - 1, Math.max(0, py));
        const j = (cy * W + cx) * 4;
        return (data[j + 3] as number) > 127 ? (data[j + 1] as number) / 255 : 0;
      };
      const gx = ((depthAt(x + s, y) - depthAt(x - s, y)) / (2 * s)) * H;
      const gy = ((depthAt(x, y - s) - depthAt(x, y + s)) / (2 * s)) * H;
      const pack = (g: number) =>
        Math.round(((Math.min(SLOPE, Math.max(-SLOPE, g)) + SLOPE) / (2 * SLOPE)) * Q);
      out[n * 4 + 3] = pack(gy) * 4096 + pack(gx);
    }
    return out;
  },
});

/**
 * Places each particle on the face, turns the head, and assembles it from a cloud. Output is
 * in map heights; follow with `scale`. Writes the tone to `x.life`, so `std/ramp` with
 * `by: 'life'` colours by it. With `contourSpacing` above 0 the face is sliced into lines of
 * equal depth as seen after the turn: points on a line set `x.highlight` (use the look's
 * `glint`), points between dim to `contourFloor`. With `light` above 0, a light swings across
 * the face at `lightSpeed` and shades it by the surface normal (from the packed slope):
 * lit planes brighten, the far side falls to `ambient`.
 *
 * @example
 * ```ts
 * pipe(facePose({ turn: 0.3 }), scale(0.8, { of: 'height' }))
 * ```
 */
export const facePose = defineOperator({
  name: 'face/pose',
  params: {
    depth: p.float(0.22, { min: 0, description: 'Relief, in map heights' }),
    pivot: p.float(0.45, { min: 0, max: 1, description: 'Turn about this depth' }),
    turn: p.float(0.38, { unit: 'rad', description: 'How far the head turns each way' }),
    nod: p.float(0.07, { unit: 'rad' }),
    speed: p.float(0.32, { unit: 'rad', description: 'Turn speed, rad/s' }),
    perspective: p.float(0.6, { min: 0, max: 2 }),
    assemble: p.float(3.2, { min: 0.01, unit: 's' }),
    scatter: p.float(1.1, { min: 0 }),
    shimmer: p.float(0.004, { min: 0, description: 'Slow drift, in map heights' }),
    contourSpacing: p.float(0, {
      min: 0,
      description: 'Depth between contour lines, in map heights; 0 turns contours off',
    }),
    contourWidth: p.float(0.2, {
      min: 0.01,
      max: 1,
      description: 'Line width, a share of the spacing',
    }),
    contourFloor: p.float(0.08, { min: 0, max: 1, description: 'Brightness between the lines' }),
    contourDrift: p.float(0.006, { description: 'Lines travel through the depth, map heights/s' }),
    light: p.float(0, { min: 0, max: 1, description: 'How much a moving light shades the face' }),
    lightSpeed: p.float(0.22, { unit: 'rad', description: 'Light sweep, rad/s' }),
    lightSweep: p.float(1.3, { min: 0, description: 'How far the light swings to each side' }),
    lightLift: p.float(0.45, { description: 'Light height: above 0 lights from above' }),
    ambient: p.float(0.12, { min: 0, max: 1, description: 'Light in the shadows' }),
  },
  attributes: { face: facePoints() },
  requires: [hash, rotateX, rotateY],
  glsl: /* glsl */ `
vec3 $fn(vec3 p, Attribs a, inout Extra x) {
  vec4 f = $a.face;
  float zi = floor(f.z / 256.0 + 0.001);
  float depth = zi / 255.0;
  float tone = (f.z - zi * 256.0) / 255.0;
  float gyq = floor(f.w / 4096.0 + 0.0001);
  vec2 slope = (vec2(f.w - gyq * 4096.0, gyq) / 4095.0 * 2.0 - 1.0) * 8.0;
  vec3 q = vec3(f.x, f.y, (depth - $p.pivot) * $p.depth);
  float ph = $time * 0.9 + $a.jitter * 6.2831853;
  q += $p.shimmer * vec3(sin(ph), cos(ph * 1.3), sin(ph * 0.7));
  float yaw = $p.turn * sin($time * $p.speed);
  float pitch = $p.nod * sin($time * $p.speed * 0.71 + 1.3);
  q = $helper(rotateY)(q, yaw);
  q = $helper(rotateX)(q, pitch);
  // The surface normal from the slope, turned with the head, lit by a light that swings
  // slowly from side to side in front of the face.
  vec3 nrm = normalize(vec3(-slope * $p.depth, 1.0));
  nrm = $helper(rotateX)($helper(rotateY)(nrm, yaw), pitch);
  float la = $time * $p.lightSpeed;
  vec3 L = normalize(vec3(sin(la) * $p.lightSweep, $p.lightLift, 1.0));
  float lit = $p.ambient + (1.0 - $p.ambient) * max(dot(nrm, L), 0.0);
  float shade = mix(1.0, lit * 1.35, $p.light);
  q.xy *= 1.0 / max(0.2, 1.0 - q.z * $p.perspective);
  vec3 dir = vec3(
    $helper(hash)(vec3(f.xy, 1.0)),
    $helper(hash)(vec3(f.xy, 2.0)),
    $helper(hash)(vec3(f.xy, 3.0))) * 2.0 - 1.0;
  float start = $a.jitter * $p.assemble * 0.45;
  float k = smoothstep(0.0, 1.0, clamp(($time - start) / ($p.assemble * 0.55), 0.0, 1.0));
  x.life = clamp(tone * shade, 0.0, 1.0);
  x.intro = mix(0.15, 1.0, k) * mix(1.0, min(shade, 1.0), $p.light);
  // Contours: slices at equal depth as seen now (after the turn), so the lines stay put in
  // space and slide over the face as it turns. Points between them dim to contourFloor;
  // points on a line light up through x.highlight.
  if ($p.contourSpacing > 0.0) {
    float c = fract((q.z - $time * $p.contourDrift) / $p.contourSpacing);
    float onLine = 1.0 - smoothstep(0.0, $p.contourWidth * 0.5, min(c, 1.0 - c));
    x.intro *= mix($p.contourFloor, 1.0, onLine);
    x.highlight = max(x.highlight, onLine * k * shade);
  }
  return mix(dir * $p.scatter, q, k);
}`,
});

/**
 * Portrait. Paths: `particles.face.attributes.face.*` (sampling),
 * `particles.face.position.0.*` (relief, turn, assembly), `passes.1.look.*` (colour),
 * `state.spring.*` (the pointer spring).
 *
 * @example
 * ```ts
 * import portrait, { facePoints, facePose, loadFaceMap } from './scenes/portrait.ts';
 * registry.register(facePoints);
 * registry.register(facePose);
 * await loadFaceMap('face-map.png');
 * createPlayer(document.querySelector('canvas'), portrait);
 * ```
 */
const portrait = defineScene({
  name: 'showcase/portrait',
  seed: 7,
  particles: {
    face: particles({
      count: tier({ low: 60_000, medium: 110_000, high: 180_000 }),
      attributes: { face: facePoints({ map: 'face-map.png' }) },
      position: pipe(
        facePose({
          depth: 0.15,
          turn: 0.1,
          nod: 0.02,
          contourSpacing: 0.025,
          contourWidth: 0.08,
          contourFloor: 0.14,
          light: 0.15,
          lightSpeed: 0.15,
          lightSweep: 2.2,
          lightLift: 0.35,
          ambient: 0.04,
        }),
        scale(0.8, { of: 'height' }),
        displace(state('spring'), { speedHighlight: 300 }),
      ),
    }),
  },
  signals: { pointer: pointerTrail({ size: 24, life: 24, every: 1 / 60, speedGain: 1e4 }) },
  state: {
    spring: simulate(
      'face',
      spring({ trail: signal('pointer'), falloff: 0.07, frequency: 2.5, dampingRatio: 0.5 }),
    ),
  },
  passes: [
    screen(backdrop({ inner: '#11141C', outer: '#030406', radius: 0.85, falloff: 1.2 })),
    draw(
      'face',
      ramp({
        by: 'life',
        from: '#0A0F1C',
        mid: '#7F95BD',
        to: '#FFF3E2',
        midAt: 0.5,
        alpha: 0.26,
        size: 0.85,
        sizeFrom: 0.7,
        sizeTo: 1.15,
        softness: 0.22,
        glint: 2.6,
      }),
    ),
  ],
});

export default portrait;
