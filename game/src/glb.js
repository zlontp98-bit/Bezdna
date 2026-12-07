import * as THREE from '../vendor/three.min.js';

// Маленький загрузчик .glb (без GLTFLoader): берёт меши, переводит их в формат игры
// (color + aFx, как part() в flora.js), чтобы модель освещалась теми же огоньками,
// что и всё в пещере. Текстура-атлас «запекается» в цвета вершин: цвет = текстура(uv) × COLOR_0.
// Материал со свечением (emissive) получает glow = 1.
// Возвращает { nodes: { имя: { geo, pos: Vector3 } }, anims: [{ name, node, times, values }] }.
const TYPES = { 5126: Float32Array, 5123: Uint16Array, 5125: Uint32Array, 5121: Uint8Array };
const SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };

function readAcc(j, bin, i) {
  const a = j.accessors[i], v = j.bufferViews[a.bufferView], T = TYPES[a.componentType], n = SIZE[a.type];
  const off = (v.byteOffset || 0) + (a.byteOffset || 0);
  let arr = new T(bin.buffer, bin.byteOffset + off, a.count * n);
  if (a.normalized) { const max = a.componentType === 5123 ? 65535 : 255; arr = Float32Array.from(arr, (x) => x / max); }
  return arr;
}

async function imagePixels(j, bin, idx) {
  const im = j.images[idx], v = j.bufferViews[im.bufferView];
  const blob = new Blob([bin.subarray(v.byteOffset || 0, (v.byteOffset || 0) + v.byteLength)], { type: im.mimeType });
  const bmp = await createImageBitmap(blob);
  const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
  const g = c.getContext('2d'); g.drawImage(bmp, 0, 0);
  return { w: c.width, h: c.height, d: g.getImageData(0, 0, c.width, c.height).data };
}

export async function loadGLB(url) {
  const buf = new Uint8Array(await (await fetch(url)).arrayBuffer());
  const dv = new DataView(buf.buffer);
  const jl = dv.getUint32(12, true);
  const j = JSON.parse(new TextDecoder().decode(buf.subarray(20, 20 + jl)));
  const bl = dv.getUint32(20 + jl, true), bin = buf.subarray(28 + jl, 28 + jl + bl);
  const tex = j.images && j.images.length ? await imagePixels(j, bin, 0) : null;
  const nodes = {};
  for (const nd of j.nodes) {
    if (nd.mesh == null) continue;
    const parts = [];
    for (const p of j.meshes[nd.mesh].primitives) {
      const mat = j.materials[p.material] || {}, pbr = mat.pbrMetallicRoughness || {};
      const glow = mat.emissiveFactor ? 1 : 0, base = pbr.baseColorFactor || [1, 1, 1, 1];
      const P = readAcc(j, bin, p.attributes.POSITION), N = readAcc(j, bin, p.attributes.NORMAL);
      const UV = p.attributes.TEXCOORD_0 != null ? readAcc(j, bin, p.attributes.TEXCOORD_0) : null;
      const C = p.attributes.COLOR_0 != null ? readAcc(j, bin, p.attributes.COLOR_0) : null, cs = C ? C.length / (P.length / 3) : 0;
      const I = p.indices != null ? readAcc(j, bin, p.indices) : null;
      const n = P.length / 3, col = new Float32Array(n * 3), fx = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        let r = base[0], g = base[1], b = base[2];
        if (tex && UV && pbr.baseColorTexture) {
          const u = ((UV[i * 2] % 1) + 1) % 1, v = ((UV[i * 2 + 1] % 1) + 1) % 1;
          const k = (Math.min(tex.h - 1, (v * tex.h) | 0) * tex.w + Math.min(tex.w - 1, (u * tex.w) | 0)) * 4;
          // sRGB → линейный, как цвета в part()
          r *= (tex.d[k] / 255) ** 2.2; g *= (tex.d[k + 1] / 255) ** 2.2; b *= (tex.d[k + 2] / 255) ** 2.2;
        }
        if (C) { r *= C[i * cs]; g *= C[i * cs + 1]; b *= C[i * cs + 2]; }
        col[i * 3] = r; col[i * 3 + 1] = g; col[i * 3 + 2] = b; fx[i * 3] = glow;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(P), 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(Float32Array.from(N), 3));
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      geo.setAttribute('aFx', new THREE.BufferAttribute(fx, 3));
      if (UV) geo.setAttribute('uv', new THREE.BufferAttribute(Float32Array.from(UV), 2));
      if (I) geo.setIndex(new THREE.BufferAttribute(Uint32Array.from(I), 1));
      parts.push(geo.index ? geo.toNonIndexed() : geo);
    }
    const t = nd.translation || [0, 0, 0];
    nodes[nd.name] = { parts, pos: new THREE.Vector3(t[0], t[1], t[2]) };
  }
  const anims = (j.animations || []).map((a) => {
    const ch = a.channels[0], s = a.samplers[ch.sampler];
    return { name: a.name, node: j.nodes[ch.target.node].name, path: ch.target.path, times: readAcc(j, bin, s.input), values: readAcc(j, bin, s.output) };
  });
  return { nodes, anims };
}
