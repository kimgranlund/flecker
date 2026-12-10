---
title: M5 profile — reference scene on this Mac, CPU-throttled
status: final
updated: 2026-12-08
source: node tools/profile.mjs (2026-12-08), Chromium headless on the real GPU
---

# M5 profile: the reference scene on this Mac

Measured for [ADR-0007](../06-decisions/ADR-0007-color-pipeline.md) (present pass),
[Q-012](../06-decisions/open-questions.md#q-012) (bake position), [ADR-0015](../06-decisions/ADR-0015-adaptive-tier-default-on.md)
(adaptive window) and [ADR-0028](../06-decisions/ADR-0028-density-target-size-per-tier.md) (density size).
Rerun with `node tools/profile.mjs` (`--only <text>` for some rows).

## Method and limits
- **GPU:** Apple M5 Max via ANGLE Metal, timed with `EXT_disjoint_timer_query_webgl2`
  around each frame. The GPU can't be throttled. These numbers are this machine's, far
  above the "mid laptop" (M1, Iris Xe) and "mid phone" (Adreno 6xx) of the NFRs. Read them
  as shares of a frame and as differences between variants, not as device results.
- **CPU:** throttled 4× (laptop rows) or 6× (phone rows) through the DevTools protocol.
  JS stays near 0.1 ms a frame either way, so the CPU limit bound nothing.
- **Sizes:** laptop 1440×900 CSS at DPR 2 (the NFR reference). Phone 390×844 at DPR 3,
  capped by the tier (1.5 on `medium`, 1 on `low`). The canvas fills the viewport.
- **Scene:** `scenes/reference-hero.ts` with sparks and the 2026-12-08 defaults (hold 3,
  shell coils 0.5, braid q 4, alpha 0.5, depth range 2). Measured over 5 s after 4 s of
  warm-up, with the pointer sweeping (scatter awake) unless the row says idle.
- **Noise:** the same configuration varies by about ±0.3 ms between runs, as GPU clocks
  change. A/B rows run interleaved three times.

## Results
| Config | Buffer | Tier | Ready ms | JS med/p95 ms | GPU med/p95 ms | Frame med/p95 ms | fps | Errors |
|---|---|---|---|---|---|---|---|---|
| laptop high, unthrottled | 2880×1800 | high | 54 | 0.10 / 0.10 | 1.74 / 2.53 | 16.6 / 17.5 | 60.0 | 0 |
| laptop high, CPU 4× | 2880×1800 | high | 77 | 0.10 / 0.70 | 1.27 / 2.27 | 16.7 / 17.6 | 60.0 | 0 |
| laptop high, CPU 4×, per-draw encode | 2880×1800 | high | 81 | 0.10 / 0.70 | 1.15 / 1.78 | 16.7 / 17.7 | 60.0 | 0 |
| laptop high, no density | 2880×1800 | high | 81 | 0.10 / 0.70 | 0.90 / 1.56 | 16.7 / 17.5 | 60.0 | 0 |
| laptop high, no sparks | 2880×1800 | high | 73 | 0.10 / 0.70 | 1.25 / 1.95 | 16.7 / 17.6 | 60.0 | 0 |
| laptop high, 16² density | 2880×1800 | high | 80 | 0.10 / 0.70 | 2.90 / 3.52 | 16.7 / 17.9 | 60.0 | 0 |
| laptop high, main drawn twice | 2880×1800 | high | 82 | 0.10 / 0.50 | 1.78 / 1.87 | 16.7 / 17.6 | 60.0 | 0 |
| laptop high, main again, vertex only | 2880×1800 | high | 71 | 0.10 / 0.70 | 1.80 / 1.95 | 16.7 / 17.7 | 60.0 | 0 |
| laptop medium, CPU 4× | 2160×1350 | medium | 73 | 0.10 / 0.50 | 0.85 / 0.88 | 16.7 / 17.8 | 60.0 | 0 |
| laptop low, CPU 4× | 1440×900 | low | 57 | 0.10 / 0.50 | 0.43 / 0.47 | 16.7 / 17.8 | 60.0 | 0 |
| pipe A/B 1: laptop scene | 2880×1800 | high | 54 | 0.10 / 0.10 | 1.34 / 2.19 | 16.7 / 17.0 | 60.0 | 0 |
| pipe A/B 1: laptop + vertex-only main | 2880×1800 | high | 56 | 0.10 / 0.10 | 1.85 / 2.59 | 16.6 / 17.6 | 60.0 | 0 |
| pipe A/B 1: phone scene | 585×1266 | medium | 56 | 0.00 / 0.10 | 0.60 / 0.67 | 16.7 / 16.8 | 60.0 | 0 |
| pipe A/B 1: phone + vertex-only main | 585×1266 | medium | 57 | 0.10 / 0.10 | 0.84 / 0.99 | 16.6 / 17.6 | 60.0 | 0 |
| pipe A/B 2: laptop scene | 2880×1800 | high | 56 | 0.10 / 0.20 | 1.36 / 2.23 | 16.6 / 17.5 | 60.0 | 0 |
| pipe A/B 2: laptop + vertex-only main | 2880×1800 | high | 56 | 0.10 / 0.10 | 1.83 / 2.10 | 16.7 / 17.5 | 60.0 | 0 |
| pipe A/B 2: phone scene | 585×1266 | medium | 56 | 0.10 / 0.10 | 0.63 / 1.29 | 16.7 / 17.4 | 60.0 | 0 |
| pipe A/B 2: phone + vertex-only main | 585×1266 | medium | 55 | 0.10 / 0.10 | 0.83 / 0.99 | 16.7 / 16.8 | 60.0 | 0 |
| pipe A/B 3: laptop scene | 2880×1800 | high | 56 | 0.10 / 0.20 | 1.43 / 2.45 | 16.7 / 16.8 | 60.0 | 0 |
| pipe A/B 3: laptop + vertex-only main | 2880×1800 | high | 53 | 0.10 / 0.10 | 1.02 / 2.15 | 16.7 / 17.4 | 60.0 | 0 |
| pipe A/B 3: phone scene | 585×1266 | medium | 54 | 0.10 / 0.10 | 0.82 / 1.43 | 16.7 / 17.3 | 60.0 | 0 |
| pipe A/B 3: phone + vertex-only main | 585×1266 | medium | 56 | 0.10 / 0.10 | 0.98 / 1.40 | 16.7 / 17.2 | 60.0 | 0 |
| present A/B 1: laptop linear | 2880×1800 | high | 43 | 0.10 / 0.10 | 0.91 / 1.70 | 16.7 / 16.8 | 60.0 | 0 |
| present A/B 1: laptop per-draw | 2880×1800 | high | 44 | 0.10 / 0.10 | 0.75 / 1.46 | 16.7 / 17.2 | 60.0 | 0 |
| present A/B 1: phone linear | 585×1266 | medium | 42 | 0.10 / 0.10 | 0.49 / 1.06 | 16.7 / 17.5 | 60.0 | 0 |
| present A/B 1: phone per-draw | 585×1266 | medium | 41 | 0.00 / 0.10 | 0.30 / 0.39 | 16.7 / 17.4 | 60.0 | 0 |
| present A/B 2: laptop linear | 2880×1800 | high | 42 | 0.10 / 0.20 | 0.94 / 1.90 | 16.7 / 16.8 | 60.0 | 0 |
| present A/B 2: laptop per-draw | 2880×1800 | high | 43 | 0.10 / 0.10 | 0.74 / 0.86 | 16.7 / 17.5 | 60.0 | 0 |
| present A/B 2: phone linear | 585×1266 | medium | 49 | 0.10 / 0.10 | 0.36 / 0.53 | 16.7 / 16.8 | 60.0 | 0 |
| present A/B 2: phone per-draw | 585×1266 | medium | 33 | 0.10 / 0.10 | 0.31 / 0.84 | 16.7 / 16.9 | 60.0 | 0 |
| present A/B 3: laptop linear | 2880×1800 | high | 55 | 0.10 / 0.10 | 0.97 / 1.44 | 16.7 / 17.5 | 60.0 | 0 |
| present A/B 3: laptop per-draw | 2880×1800 | high | 42 | 0.10 / 0.10 | 0.74 / 0.99 | 16.7 / 17.4 | 60.0 | 0 |
| present A/B 3: phone linear | 585×1266 | medium | 41 | 0.00 / 0.10 | 0.37 / 0.55 | 16.6 / 17.6 | 60.0 | 0 |
| present A/B 3: phone per-draw | 585×1266 | medium | 43 | 0.00 / 0.10 | 0.30 / 0.36 | 16.7 / 17.6 | 60.0 | 0 |
| laptop high, pointer idle | 2880×1800 | high | 75 | 0.10 / 0.60 | 1.49 / 1.91 | 16.7 / 17.7 | 60.0 | 0 |
| phone medium, CPU 6× | 585×1266 | medium | 90 | 0.10 / 1.00 | 0.80 / 1.41 | 16.7 / 18.1 | 60.0 | 0 |
| phone medium, CPU 6×, per-draw encode | 585×1266 | medium | 102 | 0.10 / 1.20 | 0.56 / 1.05 | 16.7 / 17.9 | 60.0 | 0 |
| phone medium, CPU 6×, no density | 585×1266 | medium | 99 | 0.10 / 1.10 | 0.36 / 0.63 | 16.6 / 17.9 | 60.0 | 0 |
| phone medium, CPU 6×, density 64² | 585×1266 | medium | 93 | 0.10 / 0.90 | 0.88 / 1.35 | 16.7 / 18.1 | 60.0 | 0 |
| phone medium, CPU 6×, density 256² | 585×1266 | medium | 97 | 0.10 / 0.90 | 0.62 / 1.01 | 16.7 / 18.0 | 60.0 | 0 |
| laptop high, density 256 | 2880×1800 | high | 75 | 0.10 / 0.60 | 1.52 / 2.16 | 16.7 / 18.0 | 60.0 | 0 |
| phone low, CPU 6× | 390×844 | low | 77 | 0.10 / 0.80 | 0.37 / 0.69 | 16.7 / 17.7 | 60.0 | 0 |
| phone probed tier, CPU 6×, adaptive | 585×1266 | medium | 87 | 0.10 / 0.90 | 0.63 / 1.11 | 16.7 / 18.0 | 60.0 | 0 |

## Findings
1. **Headroom, not a pass.** The full scene at laptop size takes 1.3–1.7 ms of GPU time
   and about 0.1 ms of JS, against budgets of 6 ms and 1 ms. That is about 4× headroom on
   this GPU. An M1-class GPU is several times slower, so NFR-001 (≤ 6 ms on a mid laptop)
   is **not shown** by this profile. It needs a trace on the reference device.
2. **Present pass (ADR-0007):** with the density pass removed, so that `NO_FLOAT` changes
   only the colour path, linear costs 0.17–0.23 ms more than per-draw at 2880×1800 (about
   15 % of the full frame) and 0.05–0.19 ms at 585×1266. The scene target uses 41 MB at
   2880×1800 and 5.9 MB at 585×1266 (RGBA16F).
3. **Pipe evaluation (Q-012):** one more vertex-only evaluation of `main` (70k) adds about
   0.5 ms at laptop size (two of three runs; the third came out negative, which is noise)
   and about 0.2 ms on `medium` (45k). `main`'s pipe runs in the density pass, the main
   draw and, while it's awake, the scatter simulation; `sparks` runs it for 4k more
   through `emitFrom`. So pipe evaluation is the largest cost per pass, about a third of a
   frame each.
4. **Density target size (ADR-0028):** smaller targets cost more. They serialise the
   additive blending onto fewer pixels: 16² at laptop size 2.9 ms against 1.3 ms at 128²;
   64² on `medium` 0.88 ms against 0.62 ms at 256². Keeping 128² on `medium` instead of
   96² brought that tier from 0.99 to 0.61 ms in an earlier run.
5. **Tiers:** at laptop size `high` 1.3 ms, `medium` 0.85 ms, `low` 0.43 ms of GPU time.
6. **Idle (NFR-005):** with the pointer idle the GPU time matches the active run. Only the
   simulate pass sleeps, and it is cheap. Real idle savings come from off-screen, hidden
   and reduced motion, which stop frames altogether.
7. **Adaptive (ADR-0015):** every run held 60 fps with frame p95 ≤ 18.3 ms, and the probed
   phone run stayed on `medium`. Nothing here was slow enough to tune the window against.
