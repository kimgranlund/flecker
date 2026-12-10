"""Check the docs tree: links resolve, anchors exist, IDs are defined, INDEX lists every doc."""
import re
import sys
from pathlib import Path

root = Path(sys.argv[1]).resolve()
files = sorted(p for p in root.rglob("*.md"))
problems = []

def slug(h):
    h = h.strip().lower()
    h = re.sub(r"[^\w\- ]", "", h)
    return h.replace(" ", "-")

anchors = {}
for f in files:
    text = f.read_text()
    anchors[f] = {slug(m.group(1)) for m in re.finditer(r"^#{1,6}\s+(.*)$", text, re.M)}
    if not text.startswith("---") and "_templates" not in str(f):
        problems.append(f"{f.relative_to(root)}: missing front-matter")

link_re = re.compile(r"\]\(([^)\s]+)\)")
for f in files:
    if "_templates" in str(f):
        continue
    text = re.sub(r"```.*?```", "", f.read_text(), flags=re.S)
    for m in link_re.finditer(text):
        target = m.group(1)
        if target.startswith(("http://", "https://", "mailto:")):
            continue
        path, _, anchor = target.partition("#")
        dest = (f.parent / path).resolve() if path else f
        if not dest.exists():
            problems.append(f"{f.relative_to(root)}: broken link {target}")
            continue
        if anchor and dest.suffix == ".md" and anchor not in anchors.get(dest, set()):
            problems.append(f"{f.relative_to(root)}: missing anchor {target}")

all_text = "\n".join(f.read_text() for f in files if "_templates" not in str(f))
fr_defined = set(re.findall(r"^\| (N?FR-\d{3}) \|", (root / "02-requirements/functional.md").read_text() + (root / "02-requirements/non-functional.md").read_text(), re.M))
for ref in set(re.findall(r"\bN?FR-\d{3}\b", all_text)):
    if ref not in fr_defined:
        problems.append(f"undefined requirement {ref}")
q_defined = set(re.findall(r"^### (Q-\d{3})", (root / "06-decisions/open-questions.md").read_text(), re.M))
for ref in set(re.findall(r"\bQ-\d{3}\b", all_text)):
    if ref not in q_defined:
        problems.append(f"undefined question {ref}")
adr_files = {re.match(r"(ADR-\d{4})", p.name).group(1) for p in (root / "06-decisions").glob("ADR-*.md")}
for ref in set(re.findall(r"\bADR-\d{4}\b", all_text)):
    if ref not in adr_files:
        problems.append(f"undefined ADR {ref}")

index = (root / "INDEX.md").read_text()
for f in files:
    rel = f.relative_to(root).as_posix()
    if rel == "INDEX.md" or rel.startswith("_templates/") or rel.startswith("06-decisions/ADR-"):
        continue
    if f.name not in index:
        problems.append(f"INDEX.md does not list {rel}")

print(f"{len(files)} files checked")
print("\n".join(problems) if problems else "OK: no problems")
sys.exit(1 if problems else 0)
