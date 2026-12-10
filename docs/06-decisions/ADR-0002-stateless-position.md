---
title: ADR-0002 Stateless position, opt-in state
status: accepted
updated: 2026-12-07
deciders: project lead
related: [FR-010, FR-021, FR-030, I-01, I-02]
---

# ADR-0002: Stateless position by default, state only in simulations

## Context
The reference computes every particle's position analytically on the GPU from Halton
`(u, v)` and time, and stores only pointer-scatter offsets in a texture (I-01, I-02). This
keeps CPU cost near zero and makes time seekable.

## Decision
We will require particle positions to be a pure function of attributes, scene time,
params and signals. Any per-particle state must be declared as a simulation (ping-pong
texture) and read by an operator.

## Consequences
- Good: seek, scrub, posters, deterministic golden tests, near-zero CPU per frame.
- Good: sims can sleep; idle cost approaches zero (NFR-005).
- Bad: effects needing history (trails, flocking, collisions) must be sims and cost a pass each.
- Bad: each pass that needs position re-evaluates the pipe on the GPU (the linker shares code, not computation). Acceptable at 70k; revisit with a "bake position to texture" pass if profiles show it ([Q-012](open-questions.md#q-012)).

## Alternatives
| Option | Why not |
|---|---|
| Full GPU state (positions in textures, integrated each frame) | Loses seek/determinism; every scene pays a sim pass |
| CPU particles | Too slow at 70k; allocations and uploads each frame |
