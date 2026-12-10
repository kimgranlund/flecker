// A custom look for the M6 demos: flat points of one colour. JSON scenes name it as
// `demo/tint`, so pages register it before loading them (FR-063, FR-071).
import { defineLook, p } from '@flecker/core';

export const tint = defineLook({
  name: 'demo/tint',
  params: {
    color: p.color('#9ad1ff'),
    size: p.float(2, { min: 0, unit: 'px' }),
    alpha: p.float(0.8, { min: 0, max: 1 }),
  },
  vertex: 'float $fn(vec3 w, Attribs a, Extra x, out float depth) { depth = 0.5; return $p.size; }',
  fragment: `
vec4 $fn(vec2 c, float depth, float jitter, Extra x) {
  float m = step(dot(c, c), 1.0) * $p.alpha;
  return vec4($p.color * m, m);
}`,
});
