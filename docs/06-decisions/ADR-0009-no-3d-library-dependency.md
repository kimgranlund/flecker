---
title: ADR-0009 No third-party 3D/GL library in core
status: accepted
updated: 2026-12-07
deciders: project lead
related: [NFR-010, NFR-012, ADR-0003]
---

# ADR-0009: Write our own minimal WebGL2 layer

## Context
The surface we need is small: programs, buffers, VAOs, float textures, framebuffers,
blend state, point and full-screen draws, timer queries. The reference does all of this in
~20 KB unminified including shaders. Libraries like three.js bring far more than we use.

## Decision
We will implement a minimal WebGL2 backend in `@flecker/core` with zero runtime dependencies.

## Consequences
- Good: meets the 25 KB budget (NFR-010) and NFR-012; full control over state and loss handling.
- Bad: we own GL edge cases (format fallbacks, driver quirks). Mitigated by the browser matrix (NFR-020).
- Follow-ups: a `raw` pass lets users bring three.js for extra effects if they choose.

## Alternatives
| Option | Why not |
|---|---|
| three.js | ~150 KB+; scene-graph model doesn't match ours |
| OGL / regl / twgl | Smaller, but still a dependency for a thin layer we'd wrap anyway |
