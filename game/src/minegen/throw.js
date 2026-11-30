// БРОСОК КАК В PEAK (30.11). Своя реализация идеи из разбора кода PEAK (сам код не копируем):
// гладкая основа (бугристый склон + отвесная стена-плоскость) → луч в стену или в пол → в точку попадания
// ставим ГРАНЁНЫЙ камень (выпуклый многогранник 10–16 граней), вдавливаем вдоль луча, крутим случайно,
// масштаб 1–2 → сразу добавляем в мир, следующий луч может попасть уже в него (камни налипают друг на друга).
// По снимкам PeakMap: внизу мелкие и плотно, выше крупнее; крупные массы — 3–5 сросшихся кусков.
// Отрицательное поле — порода. Работает в браузере и в node.
import { rng, n3, smax } from './fused.js';
import { makeRock, rockD as libD } from './rocklib.js';

// ---- гранёный камень: пересечение полупространств вокруг центра ----
function rock(id, x, y, z, r, o = {}) {
  const R = rng(id * 7919 + 17), pl = [];
  const n = 10 + Math.floor(R() * 7);
  const ax = 0.75 + R() * 0.6, ay = (o.flat ?? (0.55 + R() * 0.45)), az = 0.75 + R() * 0.6;   // вытянутость/приплюснутость
  for (let i = 0; i < n; i++) {
    // направления — почти равномерно по сфере (золотая спираль + дрожание), чтобы грани были крупные и разные
    const t = (i + 0.5) / n, phi = Math.acos(1 - 2 * t), th = i * 2.39996 + R() * 0.9;
    let nx = Math.sin(phi) * Math.cos(th) + (R() - 0.5) * 0.35, ny = Math.cos(phi) + (R() - 0.5) * 0.35, nz = Math.sin(phi) * Math.sin(th) + (R() - 0.5) * 0.35;
    const L = Math.hypot(nx, ny, nz); nx /= L; ny /= L; nz /= L;
    const sup = r * Math.hypot(ax * nx, ay * ny, az * nz) * (0.86 + R() * 0.24);
    pl.push([nx, ny, nz, sup]);
  }
  // случайный поворот (yaw + наклон)
  const yaw = R() * Math.PI * 2, tl = (R() - 0.5) * (o.tilt ?? 0.9), cy = Math.cos(yaw), sy = Math.sin(yaw), ct = Math.cos(tl), st = Math.sin(tl);
  for (const p of pl) {
    let [a, b, c] = p; const a1 = a * ct - b * st, b1 = a * st + b * ct; a = a1; b = b1;
    p[0] = a * cy - c * sy; p[1] = b; p[2] = a * sy + c * cy;
  }
  return { id, x, y, z, r, pl, bound: r * 1.6 + 0.3, k: r * 0.07 };
}
function rockD(k, x, y, z) {
  const dx = x - k.x, dy = y - k.y, dz = z - k.z;
  const far = Math.hypot(dx, dy, dz) - k.bound; if (far > 0.5) return far + 0.3;
  let d = -1e9; for (const p of k.pl) d = smax(d, dx * p[0] + dy * p[1] + dz * p[2] - p[3], k.k);
  return d;
}

// ---- основа: склон поднимается к стене, стена — почти отвесная плоскость, сверху свод ----
const WALL_Z = -16;
function slopeH(x, z) { return (z < 8 ? (8 - z) * 0.45 : 0) + n3(x / 8, 0.5, z / 8, 31) * 1.2; }   // склон к стене ~24°
function baseD(x, y, z) {
  const g = y - slopeH(x, z);                               // пол-склон
  const w = (z - WALL_Z) + n3(x / 12, y / 12, 3.3, 7) * 1.5;  // стена: порода за z < WALL_Z
  const side = 26 - Math.abs(x) + n3(y / 10, z / 10, 5.5, 4) * 1.5;   // боковые стены
  const roof = (52 + n3(x / 10, 1, z / 10, 9) * 3) - y;      // свод
  return Math.min(g, w, roof, side);
}

export function buildThrow(seed = 1, opt = {}) {
  const r = rng(seed * 131 + 5), rocks = [];
  const CELL = 8, grid = new Map(), key = (i, j, k) => i + ',' + j + ',' + k;
  const addRock = (k) => {
    rocks.push(k);
    const b = k.bound, c = (v) => Math.floor(v / CELL);
    for (let i = c(k.x - b); i <= c(k.x + b); i++) for (let j = c(k.y - b); j <= c(k.y + b); j++) for (let m = c(k.z - b); m <= c(k.z + b); m++) {
      const kk = key(i, j, m); let L = grid.get(kk); if (!L) grid.set(kk, L = []); L.push(k);
    }
  };
  function field(x, y, z, o) {
    let d = baseD(x, y, z), who = -1;
    const L = grid.get(key(Math.floor(x / CELL), Math.floor(y / CELL), Math.floor(z / CELL)));
    if (L) for (const k of L) { const e = k.lib ? libD(k, x, y, z) : rockD(k, x, y, z); if (e < d) { d = e; who = k.id; } }
    if (o) o.who = who;
    return d;
  }
  function ray(ox, oy, oz, dx, dy, dz, max = 60) {
    for (let t = 0; t < max; t += 0.2) { const x = ox + dx * t, y = oy + dy * t, z = oz + dz * t; if (field(x, y, z) < 0) return [x, y, z, t]; }
    return null;
  }
  // размер: степенной закон, растёт с высотой (внизу мелочь плотно, выше тяжёлые)
  const size = (h) => { const u = r(), top = Math.min(1, Math.max(0, h / 40)); return (0.9 + 1.6 * top) * Math.pow(1 / (1 - u * 0.93), 0.55) * (1 + r()); };
  // колода видов по размеру: мелочь — обломки и клинья, средние — валуны/плиты/клинья, крупные — валуны, навесы, столбы
  const useLib = opt.lib !== false;
  const DECK = { s: ['chunk', 'chunk', 'wedge'], m: ['boulder', 'slab', 'wedge', 'boulder'], l: ['boulder', 'overhang', 'pillar', 'slab'] };
  const pick = (id, x, y, z, s) => {
    if (!useLib) return rock(id, x, y, z, s);
    const D = s < 2 ? DECK.s : s < 4 ? DECK.m : DECK.l, kind = D[Math.floor(r() * D.length)];
    const k = makeRock(kind, id, x, y, z, s); k.lib = true; return k;
  };
  const N = opt.n ?? 700; let id = 1, tries = 0;
  while (rocks.length < N && tries < N * 6) {
    tries++;
    let o, d;
    const kind = r();
    if (kind < 0.38) {   // луч в заднюю стену: из точки перед стеной, почти горизонтально, с разбросом
      o = [(r() - 0.5) * 48, 4 + Math.pow(r(), 0.8) * 46, WALL_Z + 12];
      d = [(r() - 0.5) * 0.3, (r() - 0.6) * 0.5, -1];
    } else if (kind < 0.58) {   // луч в боковую стену: из середины зала вбок
      const sd = r() < 0.5 ? -1 : 1;
      o = [sd * 8, 3 + Math.pow(r(), 0.9) * 46, WALL_Z + 2 + r() * 34];
      d = [sd, (r() - 0.6) * 0.5, (r() - 0.5) * 0.3];
    } else {            // луч в пол/склон: сверху вниз
      o = [(r() - 0.5) * 50, 50, WALL_Z + 2 + r() * 30];
      d = [(r() - 0.5) * 0.2, -1, (r() - 0.5) * 0.2];
    }
    const L = Math.hypot(...d); d = d.map((v) => v / L);
    const hit = ray(...o, ...d); if (!hit) continue;
    const s = size(hit[1]);
    if (hit[1] > 49 || s > 9) continue;
    // вдавить вдоль луча на 25–55 % размера (врастание), камень крутится случайно
    const pen = s * (0.25 + r() * 0.3);
    const cx = hit[0] + d[0] * pen, cy = hit[1] + d[1] * pen, cz = hit[2] + d[2] * pen;
    if (s > 4.5 && r() < 0.6) {   // крупная масса — ком из 3–5 сросшихся гранёных кусков
      const m = 3 + Math.floor(r() * 3);
      for (let i = 0; i < m; i++) {
        const a = r() * Math.PI * 2, e = (r() - 0.3) * 1.2, q = s * (0.35 + r() * 0.3);
        addRock(pick(id++, cx + Math.cos(a) * Math.cos(e) * q, cy + Math.sin(e) * q, cz + Math.sin(a) * Math.cos(e) * q * 0.6, s * (0.45 + r() * 0.25)));
      }
    } else addRock(pick(id++, cx, cy, cz, s));
  }
  return { field, rocks, boulders: rocks, bounds: { x: [-28, 28], y: [-2, 54], z: [WALL_Z - 6, 30] }, HY: 16, HX: 26,
    floorH: slopeH, groundH: slopeH, start: [0, slopeH(0, 26), 26] };
}
