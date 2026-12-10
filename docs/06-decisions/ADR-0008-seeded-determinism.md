---
title: ADR-0008 Seeded randomness everywhere
status: accepted
updated: 2026-12-07
deciders: project lead
related: [FR-012, NFR-042, I-26]
---

# ADR-0008: All randomness is seeded

## Context
The reference uses `Math.random()` for attributes and per-particle angles (I-26), so no two
loads match. We want golden-image tests, reproducible posters and stable presets.

## Decision
We will use a seeded PRNG (e.g. `sfc32` or `mulberry32`) for every attribute generator and
CPU-side random choice. Seeds derive from `scene.seed` + set name + attribute name.
Shader-side hashes take seeded inputs only.

## Consequences
- Good: same seed + scene + time → same frame (NFR-042); tests are stable.
- Good: changing one set's count doesn't reshuffle other sets.
- Bad: none significant; authors who want variety set `seed: 'random'`.

## Alternatives
| Option | Why not |
|---|---|
| `Math.random()` | Not reproducible |
| One global stream | Edits to one set ripple to others |
