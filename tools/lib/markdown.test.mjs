// Tests for the docs site's Markdown subset (ADR-0036, FR-110). Run: node --test tools/
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { escapeHtml, renderInline, renderMarkdown, slug } from './markdown.mjs';

// Compare markup without the Nowind classes, which page tests check separately.
const md = (src, opt) => renderMarkdown(src, opt).replace(/ class="[^"]*"/g, '');
const inl = (src, opt) => renderInline(src, opt).replace(/ class="[^"]*"/g, '');

test('paragraphs: separated by blank lines, wrapped lines kept together', () => {
  assert.equal(md('One line\nwraps here.\n\nTwo.'), '<p>One line\nwraps here.</p>\n<p>Two.</p>');
  assert.equal(md('\n\n  Indented text.  \n\n'), '<p>Indented text.</p>');
  assert.equal(md(''), '');
});

test('text is escaped', () => {
  assert.equal(inl('a < b && c > "d"'), 'a &lt; b &amp;&amp; c &gt; &quot;d&quot;');
  assert.equal(md('<script>x</script>'), '<p>&lt;script&gt;x&lt;/script&gt;</p>');
  assert.equal(escapeHtml(`<a href="x">&`), '&lt;a href=&quot;x&quot;&gt;&amp;');
});

test('headings get levels, ids and an optional offset', () => {
  assert.equal(md('# Title'), '<h1 id="title">Title</h1>');
  assert.equal(
    md('### Signals and `scroll()` ###'),
    '<h3 id="signals-and-scroll">Signals and <code>scroll()</code></h3>',
  );
  assert.equal(md('# Params', { headingOffset: 2 }), '<h3 id="params">Params</h3>');
  assert.equal(md('#hashtag'), '<p>#hashtag</p>');
  assert.equal(md('Text\n## Next'), '<p>Text</p>\n<h2 id="next">Next</h2>');
});

test('slug: lowercase words joined by hyphens, letters kept', () => {
  assert.equal(slug('Quality tiers & DPR caps'), 'quality-tiers-dpr-caps');
  assert.equal(slug('  Café — déjà vu  '), 'café-déjà-vu');
});

test('inline code: verbatim and escaped, with longer fences for backticks', () => {
  assert.equal(inl('Call `player.poster(t)` now.'), 'Call <code>player.poster(t)</code> now.');
  assert.equal(inl('`a <b> & **c**`'), '<code>a &lt;b&gt; &amp; **c**</code>');
  assert.equal(inl('`` a`b ``'), '<code>a`b</code>');
  assert.equal(inl('an unclosed ` tick'), 'an unclosed ` tick');
});

test('strong and emphasis; underscores inside words are text', () => {
  assert.equal(
    inl('**bold** and *em* and _em_'),
    '<strong>bold</strong> and <em>em</em> and <em>em</em>',
  );
  assert.equal(inl('snake_case_name and 2 * 3 * 4'), 'snake_case_name and 2 * 3 * 4');
  assert.equal(inl('`a_b_c` _x_'), '<code>a_b_c</code> <em>x</em>');
});

test('links: label may hold code; the target can be rewritten and is escaped', () => {
  assert.equal(inl('See [the spec](a.md#x).'), 'See <a href="a.md#x">the spec</a>.');
  assert.equal(inl('[`std/ramp`](ramp.html)'), '<a href="ramp.html"><code>std/ramp</code></a>');
  const link = (h) => (h.endsWith('.md') ? `docs/${h.replace(/\.md$/, '.html')}` : h);
  assert.equal(inl('[ADR](adr.md)', { link }), '<a href="docs/adr.html">ADR</a>');
  assert.equal(inl('[q](/a?b=1&c="2")'), '<a href="/a?b=1&amp;c=&quot;2&quot;">q</a>');
  assert.equal(inl('[not a link] (x)'), '[not a link] (x)');
  assert.equal(
    inl('See [the *spec*](../spec.md).', { link: () => null }),
    'See the <em>spec</em>.',
  );
});

test('fenced code: language kept, content verbatim, unclosed runs to the end', () => {
  assert.equal(
    md('```ts\nconst a = 1 < 2;\n\n**x**\n```\nAfter.'),
    '<pre><code data-lang="ts">const a = 1 &lt; 2;\n\n**x**</code></pre>\n<p>After.</p>',
  );
  assert.equal(md('~~~\n```\n~~~'), '<pre><code>```</code></pre>');
  assert.equal(
    md('````md\n```js\nx\n```\n````'),
    '<pre><code data-lang="md">```js\nx\n```</code></pre>',
  );
  assert.equal(md('```\nopen'), '<pre><code>open</code></pre>');
  assert.equal(md('Text\n```\ncode\n```'), '<p>Text</p>\n<pre><code>code</code></pre>');
});

test('bullet lists: tight items are inline, wrapped lines join the item', () => {
  // Unlike CommonMark, any bullet character continues the list.
  assert.equal(
    md('- one\n- two\n  wraps\n* three'),
    '<ul><li>one</li><li>two\nwraps</li><li>three</li></ul>',
  );
  assert.equal(md('Intro:\n- a\n- b'), '<p>Intro:</p>\n<ul><li>a</li><li>b</li></ul>');
  assert.equal(md('- a\nlazy line'), '<ul><li>a\nlazy line</li></ul>');
});

test('lists: blank lines between items make them loose (paragraphs)', () => {
  assert.equal(md('- a\n\n- b'), '<ul><li><p>a</p></li><li><p>b</p></li></ul>');
  assert.equal(
    md('- a\n\n  more of a\n- b'),
    '<ul><li><p>a</p>\n<p>more of a</p></li><li><p>b</p></li></ul>',
  );
  assert.equal(md('- a\n\nAfter.'), '<ul><li>a</li></ul>\n<p>After.</p>');
});

test('numbered lists keep their start; only 1 interrupts a paragraph', () => {
  assert.equal(md('1. a\n2. b'), '<ol><li>a</li><li>b</li></ol>');
  assert.equal(md('3) c\n4) d'), '<ol start="3"><li>c</li><li>d</li></ol>');
  assert.equal(md('In\n2024. it shipped'), '<p>In\n2024. it shipped</p>');
});

test('nested lists and code inside items', () => {
  assert.equal(
    md('- a\n  - a1\n  - a2\n- b'),
    '<ul><li>a\n<ul><li>a1</li><li>a2</li></ul></li><li>b</li></ul>',
  );
  assert.equal(
    md('1. Run:\n   ```sh\n   pnpm site\n   ```'),
    '<ol><li>Run:\n<pre><code data-lang="sh">pnpm site</code></pre></li></ol>',
  );
});

test('quotes hold blocks', () => {
  assert.equal(
    md('> A *quote*\n> wraps.\n>\n> - item'),
    '<blockquote><p>A <em>quote</em>\nwraps.</p>\n<ul><li>item</li></ul></blockquote>',
  );
});

test('CRLF and tabs are normalised', () => {
  assert.equal(md('- a\r\n\t- b'), '<ul><li>a\n<ul><li>b</li></ul></li></ul>');
});
