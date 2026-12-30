import { weld } from './weld.js';
import * as THREE from '../vendor/three.min.js';
import { LITE } from './shaders.js';
import { FISH, rawId, friedId } from './fish.js';
import { buildFish } from './fish-models.js';
import { zapper, zapClip, slugs } from './zapper-model.js';
import { wing, struts, strut, folded } from './glider-model.js';

// Вещи в руках: объёмные модели по значкам инвентаря. Каменные головки топора, кирки и копья
// вылеплены прямо из рисунка значка (stoneHead), поэтому в руке та же вещь, что на панели. Одна геометрия на вид первого и третьего лица.
// Инструмент: рукоять вдоль +y (головка вверху), хват в начале координат, лезвие в сторону +x.
// Остальные вещи: стоят на ладони, низ в начале координат.
// color — цвет вершины «как на экране», aFx.x — свечение (понимает и общий шейдер предметов), aGloss — блеск.

export const TOOL_IDS = ['pickaxe', 'axe', 'hammer', 'spear', 'crossbow', 'spyglass', 'flamer', 'zapper', 'molotov', 'rod', 'glider'];
export const ROD_TIP = 1.02;   // где кончик удочки вдоль рукояти, м: отсюда идёт леска
const { sin, cos, PI, abs, min, max, floor, hypot, atan2 } = Math, TAU = 2 * PI;
const hash = (n) => { const h = sin(n * 127.1 + 311.7) * 43758.5453; return h - floor(h); };
const rgb = (hex) => new THREE.Color(hex);
const mix = (a, b, t) => a.clone().lerp(b, max(0, min(1, t)));
const STONE = [rgb(0x5f5a6c), rgb(0x918c9e), rgb(0xcfcad8)], WOOD = [rgb(0x6b3216), rgb(0xb8632c), rgb(0xe39a58)];
const STEEL = [rgb(0x6d7787), rgb(0xa7b1c0), rgb(0xe6edf5)];

class Model {
  pos = []; nor = []; col = []; fx = []; gloss = [];
  vert(p, n, c, gloss = 0, glow = 0) {
    this.pos.push(p[0], p[1], p[2]); this.nor.push(n[0], n[1], n[2]); this.col.push(c.r, c.g, c.b);
    this.fx.push(glow, 0, 0); this.gloss.push(gloss);
  }
  // плоская грань со своим оттенком: так камень читается гранёным
  face(a, b, c, col, gloss = 0, glow = 0) {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = hypot(...n);
    if (l < 1e-9) return;
    n[0] /= l; n[1] /= l; n[2] /= l;
    const cs = Array.isArray(col) ? col : [col, col, col];
    this.vert(a, n, cs[0], gloss, glow); this.vert(b, n, cs[1], gloss, glow); this.vert(c, n, cs[2], gloss, glow);
  }
  // гладкая труба вдоль y: r(t), цвет paint(t, угол)
  tube(y0, y1, rings, sides, r, paint, { x = () => 0, flat = 0.86, gloss = 0.1 } = {}) {
    const at = (i, j) => {
      const t = i / rings, a = (TAU * j) / sides, q = r(t);
      return { p: [x(t) + q * cos(a), y0 + (y1 - y0) * t, q * flat * sin(a)], n: [cos(a), (r(max(0, t - 0.02)) - r(min(1, t + 0.02))) / (0.04 * (y1 - y0) || 1), sin(a)], c: paint(t, a) };
    };
    const put = (v) => { const l = hypot(...v.n); this.vert(v.p, v.n.map((k) => k / l), v.c, gloss); };
    for (let i = 0; i < rings; i++) for (let j = 0; j < sides; j++) {
      const a = at(i, j), b = at(i + 1, j), c = at(i + 1, j + 1), d = at(i, j + 1);
      for (const v of [a, b, c, a, c, d]) put(v);
    }
    for (const [i, s] of [[0, -1], [rings, 1]]) for (let j = 0; j < sides; j++) {
      const a = at(i, j), b = at(i, j + 1), m = [x(i / rings), y0 + (y1 - y0) * (i / rings) + s * 0.004, 0], cc = mix(a.c, WOOD[2], 0.45);
      if (s > 0) this.face(m, b.p, a.p, cc, gloss); else this.face(m, a.p, b.p, cc, gloss);
    }
  }
  // готовая фигура three.js: paint(нормаль, номер грани) или цвет
  add(geo, m, paint, { gloss = 0, glow = 0, flat = false, chip = 0, seed = 1 } = {}) {
    if (chip) {
      const Q = geo.attributes.position;
      for (let i = 0; i < Q.count; i++) {
        const k = 1 + (hash(seed + Math.round(Q.getX(i) * 900) * 1.3 + Math.round(Q.getY(i) * 900) * 2.7 + Math.round(Q.getZ(i) * 900) * 4.1) - 0.5) * chip;
        Q.setXYZ(i, Q.getX(i) * k, Q.getY(i) * k, Q.getZ(i) * k);
      }
      geo.computeVertexNormals();
    }
    if (m) geo.applyMatrix4(m);
    const g = geo.index ? geo.toNonIndexed() : geo, P = g.attributes.position, N = g.attributes.normal;
    const v = (i) => [P.getX(i), P.getY(i), P.getZ(i)];
    for (let i = 0; i < P.count; i += 3) {
      const c = typeof paint === 'function' ? paint((v(i)[1] + v(i + 1)[1] + v(i + 2)[1]) / 3, i / 3) : paint;
      if (flat) this.face(v(i), v(i + 1), v(i + 2), c, gloss, glow);
      else for (let k = i; k < i + 3; k++) this.vert(v(k), [N.getX(k), N.getY(k), N.getZ(k)], c, gloss, glow);
    }
  }
  done() {
    const g = new THREE.BufferGeometry();
    for (const [name, a, k] of [['position', this.pos, 3], ['normal', this.nor, 3], ['color', this.col, 3], ['aFx', this.fx, 3], ['aGloss', this.gloss, 1]])
      g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(a), k));
    return g;
  }
}
const M4 = (x, y, z, sx = 1, sy = sx, sz = sx, rx = 0, ry = 0, rz = 0) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));

// Дерево как на значках: крупные вытянутые волокна и тёмные трещины
const grain = (t, a) => {
  const w = a + 0.35 * sin(t * 9 + 1.3) + 0.2 * sin(t * 21);
  const f = 0.5 + 0.3 * sin(w * 4) + 0.2 * sin(w * 9 + 4 * sin(t * 6));
  const c = f < 0.5 ? mix(WOOD[0], WOOD[1], 0.45 + f * 1.1) : mix(WOOD[1], WOOD[2], (f - 0.5) * 1.5);
  const crack = sin(w * 5 + 0.9) > 0.9 && sin(t * 17 + Math.round(w) * 2) > -0.3;
  return mix(crack ? mix(c, WOOD[0], 0.85) : c, WOOD[2], t < 0.03 || t > 0.97 ? 0.4 : 0);
};
const rock = (u, v, h) => (h < 0.5 ? mix(STONE[0], STONE[1], 0.35 + h * 1.3) : mix(STONE[1], STONE[2], (h - 0.5) * 1.1));
const HR = 0.0215; // радиус рукояти: пальцы смыкаются вокруг неё (hand-mesh.js)
function handle(m, y0, y1, r = HR, knob = 1) {
  // к торцу рукоять расширяется, как на значке, чтобы не выскальзывала
  m.tube(y0, y1, 26, 20, (t) => r * (1 + 0.42 * Math.exp(-t * 8) + 0.16 * knob * Math.exp(-(1 - t) * 14)) * (t < 0.012 || t > 0.988 ? 0.86 : 1), grain, { flat: 1 });
}
const ring = (m, y, r, h = 0.03) => m.tube(y - h / 2, y + h / 2, 6, 20, (t) => r * (0.88 + 0.14 * sin(PI * t) ** 0.4), (t, a) => mix(WOOD[1], WOOD[2], 0.25 + 0.3 * sin(a * 3) - (t < 0.1 || t > 0.9 ? 0.6 : 0)), { flat: 1 });

// Головка из рисунка значка. Берём серый камень (без рукояти), сглаживаем край и надуваем в объём:
// у края тонко, к рукояти толсто, грани чуть выступают там, где на рисунке светлее. Цвет — сам рисунок.
// theta — поворот, чтобы рукоять встала вертикально; ax, ay — точка значка на оси рукояти; y — где она на рукояти;
// px — размер точки значка, м; T — полутолщина у рукояти, м; thin — какой доли толщины остаётся к краю.
const N = LITE ? 96 : 128;
const HEADS = {
  axe: { theta: 0.3912, ax: 0.452, ay: 0.262, y: 0.285, px: 0.36, T: 0.034, thin: 0.2, reach: 0.17 },
  pickaxe: { theta: -0.0278, ax: 0.497, ay: 0.27, y: 0.345, px: 0.47, T: 0.036, thin: 0.35, reach: 0.21 },
  spear: { theta: 0.707, ax: 0.71, ay: 0.235, y: 0.63, px: 0.6, T: 0.04, thin: 1, reach: 1 },
};
function stoneHead(data, o) {
  const at = (i, j) => (i < 0 || j < 0 || i >= N || j >= N ? -1 : j * N + i);
  // серое и непрозрачное — камень
  let mask = new Float32Array(N * N);
  for (let k = 0; k < N * N; k++) {
    const r = data[k * 4], g = data[k * 4 + 1], b = data[k * 4 + 2];
    mask[k] = data[k * 4 + 3] > 120 && r - b < 26 + 0.12 * r ? 1 : 0;
  }
  // самый большой кусок; всё, что внутри него (заклёпка), тоже камень
  const fill = (test) => {
    const id = new Int32Array(N * N).fill(-1), size = [];
    for (let k = 0; k < N * N; k++) {
      if (id[k] >= 0 || !test(k)) continue;
      const q = [k], n = size.length; id[k] = n;
      for (let h = 0; h < q.length; h++) {
        const x = q[h] % N, y = (q[h] / N) | 0;
        for (const e of [at(x + 1, y), at(x - 1, y), at(x, y + 1), at(x, y - 1)]) if (e >= 0 && id[e] < 0 && test(e)) { id[e] = n; q.push(e); }
      }
      size.push(q.length);
    }
    return { id, size };
  };
  const st = fill((k) => mask[k] > 0), big = st.size.indexOf(max(...st.size));
  const out = fill((k) => st.id[k] !== big), sea = out.id[0];
  mask = mask.map((v, k) => (out.id[k] === sea ? 0 : 1));
  const blur = (F, n) => { for (let q = 0; q < n; q++) { const G = F.slice(); for (let y = 1; y < N - 1; y++) for (let x = 1; x < N - 1; x++) { const k = y * N + x; F[k] = (4 * G[k] + 2 * (G[k - 1] + G[k + 1] + G[k - N] + G[k + N]) + G[k - N - 1] + G[k - N + 1] + G[k + N - 1] + G[k + N + 1]) / 16; } } return F; };
  const F = blur(mask.slice(), 2), W = Math.ceil(N * 0.075), D = new Float32Array(N * N), C = new Float32Array(N * N * 3), L = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const k = y * N + x;
    if (F[k] < 0.02) continue;
    let d = W, best = 1e9, from = k;
    for (let v = -W; v <= W; v++) for (let u = -W; u <= W; u++) {
      const e = at(x + u, y + v), l = hypot(u, v);
      if (l < d && (e < 0 || F[e] < 0.5)) d = l;
    }
    D[k] = F[k] < 0.5 ? 0 : d;
    // чёрный контур рисунка в объёме не нужен: у края берём цвет чуть изнутри
    if (d < 3) { for (let v = -5; v <= 5; v++) for (let u = -5; u <= 5; u++) { const e = at(x + u, y + v), l = hypot(u, v); if (e >= 0 && l < best && F[e] > 0.97 && data[e * 4] + data[e * 4 + 1] + data[e * 4 + 2] > 200) { best = l; from = e; } } }
    for (let q = 0; q < 3; q++) C[k * 3 + q] = min(1, (data[from * 4 + q] / 255) * 1.12 + 0.05);
    L[k] = (C[k * 3] + C[k * 3 + 1] + C[k * 3 + 2]) / 3;
  }
  const soft = blur(L.slice(), 1), wide = blur(L.slice(), 8);
  const co = cos(o.theta), si = sin(o.theta), px = o.px / N;
  const place = (x, y) => { const u = (x + 0.5 - o.ax * N) * px, v = (o.ay * N - y - 0.5) * px; return [u * co - v * si, o.y + u * si + v * co]; };
  const height = (k, X) => {
    if (D[k] <= 0) return 0;
    const e = 1 - D[k] / W, body = o.T * (1 - (1 - o.thin) * min(1, abs(X) / o.reach));
    return body * Math.sqrt(1 - e * e) + max(-0.004, min(0.004, (soft[k] - wide[k]) * 0.022)) * min(1, D[k] / 4);
  };
  const pos = [], col = [], index = [], seen = new Map();
  const vert = (key, side, make) => {
    const k = key + (side < 0 ? 'b' : 'f');
    if (!seen.has(k)) { const v = make(); seen.set(k, pos.length / 3); pos.push(v[0], v[1], v[2] * side); col.push(v[3], v[4], v[5]); }
    return seen.get(k);
  };
  const corner = (x, y, side) => vert('c' + x + ',' + y, side, () => { const k = y * N + x, [X, Y] = place(x, y); return [X, Y, max(0.0008, height(k, X)), C[k * 3], C[k * 3 + 1], C[k * 3 + 2]]; });
  // край общий у лица и изнанки, поэтому ребро гладкое
  const cross = (x0, y0, x1, y1) => vert(x0 < x1 || y0 < y1 ? `e${x0},${y0},${x1},${y1}` : `e${x1},${y1},${x0},${y0}`, 1, () => {
    const a = y0 * N + x0, b = y1 * N + x1, t = (0.5 - F[a]) / (F[b] - F[a]), [X, Y] = place(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t), k = F[a] > F[b] ? a : b;
    return [X, Y, 0, C[k * 3] * 0.95, C[k * 3 + 1] * 0.95, C[k * 3 + 2] * 0.95];
  });
  for (let y = 1; y < N - 2; y++) for (let x = 1; x < N - 2; x++) {
    const Q = [[x, y], [x, y + 1], [x + 1, y + 1], [x + 1, y]], on = Q.map(([a, b]) => F[b * N + a] >= 0.5);
    if (!on.some(Boolean)) continue;
    for (const side of [1, -1]) {
      const P = [];
      for (let q = 0; q < 4; q++) {
        const a = Q[q], b = Q[(q + 1) % 4];
        if (on[q]) P.push(corner(a[0], a[1], side));
        if (on[q] !== on[(q + 1) % 4]) P.push(cross(a[0], a[1], b[0], b[1]));
      }
      for (let q = 1; q < P.length - 1; q++) index.push(P[0], side > 0 ? P[q] : P[q + 1], side > 0 ? P[q + 1] : P[q]);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(col), 3));
  g.setIndex(index); g.computeVertexNormals();
  const flat = g.toNonIndexed(), n = flat.attributes.position.count;
  flat.setAttribute('aFx', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  flat.setAttribute('aGloss', new THREE.BufferAttribute(new Float32Array(n).fill(0.12), 1));
  return flat;
}
// Значок грузится не сразу: до тех пор видна одна рукоять, потом головка добавляется в ту же геометрию.
function loadHead(id, model, geometry) {
  const im = new Image();
  im.onload = () => {
    const c = document.createElement('canvas'); c.width = c.height = N;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, N, N);
    model.merge(stoneHead(g.getImageData(0, 0, N, N).data, HEADS[id]));
    const full = model.done();
    weld(full);
    for (const k in full.attributes) geometry.setAttribute(k, full.attributes[k]);
    geometry.setIndex(full.index);
  };
  im.src = `./assets/items/${id}.png`;
}

// кусок мяса на косточке
const steak = (m, [dark, light], fat) => {
  m.add(new THREE.SphereGeometry(1, 18, 12), M4(0, 0.03, 0, 0.066, 0.026, 0.05, 0, 0.3), (h, i) => mix(dark, light, hash(i >> 2)), { gloss: 0.45 });
  m.add(new THREE.TorusGeometry(0.052, 0.009, 8, 22).rotateX(PI / 2), M4(0, 0.03, 0, 1.13, 1, 0.85, 0, 0.3), fat, { gloss: 0.3 });
  m.add(new THREE.CylinderGeometry(0.0085, 0.0085, 0.075, 8).rotateZ(PI / 2), M4(0.08, 0.032, -0.022, 1, 1, 1, 0, 0.3), rgb(0xf0e6cc));
  for (const z of [-0.009, 0.009]) m.add(new THREE.SphereGeometry(0.0125, 10, 8), M4(0.117, 0.032, -0.033 + z), rgb(0xf6eedb));
};
const BUILD = {
  axe(m) {
    handle(m, -0.15, 0.375);
    for (const s of [-1, 1]) m.add(new THREE.SphereGeometry(1, 14, 9), M4(-0.002, 0.285, s * 0.036, 0.0145, 0.0145, 0.009), rgb(0xe8963a), { gloss: 0.9 });
  },
  pickaxe(m) { handle(m, -0.17, 0.415); ring(m, 0.292, 0.037, 0.034); },
  hammer(m) {
    handle(m, -0.14, 0.3, HR, 0);
    const oct = (h, c) => [[h, h - c], [h - c, h], [c - h, h], [-h, h - c], [-h, c - h], [c - h, -h], [h - c, -h], [h, c - h]];
    const cuts = [[-0.088, 0.029], [-0.08, 0.037], [-0.045, 0.037], [-0.04, 0.032], [0.04, 0.032], [0.045, 0.037], [0.08, 0.037], [0.088, 0.029]];
    const R = cuts.map(([x, h]) => oct(h, 0.011).map(([y, z]) => [x, 0.275 + y, z]));
    for (let i = 0; i < R.length - 1; i++) for (let j = 0; j < 8; j++) {
      const k = (j + 1) % 8, bevel = j % 2 === 0 || i === 0 || i === R.length - 2;
      const c = bevel ? STEEL[2] : i === 3 ? STEEL[0] : STEEL[1];
      m.face(R[i][j], R[i][k], R[i + 1][k], c, 0.8); m.face(R[i][j], R[i + 1][k], R[i + 1][j], c, 0.8);
    }
    for (const [i, s] of [[0, 1], [R.length - 1, -1]]) for (let j = 1; j < 7; j++) {
      const t = [R[i][0], R[i][s > 0 ? j + 1 : j], R[i][s > 0 ? j : j + 1]];
      m.face(...t, mix(STEEL[1], STEEL[2], 0.5), 0.8);
    }
    ring(m, 0.232, 0.026, 0.022);
  },
  spear(m) {
    handle(m, -0.42, 0.53, 0.0195, 0); ring(m, 0.515, 0.032, 0.036);
    // обмотка под ладонью
    m.tube(-0.075, 0.075, 40, 18, (t) => 0.0205 + 0.0014 * sin(t * TAU * 7), (t) => mix(rgb(0x6b3b2a), rgb(0xa8623c), 0.5 + 0.5 * sin(t * TAU * 7)), { flat: 1 });
  },
  // Арбалет держат за рукоять под ложей: рукоять вдоль +y, стреляет в сторону +x, дуга поперёк
  crossbow: (m) => crossbow(m, 1, true), crossbow_empty: (m) => crossbow(m, 0, false),
  // перезарядка: дуга гнётся, тетива едет к замку (bowModel в act-pose.js)
  ...Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((n) => ['crossbow_' + n, (m) => crossbow(m, n / 7, false)])),
  bolt_one: (m) => bolt(m, M4(0, -0.13, 0, 1.25, 1, 1.25), 0.34),
  bolt(m) { for (const [x, z, a] of [[-0.02, 0, 0.22], [0.004, 0.012, -0.05], [0.02, -0.008, -0.3]]) bolt(m, M4(x, 0, z, 1, 1, 1, 0, 0, a), 0.2); },
  bolt_fly: (m) => bolt(m, M4(0, -0.42, 0, 1.5, 1, 1.5), 0.42),
  firebolt(m) { for (const [x, z, a] of [[-0.02, 0, 0.22], [0.004, 0.012, -0.05], [0.02, -0.008, -0.3]]) firebolt(m, M4(x, 0, z, 1, 1, 1, 0, 0, a), 0.2); },
  firebolt_fly: (m) => firebolt(m, M4(0, -0.42, 0, 1.5, 1, 1.5), 0.42),
  flamer, zapper, zapper_open: (m) => zapper(m, false), zap_clip: zapClip, slug: slugs,
  // планер: в руке сложенный, раскрытое крыло и стойки — отдельные модели (player.js, fphands.js)
  glider: folded, glider_wing: wing, glider_struts: struts, glider_strut: strut,
  // бутылка с голубым топливом, держат за горлышко, тряпка горит сверху
  molotov(out) {
    const m = new Model();
    const glass = rgb(0x4f8f6a), fuel = rgb(0x4fc3ff);
    m.add(new THREE.CylinderGeometry(0.045, 0.043, 0.115, 16), M4(0, 0.075, 0), (y) => mix(fuel, glass, (y - 0.09) * 30), { gloss: 1, glow: 0.35 });
    m.add(new THREE.CylinderGeometry(0.0165, 0.045, 0.045, 16), M4(0, 0.155, 0), glass, { gloss: 1 });
    m.add(new THREE.CylinderGeometry(0.0165, 0.0165, 0.05, 12), M4(0, 0.2, 0), glass, { gloss: 1 });
    m.add(new THREE.CylinderGeometry(0.0205, 0.0205, 0.012, 12), M4(0, 0.221, 0), mix(glass, rgb(0xffffff), 0.3), { gloss: 1 });
    m.add(new THREE.CylinderGeometry(0.0462, 0.0462, 0.04, 16), M4(0, 0.075, 0), rgb(0xe8dcc0));
    m.add(new THREE.CylinderGeometry(0.012, 0.015, 0.05, 7), M4(0.006, 0.245, 0, 1, 1, 1, 0, 0, -0.25), rgb(0xe8dcc0), { flat: true });
    m.add(new THREE.ConeGeometry(0.019, 0.06, 7), M4(0.012, 0.288, 0), rgb(0x2f8cff), { glow: 1, flat: true });
    m.add(new THREE.ConeGeometry(0.01, 0.036, 6), M4(0.013, 0.278, 0.01), rgb(0xd2f6ff), { glow: 1, flat: true });
    const g = m.done(); g.applyMatrix4(M4(0, -0.05, 0, 0.74)); out.merge(g);
  },
  // зелье лечения: пузатая склянка с красным настоем, пробка и бечёвка на горлышке
  potion(m) {
    const glass = rgb(0xc9e6e2), brew = rgb(0xe2324a);
    const line = Math.PI * 0.42, ball = (from, len) => new THREE.SphereGeometry(0.052, 18, 9, 0, Math.PI * 2, from, len);
    m.add(ball(0, line), M4(0, 0.052, 0, 1, 0.94, 1), glass, { gloss: 1 });
    m.add(ball(line, Math.PI - line), M4(0, 0.052, 0, 1, 0.94, 1), brew, { gloss: 1, glow: 0.35 });
    m.add(new THREE.CylinderGeometry(0.0165, 0.024, 0.04, 14), M4(0, 0.112, 0), glass, { gloss: 1 });
    m.add(new THREE.CylinderGeometry(0.0225, 0.0225, 0.01, 14), M4(0, 0.133, 0), mix(glass, rgb(0xffffff), 0.4), { gloss: 1 });
    m.add(new THREE.CylinderGeometry(0.0205, 0.0205, 0.009, 14), M4(0, 0.103, 0), rgb(0xd9b878), { flat: true });
    m.add(new THREE.CylinderGeometry(0.0165, 0.0145, 0.026, 10), M4(0, 0.148, 0), rgb(0x9a6a3c), { flat: true });
  },
  // рюкзак как на значке: коричневый мешок с клапаном, пряжками и бирюзовой скаткой сверху; лицом в сторону +z
  backpack(m) {
    const hide = (k) => (y, i) => mix(rgb(0x7a3d22), rgb(0xc67637), k + 0.2 * hash(i));
    m.add(new THREE.SphereGeometry(1, 16, 12), M4(0, 0.056, 0, 0.052, 0.058, 0.036), hide(0.25));
    m.add(new THREE.SphereGeometry(1, 16, 8, 0, TAU, 0, PI / 2), M4(0, 0.076, 0.002, 0.054, 0.044, 0.041), hide(0.7));
    m.add(new THREE.SphereGeometry(1, 12, 9), M4(0, 0.036, 0.031, 0.034, 0.024, 0.017), hide(0.5));
    for (const s of [-1, 1]) {
      box(m, s * 0.024, 0.066, 0.0375, 0.007, 0.034, 0.006, rgb(0x392532));
      box(m, s * 0.024, 0.058, 0.041, 0.011, 0.009, 0.005, rgb(0xffc266), 0.8);
    }
    m.add(new THREE.CylinderGeometry(0.019, 0.019, 0.104, 14), M4(0, 0.132, 0, 1, 1, 1, 0, 0, PI / 2), rgb(0x20898b));
    for (const s of [-1, 1]) m.add(new THREE.CylinderGeometry(0.0205, 0.0205, 0.01, 14), M4(s * 0.032, 0.132, 0, 1, 1, 1, 0, 0, PI / 2), rgb(0x934626));
  },
  // удочка: пробковая ручка, катушка и гибкий прут с кольцами
  rod(m) {
    const cork = [rgb(0xb98350), rgb(0xe8bd84)], pole = [rgb(0x5a2c18), rgb(0xa9562a)], brass = rgb(0xf0b542);
    m.tube(-0.17, 0.085, 22, 18, (t) => 0.0205 + 0.0035 * Math.exp(-t * 9) + 0.0012 * sin(t * 40), (t, a) => mix(cork[0], cork[1], 0.55 + 0.45 * hash(floor(t * 22) * 7 + floor(a * 3))), { flat: 1 });
    const lean = (t) => 0.05 * t * t;   // кончик чуть клонится вперёд
    m.tube(0.08, ROD_TIP, 40, 10, (t) => 0.0125 * (1 - t) + 0.0042, (t) => (sin(t * 34) > 0.86 ? brass : mix(pole[1], pole[0], 0.5 + 0.5 * sin(t * 60))), { flat: 1, x: lean, gloss: 0.5 });
    for (const t of [0.2, 0.45, 0.68, 0.87, 1]) m.add(new THREE.TorusGeometry(0.0125 - 0.005 * t, 0.0022, 6, 12), M4(lean(t) + 0.0225 - 0.009 * t, 0.08 + (ROD_TIP - 0.08) * t, 0, 1, 1, 1, PI / 2), brass, { gloss: 0.9 });
    // катушка с леской и ручкой
    m.tube(0.085, 0.105, 4, 16, () => 0.0225, () => brass, { flat: 1, gloss: 0.9 });
    box(m, 0.026, 0.13, 0, 0.022, 0.03, 0.01, STEEL[0], 0.7);
    m.add(new THREE.CylinderGeometry(0.024, 0.024, 0.03, 18), M4(0.052, 0.13, 0, 1, 1, 1, PI / 2), rgb(0xf3ead2));
    for (const s of [-1, 1]) m.add(new THREE.CylinderGeometry(0.034, 0.034, 0.006, 20), M4(0.052, 0.13, s * 0.018, 1, 1, 1, PI / 2), rgb(0x2f8f96), { gloss: 0.8 });
    box(m, 0.063, 0.139, 0.027, 0.036, 0.008, 0.005, STEEL[2], 0.8);
    m.add(new THREE.SphereGeometry(0.0085, 10, 8), M4(0.08, 0.15, 0.034), rgb(0xd8503a), { gloss: 0.6 });
  },
  // поплавок: красно-белый, у воды по пояс; y = 0 — уровень воды
  float(m) {
    m.add(new THREE.SphereGeometry(0.075, 16, 7, 0, TAU, 0, PI / 2), null, rgb(0xf0412c), { gloss: 0.8, glow: 0.25 });
    m.add(new THREE.SphereGeometry(0.075, 16, 7, 0, TAU, PI / 2, PI / 2), null, rgb(0xffffff), { gloss: 0.8 });
    m.add(new THREE.CylinderGeometry(0.009, 0.013, 0.16, 8), M4(0, 0.13, 0), rgb(0xffe07a), { glow: 0.3 });
  },
  // три колена, большое стекло вверху (+y), глазок внизу
  spyglass(m) {
    const gold = rgb(0xd99a3a), hi = rgb(0xf7cf72), hide = [rgb(0x6b3b2a), rgb(0xa8623c)];
    const tube = (y0, y1, r, c, gloss = 0.9) => m.add(new THREE.CylinderGeometry(r, r, y1 - y0, 20), M4(0, (y0 + y1) / 2, 0), c, { gloss });
    tube(-0.15, -0.045, 0.0185, gold); tube(-0.055, 0.065, 0.0235, gold);
    m.tube(0.055, 0.225, 34, 20, (t) => 0.031 + 0.001 * sin(t * TAU * 6), (t) => mix(hide[0], hide[1], 0.5 + 0.5 * sin(t * TAU * 6)), { flat: 1, gloss: 0.2 });
    for (const [y, r, h] of [[-0.152, 0.024, 0.016], [-0.05, 0.027, 0.013], [0.058, 0.034, 0.015], [0.225, 0.037, 0.022]]) tube(y - h / 2, y + h / 2, r, hi);
    m.add(new THREE.SphereGeometry(1, 16, 8, 0, TAU, 0, PI / 2), M4(0, 0.234, 0, 0.031, 0.008, 0.031), rgb(0x8fdcf2), { gloss: 1, glow: 0.3 });
    m.add(new THREE.CircleGeometry(0.014, 14), M4(0, -0.1605, 0, 1, 1, 1, PI / 2), rgb(0x2b4858), { gloss: 1 });
  },
  charge(m) {
    m.add(new THREE.BoxGeometry(1, 1, 1, 3, 3, 3), M4(0, 0.045, 0, 0.1, 0.08, 0.08), (y, i) => mix(rgb(0x8a4f2c), rgb(0xbd7a48), hash(i)), { flat: true, chip: 0.1 });
    m.add(new THREE.BoxGeometry(0.106, 0.02, 0.086), M4(0, 0.045, 0), rgb(0x493037));
    m.add(new THREE.OctahedronGeometry(1), M4(0, 0.05, 0.05, 0.02, 0.028, 0.02), rgb(0xb46bff), { flat: true, gloss: 0.9, glow: 0.8 });
    m.add(new THREE.CylinderGeometry(0.004, 0.004, 0.05, 6), M4(0.02, 0.11, 0, 1, 1, 1, 0, 0, -0.4), rgb(0xe8dcc0));
    m.add(new THREE.SphereGeometry(0.009, 8, 6), M4(0.03, 0.135, 0), rgb(0xff8a3a), { glow: 1 });
  },
  log(m) {
    const put = (x, y, z) => {
      const k = new Model();
      k.tube(-0.1, 0.1, 6, 11, () => 0.036, (t, a) => mix(rgb(0x5e3419), rgb(0x9a5b2c), 0.5 + 0.5 * sin(a * 5 + 2 * sin(t * 6))), { flat: 1 });
      const g = k.done(); g.applyMatrix4(M4(x, y, z, 1, 1, 1, 0, 0, PI / 2));
      m.merge(g);
    };
    put(0, 0.036, 0);
  },
  twig(m) {
    for (const [x, r] of [[-0.012, 0.25], [0.006, -0.12], [0.018, -0.4]]) {
      m.add(new THREE.CylinderGeometry(0.004, 0.0065, 0.17, 6), M4(x, 0.05, 0, 1, 1, 1, 0.15, 0, r), rgb(0x9a5b2c));
      m.add(new THREE.SphereGeometry(1, 8, 5), M4(x - sin(r) * 0.09, 0.135, 0.01, 0.017, 0.026, 0.006, 0, 0, r), rgb(0x6fc24a));
    }
  },
  stone: (m) => m.add(new THREE.IcosahedronGeometry(1, 1), M4(0, 0.042, 0, 0.058, 0.046, 0.05), (y, i) => rock(0, 0, hash(i + 4)), { flat: true, chip: 0.28, gloss: 0.15 }),
  iron_ore(m) {
    m.add(new THREE.IcosahedronGeometry(1, 1), M4(0, 0.044, 0, 0.06, 0.048, 0.052), (y, i) => mix(rgb(0x5b5652), rgb(0x9a938c), hash(i + 4)), { flat: true, chip: 0.25, gloss: 0.1 });
    for (const [x, y, z] of [[-0.03, 0.07, 0.024], [0.018, 0.058, 0.044], [-0.018, 0.034, 0.046], [0.044, 0.04, 0.026], [0.02, 0.086, 0.004], [-0.052, 0.046, 0.004], [0.004, 0.06, -0.044]])
      m.add(new THREE.DodecahedronGeometry(1, 0), M4(x, y, z, 0.0145, 0.0145, 0.0145, x * 30, y * 40), (h, i) => mix(rgb(0xa8431c), rgb(0xf08a3c), hash(i + x * 99)), { flat: true, gloss: 0.6 });
  },
  metal(m) {
    for (const [x, y, z, r] of [[-0.032, 0.018, 0.008, 0.3], [0.034, 0.018, 0, -0.25], [0.002, 0.053, 0.002, 0.7]])
      m.add(new THREE.BoxGeometry(0.058, 0.036, 0.046), M4(x, y, z, 1, 1, 1, 0, r), (h, i) => mix(rgb(0x71859a), rgb(0xc3d2e0), hash((i >> 1) + x * 77)), { flat: true, gloss: 0.8 });
  },
  // катушка ниток
  web(m) {
    for (const y of [0.008, 0.092]) m.add(new THREE.CylinderGeometry(0.036, 0.036, 0.014, 16), M4(0, y, 0), WOOD[1]);
    m.add(new THREE.CylinderGeometry(0.012, 0.012, 0.106, 10), M4(0, 0.053, 0), WOOD[0]);
    for (let i = 0; i < 7; i++) m.add(new THREE.TorusGeometry(0.0225 + 0.003 * sin((i + 0.5) / 7 * PI), 0.0068, 6, 16).rotateX(PI / 2 + (i % 2 ? 0.07 : -0.07)), M4(0, 0.0205 + i * 0.0098, 0), mix(rgb(0xc3cee6), rgb(0xf6f9ff), hash(i + 3)), { gloss: 0.3 });
  },
  meat: (m) => steak(m, [rgb(0x8e1f28), rgb(0xd8525a)], rgb(0xf3ddc8)),
  fried_meat: (m) => steak(m, [rgb(0x5a2a12), rgb(0xa85c28)], rgb(0xe0b070)),
  // свёрнутая шкура, перевязанная ремешком
  hide(m) {
    const k = new Model();
    k.tube(-0.075, 0.075, 8, 18, (t) => 0.034 + 0.003 * sin(t * 60), (t, a) => mix(rgb(0x7a4a2a), rgb(0xb98355), 0.5 + 0.5 * sin(a * 4 + 3 * sin(t * 4))), { flat: 1 });
    const g = k.done(); g.applyMatrix4(M4(0, 0.036, 0, 1, 1, 1, 0, 0, PI / 2)); m.merge(g);
    for (const x of [-0.04, 0.04]) m.add(new THREE.TorusGeometry(0.037, 0.0045, 6, 18).rotateY(PI / 2), M4(x, 0.036, 0), rgb(0x3f2616));
  },
  bone(m) {
    m.add(new THREE.CylinderGeometry(0.011, 0.011, 0.13, 10).rotateZ(PI / 2), M4(0, 0.024, 0), (h, i) => mix(rgb(0xcdbf9f), rgb(0xf3ead2), hash(i)), { gloss: 0.3 });
    for (const x of [-0.066, 0.066]) for (const z of [-0.013, 0.013]) m.add(new THREE.SphereGeometry(0.0185, 12, 8), M4(x, 0.024, z), rgb(0xf0e6cc), { gloss: 0.3 });
  },
  cotton(m) {
    m.add(new THREE.CylinderGeometry(0.006, 0.007, 0.035, 8), M4(0, 0.014, 0), rgb(0x6b4325));
    m.add(new THREE.ConeGeometry(0.04, 0.036, 7).rotateX(PI), M4(0, 0.04, 0), rgb(0x8a5a30), { flat: true });
    for (const [x, y, z] of [[-0.027, 0.066, 0], [0.027, 0.066, 0], [0, 0.066, 0.027], [0, 0.066, -0.027], [0, 0.09, 0]]) m.add(new THREE.SphereGeometry(0.0275, 14, 10), M4(x, y, z), (h) => mix(rgb(0xd9d2c6), rgb(0xffffff), (h - 0.045) * 22));
    m.add(new THREE.SphereGeometry(1, 10, 6), M4(0.038, 0.022, 0.006, 0.03, 0.004, 0.015, 0, 0, 0.3), rgb(0x5fa548));
  },
  temple_key(m) {
    const g = rgb(0xe6a63a), hi = rgb(0xf7cf72);
    m.add(new THREE.CylinderGeometry(0.0075, 0.0075, 0.085, 12), M4(0, 0.045, 0), g, { gloss: 0.9 });
    m.add(new THREE.CylinderGeometry(0.012, 0.012, 0.01, 12), M4(0, 0.083, 0), hi, { gloss: 0.9 });
    for (const y of [0.009, 0.027]) box(m, 0.014, y, 0, 0.022, 0.009, 0.009, g, 0.9);
    m.add(new THREE.CylinderGeometry(0.028, 0.028, 0.013, 20), M4(0, 0.114, 0, 1, 1, 1, PI / 2), hi, { gloss: 0.9 });
    for (let i = 0; i < 10; i++) { const a = i * TAU / 10; m.add(new THREE.ConeGeometry(0.0085, 0.013, 4), M4(0.032 * cos(a), 0.114 + 0.032 * sin(a), 0, 1, 1, 1, 0, 0, a - PI / 2), g, { gloss: 0.9 }); }
    m.add(new THREE.SphereGeometry(1, 14, 10), M4(0, 0.114, 0, 0.0155, 0.0155, 0.012), rgb(0x35cdb6), { gloss: 1, glow: 0.35 });
  },
  coal: (m) => m.add(new THREE.IcosahedronGeometry(1, 1), M4(0, 0.04, 0, 0.05, 0.042, 0.046), (y, i) => mix(rgb(0x23222c), rgb(0x4c4a5c), hash(i)), { flat: true, chip: 0.32, gloss: 0.7 }),
  shroom(m) {
    m.add(new THREE.CylinderGeometry(0.013, 0.02, 0.085, 10), M4(0, 0.042, 0), rgb(0xf2e6d0));
    m.add(new THREE.SphereGeometry(1, 16, 8, 0, TAU, 0, PI / 2), M4(0, 0.075, 0, 0.06, 0.048, 0.06), rgb(0x35c9d8), { glow: 0.45, gloss: 0.3 });
    m.add(new THREE.CircleGeometry(0.0595, 16), M4(0, 0.076, 0, 1, 1, 1, PI / 2), rgb(0xbdf3ee), { glow: 0.6 });
    for (let i = 0; i < 5; i++) m.add(new THREE.SphereGeometry(1, 8, 5), M4(0.042 * cos(i * 1.26), 0.1, 0.042 * sin(i * 1.26), 0.0085), rgb(0xe9fffb), { glow: 0.8 });
  },
  berry(m) {
    for (const [x, y, z] of [[-0.024, 0.026, 0], [0.022, 0.026, 0.008], [0, 0.028, -0.024], [0.002, 0.056, 0]]) m.add(new THREE.SphereGeometry(0.026, 12, 9), M4(x, y, z), rgb(0x4d5fe0), { gloss: 0.7 });
    for (const a of [0, 2.1, 4.2]) m.add(new THREE.SphereGeometry(1, 8, 5), M4(0.02 * cos(a), 0.083, 0.02 * sin(a), 0.024, 0.005, 0.011, 0, -a, 0.3), rgb(0x5fb648));
  },
  crystal: (m) => gem(m, [0x2c7fe8, 0x66c4ff, 0xc8f1ff]),
  gold: (m) => gem(m, [0xd98a1c, 0xffc83d, 0xfff0a8]),
  dust: (m) => pouch(m, 0x4fb7e8), pdust: (m) => pouch(m, 0xb46bff),
  jelly: (m) => { m.add(new THREE.SphereGeometry(1, 16, 10), M4(0, 0.036, 0, 0.056, 0.04, 0.05), rgb(0xc77dff), { gloss: 1, glow: 0.35 }); },
  blue_egg(m) {
    m.add(new THREE.SphereGeometry(1, 18, 14), M4(0, 0.066, 0, 0.05, 0.066, 0.05), rgb(0x57b9ea), { gloss: 0.6 });
    for (let i = 0; i < 16; i++) {
      const y = 1 - (2 * i + 1) / 16, r = Math.sqrt(1 - y * y), a = i * 2.4;
      m.add(new THREE.SphereGeometry(1, 6, 4), M4(0.05 * r * cos(a), 0.066 + 0.066 * y, 0.05 * r * sin(a), 0.004 + 0.004 * hash(i)), rgb(0x2b6f9f));
    }
  },
  // то, что ставят в доме и на поляне, несём маленьким: на ладони видно, что именно
  gate(m) {
    for (let i = 0; i < 6; i++) box(m, 0, 0.034 + i * 0.019, 0, 0.13, 0.017, 0.01, STEEL[i % 2 ? 1 : 2], 0.6);
    box(m, 0, 0.013, 0, 0.13, 0.02, 0.014, rgb(0xc99a34), 0.5); box(m, 0, 0.152, 0, 0.146, 0.026, 0.034, STEEL[0], 0.6);
    for (const x of [-0.068, 0.068]) box(m, x, 0.075, 0, 0.01, 0.146, 0.02, STEEL[0], 0.6);
  },
  bars(m) {
    for (const x of [-0.045, -0.015, 0.015, 0.045]) m.add(new THREE.CylinderGeometry(0.005, 0.005, 0.13, 8), M4(x, 0.07, 0), STEEL[1], { gloss: 0.8 });
    for (const y of [0.012, 0.07, 0.128]) box(m, 0, y, 0, 0.115, 0.012, 0.014, STEEL[0], 0.6);
  },
  lock(m) {
    m.add(new THREE.TorusGeometry(0.026, 0.0065, 8, 16, PI), M4(0, 0.075, 0), STEEL[2], { gloss: 0.9 });
    box(m, 0, 0.045, 0, 0.078, 0.066, 0.03, rgb(0xd9a441), 0.7); box(m, 0, 0.042, 0.016, 0.01, 0.024, 0.004, STEEL[0]);
  },
  heart(m) {
    m.add(new THREE.CylinderGeometry(0.034, 0.044, 0.045, 9), M4(0, 0.022, 0), (y, i) => rock(0, 0, hash(i + 3)), { flat: true });
    m.add(new THREE.OctahedronGeometry(0.03), M4(0, 0.092, 0, 1, 1.6, 1), rgb(0xff7a5a), { glow: 1, flat: true });
    for (const a of [0, 2.1, 4.2]) m.add(new THREE.OctahedronGeometry(0.011), M4(0.027 * cos(a), 0.06, 0.027 * sin(a), 1, 1.8, 1), rgb(0xff9a70), { glow: 0.8, flat: true });
  },
  door(m) {
    for (let i = 0; i < 4; i++) box(m, -0.036 + i * 0.024, 0.075, 0, 0.0225, 0.145, 0.014, mix(WOOD[0], WOOD[1], 0.35 + 0.5 * hash(i + 2)));
    for (const y of [0.03, 0.12]) box(m, 0, y, 0, 0.098, 0.014, 0.022, WOOD[0]);
    m.add(new THREE.SphereGeometry(0.0065, 8, 6), M4(0.032, 0.075, 0.013), rgb(0xf0a63c), { gloss: 0.9 });
  },
  stash(m) {
    box(m, 0, 0.033, 0, 0.13, 0.064, 0.085, WOOD[1]); box(m, 0, 0.081, 0, 0.136, 0.03, 0.091, mix(WOOD[1], WOOD[2], 0.4));
    for (const x of [-0.045, 0.045]) box(m, x, 0.05, 0, 0.012, 0.1, 0.096, STEEL[0], 0.6);
    box(m, 0, 0.066, 0.046, 0.02, 0.024, 0.008, rgb(0xf0a63c), 0.8);
  },
  bench(m) {
    box(m, 0, 0.078, 0, 0.15, 0.016, 0.085, WOOD[2]); box(m, 0, 0.026, 0, 0.125, 0.008, 0.066, WOOD[1]);
    for (const x of [-0.06, 0.06]) for (const z of [-0.03, 0.03]) box(m, x, 0.036, z, 0.014, 0.072, 0.014, WOOD[0]);
    box(m, 0.045, 0.096, 0.012, 0.024, 0.02, 0.026, STEEL[1], 0.7);
    box(m, 0, 0.116, -0.039, 0.134, 0.056, 0.006, WOOD[1]); box(m, 0, 0.147, -0.038, 0.15, 0.008, 0.012, WOOD[0]);
    box(m, -0.045, 0.115, -0.034, 0.01, 0.036, 0.003, STEEL[1], 0.7); box(m, -0.012, 0.114, -0.034, 0.005, 0.034, 0.004, WOOD[2]); box(m, -0.012, 0.13, -0.033, 0.02, 0.01, 0.008, STEEL[0], 0.7);
    box(m, 0.036, 0.116, -0.035, 0.036, 0.034, 0.002, rgb(0x1d5f78)); box(m, -0.03, 0.087, 0.012, 0.06, 0.002, 0.04, rgb(0x1d5f78)); box(m, -0.03, 0.0885, 0.012, 0.036, 0.001, 0.004, rgb(0x9df3e2));
  },
  // круглая печь из камней, как на земле: ряды сужаются к трубе, спереди топка с аркой
  furnace(m) {
    const st = (x, y, z, w, h, d, ry, n) => m.add(new THREE.IcosahedronGeometry(1, 1), M4(x, y, z, w, h, d, 0, ry), rock(0, 0, hash(n)));
    m.add(new THREE.CylinderGeometry(0.03, 0.044, 0.1, 10), M4(0, 0.052, 0), rgb(0x1a1312));
    [[0.046, 0.013, 9], [0.045, 0.034, 9], [0.041, 0.055, 8], [0.035, 0.075, 7], [0.027, 0.094, 6]].forEach(([r, y, n], k) => {
      for (let i = 0; i < n; i++) { const a = (i + (k % 2) / 2) / n * TAU; if (k < 3 && abs(Math.atan2(sin(a), cos(a))) < 0.62) continue; st(r * sin(a), y, r * cos(a), PI * r / n * 1.12, 0.0125, 0.013, a, k * 13 + i); }
    });
    for (let i = 0; i < 5; i++) { const a = (i - 2) * 0.62; st(0.029 * sin(a), 0.043 + 0.024 * cos(a), 0.044, 0.0105, 0.0105, 0.012, 0, i + 70); }
    for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; st(0.019 * sin(a), 0.113, 0.019 * cos(a), 0.012, 0.011, 0.01, a, i + 90); }
    m.add(new THREE.SphereGeometry(1, 10, 8), M4(0, 0.03, 0.036, 0.02, 0.021, 0.012), rgb(0xff8a3a), { glow: 1 });
  },
  campfire(m) {
    for (let i = 0; i < 7; i++) { const a = i * TAU / 7; m.add(new THREE.IcosahedronGeometry(1, 0), M4(0.05 * cos(a), 0.012, 0.05 * sin(a), 0.017, 0.013, 0.017, 0, a), (y, k) => rock(0, 0, hash(i * 9 + k)), { flat: true }); }
    for (let i = 0; i < 4; i++) m.add(new THREE.CylinderGeometry(0.007, 0.008, 0.085, 7), M4(0, 0.035, 0, 1, 1, 1, 0.75, i * PI / 2 + 0.3), WOOD[i % 2]);
    m.add(new THREE.ConeGeometry(0.02, 0.07, 7), M4(0, 0.075, 0), rgb(0xff8a3a), { glow: 1, flat: true });
    m.add(new THREE.ConeGeometry(0.011, 0.045, 7), M4(0.004, 0.07, 0.014), rgb(0xffe07a), { glow: 1, flat: true });
  },
  bedroll(m) {
    const k = new Model();
    k.tube(-0.075, 0.075, 8, 16, () => 0.04, (t, a) => (abs(abs(t - 0.5) - 0.28) < 0.05 ? rgb(0x6b3b2a) : mix(rgb(0x3f7f86), rgb(0x63b0b0), 0.5 + 0.5 * sin(a * 2))), { flat: 1 });
    const g = k.done(); g.applyMatrix4(M4(0, 0.04, 0, 1, 1, 1, 0, 0, PI / 2)); m.merge(g);
  },
  gear(m) {
    const T = M4(0, 0.055, 0), c = rgb(0xd9a441);
    m.add(new THREE.TorusGeometry(0.033, 0.0115, 8, 20), T.clone(), c, { gloss: 0.8 });
    for (let i = 0; i < 8; i++) { const a = i * PI / 4; m.add(new THREE.BoxGeometry(0.018, 0.016, 0.018), M4(0.049 * cos(a), 0.055 + 0.049 * sin(a), 0, 1, 1, 1, 0, 0, a), c, { gloss: 0.8 }); }
    for (const a of [0, PI / 2]) m.add(new THREE.BoxGeometry(0.062, 0.009, 0.009), M4(0, 0.055, 0, 1, 1, 1, 0, 0, a), c, { gloss: 0.8 });
  },
  glub(m) {
    for (let i = 0; i < 4; i++) m.add(new THREE.CylinderGeometry(0.032, 0.032, 0.011, 18), M4(0.006 * sin(i * 2), 0.007 + i * 0.012, 0.005 * cos(i * 3)), i % 2 ? rgb(0x3fa7a0) : rgb(0x6fd8c8), { gloss: 0.9 });
  },
  cuff: (m) => m.tube(-0.17, -0.045, 8, 18, (t) => 0.046 - 0.006 * t + (t < 0.12 || t > 0.88 ? 0.004 : 0), (t) => (t < 0.12 || t > 0.88 ? STEEL[2] : STEEL[1]), { flat: 1, gloss: 0.9 }),
  // рукав кожаной куртки с меховой опушкой — на руках от первого лица
  hide_sleeve(m) {
    m.tube(-0.34, -0.075, 14, 22, (t) => 0.063 - 0.008 * t + 0.0025 * sin(t * 26), (t, a) => mix(rgb(0x7a4826), rgb(0xa96a3a), 0.5 + 0.5 * sin(t * 13 + sin(a * 2))), { flat: 1 });
    for (let i = 0; i < 16; i++) { const a = i / 16 * TAU, r = 0.0165 + 0.004 * hash(i); m.add(new THREE.SphereGeometry(r, 9, 7), M4(Math.cos(a) * 0.056, -0.075 + 0.006 * hash(i + 9), sin(a) * 0.056), mix(rgb(0xd8c09a), rgb(0xf6e9cf), hash(i + 3))); }
  },
  // кожаная броня в руке и на земле
  hide_helmet(m) {
    const k = (y, i) => mix(rgb(0x7a4826), rgb(0xa96a3a), 0.3 + 0.6 * hash(i));
    m.add(new THREE.SphereGeometry(1, 18, 9, 0, TAU, 0, PI / 2), M4(0, 0.02, 0, 0.07, 0.065, 0.066), k);
    for (let i = 0; i < 16; i++) { const a = i / 16 * TAU; m.add(new THREE.SphereGeometry(0.0115, 8, 6), M4(Math.cos(a) * 0.069, 0.02, sin(a) * 0.065), rgb(0xf0dfbf)); }
    for (const s of [-1, 1]) m.add(new THREE.ConeGeometry(0.0115, 0.062, 9), M4(s * 0.07, 0.082, 0, 1, 1, 1, 0, 0, -s * 0.5), rgb(0xf3ead2), { gloss: 0.4 });
  },
  hide_jacket(m) {
    const k = (y, i) => mix(rgb(0x7a4826), rgb(0xa96a3a), 0.3 + 0.6 * hash(i));
    m.add(new THREE.SphereGeometry(1, 18, 12), M4(0, 0.062, 0, 0.056, 0.064, 0.036), k);
    for (const s of [-1, 1]) m.add(new THREE.CapsuleGeometry(0.0165, 0.062, 4, 10), M4(s * 0.061, 0.066, 0, 1, 1, 1, 0, 0, s * 0.42), k);
    for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; m.add(new THREE.SphereGeometry(0.0115, 8, 6), M4(Math.cos(a) * 0.031, 0.12, sin(a) * 0.022), rgb(0xf0dfbf)); }
    for (const y of [0.04, 0.066, 0.092]) box(m, 0, y, 0.036, 0.021, 0.006, 0.006, rgb(0xf3ead2));
  },
  hide_pants(m) {
    const k = (y, i) => mix(rgb(0x573018), rgb(0x86522c), 0.3 + 0.6 * hash(i));
    for (const s of [-1, 1]) { m.add(new THREE.CylinderGeometry(0.0265, 0.021, 0.095, 14), M4(s * 0.027, 0.048, 0, 1, 1, 1, 0, 0, s * 0.09), k); box(m, s * 0.029, 0.045, 0.0245, 0.022, 0.024, 0.005, rgb(0xc48a52)); }
    m.add(new THREE.CylinderGeometry(0.047, 0.05, 0.036, 18), M4(0, 0.103, 0, 1, 1, 0.62), k);
    m.add(new THREE.CylinderGeometry(0.05, 0.05, 0.012, 18), M4(0, 0.124, 0, 1, 1, 0.64), rgb(0x3f2616));
    box(m, 0, 0.124, 0.032, 0.016, 0.014, 0.005, rgb(0xf3ead2));
  },
  hide_boots(m) {
    const k = (y, i) => mix(rgb(0x7a4826), rgb(0xa96a3a), 0.3 + 0.6 * hash(i));
    for (const s of [-1, 1]) {
      m.add(new THREE.CylinderGeometry(0.0225, 0.0235, 0.06, 14), M4(s * 0.03, 0.052, -0.012), k);
      m.add(new THREE.SphereGeometry(1, 14, 9), M4(s * 0.03, 0.02, 0.01, 0.0265, 0.0205, 0.046), k);
      box(m, s * 0.03, 0.005, 0.009, 0.05, 0.01, 0.09, rgb(0x3f2616));
      for (let i = 0; i < 9; i++) { const a = i / 9 * TAU; m.add(new THREE.SphereGeometry(0.0095, 8, 6), M4(s * 0.03 + Math.cos(a) * 0.0225, 0.083, -0.012 + sin(a) * 0.0225), rgb(0xf0dfbf)); }
    }
  },
  ration(m) {
    box(m, 0, 0.032, 0, 0.105, 0.062, 0.075, rgb(0xd9b98a)); box(m, 0, 0.033, 0, 0.018, 0.068, 0.081, rgb(0xb5483a)); box(m, 0, 0.033, 0, 0.111, 0.068, 0.016, rgb(0xb5483a));
  },
};
// болт остриём вверх: древко, каменный наконечник, два пера
function bolt(m, at, L) {
  const put = (geo, k, c, o) => m.add(geo, at.clone().multiply(k), c, o);
  put(new THREE.CylinderGeometry(0.0052, 0.0052, L - 0.03, 7), M4(0, L / 2 - 0.01, 0), WOOD[2]);
  put(new THREE.ConeGeometry(0.0125, 0.042, 4), M4(0, L - 0.018, 0), (y, i) => mix(STONE[1], STONE[2], hash(i)), { flat: true, gloss: 0.4 });
  for (const a of [0, PI / 2]) put(new THREE.BoxGeometry(0.034, 0.05, 0.003), M4(0, 0.032, 0, 1, 1, 1, 0, a), rgb(0xd8503a));
}
// огненный: наконечник обмотан тканью и горит
function firebolt(m, at, L) {
  bolt(m, at, L);
  const put = (geo, k, c, o) => m.add(geo, at.clone().multiply(k), c, o);
  put(new THREE.CylinderGeometry(0.0135, 0.0115, 0.04, 8), M4(0, L - 0.052, 0), (y, i) => mix(rgb(0xb9a27a), rgb(0xe8dcc0), hash(i)), { flat: true });
  put(new THREE.ConeGeometry(0.018, 0.062, 6), M4(0, L - 0.012, 0), rgb(0x2f8cff), { glow: 1, flat: true });
  put(new THREE.ConeGeometry(0.0095, 0.036, 6), M4(0, L - 0.018, 0.011), rgb(0xd2f6ff), { glow: 1, flat: true });
}
// Огнемёт: держат за рукоять, как арбалет, бьёт в сторону +x. Снизу баллон, в нём видно синие кристаллы
function flamer(m) {
  const Y = 0.078, along = -PI / 2, brass = [rgb(0x9a5d2c), rgb(0xe0a04a)];
  const tube = (x0, x1, r0, r1, y, c, o = {}) => m.add(new THREE.CylinderGeometry(r1, r0, x1 - x0, 16), M4((x0 + x1) / 2, y, 0, 1, 1, 1, 0, 0, along), c, { gloss: 0.7, ...o });
  handle(m, -0.085, 0.06, 0.019, 0);
  // приклад и ствол
  const k = new Model();
  k.tube(-0.27, -0.06, 12, 16, (t) => 0.034 - 0.01 * t, grain, { flat: 0.8 });
  const g = k.done(); g.applyMatrix4(M4(0, Y, 0, 1, 1, 1, 0, 0, along)); m.merge(g);
  box(m, -0.274, Y - 0.004, 0, 0.012, 0.09, 0.046, STEEL[0], 0.5);
  tube(-0.075, 0.08, 0.031, 0.031, Y, STEEL[1]); tube(0.07, 0.3, 0.0165, 0.0165, Y, STEEL[0]);
  for (const x of [-0.07, 0.075, 0.165]) tube(x, x + 0.016, 0.034 - (x > 0.1 ? 0.012 : 0), 0.034 - (x > 0.1 ? 0.012 : 0), Y, brass[1], { gloss: 0.9 });
  // раструб с закопчённым краем и запальный огонёк
  tube(0.285, 0.365, 0.019, 0.037, Y, brass[0]); tube(0.36, 0.373, 0.039, 0.039, Y, STEEL[0]);
  tube(0.368, 0.375, 0.031, 0.031, Y, rgb(0x2a2024), { gloss: 0 });
  tube(0.2, 0.36, 0.0055, 0.0055, Y - 0.04, STEEL[2]);
  m.add(new THREE.ConeGeometry(0.011, 0.04, 6), M4(0.37, Y - 0.026, 0), rgb(0x5cc4ff), { glow: 1, flat: true });
  // баллон под стволом: бронзовые донышки, голубое стекло
  tube(0.045, 0.165, 0.036, 0.036, Y - 0.066, (y, i) => mix(rgb(0x2c7fe8), rgb(0x8fdcff), hash(i * 3)), { flat: true, gloss: 1, glow: 0.6 });
  for (const [a, b] of [[0.03, 0.052], [0.158, 0.18]]) tube(a, b, 0.04, 0.04, Y - 0.066, brass[1], { gloss: 0.9 });
  for (const z of [-0.036, 0.036]) box(m, 0.105, Y - 0.066, z, 0.12, 0.009, 0.007, STEEL[1], 0.8);
  // манометр и спуск
  m.add(new THREE.CylinderGeometry(0.016, 0.016, 0.012, 14), M4(0.02, Y + 0.036, 0), brass[1], { gloss: 0.9 });
  m.add(new THREE.CylinderGeometry(0.0125, 0.0125, 0.004, 14), M4(0.02, Y + 0.043, 0), rgb(0xf5ecd6));
  box(m, 0.034, Y - 0.045, 0, 0.007, 0.03, 0.007, STEEL[0], 0.7);
}
// drawn — тетива натянута и болт лежит в жёлобе
// pull — насколько натянута тетива 0…1, armed — болт в жёлобе
function crossbow(m, pull, armed) {
  const Y = 0.078, along = -PI / 2;
  handle(m, -0.085, 0.06, 0.019, 0);
  // ложа: спереди тоньше, сзади приклад
  const k = new Model();
  k.tube(-0.27, 0.3, 30, 16, (t) => 0.0235 + 0.017 * max(0, 1 - t / 0.2) ** 0.6 - 0.004 * t, grain, { flat: 0.82 });
  const g = k.done(); g.applyMatrix4(M4(0, Y, 0, 1, 1, 1, 0, 0, along)); m.merge(g);
  box(m, -0.274, Y - 0.006, 0, 0.012, 0.088, 0.044, STEEL[0], 0.5);
  // жёлоб, замок и спуск
  box(m, 0.13, Y + 0.021, 0, 0.32, 0.008, 0.017, WOOD[0]);
  m.add(new THREE.CylinderGeometry(0.0105, 0.0105, 0.028, 14), M4(-0.035, Y + 0.022, 0, 1, 1, 1, PI / 2), STEEL[1], { gloss: 0.8 });
  box(m, 0.034, Y - 0.04, 0, 0.007, 0.04, 0.007, STEEL[0], 0.7);
  for (const x of [-0.13, 0.215]) box(m, x, Y, 0, 0.022, 0.054, 0.052, STEEL[1], 0.8);
  // стремя впереди
  m.add(new THREE.TorusGeometry(0.031, 0.0055, 7, 18), M4(0.33, Y, 0, 1, 1, 1, PI / 2), STEEL[0], { gloss: 0.7 });
  // дуга: от середины к концам тоньше и загнута назад
  const W = 0.25, sag = 0.062 + 0.043 * pull, X = (u) => 0.262 - sag * abs(u) ** 1.7;
  const parts = 9;
  for (const s of [-1, 1]) for (let i = 0; i < parts; i++) {
    const a = s * i / parts, b = s * (i + 1) / parts, dx = X(b) - X(a), dz = (b - a) * W, l = hypot(dx, dz), q = 1 - 0.5 * (i / parts);
    m.add(new THREE.BoxGeometry(0.02 * q + 0.004, 0.034 * q, l * 1.1), M4((X(a) + X(b)) / 2, Y + 0.012, (a + b) / 2 * W, 1, 1, 1, 0, atan2(dx, dz)), mix(STEEL[2], STEEL[1], i / parts), { gloss: 0.8 });
  }
  // обмотка дуги на ложе
  for (const s of [-1, 1]) box(m, 0.258, Y + 0.012, s * 0.02, 0.034, 0.042, 0.009, rgb(0x8a4a34));
  // тетива
  const rest = 0.262 - 0.062 - 0.006, nock = rest + (-0.028 - rest) * pull, ty = Y + 0.03, tip = [X(1) - 0.004, W];
  for (const s of [-1, 1]) {
    const dx = tip[0] - nock, dz = s * tip[1], l = hypot(dx, dz);
    m.add(new THREE.CylinderGeometry(0.0032, 0.0032, l, 6).rotateX(PI / 2), M4(nock + dx / 2, ty - 0.004, dz / 2, 1, 1, 1, 0, atan2(dx, dz)), rgb(0xf0e6cc));
    m.add(new THREE.SphereGeometry(0.0085, 8, 6), M4(tip[0], Y + 0.02, s * W), STEEL[0], { gloss: 0.6 });
  }
  if (armed) bolt(m, M4(-0.02, Y + 0.031, 0, 1, 1, 1, 0, 0, along), 0.34);
}
const box = (m, x, y, z, w, h, d, c, gloss = 0) => m.add(new THREE.BoxGeometry(w, h, d), M4(x, y, z), c, { gloss });
function gem(m, [a, b, c]) {
  const C = [rgb(a), rgb(b), rgb(c)];
  for (const [x, z, h, r, tilt] of [[0, 0, 0.13, 0.024, 0], [-0.028, 0.008, 0.085, 0.017, 0.35], [0.027, -0.004, 0.075, 0.016, -0.38]]) {
    m.add(new THREE.CylinderGeometry(r, r * 0.75, h * 0.68, 6, 1), M4(x, h * 0.34, z, 1, 1, 1, 0, 0, tilt), (y, i) => mix(C[0], C[1], hash(i + h * 99)), { flat: true, gloss: 1, glow: 0.35 });
    m.add(new THREE.ConeGeometry(r, h * 0.32, 6, 1), M4(x - sin(tilt) * h * 0.5, h * 0.34 + cos(tilt) * h * 0.5, z, 1, 1, 1, 0, 0, tilt), (y, i) => mix(C[1], C[2], hash(i + h * 55)), { flat: true, gloss: 1, glow: 0.5 });
  }
}
// мешочек: для пыли и для любой вещи без своей модели
function pouch(m, color = 0xd9b45a) {
  const cloth = [rgb(0x9a6a3c), rgb(0xc99a5e)];
  m.add(new THREE.SphereGeometry(1, 14, 10), M4(0, 0.044, 0, 0.052, 0.046, 0.05), (y, i) => mix(cloth[0], cloth[1], 0.3 + y * 7));
  m.add(new THREE.CylinderGeometry(0.034, 0.018, 0.028, 12, 1, true), M4(0, 0.1, 0), cloth[1]);
  m.add(new THREE.TorusGeometry(0.02, 0.005, 6, 14), M4(0, 0.088, 0, 1, 1, 1, PI / 2), rgb(0x6b3b2a));
  m.add(new THREE.SphereGeometry(1, 12, 6), M4(0, 0.107, 0, 0.03, 0.013, 0.03), rgb(color), { glow: 0.4 });
}
Model.prototype.merge = function (g) {
  const A = g.attributes;
  for (const [to, from] of [[this.pos, A.position], [this.nor, A.normal], [this.col, A.color], [this.fx, A.aFx], [this.gloss, A.aGloss]]) for (const v of from.array) to.push(v);
};

for (const k in FISH) { BUILD[rawId(k)] = (m) => buildFish(m, k, false); BUILD[friedId(k)] = (m) => buildFish(m, k, true); }

const cache = {};
export function heldGeometry(id) {
  if (!cache[id]) { const m = new Model(); (BUILD[id] || pouch)(m); cache[id] = weld(m.done()); if (HEADS[id]) loadHead(id, m, cache[id]); }
  return cache[id];
}
export function heldMesh(id, material) {
  const m = new THREE.Mesh(heldGeometry(id), material);
  m.frustumCulled = false;
  return m;
}
