// Publishes the docs site to GitHub Pages (FR-114, ADR-0042). Usage:
//   node tools/publish-site.mjs [--dry-run] [--push] [--no-build]
// Builds the packages and the site (`pnpm build`, `pnpm site`; --no-build uses what is
// there), stages site/dist/ plus `.nojekyll` as the single commit of a new `gh-pages` branch
// in a temporary repository, serves that commit under /flecker/ as Pages will (only its
// files, by exact name, 404 elsewhere), then checks it there in Chromium, Firefox and
// WebKit: every page opens with no page error, console error, failed request or request
// outside /flecker/, and e2e/m9-site.spec.ts runs against it. Without --push (the default,
// and what --dry-run asks for) it stops there. With --push, and only on a clean working
// tree, it force-pushes that commit to `gh-pages` of `origin`, replacing the branch.
// The commit's author is this repository's own git identity (its local config).
import { execFileSync, spawn } from 'node:child_process';
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, firefox, webkit } from '@playwright/test';
import {
  BRANCH,
  identityOf,
  pushBranch,
  requestProblems,
  serveUnderPrefix,
  stageBranch,
} from './lib/publish.mjs';

const repo = fileURLToPath(new URL('..', import.meta.url));
const args = new Set(process.argv.slice(2));
const known = new Set(['--dry-run', '--push', '--no-build']);
const unknown = [...args].filter((a) => !known.has(a));
// --push always builds, so the published site is the one HEAD builds.
const clash = args.has('--push') && (args.has('--dry-run') || args.has('--no-build'));
if (unknown.length || clash) {
  console.error('usage: node tools/publish-site.mjs [--dry-run [--no-build] | --push]');
  process.exit(2);
}
const push = args.has('--push');
// Async, so the server this process runs keeps answering while a child (Playwright) uses it.
const sh = (cmd, cmdArgs, env) => {
  console.log(`$ ${[cmd, ...cmdArgs].join(' ')}`);
  const child = spawn(cmd, cmdArgs, {
    cwd: repo,
    stdio: 'inherit',
    env: { ...process.env, ...env },
  });
  return new Promise((resolve, reject) => {
    child.on('error', reject);
    child.on('exit', (code) =>
      code === 0 ? resolve() : reject(new Error(`${cmd} ${cmdArgs.join(' ')} failed`)),
    );
  });
};
const git = (...a) => execFileSync('git', a, { cwd: repo, encoding: 'utf8' }).trim();

if (push && git('status', '--porcelain'))
  throw new Error('the working tree has changes: commit them first, so the site matches a commit');

if (!args.has('--no-build')) {
  await sh('pnpm', ['build']);
  await sh('pnpm', ['site']);
}

const head = git('rev-parse', '--short', 'HEAD');
const staged = stageBranch({
  siteDir: join(repo, 'site/dist'),
  identity: identityOf(repo),
  message: `Publish the docs site from ${head}`,
});
process.on('exit', () => rmSync(staged.dir, { recursive: true, force: true }));
console.log(`staged ${staged.files.length} files as ${staged.commit.slice(0, 7)} in ${staged.dir}`);

const server = await serveUnderPrefix({ root: staged.dir, files: staged.files });
let failed = false;
try {
  const pages = staged.files.filter((f) => f.endsWith('.html'));
  for (const [name, engine] of Object.entries({ chromium, firefox, webkit })) {
    const browser = await engine.launch();
    try {
      for (const file of pages) {
        const page = await browser.newPage();
        const problems = [];
        const requests = [];
        let recording = true;
        page.on('pageerror', (e) => recording && problems.push(`pageerror: ${e.message}`));
        page.on('console', (m) => {
          if (recording && m.type() === 'error') problems.push(`console: ${m.text()}`);
        });
        page.on(
          'response',
          (r) => recording && requests.push({ url: r.url(), status: r.status() }),
        );
        page.on('requestfailed', (r) => {
          if (recording)
            requests.push({ url: r.url(), failure: r.failure()?.errorText ?? 'failed' });
        });
        await page.goto(new URL(file, server.url).href, { waitUntil: 'load' });
        await page.waitForTimeout(1000);
        recording = false;
        problems.push(...requestProblems(requests, server.url));
        await page.close();
        if (problems.length) {
          failed = true;
          console.error(`✗ ${name} ${file}\n  ${problems.join('\n  ')}`);
        }
      }
      console.log(`${name}: opened ${pages.length} pages under ${server.url}`);
    } finally {
      await browser.close();
    }
  }
  if (failed) throw new Error('pages failed under /flecker/');
  await sh(
    'pnpm',
    [
      'exec',
      'playwright',
      'test',
      'e2e/m9-site.spec.ts',
      '--project=chromium',
      '--project=firefox',
      '--project=webkit',
    ],
    { PP_SITE_URL: server.url },
  );
} finally {
  await server.close();
}

if (!push) {
  console.log(`dry run: ${BRANCH} staged and checked, not pushed (--push publishes it)`);
} else {
  const remote = git('remote', 'get-url', 'origin');
  pushBranch({ dir: staged.dir, remote });
  console.log(`pushed ${staged.commit.slice(0, 7)} as the only commit of ${BRANCH} on ${remote}`);
}
