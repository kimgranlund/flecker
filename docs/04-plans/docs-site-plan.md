---
title: Docs-site plan — API reference, plugin catalogue and live examples (M9)
status: accepted
updated: 2026-12-08
owner: project lead
related: [04-plans/milestones, 04-plans/build-order, 04-plans/tooling-plan]
---

# Docs-site plan (M9)

> Approved 2026-12-08. The requirements are FR-110 – FR-113 in
> [functional](../02-requirements/functional.md); how the site is built is
> [ADR-0036](../06-decisions/ADR-0036-docs-site-built-in-repo.md) (accepted). Where it is
> published is [Q-020](../06-decisions/open-questions.md#q-020), which does not block M9.

## Goal
A local site that documents every public API from its doc comments, so it cannot drift from
the code, and shows each `@flecker/std` plugin running in a live example whose code on the page
is the code that runs. The milestone's demo is the site served by `tools/serve.mjs`: a page
per package, a plugin catalogue with real params tables, live examples and guide pages.

## Order of work

| # | Task | Requirements | Acceptance check |
|---|---|---|---|
| 1 ✓ | ADR, requirements and this plan; the export walker moves from `tools/check-api-docs.mjs` to `tools/lib/api.mjs` | — | `pnpm check:api` unchanged: 127 exports, self-test passes |
| 2 ✓ | Markdown subset renderer and the page shell (Nowind), tested with `node --test` | FR-110 | Renderer tests cover each construct; one page renders |
| 3 ✓ | API reference: a page per package, each export with its signature, rendered comment and example | FR-110 | The build fails when an export has no entry |
| 4 ✓ | Plugin catalogue: std plugins by kind, params tables from their schemas; each param's description is the `/** */` comment above it in the source (added in task 7) | FR-111 | Every std plugin is listed with its real params |
| 5 ✓ | About 15 live examples in `site/examples/`, each covering several plugins; helpers shown through the plugins that use them (11 were enough to cover all 58: helpers and attributes count through the plugins that use them). A 12th, Portrait, imports the gallery scene `scenes/portrait.ts`, which the build writes beside the examples with its types stripped, together with the map it loads. Examples that draw only additive light (`ramp`) put a `backdrop` under it, as Safari drops light that has no alpha on a transparent canvas ([color and blending](../03-specs/color-and-blending.md)) | FR-112 | Coverage check in the build; e2e: each example reaches `ready` with no error and lights at least 3% of its stage, in every browser |
| 6 ✓ | Guide pages: getting started, scenes and JSON, params with presets and keyframes, writing a plugin, devtools and posters; their code is included from `site/guides/`, `site/examples/` and `examples/next/app/guide/` | FR-113 | Their examples are tested files |
| 7 ✓ | `pnpm site` in `pnpm verify`; a description for every std param; e2e opens every reference and plugin page; docs and `CLAUDE.md`; close M9 | FR-110, FR-111 | `pnpm verify` green |

## Decisions taken with the plan
- **Built in the repo, no new tools** ([ADR-0036](../06-decisions/ADR-0036-docs-site-built-in-repo.md)):
  `tools/build-site.mjs` writes `site/dist/`, which is not committed.
- **Few live contexts.** An example canvas mounts when it scrolls into view and is destroyed
  when it leaves.
- **Param descriptions are source comments, not schema strings** (task 7). The schema's
  `description` would ship in every bundle, and 218 of them would push `@flecker/std/register`
  past its 12 KB guard; a `/** */` comment above each param costs nothing at run time. The
  build reads it with the plugin's source and fails when a std param has none; a schema
  `description` is still shown when there is no comment (for plugins outside `std`).
- **Out of scope:** hosting (Q-020), versioned docs, search, and API pages for internal
  modules.

## Risks
- Signatures are shown as written in the source, so a long generic signature reads poorly.
  Mitigation: show the first line of the declaration and link to the source file.
- Software GL in headless browsers makes many live examples slow in e2e. Mitigation: each
  example is small, and the e2e opens one at a time.
