// Модели данжа у луча: брошенные комнаты, ходы, башни с винтовой лестницей и входы в скалах. План — crypt-plan.js.
// Оси комнаты: x — от луча, z — по дуге, y=0 — пол. Набор деталей общий со станцией.
import * as THREE from '../vendor/three.min.js';
import { mulberry32 } from './noise.js';
import { Den, L, T3, mossy, n3, portal, passage, AMB, AQUA, MAG, LAMP, VIOL } from './station-view.js';
import * as P from './crypt-plan.js';
const { sin, cos, PI, hypot, sqrt, abs, max, min, round } = Math, TAU = PI * 2;
const cl = (x, a = 0, b = 1) => max(a, min(b, x)), mix = (a, b, t) => a + (b - a) * t, ss = (a, b, x) => { const t = cl((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const GOLD = 0xffd47c, GEM = 0x62f5e2, PALE = 0xd9e2e6, BLUE = [0.5, 0.78, 1];
const wallTint = (h1, warm = 0) => (x, y, z, n) => { const d = 0.9 + 0.16 * n3(x * 0.7, y * 0.7, z * 0.7), m = cl(0.25 + 1.1 * n3(x * 0.35 + 4, y * 0.3, z * 0.35) + n.y * 0.5) * ss(h1, 0, y), t = ss(1, h1, y); return [mix(mix(0.8, 0.5, t) * d + warm, 0.34, m), mix(mix(0.84, 0.58, t) * d, 0.6, m), mix(mix(0.9, 0.78, t) * d, 0.42, m)]; };
const floorTint = (x, y, z) => { const d = 0.8 + 0.2 * n3(x * 0.8, 3, z * 0.8), m = cl(0.9 * n3(x * 0.4, 7, z * 0.4) + 0.5 * ss(3.5, 7, hypot(x, z)) - 0.1); return [mix(0.86 * d, 0.36, m), mix(0.88 * d, 0.56, m), mix(0.94 * d, 0.36, m)]; };

// Круглый зал: пол, стена с нишами и свод. doors — углы проёмов от оси x
function shell(r, rad, h, doors, { warm = 0, lobes = 8, floor = true, oculus = 0, nu = 46 } = {}) {
  const k = r.k, pr = (v) => { const t = v * 1.35; if (t < 0.35) return [1, t / 0.35 * 2]; const a = (t - 0.35) * PI / 2; return [cos(a) ** 0.83, 2 + (h - 2) * sin(a) ** 0.95]; };
  // высота проёма по v: стена до 2 м занимает v < 0.26
  const hv = 0.35 / 1.35 / 2, holes = doors.flatMap((d) => { const u = ((d / TAU) % 1 + 1) % 1; return [u, u < 0.1 ? u + 1 : u > 0.9 ? u - 1 : null].filter((q) => q !== null).map((q) => ({ u: q, v: 1.5 * hv, ru: 2.1 / rad / TAU, rv: 2 * hv })); });
  k.surf((u, v) => { const a = u * TAU, [q, y] = pr(v * (1 - oculus)), near = min(9, ...doors.map((d) => abs(Math.atan2(sin(a - d), cos(a - d))))), b = ss(0.24, 0.42, near), w = rad * (1 + 0.035 * cos(a * lobes) * b * (y < 3 ? 1 : 0.5)) * q * (1 + 0.03 * b * n3(cos(a) * 3, y * 0.6, sin(a) * 3)); return [cos(a) * w, y, sin(a) * w]; }, nu, 15, L.rock, wallTint(h, warm), { su: round(rad * 2), sv: 3, holes });
  const off = (a) => doors.every((d) => abs(Math.atan2(sin(a - d), cos(a - d))) > 0.2);   // у дверей стена ровная, там уже лежит пол хода
  if (floor) k.surf((u, v) => { const a = -u * TAU, w = rad * (v < 0.99 ? 1.02 * v : off(a) ? 1.085 : 1.02); return [cos(a) * w, 0.02 + 0.03 * n3(cos(a) * w, 1, sin(a) * w) * (v < 0.9 ? 1 : 0), sin(a) * w]; }, 30, 7, L.flag, floorTint, { su: 9, sv: 2.6, spec: 0.25, flip: true });
}
// пол «плиткой»: та же укладка, но ровно — поверх круга
const paving = (r, x0, x1, z0, z1, tint = 0xd6dde6) => r.k.surf((u, v) => [mix(x0, x1, u), 0.045, mix(z1, z0, v)], 4, 4, L.flag, tint, { su: (x1 - x0) / 2.6, sv: (z1 - z0) / 2.6, spec: 0.3 });
function ribs(r, rad, h, doors, n = 8, tint = PALE) {
  for (let i = 0; i < n; i++) {
    const a = (i + 0.5) / n * TAU; if (doors.some((d) => abs(Math.atan2(sin(a - d), cos(a - d))) < 0.36)) continue;
    r.k.limb([[1, 0], [0.97, 1.4], [0.94, 2.6], [0.74, 2 + (h - 2) * 0.72], [0.4, 2 + (h - 2) * 0.95], [0.08, h - 0.05]].map(([q, y]) => [cos(a) * q * rad, y, sin(a) * q * rad]), (u) => 0.34 - 0.16 * u, L.bone, mossy([0.86, 0.88, 0.9], 0.55), { rad: 7, n: 14, bump: 0.1, seed: i, flat: 0.8 });
    r.k.box([cos(a) * rad * 0.95, 0.25, sin(a) * rad * 0.95], [0.9, 0.55, 0.9], L.flag, 0xb9c3d2, { ry: -a, s: 1.4 });
  }
}
const column = (r, x, z, h, seed = 1, broken = 0) => {
  const k = r.k, H = broken || h; k.box([x, 0.18, z], [1.15, 0.36, 1.15], L.flag, 0xb9c3d2, { s: 1.4 });
  r.lathe([[0.5, 0.36], [0.42, 0.6], [0.38, H * 0.5], [0.42, H - 0.5], [0.6, H - 0.12], [0.62, H]], T3(x, 0, z), L.flag, mossy([0.82, 0.86, 0.94], 0.5), { n: 12, su: 2, sv: H / 1.8, fold: 0.06, folds: 6 });
  if (broken) k.geo(new THREE.SphereGeometry(0.5, 8, 6), L.rock, 0xa9b4c4, { m: T3(x, H, z, 0.3, seed, 0, [1, 0.35, 1]) }); else r.ring([x, h - 0.6, z], 0.47, 0.05, T3(0, 0, 0, PI / 2));
};
const rock = (r, x, y, z, s, seed, tint = mossy([0.72, 0.76, 0.84], 0.9), q = [1, 0.8, 1]) => r.k.surf((u, v) => { const a = -u * TAU, b = (v - 0.5) * PI, n = s * (1 + 0.28 * n3(cos(a) * cos(b) * 1.6 + seed, sin(b) * 1.6, sin(a) * cos(b) * 1.6)); return [x + cos(a) * cos(b) * n * q[0], y + sin(b) * n * q[1], z + sin(a) * cos(b) * n * q[2]]; }, 12, 8, L.rock, tint, { su: 3, sv: 1.6 });
const rubble = (r, x, z, n, seed, w = 1.4) => { const R = mulberry32(seed); for (let i = 0; i < n; i++) { const a = R() * TAU, d = w * sqrt(R()), s = 0.12 + 0.24 * R(); r.k.box([x + cos(a) * d, s * 0.35, z + sin(a) * d], [s * 1.5, s, s * 1.2], R() < 0.5 ? L.flag : L.rock, R() < 0.5 ? 0xaab4c4 : 0x8f98aa, { ry: R() * 6, rz: R() - 0.5, rx: R() - 0.5, s: 1 }); } };
const roots = (r, a, rad, h, seed, c = AQUA) => { const R = mulberry32(seed), p = (q, y, t) => [cos(a + t) * rad * q, y, sin(a + t) * rad * q]; for (let i = 0; i < 4; i++) { const t = (R() - 0.5) * 0.7; r.k.limb([p(0.5, h * 0.93, t * 0.3), p(0.84, h * 0.66, t * 0.7), p(0.95, 1.6, t), p(0.86, 0.1, t * 1.4), p(0.6 + 0.2 * R(), -0.1, t * 2)], [0.26 - 0.03 * i, 0.07], L.bark, mossy([0.66, 0.6, 0.72], 0.8), { rad: 7, bump: 0.2, seed: i + seed }); } r.vines(...p(0.6, h * 0.86, 0.2), 2.2, seed, c); };
const bunk = (r, x, z, seed) => {   // кровать в нише: рама, тюфяк, сбитое одеяло
  const k = r.k; for (const e of [-1, 1]) for (const s of [-1, 1]) k.limb([[x + s * 0.66, 0, z + e * 1.05], [x + s * 0.68, 0.5, z + e * 1.07], [x + s * 0.66, e > 0 ? 1.15 : 0.75, z + e * 1.08]], [0.09, 0.05], L.bone, PALE, { rad: 6, n: 4 });
  k.box([x, 0.36, z], [1.4, 0.14, 2.2], L.wood, 0xb9a9a0, { s: 1.4 }); k.box([x, 0.5, z], [1.24, 0.2, 2.05], L.cloth, 0x9a92a8, { s: 1.2 });
  k.surf((u, v) => [x + (u - 0.5) * 1.42, 0.66 + 0.07 * n3(u * 4 + seed, 1, v * 4) - 0.32 * ss(0.38, 0.5, abs(u - 0.5)), z - 1 + v * 1.35 + 0.1 * sin(u * 7 + seed)], 9, 7, L.rug, seed % 2 ? 0xc07888 : 0x789cc0, { su: 1, sv: 1, flip: true }); k.box([x, 0.66, z + 0.78], [0.9, 0.18, 0.4], L.cloth, 0xd6d0dc, { s: 1, ry: 0.2 });
};
const shelfRack = (r, x, z, s, w, seed) => { const k = r.k, R = mulberry32(seed); for (const e of [-1, 0, 1]) k.box([x, 1.25, z + e * w], [0.8, 2.5, 0.12], L.wood, 0xa89488, { s: 1.4 }); for (const y of [0.3, 1.1, 1.9, 2.5]) k.box([x, y, z], [0.86, 0.08, w * 2 + 0.2], L.wood, 0xc8b4a4, { s: 1.4, rx: y === 1.1 ? 0.02 : 0 }); for (const y of [0.34, 1.14, 1.94]) for (let q = -w + 0.45; q < w; q += 0.75) { const t = R(); if (t < 0.25) continue; if (t < 0.7) r.jar(x - s * 0.1, y, z + q, 0.5 + 0.25 * R(), [0xa8bccc, 0xc8a890, 0x90b0a8][(q * 9 + 99 | 0) % 3], 0x8a6a8a); else k.box([x - s * 0.05, y + 0.2, z + q], [0.5, 0.36, 0.5], L.wood, 0xd8c0a8, { s: 1, ry: R() }); } };

const DOORS = () => { const d = P.STEP / 2; return [PI / 2 + d, -PI / 2 - d]; };    // к соседям: чуть к лучу
// kind — вид комнаты. Все двери ведут в круглые ходы
export function room(kind) {
  const vault = kind === 'vault', rad = vault ? P.VAULT.rad : P.RR, h = P.HEIGHT[kind], r = new Den(1.5), k = r.k, seed = kind.length * 7 + kind.charCodeAt(1), R = mulberry32(seed);
  const doors = vault ? [PI] : DOORS(); if (kind === 'gate') doors.push(PI); if (kind === 'hub' || kind === 'shrine') doors.push(0);
  const warm = { sleep: 0.05, feast: 0.08, store: 0.03 }[kind] || 0;
  shell(r, rad, h, doors, { warm, lobes: vault ? 6 : 8, nu: vault ? 34 : 46 }); ribs(r, rad, h, doors, vault ? 6 : 8);
  for (const d of doors) portal(r, [cos(d) * (rad - 0.35), 0, sin(d) * (rad - 0.35)], Math.atan2(-cos(d), -sin(d)), 1.9, kind === 'gate' && d === PI ? LAMP : AQUA, 0.5, 0.3);
  for (let i = 0; i < 16; i++) r.glows.push({ p: [(R() - 0.5) * rad * 1.5, 0.6 + R() * (h - 2), (R() - 0.5) * rad * 1.5], c: [AQUA, LAMP, VIOL][i % 3], s: 0.1 + R() * 0.1, k: 0.8 });
  if (kind === 'sleep') {
    for (const [, x, z] of P.SOLID.sleep) if (x) bunk(r, x, z, round(x * 3 + z)); k.at(T3(0, 0, 0), () => { for (let i = 0; i < 9; i++) { const a = i / 9 * TAU; rock(r, cos(a) * 0.72, 0.14, sin(a) * 0.72, 0.24, i, 0x9aa4b4); } for (let i = 0; i < 3; i++) k.limb([[cos(i * 2.1) * 0.5, 0.1, sin(i * 2.1) * 0.5], [0, 0.35, 0]], [0.09, 0.07], L.bark, 0x5a4a4a, { rad: 5 }); });
    r.light([0, 0.5, 0], AMB, 1.3, 7, 2.2, 0.35); r.egg(0, h - 1.9, 0, 1.6, 0.5, AMB, 2.3, 11); for (const s of [-1, 1]) { r.curtain(s * 5.6, 3.3, 0, 1.7, 2.4, -s * PI / 2, s > 0 ? 0x8a5a78 : 0x5a7a98, L.cloth, 0.3); r.egg(s * 5.3, 2.9, s * 3.9, 0.9, 0.3, s > 0 ? LAMP : MAG, 1.4, 7); } roots(r, 2.3, rad, h, 5, MAG); rubble(r, -2.5, 4.6, 7, 3);
  } else if (kind === 'feast') {
    k.box([1.2, 0.82, 0], [1.4, 0.14, 4.9], L.wood, 0xcdb8a6, { s: 1.4 }); for (const e of [-2, 0, 2]) k.limb([[0.7, 0, e], [1.2, 0.5, e], [1.7, 0, e]], [0.12, 0.12], L.bone, PALE, { rad: 6 }); for (const s of [-1, 1]) for (const e of s > 0 ? [-1.3, 1.1] : [0.4]) { k.box([1.2 + s * 1.35, 0.42, e], [0.5, 0.1, 1.9], L.wood, 0xb09a8c, { s: 1.4, rz: s < 0 ? 0.16 : 0 }); for (const q of [-0.7, 0.7]) k.box([1.2 + s * 1.35, 0.2, e + q], [0.4, 0.4, 0.12], L.wood, 0x8a7870, { s: 1 }); }
    for (const [x, z, s] of [[1, -1.9, 0.42], [1.5, -0.9, 0.3], [1.1, 0.8, 0.36], [1.4, 1.9, 0.46]]) r.jar(x, 0.89, z, s, 0xb8c8d4, 0xa85a5a); for (const z of [-1.5, -0.2, 1.3]) r.lathe([[0.06, 0], [0.26, 0.03], [0.3, 0.08]], T3(0.85, 0.9, z), L.gold, GOLD, { n: 12 }); k.surf((u, v) => [mix(0.72, 1.7, u), 0.905 - 0.3 * ss(0.92, 1, v), mix(-2.3, 2.52, v)], 4, 10, L.rug, 0xa87080, { su: 0.8, sv: 3, flip: true });
    // очаг: каменная пасть с углями
    r.lathe([[1.15, 0], [1.1, 0.7], [0.85, 1.3], [0.55, 2.1], [0.5, h - 1.4]], T3(5.9, 0, 0), L.rock, mossy([0.72, 0.74, 0.82], 0.4), { n: 14, su: 3, sv: 2 }); k.geo(new THREE.SphereGeometry(0.62, 12, 8), L.clay, 0xff9a4a, { glow: 0.75, m: T3(4.95, 0.75, 0, 0, 0, 0, [0.35, 0.8, 1]) }); k.geo(new THREE.TorusGeometry(0.66, 0.13, 7, 20), L.bone, PALE, { m: T3(4.9, 0.78, 0, 0, PI / 2, 0) }); r.light([4.3, 0.9, 0], AMB, 2, 9, 3, 0.4);
    r.egg(-1, h - 2.1, -1.6, 1.8, 0.5, LAMP, 2.1, 11); r.egg(0.6, h - 1.7, 2.3, 1.4, 0.42, AMB, 1.7, 10); roots(r, -2.45, rad, h, 9, AQUA); rubble(r, -4, -3.4, 8, 5);
  } else if (kind === 'store') {
    shelfRack(r, 4.9, 0, 1, 2.35, 3); shelfRack(r, -4.9, 0, -1, 2.1, 8); column(r, 0.4, 0, h - 0.3, 2); for (const [x, z, s, a] of [[2.3, -3.6, 0.9, 0.3], [1.5, -4.5, 0.7, 1], [-3.2, 3.9, 0.85, 0.7]]) k.box([x, s / 2, z], [s, s, s], L.wood, 0xd8c4b0, { s: 1.2, ry: a });
    r.egg(0.4, h - 2.2, 1.9, 1.7, 0.5, LAMP, 2.3, 11); r.egg(-1, h - 2, -2.6, 1.5, 0.38, VIOL, 1.5, 9); for (const a of [0.9, 2.5]) r.shelf([cos(a) * 6.3, 3.1, sin(a) * 6.3], [-cos(a), 0, -sin(a)], 0.8, AQUA, 0.9); rubble(r, -1.5, 3.2, 6, 6, 1);
  } else if (kind === 'shrine') {
    for (const [, x, z] of P.SOLID.shrine.slice(1)) column(r, x, z, 4, x + z, x < 0 && z > 0 ? 2.6 : 0);
    // идол: сидящая фигура с одним глазом, держит светящийся камень
    r.lathe([[1.25, 0], [1.2, 0.35], [0.95, 0.5]], T3(-2.9, 0, 0), L.flag, 0xb4bed0, { n: 16, su: 4 }); k.limb([[-2.95, 0.3, 0], [-3.05, 1.2, 0], [-2.95, 2.2, 0], [-2.8, 2.7, 0]], (u) => 0.95 - 0.42 * u, L.rock, mossy([0.78, 0.82, 0.92], 0.5), { rad: 14, n: 12, bump: 0.05 }); k.geo(new THREE.SphereGeometry(0.66, 18, 12), L.rock, 0xb8c2d4, { m: T3(-2.75, 3.05, 0, 0, 0, 0, [0.95, 1.1, 1]), su: 3, sv: 2 }); r.eye([-2.22, 3.1, 0], PI / 2, 0.36, 0.7, AQUA, 1.2);
    for (const s of [-1, 1]) { k.limb([[-2.9, 2.2, s * 0.55], [-2.5, 1.6, s * 0.95], [-1.9, 1.35, s * 0.5], [-1.75, 1.4, s * 0.16]], [0.26, 0.12], L.rock, mossy([0.78, 0.82, 0.92], 0.4), { rad: 8 }); k.limb([[-2.9, 3.4, s * 0.45], [-3.05, 4.1, s * 0.9], [-2.9, 4.6, s * 0.75]], [0.16, 0.03], L.bone, PALE, { rad: 6 }); } r.gems(-1.8, 1.35, 0, 0.6, 4, 4);
    r.ring([0.7, 0.06, 0], 1.7, 0.1, T3(0, 0, 0, PI / 2)); k.geo(new THREE.CircleGeometry(1.66, 26), L.iron, 0x1f4a58, { glow: 0.5, m: T3(0.7, 0.07, 0, -PI / 2) }); r.light([0.7, 0.7, 0], AQUA, 1.7, 9, 4, 0.35); r.bell(0.7, h - 1.5, 0, 0.8, VIOL); for (const s of [-1, 1]) for (let i = 0; i < 3; i++) r.shroom(-3.6 + i * 0.5, 0, s * (1.9 + 0.3 * i), 0.5 + 0.3 * i, 0.3, i % 2 ? VIOL : AQUA, 0);
    paving(r, 4.6, 6.8, -1, 1);
  } else if (kind === 'hub') {
    for (const [, x, z] of P.SOLID.hub) column(r, x, z, 4, z); r.eye([-6.1, 3, 0], PI / 2, 1, 0.7, AMB, 1.6); r.ring([0, 0.05, 0], 2.6, 0.1, T3(0, 0, 0, PI / 2)); k.surf((u, v) => [mix(0.5, 5.8, u), 0.07, mix(0.9, -0.9, v)], 6, 3, L.rug, 0xb890b0, { su: 3, sv: 0.9 });
    r.egg(0, h - 2.2, 0, 1.9, 0.62, AMB, 2.6, 13); for (const s of [-1, 1]) r.egg(5.6, 3.1, s * 2.6, 0.8, 0.32, LAMP, 1.5, 7); roots(r, 2.5, rad, h, 3, AQUA); rubble(r, 2.4, 4.4, 7, 4);
  } else if (kind === 'gate') {
    // стражи по бокам лицом ко входу: один рассыпался
    for (const s of [-1, 1]) { r.lathe([[0.75, 0], [0.7, 0.3], [0.5, 0.45]], T3(4.4, 0, s * 3.4), L.flag, 0xb4bed0, { n: 12, su: 3 }); k.limb([[4.4, 0.3, s * 3.4], [4.4, 1.2, s * 3.4], [4.35, s > 0 ? 2.1 : 1.5, s * 3.4]], [0.52, 0.34], L.rock, mossy([0.78, 0.82, 0.92], 0.5), { rad: 10 }); if (s > 0) { k.geo(new THREE.SphereGeometry(0.44, 14, 10), L.rock, 0xb8c2d4, { m: T3(4.3, 2.4, 3.4), su: 2 }); r.eye([3.95, 2.42, 3.4], -PI / 2, 0.25, 0.7, AMB, 0.8); } else { rock(r, 3.2, 0.3, -2.7, 0.45, 4); rubble(r, 3.8, -3, 8, 2, 1.3); } }
    r.egg(-1, h - 2.2, 1.4, 1.8, 0.55, LAMP, 2.5, 12); r.egg(1.8, h - 1.9, -1.6, 1.5, 0.4, AQUA, 1.7, 9); k.surf((u, v) => [mix(-5.6, 3.6, u), 0.06, mix(1, -1, v)], 9, 3, L.rug, 0x9a8ab8, { su: 4, sv: 1 }); roots(r, -2.2, rad, h, 8, MAG);
  } else if (kind === 'fall') {
    // обвал: глыбы, корни, голубой просвет сверху
    for (const [, x, z, q, hh] of P.SOLID.fall) rock(r, x, hh * 0.36, z, q * 1.05, x + z, undefined, [1, hh / q / 1.9 + 0.25, 1]); rock(r, 5.2, 2.4, 3, 1.5, 3); rock(r, 5.9, 1, 3.6, 1.6, 9); rubble(r, 1.2, 1.6, 16, 7, 2.6);
    k.surf((u, v) => { const a = -u * TAU, w = 1.5 * v * (1 + 0.2 * sin(a * 5)); return [1.6 + cos(a) * w, h - 0.28 - 0.25 * v, 0.9 + sin(a) * w]; }, 20, 2, L.clay, 0xbfe6ff, { glow: 0.85, flip: true }); r.light([1.6, h - 1.2, 0.9], BLUE, 2.6, 11, 5, 0.45); roots(r, 0.45, rad, h, 2, AQUA); roots(r, 2.6, rad, h, 6, MAG);
    for (let i = 0; i < 12; i++) { const a = 0.7 + R() * 5, d = 4.4 + R() * 1.8; if (doors.some((q) => abs(Math.atan2(sin(a - q), cos(a - q))) < 0.45)) continue; r.shroom(cos(a) * d, 0, sin(a) * d, 0.4 + R() * 1.3, 0.3 + R() * 0.5, [AQUA, VIOL, MAG][i % 3], i % 3 ? 0 : 0.8, (R() - 0.5) * 0.3); } r.egg(-2.6, h - 1.9, -1.4, 1.4, 0.36, AMB, 1.5, 9);
  } else if (vault) {
    r.egg(-1, h - 1.4, 0, 0.9, 0.36, AMB, 2, 8); r.eye([3.3, 2.7, 0], -PI / 2, 0.7, 0.55, MAG, 1); k.surf((u, v) => [mix(-2.6, 2.6, u), 0.06, mix(1.5, -1.5, v)], 6, 4, L.rug, 0xd89ab0, { su: 2, sv: 1.2 }); r.gems(1.2, 0, 2.9, 0.9, 5, 9); r.gems(1.4, 0, -2.9, 0.7, 4, 3, 0xff9ad8, MAG);
  }
  return r;
}
// Прямой ход вдоль z, середина в нуле; len — от стены до стены. Второй вид — с обвалившимся сводом и корнями
export function corridor(len, seed = 0) {
  const r = new Den(1.5), Z = len / 2 + 0.3; passage(r, [0, 0, -Z], [0, 0, Z], 1.95, seed ? AQUA : LAMP);
  for (const e of [-1, 1]) r.egg(0, 2.95, e * len * 0.34, 0.35, 0.17, e * (seed - 0.5) > 0 ? AMB : AQUA, 1.1, 6);
  if (seed) { roots1(r, 1, -1.5); roots1(r, -1, 3); rubble(r, 0.8, 1.6, 6, 4, 0.7); for (const [x, z] of [[-1.05, -3.4], [-0.95, -2.9], [1.05, 4.6]]) r.shroom(x, 0, z, 0.45, 0.26, x > 0 ? MAG : AQUA, 0.4); } else { r.jar(1.05, 0, -2.2, 0.5, 0xa8bccc, 0x8a6a8a); rubble(r, -0.9, 2.4, 5, 2, 0.4); }
  return r;
}
const roots1 = (r, s, z) => r.k.limb([[s * 0.5, 3.5, z - 1], [s * 1.5, 2.6, z - 0.4], [s * 1.75, 1.3, z + 0.3], [s * 1.3, 0, z + 0.9], [s * 0.9, -0.1, z + 1.6]], [0.22, 0.07], L.bark, mossy([0.66, 0.6, 0.72], 0.8), { rad: 7, bump: 0.2, seed: z });
// Башня с винтовой лестницей. Дверь смотрит в +x; H — из плана
export function turret(H) {
  const r = new Den(1.6), k = r.k, { r0, r1, land } = P.HELIX, rad = P.HELIX.wall, top = H.h, Y = (y) => y - H.levels[0], lv = H.levels.map(Y), turns = H.turns.reduce((a, b) => a + b, 0), m = 2;
  const nv = round(top / 1.15), flat = top - 3.5, sec = (v) => { const y = v * top; return [y < flat ? 1 : cos((y - flat) / 3.5 * PI / 2) ** 0.6, y]; };
  const holes = lv.flatMap((y) => [0, 1].map((u) => ({ u, v: (y + 1.5) / top, ru: 2.1 / rad / TAU, rv: 2 / top })));
  k.surf((u, v) => { const a = u * TAU, [q, y] = sec(v), b = ss(0.26, 0.5, abs(Math.atan2(sin(a), cos(a)))), w = rad * q * (1 + 0.02 * b * cos(a * 9) + 0.03 * b * n3(cos(a) * 3, y * 0.4, sin(a) * 3)); return [cos(a) * w, y, sin(a) * w]; }, 44, nv, L.rock, (x, y, z, n) => wallTint(11)(x, ((y % 9.6) + 9.6) % 9.6, z, n), { su: 14, sv: top / 2.6, holes });
  k.surf((u, v) => { const a = -u * TAU, w = rad * (v > 0.99 && abs(Math.atan2(sin(a), cos(a))) > 0.2 ? 1.07 : 1.02 * v); return [cos(a) * w, 0.02, sin(a) * w]; }, 30, 7, L.flag, floorTint, { su: 9, sv: 2.6, spec: 0.25, flip: true });
  for (const y of lv) portal(r, [rad - 0.35, y, 0], -PI / 2, 1.9, LAMP, 0.5, 0.3);
  // ступени и испод
  H.turns.forEach((T, s) => {
    const rise = lv[s + 1] - lv[s], n = round(rise / P.HELIX.rise), span = TAU * T - 2 * land, th = (t) => land + t * span, at = (t, q, y) => [cos(th(t)) * q, y, sin(th(t)) * q];
    for (let i = 1; i <= n; i++) { const t0 = (i - 1) / n, t1 = i / n, y = lv[s] + i / n * rise, c = at((t0 + t1) / 2, (r0 + r1) / 2 + 0.05, y - 0.06), w = span / n * r1 + 0.06, a = th((t0 + t1) / 2); k.box(c, [r1 - r0 + 0.3, 0.14, w], L.flag, i % 2 ? 0xd2dbe6 : 0xaab6c8, { ry: -a, s: 1.4, skip: 'Xy' }); k.box([c[0], y - 0.22, c[2]], [r1 - r0 + 0.2, 0.22, 0.05], L.bone, 0x8fc4d4, { ry: -(a - span / n / 2), s: 1.4, glow: 0.14, skip: 'xXyY' }); }
    k.surf((u, v) => { const y = lv[s] + v * rise - 0.36 - 0.5 * u * u; return at(v, mix(r0 - 0.05, r1 + 0.5, u), max(0, y)); }, 3, round(n * 0.7), L.bone, 0x8f9ab4, { su: 1.5, sv: n / 4, flip: true });
    const N = round(span * r0 / 0.95); r.rail(Array.from({ length: N + 1 }, (_, i) => at(i / N, r0 + 0.08, lv[s] + 0.1 + i / N * rise)).slice(1, -1), 1);
    for (let i = 1; i * 2.1 < span; i++) { const t = i * 2.1 / span, a = th(t), y = lv[s] + t * rise + 2.7; r.egg(cos(a) * 6.3, y, sin(a) * 6.3, 0.5, 0.24, [AMB, AQUA, LAMP, MAG][i % 4], 1.5, 8); if (i % 2) r.shelf([cos(a + 0.5) * 6.4, y + 0.9, sin(a + 0.5) * 6.4], [-cos(a + 0.5), 0, -sin(a + 0.5)], 0.7, i % 4 === 1 ? AQUA : MAG, 0.8); }
  });
  // площадки у дверей
  lv.forEach((y, i) => { if (!i) return; k.surf((u, v) => { const a = mix(land, -land, u), q = mix(r0 - 0.05, r1 + 0.5, v); return [cos(a) * q, y + 0.01, sin(a) * q]; }, 6, 2, L.flag, 0xd2dbe6, { su: 2, sv: 1, spec: 0.3, flip: true }); k.surf((u, v) => { const a = mix(land, -land, u), q = mix(r0 - 0.05, r1 + 0.5, v); return [cos(a) * q, y - 0.35, sin(a) * q]; }, 6, 2, L.bone, 0x8f9ab4, { su: 2, sv: 1 });
    if (i === lv.length - 1) r.rail([0, 0.5, 1].map((t) => { const q = mix(r0, r1, t); return [cos(land) * q, y, sin(land) * q]; }), 1);
    if (!H.deck) r.rail([-1, -0.5, 0, 0.5, 1].map((t) => [cos(t * land) * (r0 + 0.08), y, sin(t * land) * (r0 + 0.08)]), 1);
    else { for (let x = r0 - 0.1, j = 0; x > P.CAGE.r + 0.1; x -= 0.5, j++) k.box([x - 0.22, y - 0.05, 0], [0.46, 0.12, 1.9], L.wood, j % 2 ? 0xdcc8b4 : 0xb8a494, { s: 1.4 }); for (const e of [-1, 1]) { k.limb([[r0, y - 0.2, e * 0.9], [1.5, y - 0.2, e * 0.9]], [0.1, 0.1], L.bark, 0x8a7a80, { rad: 6 }); r.rail([0, 1, 2].map((t) => [r0 - 0.1 - t * 1.25, y, e * 0.95]), 1); } } });
  if (H.deck) { // направляющие клети и оголовок
    for (let i = 0; i < 3; i++) { const a = PI / 3 + i * 2 * PI / 3; k.limb([[cos(a) * 1.95, 0, sin(a) * 1.95], [cos(a + 0.05) * 2, top * 0.5, sin(a + 0.05) * 2], [cos(a) * 1.5, top - 1, sin(a) * 1.5]], () => 0.17, L.bark, mossy([0.66, 0.6, 0.72], 0.6), { rad: 7, n: 22, bump: 0.15, seed: i }); for (let y = 5; y < top - 2; y += 5) k.box([cos(a) * 2, y, sin(a) * 2], [0.5, 0.4, 0.5], L.gold, GOLD, { ry: -a, s: 1 }); }
    r.ring([0, 0.07, 0], 2.4, 0.1, T3(0, 0, 0, PI / 2)); r.bell(0, top - 2.4, 0, 1, VIOL);
  } else { // сухой фонтан с кристаллами
    r.lathe([[1.5, 0], [1.55, 0.5], [1.3, 0.55], [1.2, 0.2], [0, 0.15]], T3(0, 0, 0), L.flag, 0xb4bed0, { n: 18, su: 5 }); r.gems(0, 0.1, 0, 2.1, 9, 5); r.light([0, 2, 0], AQUA, 2, 10, 4, 0.4); r.bell(0, top - 2.6, 0, 1.2, MAG); r.egg(1.4, top - 4.4, 1.2, 2.5, 0.5, AMB, 2, 12); rubble(r, -2.5, 1, 9, 3, 1.3);
  }
  for (let i = 0; i < 30; i++) r.glows.push({ p: [sin(i * 7) * 4, 0.6 + (i * 1.37) % (top - 3), cos(i * 5) * 4], c: [AQUA, LAMP, VIOL][i % 3], s: 0.12, k: 0.8 });
  return r;
}
// Клеть: пол, обруч и фонарь; дверь в +x
export function basket() {
  const r = new Den(0.9), k = r.k; r.lathe([[0, -0.16], [1.5, -0.14], [1.55, 0], [0, 0.01]], T3(0, 0, 0), L.wood, 0xe0ccb8, { n: 20, su: 4 }); for (const y of [0, 1.05, 2.5]) { const pts = Array.from({ length: 15 }, (_, i) => { const a = 0.62 + i / 14 * (TAU - 1.24); return [cos(a) * 1.5, y, sin(a) * 1.5]; }); k.tube(pts, y ? 0.05 : 0.09, L.gold, GOLD, { rad: 6, n: 30 }); }
  for (let i = 0; i < 7; i++) { const a = 0.62 + i / 6 * (TAU - 1.24); k.limb([[cos(a) * 1.5, 0, sin(a) * 1.5], [cos(a) * 1.58, 1.3, sin(a) * 1.58], [cos(a) * 1.35, 2.5, sin(a) * 1.35], [0, 3.5, 0]], [0.07, 0.05], L.bone, PALE, { rad: 6, n: 8 }); }
  return r.egg(0, 2.75, 0, 0.6, 0.26, AMB, 1.8, 7);
}
export const cord = () => { const r = new Den(3); r.k.cyl([0, 0.5, 0], 0.05, 0.05, 1, L.cloth, 0xc8b090, { n: 7, open: true }); r.lamps.push({ p: [1, 0.5, 1], c: LAMP, k: 1, r: 9 }); return r; };
// Вход в скале: каменная арка с ликом, своды и ступени вниз. Ось z — внутрь, y=0 — земля перед входом
export function mouth(m) {
  const r = new Den(1.1), k = r.k, W = 2.05, Z0 = 0.9, Z1 = m.end + (m.top ? 0.4 : 0.1), top = (z) => P.mouthTop(m, z) - m.y, n = round((Z1 - Z0) / 0.9);
  const sec = (a, o = 0) => [cos(a) * (W + o), a < 0 || a > PI ? 1.7 + sin(a) * 2 : 1.7 + sin(a) * (P.MH - 1.7 + o)];
  const inner = (u, v) => { const z = mix(Z0, Z1, v), a = -1.05 + u * (PI + 2.1), q = sec(a), c = m.top ? 0 : ss(m.s1 - 3, m.s1 + 0.5, z) * 0.0; return [q[0] * (1 + 0.03 * n3(q[0], q[1], z) * sin(v * PI) - c), top(z) + q[1] * (1 + 0.02 * sin(v * PI) * n3(q[0], z, 2)), z]; };
  k.surf(inner, 24, n, L.rock, (x, y, z, nn) => { const q = wallTint(5)(x, y - top(z), z, nn), e = 1 + 0.25 * ss(6, 1, z); return q.map((v) => v * e); }, { su: 5, sv: n / 2.4, flip: true });
  // свод над скалой: толщина арки, видимая снаружи
  k.surf((u, v) => { const z = mix(Z0, 8.5, v), a = -0.9 + u * (PI + 1.8), q = sec(a, 0.95 + 0.14 * sin(a * 6 + z)); return [q[0], top(z) + q[1], z]; }, 22, 8, L.rock, mossy([0.72, 0.76, 0.82], 1), { su: 6, sv: 3 });
  for (let i = 0; i < 15; i++) { const a = -0.55 + i / 14 * (PI + 1.1), q = sec(a, 0.5); k.box([q[0], q[1], Z0 + 0.05], [1.15, 0.86, 0.8 + 0.2 * (i % 2)], L.flag, i % 3 ? 0xc8d0d8 : 0x98a4b4, { rz: a, s: 1.4 }); }
  k.tube(Array.from({ length: 21 }, (_, i) => { const q = sec(-0.5 + i / 20 * (PI + 1), 0.02); return [q[0], q[1], Z0 - 0.42]; }), 0.06, L.gold, GOLD, { rad: 6, n: 30, spec: 0.7 });
  r.eye([0, P.MH + 0.75, Z0 - 0.35], PI, 0.62, 0.65, AQUA, 1.6); for (const s of [-1, 1]) { k.limb([[s * 1.1, P.MH + 1.1, Z0 + 0.1], [s * 2, P.MH + 1.9, Z0 - 0.4], [s * 2.9, P.MH + 2, Z0 - 0.9], [s * 3.3, P.MH + 1.5, Z0 - 1.3]], [0.36, 0.05], L.bone, 0xe6e2d6, { rad: 8, n: 10 }); column(r, s * 3.5, Z0 - 1.2, 3.2, s, s > 0 ? 1.9 : 0); rock(r, s * 3.3, 0.4, Z0 + 0.9, 1, s + 3); rock(r, s * 3, 3.2, Z0 + 1.6, 1.1, s + 8); k.limb([[s * 2.6, 6.2, 3], [s * 2.9, 4, Z0 + 0.2], [s * 2.5, 1.6, Z0 - 0.5], [s * 3, -0.2, Z0 - 1.5]], [0.3, 0.12], L.bark, mossy([0.66, 0.6, 0.62], 1), { rad: 8, bump: 0.2, seed: s }); r.vines(s * 1.5, 3.6, Z0 - 0.5, 1.6, 4 + s, AQUA); r.egg(s * 1.35, 2.7, Z0 + 1.6, 0.5, 0.26, AMB, 1.7, 8); }
  // порог, пол и ступени
  k.surf((u, v) => [mix(-2.4, 2.4, u), 0.02 - 0.35 * ss(0.14, 0, v) - (!m.top && v > 0.99 ? 0.04 : 0), mix(Z0 - 1.6, m.top ? Z1 : m.s0 + 0.05, v)], 5, 8, L.flag, mossy([0.84, 0.88, 0.94], 0.5), { su: 2, sv: 4, flip: true });
  if (!m.top) { const N = round((m.y - P.UP) / 0.3), d = (m.s1 - m.s0) / N, h = (m.y - P.UP) / N; for (let i = -1; i < N; i++) { const z = m.s0 + (i + 1) * d, y = -(i + 1) * h; k.box([0, y - 0.18, z + d / 2], [4, 0.36, d + 0.04], L.flag, i % 2 ? 0xd2dbe6 : 0xaab6c8, { s: 1.4, skip: 'xXyz' }); } k.quad([-2, P.UP - m.y + 0.01, Z1], [4, 0, 0], [0, 0, -(Z1 - m.s1)], L.flag, 0xaab6c8, { s: 2 }); }
  for (let z = 4.2, i = 0; z < Z1 - 2; z += 4.2, i++) { const s = i % 2 ? 1 : -1; r.egg(s * 1.5, top(z) + 2.75, z, 0.45, 0.22, i % 3 === 1 ? AQUA : AMB, 1.6, 8); r.shroom(-s * 1.75, P.stairY(m, z + 1) - m.y, z + 1, 0.5, 0.28, i % 2 ? MAG : AQUA, 0.5); k.limb(Array.from({ length: 11 }, (_, j) => { const q = sec(-0.7 + j / 10 * (PI + 1.4)); return [q[0] * 0.98, top(z + 2) + q[1] * 0.99, z + 2]; }), () => 0.16, L.bone, PALE, { rad: 6, n: 18, bump: 0.1 }); }
  r.light([0, 2.4, Z0 - 2.5], BLUE, 1.5, 10, 0);
  return r;
}
