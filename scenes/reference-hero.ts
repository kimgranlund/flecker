// The reference scene (docs/04-plans/reference-scene-plan.md), M5 stage: the `main` set
// cycling four shapes with an intro, scattered by the pointer and brightened by density,
// drawn with depth cues; `sparks` born on it drift outward, fade and dodge the pointer.
// Counts follow the quality tier. Behaviour comes from our own notes on a commercial hero
// animation (docs/01-research/reference-hero-notes.md); none of its code, shaders or assets are used.
import {
  defineScene,
  density,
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
  braid,
  depthPoint,
  displace,
  drift,
  glowPoint,
  intro,
  lemniscate,
  pointerTrail,
  polarLerp,
  repel,
  saddle,
  scale,
  scatter,
  screenField,
  sequence,
  shell,
} from '@flecker/std';

/**
 * The reference hero. Paths: `passes.2.look.*` (the main draw), `passes.1.look.*` (sparks),
 * `passes.0.contribution` (density), `particles.sparks.position.1.*` (drift),
 * `state.scatter.*`, `signals.pointer.*`. Mount it with
 * `createPlayer(canvas, referenceHero, { reveal: { duration: 2.1 } })`.
 *
 * @example
 * ```ts
 * import referenceHero from './scenes/reference-hero.ts';
 * createPlayer(document.querySelector('canvas'), referenceHero);
 * ```
 */
const referenceHero = defineScene({
  name: 'reference/hero',
  seed: 1,
  clock: { timeScale: 0.34, startOffset: 4 },
  particles: {
    main: particles({
      count: tier({ low: 25_000, medium: 45_000, high: 70_000 }),
      position: pipe(
        sequence(
          [
            shell({
              coils: 0.5,
              radMod: 0.6,
              twist: 1,
              height: 1.05,
              spin: 1.05,
              tumble: 0.3,
              pinch: 0.25,
              fold: 0.9,
            }),
            braid({ knotP: 2, knotQ: 4, tube: 0.43, majorR: 0.95, spin: 0.4, tumble: 0.5 }),
            saddle({ saddle: 1.15, spread: 0.8, warp: 0.35, curl: 1.15, spin: 0.3, tumble: 0.45 }),
            lemniscate({
              cross: 0.8,
              lobeSize: 1.05,
              thickness: 0.35,
              twist: 0.8,
              spin: 0.75,
              tumble: 0.65,
            }),
          ],
          { hold: 3, blend: 0.5, ease: 'smoothstep', morph: polarLerp() },
        ),
        scale(0.48, { of: 'minSide' }),
        intro(
          screenField({
            spread: 1,
            tideAmp: 90,
            tideWavelength: 250,
            tideSpeed: 0.49,
            tideHarmonics: 1,
          }),
          { delay: 3, duration: 0.75, order: 'center-out', orderSpread: 0.4 },
        ),
        displace(state('scatter')),
      ),
    }),
    sparks: particles({
      count: tier({ low: 1500, medium: 2500, high: 4000 }),
      position: pipe(
        emitFrom('main'),
        drift({ life: 5, distance: 1.4, dirJitter: 0.6 }),
        repel(signal('pointer'), { impulsePx: 6 }),
      ),
    }),
  },
  signals: { pointer: pointerTrail({ size: 24, life: 100, speedGain: 1e4 }) },
  state: {
    scatter: simulate(
      'main',
      scatter({
        trail: signal('pointer'),
        impulsePx: 1.5,
        damping: 0.96,
        highlightDecay: 0.95,
        sleepAfter: 3,
      }),
    ),
  },
  passes: [
    density('main', { size: 128, contribution: 0.07 }),
    draw('sparks', glowPoint({ color: '#E0E0E0', alpha: 0.45, fadeIn: 0.04, fadeOut: [0.3, 1] })),
    draw(
      'main',
      depthPoint({
        color: '#FFFFFF',
        alpha: 0.5,
        depthRange: 2,
        size: 0.5,
        introOpacity: 0.82,
        densityBoost: 1.4,
        densityScale: 6,
        introDensityBoost: 0.6,
        touchAccent: '#FFFFFF',
        touchBrightness: 0.85,
        touchTint: 0.045,
      }),
    ),
  ],
});

export default referenceHero;
