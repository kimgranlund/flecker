// src/sources/cache.ts
var SVG_PX = 1024;
function store() {
  const g = globalThis;
  const key = /* @__PURE__ */ Symbol.for("pp.std.sources");
  let m = g[key];
  if (!m) {
    m = /* @__PURE__ */ new Map();
    g[key] = m;
  }
  return m;
}

// src/sources/walk.ts
function findSources(scene) {
  const keys = /* @__PURE__ */ new Set();
  const seen = /* @__PURE__ */ new Set();
  const visit = (o) => {
    if (!o || typeof o !== "object" || seen.has(o) || ArrayBuffer.isView(o)) return;
    seen.add(o);
    const r = o;
    const src = r.params?.src;
    if (typeof src === "string" && src) {
      if (r.name === "std/imagePoints") keys.add(`image ${src}`);
      else if (r.name === "std/pathPoints") keys.add(`path ${src}`);
      else if (r.name === "std/meshPoints" || r.name === "std/meshNormals") keys.add(`mesh ${src}`);
    }
    for (const v of Object.values(o)) visit(v);
  };
  visit(scene);
  return [...keys];
}

// src/sources.ts
var pending = /* @__PURE__ */ new Map();
async function text(url) {
  let res;
  try {
    res = await fetch(url, { mode: "cors" });
  } catch {
    throw new Error(`${url} could not be fetched: it needs the same origin or CORS`);
  }
  if (!res.ok) throw new Error(`${url} could not be loaded: HTTP ${res.status}`);
  return res.text();
}
function svgRoot(url, src) {
  const doc = new DOMParser().parseFromString(src, "image/svg+xml");
  const root = doc.documentElement;
  if (root.nodeName !== "svg" || doc.querySelector("parsererror"))
    throw new Error(`${url} is not an SVG document`);
  return root;
}
function viewBox(url, root) {
  const n = (a) => Number.parseFloat(root.getAttribute(a) ?? "");
  const vb = (root.getAttribute("viewBox") ?? "").trim().split(/[\s,]+/).map(Number);
  const box = vb.length === 4 ? vb : [0, 0, n("width"), n("height")];
  if (!box.every(Number.isFinite) || !(box[2] > 0 && box[3] > 0))
    throw new Error(`${url} needs a viewBox, or a width and height`);
  return box;
}
async function image(url) {
  let at = url;
  if (/\.svg(?:[?#]|$)/i.test(url) || url.startsWith("data:image/svg+xml")) {
    const root = svgRoot(url, await text(url));
    const [, , w, h] = viewBox(url, root);
    const s = SVG_PX / Math.max(w, h);
    root.setAttribute("width", String(Math.round(w * s)));
    root.setAttribute("height", String(Math.round(h * s)));
    const xml = new XMLSerializer().serializeToString(root);
    at = URL.createObjectURL(new Blob([xml], { type: "image/svg+xml" }));
  }
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.src = at;
  try {
    await img.decode();
  } catch {
    throw new Error(
      `${url} could not be decoded: missing, not an image, or another origin without CORS`
    );
  } finally {
    if (at !== url) URL.revokeObjectURL(at);
  }
  return { img };
}
var num = (e, a) => Number.parseFloat(e.getAttribute(a) ?? "") || 0;
function shapeD(e) {
  const g = (a) => num(e, a);
  switch (e.localName) {
    case "path":
      return e.getAttribute("d") ?? "";
    case "line":
      return `M${g("x1")} ${g("y1")}L${g("x2")} ${g("y2")}`;
    case "polyline":
    case "polygon":
      return `M${e.getAttribute("points") ?? ""}${e.localName === "polygon" ? "Z" : ""}`;
    case "rect": {
      const [x, y, w, h] = [g("x"), g("y"), g("width"), g("height")];
      const rx = Math.min(g("rx") || g("ry"), w / 2);
      const ry = Math.min(g("ry") || g("rx"), h / 2);
      if (!rx || !ry) return `M${x} ${y}h${w}v${h}h${-w}Z`;
      const a = (dx, dy) => `a${rx} ${ry} 0 0 1 ${dx} ${dy}`;
      return `M${x + rx} ${y}h${w - 2 * rx}${a(rx, ry)}v${h - 2 * ry}${a(-rx, ry)}h${2 * rx - w}${a(-rx, -ry)}v${2 * ry - h}${a(rx, -ry)}Z`;
    }
    default: {
      const rx = e.localName === "circle" ? g("r") : g("rx");
      const ry = e.localName === "circle" ? rx : g("ry");
      const [cx, cy] = [g("cx"), g("cy")];
      return `M${cx - rx} ${cy}a${rx} ${ry} 0 1 0 ${2 * rx} 0a${rx} ${ry} 0 1 0 ${-2 * rx} 0Z`;
    }
  }
}
async function path(url) {
  const root = svgRoot(url, await text(url));
  const box = viewBox(url, root);
  const ds = [];
  for (const e of root.querySelectorAll("path,line,polyline,polygon,rect,circle,ellipse")) {
    if (e.closest("defs,clipPath,mask,marker,pattern,symbol")) continue;
    for (let a = e; a; a = a.parentElement)
      if (a.hasAttribute("transform")) {
        const id = a.id ? `#${a.id}` : `<${a.localName}>`;
        throw new Error(`${url}: ${id} has a transform; flatten transforms in the editor first`);
      }
    ds.push(shapeD(e));
  }
  return { d: ds.join(" "), viewBox: box };
}
async function mesh(url) {
  let m;
  try {
    m = await import("./sources-mesh.js");
  } catch (e) {
    throw new Error(
      `${url}: @flecker/std/sources/mesh could not be loaded: ${e.message}`
    );
  }
  return m.loadMesh(url);
}
async function loadSources(scene) {
  if (typeof document === "undefined") return [];
  const sources = store();
  const keys = findSources(scene).filter((k) => !sources.get(k) || sources.get(k)?.error);
  const done = await Promise.all(
    keys.map((key) => {
      let p = pending.get(key);
      if (!p) {
        const [kind, url] = [key.slice(0, key.indexOf(" ")), key.slice(key.indexOf(" ") + 1)];
        p = (kind === "image" ? image(url) : kind === "mesh" ? mesh(url) : path(url)).catch((e) => ({ error: e.message })).then((s) => {
          sources.set(key, s);
          pending.delete(key);
          return s;
        });
        pending.set(key, p);
      }
      return p.then((s) => ({ src: key.slice(key.indexOf(" ") + 1), message: s.error ?? "" }));
    })
  );
  return done.filter((e) => e.message);
}
export {
  loadSources
};
//# sourceMappingURL=sources.js.map