# AGENTS.md

For coding agents (Claude Code, Codex and others) changing this repository; `CLAUDE.md`
imports this file. To use Flecker rather than change it, read [`README.md`](README.md).

## What this is

**Flecker** ([ADR-0039](docs/06-decisions/ADR-0039-name-flecker.md); formerly Particle Player)
is a runtime-first engine for GPU particle animations: a framework-agnostic WebGL2 player,
scenes as serialisable data, one `define*` plugin pattern, and page lifecycle handled by the
runtime. Its design came from notes on a commercial hero animation
(`docs/01-research/reference-hero-notes.md`); we reproduce behaviour from those notes.
**Never copy code, shaders or assets from the site the reference scene studies.**

The layers, from adapters to the WebGL2 backend: `docs/03-specs/architecture.md`.

## Current state

- **M0 – M14 done** (M12 First publish, 2026-12-10: the docs site live at
  https://kimgranlund.github.io/flecker/, ADR-0042; M13 Mesh sources and M14 Mesh shading,
  2026-12-10: particles from glTF models, lit by a fixed light, ADR-0043, ADR-0044). The repository is public (one fresh commit; the earlier history
  is kept in a private repository); the packages stay private and off npm.
  Work is on `main`, pushed to [kimgranlund/flecker](https://github.com/kimgranlund/flecker) only when asked; no PRs or hosted CI
  ([ADR-0017](docs/06-decisions/ADR-0017-local-verification.md)). Republish the site with
  `node tools/publish-site.mjs --push` when it changes, after asking.
- **Open:** Q-012 and Q-015, waiting on the deferred
  device traces (`docs/01-research/m6-device-traces.md`).
- What each milestone built and where it is tested: `docs/04-plans/milestone-notes.md`.

Update this section, and add the milestone's notes there, whenever a milestone or open
question changes.

## Commands

| Run | Does |
|---|---|
| `pnpm verify` | The gate before every commit: lint, build, types, unit, tools, size, deps, API docs, front door, rules, site, browsers, docs |
| `python3 tools/check_docs.py docs` | The docs check alone: links, anchors, IDs, front-matter, the INDEX |
| `pnpm build` | Builds every package to `packages/*/dist/`; most tools below need it first |
| `pnpm site` | Builds the docs site to `site/dist/` |
| `node tools/serve.mjs` | Serves the repo at `http://127.0.0.1:4173/` (gallery at `/examples/m7/`, site at `/site/dist/`) |
| `node tools/export-scene.mjs scenes/<name>.ts examples/m7/<name>.json` | Writes a scene as gallery JSON |
| `node tools/bake-preset.mjs scenes/<name>.ts <preset.json> [--check]` | Lists what a devtools preset changes; `--check` then rewrites the gallery JSON |
| `node tools/check-scene.mjs <id>` | Opens a gallery scene in three browsers; fails on an error or a dark stage |
| `node tools/publish-site.mjs [--dry-run \| --push]` | Builds the site, checks it under `/flecker/` in three browsers; `--push` replaces the `gh-pages` branch (ask first) |
| `pnpm lint:fix` | Applies Biome's fixes |

`PP_EDGE=1` adds Edge to the browser runs; `PP_SOAK=1` runs the 60 s allocation soak; `PP_SPIKE=1` runs the M11 spike timings (`e2e/m11-spike.spec.ts`). Perf
tests (`@perf`) run last on one worker. Under heavy machine load the timing tests
(`e2e/m5-parity.spec.ts`, the start-up budget in `e2e/m2.spec.ts`) can fail: rerun when the
load drops before calling a failure real.

## Where things live

| Path | What | Edit |
|---|---|---|
| `packages/core/` | Scene API, compiler, runtime, WebGL2 backend; `packages/core/src/tools.ts` is an internal bundle for the tools | By hand |
| `packages/std/` | Standard plugins; samplers in `packages/std/src/sources/` | By hand |
| `packages/{vanilla,element,react}/` | Adapters | By hand |
| `packages/devtools/` | Devtools panels | By hand |
| `packages/*/dist/` | Builds | Written by `pnpm build`; not in git |
| `scenes/` | Gallery scenes as TypeScript | By hand (the `particle-scene` skill) |
| `examples/m7/*.json` | Gallery scenes as JSON | Written by `tools/export-scene.mjs` (or `bake-preset --check`); `tint-sphere.json` by hand |
| `examples/m7/face-map.png`, `dandelion-*.svg`, `seashell.glb` | Scene inputs | Written by `tools/bake-face.mjs`, `tools/draw-dandelion.mjs`, `tools/make-mesh.mjs` |
| `examples/m7/` (other files), `examples/next/`, `examples/passes/` | Gallery page, Next.js example, raw passes for tests | By hand |
| `site/examples/`, `site/guides/`, `site/pages/` | Docs-site examples, guide code, guide text | By hand |
| `site/dist/` | Docs site | Written by `pnpm site`; not in git |
| `docs/` | Requirements, specs, ADRs, plans: the source of truth | By hand, per `docs/INDEX.md` |
| `e2e/` | Browser tests (Playwright) | By hand |
| `tools/` | Scripts and checks; their tests in `tools/lib/*.test.mjs` | By hand |
| `vendor/nowind/` | Nowind CSS for page UI | Copied from a release (`vendor/nowind/README.md`) |
| `README.md`, `llms.txt` | The front door for users | By hand; held by `pnpm check:front` |
| `.claude/commands/`, `.claude/skills/` | Procedures (slash commands, the `particle-scene` skill) | By hand |

## After a change, in this order

1. `pnpm build` when a package changed.
2. A scene in `scenes/` changed: `node tools/export-scene.mjs scenes/<name>.ts examples/m7/<name>.json`.
3. `pnpm site` when packages, examples or guides changed.
4. Docs in the same commit: the spec, `traceability.md` for a requirement, `docs/INDEX.md` for a
   doc, an ADR for a choice someone could question (`docs/_templates/adr.md`, log in
   `docs/06-decisions/README.md`), a `Q-nnn` in `open-questions.md` for an unknown (no TODO
   without one). A milestone done: `milestones.md`, its notes, and "Current state" above.
5. `pnpm verify`; commit only after it passes.

Docs are ranked: accepted ADR > accepted spec > requirements > plans > drafts > research.
Fix the lower-ranked doc when they disagree.

## Rules

From accepted ADRs and requirements; breaking one needs a new ADR. "(checked: …)" names what
enforces a rule; the others are held by review.

1. **Position is stateless**: f(attributes, scene time, params, signals); per-particle state only in declared simulations (ADR-0002).
2. **No GL calls outside the backend** or a `raw` pass (`docs/03-specs/architecture.md`; checked: `pnpm check:rules`).
3. **`@flecker/core` has no runtime dependencies and stays ≤ 35 KB** min+gzip (ADR-0009, ADR-0023; checked: `pnpm check:deps`, `pnpm size`).
4. **Every tunable value is a typed param**; no magic numbers in GLSL or scenes (ADR-0006; checked for std GLSL: the literal lint in `packages/std/test/scene.test.ts`).
5. **All randomness is seeded**; never `Math.random()` for scene data (ADR-0008; checked: `pnpm check:rules`).
6. **World units are CSS pixels**, origin at the canvas centre, y up (ADR-0005).
7. **The frame loop allocates nothing** (NFR-006; checked: `e2e/m5-perf.spec.ts`).
8. **`ready` fires exactly once**, also on failure and fallback (FR-050; checked: `e2e/player.spec.ts`, `e2e/m2.spec.ts`).
9. **Errors never throw into host code**; `error` events carry the scene path (NFR-040, NFR-053; checked: `e2e/player.spec.ts`, `packages/core/test/fuzz.test.ts`).
10. **WebGL2 only** for v1; no GL enums in the IR (ADR-0003; checked: `pnpm check:rules`, the compiler imports only types from the backend).
11. **Authors write sRGB hex**; the pipeline handles linear and premultiplied alpha (ADR-0007; checked: `packages/core/test/params.test.ts` rejects other colours, `e2e/m2.spec.ts` reads hex back).
12. **Adapters stay thin**: create, forward params, destroy (ADR-0001; size checked: `pnpm size`, ≤ 1.5 KB each).
13. **Public APIs have a doc comment and an `@example`** (NFR-052; checked: `pnpm check:api`).
14. **Front door:** `README.md` is for users, `llms.txt` repeats its route, this file is for changing the repo; never copy between them (ADR-0040; checked: `pnpm check:front`, which also fails on a path here that names no file).

## Conventions

- TypeScript, ESM only. File names lowercase-kebab-case; doc conventions in `docs/INDEX.md` §3.
- Plugin names are `<scope>/<name>`; `std/*` is for built-ins. GLSL uses linker placeholders (`$fn`, `$p.x`, `$a.x`, `$helper(x)`, `$time`) and never declares its own uniforms or attributes.
- Page UI uses Nowind classes, never page CSS; library packages never import Nowind (ADR-0025). Nowind bugs go to the Nowind project, not local overrides.
- Tooling is pnpm, tsup, Vitest, Playwright, size-limit, Changesets (ADR-0011) and Biome (ADR-0016); no other tools without an ADR. TypeScript 7 has no compiler API: tsup builds the JS and `tsc -p tsconfig.build.json` the `.d.ts` files.
- Only the latest milestone's demo is kept in `examples/`; earlier ones are in git history.

## Procedures

Claude Code slash commands in `.claude/commands/`; other agents can read them as steps.
`/check-docs`, `/new-adr <decision>`, `/answer-question <Q-nnn> <answer>`,
`/start-milestone <Mn>`, `/status`, and `/particle-scene <idea>` (the skill in
`.claude/skills/particle-scene/`, ADR-0037: sketch, see, tune, bake, prove).

## Commits

Short imperative subject; IDs in the body (`Implements FR-050`, `Closes Q-008`,
`Adds ADR-0010`). Doc updates go in the same commit as the change they describe.
