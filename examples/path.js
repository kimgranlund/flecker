/**
 * Path
 *
 * `pathPoints` lays particles along SVG path data, evenly by length: `xy` on the line, `z`
 * how far along the whole drawing it is (0 to 1) and `w` which subpath. Inline `d` needs no
 * loading; `src` takes the shapes of an `.svg` file, after `loadSources`. `path` draws the
 * line on: particles ahead of the pen are hidden, the drawing grows stroke by stroke over
 * `draw` seconds with a glint at the pen, holds for `hold`, drifts apart over `release`
 * and starts again.
 */
import { defineScene, draw, particles, pipe, screen, tier } from '@flecker/core';
import { backdrop, path, pathPoints, ramp, scale } from '@flecker/std';

export default defineScene({
  name: 'examples/path',
  seed: 14,
  particles: {
    line: particles({
      count: tier({ low: 8000, medium: 12_000, high: 18_000 }),
      attributes: {
        line: pathPoints({
          // A wave and a sun.
          d: 'M5 80Q25 40 45 80T85 80T125 80T155 80M120 30a12 12 0 1 0 0.01 0Z',
          viewBox: '0 0 160 100',
          jitter: 1.6,
        }),
      },
      position: pipe(path({ draw: 2, hold: 4, release: 1 }), scale(0.8, { of: 'height' })),
    }),
  },
  passes: [
    screen(backdrop({ inner: '#16110E', outer: '#050302' })),
    draw(
      'line',
      ramp({ by: 'life', from: '#FFD9A0', mid: '#FF8A5C', to: '#D6457A', size: 2, glint: 1.5 }),
    ),
  ],
});
