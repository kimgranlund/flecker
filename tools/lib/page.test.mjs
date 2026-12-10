// Tests for the docs site's page shell and build (ADR-0036, FR-110). Run: node --test tools/
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { apiHref, brokenLinks, build, GUIDES } from '../build-site.mjs';
import { KINDS } from './catalogue.mjs';
import { renderMarkdown } from './markdown.mjs';
import { page } from './page.mjs';

const nowind = readFileSync(new URL('../../vendor/nowind/nowind.min.css', import.meta.url), 'utf8');

// Classes are written into the page, so a typo is silently unstyled: check each one is a
// selector in the vendored Nowind stylesheet.
function missingClasses(html) {
  const classes = new Set(
    [...html.matchAll(/class="([^"]*)"/g)].flatMap((m) => m[1].split(/\s+/).filter(Boolean)),
  );
  return [...classes].filter((c) => {
    const selector = `.${c.replace(/[^\w-]/g, (ch) => `\\${ch}`)}`;
    const quoted = selector.replace(/[\\.]/g, (ch) => `\\${ch}`);
    return !new RegExp(`${quoted}(?![\\w\\\\-])`).test(nowind);
  });
}

const sample = `# Title\n\n## Section\n\n### Sub\n\n#### Deep\n\nText with \`code\`, **strong**, *em* and [a link](x.html).\n\n- a\n- b\n\n1. one\n\n> quote\n\n\`\`\`ts\nx\n\`\`\``;

test('the shell and every Markdown construct use only Nowind classes', () => {
  const html = page({
    title: 'T',
    body: renderMarkdown(sample),
    nav: [{ label: 'S', pages: [{ href: 'a.html', label: 'A' }] }],
    current: 'a.html',
  });
  assert.deepEqual(missingClasses(html), []);
  assert.deepEqual(missingClasses('<p class="no-such-class md:col-span-3">'), ['no-such-class']);
});

test('the shell: title, escaping, current page, root and head', () => {
  const html = page({
    title: 'Params & <tiers>',
    body: '<p>Body</p>',
    nav: [
      {
        label: 'API',
        pages: [
          { href: 'api/core.html', label: 'core' },
          { href: 'api/std.html', label: 'std' },
        ],
      },
    ],
    current: 'api/std.html',
    root: '../',
    head: '<script type="importmap">{}</script>',
  });
  assert.match(html, /<title>Params &amp; &lt;tiers&gt; · Flecker<\/title>/);
  assert.match(html, /href="..\/api\/std.html" aria-current="page"/);
  assert.match(html, /href="..\/api\/core.html" aria-current="false"/);
  assert.match(
    html,
    /<link rel="stylesheet" href="..\/nowind.min.css" \/>\n {4}<script type="importmap">/,
  );
  assert.match(html, /<main id="content"[^>]*>[\s\S]*<p>Body<\/p>[\s\S]*<\/main>/);
  assert.match(page({ title: 'Flecker', body: '' }), /<title>Flecker<\/title>/);
});

test('the build writes every guide, package and plugin page, rendered, with the stylesheet', async () => {
  const out = mkdtempSync(join(tmpdir(), 'pp-site-'));
  try {
    const files = await build({ out });
    assert.ok(files.includes('nowind.min.css') && existsSync(join(out, 'nowind.min.css')));
    const pages = [
      ...GUIDES.map((g) => g.href),
      apiHref('@flecker/core'),
      apiHref('@flecker/std'),
      'plugins/index.html',
      ...KINDS.map((k) => k.href),
      'examples/index.html',
      'examples/galaxy.html',
    ];
    for (const href of pages) {
      assert.ok(files.includes(href), href);
      const html = readFileSync(join(out, href), 'utf8');
      const root = '../'.repeat(href.split('/').length - 1);
      assert.match(html, /<h1 id="[^"]+"/, href);
      assert.ok(html.includes(`href="${root}${href}" aria-current="page"`), href);
      assert.ok(html.includes(`href="${root}nowind.min.css"`), href);
      assert.deepEqual(missingClasses(html), [], href);
    }
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});

test('links between pages must reach a page and, with a hash, an anchor on it', () => {
  const files = new Map([
    [
      'index.html',
      '<a href="api/core.html#tier">ok</a> <a href="api/core.html#nope">x</a> <a href="https://e.org/">web</a>',
    ],
    [
      'api/core.html',
      '<h3 id="tier"></h3><a href="../index.html">ok</a><a href="../missing.html">x</a><a href="#tier">ok</a>',
    ],
  ]);
  assert.deepEqual(brokenLinks(files), [
    'index.html: link to api/core.html#nope, which has no #nope',
    'api/core.html: link to ../missing.html, which is not a page of the site',
  ]);
});
