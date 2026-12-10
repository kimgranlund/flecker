// Source checks for the agent guide's rules that review used to hold (AGENTS.md "Rules").
// Pure: the caller passes the repository's files and their text, so tests can mutate them.
// Comments are ignored, so a doc comment may show a raw pass's GL calls as an example.
//
// - Rule 2, no GL calls outside the backend: no `gl.<method>(`, `gl.<CONSTANT>` or
//   `getContext('webgl…')` in `packages/*/src/` outside `packages/core/src/backend/`. Types
//   naming the context (a raw pass's `gl: WebGL2RenderingContext`) are not calls. Raw
//   passes live outside the packages (`examples/passes/`).
// - Rule 5, all randomness is seeded: no `Math.random()` or `crypto.getRandomValues` in
//   package sources, scenes, or docs-site examples and guides (tests may use them).
// - Rule 10, the IR has no GL in it: `packages/core/src/compile/` imports from the backend
//   only with `import type`.

/** Text with comments blanked out, line breaks kept (strings are not parsed). */
export function stripComments(text) {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1')
    .replace(/<!--[\s\S]*?-->/g, (m) => m.replace(/[^\n]/g, ' '));
}

const SOURCE = /\.(ts|tsx|js|mjs|html)$/;
const PACKAGE_SRC = /^packages\/[^/]+\/src\//;
const SEEDED_ROOTS = [
  PACKAGE_SRC,
  /^scenes\//,
  /^site\/examples\//,
  /^site\/guides\//,
  /^examples\/m7\//,
];

const RULES = [
  {
    rule: 2,
    name: 'no GL calls outside the backend',
    applies: (p) => PACKAGE_SRC.test(p) && !p.startsWith('packages/core/src/backend/'),
    bad: /\bgl\.(?:[a-z]\w*\s*\(|[A-Z][A-Z0-9_]+\b)|getContext\(\s*['"](?:webgl|experimental-webgl)/,
  },
  {
    rule: 5,
    name: 'all randomness is seeded',
    applies: (p) => SEEDED_ROOTS.some((r) => r.test(p)),
    bad: /\bMath\.random\s*\(|\bgetRandomValues\s*\(/,
  },
  {
    rule: 10,
    name: 'the IR has no GL in it',
    applies: (p) => p.startsWith('packages/core/src/compile/'),
    bad: /^\s*import\s+(?!type\b)[^;]*from\s+['"]\.\.\/backend\//m,
  },
];

/**
 * The rule breaks in `files`, a Map of repository path → text. Returns lines like
 * `packages/core/src/x.ts:12: rule 5 (all randomness is seeded): Math.random(`.
 */
export function checkRules(files) {
  const problems = [];
  for (const [path, text] of files) {
    if (!SOURCE.test(path)) continue;
    const lines = stripComments(text).split('\n');
    for (const r of RULES) {
      if (!r.applies(path)) continue;
      if (r.bad.flags.includes('m')) {
        const m = r.bad.exec(lines.join('\n'));
        if (m) {
          const line = lines.join('\n').slice(0, m.index).split('\n').length;
          problems.push(`${path}:${line}: rule ${r.rule} (${r.name}): ${m[0].trim()}`);
        }
        continue;
      }
      lines.forEach((l, i) => {
        const m = l.match(r.bad);
        if (m) problems.push(`${path}:${i + 1}: rule ${r.rule} (${r.name}): ${m[0]}`);
      });
    }
  }
  return problems;
}
