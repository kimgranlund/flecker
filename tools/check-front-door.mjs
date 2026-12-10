// Check that README.md, llms.txt and AGENTS.md are true (FR-096; tools/lib/front-door.mjs says
// what it checks). Part of `pnpm verify`. Usage: node tools/check-front-door.mjs
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { checkFrontDoor } from './lib/front-door.mjs';

const root = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const files = new Set(
  execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], {
    cwd: root,
    encoding: 'utf8',
  })
    .split('\n')
    .filter(Boolean),
);
const packages = [...files]
  .filter((f) => /^packages\/[^/]+\/package\.json$/.test(f))
  .map((f) => JSON.parse(read(f)))
  .map((p) => ({ name: p.name, private: p.private === true }));
const problems = checkFrontDoor({
  texts: {
    'README.md': read('README.md'),
    'llms.txt': read('llms.txt'),
    'AGENTS.md': read('AGENTS.md'),
  },
  files,
  read,
  packages,
});
for (const p of problems) console.error(p);
if (problems.length) process.exit(1);
console.log(
  'front door: README.md, llms.txt and AGENTS.md name real files and match their sources',
);
