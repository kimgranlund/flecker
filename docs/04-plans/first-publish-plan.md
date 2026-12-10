---
title: First publish plan — the docs site live on GitHub Pages (M12)
status: done
updated: 2026-12-10
owner: project lead
related: [04-plans/milestones, 06-decisions/ADR-0042-docs-site-on-github-pages, 06-decisions/ADR-0039-name-flecker]
---

# First publish plan (M12)

> Approved 2026-12-10, then narrowed the same day: the packages are **not** published to npm,
> so this milestone publishes the docs site only, on GitHub Pages
> ([Q-020](../06-decisions/open-questions.md#q-020), [ADR-0042](../06-decisions/ADR-0042-docs-site-on-github-pages.md)).
> The requirement is FR-114 in [functional](../02-requirements/functional.md). The device
> traces stay deferred (Q-012, Q-015). The name check of
> [ADR-0039](../06-decisions/ADR-0039-name-flecker.md) is done: the name stays Flecker
> ([name check](../01-research/name-check.md)).

## Goal
Anyone can read Flecker's docs site at its GitHub Pages address: the API reference, the
plugin catalogue, the guides and every live example, working as they do locally. People who
want to use Flecker clone the repository, which is public (2026-12-10); the packages
stay `private` and off npm.

## What exists
- The docs site builds to `site/dist/` with relative paths only, so it can live under
  `/flecker/`; nothing publishes it.
- `kimgranlund/flecker` went public on 2026-12-10 as a new repository holding one fresh
  commit of the cleaned tree ([release audit](../01-research/release-audit.md)); the earlier
  history is kept private as `kimgranlund/flecker-history`. Pages is not set up yet.
- `README.md`, `llms.txt` and the getting-started guide route users through a clone; `pnpm
  check:front` holds that route (FR-096). It stays, with a link to the live site.
- Not recorded anywhere: where the photo behind `examples/m7/face-map.png` came from and
  whether it may be published (the site's Portrait example and the gallery use it).
- NFR-020 (two latest Chrome, Edge, Firefox, Safari) has never run Edge: ADR-0017 asks for a
  `PP_EDGE=1` run before NFR-020 is claimed, and the site says which browsers it supports.

## Requirements
| ID | Requirement | Priority | Acceptance |
|---|---|---|---|
| FR-114 | The docs site SHOULD be published at a public address, built and checked locally ([ADR-0042](../06-decisions/ADR-0042-docs-site-on-github-pages.md)). | S | `tools/publish-site.mjs --dry-run` builds, checks and stages the branch without pushing; once published, the live site's pages and examples load with no error. |

## Order of work
| # | Task | Reqs | Acceptance |
|---|---|---|---|
| 1 ✓ | This plan approved; ADR-0042 accepted; FR-114 in `functional.md` and `traceability.md`; the milestone row. Narrowed to the docs site the same day (no npm publish): ADR-0042 amended, the npm requirement dropped | — | Docs check passes. Done 2026-12-10 |
| 2 ✓ | Name check for ADR-0039: npm, GitHub, domains, trademark indexes ([name check](../01-research/name-check.md)) | — | The user keeps the name Flecker. Done 2026-12-10 |
| 3 ✓ | Release audit before the repository goes public: nothing from the reference hero's site in the repository or its history (code, shaders, assets), and its name and code-level detail out of the published repository; the face photo's source and licence confirmed by the user (else a new photo is baked, or Portrait leaves the site and the gallery); licences of the fonts and Nowind noted; no secrets in history; one `PP_EDGE=1 pnpm verify` for NFR-020. Findings in `docs/01-research/release-audit.md` | NFR-020 | Every finding closed or accepted by the user. Done 2026-12-10 ([release audit](../01-research/release-audit.md)): the reference hero kept, its site's name and code-level notes removed; the face map published; Edge not claimed; the repository published as one fresh commit under the noreply address, to a new repository the user creates |
| 4 ✓ | `tools/publish-site.mjs`: builds the site, runs the site checks, serves it under `/flecker/` and checks every page and example there, and with `--push` force-pushes `site/dist/` as the single commit of `gh-pages`; `--dry-run` stops before pushing. Tested in `tools/lib/` against a temporary git repository | FR-114 | The dry run passes; the test shows the branch holds one commit with exactly the site's files. Done 2026-12-10: the branch holds the site plus `.nojekyll` (Pages would otherwise run Jekyll), committed under this repository's own git identity; the page check also fails on any request outside `/flecker/` |
| 5 ✓ | Front door: `README.md`, `llms.txt` and the site's home page link the live site; the clone route stays; `check:front` updated if it checks links | FR-096 | `pnpm check:front` passes. Done 2026-12-10: README.md and llms.txt link the site, and `check:front` now fails when either drops the link; the home page, being the site, links the repository and its clone route instead. Not pushed until task 6, so the public README links no dead site |
| 6 ✓ | Publish, with the user: `tools/publish-site.mjs --push`; Pages source set to `gh-pages`; the live site checked | FR-114 | The live site's pages and examples load with no error in Chromium, Firefox and WebKit. Done 2026-12-10: `gh-pages` pushed as one commit; pushing the branch turned Pages on with `gh-pages` as its source; at https://kimgranlund.github.io/flecker/ all 41 pages load with no error or failed request in the three browsers, and `e2e/m9-site.spec.ts` passes there (81 tests, `PP_SITE_URL` set to the live address) |
| 7 ✓ | Close: milestone notes, `milestones.md`, `AGENTS.md` (repository public, site live) | — | Docs check; `pnpm verify` green. Done 2026-12-10 |

## Not in this plan
- Publishing the packages to npm, and the package metadata, tarball checks and install route
  that would need (decided 2026-12-10). The packages stay `private`.
- Device traces (Q-012, Q-015): deferred again, 2026-12-10.
- A custom domain (ADR-0042's follow-up).
- Hosted CI (ADR-0017 holds: publishing is local).

## Risks
- The face photo cannot be published: Portrait needs a new photo or leaves the site.
- Something unpublishable in the git history (material from the reference hero's site, a secret, a personal address): the history
  would need rewriting before the repository goes public, which task 3 finds first.
- The site breaks under the `/flecker/` sub-path in a way the local server hides: task 4
  serves it under that path before anything is pushed.
