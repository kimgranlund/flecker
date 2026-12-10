// Tide (M7 showcase, docs/04-plans/showcase-plan.md): a tilted sheet of dots rolls under a
// few crossing swells, bright on the crests and fading into the distance. Pressing or moving
// the pointer drops rings that spread over the sheet and fade. An original scene.
import { defineScene, draw, particles, pipe, screen, signal, tier } from '@flecker/core';
import { backdrop, drops, grid, ramp, ripple, rotate, scale, waves } from '@flecker/std';

const TILT = -1.12;
const cols = tier({ low: 180, medium: 230, high: 300 });
const rows = tier({ low: 150, medium: 190, high: 240 });

/**
 * Tide. Paths: `particles.sheet.position.0.*` (the lattice), `particles.sheet.position.1.*`
 * (the swells), `particles.sheet.position.2.x` (tilt), `particles.sheet.position.4.*` (the
 * ripples), `passes.1.look.*` (dots), `signals.drops.*`.
 *
 * @example
 * ```ts
 * import tide from './scenes/tide.ts';
 * createPlayer(document.querySelector('canvas'), tide);
 * ```
 */
const tide = defineScene({
  name: 'showcase/tide',
  seed: 5,
  particles: {
    sheet: particles({
      count: tier({ low: 180 * 150, medium: 230 * 190, high: 300 * 240 }),
      position: pipe(
        grid({ cols, rows, width: 2.6, depth: 2.6 }),
        waves({
          count: 5,
          amplitude: 0.045,
          wavelength: 0.75,
          falloff: 0.6,
          speed: 0.22,
          direction: 1.35,
          spread: 1.2,
          choppy: 0.7,
        }),
        rotate({ x: TILT }),
        scale(0.5, { of: 'maxSide' }),
        ripple(signal('drops'), { squash: Math.cos(TILT), amplitude: 30, rings: 3.5 }),
      ),
    }),
  },
  signals: { drops: drops() },
  passes: [
    screen(backdrop({ inner: '#0E1A3A', outer: '#03050D', radius: 0.9, falloff: 1.1 })),
    draw(
      'sheet',
      ramp({
        by: 'depth',
        extent: 0.75,
        from: '#D8F3FF',
        mid: '#4C8DE0',
        to: '#1A2466',
        midAt: 0.45,
        alpha: 0.45,
        size: 2.2,
        sizeFrom: 1.5,
        sizeTo: 0.5,
        softness: 0.6,
        glint: 2,
      }),
    ),
  ],
});

export default tide;
