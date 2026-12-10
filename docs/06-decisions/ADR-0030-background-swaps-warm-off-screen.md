---
title: ADR-0030 Background swaps warm canvas programs in an off-screen target
status: accepted
updated: 2026-12-08
deciders: project lead
related: [FR-062, NFR-004, ADR-0020, specs/scheduler]
---

# ADR-0030: Background swaps warm canvas programs off-screen

## Context
- [ADR-0020](ADR-0020-scheduler-tasks-warm-draws-per-pass-uniforms.md) warms each new
  program at start-up with one draw into a 1×1 scissor of the canvas, which is hidden
  until `ready`. It does not cover swaps once frames are showing.
- From M6, `setScene`, structural params and tier step-downs all prepare in the background
  (FR-062). With `preserveDrawingBuffer: false`, any draw into the canvas outside a frame
  makes the browser present the cleared drawing buffer: a blank frame. `e2e/m6.spec.ts`
  counted one or two such draws per swap with canvas warm draws, on `high` and `low` alike.
  The M5 step-down to `low` had the same blank frame.
- The approved M6 plan proposed moving warm draws into the next animation frame. That ties
  preparation to rAF again, which ADR-0020 moved off so hidden tabs still prepare.
- ADR-0020 also records that an off-screen target didn't warm the canvas program in
  Chromium's software GL at start-up.

## Decision
We will warm programs that draw to the canvas in a 1×1 RGBA8 off-screen target once frames
are showing (`PrepareOptions.offscreen`). Start-up keeps ADR-0020's hidden-canvas warm, and
programs that draw to the linear scene target keep warming in its RGBA16F twin.

## Consequences
- Good: no blank frame on any swap. On this Mac's GPU, swapping a 20k scene for the 70k + 4k
  reference scene kept every frame within 20 ms on `high` and on `low`
  (`e2e/m6-perf.spec.ts`, `chromium-gpu`). Preparation stays on macrotasks.
- Bad / costs: on drivers that specialise per target, the first real frame after a swap
  may still finish a program; one more 1×1 texture and framebuffer.
- Follow-ups: the M6 device traces time a swap on a mid phone. If a frame there exceeds
  50 ms after a swap, warm in frames instead (one program per frame, before drawing).

## Alternatives
| Option | Why not |
|---|---|
| Warm in the next animation frames (the plan) | Couples preparation to rAF (ADR-0020); not needed where measured |
| Keep warming in the canvas | Presents a blank frame on every swap |
| No warm draws after reveal | Drivers that compile at first draw then do all of it in one frame |
