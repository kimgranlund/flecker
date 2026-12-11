/**
 * Your own operator
 *
 * A plugin of your own is a `define*` call with typed params and a GLSL function. This
 * operator reads three signals: it lifts the sphere as the page scrolls (`scroll`), draws
 * particles towards the pointer while a button is down (`pointer`), and measures both
 * against the canvas height (`viewport`). Scroll the page, then press and drag on the canvas.
 */
import { defineOperator, defineScene, draw, p, particles, pipe, signal, tier } from '@flecker/core';
import { flatPoint, pointer, scale, scroll, shape, sphere, viewport } from '@flecker/std';

const lean = defineOperator({
  name: 'docs/lean',
  stage: 'clip',
  params: {
    lift: p.float(0.3, { min: 0 }),
    pull: p.float(0.4, { min: 0, max: 1 }),
  },
  children: {
    scroll: { kind: 'signal', type: 'std/scroll' },
    mouse: { kind: 'signal', type: 'std/pointer' },
    view: { kind: 'signal', type: 'std/viewport' },
  },
  glsl: /* glsl */ `
vec3 $fn(vec3 s, Attribs a, inout Extra x) {
  float h = $s.view.size.y;
  s.y += ($s.scroll.progress - 0.5) * $p.lift * h;
  vec2 d = $s.mouse.pos - s.xy;
  s.xy += d * $p.pull * $s.mouse.down * exp(-dot(d, d) / (0.05 * h * h));
  return s;
}`,
});

export default defineScene({
  name: 'examples/your-own-operator',
  seed: 12,
  particles: {
    main: particles({
      count: tier({ low: 8000, medium: 12_000, high: 18_000 }),
      position: pipe(
        shape(sphere({ spin: 0.25 })),
        scale(0.3, { of: 'minSide' }),
        lean({ scroll: signal('scroll'), mouse: signal('mouse'), view: signal('view') }),
      ),
    }),
  },
  signals: { scroll: scroll(), mouse: pointer(), view: viewport() },
  passes: [draw('main', flatPoint({ color: '#F2C14E', alpha: 0.8, size: 1.6 }))],
});
