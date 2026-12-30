import * as THREE from '../../vendor/three.min.js';
import * as B from './engine.js';
import { part } from '../flora.js';

// Как выглядят детали дома. Правила и размеры — в engine.js, тут только картинка.
// Главное правило: две видимые грани разного цвета не лежат в одной плоскости, иначе они мигают (tests/flicker.test.mjs).
// stone 6 — доска с рисунком дерева, 7 — тёсаный камень, 8 — железный лист: uv несёт место на доске, целая часть — номер доски (flora.js).

const WOOD = [0xa8703e, 0x98632f, 0xb67d49, 0xa06a38, 0x8f5b2e], BEAM = 0x6b4323, WOOD_D = 0x3a2616, IRON = 0x3b3b40;
const STONE = [0xb3aea3, 0xa09b92, 0xc0baad, 0xa9a49a, 0x96928a], QUOIN = [0xc4bdae, 0xb5afa2], MORTAR = 0x4b4843;
const TILE = [0x7a4a3c, 0x86523f, 0x6e4237, 0x925b46, 0x7f4c3a], SLATE = [0x5f6f78, 0x6b7b83, 0x56656e, 0x748389, 0x627079];
const SHEET = [0x5f6b73, 0x56626a, 0x69757c, 0x5a656b, 0x66686a], STEEL = 0x363e45;   // железо: листы и балки
// чем покрыта деталь уровня g: обшивка, балки и рамы, тёмная серединка
const SKIN = { 1: WOOD, 2: STONE, 3: SHEET }, TRIM = { 1: [BEAM], 2: QUOIN, 3: [STEEL] }, CORE = { 1: WOOD_D, 2: MORTAR, 3: 0x2c3135 };
const hash = (s, i) => { let h = 2166136261; for (let k = 0; k < s.length; k++) h = Math.imul(h ^ s.charCodeAt(k), 16777619); h = Math.imul(h ^ i, 2654435761); return ((h >>> 0) % 1000) / 1000; };
const V = (x, y, z) => new THREE.Vector3(x, y, z), ONE = V(1, 1, 1), Q = Math.PI / 2;
const mat4 = (x, y, z, ry = 0, rx = 0, s = ONE) => new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, 0, 'YXZ')), s);
const boxG = new THREE.BoxGeometry(1, 1, 1).toNonIndexed(), cylG = new THREE.CylinderGeometry(0.5, 0.5, 1, 8), cylP = cylG.toNonIndexed(), octG = new THREE.OctahedronGeometry(0.5);
const cut = (from, count = 12) => { const o = new THREE.BufferGeometry(); for (const k of ['position', 'normal', 'uv']) { const a = boxG.attributes[k]; o.setAttribute(k, new THREE.BufferAttribute(a.array.slice(from * a.itemSize, (from + count) * a.itemSize), a.itemSize)); } return o; };
function join(list) { const o = new THREE.BufferGeometry(); for (const k of ['position', 'normal', 'uv']) { const n = boxG.attributes[k].itemSize; o.setAttribute(k, new THREE.BufferAttribute(new Float32Array(list.flatMap((g) => [...g.attributes[k].array])), n)); } return o; }
// обшивка: только лицевые грани, в шве видна тёмная серединка, а не освещённый бок доски
const LID = cut(12), FACE = cut(24);   // верх и низ; перед и зад
const SIDES = join([cut(0), cut(24)]);                // четыре бока без верха и низа

export class Kit {
  constructor(P, seed) { this.P = P; this.seed = seed; this.out = []; this.n = 0; }
  leaf(from) { for (let i = from; i < this.out.length; i++) this.out[i].leaf = true; }   // всё, что добавлено с from, — полотно двери или крышка люка
  rnd() { return hash(this.seed, this.n++); }
  c(arr) { return arr[Math.floor(this.rnd() * arr.length)]; }
  put(geo, color, m, o = {}) { this.out.push(part(geo, color, { m: this.P.clone().multiply(o.pre ? o.pre.clone().multiply(m) : m), stone: o.stone || 0, glow: o.glow || 0 })); }
  box(w, h, d, color, x, y, z, o = {}) { this.put(o.geo || boxG, color, mat4(x, y, z, o.ry, o.rx, V(w, h, d)), o); }
  // Тёмная серединка видна в щелях обшивки. Щель тоньше точки экрана рассыпалась бы в пунктир и рябила, поэтому там
  // серединка светлеет до цвета обшивки (код 9, flora.js; дробная часть — во сколько раз). uv: x — поперёк рядов,
  // целое число на щели между рядами, y — метры вдоль ряда. ax — ось поперёк рядов, org — первая щель, pitch — шаг рядов
  gaps(g, geo, m, ax, org, pitch, at = [0, 0, 0], S = [1, 1, 1], color = CORE[g]) {
    const a = new THREE.Color(color), b = new THREE.Color(SKIN[g][0]), sum = (c) => c.r + c.g + c.b, P = geo.attributes.position, uv = new Float32Array(P.count * 2);
    for (let i = 0; i < P.count; i++) {
      const c = [P.getX(i), P.getY(i), P.getZ(i)].map((v, k) => at[k] + v * S[k]);
      uv[i * 2] = (c[ax] - org) / pitch; uv[i * 2 + 1] = c[0] + c[1] + c[2] - c[ax];
    }
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    this.put(geo, color, m, { stone: 9 + 0.008 * sum(b) / sum(a) });
  }
  core(g, w, h, d, x, y, z, ax, org, pitch) { this.gaps(g, boxG.clone(), mat4(x, y, z, 0, 0, V(w, h, d)), ax, org, pitch, [x, y, z], [w, h, d]); }
  // доска: рисунок дерева вдоль самой длинной стороны (или along)
  wood(w, h, d, color, x, y, z, o = {}) {
    const S = [w, h, d], ax = o.along ?? S.indexOf(Math.max(...S)), g = (o.geo || boxG).clone(), p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv, id = Math.floor(this.rnd() * 60), at = this.rnd() * 9;
    for (let i = 0; i < p.count; i++) {
      const c = [p.getX(i), p.getY(i), p.getZ(i)], N = [n.getX(i), n.getY(i), n.getZ(i)].map(Math.abs), face = N.indexOf(Math.max(...N));
      const across = [0, 1, 2].find((k) => k !== ax && k !== face);
      uv.setXY(i, at + (face === ax ? c[(ax + 1) % 3] * 0.2 : c[ax] * S[ax]), id + 0.01 + 0.98 * (c[across] + 0.5));
    }
    this.put(g, color, mat4(x, y, z, o.ry, o.rx, V(w, h, d)), { ...o, stone: 6 });
  }
  // тёсаный камень: светлая фаска по краям, рисунок скалы внутри
  block(w, h, d, color, x, y, z, o = {}, stone = 7) {
    const g = (o.geo || boxG).clone(), uv = g.attributes.uv, a = Math.floor(this.rnd() * 30), b = Math.floor(this.rnd() * 30);
    for (let i = 0; i < uv.count; i++) uv.setXY(i, a + 0.01 + 0.98 * uv.getX(i), b + 0.01 + 0.98 * uv.getY(i));
    this.put(g, color, mat4(x, y, z, o.ry, o.rx, V(w, h, d)), { ...o, stone });
  }
  // деталь из материала уровня g
  mat(g, w, h, d, color, x, y, z, o = {}) { if (g === 1) this.wood(w, h, d, color, x, y, z, o); else this.block(w, h, d, color, x, y, z, o, g === 3 ? 8 : 7); }
  trim(g, w, h, d, x, y, z, o) { this.mat(g, w, h, d, TRIM[g][0], x, y, z, o); }
  // брус от точки a до точки b
  stick(g, a, b, w, h) {
    const A = V(...a), D = V(...b).sub(A), L = D.length(), m = new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), D.clone().normalize())).setPosition(A.addScaledVector(D, 0.5));
    this.mat(g, w, h, L, TRIM[g][0], 0, 0, 0, { along: 2, pre: m });
  }
  // плоский многоугольник pts [[x, y, z]…] в обе стороны; доска, along — ось рисунка
  poly(pts, color, along = 1, both = true, stone = 6) {
    const v = [], uv = [], id = Math.floor(this.rnd() * 60), at = this.rnd() * 9, ac = [0, 1, 2].filter((k) => k !== along).sort((p, q) => range(pts, q) - range(pts, p))[0], lo = Math.min(...pts.map((p) => p[ac])), wd = range(pts, ac) || 1;
    const la = Math.min(...pts.map((p) => p[along])), ln = range(pts, along) || 1, add = (p) => { v.push(...p); uv.push(stone === 6 ? at + p[along] : 0.01 + 0.98 * (p[along] - la) / ln, id + 0.01 + 0.98 * (p[ac] - lo) / wd); };
    for (let i = 1; i < pts.length - 1; i++) { add(pts[0]); add(pts[i]); add(pts[i + 1]); if (both) { add(pts[0]); add(pts[i + 1]); add(pts[i]); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    this.put(g, color, new THREE.Matrix4(), { stone });
  }
}
const range = (pts, k) => Math.max(...pts.map((p) => p[k])) - Math.min(...pts.map((p) => p[k]));

// ---------- стены ----------
export function wallRects(t) {
  const s = B.S / 2, dw = B.DOOR_W / 2, ww = B.WIN_W / 2;
  if (t === 'doorway') return [[-s, -dw, 0, B.H], [dw, s, 0, B.H], [-dw, dw, B.DOOR_H, B.H]];
  if (t === 'window') return [[-s, -ww, 0, B.H], [ww, s, 0, B.H], [-ww, ww, 0, B.WIN_Y0], [-ww, ww, B.WIN_Y1, B.H]];
  if (t === 'arch') return [[-s, -B.ARCH_W / 2, 0, B.H], [B.ARCH_W / 2, s, 0, B.H], [-B.ARCH_W / 2, B.ARCH_W / 2, B.ARCH_H, B.H]];
  if (t === 'half' || t === 'low') return [[-s, s, 0, B.heightOf(t)]];
  return [[-s, s, 0, B.H]];
}
function fill(k, g, x0, x1, y0, y1, odd) {
  const w = x1 - x0, h = y1 - y0, th = B.WT, cx = (x0 + x1) / 2;
  if (w < 0.02 || h < 0.02) return;
  const low = 0.015 + odd * 0.015 + (g - 1) * 0.005;   // верх серединки у стен угла и у разных материалов на разной высоте
  k.core(g, w, h - 0.03 - low, th - 0.024, cx, (y0 + y1) / 2 - low / 2, 0, ...(g === 1 ? [1, y0, 0.25] : g === 2 ? [1, y0, 0.375] : [0, x0, w / Math.max(1, Math.round(w / 0.3))]));
  if (g === 1) for (let y = y0; y < y1 - 0.02; y += 0.25) {
    // длинный ряд — из двух досок, стык у каждого ряда свой
    const hh = Math.min(0.25, y1 - y), m = w > 2 ? x0 + w * (0.25 + 0.5 * k.rnd()) : x1;
    for (const [a, b] of m < x1 ? [[x0, m - 0.008], [m + 0.008, x1]] : [[x0, x1]]) k.wood(b - a, hh - 0.018, th, k.c(WOOD), (a + b) / 2, y + hh / 2, 0, { geo: FACE, along: 0 });
  } else if (g === 3) {   // профлист: рёбра через одно выше
    const n = Math.max(1, Math.round(w / 0.3)), l = w / n;
    for (let i = 0; i < n; i++) k.mat(3, l - 0.008, h - 0.02, th - (i % 2) * 0.012, k.c(SHEET), x0 + (i + 0.5) * l, (y0 + y1) / 2, 0, { geo: FACE });
  } else {
    let r = 0;
    for (let y = y0; y < y1 - 0.02; y += 0.375, r++) {
      const hh = Math.min(0.375, y1 - y), step = 0.62 + 0.18 * hash(k.seed, r + 900);
      for (let bx = x0 - (r % 2) * step / 2; bx < x1; bx += step) {
        const a = Math.max(bx, x0), b = Math.min(bx + step, x1);
        if (b - a > 0.08) k.block(b - a - 0.028, hh - 0.028, th + 0.012 * k.rnd(), k.c(STONE), (a + b) / 2, y + hh / 2, 0, { geo: FACE });
      }
    }
  }
}
// Столб на конце стены. На стыке стен место столба общее, рисует его только одна из них: выше, прочнее, раньше по номеру.
// Два столба в одном месте мигали бы. Стена рядом может быть ниже или стоять на другой высоте: берём только свободную часть
const rank = (p) => [B.heightOf(p.t), p.g, String(p.id)];
const before = (a, b) => { const A = rank(a), C = rank(b); for (let i = 0; i < 3; i++) if (A[i] !== C[i]) return A[i] > C[i]; return false; };
function posts(k, p, all, g, h) {
  for (const x of [-B.S / 2, B.S / 2]) {
    const [dx, dz] = B.rot(x, 0, p.r), X = p.x + dx, Z = p.z + dz;
    let free = [[0, h]];
    for (const q of all) {
      if (q.id === p.id || !B.isWall(q.t) || q.by !== p.by || Math.abs(q.y - p.y) > B.H || Math.abs(q.x - X) > 1.6 || Math.abs(q.z - Z) > 1.6 || !before(q, p)) continue;
      const [ex, ez] = B.rot(B.S / 2, 0, q.r);
      if (![1, -1].some((e) => Math.hypot(q.x + ex * e - X, q.z + ez * e - Z) < 0.05)) continue;
      const lo = q.y - p.y, hi = lo + B.heightOf(q.t);
      free = free.flatMap(([a, b]) => [[a, Math.min(b, lo)], [Math.max(a, hi), b]].filter(([m, n]) => n - m > 0.05));
    }
    for (const [a, b] of free) post(k, g, x, a, b - a);
  }
}
function post(k, g, x, y0, h) {
  if (g !== 2) { k.trim(g, 0.3, h - 0.026, 0.3, x, y0 + h / 2 - 0.005, 0); return; }
  k.core(g, 0.32, h - 0.07, 0.32, x, y0 + h / 2 - 0.027, 0, 1, y0, 0.375);
  for (let y = 0, i = 0; y < h - 0.05; y += 0.375, i++) { const s = i % 2 ? 0.35 : 0.39, hh = Math.min(0.375, h - y); k.block(s, hh - 0.046, s, QUOIN[i % 2], x, y0 + y + hh / 2, 0, y + 0.375 < h - 0.05 ? { geo: SIDES } : {}); }
}
const beam = (k, g, w, h, x, y, d) => k.trim(g, w, h, d, x, y, 0, { along: 0 });
function wall(k, p, g, all) {
  const s = B.S / 2, odd = Math.abs(Math.round(p.r / Q)) % 2, H = B.heightOf(p.t), th = B.WT;
  if (p.t === 'low') {   // перила: столбики, поручень и балясины
    posts(k, p, all, g, 1.1);
    beam(k, g, B.S - 0.3, 0.1, 0, 1.0, 0.18); beam(k, g, B.S - 0.3, 0.09, 0, 0.14, 0.13);
    if (g !== 2) for (let i = 0; i < 9; i++) k.mat(g, 0.075, 0.78, 0.075, SKIN[g][2], -1.2 + i * 0.3, 0.565, 0);
    else fill(k, g, -s + 0.15, s - 0.15, 0.18, 0.96, 0);
    return;
  }
  for (const [x0, x1, y0, y1] of wallRects(p.t)) fill(k, g, x0, x1, y0, y1, odd);
  posts(k, p, all, g, H);
  const e = odd * 0.012, arch = p.t === 'arch', door = arch || p.t === 'doorway', gw = arch ? B.ARCH_W : B.DOOR_W, gh = arch ? B.ARCH_H : B.DOOR_H, dw = gw / 2 + 0.12;
  // обвязка: брус понизу и под потолком
  for (const [a, b] of door ? [[-s + 0.15, -dw], [dw, s - 0.15]] : [[-s + 0.15, s - 0.15]]) if (b - a > 0.05) beam(k, g, b - a, g === 2 ? 0.3 : 0.16, (a + b) / 2, (g === 2 ? 0.15 : 0.08) + 0.002, th + 0.05 + e);
  if (p.t !== 'half' && !arch) beam(k, g, B.S - 0.3, 0.17, 0, B.H - 0.25, th + 0.05 + e);
  const tg = g === 3 ? 3 : 1;   // рамы в каменной стене деревянные
  if (door) {
    for (const x of [-1, 1]) k.trim(tg, 0.14, gh, th + 0.1, x * (gw / 2 + 0.055), gh / 2, 0);
    k.trim(tg, gw + (arch ? 0.3 : 0.46), 0.17, th + 0.14, 0, gh + 0.07, 0);
    if (B.isGate(p)) gateFrame(k); else if (arch) for (const x of [-1, 1]) k.stick(tg, [x * gw / 2, gh - 0.55, 0], [x * (gw / 2 - 0.55), gh, 0], 0.13, 0.13);
  }
  if (p.t === 'window') {
    const y0 = B.WIN_Y0, y1 = B.WIN_Y1, w = B.WIN_W / 2;
    for (const x of [-1, 1]) k.trim(tg, 0.12, y1 - y0, th + 0.09, x * (w + 0.045), (y0 + y1) / 2, 0);
    k.trim(tg, B.WIN_W + 0.36, 0.13, th + 0.12, 0, y1 + 0.05, 0);
    k.mat(tg, B.WIN_W + 0.4, 0.1, th + 0.24, SKIN[tg][2], 0, y0 - 0.035, 0);
  }
}
function door(k, p) {
  const d = p.door, w = B.DOOR_W - 0.04, h = B.DOOR_H - 0.03, pre = mat4(-B.DOOR_W / 2, 0, 0, d.open ? -Q : 0), o = { pre };
  for (let i = 0; i < 4; i++) k.wood(w / 4 - 0.012, h - 0.012, 0.07, k.c(WOOD), w / 8 + i * w / 4 + 0.02, h / 2 + 0.006, 0, o);
  for (const y of [0.35, h - 0.35]) { k.wood(w - 0.06, 0.16, 0.11, BEAM, w / 2 + 0.02, y, 0, o); k.box(0.4, 0.05, 0.125, IRON, 0.25, y, 0, o); }
  k.box(0.07, 0.22, 0.13, IRON, w - 0.13, 1.05, 0, o); k.box(0.05, 0.05, 0.22, 0xd9b44a, w - 0.13, 1.08, 0, o);
  if (d.lock) { k.box(0.15, 0.2, 0.17, IRON, w - 0.13, 1.32, 0, o); k.box(0.05, 0.07, 0.19, 0xd9b44a, w - 0.13, 1.31, 0, o); }
}

// ---------- железные ворота ----------
// Рельсы по бокам и короб над проёмом: полотно уезжает вверх и сматывается в него
const GATE = { n: 8, w: B.ARCH_W - 0.1, lift: B.ARCH_H - 0.2, box: [B.ARCH_H - 0.04, B.ARCH_H + 0.36] };
function gateFrame(k) {
  const [y0, y1] = GATE.box, d = B.WT + 0.24;
  k.mat(3, B.ARCH_W + 0.34, y1 - y0, d, SHEET[1], 0, (y0 + y1) / 2, 0);
  for (const x of [-1, 0, 1]) k.box(0.07, y1 - y0 + 0.03, d + 0.04, STEEL, x * (B.ARCH_W / 2 + 0.05), (y0 + y1) / 2, 0);
  for (const x of [-1, 1]) for (const z of [-1, 1]) k.box(0.09, B.ARCH_H, 0.05, STEEL, x * (B.ARCH_W / 2 - 0.05), B.ARCH_H / 2, z * 0.085);
}
// Само полотно, опущенное: восемь железных полос, внизу жёлтый брус с ручкой
export function gateParts(p) {
  const k = new Kit(mat4(p.x, p.y, p.z, p.r), 'gate' + p.id), h = B.ARCH_H / GATE.n, w = GATE.w;
  for (let i = 0; i < GATE.n; i++) {
    const y = i * h;
    if (i) k.mat(3, w, h, 0.06, SHEET[i % 2], 0, y + h / 2, 0);
    else k.box(w, h, 0.08, 0xc99a34, 0, h / 2, 0);
    if (i) k.box(w - 0.02, 0.05, 0.1, STEEL, 0, y + h * 0.72, 0);
  }
  for (let i = 0; i < 6; i++) k.put(boxG, 0x2b2d31, mat4(-0.9 + i * 0.36, h / 2, 0, 0, 0, V(0.13, h - 0.05, 0.088)));
  k.box(0.34, 0.06, 0.2, IRON, 0, h + 0.1, 0);
  if (p.door.lock) { k.box(0.17, 0.2, 0.15, IRON, w / 2 - 0.2, h + 0.17, 0); k.box(0.06, 0.07, 0.17, 0xd9b44a, w / 2 - 0.2, h + 0.16, 0); }
  const n = B.cracks(p, 'door');
  if (n) cracks(k, n, w, 0, B.ARCH_H, 0.12);
  return k.out;
}
// Полотно поднято на k (0 — закрыто, 1 — открыто). rest — высоты вершин опущенного полотна, y — низ ворот.
// Что доехало до короба, складывается внутри него и не торчит над стеной
export function liftGate(out, rest, y, k) {
  const up = GATE.lift * k, top = y + (GATE.box[0] + GATE.box[1]) / 2;
  for (let i = 1; i < rest.length; i += 3) out[i] = Math.min(top, rest[i] + up);
  return out;
}

// ---------- пол и фундамент ----------
function deck(k, g, th) {
  const s = B.S;
  k.core(g, s, th - 0.024, s, 0, -th / 2, 0, 0, -s / 2, g === 1 ? 0.3 : g === 2 ? s / 4 : s / 3);
  if (g === 1) for (let i = 0; i < 10; i++) {
    const x = -s / 2 + 0.15 + i * 0.3, m = s * (k.rnd() * 0.5 - 0.25);
    for (const [a, b] of [[-s / 2, m - 0.006], [m + 0.006, s / 2]]) k.wood(0.285, th, b - a, k.c(WOOD), x, -th / 2, (a + b) / 2, { geo: LID, along: 2 });
  } else { const n = g === 2 ? 4 : 3, l = s / n; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) k.mat(g, l - 0.024, th, l - 0.024, k.c(SKIN[g]), (i + 0.5) * l - s / 2, -th / 2, (j + 0.5) * l - s / 2, { geo: LID }); }
}
// Только лицевые грани: сквозь щель светил бы освещённый верх нижней доски, яркий пунктир на тёмной стороне.
// Торец оставлен лишь у крайнего камня: он виден на углу
const FRONT = cut(24, 6), FRONT_L = join([FRONT, cut(6, 6)]), FRONT_R = join([FRONT, cut(0, 6)]);
function skirt(k, g, depth, w, pre) {   // боковина фундамента: сторона w, лицом к +z
  for (let y = 0.13, r = 0; y < depth; y += g === 1 ? 0.3 : 0.4, r++) {
    if (g === 1) k.wood(w, 0.282, 0.02, k.c(WOOD), 0, -y - 0.15, 0, { pre, along: 0, geo: FRONT });
    else for (let x = -w / 2 - (r % 2) * 0.35; x < w / 2; x += 0.7) {
      const a = Math.max(x, -w / 2), b = Math.min(x + 0.7, w / 2), geo = a === -w / 2 ? FRONT_L : b === w / 2 ? FRONT_R : FRONT;
      if (b - a > 0.08) k.mat(g, b - a - 0.03, 0.37, 0.02, k.c(SKIN[g]), (a + b) / 2, -y - 0.2, 0, { pre, geo });
    }
  }
}
// ---------- треугольник: сторона 3 м, середина — центр, одно ребро со стороны −z ----------
const TR = B.TR, TRI = [[-B.S / 2, -TR], [B.S / 2, -TR], [0, 2 * TR]];
const triX = (z) => (2 * TR - z) * B.S / (6 * TR);
function triDeck(k, g, th) {
  const e = 0.012;
  for (let i = 0; i < 9; i++) {
    const z0 = -TR + i * TR / 3 + 0.008, z1 = -TR + (i + 1) * TR / 3 - 0.008, a = triX(z0), b = Math.max(0.001, triX(z1));
    for (const [y, f] of [[0, 1], [-th, -1]]) { const pts = [[-a, y, z0], [-b, y, z1], [b, y, z1], [a, y, z0]]; k.poly(f > 0 ? pts : pts.reverse(), k.c(SKIN[g]), 0, false, g + 5); }
  }
  const v = [], P = TRI; for (const [y, f] of [[-e, 1], [-th + e, 0]]) { const t = P.map(([x, z]) => [x, y, z]); v.push(...(f ? [t[0], t[2], t[1]] : t).flat()); }
  for (let i = 0; i < 3; i++) { const [a, b] = [P[i], P[(i + 1) % 3]], t = [[a[0], -e, a[1]], [b[0], -e, b[1]], [b[0], -th + e, b[1]], [a[0], -th + e, a[1]]]; v.push(...t[0], ...t[1], ...t[2], ...t[0], ...t[2], ...t[3]); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); k.gaps(g, geo, new THREE.Matrix4(), 2, -TR, TR / 3);
}
// ---------- крыша ----------
// nb(lx, lz, dr) — есть ли такой же скат в соседней клетке: у края крыши — свес и доска, у соседа — ничего лишнего
function roof(k, g, nb) {
  const s = B.S, L = Math.hypot(s, B.RH), a = Math.atan2(B.RH, s), c = Math.cos(a), sn = Math.sin(a), set = g === 1 ? TILE : SLATE, rib = g === 3 ? 3 : 1;
  const on = (f, up) => [B.RH / 2 + f * B.RH + up * c, f * s - up * sn];
  const left = !nb(-s, 0, 0), right = !nb(s, 0, 0), eave = !nb(0, -s, 0) && !nb(0, -s, Math.PI) && !nb(0, -s, 'down'), x0 = -s / 2 - (left ? 0.22 : 0), x1 = s / 2 + (right ? 0.22 : 0), low = eave ? 0.3 : 0;
  const len = L + low, mid = -low / 2 / L;
  k.gaps(rib, boxG.clone(), mat4((x0 + x1) / 2, ...on(mid, 0.04), 0, -a, V(x1 - x0 - 0.05, 0.05, len)), 2, -len / 2, len / Math.round(len / 0.3), [0, 0, 0], [x1 - x0 - 0.05, 0.05, len], WOOD_D);
  for (let i = 0, n = Math.round(len / 0.3); i < n; i++) k.mat(rib, x1 - x0 - 0.034, 0.065, len / n - 0.016, k.c(SKIN[rib]), (x0 + x1) / 2, ...on((-low + (i + 0.5) * len / n) / L - 0.5, 0.04), { rx: -a, along: 0, geo: LID });   // потолок изнутри
  for (const x of [-0.75, 0.75]) k.trim(rib, 0.12, 0.12, L - 0.1, x, ...on(0, -0.04), { rx: -a });   // стропила
  const rows = Math.round(len / 0.38), l = len / rows;
  if (g === 3) { const n = Math.round((x1 - x0) / 0.3), w = (x1 - x0) / n; for (let i = 0; i < n; i++) k.mat(3, w - 0.006, 0.05, len, k.c(SHEET), x0 + (i + 0.5) * w, ...on(mid, 0.1 + (i % 2) * 0.02), { rx: -a }); }
  else for (let i = 0; i < rows; i++) for (let x = x0 - (i % 2) * 0.25; x < x1; x += 0.5) {
    const cut = (i % 2) * 0.012, p = Math.max(x, x0 + cut), q = Math.min(x + 0.5, x1 - cut);   // торцы соседних рядов — не в одной плоскости
    if (q - p < 0.06) continue;
    const f = (-low + (i + 0.5) * l) / L - 0.5;
    if (g === 1) k.wood(q - p - 0.014, 0.045, l + 0.07, k.c(set), (p + q) / 2, ...on(f, 0.095 + 0.008 * k.rnd()), { rx: -a + 0.1, along: 2 });
    else k.block(q - p - 0.014, 0.045, l + 0.07, k.c(set), (p + q) / 2, ...on(f, 0.095 + 0.008 * k.rnd()), { rx: -a + 0.1 });
  }
  if (nb(0, 0.001, 'ridge', true)) k.trim(rib, x1 - x0 - 0.08, 0.2, 0.16, (x0 + x1) / 2, B.RH - 0.03, s / 2, { along: 0 });   // коньковый брус закрывает щель изнутри
  if (nb(0, 0.001, 'ridge', true)) k.trim(rib, x1 - x0 + 0.06, 0.1, 0.24, (x0 + x1) / 2, B.RH + 0.17, s / 2, { along: 0 });
  for (const [open, x, sx] of [[left, x0, -1], [right, x1, 1]]) if (open) {
    k.trim(rib, 0.07, 0.2, len + 0.04, x + sx * 0.036, ...on(mid, 0.04), { rx: -a });   // ветровая доска
    // фронтон из вертикальных досок
    const gx = sx * (s / 2 + 0.06);
    k.poly([[gx - sx * 0.02, 0, -s / 2], [gx - sx * 0.02, 0, s / 2], [gx - sx * 0.02, B.RH, s / 2]], WOOD_D);
    for (let i = 0; i < 10; i++) { const z0 = -s / 2 + i * 0.3 + 0.008, z1 = z0 + 0.284, y = (z) => (z + s / 2) / s * B.RH; k.poly([[gx, 0, z0], [gx, 0, z1], [gx, y(z1), z1], [gx, y(z0), z0]], k.c(SKIN[rib]), 1, true, rib + 5); }
    k.trim(rib, 0.2, 0.17, s, gx - sx * 0.04, 0.085, 0, { along: 2 });
  }
  if (eave) k.trim(rib, x1 - x0, 0.14, 0.06, (x0 + x1) / 2, on(-0.5 - low / L, 0)[0], on(-0.5 - low / L, 0)[1] - 0.02, { along: 0 });
}

// Шатёр: три ската от рёбер треугольника к вершине. nb(ребро) — к ребру примыкает стена или другая крыша, свеса нет
function tent(k, g, p, nb) {
  const a = TRI, top = B.TH, set = g === 1 ? TILE : g === 2 ? SLATE : SHEET, rib = g === 3 ? 3 : 1;
  for (let e = 0; e < 3; e++) {
    const A = a[e], C = a[(e + 1) % 3], low = nb([(A[0] + C[0]) / 2, (A[1] + C[1]) / 2]) ? 0 : 0.22;
    // t — от ребра к вершине, up — над скатом
    const at = (P, t, up) => [P[0] * (1 - t), top * t + up, P[1] * (1 - t)], n = g === 3 ? 2 : 5;
    const face = (t0, t1, u0, u1, color, stone) => k.poly([at(C, t0, u0), at(A, t0, u0), at(A, t1, u1), at(C, t1, u1)], color, A[1] === C[1] ? 0 : 2, true, stone);
    k.poly([at(C, -low, 0.05), at(A, -low, 0.05), [0, top + 0.05, 0]], WOOD_D);
    k.poly([at(C, 0, 0.02), at(A, 0, 0.02), [0, top + 0.02, 0]], SKIN[rib][1], A[1] === C[1] ? 0 : 2, true, rib + 5);   // потолок изнутри
    for (let i = 0; i < n; i++) { const t0 = -low + (1 + low) * i / n, t1 = Math.min(0.995, -low + (1 + low) * (i + 1) / n + 0.03); face(t0, t1, 0.13, 0.09, k.c(set), (g === 1 ? 1 : g) + 5); }
    k.stick(rib, at(A, -Math.max(low, 0.02), 0.13), [0, top + 0.13, 0], 0.13, 0.1);
    if (low) k.stick(rib, at(A, -low, 0.03), at(C, -low, 0.03), 0.06, 0.12);
  }
  k.box(0.2, 0.34, 0.2, TRIM[rib][0], 0, top + 0.26, 0, { geo: octG });
}
// ---------- лестницы ----------
const treads = (k, g, w, d, x, y, z, o) => k.mat(g, w, g === 2 ? 0.28 : 0.07, d, k.c(SKIN[g]), x, y - (g === 2 ? 0.14 : 0.035), z, { along: 0, ...o });
function ustairs(k, g) {
  for (let i = 0; i < 5; i++) { treads(k, g, 1.25, 0.44, -0.68, (i + 1) * 0.3, -1.3 + i * 0.4); treads(k, g, 1.25, 0.44, 0.68, 1.494 + (i + 1) * 0.3, 0.3 - i * 0.4); }
  treads(k, g, 2.66, 0.86, 0, 1.494, 0.94);
  for (const x of [-1.32, -0.02, 1.32]) k.stick(g, [x, x > 1 ? 1.45 : 0.02, x > 1 ? 0.5 : -1.46], [x, x > 1 ? 2.9 : 1.4, x > 1 ? -1.46 : 0.5], 0.09, 0.26);
  k.stick(g, [0.06, 1.45, 0.5], [0.06, 2.9, -1.46], 0.09, 0.26);
  for (const x of [-1.24, 1.24]) for (const z of [0.6, 1.3]) k.trim(g, 0.12, 1.4, 0.12, x, 0.7, z);
}
export const SPIRAL = Array.from({ length: 12 }, (_, i) => [Math.PI + (i + 0.5) * Math.PI / 6, (i + 1) * B.H / 12]);   // угол и высота ступеней
function spiral(k, g) {
  k.trim(g, 0.42, B.H + 0.02, 0.42, 0, B.H / 2, 0, { geo: cylP });
  for (const [a, y] of SPIRAL) {
    treads(k, g, 0.7, 1.2, Math.sin(a) * 0.74, y, Math.cos(a) * 0.74, { ry: a });
    if (y > 0.3) k.trim(g, 0.05, 0.85, 0.05, Math.sin(a) * 1.28, y + 0.42, Math.cos(a) * 1.28);
  }
  for (let i = 1; i < 11; i++) { const [a, y] = SPIRAL[i], [b, z] = SPIRAL[i + 1]; k.stick(g, [Math.sin(a) * 1.28, y + 0.88, Math.cos(a) * 1.28], [Math.sin(b) * 1.28, z + 0.88, Math.cos(b) * 1.28], 0.07, 0.07); }
}
// Ступени от фундамента к земле: сверху −0.2 м и дальше вниз, в земле не рисуем
export const STEPS = Array.from({ length: 10 }, (_, i) => [-0.2 * (i + 1), -B.S / 2 + 0.15 + i * 0.3]);
function steps(k, g, depth) {
  for (const [y, z] of STEPS) {
    if (y < -depth + 0.15) break;
    k.box(2.1, depth + y - 0.03, 0.296, CORE[g], 0, (y - depth) / 2 - 0.03, z);
    k.mat(g, 2.24, 0.1, 0.33, k.c(SKIN[g]), 0, y - 0.05, z + 0.01, { along: 0 });
    k.mat(g, 2.16, 0.13, 0.02, k.c(SKIN[g]), 0, y - 0.18, z + 0.15, { along: 0 });
  }
}
// ---------- трещины ----------
// Ломаные тёмные полосы с обеих сторон, чем слабее деталь, тем их больше
const CRACK = [[[-0.5, 0.95], [-0.15, 0.7], [-0.3, 0.5], [0.1, 0.3]], [[0.6, 0.85], [0.3, 0.6], [0.55, 0.4], [0.3, 0.1]], [[-0.8, 0.45], [-0.45, 0.35], [-0.6, 0.15], [-0.2, 0.02]]];
function cracks(k, n, w, y0, h, th, x = 0) {
  for (let c = 0; c < n; c++) for (let i = 1; i < CRACK[c].length; i++) {
    const [ax, ay] = CRACK[c][i - 1], [bx, by] = CRACK[c][i], dx = (bx - ax) * w / 2, dy = (by - ay) * h;
    k.put(boxG, 0x1d1513, new THREE.Matrix4().compose(V(x + (ax + bx) * w / 4, y0 + (ay + by) * h / 2, 0), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, Math.atan2(dy, dx))), V(Math.hypot(dx, dy) + 0.04, 0.035 + 0.015 * n, th)));
  }
}

// Все части одной детали (уже в мире). all — остальные детали: крыша смотрит, есть ли сосед.
// moving: false — без полотна ворот: в игре оно отдельная сетка и ездит само (base.js)
export function pieceParts(p, ground, all = [], moving = true) {
  const k = new Kit(mat4(p.x, p.y, p.z, p.r), String(p.id || 'g')), g = p.g, s = B.S;
  if (p.t === 'fnd' || p.t === 'tfnd') {
    const G = ground ? B.groundRange(p, ground) : { min: p.y - 2 }, depth = G.hang ? Math.min(1.2, p.y - G.min + 0.15) : p.y - G.min + 0.4;
    // между соседними фундаментами боковину не видно
    const open = (x, z) => { const [dx, dz] = B.rot(x, z, p.r); return !all.some((q) => q.id !== p.id && B.isFnd(q.t) && Math.abs(q.y - p.y) < 0.02 && Math.abs(q.x - p.x) < 4 && Math.abs(q.z - p.z) < 4 && B.edgeOf(q, p.x + dx, p.z + dz)); };
    // столбик на общем углу фундаментов тоже один
    const first = (x, z) => { const [dx, dz] = B.rot(Math.sign(x) * s / 2, Math.sign(z) * s / 2, p.r); return !all.some((q) => q.id !== p.id && q.t === 'fnd' && q.g !== 2 && q.by === p.by && Math.abs(q.y - p.y) < 0.02 && Math.abs(q.x - p.x) < 4.5 && Math.abs(q.z - p.z) < 4.5 && before(q, p) && B.corners(q).some(([cx, cz]) => Math.hypot(cx - p.x - dx, cz - p.z - dz) < 0.05)); };
    if (p.t === 'fnd') {
      k.core(g, s - 0.06, depth, s - 0.06, 0, -depth / 2 - 0.05, 0, 1, -0.13, g === 1 ? 0.3 : 0.4);
      for (let i = 0; i < 4; i++) if (open(...B.rot(0, s / 2, i * Q))) skirt(k, g, depth, s - 0.07, mat4(...B.rot(0, s / 2 - 0.025, i * Q).flatMap((v, j) => j ? [0, v] : [v]), i * Q));
      if (g !== 2) for (const x of [-1.42, 1.42]) for (const z of [-1.42, 1.42]) if (first(x, z)) k.trim(g, 0.24, depth, 0.24, x, -depth / 2 - 0.03, z);
      deck(k, g, 0.12);
    } else {
      triDeck(k, g, 0.12);
      for (const [x, z] of [[0, -TR], [B.S / 4, TR / 2], [-B.S / 4, TR / 2]]) if (open(x, z)) {
        const pre = mat4(x * 0.985, 0, z * 0.985, Math.atan2(x, z)), y = -depth / 2 - 0.05;
        k.gaps(g, boxG.clone(), pre.clone().multiply(mat4(0, y, -0.03, 0, 0, V(s - 0.1, depth, 0.02))), 1, -0.13, g === 1 ? 0.3 : 0.4, [0, y, 0], [s - 0.1, depth, 0.02]);   // без серединки щели были бы сквозными
        skirt(k, g, depth, s - 0.1, pre);
      }
      for (const [x, z] of TRI) k.trim(g, 0.26, depth, 0.26, x * 0.95, -depth / 2 - 0.045, z * 0.95, { geo: cylP });
    }
  } else if (p.t === 'floor') {
    deck(k, g, B.FL);
    if (g !== 2) for (const x of [-0.75, 0.75]) k.trim(g, 0.14, 0.12, s, x, -B.FL - 0.05, 0, { along: 2 });   // балки под потолком
  } else if (p.t === 'tfloor') triDeck(k, g, B.FL);
  else if (p.t === 'hatch') hatch(k, g, p);
  else if (p.t === 'troof') tent(k, g, p, ([x, z]) => { const [dx, dz] = B.rot(x, z, p.r); return leans(all, p, p.x + dx, p.z + dz); });
  else if (p.t === 'steps') steps(k, g, p.y - (ground ? B.groundRange(p, ground).min : p.y - 2) + 0.4);
  else if (p.t === 'ustairs') ustairs(k, g);
  else if (p.t === 'spiral') spiral(k, g);
  else if (B.isWall(p.t)) {
    wall(k, p, g, all);
    const gate = B.isGate(p);
    if (gate && moving) k.out.push(...gateParts(p).map((q) => { const a = q.attributes.position.array; liftGate(a, a.slice(), p.y, p.door.open ? 1 : 0); return q; }));
    let n = k.out.length; if (p.door && !gate) { door(k, p); k.leaf(n); }
    const body = B.cracks(p, 'body');
    if (body) for (const [x0, x1, y0, y1] of wallRects(p.t)) if (y1 - y0 > 1) cracks(k, body, x1 - x0, y0, y1 - y0, B.WT + 0.03, (x0 + x1) / 2);
    if (p.door && !gate && !p.door.open && B.cracks(p, 'door')) { n = k.out.length; cracks(k, B.cracks(p, 'door'), B.DOOR_W, 0, B.DOOR_H, 0.13); k.leaf(n); }
    if (p.bars) { for (let i = 0; i < 5; i++) k.box(0.05, B.WIN_Y1 - B.WIN_Y0, 0.05, IRON, -0.4 + i * 0.2, (B.WIN_Y0 + B.WIN_Y1) / 2, 0); k.box(B.WIN_W, 0.05, 0.065, IRON, 0, (B.WIN_Y0 + B.WIN_Y1) / 2, 0); }
  } else if (p.t === 'stairs') {
    for (let i = 0; i < 10; i++) {
      const h = (i + 1) * 0.3, z = -s / 2 + 0.15 + i * 0.3;
      if (g === 1) k.wood(1.4, 0.07, 0.34, k.c(WOOD), 0, h - 0.035, z - 0.015, { along: 0 }); else if (g === 3) k.mat(3, 1.4, 0.07, 0.34, k.c(SHEET), 0, h - 0.035, z - 0.015); else k.block(1.4, h - 0.01, 0.3, k.c(STONE), 0, h / 2 + 0.005, z);
    }
    if (g !== 2) for (const x of [-0.72, 0.72]) k.trim(g, 0.09, 0.34, Math.hypot(s, B.H) - 0.25, x, B.H / 2 - 0.07, 0, { rx: -Math.PI / 4 });
  } else if (p.t === 'roof') {
    // mine — конёк у двух скатов общий, рисует его один из них
    const near = (lx, lz, dr, mine = false) => {
      const [dx, dz] = B.rot(lx, dr === 'ridge' ? s : lz, p.r), want = dr === 'ridge' ? Math.PI : dr === 'down' ? 0 : dr, y = p.y - (dr === 'down' ? B.RH : 0);
      return (dr === 0 && leans(all, p, p.x + dx / 2, p.z + dz / 2, false)) || all.some((q) => q.t === 'roof' && Math.abs(q.y - y) < 0.2 && Math.hypot(q.x - p.x - dx, q.z - p.z - dz) < 0.3 && Math.cos(q.r - p.r - want) > 0.9 && !(mine && q.by === p.by && before(q, p)));
    };
    roof(k, g, near);
  } else if (p.t === 'heart') {
    k.block(0.9, 0.25, 0.9, STONE[1], 0, 0.125, 0); k.box(0.6, 0.7, 0.6, STONE[0], 0, 0.6, 0, { stone: 1, geo: cylG }); k.box(0.8, 0.12, 0.8, STONE[3], 0, 0.98, 0, { stone: 1, geo: cylG });
    k.box(0.42, 0.7, 0.42, 0xff7a5a, 0, 1.45, 0, { geo: octG, glow: 1 });
    for (let i = 0; i < 3; i++) { const a = i * 2.094; k.box(0.14, 0.32, 0.14, 0xff9a70, Math.cos(a) * 0.3, 1.18, Math.sin(a) * 0.3, { geo: octG, glow: 0.8 }); }
  }
  return k.out;
}
// к ребру (x, z) крыши p примыкает стена выше неё или (roofs) другая крыша
const leans = (all, p, x, z, roofs = true) => all.some((q) => q.id !== p.id && Math.abs(q.x - x) < 3 && Math.abs(q.z - z) < 3 && (B.isWall(q.t)
  ? Math.hypot(q.x - x, q.z - z) < 0.3 && q.y < p.y + 0.3 && q.y + B.heightOf(q.t) > p.y + 0.3 : roofs && B.isRoof(q.t) && Math.abs(q.y - p.y) < 0.2 && B.edgeOf(q, x, z)));
// Пол с люком: проём у правого края, вниз — крутая лестница, крышка откидывается к стене
export const HATCH = { x0: 0.3, x1: 1.36, z: 1.2, steps: Array.from({ length: 10 }, (_, i) => [-B.H + (i + 1) * 0.3, -1.2 + (i + 0.5) * 0.24]) };
export const hatchFloor = () => { const s = B.S / 2, h = HATCH; return [[-s, h.x0, -s, s], [h.x1, s, -s, s], [h.x0, h.x1, -s, -h.z], [h.x0, h.x1, h.z, s]]; };
function hatch(k, g, p) {
  const th = B.FL, h = HATCH, mx = (h.x0 + h.x1) / 2, w = h.x1 - h.x0;
  for (const [x0, x1, z0, z1] of hatchFloor()) {
    const n = Math.max(1, Math.round((x1 - x0) / 0.3)), l = (x1 - x0) / n;
    k.core(g, x1 - x0, th - 0.024, z1 - z0, (x0 + x1) / 2, -th / 2, (z0 + z1) / 2, 0, x0, l);
    for (let i = 0; i < n; i++) k.mat(g, l - 0.012, th, z1 - z0 - 0.006, k.c(SKIN[g]), x0 + (i + 0.5) * l, -th / 2, (z0 + z1) / 2, { geo: LID, along: 2 });
  }
  for (const z of [-1, 1]) k.trim(g, w + 0.16, th + 0.06, 0.08, mx, -th / 2 + 0.01, z * (h.z + 0.03));
  for (const x of [h.x0 - 0.03, h.x1 + 0.03]) k.trim(g, 0.08, th + 0.05, h.z * 2, x, -th / 2 + 0.01, 0, { along: 2 });
  const n0 = k.out.length;
  if (p.door) {   // крышка на петлях у края x1
    const pre = mat4(h.x1, 0.045, 0).multiply(new THREE.Matrix4().makeRotationZ(p.door.open ? -1.5 : 0)), o = { pre };
    for (let i = 0; i < 4; i++) k.wood(w / 4 - 0.01, 0.05, h.z * 2 - 0.02, k.c(WOOD), -w + (i + 0.5) * w / 4, 0, 0, { ...o, along: 2 });
    for (const z of [-0.7, 0.7]) k.box(w - 0.08, 0.075, 0.12, IRON, -w / 2, 0, z, o);
    k.box(0.05, 0.12, 0.24, IRON, -w + 0.12, 0, 0, o);
    if (p.door.lock) { k.box(0.17, 0.16, 0.2, IRON, -w + 0.3, 0, 0, o); k.box(0.06, 0.18, 0.06, 0xd9b44a, -w + 0.3, 0, 0, o); }
  }
  k.leaf(n0);
  for (const [y, z] of h.steps.slice(0, -1)) treads(k, g === 3 ? 3 : 1, w - 0.2, 0.26, mx, y, z);
  for (const x of [h.x0 + 0.08, h.x1 - 0.08]) k.stick(g === 3 ? 3 : 1, [x, -B.H + 0.1, -1.24], [x, -0.14, 1.12], 0.07, 0.2);
}
