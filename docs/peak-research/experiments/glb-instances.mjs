// Читает GLB (EXT_meshopt_compression + EXT_mesh_gpu_instancing) и пишет JSON с размерами и ориентацией каждого экземпляра.
// Нужен пакет meshoptimizer (npm i meshoptimizer). Запуск: node glb-instances.mjs <файл.glb> <выход.json>
// Игровые файлы PEAK в репозиторий не класть.
import fs from 'fs';
import { MeshoptDecoder } from 'meshoptimizer';
await MeshoptDecoder.ready;
const buf = fs.readFileSync(process.argv[2]);
const jl = buf.readUInt32LE(12); const j = JSON.parse(buf.slice(20, 20 + jl).toString());
const binStart = 20 + jl + 8; const bin = buf.slice(binStart);
const views = j.bufferViews.map((bv) => {
  const e = bv.extensions && bv.extensions.EXT_meshopt_compression;
  if (!e) return bin.slice(bv.byteOffset || 0, (bv.byteOffset || 0) + bv.byteLength);
  const src = bin.slice(e.byteOffset || 0, (e.byteOffset || 0) + e.byteLength);
  const out = new Uint8Array(e.count * e.byteStride);
  MeshoptDecoder.decodeGltfBuffer(out, e.count, e.byteStride, new Uint8Array(src), e.mode, e.filter || 'NONE');
  return Buffer.from(out);
});
const CT = { 5126: ['readFloatLE', 4, 1], 5122: ['readInt16LE', 2, 32767], 5123: ['readUInt16LE', 2, 65535], 5120: ['readInt8', 1, 127], 5121: ['readUInt8', 1, 255] };
const N = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
function acc(i) {
  const a = j.accessors[i], v = views[a.bufferView], [fn, sz, nm] = CT[a.componentType], n = N[a.type];
  const stride = j.bufferViews[a.bufferView].byteStride || (j.bufferViews[a.bufferView].extensions?.EXT_meshopt_compression?.byteStride) || sz * n;
  const out = [];
  for (let k = 0; k < a.count; k++) { const r = []; for (let c = 0; c < n; c++) { let x = v[fn]((a.byteOffset || 0) + k * stride + c * sz); if (a.normalized) x = Math.max(x / nm, -1); r.push(x); } out.push(r); }
  return out;
}
function rot(q, p) { const [x, y, z, w] = q, [px, py, pz] = p; const ix = w*px + y*pz - z*py, iy = w*py + z*px - x*pz, iz = w*pz + x*py - y*px, iw = -x*px - y*py - z*pz; return [ix*w + iw*-x + iy*-z - iz*-y, iy*w + iw*-y + iz*-x - ix*-z, iz*w + iw*-z + ix*-y - iy*-x]; }
const rows = [];
j.nodes.forEach((nd) => {
  if (nd.mesh === undefined || !/LOD_0$/.test(nd.name || '') && /LOD_\d$/.test(nd.name || '')) return;
  const m = j.meshes[nd.mesh], prim = m.primitives[0], pa = j.accessors[prim.attributes.POSITION];
  const mat = j.materials?.[prim.material]?.name || '?';
  const dq = pa.normalized ? (CT[pa.componentType][2]) : 1; const lo = pa.min.map(v=>v/dq), hi = pa.max.map(v=>v/dq), ext = [0, 1, 2].map((i) => (hi[i] - lo[i]));
  const inst = nd.extensions?.EXT_mesh_gpu_instancing?.attributes;
  const T = inst ? acc(inst.TRANSLATION) : [nd.translation || [0, 0, 0]];
  const R = inst && inst.ROTATION !== undefined ? acc(inst.ROTATION) : T.map(() => nd.rotation || [0, 0, 0, 1]);
  const S = inst && inst.SCALE !== undefined ? acc(inst.SCALE) : T.map(() => nd.scale || [1, 1, 1]);
  T.forEach((t, k) => {
    const s = S[k], e = ext.map((x, i) => x * Math.abs(s[i]));
    // principal axes in world
    const ax = [[1,0,0],[0,1,0],[0,0,1]].map((u) => rot(R[k], u));
    const order = [0,1,2].sort((a,b)=>e[b]-e[a]);
    const long = ax[order[0]], thin = ax[order[2]];
    const tilt = Math.asin(Math.min(1, Math.abs(long[1]))) * 180 / Math.PI; // long axis angle to horizontal
    const faceTilt = Math.acos(Math.min(1, Math.abs(thin[1]))) * 180 / Math.PI; // 0 = flat slab (thin axis vertical)
    rows.push({ mat, name: nd.name, mesh: nd.mesh, inst: !!inst, x: t[0], y: t[1], z: t[2], L: e[order[0]], M: e[order[1]], Tn: e[order[2]], tilt, faceTilt, sx: s[0], sy: s[1], sz: s[2] });
  });
});
fs.writeFileSync(process.argv[3], JSON.stringify(rows));
console.log('rows', rows.length);
