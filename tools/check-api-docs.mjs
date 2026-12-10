// NFR-052: every public API has a doc comment and an example (ADR-0016's follow-up).
//
// The public API comes from `tools/lib/api.mjs`, which the docs site uses too (ADR-0036).
// Every exported declaration needs a `/** … */` comment right before it. Values (functions,
// classes, constants) also need an `@example` in it; types and interfaces need only the
// comment.
//
// Usage: node tools/check-api-docs.mjs [packages-dir]
//        node tools/check-api-docs.mjs --self-test   (shows the check fails where it should)
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { publicApi } from './lib/api.mjs';

if (process.argv[2] === '--self-test') selfTest();

const root = resolve(process.argv[2] ?? new URL('../packages', import.meta.url).pathname);
const repo = resolve(root, '..');

const problems = [];
let checked = 0;
for (const pkg of publicApi(root)) {
  for (const e of pkg.exports) {
    checked++;
    const where = relative(repo, e.file);
    if (!e.kind) {
      problems.push(`${where}: ${pkg.name} exports ${e.name}, but its declaration was not found`);
      continue;
    }
    const value = !['interface', 'type'].includes(e.kind);
    if (!e.doc)
      problems.push(`${where}:${e.line}: ${pkg.name} exports ${e.name} with no doc comment`);
    else if (value && !e.doc.includes('@example'))
      problems.push(
        `${where}:${e.line}: ${pkg.name} exports ${e.name}; its doc comment has no @example`,
      );
  }
}

if (problems.length > 0) {
  for (const p of problems) console.error(p);
  console.error(`\n${problems.length} public API problem(s) of ${checked} exports (NFR-052)`);
  process.exit(1);
}
console.log(`${checked} public exports have doc comments; values have an @example (NFR-052)`);

/**
 * Run the check on two throwaway packages: one whose exports are all documented (it must
 * pass) and one with each kind of gap (it must fail, naming exactly those exports).
 */
function selfTest() {
  const dir = mkdtempSync(join(tmpdir(), 'pp-api-docs-'));
  const write = (path, text) => {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), text);
  };
  const pkg = (name, files) => {
    write(
      `${name}/packages/demo/package.json`,
      JSON.stringify({ name: `@t/${name}`, exports: { '.': { import: './dist/index.js' } } }),
    );
    for (const [file, text] of Object.entries(files))
      write(`${name}/packages/demo/src/${file}`, text);
  };
  const ok =
    '/**\n * Fine. It may mention `std/*`.\n *\n * @example\n * ```ts\n * x();\n * ```\n */\n';
  pkg('good', {
    'index.ts': `export { a, b as renamed } from './a.js';\nexport * from './b.js';\nexport type { Shape } from './a.js';\n${ok}export function own() {}\n`,
    'a.ts': `${ok}export function a() {}\n${ok}export const b = 1;\n/** A shape. */\nexport interface Shape { x: number }\n`,
    'b.ts': `${ok}export class C {}\n/** Options. */\nexport type Opts = { y: number };\nconst hidden = 2;\n`,
  });
  pkg('bad', {
    'index.ts': `export { a, b as renamed } from './a.js';\nexport * from './b.js';\nexport { gone } from './a.js';\nexport function own() {}\n`,
    'a.ts': `/** No example. */\nexport function a() {}\n\nexport const b = 1;\n`,
    'b.ts': `export type Opts = { y: number };\n${ok}export class C {}\n`,
  });
  const run = (name) =>
    spawnSync(process.execPath, [new URL(import.meta.url).pathname, join(dir, name, 'packages')], {
      encoding: 'utf8',
    });
  const failures = [];
  const good = run('good');
  if (good.status !== 0) failures.push(`the documented package failed:\n${good.stderr}`);
  else if (!/^6 public exports/.test(good.stdout))
    failures.push(`expected 6 exports checked in the documented package, got: ${good.stdout}`);
  const bad = run('bad');
  const expected = [
    'exports a; its doc comment has no @example',
    'exports renamed with no doc comment',
    'exports Opts with no doc comment',
    'exports gone, but its declaration was not found',
    'exports own with no doc comment',
  ];
  if (bad.status !== 1) failures.push(`the undocumented package exited ${bad.status}, not 1`);
  for (const e of expected) if (!bad.stderr.includes(e)) failures.push(`missing problem: ${e}`);
  if (!bad.stderr.includes(`${expected.length} public API problem(s)`))
    failures.push(`expected exactly ${expected.length} problems:\n${bad.stderr}`);
  if (bad.stderr.includes('exports C')) failures.push('C is documented but was reported');
  rmSync(dir, { recursive: true, force: true });
  if (failures.length > 0) {
    for (const f of failures) console.error(`self-test: ${f}`);
    process.exit(1);
  }
  console.log('check-api-docs self-test: passes a documented package, fails each kind of gap');
  process.exit(0);
}
