// Keeps the repository's front door true (README.md, llms.txt and the agent guide AGENTS.md;
// FR-096). Pure: the caller
// passes the file texts, the repository's files and the packages, so tests can mutate them.
//
// Fails on:
// - a path that names no file: a backticked path (or a path inside a backticked command), a
//   relative link, or a raw.githubusercontent.com / github.com link to this repository.
//   Generated output (`site/dist/`, `packages/*/dist/`), plugin names (`std/image`) and paths
//   with placeholders are skipped.
// - a code block marked `<!-- region: file#name -->` that differs from that region of the
//   file (tools/lib/guides.mjs `region`, the docs site's includes).
// - a route in llms.txt whose commands differ from the README's "For agents" route.
// - pre-release wording ("first release") once any package is no longer private.
// - a README.md or llms.txt with no link to the docs site at SITE (FR-114).
// - an AGENTS.md longer than AGENTS_MAX_LINES: history belongs in docs/04-plans/milestone-notes.md.
import { region } from './guides.mjs';

export const REPO = 'kimgranlund/flecker';
/** The published docs site (ADR-0042), which README.md and llms.txt link. */
export const SITE = 'https://kimgranlund.github.io/flecker/';
/** The agent guide is read whole at the start of each session, so it has a budget. */
export const AGENTS_MAX_LINES = 140;
const RAW = new RegExp(`^https://raw\\.githubusercontent\\.com/${REPO}/main/(.+)$`);
const BLOB = new RegExp(`^https://github\\.com/${REPO}/(?:blob|tree)/main/(.+)$`);
const PATHLIKE = /^[\w.-]+(?:\/[\w.-]+)*\/?$/;
const generated = (p) => p.startsWith('site/dist') || /(^|\/)dist(\/|$)/.test(p);

/** Prose with fenced code blocks blanked out (line numbers kept). */
const prose = (text) => text.replace(/^```[\s\S]*?^```/gm, (m) => m.replace(/[^\n]/g, ''));

/** Each `[x](target)` and backticked path-like token: `{ path, line }`. */
export function namedPaths(text) {
  const out = [];
  prose(text)
    .split('\n')
    .forEach((line, i) => {
      for (const m of line.matchAll(/\]\(([^)\s]+)\)/g)) {
        const t = m[1].split('#')[0];
        if (!t) continue;
        const repoPath = t.match(RAW)?.[1] ?? t.match(BLOB)?.[1];
        if (repoPath) out.push({ path: repoPath, line: i + 1 });
        else if (!/^[a-z]+:/i.test(t)) out.push({ path: t, line: i + 1 });
      }
      for (const m of line.matchAll(/`([^`]+)`/g))
        for (const token of m[1].split(/\s+/)) {
          const repoPath = token.match(RAW)?.[1] ?? token.match(BLOB)?.[1];
          if (repoPath) out.push({ path: repoPath, line: i + 1 });
          else if (token.includes('/') && PATHLIKE.test(token) && !/^(@|std\/)/.test(token))
            out.push({ path: token, line: i + 1 });
        }
    });
  return out;
}

/** Whether `path` (a file, or a folder ending in `/` or not) is among `files`. */
function exists(path, files) {
  const p = path.replace(/^\.\//, '').replace(/\/$/, '');
  return files.has(p) || [...files].some((f) => f.startsWith(`${p}/`));
}

/** The commands (backticked spans with a space) in the numbered list under `heading`. */
export function routeCommands(text, heading) {
  const start = text.search(new RegExp(`^## ${heading}\\s*$`, 'm'));
  if (start < 0) return null;
  const rest = text.slice(start).split('\n').slice(1);
  const end = rest.findIndex((l) => l.startsWith('## '));
  const body = (end < 0 ? rest : rest.slice(0, end)).join('\n');
  return [...body.matchAll(/`([^`]+)`/g)].map((m) => m[1]).filter((c) => /\s/.test(c));
}

/**
 * The problems with the front door.
 * - `texts`: `{ 'README.md': text, 'llms.txt': text }`
 * - `files`: a Set of the repository's file paths (tracked or not ignored)
 * - `read(path)`: a file's text, for region blocks
 * - `packages`: `[{ name, private }]`
 */
export function checkFrontDoor({ texts, files, read, packages }) {
  const problems = [];
  for (const [name, text] of Object.entries(texts)) {
    for (const { path, line } of namedPaths(text))
      if (!generated(path) && !exists(path, files))
        problems.push(`${name}:${line}: ${path} names no file`);
    const lines = text.split('\n');
    lines.forEach((l, i) => {
      const mark = l.match(/^<!-- region: ([^#\s]+)#([\w-]+) -->$/);
      if (!mark) return;
      const [, file, part] = mark;
      const open = lines.findIndex((x, j) => j > i && x.startsWith('```'));
      const close = lines.findIndex((x, j) => j > open && x.startsWith('```'));
      if (open !== i + 1 || close < 0) {
        problems.push(`${name}:${i + 1}: no code block right after the region mark`);
        return;
      }
      if (!files.has(file)) {
        problems.push(`${name}:${i + 1}: ${file} names no file`);
        return;
      }
      const want = region(read(file), part);
      if (want === null) problems.push(`${name}:${i + 1}: ${file} has no region ${part}`);
      else if (lines.slice(open + 1, close).join('\n') !== want)
        problems.push(`${name}:${i + 1}: the block differs from ${file}#${part}`);
    });
    const published = packages.filter((p) => !p.private).map((p) => p.name);
    if (published.length)
      lines.forEach((l, i) => {
        if (/first release/i.test(l))
          problems.push(
            `${name}:${i + 1}: pre-release wording, but ${published.join(', ')} is not private`,
          );
      });
  }
  for (const name of ['README.md', 'llms.txt'])
    if (texts[name] !== undefined && !texts[name].includes(`](${SITE})`))
      problems.push(`${name}: no link to the docs site ${SITE}`);
  const agents = texts['AGENTS.md'];
  if (agents !== undefined && agents.split('\n').length > AGENTS_MAX_LINES)
    problems.push(
      `AGENTS.md: ${agents.split('\n').length} lines, over ${AGENTS_MAX_LINES}; move history to docs/04-plans/milestone-notes.md`,
    );
  if (texts['README.md'] !== undefined && texts['llms.txt'] !== undefined) {
    const readme = routeCommands(texts['README.md'], 'For agents');
    const llms = routeCommands(texts['llms.txt'], 'Route');
    if (!readme) problems.push('README.md: no "## For agents" route');
    if (!llms) problems.push('llms.txt: no "## Route" section');
    if (readme && llms && JSON.stringify(readme) !== JSON.stringify(llms))
      problems.push(
        `llms.txt: the route's commands differ from the README's (${JSON.stringify(llms)} vs ${JSON.stringify(readme)})`,
      );
  }
  return problems;
}
