/**
 * Pointer physics
 *
 * Move the pointer through the cloud. The `spring` simulation gives each particle a velocity:
 * the pointer's path pushes it away and drags it along, and a damped spring pulls it home, so
 * it overshoots and settles the same way at any frame rate. Heavier particles (`massSpread`)
 * move less and later. `pointerTrail` records on a fixed clock (`every`) with a life no longer
 * than its ring. `displace` glows particles while they move (`speedHighlight`). Pointer
 * effects need a mouse or trackpad, and stay off with reduced motion.
 */
import { defineScene, draw, particles, pipe, signal, simulate, state, tier } from '@flecker/core';
import { depthPoint, displace, pointerTrail, scale, shape, sphere, spring } from '@flecker/std';

export default defineScene({
  name: 'examples/pointer-physics',
  seed: 16,
  particles: {
    main: particles({
      count: tier({ low: 12_000, medium: 20_000, high: 30_000 }),
      position: pipe(
        shape(sphere()),
        scale(0.42, { of: 'minSide' }),
        displace(state('spring'), { speedHighlight: 300 }),
      ),
    }),
  },
  signals: { pointer: pointerTrail({ size: 24, life: 24, every: 1 / 60 }) },
  state: {
    spring: simulate(
      'main',
      spring({ trail: signal('pointer'), frequency: 2.5, dampingRatio: 0.4, massSpread: 1 }),
    ),
  },
  passes: [
    draw('main', depthPoint({ color: '#FFFFFF', alpha: 0.5, size: 0.6, touchAccent: '#7AD7FF' })),
  ],
});
