// БИБЛИОТЕКА КАМНЕЙ «как у художника» (30.11). Камень = формула, но с ручными приёмами скульптора:
// 1) основа — выпуклый многогранник 12–18 граней с пропорциями вида (плита, столб, клин, валун, навес);
// 2) сколы рёбер — маленькие грани на стыках крупных (камень не «кристалл», а битый);
// 3) уступы-полки — вырезанный угол (две плоскости) даёт ступень, за которую цепляешься;
// 4) трещины — узкие пропилы на 0.3–0.8 м вглубь.
// Каждый вид — пресет; конкретный камень = вид + свой сид (форма каждый раз своя).
import { rng, smax } from './fused.js';

export const KINDS = {
  //            пропорции x,y,z      граней  сколов уступов трещин  наклон
  slab:      { ax: [1.1, 1.5], ay: [0.35, 0.5], az: [0.9, 1.3], n: [12, 15], chip: [4, 7], ledge: [0, 1], crack: [0, 0], tilt: 0.35 },
  pillar:    { ax: [0.55, 0.7], ay: [1.3, 1.8], az: [0.55, 0.75], n: [12, 16], chip: [5, 8], ledge: [1, 2], crack: [0, 0], tilt: 0.25 },
  wedge:     { ax: [1.0, 1.3], ay: [0.6, 0.85], az: [0.6, 0.8], n: [10, 13], chip: [3, 6], ledge: [0, 1], crack: [0, 0], tilt: 0.5, wedge: true },
  boulder:   { ax: [0.95, 1.2], ay: [0.75, 0.95], az: [0.9, 1.15], n: [14, 18], chip: [6, 9], ledge: [1, 2], crack: [0, 0], tilt: 0.4 },
  overhang:  { ax: [1.0, 1.3], ay: [0.8, 1.0], az: [0.8, 1.0], n: [13, 16], chip: [4, 7], ledge: [1, 2], crack: [0, 0], tilt: 0.3, undercut: true },
  chunk:     { ax: [0.8, 1.1], ay: [0.6, 0.9], az: [0.7, 1.0], n: [9, 12], chip: [2, 4], ledge: [0, 0], crack: [0, 0], tilt: 0.9 },
};
const RI = (R, [a, b]) => a + Math.floor(R() * (b - a + 1)), RF = (R, [a, b]) => a + R() * (b - a);

export function makeRock(kind, id, x, y, z, r, o = {}) {
  const K = KINDS[kind] || KINDS.boulder, R = rng(id * 7919 + 17);
  const ax = RF(R, K.ax), ay = RF(R, K.ay), az = RF(R, K.az);
  const sup = (nx, ny, nz) => r * Math.hypot(ax * nx, ay * ny, az * nz);
  const pl = [];
  // 1) основа: направления по золотой спирали с дрожанием
  const n = RI(R, K.n);
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n, phi = Math.acos(1 - 2 * t), th = i * 2.39996 + R() * 0.8;
    let nx = Math.sin(phi) * Math.cos(th) + (R() - 0.5) * 0.3, ny = Math.cos(phi) + (R() - 0.5) * 0.3, nz = Math.sin(phi) * Math.sin(th) + (R() - 0.5) * 0.3;
    const L = Math.hypot(nx, ny, nz); nx /= L; ny /= L; nz /= L;
    pl.push([nx, ny, nz, sup(nx, ny, nz) * (0.88 + R() * 0.2)]);
  }
  if (K.wedge) pl.push([0.55, 0.83, 0, sup(0.55, 0.83, 0) * 0.62]);         // клин: косой срез сверху
  if (K.undercut) pl.push([0.2, -0.95, 0.2, sup(0.2, -0.95, 0.2) * 0.55]);   // навес: подрезан снизу
  if (o.cap) pl.push([0, 1, 0, r * ay * o.cap]);   // плоская макушка (как у камней-холмов PEAK): срез сверху на доле высоты
  // 2) сколы: биссектрисы пар крупных граней, срезаем ребро чуть-чуть
  const chips = RI(R, K.chip);
  for (let i = 0; i < chips; i++) {
    const a = pl[Math.floor(R() * n)], b = pl[Math.floor(R() * n)]; if (a === b) continue;
    let nx = a[0] + b[0], ny = a[1] + b[1], nz = a[2] + b[2]; const L = Math.hypot(nx, ny, nz); if (L < 0.4) continue;
    nx /= L; ny /= L; nz /= L;
    pl.push([nx, ny, nz, sup(nx, ny, nz) * (0.8 + R() * 0.08)]);
  }
  // 3) уступы: вырезаем угол — внутри обеих плоскостей сразу порода снимается (ступень/полка)
  const notches = [];
  for (let i = 0, m = RI(R, K.ledge); i < m; i++) {
    const az1 = R() * Math.PI * 2, h = (R() - 0.2) * 0.5;               // высота полки по оси камня
    const sx = Math.cos(az1), sz = Math.sin(az1);
    notches.push({ up: [0, 1, 0], uh: r * ay * h, side: [sx, 0, sz], sd: sup(sx, 0, sz) * (0.62 + R() * 0.15) });
  }
  // 4) трещины: тонкий пропил ограниченной глубины
  const cracks = [];
  for (let i = 0, m = RI(R, K.crack); i < m; i++) {
    let nx = R() - 0.5, ny = (R() - 0.5) * 0.6, nz = R() - 0.5; const L = Math.hypot(nx, ny, nz); nx /= L; ny /= L; nz /= L;
    cracks.push({ n: [nx, ny, nz], c: (R() - 0.5) * r * 0.8, w: 0.16 + R() * 0.1, depth: 0.25 + R() * 0.35 });
  }
  // поворот всего камня
  const yaw = R() * Math.PI * 2, tl = (R() - 0.5) * (o.tilt ?? K.tilt), cy = Math.cos(yaw), sy = Math.sin(yaw), ct = Math.cos(tl), st = Math.sin(tl);
  const rot = (v) => { let [a, b, c] = v; const a1 = a * ct - b * st, b1 = a * st + b * ct; return [a1 * cy - c * sy, b1, a1 * sy + c * cy]; };
  for (const p of pl) { const v = rot(p); p[0] = v[0]; p[1] = v[1]; p[2] = v[2]; }
  for (const q of notches) { q.up = rot(q.up); q.side = rot(q.side); }
  for (const q of cracks) q.n = rot(q.n);
  return { id, kind, x, y, z, r, pl, notches, cracks, bound: r * Math.max(ax, ay, az) * 1.35 + 0.3, k: r * 0.05 };
}

// exact — без прикидки по шару: на границе шара она прыгает на метры, и на стене рядом с камнем появляются
// тёмные прямоугольники (по скачку считаются нормали и тень щелей)
export function rockD(k, x, y, z, exact = false) {
  const dx = x - k.x, dy = y - k.y, dz = z - k.z;
  const far = Math.hypot(dx, dy, dz) - k.bound; if (far > 0.5 && !exact) return far + 0.3;
  let d = -1e9; for (const p of k.pl) d = smax(d, dx * p[0] + dy * p[1] + dz * p[2] - p[3], k.k);
  const d0 = d;
  for (const q of k.notches) {   // снять угол «выше полки И снаружи боковой плоскости» → ступень
    const a = dx * q.up[0] + dy * q.up[1] + dz * q.up[2] - q.uh, b = dx * q.side[0] + dy * q.side[1] + dz * q.side[2] - q.sd;
    d = smax(d, Math.min(a, b), k.k * 0.6);
  }
  for (const q of k.cracks) {
    const s = Math.abs(dx * q.n[0] + dy * q.n[1] + dz * q.n[2] - q.c) - q.w;
    const S = Math.max(s, -d0 - q.depth);
    d = Math.max(d, -S);
  }
  return exact ? Math.max(d, far) : d;
}

// выставка: по 2 камня каждого вида в ряд на ровном полу (для сравнения с образцом)
export function buildRockGallery(seed = 1) {
  const rocks = []; let id = seed * 100, i = 0;
  for (const kind of Object.keys(KINDS)) for (let j = 0; j < 2; j++, i++) {
    const r = kind === 'chunk' ? 1.6 : 3.2, x = (i % 6) * 11 - 27.5, z = Math.floor(i / 6) * 13 - 6.5;
    rocks.push(makeRock(kind, id++, x, r * 0.55, z, r));
  }
  const field = (x, y, z, o) => { let d = y, who = -1; for (const k of rocks) { const e = rockD(k, x, y, z); if (e < d) { d = e; who = k.id; } } if (o) o.who = who; return d; };
  return { field, rocks, boulders: rocks, bounds: { x: [-34, 34], y: [-1.5, 12], z: [-14, 14] }, HY: 8, HX: 34, floorH: () => 0, groundH: () => 0 };
}
