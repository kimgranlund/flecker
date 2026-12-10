---
title: ADR-0020 Prepare on macrotasks, warm programs before first draw, keep uniform values per pass
status: accepted
updated: 2026-12-07
deciders: project lead
related: [NFR-004, FR-050, FR-061, specs/scheduler, specs/ir, specs/glsl-linker]
---

# ADR-0020: Prepare on macrotasks, warm programs, per-pass uniforms

## Context
Building M2 surfaced three facts the draft specs didn't account for:

- The scheduler spec drove preparation from the player's rAF. Browsers don't run rAF in
  hidden tabs, so a player mounted in a background tab would never reach `ready` (FR-050).
- Programs can finish compiling on their first draw, not at link. In Chromium's software
  GL, a scene with 8 distinct programs linked in budgeted steps still produced a 230 ms
  first frame (NFR-004 allows 50 ms). A warm draw into a 1×1 off-screen target didn't help:
  drivers specialise per target and state.
- The IR spec had one global uniform table. Identical passes share one program by hash
  (glsl-linker caching), but they need different values (two discs, two colours).

## Decision
- We will drive staged preparation from macrotasks (`MessageChannel`) with a time budget
  per task, waiting on a short timer while the GPU compiles. While the page is hidden,
  steps don't wait on parallel compile. A task's first step runs in a new task, and a
  cancel from inside a step takes effect when that step returns.
- We will warm each new program during start-up with one draw into a 1×1 scissor of the
  canvas, using the pass's blend state, and wait on a fence before the next. The canvas is
  hidden until `ready` and cleared before the reveal. Synchronous swaps and context
  restores skip the warm draws.
- We will keep uniform values per pass in the backend and upload a pass's full set when
  another pass used the shared program last, otherwise only what changed.

## Consequences
- Good: hidden-tab mounts reach `ready`; the NFR-004 long-task test passes with 8 programs;
  two identical passes share one compile yet draw different values; `params.set` uploads
  one uniform (FR-061).
- Bad / costs: start-up takes longer in wall time (about 260 ms for 8 programs under
  software GL) because GPU work is spread over tasks; the warm draw touches one pixel of a
  hidden canvas; a pass alternating with its twin re-uploads its uniforms each frame.
- Follow-ups: background swaps (FR-062, M6) reuse this task model at a lower budget; check
  warm-draw benefit on real GPUs in the M5 profiles.

## Alternatives
| Option | Why not |
|---|---|
| Keep rAF driving, plus `requestIdleCallback` | Neither runs in a hidden tab; idle callbacks are throttled too |
| Block on `gl.finish()` per program | Still a main-thread stall per program; no better than a fence |
| Warm into an off-screen target | Measured: doesn't remove the first-frame stall |
| One program per pass, never shared | Doubles compiles for identical passes and breaks hash caching |
| Global uniform table, re-upload everything per draw | Wastes uploads every frame for every pass |
