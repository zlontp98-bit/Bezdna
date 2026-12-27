import * as THREE from '../vendor/three.min.js';
import { LITE } from './shaders.js';

// Рука от первого лица одной гладкой «кожей»: форма задана расстояниями до капсул, слитых мягко,
// из неё один раз при загрузке строится сетка, дальше её гнут кости. Швов между пальцами, ладонью
// и предплечьем нет. Своя система: запястье в (0,0,0), пальцы вдоль +y, ладонь смотрит в −z,
// большой палец у правой руки в сторону −x.
export const ARM = 0.35;
const X = [-0.0315, 0, 0.0305], BASE = 0.082, L1 = [0.038, 0.042, 0.035], L2 = [0.028, 0.031, 0.026], R = [0.0155, 0.0165, 0.015];
const SPREAD = [-0.13, 0, 0.14];
const T0 = [-0.031, 0.026, -0.006], TD = [-0.74, 0.62, -0.26], TL = [0.034, 0.026], TR = 0.0165;
const { hypot, max, min, sin, cos, abs } = Math;
const smin = (a, b, k) => { const h = max(k - abs(a - b), 0) / k; return min(a, b) - h * h * k * 0.25; };
const capsule = (p, a, b, r0, r1) => {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], q = [p[0] - a[0], p[1] - a[1], p[2] - a[2]];
  const t = max(0, min(1, (q[0] * d[0] + q[1] * d[1] + q[2] * d[2]) / (d[0] ** 2 + d[1] ** 2 + d[2] ** 2)));
  return hypot(q[0] - d[0] * t, q[1] - d[1] * t, q[2] - d[2] * t) - (r0 + (r1 - r0) * t);
};
const joint = X.map((x, i) => [x + sin(SPREAD[i]) * L1[i], BASE + cos(SPREAD[i]) * L1[i], 0]);
const tip = X.map((x, i) => [x + sin(SPREAD[i]) * (L1[i] + L2[i]), BASE + cos(SPREAD[i]) * (L1[i] + L2[i]), 0]);
const tl = hypot(...TD), td = TD.map((v) => v / tl);
const tj = T0.map((v, k) => v + td[k] * TL[0]), tt = T0.map((v, k) => v + td[k] * (TL[0] + TL[1]));
const finger = (p, i) => capsule(p, [X[i], BASE - 0.02, 0], tip[i], R[i], R[i] * 0.93);
const thumb = (p) => capsule(p, T0, tt, TR * 1.1, TR * 0.92);
function palm(p) {
  const r = 0.019, q = [abs(p[0]) - (0.044 - r) + max(0, 0.045 - p[1]) * 0.16, abs(p[1] - 0.046) - (0.043 - r), abs(p[2]) - (0.0225 - r)];
  return hypot(max(q[0], 0), max(q[1], 0), max(q[2], 0)) + min(max(...q), 0) - r;
}
const arm = (p) => capsule(p, [0, 0.012, 0], [0, -ARM, 0], 0.0265, 0.039);
function field(p) {
  const body = smin(palm(p), arm(p), 0.035);
  let d = body;
  for (let i = 0; i < 3; i++) d = min(d, smin(body, finger(p, i), 0.012));
  return min(d, smin(body, thumb(p), 0.022));
}

// Сетка по полю расстояний: вершина в каждой ячейке, где поверхность пересекает рёбра.
function net() {
  const s = LITE ? 0.0062 : 0.005, lo = [-0.104, -ARM - 0.045, -0.046], hi = [0.066, 0.18, 0.046];
  const n = lo.map((v, k) => Math.ceil((hi[k] - v) / s) + 1), id = (i, j, k) => (k * n[1] + j) * n[0] + i;
  const f = new Float32Array(n[0] * n[1] * n[2]);
  for (let k = 0; k < n[2]; k++) for (let j = 0; j < n[1]; j++) for (let i = 0; i < n[0]; i++) f[id(i, j, k)] = field([lo[0] + i * s, lo[1] + j * s, lo[2] + k * s]);
  const cell = new Int32Array(f.length).fill(-1), pos = [], index = [];
  for (let k = 0; k < n[2] - 1; k++) for (let j = 0; j < n[1] - 1; j++) for (let i = 0; i < n[0] - 1; i++) {
    let c = 0, x = 0, y = 0, z = 0;
    for (let e = 0; e < 12; e++) {
      const ax = e >> 2, u = e & 1, v = (e >> 1) & 1, a = [0, 0, 0];
      a[(ax + 1) % 3] = u; a[(ax + 2) % 3] = v;
      const b = a.slice(); b[ax] = 1;
      const fa = f[id(i + a[0], j + a[1], k + a[2])], fb = f[id(i + b[0], j + b[1], k + b[2])];
      if (fa < 0 === fb < 0) continue;
      a[ax] = fa / (fa - fb);
      x += a[0]; y += a[1]; z += a[2]; c++;
    }
    if (!c) continue;
    cell[id(i, j, k)] = pos.length / 3;
    pos.push(lo[0] + (i + x / c) * s, lo[1] + (j + y / c) * s, lo[2] + (k + z / c) * s);
  }
  const step = [1, n[0], n[0] * n[1]];
  for (let k = 1; k < n[2] - 1; k++) for (let j = 1; j < n[1] - 1; j++) for (let i = 1; i < n[0] - 1; i++) for (let ax = 0; ax < 3; ax++) {
    const o = id(i, j, k), a = f[o] < 0;
    if (a === f[o + step[ax]] < 0) continue;
    const u = step[(ax + 1) % 3], v = step[(ax + 2) % 3], q = [cell[o - u - v], cell[o - v], cell[o], cell[o - u]];
    if (a) index.push(q[0], q[1], q[2], q[0], q[2], q[3]); else index.push(q[0], q[2], q[1], q[0], q[3], q[2]);
  }
  return { pos, index };
}

const step = (a, b, x) => { const t = max(0, min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// Кости: 0 ладонь, 1–3 пальцы, 4–6 их концы, 7 большой палец, 8 его конец, 9 предплечье.
function weights(p) {
  const fd = [0, 1, 2].map((i) => finger(p, i)), i = fd.indexOf(min(...fd)), th = thumb(p);
  if (p[1] < 0.028 && th > 0.012) { const w = step(-0.045, 0.028, p[1]); return [0, 9, w, 1 - w]; }
  if (th < min(fd[i], palm(p) + 0.004) || (th < 0.004 && p[0] < -0.05 && p[1] < 0.08)) {
    const t = (p[0] - T0[0]) * td[0] + (p[1] - T0[1]) * td[1] + (p[2] - T0[2]) * td[2];
    if (t < TL[0] - 0.009) { const w = step(-0.004, 0.02, t); return [0, 7, 1 - w, w]; }
    const w = step(TL[0] - 0.009, TL[0] + 0.009, t); return [7, 8, 1 - w, w];
  }
  const t = p[1] - BASE;
  if (t < L1[i] - 0.01) { const w = step(-0.012, 0.01, t); return [0, 1 + i, 1 - w, w]; }
  const w = step(L1[i] - 0.01, L1[i] + 0.01, t); return [1 + i, 4 + i, 1 - w, w];
}

let base = null;
export function buildHand(material, side) {
  base ??= net();
  const m = side > 0 ? 1 : -1, { pos, index } = base, n = pos.length / 3;
  const P = new Float32Array(n * 3), N = new Float32Array(n * 3), C = new Float32Array(n * 3).fill(1), G = new Float32Array(n).fill(0.12), S = new Uint16Array(n * 4), W = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const p = [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]], e = 0.0018;
    const g = [0, 1, 2].map((k) => { const a = p.slice(), b = p.slice(); a[k] += e; b[k] -= e; return field(a) - field(b); }), l = hypot(...g) || 1;
    P.set([m * p[0], p[1], p[2]], i * 3); N.set([(m * g[0]) / l, g[1] / l, g[2] / l], i * 3);
    // кончики пальцев и костяшки чуть теплее, складки темнее
    const f = field([p[0] + (g[0] / l) * 0.007, p[1] + (g[1] / l) * 0.007, p[2] + (g[2] / l) * 0.007]) / 0.007;
    const ao = 0.72 + 0.28 * max(0, min(1, f)), warm = step(0.115, 0.165, p[1]) * 0.1;
    C.set([ao * (1 + warm * 0.4), ao * (1 - warm * 0.55), ao * (1 - warm * 0.4)], i * 3);
    const [a, b, u, v] = weights(p);
    S.set([a, b, 0, 0], i * 4); W.set([u, v, 0, 0], i * 4);
  }
  const g = new THREE.BufferGeometry();
  for (const [name, a, k] of [['position', P, 3], ['normal', N, 3], ['color', C, 3], ['aGloss', G, 1], ['aFx', new Float32Array(n * 3), 3], ['skinWeight', W, 4]]) g.setAttribute(name, new THREE.BufferAttribute(a, k));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(S, 4));
  const idx = index.slice();
  if (m < 0) for (let i = 0; i < idx.length; i += 3) [idx[i], idx[i + 1]] = [idx[i + 1], idx[i]];
  g.setIndex(idx);
  const bones = Array.from({ length: 10 }, () => new THREE.Bone());
  const at = (b, parent, p) => { bones[b].position.set(m * p[0], p[1], p[2]); bones[parent].add(bones[b]); };
  for (let i = 0; i < 3; i++) { at(1 + i, 0, [X[i], BASE, 0]); at(4 + i, 1 + i, joint[i].map((v, k) => v - [X[i], BASE, 0][k])); }
  at(7, 0, T0); at(8, 7, tj.map((v, k) => v - T0[k])); at(9, 0, [0, 0, 0]);
  const mesh = new THREE.SkinnedMesh(g, material);
  mesh.add(bones[0]);
  mesh.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(bones));
  mesh.frustumCulled = false;
  const hand = new THREE.Group();
  hand.add(mesh);
  return {
    hand, arm: bones[9],
    // c: 0 ладонь раскрыта, 1 кулак на рукояти
    curl(c) {
      for (let i = 0; i < 3; i++) {
        bones[1 + i].rotation.set(-c * 1.32 - 0.04, 0, m * SPREAD[i] * c * 0.9);
        bones[4 + i].rotation.x = -c * 1.5 - 0.06;
      }
      bones[7].rotation.set(-0.25 * c, -m * 0.95 * c, m * -0.12 * c);
      bones[8].rotation.set(-0.35 * c, -m * 0.75 * c, 0);
    },
  };
}
