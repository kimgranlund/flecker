// The docs site's guide pages (ADR-0036, FR-113): Markdown in site/pages/ whose code comes
// from files the tests run, never typed into the page. Two directives, each on a line of
// its own:
//
//   <<< site/guides/params.js#preset   the lines between `#region preset` and `#endregion`
//                                      in that file, as a code block (no `#…`: the whole
//                                      file, minus a leading /** */ header)
//   ::: run site/guides/params.js      a stage that runs the module live on the page
//
// Included files must be under one of CODE_ROOTS, each of which a test runs: site/guides/
// and site/examples/ by e2e/m9-site.spec.ts, examples/next/app/guide/ by e2e/next.spec.ts.
// A code block typed straight into a page is a build error, so guide code cannot drift.
import { existsSync, readFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { escapeHtml } from './markdown.mjs';

/** Folders guide code may come from, each run by a test. */
export const CODE_ROOTS = ['site/guides/', 'site/examples/', 'examples/next/app/guide/'];

/** Languages a page may not type inline: code in them must be included from a tested file. */
const CODE_LANGS = new Set(['js', 'mjs', 'ts', 'tsx', 'jsx', 'html', 'json', 'glsl']);

const LANG = {
  '.js': 'js',
  '.mjs': 'js',
  '.ts': 'ts',
  '.tsx': 'tsx',
  '.html': 'html',
  '.json': 'json',
};

const MARKER = /#(end)?region\b\s*([\w-]*)/;

/**
 * The lines of `source` in region `name` (all of it when `name` is empty, minus a leading
 * `/** … *\/` header), without region markers and dedented; `null` if there is no region.
 */
export function region(source, name) {
  let lines;
  if (!name) {
    lines = source.replace(/^\/\*\*[\s\S]*?\*\/\n*/, '').split('\n');
  } else {
    const all = source.split('\n');
    const start = all.findIndex((l) => {
      const m = MARKER.exec(l);
      return m && !m[1] && m[2] === name;
    });
    if (start < 0) return null;
    // Regions may nest: the end is the #endregion that balances this #region.
    let depth = 0;
    const end = all.findIndex((l, i) => {
      const m = i > start && MARKER.exec(l);
      if (!m) return false;
      depth += m[1] ? -1 : 1;
      return depth < 0;
    });
    if (end < 0) return null;
    lines = all.slice(start + 1, end);
  }
  lines = lines.filter((l) => !MARKER.test(l));
  while (lines.length && !lines[0].trim()) lines.shift();
  while (lines.length && !lines.at(-1).trim()) lines.pop();
  const indent = Math.min(...lines.filter((l) => l.trim()).map((l) => /^ */.exec(l)[0].length));
  return lines.map((l) => l.slice(Number.isFinite(indent) ? indent : 0)).join('\n');
}

/**
 * Expands a page's directives. Returns the Markdown with each include as a fenced block and
 * each run as a placeholder paragraph, the files to run (in order), and problems.
 */
export function expandGuide(source, { repo, page }) {
  const problems = [];
  const runs = [];
  const out = [];
  let fence = null;
  for (const line of source.split('\n')) {
    const open = /^(```+)\s*(\S*)/.exec(line);
    if (fence) {
      if (open && open[1].length >= fence.length && !open[2]) fence = null;
      out.push(line);
      continue;
    }
    if (open) {
      fence = open[1];
      if (CODE_LANGS.has(open[2]))
        problems.push(
          `${page}: a \`\`\`${open[2]} block is typed into the page: include it from a tested file with <<<`,
        );
      out.push(line);
      continue;
    }
    const include = /^<<<\s+(\S+?)(?:#([\w-]+))?\s*$/.exec(line);
    const run = /^:::\s*run\s+(\S+)\s*$/.exec(line);
    const file = include?.[1] ?? run?.[1];
    if (!file) {
      out.push(line);
      continue;
    }
    if (!CODE_ROOTS.some((r) => file.startsWith(r))) {
      problems.push(`${page}: ${file} is not under ${CODE_ROOTS.join(', ')}, which tests run`);
      continue;
    }
    if (!existsSync(join(repo, file))) {
      problems.push(`${page}: ${file} does not exist`);
      continue;
    }
    if (run) {
      if (!file.startsWith('site/guides/') || !/\.(js|html)$/.test(file)) {
        problems.push(`${page}: ::: run takes a .js or .html file in site/guides/, not ${file}`);
        continue;
      }
      out.push('', `@@RUN${runs.length}@@`, '');
      runs.push(file);
      continue;
    }
    const code = region(readFileSync(join(repo, file), 'utf8'), include[2] ?? '');
    if (code === null) {
      problems.push(`${page}: ${file} has no region ${include[2]}`);
      continue;
    }
    const ticks = '`'.repeat(Math.max(3, ...[...code.matchAll(/`+/g)].map((m) => m[0].length + 1)));
    out.push(`${ticks}${LANG[extname(file)] ?? ''}`, code, ticks);
  }
  return { markdown: out.join('\n'), runs, problems };
}

/** Where a guide file is copied in the site: site/guides/x.js → guides/code/x.js. */
export const codeHref = (file) => `guides/code/${file.slice('site/guides/'.length)}`;

const STAGE =
  'relative aspect-video w-full rounded-md overflow-hidden border border-neutral-4 bg-black';

/**
 * Replaces each run placeholder in rendered HTML with its stage. `root` leads from the page
 * to the site root.
 */
export function insertRuns(html, runs, root) {
  return html.replace(/<p>@@RUN(\d+)@@<\/p>/g, (_, i) => {
    const file = runs[Number(i)];
    const src = `${root}${codeHref(file)}`;
    const name = escapeHtml(file);
    if (file.endsWith('.html'))
      return `<figure class="flex flex-col gap-2 m-0"><iframe src="${src}" title="${name}, running" loading="lazy" class="${STAGE} block"></iframe><figcaption class="text-sm fg-neutral-11">Runs <code>${name}</code>.</figcaption></figure>`;
    return `<figure class="flex flex-col gap-2 m-0"><div class="${STAGE}" data-run="${src}" data-state="idle"></div><figcaption class="text-sm fg-neutral-11"><span role="status" class="font-medium fg-neutral-12" data-run-status>Starts when it is in view</span> · runs <code>${name}</code></figcaption></figure>`;
  });
}

// Runs each [data-run] module while its stage is on screen: the module's default export
// takes the stage and resolves to a cleanup function, called when the stage leaves.
// `data-state` on the stage is idle, loading, ready or error, for people and tests.
export const RUN_SCRIPT = `<script type="module">
  for (const stage of document.querySelectorAll('[data-run]')) {
    const status = stage.parentElement.querySelector('[data-run-status]');
    const show = (state, text) => {
      stage.dataset.state = state;
      status.textContent = text;
    };
    let cleanup = null;
    let wanted = false;
    let busy = false;
    const sync = async () => {
      if (busy) return;
      busy = true;
      try {
        if (wanted && !cleanup) {
          show('loading', 'Starting…');
          const run = (await import(stage.dataset.run)).default;
          cleanup = (await run(stage)) ?? (() => {});
          show('ready', 'Running');
        } else if (!wanted && cleanup) {
          cleanup();
          cleanup = null;
          show('idle', 'Paused while out of view');
        }
      } catch (err) {
        show('error', \`Error: \${err.message}\`);
        return; // stays busy: one failure is enough to report
      }
      busy = false;
      if (wanted !== !!cleanup) sync();
    };
    new IntersectionObserver(
      (entries) => {
        wanted = entries.at(-1).isIntersecting;
        sync();
      },
      { rootMargin: '100px' },
    ).observe(stage);
  }
</script>`;
