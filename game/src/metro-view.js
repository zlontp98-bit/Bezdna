// Кольцо метро: куски большого туннеля на два пути и зал в несколько ярусов. Набор деталей общий со станцией (station-view.js).
import * as THREE from '../vendor/three.min.js';
import { mulberry32 } from './noise.js';
import { Den, L, T3, mossy, n3, track, portal, passage, AMB, AQUA, MAG, LAMP, VIOL } from './station-view.js';
import { HALL, FLIGHT, UNIT, FLARE, CROSS } from './station-plan.js';
const { sin, cos, PI, hypot, sqrt, abs, sign, max, min, floor, exp } = Math, TAU = PI * 2;
const cl = (x, a = 0, b = 1) => max(a, min(b, x)), mix = (a, b, t) => a + (b - a) * t, ss = (a, b, x) => { const t = cl((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const GOLD = 0xffd47c, GEM = 0x62f5e2;

// ---- БОЛЬШОЙ ТУННЕЛЬ ----  ширина 13, высота 9.4 над рельсом, два пути x=±2.75, по бокам тропы. y=0 верх рельса
export const BIG = { hw: 6.5, cy: 2.3, ry: 7.1, x: 2.75, walk: 5.35 };
// Раструб у зала: пути расходятся к краям платформы-острова
export const spread = (x, z) => x + FLARE * ss(-9, 11, z) * cl(x / 1.2, -1, 1);
// Один кусок кольца, UNIT метров, ось z по ходу. kind: line, arc, stop (дверь в стене x+), throat (переезд через пути)
export function ringPiece(kind = 'line', seed = 3) {
  const r = new Den(1.3), k = r.k, Z = UNIT / 2, R = mulberry32(seed + 40), S = (z) => ss(Z, Z - 3, abs(z)), stop = kind === 'stop';
  const sec = (u, v) => { const a = -0.36 + u * (PI + 0.72), z = (v * 2 - 1) * Z, q = 1 + 0.045 * S(z) * n3(cos(a) * 3 + seed, sin(a) * 3, z * 0.25) + 0.02 * cos(z * TAU / 7.5); return [sign(cos(a)) * abs(cos(a)) ** 0.86 * BIG.hw * 1.03 * q, BIG.cy + sin(a) * BIG.ry * q, z]; };
  k.surf(sec, stop ? 44 : 34, stop ? 30 : 20, L.rock, (x, y, z, n) => { const m = cl(0.9 * S(z) * n3(x * 0.3, y * 0.3, z * 0.25) + n.y), h = ss(1, 9, y); return [mix(mix(0.9, 0.66, h), 0.4, m), mix(mix(0.66, 0.6, h), 0.6, m), mix(mix(0.84, 1, h), 0.46, m)]; }, { su: 6, sv: 4.5, flip: true, holes: stop ? [{ u: 0.096, v: 0.5, ru: 0.083, rv: 2.3 / UNIT }] : [] });
  k.surf((u, v) => { const x = (u - 0.5) * 9.6, z = (1 - v * 2) * Z; return [x, -0.32 + 0.09 * S(z) * n3(x, 0, z), z]; }, 12, 17, L.moss, (x, y, z) => { const q = 0.62 + 0.3 * S(z) * n3(x, 1, z); return [1.05 * q, 1.02 * q, 1.15 * q]; }, { su: 4, sv: 8 });
  for (const s of [-1, 1]) {
    track(r, s * BIG.x, 0, -Z, Z, 1.25);
    k.surf((u, v) => { const z = (1 - v * 2) * Z; return [s > 0 ? mix(4.62, 6.9, u) : mix(-6.9, -4.62, u), 0.62 + 0.03 * S(z) * n3(u * 4, 2, z), z]; }, 3, 15, L.flag, mossy([0.9, 0.84, 0.96], 0.4), { su: 0.7, sv: 7, spec: 0.3 });
    for (let z = -Z, i = 0; i < 15; z += 1.5, i++) k.box([s * 4.68, 0.12, z + 0.75], [0.34, 1.02, 1.44], L.rock, i % 2 ? 0xd8ccd4 : 0xb4acc4, { s: 2.6, skip: 'y' });
    const low = (z0, z1, n) => k.limb(Array.from({ length: n }, (_, i) => { const z = mix(z0, z1, i / (n - 1)), q = (z + Z) / UNIT * TAU; return [s * (6.25 + 0.14 * sin(q)), 2.1 + 0.34 * sin(q * 2 + s), z]; }), () => 0.24, L.bark, mossy([0.95, 0.8, 0.9], 0.8), { rad: 7, bump: 0.25 });
    if (stop && s > 0) { low(-Z, -2.9, 5); low(2.9, Z, 5); } else low(-Z, Z, 8);
    k.limb(Array.from({ length: 7 }, (_, i) => [s * (5.7 + 0.1 * sin(i * TAU / 3)), 5.9 + 0.3 * sin(i * TAU / 6 + s), -Z + i * UNIT / 6]), () => 0.15, L.bark, 0xb89a98, { rad: 6, bump: 0.25 });
  }
  for (const [z, i] of stop ? [[-7.5, 0], [-3.9, 1], [3.9, 2], [7.5, 3]] : [[-7.5, 0], [0, 1], [7.5, 2]]) {
    k.limb(Array.from({ length: 15 }, (_, j) => { const a = -0.3 + j / 14 * (PI + 0.6); return [sign(cos(a)) * abs(cos(a)) ** 0.86 * BIG.hw * 0.985, BIG.cy + sin(a) * BIG.ry * 0.975, z + 0.3 * sin(j * 1.2 + i + seed)]; }), (u) => 0.46 + 0.22 * abs(u * 2 - 1) ** 2, L.bone, (x, y, zz, n) => { const d = 0.92 + 0.12 * n3(x, y, zz), m = cl(n.y - 0.3 + 0.7 * n3(x, y, zz)) * ss(7, 2, y); return [mix(d, 0.42, m), mix(0.9 * d, 0.62, m), mix(0.84 * d, 0.34, m)]; }, { rad: 8, n: 24, bump: 0.1, seed: i + seed, flat: 0.7 });
  }
  for (const [z, i] of [[-7.5, 0], [0, 1], [7.5, 2]]) {
    const q = i + seed, s = q % 2 ? 1 : -1, door = (zz, side) => stop && side > 0 && abs(zz) < 3.6;
    r.egg(kind === 'throat' ? s * BIG.x : 0.3 * sin(q * 2), 6.9, z + (stop ? 0 : i === 2 ? -3.75 : 3.75) * (i === 2 ? 0.98 : 1), 2, 0.62, q % 3 === 1 ? LAMP : AMB, i === 2 && !stop ? 1.2 : 2.5, 15);
    if (!door(z + 2.2, s)) r.shelf([s * 6.1, 3.4 + R() * 1.6, z + 2.2], [-s, 0, 0], 1.0, q % 3 ? AQUA : MAG, 1.5); if (!door(z - 2.4, -s)) r.shelf([-s * 5.9, 4.4 + R(), z - 2.4], [s, 0, 0], 0.75, q % 2 ? MAG : AQUA, 1.1);
    for (let j = 0; j < 3; j++) { const zz = z - 1.4 + j * 0.8; if (door(zz, -s) || kind === 'throat' && abs(zz + CROSS.lz) < 2) continue; r.shroom(-s * (5.9 + 0.3 * R()), 0.6, zz, 0.5 + R() * 0.9, 0.3 + R() * 0.35, [AQUA, VIOL, MAG][(q + j) % 3], j ? 0 : 0.5); }
    if (q % 2) r.vines(2.8 * s, 8.2, z + 2.8, 2.4, q, q % 4 === 1 ? AQUA : MAG);
  }
  if (kind === 'line' && seed % 3 === 0) r.eye([-6.0, 5.6, 4], PI / 2 - 0.2, 1.2, 0.65, AMB, 1);
  if (stop) {
    portal(r, [5.95, 0.62, 0], -PI / 2, 1.95, AMB, 1.3, 1.0); passage(r, [6.1, 0.62, 0], [10.75, 0.62, 0], 1.95);
    for (const z of [-3.4, 3.4]) r.egg(5.3, 4.9, z, 0.7, 0.42, AMB, 1.6, 9);
    r.eye([5.75, 6.1, 0], -PI / 2, 1.1, 0.7, AQUA, 1.4);
    k.box([-6.0, 1.1, 1], [0.8, 0.12, 3.4], L.wood, 0xffffff, { s: 1.4 }); for (const e of [-0.4, 2.4]) k.limb([[-6.3, 0.6, e], [-6.0, 1.05, e], [-5.7, 0.6, e]], [0.1, 0.1], L.bone, 0xffffff, { rad: 6 });
  }
  if (kind === 'throat') {   // переезд: настил через пути и ступеньки на обе тропы
    for (let i = 0; i < 9; i++) k.box([-4.1 + i * 1.025 * 1.0, 0.0, -CROSS.lz], [0.98, 0.07, 2.4], L.wood, i % 2 ? 0xffffff : 0xe0c8b0, { s: 1.4 });
    for (const s of [-1, 1]) { k.box([s * 4.34, 0.12, -CROSS.lz], [0.5, 0.44, 2.4], L.wood, 0xf0d8c4, { s: 1.4 }); r.egg(s * 5.9, 3.1, -CROSS.lz - 1.8, 0.4, 0.3, AMB, 1.3, 7); }
  }
  return r;
}
// Стык хода и кольца: от круглой двери к сводам хода (tunnel) или к двери посёлка. Ось z — от кольца в ход
export function collar(home) {
  const r = new Den(1), k = r.k;
  k.surf((u, v) => { const a = -0.8 + u * (PI + 1.6), R0 = 2.02, p = [cos(a) * R0, R0 - 0.42 + sin(a) * R0], b = -0.42 + u * (PI + 0.84), q = home ? [cos(a) * 1.64, 1.22 + sin(a) * 1.68] : [cos(b) * 4.6, 2.32 + sin(b) * 5.0]; return [mix(p[0], q[0], v), mix(p[1], q[1], v), home ? 0.1 * v : 0.12 * sin(v * PI)]; }, 30, 5, L.rock, mossy([0.78, 0.7, 0.8], 0.4), { su: 5, sv: 1.2, flip: !home });
  r.lamps.push({ p: [0, 3, home ? -1 : 2.5], c: AMB, k: 1.2, r: 8 }); return r;
}

// ---- ЗАЛ ----  y=0 платформа посередине, пути x=±6.6 (рельс −1.1), ярус с мостами на y=7, выше свод
export const HALL2 = { hw: 15.5, half: 41, up: 7, edge: 4.75, rail: 6.6, top: 18 };
export function bigHall() {
  const r = new Den(1.5), k = r.k, { half: Z, up: U, edge: E, rail: X } = HALL2, R = mulberry32(11), ends = Z - 4;
  const wall = (u, v) => { const a = u * PI, z = (v * 2 - 1) * Z, c = cos(a), s = sin(a), q = 1 + 0.07 * n3(c * 3, s * 3, z * 0.11) + 0.03 * n3(c * 7, s * 7, z * 0.4); return [sign(c) * abs(c) ** 0.72 * HALL2.hw * q, -1.8 + s ** 0.7 * 20 * q, z]; };
  k.surf(wall, 56, 62, L.rock, (x, y, z, n) => { const h = ss(1, 17, y), m = cl(n.y * 1.5 + 0.6 * n3(x * 0.25, y * 0.25, z * 0.25)); return [mix(mix(0.84, 0.5, h), 0.4, m), mix(mix(0.74, 0.5, h), 0.62, m), mix(mix(0.82, 0.92, h), 0.44, m)]; }, { su: 6, sv: 9, flip: true, holes: [{ u: 0.965, v: (HALL.door + Z) / 2 / Z, ru: 0.026, rv: 2.3 / 2 / Z }] });
  const floor0 = (x0, x1, y, z0, z1, l, t, o) => k.surf((u, v) => { const x = mix(x0, x1, u), z = mix(z1, z0, v); return [x, y + 0.05 * n3(x * 0.5, y, z * 0.5) * sin(u * PI), z]; }, max(2, Math.round(x1 - x0)), max(2, Math.round((z1 - z0) / 1.5)), l, t, { su: (x1 - x0) / 4.2, sv: (z1 - z0) / 4, ...o });
  // платформа-остров и русла путей
  floor0(-E, E, 0, -ends, ends, L.flag, mossy([0.9, 0.84, 0.94], 0.3), { spec: 0.35 });
  for (const s of [-1, 1]) {
    for (let z = -ends, i = 0; z < ends - 1; z += 1.609, i++) { k.box([s * (E - 0.1), -0.13, z + 0.8], [0.62, 0.3, 1.52], L.rock, i % 2 ? 0xe8dcd0 : 0xc8c0d0, { s: 3, skip: 'y' }); k.box([s * (E - 0.18), -0.8, z + 0.8], [0.4, 1.1, 1.6], L.rock, 0x8a86a0, { s: 3, skip: 'yzZ' }); if (i % 2) k.geo(new THREE.OctahedronGeometry(0.1), L.clay, GEM, { glow: 1, m: T3(s * (E + 0.2), -0.13, z + 0.8, 0, 0, 0, [0.5, 1, 1.6]) }); }
    k.box([s * (E - 0.45), 0.03, 0], [0.13, 0.05, ends * 2], L.gold, GOLD, { s: 2, skip: 'yzZ', cell: 1.6, spec: 0.8 });
    floor0(s > 0 ? E - 0.3 : -9.4, s > 0 ? 9.4 : -E + 0.3, -1.42, -Z - 0.15, Z + 0.15, L.moss, (x, y, z) => { const t = 0.7 + 0.3 * n3(x, 1, z); return [0.95 * t, t, 1.05 * t]; }, { su: 2, sv: 30 });
    track(r, s * X, -1.1, -Z, Z);
    // боковая кромка за путём
    floor0(s > 0 ? 9.2 : -16.8, s > 0 ? 16.8 : -9.2, 0, -Z, Z, L.flag, mossy([0.84, 0.78, 0.9], 0.7), {}); k.quad([s * 9.2, -1.5, -s * Z], [0, 0, s * 2 * Z], [0, 1.52, 0], L.rock, 0x9a94ac, { s: 3, cell: 2 });
    // ярус: галерея на ветвях, светящийся испод, перила
    const { hole: H0, z1: H1, x0: F0, x1: F1, z0: FZ, n: FN } = FLIGHT, deck = (x0, x1, z0, z1) => floor0(s > 0 ? x0 : -x1, s > 0 ? x1 : -x0, U, z0, z1, L.wood, 0xf0d8c4, {}), under = (z0, z1, q1) => k.surf((u, v) => { const t = s > 0 ? u : 1 - u, q = 10 + (q1 - 10) * t, z = mix(z0, z1, v); return [s * q, U - 0.1 - 1.9 * t ** 0.6 * (q1 - 10) / 4.8 - 0.15 * sin(z * 0.73), z]; }, 5, max(3, Math.round((z1 - z0) / 1.8)), L.bone, 0xa89cc8, { su: 2, sv: (z1 - z0) / 4, glow: 0.05 });
    deck(10, 14.6, -Z, H0); deck(10, F0, H0, H1); deck(10, 14.6, H1, Z); under(-Z, H0, 14.8); under(H0, H1, F0 + 0.1); under(H1, Z, 14.8);
    // лестница вдоль стены: каменные шляпки, перила у проёма
    for (let i = 0; i < FN; i++) { const y = (i + 1) / FN * U, z = mix(FZ, H1, (i + 0.5) / FN); k.box([s * (F0 + F1) / 2, y - 0.06, z], [F1 - F0, 0.12, (H1 - FZ) / FN + 0.1], L.flag, i % 2 ? 0xe4d8e8 : 0xc4bcdc, { s: 1.4 }); k.box([s * (F0 + F1) / 2, y - 0.2, z - 0.2], [F1 - F0 - 0.1, 0.2, 0.05], L.bone, 0x9fd8e0, { s: 1.4, glow: 0.18 }); }
    for (const x of [F0 + 0.05, F1 - 0.05]) k.limb([[s * x, -0.35, FZ - 0.2], [s * x, U * 0.5 - 0.35, (FZ + H1) / 2], [s * x, U - 0.3, H1]], () => 0.2, L.bark, 0xc8a888, { rad: 7, bump: 0.18 });
    r.rail(Array.from({ length: 7 }, (_, i) => [s * (F0 - 0.1), U, mix(H0, H1 - 0.2, i / 6)])); r.rail([0, 0.5, 1].map((q) => [s * mix(F0 - 0.1, F1, q), U, H0 - 0.1]));
    r.rail(Array.from({ length: 11 }, (_, i) => [s * (F0 - 0.05), mix(0.25, U, i / 10), mix(FZ, H1, i / 10)]));
    k.limb(Array.from({ length: 12 }, (_, i) => [s * (10 + 0.12 * sin(i * 2)), U - 0.1, -Z + i * 2 * Z / 11]), () => 0.3, L.bark, mossy([0.95, 0.84, 0.88], 0.7), { rad: 8, bump: 0.2 });
    for (const [a, b] of [[-36, -24.2], [-19.8, -2.2], [2.2, 19.8], [24.2, 36]]) { const n = Math.round((b - a) / 1.3); r.rail(Array.from({ length: n + 1 }, (_, i) => [s * 10.1, U, mix(a, b, i / n)])); }
    for (const z of [-22, 0, 22]) portal(r, [s * 14.2, U, z + 6], -s * PI / 2, 1.8, z ? AMB : MAG, 1.8, 1.1);
    for (const z of [-28, 2, 13]) { r.curtain(s * 13.9, U + 3.4, z + 7.1, 1.5, 3.1, s * PI / 2, 0xffffff, L.rug, 0.5); }
    for (const z of s > 0 ? [-27, 9] : [9]) portal(r, [s * 14.3, 0, z], -s * PI / 2, 1.9, AQUA, 1.8, 1.2);
    if (s < 0) { portal(r, [-14.7, 0, HALL.door], PI / 2, 1.95, AMB, 1.6, 1.3); passage(r, [-14.9, 0, HALL.door], [-16.4, 0, HALL.door], 1.9); }
  }
  // мосты между ярусами над платформой и поездами
  for (const z of [-22, 0, 22]) {
    for (let i = 0; i < 25; i++) k.box([-9.9 + i * 0.825, U - 0.05 + 0.5 * (1 - ((i - 12) / 12) ** 2), z], [0.76, 0.12, 3.0], L.wood, i % 2 ? 0xffffff : 0xe0c8b0, { s: 1.4, rz: -(i - 12) / 12 * 0.1 });
    for (const e of [-1, 1]) { const P = (t) => [mix(-10, 10, t), U + 0.5 * (1 - (2 * t - 1) ** 2), z + e * 1.5]; k.limb([0, 0.25, 0.5, 0.75, 1].map((t) => { const p = P(t); return [p[0], p[1] - 0.3, p[2]]; }), () => 0.24, L.bark, 0xc8a888, { rad: 8, bump: 0.18 }); if (z || e > 0) r.rail(Array.from({ length: 17 }, (_, i) => P(i / 16))); else { r.rail(Array.from({ length: 7 }, (_, i) => P(i / 16))); r.rail(Array.from({ length: 7 }, (_, i) => P((i + 10) / 16))); } }
  }
  // лестницы-шляпки вокруг живых столбов: с платформы на мосты
  for (const [z, d] of [[-22, 1], [22, -1]]) {
    k.limb([[0, -0.4, z + d * 4.6], [0.1, 3, z + d * 4.6], [-0.1, 8, z + d * 4.6], [0, 13, z + d * 4.6], [0.3, 18.5, z + d * 4.6]], (u) => 0.55 + 0.9 * abs(u * 2 - 1) ** 5, L.bark, mossy([0.95, 0.84, 0.88], 0.7), { rad: 11, bump: 0.2, seed: z });
    const n = 27, tn = TAU * 0.985; for (let i = 0; i < n; i++) { const a = -d * PI / 2 - (1 - (i + 1) / n) * tn, y = (i + 1) / n * U, c = cos(a), s = sin(a); k.at(T3(c * 1.95, y - 0.02, z + d * 4.6 + s * 1.95, 0, -a), (q) => { q.surf((u, v) => { const t = -u * TAU; return [sign(cos(t)) * abs(cos(t)) ** 0.7 * 1.35 * v, 0, sign(sin(t)) * abs(sin(t)) ** 0.7 * 0.46 * v]; }, 14, 1, L.flag, i % 3 ? 0xe4d8e8 : 0xc4bcdc, { su: 1, sv: 0.6, flip: true }); q.surf((u, v) => { const t = -u * TAU, g = 1 - v ** 3; return [sign(cos(t)) * abs(cos(t)) ** 0.7 * 1.35 * g, -v * 0.32, sign(sin(t)) * abs(sin(t)) ** 0.7 * 0.46 * g]; }, 14, 2, L.bone, i % 2 ? 0x9fd8e0 : 0xb8b0e8, { glow: 0.25, flip: true, su: 4 }); }); if (i % 6 === 3) r.light([c * 2, y - 0.5, z + d * 4.6 + s * 2], i % 12 === 3 ? AQUA : VIOL, 0.6, 5, 1.5, 0.18); }
    r.rail(Array.from({ length: 23 }, (_, i) => { const a = -d * PI / 2 - (1 - (i + 1) / 24) * tn; return [cos(a) * 3.2, (i + 1) / 24 * U, z + d * 4.6 + sin(a) * 3.2]; }));
  }
  // рёбра, хребет, свисающие фонари и колокола
  for (let z = -36, i = 0; z <= 36; z += 9, i++) for (const s of [-1, 1]) k.limb([[0, 17.6, z + 0.5], [s * 6.5, 16.9, z + 0.2], [s * 11.8, 13.4, z - 0.3], [s * 14.1, 8.6, z - 0.5], [s * 14.4, 3, z - 0.3], [s * 13.6, -1, z + 0.3]], (u) => 1.1 * (1 - u) ** 0.6 + 0.4 + 0.12 * sin(u * 9), L.bone, (x, y, zz, n) => { const m = cl(n.y * 1.4 - 0.3 + 0.7 * n3(x * 0.6, y * 0.6, zz * 0.6)) * ss(12, 2, y), d = 0.94 + 0.14 * n3(x, y, zz); return [mix(d, 0.42, m), mix(0.95 * d, 0.62, m), mix(0.86 * d, 0.32, m)]; }, { rad: 10, n: 24, bump: 0.08, seed: i, flat: 0.72 });
  for (let z = -39, i = 0; z <= 39; z += 3.4, i++) k.geo(new THREE.SphereGeometry(1.3, 12, 8), L.bone, 0xf4e8d2, { m: T3(0, 17.9, z, 0, 0, 0, [1.1, 0.85, 1.15]), su: 3 });
  for (let z = -31.5, i = 0; z < 36; z += 9, i++) { for (const s of [-1, 1]) { r.egg(s * 3.1, 4.3 + 0.3 * sin(i + s), z, 8, 0.6, AMB, 2.2, 13); r.egg(s * 11.6, U + 4.6, z + 2, 3.2, 0.62, (i + (s > 0 ? 1 : 0)) % 3 ? LAMP : MAG, 2, 12); r.egg(s * 12, 4.1, z + 4.5, 1, 0.4, i % 2 ? AQUA : AMB, 1.6, 9); } r.vines(5 * (i % 2 ? 1 : -1), 16, z + 3, 5, i + 3, i % 2 ? MAG : AQUA); }
  for (const [x, y, z, s, c] of [[4.5, 12.4, -30, 1.8, VIOL], [-5, 13, -11, 1.6, MAG], [5, 12.6, 9, 2, AQUA], [-4, 13.2, 31, 1.7, VIOL]]) r.bell(x, y, z, s, c);
  for (let i = 0; i < 46; i++) { const s = i % 2 ? 1 : -1, z = -38 + R() * 76; if (abs(z + 27) < 3.5 || abs(z - 9) < 3.5 || abs(z - HALL.door) < 3.5 || (z > FLIGHT.z0 - 1.5 && z < FLIGHT.z1 + 1)) continue; r.shroom(s * (12.2 + R() * 1.6), 0, z, 0.5 + R() * 2, 0.35 + R() * 0.7, [AQUA, VIOL, MAG][i % 3], i % 5 ? 0 : 0.7, (R() - 0.5) * 0.4); }
  for (const [s, z, y, q, o, c] of [[1, -18, 11.5, 1.7, 0.7, AMB], [-1, -5, 12, 1.4, 0.45, AQUA], [1, 15, 11.8, 1.3, 0.55, MAG], [-1, 26, 11.5, 1.8, 0.75, AMB]]) r.eye([s * 14.4, y, z], -s * PI / 2, q, o, c, 1.2);
  // торцы: два круглых туннеля
  for (const e of [-1, 1]) {
    floor0(-E + 0.2, E - 0.2, -1.42, e > 0 ? ends - 0.1 : -Z - 0.15, e > 0 ? Z + 0.15 : -ends + 0.1, L.moss, 0xb0b0b8, { su: 4, sv: 2 });   // между путями за ступенями
    for (const s of [-1, 1]) k.quad([s * 8.825 + e * 0.425, -1.5, e * (Z + 0.02)], [-e * 0.85, 0, 0], [0, 1.02, 0], L.rock, 0x9a94ac, { s: 3 });   // торец тропы в раструбе
    const mouth = (u) => { const a = -0.36 + u * (PI + 0.72), x = sign(cos(a)) * abs(cos(a)) ** 0.86 * BIG.hw * 1.0; return [spread(x, 11), BIG.cy + sin(a) * BIG.ry * 0.985 - 1.1]; };
    k.surf((u, v) => { const p = wall(u, e > 0 ? 1 : 0), q = mouth(u); return [mix(q[0], p[0], v), mix(q[1], p[1], v), e * (Z - 1.2 * sin(v * PI))]; }, 44, 7, L.rock, mossy([0.6, 0.54, 0.7], 0.4), { su: 6, sv: 2, flip: e < 0 });
    k.limb(Array.from({ length: 19 }, (_, i) => { const q = mouth(i / 18); return [q[0], q[1], e * (Z - 0.35)]; }), () => 0.55, L.bone, 0xf0e2cc, { rad: 9, n: 34, bump: 0.1 }); k.tube(Array.from({ length: 25 }, (_, i) => { const q = mouth(i / 24); return [q[0] * 0.945, q[1] * 0.93, e * (Z - 0.8)]; }), 0.1, L.gold, GOLD, { rad: 6, n: 44, spec: 0.8 });
    for (const x of [-X, X]) r.light([x, 3, e * (Z - 4)], MAG, 1.3, 10, 0);
    for (let i = 0; i < 5; i++) k.box([0, -0.284 * (i + 1) - 0.12, e * (ends + 0.46 + i * 0.92)], [2.1, 0.24, 0.94], L.rock, i % 2 ? 0xe8dcd0 : 0xc8c0d0, { s: 2.4 }); k.quad([-e * E, -1.5, e * ends], [e * 2 * E, 0, 0], [0, 1.52, 0], L.rock, 0x9a94ac, { s: 3, cell: 2 });
    r.eye([0, 11, e * (Z - 2.2)], e > 0 ? PI : 0, 2.6, 0.75, AMB, 1.8);
  }
  // жизнь на платформе: лавки, сундуки, кувшины, коврики, клеть-фонарь вниз
  for (const [x, z, a, s] of [[2.6, -11, -1.2, 1.2], [-2.8, 13, 1.4, 1.1], [2.4, 31, -1.9, 1.25]]) r.chest(x, 0.02, z, s, a, 0x3a9a98);
  for (const [x, z, s] of [[-2.9, -10.5, 1.2], [-2.3, -9.7, 0.9], [2.9, 12, 1.1], [-3, 30, 1.1]]) r.jar(x, 0, z, s);
  for (const z of [-7, 7, 33, -33]) { k.box([0, 0.5, z], [1, 0.12, 3.4], L.wood, 0xffffff, { s: 1.4 }); for (const e of [-1.2, 1.2]) k.limb([[-0.35, 0, z + e], [0, 0.45, z + e], [0.35, 0, z + e]], [0.1, 0.1], L.bone, 0xffffff, { rad: 6 }); }
  r.ring([0, 0.05, 0], 2.5, 0.16, T3(0, 0, 0, PI / 2), L.gold, GOLD, { spec: 0.8 }); k.geo(new THREE.CircleGeometry(2.45, 30), L.iron, 0x1a3a48, { glow: 0.55, m: T3(0, 0.03, 0, -PI / 2) }); r.light([0, 0.6, 0], AQUA, 1.6, 9, 5, 0.35);
  for (let i = 0; i < 70; i++) r.glows.push({ p: [-13 + R() * 26, 0.8 + R() * 14, -38 + R() * 76], c: [AQUA, AMB, MAG][i % 3], s: 0.12 + R() * 0.14, k: 0.9 });
  return r;
}
