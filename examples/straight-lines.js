/**
 * Straight-line morphs
 *
 * The same `sequence`, with the `linear` morph: each particle travels in a straight line
 * from one shape to the next, where `polarLerp` swings round the centre. `rotate` tilts the
 * pair and spins it, and `flatPoint` draws every point the same size and colour.
 */
import { defineScene, draw, particles, pipe, tier } from '@flecker/core';
import { flatPoint, linear, rotate, scale, sequence, shell, sphere } from '@flecker/std';

export default defineScene({
  name: 'examples/straight-lines',
  seed: 2,
  particles: {
    main: particles({
      count: tier({ low: 8000, medium: 14_000, high: 20_000 }),
      position: pipe(
        sequence([sphere(), shell({ coils: 0.5 })], { hold: 2, blend: 1.5, morph: linear() }),
        rotate({ x: 0.4, spin: 0.3 }),
        scale(0.38, { of: 'minSide' }),
      ),
    }),
  },
  passes: [draw('main', flatPoint({ color: '#7FD1B9', alpha: 0.7, size: 1.5 }))],
});
