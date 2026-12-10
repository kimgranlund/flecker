import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { checkRules, stripComments } from './rules.mjs';

const root = new URL('../../', import.meta.url);
const real = new Map(
  execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], {
    cwd: root,
    encoding: 'utf8',
  })
    .split('\n')
    .filter((f) => /\.(ts|tsx|js|mjs|html)$/.test(f))
    .map((f) => [f, readFileSync(new URL(f, root), 'utf8')]),
);
// Each negative control appends one line to a real file and must fail.
const add = (path, line) => {
  assert.ok(real.has(path), path);
  return new Map(real).set(path, `${real.get(path)}\n${line}\n`);
};

test('the repository keeps rules 2, 5 and 10', () => {
  assert.deepEqual(checkRules(real), []);
});

test('rule 2: a GL call or constant outside the backend fails; inside it, or in a type, passes', () => {
  const runtime = 'packages/core/src/runtime/player.ts';
  assert.match(checkRules(add(runtime, 'gl.clear(0);')).join('\n'), /player\.ts:\d+: rule 2/);
  assert.match(checkRules(add('packages/std/src/index.ts', 'x = gl.FLOAT;')).join('\n'), /rule 2/);
  assert.match(
    checkRules(add(runtime, "c.getContext('webgl2');")).join('\n'),
    /rule 2.*getContext\('webgl/,
  );
  assert.deepEqual(checkRules(add('packages/core/src/backend/webgl2.ts', 'gl.clear(0);')), []);
  assert.deepEqual(checkRules(add(runtime, 'let g: WebGL2RenderingContext;')), []);
  assert.deepEqual(checkRules(add(runtime, '// gl.clear(0) in a comment')), []);
});

test('rule 5: unseeded randomness in sources, scenes and examples fails; in tests it passes', () => {
  for (const path of [
    'packages/std/src/index.ts',
    'scenes/galaxy.ts',
    'site/examples/01-morphing-shapes.js',
  ])
    assert.match(checkRules(add(path, 'const r = Math.random();')).join('\n'), /rule 5/, path);
  assert.match(
    checkRules(add('scenes/tide.ts', 'crypto.getRandomValues(a);')).join('\n'),
    /rule 5/,
  );
  assert.deepEqual(checkRules(add('packages/std/test/scene.test.ts', 'Math.random();')), []);
});

test('rule 10: the compiler may import only types from the backend', () => {
  const compile = 'packages/core/src/compile/link.ts';
  assert.match(
    checkRules(add(compile, "import { WebGL2Backend } from '../backend/webgl2.js';")).join('\n'),
    /link\.ts:\d+: rule 10/,
  );
  assert.deepEqual(
    checkRules(add(compile, "import type { RawPass } from '../backend/types.js';")),
    [],
  );
});

test('stripComments blanks comments and keeps lines and URLs', () => {
  assert.equal(stripComments('a /* b\nc */ d // e\nf'), 'a     \n     d \nf');
  assert.equal(stripComments("u = 'http://x';"), "u = 'http://x';");
});
