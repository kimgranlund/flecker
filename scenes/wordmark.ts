// Wordmark (M7 showcase, docs/04-plans/showcase-plan.md): particles settle into a word,
// breathe, then fly apart and gather into the next word of a short list. The pointer's path
// pushes them out of the letters and a spring swings them back (std/spring). Words are set in Paper Mono Bold (OFL 1.1), which the page loads
// before mounting (ADR-0033). An original scene.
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
  pointerTrail,
  ramp,
  scale,
  spring,
  text,
  textPoints,
} from '@flecker/std';

const words = { text: 'DRIFT SWARM BLOOM ORBIT', font: '700 {px} "Paper Mono"', px: 140 };

/**
 * Wordmark. Paths: `particles.letters.attributes.textA.*` and `.textB.*` (the word list and
 * font: keep both the same), `particles.letters.position.0.*` (timing), `passes.1.look.*`, `state.spring.*`
 * (the pointer spring).
 *
 * @example
 * ```ts
 * import wordmark from './scenes/wordmark.ts';
 * await document.fonts.load('700 16px "Paper Mono"');
 * createPlayer(document.querySelector('canvas'), wordmark);
 * ```
 */
const wordmark = defineScene({
  name: 'showcase/wordmark',
  seed: 17,
  particles: {
    letters: particles({
      count: tier({ low: 30_000, medium: 50_000, high: 80_000 }),
      attributes: {
        textA: textPoints({ ...words, pair: 0 }),
        textB: textPoints({ ...words, pair: 1 }),
      },
      position: pipe(
        text({ hold: 3.2, blend: 1.8, scatter: 0.8, breathe: 0.04 }),
        scale(0.26, { of: 'width' }),
        displace(state('spring'), { speedHighlight: 300 }),
      ),
    }),
  },
  signals: { pointer: pointerTrail({ size: 24, life: 24, every: 1 / 60, speedGain: 1e4 }) },
  state: {
    spring: simulate(
      'letters',
      spring({ trail: signal('pointer'), falloff: 0.08, frequency: 3, dampingRatio: 0.4 }),
    ),
  },
  passes: [
    screen(backdrop({ inner: '#1B1410', outer: '#060403', radius: 0.8, falloff: 1.3 })),
    draw(
      'letters',
      ramp({
        by: 'radius',
        extent: 0.5,
        from: '#FFF4DE',
        mid: '#FFB067',
        to: '#E0496B',
        midAt: 0.45,
        alpha: 0.45,
        size: 1.8,
        sizeFrom: 1.1,
        sizeTo: 0.9,
        softness: 0.6,
        glint: 1.2,
      }),
    ),
  ],
});

export default wordmark;
