---
title: ADR-0041 Pointer physics is one spring simulation with offset and velocity, integrated exactly
status: accepted
updated: 2026-12-10
deciders: project lead
related: [FR-036, FR-037, FR-038, FR-039, FR-030, FR-031, FR-033, FR-034, ADR-0002, ADR-0024, ADR-0008]
---

# ADR-0041: Pointer physics is one spring simulation with offset and velocity, integrated exactly

> Amended 2026-12-10 after the [M11 spike](../01-research/m11-spring-spike.md): the force is a
> path integral over trail segments, the trail records on a fixed clock with each point's age
> in `w` (not its heading), mass stiffens the spring, sleep waits for the trail, and at most 4
> sub-steps a frame. Q-023 is answered with (a).

## Context
Pointer interaction has no momentum. `std/repel` is stateless, so particles are home the
frame after the pointer leaves; `std/scatter` keeps only an offset that decays, so nothing
overshoots, and it pushes each particle in its own random direction. The
[pointer-physics plan](../04-plans/pointer-physics-plan.md) (M11) asks for inertia,
overshoot, a wake along the pointer's path and varied mass (FR-036 – FR-039). The limits:
position stays a function of its inputs, with per-particle state only in declared
simulations (ADR-0002); a simulation has one `vec4` per particle, stepped by transform
feedback with `dt` in elapsed seconds (ADR-0024); randomness is seeded (ADR-0008); the
pointer trail is a ring of `vec3` points (FR-033); and the reference hero is held to the
reference hero by the M5 parity tests through `scatter`.

## Decision
We will add one simulation, `std/spring`, whose state is `vec4(offset.xy, velocity.xy)` in
CSS px and px/s, read by `std/displace` after the world pipe:

- The spring toward home is integrated with the closed-form step of a damped harmonic
  oscillator (for under-, critically and over-damped settings), set by `frequency` and
  `dampingRatio`. Pointer forces are applied in fixed sub-steps of at most 1/120 s, at most
  4 a frame, with `dt` capped at 0.1 s and speed capped by `maxSpeed`.
- The pointer's force is a path integral: each segment between two consecutive trail points
  adds a softened kernel integrated along its length, `(r / a)(atan((len − t) / a) + atan(t / a))`
  with `a² = n² + r²` and `r` = `falloff` × minSide, weighted by the mean strength of its ends.
  It gives `push` away from the nearest point of the segment, `drag` along the segment and
  `swirl` across it, opposite on each side. A sum over points is not used: it grows with how
  many points the trail holds per length of path.
- `std/pointerTrail` points become `vec4`: x, y, strength and the point's age in seconds.
  The shader orders the ring by age and skips the segment from the oldest point to the newest.
  An `every` param (seconds; 0, the default, records once a frame as today) records on a
  fixed clock instead, interpolating along the pointer's move, so the trail holds the same
  stretch of time at any frame rate. The trail exposes its life in seconds as a `cpu` value.
- Masses are a seeded attribute of the simulation, spread by `massSpread`, and a heavier
  particle has a stiffer spring: ω ∝ mass^−¼, so a held push moves it ∝ mass^−½. (With
  ω ∝ mass^−½, one spring for all, heavier particles moved further in a pass.)
- `std/displace` can take its highlight from the state's speed instead of `z`.
- `sleepWhen` waits for pointer idle time longer than the trail's life plus the settle time
  derived from `frequency`, `dampingRatio` and the heaviest mass.
- Frame-rate independence (FR-036) is exact for the spring itself. A pointer pass may differ
  by a few percent of its largest offset between frame rates, because the trail changes
  once a frame (Q-023).
- The forces are params of `std/spring`, not separate plugins; `scatter` and the reference
  hero are unchanged.

## Consequences
- Good: motion that does not depend on frame rate and cannot blow up after a stall; the
  rule that position is stateless still holds; existing scenes and the parity tests are
  untouched; one plugin to tune in devtools.
- Bad / costs: the closed-form step needs three branches in GLSL and `exp`, `sin`, `cos`
  per particle; the path force reads every trail segment with two `atan` in every sub-step
  (about 0.1 ms for 70,000 particles at 60 fps on this Mac; 0.8 – 1.0 ms at 8 sub-steps, hence
  the cap of 4); with velocity in `zw` the state has no room for a separate highlight, so the
  highlight is derived; a pass is not exactly the same at every frame rate.
- Follow-ups: ageing the trail inside each sub-step if a device shows a visible difference
  between frame rates (Q-023, option b); timer-query and phone measurements with the device
  traces. A later ADR can split the forces into composable plugins, and a force from the
  density target's gradient (particles keeping their distance) is a later step.

## Alternatives
| Option | Why not |
|---|---|
| Add velocity and damping to `scatter` | Changes the reference hero's behaviour and breaks the M5 parity tests it is held to. |
| Semi-implicit Euler at the frame rate | Bouncy settings drift with frame rate and can explode after a long frame. |
| Two simulations (offset, then velocity) per set | Twice the state and two passes for what fits one `vec4`. |
| Forces as a new `force` child kind now | A new extension point before any scene needs more than these forces. |
| A sum of forces over trail points | Grows with point density: 274 px became 670 px when points came twice as often (the spike). |
| Points weighted by their segment's length | Cheaper per point, but not measured for cost or for independence from spacing. |
| Heading in the trail's `w` | Redundant once forces follow segments; age orders the ring and allows ageing in the shader later. |
| Moving the newest point across the sub-steps | Changed nothing in the spike (within 0.1 px). |
