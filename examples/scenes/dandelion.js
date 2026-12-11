// Dandelion (M10 sources, docs/04-plans/sources-plan.md task 7): a dandelion clock made of
// two original drawings in examples/m7/. Its soft sphere of seeds gathers out of a cloud
// (`std/image` from dandelion-shade.svg) while a pen draws the stem and every seed filament
// with its tuft (`std/path` from dandelion-lines.svg), holds, and lets the seeds blow away
// before drawing them again. The pointer's path blows particles aside and a spring swings
// them back (std/spring). Both files are loaded with
// `loadSources` before the scene mounts (ADR-0038). An original scene.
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
  image,
  imagePoints,
  path,
  pathPoints,
  pointerTrail,
  ramp,
  scale,
  spring,
} from '@flecker/std';

/** Both drawings share a square viewBox, so the two sets land on each other. */
const fit = scale(0.9, { of: 'height' });

/**
 * Dandelion. Paths: `particles.seeds.attributes.pixels.*` and `particles.lines.attributes.line.*`
 * (the drawings), `particles.seeds.position.0.*` (the gathering head),
 * `particles.lines.position.0.*` (the pen and the blow), `passes.1.look.*` (the head),
 * `passes.2.look.*` (the lines), `state.seeds.*` and `state.lines.*` (the pointer springs).
 *
 * @example
 * ```ts
 * import dandelion from './scenes/dandelion.ts';
 * import { loadSources } from '@flecker/std/sources';
 * await loadSources(dandelion);
 * createPlayer(document.querySelector('canvas'), dandelion);
 * ```
 */
const dandelion = defineScene({
  name: 'showcase/dandelion',
  seed: 23,
  particles: {
    seeds: particles({
      count: tier({ low: 15_000, medium: 25_000, high: 40_000 }),
      attributes: { pixels: imagePoints({ src: 'dandelion-shade.svg', by: 'alpha', size: 384 }) },
      position: pipe(
        image({ assemble: 3, stagger: 1.5, relief: 0.08, scatter: 0.9, breathe: 0.006 }),
        fit,
        displace(state('seeds'), { speedHighlight: 300 }),
      ),
    }),
    lines: particles({
      count: tier({ low: 10_000, medium: 16_000, high: 24_000 }),
      attributes: { line: pathPoints({ src: 'dandelion-lines.svg', jitter: 0.25 }) },
      position: pipe(
        path({ draw: 5, hold: 5, release: 2.5, drift: 0.6, tip: 0.02 }),
        fit,
        displace(state('lines'), { speedHighlight: 300 }),
      ),
    }),
  },
  signals: { pointer: pointerTrail({ size: 24, life: 24, every: 1 / 60, speedGain: 1e4 }) },
  state: {
    // The head is light and loose: a slow, springy return with a wide spread of masses.
    seeds: simulate(
      'seeds',
      spring({
        trail: signal('pointer'),
        falloff: 0.08,
        frequency: 2,
        dampingRatio: 0.35,
        massSpread: 1,
      }),
    ),
    // The stem and filaments are stiffer and settle sooner.
    lines: simulate(
      'lines',
      spring({ trail: signal('pointer'), falloff: 0.08, frequency: 3, dampingRatio: 0.5 }),
    ),
  },
  passes: [
    screen(backdrop({ inner: '#121A1A', outer: '#030505', radius: 0.8, falloff: 1.3 })),
    draw(
      'seeds',
      ramp({ by: 'life', from: '#3E5A55', mid: '#B9CFC4', to: '#FFFDF2', alpha: 0.4, size: 1.3 }),
    ),
    draw(
      'lines',
      ramp({
        by: 'life',
        from: '#FFF6DC',
        mid: '#F4E3B0',
        to: '#E9C77A',
        alpha: 0.8,
        size: 1.4,
        glint: 1.6,
      }),
    ),
  ],
});

export default dandelion;
