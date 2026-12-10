// Check the agent guide's source rules (AGENTS.md "Rules" 2, 5 and 10; tools/lib/rules.mjs
// says what each looks for). Part of `pnpm verify`. Usage: node tools/check-rules.mjs
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { checkRules } from './lib/rules.mjs';

const root = new URL('../', import.meta.url);
const files = new Map(
  execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], {
    cwd: root,
    encoding: 'utf8',
  })
    .split('\n')
    .filter((f) => /\.(ts|tsx|js|mjs|html)$/.test(f))
    .map((f) => [f, readFileSync(new URL(f, root), 'utf8')]),
);
const problems = checkRules(files);
for (const p of problems) console.error(p);
if (problems.length) process.exit(1);
console.log(`rules: ${files.size} source files keep rules 2, 5 and 10`);
