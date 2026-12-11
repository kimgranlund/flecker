// Builds the docs site (ADR-0036, FR-110 – FR-113) into site/dist/, which is not committed.
// Usage: node tools/build-site.mjs [outDir]   then   node tools/serve.mjs  and open
// http://127.0.0.1:4173/site/dist/
// Guide pages are Markdown in site/pages/, rendered with the subset in tools/lib/markdown.mjs.
// The API reference has a page per package, from the doc comments (tools/lib/reference.mjs).
// The plugin catalogue lists every std/* plugin by kind with params tables read from the
// built packages' schemas (tools/lib/catalogue.mjs), so run `pnpm build` first. Live
// examples are scenes in site/examples/ (tools/lib/examples.mjs); their pages import copies
// of the built packages from lib/, so the site needs nothing outside its folder. An example
// may import a gallery scene (`../../scenes/<name>.ts`): the build writes it beside the
// examples as `scenes/<name>.js`, types stripped as tools/serve.mjs does, points the
// example's import there, and copies the files the scene loads (SCENE_FILES).
// Every page is wrapped in the shell in tools/lib/page.mjs. The site holds a copy of the
// Nowind stylesheet, so it needs nothing outside its folder. The build fails, writing
// nothing, when an export has no reference entry or a std/* plugin is not in the catalogue.
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { publicApi, read } from './lib/api.mjs';
import { cataloguePages, collectPlugins, KINDS, paramDocs, pluginHref } from './lib/catalogue.mjs';
import {
  coverageProblems,
  examplePage,
  examplesIndex,
  importMap,
  loadExamples,
  mapPackages,
  readExamples,
} from './lib/examples.mjs';
import { codeHref, expandGuide, insertRuns, RUN_SCRIPT } from './lib/guides.mjs';
import { renderMarkdown } from './lib/markdown.mjs';
import { page } from './lib/page.mjs';
import { packagePage, parseDoc } from './lib/reference.mjs';

const repo = fileURLToPath(new URL('..', import.meta.url));

/** Guide pages, each from a Markdown file in site/pages/ (tools/lib/guides.mjs). */
export const GUIDES = [
  { src: 'index.md', href: 'index.html', label: 'Overview' },
  {
    src: 'guides/getting-started.md',
    href: 'guides/getting-started.html',
    label: 'Getting started',
  },
  { src: 'guides/scenes.md', href: 'guides/scenes.html', label: 'Scenes and JSON' },
  { src: 'guides/params.md', href: 'guides/params.html', label: 'Params, presets and keyframes' },
  { src: 'guides/plugins.md', href: 'guides/plugins.html', label: 'Writing a plugin' },
  { src: 'guides/devtools.md', href: 'guides/devtools.html', label: 'Devtools and posters' },
];

/** Packages in the order the nav lists them; any others follow by name. */
const PACKAGE_ORDER = [
  '@flecker/core',
  '@flecker/std',
  '@flecker/vanilla',
  '@flecker/element',
  '@flecker/react',
  '@flecker/devtools',
];

/** Packages whose built entry points are imported to read plugin definitions. */
const PLUGIN_PACKAGES = ['@flecker/core', '@flecker/std'];

/** Packages the example and guide pages import, copied into the site's lib/ folder. */
const LIB_PACKAGES = [
  '@flecker/core',
  '@flecker/std',
  '@flecker/vanilla',
  '@flecker/element',
  '@flecker/devtools',
];

/** Files a gallery scene loads at run time, copied beside the examples that import it. */
const SCENE_FILES = {
  portrait: ['examples/m7/face-map.png'],
  dandelion: ['examples/m7/dandelion-shade.svg', 'examples/m7/dandelion-lines.svg'],
  seashell: ['examples/m7/seashell.glb'],
};

/** A gallery scene imported by an example: `../../scenes/<name>.ts`. */
const SCENE_IMPORT = /(['"])(?:\.\.\/)+scenes\/([a-z0-9-]+)\.ts\1/g;

/** Thrown when the site cannot be built; `problems` lists each reason. */
export class SiteError extends Error {
  constructor(problems) {
    super(`docs site: ${problems.length} problem(s)\n  ${problems.join('\n  ')}`);
    this.problems = problems;
  }
}

/** Where a package's reference page goes: `@flecker/core` → `api/core.html`. */
export const apiHref = (name) => `api/${name.replace(/^@[^/]+\//, '')}.html`;

/**
 * Builds the site into `out` and returns the files written, relative to `out`.
 * Throws a `SiteError`, writing nothing, if a page cannot be built.
 */
export async function build({
  out = join(repo, 'site/dist'),
  packagesDir = join(repo, 'packages'),
  pagesDir = join(repo, 'site/pages'),
  examplesDir = join(repo, 'site/examples'),
  guidesDir = join(repo, 'site/guides'),
  guides = GUIDES,
} = {}) {
  const problems = [];
  const files = new Map();

  const rank = (name) => {
    const i = PACKAGE_ORDER.indexOf(name);
    return i < 0 ? PACKAGE_ORDER.length : i;
  };
  const packages = publicApi(packagesDir).sort(
    (a, b) => rank(a.name) - rank(b.name) || a.name.localeCompare(b.name),
  );

  const { plugins, modules } = await loadPlugins(packages);
  const byName = new Map(plugins.map((p) => [p.name, p]));

  const examples = existsSync(examplesDir) ? readExamples(examplesDir) : [];
  // Each entry point of the packages pages import: [specifier, file under lib/, source file].
  const libs = [];
  for (const name of LIB_PACKAGES) {
    const pkg = packages.find((p) => p.name === name);
    if (!pkg) continue;
    const json = JSON.parse(readFileSync(join(pkg.dir, 'package.json'), 'utf8'));
    for (const [sub, target] of Object.entries(json.exports ?? {})) {
      const js = typeof target === 'string' ? target : (target.import ?? target.default);
      if (!js?.endsWith('.js')) continue;
      const spec = sub === '.' ? name : `${name}${sub.slice(1)}`;
      libs.push([
        spec,
        `${name.replace(/^@[^/]+\//, '')}/${js.replace(/^\.\/dist\//, '')}`,
        join(pkg.dir, js),
      ]);
    }
  }
  const map = (root) => importMap(root, libs);
  if (examples.length) {
    mapPackages(Object.fromEntries(libs.map(([spec, , file]) => [spec, file])));
    const core = modules.find((m) => m.entry === '@flecker/core')?.exports;
    if (!core) throw new SiteError(['site/examples needs @flecker/core among the packages']);
    problems.push(...(await loadExamples(examples, { sceneToJSON: core.sceneToJSON, byName })));
    problems.push(...coverageProblems(plugins, examples));
  }
  // FR-111: each param's description is the doc comment above it in the source.
  const sources = sourceNames(packages);
  for (const p of plugins) {
    const file = sources.get(p.name);
    p.paramDocs = file ? paramDocs(read(file), p.name) : new Map();
    for (const [key, schema] of Object.entries(p.def.params ?? {}))
      if (!p.paramDocs.get(key) && !schema.description)
        problems.push(
          `${file ? relative(repo, file) : p.entry}: param ${key} of ${p.name} has no /** */ description`,
        );
  }
  const examplesOf = (name) => examples.filter((e) => e.all.has(name));
  const catalogue = cataloguePages(plugins, { examplesOf });
  problems.push(...missingPlugins(packages, plugins));
  for (const p of plugins)
    if (!p.doc) problems.push(`${p.entry} exports ${p.exportName} (${p.name}) with no doc comment`);

  const nav = [
    { label: 'Start', pages: guides.map(({ href, label }) => ({ href, label })) },
    {
      label: 'Plugins',
      pages: catalogue.map((c) => ({
        href: c.href,
        label: c.href === 'plugins/index.html' ? 'All plugins' : c.title,
      })),
    },
    ...(examples.length
      ? [
          {
            label: 'Examples',
            pages: [
              { href: 'examples/index.html', label: 'All examples' },
              ...examples.map((e) => ({ href: e.href, label: e.title })),
            ],
          },
        ]
      : []),
    { label: 'API', pages: packages.map((p) => ({ href: apiHref(p.name), label: p.name })) },
  ];
  const rootOf = (href) => '../'.repeat(href.split('/').length - 1);
  const add = (href, title, body, head = '', wide = false) =>
    files.set(href, page({ title, body, nav, current: href, root: rootOf(href), head, wide }));

  const guideCode = [];
  for (const g of guides) {
    const file = join(pagesDir, g.src);
    if (!existsSync(file)) {
      problems.push(`site/pages/${g.src} does not exist`);
      continue;
    }
    const source = readFileSync(file, 'utf8');
    const expanded = expandGuide(source, { repo, page: `site/pages/${g.src}` });
    problems.push(...expanded.problems);
    const root = rootOf(g.href);
    let body = insertRuns(renderMarkdown(expanded.markdown), expanded.runs, root);
    if (expanded.runs.some((r) => r.endsWith('.js'))) body += RUN_SCRIPT;
    guideCode.push(...expanded.runs);
    add(
      g.href,
      /^# (.+)$/m.exec(source)?.[1] ?? g.label,
      body,
      expanded.runs.length ? map(root) : '',
    );
  }
  for (const pkg of packages) {
    const { description } = JSON.parse(readFileSync(join(pkg.dir, 'package.json'), 'utf8'));
    const { body, problems: found } = packagePage(pkg, { description, repo, read });
    problems.push(...found);
    add(apiHref(pkg.name), pkg.name, body);
  }
  for (const c of catalogue) add(c.href, c.title, c.body);
  if (examples.length) {
    const ctx = { byName, hrefOf: pluginHref, root: '../' };
    add('examples/index.html', 'Examples', examplesIndex(examples, ctx), map('../'), true);
    for (const ex of examples) add(ex.href, ex.title, examplePage(ex, ctx), map('../'));
  }
  problems.push(...brokenLinks(files));
  if (problems.length) throw new SiteError(problems);

  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  for (const [file, text] of files) {
    mkdirSync(dirname(join(out, file)), { recursive: true });
    writeFileSync(join(out, file), text);
  }
  const copies = [[join(repo, 'vendor/nowind/nowind.min.css'), 'nowind.min.css']];
  const emitted = [];
  if (examples.length || guideCode.length) {
    // Every .js file of each package's dist: entry points import shared chunks.
    for (const dir of new Set(libs.map(([, , file]) => dirname(file))))
      for (const f of readdirSync(dir).filter((f) => f.endsWith('.js')))
        copies.push([join(dir, f), `lib/${basename(dirname(dir))}/${f}`]);
    for (const ex of examples) {
      const scenes = [...ex.source.matchAll(SCENE_IMPORT)].map((m) => m[2]);
      if (!scenes.length) {
        copies.push([ex.path, ex.js]);
        continue;
      }
      writeFileSync(
        join(out, ex.js),
        ex.source.replace(SCENE_IMPORT, (_, q, name) => `${q}./scenes/${name}.js${q}`),
      );
      emitted.push(ex.js);
      for (const name of scenes) {
        const ts = readFileSync(join(repo, `scenes/${name}.ts`), 'utf8');
        mkdirSync(join(out, 'examples/scenes'), { recursive: true });
        writeFileSync(join(out, `examples/scenes/${name}.js`), stripTypeScriptTypes(ts));
        emitted.push(`examples/scenes/${name}.js`);
        for (const file of SCENE_FILES[name] ?? [])
          copies.push([join(repo, file), `examples/${basename(file)}`]);
      }
    }
  }
  // The guides' code, all of it: modules import helpers and fetch data beside them.
  if (existsSync(guidesDir))
    for (const f of readdirSync(guidesDir))
      copies.push([join(guidesDir, f), codeHref(`site/guides/${f}`)]);
  for (const [from, to] of copies) {
    mkdirSync(dirname(join(out, to)), { recursive: true });
    copyFileSync(from, join(out, to));
  }
  return [...files.keys(), ...emitted, ...copies.map(([, to]) => to)];
}

/**
 * Problems for each link between the site's pages whose page or anchor does not exist
 * (`files` maps each page's href to its HTML). Web links and the stylesheet are not checked.
 */
export function brokenLinks(files) {
  const ids = new Map();
  for (const [href, html] of files)
    ids.set(href, new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1])));
  const problems = [];
  for (const [href, html] of files) {
    for (const m of html.matchAll(/<a\s[^>]*?href="([^"]*)"/g)) {
      const link = m[1].replaceAll('&amp;', '&');
      if (/^[a-z]+:/i.test(link)) continue;
      const url = new URL(link, `https://site/${href}`);
      const target = decodeURIComponent(url.pathname.slice(1));
      const anchor = decodeURIComponent(url.hash.slice(1));
      if (!ids.has(target))
        problems.push(`${href}: link to ${link}, which is not a page of the site`);
      else if (anchor && !ids.get(target).has(anchor))
        problems.push(`${href}: link to ${link}, which has no #${anchor}`);
    }
  }
  return [...new Set(problems)];
}

/** Imports each plugin package's built entry points and collects its std/* plugins. */
async function loadPlugins(packages) {
  const docs = new Map();
  for (const pkg of packages) for (const e of pkg.exports) docs.set(`${e.entry}#${e.name}`, e.doc);
  const modules = [];
  for (const pkg of packages) {
    if (!PLUGIN_PACKAGES.includes(pkg.name)) continue;
    const json = JSON.parse(readFileSync(join(pkg.dir, 'package.json'), 'utf8'));
    for (const [sub, target] of Object.entries(json.exports ?? {})) {
      const js = typeof target === 'string' ? target : (target.import ?? target.default);
      if (!js?.endsWith('.js')) continue;
      const file = join(pkg.dir, js);
      if (!existsSync(file))
        throw new SiteError([`${relative(repo, file)} is not built: run pnpm build`]);
      const entry = sub === '.' ? pkg.name : `${pkg.name}${sub.slice(1)}`;
      modules.push({ entry, exports: await import(pathToFileURL(file).href) });
    }
  }
  const plugins = collectPlugins(modules, docs);
  // Built-ins such as the std/draw pass are made by a function, not exported as definitions:
  // find each std/* name the sources declare in the registry, documented by that function.
  const core = modules.find((m) => m.entry === '@flecker/core')?.exports;
  const listed = new Set(plugins.map((p) => p.name));
  for (const name of sourceNames(packages).keys()) {
    const def = listed.has(name) ? null : core?.registry?.get(name);
    if (!def) continue;
    const exportName = name.slice('std/'.length);
    const raw = docs.get(`@flecker/core#${exportName}`);
    plugins.push({
      name,
      exportName,
      entry: '@flecker/core',
      kind: def.kind,
      def,
      doc: raw ? parseDoc(raw) : null,
    });
    listed.add(name);
  }
  return { plugins: plugins.sort((a, b) => a.name.localeCompare(b.name)), modules };
}

/** Every std/* plugin name declared in the packages' sources, with the file declaring it. */
function sourceNames(packages) {
  const names = new Map();
  const walk = (dir) =>
    readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
      d.isDirectory()
        ? walk(join(dir, d.name))
        : /\.tsx?$/.test(d.name) && !/\.test\./.test(d.name)
          ? [join(dir, d.name)]
          : [],
    );
  for (const pkg of packages) {
    const src = join(pkg.dir, 'src');
    if (!existsSync(src)) continue;
    for (const file of walk(src))
      for (const m of read(file).matchAll(/\bname:\s*'(std\/[\w-]+)'/g))
        if (!names.has(m[1])) names.set(m[1], file);
  }
  return names;
}

/** Problems for each std/* plugin the sources declare that is not in the catalogue. */
function missingPlugins(packages, plugins) {
  const listed = new Set(plugins.map((p) => p.name));
  const kinds = new Set(KINDS.map((k) => k.kind));
  const problems = [];
  for (const p of plugins)
    if (!kinds.has(p.kind))
      problems.push(`${p.name} has kind ${p.kind}, which the catalogue has no page for`);
  for (const [name, file] of sourceNames(packages))
    if (!listed.has(name))
      problems.push(
        `${relative(repo, file)}: plugin ${name} is not in the catalogue (is it exported?)`,
      );
  return problems;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const out = resolve(process.argv[2] ?? join(repo, 'site/dist'));
  try {
    const files = await build({ out });
    console.log(`docs site: ${files.length} files in ${relative(process.cwd(), out) || '.'}`);
  } catch (err) {
    console.error(err instanceof SiteError ? err.message : err);
    process.exitCode = 1;
  }
}
