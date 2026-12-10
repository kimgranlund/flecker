---
title: Name check for Flecker — npm, GitHub, domains and trademarks (M12 task 2)
status: final
updated: 2026-12-10
source: the npm registry, the GitHub API, RDAP and whois lookups, and web searches of trademark indexes, run 2026-12-10
---

# Name check for Flecker (M12 task 2)

[ADR-0039](../06-decisions/ADR-0039-name-flecker.md) asks for a check of the trademark, a
domain and the GitHub name before the first publish. This is that check, made from public
lookups on 2026-12-10. It is not legal advice: a trademark attorney's clearance search
covers far more than this does.

## Findings

| What | Result | How |
|---|---|---|
| npm scope `@flecker` | **Free.** No user or org of that name ("Scope not found") | `npm access list packages @flecker` |
| `@flecker/core`, `std`, `vanilla`, `element`, `react`, `devtools` | **Free** (404 for each) | `npm view` |
| `flecker` (unscoped) | **Free** (404) | `npm view flecker` |
| GitHub `github.com/flecker` | **Taken** by a user account (created 2020, no public repositories); no org of that name | GitHub API `users/flecker`, `orgs/flecker` |
| GitHub repository | `kimgranlund/flecker` is ours (private) | — |
| `flecker.com` | **Registered** since 2000 (Network Solutions); serves a "Web Page Under Construction" page | whois, HTTP |
| `flecker.dev`, `flecker.app`, `flecker.io` | **Not registered** (RDAP: not found) | rdap.org |
| Trademark "FLECKER" | **None found** in the US indexes searched | web search of Justia's USPTO index and others |
| Near marks | **FLECK** (Self Aware Games, LLC: computer game and virtual-environment software), FLECKS, FLEKTOR (software for combining multimedia), FLICKER; none for "Flecker" | the same searches |
| Products named Flecker | None found among apps, libraries or graphics tools; GitHub repositories named for *Fleck* (a C# WebSocket server, a ggplot2 extension, CSS Paint "fleck" patterns) | web and GitHub searches |

Not checked: EUIPO and WIPO databases directly (their search pages need a browser session),
and common-law use outside the web.

## What it means
- npm: the scope can be claimed now by creating the `flecker` org on npmjs.com, which only
  the user can do (account and login). Claiming it early stops someone else taking it before
  task 8.
- GitHub: the short URL is taken by an inactive account, so the project stays at
  `kimgranlund/flecker` unless an org with another name (`flecker-js`, `fleckerjs`) is made.
  Nothing in the plan needs an org.
- Domain: `flecker.com` is held, apparently unused. `flecker.dev` is free and fits a
  developer library; ADR-0042 keeps the site on `<owner>.github.io/flecker/` unless a domain
  is bought, under a later ADR.
- Trademark: no exact mark found. The nearest is FLECK, held by a games company for game
  software; Flecker is a different word for a developer library, but that judgement is the
  user's, and a clearance search is the way to be sure.

## Decision (the user, 2026-12-10)
Keep the name Flecker. The packages are not published to npm, so the npm org is not
claimed; no domain is bought, and the site stays on GitHub Pages' address.
