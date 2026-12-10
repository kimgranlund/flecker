---
title: Showcase plan — a gallery of original scenes (M7)
status: accepted
updated: 2026-12-08
owner: project lead
related: [04-plans/milestones, 04-plans/build-order, 05-drafts/scene-sources]
---

# Showcase plan (M7)

> Approved 2026-12-08. The requirements are FR-100 – FR-103 in
> [functional](../02-requirements/functional.md); the questions are Q-017 – Q-019.

## Goal
Show what the engine can do with a gallery of original scenes that look and move differently
from each other and from the reference hero. Performance on real devices is not the focus of
this milestone: the M6 device traces are deferred
([m6-device-traces](../01-research/m6-device-traces.md)). Each scene is still a JSON scene
built from typed params, seeded randomness and stateless position (ADR-0002, ADR-0006,
ADR-0008), and the new plugins go into `@flecker/std` through the plugin API, so the library grows
with the showcase.

## The gallery page
`examples/m7/` replaces the M6 demo as the latest milestone's page. It shows one scene full
screen, with its title and a one-line note. Scenes switch with arrows, a keyboard shortcut,
a swipe on phones, and a hash in the URL (`#galaxy`), through `setScene`'s background swap
(FR-062). A collapsed Nowind panel holds a few chosen params per scene, set in a small
manifest next to the scene files. The reference hero stays in the list.

## Scenes and the plugins each needs

| Scene | What you see | New `@flecker/std` plugins |
|---|---|---|
| **Galaxy** | A two-arm spiral that turns faster near its core, with a warm core fading to cool arms and darker lanes. The pointer bends the arms. | `galaxy` shape (stateless rotation by radius); `ramp` look (colour from 2–4 sRGB stops over a per-particle value: radius, depth, life or an attribute) |
| **Currents** | Particles stream through a curl-noise field in loops of their life and leave soft trails. The pointer stirs a vortex. | `flow` operator (integrates a fixed number of curl-noise steps over the particle's age, so position stays a function of time); `vortex` operator (reads `pointer`) |
| **Tide** | A tilted sheet of dots rolls with layered waves. Touching it drops ripples that spread and fade. | `grid` (a plane lattice; built as an operator, since it needs the particle index); `waves` operator (a sum of directional waves); `ripple` operator (rings from `pointerTrail`'s history of points and ages) |
| **Attractor** | A strange attractor (Lorenz, Aizawa or Thomas) drawn as a cloud that slides along its own orbit as the view turns. | `attractor` shape: an orbit integrated on the CPU at prepare time into an attribute (seeded), then a few integration steps in GLSL to slide along it |
| **Wordmark** | Particles settle into a word, breathe, then come apart under the pointer. The word cycles through a short list. | `text` operator over `textPoints`, sampled from rendered glyphs in an attribute generator, deterministic for a seed (from the [scene-sources](../05-drafts/scene-sources.md) draft); string params per [ADR-0033](../06-decisions/ADR-0033-text-params-and-sampled-text.md) |
| **Portrait** (added 2026-12-08, after M7 closed) | A face as a field of particles: cut out of a photo, given a shallow relief, sliced into contour lines of equal depth that slide over the face as it turns, and shaded by a light that slowly swings past (normals from the depth's slope, packed into the attribute). The pointer brushes particles aside. | None in std: the scene's own `face/points` attribute and `face/pose` operator (`scenes/portrait.ts`), registered by the gallery page. `tools/bake-face.mjs` bakes the photo offline into `examples/m7/face-map.png` (tone, depth, sampling weight, cut-out); the page loads the map before any scene mounts, as it does Wordmark's font ([ADR-0033](../06-decisions/ADR-0033-text-params-and-sampled-text.md)) |
| **Reference hero** | The M6 scene, unchanged. | — |

## Requirements
FR-100 (gallery), FR-101 (text shape), FR-102 (colour ramp) and FR-103 (stateless
integration) in [functional](../02-requirements/functional.md) §11.

Each new plugin stays inside NFR-011's per-plugin budget, and core stays ≤ 35 KB (NFR-010).
Every gallery scene should hold 60 fps on this Mac in `pnpm verify`'s browsers. No phone
numbers are claimed.

## Questions
[Q-017](../06-decisions/open-questions.md#q-017) (string params),
[Q-018](../06-decisions/open-questions.md#q-018) (fonts) and
[Q-019](../06-decisions/open-questions.md#q-019) (point counts), all needed by Wordmark.

## Order of work
1. `ramp` look and `galaxy` shape, with the Galaxy scene. The quickest visible change: colour.
2. The gallery page with Galaxy and the reference hero; switching, hash, panel, e2e.
3. `flow` and `vortex`, with Currents.
4. `grid`, `waves` and `ripple`, with Tide.
5. `attractor`, with Attractor.
6. The string-param ADR, `text`, and Wordmark.
7. Polish: transitions between scenes, phone layout, docs and specs set to `implemented`. Done 2026-12-08: a cover in the page colour fades over the canvas during a swap (skipped with reduced motion; animating the canvas's own opacity slowed swaps up to 8x in software GL); the layout was checked in portrait on the iPhone simulator.

Each step ends green in `pnpm verify` and is committed on its own.
