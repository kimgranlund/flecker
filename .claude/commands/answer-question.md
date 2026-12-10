---
description: Record the answer to an open question
argument-hint: <Q-nnn> <answer>
---

Record this answer: $ARGUMENTS

1. In `docs/06-decisions/open-questions.md`, fill **Answer** for that question and set its status in the table to `answered`.
2. If the answer is a design choice, write an ADR for it (follow `.claude/commands/new-adr.md`) and link it from the answer.
3. Update every spec, plan or requirement the answer affects. For Q-001 (name), rename the working name and `@flecker/*` scope everywhere, including `CLAUDE.md` and `README.md`.
4. If this unblocks a milestone, update "Current state" in `AGENTS.md`.
5. Run `python3 tools/check_docs.py docs` and fix any problems.
6. Summarise which files changed.
