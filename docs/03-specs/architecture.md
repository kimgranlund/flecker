---
title: Architecture
status: draft
updated: 2026-12-08
related: [ADR-0001, ADR-0002, ADR-0003, ADR-0004]
---

# Architecture

## Summary
Five layers with one-way dependencies. Scenes are plain data built with helper
functions; a compiler turns them into a backend-agnostic IR; the runtime owns time,
lifecycle and scheduling; a backend executes the IR on WebGL2. Adapters only mount.

## Layers

```
 Adapters      @flecker/vanilla · @flecker/element (<flecker-player>) · @flecker/react
     │ mount / props → Player
 Scene API     defineScene · particles · pipe · passes · signals · p.* params      @flecker/core/scene
     │ Scene (plain data + plugin refs)
 Compiler      resolve plugins → link GLSL → plan resources → build pass graph     @flecker/core/compiler
     │ IR (programs, resources, passes, bindings)
 Runtime       Player · Clock · Scheduler · Lifecycle · Quality · UniformBinder      @flecker/core/runtime
     │ IR + per-frame values
 Backend       WebGL2Backend (v1) · WebGPUBackend (draft)                          @flecker/core/backend-webgl2
```

**Dependency rule:** a layer may import only from layers below it. Plugins import only
from `@flecker/core/define` (the `define*` functions, `p.*` param builders, GLSL helper refs).

## Packages
| Package | Contents | Budget |
|---|---|---|
| `@flecker/core` | Scene API, compiler, runtime, WebGL2 backend, `define*` | ≤ 35 KB gz (NFR-010, [ADR-0023](../06-decisions/ADR-0023-core-size-budget-35kb.md)) |
| `@flecker/std` | Built-in plugins: shapes, morphs, operators, looks, sims, signals (attribute generators and the `draw`/`density`/`simulate` pass kinds stay in core, [ADR-0022](../06-decisions/ADR-0022-std-package-and-position-capture.md)) | ≤ 2 KB gz each, tree-shaken |
| `@flecker/vanilla`, `@flecker/element`, `@flecker/react` | Adapters | ≤ 1.5 KB gz each |
| `@flecker/devtools` | Tweak panel, pass-graph view, GPU timing, GLSL viewer | unbounded, dev only |

Repo shape and tooling: [ADR-0011](../06-decisions/ADR-0011-repo-tooling.md).

## Data flow per frame

```
signals.update(dt) ─┐
clock.tick(dt) ─────┼─► frame values (time, phases, signal uniforms, dirty params)
params (changed) ───┘           │
                                ▼
                 UniformBinder diffs & uploads per program
                                │
                  PassGraph.execute(frameValues)
     ┌──────────────┬──────────────┬──────────────┬──────────────┐
     simulate*      density        draw(sparks)   draw(main)     raw*
  (skipped if asleep)
```

## Data flow on change
| Change | Path | Cost |
|---|---|---|
| Param value | `params.set` → mark uniform dirty | one `uniform*` call next frame |
| Param that affects structure (`count`, shape list) | `params.set` → compiler re-plans affected sets → scheduler compiles in background → atomic swap | background, no long tasks |
| New scene | `setScene` → compile → diff IR → reuse matching resources → swap | background |
| Resize | ResizeObserver → viewport signal → projection + RT reallocation if size-dependent | one frame |

## Key invariants
1. Position is stateless; only simulations hold state ([ADR-0002](../06-decisions/ADR-0002-stateless-position.md)).
2. No GL call happens outside the backend or a `raw` pass.
3. The frame loop allocates nothing (NFR-006).
4. All user-visible errors carry a scene path (NFR-053).
5. `ready` always fires exactly once per Player lifetime (FR-050).
