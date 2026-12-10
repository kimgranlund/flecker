// The docs site's plugin catalogue (ADR-0036, FR-111): every `std/*` plugin, grouped by kind,
// each with its doc comment and the params table read from its definition's schema, so the
// table shows the params the code really has. Definitions come from the built packages, which
// the build imports; descriptions and examples come from the doc comments (`publicApi`).
// A param's description is the `/** … */` comment above it in the source (`paramDocs`), so
// it costs no bytes at run time; a schema's own `description` is used when there is none.
import { escapeHtml, renderInline, renderMarkdown } from './markdown.mjs';
import { docLink, parseDoc } from './reference.mjs';

/** Kinds in catalogue order, each with its page and a line saying what it does. */
export const KINDS = [
  {
    kind: 'shape',
    label: 'Shapes',
    about: 'Parametric surfaces and figures that particles sit on, unit-sized.',
  },
  {
    kind: 'operator',
    label: 'Operators',
    about: "Steps in a particle set's position pipe: place, move, morph and react.",
  },
  { kind: 'morph', label: 'Morphs', about: 'How `sequence` blends one shape into the next.' },
  {
    kind: 'look',
    label: 'Looks',
    about: 'How a `draw` pass paints each point: its size and colour.',
  },
  {
    kind: 'pass',
    label: 'Passes',
    about:
      "The built-in passes for a scene's `passes`: draw a set, count its density, or fill the screen with layers.",
  },
  {
    kind: 'layer',
    label: 'Layers',
    about: 'Full-screen layers for a `screen` pass, such as backdrops.',
  },
  {
    kind: 'signal',
    label: 'Signals',
    about: 'Inputs from the page, such as the pointer and scroll, as uniforms.',
  },
  {
    kind: 'simulation',
    label: 'Simulations',
    about: 'Per-particle state that persists from frame to frame.',
  },
  {
    kind: 'attribute',
    label: 'Attributes',
    about: 'Per-particle values made on the CPU when a scene is prepared.',
  },
  {
    kind: 'helper',
    label: 'Helpers',
    about: 'GLSL functions shared by other plugins, linked in when required.',
  },
].map((k) => ({ ...k, href: `plugins/${k.label.toLowerCase()}.html` }));

/**
 * Collects the `std/*` plugins from `modules`: `[{ entry, exports }]`, each an import path and
 * that module's namespace. `docs` maps `entry#name` to the export's raw doc comment. Returns
 * `[{ name, exportName, entry, kind, def, doc }]` sorted by name, one per definition.
 */
export function collectPlugins(modules, docs) {
  const seen = new Map();
  for (const { entry, exports } of modules) {
    for (const [exportName, value] of Object.entries(exports)) {
      const def = value?.definition;
      if (!def?.name?.startsWith('std/') || seen.has(def.name)) continue;
      const raw = docs.get(`${entry}#${exportName}`);
      seen.set(def.name, {
        name: def.name,
        exportName,
        entry,
        kind: def.kind,
        def,
        doc: raw ? parseDoc(raw) : null,
      });
    }
  }
  return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));
}

const round = (n) => (Number.isInteger(n) ? String(n) : String(Number(n.toFixed(4))));

/** A default value as it would be written in a scene. */
export function formatValue(value) {
  if (Array.isArray(value)) return `[${value.map(formatValue).join(', ')}]`;
  if (typeof value === 'number') return round(value);
  if (typeof value === 'string') return `'${value}'`;
  return JSON.stringify(value);
}

/** A param's range: `0 – 1`, `≥ 0.01`, `≤ 5`, or empty. */
export function formatRange(schema) {
  const { min, max } = schema;
  if (min !== undefined && max !== undefined) return `${round(min)} – ${round(max)}`;
  if (min !== undefined) return `≥ ${round(min)}`;
  if (max !== undefined) return `≤ ${round(max)}`;
  return '';
}

const TH = 'text-start py-2 pe-4 text-sm font-medium fg-neutral-11 border-b border-neutral-4';
const TD = 'py-2 pe-4 align-top border-b border-neutral-2';
const CODE = 'px-5 py-3 rounded-md bg-neutral-2 overflow-x-auto whitespace-pre text-sm';
const TOKEN =
  'inline-flex items-center h-6 px-2.5 rounded-full bg-neutral-2 border border-neutral-6 hover:border-accent-1-7 no-underline fg-neutral-12 text-sm font-mono whitespace-nowrap';
const LABEL = 'text-xs font-mono font-medium uppercase tracking-widest fg-neutral-11';
const code = (s) => `<code class="font-mono">${escapeHtml(s)}</code>`;

/** The params table for a schema, or '' when the plugin has none. */
/** The text between the `{` at `open` and the brace that balances it. */
function block(source, open) {
  let depth = 0;
  for (let i = open; i < source.length; i++) {
    if (source[i] === '{') depth++;
    else if (source[i] === '}' && --depth === 0) return source.slice(open + 1, i);
  }
  return source.slice(open + 1);
}

/** Each `/** text *\/ key:` in `text`, as key → text. */
function commentsIn(text, into) {
  for (const d of text.matchAll(/\/\*\*([\s\S]*?)\*\/\s*(\w+)\s*:/g))
    if (!into.has(d[2]))
      into.set(
        d[2],
        d[1]
          .replace(/^\s*\* ?/gm, '')
          .replace(/\s+/g, ' ')
          .trim(),
      );
  return into;
}

/**
 * The doc comment above each param of the plugin named `name` in `source`, as key → text.
 * Its params are the `params:` after `name: 'scope/x'`: an object written in place, or
 * names of objects and functions declared in the same file (shared params), whose bodies
 * are read in turn.
 */
export function paramDocs(source, name) {
  const docs = new Map();
  const at = source.indexOf(`name: '${name}'`);
  if (at < 0) return docs;
  const next = /name:\s*'[\w-]+\/[\w-]+'/g;
  next.lastIndex = at + name.length + 8;
  const stop = next.exec(source)?.index ?? source.length;
  const m = /\bparams:\s*/g;
  m.lastIndex = at;
  const found = m.exec(source);
  if (!found || found.index > stop) return docs;
  const from = found.index + found[0].length;
  if (source[from] === '{') return commentsIn(block(source, from), docs);
  const expr = source.slice(from, source.indexOf('\n', from));
  for (const [id] of expr.matchAll(/\b[A-Za-z_]\w*\b/g)) {
    const decl = new RegExp(`(?:const|function)\\s+${id}\\b[^{]*`).exec(source);
    if (decl) commentsIn(block(source, decl.index + decl[0].length), docs);
  }
  return docs;
}

export function paramsTable(params = {}, docs = new Map()) {
  const rows = Object.entries(params).map(([name, s]) => {
    const type = s.type === 'enum' ? s.values.map((v) => `'${v}'`).join(' | ') : s.type;
    const flags = s.structural
      ? ' <span class="text-xs font-mono fg-accent-1-11" title="Changing it recompiles the scene">structural</span>'
      : '';
    const swatch =
      s.type === 'color'
        ? `<span class="inline-block size-3 me-2 rounded-xs border border-neutral-6" style="background:${escapeHtml(s.default)}"></span>`
        : '';
    return `<tr><td class="${TD} font-mono whitespace-nowrap">${escapeHtml(name)}</td><td class="${TD} font-mono text-sm">${escapeHtml(type)}${flags}</td><td class="${TD} font-mono text-sm whitespace-nowrap">${swatch}${escapeHtml(formatValue(s.default))}</td><td class="${TD} font-mono text-sm whitespace-nowrap">${escapeHtml(formatRange(s))}</td><td class="${TD} text-sm">${escapeHtml(s.unit ?? '')}</td><td class="${TD} text-sm min-w-60">${renderInline(docs.get(name) ?? s.description ?? '')}</td></tr>`;
  });
  if (!rows.length) return '';
  return `<div class="overflow-x-auto"><table class="w-full">
<thead><tr><th class="${TH}">Param</th><th class="${TH}">Type</th><th class="${TH}">Default</th><th class="${TH}">Range</th><th class="${TH}">Unit</th><th class="${TH}">Description</th></tr></thead>
<tbody>${rows.join('\n')}</tbody>
</table></div>`;
}

/** Where a plugin's entry is, from the site root: `plugins/helpers.html#hash`. */
export function pluginHref(plugin) {
  const kind = KINDS.find((k) => k.kind === plugin.kind);
  return `${kind.href}#${plugin.exportName}`;
}

/** A list of facts about a plugin's wiring: children, attributes it reads, helpers it needs. */
function wiring(plugin, byName, root) {
  const { def } = plugin;
  const link = (name) => {
    const p = byName.get(name);
    return p ? `<a href="${root}${pluginHref(p)}">${code(name)}</a>` : code(name);
  };
  const items = [];
  for (const [slot, spec] of Object.entries(def.children ?? {})) {
    const what = spec.type ? link(spec.type) : `a ${spec.kind}${spec.many ? ' list' : ''}`;
    const dflt = spec.default?.name ? `, default ${link(spec.default.name)}` : '';
    items.push(`${code(slot)}: ${what}${spec.many && spec.type ? ' (list)' : ''}${dflt}`);
  }
  for (const [slot, ref] of Object.entries(def.attributes ?? {})) {
    const params = Object.keys(ref.params ?? {}).length
      ? ` with ${code(JSON.stringify(ref.params))}`
      : '';
    items.push(`attribute ${code(slot)}: ${link(ref.name)}${params}`);
  }
  if (def.requires?.length)
    items.push(`uses ${def.requires.map((r) => link(r.definition?.name ?? r.name)).join(', ')}`);
  if (def.kind === 'attribute' && def.size)
    items.push(`${def.size} float${def.size > 1 ? 's' : ''} per particle`);
  if (def.uniforms)
    items.push(
      `uniforms ${Object.entries(def.uniforms)
        .map(([n, t]) => code(`${n}: ${typeof t === 'string' ? t : JSON.stringify(t)}`))
        .join(', ')}`,
    );
  if (!items.length) return '';
  return `<ul class="flex flex-col gap-1 ps-6 list-disc text-sm">${items.map((i) => `<li>${i}</li>`).join('')}</ul>`;
}

/** One plugin's entry: name, import, description, params, wiring and examples. */
function entry(plugin, byName, root, examplesOf) {
  const parts = [
    `<h2 class="flex items-baseline gap-3 text-xl font-bold"><a href="#${escapeHtml(plugin.exportName)}" class="no-underline font-mono fg-neutral-12">${escapeHtml(plugin.name)}</a></h2>`,
    `<pre class="${CODE}"><code class="font-mono" data-lang="ts">import { ${escapeHtml(plugin.exportName)} } from '${escapeHtml(plugin.entry)}';</code></pre>`,
  ];
  if (plugin.doc?.text)
    parts.push(renderMarkdown(plugin.doc.text, { headingOffset: 2, link: docLink }));
  const table = paramsTable(plugin.def.params, plugin.paramDocs);
  parts.push(table || '<p class="text-sm fg-neutral-11">No params.</p>');
  const wired = wiring(plugin, byName, root);
  if (wired) parts.push(wired);
  for (const ex of plugin.doc?.examples ?? []) {
    parts.push(`<span class="${LABEL}">Example</span>`);
    parts.push(renderMarkdown(ex, { headingOffset: 3, link: docLink }));
  }
  const seen = examplesOf(plugin.name);
  if (seen.length)
    parts.push(
      `<p class="text-sm fg-neutral-11">Live in: ${seen.map((e) => `<a href="${root}${e.href}">${escapeHtml(e.title)}</a>`).join(', ')}</p>`,
    );
  const pkg = plugin.entry.split('/').slice(0, 2).join('/');
  parts.push(
    `<p class="text-sm fg-neutral-11">Reference: <a href="${root}api/${pkg.replace(/^@[^/]+\//, '')}.html#${escapeHtml(plugin.exportName)}">${code(`${pkg} › ${plugin.exportName}`)}</a></p>`,
  );
  return `<section id="${escapeHtml(plugin.exportName)}" class="flex flex-col gap-3 pt-6 border-t border-neutral-4">\n${parts.join('\n')}\n</section>`;
}

const tokens = (plugins, root) =>
  `<div class="flex flex-wrap gap-2">${plugins.map((p) => `<a href="${root}${pluginHref(p)}" class="${TOKEN}">${escapeHtml(p.exportName)}</a>`).join(' ')}</div>`;

/**
 * The catalogue's pages: `[{ href, title, body }]`, an index of every plugin by kind, then a
 * page per kind that has plugins. `root` is the path from a catalogue page to the site root;
 * `examplesOf(name)` lists the examples `[{ href, title }]` a plugin runs in.
 */
export function cataloguePages(plugins, { root = '../', examplesOf = () => [] } = {}) {
  const byName = new Map(plugins.map((p) => [p.name, p]));
  const kinds = KINDS.map((k) => ({
    ...k,
    plugins: plugins.filter((p) => p.kind === k.kind),
  })).filter((k) => k.plugins.length);
  const index = [
    '<h1 id="plugins" class="text-4xl font-extrabold font-display tracking-tight">Plugins</h1>',
    `<p class="text-lg fg-neutral-11">The ${plugins.length} built-in <code class="font-mono">std/*</code> plugins, by kind. Each entry lists the plugin's params as its schema declares them.</p>`,
  ];
  for (const k of kinds) {
    index.push(
      `<section class="flex flex-col gap-2 pt-4"><h2 class="text-xl font-bold"><a href="${root}${k.href}">${k.label}</a> <span class="text-sm font-mono fg-neutral-11">${k.plugins.length}</span></h2><p>${renderInline(k.about)}</p>${tokens(k.plugins, root)}</section>`,
    );
  }
  const pages = [{ href: 'plugins/index.html', title: 'Plugins', body: index.join('\n') }];
  for (const k of kinds) {
    const body = [
      `<h1 id="${k.label.toLowerCase()}" class="text-4xl font-extrabold font-display tracking-tight">${k.label}</h1>`,
      `<p class="text-lg fg-neutral-11">${renderInline(k.about)}</p>`,
      tokens(k.plugins, root),
      ...k.plugins.map((p) => entry(p, byName, root, examplesOf)),
    ];
    pages.push({ href: k.href, title: k.label, body: body.join('\n') });
  }
  return pages;
}
