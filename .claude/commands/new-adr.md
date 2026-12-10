---
description: Draft a new Architecture Decision Record
argument-hint: <decision in a few words>
---

Create a new ADR for: $ARGUMENTS

1. Read `docs/06-decisions/README.md` and take the next free number `NNNN`.
2. Copy `docs/_templates/adr.md` to `docs/06-decisions/ADR-NNNN-<short-kebab-slug>.md`.
3. Fill Context (facts, cite `I-`/`FR-`/`NFR-` IDs), Decision ("We will…"), Consequences and Alternatives. Set `status: proposed` and today's date.
4. If it supersedes an earlier ADR, set that one to `superseded by ADR-NNNN`.
5. Add a row to the log in `docs/06-decisions/README.md`.
6. Link the ADR from every spec it affects, and resolve any `Q-` it answers in `open-questions.md`.
7. Run `python3 tools/check_docs.py docs` and fix any problems.

Show me the draft before you change any other ADR's status.
