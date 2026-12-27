import * as THREE from '../vendor/three.min.js';
import { LITE } from './shaders.js';

// Рука от первого лица: та же рука-варежка, что была раньше (круглая ладонь, четыре пальца, большой палец,
// манжета, предплечье конусом), но кисть вылеплена одной кожей. Раньше она была сложена из отдельных капсул,
// на сгибах торчали стыки. Форма задана расстояниями до тех же капсул, слитых мягко, сетка строится один раз.
// Своя система: запястье в (0,0,0), пальцы вдоль +y, ладонь смотрит в −z, большой палец у правой руки в сторону −x.
export const ARM = 1;                                      // предплечье длиной 1 м, вытягивается каждый кадр
export const GRIP_Y = 0.074, GRIP_Z = -0.0425, GRIP_R = 0.0215; // где в кулаке рукоять и её радиус
const X = [-0.0315, -0.0105, 0.0105, 0.031], BASE = 0.088, BZ = -0.003, R = [0.0125, 0.013, 0.0128, 0.0115];
const LEN = [[0.037, 0.029, 0.021], [0.041, 0.032, 0.023], [0.039, 0.031, 0.022], [0.032, 0.025, 0.019]];
const T0 = [-0.034, 0.03, -0.01], TL = [0.041, 0.027], TR = 0.0148;
const { hypot, max, min, sin, cos, abs, atan2, PI } = Math;
const unit = (v) => { const l = hypot(...v); return v.map((k) => k / l); };
const TD = unit([-0.76, 0.62, -0.18]);
const smin = (a, b, k) => { const h = max(k - abs(a - b), 0) / k; return min(a, b) - h * h * k * 0.25; };
const capsule = (p, a, b, r0, r1) => {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], q = [p[0] - a[0], p[1] - a[1], p[2] - a[2]];
  const t = max(0, min(1, (q[0] * d[0] + q[1] * d[1] + q[2] * d[2]) / (d[0] ** 2 + d[1] ** 2 + d[2] ** 2)));
  return hypot(q[0] - d[0] * t, q[1] - d[1] * t, q[2] - d[2] * t) - (r0 + (r1 - r0) * t);
};
// Пальцы вылеплены чуть врозь, чтобы кожа соседних не срасталась; сводят и разводят их кости.
const FAN = [0, 1, 2, 3].map((i) => (i - 1.5) * 0.19);
const on = (i, t) => [X[i] + sin(FAN[i]) * t, BASE + cos(FAN[i]) * t, BZ];
const along = (i) => LEN[i][0] + LEN[i][1] + LEN[i][2];
const finger = (p, i) => capsule(p, on(i, -0.02), on(i, along(i)), R[i] * 1.04, R[i] * 0.92);
const tt = T0.map((v, k) => v + TD[k] * (TL[0] + TL[1]));
const thumb = (p) => capsule(p, T0, tt, TR * 1.18, TR * 0.92);
const ball = (p, c, r) => { const q = [0, 1, 2].map((k) => (p[k] - c[k]) / r[k]), l = hypot(...q); return l < 1e-6 ? -min(...r) : (l * (l - 1)) / hypot(q[0] / r[0], q[1] / r[1], q[2] / r[2]); };
function palm(p) {
  // ладонь-подушка, у запястья сужается в манжету; бугор у большого пальца
  let d = smin(ball(p, [0, 0.05, 0], [0.0475, 0.057, 0.0275]), ball(p, [0, 0.074, -0.001], [0.044, 0.03, 0.0225]), 0.02);
  d = smin(d, capsule(p, [0, -0.03, 0], [0, 0.02, 0], 0.031, 0.031), 0.02);
  return smin(d, ball(p, [-0.026, 0.036, -0.012], [0.024, 0.03, 0.021]), 0.015);
}
function field(p) {
  const body = palm(p);
  let d = body;
  for (let i = 0; i < 4; i++) d = min(d, smin(body, finger(p, i), 0.009));
  return min(d, smin(body, thumb(p), 0.016));
}

// Сетка по полю расстояний: вершина в каждой ячейке, где поверхность пересекает рёбра.
function net() {
  const s = LITE ? 0.0048 : 0.0038, lo = [-0.108, -0.024, -0.042], hi = [0.074, 0.216, 0.038];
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
// Кости: 0 ладонь, 1–12 пальцы по три сустава, 13–14 большой палец.
function weights(p) {
  const fd = [0, 1, 2, 3].map((i) => finger(p, i)), i = fd.indexOf(min(...fd)), th = thumb(p);
  const t = [0, 1, 2].reduce((v, k) => v + (p[k] - T0[k]) * TD[k], 0);
  if (th < min(fd[i], palm(p) + 0.003) && t > 0) {
    if (t < TL[0] - 0.009) { const w = step(0.002, 0.024, t); return [0, 13, 1 - w, w]; }
    const w = step(TL[0] - 0.009, TL[0] + 0.009, t); return [13, 14, 1 - w, w];
  }
  const y = (p[0] - X[i]) * sin(FAN[i]) + (p[1] - BASE) * cos(FAN[i]), b = 1 + i * 3, L = LEN[i], e = 0.0085;
  if (y < L[0] - e) { const w = step(-0.012, 0.008, y); return [0, b, 1 - w, w]; }
  if (y < L[0] + L[1] - e) { const w = step(L[0] - e, L[0] + e, y); return [b, b + 1, 1 - w, w]; }
  const w = step(L[0] + L[1] - e, L[0] + L[1] + e, y); return [b + 1, b + 2, 1 - w, w];
}

// Углы, при которых суставы пальца ложатся вокруг рукояти радиуса GRIP_R: каждый следующий сустав — на окружности.
function wrap(i) {
  const q = GRIP_R + R[i] - 0.002, out = [];
  let y = BASE, z = BZ, dir = 0;
  for (const l of LEN[i]) {
    const dy = GRIP_Y - y, dz = GRIP_Z - z, d = min(hypot(dy, dz), l + q - 1e-4), k = Math.acos(max(-1, min(1, (l * l + d * d - q * q) / (2 * l * d))));
    // угол от +y к −z; палец обходит рукоять снаружи
    const a = atan2(-dz, dy) - k;
    out.push(a - dir); dir = a; y += cos(a) * l; z -= sin(a) * l;
  }
  return out;
}
const WRAP = [0, 1, 2, 3].map(wrap);
const HOOK = [0.3, 0.62, 0.55], REST = [0.05, 0.1, 0.09]; // крюк для камня; раскрытая рука чуть согнута

// предплечье и манжета: точёные, цвет героя; тень под манжетой уже в цвете
function lathe(profile, shade, sides = 22) {
  const g = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), sides), n = g.attributes.position.count, C = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const c = shade(g.attributes.position.getY(i)); C.set(c, i * 3); }
  g.setAttribute('color', new THREE.BufferAttribute(C, 3));
  g.setAttribute('aGloss', new THREE.BufferAttribute(new Float32Array(n).fill(0.1), 1));
  g.setAttribute('aFx', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  return g;
}

let base = null;
export function buildHand(material, plain, side) {
  base ??= net();
  const m = side > 0 ? 1 : -1, { pos, index } = base, n = pos.length / 3;
  const P = new Float32Array(n * 3), N = new Float32Array(n * 3), C = new Float32Array(n * 3), S = new Uint16Array(n * 4), W = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const p = [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]], e = 0.0012;
    const g = unit([0, 1, 2].map((k) => { const a = p.slice(), b = p.slice(); a[k] += e; b[k] -= e; return field(a) - field(b) || 1e-9; }));
    P.set([m * p[0], p[1], p[2]], i * 3); N.set([m * g[0], g[1], g[2]], i * 3);
    // складки между пальцами и у манжеты темнее и теплее
    let ao = 1;
    for (const q of [0.006, 0.014]) ao -= 0.22 * max(0, 1 - field(p.map((v, k) => v + g[k] * q)) / q);
    ao *= 0.68 + 0.32 * step(-0.002, 0.026, p[1]);
    C.set([1 - (1 - ao) * 0.62, 1 - (1 - ao) * 1.0, 1 - (1 - ao) * 0.92], i * 3);
    const [a, b, u, v] = weights(p);
    S.set([a, b, 0, 0], i * 4); W.set([u, v, 0, 0], i * 4);
  }
  const g = new THREE.BufferGeometry();
  for (const [name, a, k] of [['position', P, 3], ['normal', N, 3], ['color', C, 3], ['aGloss', new Float32Array(n).fill(0.1), 1], ['aFx', new Float32Array(n * 3), 3], ['skinWeight', W, 4]]) g.setAttribute(name, new THREE.BufferAttribute(a, k));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(S, 4));
  const idx = index.slice();
  if (m < 0) for (let i = 0; i < idx.length; i += 3) [idx[i], idx[i + 1]] = [idx[i + 1], idx[i]];
  g.setIndex(idx);
  const bones = Array.from({ length: 15 }, () => new THREE.Bone());
  const at = (b, parent, p) => { bones[b].position.set(m * p[0], p[1], p[2]); bones[parent].add(bones[b]); };
  for (let i = 0; i < 4; i++) { const b = 1 + i * 3; at(b, 0, [X[i], BASE, BZ]); bones[b].rotation.set(0, 0, -m * FAN[i], 'ZXY'); at(b + 1, b, [0, LEN[i][0], 0]); at(b + 2, b + 1, [0, LEN[i][1], 0]); }
  at(13, 0, T0); at(14, 13, TD.map((v) => v * TL[0]));
  const mesh = new THREE.SkinnedMesh(g, material);
  mesh.add(bones[0]);
  mesh.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(bones));
  const hand = new THREE.Group(), sleeve = new THREE.Group();
  const dark = [0.66, 0.52, 0.5], under = [0.62, 0.42, 0.42];
  const arm = new THREE.Mesh(lathe([[0.0445, -1], [0.043, -0.6], [0.0385, -0.2], [0.0335, -0.05], [0.032, 0]], (y) => (y > -0.06 ? under : [1, 1, 1])), plain);
  // манжета сидит на предплечье, из неё выходит круглое запястье: при любом сгибе без щели
  const cuff = new THREE.Mesh(lathe([[0.031, -0.036], [0.0395, -0.034], [0.0418, -0.028], [0.0412, -0.019], [0.0395, -0.012], [0.0408, -0.004], [0.0402, 0.004], [0.036, 0.008], [0.029, 0.009]], () => dark), plain);
  const wrist = new THREE.Mesh(lathe([[0, -0.0305], [0.019, -0.024], [0.0295, -0.008], [0.0305, 0], [0.0295, 0.008], [0.019, 0.024], [0, 0.0305]], () => [0.88, 0.78, 0.78]), plain);
  sleeve.add(arm, cuff); hand.add(wrist); cuff.position.y = -0.016;
  hand.add(mesh, sleeve);
  hand.traverse((o) => { o.frustumCulled = false; });
  // большой палец: в раскрытой ладони в сторону, в кулаке — навстречу пальцам, поверх рукояти
  const from = new THREE.Vector3(m * TD[0], TD[1], TD[2]), quat = (v) => new THREE.Quaternion().setFromUnitVectors(from, new THREE.Vector3(m * v[0], v[1], v[2]).normalize());
  const TH = { rest: quat([-0.68, 0.72, -0.2]), grip: quat([-0.02, 0.2, -0.95]), tip: quat([0.1, 0.93, -0.42]), hook: quat([-0.62, 0.66, -0.42]) };
  const t1 = new THREE.Quaternion(), t2 = new THREE.Quaternion(), id = new THREE.Quaternion();
  const tipGrip = TH.grip.clone().invert().multiply(TH.tip);
  return {
    hand, arm, sleeve, cuff,
    // c: 0 ладонь раскрыта, 1 кулак на рукояти; hook: 1 пальцы крюком на камне
    curl(c, hook) {
      for (let i = 0; i < 4; i++) for (let k = 0; k < 3; k++) {
        const open = REST[k] + (WRAP[i][k] - REST[k]) * c;
        bones[1 + i * 3 + k].rotation.set(-(open + (HOOK[k] * [1.1, 0.92, 1, 1.2][i] - open) * hook), 0, k ? 0 : -m * FAN[i] * max(0.72 * (1 - c), 0.85 * hook), 'ZXY');
      }
      t1.copy(TH.rest).slerp(TH.grip, c).slerp(TH.hook, hook);
      t2.copy(id).slerp(tipGrip, c * (1 - hook));
      bones[13].quaternion.copy(t1); bones[14].quaternion.copy(t2);
    },
  };
}
