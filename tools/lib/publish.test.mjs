import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  BRANCH,
  EXTRA_FILES,
  listFiles,
  PREFIX,
  pushBranch,
  requestProblems,
  serveUnderPrefix,
  stageBranch,
} from './publish.mjs';

const identity = { name: 'Site Bot', email: 'site-bot@example.invalid' };
const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();

/** A small built site, with a nested page and a file git would normally ignore. */
function site() {
  const dir = mkdtempSync(join(tmpdir(), 'flecker-site-'));
  mkdirSync(join(dir, 'guides'));
  mkdirSync(join(dir, 'lib'));
  writeFileSync(join(dir, 'index.html'), '<a href="guides/a.html">A</a>');
  writeFileSync(join(dir, 'guides/a.html'), '<script src="../lib/x.js"></script>');
  writeFileSync(join(dir, 'lib/x.js'), 'export {};');
  writeFileSync(join(dir, 'lib/debug.log'), 'kept'); // ignored by the excludes file below
  return dir;
}

/** A bare remote holding a `main` commit, as the real repository does. */
function remote() {
  const bare = mkdtempSync(join(tmpdir(), 'flecker-remote-'));
  git(bare, 'init', '--quiet', '--bare');
  const work = mkdtempSync(join(tmpdir(), 'flecker-work-'));
  git(work, 'init', '--quiet');
  writeFileSync(join(work, 'README.md'), 'main');
  git(work, 'add', '.');
  git(work, '-c', 'user.name=x', '-c', 'user.email=x@x', 'commit', '--quiet', '-m', 'main');
  git(work, 'push', '--quiet', bare, 'HEAD:refs/heads/main');
  rmSync(work, { recursive: true, force: true });
  return bare;
}

test('gh-pages holds one commit with exactly the site, also after a second publish', (t) => {
  // A global excludes file that ignores *.log: staging must still commit lib/debug.log.
  const home = mkdtempSync(join(tmpdir(), 'flecker-gitconfig-'));
  writeFileSync(join(home, 'ignore'), '*.log\n');
  writeFileSync(join(home, 'config'), `[core]\n\texcludesFile = ${join(home, 'ignore')}\n`);
  const saved = process.env.GIT_CONFIG_GLOBAL;
  process.env.GIT_CONFIG_GLOBAL = join(home, 'config');
  t.after(() => {
    if (saved === undefined) delete process.env.GIT_CONFIG_GLOBAL;
    else process.env.GIT_CONFIG_GLOBAL = saved;
    rmSync(home, { recursive: true, force: true });
  });
  const dir = site();
  const bare = remote();
  const mainBefore = git(bare, 'rev-parse', 'main');
  try {
    for (const message of ['first', 'second']) {
      const staged = stageBranch({ siteDir: dir, identity, message });
      try {
        pushBranch({ dir: staged.dir, remote: bare });
      } finally {
        rmSync(staged.dir, { recursive: true, force: true });
      }
    }
    assert.equal(git(bare, 'rev-list', '--count', BRANCH), '1');
    assert.equal(git(bare, 'log', '-1', '--format=%s', BRANCH), 'second');
    assert.deepEqual(
      git(bare, 'ls-tree', '-r', '--name-only', BRANCH).split('\n').sort(),
      [...listFiles(dir), ...EXTRA_FILES].sort(),
    );
    assert.ok(listFiles(dir).includes('lib/debug.log'));
    assert.equal(
      git(bare, 'log', '-1', '--format=%an <%ae> / %cn <%ce>', BRANCH),
      'Site Bot <site-bot@example.invalid> / Site Bot <site-bot@example.invalid>',
    );
    assert.equal(git(bare, 'rev-parse', 'main'), mainBefore, 'main is untouched');
  } finally {
    rmSync(dir, { recursive: true, force: true });
    rmSync(bare, { recursive: true, force: true });
  }
});

test('staging refuses a site with no index.html, and an identity with no email', () => {
  const dir = mkdtempSync(join(tmpdir(), 'flecker-site-'));
  try {
    writeFileSync(join(dir, 'page.html'), '');
    assert.throws(() => stageBranch({ siteDir: dir, identity }), /no index\.html/);
    writeFileSync(join(dir, 'index.html'), '');
    assert.throws(() => stageBranch({ siteDir: dir, identity: { name: 'x' } }), /email/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the server answers only the staged files under the prefix', async () => {
  const dir = site();
  const server = await serveUnderPrefix({ root: dir, files: listFiles(dir) });
  try {
    assert.ok(server.url.endsWith(PREFIX));
    const status = async (path) => (await fetch(new URL(path, server.url))).status;
    assert.equal(await status(''), 200); // the folder gives index.html
    assert.equal(await status('guides/a.html'), 200);
    assert.equal(await status('lib/x.js'), 200);
    assert.equal(await status('/'), 404); // outside the prefix
    assert.equal(await status('/lib/x.js'), 404); // a root-absolute link breaks on Pages
    assert.equal(await status('Guides/a.html'), 404); // case differs from the file
    assert.equal(await status('missing.html'), 404);
  } finally {
    await server.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('request problems: errors, failures and requests outside the prefix', () => {
  const url = 'http://127.0.0.1:5000/flecker/';
  assert.deepEqual(
    requestProblems(
      [
        { url: 'http://127.0.0.1:5000/flecker/index.html', status: 200 },
        { url: 'https://fonts.example/a.woff2', status: 404 }, // another host: not judged
        { url: 'data:text/plain,x' },
      ],
      url,
    ),
    [],
  );
  assert.deepEqual(
    requestProblems(
      [
        { url: 'http://127.0.0.1:5000/lib/x.js', status: 404 },
        { url: 'http://127.0.0.1:5000/flecker/gone.png', status: 404 },
        { url: 'http://127.0.0.1:5000/flecker/x.js', failure: 'net::ERR_FAILED' },
      ],
      url,
    ),
    [
      'http://127.0.0.1:5000/lib/x.js: outside /flecker/',
      'http://127.0.0.1:5000/flecker/gone.png: 404',
      'http://127.0.0.1:5000/flecker/x.js: net::ERR_FAILED',
    ],
  );
});
