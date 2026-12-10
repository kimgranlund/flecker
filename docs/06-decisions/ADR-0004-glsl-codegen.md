---
title: ADR-0004 Generate GLSL from chunks; uniform-branch "live mode" for editing
status: accepted
updated: 2026-12-07
deciders: project lead
related: [FR-017, FR-072, specs/glsl-linker, I-20, I-22]
---

# ADR-0004: Link GLSL from plugin chunks; offer a live mode

## Context
The reference duplicates ~5 KB of position code across four programs and selects shapes
with `if (shape == n)` over a fixed set (I-20, I-22). We need plugins to contribute GLSL
without collisions, and editors need to swap shapes instantly.

## Decision
We will generate shader programs by linking namespaced plugin chunks, emitting one shared
`position_<set>()` per particle set and only the shapes a scene uses (compiled mode).
Devtools can switch to a live mode that includes all registered shapes behind an `int`
branch so shapes swap without recompiling.

## Consequences
- Good: no duplication in source; plugins are isolated; smaller programs in production.
- Good: instant shape swapping while editing.
- Bad: we own a small GLSL tokenizer/linker and its error mapping.
- Bad: compiled-mode programs change when the shape list changes → background recompile (FR-062).

## Alternatives
| Option | Why not |
|---|---|
| One uber-shader with all shapes always | Larger programs, slower compile, dead code; doesn't scale with plugins |
| String templates without namespacing | Collisions between plugin instances |
| Node-graph shader system (TSL-like) | Much larger scope; plugin authors want to write GLSL directly |
