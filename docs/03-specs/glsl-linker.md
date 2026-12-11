---
title: GLSL linker
status: draft
updated: 2026-12-08
related: [ADR-0021, FR-017, FR-072, FR-073, ADR-0004]
---

# GLSL linker

## Summary
The linker assembles complete shader programs from plugin chunks. It namespaces every
instance, generates uniform structs from param schemas, includes shared helpers once, and
emits **one `position_<set>()` function per particle set** that every pass for that set
includes — removing the 4× duplication seen in the reference (I-20).

## Requirements covered
FR-017, FR-072, FR-073, NFR-040, NFR-053.

## Inputs → outputs
```
Scene + registry
   │
   ├─ per set: pipe → [chunk instances] → position_<set>()   (world stage + optional clip stage)
   ├─ per look: size/color chunks
   ├─ per sim: update chunk
   └─ helpers: transitive closure of `requires`
   │
   ▼
Program sources for: draw(set, look) · density(set) · simulate(sim) · emitter variants
```

## Steps
1. **Instantiate.** Give each plugin use an index → `shape_3_shell`, struct `u_shape_3`.
2. **Rewrite placeholders** (`$fn`, `$p.x`, `$a.x`, `$c.x`, `$o.x`, `$st.x`, `$s.x.field`, `$helper(x)`, `$time`, `$phase(x)`, `$view`).
   `$st.x` reads the state child `x` for this particle (`a.state_<name>`); `$s.x.f` reads field `f` of the signal child `x` (`uSig_<signal>_<f>`, arrays keep their length so `.length()` is constant).
   `$o.x` reads a field of the operator's uniform struct that its `frame` hook sets;
   `$phase(x)` inside an operator that declares phase `x` reads `uPhase_<set>_x`.
   Use a tokenizer, not regex on raw text, so comments and strings are safe.
3. **Generate declarations** from param schemas: `struct S_shape_3 { float coils; ... }; uniform S_shape_3 u_shape_3;`
4. **Attribute access.** Generate `struct Attribs { float index; <one field per attribute> }` and a `readAttribs()` that pulls from vertex attributes `in <type> a_<name>` and `gl_VertexID`, so chunks are stage-agnostic. Each simulation of the set adds `vec4 state_<name>` (input `a_state_<name>`). Every program of a set (draw, density, simulate, capture) is a vertex program over the set ([ADR-0024](../06-decisions/ADR-0024-state-buffers-signals-density.md)). `struct Extra { float intro; float highlight; float density; float life; vec3 normal; }` is fixed (ADR-0021, ADR-0024, ADR-0026, ADR-0044); `normal` is zero until an operator writes it and stays in the vertex stage.
5. **Compose pipes** into `position_<set>(Attribs a, inout Extra x)` (world) and `screen_<set>(vec3 s, Attribs a, inout Extra x)` (clip stage, CSS px). Operators are `op_<i>`; children are `op_<i>_<child>_<j>`, with dispatchers `op_<i>_<child>(int i, …)` for `many` children.
6. **Shape selection.**
   - *Compiled mode (default):* a `many` child (a `sequence`'s shapes) gets a dispatcher: an `if` chain over only the listed children, indexed by an `int` the operator passes (`$o.from`, `$o.to`). The index is uniform per draw, so branches stay coherent.
   - *Live mode (devtools):* emits all registered shapes behind an `int` branch so shapes can swap without recompiling ([ADR-0004](../06-decisions/ADR-0004-glsl-codegen.md)).
7. **Assemble** program = version + precision + defines + helpers + structs + chunks + `main()` template for the pass kind.
8. **Source map.** Record line ranges → (plugin name, scene path) so compile errors are annotated (NFR-040, NFR-053).
9. **Lint.** Unused params, unused helpers, `highp` requirements, loop bounds that are not constant.
   **Literal lint (FR-060):** numeric literals in plugin chunks other than `0`, `1`, `2` and
   `0.5` (in any float or int spelling) are reported, so tunable numbers become params.
   Core templates are exempt; `@flecker/std` tests run it on every plugin. `std/hash` is the one
   plugin exempt, for its fixed hash constants ([ADR-0031](../06-decisions/ADR-0031-hash-helper-literal-exemption.md)).

## Pass `main()` templates
Each pass kind owns a small template with hooks where linked functions are called. The
`draw` template (M3) uses the orthographic camera of [ADR-0005](../06-decisions/ADR-0005-css-pixel-units.md):
CSS px, origin at the canvas centre, y up.

```glsl
// draw vertex template (simplified)
out float vDepth; out float vJitter; out vec4 vExtra;   // intro, highlight, density, life
void main() {
  Attribs a = readAttribs();
  Extra x = Extra(1.0, 0.0, 0.0, 0.0, vec3(0.0));
  vec3 world = position_${set}(a, x);
  vec3 s = screen_${set}(world, a, x);                  // ortho: world xy is screen px
  vec4 clip = vec4(s.xy / (uView.xy * 0.5), 0.0, 1.0);
  x.density = density_${set}(clip.xy);                  // 0 when the scene has no density pass
  float depth;
  gl_PointSize = look_size(world, a, x, depth) * uView.w;   // uView = (width, height, minSide, dpr)
  gl_Position = clip;
  vDepth = depth; vJitter = a.jitter; vExtra = vec4(x.intro, x.highlight, x.density, x.life);
}
// draw fragment template
void main() {
  vec2 coord = gl_PointCoord * 2.0 - 1.0;
  vec4 c = look_color(vec2(coord.x, -coord.y), vDepth, vJitter, Extra(vExtra.x, vExtra.y, vExtra.z, vExtra.w, vec3(0.0)));   // no normal here
  outColor = pp_encode(c);   // sRGB per draw until the present pass (ADR-0007, M5)
}
```
The look's uniform struct holds the params either stage reads, so both stages declare the
same type. Sets without a `jitter` attribute pass `0.0`.

A capture variant ([ADR-0022](../06-decisions/ADR-0022-std-package-and-position-capture.md))
uses the same vertex template up to `world`, writes it to a transform-feedback output and
discards rasterisation.

## Caching
Program source is hashed; compiled programs are cached per context by hash, so scene
swaps and live edits reuse anything unchanged.

## Minification
Optional in production: strip comments/whitespace and shorten local identifiers. Never
rename uniforms or attributes (the binder looks them up by name).

## Open questions
- None. The linker emits GLSL ES 3.00 only ([Q-007](../06-decisions/open-questions.md#q-007), [ADR-0003](../06-decisions/ADR-0003-webgl2-first.md)).

## Implementation
- **Built (M2):** `packages/core/src/compile/tokenize.ts`, `compile/link.ts` (placeholders, file-scope checks, renaming of a chunk's own file-scope functions to `<fn>_<name>`, uniform structs for the params a chunk reads, helpers once in dependency order, source map, unused-param warnings), `compile/compile.ts` (the `screen` pass template). Tested in `packages/core/test/compile.test.ts` and `e2e/m2.spec.ts`.
- **Conventions:** instances are `<kind>_<index>` (`layer_0`), so `$fn` → `layer_0_disc`, structs `S_layer_0` / `u_layer_0`; helpers are `h_<scope>_<name>`. `$a.x` is only valid in operators. Enum params read as `int` indices.
- **Built (M3):** `compile/particles.ts` links each set once: `struct Attribs` from the set's attributes, child dispatchers (`op_<i>_<child>(int i, …)` if-chains over only the listed refs), `$c`, `$o` and an operator's own `$phase`, `position_<set>()`/`clip_<set>()`, the `draw` vertex and fragment templates around a look's chunks, and the `capture` program. Every pass that draws a set includes the same `position_<set>()` (FR-017).
- **Built (M4):** `screen_<set>()` replaces `clip_<set>()`; `Extra` has `density`; `$st.<child>` becomes `a.state_<name>` and `$s.<child>.<field>` the signal uniform `uSig_<key>_<field>` (arrays keep their length, so `.length()` bounds loops). The `simulate`, `density` and screen-stage `capture` templates share the set's vertex prelude. A set's simulation functions are linked into every program of the set; drivers drop what a program doesn't call.
- **Built (M14):** `Extra.normal` (`vec3`, zero) in every program; the fragment stage rebuilds `Extra` from `vExtra` with a zero normal, since only operators use it (ADR-0044). Tested by compiling every program in `e2e/`.
- **Not yet:** live mode (devtools, M8); minification, lint for unused helpers, `highp` and loop bounds.
