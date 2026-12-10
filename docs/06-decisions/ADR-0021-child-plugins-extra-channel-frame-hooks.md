---
title: ADR-0021 Child plugins, an Extra channel and per-frame operator hooks
status: accepted
updated: 2026-12-08
deciders: project lead
related: [FR-014, FR-015, FR-016, FR-017, FR-042, FR-060, FR-061, specs/plugin-api, specs/glsl-linker, specs/scene-api, specs/clock-timeline]
---

# ADR-0021: Child plugins, an Extra channel and per-frame operator hooks

## Context
M3 needs operators that hold other plugins and values that flow past a pipe's position:

- `sequence([shell(), braid()], { morph: polarLerp() })` holds shapes and a morph, and
  `intro(screenField())` holds a start field. The params spec already names paths like
  `particles.main.position.0.shapes.1.knotQ`, but refs had no place for nested plugins and
  GLSL had no way to call them.
- The look must know how far each particle is through its intro (opacity and density blend
  as it arrives, per the reference hero notes), and M4's touch highlight has the same shape. A pipe
  returns only a `vec3`.
- Sequence timing (which shape, how far through the blend) is cheap on the CPU once per
  frame and awkward in GLSL for unequal steps. `intro` needs a clock phase whose delay and
  duration are its own params. The clock spec said operators "can declare phases" with no
  mechanism.
- FR-014 fixes the shape signature `vec3(float r, float t, vec2 uv)`, so a shape can't read
  other attributes such as a home position.

## Decision
- We will let a definition declare named **children** (`children: { shapes: { kind: 'shape', many: true }, morph: { kind: 'morph', default: polarLerp() } }`).
  Refs carry them under `children`; their params live at `<op path>.<child>.<j>.<param>`.
  GLSL calls a child as `$c.morph(a, b, k)`; a list child takes the index first,
  `$c.shapes(i, r, t, uv)`, and the linker emits a dispatcher over only the listed
  children.
- We will give operators an `inout Extra x` argument with fixed fields (`intro`,
  `highlight`), initialised to `1.0` and `0.0`, and pass it to the look. New fields need
  an ADR.
- We will let operators declare **outputs** (`$o.name`) computed by a pure
  `hooks.frame(ctx, out)` once per frame from time, view and the operator's params, and
  **phases** through `hooks.phases(values)`. Phases are named `<set>.<name>` in the clock
  and `$phase(name)` inside the operator resolves to its own. Changing a param that feeds
  `phases` updates the clock without recompiling.
- Intro start fields are operators that ignore the incoming position (`screenField`,
  `point`), so `intro(shape(braid()))` works and fields can read any attribute.

## Consequences
- Good: one ref shape serves every nesting; dispatch only covers shapes a scene uses;
  looks get per-particle intro progress without a second pipe; sequence timing matches the
  clock spec exactly; no new plugin kind for fields.
- Bad / costs: the linker gains child dispatch and a fixed `Extra` struct; frame hooks are
  plugin code in the frame loop, so they must not allocate (NFR-006) and a throwing hook
  becomes an `error` with the operator's path and its outputs keep their last values.
- Follow-ups: M4 writes `highlight` from the scatter sim; the live shape-swap mode
  (ADR-0004) reuses the dispatcher over all registered shapes.

## Alternatives
| Option | Why not |
|---|---|
| Children as `p.ref` params | Params map to uniforms or structural flags; nested plugins have their own params and GLSL, and paths would mix the two |
| Sequence timing in GLSL | Works only for equal steps; M4 signals need CPU hooks anyway |
| Varyings declared by each operator | Every look would need to know every operator; a fixed struct is enough for v1 |
| A separate `field` plugin kind | Same contract as an operator that ignores `p` |
