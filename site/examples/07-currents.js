/**
 * Currents
 *
 * `flow` streams particles through a curl-noise field, with no per-particle state: each
 * position is a function of scene time. The `streams` attribute groups particles into runs
 * that follow one streamline, so each run draws a trail. `vortex` stirs the field around the
 * pointer. Inside, `flow` uses the `noise`, `curl` and `hash` helpers.
 */
import { defineScene, draw, particles, pipe, screen, signal, tier } from '@flecker/core';
import { backdrop, flow, glowPoint, pointerTrail, streams, vortex } from '@flecker/std';

export default defineScene({
  name: 'examples/currents',
  seed: 11,
  particles: {
    currents: particles({
      count: tier({ low: 12_000, medium: 20_000, high: 32_000 }),
      attributes: { flowStream: streams({ group: 24 }) },
      position: pipe(
        flow({ life: 7, speed: 0.11, scale: 0.42, trail: 1.1 }),
        vortex(signal('pointer'), { strength: 2.2, radius: 0.1 }),
      ),
    }),
  },
  signals: { pointer: pointerTrail({ size: 24, life: 160 }) },
  passes: [
    screen(backdrop({ inner: '#0B2A33', outer: '#02070B', radius: 0.8 })),
    draw('currents', glowPoint({ color: '#5FD3E6', alpha: 0.22, size: 2.6, core: 0.3 })),
  ],
});
