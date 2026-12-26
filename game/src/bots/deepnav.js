// Дороги там, где этажей несколько: пещеры, станция, шахта, большие деревья. Клетка — метр, узел — клетка и высота.
// Пол спрашиваем у тех же функций, по которым ходит герой. Поиск — генератор: порциями, чтобы не держать кадр.
import { groundAt, solidObjectAt } from '../solids.js';
import { waterAt } from '../terrain.js';
import { inDeadlyFog } from '../cave.js';

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
const PROBE = [0.9, 3, 5.5, 8];   // на какую высоту пробуем залезть за один ход
const FLOOR = 1.6;                // этажи ближе этого считаем одним местом
const key = (x, z, y) => x + ',' + z + ',' + Math.round(y / FLOOR);

// Помещается ли герой, стоя в точке
export function roomy(cells, x, z, y) {
  if (groundAt(x, z, y + 1.4) > y + 0.5) return false;
  for (const [a, b] of [[0, 0], [0.35, 0], [-0.35, 0], [0, 0.35], [0, -0.35]]) if (solidObjectAt(x + a, y + 0.9, z + b, 0, true)) return false;
  const kx = (x / 8) | 0, kz = (z / 8) | 0;
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++)
    for (const c of cells.get(kx + i + ',' + (kz + j)) || []) {
      if (c.off || y > (c.y1 ?? 1e9) || y + 1.6 < (c.y0 ?? -1e9)) continue;
      const r = c.r > 0 ? c.r : 0.5;
      if ((c.x - x) ** 2 + (c.z - z) ** 2 < (r + 0.35) ** 2) return false;
    }
  return !inDeadlyFog({ x, y, z });
}

// a и b — [x, y, z]. Возвращает точки пути через метр или null. bad — Map ключ → надбавка (где уже застревали)
export function* deepPath(cells, a, b, { up = 8, down = 5, reach = 1.5, limit = 20000, bad = null } = {}) {
  const N = new Map(), memo = new Map(), heap = [];
  const push = (e) => {
    let i = heap.push(e) - 1;
    while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= e[0]) break; heap[i] = heap[p]; i = p; }
    heap[i] = e;
  };
  const pop = () => {
    const r = heap[0], e = heap.pop();
    if (heap.length) {
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= heap.length) break;
        if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++;
        if (heap[c][0] >= e[0]) break;
        heap[i] = heap[c]; i = c;
      }
      heap[i] = e;
    }
    return r;
  };
  const left = (x, z, y) => 1.15 * Math.hypot(x - b[0], z - b[2], y - b[1]);
  const x0 = Math.round(a[0]), z0 = Math.round(a[2]);
  let y0 = groundAt(x0, z0, a[1] + 0.5);
  if (Math.abs(y0 - a[1]) > 2.5) y0 = a[1];
  const s = { x: x0, z: z0, y: y0, g: 0, from: null };
  N.set(key(x0, z0, y0), s); push([0, s]);
  for (let n = 0; heap.length && n < limit;) {
    const c = pop()[1];
    if (c.done) continue;
    c.done = true;
    if (++n % 12 === 0) yield;
    if (Math.hypot(c.x - b[0], c.z - b[2]) <= reach && Math.abs(c.y - b[1]) < 2.5) {
      const out = [];
      for (let q = c; q; q = q.from) out.push([q.x, q.y, q.z]);
      return out.reverse();
    }
    for (const [dx, dz] of DIRS) {
      const x = c.x + dx, z = c.z + dz, d = dx && dz ? Math.SQRT2 : 1;
      for (const u of PROBE) {
        if (u > up || (u > 1 && groundAt(c.x, c.z, c.y + u) > c.y + 0.6)) break;   // над головой свод
        const y = groundAt(x, z, c.y + u);
        if (y > c.y + up || y > c.y + u + 3.1) continue;
        if (y < c.y - down) break;
        const k = key(x, z, y);
        let ok = memo.get(k);
        if (ok === undefined) memo.set(k, ok = roomy(cells, x, z, y));
        if (!ok) continue;
        if (dx && dz && (Math.abs(groundAt(x, c.z, c.y + 0.9) - c.y) > 1.9 || Math.abs(groundAt(c.x, z, c.y + 0.9) - c.y) > 1.9)) break;
        const w = waterAt(x, z, y + 0.5), dy = y - c.y;
        const g = c.g + d + (dy > 0 ? (dy / d < 0.8 ? dy : 3 + dy * 3) : dy > -1 ? 0 : 3 - dy * 2) + (w !== null && w > y + 1.2 ? 4 : 0) + (bad?.get(k) || 0);
        const q = N.get(k);
        if (q && (q.done || q.g <= g)) break;
        const v = { x, z, y, g, from: c };
        N.set(k, v); push([g + left(x, z, y), v]);
        break;
      }
    }
  }
  return null;
}
export const deepKey = key;
