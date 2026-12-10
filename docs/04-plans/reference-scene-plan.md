---
title: Reference scene plan — rebuilding the reference hero
status: draft
updated: 2026-12-08
owner: project lead
related: [01-research/reference-hero-notes, 04-plans/milestones]
---

# Reference scene plan

## Goal
Rebuild the reference hero ([notes](../01-research/reference-hero-notes.md)) as `scenes/reference-hero.ts` using only public APIs and
`@flecker/std` plugins. It is the acceptance test for M3–M5 and the main docs example.
We reproduce behaviour from our own analysis; we do not copy their code or assets.

## Target scene

```ts
import { defineScene, particles, pipe, draw, density, simulate, state, signal, tier } from '@flecker/core';
import { shell, braid, saddle, lemniscate, sequence, polarLerp, scale, intro, screenField,
         displace, repel, emitFrom, drift, scatter, pointerTrail,
         depthPoint, glowPoint } from '@flecker/std';

export default defineScene({
  seed: 1,
  clock: { timeScale: 0.34, startOffset: 4 },
  signals: { pointer: pointerTrail({ size: 24, life: 100, speedGain: 1e4 }) },

  particles: {
    main: particles({
      count: tier({ low: 25_000, medium: 45_000, high: 70_000 }),
      position: pipe(
        sequence(
          [
            shell({ coils: 0.5, radMod: 0.6, twist: 1, height: 1.05, spin: 1.05, tumble: 0.3, pinch: 0.25, fold: 0.9 }),
            braid({ knotP: 2, knotQ: 4, tube: 0.43, majorR: 0.95, spin: 0.4, tumble: 0.5 }),
            saddle({ saddle: 1.15, spread: 0.8, warp: 0.35, curl: 1.15, spin: 0.3, tumble: 0.45 }),
            lemniscate({ cross: 0.8, lobeSize: 1.05, thickness: 0.35, twist: 0.8, spin: 0.75, tumble: 0.65 }),
          ],
          { hold: 3, blend: 0.5, ease: 'smoothstep', morph: polarLerp() },
        ),
        scale(0.48, { of: 'minSide' }),
        intro(screenField({ spread: 1, tideAmp: 90, tideWavelength: 250, tideSpeed: 0.49, tideHarmonics: 1 }),
              { delay: 3, duration: 0.75, order: 'center-out', orderSpread: 0.4 }),
        displace(state('scatter')),
      ),
    }),
    sparks: particles({
      count: tier({ low: 1500, medium: 2500, high: 4000 }),
      position: pipe(emitFrom('main'), drift({ life: 5, distance: 1.4, dirJitter: 0.6 }),
                     repel(signal('pointer'), { impulsePx: 6 })),
    }),
  },

  state: {
    scatter: simulate('main', scatter({ trail: signal('pointer'), impulsePx: 1.5, damping: 0.96, highlightDecay: 0.95, sleepAfter: 3 })),
  },

  passes: [
    density('main', { size: 128, contribution: 0.07 }),
    draw('sparks', glowPoint({ color: '#E0E0E0', alpha: 0.45, fadeIn: 0.04, fadeOut: [0.3, 1] })),
    draw('main', depthPoint({
      color: '#FFFFFF', alpha: 0.5, depthRange: 2,
      densityBoost: 1.4, densityScale: 6,
      introOpacity: 0.82, introDensityBoost: 0.6,
      touchAccent: '#FFFFFF', touchBrightness: 0.85, touchTint: 0.045,
    })),
  ],
});
```

Mounted with `createPlayer(canvas, scene, { reveal: { duration: 2.1 } })`; mobile styling
(50 % opacity, bottom mask) is the host page's CSS, not the scene.

## Parity checklist ([Q-004](../06-decisions/open-questions.md#q-004))
Parity = every metric below passes, plus a recorded side-by-side review signed off.

| # | Check | How |
|---|---|---|
| 1 | Shape radius = 0.48 × min side | Measure bounding box at t with blend 0 |
| 2 | Cycle period 14 s scene time (≈ 41 s wall at 0.34×): hold 3 s, our default since 2026-12-08 (the reference holds 6 s for a 26 s cycle) | Clock trace |
| 3 | Intro: field until 3 s, centre-first convergence by 3.75 s | Frame captures at 2.9 / 3.3 / 3.8 s |
| 4 | Morph never passes through the centre | Min radius during blend > 0.3 × r |
| 5 | Scatter: random-direction spread, settles in ~3 s | Recorded interaction |
| 6 | Sparks drift outward, fade, react to pointer | `e2e/m5-parity.spec.ts` (outward drift against a no-drift capture; pointer offsets near the trail, none far away); fading in `e2e/m5.spec.ts` (glowPoint by `x.life`); plus the recorded review |
| 7 | Dense regions glow | Visual review |
| 8 | Colour pipeline reads `#5E8484` back within ±2 (the reference is moss green; our scene uses white by choice, 2026-12-08) | Pixel read on a flat test draw |
| 9 | Off-screen → 0 draw calls; reduced motion → static post-intro frame | `e2e/m5-parity.spec.ts` on the reference scene |
| 10 | 60 fps on mid laptop, ≥ 50 fps mid phone (medium) | NFR-001/002. M5: `e2e/m5-perf.spec.ts` (`chromium-gpu`) holds 60 fps at laptop size and on a 6× CPU-throttled phone at `medium`, on this Mac only; the reference devices are checked in M6 |

## Staging
| Milestone | Scene state |
|---|---|
| M3 | `main` only: sequence + scale + intro, `draw` with `depthPoint` (size and alpha depth cues; density boost and touch tint act from M4). Built as `scenes/reference-hero.ts`; parity 1–4 and 8 are automated in `e2e/m3-std.spec.ts` |
| M4 | + `scatter` sim, `displace`, `density` + `depthPoint`. Built in `scenes/reference-hero.ts` (white points, so the density glow clamps; it shows on darker colours) and the M4 demo (now `examples/m7/`); parity 5 (scatter near the trail, none far away, sleep after idle) is automated in `e2e/m4-std.spec.ts` |
| M5 | + `sparks` (`emitFrom`, `drift`, `repel`, `glowPoint`), tier counts, fallback poster, perf, present pass. Built in `scenes/reference-hero.ts` and the M5 demo (now `examples/m7/`: tier switch, sparks controls); parity 6, 9 and 10 automated in `e2e/m5-parity.spec.ts` and `e2e/m5-perf.spec.ts` ([M5 profile](../01-research/m5-profile.md)); checklist signed off 2026-12-08 after the side-by-side review |
