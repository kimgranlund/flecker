---
title: ADR-0024 Simulation state in feedback buffers; signals and state as children; Extra.density
status: accepted
updated: 2026-12-08
deciders: project lead
related: [FR-030, FR-031, FR-032, FR-033, FR-035, FR-041, ADR-0002, ADR-0003, ADR-0021, specs/pass-graph, specs/signals, specs/plugin-api, specs/scene-api, specs/ir, specs/glsl-linker]
---

# ADR-0024: Simulation state in ping-pong buffers; signals and state as child refs; `Extra.density`

## Context
- FR-030 asked for per-particle state in float ping-pong *textures* updated by a full-screen pass, as the reference does (265² RGBA16F).
- Rendering to RGBA16F needs `EXT_color_buffer_float`, and a texture design needs attribute textures so `readAttribs()` works in a fragment shader, plus an index → texel mapping.
- M3 already evaluates `position_<set>()` in a vertex shader and reads results back by transform feedback (capture, ADR-0022). A spike (`e2e/m4-tf-spike.spec.ts`) ran 70k-particle ping-pong state for 30 steps and a draw reading it, correct for every particle in Chromium, Firefox, WebKit and iPhone-emulated WebKit. Edge and real iOS Safari are untested (NFR-020).
- Nothing planned reads another set's state at another index: `emitFrom` (FR-018) evaluates the source set's pipe, and baking positions (Q-012) is a separate texture.
- M4 plugins need inputs that aren't params: a simulation's state (`displace(state('scatter'))`, FR-032) and page signals (`repel(signal('pointer'))`, FR-033). ADR-0021 gave plugins child refs; `Extra` was fixed as `{ intro, highlight }`.
- Looks need density (reference: brightness × `1 + boost·log(1 + scale·density)`).
- The reference scene runs at `timeScale` 0.34; scatter decay and the 3 s sleep are wall-clock behaviours.

## Decision
We will:
1. Store simulation state as two `vec4`-per-particle buffers, swapped each frame. A simulate pass runs the simulation in a vertex shader over the set with rasterisation off and writes the next state; every program of that set reads the current state as `a.state_<name>` in `Attribs`. The IR says only "state buffer + simulate pass"; transform feedback is the WebGL2 backend's implementation. FR-030 is reworded to "ping-pong buffers or textures".
2. Attach a simulation to a set with `simulate(set, sim)` in `scene.state`, mirroring `draw(set, look)`.
3. Let plugins take `state(name)` and `signal(name)` as child refs of kind `state` and `signal` (ADR-0021's mechanism). GLSL reads them as `$st.<child>` (a `vec4`) and `$s.<child>.<field>`. A state may only be read by programs of its own set.
4. Extend `Extra` to `{ intro, highlight, density }`; the draw template fills `density` from the set's density target when the scene has one, else 0.
5. Run simulations and signals on elapsed (wall) time: `dt` is the frame's elapsed delta, never scaled by `timeScale`. Per-frame constants from the reference become `pow(k, dt × rate)`, with `rate` a param (60).
6. Define the `clip` operator stage as screen space: operators get the projected position in CSS px (centre origin, y up), after the world pipe. Under the default ortho camera that equals the world xy.

## Consequences
- Good: reuses M3's vertex path and feedback code; no float render target for state; no attribute textures; one `Attribs` for every program of a set.
- Good: signals and state are serialisable refs with path-checked errors, like other children.
- Bad / costs: state can't be read by another set or at another index; a future need (e.g. neighbour queries) would need a texture copy. Transform feedback is now on the production path, so it needs Edge and real iOS Safari checks before NFR-020 is claimed.
- Bad / costs: a WebGL rule bites: a buffer bound for feedback must not be bound to `ARRAY_BUFFER` at the same time.
- Follow-ups: density still needs a float render target, with an 8-bit fallback (its own contribution scale and decode).

## Alternatives
| Option | Why not |
|---|---|
| Ping-pong textures and a full-screen pass (FR-030 as written) | Needs float render targets and attribute textures, more code and fallbacks; no reader needs texture access yet |
| Signals bound to params (`p.float(signal('pointer', 'x'))`) | Arrays (the trail) don't fit a param; children already carry typed refs with paths |
| Density as a look input sampled in the fragment chunk | Every look would repeat the lookup; the template does it once per vertex |
