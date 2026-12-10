import { p, type Ref } from '@flecker/core';
import { polarLerp } from '../morphs.js';
import { defineStdOperator, withDefinition } from '../std.js';

const def = /* @__PURE__ */ defineStdOperator({
  name: 'std/sequence',
  params: {
    /** How long each shape is held before morphing to the next. */
    hold: /* @__PURE__ */ p.float(6, { min: 0, unit: 's' }),
    /** How long each morph to the next shape takes. */
    blend: /* @__PURE__ */ p.float(0.5, { min: 0, unit: 's' }),
    /** Easing curve applied to the morph's progress. */
    ease: /* @__PURE__ */ p.enum(['smoothstep', 'linear'], 'smoothstep'),
    /** Radius passed to every shape. */
    radius: /* @__PURE__ */ p.float(1, { min: 0 }),
  },
  children: {
    shapes: { kind: 'shape', many: true },
    morph: { kind: 'morph', default: /* @__PURE__ */ polarLerp() },
  },
  outputs: { from: 'int', to: 'int', k: 'float' },
  hooks: {
    // Step timing on the CPU (clock-timeline spec): hold each shape, then blend to the next.
    frame: ({ time, values, children }, out) => {
      const n = children.shapes ?? 1;
      const step = values.hold + values.blend;
      if (n < 2 || step <= 0) {
        out.from = 0;
        out.to = 0;
        out.k = 0;
        return;
      }
      const t = ((time % (step * n)) + step * n) % (step * n);
      const i = Math.min(Math.floor(t / step), n - 1);
      const local = t - i * step;
      const x = values.blend > 0 ? (local - values.hold) / values.blend : 0;
      // Clamp with -0, not 0: during the hold `k` is then a double (-0), as it is in the blend.
      // With the literal 0 V8 records integer-only feedback for the smoothstep and deopts the
      // hook when the first blend starts; unoptimised, it boxes doubles (ADR-0027, Q-016).
      let k = Math.min(Math.max(x, -0), 1);
      if (values.ease === 'smoothstep') k = k * k * (3 - 2 * k);
      out.from = i;
      out.to = (i + 1) % n;
      out.k = k;
    },
  },
  glsl: /* glsl */ `
vec3 $fn(vec3 p, Attribs a, inout Extra x) {
  vec3 f = $c.shapes($o.from, $p.radius, $time, $a.uv);
  if ($o.k <= 0.0) return f;
  vec3 g = $c.shapes($o.to, $p.radius, $time, $a.uv);
  return $c.morph(f, g, $o.k);
}`,
});

type Opts = {
  readonly hold?: number;
  readonly blend?: number;
  readonly ease?: 'smoothstep' | 'linear';
  readonly radius?: number;
  readonly morph?: Ref<'morph'>;
};

/**
 * Cycle through shapes: hold each for `hold` seconds, then morph to the next over `blend`
 * (FR-015, FR-016). The period is `shapes.length × (hold + blend)`. Shape params live at
 * `….position.<i>.shapes.<j>.<name>`.
 *
 * @example
 * ```ts
 * sequence([shell(), braid(), saddle(), lemniscate()], { hold: 6, blend: 0.5 })
 * ```
 */
export const sequence = /* @__PURE__ */ withDefinition(
  def,
  <const S extends readonly Ref<'shape'>[]>(shapes: S, opts: Opts = {}) => def({ ...opts, shapes }),
);
