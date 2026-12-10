---
title: ADR-0013 Cancel the frame loop when hidden and resume on visible
status: accepted
updated: 2026-12-07
deciders: project lead
related: [Q-008, FR-051, specs/runtime-lifecycle]
---

# ADR-0013: Cancel the frame loop when hidden

## Context
When the page is hidden or the canvas is off-screen, nothing is drawn (FR-051). The
reference keeps a cheap rAF ticking; cancelling saves wake-ups and power but risks resume
races ([Q-008](open-questions.md#q-008)).

## Decision
We will cancel the rAF when the canvas becomes invisible and request a new one when it
becomes visible again. At most one rAF is ever pending, and the first frame after resume
resets the frame timer so scene time doesn't jump.

## Consequences
- Good: no callbacks at all while hidden; lower power use on battery devices.
- Bad / costs: resume paths (visibility, IntersectionObserver, context restore, reduced-motion changes) must all go through one `requestFrame()` guard.
- Follow-ups: M1 tests cover rapid hide/show toggles and hide during context loss, and check that only one loop is ever running.

## Alternatives
| Option | Why not |
|---|---|
| Keep a cheap rAF ticking (reference) | Simpler, but wakes the main thread every frame for nothing |
