---
title: M11 spike — the spring's integration, pointer forces and GPU cost
status: final
updated: 2026-12-10
source: packages/std/test/spring-port.ts and its tests, and e2e/m11-spike.spec.ts (PP_SPIKE=1), run on this Mac, 2026-12-10, under a load average of about 10
---

# M11 spike: the spring's integration, pointer forces and GPU cost

Task 2 of the [pointer-physics plan](../04-plans/pointer-physics-plan.md), before any plugin
code. It checks what [ADR-0041](../06-decisions/ADR-0041-spring-simulation.md) assumes: that an
exact spring step is the same at any frame rate and survives a stall, that a sum of forces
from trail points gives a wake, that settling can be computed from the spring's params, and
that a spring step for 70,000 particles costs under 0.5 ms on the GPU.

## Method
- **CPU port.** `packages/std/test/spring-port.ts` steps one particle at a time: the closed
  form of a damped oscillator for each damping regime, with the pointer's force held over
  sub-steps of at most 1/120 s (at most 8 a frame, `dt` capped at 0.1 s). Its tests in
  `spring-port.test.ts` print every number below. The params are 3 Hz, damping ratio 0.35,
  `falloff` 0.06 of an 800 px minSide, and a 1200 px/s pass along y = 0 over a 9×9 grid of
  particles.
- **Trails.** A pointer known at every sub-step (the ideal), and a trail recorded once a frame
  or on a fixed clock as `std/pointerTrail` would record it: points rising over 0.3 of a
  1.67 s life, then fading.
- **Forces.** Two shapes. *Points*: the ADR's sum over trail points of a Plummer push and a
  wake along each point's heading. *Path*: each segment between two points adds the integral
  of a softened kernel along its length, `(r / a)(atan((len − t) / a) + atan(t / a))`, weighted
  by the mean strength of its ends.
- **GPU.** `e2e/m11-spike.spec.ts` mounts 70,000 particles with a spike copy of the step in
  GLSL, while the mouse sweeps so the trail stays full. Headless Chromium and WebKit here
  expose no GPU timer, so each frame is timed by wall clock: after the frame is submitted, a
  1-pixel `readPixels` waits for the GPU to finish it. A scene whose step has no force loop is
  the baseline. 120 frames for each, in Chromium on the GPU (`chromium-gpu`) and in WebKit.

## Results

**The free spring** (released from 40 px, 3 s, largest gap from 240 fps):

| Step | 30 fps | 60 fps | 120 fps |
|---|---|---|---|
| Exact, damping ratio 0.35, 1 and 1.8 | < 1e-13 px | < 1e-13 px | < 1e-13 px |
| Semi-implicit Euler, damping ratio 0.35 | 12.97 px | 5.85 px | 2.82 px |

After six 250 ms frames at 4 Hz, the exact step is 0.08 px from home; Euler, even with each
frame capped to 100 ms, is at 1.95 × 10⁶ px.

**A pointer pass** (largest gap from 240 fps). The first two rows use the points force on a
single full-strength point at the pointer (largest offset 104 px); the others use the path
force through a trail on a 1/60 s clock with a 24-point ring (0.4 s), weaker params, and
the trail's default rise of 0.3 of its life:

| Force, and the pointer it sees | 30 fps | 60 fps | 120 fps |
|---|---|---|---|
| Points; pointer known at every sub-step (ideal) | 2.64 px | 2.64 px | 2.64 px |
| Points; pointer where it was at the frame's start | 20.94 px | 16.82 px | 12.03 px |
| Path; trail life 1.67 s (today's default), peak 65 px | 11.24 px | 15.33 px | 1.71 px |
| Path; trail life 0.4 s, inside the ring, peak 109 px | 13.53 px | 5.96 px | 2.51 px |
| Same, off the path itself | 8.35 px | 4.12 px | 1.88 px |

With the pointer known at every sub-step, 30 and 60 fps match 120 fps exactly (the same
1/120 s sub-steps). 240 fps uses 1/240 s sub-steps and differs by 2.6 px. With today's
1.67 s life the ring drops points before they fade (they rise for 0.5 s; the ring holds
0.4 s), so the push cuts off at full strength and the gaps do not fall with frame time. With a
life inside the ring they fall roughly in proportion to frame time. Moving the newest point
along its segment across the sub-steps changed nothing (gaps within 0.1 px).

**How many points the path holds** (largest offset, the same pass, a ring of 0.4 s):

| Force | A point every 1/60 s | Every 1/120 s |
|---|---|---|
| Sum over points | 274.0 px | 670.3 px |
| Path integral | 65.1 px | 66.8 px |

**The wake and mass** (points force, one full-strength point at the pointer): just after a pass, particles 30 px above
and below the path have moved (81.5, 46.2) and (81.5, −46.2) px, along the pointer and apart. A
slow pass (300 px/s, a tenth of the strength) moves them at most 23.9 px against 230.4 px.
With a common spring, ω ∝ 1/√mass, the heaviest tenth (masses up to 2) moved *further*
than the lightest (109.2 against 96.2 px). With ω ∝ mass^−¼ the lightest tenth moved 1.28× as
far as the heaviest (114.7 against 89.3 px). Through the trail's envelope a new point is born
at strength 0, so the push at the pointer itself is near zero and these offsets are an upper
bound for today's trail.

**Settling.** With the trail emptied at once, each damping ratio is under 0.5 px after the
settle time computed from `frequency` and `dampingRatio`. When the pointer stops on the
canvas, the last particle comes to rest 2.40 s after the last move: the trail's points keep
pushing for their 1.67 s life, and the spring alone predicts 0.96 s.

**GPU** (ms from submission to the GPU finishing a frame; mean of 120 frames):

| Step | Chromium (GPU) | WebKit |
|---|---|---|
| No force loop, sub-steps from `dt` | 1.51 | 1.59 |
| No force loop, 8 sub-steps | 1.67 | 1.57 |
| Points, sub-steps from `dt` | 1.60 | 1.48 |
| Points, 8 sub-steps | 2.01 | 2.25 |
| Path, sub-steps from `dt` | 1.59 | 1.51 |
| Path, 8 sub-steps | 2.51 | 2.60 |

Against its baseline, the force loop adds about 0.1 ms at the usual two sub-steps. With 8
sub-steps it adds 0.34 ms (points) and 0.84 ms (path) in Chromium, and about 0.7 and 1.0 ms
in WebKit. WebKit rounds `performance.now()` to whole milliseconds, so its means are rough.

## What this changes in the plan
ADR-0041 was amended with these on 2026-12-10, and Q-023 answered with (a).

1. **The exact spring holds.** It meets FR-036 for a released particle at any frame rate and
   after a stall; Euler fails both. No change.
2. **A sum over trail points cannot be the force.** It grows with how many points the trail
   holds per length of path, which depends on frame rate and pointer events. The force must be
   a path integral over segments (measured independent of point spacing), or each point
   weighted by the length of its segment (not measured: neither its cost nor whether it holds
   across spacings). ADR-0041's "push from each trail point" changes.
3. **A driven pass is not frame-rate independent.** Two causes. Today's trail life (1.67 s)
   outlasts its 24-point ring, so points are dropped at full strength; the spring's trail needs
   a life inside the ring. Even then the trail's ages and strengths change once a frame, and a
   pass differs by 13.5, 6.0 and 2.5 px at 30, 60 and 120 fps from 240 fps, of a 109 px push.
   FR-036's 0.5 px holds for the free spring only. How far to go is
   [Q-023](../06-decisions/open-questions.md#q-023).
4. **Heavier particles need a stiffer spring.** ω ∝ mass^−¼, so a held push moves a
   particle ∝ mass^−½. FR-038 holds (1.28× over a fourfold spread of mass).
5. **Sleep waits for the trail as well as the spring.** `sleepWhen` must wait the trail's
   life plus the spring's settle time from the pointer's last move (1.67 + 0.96 s here, against
   the 2.40 s measured), not the settle time alone. `sleepWhen` sees the simulation's params
   and the signal's `cpu` values (`idleFor`), not the trail's `life`, so the trail must expose
   its life in seconds as a `cpu` value.
6. **The GPU limit holds at the usual frame rate.** About 0.1 ms for the force loop at 60 fps.
   The worst case, 8 sub-steps, happens only below 15 fps: the points loop is within 0.5 ms in
   Chromium and the path loop is not (0.8 – 1.0 ms). If the path integral is chosen, the
   sub-step cap can fall to 4 at a small cost in accuracy below 30 fps. This was measured by
   wall clock under load, not by timer queries, and not on a phone.
