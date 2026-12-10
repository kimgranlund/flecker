---
title: Pointer physics plan — springs, wakes and mass (M11)
status: done
updated: 2026-12-10
owner: project lead
related: [04-plans/milestones, 03-specs/signals, 03-specs/pass-graph, 03-specs/plugin-api]
---

# Pointer physics plan (M11)

> Approved 2026-12-10. The requirements are FR-036 – FR-039 in
> [functional](../02-requirements/functional.md). The choices under "Design" are recorded in
> [ADR-0041](../06-decisions/ADR-0041-spring-simulation.md) (accepted 2026-12-10, amended
> after the [spike](../01-research/m11-spring-spike.md) the same day).

## Goal
Pointer interaction that feels physical: particles the pointer touches are thrown, carry
momentum, overshoot and settle back home; a slow pointer parts them gently and a fast one
sweeps them along its path; heavy and light particles answer differently. The demo is the
Dandelion gallery scene moved onto the new simulation, tuned by the user in devtools, and a
docs-site example that shows the same pointer pass with and without it.

## What exists
- `std/repel` (M4, FR-033): a stateless operator. Each frame it offsets particles near the
  trail by a Gaussian push; when the pointer moves on they are home the next frame, with no
  inertia. Dandelion uses it.
- `std/scatter` (M4, FR-030 – FR-032): a simulation whose state is an offset (`xy`) and a
  highlight (`z`). The offset decays by `damping` each step, so particles drift home without
  overshoot, and each one is pushed in its own random direction (`scatterAngle`), not away
  from or along the pointer. `std/displace` reads it. The reference hero uses it, and the M5
  parity tests hold it to the reference hero's behaviour.
- `std/pointerTrail` (FR-033): a ring of `vec3` points (x, y, strength), strength from
  pointer speed squared. It records no direction. `std/pointer` has a `velocity` that no
  operator reads.
- Simulations (ADR-0024, [pass-graph](../03-specs/pass-graph.md)): one `vec4` per particle
  per simulation, stepped by transform feedback with `dt` in elapsed seconds; `sleepWhen`
  runs on the CPU with the simulation's params and its signals' `cpu` values; `seek`, a
  swap and reduced motion clear the state to zero. The catalogue already lists `spring`
  ("return-to-home") as *later* ([plugin-api](../03-specs/plugin-api.md)).

## Design

**One new simulation, `std/spring`**, with its state laid out as offset and velocity:
`vec4(offset.xy, velocity.xy)`, in CSS px and px/s. The particle's home is its stateless
position (rule 1 is kept: the spring is a declared simulation, read by an operator after the
world pipe, as `scatter` is).

| Param | Means |
|---|---|
| `frequency` (Hz) | How fast the spring answers; with `dampingRatio` it sets the motion, independent of frame rate |
| `dampingRatio` | 1 returns without overshoot; below 1 overshoots and wobbles; above 1 creeps |
| `push`, `falloff` | Outward force from the pointer's path: a softened kernel (width `falloff` × minSide) integrated along each trail segment, so it does not depend on how many points the trail holds |
| `drag` | Force along each segment of the path, scaled by the trail's strength (pointer speed): the wake |
| `swirl` | Force across that direction, opposite on each side of the path: eddies behind the pointer |
| `massSpread` | 0 gives every particle the same mass; 1 spreads seeded masses from 0.5 to 2 so heavy ones move less and later (ω ∝ mass^−¼) |
| `maxSpeed` | A cap on velocity, so a fast flick cannot throw particles off the canvas |

**Integration.** The spring part is integrated exactly (the closed-form step of a damped
harmonic oscillator, for each of the three damping regimes), so it is stable for any `dt` and
the same at 30, 60 and 120 fps. Pointer forces are applied over the step in fixed sub-steps of
at most 1/120 s (at most 4 per frame), and `dt` is capped (0.1 s) so a stalled tab does not
fling particles. The spike showed the spring exact at any frame rate; a pointer pass differs
by a few percent of its largest offset between frame rates, because the trail changes once a
frame (Q-023, accepted).

**Age in the trail, on a clock.** `std/pointerTrail` points become `vec4`: x, y, strength,
and the point's age in seconds, so the shader can follow the ring from newest to oldest and
skip the segment that wraps from the oldest point to the newest. A new `every` param (seconds;
0, the default, records once a frame as today) records on a fixed clock instead, interpolating
along the pointer's move, so the ring holds the same stretch of time at any frame rate. The
trail exposes its life in seconds as a `cpu` value. Readers of `xyz` (`repel`, `scatter`) are
unchanged; a `vec4` array takes the same uniform slots as `vec3`. A spring scene sets a life
inside its ring (`size` × `every`): a longer life drops points at full strength.

**Highlight from speed.** With velocity in `zw` there is no channel for a highlight.
`std/displace` gains a param to take its highlight from the state's speed instead of `z`, so
particles glow while they move, which reads as energy. `scatter` scenes keep `z`.

**Sleep after settling.** `sleepWhen` returns true only when the pointer has been idle for
longer than the trail's life plus the spring's settle time, computed on the CPU from
`frequency`, `dampingRatio` and the heaviest mass (the time for the slowest envelope to fall
from `maxSpeed`'s reach to 0.5 px). The trail keeps pushing for its life after the pointer
stops, so the spring's time alone is too short. A wobble never freezes halfway.

**Touch.** Pointer signals stay off for coarse pointers by default (FR-034); a scene can opt
in, as it can for `scatter`.

## Order of work

| # | Task | Requirements | Acceptance check |
|---|---|---|---|
| 1 ✓ | This plan approved (2026-12-10); ADR-0041 (spring state layout, exact integration, trail age in `w`, highlight from speed); requirements, traceability and the milestone row | — | Docs check passes; ADR-0041 accepted (2026-12-10) |
| 2 ✓ | Spike: a CPU port of the spring and the forces (`packages/std/test/spring-port.ts`), stepped at 30, 60, 120 and 240 fps and after a 250 ms stall; compare exact integration with semi-implicit Euler; time a `spring` step for 70,000 particles on the GPU in Chromium and WebKit. Notes in `docs/01-research/m11-spring-spike.md` | FR-036 | Positions agree across frame rates within 0.5 px over 3 s; no blow-up after the stall; GPU step under 0.5 ms at the high tier on this Mac, or the plan changes. Done 2026-12-10: the free spring and the GPU at 60 fps pass; a driven pass and the 8-sub-step worst case miss, so ADR-0041 was amended (path force, clock trail, mass law, sleep, 4 sub-steps) and Q-023 answered ([spike](../01-research/m11-spring-spike.md)) |
| 3 ✓ | `std/pointerTrail` records each point's age in `w`, an `every` param to record on a fixed clock, and its life in seconds as a `cpu` value; signals spec updated | FR-037, FR-039 | Vitest: ages count up in seconds; with `every` 1/60 s, a 1/30 s frame records two points along the move and a 1/120 s frame records one every other frame; `repel` and `scatter` e2e unchanged; M5 parity tests pass |
| 4 ✓ | `std/spring` with the spring, the path force's `push`/`falloff`, seeded mass and the settle-aware `sleepWhen`; `displace` highlight from speed; each param with its `/** */` description; NFR-011 size-limit entry; registered for JSON | FR-036, FR-038, FR-039 | `scene.test.ts` compiles it; e2e: GPU offsets match the CPU port at fixed times after a scripted pointer pass (as `e2e/m7-flow.spec.ts` does); an idle scene issues no simulate draw after the trail's life plus the settle time and its state is under 0.5 px; ≤ 2 KB |
| 5 ✓ | The wake: `drag` and `swirl` in `std/spring` | FR-037 | e2e against the CPU port: after a fast horizontal pass, particles above and below the path move along it and in opposite directions across it; a slow pass moves them less than a fast one. Done 2026-12-10 in `e2e/m11-spring.spec.ts`. The force switches off at `maxGap`, and a pause of a whole number of `every` ticks can land a segment exactly on it (6 × 1/60 s = 0.1 s): the CPU port compares the gap in float32 as the shader does, or the two disagree on such segments. The slow-against-fast comparison skips Firefox: five identical scripted passes moved particles 0 – 7.5 px (slow) and 8 – 25 px (fast) there, as its headless mouse moves are unevenly paced |
| 6 ✓ | Dandelion, and (asked for 2026-12-10) Galaxy, Portrait and Wordmark, moved from `repel` to `spring` with the `particle-scene` loop. Reference hero keeps `scatter` (it reproduces the reference hero, held by `e2e/m5-parity.spec.ts`), and docs example 06 keeps `scatter` and `repel` (their only docs example). For Dandelion: the user tunes it in devtools, the values are baked with `bake-preset`, `check-scene` passes; catalogue count (the docs-site example `16-pointer-physics.js` came with task 4: the site requires every std plugin in an example). Done 2026-12-10: the user kept the first values for all four scenes (Dandelion's head 2 Hz, damping 0.35, `massSpread` 1; its lines 3 Hz, 0.5), so nothing was baked; `check-scene` passes for each, and the catalogue test (`tools/lib/catalogue.test.mjs`) counts `std/spring` and `std/oscillate` | FR-036 – FR-039, FR-112 | The user has seen and accepted it; `pnpm verify` |
| 7 ✓ | Close: specs `signals`, `pass-graph`, `plugin-api` (spring no longer *later*), milestone notes, `AGENTS.md` | — | Docs check; `pnpm verify` green. Done 2026-12-10 |

## Not in this plan
- Particles keeping their distance from each other (a force from the density target's
  gradient, a cheap stand-in for fluid pressure): a later step once springs are in.
- Changing the reference hero: it stays on `scatter` so the M5 parity tests keep holding it
  to the reference hero.
- Pointer forces as separate composable plugins (a `force` child kind); M11 builds them into
  `std/spring`, and a later ADR can split them out if scenes need other forces.
- Pointer prediction from coalesced events and pen pressure.

## Risks
- Exact integration in GLSL for three damping regimes may cost more than the spike allows on
  phones; the fallback is sub-stepped semi-implicit Euler at 120 Hz.
- A trail of up to `size` points read in every sub-step multiplies the loop's cost; the
  spike measures it, and sub-steps may read the trail once per frame.
- Bouncy settings are a matter of taste: the user judges them in task 6, not the tests.
