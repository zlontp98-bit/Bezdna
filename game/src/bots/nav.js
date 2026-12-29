// Дорога для ботов по Долине луча. Клетка — метр. Высоты и препятствия считаются по мере надобности из того же
// рельефа и тех же твёрдых предметов, о которые ударяется герой. Дорогу ищем порциями: генератор отдаёт
// управление каждые STEP клеток, чтобы поиск не останавливал кадр.
import { UW, uwGround, uwInside, uwWalk, nearLake } from '../underworld.js';
import { groundAt, solidObjectAt } from '../solids.js';

const N = 960, HALF = N / 2, STEP = 40;
const FAR = 1e9;           // сюда не попасть: стена, свод, дерево, дом
const UP = 14, DOWN = 5;   // выше не полезем одним махом, глубже не спрыгнем (больно — от 8 м)
const LAST = 200;   // куда залез, оттуда и слезет: ниже DOWN спускается, только если иной дороги нет (такой шаг стоит как долгий обход)
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

// Точка над фундаментом дома или вплотную к нему
const ofHouse = (s) => !!s.base;
const indoor = (x, z, y) => [[0, 0], [0.3, 0], [-0.3, 0], [0, 0.3], [0, -0.3]].some(([a, b]) => solidObjectAt(x + a, y - 0.3, z + b, 0, true, ofHouse));

export class Nav {
  // cells — сетка стволов и валунов героя (player.cells)
  constructor(cells) {
    this.cells = cells;
    this.h = new Float32Array(N * N).fill(NaN);
  }
  cell(x, z) {
    const i = Math.min(N - 2, Math.max(1, Math.round(x - UW.CX) + HALF));
    const j = Math.min(N - 2, Math.max(1, Math.round(z - UW.CZ) + HALF));
    return j * N + i;
  }
  point(k) { return [(k % N) - HALF + UW.CX, this.height(k), ((k / N) | 0) - HALF + UW.CZ]; }
  height(k) {
    const v = this.h[k];
    return v === v ? v : (this.h[k] = this.measure((k % N) - HALF + UW.CX, ((k / N) | 0) - HALF + UW.CZ));
  }
  measure(x, z) {
    if (uwGround(x, z) === null || nearLake(x, z)) return FAR;   // озеро обходят
    const y = uwWalk(x, z);
    if (!(y > -1e4) || !uwInside(x, z, y + 1)) return FAR;
    if (indoor(x, z, y)) return FAR;   // сквозь дома дорог нет, даже если дверь открыта: внутрь ходят отдельно (bed.js)
    const g = groundAt(x, z, y + 0.3);
    if (g > y + 0.6) return FAR;
    for (const [a, b] of [[0, 0], [0.4, 0], [-0.4, 0], [0, 0.4], [0, -0.4]])
      if (solidObjectAt(x + a, y + 0.9, z + b, 0, true)) return FAR;
    if (solidObjectAt(x, y + 1.35, z, 0, true)) return FAR;   // под корнем или аркой не хватает высоты
    const kx = (x / 8) | 0, kz = (z / 8) | 0;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++)
      for (const c of this.cells.get(kx + i + ',' + (kz + j)) || []) {
        if (c.off || y > (c.y1 ?? FAR) || y + 1.6 < (c.y0 ?? -FAR)) continue;
        // срубленное дерево отрастёт, поэтому обходим и пень (радиус при рубке становится отрицательным)
        const r = c.r > 0 ? c.r : 0.5;
        if ((c.x - x) ** 2 + (c.z - z) ** 2 < (r + 0.4) ** 2) return FAR;
      }
    return Math.max(y, g);
  }
  // Построили или снесли: вокруг места всё измерим заново
  forget(x, z, r = 4) {
    const c = this.cell(x, z), i0 = c % N, j0 = (c / N) | 0;
    for (let j = Math.max(0, j0 - r); j <= Math.min(N - 1, j0 + r); j++)
      this.h.fill(NaN, j * N + Math.max(0, i0 - r), j * N + Math.min(N, i0 + r + 1));
  }
  // Цена шага с клетки k на соседнюю (a, b) или Infinity
  cost(k, a, b) {
    const y = this.height(k), d = a && b ? Math.SQRT2 : 1, u = this.height(k + b * N + a) - y;
    if (!(u <= UP && u >= -UP)) return Infinity;
    // наискосок — только если оба соседних угла проходимы
    if (a && b && !(Math.abs(this.height(k + a) - y) < 1.9 && Math.abs(this.height(k + b * N) - y) < 1.9)) return Infinity;
    const s = u / d;
    if (u < -DOWN) return LAST - u * 8;
    if (u > 0) return d + (s < 0.8 ? u : s < 1.9 ? 3 + u * 2 : 6 + u * 4);
    return d + (s > -0.9 ? 0 : 3 - u * 2);
  }
  // Рядом обрыв: сорваться можно и на прогулке, поэтому такие клетки дороже
  brink(k) {
    const y = this.height(k);
    for (let n = 0; n < 4; n++) { const q = this.height(k + DIRS[n][1] * N + DIRS[n][0]); if (q < y - 6) return 4; }
    return 0;
  }
  // Путь от точки к точке: список клеток или null. reach — насколько близко к цели достаточно подойти.
  // bad — клетки, где уже застревали: Map клетка → надбавка, sore — то же по памяти всех ботов.
  *path(x0, z0, x, z, reach = 0.9, bad = null, limit = 60000, sore = null) {
    const start = this.cell(x0, z0), G = new Map([[start, 0]]), from = new Map(), done = new Set(), heap = [[0, start]];
    const gi = x - UW.CX + HALF, gj = z - UW.CZ + HALF, near = Math.max(0.75, reach);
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
    while (heap.length) {
      const k = pop()[1];
      if (done.has(k)) continue;
      done.add(k);
      if (done.size % STEP === 0) yield;
      if (done.size > limit) return null;
      const i = k % N, j = (k / N) | 0;
      if (Math.hypot(i - gi, j - gj) <= near) {
        const out = [k];
        for (let q = k; from.has(q);) { q = from.get(q); out.push(q); }
        return out.reverse();
      }
      if (i < 2 || j < 2 || i > N - 3 || j > N - 3) continue;
      // бот может стоять в «занятой» клетке (вплотную к дереву): из неё можно выйти в любую свободную
      const inside = this.height(k) === FAR;
      const wet = inside && nearLake(i - HALF + UW.CX, j - HALF + UW.CZ);   // упал в озеро — плывёт к берегу
      const base = G.get(k);
      for (const [a, b] of DIRS) {
        const q = k + b * N + a;
        const step = inside ? (this.height(q) < FAR ? 2 : k === start || wet ? 6 : Infinity) : this.cost(k, a, b);
        if (step === Infinity || done.has(q)) continue;
        const n = base + step + (bad?.get(q) || 0) + (sore?.get(q) || 0) + (inside ? 0 : this.brink(q));
        if (n < (G.get(q) ?? Infinity)) { G.set(q, n); from.set(q, k); push([n + 1.25 * Math.hypot(i + a - gi, j + b - gj), q]); }
      }
    }
    return null;
  }
}
