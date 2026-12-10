import { defineLook, defineScene, defineShape, draw, p, particles, pipe } from '@flecker/core';
import { rotate, scale, shape } from '@flecker/std';
import { mount } from '@flecker/vanilla';
import { ready } from './check.js';

// #region shape
// A shape maps a particle to a point: r is the radius (1 for unit size), t the scene time
// in seconds, uv two numbers in 0–1 that tell particles apart.
export const knot = defineShape({
  name: 'guide/knot',
  params: {
    p: p.float(2, { min: 1 }),
    q: p.float(3, { min: 1 }),
    tube: p.float(0.18, { min: 0 }),
  },
  glsl: /* glsl */ `
vec3 $fn(float r, float t, vec2 uv) {
  float s = uv.x * 6.2831853;
  float k = r / (1.5 + $p.tube);
  vec3 c = k * vec3((1.0 + 0.5 * cos($p.q * s)) * cos($p.p * s),
                    (1.0 + 0.5 * cos($p.q * s)) * sin($p.p * s),
                    0.5 * sin($p.q * s));
  float b = uv.y * 6.2831853;
  return c + k * $p.tube * vec3(cos(b) * cos(s), cos(b) * sin(s), sin(b));
}`,
});
// #endregion

// #region look
// A look sizes each point (vertex) and colours its pixels (fragment). Colours are linear
// and premultiplied; authors still write sRGB hex in params.
export const ring = defineLook({
  name: 'guide/ring',
  params: {
    color: p.color('#9ee6cf'),
    size: p.float(5, { min: 0, unit: 'px' }),
    width: p.float(0.35, { min: 0, max: 1 }),
  },
  vertex: /* glsl */ `
float $fn(vec3 w, Attribs a, Extra x, out float depth) {
  depth = 0.5;
  return $p.size;
}`,
  fragment: /* glsl */ `
vec4 $fn(vec2 c, float depth, float jitter, Extra x) {
  float d = length(c);
  float m = step(1.0 - $p.width, d) * step(d, 1.0) * 0.8;
  return vec4($p.color * m, m);
}`,
});
// #endregion

// #region scene
const scene = defineScene({
  name: 'guide/knot',
  particles: {
    main: particles({
      count: 6000,
      position: pipe(
        shape(knot({ q: 5 })),
        rotate({ x: 0.5, spin: 0.2 }),
        scale(0.4, { of: 'minSide' }),
      ),
    }),
  },
  passes: [draw('main', ring({ size: 6 }))],
});
// #endregion

export default async function run(stage) {
  const hero = mount(stage, scene);
  try {
    await ready(hero.player);
  } catch (err) {
    hero.unmount();
    throw err;
  }
  return () => hero.unmount();
}
