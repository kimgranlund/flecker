/**
 * Morphing shapes
 *
 * Four parametric shapes in turn: `sequence` holds each for `hold` seconds, then morphs to the
 * next over `blend` with `polarLerp`, its default morph, written out here. `scale` sizes the unit shapes to the
 * canvas, and `depthPoint` paints nearer points larger and brighter.
 */
import { defineScene, draw, particles, pipe, tier } from '@flecker/core';
import {
  braid,
  depthPoint,
  lemniscate,
  polarLerp,
  saddle,
  scale,
  sequence,
  shell,
} from '@flecker/std';

export default defineScene({
  name: 'examples/morphing-shapes',
  seed: 1,
  particles: {
    main: particles({
      count: tier({ low: 12_000, medium: 20_000, high: 30_000 }),
      position: pipe(
        sequence([shell(), braid(), saddle(), lemniscate()], {
          hold: 2.5,
          blend: 0.8,
          morph: polarLerp(),
        }),
        scale(0.42, { of: 'minSide' }),
      ),
    }),
  },
  passes: [draw('main', depthPoint({ color: '#E8F0FF', alpha: 0.6, size: 0.8 }))],
});
