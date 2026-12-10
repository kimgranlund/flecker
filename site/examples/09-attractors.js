/**
 * Strange attractors
 *
 * Three chaotic systems as streaming clouds: `lorenz`, `aizawa` and `thomas`. Each particle
 * starts on a sample of the system's orbit, made on the CPU when the scene is prepared
 * (the `lorenzOrbit`, `aizawaOrbit` and `thomasOrbit` attributes), and slides along it for
 * its lifetime. `ramp` fades each point in and out over its life; it adds light (alpha 0),
 * so a `backdrop` goes under the clouds, as Safari drops light on a transparent canvas.
 */
import { defineScene, draw, particles, pipe, screen, tier } from '@flecker/core';
import { aizawa, backdrop, lorenz, ramp, rotate, scale, thomas, translate } from '@flecker/std';

const count = tier({ low: 6000, medium: 10_000, high: 16_000 });
// The clouds are about unit size: `translate` before `scale` moves them in those units, so the
// row keeps its spacing at any canvas width.
const size = scale(0.13, { of: 'width' });
// Each cloud is about a tenth of the canvas deep, so the ramp spans a narrow band of depth.
const look = (from, mid, to) =>
  ramp({ by: 'depth', extent: 0.1, from, mid, to, alpha: 0.5, size: 1.4, fade: 0.2 });

export default defineScene({
  name: 'examples/attractors',
  seed: 9,
  particles: {
    lorenz: particles({
      count,
      position: pipe(lorenz(), rotate({ x: -1.4, spin: 0.15 }), translate({ x: -2.3 }), size),
    }),
    aizawa: particles({
      count,
      position: pipe(aizawa(), rotate({ x: -1.25, spin: 0.15 }), size),
    }),
    thomas: particles({
      count,
      position: pipe(thomas(), rotate({ x: 0.6, spin: 0.2 }), translate({ x: 2.3 }), size),
    }),
  },
  passes: [
    screen(backdrop({ inner: '#16121F', outer: '#050407' })),
    draw('lorenz', look('#FFE2B8', '#FF8A5C', '#C2245A')),
    draw('aizawa', look('#D8FFF6', '#5EC8D8', '#2B4FA8')),
    draw('thomas', look('#F4E1FF', '#B77DF0', '#5A2A9C')),
  ],
});
