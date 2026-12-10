/**
 * Words
 *
 * `textPoints` samples points from text drawn on a canvas when the scene is prepared, two
 * words to a slot; `text` settles the particles into each word in turn, then scatters them
 * and gathers them into the next. This example uses the system's sans-serif font; a scene
 * can name any font the page has loaded. `ramp` adds light (alpha 0), so a `backdrop` goes
 * under the letters: Safari drops light that has no alpha on a transparent canvas.
 */
import { defineScene, draw, particles, pipe, screen, tier } from '@flecker/core';
import { backdrop, ramp, scale, text, textPoints } from '@flecker/std';

const words = { text: 'SETTLE DRIFT GATHER BLOOM', px: 120 };

export default defineScene({
  name: 'examples/words',
  seed: 10,
  particles: {
    letters: particles({
      count: tier({ low: 15_000, medium: 25_000, high: 40_000 }),
      attributes: {
        textA: textPoints({ ...words, pair: 0 }),
        textB: textPoints({ ...words, pair: 1 }),
      },
      position: pipe(text({ hold: 2.5, blend: 1.5 }), scale(0.2, { of: 'width' })),
    }),
  },
  passes: [
    screen(backdrop({ inner: '#1E1410', outer: '#060403' })),
    draw(
      'letters',
      ramp({
        by: 'radius',
        extent: 0.5,
        from: '#FFF4DE',
        mid: '#FFB067',
        to: '#E0496B',
        size: 1.6,
      }),
    ),
  ],
});
