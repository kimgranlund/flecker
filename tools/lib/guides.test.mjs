// Tests for the guide pages' directives (FR-113). Run: node --test tools/
// That the guide code runs is e2e/m9-site.spec.ts (site/guides/) and e2e/next.spec.ts.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { expandGuide, insertRuns, region } from './guides.mjs';

test('region: the named lines, dedented, without markers; the whole file without its header', () => {
  const src = [
    '/** Title */',
    'import x from "y";',
    'function f() {',
    '  // #region body',
    '  const a = 1;',
    '  // #region inner',
    '  const b = 2;',
    '  // #endregion',
    '  // #endregion',
    '}',
    '<!-- #region page -->',
    '<p>hi</p>',
    '<!-- #endregion -->',
  ].join('\n');
  assert.equal(region(src, 'body'), 'const a = 1;\nconst b = 2;');
  assert.equal(region(src, 'inner'), 'const b = 2;');
  assert.equal(region(src, 'page'), '<p>hi</p>');
  assert.equal(region(src, 'nope'), null);
  assert.equal(
    region(src, ''),
    'import x from "y";\nfunction f() {\n  const a = 1;\n  const b = 2;\n}\n<p>hi</p>',
  );
});

test('expandGuide includes regions, places runs and refuses untested code', () => {
  const repo = mkdtempSync(join(tmpdir(), 'pp-guide-'));
  try {
    mkdirSync(join(repo, 'site/guides'), { recursive: true });
    mkdirSync(join(repo, 'elsewhere'), { recursive: true });
    writeFileSync(
      join(repo, 'site/guides/a.js'),
      '// #region one\nconst one = `x`;\n// #endregion\n',
    );
    writeFileSync(join(repo, 'site/guides/b.json'), '{ "a": 1 }\n');
    writeFileSync(join(repo, 'elsewhere/c.js'), 'c\n');
    const page = 'site/pages/g.md';
    const ok = expandGuide(
      [
        '# G',
        '',
        '<<< site/guides/a.js#one',
        '',
        '<<< site/guides/b.json',
        '',
        '::: run site/guides/a.js',
        '',
        '```bash',
        'pnpm site',
        '```',
      ].join('\n'),
      { repo, page },
    );
    assert.deepEqual(ok.problems, []);
    assert.deepEqual(ok.runs, ['site/guides/a.js']);
    assert.match(ok.markdown, /```js\nconst one = `x`;\n```/);
    assert.match(ok.markdown, /```json\n\{ "a": 1 \}\n```/);
    assert.match(ok.markdown, /\n@@RUN0@@\n/);
    const bad = expandGuide(
      [
        '```js',
        'typed();',
        '```',
        '<<< elsewhere/c.js',
        '<<< site/guides/missing.js',
        '<<< site/guides/a.js#two',
        '::: run site/guides/b.json',
        '````md',
        '```js',
        'quoted in another block: fine',
        '```',
        '````',
      ].join('\n'),
      { repo, page },
    );
    assert.deepEqual(bad.problems, [
      'site/pages/g.md: a ```js block is typed into the page: include it from a tested file with <<<',
      'site/pages/g.md: elsewhere/c.js is not under site/guides/, site/examples/, examples/next/app/guide/, which tests run',
      'site/pages/g.md: site/guides/missing.js does not exist',
      'site/pages/g.md: site/guides/a.js has no region two',
      'site/pages/g.md: ::: run takes a .js or .html file in site/guides/, not site/guides/b.json',
    ]);
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

test('insertRuns: a live stage for a module, a frame for a page', () => {
  const html = insertRuns(
    '<p>@@RUN0@@</p>\n<p>@@RUN1@@</p>',
    ['site/guides/a.js', 'site/guides/b.html'],
    '../',
  );
  assert.match(
    html,
    /<div class="[^"]*" data-run="..\/guides\/code\/a.js" data-state="idle"><\/div>/,
  );
  assert.match(
    html,
    /<iframe src="..\/guides\/code\/b.html" title="site\/guides\/b.html, running"/,
  );
  // With a class: a classless [role=status] is a Nowind alert box.
  assert.match(html, /<span role="status" class="[^"]+" data-run-status>/);
});
