---
title: ADR-0014 Snapshot by copying on hide; no preserveDrawingBuffer
status: accepted
updated: 2026-12-07
deciders: project lead
related: [Q-009, FR-053, specs/runtime-lifecycle, specs/color-and-blending]
---

# ADR-0014: Copy a snapshot on hide

## Context
On hide, the player shows a still image of the last frame (FR-053). Keeping
`preserveDrawingBuffer: true` makes that trivial, but costs bandwidth every frame on tiled
mobile GPUs ([Q-009](open-questions.md#q-009)).

## Decision
We will create the context with `preserveDrawingBuffer: false`. On `pagehide` or hidden we
render one more frame and copy it out in the same task, before compositing, with a
synchronous `drawImage` onto a 2D-canvas overlay. (Amended 2026-12-07: the first wording said
an `<img>`, but filling an image needs an asynchronous encode, which can miss the page
freezing.)

## Consequences
- Good: no per-frame cost; mobile GPUs can discard the buffer as usual.
- Bad / costs: the copy must happen synchronously after the render, which constrains the hide handler.
- Follow-ups: M1 verifies the snapshot on Chrome, Safari and Firefox, including bfcache `pagehide`.

## Alternatives
| Option | Why not |
|---|---|
| `preserveDrawingBuffer: true` | Bandwidth cost on every frame for an image needed once per hide |
