import * as THREE from '../vendor/three.min.js';
import { Kit } from './station-kit.js';
import { mulberry32 } from './noise.js';
import * as P from './station-plan.js';
// Станция «внутри древнего зверя»: рёбра вместо балок, корни вместо труб, живые фонари вместо ламп.
const { sin, cos, PI, hypot, sqrt, abs, sign, max, min, floor, exp } = Math, TAU = PI * 2, cl = (x, a = 0, b = 1) => max(a, min(b, x)), mix = (a, b, t) => a + (b - a) * t, ss = (a, b, x) => { const t = cl((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const BONE = [1, 0.95, 0.86], GOLD = 0xffd47c, GEM = 0x62f5e2, PINK = 0xff7ad0, VIO = 0x9a72ff;
export const AMB = [1, 0.62, 0.26], AQUA = [0.22, 0.95, 0.88], MAG = [1, 0.32, 0.72], LAMP = [1, 0.74, 0.46], VIOL = [0.55, 0.36, 1];
export const T3 = (x, y, z, rx = 0, ry = 0, rz = 0, s = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(...[].concat(s, s, s).slice(0, 3)));
const h3 = (x, y, z) => { const s = sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - floor(s); };
export const n3 = (x, y, z) => { const X = floor(x), Y = floor(y), Z = floor(z), f = (t) => t * t * (3 - 2 * t), a = f(x - X), b = f(y - Y), c = f(z - Z), q = (i, j, k) => h3(X + i, Y + j, Z + k); return mix(mix(mix(q(0, 0, 0), q(1, 0, 0), a), mix(q(0, 1, 0), q(1, 1, 0), a), b), mix(mix(q(0, 0, 1), q(1, 0, 1), a), mix(q(0, 1, 1), q(1, 1, 1), a), b), c) * 2 - 1; };
export const mossy = (b, k = 1, g = [0.42, 0.62, 0.3]) => (x, y, z, n) => { const m = cl((n.y - 0.25 + 0.5 * n3(x * 0.6, y * 0.6, z * 0.6)) * 1.8) * k, s = 0.86 + 0.2 * n3(x * 0.35 + 9, y * 0.35, z * 0.35); return b.map((v, i) => mix(v * s, g[i], m)); };

// слои рисованных текстур (assets/station.webp, рисует tools/station-tex.js)
export const L = { rock: 0, flag: 1, bark: 2, wood: 3, bone: 4, gold: 5, scale: 6, moss: 7, cloth: 8, clay: 9, rug: 10, iron: 11 };

const hole = (u, v, ru, rv) => ({ u, v, ru, rv });
export class Den {
  constructor(cell) { this.k = new Kit(cell); this.lamps = []; this.glows = []; }
  light(p, c, k, r, s = 1.4, gk = 0.7) { if (k) this.lamps.push({ p, c, k, r }); if (s) this.glows.push({ p, c, s, k: gk }); return this; }
  lathe(prof, m, layer, tint, { n = 14, fold = 0, folds = 6, ...o } = {}) { // профиль [r, y] снизу вверх
    const c = prof.length - 1; this.k.at(m, (k) => k.surf((u, v) => { const j = Math.round(v * c), [r, y] = prof[j], a = -u * TAU, w = r * (1 + fold * cos(a * folds)); return [cos(a) * w, y, sin(a) * w]; }, n, c, layer, tint, { su: 2, sv: 1, ...o })); return this;
  }
  ring(c, r, t, m0, layer = L.gold, tint = GOLD, o = {}) { this.k.geo(new THREE.TorusGeometry(r, t, 7, max(14, Math.round(r * 14))), layer, tint, { su: max(3, r * 6), sv: 1, m: new THREE.Matrix4().makeTranslation(...c).multiply(m0 || new THREE.Matrix4()), ...o }); return this; }
  // светящийся кокон на лозе: внутри спит что-то свёрнутое
  egg(x, y, z, drop, s = 0.6, c = AMB, k = 1.5, r = 11) {
    const col = c === AMB || c === LAMP ? 0xffcb74 : c === MAG ? 0xff84cf : c === AQUA ? 0x7df7e6 : 0xb59bff;
    if (drop) this.k.limb([[x + 0.3, y + drop, z], [x - 0.12, y + drop * 0.6, z + 0.1], [x, y + s * 1.3, z]], [0.09, 0.05], L.bark, 0x9c8a6a, { rad: 5 });
    const hi = new THREE.Color(col), T = (X, Y, Z) => { const h = (Y - y) / s, q = 1 - 0.42 * ss(-0.5, 1.2, h), an = Math.atan2(Z - z, X - x), d = 0.5 * exp(-(((h + 0.15) / 0.42) ** 2)) * max(0, cos(an * 2 + x)) ** 2; return [hi.r * q * (1 - d * 0.55) + 0.12, hi.g * q * q * (1 - d), hi.b * q * (1 - d * 0.7)]; };
    const pr = Array.from({ length: 15 }, (_, i) => { const t = i / 14; return [0.73 * sin(PI * t ** 0.78) ** 0.72 * (1 - 0.25 * t) * s + 0.02, (-1.15 + 2.45 * t) * s]; }); this.lathe(pr, T3(x, y, z), L.clay, T, { glow: 0.86, n: 18 });
    for (let i = 0; i < 5; i++) { const a = i / 5 * TAU; this.k.limb([[0.1, 1.3], [0.52, 0.72], [0.74, 0.1], [0.62, -0.45]].map(([q, h], j) => [x + cos(a + j * 0.12) * q * s, y + h * s, z + sin(a + j * 0.12) * q * s]), [0.07 * s, 0.03 * s], L.bark, 0x6d5a4a, { rad: 5, n: 5 }); }
    return this.light([x, y, z], c, k, r, s * 4.2, 0.42);
  }
  // гриб: шляпка-зонтик со светящимся исподом
  shroom(x, y, z, h, w, c = AQUA, k = 0, lean = 0) {
    const cap = c === MAG ? 0xc25a9a : c === AMB ? 0xd98a4a : c === VIOL ? 0x7a62c8 : 0x4d9fb4, und = c === MAG ? 0xffa8de : c === AMB ? 0xffd79a : c === VIOL ? 0xc4b2ff : 0xa8fff2;
    this.k.limb([[x, y - 0.1, z], [x + lean * 0.3, y + h * 0.5, z], [x + lean, y + h, z]], [w * 0.16, w * 0.09], L.bone, und, { rad: 6, n: 4, glow: 0.18 });
    const m = T3(x + lean, y + h, z, 0, x * 5, -lean * 0.4, w);
    this.lathe([[0.1, 0.02], [0.55, -0.02], [0.98, -0.16]], m, L.bone, und, { n: 14, glow: 0.75, flip: true, su: 8, fold: 0.03 });
    this.lathe([[0.98, -0.16], [1, -0.08], [0.84, 0.16], [0.5, 0.36], [0.2, 0.45], [0, 0.47]], m, L.clay, cap, { n: 14, glow: 0.12 });
    return this.light([x + lean, y + h - 0.25 * w, z], c, k, 4 + w * 4, w * 2.4, 0.26);
  }
  // полка-трутовик на стене; d — наружу
  shelf(p, d, w, c = AQUA, k = 0) {
    const a = Math.atan2(d[2], d[0]), top = c === MAG ? [0.72, 0.32, 0.56] : [0.24, 0.5, 0.58], und = c === MAG ? [1, 0.62, 0.86] : [0.55, 1, 0.94];
    [[0, 0, 1], [0.45, 0.35, 0.72], [-0.5, 0.75, 0.55]].forEach(([dz, dy, q]) => { const s = w * q; this.k.at(T3(p[0] + d[2] * dz * w - d[0] * 0.15, p[1] + dy * w, p[2] - d[0] * dz * w - d[2] * 0.15, 0, -a, 0), (g) => {
      const R = (t) => s * (0.72 + 0.28 * cos(t) ** 2) * (1 + 0.05 * sin(t * 7)); // половина чаши: сверху купол, снизу светящиеся пластинки
      g.surf((u, v) => { const t = (u - 0.5) * PI * 1.1, r = R(t) * v; return [cos(t) * r, s * (0.42 * (1 - v ** 2.6) + 0.04), sin(t) * r]; }, 14, 6, L.clay, (x, y, z, n) => { const e = ss(0.12, 0.02, y); return top.map((v, i) => mix(v, und[i], e * 0.8)); }, { glow: 0.16 });
      g.surf((u, v) => { const t = (u - 0.5) * PI * 1.1, r = R(t) * v; return [cos(t) * r, s * (0.04 - 0.34 * (1 - v ** 1.6)), sin(t) * r]; }, 14, 5, L.bone, (x, y, z) => { const e = 0.55 + 0.45 * hypot(x, z) / s; return und.map((v) => v * e); }, { flip: true, glow: 0.62, su: 7 });
    }); }); return this.light([p[0] + d[0] * w * 0.7, p[1] - 0.3, p[2] + d[2] * w * 0.7], c, k, 6 + w * 2, w * 2.6, 0.22);
  }
  gems(x, y, z, s, n, seed, col = GEM, c = AQUA, k = 0.7) { const R = mulberry32(seed); for (let i = 0; i < n; i++) { const h = s * (i ? 0.4 + 0.5 * R() : 1), t = new THREE.Vector3((R() - 0.5) * (i ? 1.2 : 0.2), 1, (R() - 0.5) * (i ? 1.2 : 0.2)).normalize(), o = new THREE.Vector3((R() - 0.5) * s * 0.8, 0, (R() - 0.5) * s * 0.8).multiplyScalar(i ? 1 : 0).addScaledVector(t, h * 0.42).add(new THREE.Vector3(x, y, z)); this.k.geo(new THREE.OctahedronGeometry(1), L.clay, col, { glow: 0.6, m: new THREE.Matrix4().compose(o, new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), t), new THREE.Vector3(h * 0.17, h * 0.6, h * 0.17)) }); } return this.light([x, y + s * 0.7, z], c, k, 5, s * 1.9, 0.35); }
  // глаз в камне: веки, радужка, щель зрачка
  eye(p, ry, s, open = 0.6, c = AQUA, k = 1.2) {
    this.k.at(T3(p[0], p[1], p[2], 0, ry, 0, s), (q) => {
      q.geo(new THREE.SphereGeometry(0.86, 22, 14), L.bone, 0xe8dcc4, { glow: 0.12 });
      for (const [r, z, col, g] of [[0.52, 0.72, c === AMB ? 0xff9c3a : c === MAG ? 0xe850a8 : 0x2fc8bc, 0.75], [0.36, 0.8, c === AMB ? 0xffd98a : c === MAG ? 0xffb0e4 : 0xa8fff0, 0.95]]) q.geo(new THREE.SphereGeometry(r, 18, 8, 0, TAU, 0, PI / 2), L.clay, col, { m: T3(0, 0, z, PI / 2, 0, 0, [1, 0.28, 1]), glow: g });
      q.geo(new THREE.SphereGeometry(0.3, 10, 8), L.iron, 0x0a0f1a, { m: T3(0, 0, 0.88, 0, 0, 0, [0.28, 0.95, 0.12]) });
      for (const e of [1, -1]) q.surf((u, v) => { const x = (u * 2 - 1) * 1.25, lid = sqrt(max(0, 1 - (x / 1.25) ** 2)), y0 = e * lid * open * 0.72, y1 = e * (0.35 + lid * 1.05), t = v; return [x * (1 + 0.12 * t), mix(y0, y1, t), 0.98 * sqrt(max(0.02, 1 - (x / 1.4) ** 2 - (y0 * 0.6) ** 2)) * (1 - t * t * 0.85) + 0.1 * sin(t * PI)]; }, 14, 6, L.rock, mossy([0.86, 0.74, 0.9], 0.35), { flip: e < 0, su: 1.5, sv: 0.7, glow: 0.2 });
    }); return this.light([p[0] + sin(ry) * s * 1.6, p[1], p[2] + cos(ry) * s * 1.6], c, k, 5 + s * 5, s * 2.6, 0.3);
  }
  bell(x, y, z, s, c = VIOL) {
    const h = c === MAG ? [1, 0.5, 0.82] : c === AQUA ? [0.45, 0.98, 0.95] : [0.68, 0.55, 1], pr = [[1.02, -0.12], [1, 0], [0.96, 0.2], [0.84, 0.46], [0.62, 0.68], [0.32, 0.82], [0, 0.86]].map((q) => q.map((v) => v * s)), T = (X, Y, Z) => { const e = 0.55 + 0.6 * ss(0.5 * s, -0.1 * s, Y - y) + 0.16 * cos(Math.atan2(Z - z, X - x) * 8); return h.map((v) => v * e); };
    for (const f of [false, true]) this.lathe(pr, T3(x, y, z), L.clay, T, { n: 32, glow: f ? 0.85 : 0.6, fold: 0.05, folds: 8, flip: f });
    for (let i = 0; i < 10; i++) { const a = i / 10 * TAU, l = s * (1.6 + 1.3 * h3(i, x, z)), q = s * (i % 2 ? 0.9 : 0.35); this.k.limb([0, 0.33, 0.66, 1].map((t) => [x + cos(a + t * 0.9) * q * (1 - 0.35 * t), y - t * l, z + sin(a + t * 0.9) * q * (1 - 0.35 * t)]), [0.04 * s, 0.012 * s], L.clay, new THREE.Color(...h), { rad: 5, n: 8, glow: 0.7 }); }
    return this.light([x, y + 0.1 * s, z], c, 1.5, 11, s * 3.6, 0.4);
  }
  curtain(x, y, z, w, h, ry, tint = 0xb8434a, layer = L.cloth, open = 0) { this.k.at(T3(x, y, z, 0, ry), (q) => { for (const f of [false, true]) q.surf((u, v) => { const g = 1 - open * v ** 0.5 * (1 - 0.35 * v); return [(u - 0.5) * w * g + (open ? open * w * 0.25 * v : 0), -v * h, 0.11 * sin(u * 34) * (0.4 + v) + (f ? -0.015 : 0)]; }, 26, 5, layer, tint, { su: w / 1.6, sv: h / 1.6, flip: !f }); }); return this; }
  jar(x, y, z, s = 1, c = 0xffffff, lid = 0xb8434a) { this.lathe([[0.22, 0], [0.42, 0.16], [0.5, 0.44], [0.42, 0.74], [0.26, 0.9], [0.29, 1]].map((q) => q.map((v) => v * s)), T3(x, y, z, 0, x * 3), L.clay, c, { n: 14, su: 2 }); this.lathe([[0.34, 0.9], [0.32, 1.02], [0.16, 1.1], [0, 1.12]].map((q) => q.map((v) => v * s)), T3(x, y, z), L.cloth, lid, { n: 14, fold: 0.07, folds: 7 }); this.ring([x, y + 0.95 * s, z], 0.3 * s, 0.025 * s, T3(0, 0, 0, PI / 2)); return this.ring([x, y + 0.5 * s, z], 0.49 * s, 0.022 * s, T3(0, 0, 0, PI / 2)); }
  // сундук-раковина: ребристая крышка, золотые кромки, камень-замок
  chest(x, y, z, s = 1, ry = 0, tint = 0x3a9a98, part = '') {
    this.k.at(T3(x, y, z, 0, ry, 0, s), (q) => {
      if (part !== 'lid') q.surf((u, v) => { const a = -u * TAU, c = cos(a), d = sin(a), w = 0.86 + 0.1 * v; return [sign(c) * abs(c) ** 0.35 * 0.72 * w, v * 0.55, sign(d) * abs(d) ** 0.35 * 0.48 * w]; }, 24, 3, L.wood, 0xf2d6b4, { su: 4, sv: 0.4 });
      if (part === 'body') { q.surf((u, v) => [(u - 0.5) * 1.3, 0.42, (0.5 - v) * 0.8], 3, 3, L.rug, 0xffd8a0, { su: 1, sv: 0.6, glow: 0.12 }); return; }
      q.surf((u, v) => { const a = u * PI, x = v * 2 - 1, g = 1 + 0.07 * abs(cos(x * PI * 3)), e = sqrt(max(0.12, 1 - abs(x) ** 5)); return [x * 0.75, 0.55 + sin(a) * 0.42 * g * e, cos(a) * 0.5 * g * mix(0.92, 1, e)]; }, 10, 24, L.scale, tint, { su: 2, sv: 2, spec: 0.4, flip: true });
      for (const e of [-0.62, 0, 0.62]) q.tube(Array.from({ length: 9 }, (_, i) => { const a = i / 8 * PI; return [e, 0.55 + sin(a) * 0.47, cos(a) * 0.55]; }), 0.045, L.gold, GOLD, { rad: 6, n: 12 });
      q.box([0, 0.56, 0], [1.5, 0.08, 1.04], L.gold, GOLD, { s: 1 }); q.geo(new THREE.SphereGeometry(0.16, 12, 8), L.gold, GOLD, { m: T3(0, 0.55, 0.53, 0, 0, 0, [1, 1.1, 0.5]) }); q.geo(new THREE.OctahedronGeometry(0.1), L.clay, GEM, { glow: 1, m: T3(0, 0.55, 0.62) });
    }); if (part) return this; return this.light([x + sin(ry) * 0.75 * s, y + 0.6 * s, z + cos(ry) * 0.75 * s], AQUA, 0.25, 2.4, 0.7, 0.35);
  }
  vines(x, y, z, len, seed, c = 0) { const R = mulberry32(seed), n = 3 + floor(R() * 3); for (let i = 0; i < n; i++) { const a = R() * TAU, r = R() * 0.8, l = len * (0.5 + R() * 0.6), X = x + cos(a) * r, Z = z + sin(a) * r; this.k.limb([[X, y, Z], [X + 0.12, y - l * 0.5, Z + 0.08], [X - 0.05, y - l, Z]], [0.035, 0.015], L.moss, 0x8fcf7a, { rad: 4, n: 5 }); for (let j = 1; j < l / 0.4; j++) this.k.geo(new THREE.OctahedronGeometry(0.1), L.moss, [0xa8e88a, 0x7fc87a, 0x9ad8a8][j % 3], { m: T3(X + 0.1 * sin(j * 2.4), y - j * 0.4, Z + 0.1 * cos(j * 2.4), 0.5, j, 0.6, [1.3, 0.35, 0.8]) }); if (c) { this.k.geo(new THREE.SphereGeometry(0.075, 8, 6), L.clay, c === MAG ? 0xffa0dc : 0x9ffcf0, { glow: 1, m: T3(X - 0.05, y - l, Z) }); this.glows.push({ p: [X - 0.05, y - l, Z], c, s: 0.5, k: 0.6 }); } } return this; }
  rail(pts, h = 1.05) { const k = this.k, n = pts.length; for (const e of [h, h * 0.55]) k.tube(pts.map((p, i) => [p[0], p[1] + e - (i % 2 ? 0.07 : 0), p[2]]), e === h ? 0.055 : 0.035, L.cloth, e === h ? 0xd86a58 : 0xe8c890, { rad: 6, n: n * 2 }); pts.forEach((p, i) => { if (i % 2) return; k.limb([[p[0], p[1] - 0.1, p[2]], [p[0] + 0.04, p[1] + h * 0.6, p[2]], [p[0], p[1] + h + 0.22, p[2]]], [0.1, 0.035], L.bone, 0xffffff, { rad: 6, n: 4 }); }); return this; }
}
// рельсы: кость-шпалы и золочёные полозья; y — верх рельса
export function track(r, x, y, z0, z1, gap = 0.95) { const k = r.k; for (let z = z0, i = 0; z < z1; z += gap, i++) k.limb([[x - 1.45, y - 0.3, z], [x, y - 0.2, z + 0.05 * sin(i * 3)], [x + 1.45, y - 0.3, z]], (u) => 0.17 + 0.08 * abs(u * 2 - 1) ** 3, L.bone, i % 3 ? 0xcabfa8 : 0xe2d6bc, { rad: 6, n: 4, flat: 0.8 }); for (const s of [-0.76, 0.76]) { k.box([x + s, y - 0.09, (z0 + z1) / 2], [0.09, 0.14, z1 - z0], L.iron, 0xc09a78, { s: 1.4, skip: 'yzZ', cell: 1.6 }); k.box([x + s, y - 0.01, (z0 + z1) / 2], [0.13, 0.05, z1 - z0], L.gold, 0xffe6b0, { s: 2, skip: 'yzZ', spec: 1, cell: 1.6 }); } }
// Круглый ход с резным кольцом: p — на полу, ry — куда смотрит (внутрь зала), deep — сколько до стены за кольцом
const PORT = 0.42;   // насколько круг хода утоплен в пол
export function portal(r, p, ry, R = 1.7, c = AMB, deep = 1.4, wide = 0.9) {
  const k = r.k, y = p[1] + R - PORT;
  k.at(T3(p[0], y, p[2], 0, ry), (q) => {
    for (let i = 0; i < 18; i++) { const a = i / 18 * TAU; q.box([cos(a) * (R + 0.28), sin(a) * (R + 0.28), 0.1], [0.62, 0.74, 0.7 + 0.12 * (i % 2)], L.flag, i % 3 ? 0xd8ccd8 : 0xa8a2c0, { rz: a, s: 1.4 }); }
    q.surf((u, v) => { const a = u * TAU, w = R + 0.45 + wide * v ** 1.5 + 0.12 * sin(a * 5 + p[2]) * v; return [cos(a) * w, max(sin(a) * w, -R), 0.3 - (deep + 0.3) * v]; }, 32, 4, L.rock, mossy([0.78, 0.7, 0.8], 0.4), { su: 5, sv: 1, flip: true });
    q.geo(new THREE.TorusGeometry(R + 0.02, 0.07, 7, 40), L.gold, GOLD, { m: T3(0, 0, 0.42), su: 12 }); q.geo(new THREE.TorusGeometry(R + 0.58, 0.05, 6, 40), L.gold, GOLD, { m: T3(0, 0, 0.45), su: 12 });
    q.geo(new THREE.OctahedronGeometry(0.22), L.clay, GEM, { m: T3(0, R + 0.3, 0.58, 0, 0, 0, [0.8, 1.2, 0.5]), glow: 1 });
  });
  return r.light([p[0] + sin(ry) * 1.2, y + 0.3, p[2] + cos(ry) * 1.2], c, 1.1, 7, 0);
}
// Прямой ход от a до b (точки на полу) радиусом R
const ring0 = (u, R) => { const a = -0.8 + u * (PI + 1.6); return [cos(a) * R, R - PORT + sin(a) * R]; };
export function passage(r, a, b, R, c = AMB) {
  const k = r.k, l = hypot(b[0] - a[0], b[2] - a[2]), n = max(3, Math.round(l / 0.9));
  k.at(T3(a[0], a[1], a[2], 0, Math.atan2(b[0] - a[0], b[2] - a[2])), (q) => {
    q.surf((u, v) => { const [x, y] = ring0(u, R * (1.02 + 0.03 * sin(v * l * 3 + u * 9) * sin(v * PI))); return [x, y, v * l]; }, 22, n, L.clay, (x, y, z) => { const t = 0.62 + 0.16 * n3(x, y, z); return [t * 1.05, t * 0.92, t * 1.08]; }, { su: 4, sv: l / 2.4, flip: true });
    q.surf((u, v) => [(0.5 - u) * R * 1.75, 0.015, v * l], 5, n, L.flag, 0xe0d4e0, { su: 1.4, sv: l / 2.6 });
    for (let z = 0.9; z < l - 0.4; z += 1.7) q.limb(Array.from({ length: 11 }, (_, i) => { const [x, y] = ring0(i / 10, R * 0.985); return [x, y, z]; }), () => 0.12, L.bone, 0xf0e2cc, { rad: 6, n: 18, bump: 0.12 });
  });
  return r.egg((a[0] + b[0]) / 2, a[1] + 2 * R - 1.05, (a[2] + b[2]) / 2, 0.45, 0.2, c, 1.1, 5);
}

// ---- ПЛАТФОРМА ----  y=0 верх платформы, рельсы y=−1.1; пути x=2.15 и x=7.6
export function hall() {
  const r = new Den(1.2), k = r.k, Z = 40, D = P.HALL.door, R = mulberry32(5);
  const wall = (u, v) => { const a = u * PI, z = (v * 2 - 1) * Z, c = cos(a), s = sin(a), q = 1 + 0.09 * n3(c * 3, s * 3, z * 0.13) + 0.045 * n3(c * 7, s * 7, z * 0.4) - 0.05 * abs(sin(z * PI / 9)) ** 6; return [-0.4 + sign(c) * abs(c) ** 0.8 * 13.4 * q, -1.7 + s ** 0.72 * 15.5 * q, z]; };
  k.surf(wall, 44, 64, L.rock, (x, y, z, n) => { const h = ss(1, 13, y), m = cl(n.y * 1.5 + 0.55 * n3(x * 0.3, y * 0.3, z * 0.3)); return [mix(mix(0.82, 0.55, h), 0.4, m), mix(mix(0.76, 0.5, h), 0.62, m), mix(mix(0.8, 0.86, h), 0.42, m)]; }, { su: 5, sv: 10, flip: true, holes: [hole(0.949, (D + Z) / 2 / Z, 0.04, 2.35 / 2 / Z)] });
  const E = 35.4, floorAt = (x, z, u) => [x, 0.05 * n3(x * 0.5, 0, z * 0.5) * (1 - u ** 6) + 0.7 * max(0, (-x - 10.6) / 2.4) ** 2 * ss(2, 3.6, abs(z - D)), z];
  const paved = (x0, x1, z0, z1) => k.surf((u, v) => floorAt(mix(x0, x1, u), mix(z1, z0, v), (mix(x0, x1, u) + 13) / 12.55), max(2, Math.round((x1 - x0))), max(2, Math.round((z1 - z0) / 1.3)), L.flag, mossy([0.88, 0.82, 0.92], 0.35), { su: (x1 - x0) / 4.2, sv: (z1 - z0) / 4, spec: 0.35 });
  paved(-13, -0.45, -E, E);
  // по концам платформы — ступени вниз, к туннелю
  for (const e of [-1, 1]) { paved(-13, -2.2, e < 0 ? -Z : E, e < 0 ? -E : Z); for (let i = 0; i < 5; i++) k.box([-1.15, -0.284 * (i + 1) - 0.12, e * (E + 0.46 + i * 0.92)], [2.1, 0.24, 0.94], L.rock, i % 2 ? 0xe8dcd0 : 0xc8c0d0, { s: 2.4 }); k.quad([-2.2, -1.5, e * E], [0, 0, e * (Z - E)], [0, 1.52, 0], L.rock, 0x9a94ac, { s: 3 }); k.quad([-2.2, -1.5, e * Z], [0, 0, -e * (Z - E)], [0, 1.52, 0], L.rock, 0x9a94ac, { s: 3 }); }
  for (let z = -E, i = 0; z < E - 1; z += 1.609, i++) { k.box([-0.25, -0.13 + 0.02 * sin(i * 5), z + 0.8], [0.62, 0.3, 1.52], L.rock, i % 2 ? 0xe8dcd0 : 0xc8c0d0, { s: 3, skip: 'y' }); k.box([-0.2, -0.72, z + 0.8], [0.4, 0.9, 1.6], L.rock, 0x8a86a0, { s: 3, skip: 'xyzZ' }); if (i % 2) k.geo(new THREE.OctahedronGeometry(0.1), L.clay, GEM, { glow: 1, m: T3(0.05, -0.13, z + 0.8, 0, 0, 0, [0.5, 1, 1.6]) }); } k.box([-0.42, 0.03, 0], [0.12, 0.04, E * 2], L.gold, GOLD, { s: 2, skip: 'yzZ', cell: 1.6, spec: 0.8 });
  k.surf((u, v) => { const x = -0.1 + u * 13.4, z = (1 - v * 2) * Z; return [x, -1.42 + 0.1 * n3(x * 0.8, 3, z * 0.8) + 1.2 * max(0, (x - 10.4) / 2.6) ** 2, z]; }, 14, 60, L.moss, (x, y, z) => { const t = 0.7 + 0.3 * n3(x, 1, z); return [0.95 * t, 1.0 * t, 1.05 * t]; }, { su: 5, sv: 28 });
  track(r, 2.15, -1.1, -Z, Z); track(r, 7.6, -1.1, -35, 35); for (const e of [-1, 1]) { for (const x of [-0.8, 0.8]) k.limb([[7.6 + x, -1.5, e * 35.4], [7.6 + x, -0.3, e * 35.2], [7.6 + x * 0.6, 0.5, e * 34.5]], [0.3, 0.1], L.bone, 0xf4e8d2, { rad: 8 }); k.limb([[6.3, -0.35, e * 35], [7.6, -0.2, e * 34.8], [8.9, -0.35, e * 35]], () => 0.2, L.bark, 0xc8a888, { rad: 7 }); }
  for (const e of [-1, 1]) { const arch = (u) => { const a = u * PI; return [2.15 + sign(cos(a)) * abs(cos(a)) ** 0.7 * 4.5, -1.6 + max(0, sin(a)) ** 0.7 * 7.5]; }; k.surf((u, v) => { const p = wall(u, e > 0 ? 1 : 0), q = arch(u), t = v; return [mix(q[0], p[0], t), mix(q[1], p[1], t), e * (39.6 - 1.6 * sin(t * PI) + 0.5 * n3(p[0] * t, p[1] * t, 3))]; }, 44, 8, L.rock, mossy([0.7, 0.62, 0.78], 0.4), { su: 5, sv: 1.4, flip: e < 0 }); k.limb(Array.from({ length: 15 }, (_, i) => { const q = arch(i / 14); return [q[0], q[1], e * 39.4]; }), () => 0.5, L.bone, 0xf0e2cc, { rad: 9, bump: 0.1 }); r.eye([-4.6, 8.4, e * 37.6], e > 0 ? PI : 0, 1.9, 0.75, AMB, 1.6); r.light([2.6, 3, e * 36], MAG, 1.4, 11, 0); }
  // рёбра зверя и хребет
  for (let z = -36, i = 0; z <= 36; z += 9, i++) {
    const w = 1 + 0.04 * sin(i * 2.2);
    for (const s of [-1, 1]) { const f = s < 0 ? -10.9 : 11.2; k.limb([[-0.4, 12.6, z + 0.5], [mix(-0.4, f, 0.45), 11.9 * w, z + 0.15], [mix(-0.4, f, 0.86), 8.6, z - 0.35], [f * 1.02, 4.4, z - 0.6], [f * 0.95, 0.9, z - 0.3], [f * 0.86, -1.2, z + 0.4]], (u) => 0.95 * (1 - u) ** 0.6 + 0.3 + 0.12 * sin(u * 9), L.bone, (x, y, zz, n) => { const m = cl(n.y * 1.4 - 0.3 + 0.7 * n3(x * 0.7, y * 0.7, zz * 0.7)) * ss(9, 2, y), d = 0.94 + 0.14 * n3(x, y, zz); return [mix(BONE[0] * d, 0.42, m), mix(BONE[1] * d, 0.62, m), mix(BONE[2] * d, 0.32, m)]; }, { rad: 11, n: 22, bump: 0.08, seed: i, flat: 0.72 }); }
  }
  for (let z = -39, i = 0; z <= 39; z += 3, i++) { k.geo(new THREE.SphereGeometry(1.15, 14, 9), L.bone, 0xf4e8d2, { m: T3(-0.4, 12.9, z, 0, 0, 0, [1.1, 0.85, 1.12]), su: 3 }); k.limb([[-0.4, 12.4, z], [-0.4, 11.5, z + 0.35], [-0.4, 10.5, z + 1.1]], [0.5, 0.06], L.bone, 0xe8dcc0, { rad: 7, n: 5 }); }
  // корни, пробившие свод
  for (const [x, z, t, q] of [[-9.8, -12.6, 1.1, 1], [-9.2, 13.5, 1.35, 2], [10.6, -7, 1.0, 3], [10.8, 22, 1.2, 4], [-10, 31, 0.8, 5]]) { const s = sign(x); k.limb([[x * 0.72, 13.5, z - 3], [x * 0.86, 9, z - 1.4], [x, 5, z + 0.6], [x * 1.01, 1.6, z], [x * 0.94, -1.4, z + 0.5]], (u) => t * (0.55 + 0.35 * u + 0.5 * u ** 6), L.bark, mossy([0.92, 0.8, 0.86], 0.9), { rad: 11, bump: 0.24, seed: q }); for (let i = 0; i < 5; i++) { const a = i / 5 * TAU + q; k.limb([[x, 0.9, z], [x + cos(a) * t * 1.6, 0.4, z + sin(a) * t * 1.6], [x + cos(a + 0.3) * t * 2.6 * (s * cos(a) > 0 ? 0.6 : 1), -0.35, z + sin(a + 0.3) * t * 2.9]], [t * 0.4, 0.05], L.bark, mossy([0.92, 0.8, 0.86], 0.8), { rad: 7, bump: 0.2, seed: i }); } r.shelf([x - s * t * 0.75, 2.6, z], [-s, 0, 0], 0.85, q % 2 ? AQUA : MAG, 0.7); }
  // живые фонари
  for (let z = -31.5, i = 0; z < 36; z += 9, i++) { r.egg(-5 + 0.8 * sin(i * 2), 5.6 + 0.7 * cos(i * 3), z, 6.4, 0.95, AMB, 2.3, 15); r.egg(5 + sin(i), 7.8 + 0.5 * sin(i * 4), z + 3.4, 4.2, 0.72, i % 2 ? MAG : AQUA, 1.7, 14); r.vines(-8 + 2 * sin(i * 5), 11.2, z + 5, 3.6, i + 3, i % 2 ? MAG : AQUA); r.vines(9, 10, z + 1, 4.2, i + 30, AQUA); }
  // парящие колокола с бахромой: ни звери, ни цветы
  for (const [x, y, z, s, c] of [[4.6, 8.6, -20, 1.5, VIOL], [-2.2, 8.2, -2.5, 1.2, MAG], [5.2, 9, 12, 1.7, AQUA], [-3.4, 8.8, 24, 1.3, VIOL]]) r.bell(x, y, z, s, c);
  // грибной сад у стены, полки за путями
  for (let i = 0; i < 26; i++) { const z = -35 + R() * 72; if (abs(z - D) < 5) continue; r.shroom(-10.9 + R() * 1.6, 0.05, z, 0.5 + R() * 1.7, 0.35 + R() * 0.65, [AQUA, VIOL, MAG][i % 3], i % 4 ? 0 : 0.6, (R() - 0.3) * 0.5); } for (let i = 0; i < 12; i++) r.shelf([12.0, 0.8 + R() * 4.5, -34 + i * 6.2], [-1, 0, 0], 0.8 + R() * 0.7, i % 3 ? AQUA : MAG, i % 2 ? 0.7 : 0); for (let i = 0; i < 14; i++) r.shroom(10.5 + R(), -1.2, -36 + i * 5.3, 0.6 + R() * 0.8, 0.4 + R() * 0.5, i % 2 ? VIOL : AQUA, 0);
  // глаза в стене за путями и большой над торцом
  for (const [z, y, s, o, c] of [[-24, 5.8, 1.1, 0.55, AMB], [-13.5, 7.2, 0.7, 0.25, AQUA], [3, 5.6, 1.5, 0.75, AMB], [14, 7.4, 0.8, 0.5, MAG], [27.5, 5.6, 1.2, 0.1, AMB]]) r.eye([13.2 - 0.12 * y, y, z], -PI / 2, s, o, c, 1.1);
  // ход в шахту, занавес, резные столбы-идолы
  portal(r, [-11.4, 0, D], PI / 2, 1.95, AMB, 2.7, 1.5); r.curtain(-10.85, 3.5, D + 1.05, 1.6, 3.4, PI / 2, 0xffffff, L.rug, 0.55);
  for (const z of [D - 4, D + 4]) { r.lathe([[0.7, 0], [0.62, 0.3], [0.45, 0.5], [0.5, 1.4], [0.72, 1.9], [0.78, 2.5], [0.6, 3.05], [0.2, 3.3], [0, 3.32]], T3(-9.6, 0, z), L.flag, 0xc4bcd8, { n: 16, su: 3, sv: 1.6 }); r.eye([-9.05, 2.3, z], PI / 2, 0.42, 0.55, AQUA, 0.6); r.ring([-9.6, 1.5, z], 0.56, 0.07, T3(0, 0, 0, PI / 2)); r.ring([-9.6, 3.0, z], 0.64, 0.06, T3(0, 0, 0, PI / 2)); }
  k.surf((u, v) => [-7.2 + u * 5, 0.09, D + 3 - v * 6], 6, 8, L.rug, 0xffffff, { su: 2, sv: 2.4 });
  for (let i = 0; i < 40; i++) r.glows.push({ p: [-11 + R() * 21, 0.8 + R() * 9, -36 + R() * 72], c: [AQUA, AMB, MAG][i % 3], s: 0.12 + R() * 0.12, k: 0.9 });
  return r;
}

// ---- ПОЕЗД «ГЛУБИННИК» ----  y=0 верх рельса, нос −z; ширина 3.5, высота 5.2, локомотив 20 м
function wheels(r, zs, R = 0.6) { const k = r.k; for (const z of zs) { for (const s of [-1, 1]) { k.at(T3(s * 0.84, R, z, 0, 0, PI / 2), (q) => { q.geo(new THREE.TorusGeometry(R - 0.07, 0.08, 7, 26), L.iron, 0xd8c8b8, { m: T3(0, 0, 0, PI / 2), su: 10 }); q.geo(new THREE.TorusGeometry(R * 0.72, 0.05, 6, 22), L.gold, GOLD, { m: T3(0, -s * 0.05, 0, PI / 2), su: 8 }); for (let i = 0; i < 7; i++) { const a = i / 7 * TAU; q.limb([[0, 0, 0], [cos(a + 0.25) * R * 0.45, -s * 0.04, sin(a + 0.25) * R * 0.45], [cos(a) * R * 0.86, 0, sin(a) * R * 0.86]], [0.075, 0.05], L.gold, GOLD, { rad: 5, n: 3 }); } q.geo(new THREE.SphereGeometry(0.17, 10, 8), L.gold, 0xffdf9a, { m: T3(0, -s * 0.06, 0) }); }); } k.box([0, R, z], [1.6, 0.16, 0.16], L.iron, 0x8a8a94, { s: 1 }); } }
function hull(r, { z0, z1, w, y0, y1, nose = 0, tail = 0, r0 = 0.72, cy0 = 3.15, holes, tint, inner, nv, nu = 40, pw = 0.72 }) {
  const f = (o) => (u, v) => { const z = mix(z0, z1, v), a = nose ? ss(0, 1, (z - z0) / nose) ** 0.55 : 1, b = tail ? cl((z1 - z) / tail) ** 0.45 : 1, Y1 = typeof y1 === 'function' ? y1(z) : y1, c = (y0 + Y1) / 2, h = (Y1 - y0) / 2, t = u * TAU + PI / 2, C = cos(t), S = -sin(t), q = min(a, 0.74 + 0.26 * b), rx = mix(r0, w, q) - o, ry = mix(r0, h, q) - o, p = mix(1, pw, q); return [sign(C) * abs(C) ** p * rx, mix(cy0, c, a) + sign(S) * abs(S) ** p * ry, z]; };
  const F = f(0), n = nv || Math.round((z1 - z0) / 0.38);
  r.k.surf(F, nu, n, L.scale, tint, { su: 7, sv: (z1 - z0) / 1.7, holes, spec: 0.55, flip: true }); r.k.surf(f(0.09), nu, n, L.clay, inner || 0xa88a9a, { su: 5, sv: (z1 - z0) / 3, holes, flip: false });
  for (const h of holes) if (!h.bare) { const pts = Array.from({ length: 25 }, (_, i) => { const a = i / 24 * TAU; return F(h.u + cos(a) * h.ru, h.v + sin(a) * h.rv); }); r.k.tube(pts, h.t || 0.085, L.gold, GOLD, { rad: 7, n: 36, spec: 0.8 }); }
  return F;
}
const skin = (x, y, z, n) => { const b = ss(1.0, 2.6, y), s = 0.9 + 0.14 * n3(x, y * 0.7, z * 0.7); return [mix(0.95, 0.3, b) * s, mix(0.78, 0.66, b) * s, mix(0.66, 0.74, b) * s]; };
function fin(r, z0, z1, y, h, n = 7) { const k = r.k, T = Array.from({ length: n }, (_, i) => { const u = i / (n - 1), z = mix(z0, z1, u), H = h * sin((0.12 + 0.8 * u) * PI) ** 0.7; return [[0, y(z) - 0.1, z], [0, y(z) + H * 0.55, z + H * 0.3], [0, y(z) + H, z + H * 0.85]]; }); for (const t of T) k.limb(t, [0.1, 0.025], L.bone, 0xffffff, { rad: 6, n: 5 }); for (const f of [false, true]) k.surf((u, v) => { const a = u * (n - 1), i = min(n - 2, floor(a)), q = a - i, c = new THREE.QuadraticBezierCurve3(...T[i].map((p) => new THREE.Vector3(...p))).getPoint(v), d = new THREE.QuadraticBezierCurve3(...T[i + 1].map((p) => new THREE.Vector3(...p))).getPoint(v); const g = 1 - 0.14 * sin(q * PI) * v; return [0.05 * sin(q * PI) * v, mix(y(mix(z0, z1, u)), mix(c.y, d.y, q), g), mix(c.z, d.z, q)]; }, (n - 1) * 4, 6, L.cloth, 0xff8a5a, { flip: f, glow: 0.34, su: 5, sv: 1 }); }
const link = (k, z) => { for (let i = 0; i < 4; i++) k.geo(new THREE.SphereGeometry(0.24, 9, 7), L.bone, 0xf4e8d2, { m: T3(0, 1.05, z + i * 0.36, 0, 0, i * 0.8, [1.2, 0.8, 0.7]) }); };
const sideR = 0.25, sideL = 0.75;
export function loco() {
  const r = new Den(0.8), k = r.k, top = (z) => 4.35 + 0.85 * exp(-(((z + 5.6) / 4.2) ** 2)) - 0.012 * (z + 5) * (z > -5 ? 1 : 0);
  const V = (z) => (z + 10) / 20, H = [];
  for (const u of [sideR, sideL]) { H.push(hole(u, V(-7.7), 0.062, 0.043), Object.assign(hole(u, V(-5.3), 0.118, 0.034), { t: 0.11 })); for (let i = 0; i < 5; i++) H.push(Object.assign(hole(u - (u < 0.5 ? -1 : 1) * 0, V(-1.9 + i * 1.75), 0.085 - 0.006 * abs(i - 2), 0.024), { t: 0.07 })); }
  const F = hull(r, { z0: -10, z1: 10, w: 1.75, y0: 1.02, y1: top, nose: 2.9, tail: 2.4, r0: 1.4, cy0: 3.2, holes: H, tint: skin, inner: 0xa890b8, nv: 78, nu: 56 });
  // глаз-окно на носу: кольцо, веки-лепестки, тонкие золотые ресницы
  k.geo(new THREE.TorusGeometry(1.42, 0.16, 10, 48), L.gold, GOLD, { m: T3(0, 3.2, -10), su: 16, spec: 1 }); k.geo(new THREE.TorusGeometry(0.72, 0.035, 6, 30), L.gold, GOLD, { m: T3(0, 3.2, -10.12), su: 8 }); for (let i = 0; i < 8; i++) { const a = i / 8 * TAU + 0.39; k.tube([[cos(a) * 0.72, 3.2 + sin(a) * 0.72, -10.12], [cos(a) * 1.42, 3.2 + sin(a) * 1.42, -10.05]], 0.032, L.gold, GOLD, { curve: false, rad: 6 }); } for (let i = 0; i < 9; i++) { const a = PI * (0.1 + 0.8 * i / 8); k.limb([[cos(a) * 1.46, 3.2 + sin(a) * 1.46, -9.9], [cos(a) * 1.82, 3.2 + sin(a) * 1.78, -10.3], [cos(a) * 2.05, 3.25 + sin(a) * 2.15, -10.1]], [0.14, 0.02], L.bone, 0xffffff, { rad: 6, n: 4 }); }
  // удочка с фонарём
  k.limb([[0, top(-7) - 0.15, -6.9], [0, 6.0, -8.6], [0, 6.35, -10.6], [0, 5.7, -12.1], [0, 5.1, -12.5]], [0.24, 0.06], L.bark, 0x7ab0a4, { rad: 8, bump: 0.1 }); r.egg(0, 4.35, -12.55, 0, 0.55, AMB, 2.2, 14);
  // челюсть-отбойник из бивней
  k.limb([[-1.6, 1.25, -8.7], [-1.25, 0.95, -10.2], [0, 0.85, -10.95], [1.25, 0.95, -10.2], [1.6, 1.25, -8.7]], () => 0.26, L.bone, 0xf4e8d2, { rad: 9, n: 18, bump: 0.05 }); for (let i = -4; i <= 4; i++) { const x = i * 0.33, z = -10.9 + abs(i) * 0.19; k.limb([[x, 1.0, z], [x * 1.12, 0.55, z - 0.45], [x * 1.2, 0.62 + 0.25 * (i % 2 ? 1 : 0), z - 0.85]], [0.13, 0.02], L.bone, 0xffffff, { rad: 6, n: 5 }); } for (const s of [-1, 1]) k.limb([[s * 1.45, 1.4, -8.9], [s * 1.95, 1.5, -10.2], [s * 1.7, 2.3, -11.4]], [0.24, 0.03], L.bone, 0xffffff, { rad: 8 });
  for (const s of [-1, 1]) { r.egg(s * 1.35, 1.95, -9.55, 0, 0.24, AMB, 0, 1); }
  // плавники, жабры, трубы-кораллы
  fin(r, -3.4, 8.6, (z) => top(z) - 0.03, 1.15, 9); for (const [x, z, h] of [[0.42, -3.9, 0.9], [-0.42, -3.7, 1.15], [0, -4.3, 1.4]]) { r.lathe([[0.2, 0], [0.14, 0.4], [0.16, h * 0.8], [0.3, h], [0.24, h + 0.04], [0.12, h * 0.8]], T3(x, top(z) - 0.15, z, 0, 0, -x * 0.3), L.gold, 0xe8a878, { n: 12 }); r.glows.push({ p: [x * 1.1, top(z) + h - 0.1, z], c: MAG, s: 0.6, k: 0.5 }); }
  for (const s of [-1, 1]) { for (let i = 0; i < 3; i++) k.surf((u, v) => { const a = mix(-1, 1, u), b = cos(a * 1.5); return [s * (1.7 + 0.3 * v * b), 2.8 + (1.25 - i * 0.1) * a, -3.85 + i * 0.42 - 0.22 * b + 0.62 * v * b]; }, 14, 3, L.cloth, 0xe0525e, { flip: s < 0, glow: 0.2 }); for (let i = 0; i < 3; i++) k.surf((u, v) => { const a = mix(-1, 1, u), b = cos(a * 1.5); return [s * (1.69 + 0.3 * v * b), 2.8 + (1.25 - i * 0.1) * a, -3.84 + i * 0.42 - 0.22 * b + 0.62 * v * b]; }, 14, 3, L.cloth, 0xe0525e, { flip: s > 0, glow: 0.2 }); }
  // сердце-кристалл в рёбрах
  r.gems(0, 1.5, 1.6, 2.3, 9, 11, PINK, MAG, 1.6); r.gems(0, 1.5, 4.0, 1.7, 6, 12, VIO, VIOL, 0.9); r.gems(0, 1.5, -0.8, 1.6, 6, 13, PINK, MAG, 0.9); for (const z of [-1, 1.6, 4.2]) for (const s of [-1, 1]) r.lamps.push({ p: [s * 2.9, 2.6, z], c: MAG, k: 0.55, r: 4 }); r.glows.push({ p: [0, 2.7, 1.6], c: MAG, s: 4.2, k: 0.5 });
  // рама и ходовая
  k.box([0, 1.0, 0], [2.3, 0.26, 17], L.iron, 0x9a8a92, { s: 1.6 }); for (const s of [-1, 1]) { k.tube([[s * 1.62, 1.06, -8.4], [s * 1.74, 1.05, 0], [s * 1.62, 1.06, 9.2]], 0.1, L.gold, GOLD, { rad: 7, n: 20, spec: 0.6 }); for (const z of [-5.3]) for (const y of [0.45, 0.85]) k.box([s * (2.06 - y * 0.2), y, z], [0.5, 0.08, 1.15], L.wood, 0xf0d0a8, { s: 1.2 }); for (const [a, b] of [[-2.5, 0], [0, 2.5]]) k.limb([[s * 1.02, 0.6, a], [s * 1.08, 0.66, (a + b) / 2], [s * 1.02, 0.6, b]], (u) => 0.07 + 0.05 * abs(u * 2 - 1) ** 3, L.bone, 0xffffff, { rad: 6 }); }
  wheels(r, [-7.2, -5.4], 0.5); wheels(r, [-2.5, 0, 2.5], 0.68); wheels(r, [5.6, 7.4], 0.5);
  // кабина: пол, пульт-раковина, рычаг, кресло, приборы-жемчужины
  k.box([0, 1.42, -6.2], [3.0, 0.08, 5.2], L.wood, 0xffffff, { s: 1.8 }); k.surf((u, v) => { const t = mix(-1, 1, u) * 2.0, d = v; return [t * 0.62 * (1 - 0.1 * d), 2.12 + 0.34 * d + 0.05 * cos(t * 9) * d, -8.05 - 0.75 * d + 0.22 * t * t]; }, 20, 4, L.wood, 0xf0c8a0, { su: 2, sv: 0.6 }); k.surf((u, v) => { const t = mix(-1, 1, u) * 2.0; return [t * 0.62, mix(1.45, 2.12, v), -8.25 + 0.2 * v + 0.22 * t * t]; }, 14, 3, L.scale, 0x3a8a94, { su: 2, sv: 0.6 });
  for (const [x, s, c] of [[-0.78, 0.15, 0xffd98a], [-0.42, 0.2, 0x8ffcec], [0, 0.24, 0xffa8de], [0.42, 0.2, 0xffd98a]]) { const y = 2.36, z = -8.3 + 0.22 * (x / 0.62) ** 2; k.geo(new THREE.SphereGeometry(s, 14, 10), L.clay, c, { glow: 0.85, m: T3(x, y, z, -0.6, 0, 0, [1, 1, 0.5]) }); k.box([x, y + s * 0.28 + 0.02, z + s * 0.44], [0.025, s * 0.85, 0.02], L.iron, 0x3a2030, { rx: -0.6, rz: x * 2 }); k.geo(new THREE.SphereGeometry(s * 0.2, 8, 6), L.gold, GOLD, { m: T3(x, y + s * 0.27, z + s * 0.42) }); r.ring([x, y, z], s * 1.12, 0.035, T3(0, 0, 0, -0.6)); r.glows.push({ p: [x, y, z + 0.1], c: c === 0xffa8de ? MAG : c === 0x8ffcec ? AQUA : AMB, s: 0.4, k: 0.4 }); }
  k.limb([[0.85, 2.1, -7.75], [0.88, 2.5, -7.7], [0.85, 2.85, -7.95]], [0.07, 0.04], L.bone, 0xffffff, { rad: 7, n: 5 }); k.geo(new THREE.SphereGeometry(0.11, 12, 9), L.clay, 0xff5a4a, { glow: 0.4, m: T3(0.85, 2.9, -7.98) }); for (const s of [-1, 0, 1]) k.geo(new THREE.OctahedronGeometry(0.05), L.clay, [GEM, 0xfff0c0, 0xff8a5a][s + 1], { glow: 1, m: T3(1.08, 2.36 + s * 0.02, -8.0 + s * 0.2) });
  r.lathe([[0.1, 0], [0.09, 0.4], [0.42, 0.5], [0.46, 0.6], [0.3, 0.66], [0, 0.66]], T3(0, 1.46, -6.2), L.cloth, 0xb8434a, { n: 16 }); k.surf((u, v) => { const a = mix(0.25, PI - 0.25, u); return [cos(a) * 0.5, 2.05 + v * 0.75 * sin(a) ** 0.5, -6.3 + sin(a) * 0.45]; }, 12, 4, L.rug, 0xffffff, { su: 1, sv: 0.6, flip: true }); r.egg(0, 4.15, -6.0, 0.6, 0.22, AMB, 0.95, 5);
  for (const z of [-8.9, -6.6, -4.3]) { const V0 = (z + 10) / 20; k.limb(Array.from({ length: 13 }, (_, i) => { const p = F(0.16 + 0.68 * i / 12, V0); return [p[0] * 0.93, 3.1 + (p[1] - 3.1) * 0.94, z]; }), () => 0.1, L.bone, 0xf4e8d2, { rad: 7, n: 24, bump: 0.1 }); }
  for (const f of [0, 1]) { r.vines(1.2 - 2.4 * f, 4.1, -4.1, 0.9, 71 + f, 0); } k.surf((u, v) => [mix(-1.5, 1.5, u), mix(1.45, 4.6, v), -3.7], 6, 6, L.wood, 0xd8a888, { su: 2, sv: 2, flip: true });
  link(k, 9.9);
  return r;
}
// вагон с рёбрами: в нём ездит добыча. Дальше координаты всего поезда, shift сдвигает их к середине вагона
export function cargo() {
  const r = new Den(0.8), k = r.k; r.shift = -19.4;
  // вагон 1: лежачие рёбра с добычей, z 11.4…27.4
  { const a = 11.4, b = 27.4; k.box([0, 1.02, (a + b) / 2], [2.4, 0.26, b - a], L.iron, 0x9a8a92, { s: 1.6 }); k.box([0, 1.27, (a + b) / 2], [3.4, 0.2, b - a], L.wood, 0xffffff, { s: 2, rot: 1 }); for (const s of [-1, 1]) k.tube([[s * 1.72, 1.27, a], [s * 1.72, 1.27, b]], 0.1, L.gold, GOLD, { curve: false, rad: 7, n: 12 });
    for (let i = 0; i < 9; i++) { const z = a + 0.7 + i * (b - a - 1.4) / 8, h = 4.5 + 0.35 * sin(i / 8 * PI); for (const s of [-1, 1]) k.limb([[s * 1.5, 1.2, z], [s * 1.86, 2.4, z + 0.1], [s * 1.45, 3.9, z + 0.15], [s * 0.3, h, z + 0.05], [0, h, z]], [0.16, 0.1], L.bone, 0xffffff, { rad: 7, n: 10 }); k.geo(new THREE.SphereGeometry(0.24, 9, 7), L.bone, 0xf4e8d2, { m: T3(0, h, z, 0, 0, 0, [1.1, 0.8, 1.3]) }); } k.tube(Array.from({ length: 9 }, (_, i) => [0, 4.5 + 0.35 * sin(i / 8 * PI), a + 0.7 + i * (b - a - 1.4) / 8]), 0.12, L.bone, 0xe8dcc0, { rad: 7, n: 24 });
    for (const f of [false, true]) k.surf((u, v) => { const z = a + 0.7 + u * 7.3, h = 4.62 + 0.3 * sin(u * 0.5 * PI), t = (v * 2 - 1) * 1.25; return [sin(t) * 1.8, 2.75 + cos(t) * (h - 2.7) - 0.12 * abs(sin(u * PI * 4)), z]; }, 32, 12, L.rug, 0xffe6d8, { su: 4, sv: 3, flip: f });
    r.gems(0.9, 1.38, 22.6, 1.1, 7, 21); r.gems(-0.95, 1.38, 23.6, 0.8, 6, 22, VIO, VIOL, 0.5); for (const z of [15.2, 19, 23]) r.egg(0, 3.7, z, 0.9, 0.26, AMB, 0.8, 6);
    wheels(r, [13, 14.6, 24.2, 25.8], 0.5); link(k, 27.3); }
  return r;
}
export function cabin() {
  const r = new Den(0.8), k = r.k; r.shift = -36.8;
  // вагон 2: раковина для людей, z 28.8…44.8
  { const a = 28.8, b = 44.8, VV = (z) => (z - a) / (b - a), hs = []; for (const u of [sideR, sideL]) { for (let i = 0; i < 5; i++) hs.push(hole(u, VV(32.1 + i * 2.35), 0.066, 0.05)); hs.push(Object.assign(hole(u, VV(30.2), 0.112, 0.042), { t: 0.1 })); }
    hull(r, { z0: a, z1: b, w: 1.75, y0: 1.02, y1: (z) => 4.45 + 0.22 * sin((z - a) / 16 * PI), nose: 1.6, tail: 2, r0: 1.3, cy0: 2.75, holes: hs, tint: (x, y, z, n) => { const c = skin(x, y, z, n); return [c[1] * 0.98, c[0] * 0.72 + 0.06, c[2] * 0.95]; }, inner: 0xe8b890, nv: 60 });
    k.box([0, 1.42, 36.8], [3.1, 0.08, 15], L.wood, 0xffffff, { s: 1.8 }); for (const s of [-1, 1]) for (let i = 0; i < 5; i++) k.box([s * 1.05, 1.75, 32.1 + i * 2.35], [0.8, 0.5, 1.5], L.rug, 0xffffff, { s: 1.6 }); for (const z of [32, 36, 40]) r.egg(0, 3.7, z, 0.6, 0.24, AMB, 0.8, 6); for (const s of [-1, 1]) for (let i = 0; i < 5; i++) r.glows.push({ p: [s * 1.7, 2.75, 32.1 + i * 2.35], c: AMB, s: 1, k: 0.35 }); k.box([0, 1.0, 36.8], [2.3, 0.26, 14], L.iron, 0x9a8a92, { s: 1.6 }); for (const s of [-1, 1]) k.box([s * 1.95, 0.75, 30.2], [0.5, 0.08, 1.1], L.wood, 0xf0d0a8, { s: 1.2 }); fin(r, 32, 43, (z) => 4.43 + 0.22 * sin((z - a) / 16 * PI), 0.75, 8); wheels(r, [31.6, 33.2, 40.8, 42.4], 0.5); }
  return r;
}

// ---- ШАХТА ----  круглая, лестница обвивает клетку из корней, внутри ходит фонарь-клеть
export function shaft() {
  const r = new Den(1.1), k = r.k, H = 17, S0 = 0.7; const wall = (u, v) => { const a = u * TAU + S0, y = -0.4 + v * H, q = 1 + 0.07 * n3(cos(a) * 3, y * 0.3, sin(a) * 3) + 0.03 * n3(cos(a) * 8, y * 0.8, sin(a) * 8); return [cos(a) * 9.2 * q, y, sin(a) * 9.2 * q]; };
  k.surf(wall, 52, 22, L.rock, (x, y, z, n) => { const h = ss(0, 16, y), m = cl(n.y * 2 + 0.7 * n3(x * 0.35, y * 0.35, z * 0.35)); return [mix(mix(0.9, 0.55, h), 0.4, m), mix(mix(0.78, 0.52, h), 0.62, m), mix(mix(0.8, 0.95, h), 0.42, m)]; }, { su: 9, sv: 3, holes: [[PI, 0, 2.3], [TAU, 0, 2.3], [PI * 1.5, 0, 2.05], [PI * 1.5, P.UP, 2.05]].map(([a, y, R]) => hole((a - S0) / TAU, (y + 1.4 + 0.4) / H, R / 9.2 / TAU, R / H)) });
  k.surf((u, v) => { const a = -u * TAU, R = 9.6 * v; return [cos(a) * R, 0.05 * n3(cos(a) * R * 0.6, 0, sin(a) * R * 0.6), sin(a) * R]; }, 40, 9, L.flag, mossy([0.9, 0.82, 0.92], 0.3), { su: 8, sv: 3, flip: true, spec: 0.3 }); for (const q of [2.9, 6.6]) r.ring([0, 0.05, 0], q, 0.09, T3(0, 0, 0, PI / 2), L.gold, GOLD, { spec: 0.6 });
  // три перевитых корня держат клеть
  for (let i = 0; i < 3; i++) { const a0 = i / 3 * TAU + 1.0; k.limb(Array.from({ length: 11 }, (_, j) => { const y = -0.6 + j * 1.8, a = a0 + y * 0.08, q = 2.75 + 0.18 * sin(y * 0.8 + i) + 1.1 * exp(-(y + 0.6) * 1.2); return [cos(a) * q, y, sin(a) * q]; }), (u) => 0.52 + 0.08 * sin(u * 14 + i) + 0.4 * exp(-u * 14), L.bark, mossy([0.95, 0.84, 0.88], 0.8), { rad: 9, bump: 0.22, seed: i }); }
  // свод над шахтой
  k.surf((u, v) => { const a = u * TAU + S0, q = 9.5 * cos(v * PI / 2) ** 0.7, b = 1 + 0.06 * n3(cos(a) * 3, v * 4 + 9, sin(a) * 3); return [cos(a) * q * b, 16.2 + 3.2 * sin(v * PI / 2) * b, sin(a) * q * b]; }, 40, 7, L.rock, (x, y, z) => { const s = 0.85 + 0.2 * n3(x * 0.3, y, z * 0.3); return [0.5 * s, 0.46 * s, 0.85 * s]; }, { su: 9, sv: 2 });
  // ступени-шляпки
  const { turn, n, a0: ST0 } = P.STAIR, hgt = P.UP, S = (u) => { const a = ST0 + u * turn; return [a, u * hgt]; };
  for (let i = 0; i < n; i++) { const [a, y] = S((i + 1) / n), c = cos(a), s = sin(a); k.at(T3(c * 4.55, y - 0.02, s * 4.55, 0, -a), (q) => { q.surf((u, v) => { const t = -u * TAU, X = sign(cos(t)) * abs(cos(t)) ** 0.7 * 1.32 * v, W = sign(sin(t)) * abs(sin(t)) ** 0.7 * (0.5 + 0.12 * cos(t)) * v; return [X, 0, W]; }, 16, 1, L.flag, i % 3 ? 0xe4d8e8 : 0xc4bcdc, { su: 1, sv: 0.6, flip: true }); q.surf((u, v) => { const t = -u * TAU, g = 1 - v ** 3; return [sign(cos(t)) * abs(cos(t)) ** 0.7 * 1.32 * g - v * 0.5, -v * 0.34, sign(sin(t)) * abs(sin(t)) ** 0.7 * (0.5 + 0.12 * cos(t)) * g]; }, 16, 2, L.bone, i % 2 ? 0x9fd8e0 : 0xb8b0e8, { glow: 0.2, flip: true, su: 4 }); }); if (i % 6 === 3) r.light([c * 4.6, y - 0.5, s * 4.6], i % 12 === 3 ? AQUA : VIOL, 0.55, 5, 1.6, 0.18); }
  r.rail(Array.from({ length: 45 }, (_, i) => { const [a, y] = S(i / 44); return [cos(a) * 5.8, y, sin(a) * 5.8]; }), 1.05);
  // площадки этажей с круглыми ходами
  const deck = (a0, a1, y) => { k.surf((u, v) => { const a = mix(a0, a1, u), q = mix(5.5, 9.4, v); return [cos(a) * q, y, sin(a) * q]; }, 16, 4, L.flag, mossy([0.92, 0.84, 0.94], 0.25), { su: 4, sv: 1.4 }); k.surf((u, v) => { const a = mix(a0, a1, u), q = 5.5 + 3.8 * v ** 0.8; return [cos(a) * q, y - 0.02 - 1.3 * sqrt(v), sin(a) * q]; }, 16, 5, L.bone, 0xa89cc8, { su: 9, glow: 0.05, flip: true }); };
  { const a = ST0 + turn; deck(a - 0.15, a + 1.5, hgt); portal(r, [cos(a + 0.8) * 8.25, hgt, sin(a + 0.8) * 8.25], -PI / 2 - (a + 0.8), 1.65);
    for (const [q, w] of [[a + 0.3, a + 0.63], [a + 0.99, a + 1.48]]) r.rail(Array.from({ length: 5 }, (_, i) => { const t = mix(q, w, i / 4); return [cos(t) * 5.65, hgt, sin(t) * 5.65]; }));
    // мостик от яруса к клетке
    for (let i = 0; i < 6; i++) k.box([0, hgt - 0.05, -1.95 - i * 0.66], [1.5, 0.1, 0.6], L.wood, i % 2 ? 0xffffff : 0xe0c8b0, { s: 1.4 }); for (const s of [-1, 1]) { k.limb([[s * 0.7, hgt - 0.2, -1.6], [s * 0.72, hgt - 0.5, -3.6], [s * 0.7, hgt - 0.2, -5.8]], [0.13, 0.13], L.bark, 0xc8a888, { rad: 7 }); r.rail([-2.2, -3.0, -3.8, -4.6, -5.4].map((z) => [s * 0.78, hgt, z])); } }
  portal(r, [-8.25, 0, 0], PI / 2, 1.9); portal(r, [8.25, 0, 0], -PI / 2, 1.9); portal(r, [0, 0, -8.25], 0, 1.65, MAG); r.curtain(0.85, 3.05, -7.7, 1.3, 2.9, 0, 0xffffff, L.rug, 0.55);
  passage(r, [-8.1, 0, 0], [-12.2, 0, 0], 1.9); passage(r, [8.1, 0, 0], [14.4, 0, 0], 1.9); passage(r, [0, 0, -8.1], [0, 0, -11.6], 1.65, MAG); passage(r, [0, hgt, -8.1], [0, hgt, -11.4], 1.65);
  for (let i = 0; i < 7; i++) { const a = i * 0.9 + 0.35, y = 2.6 + (i * 2.3) % 11; r.shelf([cos(a) * 8.8, y, sin(a) * 8.8], [-cos(a), 0, -sin(a)], 1.0 + 0.3 * (i % 2), i % 2 ? AQUA : MAG, 0.9); } r.egg(5.6, 6.2, 5.0, 10, 0.75, AMB, 2, 12); r.egg(-5.8, 7.5, -4.2, 9, 0.8, AMB, 2, 12); r.egg(-3, 12, 6.8, 5, 0.7, MAG, 1.6, 11); r.egg(7, 11.5, -3, 5, 0.7, VIOL, 1.4, 11); r.vines(-6, 14, 4, 6, 3, AQUA); r.vines(6, 14, 1, 5, 4, MAG);
  r.eye([cos(4.0) * 9.5, 6.2, sin(4.0) * 9.5], -PI / 2 - 4.0, 1.5, 0.7, AMB, 1.3); for (let i = 0; i < 9; i++) { const a = 2.2 + i * 0.22; if (abs(a - PI) < 0.36) continue; r.shroom(cos(a) * 7.9, 0, sin(a) * 7.9, 0.5 + (i * 0.37) % 1.3, 0.4 + (i * 0.23) % 0.5, [AQUA, VIOL, MAG][i % 3], i % 3 ? 0 : 0.5); }
  return r;
}

// ---- КЛЕТЬ между ярусами ----  пол на y=0; её верёвка — отдельная сетка, тянется вместе с ней
export function hoist() {
  const r = new Den(0.9), k = r.k;
  // клеть-фонарь: золотой колокол, лепестки, кристалл сверху
  { const Y = 0; r.lathe([[0.2, -0.35], [1.2, -0.2], [1.62, -0.04], [1.62, 0.04]], T3(0, Y, 0), L.gold, GOLD, { n: 24, su: 5 }); r.lathe([[1.6, 0], [0, 0.01]], T3(0, Y + 0.05, 0), L.rug, 0xffffff, { n: 24, su: 2 }); for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; if (i > 7 && i < 11) continue; k.limb([[cos(a) * 1.55, Y, sin(a) * 1.55], [cos(a) * 1.78, Y + 1.2, sin(a) * 1.78], [cos(a) * 1.6, Y + 2.52, sin(a) * 1.6]], [0.055, 0.05], L.gold, GOLD, { rad: 6, n: 7, spec: 0.8 }); } r.ring([0, Y + 2.5, 0], 1.6, 0.07, T3(0, 0, 0, PI / 2), L.gold, GOLD, { spec: 0.8 }); r.lathe([[1.7, 2.45], [1.45, 3.05], [0.9, 3.6], [0.25, 3.98], [0, 4.0]], T3(0, Y, 0), L.scale, 0x3fa8a4, { n: 20, su: 5, fold: 0.04, folds: 10, spec: 0.5 }); r.egg(0, Y + 2.75, 0, 0.7, 0.36, AMB, 1.6, 8); r.gems(0, Y + 3.95, 0, 0.75, 5, 8); }
  return r;
}
export function hoistRope() { const r = new Den(1); r.k.limb([[0, 0, 0], [0.06, 0.3, 0.04], [-0.05, 0.7, 0], [0, 1, 0]], [0.13, 0.13], L.bark, 0xc8a888, { rad: 7, n: 8, bump: 0.15 }); return r; }

// ---- ЖИЛОЙ ЭТАЖ ----  нора из глины с круглыми нишами
export function living() {
  const r = new Den(0.9), k = r.k, Z = 16, hs = [], sec = (u, v) => { const a = u * PI, z = (v * 2 - 1) * Z, bx = 0.7 * sin(z * 0.16), q = 1 + 0.04 * n3(cos(a) * 3, sin(a) * 3, z * 0.4); return [bx + sign(cos(a)) * abs(cos(a)) ** 0.7 * 3.0 * q, sin(a) ** 0.75 * 4.1 * q, z]; };
  const nz = [-11, -5.4, 0.2, 5.8, 11.4]; for (const z of nz) { hs.push(hole(0.118, (z + Z) / 2 / Z, 0.1, 1.38 / 2 / Z), hole(0.882, (z + 2.8 + Z) / 2 / Z, 0.1, 1.38 / 2 / Z)); }
  k.surf(sec, 40, 88, L.clay, (x, y, z, n) => { const t = 0.92 + 0.14 * n3(x, y, z * 0.7), h = ss(0.2, 1.1, y); return [mix(0.62, 0.95, h) * t, mix(0.6, 0.93, h) * t, mix(0.78, 1.0, h) * t]; }, { su: 4, sv: 11, flip: true, holes: hs }); k.surf((u, v) => { const z = (1 - v * 2) * Z; return [0.7 * sin(z * 0.16) + (u - 0.5) * 6.4, 0.02 * n3(u * 9, 0, z), z]; }, 8, 40, L.flag, mossy([0.95, 0.82, 0.8], 0.15), { su: 2, sv: 10 }); k.surf((u, v) => { const z = (1 - v * 2) * 14; return [0.7 * sin(z * 0.16) + (u - 0.5) * 1.8, 0.05, z]; }, 3, 40, L.rug, 0xffffff, { su: 0.75, sv: 11.6 });
  hs.forEach((h, i) => { const s = h.u < 0.5 ? 1 : -1, z = (h.v * 2 - 1) * Z, x0 = 0.7 * sin(z * 0.16) + s * 3.05, pts = Array.from({ length: 25 }, (_, j) => { const a = j / 24 * TAU, p = sec(h.u + cos(a) * h.ru, h.v + sin(a) * h.rv); return [p[0] - s * 0.03, p[1], p[2]]; }); k.tube(pts, 0.13, L.bone, 0xf4e4cc, { rad: 7, n: 34 }); k.surf((u, v) => { const j = u * 24, p = pts[Math.round(j) % 25], t = v, c = [x0 + s * 2.0, 1.35, z]; const q = (1 - t * t); return [p[0] + s * 2.0 * sin(t * PI / 2), c[1] + (p[1] - c[1]) * mix(1, 1.12, t) * sqrt(max(0, 1 - t ** 4)), c[2] + (p[2] - c[2]) * mix(1, 1.2, t) * sqrt(max(0, 1 - t ** 4))]; }, 24, 7, L.clay, i % 2 ? 0xe0a890 : 0xc8a0b8, { su: 3, sv: 1, flip: true });
    const w = i % 3; if (w < 2) { k.box([x0 + s * 1.1, 0.62, z], [1.7, 0.3, 2.1], L.wood, 0xffffff, { s: 1.6 }); k.surf((u, v) => { const X = (u - 0.5) * 1.6, W = (v - 0.5) * -2.0; return [x0 + s * 1.1 + X, 0.8 + 0.22 * (1 - (2 * u - 1) ** 4) * (1 - (2 * v - 1) ** 6) + 0.03 * sin(u * 11 + v * 7), z + W]; }, 10, 10, L.rug, i % 2 ? 0xffffff : 0xd8d0ff, { su: 1.4, sv: 1.7 }); k.geo(new THREE.SphereGeometry(0.34, 12, 8), L.cloth, 0xf4e4d0, { m: T3(x0 + s * 1.1, 1.08, z + 0.72, 0, 0, 0, [1.5, 0.5, 0.8]) }); } else { r.jar(x0 + s * 0.8, 0.32, z + 0.75, 0.8); k.box([x0 + s * 1.2, 0.24, z], [1.8, 0.16, 2.0], L.wood, 0xffffff, { s: 1.4 }); r.jar(x0 + s * 1.6, 0.32, z + 0.3, 1.1, 0xc0d8e8, 0x2f8a90); } r.egg(x0 + s * 0.8, 2.15, z - 0.2, 0.5, 0.2, i % 3 === 1 ? MAG : LAMP, 1.4, 4.6);
    if (i % 2 === 0 || w === 1) r.curtain(x0 - s * 0.12, 2.62, z - 0.75, 1.15, 2.2, s * PI / 2, [0xc04a50, 0x3a8a94, 0x9a5aa0][i % 3], i % 4 === 0 ? L.rug : L.cloth, 0.45); });
  for (let z = -12.4, i = 0; z < 16; z += 2.8, i++) { const c = 0.7 * sin(z * 0.16); k.limb(Array.from({ length: 9 }, (_, j) => { const p = sec(j / 8, (z + Z) / 2 / Z); return [p[0] * 0.98 + c * 0.02, max(-0.1, p[1] - 0.05), z + 0.2 * sin(j * 1.7 + i)]; }), () => 0.15, L.bark, mossy([1, 0.9, 0.9], 0.4), { rad: 8, bump: 0.25, seed: i }); if (i % 2 === 0) r.egg(c + 0.2, 3.0, z + 1.4, 0.9, 0.32, LAMP, 1.35, 7.5); }
  k.surf((u, v) => { const p = sec(u, 0); return [p[0] * v, 0.02 + p[1] * v, -(15.9 + 0.6 * sqrt(1 - v * v))]; }, 24, 6, L.clay, 0xc8b4d0, { su: 3, sv: 2, flip: true });
  k.surf((u, v) => { const p = sec(u, 1), a = -0.8 + u * (PI + 1.6), q = [cos(a) * 1.68, 1.23 + sin(a) * 1.68]; return [mix(q[0], p[0], v), mix(q[1], p[1], v), 15.95 + 0.5 * sqrt(1 - v * v)]; }, 24, 5, L.clay, 0xc8b4d0, { su: 3, sv: 1.4 });
  // флажки под потолком, полки с добром, коврики и грибы вдоль стен
  { const F0 = [0xd8605a, 0xf0bd62, 0x3a9aa0, 0xa86ab8, 0xf4e4cc]; for (let z = -11, i = 0; z < 14; z += 5.6, i++) { const c = 0.7 * sin((z + 1.4) * 0.16), P = (t) => [c - 2.4 + 4.8 * t, 3.25 - 0.55 * sin(t * PI), z + 2.6 * t * (i % 2 ? 1 : -1) + (i % 2 ? 0 : 2.6)]; k.tube([0, 0.25, 0.5, 0.75, 1].map(P), 0.018, L.bark, 0xc8a888, { rad: 5, n: 14 }); for (let j = 0; j < 9; j++) { const t = (j + 0.5) / 9, a = P(t - 0.045), b = P(t + 0.045); for (const f of [false, true]) k.surf((u, v) => { const w = mix(0.5, u, 1 - v); return [mix(a[0], b[0], w), mix(a[1], b[1], w) - 0.42 * v, mix(a[2], b[2], w) + 0.04 * v * sin(j)]; }, 2, 3, L.cloth, F0[(i + j) % 5], { flip: f }); } }
    nz.forEach((z0, i) => { for (const s of [1, -1]) { const z = z0 + (s > 0 ? 2.8 : 0), w = 0.7 * sin(z * 0.16) + s * 3.02; if ((i + (s > 0 ? 0 : 1)) % 2) { k.box([w - s * 0.2, 1.5, z], [0.42, 0.07, 1.7], L.wood, 0xffffff, { s: 1.2 }); for (const e of [-0.6, 0.6]) k.limb([[w, 1.1, z + e], [w - s * 0.25, 1.25, z + e], [w - s * 0.35, 1.47, z + e]], [0.05, 0.035], L.bone, 0xffffff, { rad: 5, n: 4 }); r.jar(w - s * 0.22, 1.54, z - 0.55, 0.42); r.jar(w - s * 0.2, 1.54, z - 0.1, 0.32, 0xc0d8e8, 0x2f8a90); r.gems(w - s * 0.2, 1.54, z + 0.45, 0.32, 5, i + 50, i % 2 ? PINK : GEM, i % 2 ? MAG : AQUA, 0.5); } else { r.curtain(w - s * 0.42, 2.45, z, 1.5, 1.5, s * PI / 2, 0xffffff, L.rug); k.bar([w - s * 0.42, 2.45, z - 0.9], [w - s * 0.42, 2.45, z + 0.9], 0.07, L.bone, 0xffffff); for (let j = 0; j < 4; j++) r.shroom(w - s * (0.25 + 0.12 * j), 0, z - 0.8 + j * 0.45, 0.25 + 0.16 * ((j * 3) % 4), 0.2 + 0.05 * j, [AQUA, VIOL, MAG][(i + j) % 3], j === 1 ? 0.6 : 0); } } }); }
  // очаг: глиняный зверёк с огнём во рту
  { const z = -14.2; r.lathe([[1.15, 0], [1.3, 0.5], [1.2, 1.1], [0.85, 1.6], [0.4, 1.95], [0.3, 2.6], [0.36, 4.2]], T3(-0.55, 0, z), L.clay, 0xf0a888, { n: 20, su: 3, sv: 2 }); k.geo(new THREE.SphereGeometry(0.62, 16, 10), L.clay, 0xff9a3a, { glow: 1, m: T3(-0.55, 0.62, z + 0.95, 0, 0, 0, [1, 0.62, 0.35]) }); r.ring([-0.55, 0.62, z + 1.12], 0.62, 0.1, T3(0, 0, 0, 0, 0, 0, [1, 0.66, 1]), L.clay, 0xffd0b0); for (const s of [-1, 1]) { k.geo(new THREE.SphereGeometry(0.14, 10, 8), L.iron, 0x1a1420, { m: T3(-0.55 + s * 0.45, 1.32, z + 0.93) }); k.limb([[-0.55 + s * 0.7, 1.5, z], [-0.55 + s * 1.1, 1.95, z + 0.1], [-0.55 + s * 1.0, 2.3, z + 0.1]], [0.2, 0.05], L.clay, 0xf0a888, { rad: 7 }); } r.light([-0.55, 0.8, z + 1.7], AMB, 2.4, 9, 2.4, 0.6); }
  return r;
}

// ---- ТОННЕЛЬ ----  глотка: кольца-хрящи, корни, полипы; под настоящий поезд
// Ход от кольца к воротам: 25 м, поперёк — брёвна-ступени
export function tunnel(seed = 8) {
  const r = new Den(1.1), k = r.k, Z = 12.5, R = mulberry32(seed), S = (z) => ss(Z, Z - 3, abs(z)), sec = (u, v) => { const a = -0.42 + u * (PI + 0.84), z = (v * 2 - 1) * Z, g = 0.05 * cos(z * TAU / 5), q = 1 + g + 0.05 * S(z) * n3(cos(a) * 3 + seed, sin(a) * 3, z * 0.3); return [cos(a) * 4.5 * q, 2.0 + sin(a) * 4.9 * q, z]; };
  k.surf(sec, 28, 24, L.rock, (x, y, z, n) => { const m = cl(0.8 * S(z) * n3(x * 0.4, y * 0.4, z * 0.3) + n.y), h = ss(1, 6, y); return [mix(mix(0.92, 0.72, h), 0.4, m), mix(0.6, 0.58, m), mix(mix(0.8, 0.95, h), 0.44, m)]; }, { su: 4, sv: 5.5, flip: true }); k.surf((u, v) => { const x = (u - 0.5) * 8.6, z = (1 - v * 2) * Z; return [x, -0.32 + 0.08 * S(z) * n3(x, 0, z) + 0.7 * max(0, abs(x) - 2.4) ** 1.6 * 0.3, z]; }, 10, 18, L.moss, (x, y, z) => { const t = 0.68 + 0.3 * S(z) * n3(x, 1, z); return [1.1 * t, 1.0 * t, 1.15 * t]; }, { su: 3, sv: 9 });
  for (let z = -Z + 0.5, i = 0; z < Z; z += 1, i++) k.limb([[-2.3, -0.33, z], [0, -0.3, z + 0.06 * sin(i * 3)], [2.3, -0.33, z]], () => 0.15, L.bark, i % 3 ? 0xd8b898 : 0xf0d0a8, { rad: 6, n: 4, flat: 0.8 });
  for (let z = -Z + 2.5, i = seed; z < Z; z += 5, i++) { k.limb(Array.from({ length: 11 }, (_, j) => { const a = -0.35 + j / 10 * (PI + 0.7); return [cos(a) * 4.42, 2.0 + sin(a) * 4.75, z + 0.25 * sin(j * 1.3 + i)]; }), (u) => 0.34 + 0.12 * abs(u * 2 - 1) ** 2, L.bone, (x, y, zz, n) => { const d = 0.92 + 0.12 * n3(x, y, zz); return [d, 0.86 * d, 0.84 * d]; }, { rad: 7, n: 20, bump: 0.1, seed: i, flat: 0.7 }); const s = i % 2 ? 1 : -1; r.shelf([s * 4.15, 2.5 + R() * 1.4, z + 2.4], [-s, 0, 0], 0.75, i % 3 ? AQUA : MAG, 1.5); if (i % 2) r.egg(-s * 3.1, 4.6, z + 1.2, 1.2, 0.38, AMB, 1.6, 9); r.shroom(-s * 3.7, 0.1, z + 1.6, 0.5 + R() * 0.6, 0.3 + R() * 0.3, i % 2 ? VIOL : MAG, 0.4); r.shroom(-s * 3.4, 0, z + 2.3, 0.3 + R() * 0.5, 0.25 + R() * 0.2, AQUA, 0); if (i % 3 === 0) r.vines(1.6 * s, 6.5, z + 2.6, 1.1, i, i % 2 ? AQUA : MAG); }
  for (const s of [-1, 1]) k.limb(Array.from({ length: 10 }, (_, i) => [s * (4.25 + 0.12 * sin(i * TAU / 4.5)), 0.75 + 0.3 * sin(i * TAU / 3 + s), -Z + i * 2 * Z / 9]), () => 0.2, L.bark, mossy([0.95, 0.8, 0.9], 0.8), { rad: 7, bump: 0.25 }); if (seed % 3 === 0) r.eye([-3.9, 4.6, -8], PI / 2 - 0.25, 0.8, 0.6, AMB, 0.8);
  return r;
}

// ---- ВОРОТА ----  череп древнего зверя, в пасти полуоткрытые кованые створки; наружу +z, проём 6 × 6.6
export function gate() {
  const r = new Den(0.9), k = r.k, bone = (x, y, z, n) => { const m = cl(n.y * 1.3 - 0.35 + 0.8 * n3(x * 0.6, y * 0.6, z * 0.6)), d = 0.92 + 0.16 * n3(x * 0.9, y * 0.9, z * 0.9); return [mix(d, 0.42, m), mix(0.94 * d, 0.62, m), mix(0.84 * d, 0.3, m)]; };
  // лоб и морда: свод с глазницами
  const hs = [hole(0.31, 0.5, 0.062, 0.2), hole(0.69, 0.5, 0.062, 0.2)]; const dome = (u, v) => { const a = u * PI, c = cos(a), s = sin(a), t = v, W = mix(3.9, 6.2, sin(t * PI * 0.55)) , H = mix(6.7, 10.6, sin(t * PI * 0.55) ** 1.1), brow = 0.7 * exp(-(((abs(u - 0.5) - 0.19) / 0.1) ** 2)) * exp(-(((t - 0.72) / 0.12) ** 2)); return [sign(c) * abs(c) ** 0.8 * (W + brow * 0.4), sign(s) * abs(s) ** 0.8 * (H + brow), 2.6 - t * 6.5 + 1.3 * sin(a) ** 3 * (1 - t) + brow * 1.6]; };
  k.surf(dome, 64, 26, L.bone, bone, { su: 7, sv: 3, holes: hs, flip: true }); k.surf((u, v) => { const p = dome(u, v); return [p[0] * 0.93, p[1] * 0.95, p[2]]; }, 64, 14, L.bone, 0xb89aa0, { su: 7, sv: 3, holes: hs }); for (const h of hs) { const pts = Array.from({ length: 25 }, (_, i) => { const a = i / 24 * TAU; return dome(h.u + cos(a) * h.ru, h.v + sin(a) * h.rv); }); k.tube(pts, 0.24, L.bone, 0xfff4dc, { rad: 8, n: 36 }); }
  for (const s of [-1, 1]) { const p = dome(s > 0 ? 0.31 : 0.69, 0.5); r.eye([p[0] * 0.86, p[1] - 0.75, p[2] - 0.55], s * 0.45, 0.95, s > 0 ? 0.6 : 0.3, s > 0 ? AMB : AQUA, 2.0); }
  // рога и бивни
  for (const s of [-1, 1]) { k.limb([[s * 4.6, 7.4, -1.2], [s * 7.0, 9.4, -0.6], [s * 8.3, 11.8, 1.2], [s * 7.4, 13.6, 3.6]], (u) => 1.0 * (1 - u) ** 0.8 + 0.06, L.bone, bone, { rad: 11, bump: 0.12, seed: s }); k.limb([[s * 3.9, 4.6, 2.2], [s * 4.8, 2.8, 3.6], [s * 4.5, 0.8, 5.0], [s * 3.3, 0.2, 6.2]], [0.62, 0.05], L.bone, bone, { rad: 10, bump: 0.05 }); }
  for (let i = -5; i <= 5; i++) { const a = PI / 2 - i * 0.2, x = cos(a) * 3.85, y = sin(a) * 6.55; k.limb([[x, y + 0.25, 2.9 + 1.0 * sin(a) ** 3], [x * 0.97, y - 0.45, 3.2 + 0.9 * sin(a) ** 3], [x * 0.93, y - (abs(i) % 2 ? 0.75 : 1.15), 3.1 + 0.8 * sin(a) ** 3]], [0.27, 0.03], L.bone, 0xfff6e2, { rad: 8, n: 5 }); }
  // кованое кольцо и створки: спирали, глаз посередине, чуть заржавели и заросли
  for (let i = 0; i < 22; i++) { const a = i / 21 * PI; k.box([cos(a) * 3.35, 3.3 + sin(a) * 3.4 * 1.0, 0.5], [0.6, 0.62, 1.0], L.iron, i % 2 ? 0x9aa4b4 : 0xb8a8b0, { rz: a, s: 1.5 }); } for (const s of [-1, 1]) k.box([s * 3.35, 1.6, 0.5], [0.62, 3.4, 1.0], L.iron, 0x9aa4b4, { s: 1.5 }); k.tube(Array.from({ length: 24 }, (_, i) => { const a = i / 23 * PI; return [cos(a) * 3.05, 3.3 + sin(a) * 3.1, 1.02]; }), 0.07, L.gold, GOLD, { rad: 7, n: 40, spec: 0.8 });
  const leaf = (s, op) => k.at(T3(s * 3.0, 0, 0.7, 0, s * op), (q) => { const W = 2.95, e = (x) => 3.3 + sqrt(max(0, 3.0 ** 2 - (3.0 - x) ** 2)); for (const f of [false, true]) q.surf((u, v) => [-s * u * W, 0.08 + v * (e(u * W) - 0.1), f ? -0.07 : 0.07], 14, 16, L.iron, (x, y) => { const t = 0.78 + 0.18 * n3(x, y, 2); return [t * 0.86, t * 0.92, t * 1.05]; }, { su: 1.6, sv: 3.4, flip: (s > 0) !== f }); q.tube([[-s * 0.06, 0.1, 0.1], [-s * 0.06, 3.3, 0.1], ...Array.from({ length: 9 }, (_, i) => [-s * (i + 1) / 9 * W, e((i + 1) / 9 * W) - 0.06, 0.1]), [-s * W, 3, 0.1], [-s * W, 0.1, 0.1]], 0.1, L.iron, 0xd0b8a0, { rad: 7, n: 60 });
    const sp = (cx, cy, R0, d, tn = 2.2) => q.tube(Array.from({ length: 26 }, (_, i) => { const t = i / 25, a = d * t * TAU * tn + 0.6, R = R0 * (1 - t * 0.86); return [-s * (cx + cos(a) * R), cy + sin(a) * R, 0.13]; }), 0.055, L.gold, GOLD, { rad: 6, n: 60, spec: 0.7 }); sp(1.45, 1.35, 1.05, 1); sp(1.0, 4.0, 0.8, -1); sp(2.1, 4.9, 0.72, 1); sp(2.35, 3.2, 0.5, -1, 1.8); for (let i = 0; i < 6; i++) q.geo(new THREE.SphereGeometry(0.1, 8, 6), L.gold, GOLD, { m: T3(-s * 0.3, 0.5 + i * 0.9, 0.12) }); q.geo(new THREE.TorusGeometry(0.24, 0.05, 6, 18), L.gold, 0xffe0a0, { m: T3(-s * 2.6, 2.1, 0.24) }); });
  leaf(-1, 1.0); leaf(1, 0.78);
  // порог, дорожка, корни, грибы, фонари; по бокам от створок — земля вместо вырезанной стенки пещеры
  k.surf((u, v) => { const x = (u - 0.5) * 12.4, z = mix(4.1, -1.5, v); return [x, -0.06 - 0.25 * ss(3, 4.1, z) + 0.1 * n3(x, 4, z) * ss(3, 4.5, abs(x)) + 0.9 * ss(4.4, 6.2, abs(x)), z]; }, 14, 6, L.rock, 0x6a6470, { su: 4, sv: 2 });
  for (let i = 0; i < 7; i++) k.box([0, -0.12 + 0.012 * i, 1.4 + i * 1.15], [5.6 - 0.2 * (i % 2), 0.24, 1.08], L.flag, i % 2 ? 0xe8dcea : 0xc8bcd8, { s: 2.2, ry: 0.02 * sin(i * 4) }); for (const [a, t] of [[-1, 1.0], [1, 1.25]]) { k.limb([[a * 7.6, -0.6, 4.4], [a * 6.4, 1.6, 2.6], [a * 6.6, 5.2, 0.8], [a * 5.2, 8.8, -0.6], [a * 2.6, 10.9, -1.6], [a * 0.4, 10.9, -2.4]], (u) => t * (1 - 0.9 * u ** 1.4), L.bark, mossy([0.95, 0.82, 0.86], 1), { rad: 11, bump: 0.25, seed: a + 3 }); k.limb([[a * 6.2, 0.9, 3], [a * 6.6, 0.4, 5.2], [a * 5.8, -0.2, 7.2]], [0.5, 0.08], L.bark, mossy([0.95, 0.82, 0.86], 1), { rad: 8, bump: 0.2 }); }
  r.shelf([-5.9, 3.0, 2.9], [0.3, 0, 1], 1.0, AQUA, 1.4); r.shelf([6.2, 4.2, 2.3], [-0.2, 0, 1], 1.15, MAG, 1.4); for (const [x, z, h, w, c] of [[-5, 4.6, 1.5, 0.75, AQUA], [-5.9, 5.4, 0.8, 0.5, VIOL], [-4.4, 5.6, 0.5, 0.36, MAG], [5.2, 6.4, 1.2, 0.62, VIOL], [6.1, 7, 0.7, 0.45, AQUA], [4.7, 7.6, 0.45, 0.32, MAG]]) r.shroom(x, -0.1, z, h, w, c, 0.7); for (const [s, h] of [[-1, 4.6], [1, 4.1]]) { k.limb([[s * 6.6, -0.4, 5.6], [s * 6.5, h * 0.55, 5.9], [s * 6.0, h + 0.5, 6.2], [s * 5.2, h + 0.75, 6.4], [s * 4.75, h + 0.15, 6.4]], [0.2, 0.06], L.bark, mossy([0.95, 0.82, 0.86], 0.6), { rad: 8, bump: 0.15 }); r.egg(s * 4.72, h - 0.55, 6.4, 0, 0.5, AMB, 2.4, 12); } r.vines(-1.7, 7.0, 3.95, 1.5, 5, AQUA); r.vines(1.9, 6.9, 3.95, 1.4, 6, MAG); k.limb(Array.from({ length: 17 }, (_, i) => { const p = dome(0.004 + 0.992 * i / 16, 0); return [p[0], p[1] - 0.05, p[2] - 0.08]; }), () => 0.3, L.bone, bone, { rad: 9, n: 34, bump: 0.08 }); r.light([0, 2.6, -2.6], MAG, 2.4, 10, 3.4, 0.4); 
  // горло: от черепа к сводам туннеля
  k.surf((u, v) => { const p = dome(u, 1), a = -0.42 + u * (PI + 0.84), q = [cos(a) * 4.5 / 0.95, 0.22 + (2.0 + sin(a) * 4.9) / 0.95]; return [mix(p[0] * 0.95, q[0], v), mix(p[1] * 0.96, q[1], v), mix(-3.9, -6.3, v)]; }, 34, 4, L.rock, 0x9a8a9a, { su: 5, sv: 1 }); k.surf((u, v) => { const x = (u - 0.5) * mix(7.4, 9.2, v), z = mix(1.2, -6.3, v), t = ss(1.2, -6, z); return [x, t * (-0.1 + 0.18 * max(0, abs(x) - 2.4) ** 1.6 * 0.4) - 0.02, z]; }, 8, 6, L.moss, 0xb0a8b8, { su: 3, sv: 2.6 });
  return r;
}

// ---- ЗАЛ ГЛАВНОГО ПОДЪЁМНИКА ----  круглая пещера, в своде — ствол наверх, корни держат его край
export function depot() {
  const r = new Den(1.1), k = r.k, Q = P.LIFT_ROOM.r + 0.5, H = P.LIFT_ROOM.h, S0 = 0.6, RS = 3.25;
  // от пола по стене в свод и до края ствола
  const pr = (v) => (v < 0.4 ? [Q, -0.3 + v / 0.4 * 4.4] : (() => { const a = (v - 0.4) / 0.6 * PI / 2; return [RS + (Q - RS) * cos(a), 4.1 + (H - 4.1) * sin(a)]; })());
  const wall = (u, v) => { const a = u * TAU + S0, [q, y] = pr(v), w = ss(1, 0.85, v), m = 1 + w * (0.06 * n3(cos(a) * 3, y * 0.4, sin(a) * 3) + 0.03 * n3(cos(a) * 8, y, sin(a) * 8)); return [cos(a) * q * m, y, sin(a) * q * m]; };
  k.surf(wall, 48, 20, L.rock, (x, y, z, n) => { const h = ss(0, 9, y), m = cl(n.y * 2 + 0.7 * n3(x * 0.35, y * 0.35, z * 0.35)); return [mix(mix(0.9, 0.6, h), 0.4, m), mix(mix(0.78, 0.55, h), 0.62, m), mix(mix(0.8, 0.95, h), 0.42, m)]; }, { su: 9, sv: 2.6, holes: [hole((PI - S0) / TAU, 0.4 * 1.78 / 4.4, 2.35 / Q / TAU, 0.4 * 2.35 / 4.4)] });
  k.surf((u, v) => { const a = -u * TAU, R = mix(RS, Q + 0.2, v); return [cos(a) * R, 0.04 * v * n3(cos(a) * R * 0.6, 0, sin(a) * R * 0.6), sin(a) * R]; }, 40, 6, L.flag, mossy([0.9, 0.82, 0.92], 0.3), { su: 8, sv: 2, flip: true, spec: 0.3 });
  k.surf((u, v) => { const a = u * TAU; return [cos(a) * RS, -v * 1.2, sin(a) * RS]; }, 36, 1, L.rock, 0x8a86a0, { su: 6, sv: 0.4 });
  for (const [y, t] of [[0.04, 0.12], [H - 0.1, 0.3]]) r.ring([0, y, 0], RS + 0.05, t, T3(0, 0, 0, PI / 2), t > 0.2 ? L.bone : L.gold, t > 0.2 ? 0xf0e2cc : GOLD, { spec: 0.6 }); r.ring([0, 0.05, 0], 6.3, 0.07, T3(0, 0, 0, PI / 2), L.gold, GOLD, { spec: 0.6 });
  for (let i = 0; i < 8; i++) { const a = (i + 0.5) / 8 * TAU + 0.02; k.limb([[3.5, H - 0.15], [5.6, H - 0.9], [7.6, 6.6], [8.75, 3.6], [8.95, 1.2], [8.4, -0.4]].map(([q, y], j) => [cos(a + 0.05 * sin(j * 2 + i)) * q, y, sin(a + 0.05 * sin(j * 2 + i)) * q]), (u) => 0.28 + 0.16 * u + 0.25 * u ** 6, i % 2 ? L.bark : L.bone, i % 2 ? mossy([0.95, 0.84, 0.88], 0.8) : mossy([1, 0.95, 0.86], 0.5), { rad: 8, bump: 0.16, seed: i }); }
  portal(r, [-8.35, 0, 0], PI / 2, 1.9);
  for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + 0.5; r.egg(cos(a) * 5.4, 5.4 + 0.5 * sin(i * 2), sin(a) * 5.4, 2.7, 0.5, [AMB, AMB, AQUA][i % 3], 1.9, 11); }
  for (let i = 0; i < 9; i++) { const a = -1.9 + i * 0.47; if (abs(a + 0.75) < 0.45) continue; r.shroom(cos(a) * 7.8, 0, sin(a) * 7.8, 0.5 + (i * 0.37) % 1.2, 0.35 + (i * 0.23) % 0.45, [AQUA, VIOL, MAG][i % 3], i % 3 ? 0 : 0.5); }
  r.eye([cos(0.35) * 9.75, 4.6, sin(0.35) * 9.75], -PI / 2 - 0.35, 1.2, 0.65, AMB, 1.2); r.bell(cos(2.2) * 6, 6, sin(2.2) * 6, 0.8, VIOL); r.vines(4, 7.6, 5, 2.6, 5, AQUA); r.vines(-5, 7.4, -4, 2.4, 6, MAG);
  return r;
}
// ---- КЛАДОВКА ----  круглая норка за малиновым занавесом
export function nook() {
  const r = new Den(0.9), k = r.k, Q = P.NOOK.r + 0.25, H = P.NOOK.h, S0 = -PI / 2; const wall = (u, v) => { const a = u * TAU + S0, b = v * PI / 2, q = Q * cos(b) ** 0.6 * (1 + 0.05 * n3(cos(a) * 3, v * 4, sin(a) * 3)); return [cos(a) * q, -0.15 + H * sin(b), sin(a) * q]; };
  k.surf(wall, 34, 12, L.clay, (x, y, z) => { const t = 0.86 + 0.16 * n3(x, y, z); return [0.86 * t, 0.66 * t, 0.9 * t]; }, { su: 4, sv: 1.6, holes: [hole((PI / 2 - S0) / TAU, 0.2, 1.85 / Q / TAU, 0.31)] });
  k.surf((u, v) => { const a = -u * TAU, R = (Q + 0.1) * v; return [cos(a) * R, 0.01, sin(a) * R]; }, 28, 4, L.flag, 0xe4d4e4, { su: 5, sv: 1.6, flip: true }); k.surf((u, v) => { const a = -u * TAU; return [cos(a) * 1.9 * v, 0.035, -0.3 + sin(a) * 1.9 * v]; }, 26, 2, L.rug, 0xffffff, { su: 2, sv: 1, flip: true });
  passage(r, [0, 0, 6.0], [0, 0, 2.6], 1.65, MAG); r.eye([0, 2.6, -Q + 0.35], 0, 0.55, 0.45, MAG, 0.9);
  for (let i = 0; i < 5; i++) { const a = i / 5 * TAU + 0.3; k.limb([[0, H - 0.2, 0], [cos(a) * 1.7, H - 0.7, sin(a) * 1.7], [cos(a) * 2.9, 1.7, sin(a) * 2.9], [cos(a) * 3.0, -0.1, sin(a) * 3.0]], [0.1, 0.2], L.bark, mossy([1, 0.9, 0.9], 0.4), { rad: 7, bump: 0.2, seed: i }); }
  r.egg(0, 2.75, 0, 0.8, 0.34, LAMP, 1.9, 7); r.gems(-2.6, 0, -0.9, 0.9, 6, 31, PINK, MAG, 0.7); r.gems(2.5, 0, -0.9, 0.8, 6, 32); for (let i = 0; i < 6; i++) { const a = -2.5 + i * 0.36; r.shroom(cos(a) * 2.85, 0, sin(a) * 2.85, 0.25 + 0.1 * (i % 3), 0.2 + 0.05 * (i % 2), i % 2 ? AQUA : MAG, 0); }
  return r;
}
// ---- СУНДУК И КУВШИН ----  одни на всю станцию; крышка отдельно, чтобы открывалась
export function chestBody(tint) { const r = new Den(1); r.chest(0, 0, 0, 1, 0, tint, 'body'); return r; }
export function chestLid(tint) { const r = new Den(1); r.chest(0, 0, 0, 1, 0, tint, 'lid'); return r; }
export function jarOne(tint) { const r = new Den(1); r.jar(0, 0, 0, 1, tint ? 0xc0d8e8 : 0xffffff, tint ? 0x2f8a90 : 0xb8434a); return r; }
// ---- подножки вагонов: откидываются в туннеле, у платформы спрятаны
export function steps() { const r = new Den(1); for (const [x, y] of [[2.62, 0.12], [2.32, 0.55], [2.02, 1.0]]) r.k.box([x, y - 0.04, 0], [0.34, 0.08, 1.15], L.wood, 0xf0d0a8, { s: 1.2 }); for (const z of [-0.55, 0.55]) r.k.limb([[1.7, 1.35, z], [2.2, 0.9, z], [2.75, 0.05, z]], [0.05, 0.05], L.gold, GOLD, { rad: 6 }); return r; }
// ---- КОЛОКОЛЬЧИК, которым зовут поезд: костяная стойка, золотая чаша, светящийся язычок
export function bellPost() {
  const r = new Den(1); r.k.limb([[0, -0.1, 0], [-0.06, 0.8, 0], [0.02, 1.6, 0], [0.3, 1.92, 0], [0.52, 1.78, 0]], [0.13, 0.045], L.bone, 0xf4e8d2, { rad: 8, n: 12 });
  r.lathe([[0.24, -0.02], [0.2, 0.08], [0.15, 0.24], [0.06, 0.33], [0, 0.34]], T3(0.52, 1.36, 0), L.gold, GOLD, { n: 16, spec: 0.8 }); r.lathe([[0.22, -0.01], [0.13, 0.2], [0, 0.28]], T3(0.52, 1.36, 0), L.gold, 0x9a7a3a, { n: 16, flip: true });
  r.k.geo(new THREE.SphereGeometry(0.07, 10, 8), L.clay, 0xffd98a, { glow: 1, m: T3(0.52, 1.32, 0) }); r.gems(0, 0, 0.1, 0.35, 4, 77); return r.light([0.52, 1.4, 0], AMB, 0.8, 4, 1.3, 0.5);
}
