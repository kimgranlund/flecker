// Galaxy (M7 showcase, docs/04-plans/showcase-plan.md): a tilted two-arm spiral whose core
// outruns its arms, coloured warm to cool from the centre out, over a dark radial backdrop. A
// sparse set of large, faint points lays a haze under the stars, and the pointer's path pushes
// the stars and the haze aside and drags them along; a spring swings them home (std/spring). An original scene.
import {
  defineScene,
  draw,
  particles,
  pipe,
  screen,
  signal,
  simulate,
  state,
  tier,
} from '@flecker/core';
import {
  backdrop,
  displace,
  galaxy,
  pointerTrail,
  ramp,
  rotate,
  scale,
  shape,
  spring,
} from '@flecker/std';

const arms = {
  arms: 2,
  wind: 5.4,
  spread: 0.85,
  spreadPow: 2.3,
  field: 0.14,
  radialJitter: 0.05,
  inner: 0.08,
  falloff: 0.95,
  bulge: 0.16,
  bulgeSize: 0.16,
  bulgeFlat: 0.55,
  thickness: 0.05,
  spin: 0.1,
  coreSpin: 1.6,
};

const view = [rotate({ x: -1.08, z: 0.35 }), scale(0.46, { of: 'minSide' })] as const;

/**
 * Galaxy. Paths: `particles.stars.position.0.shape.*` (the spiral),
 * `passes.0.layers.0.*` (backdrop), `passes.1.look.*` (haze), `passes.2.look.*` (stars),
 * `signals.pointer.*`, `state.spring.*` and `state.hazeSpring.*` (the pointer
 * springs of the stars and the haze).
 *
 * @example
 * ```ts
 * import galaxyScene from './scenes/galaxy.ts';
 * createPlayer(document.querySelector('canvas'), galaxyScene);
 * ```
 */
const galaxyScene = defineScene({
  name: 'showcase/galaxy',
  seed: 7,
  particles: {
    stars: particles({
      count: tier({ low: 30_000, medium: 50_000, high: 80_000 }),
      position: pipe(
        shape(galaxy(arms)),
        ...view,
        displace(state('spring'), { speedHighlight: 300 }),
      ),
    }),
    haze: particles({
      count: tier({ low: 1500, medium: 2500, high: 4000 }),
      position: pipe(
        shape(galaxy({ ...arms, spread: 0.8, thickness: 0.08 })),
        ...view,
        displace(state('hazeSpring')),
      ),
    }),
  },
  signals: { pointer: pointerTrail({ size: 24, life: 24, every: 1 / 60, speedGain: 1e4 }) },
  state: {
    spring: simulate(
      'stars',
      spring({ trail: signal('pointer'), falloff: 0.09, frequency: 2.5, dampingRatio: 0.45 }),
    ),
    // The haze moves with the stars: the same trail and spring on its own particles.
    hazeSpring: simulate(
      'haze',
      spring({ trail: signal('pointer'), falloff: 0.09, frequency: 2.5, dampingRatio: 0.45 }),
    ),
  },
  passes: [
    screen(backdrop({ inner: '#171127', outer: '#040408', radius: 0.75, falloff: 1.4 })),
    draw(
      'haze',
      ramp({
        by: 'radius',
        extent: 0.46,
        from: '#FFD9A8',
        mid: '#C45A8C',
        to: '#2B3F9E',
        midAt: 0.3,
        alpha: 0.03,
        size: 22,
        sizeFrom: 1.6,
        sizeTo: 0.9,
        softness: 1,
      }),
    ),
    draw(
      'stars',
      ramp({
        by: 'radius',
        extent: 0.46,
        from: '#FFF1D6',
        mid: '#FF9AA8',
        to: '#7FA2FF',
        midAt: 0.28,
        alpha: 0.7,
        size: 1.4,
        sizeFrom: 1.5,
        sizeTo: 0.9,
        softness: 0.6,
      }),
    ),
  ],
});

export default galaxyScene;
