// Writes an original glTF model for the mesh examples (M13, ADR-0043): a spiral seashell, a
// tube swept along a growing helix, so its whorls widen as they wind down, with the opening
// left open. Pure geometry, no randomness: the same file every run.
// Usage: node tools/make-mesh.mjs [out.glb]   (default examples/m7/seashell.glb)
import { writeFileSync } from 'node:fs';

/** The shell as positions and triangle indices: `turns` whorls, `rings` × `sides` vertices. */
export function seashell({ turns = 3.2, rings = 200, sides = 24, growth = 0.16 } = {}) {
  const pos = [];
  const idx = [];
  for (let i = 0; i < rings; i++) {
    const t = i / (rings - 1);
    const theta = t * turns * 2 * Math.PI;
    const g = Math.exp(growth * theta); // grows by e^(2π·growth) a turn
    const R = 0.9 * g; // distance of the tube's centre from the axis
    const rho = 0.55 * g; // the tube's radius
    const y = -1.1 * g; // whorls descend as they grow
    const c = [R * Math.cos(theta), y, R * Math.sin(theta)];
    // A frame around the tube: outward from the axis, and up the axis.
    const out = [Math.cos(theta), 0, Math.sin(theta)];
    const up = [0, 1, 0];
    for (let j = 0; j < sides; j++) {
      const phi = (j / sides) * 2 * Math.PI;
      // A slightly flattened section, wider than tall, as shells' whorls are.
      const a = 1.15 * rho * Math.cos(phi);
      const b = rho * Math.sin(phi);
      pos.push(
        c[0] + a * out[0] + b * up[0],
        c[1] + a * out[1] + b * up[1],
        c[2] + a * out[2] + b * up[2],
      );
    }
  }
  for (let i = 0; i + 1 < rings; i++)
    for (let j = 0; j < sides; j++) {
      const a = i * sides + j;
      const b = i * sides + ((j + 1) % sides);
      const c = a + sides;
      const d = b + sides;
      idx.push(a, c, b, b, c, d);
    }
  return { pos: new Float32Array(pos), idx: new Uint16Array(idx) };
}

/** A .glb holding one indexed triangle mesh. */
export function toGlb({ pos, idx }) {
  const pad4 = (n) => (4 - (n % 4)) % 4;
  const posBytes = new Uint8Array(pos.buffer, pos.byteOffset, pos.byteLength);
  const idxBytes = new Uint8Array(idx.buffer, idx.byteOffset, idx.byteLength);
  const bin = new Uint8Array(posBytes.length + idxBytes.length + pad4(idxBytes.length));
  bin.set(posBytes);
  bin.set(idxBytes, posBytes.length);
  const min = [0, 1, 2].map((a) => Math.min(...pos.filter((_, i) => i % 3 === a)));
  const max = [0, 1, 2].map((a) => Math.max(...pos.filter((_, i) => i % 3 === a)));
  const json = {
    asset: { version: '2.0', generator: 'flecker tools/make-mesh.mjs' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, name: 'seashell' }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }],
    buffers: [{ byteLength: bin.length }],
    bufferViews: [
      { buffer: 0, byteLength: posBytes.length, target: 34962 },
      { buffer: 0, byteOffset: posBytes.length, byteLength: idxBytes.length, target: 34963 },
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count: pos.length / 3, type: 'VEC3', min, max },
      { bufferView: 1, componentType: 5123, count: idx.length, type: 'SCALAR' },
    ],
  };
  let text = JSON.stringify(json);
  text += ' '.repeat(pad4(text.length));
  const js = new TextEncoder().encode(text);
  const out = new Uint8Array(12 + 8 + js.length + 8 + bin.length);
  const v = new DataView(out.buffer);
  v.setUint32(0, 0x46546c67, true); // glTF
  v.setUint32(4, 2, true);
  v.setUint32(8, out.length, true);
  v.setUint32(12, js.length, true);
  v.setUint32(16, 0x4e4f534a, true); // JSON
  out.set(js, 20);
  v.setUint32(20 + js.length, bin.length, true);
  v.setUint32(24 + js.length, 0x004e4942, true); // BIN
  out.set(bin, 28 + js.length);
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const file = process.argv[2] ?? 'examples/m7/seashell.glb';
  const glb = toGlb(seashell());
  writeFileSync(file, glb);
  console.log(`${file}: ${glb.length} bytes`);
}
