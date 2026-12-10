---
description: Run the docs checker and fix everything it reports
---

Run `python3 tools/check_docs.py docs`.

If it reports problems, fix each one at its source:
- **Broken link or anchor:** correct the path or heading, or point the link to the right doc.
- **Undefined FR/NFR/Q/ADR:** either define it in the right file (following `docs/INDEX.md` §3) or correct the reference.
- **Missing front-matter:** add it using the matching template in `docs/_templates/`.
- **Doc not in INDEX:** add a row to the right table in `docs/INDEX.md`.

Re-run until it prints `OK: no problems`, then summarise what you changed.
