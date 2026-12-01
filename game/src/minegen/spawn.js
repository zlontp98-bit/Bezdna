// СПАУНЕР КАК В PEAK, НО СО СВОИМИ ПРАВИЛАМИ (30.11). Код PEAK не копируем — только идея устройства:
//   спаунер = ФОРМА (прямоугольник / линия / сфера) + КОЛОДА видов + ПРОВЕРКИ ДО + МОДИФИКАТОРЫ + ПРОВЕРКИ ПОСЛЕ + «ДЕТИ».
// Мир обновляется после каждого камня: следующий луч уже видит предыдущий (камни налипают).
// Поверх — наши проверки целого куска (bot.js): паспорт сложности, 2 пути, нет ловушек, полки-ловушки.
import { rng } from './fused.js';
import { makeRock, rockD } from './rocklib.js';

// ---- мир: гладкая основа + камни в пространственной сетке ----
export function makeWorld(baseD, opt = {}) {
  const CELL = 8, grid = new Map(), rocks = [], key = (i, j, k) => i + ',' + j + ',' + k;
  const cellOf = (v) => Math.floor(v / CELL);
  function add(k) {
    rocks.push(k); const b = k.bound;
    for (let i = cellOf(k.x - b); i <= cellOf(k.x + b); i++) for (let j = cellOf(k.y - b); j <= cellOf(k.y + b); j++) for (let m = cellOf(k.z - b); m <= cellOf(k.z + b); m++) {
      const kk = key(i, j, m); let L = grid.get(kk); if (!L) grid.set(kk, L = []); L.push(k);
    }
  }
  function near(x, y, z) { return grid.get(key(cellOf(x), cellOf(y), cellOf(z))); }
  function field(x, y, z, o) {
    let d = baseD(x, y, z, o), who = o ? o.who : -1; const L = near(x, y, z);
    if (L) for (const k of L) { const e = rockD(k, x, y, z); if (e < d) { d = e; who = k.id; } }
    if (o) o.who = who; return d;
  }
  function ray(o, d, max = 80, step = 0.2) {   // шаг по расстоянию до породы (поле ≈ расстояние), но не меньше step
    for (let t = 0; t < max;) { const x = o[0] + d[0] * t, y = o[1] + d[1] * t, z = o[2] + d[2] * t, f = field(x, y, z); if (f < 0) return { p: [x, y, z], t }; t += Math.max(step, f * (opt.march ?? 0)); }
    return null;
  }
  function normal(p, e = 0.25) {
    const [x, y, z] = p; let nx = field(x + e, y, z) - field(x - e, y, z), ny = field(x, y + e, z) - field(x, y - e, z), nz = field(x, y, z + e) - field(x, y, z - e);
    const L = Math.hypot(nx, ny, nz) || 1; return [nx / L, ny / L, nz / L];
  }
  return { field, ray, normal, add, rocks, near };
}

// ---- формы спаунеров: каждая выдаёт [начало, направление] ----
export const SHAPES = {
  // прямоугольник: точка на плоскости (центр c, оси u,v, половины su,sv), луч по dir с разбросом
  rect: (r, s) => { const a = (r() * 2 - 1) * s.su, b = (r() * 2 - 1) * s.sv;
    const o = [0, 1, 2].map((i) => s.c[i] + s.u[i] * a + s.v[i] * b);
    const d = s.dir.map((v) => v + (r() - 0.5) * (s.jit ?? 0.3)); return [o, d]; },
  // линия (как у PEAK для ствола): случайная высота на вертикальном отрезке, случайный азимут, луч НАРУЖУ
  line: (r, s) => { const h = s.y0 + r() * (s.y1 - s.y0), a = r() * Math.PI * 2;
    return [[s.x, h, s.z], [Math.cos(a), (r() - 0.5) * (s.tilt ?? 0.4), Math.sin(a)]]; },
  // сфера: из центра во все стороны (свод/купол), можно ограничить верхней полусферой
  sphere: (r, s) => { let d; do { d = [r() * 2 - 1, r() * 2 - 1, r() * 2 - 1]; } while (Math.hypot(...d) > 1 || (s.upOnly && d[1] < 0.15));
    return [s.c.slice(), d]; },
};

// ---- проверки ДО (по точке попадания) ----
export const PRE = {
  slope: (min, max) => (h) => { const a = Math.acos(Math.max(-1, Math.min(1, h.n[1]))) * 180 / Math.PI; return a >= min && a <= max; },   // угол поверхности, °
  height: (lo, hi) => (h) => h.p[1] >= lo && h.p[1] <= hi,
  keepOut: (caps) => (h, s) => caps.every(([a, b, rad]) => segDist(h.p, a, b) > rad + s * 0.6),   // коридор маршрута не заваливать
  spacing: (dist) => (h, s, kind, W) => !W.rocks.some((k) => k.kind === kind && Math.hypot(k.x - h.p[0], k.y - h.p[1], k.z - h.p[2]) < dist * (s + k.r) / 2),
};
// ---- проверки ПОСЛЕ (по готовому камню, до добавления) ----
export const POST = {
  // не висит: снизу под камнем в пределах 0.6 размера есть порода (по 5 точкам)
  supported: () => (k, W) => { let hit = 0; for (const [ox, oz] of [[0, 0], [0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]]) if (W.field(k.x + ox * k.r, k.y - k.r * 1.1, k.z + oz * k.r) < 0) hit++; return hit >= 2; },
  inBounds: (b) => (k) => k.x > b.x[0] && k.x < b.x[1] && k.y > b.y[0] && k.y < b.y[1] && k.z > b.z[0] && k.z < b.z[1],
};
function segDist(p, a, b) {
  const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], ap = [p[0] - a[0], p[1] - a[1], p[2] - a[2]];
  const t = Math.max(0, Math.min(1, (ap[0] * ab[0] + ap[1] * ab[1] + ap[2] * ab[2]) / (ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2 || 1)));
  return Math.hypot(ap[0] - ab[0] * t, ap[1] - ab[1] * t, ap[2] - ab[2] * t);
}

// ---- колода: точное число каждого вида (как RockSpawnerGD), тасуется ----
export function deck(r, cards) {
  const D = []; for (const c of cards) for (let i = 0; i < c.count; i++) D.push(c);
  for (let i = D.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [D[i], D[j]] = [D[j], D[i]]; }
  return D;
}

// ---- один прогон спаунера ----
// spec: { shape, s (параметры формы), cards (колода), pre:[], post:[], pen:[a,b] доля размера, align: 0..1, tries, children }
export function runSpawner(W, r, spec, idRef, log) {
  const D = deck(r, spec.cards); let placed = 0, rejected = { miss: 0, pre: 0, post: 0 };
  for (const card of D) {
    let ok = false;
    for (let t = 0; t < (spec.tries ?? 12) && !ok; t++) {
      const [o, d0] = SHAPES[spec.shape](r, spec.s), L = Math.hypot(...d0), d = d0.map((v) => v / L);
      const hit = W.ray(o, d); if (!hit) { rejected.miss++; continue; }
      const h = { p: hit.p, n: W.normal(hit.p), d };
      const s = card.r[0] + r() * (card.r[1] - card.r[0]);
      if (!(spec.pre || []).every((f) => f(h, s, card.kind, W))) { rejected.pre++; continue; }
      // модификаторы: вдавить вдоль луча (врастание), наклон по нормали поверхности (align)
      const pen = s * ((spec.pen ?? [0.25, 0.55])[0] + r() * ((spec.pen ?? [0.25, 0.55])[1] - (spec.pen ?? [0.25, 0.55])[0]));
      const c = [0, 1, 2].map((i) => h.p[i] + d[i] * pen);
      const k = makeRock(card.kind, idRef.id++, c[0], c[1], c[2], s, { tilt: card.tilt, cap: card.cap ? card.cap[0] + r() * (card.cap[1] - card.cap[0]) : undefined });
      if (!(spec.post || []).every((f) => f(k, W))) { rejected.post++; continue; }
      W.add(k); placed++; ok = true;
      // «дети»: осыпь у подножия крупного камня — мелкие обломки бросаем сверху вокруг
      if (spec.children && s >= (spec.children.minR ?? 3)) for (let i = 0; i < spec.children.rubble; i++) {
        const a = r() * Math.PI * 2, q = s * (1.0 + r() * 0.6);
        const hh = W.ray([c[0] + Math.cos(a) * q, c[1] + s * 1.5, c[2] + Math.sin(a) * q], [0, -1, 0], s * 4); if (!hh) continue;
        const rs = 0.4 + r() * 0.7; if (!(spec.childPre || []).every((f) => f({ p: hh.p, n: [0, 1, 0] }, rs, 'chunk', W))) continue; W.add(makeRock('chunk', idRef.id++, hh.p[0], hh.p[1] + rs * 0.15, hh.p[2], rs));
      }
    }
  }
  if (log) log.push({ shape: spec.shape, name: spec.name, want: D.length, placed, rejected });
  return placed;
}
