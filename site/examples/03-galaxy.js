/**
 * A galaxy over a backdrop
 *
 * `shape` places particles on one shape: here `galaxy`, a spiral with a bulge. `ramp` colours
 * each point by its distance from the centre, and a `screen` pass fills the canvas with a
 * radial `backdrop` layer before the stars are drawn.
 */
import { defineScene, draw, particles, pipe, screen, tier } from '@flecker/core';
import { backdrop, galaxy, ramp, rotate, scale, shape } from '@flecker/std';

export default defineScene({
  name: 'examples/galaxy',
  seed: 7,
  particles: {
    stars: particles({
      count: tier({ low: 15_000, medium: 25_000, high: 40_000 }),
      position: pipe(
        shape(galaxy({ arms: 3, wind: 4.5 })),
        rotate({ x: -1.0, z: 0.3 }),
        scale(0.46, { of: 'minSide' }),
      ),
    }),
  },
  passes: [
    screen(backdrop({ inner: '#171127', outer: '#040408', radius: 0.75 })),
    draw(
      'stars',
      ramp({
        by: 'radius',
        extent: 0.46,
        from: '#FFF1D6',
        mid: '#FF9AA8',
        to: '#7FA2FF',
        size: 1.4,
      }),
    ),
  ],
});
