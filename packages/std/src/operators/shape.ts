import { p, type Ref } from '@flecker/core';
import { defineStdOperator, withDefinition } from '../std.js';

const def = /* @__PURE__ */ defineStdOperator({
  name: 'std/shape',
  params: {
    /** Radius passed to the shape. */
    radius: /* @__PURE__ */ p.float(1, { min: 0 }),
  },
  children: { shape: { kind: 'shape' } },
  glsl: /* glsl */ `
vec3 $fn(vec3 p, Attribs a, inout Extra x) {
  return $c.shape($p.radius, $time, $a.uv);
}`,
});

type Opts = { readonly radius?: number };

/**
 * Place particles on one shape of radius `radius` (FR-014). The shape's params live at
 * `….position.<i>.shape.<name>`.
 *
 * @example
 * ```ts
 * particles({ count: 20_000, position: pipe(shape(sphere()), scale(0.4, { of: 'minSide' })) })
 * ```
 */
export const shape = /* @__PURE__ */ withDefinition(
  def,
  <const S extends Ref<'shape'>>(s: S, opts: Opts = {}) => def({ ...opts, shape: s }),
);
