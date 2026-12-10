---
title: ADR-0028 Density targets keep the scene's size on every tier
status: accepted
updated: 2026-12-08
deciders: project lead
related: [FR-013, FR-041, NFR-002, specs/quality-tiers]
---

# ADR-0028: Density targets don't shrink with the tier

## Context
The quality-tiers spec scaled a `density` pass's target to ¾ of its `size` on `medium` and
½ on `low` to save GPU time, and M5 built it that way (b8717a4). The
[M5 profile](../01-research/m5-profile.md) measured the opposite. The pass splats every
particle additively, so a smaller target puts more splats on each pixel and serialises the
blending.

| Reference scene, medium at 585×1266 | GPU median |
|---|---|
| 64² target | 0.87 ms |
| 96² (the old medium scale of 128) | 0.99 ms |
| 128² | 0.61 ms |
| 256² | 0.64 ms |

At laptop size a 16² target costs 3.2 ms against 1.3 ms at 128². Memory is not a concern:
128² RG16F is 64 KB.

## Decision
We will give a density target the pass's `size` on every tier. A scene that wants a
different size per tier says so with `tier({ … })` on `size`.

## Consequences
- Good: lower GPU cost on the tiers that need it most, and the density glow looks the
  same on every tier.
- Bad / costs: all of this comes from one GPU architecture (Apple M5 Max, tile-based).
  Immediate-mode desktop GPUs and Adreno or Mali may differ.
- Follow-ups: check against an M6 phone trace. If a smaller target is cheaper there,
  `tier()` on `size` in the reference scene is enough; the engine needs no change.

## Alternatives
| Option | Why not |
|---|---|
| Keep the ¾ / ½ scale | Measured slower, and it changes the look per tier |
| Grow the target on lower tiers | No evidence past 128²; 256² was no faster |
