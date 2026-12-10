---
title: ADR-0032 The drops signal stays on for touch
status: accepted
updated: 2026-12-08
deciders: project lead
related: [FR-033, FR-034, FR-100, specs/signals, 04-plans/showcase-plan]
---

# ADR-0032: The drops signal stays on for touch

## Context
FR-034 turns pointer signals off on coarse, non-hover pointers by default and under reduced
motion. That keeps hover effects such as `pointerTrail`'s repel from following a finger that
is only scrolling the page. The M7 Tide scene ([showcase plan](../04-plans/showcase-plan.md))
drops ripples where the sheet is touched, and on phones touch is the only input. `ripple` also
needs each point's age in seconds, which `pointerTrail` doesn't give (its third component is
strength × envelope).

## Decision
We will add `std/drops`, a signal of recent drops (`points[size]` = x, y, age in seconds,
strength). A press drops one of strength 1; a move drops one of `moveStrength` at most every
`interval` seconds. Unlike the other pointer signals its `enabled` hook ignores
`finePointer`: it attaches on touch too, and only reduced motion turns it off. Its listeners
are passive like every signal's, so it never blocks scrolling; a tap is a deliberate act, not
a hover.

## Consequences
- Good: Tide responds to taps on phones; ripples age in seconds, independent of frame rate.
- Bad / costs: one pointer signal departs from FR-034's default, so the touch-emulated e2e
  project sees drops where it sees no trail. A finger that scrolls past the canvas starts a
  drop on `pointerdown` (a ripple, never a blocked scroll).
- Follow-ups: none.

## Alternatives
| Option | Why not |
|---|---|
| Add an age to `pointerTrail` | Changes its uniform for `repel`, `vortex` and every scene that reads it, and it stays off on touch |
| A `touch` param on `pointerTrail` | `enabled` sees only the environment, not params; and the trail's strength comes from speed, so a tap scores 0 |
| Ripples on fine pointers only | Phones would show a sheet that ignores touch |
