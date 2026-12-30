import * as THREE from '../vendor/three.min.js';

// Одинаковые вершины — один раз. Детали моделей складываются россыпью треугольников, и видеокарта заново считала
// каждую общую вершину: у топора 28 тысяч вместо 5. Треугольники, их порядок и картинка те же до последнего бита.
export function weld(g) {
  const at = Object.values(g.attributes), n = g.attributes.position.count;
  if (g.index || at.some((a) => !(a.array instanceof Float32Array) || a.count !== n || a.isInstancedBufferAttribute)) return g;
  const bits = at.map((a) => [new Uint32Array(a.array.buffer, a.array.byteOffset, a.array.length), a.itemSize]);
  let size = 64; while (size < n * 2) size *= 2;
  const table = new Int32Array(size).fill(-1), first = new Uint32Array(n), index = new Uint32Array(n);
  let m = 0;
  for (let i = 0; i < n; i++) {
    let h = 2166136261;
    for (const [b, k] of bits) for (let j = i * k, e = j + k; j < e; j++) { h = Math.imul(h ^ b[j], 16777619); h ^= h >>> 15; }
    let at = h & (size - 1);
    for (;; at = (at + 1) & (size - 1)) {
      const q = table[at];
      if (q < 0) { table[at] = m; first[m] = i; index[i] = m++; break; }
      const f = first[q];
      let same = true;
      for (const [b, k] of bits) for (let j = 0; j < k && same; j++) same = b[f * k + j] === b[i * k + j];
      if (same) { index[i] = q; break; }
    }
  }
  if (m > n * 0.8) return g;   // общих почти нет: указатели стоили бы дороже
  for (const k in g.attributes) {
    const a = g.attributes[k], z = a.itemSize, out = new Float32Array(m * z);
    for (let i = 0; i < m; i++) for (let j = 0; j < z; j++) out[i * z + j] = a.array[first[i] * z + j];
    g.setAttribute(k, new THREE.BufferAttribute(out, z, a.normalized));
  }
  g.setIndex(new THREE.BufferAttribute(m < 65536 ? new Uint16Array(index) : index, 1));
  return g;
}
