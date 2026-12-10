import { p, type Rng } from '@flecker/core';
import { hash } from '../helpers.js';
import { cached } from '../sources/cache.js';
import { parsePath, samplePath } from '../sources/path.js';
import { defineStdAttribute, defineStdOperator } from '../std.js';

/**
 * Particles laid along SVG path data, evenly by length (FR-105, ADR-0038): inline `d` in the
 * units of `viewBox`, or `src`, the URL of an `.svg` file whose paths and basic shapes are
 * used (it wins over `d`). `xy` is in viewBox heights from its centre, y up; `z` the
 * particle's position along the whole drawing, 0–1 in document order; `w` its subpath's
 * index over the last index. `jitter` spreads points across the stroke. A `src` needs
 * `await loadSources(scene)` from `@flecker/std/sources` first, as images do; inline `d` needs
 * nothing and samples in Node too.
 *
 * @example
 * ```ts
 * attributes: { line: pathPoints({ d: 'M10 80 C40 10 65 10 95 80', viewBox: '0 0 100 100' }) }
 * ```
 */
export const pathPoints = /* @__PURE__ */ defineStdAttribute({
  name: 'std/pathPoints',
  size: 4,
  params: {
    /** SVG path data: every command, absolute or relative. */
    d: /* @__PURE__ */ p.text('M50 10A40 40 0 1 1 49.99 10Z', { maxLength: 16_777_216 }),
    /** The frame of `d`: min x, min y, width and height, as in an SVG `viewBox`. */
    viewBox: /* @__PURE__ */ p.text('0 0 100 100'),
    /** URL of an `.svg` file to take the paths from instead of `d`. */
    src: /* @__PURE__ */ p.text('', { maxLength: 16_777_216 }),
    /** Random spread of each particle across the stroke, in path units. */
    jitter: /* @__PURE__ */ p.float(0, { min: 0 }),
  },
  generate(count, rng: Rng, v) {
    let d: string = v.d;
    let box = v.viewBox
      .trim()
      .split(/[\s,]+/)
      .map(Number);
    if (v.src) {
      if (typeof document === 'undefined') return new Float32Array(count * 4);
      const s = cached('path', v.src);
      d = s.d as string;
      box = s.viewBox as unknown as number[];
    }
    if (box.length !== 4 || !box.every(Number.isFinite) || !(box[3] as number))
      throw new Error(`viewBox "${v.viewBox}" is not four numbers with a height`);
    return samplePath(parsePath(d), box as [number, number, number, number], count, rng, v.jitter);
  },
});

/**
 * A drawing that draws itself on (FR-105, ADR-0038): a pen runs along `line`, a
 * `std/pathPoints` the set must give, in document order over `draw` seconds; particles
 * behind it show, those ahead are hidden (`x.intro` 0, which looks multiply into alpha).
 * The drawing holds `hold` seconds, then with `loop` it lets go over `release` seconds,
 * each particle drifting up to `drift` viewBox heights as it fades, and starts again.
 * Writes the arc position to `x.life`, for `std/ramp` with `by: 'life'`, and the pen's last
 * `tip` of the drawing to `x.highlight`, for `glint`. Output is in viewBox heights from the
 * centre; follow with `scale`. Ignores the incoming position.
 *
 * @example
 * ```ts
 * particles({
 *   attributes: { line: pathPoints({ src: '/art/fern.svg' }) },
 *   position: pipe(path({ draw: 4 }), scale(0.8, { of: 'height' })),
 * })
 * ```
 */
export const path = /* @__PURE__ */ defineStdOperator({
  name: 'std/path',
  params: {
    /** Seconds the pen takes over the whole drawing; 0 shows it at once. */
    draw: /* @__PURE__ */ p.float(3, { min: 0, unit: 's' }),
    /** Seconds the finished drawing holds before it lets go. */
    hold: /* @__PURE__ */ p.float(2, { min: 0, unit: 's' }),
    /** Seconds the drawing takes to drift apart and fade. */
    release: /* @__PURE__ */ p.float(1.2, { min: 0, unit: 's' }),
    /** Draw, hold and let go again and again; off, the drawing stays once drawn. */
    loop: /* @__PURE__ */ p.bool(true),
    /** Share of the drawing behind the pen that glints, 0–1. */
    tip: /* @__PURE__ */ p.float(0.03, { min: 0, max: 1 }),
    /** How far particles drift as the drawing lets go, in viewBox heights. */
    drift: /* @__PURE__ */ p.float(0.08, { min: 0 }),
  },
  // By name only, so this operator's size leaves out the parser (NFR-011).
  attributes: { line: { kind: 'attribute', name: 'std/pathPoints', params: {} } },
  requires: [hash],
  glsl: /* glsl */ `
vec3 $fn(vec3 p, Attribs a, inout Extra x) {
  vec4 s = $a.line;
  float period = $p.draw + $p.hold + $p.release;
  float t = $p.loop && period > 0.0 ? mod($time, period) : $time;
  float pen = $p.draw > 0.0 ? clamp(t / $p.draw, 0.0, 1.0) : 1.0;
  float gone = $p.loop && $p.release > 0.0 ? clamp((t - $p.draw - $p.hold) / $p.release, 0.0, 1.0) : 0.0;
  float on = step(s.z, pen);
  x.life = s.z;
  x.intro *= on * (1.0 - gone);
  x.highlight = max(x.highlight, pen < 1.0 && $p.tip > 0.0 ? on * (1.0 - smoothstep(0.0, $p.tip, pen - s.z)) : 0.0);
  vec3 dir = vec3(
    $helper(hash)(vec3($a.uv, 1.0)),
    $helper(hash)(vec3($a.uv, 2.0)),
    $helper(hash)(vec3($a.uv, 1.0 + 2.0))) * 2.0 - 1.0;
  return vec3(s.xy, 0.0) + dir * $p.drift * gone;
}`,
});
