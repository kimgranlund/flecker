---
title: Glossary
status: living
updated: 2026-12-07
---

# Glossary

Terms are used with exactly these meanings across all docs. Add new terms alphabetically.

| Term | Meaning |
|---|---|
| **Adapter** | A thin wrapper that mounts a Player in a host (vanilla DOM, web component, React). Contains no rendering logic. |
| **Attribute** | Per-particle constant data generated once (e.g. Halton `uv`, `jitter`, `home`). Lives in a vertex buffer and optionally a data texture. |
| **Attribute generator** | A plugin that fills an attribute (`halton`, `random`, `grid`, `sampleImage`). |
| **Backend** | The code that turns IR into GPU calls. v1: WebGL2. |
| **Chunk** | A unit of GLSL contributed by a plugin, with placeholders (`$fn`, `$p`) the linker resolves. |
| **Clock** | The source of time domains for a Player. See [clock-timeline](../03-specs/clock-timeline.md). |
| **Compiler** | Turns a Scene into IR: resolves plugins, links GLSL, plans resources and passes. |
| **Density pass** | A pass that splats particles additively into a small texture, later sampled to brighten dense regions. |
| **Dirty** | A Player state meaning "a frame must be drawn even if time is frozen" (e.g. after resize under reduced motion). |
| **Intro** | A time-bounded operator that mixes particles from a start field into the main position, often per-particle staggered. |
| **IR** | Intermediate representation: programs, resources, passes and bindings, backend-agnostic. See [ir](../03-specs/ir.md). |
| **Look** | A plugin that defines how a particle set is drawn (point sprite shape, colour, alpha, size, depth cues). |
| **Operator** | A stateless step in a position pipe: `vec3 → vec3` given attributes and time (`scale`, `intro`, `displace`). |
| **Param** | A typed, named, live-editable value declared in a schema. Becomes a uniform, a UI control and a JSON field. |
| **Pass** | One draw step in the pass graph (`density`, `draw`, `simulate`, `raw`). |
| **Pass graph** | The ordered, dependency-resolved set of passes and their render targets for one frame. |
| **Ping-pong** | Two render targets that swap roles (read/write) every frame for a simulation. |
| **Pipe** | An ordered list of operators that computes a particle's position. Compiles to one GLSL function. |
| **Player** | The runtime instance bound to one canvas and one Scene. |
| **Poster** | A still image of the scene at a given time, used as fallback or snapshot. |
| **Quality tier** | `low` / `medium` / `high`, chosen by the capability probe; scales counts, DPR and formats. |
| **Scene** | A declarative description: particles, state, signals, passes, params, clock. Serialisable. |
| **Scene time** | Clock time after time-scale, pause and seek; what shaders see as `uTime`. |
| **Sequence** | A shape operator that cycles through shapes with hold and blend durations. |
| **Shape** | A parametric surface plugin: `vec3 f(float radius, float time, vec2 uv)`. |
| **Signal** | A plugin that turns an input (pointer, scroll, audio, custom) into uniforms each frame. |
| **Simulation** | Opt-in per-particle state stored in a texture and updated by a full-screen pass each frame. |
| **Sleep** | A simulation or pass skipping work because its `sleepWhen` predicate is true. |
| **Stateless-by-default** | The principle that position = f(attributes, time, params, signals); only simulations hold state. See [ADR-0002](../06-decisions/ADR-0002-stateless-position.md). |
| **Tier probe** | Start-up check of GPU features and device hints that selects a quality tier. |
| **Uniform binder** | Runtime component that uploads only changed uniforms per program. |
