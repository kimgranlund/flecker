import { p } from '@flecker/core';
import { defineStdOperator, withDefinition } from '../std.js';

type Of = 'none' | 'minSide' | 'maxSide' | 'width' | 'height';

const def = /* @__PURE__ */ defineStdOperator({
  name: 'std/scale',
  params: {
    /** Multiplier applied to positions, times the chosen canvas dimension. */
    factor: /* @__PURE__ */ p.float(1),
    /** Canvas dimension in CSS px that `factor` is multiplied by; `none` uses 1. */
    of: /* @__PURE__ */ p.enum(['none', 'minSide', 'maxSide', 'width', 'height'], 'none'),
  },
  outputs: { s: 'float' },
  hooks: {
    frame: ({ values, view }, out) => {
      const of = values.of as Of;
      const base =
        of === 'minSide'
          ? view.minSide
          : of === 'maxSide'
            ? Math.max(view.width, view.height)
            : of === 'width'
              ? view.width
              : of === 'height'
                ? view.height
                : 1;
      out.s = values.factor * base;
    },
  },
  glsl: 'vec3 $fn(vec3 p, Attribs a, inout Extra x) { return p * $o.s; }',
});

/**
 * Scale positions by `factor`, optionally times a canvas dimension in CSS px, so a unit
 * shape fills a share of the viewport (ADR-0005).
 *
 * @example
 * ```ts
 * pipe(sequence([shell(), braid()]), scale(0.48, { of: 'minSide' }))
 * ```
 */
export const scale = /* @__PURE__ */ withDefinition(
  def,
  (factor: number, opts: { readonly of?: Of } = {}) => def({ ...opts, factor }),
);
