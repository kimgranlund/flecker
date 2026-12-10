// The Markdown subset the docs site renders (ADR-0036, FR-110): what doc comments and guide
// pages use, and nothing else. Blocks: paragraphs, headings (#–######), fenced code
// (``` or ~~~, with a language), bullet and numbered lists (nested by indenting), and
// quotes (>). Inline: `code`, **strong**, *emphasis* or _emphasis_, and [links](href).
// Anything else is plain text, escaped. Output carries Nowind classes (ADR-0025); the page
// shell puts it in a column at a readable measure.

const FENCE = /^ {0,3}(`{3,}|~{3,})\s*([\w+-]*)/;
const HEADING = /^ {0,3}(#{1,6})\s+(.*?)\s*#*\s*$/;
const ITEM = /^( *)([-*+]|\d{1,9}[.)])\s+(.*)$/;
const QUOTE = /^ {0,3}> ?(.*)$/;

const HEADING_CLASS = {
  1: 'text-4xl font-extrabold font-display tracking-tight text-balance',
  2: 'text-xl font-bold font-display tracking-tight text-balance pt-4',
  3: 'text-lg font-semibold pt-2',
};

/** Escapes text for HTML content and attribute values. */
export function escapeHtml(text) {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function unescapeHtml(text) {
  return text
    .replaceAll('&quot;', '"')
    .replaceAll('&gt;', '>')
    .replaceAll('&lt;', '<')
    .replaceAll('&amp;', '&');
}

/** Turns heading text into an anchor id: lowercase words joined by hyphens. */
export function slug(text) {
  return text
    .toLowerCase()
    .replace(/<[^>]*>|`/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Renders Markdown source to HTML.
 * `options.link(href)` may rewrite each link target (relative doc links, for example), or
 * return null to keep only the link's text;
 * `options.headingOffset` moves every heading down that many levels, so a doc comment's
 * `#` can sit under the page's own headings.
 */
export function renderMarkdown(source, options = {}) {
  const lines = source.replace(/\r\n?/g, '\n').replace(/\t/g, '    ').split('\n');
  return blocks(
    lines,
    { link: options.link ?? ((h) => h), offset: options.headingOffset ?? 0 },
    false,
  );
}

/** Renders inline Markdown (one line or paragraph) to HTML. */
export function renderInline(text, options = {}) {
  return inline(text, { link: options.link ?? ((h) => h) });
}

function blocks(lines, opt, tight) {
  const out = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (line.trim() === '') {
      i++;
      continue;
    }
    const fence = FENCE.exec(line);
    if (fence) {
      const [, mark, lang] = fence;
      const body = [];
      i++;
      while (
        i < lines.length &&
        !new RegExp(`^ {0,3}${mark[0]}{${mark.length},}\\s*$`).test(lines[i])
      ) {
        body.push(lines[i]);
        i++;
      }
      i++; // the closing fence; an unclosed fence runs to the end
      const attr = lang ? ` data-lang="${escapeHtml(lang)}"` : '';
      out.push(
        `<pre class="px-5 py-3 rounded-md bg-neutral-2 overflow-x-auto whitespace-pre text-sm"><code class="font-mono"${attr}>${escapeHtml(body.join('\n'))}</code></pre>`,
      );
      continue;
    }
    const heading = HEADING.exec(line);
    if (heading) {
      const level = Math.min(6, heading[1].length + opt.offset);
      const html = inline(heading[2], opt);
      const cls = HEADING_CLASS[level] ?? 'text-base font-semibold pt-2';
      out.push(`<h${level} id="${slug(heading[2])}" class="${cls}">${html}</h${level}>`);
      i++;
      continue;
    }
    if (QUOTE.test(line)) {
      const body = [];
      while (i < lines.length && lines[i].trim() !== '') {
        const q = QUOTE.exec(lines[i]);
        body.push(q ? q[1] : lines[i]);
        i++;
      }
      out.push(
        `<blockquote class="flex flex-col gap-2 ps-4 border-s-4 border-neutral-5 fg-neutral-11">${blocks(body, opt, false)}</blockquote>`,
      );
      continue;
    }
    const item = ITEM.exec(line);
    if (item && item[1].length < 4) {
      i = list(lines, i, opt, out);
      continue;
    }
    const para = [line.trim()];
    i++;
    while (i < lines.length && lines[i].trim() !== '' && !interrupts(lines[i])) {
      para.push(lines[i].trim());
      i++;
    }
    const html = inline(para.join('\n'), opt);
    out.push(tight ? html : `<p>${html}</p>`);
  }
  return out.join('\n');
}

// A line that ends a paragraph without a blank line: a fence, heading, quote, a bullet, or
// a numbered item starting at 1 (so a wrapped "2024. was a year" line is not a list).
function interrupts(line) {
  if (FENCE.test(line) || HEADING.test(line) || QUOTE.test(line)) return true;
  const item = ITEM.exec(line);
  return !!item && item[1].length < 4 && (/^[-*+]$/.test(item[2]) || /^1[.)]$/.test(item[2]));
}

function list(lines, start, opt, out) {
  const first = ITEM.exec(lines[start]);
  const indent = first[1].length;
  const ordered = /\d/.test(first[2]);
  const items = [];
  let i = start;
  let loose = false;
  while (i < lines.length) {
    const m = ITEM.exec(lines[i]);
    if (!m || m[1].length !== indent || /\d/.test(m[2]) !== ordered) break;
    const width = m[1].length + m[2].length + 1;
    const body = [m[3]];
    i++;
    while (i < lines.length) {
      const next = lines[i];
      if (next.trim() === '') {
        // a blank line continues the item only if indented content follows
        const after = lines.slice(i + 1).find((l) => l.trim() !== '');
        if (after !== undefined && after.search(/\S/) >= width) {
          body.push('');
          loose = true;
          i++;
          continue;
        }
        if (after !== undefined && ITEM.exec(after)?.[1].length === indent) loose = true;
        break;
      }
      const sub = ITEM.exec(next);
      if (sub && sub[1].length <= indent) break;
      if (next.search(/\S/) < width && interrupts(next) && !sub) break;
      body.push(next.search(/\S/) >= width ? next.slice(width) : next.trim());
      i++;
    }
    items.push(body);
    while (i < lines.length && lines[i].trim() === '') {
      const after = lines.slice(i).find((l) => l.trim() !== '');
      if (after && ITEM.exec(after)?.[1].length === indent) i++;
      else break;
    }
  }
  const tag = ordered ? 'ol' : 'ul';
  const n = Number.parseInt(first[2], 10);
  const startAttr = ordered && n !== 1 ? ` start="${n}"` : '';
  const cls = `flex flex-col gap-1 ps-6 ${ordered ? 'list-decimal' : 'list-disc'}`;
  const lis = items.map((body) => `<li>${blocks(body, opt, !loose)}</li>`);
  out.push(`<${tag}${startAttr} class="${cls}">${lis.join('')}</${tag}>`);
  return i;
}

function inline(text, opt) {
  const codes = [];
  // Code spans first, so nothing inside them is read as Markdown.
  let s = text.replace(/(`+)([^`]|[^`][\s\S]*?[^`])\1(?!`)/g, (_, _ticks, code) => {
    codes.push(`<code class="font-mono">${escapeHtml(code.trim() || code)}</code>`);
    return `\u0000${codes.length - 1}\u0000`;
  });
  s = escapeHtml(s);
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, href) => {
    const target = opt.link(unescapeHtml(href));
    return target == null ? label : `<a href="${escapeHtml(target)}">${label}</a>`;
  });
  s = s.replace(/\*\*(?=\S)([\s\S]*?\S)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/(^|[^\w*])\*(?=[^\s*])([^*]*?[^\s*])\*(?![\w*])/g, '$1<em>$2</em>');
  s = s.replace(/(^|[^\w])_(?=[^\s_])([^_]*?[^\s_])_(?!\w)/g, '$1<em>$2</em>');
  // biome-ignore lint/suspicious/noControlCharactersInRegex: the placeholder is a NUL pair
  return s.replace(/\u0000(\d+)\u0000/g, (_, n) => codes[Number(n)]);
}
