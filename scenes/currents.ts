// Currents (M7 showcase, docs/04-plans/showcase-plan.md): streams of light drift through a
// slowly changing curl-noise field, each drawn as a head and a fading trail, over a deep
// teal backdrop. Moving the pointer stirs a vortex into them. An original scene.
import { defineScene, draw, particles, pipe, screen, signal, tier } from '@flecker/core';
import { backdrop, flow, glowPoint, pointerTrail, streams, vortex } from '@flecker/std';

const field = { life: 7, steps: 10, speed: 0.11, scale: 0.42, evolve: 0.04, detail: 0.45 };

/**
 * Currents. Paths: `particles.currents.position.0.*` (the field),
 * `particles.currents.position.1.*` (the vortex), `passes.1.look.*` (streams),
 * `passes.2.look.*` (sparks), `signals.pointer.*`.
 *
 * @example
 * ```ts
 * import currents from './scenes/currents.ts';
 * createPlayer(document.querySelector('canvas'), currents);
 * ```
 */
const currents = defineScene({
  name: 'showcase/currents',
  seed: 11,
  particles: {
    currents: particles({
      count: tier({ low: 24_000, medium: 40_000, high: 64_000 }),
      attributes: { flowStream: streams({ group: 28 }) },
      position: pipe(
        flow({ ...field, trail: 1.1 }),
        vortex(signal('pointer'), { strength: 2.2, radius: 0.1 }),
      ),
    }),
    sparks: particles({
      count: tier({ low: 600, medium: 1000, high: 1600 }),
      attributes: { flowStream: streams({ group: 1 }) },
      position: pipe(
        flow({ ...field, trail: 0 }),
        vortex(signal('pointer'), { strength: 2.2, radius: 0.1 }),
      ),
    }),
  },
  signals: { pointer: pointerTrail({ size: 24, life: 160, speedGain: 1e4 }) },
  passes: [
    screen(backdrop({ inner: '#0B2A33', outer: '#02070B', radius: 0.8, falloff: 1.2 })),
    draw(
      'currents',
      glowPoint({
        color: '#5FD3E6',
        alpha: 0.22,
        size: 2.6,
        core: 0.3,
        fadeIn: 0.15,
        fadeOut: [0.6, 1],
      }),
    ),
    draw(
      'sparks',
      glowPoint({
        color: '#FFE3B0',
        alpha: 0.7,
        size: 5,
        core: 0.15,
        fadeIn: 0.2,
        fadeOut: [0.5, 1],
      }),
    ),
  ],
});

export default currents;
