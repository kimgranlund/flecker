// Minimal static file server for demos and browser tests (no dependencies).
// Usage: node tools/serve.mjs [port] [--lan]   — serves the repository root.
// --lan listens on every interface so a phone on the same network can open the demos and
// the device trace (examples/m7/trace.html); it then refuses dot-paths (.git, .env, .claude).
// `.ts` files are served as JavaScript with their types stripped (Node's built-in
// stripTypeScriptTypes), so demos can import scenes such as scenes/reference-hero.ts.
// `/` redirects to the gallery (the repository root has no page), and a folder asked for
// without its trailing slash is redirected to it, so the page's relative links resolve.
import { createReadStream, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { stripTypeScriptTypes } from 'node:module';
import { networkInterfaces } from 'node:os';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const lan = process.argv.includes('--lan');
const port = Number(process.argv.slice(2).find((a) => /^\d+$/.test(a)) ?? process.env.PORT ?? 4173);
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.map': 'application/json',
  '.json': 'application/json',
  '.css': 'text/css',
  '.png': 'image/png',
  '.glb': 'model/gltf-binary',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

createServer((req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405).end();
    return;
  }
  const url = new URL(req.url ?? '/', 'http://localhost');
  const path = decodeURIComponent(url.pathname);
  if (path === '/') {
    res.writeHead(302, { location: '/examples/m7/' }).end();
    return;
  }
  if (lan && path.split('/').some((seg) => seg.startsWith('.'))) {
    res.writeHead(403).end();
    return;
  }
  let file = normalize(join(root, path));
  if (!file.startsWith(root.endsWith(sep) ? root : root + sep)) {
    res.writeHead(403).end();
    return;
  }
  try {
    if (statSync(file).isDirectory()) {
      if (!path.endsWith('/')) {
        res.writeHead(301, { location: `${path}/${url.search}` }).end();
        return;
      }
      file = join(file, 'index.html');
    }
    statSync(file);
  } catch {
    res.writeHead(404).end('not found');
    return;
  }
  if (extname(file) === '.ts') {
    let body;
    try {
      body = stripTypeScriptTypes(readFileSync(file, 'utf8'));
    } catch (err) {
      res.writeHead(500).end(String(err));
      return;
    }
    res.writeHead(200, { 'content-type': types['.js'], 'cache-control': 'no-store' });
    res.end(req.method === 'HEAD' ? undefined : body);
    return;
  }
  res.writeHead(200, {
    'content-type': types[extname(file)] ?? 'application/octet-stream',
    'cache-control': 'no-store',
  });
  createReadStream(file).pipe(res);
}).listen(port, lan ? '0.0.0.0' : '127.0.0.1', () => {
  console.log(`serving ${root} at http://127.0.0.1:${port}/`);
  if (!lan) return;
  for (const nets of Object.values(networkInterfaces()))
    for (const n of nets ?? [])
      if (n.family === 'IPv4' && !n.internal)
        console.log(`  on the network: http://${n.address}:${port}/`);
});
