// The docs site's live examples (ADR-0036, FR-112). Each example is a scene module in
// site/examples/, `NN-slug.js`, whose default export is the scene. A leading `/** … */`
// comment gives its title (first line) and description (the rest, Markdown); the page shows
// the rest of the file, which is the code that runs, beside a canvas running it. The build
// loads each scene in Node to list the plugins it uses, for the coverage check and links.
import { readdirSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { escapeHtml, renderInline, renderMarkdown } from './markdown.mjs';

/** Reads the examples in `dir`, in file-name order. */
export function readExamples(dir) {
  return readdirSync(dir)
    .filter((f) => /^\d+-[a-z0-9-]+\.js$/.test(f))
    .sort()
    .map((file) => {
      const source = readFileSync(join(dir, file), 'utf8');
      const header = /^\/\*\*([\s\S]*?)\*\/\n*/.exec(source);
      const lines = (header?.[1] ?? '')
        .split('\n')
        .map((l) => l.replace(/^\s*\* ?/, '').replace(/^\s*\*$/, ''));
      const text = lines.join('\n').trim();
      const [title = '', ...rest] = text.split('\n');
      const slug = file.replace(/^\d+-/, '').replace(/\.js$/, '');
      return {
        file,
        path: join(dir, file),
        slug,
        title: title.trim(),
        about: rest.join('\n').trim(),
        source,
        code: header ? source.slice(header[0].length) : source,
        href: `examples/${slug}.html`,
        js: `examples/${slug}.js`,
      };
    });
}

let hooked = false;
/**
 * Lets Node import the examples as the browser does, with `@flecker/<name>` mapped to the built
 * package in `packagesDir` (`imports`: specifier → file).
 */
export function mapPackages(imports) {
  if (hooked) return;
  hooked = true;
  registerHooks({
    resolve(specifier, context, next) {
      const file = imports[specifier];
      return file
        ? { url: pathToFileURL(file).href, shortCircuit: true }
        : next(specifier, context);
    },
  });
}

/** Every `std/*` plugin name a scene's JSON form names directly. */
export function namesIn(json) {
  const names = new Set();
  const walk = (v) => {
    if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object') {
      if (typeof v.name === 'string' && v.name.startsWith('std/')) names.add(v.name);
      for (const x of Object.values(v)) walk(x);
    }
  };
  walk(json);
  return names;
}

/**
 * The plugins a set of names brings in: the names, plus what their definitions use (helpers
 * they require, attributes they read, default children), plus `std/halton`, which every
 * particle set gets as its `uv` attribute.
 */
export function withDependencies(names, byName) {
  const out = new Set(names);
  if (names.size) out.add('std/halton');
  const queue = [...out];
  while (queue.length) {
    const def = byName.get(queue.pop())?.def;
    if (!def) continue;
    const deps = [
      ...(def.requires ?? []).map((r) => r.definition?.name ?? r.name),
      ...Object.values(def.attributes ?? {}).map((a) => a.name),
      ...Object.values(def.children ?? {}).map((c) => c.default?.name),
    ];
    for (const d of deps)
      if (d && !out.has(d)) {
        out.add(d);
        queue.push(d);
      }
  }
  return out;
}

/**
 * Imports each example's scene and records the plugins it uses: `direct` (named in the
 * scene) and `all` (with their dependencies). Problems for a module that fails to load or
 * has no scene.
 */
export async function loadExamples(examples, { sceneToJSON, byName }) {
  const problems = [];
  for (const ex of examples) {
    try {
      const mod = await import(pathToFileURL(ex.path).href);
      if (!mod.default) throw new Error('it has no default export');
      ex.direct = namesIn(sceneToJSON(mod.default));
      ex.all = withDependencies(ex.direct, byName);
    } catch (err) {
      problems.push(`site/examples/${ex.file}: cannot load its scene: ${err.message ?? err}`);
      ex.direct = new Set();
      ex.all = new Set();
    }
    if (!ex.title)
      problems.push(`site/examples/${ex.file}: no title in its leading /** */ comment`);
  }
  return problems;
}

/**
 * Coverage (FR-112): every plugin must be named directly in some example, except helpers
 * and attributes, which may appear through the plugins that use them.
 */
export function coverageProblems(plugins, examples) {
  const direct = new Set(examples.flatMap((e) => [...e.direct]));
  const all = new Set(examples.flatMap((e) => [...e.all]));
  const problems = [];
  for (const p of plugins) {
    const through = p.kind === 'helper' || p.kind === 'attribute';
    if (!(through ? all : direct).has(p.name))
      problems.push(
        `${p.name} (${p.kind}) is in no example${through ? ', directly or through another plugin' : ''}`,
      );
  }
  return problems;
}

const LABEL = 'text-xs font-mono font-medium uppercase tracking-widest fg-neutral-11';
const TOKEN =
  'inline-flex items-center h-6 px-2.5 rounded-full bg-neutral-2 border border-neutral-6 hover:border-accent-1-7 no-underline fg-neutral-12 text-sm font-mono whitespace-nowrap';
const CODE = 'px-5 py-3 rounded-md bg-neutral-2 overflow-x-auto whitespace-pre text-sm';

const tokens = (names, byName, hrefOf, root) =>
  `<div class="flex flex-wrap gap-2">${[...names]
    .sort()
    .map((n) => {
      const p = byName.get(n);
      return p
        ? `<a href="${root}${hrefOf(p)}" class="${TOKEN}">${escapeHtml(p.exportName)}</a>`
        : `<span class="${TOKEN}">${escapeHtml(n)}</span>`;
    })
    .join(' ')}</div>`;

/**
 * The import map pages use for the copies of the built packages in `lib/`: `entries` maps
 * each specifier, such as `@flecker/std/register`, to its file under `lib/`.
 */
export const importMap = (root, entries) =>
  `<script type="importmap">${JSON.stringify({
    imports: Object.fromEntries(entries.map(([spec, file]) => [spec, `${root}lib/${file}`])),
  })}</script>`;

// Mounts the scene while its canvas is on screen and destroys it when it leaves, so a page
// holds a WebGL context only while it is seen. `data-state` on the stage is idle, loading,
// ready or error, for people (the status line) and tests.
const MOUNT = (js) => `<script type="module">
  import { mount } from '@flecker/vanilla';
  const stage = document.getElementById('stage');
  const status = document.getElementById('status');
  const show = (state, text) => {
    stage.dataset.state = state;
    status.textContent = text;
  };
  let mounted = null;
  let wanted = false;
  let busy = false;
  // One change at a time; then catch up with where the canvas is now.
  const sync = async () => {
    if (busy) return;
    busy = true;
    if (wanted && !mounted) {
      show('loading', 'Starting…');
      let scene;
      try {
        scene = (await import('./${js}')).default;
      } catch (err) {
        show('error', \`Cannot load the scene: \${err.message}\`);
        return; // stays busy: a module that failed to load will not load on a retry
      }
      mounted = mount(stage, scene);
      let failed = false;
      mounted.player.on('error', (err) => {
        failed = true;
        show('error', \`Error at \${err.path}: \${err.message}\`);
      });
      mounted.player.on('ready', () => failed || show('ready', 'Running'));
    } else if (!wanted && mounted) {
      mounted.unmount();
      mounted = null;
      show('idle', 'Paused while off screen');
    }
    busy = false;
    if (wanted !== !!mounted) sync();
  };
  new IntersectionObserver(([entry]) => {
    wanted = entry.isIntersecting;
    sync();
  }, { rootMargin: '100px' }).observe(stage);
</script>`;

/** One example's page body. */
export function examplePage(ex, { byName, hrefOf, root = '../' }) {
  return [
    `<h1 id="${escapeHtml(ex.slug)}" class="text-4xl font-extrabold font-display tracking-tight">${escapeHtml(ex.title)}</h1>`,
    renderMarkdown(ex.about),
    `<div id="stage" data-state="idle" class="relative aspect-video w-full rounded-md overflow-hidden border border-neutral-4 bg-black"></div>`,
    `<p id="status" role="status" class="text-sm font-mono fg-neutral-11">Starts when the canvas is in view</p>`,
    `<span class="${LABEL}">Plugins</span>`,
    tokens(ex.direct, byName, hrefOf, root),
    `<span class="${LABEL}">Code</span>`,
    `<pre class="${CODE}"><code class="font-mono" data-lang="js">${escapeHtml(ex.code.trimEnd())}</code></pre>`,
    `<p class="text-sm fg-neutral-11">Source: <code class="font-mono">site/examples/${escapeHtml(ex.file)}</code></p>`,
    MOUNT(`${ex.slug}.js`),
  ].join('\n');
}

// The examples index's live tiles: each stage runs its scene while it is on screen, at the
// low tier, and stops when it leaves. Destroying a player does not release its WebGL
// context (runtime-lifecycle: a remount on the same canvas reuses it), and WebKit keeps a
// context until its canvas is collected, then warns and drops the oldest past 16. So tiles
// share a pool of canvases: the page holds no more contexts than tiles it has shown at once.
// `data-state` on each stage is idle, loading, ready or error.
const GRID = `<script type="module">
  import { createPlayer } from '@flecker/core';
  const pool = [];
  const canvas = () => {
    const c = pool.pop() ?? document.createElement('canvas');
    c.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block';
    return c;
  };
  const tile = (stage) => {
    const status = document.getElementById(\`status-\${stage.dataset.example}\`);
    const show = (state, text) => {
      stage.dataset.state = state;
      status.textContent = text;
    };
    let player = null;
    let held = null; // this tile's canvas, while it has one
    let wanted = false;
    let busy = false;
    // One change at a time; then catch up with where the tile is now.
    const sync = async () => {
      if (busy) return;
      busy = true;
      if (wanted && !player) {
        show('loading', 'Starting…');
        let scene;
        try {
          scene = (await import(\`./\${stage.dataset.example}.js\`)).default;
        } catch (err) {
          show('error', \`Cannot load the scene: \${err.message}\`);
          return; // stays busy: a module that failed to load will not load on a retry
        }
        held = canvas();
        stage.append(held);
        player = createPlayer(held, scene, { tier: 'low' });
        let failed = false;
        player.on('error', (err) => {
          failed = true;
          show('error', \`Error at \${err.path}: \${err.message}\`);
        });
        player.on('ready', () => failed || show('ready', 'Running'));
      } else if (!wanted && player) {
        player.destroy();
        player = null;
        held.remove();
        pool.push(held);
        held = null;
        show('idle', 'Paused while off screen');
      }
      busy = false;
      if (wanted !== !!player) sync();
    };
    return (on) => {
      wanted = on;
      sync();
    };
  };
  const tiles = new Map();
  const seen = new IntersectionObserver(
    (entries) => {
      for (const e of entries) tiles.get(e.target)?.(e.isIntersecting);
    },
    { rootMargin: '100px' },
  );
  for (const stage of document.querySelectorAll('[data-example]')) {
    tiles.set(stage, tile(stage));
    seen.observe(stage);
  }
</script>`;

/** The first sentence of an example's description, for its tile. */
const firstSentence = (about) => {
  const para = about.split(/\n\s*\n/)[0] ?? '';
  return /^[\s\S]*?[.!?](?=\s|$)/.exec(para)?.[0] ?? para;
};

/**
 * The examples index: a grid of live tiles, one per example, each with its title (a link to
 * its page with the code), its first sentence and its scene running while it is on screen.
 */
export function examplesIndex(examples, { root = '../' } = {}) {
  const tiles = examples.map(
    (ex) => `<li class="flex flex-col gap-2 min-w-0">
<div data-example="${escapeHtml(ex.slug)}" data-state="idle" class="relative aspect-video w-full rounded-md overflow-hidden border border-neutral-4 bg-black"></div>
<h2 class="text-lg font-bold"><a href="${root}${ex.href}">${escapeHtml(ex.title)}</a></h2>
<p class="text-sm fg-neutral-11">${renderInline(firstSentence(ex.about))}</p>
<p id="status-${escapeHtml(ex.slug)}" role="status" class="text-xs font-mono fg-neutral-11">Starts when in view</p>
</li>`,
  );
  return [
    '<h1 id="examples" class="text-4xl font-extrabold font-display tracking-tight">Examples</h1>',
    `<p class="text-lg fg-neutral-11 max-w-text">${examples.length} small scenes, running live below. Each title opens the example beside its code; between them they use every built-in plugin. A scene runs only while its tile is on screen, at the low tier.</p>`,
    `<ul class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-8 list-none p-0 m-0">\n${tiles.join('\n')}\n</ul>`,
    GRID,
  ].join('\n');
}
