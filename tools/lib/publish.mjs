// The pieces of tools/publish-site.mjs (FR-114, ADR-0042), kept apart so they are tested
// against a temporary git repository without a browser or the real remote.
import { execFileSync } from 'node:child_process';
import {
  copyFileSync,
  createReadStream,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, extname, join, relative, sep } from 'node:path';

/** The only branch the script writes; never configurable (ADR-0042). */
export const BRANCH = 'gh-pages';

/** The path GitHub Pages serves a project site under. */
export const PREFIX = '/flecker/';

/**
 * Files the script adds beside the site's own: `.nojekyll` stops GitHub Pages running
 * Jekyll, which would drop paths starting with `_`.
 */
export const EXTRA_FILES = ['.nojekyll'];

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.css': 'text/css',
  '.png': 'image/png',
  '.glb': 'model/gltf-binary',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

/** Every file under `dir`, as sorted `/`-separated paths relative to it. */
export function listFiles(dir) {
  const out = [];
  const walk = (d) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.isFile()) out.push(relative(dir, p).split(sep).join('/'));
    }
  };
  walk(dir);
  return out.sort();
}

const git = (cwd, args, env) =>
  execFileSync('git', args, { cwd, encoding: 'utf8', env: { ...process.env, ...env } }).trim();

/** The commit identity of the repository at `repo` (its local config wins over global). */
export function identityOf(repo) {
  return {
    name: git(repo, ['config', 'user.name']),
    email: git(repo, ['config', 'user.email']),
  };
}

/**
 * Copies `siteDir` into a new git repository in a temporary folder and commits it as the
 * only commit of `gh-pages`, with `identity` as author and committer (a temporary repository
 * does not see the project's local git config). Throws unless the commit holds exactly the
 * site's files and EXTRA_FILES. Returns the folder, the commit and its files; the caller
 * removes the folder.
 */
export function stageBranch({ siteDir, identity, message = 'Publish the docs site' }) {
  if (!identity?.name || !identity?.email) throw new Error('stageBranch needs a name and email');
  const files = listFiles(siteDir);
  if (!files.includes('index.html')) throw new Error(`${siteDir} has no index.html`);
  const dir = mkdtempSync(join(tmpdir(), 'flecker-pages-'));
  for (const f of files) {
    mkdirSync(dirname(join(dir, f)), { recursive: true });
    copyFileSync(join(siteDir, f), join(dir, f));
  }
  for (const f of EXTRA_FILES) writeFileSync(join(dir, f), '');
  const id = [
    '-c',
    `user.name=${identity.name}`,
    '-c',
    `user.email=${identity.email}`,
    '-c',
    'commit.gpgsign=false',
  ];
  git(dir, ['init', '--quiet']);
  git(dir, ['symbolic-ref', 'HEAD', `refs/heads/${BRANCH}`]);
  // --force: a global excludes file must not drop any of the site's files.
  git(dir, ['add', '--all', '--force', '.']);
  git(dir, [...id, 'commit', '--quiet', '--no-verify', '-m', message]);
  const commit = git(dir, ['rev-parse', 'HEAD']);
  const committed = git(dir, ['ls-tree', '-r', '--name-only', 'HEAD']).split('\n').sort();
  const expected = [...files, ...EXTRA_FILES].sort();
  const missing = expected.filter((f) => !committed.includes(f));
  const extra = committed.filter((f) => !expected.includes(f));
  if (missing.length || extra.length)
    throw new Error(
      `the staged commit does not hold exactly the site: missing ${missing.join(', ') || 'none'}; extra ${extra.join(', ') || 'none'}`,
    );
  return { dir, commit, files: committed };
}

/** Force-pushes the staged commit to `gh-pages` of `remote` (a URL or path); nothing else. */
export function pushBranch({ dir, remote }) {
  git(dir, ['push', '--quiet', '--force', remote, `HEAD:refs/heads/${BRANCH}`]);
}

/**
 * Serves `files` (paths relative to `root`) under PREFIX, as GitHub Pages would: a folder
 * path gives its index.html, and any other path, including `/` and anything outside
 * PREFIX, is a 404. Lookup is by exact name, so a link whose case differs from the file
 * fails here as it does on Pages (macOS's file system would hide it). Resolves to
 * `{ url, close }` with `url` ending in PREFIX; listens on a free port.
 */
export function serveUnderPrefix({ root, files }) {
  const known = new Set(files);
  const server = createServer((req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405).end();
      return;
    }
    const path = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname);
    if (!path.startsWith(PREFIX)) {
      res.writeHead(404).end('not found');
      return;
    }
    let file = path.slice(PREFIX.length);
    if (file === '' || file.endsWith('/')) file += 'index.html';
    if (!known.has(file)) {
      res.writeHead(404).end('not found');
      return;
    }
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
    if (req.method === 'HEAD') res.end();
    else createReadStream(join(root, file)).pipe(res);
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({
        url: `http://127.0.0.1:${port}${PREFIX}`,
        close: () => new Promise((r) => server.close(() => r())),
      });
    });
  });
}

/**
 * Problems with one page's requests, seen from a browser: a response of 400 or more, a
 * request that failed, or a request to the site's host outside PREFIX (which works when
 * the site is served from the repository root and breaks on Pages). `requests` holds
 * `{ url, status?, failure? }`; requests to other hosts are not judged.
 */
export function requestProblems(requests, siteUrl) {
  const site = new URL(siteUrl);
  const problems = [];
  for (const r of requests) {
    const u = new URL(r.url);
    if (u.protocol === 'data:' || u.protocol === 'blob:') continue;
    if (u.host !== site.host) continue;
    if (!u.pathname.startsWith(site.pathname)) problems.push(`${r.url}: outside ${site.pathname}`);
    else if (r.failure) problems.push(`${r.url}: ${r.failure}`);
    else if (r.status >= 400) problems.push(`${r.url}: ${r.status}`);
  }
  return problems;
}
