---
title: Documentation index
status: living
updated: 2026-12-07
---

# Flecker — documentation index

> **Flecker** ([ADR-0039](06-decisions/ADR-0039-name-flecker.md); formerly the working name
> Particle Player) is a runtime-first player for GPU particle animations like a hand-built marketing hero:
> a framework-agnostic engine, scenes as content, everything editable while it runs.

This file is the map. Read it before adding or changing any doc. If a document is
not listed here, it does not exist yet — add the row when you add the file.

---

## 1. Where things go

| Folder | Holds | Answers the question | Status values |
|---|---|---|---|
| [`00-overview/`](00-overview/) | Vision, scope, glossary | *What is this and why?* | `living` |
| [`01-research/`](01-research/) | Teardowns, prior art, experiments, benchmarks | *What did we learn from the world?* | `final` once written |
| [`02-requirements/`](02-requirements/) | Numbered requirements (`FR-`, `NFR-`) | *What must it do, and how well?* | `draft` → `accepted` |
| [`03-specs/`](03-specs/) | How each subsystem works: interfaces, data, behaviour | *How will it work?* | `draft` → `review` → `accepted` → `implemented` |
| [`04-plans/`](04-plans/) | Build order, milestones, task breakdowns | *In what order do we build it?* | `draft` → `active` → `done` |
| [`05-drafts/`](05-drafts/) | Sketches and ideas not yet ready for a spec | *What might we do?* | `draft` (no promises) |
| [`06-decisions/`](06-decisions/) | Architecture Decision Records (ADRs) + open questions | *What did we decide, and why?* | `proposed` → `accepted` → `superseded` |
| [`_templates/`](_templates/) | Copy-from templates for each doc type | *How do I start a new doc?* | — |

### Rules of thumb for placement

- **A fact about the outside world** (a site, a library, a browser limit) → `01-research/`.
- **A must / should statement** with no "how" → `02-requirements/`.
- **A "how" you intend to build** → `03-specs/`. If you are still unsure, → `05-drafts/`.
- **A choice between alternatives** that someone could later question → `06-decisions/` as an ADR.
  The spec then *links* to the ADR rather than re-arguing it.
- **A sequence of work** → `04-plans/`.
- **Unknowns** → add a `Q-nnn` to [`open-questions.md`](06-decisions/open-questions.md). Never leave a silent TODO in a spec.

---

## 2. Full document list

### 00 · Overview
| Doc | Purpose |
|---|---|
| [vision.md](00-overview/vision.md) | Goals, non-goals, audiences, success criteria |
| [glossary.md](00-overview/glossary.md) | Every term with a precise meaning in this project |

### 01 · Research
| Doc | Purpose |
|---|---|
| [reference-hero-notes.md](01-research/reference-hero-notes.md) | How the hand-built hero the reference scene reproduces behaves |
| [insights.md](01-research/insights.md) | Distilled lessons and patterns we are adopting or avoiding |
| [m5-profile.md](01-research/m5-profile.md) | M5 GPU and JS profile of the reference scene on this Mac (present pass, pipe cost, density size, tiers) |
| [m10-sources-spike.md](01-research/m10-sources-spike.md) | M10 spike: decoding PNG, JPG and SVG in each engine, cross-origin images, and the path parser's size |
| [m13-mesh-spike.md](01-research/m13-mesh-spike.md) | M13 spike: the glTF reader's size and its parse time in each engine |
| [m11-spring-spike.md](01-research/m11-spring-spike.md) | M11 spike: exact spring integration, pointer forces over a path, settling, and GPU cost |
| [name-check.md](01-research/name-check.md) | M12: whether the name Flecker is free on npm, GitHub, domains and trademark indexes |
| [release-audit.md](01-research/release-audit.md) | M12: what going public would publish: reference-site material, the face map, licences, secrets, personal data, Edge |
| [m6-device-traces.md](01-research/m6-device-traces.md) | M6 device-trace procedure (`examples/m7/trace.html`, `serve.mjs --lan`), decision rules and results for Q-012, Q-015, NFR-001/002 |

### 02 · Requirements
| Doc | Purpose |
|---|---|
| [functional.md](02-requirements/functional.md) | `FR-*` — features and behaviours |
| [non-functional.md](02-requirements/non-functional.md) | `NFR-*` — performance, accessibility, compatibility, size, DX |
| [traceability.md](02-requirements/traceability.md) | Requirement → spec → plan milestone matrix |

### 03 · Specs
| Doc | Subsystem |
|---|---|
| [architecture.md](03-specs/architecture.md) | Layers, packages, data flow, dependency rules |
| [scene-api.md](03-specs/scene-api.md) | Authoring surface: `defineScene`, particles, pipes, passes |
| [plugin-api.md](03-specs/plugin-api.md) | The `define*` pattern and every extension point |
| [params.md](03-specs/params.md) | Typed parameter schema → uniforms, UI, presets, JSON |
| [glsl-linker.md](03-specs/glsl-linker.md) | Shader chunk composition, namespacing, codegen |
| [ir.md](03-specs/ir.md) | Intermediate representation between compiler and backend |
| [pass-graph.md](03-specs/pass-graph.md) | Passes, render targets, ping-pong, sleep/skip |
| [runtime-lifecycle.md](03-specs/runtime-lifecycle.md) | Player, frame loop, visibility, context loss, snapshots |
| [scheduler.md](03-specs/scheduler.md) | Budgeted start-up, background recompiles |
| [clock-timeline.md](03-specs/clock-timeline.md) | Time domains, sequences, keyframes, seek |
| [signals.md](03-specs/signals.md) | Inputs: pointer trail, scroll, custom signals |
| [quality-tiers.md](03-specs/quality-tiers.md) | Capability probe, tiers, fallbacks |
| [color-and-blending.md](03-specs/color-and-blending.md) | sRGB authoring, linear pipeline, premultiplied alpha |
| [adapters.md](03-specs/adapters.md) | Vanilla, web component, React |
| [devtools.md](03-specs/devtools.md) | Tweak panel, pass-graph view, timing overlay |

### 04 · Plans
| Doc | Purpose |
|---|---|
| [build-order.md](04-plans/build-order.md) | Ordered phases with exit criteria |
| [milestones.md](04-plans/milestones.md) | M0–M12 with deliverables and demo targets |
| [milestone-notes.md](04-plans/milestone-notes.md) | What each milestone built, where it is tested and what it deferred |
| [reference-scene-plan.md](04-plans/reference-scene-plan.md) | Rebuilding the reference hero as the acceptance test |
| [showcase-plan.md](04-plans/showcase-plan.md) | M7: a gallery of original scenes and the plugins they need |
| [tooling-plan.md](04-plans/tooling-plan.md) | M8: devtools, keyframes, posters and the API doc check |
| [docs-site-plan.md](04-plans/docs-site-plan.md) | M9: API reference, plugin catalogue, live examples and guide pages |
| [sources-plan.md](04-plans/sources-plan.md) | M10: particles sampled from images and laid along SVG paths |
| [pointer-physics-plan.md](04-plans/pointer-physics-plan.md) | M11: springs with inertia, a wake along the pointer's path, and seeded masses |
| [first-publish-plan.md](04-plans/first-publish-plan.md) | M12: the docs site on GitHub Pages and the repository public |
| [mesh-sources-plan.md](04-plans/mesh-sources-plan.md) | M13: particles sampled from the surface of glTF meshes |
| [mesh-shading-plan.md](04-plans/mesh-shading-plan.md) | M14: a fixed light on a turning mesh, through normals carried in the pipe |

### 05 · Drafts
| Doc | Idea |
|---|---|
| [webgpu-backend.md](05-drafts/webgpu-backend.md) | How a second backend would slot in |
| [scene-sources.md](05-drafts/scene-sources.md) | Particles sampled from meshes: promoted to the M13 plan and ADR-0043 |
| [authoring-studio.md](05-drafts/authoring-studio.md) | A visual editor built on the runtime |

### 06 · Decisions
| Doc | Purpose |
|---|---|
| [README.md](06-decisions/README.md) | ADR log (one line per decision) |
| [open-questions.md](06-decisions/open-questions.md) | `Q-*` unknowns with owners and due dates |
| `ADR-NNNN-*.md` | One file per decision — see the log |

---

## 3. How to author a doc

1. **Copy the template** from [`_templates/`](_templates/) for the doc type.
2. **Front-matter is required** on every file:
   ```yaml
   ---
   title: Short title
   status: draft            # see folder table for allowed values
   updated: YYYY-MM-DD      # last meaningful edit
   owner: name-or-role      # optional for overview/research
   related: [FR-012, ADR-0002, specs/pass-graph]   # optional
   ---
   ```
3. **IDs are stable and never reused.**
   | Prefix | Lives in | Example |
   |---|---|---|
   | `FR-nnn` | `02-requirements/functional.md` | `FR-014` |
   | `NFR-nnn` | `02-requirements/non-functional.md` | `NFR-003` |
   | `ADR-nnnn` | `06-decisions/ADR-nnnn-slug.md` | `ADR-0002` |
   | `Q-nnn` | `06-decisions/open-questions.md` | `Q-004` |
   | `M<n>` | `04-plans/milestones.md` | `M3` |
   Deleted items are struck through and marked `withdrawn`, not removed.
4. **Write for a reader who skipped the meeting.** Lead with the conclusion, then the detail.
5. **Normative words** in requirements and specs: **MUST**, **SHOULD**, **MAY** (RFC 2119 sense). Everywhere else, plain prose.
6. **Code in specs is illustrative TypeScript/GLSL** unless the heading says *Normative*.
7. **Link, don't copy.** Reference IDs (`FR-014`) and relative links. One source of truth per fact.
8. **File names:** lowercase-kebab-case `.md`. ADRs: `ADR-NNNN-short-slug.md`.
9. **Diagrams:** fenced text diagrams or Mermaid in the doc itself; no binary images unless unavoidable.

## 4. How docs are maintained

| When… | Do this |
|---|---|
| A spec's design changes | Update the spec, bump `updated`, and if it reverses a choice, write a new ADR that supersedes the old one |
| Code lands that implements a spec | Set the spec to `implemented`; add the package path under *Implementation* |
| A requirement is added or changed | Update [traceability.md](02-requirements/traceability.md) in the same change |
| A draft is promoted | Move content into a spec; leave the draft with `status: promoted` and a link |
| An open question is answered | Record the answer in `open-questions.md`; if it's a design choice, write an ADR |
| A milestone completes | Mark it `done` in [milestones.md](04-plans/milestones.md) with the date |
| Any doc is added, renamed or removed | Update this INDEX in the same change |

**Automated check:** run `python3 tools/check_docs.py docs` before committing (`pnpm verify` includes it).
It fails on broken links or anchors, undefined `FR`/`NFR`/`Q`/`ADR` IDs, missing
front-matter, and docs not listed in this INDEX.

**Review cadence:** specs at `review` need one other reader before `accepted`.
Anything `draft` older than 60 days gets either promoted, revised or withdrawn.

**Truth order** when documents disagree: accepted ADR > accepted spec > requirements > plans > drafts > research.
Fix the lower-ranked doc.
