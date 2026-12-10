import { p, type Rng } from '@flecker/core';
import { hash, pi } from '../helpers.js';
import { defineStdAttribute, defineStdOperator } from '../std.js';

/** Ink pixels of `word` in `font`, as x, y in em from the word's centre (y up). */
function ink(word: string, font: string, px: number): Float32Array {
  const make = (w: number, h: number) =>
    typeof OffscreenCanvas !== 'undefined'
      ? new OffscreenCanvas(w, h)
      : typeof document !== 'undefined'
        ? Object.assign(document.createElement('canvas'), { width: w, height: h })
        : null;
  const probe = make(1, 1)?.getContext('2d') as CanvasRenderingContext2D | null | undefined;
  if (!probe || !word) return new Float32Array(0);
  const full = `${font.replace('{px}', `${px}px`)}`;
  probe.font = full;
  const w = Math.max(1, Math.ceil(probe.measureText(word).width + px * 0.2));
  const h = Math.ceil(px * 1.6);
  const ctx = make(w, h)?.getContext('2d', { willReadFrequently: true }) as
    | CanvasRenderingContext2D
    | null
    | undefined;
  if (!ctx) return new Float32Array(0);
  ctx.font = full;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fff';
  ctx.fillText(word, w / 2, h / 2);
  const data = ctx.getImageData(0, 0, w, h).data;
  const out: number[] = [];
  let minY = h;
  let maxY = 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if ((data[(y * w + x) * 4 + 3] as number) >= 128) {
        out.push(x + 0.5, y + 0.5);
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
  // Centre on the ink's vertical middle, so caps and lowercase sit alike; em units, y up.
  const cy = (minY + maxY + 1) / 2;
  const pts = new Float32Array(out.length);
  for (let i = 0; i < out.length; i += 2) {
    pts[i] = ((out[i] as number) - w / 2) / px;
    pts[i + 1] = (cy - (out[i + 1] as number)) / px;
  }
  return pts;
}

/**
 * Two words of `text` (a space-separated list, wrapping round: word `2 × pair` and the next)
 * rendered in `font` (a CSS font with `{px}` for the size, e.g. `700 {px} "Paper Mono"`) at
 * `px` pixels a em, sampled per particle (FR-101): each particle takes a seeded random ink
 * pixel of each word, moved by up to `jitter` px, so any count fills the word (ADR-0033).
 * `xy` is the first word, `zw` the second, in em from the word's centre, y up. Runs at prepare
 * time on the main thread: the page must have loaded the font first, or the canvas falls back
 * to another one. Without a 2D canvas (in Node) every point is 0.
 *
 * @example
 * ```ts
 * attributes: { textA: textPoints({ text: 'FLOW FORM', pair: 0 }) }
 * ```
 */
export const textPoints = /* @__PURE__ */ defineStdAttribute({
  name: 'std/textPoints',
  size: 4,
  params: {
    /** Space-separated words to sample; the list wraps round to fill both slots. */
    text: /* @__PURE__ */ p.text('FLECKER'),
    /** CSS font for the words, with `{px}` where the size goes. */
    font: /* @__PURE__ */ p.text('700 {px} sans-serif'),
    /** Which two words to take: word `2 × pair` and the next. */
    pair: /* @__PURE__ */ p.int(0, { min: 0, max: 1 }),
    /** Pixel size the words are drawn at for sampling; larger is finer. */
    px: /* @__PURE__ */ p.int(120, { min: 8, max: 400 }),
    /** Random offset of each particle from its ink pixel, in drawn pixels. */
    jitter: /* @__PURE__ */ p.float(0.8, { min: 0, unit: 'px' }),
  },
  generate(count, rng: Rng, v) {
    const words = v.text.trim().split(/\s+/).filter(Boolean);
    const out = new Float32Array(count * 4);
    if (words.length === 0) return out;
    for (let slot = 0; slot < 2; slot++) {
      const word = words[(v.pair * 2 + slot) % words.length] as string;
      const pts = ink(word, v.font, v.px);
      const n = pts.length / 2;
      if (n === 0) continue;
      const j = v.jitter / v.px;
      for (let i = 0; i < count; i++) {
        const k = Math.floor(rng() * n) * 2;
        out[i * 4 + slot * 2] = (pts[k] as number) + (rng() - 0.5) * j;
        out[i * 4 + slot * 2 + 1] = (pts[k + 1] as number) + (rng() - 0.5) * j;
      }
    }
    return out;
  },
});

/**
 * Particles that settle into a word, breathe, then come apart and gather into the next
 * (FR-101): four word slots from `textA` (words 1–2) and `textB` (words 3–4), both
 * `std/textPoints`; give both the same `text` and `pair` 0 and 1, and a list of 1–4 words
 * wraps round to fill the slots. Each word holds `hold` seconds, then the next forms over
 * `blend` seconds while the points fly up to `scatter` em apart into a ball and turn by up
 * to `swirl` radians about the centre. `breathe` em of slow
 * motion in depth, at `breatheSpeed` rad/s, keeps a held word alive. Output is in em;
 * follow with `scale`. Writes the transition (0 to 1 and back) to `x.highlight`. Ignores the
 * incoming position.
 *
 * @example
 * ```ts
 * pipe(text({ hold: 3 }), scale(0.16, { of: 'width' }))
 * ```
 */
export const text = /* @__PURE__ */ defineStdOperator({
  name: 'std/text',
  params: {
    /** Seconds each word holds before the next starts to form. */
    hold: /* @__PURE__ */ p.float(3, { min: 0, unit: 's' }),
    /** Seconds the change from one word to the next takes. */
    blend: /* @__PURE__ */ p.float(1.6, { min: 0.01, unit: 's' }),
    /** How far points fly apart mid-change, in em. */
    scatter: /* @__PURE__ */ p.float(0.9, { min: 0 }),
    /** Peak turn about the centre mid-change, in radians, varied per particle. */
    swirl: /* @__PURE__ */ p.float(1.2, { unit: 'rad' }),
    /** Depth of the slow motion that keeps a held word alive, in em. */
    breathe: /* @__PURE__ */ p.float(0.05, { min: 0 }),
    /** Speed of the breathing motion, in radians per second. */
    breatheSpeed: /* @__PURE__ */ p.float(0.8, { unit: 'rad' }),
  },
  attributes: {
    textA: /* @__PURE__ */ textPoints({ pair: 0 }),
    textB: /* @__PURE__ */ textPoints({ pair: 1 }),
  },
  requires: [hash, pi],
  glsl: /* glsl */ `
vec3 $fn(vec3 p, Attribs a, inout Extra x) {
  float slots = 2.0 + 2.0;
  float period = $p.hold + $p.blend;
  float c = $time / period;
  float k = mod(floor(c), slots);
  float m = smoothstep($p.hold, period, fract(c) * period);
  float n = mod(k + 1.0, slots);
  vec4 A = $a.textA;
  vec4 B = $a.textB;
  vec2 from = k < 0.5 ? A.xy : (k < 2.0 - 0.5 ? A.zw : (k < 2.0 + 0.5 ? B.xy : B.zw));
  vec2 to = n < 0.5 ? A.xy : (n < 2.0 - 0.5 ? A.zw : (n < 2.0 + 0.5 ? B.xy : B.zw));
  float e = m * m * (1.0 + 2.0 * (1.0 - m));
  vec3 dir = normalize(vec3(
    $helper(hash)(vec3($a.uv, 1.0)),
    $helper(hash)(vec3($a.uv, 2.0)),
    $helper(hash)(vec3($a.uv, 1.0 + 2.0))) * 2.0 - 1.0) * $helper(hash)(vec3($a.uv, 2.0 + 2.0));
  float bump = sin($helper(pi)() * m);
  x.highlight = max(x.highlight, bump);
  float ph = $time * $p.breatheSpeed + $a.jitter * 2.0 * $helper(pi)();
  vec3 q = vec3(mix(from, to, e), $p.breathe * sin(ph)) + dir * bump * $p.scatter;
  float an = $p.swirl * bump * (0.5 + $a.jitter);
  float co = cos(an), si = sin(an);
  return vec3(co * q.x - si * q.y, si * q.x + co * q.y, q.z);
}`,
});
