import { p, type Ref, random } from '@flecker/core';
import { defineStdOperator, withDefinition } from '../std.js';

type Order = 'center-out' | 'random' | 'linear' | 'custom';

const def = /* @__PURE__ */ defineStdOperator({
  name: 'std/intro',
  params: {
    /** Scene time before the intro phase starts. */
    delay: /* @__PURE__ */ p.float(0, { min: 0, unit: 's' }),
    /** Length of the intro phase. */
    duration: /* @__PURE__ */ p.float(1, { min: 0, unit: 's' }),
    /** Which particles arrive first: by distance from centre, randomly, by index, or `introOrder`. */
    order: /* @__PURE__ */ p.enum(['center-out', 'random', 'linear', 'custom'], 'center-out'),
    /** Share of the intro over which arrivals are staggered by order; 0 arrives together. */
    orderSpread: /* @__PURE__ */ p.float(0.6, { min: 0, max: 0.95 }),
  },
  children: { field: { kind: 'operator' } },
  attributes: { introOrder: /* @__PURE__ */ random() },
  outputs: { last: 'float' },
  hooks: {
    phases: (v) => ({ intro: { delay: v.delay, duration: v.duration } }),
    frame: ({ count }, out) => {
      out.last = Math.max(count - 1, 1);
    },
  },
  glsl: /* glsl */ `
vec3 $fn(vec3 p, Attribs a, inout Extra x) {
  float o = $a.introOrder;
  if ($p.order == 0) o = clamp(length(p) / ($view.z * 0.5), 0.0, 1.0);
  else if ($p.order == 2) o = $a.index / $o.last;
  float local = clamp(($phase(intro) - $p.orderSpread * o) / (1.0 - $p.orderSpread), 0.0, 1.0);
  float k = smoothstep(0.0, 1.0, local);
  vec3 from = $c.field(p, a, x);
  x.intro = k;
  return mix(from, p, k);
}`,
});

type Opts = {
  readonly delay?: number;
  readonly duration?: number;
  readonly order?: Order;
  readonly orderSpread?: number;
};

/**
 * Bring particles in from a start `field` (an operator, such as `screenField`) over the
 * set's `intro` phase, then hand over to the rest of the pipe (FR-042). `order` picks who
 * arrives first: `center-out` by distance from the centre, `random`, `linear` by index, or
 * `custom` from the set's own `introOrder` attribute. Sets `Extra.intro` 0→1 for looks.
 *
 * @example
 * ```ts
 * pipe(sequence(shapes), scale(0.48, { of: 'minSide' }), intro(screenField(), { delay: 2.8, duration: 1.2 }))
 * ```
 */
export const intro = /* @__PURE__ */ withDefinition(
  def,
  <const F extends Ref<'operator'>>(field: F, opts: Opts = {}) => def({ ...opts, field }),
);
