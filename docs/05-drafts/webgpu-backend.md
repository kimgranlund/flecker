---
title: WebGPU backend
status: draft
updated: 2026-12-08
---

# WebGPU backend

> Draft: not a commitment. Promote to a spec or withdraw within 60 days.

## The idea
Add `WebGPUBackend` implementing the same `Backend` interface ([ir](../03-specs/ir.md)),
with WGSL program sources and compute passes for simulations.

## Why it might matter
- Simulations become compute dispatches (no full-screen quad, no float-render extension dependency).
- Storage buffers could hold baked positions (helps [Q-012](../06-decisions/open-questions.md#q-012)).
- Potential to go well past 70k particles.

## Sketch
- Plugins gain an optional `wgsl` chunk alongside `glsl`; the linker gets a WGSL mode with the same placeholders.
- `PassIR.kind: 'simulate'` maps to a compute pipeline; `primitive: 'points'` to instanced quads (WebGPU has no point size).
- Backend selection: `backend: 'auto'` tries WebGPU, falls back to WebGL2.

## What would need to be true
- WebGPU available on our full browser matrix (NFR-020), including iOS Safari.
- Every `@flecker/std` plugin has both GLSL and WGSL chunks, or a reliable translation path.
- Budget headroom: the extra backend must be a separate entry point so core stays ≤ 35 KB (NFR-010).
