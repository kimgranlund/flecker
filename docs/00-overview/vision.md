---
title: Vision and scope
status: living
updated: 2026-12-08
related: [01-research/reference-hero-notes, 04-plans/build-order]
---

# Vision and scope

## One sentence
A small, runtime-first engine that plays GPU particle scenes — morphing shapes, intros,
pointer interaction, glow — from a declarative scene description, with every hard part
(GPU setup, lifecycle, timing, performance, fallbacks) solved once in the runtime.

## The problem
Hero animations like the one the reference scene studies are hand-built per site. Their code mixes three
concerns that should be separate:

1. **What** the animation is (shapes, timing, colours, interaction feel).
2. **How** it is computed (shaders, render targets, passes).
3. **How it behaves on a real page** (visibility, reduced motion, context loss, start-up jank, fallbacks).

Because they are tangled, each new piece repeats concern 3, copies shader code across
programs, and freezes concern 1 into constants. See [the reference hero notes](../01-research/reference-hero-notes.md).

## Goals
| # | Goal |
|---|---|
| G1 | **Runtime-first.** The player is the product; scenes are content. No build step is required to compile shaders or scenes. |
| G2 | **Framework-agnostic core**, thin adapters (vanilla, web component, React). |
| G3 | **Beautiful abstraction:** one extension pattern (`define*`) for shapes, operators, simulations, signals, looks and passes. |
| G4 | **Live and serialisable:** every param can change at runtime; every scene can round-trip through JSON. |
| G5 | **Production-grade page behaviour by default**: off-screen pausing, reduced motion, context restore, snapshot on hide, budgeted start-up, quality tiers. |
| G6 | **Deterministic time:** position is a function of attributes + time, so seek, scrub and poster frames work. |
| G7 | **Small and fast:** core under ~35 KB min+gzip; 70k particles at 60 fps on a mid-range laptop. |

## Non-goals (for v1)
- A general 3D engine (meshes, lights, PBR, scene graphs). Use three.js for that.
- Physics beyond simple per-particle simulations in textures.
- A WebGPU backend (designed for, not built — see [ADR-0003](../06-decisions/ADR-0003-webgl2-first.md)).
- A visual authoring app (see [draft](../05-drafts/authoring-studio.md)).
- Server-side rendering of live animation (poster frames only).

## Audiences
| Who | Needs |
|---|---|
| **Scene authors** (creative developers) | Fast iteration, live tweaking, presets, a small vocabulary |
| **Plugin authors** | One clear pattern, typed params, access to GLSL without plumbing |
| **Site integrators** | Drop-in component, never breaks the page, accessible, reports `ready` |
| **Content editors** | Change colours/speeds/presets via JSON or a CMS without code |

## Success criteria
1. The reference hero is rebuilt as a ~60-line scene file that matches it visually ([plan](../04-plans/reference-scene-plan.md)).
2. A new shape plugin can be written in one file, under 40 lines, with no runtime changes.
3. Every `FR`/`NFR` marked *must* has a passing acceptance check.
4. Integrators never write lifecycle code.
