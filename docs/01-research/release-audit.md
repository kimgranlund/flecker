---
title: Release audit before the repository goes public (M12 task 3)
status: final
updated: 2026-12-10
source: the git history of the private repository (133 commits, every branch), the tracked files, the GitHub API and earlier session transcripts, checked 2026-12-10
---

# Release audit (M12 task 3)

Before Flecker's repository becomes public with the docs site
([first-publish plan](../04-plans/first-publish-plan.md)), every file and every commit that is
pushed becomes public too. This records what was checked and what the user decided. It is
not legal advice.

## Findings and decisions

| # | Area | Finding | Decision (the user, 2026-12-10) |
|---|---|---|---|
| 1 | Code, shaders and assets from the reference hero's site | None was ever committed: the only binary files in the history are our own test snapshots, the face map and the Paper Mono font. | Clear |
| 2 | Notes on the reference hero | The research notes named the site and recorded code-level detail read from its shipped JavaScript (bundle ids, identifiers, exact values); the gallery and several docs named the site. | Keep the reference scene; take the site's name and the code-level detail out of the published repository. The notes are rewritten as [reference-hero-notes.md](reference-hero-notes.md), which describes behaviour only. |
| 3 | Face map | `examples/m7/face-map.png` was baked from a photo of the user (the photo itself was never committed); the published Portrait shows a recognisable face. | Publish it |
| 4 | Fonts | Paper Mono Bold ships with its SIL OFL 1.1 text (`examples/m7/fonts/OFL.txt`), which allows redistribution with the licence. The docs site does not ship the font. | Clear |
| 5 | Nowind | `vendor/nowind/nowind.min.css` is the user's own Nowind, whose repository has no licence file, so others may not reuse it; shipping it here is the owner's call. | Clear here; a licence for Nowind is a Nowind follow-up |
| 6 | Secrets | None in any commit's diff (patterns for cloud, GitHub, npm, chat and model-provider keys, and PEM blocks); no `.env`, `.npmrc`, key or credential file ever committed. | Clear |
| 7 | Personal data | No home-directory paths or e-mail addresses in any tracked file, but almost every commit's author address was a personal one. | Publish the history as one fresh commit authored with the GitHub noreply address, to a new repository the user creates; a force push would leave old commits fetchable by id |
| 8 | Edge (NFR-020) | Edge is not installed on this Mac, so it has never been tested (ADR-0017's follow-up). | Stop claiming Edge until a device or CI run covers it |

## How the publish stays clean
- The current tree is cleaned in ordinary commits first, with `pnpm verify` green.
- The full local history is kept in a backup bundle outside the repository and never pushed.
- The published repository starts from a single commit of that clean tree, authored with the
  noreply address, and is checked before any push: no match for the site's name, the old
  notes' identifiers or a personal address in its files, message or author fields.
