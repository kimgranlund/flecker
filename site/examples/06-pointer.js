/**
 * Pointer play
 *
 * Move the pointer over the canvas. `pointerTrail` keeps its recent path; the `scatter`
 * simulation kicks particles near it and lets them drift home, and `displace` applies that
 * state on screen. Sparks rise off the shape with `emitFrom` and `drift`, and `repel` pushes
 * them aside. Pointer effects need a mouse or trackpad, and stay off with reduced motion.
 */
import {
  defineScene,
  draw,
  emitFrom,
  particles,
  pipe,
  signal,
  simulate,
  state,
  tier,
} from '@flecker/core';
import {
  depthPoint,
  displace,
  drift,
  glowPoint,
  pointerTrail,
  repel,
  scale,
  scatter,
  shape,
  shell,
} from '@flecker/std';

export default defineScene({
  name: 'examples/pointer',
  seed: 6,
  particles: {
    main: particles({
      count: tier({ low: 12_000, medium: 20_000, high: 30_000 }),
      position: pipe(
        shape(shell({ coils: 0.6, spin: 0.4 })),
        scale(0.4, { of: 'minSide' }),
        displace(state('kick')),
      ),
    }),
    sparks: particles({
      count: tier({ low: 800, medium: 1200, high: 2000 }),
      position: pipe(
        emitFrom('main'),
        drift({ life: 4, distance: 1.2 }),
        repel(signal('pointer'), { impulsePx: 8 }),
      ),
    }),
  },
  signals: { pointer: pointerTrail({ size: 24, life: 100 }) },
  state: {
    kick: simulate('main', scatter({ trail: signal('pointer'), impulsePx: 2, damping: 0.95 })),
  },
  passes: [
    draw('main', depthPoint({ color: '#FFFFFF', alpha: 0.5, size: 0.6, touchAccent: '#FF7A90' })),
    draw('sparks', glowPoint({ color: '#FFD9A0', alpha: 0.5, fadeIn: 0.05, fadeOut: [0.3, 1] })),
  ],
});
