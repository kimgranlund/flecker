---
title: ADR-0018 A pass that throws during a frame is skipped, not fatal
status: accepted
updated: 2026-12-07
deciders: project lead
related: [FR-044, NFR-040, NFR-053, specs/runtime-lifecycle]
---

# ADR-0018: Skip a pass that throws during a frame

## Context
The runtime-lifecycle spec covers errors during start-up (emit `error`, go to `fallback`)
but not errors thrown while frames run, for example by a `raw` pass's `execute`. Errors
must never throw into host code (NFR-040) and must name the scene path (NFR-053).

## Decision
We will catch any exception from a pass during a frame, emit one `error` event naming the
pass's scene path (for example `passes.0`; path format per [ADR-0019](ADR-0019-dot-paths-and-compile-failures.md)), and skip that pass for the rest of the
session. Other passes keep running. `setScene` gives every pass a fresh start.

## Consequences
- Good: one broken plugin doesn't take down the whole animation, and the page never sees an exception.
- Bad / costs: the picture may be incomplete without the author noticing unless they listen for `error`; one `try` per pass per frame.
- Follow-ups: devtools (M8) shows skipped passes.

## Alternatives
| Option | Why not |
|---|---|
| Go to `fallback` on any frame error | One faulty optional pass would hide the whole animation |
| Retry the pass every frame | Floods `error` events and repeats the cost of the failure each frame |
