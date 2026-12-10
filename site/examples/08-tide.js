/**
 * Tide
 *
 * `grid` lays the particles out as a flat sheet, `waves` lifts it with a sum of travelling
 * waves, and `ripple` adds rings where the `drops` signal records a tap or a move. Tap or
 * drag on the canvas; drops work with touch too. `ramp` colours by depth and lights the
 * crests with `glint`. `ramp` adds light (alpha 0), so a `backdrop` goes under it: on a
 * transparent canvas Safari drops light that has no alpha.
 */
import { defineScene, draw, particles, pipe, screen, signal } from '@flecker/core';
import { backdrop, drops, grid, ramp, ripple, rotate, scale, waves } from '@flecker/std';

const cols = 160;
const rows = 120;
const tilt = -1.1;

export default defineScene({
  name: 'examples/tide',
  seed: 5,
  particles: {
    sheet: particles({
      count: cols * rows,
      position: pipe(
        grid({ cols, rows, width: 2.4, depth: 2.4 }),
        waves({ count: 4, amplitude: 0.05, wavelength: 0.8, speed: 0.25 }),
        rotate({ x: tilt }),
        scale(0.5, { of: 'maxSide' }),
        ripple(signal('drops'), { squash: Math.cos(tilt), amplitude: 30 }),
      ),
    }),
  },
  signals: { drops: drops() },
  passes: [
    screen(backdrop({ inner: '#0E1A3A', outer: '#03050D' })),
    draw(
      'sheet',
      ramp({ by: 'depth', extent: 0.75, from: '#D8F3FF', mid: '#4C8DE0', to: '#1A2466', glint: 2 }),
    ),
  ],
});
