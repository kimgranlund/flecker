// Tests for the docs site's plugin catalogue (ADR-0036, FR-111). Run: node --test tools/
// The real-catalogue test reads the built packages: run `pnpm build` first.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { build, GUIDES, SiteError } from '../build-site.mjs';
import {
  collectPlugins,
  formatRange,
  formatValue,
  KINDS,
  paramDocs,
  paramsTable,
  pluginHref,
} from './catalogue.mjs';
import { fixture } from './test-fixture.mjs';

test('values are written as in a scene; ranges from min and max', () => {
  assert.equal(formatValue(0.35), '0.35');
  assert.equal(formatValue(6.283185307179586), '6.2832');
  assert.equal(formatValue([6.283185307179586, 0]), '[6.2832, 0]');
  assert.equal(formatValue('#FFE7C2'), "'#FFE7C2'");
  assert.equal(formatValue(true), 'true');
  assert.equal(formatRange({ min: 0, max: 1 }), '0 – 1');
  assert.equal(formatRange({ min: 0.01 }), '≥ 0.01');
  assert.equal(formatRange({ max: 5 }), '≤ 5');
  assert.equal(formatRange({}), '');
});

test('a params table has a row per param with its type, default, range and unit', () => {
  const html = paramsTable({
    by: { type: 'enum', values: ['radius', 'depth'], default: 'radius' },
    hold: { type: 'float', default: 6, min: 0, unit: 's' },
    size: { type: 'int', default: 128, min: 8, max: 1024, structural: true },
    from: { type: 'color', default: '#FFE7C2' },
  });
  const rows = [...html.matchAll(/<tr><td[^>]*>([^<]*)<\/td>(.*?)<\/tr>/g)];
  assert.deepEqual(
    rows.map((r) => r[1]),
    ['by', 'hold', 'size', 'from'],
  );
  const text = (row) => row[2].replace(/<[^>]*>/g, '|').replace(/\|+/g, '|');
  assert.equal(text(rows[0]), "|'radius' | 'depth'|'radius'|");
  assert.equal(text(rows[1]), '|float|6|≥ 0|s|');
  assert.equal(text(rows[2]), '|int |structural|128|8 – 1024|');
  assert.match(rows[3][2], /style="background:#FFE7C2"/);
  assert.equal(paramsTable({}), '');
});

test('a params table shows each description: from the source, else from the schema', () => {
  const html = paramsTable(
    {
      hold: { type: 'float', default: 6 },
      blend: { type: 'float', default: 1, description: 'From the schema.' },
      none: { type: 'float', default: 0 },
    },
    new Map([['hold', 'Seconds on each `shape`.']]),
  );
  assert.match(html, /<th[^>]*>Description<\/th>/);
  assert.match(html, /<td[^>]*>Seconds on each <code[^>]*>shape<\/code>\.<\/td><\/tr>/);
  assert.match(html, /<td[^>]*>From the schema\.<\/td><\/tr>/);
});

test('paramDocs reads the comment above each param, in place or in shared declarations', () => {
  const source = `
const shared = {
  /** Shared one. */
  a: p.float(1),
};
function withMore(k) {
  return Object.assign({}, k, {
    /**
     * Added by a helper,
     * over two lines.
     */
    b: p.float(2),
  });
}
export const one = defineX({
  name: 'std/one',
  params: {
    /** First. */
    x: /* @__PURE__ */ p.float(0, { min: 0 }),
    y: p.float(1),
    /** Third, with \`code\`. */ z: p.vec2([0, 0]),
  },
});
export const two = defineX({
  name: 'std/two',
  params: /* @__PURE__ */ withMore(shared),
});
export const three = defineX({ name: 'std/three', glsl: '' });
export const four = defineX({ name: 'std/four', params: { /** Four. */ w: p.float(0) } });
`;
  assert.deepEqual(
    [...paramDocs(source, 'std/one')],
    [
      ['x', 'First.'],
      ['z', 'Third, with `code`.'],
    ],
  );
  assert.deepEqual([...paramDocs(source, 'std/two')].sort(), [
    ['a', 'Shared one.'],
    ['b', 'Added by a helper, over two lines.'],
  ]);
  // A plugin with no params must not take the next plugin's.
  assert.deepEqual([...paramDocs(source, 'std/three')], []);
  assert.deepEqual([...paramDocs(source, 'std/four')], [['w', 'Four.']]);
  assert.deepEqual([...paramDocs(source, 'std/missing')], []);
});

test('collectPlugins keeps std/* definitions once, with their doc comments', () => {
  const def = (kind, name) => ({ definition: { kind, name, params: {} } });
  const plugins = collectPlugins(
    [
      {
        entry: '@flecker/x',
        exports: {
          b: def('shape', 'std/b'),
          a: def('look', 'std/a'),
          mine: def('look', 'me/mine'),
          n: 1,
        },
      },
      { entry: '@flecker/x/more', exports: { again: def('shape', 'std/b') } },
    ],
    new Map([['@flecker/x#a', '/** An a. */']]),
  );
  assert.deepEqual(
    plugins.map((p) => [p.name, p.exportName, p.entry, p.doc?.text ?? null]),
    [
      ['std/a', 'a', '@flecker/x', 'An a.'],
      ['std/b', 'b', '@flecker/x', null],
    ],
  );
  assert.equal(pluginHref(plugins[0]), 'plugins/looks.html#a');
});

test('the built catalogue lists every std plugin with exactly its schema params, described', async () => {
  const core = await import('../../packages/core/dist/index.js');
  const std = await import('../../packages/std/dist/index.js');
  const out = mkdtempSync(join(tmpdir(), 'pp-cat-'));
  try {
    await build({ out });
    const pages = Object.fromEntries(
      KINDS.map((k) => [
        k.kind,
        existsSync(join(out, k.href)) ? readFileSync(join(out, k.href), 'utf8') : '',
      ]),
    );
    const defs = [
      ...Object.entries({ ...core, ...std }).filter(([, v]) =>
        v?.definition?.name?.startsWith('std/'),
      ),
      ...['draw', 'screen', 'density'].map((n) => [
        n,
        { definition: core.registry.get(`std/${n}`) },
      ]),
    ];
    assert.ok(defs.length >= 62, `${defs.length} plugins`);
    for (const [name, { definition: d }] of defs) {
      const html = pages[d.kind];
      const at = html.indexOf(`<section id="${name}"`);
      assert.ok(at >= 0, `${d.name} is on the ${d.kind} page`);
      const section = html.slice(at, html.indexOf('</section>', at));
      assert.ok(section.includes(`>${d.name}</a></h2>`), d.name);
      const rows = [...section.matchAll(/<tr><td[^>]*>([^<]*)<\/td>/g)].map((m) => m[1]);
      assert.deepEqual(rows, Object.keys(d.params ?? {}), `${d.name} params`);
      // FR-111: every row has its description, read from the comment in the source.
      for (const m of section.matchAll(/<tr><td[^>]*>([^<]*)<\/td>.*?min-w-60">(.*?)<\/td><\/tr>/g))
        assert.ok(m[2].trim().length > 10, `${d.name} param ${m[1]} has a description`);
    }
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});

test('the build fails when the sources name a std plugin the catalogue does not list', async () => {
  const dir = fixture(
    "/** A plugin. */\nexport const a = 1;\nconst ghost = { name: 'std/ghost', kind: 'shape' };\n",
  );
  mkdirSync(join(dir, 'packages/demo/src/more'));
  writeFileSync(
    join(dir, 'packages/demo/src/more/other.ts'),
    "export default { name: 'std/other' };\n",
  );
  try {
    await assert.rejects(
      build({
        out: join(dir, 'out'),
        packagesDir: join(dir, 'packages'),
        examplesDir: join(dir, 'no-examples'),
        guides: GUIDES.slice(0, 1),
        pagesDir: join(dir, 'pages'),
      }),
      (err) =>
        err instanceof SiteError &&
        err.problems.some((p) => /plugin std\/ghost is not in the catalogue/.test(p)) &&
        err.problems.some((p) => /more\/other.ts: plugin std\/other/.test(p)),
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
