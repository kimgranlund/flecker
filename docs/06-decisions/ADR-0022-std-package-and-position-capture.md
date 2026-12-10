---
title: ADR-0022 Pass kinds and attribute generators in core, plugins in @flecker/std, position capture in the backend
status: accepted
updated: 2026-12-08
deciders: project lead
related: [FR-010, FR-012, FR-041, NFR-010, NFR-011, NFR-042, ADR-0009, specs/architecture, specs/scene-api, specs/ir]
---

# ADR-0022: Core owns pass kinds and attribute generators; `@flecker/std` owns plugins; capture lives in the backend

## Context
- The compiler owns the `draw` template (vertex and fragment `main()`), so a `draw` pass
  can't be an ordinary plugin. The reference plan imported `draw` from `@flecker/std`.
- Every particle set gets default attributes (`uv`, `jitter`), so core needs their
  generators whatever plugins a scene imports.
- NFR-011 wants each built-in plugin tree-shakeable and ≤ 2 KB; core is 13.45 of 25 KB.
- The registry reserves `std/*` for built-ins, which would block `@flecker/std`.
- Parity checks (radius, intro order, morph never through the centre) and NFR-042 need
  particle positions. Reading them in a test page would need GL calls outside the
  backend (rule 2), and pixel heuristics are fragile.

## Decision
- We will keep `particles`, `pipe`, `draw` and the seeded generators `halton`, `random`,
  `random2` and `unitVector` (plus the built-in `index`) in `@flecker/core`, and ship shapes,
  morphs, operators and looks from a new `@flecker/std` package with one entry per plugin.
- `std/*` names stay reserved, by convention rather than security: the registry accepts
  them only from definitions core or `@flecker/std` mark as standard.
- We will add an optional backend capability, `capture(set)`, that runs a set's
  `position_<set>()` through transform feedback at the current time and returns the
  positions. It is compiled only when the player is created with `{ capture: true }` and
  exposed as `player.capture(set)`.

## Consequences
- Good: scenes work with no `@flecker/std` import (a custom shape plus core); plugin size is
  measured per entry; tests measure positions exactly, so determinism and parity checks
  don't depend on rasterisation.
- Bad / costs: core grows by the draw template and four small generators (checked after
  every M3 task); capture adds one program per set when enabled; anyone can mark a
  definition standard, so the reservation only prevents accidents.
- Follow-ups: `density` and `simulate` join core in M4; devtools (M8) may reuse capture.

## Alternatives
| Option | Why not |
|---|---|
| Everything in `@flecker/std` | `draw` is compiler-owned and default attributes are needed by every scene |
| Capture with `readPixels` of a position target | Needs a float render target and a pass per set; transform feedback reads the same function directly |
| Capture in a test-only entry using raw GL | Breaks rule 2 and duplicates the linker's program |
