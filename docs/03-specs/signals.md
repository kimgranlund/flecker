---
title: Signals
status: draft
updated: 2026-12-10
related: [FR-033, FR-034, FR-035, ADR-0024, ADR-0032]
---

# Signals

## Summary
Signals turn page inputs into uniforms once per frame. A scene names them
(`signals: { pointer: pointerTrail() }`); plugins receive one as a child ref
(`repel(signal('pointer'))`) and read its fields as `$s.<child>.<field>`
([ADR-0024](../06-decisions/ADR-0024-state-buffers-signals-density.md)). Signals may also
publish CPU values for `sleepWhen` predicates.

## Requirements covered
FR-033 – FR-035.

## Contract (Normative)
```ts
defineSignal({
  name: 'std/pointerTrail',
  params: { size: p.int(24, { structural: true }), life: p.float(100), speedGain: p.float(1e4), every: p.float(0) },
  uniforms: (v) => ({ points: { type: 'vec4', array: v.size } }),  // layout from param values
  cpu: { idleFor: Infinity, lifetime: 0 }, // CPU values and their defaults
  hooks: {
    enabled: (env) => env.finePointer && !env.reducedMotion,   // FR-034 default
    attach: (ctx) => state,                // add passive listeners to ctx.canvas; preallocate
    update: (state, ctx, uniforms, cpu) => { /* write into uniforms.points (Float32Array) and cpu.idleFor */ },
    detach: (state) => { /* remove listeners */ },
  },
});
```
- `uniforms` maps field names to `'float' | 'vec2' | 'vec3' | 'vec4'` or `{ type, array }`. Each field gets a preallocated `Float32Array`; GLSL sees `uniform <type> uSig_<scene key>_<field>[<array>]`.
- `update` runs once per frame before frame hooks, with `ctx = { dt, elapsed, view, values, canvas }`. `dt` is elapsed time, not scene time. It must not allocate (NFR-006).
- `enabled(env)` gets `{ finePointer, reducedMotion }`. A disabled signal is not attached; its uniforms stay zero and its CPU values keep their defaults (`idleFor` = ∞), so programs are identical either way. `finePointer` is `matchMedia('(hover: hover) and (pointer: fine)')`; a change to it or to reduced motion re-attaches every signal from rest.
- A hook that throws is reported with the signal's path; a throwing `update` detaches that signal.
- Params live at `signals.<name>.<param>`; a structural param (`size`) re-prepares the scene.
- A child spec may name the signal it expects (`{ kind: 'signal', type: 'std/pointerTrail' }`); a mismatch, an unknown signal name or an unknown field is an error with the path.

## Built-ins (`@flecker/std`)
| Signal | Uniforms | CPU values | Notes |
|---|---|---|---|
| `viewport` | `size` (w, h, minSide, dpr) | `width`, `height` | Same values as `$view`; for plugins that want it as a signal. |
| `pointer` | `pos` (CSS px from centre, y up), `down`, `velocity` (px/s) | `active`, `idleFor` | Fine pointers only by default. |
| `pointerTrail` | `points[size]` (x, y in CSS px from centre, y up; strength × envelope; age in s) | `idleFor` (s), `lifetime` (`life` in s) | Ring buffer. With `every` 0, at most one new point per frame; with `every` > 0 (s), a point at each tick of that clock, placed along the frame's move, so the ring holds the same stretch of time at any frame rate ([ADR-0041](../06-decisions/ADR-0041-spring-simulation.md)). Strength `min(speed² × speedGain, 1)` with speed in min-side units per 1/60 s; age += 60·dt; envelope rises with sin over the first 30 % of `life` frames and falls over the rest. A slot never written has strength 0 and an age far past any life. Readers of `xyz` take `points[i].xyz`. |
| `drops` | `points[size]` (x, y in CSS px from centre, y up; age in s; strength) | — | A press drops strength 1; a move drops `moveStrength` at most every `interval` s. On for touch too, off under reduced motion ([ADR-0032](../06-decisions/ADR-0032-drops-signal-on-touch.md)). Feeds `ripple`. |
| `scroll` | `progress` (0–1 as the canvas crosses the viewport), `velocity` | `progress` | Passive scroll listener on `window`. |

## Rules
- Listeners are passive and attached to the canvas (or `window` for scroll).
- Pointer coordinates use a cached `getBoundingClientRect`, refreshed on resize and scroll (capture), as in the reference.
- Signals never allocate per event; ring buffers are preallocated `Float32Array`s.
- Entering or leaving reduced motion re-evaluates `enabled` and clears signal state.
- `destroy` and scene swaps detach every signal.

## Implementation
- **Built (M4):** `defineSignal` in `packages/core/src/define/define.ts`; layouts and arrays in `compile/particles.ts` (`compileSignals`); `runtime/signals.ts` attaches, updates (before operator frame hooks) and detaches; the backend uploads each array with `uniform{1,2,3,4}fv` every frame. Built-ins in `packages/std/src/signals.ts`. Tested in `packages/std/test/signals.test.ts` (trail strength, envelope, idle time, gating), `e2e/m4-core.spec.ts` (a custom signal with an array field, FR-035; reduced motion) and `e2e/m4-std.spec.ts` (real pointer moves; the touch-emulated project gets no trail, FR-034).
- **Built (M7):** `drops` for Tide's ripples, in `packages/std/src/signals.ts`; tested in `e2e/m7-tide.spec.ts` (a press moves the sheet near it and not far away, on the touch-emulated project too; nothing under reduced motion).
- **Built (M11):** `pointerTrail` records each point's age in `w`, records on a fixed clock with `every`, and publishes `lifetime` for a spring's `sleepWhen` (FR-037, FR-039, ADR-0041); tested in `packages/std/test/signals.test.ts` (ages in seconds; a 1/30 s frame records two points along the move and a 1/120 s frame one every other frame).
- **Fixed (M6):** `pointerTrail`'s `update` is straight-line code. A path that steady pointer motion never takes (the fade's falling half, a frame with no move) deoptimised it the first time it ran, and unoptimised it boxed about 4.9 KB a frame until V8 optimised it again. This failed ADR-0027's budget at random ([Q-016](../06-decisions/open-questions.md#q-016)). Its last position and idle time stay in a `Float64Array`. Frame hooks in std should avoid branches that only rare input takes.
