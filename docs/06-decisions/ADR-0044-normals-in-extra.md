---
title: ADR-0044 Particles carry a surface normal through the pipe
status: accepted
updated: 2026-12-10
deciders: project lead
related: [FR-046, FR-047, FR-107, ADR-0002, ADR-0008, ADR-0021, ADR-0024, ADR-0026, ADR-0043, specs/glsl-linker]
---

# ADR-0044: Particles carry a surface normal through the pipe

> Amends [ADR-0043](ADR-0043-mesh-sources.md): a mesh's points are drawn from a stream
> seeded by their file and a `seed` param, not by the attribute's key, so that a second
> attribute can give the same points' normals.

## Context
M13's `std/mesh` puts particles on a model's surface, and `rotate` turns the model. To light
it with a light that stays put while it turns, each particle needs its surface normal, turned
by the same operators that turn its position. Two facts stand in the way:

- An operator returns a position and may write the fields of `Extra` (`intro`, `highlight`,
  `density`, `life`; ADR-0021, ADR-0024, ADR-0026). Nothing else travels down the pipe, so a
  normal read before `rotate` is not turned by it, and a light computed there turns with the
  model.
- `std/meshPoints` packs the normal into `w` (`u*4096+v`). Decoding it in GLSL needs 4095 and
  4096, which Rule 4's literal lint refuses (ADR-0043's note of M13 task 5). Attributes are at
  most four floats.

Attributes are generated from a stream seeded by the scene seed, the set and the attribute's
key (`seedFor` in the compiler), so two attributes never see the same numbers.

## Decision
We will add `vec3 normal` to `Extra`, zero until an operator writes it, kept in the vertex
stage (it is not passed to the fragment stage). `std/rotate` turns it with the position;
`std/mesh` writes the model's normal from a new attribute, `std/meshNormals` (three plain
floats); a new operator, `std/light`, placed after the turning, makes a shade from it and a
fixed light direction and writes it to `x.life`.

`std/meshPoints` and `std/meshNormals` draw their triangles and points from a stream seeded by
their `src` and a shared `seed` param (default 1), not by the stream the compiler hands them,
so the point at index i and the normal at index i come from the same pick.

## Consequences
- Good: a model lit by a fixed light while it turns, with no lint exemption; any later shape
  or operator can write `x.normal` and be lit the same way; looks are unchanged (`std/ramp`
  with `by: 'life'` colours the shade).
- Good: Position stays stateless (ADR-0002): the normal is a function of attributes, time
  and params like the position.
- Bad / costs: the scene seed no longer changes which points a mesh gives (`seed` does);
  every program's `Extra` grows by three floats in registers; a set lit by `std/light` reads
  a second attribute buffer (12 bytes a particle).
- Bad / costs: operators that bend a surface (`waves`, `displace`, the spring offset) leave
  the normal as it was; only `rotate` turns it. Per-particle diffuse light only: no
  specular, no shadows.
- Follow-ups: shapes that write their own normals (a sphere's is its position); a look that
  reads the normal per fragment if one ever needs it.

## Alternatives
| Option | Why not |
|---|---|
| `std/mesh` turns and lights the model itself, with its own lean, spin and light params | Duplicates `rotate`, and only meshes could be lit; chosen against by the project lead |
| Decode `w` in a helper exempt from the literal lint, as `std/hash` is (ADR-0031) | One attribute instead of two, but a second exemption; declined for M13 and again for M14 |
| A core option to seed two attributes from one stream | A new core concept for one pair of std attributes; the `seed` param does it in std |
| Pass the normal to the fragment stage and light per pixel | Points are small; a per-particle shade looks the same and costs no varying |
