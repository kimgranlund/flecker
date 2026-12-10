---
title: ADR-0034 Devtools read the player through player.debug and a scene event
status: accepted
updated: 2026-12-08
deciders: project lead
related: [FR-090, FR-091, NFR-006, NFR-010, specs/devtools, specs/runtime-lifecycle, ADR-0003, ADR-0027]
---

# ADR-0034: Devtools read the player through `player.debug` and a `scene` event

## Context
`@flecker/devtools` (M8, [devtools](../03-specs/devtools.md)) generates panels from data the
runtime already has. Some of it is public: `player.params`, `player.clock`, `player.awake`,
`player.tier` and the `frame` event. The rest is private to the player: the compiled IR
(passes in order, reads and writes, target sizes, each program's GLSL with its source map)
and the param entries with their schemas, whether they are structural, and current values.
Per-pass GPU time needs `EXT_disjoint_timer_query_webgl2` queries around each pass, which
only the backend may issue (rule 2: no GL calls outside the backend). Today the e2e perf
tests time whole frames by wrapping `requestAnimationFrame` from outside.

Devtools must cost nothing when it isn't attached (the devtools spec), core must stay
≤ 35 KB (NFR-010; 28.5 KB now), and the frame loop must not allocate (NFR-006, ADR-0027).

## Decision
We will add one object, `player.debug`, holding everything devtools reads or switches, plus
one event. Grouping keeps the player's own API (play, seek, params, events) about running a
scene, and marks the rest as tooling:

- **`player.debug.inspect()`** returns `null` before the first compile, else
  `{ ir, params, tier }`: the current IR as compiled (shared, not copied) and one entry per
  param path, `{ path, param, value, structural }`, where `param` is the param's schema
  (type, default, range, unit, options). It allocates, so it is for panels to call when they
  refresh, never per frame.
- **A `scene` event** (on `player.on`, with the other events) fires each time a compile becomes current: at start-up, after a
  `setScene` swap, a structural param change, a tier change and a context restore. Panels
  rebuild on it.
- **`player.debug.timePasses(on)`** turns per-pass GPU timing on or off and returns whether the
  context supports it. While on, the backend wraps each active pass in a `TIME_ELAPSED`
  query from a small pool and reads finished results a few frames later, discarding
  disjoint ones. **`player.debug.passTimes()`** returns the latest milliseconds by pass id, in a
  map the backend reuses (no allocation per read). While off, the backend makes no query and
  checks one boolean per frame. The backend gains `setTiming?(on)` and `timings?()` as
  optional capabilities, so other backends can leave them out (ADR-0003).

## Consequences
- Good: devtools needs no access to private fields and makes no GL calls; detaching leaves
  nothing running. The same surfaces serve tests and the perf tool.
- Good: the IR stays backend-agnostic: timings are keyed by pass id, not GL objects.
- Bad / costs: about 1 KB of core (budgeted in the [tooling plan](../04-plans/tooling-plan.md));
  `inspect` exposes the IR's shape, so IR changes become visible to devtools (it is
  versioned with core, so this is acceptable before 1.0).
- Bad / costs: GPU times arrive a few frames late and are missing on contexts without the
  extension (Firefox, Safari): the Perf panel says so.
- Follow-ups: the [devtools](../03-specs/devtools.md) and
  [runtime-lifecycle](../03-specs/runtime-lifecycle.md) specs list the API.

## Alternatives
| Option | Why not |
|---|---|
| Devtools wraps the WebGL context from outside, as `e2e/perf.js` does | GL calls outside the backend (rule 2); it can time frames but not passes, since it can't tell where one pass ends |
| A `debug: true` player option that keeps timing always on | Costs queries for every user who leaves it on; an attachable switch is cheaper and can be flipped from devtools |
| Put `inspect`, `timePasses` and `passTimes` directly on the player | Mixes tooling into the API scenes are run with; grouping under `debug` was chosen in review |
| Expose `compiled` and `backend` as public fields | Makes every internal a public API and invites writes into it |
| Emit pass times through the `frame` event | Puts timing data in the hot path for every listener, attached or not |
