---
title: ADR-0019 Dot paths everywhere; a shader that fails to compile skips its pass
status: accepted
updated: 2026-12-07
deciders: project lead
related: [NFR-040, NFR-053, FR-004, ADR-0018, specs/params, specs/glsl-linker]
---

# ADR-0019: Dot paths, `warn` events, and compile failures

## Context
Scene paths appeared in two formats: dots in the params spec (`passes.2.look.color`) and
brackets in M1's errors, ADR-0018 and NFR-053 (`passes[0]`). The params spec reports
clamped values "via `warn`", but the player had no `warn` event. NFR-040 says a shader
compile failure must "fall back" without saying to what.

## Decision
- Every scene path uses dots with numeric segments: `passes.0.layers.1.color`. The same string is the `params.set` key, the JSON preset key, the devtools label and the `path` on errors and warnings.
- The player emits a `warn` event (a `PlayerError` with a path) for recoverable problems: clamped values, unused params. It is never thrown.
- A program that fails to compile or link emits one `error` annotated with the plugin, scene path and source line, and its pass is skipped, as in [ADR-0018](ADR-0018-skip-failing-pass.md). The player falls back to the poster only when no pass can render.

## Consequences
- Good: one path format to learn; a broken plugin degrades the picture instead of blanking it.
- Bad / costs: an author can miss a skipped pass unless they listen for `error`.
- Follow-ups: devtools (M8) lists skipped passes and warnings.

## Alternatives
| Option | Why not |
|---|---|
| Bracket paths (`passes[0].layers[1]`) | Awkward as JSON keys and flat preset maps |
| Report clamps as `error` | Mixes recoverable notices with failures |
| Fall back to the poster on any compile error | One faulty optional plugin hides the whole animation |
