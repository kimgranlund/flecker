// Tests for the docs site's live examples (ADR-0036, FR-112). Run: node --test tools/
// The build tests read the built packages: run `pnpm build` first. That every example runs
// in every browser is e2e/m9-site.spec.ts.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { build, SiteError } from '../build-site.mjs';
import { coverageProblems, namesIn, readExamples, withDependencies } from './examples.mjs';

const repo = new URL('../../', import.meta.url).pathname;

test('readExamples: order, slug, title, description and the code after the header', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pp-ex-'));
  try {
    writeFileSync(join(dir, '02-second.js'), '/**\n * Second\n */\nexport default 2;\n');
    writeFileSync(
      join(dir, '01-first-one.js'),
      '/**\n * First one\n *\n * Uses `shape`.\n *\n * More.\n */\nimport x from "y";\nexport default x;\n',
    );
    writeFileSync(join(dir, 'helper.js'), 'export const h = 1;\n');
    const [a, b, ...rest] = readExamples(dir);
    assert.equal(rest.length, 0);
    assert.deepEqual(
      [a.slug, a.title, a.about, a.code, a.href, a.js],
      [
        'first-one',
        'First one',
        'Uses `shape`.\n\nMore.',
        'import x from "y";\nexport default x;\n',
        'examples/first-one.html',
        'examples/first-one.js',
      ],
    );
    assert.deepEqual([b.slug, b.title, b.about], ['second', 'Second', '']);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('namesIn finds std/* names anywhere in a scene', () => {
  const json = {
    particles: {
      a: { position: [{ name: 'std/shape', params: { shape: { name: 'std/sphere' } } }] },
    },
    passes: [{ name: 'std/draw', look: { name: 'std/ramp' } }, { name: 'me/custom' }],
  };
  assert.deepEqual([...namesIn(json)].sort(), ['std/draw', 'std/ramp', 'std/shape', 'std/sphere']);
});

test('withDependencies adds required helpers, read attributes, default children and uv', () => {
  const byName = new Map(
    Object.entries({
      'std/flow': {
        def: {
          requires: [{ definition: { name: 'std/curl' } }],
          attributes: { s: { name: 'std/streams' } },
        },
      },
      'std/curl': { def: { requires: [{ name: 'std/noise' }] } },
      'std/sequence': {
        def: {
          children: {
            morph: { kind: 'morph', default: { name: 'std/polarLerp' } },
            shapes: { kind: 'shape' },
          },
        },
      },
    }),
  );
  assert.deepEqual([...withDependencies(new Set(['std/flow', 'std/sequence']), byName)].sort(), [
    'std/curl',
    'std/flow',
    'std/halton',
    'std/noise',
    'std/polarLerp',
    'std/sequence',
    'std/streams',
  ]);
  assert.equal(withDependencies(new Set(), byName).size, 0);
});

test('coverage: plugins must be named; helpers and attributes may come through others', () => {
  const plugins = [
    { name: 'std/flow', kind: 'operator' },
    { name: 'std/curl', kind: 'helper' },
    { name: 'std/streams', kind: 'attribute' },
    { name: 'std/vortex', kind: 'operator' },
    { name: 'std/linear', kind: 'morph' },
  ];
  const examples = [
    {
      direct: new Set(['std/flow']),
      all: new Set(['std/flow', 'std/curl', 'std/streams', 'std/linear']),
    },
  ];
  assert.deepEqual(coverageProblems(plugins, examples), [
    'std/vortex (operator) is in no example',
    'std/linear (morph) is in no example',
  ]);
});

test('the real examples cover every plugin and are copied as they are', async () => {
  // …except that an import of a gallery scene points at its copy, types stripped.
  const scene = /(['"])(?:\.\.\/)+scenes\/([a-z0-9-]+)\.ts\1/g;
  const out = mkdtempSync(join(tmpdir(), 'pp-ex-site-'));
  try {
    const files = await build({ out });
    for (const ex of readExamples(join(repo, 'site/examples'))) {
      const want = ex.source.replace(scene, (_, q, name) => `${q}./scenes/${name}.js${q}`);
      assert.equal(readFileSync(join(out, ex.js), 'utf8'), want, ex.file);
      for (const [, , name] of ex.source.matchAll(scene)) {
        const js = readFileSync(join(out, `examples/scenes/${name}.js`), 'utf8');
        assert.ok(js.includes('export default') && !/^export interface/m.test(js), name);
        assert.ok(files.includes(`examples/scenes/${name}.js`), name);
      }
      const html = readFileSync(join(out, ex.href), 'utf8');
      assert.match(
        html,
        /<script type="importmap">\{"imports":\{"@flecker\/core":"..\/lib\/core\/index.js"/,
      );
      assert.ok(html.includes(`import('./${ex.slug}.js')`), ex.file);
    }
    // The index is a grid with a live tile per example, linking to its page, with the import
    // map its scenes need.
    const index = readFileSync(join(out, 'examples/index.html'), 'utf8');
    assert.match(
      index,
      /<script type="importmap">\{"imports":\{"@flecker\/core":"..\/lib\/core\/index.js"/,
    );
    assert.ok(index.includes('<article class="flex flex-col gap-4">'), 'the index is wide');
    for (const ex of readExamples(join(repo, 'site/examples'))) {
      assert.ok(index.includes(`data-example="${ex.slug}"`), `a tile for ${ex.slug}`);
      assert.ok(index.includes(`href="../${ex.href}"`), `a link to ${ex.href}`);
    }
    assert.ok(files.includes('examples/face-map.png'), 'the portrait map is copied');
    for (const svg of ['dandelion-shade.svg', 'dandelion-lines.svg'])
      assert.ok(files.includes(`examples/${svg}`), `the dandelion's ${svg} is copied`);
    for (const lib of ['lib/core/index.js', 'lib/std/index.js', 'lib/vanilla/index.js'])
      assert.ok(files.includes(lib), lib);
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});

test('the build fails when an example cannot load or a plugin is in no example', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'pp-ex-bad-'));
  try {
    writeFileSync(join(dir, '01-broken.js'), "/**\n * Broken\n */\nthrow new Error('boom');\n");
    await assert.rejects(build({ out: join(dir, 'out'), examplesDir: dir }), (err) => {
      assert.ok(err instanceof SiteError);
      assert.ok(err.problems.some((p) => /01-broken.js: cannot load its scene: boom/.test(p)));
      assert.ok(err.problems.some((p) => /std\/galaxy \(shape\) is in no example/.test(p)));
      return true;
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
