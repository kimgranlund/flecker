---
title: ADR-0007 sRGB authoring, linear maths, premultiplied alpha, explicit output encode
status: accepted
updated: 2026-12-08
deciders: project lead
related: [FR-043, specs/color-and-blending, I-24]
---

# ADR-0007: Explicit colour pipeline

## Context
The reference linearises colours on the CPU but writes them straight to the sRGB canvas,
so they display darker than authored (I-24). Designers will specify brand hex values and
expect to see them.

## Decision
We will author in sRGB, compute in linear, blend premultiplied, and encode to sRGB on
output. On `high` and `medium` tiers, screen passes render into a linear RGBA16F target and
a final `present` pass encodes. On `low`, encoding happens per draw (one pass fewer,
slightly incorrect overlaps).

## Consequences
- Good: authored colours match on screen; blending is physically sensible.
- Bad: one extra full-screen pass and a screen-size half-float target on high/medium.
- Measured (M5, [profile](../01-research/m5-profile.md)): on this Mac the present path
  costs 0.17–0.23 ms of GPU time at 2880×1800 (about 15 % of the reference frame) and
  0.05–0.19 ms at a `medium` phone size. The scene target takes 41 MB at 2880×1800 and
  5.9 MB at 585×1266. Built with a 1×1 RGBA16F warm target so programs don't specialise in
  the first frame (NFR-004).
- **Caveat:** these are emulated, CPU-throttled figures from a fast GPU; nothing here ran
  on a mid phone. The M6 phone trace confirms or reverses this.
- **Reverses if:** on the M6 mid phone at `medium`, the present pass costs more than 2 ms
  or the scene falls below 50 fps (NFR-002) and per-draw encoding restores it. Then
  `medium` moves to per-draw encoding like `low`; `high` keeps the present pass.

## Alternatives
| Option | Why not |
|---|---|
| Do what the reference does | Colours don't match the brand |
| Work entirely in sRGB | Additive glow and density boosts look wrong |
