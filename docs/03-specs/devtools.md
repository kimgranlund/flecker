---
title: Devtools
status: implemented
updated: 2026-12-08
related: [FR-090, FR-091, FR-092]
---

# Devtools (`@flecker/devtools`)

## Summary
A dev-only overlay attached with `attachDevtools(player)`. Everything it shows is
generated from data the runtime already has: param schemas, IR, source maps, GPU timers.

## Requirements covered
FR-090 – FR-092.

## Panels
| Panel | Content |
|---|---|
| **Params** | Auto-generated controls from schemas, grouped by scene path; colour pickers, sliders with ranges and units; "structural" badge on params that recompile. |
| **Timeline** | Scene time scrubber, play/pause, speed, phase markers, sequence step indicator. |
| **Graph** | Pass list in execution order, reads/writes, active/sleeping state, target sizes and formats. |
| **Perf** | Per-pass GPU ms (`EXT_disjoint_timer_query_webgl2` when available), JS ms per frame, fps, current tier. |
| **GLSL** | Generated source per program with plugin-annotated line ranges; compile errors inline. |
| **Presets** | Export current params as JSON (FR-092), download, load, and a diff against the scene's own values with a reset per param. |

## Live mode
Devtools switches the compiler to live mode ([glsl-linker](glsl-linker.md) step 6) so
shapes can be swapped from a dropdown without recompiling.

## Constraints
- Zero cost when not attached (separate package, no hooks in hot paths except an optional `onFrame` callback list).
- Panel UI is plain DOM in a shadow root with its own small stylesheet; no framework
  dependency and no Nowind (page-only, [ADR-0025](../06-decisions/ADR-0025-nowind-for-ui.md)).

## What devtools reads ([ADR-0034](../06-decisions/ADR-0034-devtools-inspection-hooks.md))
- `player.debug.inspect()`: the IR (passes, reads and writes, targets, programs with GLSL and
  source maps), every param with its schema, value and whether it is structural, and the tier.
- The `scene` event: a new compile is current, so panels rebuild.
- `player.debug.timePasses(on)` and `player.debug.passTimes()`: per-pass GPU ms, a few frames late.
- `player.params`, `player.clock`, `player.awake` and the `frame` event, as before.

## Live mode is not built
[ADR-0004](../06-decisions/ADR-0004-glsl-codegen.md)'s live mode is left out of M8
([tooling plan](../04-plans/tooling-plan.md)): shape changes rebuild in the background
(FR-062), and live mode would grow core.

## Implementation
- **Built (M8):** the player hooks above, in `packages/core/src/runtime/player.ts` and
  `backend/timer.ts`; tested in `e2e/m8-hooks.spec.ts`.
- **Built (M8):** `packages/devtools`, `attachDevtools(player, { parent, panel, collapsed,
  position })` returning `{ element, show, detach }`. `position` sets `--flecker-devtools-top` and
  `--flecker-devtools-right` on the host, which a page's CSS may also set; collapsed, the overlay
  shrinks to a labelled button. A fixed overlay whose host (`[data-flecker-devtools]`)
  holds an open shadow root with its own stylesheet, a tab per panel, and a status line with
  the last `error` or `warn`. Panels rebuild on the `scene` event; `detach` removes the
  element and every listener and subscription.
  - **Params** (FR-090): one control per visible param, grouped by path in `<details>`;
    sliders where a param has a range, number fields, colour pickers that keep alpha,
    checkboxes, selects, text fields. Refs are shown read-only. Each control subscribes to
    its param, so values set elsewhere show.
  - **Timeline:** play and pause, a scrubber that seeks, elapsed and scene time, the tier,
    and a progress bar per phase.
  - **Presets** (FR-092): export, download and load preset JSON; the params that differ
    from the scene's own values (taken when the scene is first seen, kept across its
    structural rebuilds), each with a reset.
  - Tested in `e2e/m8-devtools.spec.ts`: every reference-hero param is edited through its
    control with no errors, export → load round-trips, reset, play, seek and detach.
  - **Graph** (FR-091): passes in execution order with kind, particle set and count, reads
    and writes, and program; each simulation's state badge (awake or asleep, from
    `player.awake`); the offscreen targets with size and format, and the simulation state.
  - **Perf** (FR-091): frames per second and the mean frame interval from `frame` events,
    the tier, and a box that switches on per-pass GPU timing (`debug.timePasses`) and lists
    milliseconds per pass with a total. Where the timer extension is missing the box stays
    off and says so; `detach` switches timing off.
  - **GLSL** (FR-091): one entry per program, named by the passes that use it; vertex or
    fragment source with line numbers. Lines are marked by the plugin use their source map
    names, with a label where each use starts. A use named by an `error` event (a failed
    compile, NFR-053) is marked with the message.
  - Tested in `e2e/m8-devtools.spec.ts`, which also runs in `chromium-gpu` so the Perf panel
    shows real GPU times.
- **In the gallery (M8):** `examples/m7/?devtools` imports `@flecker/devtools` only with the flag
  and attaches it below the scene nav, collapsed on narrow screens; panels follow scene swaps.
  Tested in `e2e/m8-devtools.spec.ts` (no devtools request without the flag).
- **Not built in M8:** the Timeline panel's speed control (the clock's speed is not public),
  its sequence step indicator, and the Perf panel's JS milliseconds per frame (the player
  does not report its own frame time).
