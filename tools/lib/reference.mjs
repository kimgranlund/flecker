// The docs site's API reference (ADR-0036, FR-110): one page per package, an entry per public
// export from `publicApi`, each with its signature as written in the source, its doc comment
// rendered, and its examples. TypeScript 7 has no compiler API, so signatures are cut from the
// source text by a small scanner that skips strings and comments and balances brackets.
import { relative } from 'node:path';
import { escapeHtml, renderMarkdown, slug } from './markdown.mjs';

/**
 * Links in doc comments: web links and in-page anchors stay links; a relative link points
 * into the repo from the source file, outside the site, so only its text is kept.
 */
export const docLink = (href) => (/^(https?:|#)/.test(href) ? href : null);

/** Tags the reference renders; any other tag fails the build, so none is silently lost. */
export const TAGS = ['example'];

/**
 * Splits a raw `/** … *\/` comment into its description and tags:
 * `{ text, examples: [markdown], unknown: [tag] }`.
 */
export function parseDoc(raw) {
  const lines = raw
    .replace(/^\/\*\*/, '')
    .replace(/\*\/$/, '')
    .split('\n')
    .map((l) => l.replace(/^\s*\* ?/, '').replace(/^\s*\*$/, ''));
  const parts = [{ tag: null, lines: [] }];
  for (const line of lines) {
    const tag = /^@(\w+)(?:\s+(.*))?$/.exec(line);
    if (tag) parts.push({ tag: tag[1], lines: tag[2] ? [tag[2]] : [] });
    else parts.at(-1).lines.push(line);
  }
  const text = (p) => p.lines.join('\n').trim();
  return {
    text: text(parts[0]),
    examples: parts.filter((p) => p.tag === 'example').map(text),
    unknown: parts.filter((p) => p.tag && !TAGS.includes(p.tag)).map((p) => p.tag),
  };
}

const OPEN = { '(': ')', '[': ']', '{': '}', '<': '>' };

/**
 * Walks `src` from `start`, skipping strings, template literals and comments, and calls
 * `visit(i, ch, depth)` for each code character with the bracket depth before it. `<` and `>`
 * count as brackets only when `angles` is set (types, not bodies); `=>` never closes one.
 * Returns the index where `visit` returned true, or -1.
 */
function scan(src, start, visit, angles = true) {
  const stack = [];
  for (let i = start; i < src.length; i++) {
    const ch = src[i];
    const two = src.slice(i, i + 2);
    if (two === '//') {
      i = src.indexOf('\n', i);
      if (i < 0) return -1;
      continue;
    }
    if (two === '/*') {
      i = src.indexOf('*/', i + 2) + 1;
      if (i <= 0) return -1;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      let j = i + 1;
      while (j < src.length && src[j] !== ch) j += src[j] === '\\' ? 2 : 1;
      i = j;
      continue;
    }
    if (visit(i, ch, stack.length)) return i;
    if (ch in OPEN && (ch !== '<' || angles)) stack.push(OPEN[ch]);
    else if (stack.length && ch === stack.at(-1) && !(ch === '>' && src[i - 1] === '='))
      stack.pop();
  }
  return -1;
}

/** Index just past the bracket that closes the one at `open`. */
function closing(src, open, angles = false) {
  const end = scan(
    src,
    open,
    (i, ch, depth) => i !== open && depth === 1 && ch === OPEN[src[open]],
    angles,
  );
  return end >= 0 ? end + 1 : src.length;
}

const clean = (s) =>
  s
    .trim()
    .replace(/^export\s+/, '')
    .replace(/^declare\s+/, '');

/** A function's header: up to its body or the `;` ending an overload. */
function functionHeader(src) {
  const paren = scan(src, 0, (_, ch, depth) => depth === 0 && ch === '(');
  if (paren < 0) return src.split('\n')[0];
  const afterParams = closing(src, paren, true);
  let typeStart = -1;
  const end = scan(src, afterParams, (i, ch, depth) => {
    if (depth > 0) return false;
    if (ch === ';') return true;
    if (ch === ':' && typeStart < 0) typeStart = i + 1;
    if (ch !== '{') return false;
    // A `{` starts the body unless the return type so far is empty or ends with an operator.
    if (typeStart < 0) return true;
    const sofar = src.slice(typeStart, i).trim();
    return sofar !== '' && !/(=>|[:|&,<(])$/.test(sofar);
  });
  if (end < 0) return src;
  return src.slice(0, src[end] === ';' ? end + 1 : end);
}

/** A constant's header: its type annotation, or a short form of its initializer. */
function constHeader(src) {
  const name = /^(?:export\s+)?(?:declare\s+)?(?:const|let|var)\s+[\w$]+/.exec(src)[0];
  const end = scan(src, name.length, (_, ch, depth) => depth === 0 && (ch === '=' || ch === ';'));
  const annotation = src.slice(name.length, end < 0 ? src.length : end).trim();
  if (annotation.startsWith(':')) return `${name}${annotation}`;
  if (end < 0 || src[end] === ';') return name;
  const stop = scan(src, end + 1, (_, ch, depth) => depth === 0 && ch === ';');
  const init = src
    .slice(end + 1, stop < 0 ? src.length : stop)
    .replace(/^\s*\/\*[\s\S]*?\*\//, '')
    .trim();
  if (!init.includes('\n') && init.length <= 80) return `${name} = ${init}`;
  const call = /^(new\s+)?[\w$.]+(?=\s*(<[^(]*>)?\s*\()/.exec(init);
  if (call) return `${name} = ${call[0]}(…)`;
  return `${name} = ${init.startsWith('{') ? '{ … }' : init.startsWith('[') ? '[ … ]' : '…'}`;
}

/** A class's header and its public members, each with its doc comment. */
function classOutline(src) {
  const open = scan(src, 0, (_, ch, depth) => depth === 0 && ch === '{');
  if (open < 0) return src.split('\n')[0];
  const body = src.slice(open + 1, closing(src, open) - 1);
  const members = [];
  let comment = null;
  let i = 0;
  while (i < body.length) {
    const rest = body.slice(i);
    const ws = /^\s*/.exec(rest)[0].length;
    i += ws;
    if (i >= body.length) break;
    if (body.startsWith('/**', i)) {
      const end = body.indexOf('*/', i) + 2;
      comment = body.slice(i, end);
      i = end;
      continue;
    }
    // One member: up to the `{` of a method body, or a field's `;` (an initializer is cut).
    let cut = -1;
    const end = scan(body, i, (j, ch, depth) => {
      if (depth > 0) return false;
      if (ch === ';') return true;
      if (ch === '=' && body[j + 1] !== '>' && cut < 0) cut = j;
      if (ch === '{' && cut < 0) return true;
      return false;
    });
    const stop = end < 0 ? body.length : end;
    let head = body
      .slice(i, cut >= 0 ? cut : stop)
      .trim()
      .replace(/\s*\n\s*/g, ' ');
    // A field with no type keeps a short initializer, so its type can be read off.
    const init = cut >= 0 ? body.slice(cut + 1, stop).trim() : '';
    if (cut >= 0 && !head.includes(':') && !init.includes('\n') && init.length <= 40)
      head = `${head} = ${init}`;
    i = body[stop] === '{' ? closing(body, stop) : stop + 1;
    const hidden = /^(private|protected|#)|^(static\s+)?(readonly\s+)?#/.test(head) || head === '';
    if (!hidden) members.push(`${comment ? `${reindent(comment)}\n  ` : ''}${head};`);
    comment = null;
  }
  const header = src.slice(0, open).trim();
  return members.length ? `${header} {\n  ${members.join('\n  ')}\n}` : header;
}

const reindent = (comment) => comment.replace(/\n\s*\*/g, '\n   *');

/** The signature of the declaration at `index` in `text`, as written in the source. */
export function signature(text, index, kind) {
  const src = text.slice(index);
  if (kind === 'function') {
    const name = /function\*?\s+([\w$]+)/.exec(src)[1];
    // Overloads: every `function name` header that ends in `;`, else the one with a body.
    const all = [
      ...text.matchAll(
        new RegExp(
          `^(?:export\\s+)?(?:declare\\s+)?(?:async\\s+)?function\\*?\\s+${name}\\b`,
          'gm',
        ),
      ),
    ]
      .map((m) => clean(functionHeader(text.slice(m.index))))
      .filter((h, _, list) => list.length === 1 || h.endsWith(';'));
    return all.join('\n');
  }
  if (kind === 'const' || kind === 'let' || kind === 'var') return clean(constHeader(src));
  if (kind === 'class') return clean(classOutline(src));
  if (kind === 'interface' || kind === 'enum') {
    const open = scan(src, 0, (_, ch, depth) => depth === 0 && ch === '{');
    return clean(src.slice(0, open < 0 ? src.length : closing(src, open)));
  }
  if (kind === 'type') {
    const end = scan(src, 0, (_, ch, depth) => depth === 0 && ch === ';');
    return clean(src.slice(0, end < 0 ? src.length : end + 1));
  }
  return clean(src.split('\n')[0]);
}

const GROUPS = [
  { label: 'Functions', kinds: ['function'] },
  { label: 'Values', kinds: ['const', 'let', 'var', 'enum'] },
  { label: 'Classes', kinds: ['class'] },
  { label: 'Types', kinds: ['interface', 'type'] },
];

const CODE = 'px-5 py-3 rounded-md bg-neutral-2 overflow-x-auto whitespace-pre text-sm';
const TOKEN =
  'inline-flex items-center h-6 px-2.5 rounded-full bg-neutral-2 border border-neutral-6 hover:border-accent-1-7 no-underline fg-neutral-12 text-sm font-mono whitespace-nowrap';

/**
 * Renders one package's reference page body from its `publicApi` entry, with the package's
 * `description`. Returns `{ body, problems }`: a problem for each export with no declaration,
 * no doc comment, or a tag the reference does not render.
 */
export function packagePage(pkg, { description = '', repo, read }) {
  const problems = [];
  const entries = [];
  for (const e of pkg.exports) {
    const where = relative(repo, e.file);
    if (!e.kind) {
      problems.push(`${where}: ${pkg.name} exports ${e.name}, but its declaration was not found`);
      continue;
    }
    if (!e.doc) {
      problems.push(`${where}:${e.line}: ${pkg.name} exports ${e.name} with no doc comment`);
      continue;
    }
    const doc = parseDoc(e.doc);
    for (const tag of doc.unknown)
      problems.push(
        `${where}:${e.line}: ${e.name} has @${tag}, which the reference does not render`,
      );
    entries.push({ ...e, where, doc, sig: signature(read(e.file), e.index, e.kind) });
  }
  const groups = GROUPS.map((g) => ({
    ...g,
    entries: entries
      .filter((e) => g.kinds.includes(e.kind))
      .sort((a, b) => a.name.localeCompare(b.name)),
  })).filter((g) => g.entries.length);

  const out = [
    `<h1 id="${slug(pkg.name)}" class="text-4xl font-extrabold font-display tracking-tight">${escapeHtml(pkg.name)}</h1>`,
  ];
  if (description) out.push(`<p class="text-lg fg-neutral-11">${escapeHtml(description)}</p>`);
  out.push(
    `<pre class="${CODE}"><code class="font-mono" data-lang="ts">import { … } from '${escapeHtml(pkg.name)}';</code></pre>`,
  );
  for (const g of groups) {
    out.push(
      `<nav aria-label="${g.label}" class="flex flex-col gap-2"><span class="text-xs font-mono font-medium uppercase tracking-widest fg-neutral-11">${g.label}</span><div class="flex flex-wrap gap-2">${g.entries
        .map((e) => `<a href="#${escapeHtml(e.name)}" class="${TOKEN}">${escapeHtml(e.name)}</a>`)
        .join(' ')}</div></nav>`,
    );
  }
  for (const g of groups) {
    out.push(
      `<h2 id="${slug(g.label)}" class="text-2xl font-bold font-display tracking-tight pt-8">${g.label}</h2>`,
    );
    for (const e of g.entries) out.push(entry(e, pkg.name));
  }
  return { body: out.join('\n'), problems };
}

function entry(e, pkgName) {
  const parts = [
    `<h3 class="flex items-baseline gap-3 text-lg font-semibold"><a href="#${escapeHtml(e.name)}" class="no-underline font-mono fg-neutral-12">${escapeHtml(e.name)}</a><span class="text-xs font-mono fg-neutral-11">${e.kind}</span></h3>`,
    `<pre class="${CODE}"><code class="font-mono" data-lang="ts">${escapeHtml(e.sig)}</code></pre>`,
  ];
  if (e.doc.text) parts.push(renderMarkdown(e.doc.text, { headingOffset: 3, link: docLink }));
  for (const ex of e.doc.examples) {
    parts.push('<h4 class="text-sm font-semibold fg-neutral-11">Example</h4>');
    parts.push(renderMarkdown(ex, { headingOffset: 4, link: docLink }));
  }
  const from =
    e.entry === pkgName
      ? ''
      : ` · import from <code class="font-mono">${escapeHtml(e.entry)}</code>`;
  parts.push(
    `<p class="text-sm fg-neutral-11">Source: <code class="font-mono">${escapeHtml(e.where)}:${e.line}</code>${from}</p>`,
  );
  return `<section id="${escapeHtml(e.name)}" class="flex flex-col gap-3 pt-6 border-t border-neutral-4">\n${parts.join('\n')}\n</section>`;
}
