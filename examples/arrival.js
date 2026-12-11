/**
 * Arrival
 *
 * `intro` moves each particle in from a field over `duration` seconds, centre first. The
 * globe arrives from `screenField`, particles spread over the canvas on a slow tide; the
 * ring arrives from a single `point` below it. `translate` sets the two side by side, and
 * `glowPoint` draws the ring as soft glows.
 */
import { defineScene, draw, particles, pipe, tier } from '@flecker/core';
import {
  depthPoint,
  glowPoint,
  intro,
  point,
  rotate,
  scale,
  screenField,
  shape,
  shell,
  sphere,
  translate,
} from '@flecker/std';

export default defineScene({
  name: 'examples/arrival',
  seed: 4,
  clock: { timeScale: 0.6 },
  particles: {
    globe: particles({
      count: tier({ low: 8000, medium: 14_000, high: 20_000 }),
      position: pipe(
        shape(sphere({ spin: 0.3 })),
        scale(0.24, { of: 'minSide' }),
        translate({ x: -120 }),
        intro(screenField({ tideAmp: 40 }), { delay: 0.5, duration: 2 }),
      ),
    }),
    ring: particles({
      count: tier({ low: 2000, medium: 3000, high: 4000 }),
      position: pipe(
        shape(shell({ coils: 0.2, height: 0.2 })),
        rotate({ x: 1.2, spin: -0.4 }),
        scale(0.22, { of: 'minSide' }),
        translate({ x: 140 }),
        intro(point({ y: -260 }), { delay: 1, duration: 2.5, order: 'random' }),
      ),
    }),
  },
  passes: [
    draw('globe', depthPoint({ color: '#FFFFFF', alpha: 0.55, size: 0.7 })),
    draw('ring', glowPoint({ color: '#FFC36B', alpha: 0.5, size: 4, fadeIn: 0 })),
  ],
});
