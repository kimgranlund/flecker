---
title: ADR-0026 Extra.life, and emitFrom compiles the source set's world pipe
status: accepted
updated: 2026-12-08
deciders: project lead
related: [FR-018, FR-042, ADR-0021, ADR-0024, specs/scene-api, specs/plugin-api, specs/glsl-linker]
---

# ADR-0026: `Extra.life`, and `emitFrom` compiles the source set's world pipe

## Context
M5 adds the reference scene's sparks: 4k points that start on the main shape, drift
outward over a 5 s life, fade in over the first 4 % and out from 30 % to 100 % of it, and
stay hidden until the intro has run. ADR-0021 fixed the `Extra` channel to `intro` and
`highlight`, ADR-0024 added `density`, and new fields need an ADR. The look has no way to
know a particle's life fraction.

`emitFrom(set)` (FR-018) was specified only as "use another set's pipe as the source". The
reference hero's sparks has its own Halton `u`, `v`, so it lies on the shape without following
each main particle, and it does not move with the scatter offset.

## Decision
- We will add `life` to `Extra`, initialised to `0.0`. `drift` writes the life fraction
  (0 at birth, 1 at death); looks read it. Sets without a lifetime operator leave it at 0.
- `emitFrom(source)` will compile the source set's **world-stage** operators into the
  emitting set's program, in place of the `emitFrom` operator, fed by the emitting set's
  own attributes. The source's screen-stage operators (such as `displace`) are not
  included. The emitting set must declare every attribute the copied operators read; the
  compiler declares them on the emitting set with its own seed, the same way the source
  declares them, so authors write nothing extra. Params stay at the source's paths, so one
  slider moves both sets. `emitFrom` must be the first operator in its pipe and its source
  must not itself use `emitFrom`.

## Consequences
- Good: glow looks fade by life without knowing drift's timing; sparks follow param
  changes to the main shape and its intro for free; no position texture is needed.
- Bad / costs: one more float in `Extra`; the source pipe's GLSL is compiled twice (once
  per set), as the reference hero's four programs already were.
- Follow-ups: if M5 profiles show the duplicated pipe costs too much, Q-012's bake pass
  replaces the copy with a texture read.

## Alternatives
| Option | Why not |
|---|---|
| `glowPoint` recomputes life from time and a phase attribute | Ties the look to `drift`'s exact timing and duplicates its params |
| Sample captured main positions from a texture | Needs a position texture, which is Q-012's open decision; sparks would also pick up the scatter offset |
| Copy the whole source pipe, screen stage included | Sparks would move with main's scatter, which the reference does not do |
