// src/sources/mesh.ts
var fail = (why) => {
  throw new Error(`glTF: ${why}`);
};
var READ = {
  5121: [1, (v, at) => v.getUint8(at)],
  5123: [2, (v, at) => v.getUint16(at, true)],
  5125: [4, (v, at) => v.getUint32(at, true)],
  5126: [4, (v, at) => v.getFloat32(at, true)]
};
function read(g, buffers, i, size) {
  const a = g.accessors?.[i] ?? fail(`no accessor ${i}`);
  if (a.sparse) fail("sparse accessors are not supported");
  const [bytes, get] = READ[a.componentType] ?? fail(`accessor ${i} has an unsupported type`);
  if ((a.type === "VEC3" ? 3 : a.type === "SCALAR" ? 1 : 0) !== size)
    fail(`accessor ${i} is ${a.type}`);
  const bv = g.bufferViews?.[a.bufferView ?? -1] ?? fail(`accessor ${i} has no data`);
  const buf = buffers[bv.buffer] ?? fail(`no buffer ${bv.buffer}`);
  const stride = bv.byteStride || bytes * size;
  const start = (bv.byteOffset ?? 0) + (a.byteOffset ?? 0);
  const end = a.count ? start + (a.count - 1) * stride + bytes * size : start;
  if (end > buf.length || end - (bv.byteOffset ?? 0) > bv.byteLength)
    fail(`accessor ${i} runs past its buffer`);
  const view = new DataView(buf.buffer, buf.byteOffset + start);
  const out = new Float64Array(a.count * size);
  for (let k = 0; k < a.count; k++)
    for (let c = 0; c < size; c++) out[k * size + c] = get(view, k * stride + c * bytes);
  return out;
}
function local(n) {
  if (n.matrix) return n.matrix;
  const [x, y, z, w] = n.rotation ?? [0, 0, 0, 1];
  const [sx, sy, sz] = n.scale ?? [1, 1, 1];
  const [tx, ty, tz] = n.translation ?? [0, 0, 0];
  return [
    (1 - 2 * (y * y + z * z)) * sx,
    2 * (x * y + z * w) * sx,
    2 * (x * z - y * w) * sx,
    0,
    2 * (x * y - z * w) * sy,
    (1 - 2 * (x * x + z * z)) * sy,
    2 * (y * z + x * w) * sy,
    0,
    2 * (x * z + y * w) * sz,
    2 * (y * z - x * w) * sz,
    (1 - 2 * (x * x + y * y)) * sz,
    0,
    tx,
    ty,
    tz,
    1
  ];
}
function mul(a, b) {
  const o = [];
  for (let j = 0; j < 4; j++)
    for (let i = 0; i < 4; i++) {
      let s = 0;
      for (let k = 0; k < 4; k++) s += a[k * 4 + i] * b[j * 4 + k];
      o[j * 4 + i] = s;
    }
  return o;
}
function dataUri(uri) {
  const m = /^data:[^,]*;base64,(.*)$/.exec(uri ?? "");
  if (!m)
    return fail(
      uri ? "a buffer is a separate file; embed it or export .glb" : "a buffer has no data"
    );
  return Uint8Array.from(atob(m[1]), (c) => c.charCodeAt(0));
}
function glb(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 12 || v.getUint32(0, true) !== 1179937895) return null;
  let json;
  let bin;
  for (let at = 12; at + 8 <= bytes.length; ) {
    const len = v.getUint32(at, true);
    const body = bytes.subarray(at + 8, at + 8 + len);
    if (body.length < len) fail("the .glb is cut short");
    const type = v.getUint32(at + 4, true);
    if (type === 1313821514) json = JSON.parse(new TextDecoder().decode(body));
    else if (type === 5130562) bin = body;
    at += 8 + len;
  }
  return { json: json ?? fail("the .glb has no JSON chunk"), bin };
}
function readGltf(bytes) {
  let file;
  try {
    file = glb(bytes) ?? { json: JSON.parse(new TextDecoder().decode(bytes)) };
  } catch (e) {
    throw e.message.startsWith("glTF:") ? e : new Error("glTF: not a glTF file");
  }
  const g = file.json;
  if (typeof g !== "object" || !g) return fail("not a glTF file");
  if (g.extensionsRequired?.length)
    fail(`needs ${g.extensionsRequired.join(", ")}, which is not supported`);
  const buffers = (g.buffers ?? []).map(
    (b, i) => i === 0 && file.bin && b.uri === void 0 ? file.bin : dataUri(b.uri)
  );
  const out = [];
  const visit = (ni, parent, depth) => {
    const node = g.nodes?.[ni] ?? fail(`no node ${ni}`);
    if (depth > 64) fail("the node tree is too deep");
    const m = mul(parent, local(node));
    const det = m[0] * (m[5] * m[10] - m[6] * m[9]) - m[4] * (m[1] * m[10] - m[2] * m[9]) + m[8] * (m[1] * m[6] - m[2] * m[5]);
    const mesh = node.mesh === void 0 ? void 0 : g.meshes?.[node.mesh] ?? fail(`no mesh ${node.mesh}`);
    for (const prim of mesh?.primitives ?? []) {
      if ((prim.mode ?? 4) !== 4 || prim.attributes.POSITION === void 0) continue;
      if (g.accessors?.[prim.attributes.POSITION]?.componentType !== 5126)
        fail("positions must be floats");
      const pos = read(g, buffers, prim.attributes.POSITION, 3);
      const idx = prim.indices === void 0 ? void 0 : read(g, buffers, prim.indices, 1);
      const count = idx ? idx.length : pos.length / 3;
      for (let k = 0; k < count - count % 3; k++) {
        const c = det < 0 && k % 3 ? k + (k % 3 === 1 ? 1 : -1) : k;
        const v = idx ? idx[c] : c;
        if (v * 3 >= pos.length) fail("an index points past the positions");
        const x = pos[v * 3];
        const y = pos[v * 3 + 1];
        const z = pos[v * 3 + 2];
        for (let r = 0; r < 3; r++)
          out.push(
            m[r] * x + m[4 + r] * y + m[8 + r] * z + m[12 + r]
          );
      }
    }
    for (const c of node.children ?? []) visit(c, m, depth + 1);
  };
  const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  for (const r of g.scenes?.[g.scene ?? 0]?.nodes ?? []) visit(r, I, 0);
  if (!out.length) fail("no triangles in the default scene");
  return new Float32Array(out);
}
function prepareMesh(world) {
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < world.length; i++) {
    const a = i % 3;
    lo[a] = Math.min(lo[a], world[i]);
    hi[a] = Math.max(hi[a], world[i]);
  }
  const ext = hi.map((h, a) => h - lo[a]);
  const unit = ext[1] || Math.max(...ext) || 1;
  const tris = new Float32Array(world.length);
  for (let i = 0; i < world.length; i++) {
    const a = i % 3;
    tris[i] = (world[i] - (lo[a] + hi[a]) / 2) / unit;
  }
  const n = tris.length / 9;
  const normals = new Float32Array(n * 3);
  const cdf = new Float64Array(n);
  let total = 0;
  for (let t = 0; t < n; t++) {
    const o = t * 9;
    const e = [3, 4, 5, 6, 7, 8].map(
      (k) => tris[o + k] - tris[o + k % 3]
    );
    const [ux, uy, uz, vx, vy, vz] = e;
    const cx = uy * vz - uz * vy;
    const cy = uz * vx - ux * vz;
    const cz = ux * vy - uy * vx;
    const len = Math.hypot(cx, cy, cz);
    total += len / 2;
    cdf[t] = total;
    normals.set(len ? [cx / len, cy / len, cz / len] : [0, 0, 1], t * 3);
  }
  return { tris, normals, cdf };
}

// src/sources-mesh.ts
async function loadMesh(url) {
  try {
    let res;
    try {
      res = await fetch(url, { mode: "cors" });
    } catch {
      throw new Error("could not be fetched: it needs the same origin or CORS");
    }
    if (!res.ok) throw new Error(`could not be loaded: HTTP ${res.status}`);
    return { mesh: prepareMesh(readGltf(new Uint8Array(await res.arrayBuffer()))) };
  } catch (e) {
    return { error: `${url}: ${e.message}` };
  }
}
export {
  loadMesh
};
//# sourceMappingURL=sources-mesh.js.map