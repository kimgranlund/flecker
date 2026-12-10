// Attractor (M7 showcase, docs/04-plans/showcase-plan.md): the Aizawa attractor, a sphere
// pierced by a tube along its axis, drawn as a cloud that streams along its own orbit while
// the view slowly turns. Points fade in and out over their lifetimes so the cloud never
// jumps. An original scene.
import { defineScene, draw, particles, pipe, screen, tier } from '@flecker/core';
import { aizawa, backdrop, ramp, rotate, scale } from '@flecker/std';

/**
 * Attractor. Paths: `particles.cloud.position.0.*` (the system and its slide),
 * `particles.cloud.attributes.aizawaOrbit.*` (the orbit samples: keep their coefficients
 * equal to the operator's), `particles.cloud.position.1.*` (view), `passes.1.look.*`.
 *
 * @example
 * ```ts
 * import attractor from './scenes/attractor.ts';
 * createPlayer(document.querySelector('canvas'), attractor);
 * ```
 */
const attractor = defineScene({
  name: 'showcase/attractor',
  seed: 13,
  particles: {
    cloud: particles({
      count: tier({ low: 40_000, medium: 70_000, high: 110_000 }),
      position: pipe(
        aizawa({ life: 2.5, speed: 0.6, steps: 10 }),
        rotate({ x: -1.25, spin: 0.12 }),
        scale(0.36, { of: 'minSide' }),
      ),
    }),
  },
  passes: [
    screen(backdrop({ inner: '#1A1020', outer: '#050307', radius: 0.8, falloff: 1.3 })),
    draw(
      'cloud',
      ramp({
        by: 'depth',
        extent: 0.45,
        from: '#FFE2B8',
        mid: '#FF6F7D',
        to: '#5B3DB8',
        midAt: 0.5,
        alpha: 0.35,
        size: 1.6,
        sizeFrom: 1.4,
        sizeTo: 0.7,
        softness: 0.7,
        fade: 0.2,
      }),
    ),
  ],
});

export default attractor;
