---
title: ADR-0035 Timeline keyframes drive uniforms on scene time, colours mixed in linear light
status: accepted
updated: 2026-12-08
deciders: project lead
related: [FR-023, FR-061, NFR-006, ADR-0002, ADR-0006, ADR-0007, specs/clock-timeline, specs/params]
---

# ADR-0035: Timeline keyframes drive uniforms on scene time, colours mixed in linear light

## Context
FR-023 asks for params keyframed on a timeline, with "animate a colour over 5 s" as the
check. The [clock-timeline](../03-specs/clock-timeline.md) spec sketched `timeline({ path:
[[t, value, ease?], …] })`, "evaluated on the CPU each frame and written via the param
store". Writing through `params.set` would coerce and parse each value every frame: a colour
is a hex string, so every frame would allocate (NFR-006), and every set would notify
subscribers. Its example keyframed `scene.timeScale`, which is not a param. Scenes are
serialisable data (ADR-0006), so keyframes must be too.

## Decision
- **Where.** A scene has an optional `timeline`: param path → keys `[time, value, ease?]`,
  plain data that JSON scenes carry. `ease` (`linear`, `easeIn`, `easeOut`, `easeInOut`,
  default `linear`) shapes the segment that ends at that key. Before the first key the first
  value holds, after the last the last.
- **Time.** Keys are in scene time (`uTime`: scaled by `timeScale`, offset, and wrapped by
  the clock's `loop`), the time shapes and sequences use, so a timeline loops with the scene
  and `seek` lands on the same values as playing (ADR-0002).
- **What can be keyframed.** Value params only: `float`, `int` (rounded), `angle`, `vec2`–
  `vec4` and `color`. Structural params rebuild the scene and can't change per frame; `bool`,
  `enum` and `text` have nothing between two values. Colour params read by a raw pass or a
  hook as a hex string are refused too, since a string per frame allocates. Each refusal is
  a compile `error` at `timeline.<path>`, and the rest of the scene runs.
- **How.** The compiler turns each track into typed arrays of times and uniform data
  (`writeUniform` once per key, so colours are linear). Each frame the player mixes the two
  keys around scene time into a preallocated buffer and uploads it to the param's uniforms,
  and writes numbers and vectors in place for raw passes and hooks. Nothing goes through
  `params.set`: no coercion, no subscriber calls, no allocation. **Colours mix in linear
  light**, the space the shaders blend in (ADR-0007), so a red-to-green fade passes through
  a bright yellow rather than a dark one.
- **The param store.** `params.get` keeps returning the last value set, not the track's;
  a `params.set` on a keyframed path is overwritten on the next frame.

## Consequences
- Good: keyframes cost a few multiplications and one uniform upload per track per frame,
  with no allocation and no recompile (FR-061).
- Good: posters, `capture` and `seek` see the keyframed values at their time, since tracks
  run where operator frame hooks run.
- Bad / costs: `params.get` doesn't show a keyframed param's current value; devtools must
  show the track instead.
- Bad / costs: raw passes that read colour params as strings can't be keyframed.
- Follow-ups: scene-level params (`scene.timeScale`) stay *not yet* in
  [params](../03-specs/params.md); the clock-timeline example uses a look param.

## Alternatives
| Option | Why not |
|---|---|
| Write through `params.set` each frame | Parses and coerces every frame, allocates for colours, and calls subscribers 60 times a second |
| Keys on elapsed time (unscaled, no loop) | Wouldn't loop with a looping scene or follow `timeScale`, unlike everything else that moves |
| Mix colours in sRGB | Authors write sRGB, but sRGB mixes darken the midpoint; the pipeline is linear (ADR-0007) |
| Make `params.get` return the track's value | Needs the value in param form each frame: a hex string per frame for colours |
