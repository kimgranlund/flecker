---
title: Functional requirements
status: draft
updated: 2026-12-10
related: [02-requirements/non-functional, 02-requirements/traceability]
---

# Functional requirements (`FR-*`)

Priority: **M** = must (v1), **S** = should (v1 if time), **C** = could (later).
"Spec" points to where the *how* lives. Insights (`I-nn`) are in [insights.md](../01-research/insights.md).

## 1. Player and mounting (000–009)
| ID | Requirement | Pri | Acceptance | Spec |
|---|---|---|---|---|
| FR-001 | A Player MUST be created from a canvas element and a Scene with `createPlayer(canvas, scene, options)`. | M | Unit test mounts and draws a frame. | [runtime-lifecycle](../03-specs/runtime-lifecycle.md) |
| FR-002 | The Player MUST expose `play()`, `pause()`, `seek(t)`, `setScene(scene)`, `destroy()`. | M | API tests; `destroy` releases every GL object (leak check). | [runtime-lifecycle](../03-specs/runtime-lifecycle.md) |
| FR-003 | The Player MUST size the drawing buffer to CSS size × DPR, with DPR clamped to a configurable range (default `[1, 2]`). | M | Resize test at DPR 1, 2, 3. | [runtime-lifecycle](../03-specs/runtime-lifecycle.md) |
| FR-004 | The Player MUST emit events: `ready`, `frame`, `tier`, `error`, `warn`, `contextlost`, `contextrestored`. | M | Event tests. | [runtime-lifecycle](../03-specs/runtime-lifecycle.md) |
| FR-005 | `setScene` SHOULD transition without remounting the canvas, reusing compatible resources. | S | Swap scenes; no canvas flash. | [scheduler](../03-specs/scheduler.md) |

## 2. Particles and position (010–019)
| ID | Requirement | Pri | Acceptance | Spec |
|---|---|---|---|---|
| FR-010 | Particle positions MUST be computed on the GPU as a function of attributes, scene time, params and signals (I-01). | M | No per-frame CPU loop over particles (profiling). | [scene-api](../03-specs/scene-api.md) |
| FR-011 | A Scene MUST support multiple named particle sets, each with its own count, attributes, pipe and look. | M | Reference scene uses 2 sets. | [scene-api](../03-specs/scene-api.md) |
| FR-012 | Attribute generators MUST include `halton`, `random`, `random2`, `unitVector`, `index`; all seeded (I-03, I-26). | M | Same seed → identical buffers. | [plugin-api](../03-specs/plugin-api.md) |
| FR-013 | Particle counts MAY be functions of quality tier. | M | Count changes with forced tier. | [quality-tiers](../03-specs/quality-tiers.md) |
| FR-014 | Shapes MUST be plugins defined by a GLSL function `vec3(float radius, float time, vec2 uv)` plus params. | M | Write a new shape without runtime changes. | [plugin-api](../03-specs/plugin-api.md) |
| FR-015 | A `sequence` operator MUST cycle shapes with per-step hold/blend durations, easing and a pluggable morph (default `polarLerp`, I-04). | M | Reference timings reproduced. | [clock-timeline](../03-specs/clock-timeline.md) |
| FR-016 | An `intro` operator MUST mix from a start field to the pipe position over a delay/duration, with per-particle ordering (`center-out`, `random`, `linear`, custom). | M | Reference intro reproduced. | [scene-api](../03-specs/scene-api.md) |
| FR-017 | Operators MUST compose with `pipe(...)` and compile to a single GLSL `position()` function shared by all passes for that set (I-20). | M | Generated GLSL contains one definition per set. | [glsl-linker](../03-specs/glsl-linker.md) |
| FR-018 | One particle set MAY derive positions from another (`emitFrom('main')`). | S | Sparks follow main shape. | [scene-api](../03-specs/scene-api.md) |

## 3. Time (020–029)
| ID | Requirement | Pri | Acceptance | Spec |
|---|---|---|---|---|
| FR-020 | The clock MUST provide wall time, scene time (scaled, pausable, seekable) and named phases (e.g. intro progress). | M | Unit tests. | [clock-timeline](../03-specs/clock-timeline.md) |
| FR-021 | `seek(t)` MUST produce the same frame as playing to `t`, for stateless parts (I-01). | M | Pixel diff < 1 % (sims excluded). | [clock-timeline](../03-specs/clock-timeline.md) |
| FR-022 | Frame `dt` MUST be clamped (default 1/30 s). | M | Throttled-tab test. | [runtime-lifecycle](../03-specs/runtime-lifecycle.md) |
| FR-023 | Params SHOULD be keyframable on a timeline. | S | Animate colour over 5 s. | [clock-timeline](../03-specs/clock-timeline.md) |
| FR-024 | A Scene MAY declare a start offset (begin mid-cycle). | M | Reference +4 s offset. | [clock-timeline](../03-specs/clock-timeline.md) |

## 4. State and signals (030–039)
| ID | Requirement | Pri | Acceptance | Spec |
|---|---|---|---|---|
| FR-030 | Simulations MUST store per-particle state in float ping-pong storage (buffers or textures) updated by a GPU pass each frame (I-02, [ADR-0024](../06-decisions/ADR-0024-state-buffers-signals-density.md)). | M | Scatter sim works. | [pass-graph](../03-specs/pass-graph.md) |
| FR-031 | Simulations MUST support `sleepWhen` so idle sims cost nothing. | M | GPU time drops to ~0 after idle. | [pass-graph](../03-specs/pass-graph.md) |
| FR-032 | Operators MUST be able to read simulation state (`displace(state('scatter'))`). | M | Reference scatter visible. | [scene-api](../03-specs/scene-api.md) |
| FR-033 | Signals MUST include `pointerTrail` (ring buffer, envelope, strength from speed), `pointer`, `scroll`, `viewport`. | M | Reference trail reproduced. | [signals](../03-specs/signals.md) |
| FR-034 | Pointer signals MUST be disabled on non-hover/coarse pointers by default (I-12) and under reduced motion. | M | Touch emulation test. | [signals](../03-specs/signals.md) |
| FR-035 | Custom signals MUST be definable as plugins that write uniforms per frame. | M | Example audio-level signal. | [plugin-api](../03-specs/plugin-api.md) |
| FR-036 | A `spring` simulation MUST give particles the pointer displaces inertia: state of offset and velocity, returning home under a damped spring set by `frequency` (Hz) and `dampingRatio`, with motion that does not depend on frame rate and stays stable after a long frame. | S | Against a CPU port: a released particle's offsets agree within 0.5 px over 3 s at 30, 60 and 120 fps; a pointer pass differs from 240 fps by at most 15% of its largest offset; no blow-up after a 250 ms stall (ADR-0041). | [pointer-physics plan](../04-plans/pointer-physics-plan.md) |
| FR-037 | The pointer trail MUST record each point's age, and pointer forces SHOULD act along the path between its points: a wake that drags particles with the pointer's motion and swirls them across it, scaled by pointer speed. | S | e2e against the CPU port: a fast pass moves particles along its path and in opposite directions on its two sides; a slow pass moves them less. | [pointer-physics plan](../04-plans/pointer-physics-plan.md) |
| FR-038 | A spring simulation SHOULD give particles seeded masses (`massSpread`), so heavier ones move less and later. | C | CPU port: with `massSpread` 1 the offsets of the heaviest and lightest tenth differ; with 0 they match. | [pointer-physics plan](../04-plans/pointer-physics-plan.md) |
| FR-039 | A spring simulation MUST sleep only after its motion has settled, from pointer idle time, the trail's life and a settle time derived from its params; its reader MAY take the highlight from the particle's speed. | M | e2e: an idle scene issues no simulate draw after the settle time, and its state is under 0.5 px when it sleeps. | [pointer-physics plan](../04-plans/pointer-physics-plan.md) |

## 5. Rendering (040–049)
| ID | Requirement | Pri | Acceptance | Spec |
|---|---|---|---|---|
| FR-040 | Passes MUST be declared in the Scene and ordered by the pass graph from their inputs/outputs. | M | Shuffled declaration still renders correctly. | [pass-graph](../03-specs/pass-graph.md) |
| FR-041 | Built-in passes: `density`, `draw`, `simulate`, `raw` (I-05). | M | Reference uses density + 2 draws + 1 sim. | [pass-graph](../03-specs/pass-graph.md) |
| FR-042 | Looks MUST be plugins; built-ins `depthPoint` (size/alpha depth cues, density boost, touch tint) and `glowPoint` (I-06). | M | Reference look reproduced. | [plugin-api](../03-specs/plugin-api.md) |
| FR-043 | Colours MUST be authored in sRGB and handled by an explicit pipeline with premultiplied alpha (I-24). | M | Hex #5E8484 measures as #5E8484 on a flat swatch. | [color-and-blending](../03-specs/color-and-blending.md) |
| FR-044 | A `raw` pass MUST give plugins direct GL access while staying in the graph and lifecycle. | M | Example raw pass. | [pass-graph](../03-specs/pass-graph.md) |
| FR-045 | Default camera MUST be orthographic in CSS-pixel units; perspective MAY be opted into. | M | Shape radius in px matches spec. | [ADR-0005](../06-decisions/ADR-0005-css-pixel-units.md) |
| FR-046 | A particle SHOULD carry a surface normal through its position pipe, turned by the operators that turn its position. | S | e2e: a test operator writes `x.normal` into the captured position; after `rotate` it equals the rotated mesh normal. | [ADR-0044](../06-decisions/ADR-0044-normals-in-extra.md) |
| FR-047 | A set COULD be shaded by a light that stays fixed while the set turns. | C | e2e: at two turns of the model, each particle's shade is its turned normal against the fixed direction, and it changes between them | [ADR-0044](../06-decisions/ADR-0044-normals-in-extra.md) |

## 6. Page lifecycle (050–059)
| ID | Requirement | Pri | Acceptance | Spec |
|---|---|---|---|---|
| FR-050 | `ready` MUST fire once with a `document.timeline` timestamp, also on failure/fallback, so page copy never waits forever (I-11). | M | Fires within 1 frame on no-WebGL2. | [runtime-lifecycle](../03-specs/runtime-lifecycle.md) |
| FR-051 | Rendering MUST stop when the canvas is off-screen or the document is hidden. | M | 0 draw calls while hidden. | [runtime-lifecycle](../03-specs/runtime-lifecycle.md) |
| FR-052 | `prefers-reduced-motion: reduce` MUST freeze time after the intro end state and redraw only when dirty; changes to the setting apply live. | M | Toggle in devtools. | [runtime-lifecycle](../03-specs/runtime-lifecycle.md) |
| FR-053 | On `pagehide`/hidden the Player SHOULD show a snapshot of the last frame (I-09). | S | bfcache return shows image, not blank. | [runtime-lifecycle](../03-specs/runtime-lifecycle.md) |
| FR-054 | On context loss the Player MUST stop cleanly; on restore it MUST rebuild all resources and resume at the same scene time (I-10). | M | `WEBGL_lose_context` test. | [runtime-lifecycle](../03-specs/runtime-lifecycle.md) |
| FR-055 | Canvas reveal (fade-in) MUST be configurable and run on the compositor (WAAPI). | M | Fade without main-thread jank. | [runtime-lifecycle](../03-specs/runtime-lifecycle.md) |
| FR-056 | If WebGL2 or required extensions are missing, the Player MUST fall back to a poster (if provided) or stay transparent, and emit `tier: 'none'` (I-25). | M | Forced-failure test. | [quality-tiers](../03-specs/quality-tiers.md) |

## 7. Params and serialisation (060–069)
| ID | Requirement | Pri | Acceptance | Spec |
|---|---|---|---|---|
| FR-060 | Every tunable value MUST be a typed param with default, range and metadata (I-21). | M | Schema lint: no literals in reference scene shaders. | [params](../03-specs/params.md) |
| FR-061 | `player.params.set(path, value)` MUST apply without recompiling when only values change. | M | No `compileShader` calls on set. | [params](../03-specs/params.md) |
| FR-062 | Structural changes (add/remove shape, change count) MUST recompile in the background and swap atomically. | M | No dropped frames > 50 ms. | [scheduler](../03-specs/scheduler.md) |
| FR-063 | Scenes and presets MUST serialise to and load from JSON (plugins referenced by registered name). | M | Round-trip test. | [params](../03-specs/params.md) |
| FR-064 | Invalid param values MUST be clamped/rejected with a warning, never crash. | M | Fuzz test. | [params](../03-specs/params.md) |

## 8. Extensibility (070–079)
| ID | Requirement | Pri | Acceptance | Spec |
|---|---|---|---|---|
| FR-070 | All extension points MUST use one pattern: `define<Kind>({ name, params, glsl?, hooks? })`. | M | Review of all built-ins. | [plugin-api](../03-specs/plugin-api.md) |
| FR-071 | Plugins MUST be registrable globally or per scene, and referenced by name in JSON. | M | JSON scene loads custom shape. | [plugin-api](../03-specs/plugin-api.md) |
| FR-072 | Plugin GLSL MUST be namespaced automatically so two instances never collide. | M | Two `shell` instances in one scene. | [glsl-linker](../03-specs/glsl-linker.md) |
| FR-073 | Plugins MAY declare dependencies on shared GLSL helpers, included once. | M | Helper appears once in output. | [glsl-linker](../03-specs/glsl-linker.md) |

## 9. Adapters (080–089)
| ID | Requirement | Pri | Acceptance | Spec |
|---|---|---|---|---|
| FR-080 | Ship a vanilla `mount(element, scene, options)` that creates and manages the canvas. | M | Example page. | [adapters](../03-specs/adapters.md) |
| FR-081 | Ship a `<flecker-player>` web component with attribute-driven params. | S | Example page. | [adapters](../03-specs/adapters.md) |
| FR-082 | Ship a React adapter (`<Stage scene onReady />`) that is SSR-safe and contains no lifecycle logic. | M | Next.js example. | [adapters](../03-specs/adapters.md) |

## 10. Devtools (090–099)
| ID | Requirement | Pri | Acceptance | Spec |
|---|---|---|---|---|
| FR-090 | An optional devtools package MUST generate a tweak panel from param schemas. | S | Panel edits reference scene live. | [devtools](../03-specs/devtools.md) |
| FR-091 | Devtools SHOULD show the pass graph, per-pass GPU timing and the generated GLSL. | S | Visible in example. | [devtools](../03-specs/devtools.md) |
| FR-092 | Devtools SHOULD export current params as a preset JSON. | S | Export → load round-trip. | [devtools](../03-specs/devtools.md) |
| FR-093 | The Player COULD render a poster PNG at a given scene time. | C | `player.poster(t)` returns a Blob. | [clock-timeline](../03-specs/clock-timeline.md) |
| FR-094 | A script SHOULD compare a devtools preset with a scene's own param values at every tier, list each param that differs, and with `--check` fail until none does and then rewrite the scene's gallery JSON. It MUST NOT edit scene source. | S | `tools/lib/bake.test.mjs`: a real scene matches, a change fails `--check`; a full preset exported from each gallery scene shows nothing changed. | [ADR-0037](../06-decisions/ADR-0037-scene-authoring-loop.md) |
| FR-095 | A script SHOULD open a gallery scene in Chromium, Firefox and WebKit and fail on any error or a stage under 3% lit, reporting frame times and the tier, and warn when no screen pass comes before the first draw. | S | `tools/lib/check.test.mjs`; run on a gallery scene, and on one missing from the gallery (fails). | [ADR-0037](../06-decisions/ADR-0037-scene-authoring-loop.md) |
| FR-096 | The repository's front door (`README.md`, `llms.txt`) SHOULD give agents one numbered route that runs as written, and a check in `pnpm verify` MUST fail when either, or the agent guide `AGENTS.md`, names a file that does not exist, when `AGENTS.md` is over its line budget, shows a code block that differs from its marked source region, gives a route whose commands differ from the other's, or keeps pre-release wording after a package is published. | S | `tools/lib/front-door.test.mjs`: the real files pass; a mutated copy fails each rule. | [ADR-0040](../06-decisions/ADR-0040-front-door.md) |

## 11. Showcase (100–109)
Added with the [M7 showcase plan](../04-plans/showcase-plan.md) (approved 2026-12-08); FR-104 – FR-106 with the [M10 sources plan](../04-plans/sources-plan.md) (approved 2026-12-09); FR-107 – FR-109 with the [M13 mesh sources plan](../04-plans/mesh-sources-plan.md) (approved 2026-12-10).

| ID | Requirement | Pri | Acceptance | Spec |
|---|---|---|---|---|
| FR-100 | A gallery example SHOULD show at least five original scenes, each loaded from JSON and switched by `setScene` without a long task. | S | e2e opens every scene, swaps through all of them, and sees no errors and no task over 50 ms (Chromium). | [scheduler](../03-specs/scheduler.md) |
| FR-101 | Particle positions MAY be sampled from rendered text; the same text, font and seed MUST give the same points. | C | Position capture matches across two loads; the word is legible in a golden image. | [plugin-api](../03-specs/plugin-api.md) |
| FR-102 | A look SHOULD colour particles from a colour ramp over a per-particle value. | S | Unit test of the stops; golden image. | [plugin-api](../03-specs/plugin-api.md), [color-and-blending](../03-specs/color-and-blending.md) |
| FR-103 | Operators MAY integrate a velocity field over a particle's age without per-particle state. | C | `flow` and `attractor` positions match a CPU reference at fixed times. | [plugin-api](../03-specs/plugin-api.md) |
| FR-104 | Particle positions SHOULD be sampled from a PNG, JPG or SVG image by brightness or coverage; the same image, params and seed MUST give the same points. | S | Unit tests of the sampler; position capture matches across two loads; e2e: every point lies on a pixel that passes the threshold. | [plugin-api](../03-specs/plugin-api.md) |
| FR-105 | Particle positions SHOULD be laid along SVG path outlines, evenly by length, with each particle's position along the drawing available to the scene. | S | Unit tests cover every path command; points lie within `jitter` of the path; the same in every engine and in Node. | [plugin-api](../03-specs/plugin-api.md) |
| FR-106 | A scene's image and SVG sources MUST be loadable before it is prepared, and a source that fails to load MUST give an `error` event with its scene path while `ready` still fires once. | M | e2e: a missing file and an unsupported SVG element each give one error with the path, and `ready` fires once. | [plugin-api](../03-specs/plugin-api.md) |
| FR-107 | Particle positions SHOULD be sampled from a glTF mesh's surface, evenly by area; the same mesh, params and seed MUST give the same points. | S | Unit tests: a two-triangle mesh with a known area split; every point within 1e-5 of a triangle; the same seed gives the same points; positions captured across two loads match. | [ADR-0043](../06-decisions/ADR-0043-mesh-sources.md) |
| FR-108 | A mesh source MUST be loadable by `loadSources`; a file that is missing, malformed or needs an unsupported glTF extension MUST give one `error` event with its scene path while `ready` still fires once. | M | e2e: a missing file, a truncated `.glb`, and one requiring `KHR_draco_mesh_compression`, each one `error` with its path; `ready` once. | [ADR-0043](../06-decisions/ADR-0043-mesh-sources.md) |
| FR-109 | A set COULD morph from its incoming position into a mesh. | C | Positions captured at fixed times: the incoming shape at t = 0, on the mesh surface after `arrive`. | [ADR-0043](../06-decisions/ADR-0043-mesh-sources.md) |

## 12. Docs site (110–119)
Added with the [M9 docs-site plan](../04-plans/docs-site-plan.md) (approved 2026-12-08).

| ID | Requirement | Pri | Acceptance | Spec |
|---|---|---|---|---|
| FR-110 | A docs site SHOULD document every public export of every package, generated from its declaration and doc comment. | S | The build fails if a public export has no entry; e2e opens every package page. | [ADR-0036](../06-decisions/ADR-0036-docs-site-built-in-repo.md) |
| FR-111 | Each `@flecker/std` plugin SHOULD list its params from its real schema: type, default, range, unit and description. | S | A build-time test compares each table with the plugin's definition. | [ADR-0036](../06-decisions/ADR-0036-docs-site-built-in-repo.md) |
| FR-112 | Every `@flecker/std` plugin SHOULD appear in at least one live example, shown running beside the source that runs. | S | The build checks coverage; e2e: every example reaches `ready` with no error and draws something visible in every browser. | [ADR-0036](../06-decisions/ADR-0036-docs-site-built-in-repo.md) |
| FR-113 | Guide pages COULD cover getting started (vanilla, element, React), scenes and JSON, params and presets, writing a plugin, devtools, posters and keyframes. | C | Guide examples are files the tests run. | [ADR-0036](../06-decisions/ADR-0036-docs-site-built-in-repo.md) |
| FR-114 | The docs site SHOULD be published at a public address, built and checked locally. | S | `tools/publish-site.mjs --dry-run` builds, checks and stages the branch without pushing; once published, the live site's pages and examples load with no error. | [ADR-0042](../06-decisions/ADR-0042-docs-site-on-github-pages.md) |
