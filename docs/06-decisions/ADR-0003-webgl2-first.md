---
title: ADR-0003 WebGL2 only for v1; IR designed for WebGPU
status: accepted
updated: 2026-12-07
deciders: project lead
related: [specs/ir, 05-drafts/webgpu-backend, NFR-020]
---

# ADR-0003: Ship WebGL2 only; keep the IR backend-agnostic

## Context
WebGL2 is available on every target browser (NFR-020) and is what the reference uses.
WebGPU offers compute shaders that would suit simulations, but adding a second backend
early doubles testing and is a common cause of stalled engines.

## Decision
We will ship a single WebGL2 backend in v1. The IR will not contain GL enums or
GL-specific concepts, and program sources are keyed by language so WGSL can be added later.

## Consequences
- Good: one backend to test and optimise; smaller core.
- Bad: no compute shaders; simulations use full-screen fragment passes.
- Follow-ups: the WebGPU draft lists what would need to be true to start ([draft](../05-drafts/webgpu-backend.md)).

## Alternatives
| Option | Why not |
|---|---|
| WebGPU first with WebGL2 fallback | Two backends from day one; WebGPU coverage still uneven on older devices |
| Use an abstraction library (e.g. regl, luma.gl, OGL) | Extra dependency and size; we need very little of their surface (NFR-012) |
