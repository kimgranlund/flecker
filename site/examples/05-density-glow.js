/**
 * Density glow
 *
 * A `density` pass counts the set's particles into a small target first; `depthPoint` then
 * reads it as `x.density` and brightens points where many overlap, by `densityBoost`.
 */
import { defineScene, density, draw, particles, pipe, tier } from '@flecker/core';
import { braid, depthPoint, rotate, scale, shape } from '@flecker/std';

export default defineScene({
  name: 'examples/density-glow',
  seed: 5,
  particles: {
    main: particles({
      count: tier({ low: 15_000, medium: 25_000, high: 40_000 }),
      position: pipe(
        shape(braid({ knotP: 3, knotQ: 5, tube: 0.3 })),
        rotate({ spin: 0.2 }),
        scale(0.4, { of: 'minSide' }),
      ),
    }),
  },
  passes: [
    density('main', { size: 128, contribution: 0.06 }),
    draw(
      'main',
      depthPoint({ color: '#9FC3FF', alpha: 0.45, size: 0.6, densityBoost: 2, densityScale: 6 }),
    ),
  ],
});
