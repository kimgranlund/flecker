// @flecker/std/sources: loads the images, SVG files and meshes a scene's sources name
// (ADR-0038, ADR-0043). Meshes are read by @flecker/std/sources/mesh, imported on first need.
import { type Source, SVG_PX, store } from './sources/cache.js';
import { findSources } from './sources/walk.js';

/** A source `loadSources` could not load: its URL and why. */
export interface SourceError {
  readonly src: string;
  readonly message: string;
}

const pending = new Map<string, Promise<Source>>();

async function text(url: string): Promise<string> {
  let res: Response;
  try {
    res = await fetch(url, { mode: 'cors' });
  } catch {
    throw new Error(`${url} could not be fetched: it needs the same origin or CORS`);
  }
  if (!res.ok) throw new Error(`${url} could not be loaded: HTTP ${res.status}`);
  return res.text();
}

function svgRoot(url: string, src: string): Element {
  const doc = new DOMParser().parseFromString(src, 'image/svg+xml');
  const root = doc.documentElement;
  if (root.nodeName !== 'svg' || doc.querySelector('parsererror'))
    throw new Error(`${url} is not an SVG document`);
  return root;
}

function viewBox(url: string, root: Element): [number, number, number, number] {
  const n = (a: string) => Number.parseFloat(root.getAttribute(a) ?? '');
  const vb = (root.getAttribute('viewBox') ?? '')
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  const box = vb.length === 4 ? vb : [0, 0, n('width'), n('height')];
  if (!box.every(Number.isFinite) || !((box[2] as number) > 0 && (box[3] as number) > 0))
    throw new Error(`${url} needs a viewBox, or a width and height`);
  return box as [number, number, number, number];
}

async function image(url: string): Promise<Source> {
  let at = url;
  if (/\.svg(?:[?#]|$)/i.test(url) || url.startsWith('data:image/svg+xml')) {
    // An SVG without its own size decodes at 300 × 150 (the M10 spike): give it the
    // viewBox's shape at SVG_PX on its long side, from a blob URL.
    const root = svgRoot(url, await text(url));
    const [, , w, h] = viewBox(url, root);
    const s = SVG_PX / Math.max(w, h);
    root.setAttribute('width', String(Math.round(w * s)));
    root.setAttribute('height', String(Math.round(h * s)));
    const xml = new XMLSerializer().serializeToString(root);
    at = URL.createObjectURL(new Blob([xml], { type: 'image/svg+xml' }));
  }
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.src = at;
  try {
    await img.decode();
  } catch {
    throw new Error(
      `${url} could not be decoded: missing, not an image, or another origin without CORS`,
    );
  } finally {
    if (at !== url) URL.revokeObjectURL(at);
  }
  return { img };
}

const num = (e: Element, a: string) => Number.parseFloat(e.getAttribute(a) ?? '') || 0;

/** Path data for one SVG shape, in its own units. */
function shapeD(e: Element): string {
  const g = (a: string) => num(e, a);
  switch (e.localName) {
    case 'path':
      return e.getAttribute('d') ?? '';
    case 'line':
      return `M${g('x1')} ${g('y1')}L${g('x2')} ${g('y2')}`;
    case 'polyline':
    case 'polygon':
      return `M${e.getAttribute('points') ?? ''}${e.localName === 'polygon' ? 'Z' : ''}`;
    case 'rect': {
      const [x, y, w, h] = [g('x'), g('y'), g('width'), g('height')];
      const rx = Math.min(g('rx') || g('ry'), w / 2);
      const ry = Math.min(g('ry') || g('rx'), h / 2);
      if (!rx || !ry) return `M${x} ${y}h${w}v${h}h${-w}Z`;
      const a = (dx: number, dy: number) => `a${rx} ${ry} 0 0 1 ${dx} ${dy}`;
      return `M${x + rx} ${y}h${w - 2 * rx}${a(rx, ry)}v${h - 2 * ry}${a(-rx, ry)}h${2 * rx - w}${a(-rx, -ry)}v${2 * ry - h}${a(rx, -ry)}Z`;
    }
    default: {
      // circle, ellipse
      const rx = e.localName === 'circle' ? g('r') : g('rx');
      const ry = e.localName === 'circle' ? rx : g('ry');
      const [cx, cy] = [g('cx'), g('cy')];
      return `M${cx - rx} ${cy}a${rx} ${ry} 0 1 0 ${2 * rx} 0a${rx} ${ry} 0 1 0 ${-2 * rx} 0Z`;
    }
  }
}

async function path(url: string): Promise<Source> {
  const root = svgRoot(url, await text(url));
  const box = viewBox(url, root);
  const ds: string[] = [];
  for (const e of root.querySelectorAll('path,line,polyline,polygon,rect,circle,ellipse')) {
    if (e.closest('defs,clipPath,mask,marker,pattern,symbol')) continue;
    for (let a: Element | null = e; a; a = a.parentElement)
      if (a.hasAttribute('transform')) {
        const id = a.id ? `#${a.id}` : `<${a.localName}>`;
        throw new Error(`${url}: ${id} has a transform; flatten transforms in the editor first`);
      }
    ds.push(shapeD(e));
  }
  return { d: ds.join(' '), viewBox: box };
}

/** Reads a mesh with @flecker/std/sources/mesh, loaded the first time a scene names one. */
async function mesh(url: string): Promise<Source> {
  let m: typeof import('./sources-mesh.js');
  try {
    m = await import('./sources-mesh.js');
  } catch (e) {
    throw new Error(
      `${url}: @flecker/std/sources/mesh could not be loaded: ${(e as Error).message}`,
    );
  }
  return m.loadMesh(url);
}

/**
 * Load every image, SVG file and glTF mesh a scene's sources name, so `std/imagePoints`,
 * `std/pathPoints` and `std/meshPoints` can sample them (FR-106, FR-108, ADR-0038, ADR-0043). Each URL is fetched and decoded once
 * and kept for the page's life; one that failed is tried again on the next call. Takes a
 * scene or a JSON scene; await it before `mount` or `setScene`. Never rejects: it resolves
 * to the sources that failed, and the player reports each as an `error` with the
 * attribute's path. In Node it does nothing.
 *
 * @example
 * ```ts
 * import { loadSources } from '@flecker/std/sources';
 * await loadSources(scene);
 * const player = mount(canvas, scene);
 * ```
 */
export async function loadSources(scene: unknown): Promise<SourceError[]> {
  if (typeof document === 'undefined') return [];
  const sources = store();
  const keys = findSources(scene).filter((k) => !sources.get(k) || sources.get(k)?.error);
  const done = await Promise.all(
    keys.map((key) => {
      let p = pending.get(key);
      if (!p) {
        const [kind, url] = [key.slice(0, key.indexOf(' ')), key.slice(key.indexOf(' ') + 1)];
        p = (kind === 'image' ? image(url) : kind === 'mesh' ? mesh(url) : path(url))
          .catch((e: Error): Source => ({ error: e.message }))
          .then((s) => {
            sources.set(key, s);
            pending.delete(key);
            return s;
          });
        pending.set(key, p);
      }
      return p.then((s) => ({ src: key.slice(key.indexOf(' ') + 1), message: s.error ?? '' }));
    }),
  );
  return done.filter((e) => e.message);
}
