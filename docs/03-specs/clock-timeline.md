---
title: Clock and timeline
status: implemented
updated: 2026-12-08
related: [FR-015, FR-020, FR-021, FR-023, FR-024, FR-093, ADR-0002]
---

# Clock and timeline

## Summary
The clock turns wall time into **scene time** (scaled, pausable, seekable) and named
**phases** (0→1 progress values such as `intro`). Because position is stateless
([ADR-0002](../06-decisions/ADR-0002-stateless-position.md)), seeking just sets time.

## Requirements covered
FR-015, FR-020, FR-021, FR-023, FR-024, FR-093.

## Time domains
| Domain | Uniform | Definition |
|---|---|---|
| Wall | `uWall` | Seconds since `running`, unaffected by pause/scale. Rarely used. |
| Elapsed | `uElapsed` | Seconds of play (pausable, seekable), unscaled. Drives intros and phases. |
| Scene | `uTime` | `(elapsed + startOffset) × timeScale`. Drives shapes, sequences, drift. |
| Phase `x` | `uPhase_x` | Derived 0→1 from elapsed (e.g. intro). |

The reference uses elapsed for the intro and scaled scene time for shapes; making both
explicit avoids its implicit `0.06 × 5.67` constant (I-21).

## Options (Normative)
```ts
interface ClockOptions {
  timeScale?: number;        // default 1
  startOffset?: number;      // seconds added before scaling (FR-024)
  phases?: Record<string, { delay: number; duration: number; ease?: Ease }>;
  loop?: { duration: number } ; // optional global loop for posters/exports
}
```
Operators can declare phases through `hooks.phases(values)`: `intro` registers `<set>.intro`
(for example `main.intro`) with its own `delay` and `duration` params. The compiler
returns these phases and the player merges them with `clock.phases`; changing `delay` or
`duration` updates the clock without recompiling ([ADR-0021](../06-decisions/ADR-0021-child-plugins-extra-channel-frame-hooks.md)).
Reduced motion jumps to the end of every phase, operator phases included.

## Sequence timing (FR-015)
For steps `i = 0..N-1` with `hold_i`, `blend_i`:
```
period = Σ (hold_i + blend_i)
t' = uTime mod period
find step i where t' falls; k = clamp((t' − start_i − hold_i) / blend_i, 0, 1)
from = i, to = (i + 1) mod N, blend = ease(k)
```
Computed on the CPU once per frame (cheap) by `sequence`'s `frame` hook and passed as the
`from`, `to` and `k` outputs. M3's `sequence` takes one `hold` and one `blend` for every
step; per-step arrays can come later without changing the outputs.

## Seek (FR-021)
`seek(t)` sets elapsed = t, recomputes phases and sequence state, marks dirty. Simulations
are reset (their state depends on live input). Stateless output at t equals continuous play
to t within floating-point tolerance.

## Timeline keyframes (FR-023, should)
```ts
defineScene({
  // …
  timeline: {
    'passes.0.look.color': [[0, '#5E8484'], [10, '#8A6E9E', 'easeInOut']],
    'passes.0.look.size': [[0, 2], [5, 4], [10, 2]],
  },
});
```
Per [ADR-0035](../06-decisions/ADR-0035-timeline-keyframes.md): keys are `[time, value,
ease?]` in scene time, strictly increasing; `ease` shapes the segment ending at its key; the
first and last values hold outside the keys. Only value params (`float`, `int`, `angle`,
`vec2`–`vec4`, `color`) can be keyframed, and colours mix in linear light. Tracks are
compiled to typed arrays and evaluated on the CPU each frame, before operator frame hooks,
straight into the param's uniforms: no `params.set`, no recompile, no allocation.
`params.get` keeps the last value set. Errors are reported at `timeline.<path>`.

## Posters (FR-093, could)
`player.poster(t, { width, height, dpr })` renders one frame at elapsed time `t` (default:
now) into an offscreen target and returns a PNG `Blob`. `width` and `height` are CSS px, the
scene's world units, so a poster lays the scene out as a player of that size would; the PNG is
`width × dpr` by `height × dpr`. Each defaults to the player's current value, so `poster()`
is the frame on screen. Simulations don't step and pointer signals restart from rest, as
after `seek`: a poster shows the scene without interaction, and the live player loses any
pointer effect in progress. The canvas keeps its time and keeps playing. Colours are
un-premultiplied into the PNG. It resolves `null` with an `error` (path `poster`) before
`ready`, in fallback, after `destroy`, on a lost context, for a bad size, or one over the
GPU's renderbuffer limit.

## Implementation
- **Built (M1):** time domains, `timeScale`, `startOffset`, phases with easing, `loop`, seek — `packages/core/src/runtime/clock.ts`, tested in `packages/core/test/clock.test.ts`.
- **Built (M3):** operator phases from `hooks.phases` merge into the clock as `<set>.<name>` (`Clock.setPhases`); `std/sequence` times its steps on the CPU in `hooks.frame` (period `n × (hold + blend)`, smoothstep or linear ease). Phases run on elapsed time, scene shapes on scene time. Tested in `packages/std/test/scene.test.ts` and parity 2–3 in `e2e/m3-std.spec.ts`.
- **Built (M8):** posters, `player.poster` in `runtime/player.ts` (PNG encoding through a 2D canvas) and `Backend.poster` in `backend/webgl2.ts`. Tested in `e2e/m8-poster.spec.ts`: on the high tier (linear, present pass) and the low tier, a poster at `t` matches a screenshot of the paused canvas at `t`, differs from another time, repeats exactly, takes a size and pixel ratio, and leaves the canvas's time and playback as they were.
- **Built (M8):** timeline keyframes ([ADR-0035](../06-decisions/ADR-0035-timeline-keyframes.md)): `Scene.timeline`, compiled by `compile/timeline.ts` into tracks of typed arrays, mixed by the player in `runTracks` before operator frame hooks. Tested in `packages/core/test/timeline.test.ts` (mixing, eases, ints, angles, linear colours, every refusal at its path) and `e2e/m8-timeline.spec.ts` (a backdrop red → green over 5 s, read from posters on high and low: 188 sRGB halfway, the linear midpoint; no recompile and no `params.set` while playing; the JSON round trip). `e2e/m5-perf.spec.ts` keyframes a colour and a float on the reference scene in its allocation check: tracks add nothing measurable (an ease called per track boxed its argument, so the eases are inlined).
