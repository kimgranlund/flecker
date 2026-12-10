---
title: ADR-0027 NFR-006 means no objects per frame, checked against a boxing budget
status: accepted
updated: 2026-12-08
deciders: project lead
related: [NFR-006, NFR-003, NFR-001, specs/runtime-lifecycle]
---

# ADR-0027: What "zero allocations" in the frame loop means

## Context
NFR-006 asks for zero allocations in the steady-state frame loop. A sampling heap profile
of the reference scene in Chromium (`e2e/m5-perf.spec.ts`) found one real per-frame
allocation, a closure in `WebGL2Backend.setUniform`, which is now removed. What remains is
about 200–300 B a frame spread over the hot functions (`bind`, the loop's `tick`,
`syncFrame`, the pointer `move` handler, operator frame hooks). These are V8 HeapNumber
boxes: a double crossing a call boundary that isn't inlined, a `requestAnimationFrame`
timestamp, `PointerEvent.clientX`, a uniform argument. Plain JavaScript can't avoid them,
and they die in the young generation. The profiler reports only the function, not the
type, so "zero bytes" can't be the test.

## Decision
We will read NFR-006 as: the frame loop creates no objects, arrays, closures or strings.
We will check it with a budget. Over a steady window with the pointer moving, core and std
may allocate at most 1 KB a frame, and the heap after GC must not grow. The default run is
5 s; `PP_SOAK=1` runs 60 s. Every frame-path allocation found in review is still removed.

## Consequences
- Good: the test is stable and catches what matters. An object or array per pass per frame,
  or a leak, goes over the budget or grows the heap.
- Bad / costs: a single small object per frame (about 16–32 B) can hide under the budget.
  Code review of the frame path stays necessary.
- Follow-ups: if the boxing ever matters (GC pauses on a phone trace in M6), move frame
  values into `Float64Array`s.

## Alternatives
| Option | Why not |
|---|---|
| Assert zero sampled bytes | Fails on engine boxing that no JS change removes |
| Heap snapshot diff only | Catches leaks, not churn: collected garbage never shows |
| Move every frame value into typed arrays now | Large churn for a cost not yet seen in a trace |
