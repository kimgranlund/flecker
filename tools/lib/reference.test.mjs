// Tests for the docs site's API reference (ADR-0036, FR-110). Run: node --test tools/
import assert from 'node:assert/strict';
import { existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { build, GUIDES, SiteError } from '../build-site.mjs';
import { publicApi, read } from './api.mjs';
import { packagePage, parseDoc, signature } from './reference.mjs';
import { fixture } from './test-fixture.mjs';

const sig = (src, kind) => signature(src, 0, kind);

test('parseDoc: description, examples, and tags it does not render', () => {
  const doc = parseDoc(`/**
   * Mount a scene.
   *
   * - a list
   * @example
   * \`\`\`ts
   *   indented();
   * \`\`\`
   * @example second
   * @deprecated use x
   */`);
  assert.equal(doc.text, 'Mount a scene.\n\n- a list');
  assert.deepEqual(doc.examples, ['```ts\n  indented();\n```', 'second']);
  assert.deepEqual(doc.unknown, ['deprecated']);
  assert.deepEqual(parseDoc('/** Mentions @flecker/core inline. */').unknown, []);
});

test('function signatures stop at the body, not at an object type', () => {
  assert.equal(
    sig('export function f(a: number): void {\n  body();\n}', 'function'),
    'function f(a: number): void',
  );
  assert.equal(
    sig(
      'export function f<T extends { a: 1 }>(o: { b: T }): { c: string } {\n  return x;\n}',
      'function',
    ),
    'function f<T extends { a: 1 }>(o: { b: T }): { c: string }',
  );
  assert.equal(
    sig("export function f(s = '{'): () => void {\n}", 'function'),
    "function f(s = '{'): () => void",
  );
  assert.equal(
    sig('export function f(): A | { x: 1 } {}', 'function'),
    'function f(): A | { x: 1 }',
  );
  assert.equal(sig('export declare function f(): void;', 'function'), 'function f(): void;');
});

test('overloads are listed and the implementation is left out', () => {
  const src =
    'export function f(a: string): A;\nexport function f(a: number): B;\nexport function f(a: unknown) {\n}';
  assert.equal(sig(src, 'function'), 'function f(a: string): A;\nfunction f(a: number): B;');
});

test('constants: an annotation, a short initializer, or the call that makes them', () => {
  assert.equal(sig("export const VERSION: string = '0.0.0';", 'const'), 'const VERSION: string');
  assert.equal(sig("export const MODE = 'fast';", 'const'), "const MODE = 'fast'");
  assert.equal(
    sig("export const curl = /* @__PURE__ */ defineHelper({\n  name: 'std/curl',\n});", 'const'),
    'const curl = defineHelper(…)',
  );
  assert.equal(sig('export const p = {\n  float,\n  color,\n};', 'const'), 'const p = { … }');
  assert.equal(sig('export const r = new Registry();', 'const'), 'const r = new Registry()');
});

test('classes: the header and public members with their comments', () => {
  const src = `export class Clock extends Base implements Tick {
  /** Scene time. */
  time = 0;
  private secret = 1;
  #hidden = 2;
  readonly phases: Record<string, number> = {};
  constructor(a: number) {
    super();
  }
  /** Seek to \`t\`. */
  seek(t: number): void {
    if (t) { this.time = t; }
  }
  private step(): void {}
  get now(): number {
    return 1;
  }
}
export const after = 1;`;
  assert.equal(
    sig(src, 'class'),
    `class Clock extends Base implements Tick {
  /** Scene time. */
  time = 0;
  readonly phases: Record<string, number>;
  constructor(a: number);
  /** Seek to \`t\`. */
  seek(t: number): void;
  get now(): number;
}`,
  );
});

test('interfaces and enums in full; types to their semicolon', () => {
  const iface =
    'export interface A<T> {\n  /** The { b } field. */\n  b: { c: T };\n  f(x: string): void;\n}\nconst z = 1;';
  assert.equal(sig(iface, 'interface'), iface.slice('export '.length, iface.indexOf('\nconst')));
  assert.equal(
    sig("export type F = (a: string) => { b: '}' };\nx;", 'type'),
    "type F = (a: string) => { b: '}' };",
  );
  assert.equal(
    sig('export type K = A extends B<C> ? D : E;', 'type'),
    'type K = A extends B<C> ? D : E;',
  );
  assert.equal(sig('export enum E {\n  A,\n  B,\n}', 'enum'), 'enum E {\n  A,\n  B,\n}');
});

test('every real export gets a signature that ends where its declaration does', () => {
  const packages = publicApi(new URL('../../packages', import.meta.url).pathname);
  let n = 0;
  for (const pkg of packages)
    for (const e of pkg.exports) {
      const s = signature(read(e.file), e.index, e.kind);
      assert.ok(s.length > 0 && !s.startsWith('export'), e.name);
      // A signature that ran on into the next declaration would contain an `export`.
      assert.ok(!/\nexport\s/.test(s), `${e.name}: ${s.slice(0, 200)}`);
      n++;
    }
  assert.ok(n > 100);
});

test('a package page lists each export with its signature, comment and example', () => {
  const dir = fixture(
    '/**\n * Make a **thing**.\n *\n * @example\n * ```ts\n * make(1);\n * ```\n */\nexport function make(n: number): Thing {\n  return n;\n}\n/** A thing. */\nexport interface Thing {\n  n: number;\n}\n',
  );
  try {
    const [pkg] = publicApi(join(dir, 'packages'));
    const { body, problems } = packagePage(pkg, { description: 'A demo.', repo: dir, read });
    assert.deepEqual(problems, []);
    assert.match(body, /<h1[^>]*>@flecker\/demo<\/h1>/);
    assert.match(body, /<a href="#make"[^>]*>make<\/a>/);
    assert.match(
      body,
      /<section id="make"[\s\S]*function make\(n: number\): Thing<\/code>[\s\S]*Make a <strong>thing<\/strong>[\s\S]*Example[\s\S]*make\(1\);[\s\S]*packages\/demo\/src\/index.ts:9/,
    );
    assert.ok(body.indexOf('id="functions"') < body.indexOf('id="types"'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the build fails, writing nothing, when an export has no entry', async () => {
  const dir = fixture(
    '/** Documented. */\nexport const a = 1;\nexport const b = 2;\n/** Odd tag. @see x\n * @see y */\nexport type C = 1;\n',
  );
  const out = join(dir, 'out');
  try {
    await assert.rejects(
      build({
        out,
        packagesDir: join(dir, 'packages'),
        pagesDir: join(dir, 'pages'),
        examplesDir: join(dir, 'no-examples'),
        guides: GUIDES.slice(0, 1),
      }),
      (err) =>
        err instanceof SiteError &&
        err.problems.length === 2 &&
        /exports b with no doc comment/.test(err.problems[0]) &&
        /C has @see/.test(err.problems[1]),
    );
    assert.equal(existsSync(out), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
