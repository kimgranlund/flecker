// The public API of the packages, read from source (ADR-0036): what `tools/check-api-docs.mjs`
// checks (NFR-052) and what `tools/build-site.mjs` documents (FR-110), so the two can't differ.
//
// The public API is what each package's `exports` entries export, followed through
// `export … from` to the file that declares each name. TypeScript 7 has no compiler API, so
// this reads the source as text. It understands the export forms this repo uses:
// `export function|const|class|interface|type|enum`, `export { a, b as c }` (with or without
// `from`), `export type { … }` and `export * from`.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

/** Source file for a module specifier written in a source file (`./x.js` → `./x.ts`). */
function resolveModule(from, spec) {
  if (!spec.startsWith('.')) return null; // another package: documented there
  const base = resolve(dirname(from), spec).replace(/\.js$/, '');
  for (const ext of ['.ts', '.tsx', '/index.ts', '/index.tsx']) {
    if (existsSync(base + ext)) return base + ext;
  }
  return null;
}

const sources = new Map();
/** A source file's text, read once. */
export const read = (file) => {
  if (!sources.has(file)) sources.set(file, readFileSync(file, 'utf8'));
  return sources.get(file);
};

const lineOf = (text, index) => text.slice(0, index).split('\n').length;

/** The doc comment that ends right before `index` (only whitespace between), or null. */
function docBefore(text, index) {
  const before = text.slice(0, index).replace(/\s+$/, '');
  if (!before.endsWith('*/')) return null;
  // The `/**` that opens this comment: the last one with no `*/` after it but the final one.
  // (A comment may mention `std/*`, so the last `/*` is not always its start.)
  const body = before.slice(0, -2);
  const start = body.lastIndexOf('/**');
  if (start < 0 || body.indexOf('*/', start + 3) >= 0) return null;
  return before.slice(start);
}

const DECL =
  /^(export\s+)?(?:declare\s+)?(?:default\s+)?(?:async\s+)?(?:abstract\s+)?(function\*?|const|let|var|class|interface|type|enum)\s+([A-Za-z_$][\w$]*)/gm;

/** Declarations in a file by name: kind, where, and whether `export` is on it. */
function declarations(file) {
  const text = read(file);
  const out = new Map();
  for (const m of text.matchAll(DECL)) {
    const name = m[3];
    if (out.has(name)) continue; // the first overload carries the comment
    out.set(name, { kind: m[2].replace('*', ''), index: m.index, exported: Boolean(m[1]) });
  }
  return out;
}

/** Strip comments so `export` inside a doc comment's example is not read as code. */
const code = (text) =>
  text.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' ')).replace(/\/\/.*$/gm, '');

/**
 * Names a module exports, each mapped to the file and local name that declare it.
 * `seen` guards `export *` cycles.
 */
function exportsOf(file, seen = new Set()) {
  const result = new Map();
  if (seen.has(file)) return result;
  seen.add(file);
  const text = code(read(file));
  for (const [name, d] of declarations(file))
    if (d.exported) result.set(name, { file, local: name });
  for (const m of text.matchAll(
    /^export\s+(?:type\s+)?\{([^}]*)\}\s*(?:from\s+['"]([^'"]+)['"])?/gm,
  )) {
    const target = m[2] ? resolveModule(file, m[2]) : file;
    if (m[2] && !target) continue;
    const there = m[2] ? exportsOf(target, new Set(seen)) : null;
    for (const part of m[1].split(',')) {
      const spec = part.trim().replace(/^type\s+/, '');
      if (!spec) continue;
      const [orig, alias] = spec.split(/\s+as\s+/).map((s) => s.trim());
      const name = alias ?? orig;
      if (there) {
        const found = there.get(orig);
        if (found) result.set(name, found);
        else result.set(name, { file: target, local: orig, missing: true });
      } else result.set(name, { file, local: orig });
    }
  }
  for (const m of text.matchAll(/^export\s+\*\s+from\s+['"]([^'"]+)['"]/gm)) {
    const target = resolveModule(file, m[1]);
    if (!target) continue;
    for (const [name, at] of exportsOf(target, seen)) if (!result.has(name)) result.set(name, at);
  }
  return result;
}

/** A package's entry points from its `exports`: the import path and the source file. */
function entries(pkgDir, pkg) {
  const out = [];
  for (const [subpath, target] of Object.entries(pkg.exports ?? {})) {
    const js = typeof target === 'string' ? target : (target.import ?? target.default);
    if (!js) continue;
    const stem = js.replace(/^\.\/dist\//, 'src/').replace(/\.js$/, '');
    const file = ['.ts', '.tsx'].map((e) => join(pkgDir, stem + e)).find(existsSync);
    if (file)
      out.push({ path: subpath === '.' ? pkg.name : `${pkg.name}${subpath.slice(1)}`, file });
  }
  return out;
}

/**
 * Every package under `packagesDir` with its public exports, in entry order. Each export is
 * listed once, under the first entry that exports it: `{ name, entry, file, local, kind,
 * line, index, doc }`, where `doc` is the raw `/** … *\/` comment or null, and `kind` is
 * null when the declaration was not found.
 */
export function publicApi(packagesDir) {
  const packages = [];
  for (const dir of readdirSync(packagesDir, { withFileTypes: true })) {
    const pkgDir = join(packagesDir, dir.name);
    if (!dir.isDirectory() || !existsSync(join(pkgDir, 'package.json'))) continue;
    const pkg = JSON.parse(readFileSync(join(pkgDir, 'package.json'), 'utf8'));
    const list = [];
    const done = new Set();
    for (const entry of entries(pkgDir, pkg)) {
      for (const [name, at] of exportsOf(entry.file)) {
        const key = `${at.file}#${at.local}`;
        if (done.has(key)) continue;
        done.add(key);
        const d = at.missing ? undefined : declarations(at.file).get(at.local);
        const text = read(at.file);
        list.push({
          name,
          entry: entry.path,
          file: at.file,
          local: at.local,
          kind: d?.kind ?? null,
          index: d?.index ?? -1,
          line: d ? lineOf(text, d.index) : 0,
          doc: d ? docBefore(text, d.index) : null,
        });
      }
    }
    packages.push({ name: pkg.name, dir: pkgDir, exports: list });
  }
  return packages;
}
