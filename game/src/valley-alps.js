// СКАЛЫ ДОЛИНЫ ЛУЧА «как Альпы в PEAK» (26.12). Только форма: где поднимается склон и какие глыбы на нём лежат.
//
// Порядок как в PEAK: сначала план и дороги, потом глыбы.
//  1) alpBase — подложка: холмистый склон без провалов. Входит в карту пола долины.
//  2) ROADS — дороги: тропа и лестницы из плит с разными препятствиями.
//  3) buildAlps — камни: большие мосты, столбы, утёсы из пластов до самого свода, валуны в щелях, арки над дорогами.
// Валун — выпуклый многогранник, повёрнутый как упал. Утёс — стопка пластов: стенка, полка с мхом, снова стенка.
//
// Координаты местные: центр у луча, y = 0 — луг. Склон-спуск идёт от балкона пещеры (−x) к лугу.
import { n3, rng } from './minegen/fused.js';
import { fbm } from './noise.js';
import { RIDGES, VALLEY, BARRELS, CAMPS, ELDERS, ridgePoint } from './valley-plan.js';
import { X as LX, Z as LZ } from './lift-plan.js';

const { sin, cos, min, max, abs, hypot, PI, exp, floor, atan2 } = Math, TAU = 2 * PI;
const sm = (a, b, x) => { const t = min(1, max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const angD = (a, b) => { let d = (a - b) % TAU; if (d > PI) d -= TAU; if (d < -PI) d += TAU; return d; };
const nz01 = (x, z, o = 2) => fbm(x, z, o) * 0.5 + 0.5;

// ---- план ----
// Свободные круги: башня «Подъёмника», старшие и дальние великаны (grove.js groveLayout).
export const FREE = [[LX - VALLEY.x, LZ - VALLEY.z, 32]];
for (const [a, r] of [[4.5, 366], [18.4, 348], [26.5, 369]])
  for (const th of [(a * PI) / 16, (a * PI) / 16 + 81 / r]) FREE.push([cos(th) * r, sin(th) * r, 19]);
for (const [th, r] of ELDERS) FREE.push([cos(th) * r, sin(th) * r, 19]);
export const freeAt = (x, z, pad = 0) => { let d = 1e9; for (const [u, v, r] of FREE) d = min(d, hypot(x - u, z - v) - r - pad); return d; };

// Три массива с разным характером: монолиты, иглы, груда.
export const MASSIFS = [
  { th: RIDGES[0], w: 0.62, kind: 'slab', scale: 1, peaks: [[0, 398, 182, 74], [-0.34, 372, 128, 50], [0.36, 380, 150, 48], [0.2, 300, 70, 38], [-0.2, 292, 56, 34]] },
  { th: RIDGES[1], w: 0.5, kind: 'spire', scale: 0.9, peaks: [[0.03, 398, 176, 60], [-0.3, 372, 138, 40], [0.2, 345, 104, 32], [-0.16, 300, 78, 30]] },
  { th: RIDGES[2], w: 0.55, kind: 'pile', scale: 0.82, peaks: [[0, 396, 160, 70], [0.3, 378, 112, 44], [-0.27, 372, 134, 46], [-0.12, 302, 60, 36]] },
];
// Склон-спуск: от балкона (u ≈ 390, 178 м) к лугу. Полки-привалы на трети и двух третях высоты.
export const RAMP = { u0: 168, u1: 392, y0: 12, y1: 176 };
export function rampY(u, v) {
  const t = min(1, max(0, (u - RAMP.u0) / (RAMP.u1 - RAMP.u0)));
  return RAMP.y0 + (RAMP.y1 - RAMP.y0) * min(1, max(0, t - 0.036 * sin(TAU * 3 * t + v * 0.018)));
}
// 1 — внутри склона, 0 — снаружи. Сверху узко (слева карниз), книзу веером.
export function rampIn(x, z) {
  const u = -x, t = (u - RAMP.u0) / (RAMP.u1 - RAMP.u0);
  if (t < -0.15) return 0;
  const n = 14 * (nz01(u * 0.02, z * 0.02 + 40) - 0.5), lo = -84 + 68 * min(1, max(0, t)), hi = 118 - 22 * min(1, max(0, t));
  return sm(-0.15, 0.04, t) * sm(lo - 30, lo, z + n) * (1 - sm(hi, hi + 30, z + n));
}

// ---- дороги склона: сначала они, потом глыбы вокруг ----
// [u, v, y]: u — от луча к балкону, v — поперёк. Все сходятся на двух привалах (120 и 66 м).
// trail — снежная тропа между глыбами, по ней можно просто идти. slabs — плиты с уступами: лезешь или спрыгиваешь.
export const ROADS = [
  { kind: 'trail', half: 3.6, pts: [[392, 4, 177], [380, 12, 172], [362, 40, 162], [338, 74, 148], [313, 62, 132], [297, 18, 120], [276, -20, 108], [252, -36, 95], [232, -8, 80], [214, 30, 66], [197, 62, 49], [178, 44, 32], [160, 18, 17], [142, 4, 7]] },
  { kind: 'slabs', half: 5.5, pts: [[384, -1, 174], [350, 4, 152], [322, -4, 134], [299, 10, 120]] },
  { kind: 'slabs', half: 5.5, pts: [[334, 80, 147], [304, 98, 116], [262, 106, 88], [226, 98, 60], [176, 92, 25], [156, 84, 9]] },
  { kind: 'slabs', half: 5.5, pts: [[254, -42, 96], [226, -62, 74], [196, -58, 44], [166, -50, 19], [146, -46, 8]] },
];
for (const road of ROADS) road.pts = road.pts.map(([u, v, y]) => [-u, y, v]);
// На каждую гору — две лестницы по сторонам гребня. Они сходятся на полках с добычей (valley-plan.js).
const LANES = [[205, 0, 14.5], [220, 0, 19], [248, 0, 32], [274, 1, 44], [280, 14, 48], [296, 25, 57], [320, 25, 71], [339, 18, 84], [362, 4, 99], [380, 0, 113], [397, 0, 127], [416, 0, 139]];
for (const M of MASSIFS) for (const lane of [1, -1]) {
  const c = cos(M.th), s = sin(M.th);
  ROADS.push({ kind: 'slabs', hill: true, half: 5.5, pts: LANES.map(([r, wide, y]) => { const w = r === 362 && (lane > 0 || M.th === RIDGES[2]) ? 9 : wide; return [r * c - w * lane * s, y > 32 ? 27 + (y - 27) * M.scale : y, r * s + w * lane * c]; }) });
}
const RGRID = new Map(), RC = 24;
for (const road of ROADS) {
  const P = road.pts, out = [], N = 16;
  for (let i = 0; i < P.length - 1; i++) for (let k = 0; k < N; k++) {
    const t = k / N, a = P[max(0, i - 1)], b = P[i], c = P[i + 1], d = P[min(P.length - 1, i + 2)];
    out.push(b.map((_, j) => j === 1 ? b[1] + (c[1] - b[1]) * t : 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3)));
  }
  out.push(P.at(-1)); road.line = out;
  for (const q of road.line) { const k = floor(q[0] / RC) * 4096 + floor(q[2] / RC); (RGRID.get(k) || RGRID.set(k, []).get(k)).push({ q, road }); }
}
// Точки дорог в пределах reach от места
export function roadsNear(x, z, fn, reach = 12) {
  const n = Math.ceil((reach + 6) / RC);
  for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++)
    for (const { q, road } of RGRID.get((floor(x / RC) + i) * 4096 + floor(z / RC) + j) || []) fn(q, road);
}

// Целевая высота скал. ring — высота террас под точкой, rw — радиус стены.
export function alpTarget(x, z, ring, rw) {
  const r = hypot(x, z), th = atan2(z, x);
  if (r < 134) return ring;
  let t = ring;
  for (const M of MASSIFS) {
    if (abs(angD(th, M.th)) > M.w + 0.45) continue;
    let h = 0;
    for (const [da, rr, hh, w] of M.peaks) { const q = hypot(x - cos(M.th + da) * rr, z - sin(M.th + da) * rr) / (w * 1.2); h = max(h, hh * exp(-q * q)); }
    t = max(t, h);
  }
  // Стена между массивами: контрфорсы разной высоты, чтобы край не читался занавесом.
  const c = cos(th), s = sin(th), but = 82 + 104 * sm(0.3, 0.7, nz01(c * 5.1 + 9, s * 5.1 + 2, 2));
  const reach = 48 + 84 * nz01(c * 7 + 1, s * 7 + 20, 2);
  t = max(t, ring + (but - ring) * sm(rw - reach, rw - 14, r));
  const inRamp = rampIn(x, z);
  if (inRamp > 0) t = max(t * (1 - inRamp), ring + (rampY(-x, z) - ring) * inRamp);
  return ring + (t - ring) * sm(0, 26, freeAt(x, z));
}
// Подложка под глыбами. cornice(th) — высота карниза на этом угле или null.
export function alpBase(x, z, ring, rw, cornice) {
  const r = hypot(x, z), th = atan2(z, x);
  let t = alpTarget(x, z, ring, rw);
  const ramp = rampIn(x, z);
  if (t <= ring + 0.5 && !ramp) return ring;
  let b = max(ring, t * (1 - 0.26 * (1 - ramp)) - 5 - 5 * nz01(x * 0.03, z * 0.03 + 8));
  if (cornice !== null) b = min(b, max(ring, cornice - 16 + 60 * (1 - sm(rw - 60, rw - 30, r))));
  // бугры: земля между камнями не должна быть ровной горкой
  b += 7 * (nz01(x * 0.045 + 3, z * 0.045 + 60) - 0.55) * sm(ring + 4, ring + 16, b);
  b = max(ring, b);
  // тропа врезана в подложку, под плитами подложка опущена
  let near = 1e9, ty = 0, w = 0, sum = 0, slab = 1e9, sy = 0;
  roadsNear(x, z, (q, road) => {
    const y = q[1], d = hypot(q[0] - x, q[2] - z) - road.half;
    if (road.kind === 'trail') { near = min(near, d); const k = 1 / (0.5 + max(0, d + road.half)) ** 4; w += k; sum += y * k; }
    else if (d < slab) { slab = d; sy = y; }
  });
  if (slab < 9) b = min(b, max(ring, sy - 5 + 8 * sm(0, 9, slab)));
  if (near < 15) { ty = sum / w; b = b + (ty - b) * (1 - sm(0, 9 + 6 * nz01(x * 0.05, z * 0.05 + 70), near)); }
  return b;
}

// ---- глыба: выпуклый многогранник ----
function clip(poly, n, d) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const da = a[0] * n[0] + a[1] * n[1] + a[2] * n[2] - d, db = b[0] * n[0] + b[1] * n[1] + b[2] * n[2] - d;
    if (da <= 0) out.push(a);
    if (da * db < 0) { const t = da / (da - db); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]); }
  }
  return out;
}
// ex, ey, ez — полуразмеры; tilt — насколько камень завалился набок; ry — поворот;
// up — нормаль ровной макушки (плиты дорог), cap — на какой доле высоты она срезана.
export function rockFaces(Rn, { ex, ey, ez, tilt = 0.4, ry = 0, up = null, cap = 0.78, n = 13, wall = false, root = false }) {
  const pl = [], sup = (v) => hypot(ex * v[0], ey * v[1], ez * v[2]);
  const add = (x, y, z, k) => { const L = hypot(x, y, z), v = [x / L, y / L, z / L]; pl.push([v, sup(v) * k]); };
  // Крупные грани во все стороны, поэтому у камня есть и нависающие бока, и скошенный верх.
  const m = n + floor(Rn() * 4), spin = Rn() * TAU;
  for (let i = 0; i < m; i++) {
    const y = 1 - (2 * (i + 0.5)) / m, a = spin + i * 2.39996 + (Rn() - 0.5) * 0.9, q = Math.sqrt(1 - y * y);
    add(q * cos(a) + (Rn() - 0.5) * 0.3, y * 0.9 + (Rn() - 0.5) * 0.3, q * sin(a) + (Rn() - 0.5) * 0.3, 0.76 + Rn() * 0.2);
  }
  // сколы: узкие грани между крупными
  for (let i = 0; i < 5; i++) {
    const a = pl[floor(Rn() * m)][0], b = pl[floor(Rn() * m)][0], v = a.map((t, k) => t + b[k]);
    if (hypot(...v) > 0.9) add(...v, 0.86 + Rn() * 0.05);
  }
  // wall — бока без навеса: такая глыба служит стенкой, по которой лезут прямо вверх
  if (wall) { for (const f of pl.splice(0)) add(f[0][0], max(0.1, f[0][1]), f[0][2], f[1] / sup(f[0])); add(0, -1, 0, 1); }
  const ta = Rn() * TAU, tz = (Rn() - 0.5) * 2 * tilt, ct = cos(tz), st = sin(tz), ca = cos(ta), sa = sin(ta), c = cos(ry), s = sin(ry);
  // завал вокруг горизонтальной оси ta, затем поворот на ry
  const turn = ([x, y, z]) => {
    const p = x * ca + z * sa, q = -x * sa + z * ca, p1 = p * ct - y * st, y1 = p * st + y * ct;
    return yaw([p1 * ca - q * sa, y1, p1 * sa + q * ca]);
  }, yaw = ([x, y, z]) => [x * c - z * s, y, x * s + z * c];
  for (const f of pl) f[0] = up ? yaw(f[0]) : turn(f[0]);
  if (up) { const L = hypot(...up); pl.push([yaw(up.map((v) => v / L)), (ey * cap) / L]); }
  // root — камень врос в склон: книзу не сходится клином, навес остаётся лёгким
  if (root) {
    for (const f of pl) if (f[0][1] < 0) { const [a, b, c] = f[0], L = hypot(a, b * 0.4, c); if (L > 0.45) f[0] = [a / L, b * 0.4 / L, c / L]; }
    pl.push([[0, -1, 0], ey]);
  }
  return facesOf(pl, 4 * max(ex, ey, ez));
}
// Пласт: многоугольная плита с почти отвесными боками. Из пластов сложены столбы и утёсы (cliff в buildAlps).
// ex, ez — полуширины, h — полувысота; бока чуть завалены внутрь или наружу, часть верхней кромки скошена.
function plate(Rn, { ex, ez, h, ry = 0, tip = 0.1, bulge = 0.12 }) {
  const pl = [], n = 6 + floor(Rn() * 3), spin = Rn() * TAU, c = cos(ry), s = sin(ry);
  const add = (x, y, z, d) => { const L = hypot(x, y, z); pl.push([[(x * c - z * s) / L, y / L, (x * s + z * c) / L], d / L]); };
  for (let i = 0; i < n; i++) {
    const a = spin + (i + (Rn() - 0.5) * 0.55) * TAU / n, x = cos(a), z = sin(a), d = hypot(ex * x, ez * z) * (0.84 + 0.16 * Rn());
    add(x, 0.04 + (Rn() - 0.5) * 2 * bulge, z, d);
    if (Rn() < 0.4) add(x, 0.75 + Rn() * 0.5, z, d * 0.86 + h * (0.55 + Rn() * 0.3));   // скошенное плечо
  }
  add((Rn() - 0.5) * 2 * tip, 1, (Rn() - 0.5) * 2 * tip, h); add(0, -1, 0, h);
  return facesOf(pl, 4 * max(ex, h, ez));
}
// Плоскости [нормаль, расстояние от середины] → грани
function facesOf(pl, big) {
  const faces = [];
  for (let i = 0; i < pl.length; i++) {
    const [v, d] = pl[i], u = abs(v[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    let a = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; const L = hypot(...a); a = a.map((t) => t / L);
    const b = [v[1] * a[2] - v[2] * a[1], v[2] * a[0] - v[0] * a[2], v[0] * a[1] - v[1] * a[0]];
    let poly = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([p, q]) => [0, 1, 2].map((k) => v[k] * d + big * (p * a[k] + q * b[k])));
    for (let j = 0; j < pl.length && poly.length > 2; j++) if (j !== i) poly = clip(poly, pl[j][0], pl[j][1]);
    if (poly.length > 2) faces.push(poly);
  }
  faces.planes = pl;
  return faces;
}
// Скруглить камень: рёбра и углы обкатаны на ширину w, середины граней остаются на месте, поэтому верх плиты
// по-прежнему ровный. Каждая грань делится на кольца от края к середине; крайние точки у соседних граней общие.
function soften(faces, w, rings) {
  const pl = faces.planes, out = [];
  const over = (p, t) => {   // плавный максимум расстояний до граней: 0 — на скруглённой поверхности
    let m = -1e9;
    for (const [v, d] of pl) {
      const q = (v[0] * p[0] + v[1] * p[1] + v[2] * p[2]) * t - d, h = max(0, w - abs(m - q)) / w;
      m = max(m, q) + h * h * w * 0.25;
    }
    return m;
  };
  const pull = (p) => {
    let a = 0.4, b = 1;
    if (over(p, 1) < 0.02) return p;
    for (let i = 0; i < 11; i++) { const t = (a + b) / 2; over(p, t) > 0 ? b = t : a = t; }
    return p.map((c) => c * a);
  };
  for (const f of faces) {
    const n = f.length, c = [0, 1, 2].map((k) => f.reduce((s, p) => s + p[k], 0) / n);
    let r = 1e9;   // от середины грани до ближайшего края
    for (let i = 0; i < n; i++) {
      const a = f[i], b = f[(i + 1) % n], e = b.map((v, k) => v - a[k]), g = c.map((v, k) => v - a[k]), L = hypot(...e);
      if (L > 1e-6) r = min(r, hypot(e[1] * g[2] - e[2] * g[1], e[2] * g[0] - e[0] * g[2], e[0] * g[1] - e[1] * g[0]) / L);
    }
    const s = w * 0.9 / max(r, 1e-6), steps = s > 0.7 ? [0] : rings > 1 ? [0, s * 0.4, s] : [0, s];
    const ring = steps.map((q) => f.map((p) => pull(p.map((v, k) => v + (c[k] - v) * q))));
    for (let q = 1; q < ring.length; q++) for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      out.push([ring[q - 1][i], ring[q - 1][j], ring[q][j]], [ring[q - 1][i], ring[q][j], ring[q][i]]);
    }
    const last = ring.at(-1);
    if (steps.length > 1) out.push(last);
    else { const m = pull(c); for (let i = 0; i < n; i++) out.push([last[i], last[(i + 1) % n], m]); }
  }
  return out;
}
// Грани → треугольники в месте установки. foot(x, z) — высота подложки: низ опорной плиты уходит в неё
// (null — камень остаётся как есть, под его боком можно пройти).
export function rockMesh(faces, x, y, z, foot, cell, rough, round = 0) {
  const out = [], pull = ([a, b, c]) => {
    const p = [a + x, b + y, c + z];
    if (foot && b < 0) p[1] = min(p[1], foot(p[0], p[2]) - 3);
    return p;
  };
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
  const long = (a, b) => hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) > cell;
  const bend = (p) => {
    if (!rough) return p;
    const k = 0.09, n = (o) => (n3(p[0] * k + o, p[1] * k, p[2] * k + o, 5) - 0.5) * 2 * rough;
    return [p[0] + n(3), p[1] + n(17) * 0.35, p[2] + n(31)];
  };
  // Ребро делится только по своей длине, поэтому соседние грани делят его одинаково и щелей нет.
  const split = (a, b, c) => {
    const ab = long(a, b), bc = long(b, c), ca = long(c, a), n = ab + bc + ca;
    if (!n) return void out.push(...bend(a), ...bend(b), ...bend(c));
    if (n === 1 && !ab || n === 2 && ca) return split(b, c, a);
    const p = mid(a, b);
    if (n === 1) { split(a, p, c); split(p, b, c); return; }
    const q = mid(b, c);
    if (n === 2) { split(p, b, q); split(a, p, q); split(a, q, c); return; }
    const r = mid(c, a);
    split(a, p, r); split(p, b, q); split(r, q, c); split(p, q, r);
  };
  for (const f of round ? soften(faces, round, round > 6 ? 2 : 1) : faces) {
    const P = f.map(pull);
    for (let i = 1; i < P.length - 1; i++) split(P[0], P[i], P[i + 1]);
  }
  return out;
}

// ---- бросок ----
// env: ground(x,z) — подложка, ring(x,z), wall(th), cornice — точки карниза [x,y,z],
//      put(faces,x,y,z,size,{foot,loose}) — принять глыбу; false, если она висит или мешает дороге.
export function buildAlps(first, env) {
  // У каждого шага свои случайные числа: правка одного не перетасовывает камни остальных
  const seed = floor(first() * 2 ** 31);
  let Rn = rng(seed);
  const stage = (n) => { Rn = rng(seed + n * 7919); };
  const { trunks, exits, face, ground, ring, wall, put, cornice, R, stand, keep, clear } = env, list = [];
  const target = (x, z) => alpTarget(x, z, ring(x, z), wall(atan2(z, x)));
  const trunkAt = (x, z) => trunks.reduce((d, [u, v]) => min(d, hypot(u - x, v - z)), 1e9);   // до ствола великана
  const rnd = (a, b) => a + Rn() * (b - a), vary = (a) => (Rn() - 0.5) * 2 * a;
  const kindAt = (x, z) => {
    if (rampIn(x, z) > 0.4) return 'ramp';
    const th = atan2(z, x);
    for (const M of MASSIFS) if (abs(angD(th, M.th)) < M.w) return M.kind;
    return 'wall';
  };
  const SHAPE = {
    //      ширина        глубина       высота        завал
    slab:  [[0.5, 0.62], [0.4, 0.54], [0.3, 0.42], 0.34],
    pile:  [[0.46, 0.58], [0.42, 0.52], [0.38, 0.5], 0.7],
    spire: [[0.3, 0.42], [0.28, 0.38], [0.66, 0.95], 0.3],
    wall:  [[0.44, 0.56], [0.36, 0.46], [0.46, 0.72], 0.45],
    ramp:  [[0.48, 0.6], [0.42, 0.52], [0.32, 0.46], 0.5],
  };
  // Поставить глыбу верхом на высоту top. Дороги, балкон, карниз и свободные круги не трогаем.
  function drop(x, z, L, kind, topAt) {
    // скругление чуть убавляет камень, поэтому берём с запасом 6%
    const S = SHAPE[kind], ex = L * 1.06 * rnd(...S[0]), ez = L * 1.06 * rnd(...S[1]);
    let ey = max(1.6, L * rnd(...S[2]));
    const ext = max(ex, ez, ey * 0.7), r = hypot(x, z), th = atan2(z, x);
    if (r > wall(th) - 2 || r - ext < 156 || freeAt(x, z, ext) < 0) return null;
    if (x < -wall(PI) + 48 + ext && z > -30 - ext && z < 16 + ext) return null;
    const base = ground(x, z), top = max(base + ey * 0.35, topAt(ey));
    // Камень всегда сидит в склоне: не достаёт — берём выше.
    if (top - 1.55 * ey > base - 1.5) ey = (top - base + 1.5) / 1.55;
    const y = top - ey * 0.84;
    for (const [u, h, v] of cornice) if (hypot(u - x, v - z) < ext + 7 && top > h - 4) return null;
    let ok = false, faces;
    for (let k = 0; k < 5 && !ok; k++) {
      faces = rockFaces(Rn, { ex, ey, ez, tilt: S[3], ry: Rn() * TAU, n: L > 12 ? 13 : 10, root: true });
      ok = put(faces, x, y, z, L, { loose: true, held: 0.45 });
    }
    if (!ok) return null;
    const rock = { x, y, z, L, top, base, kind }; list.push(rock);
    return rock;
  }

  // Лестницы из плит. Препятствия чередуются: порог, высокая стенка, прыжок через щель, наклонная плита.
  // Два одинаковых подряд не ставим.
  const arches = [];
  for (const { kind, line, hill } of ROADS) {
    if (kind !== 'slabs') continue;
    const len = [0]; for (let i = 1; i < line.length; i++) len.push(len[i - 1] + hypot(line[i][0] - line[i - 1][0], line[i][2] - line[i - 1][2]));
    const at = (s) => { let i = 1; while (i < line.length - 1 && len[i] < s) i++; const t = min(1, max(0, (s - len[i - 1]) / (len[i] - len[i - 1]))); return line[i - 1].map((v, k) => v + (line[i][k] - v) * t); };
    const total = len.at(-1); let last = -1;
    for (let s = 2; s < total - 2;) {
      let form; do form = floor(Rn() * 4); while (form === last); last = form;
      const p0 = at(s), p1 = at(s + 10), steep = abs(p0[1] - p1[1]) / 10;
      // уступ не выше 5 м: спрыгнуть можно без урона
      const L = min(total - s, [rnd(7, 9), rnd(11, 15), rnd(7, 10), rnd(13, 17)][form], 5 / max(0.1, steep * 0.75)), jump = form === 2 && s > 12 && s + L < total - 14 ? 2.3 : 0;
      const a = at(s), b = at(s + L), m = at(s + L / 2), dx = b[0] - a[0], dz = b[2] - a[2], l = hypot(dx, dz) || 1, fall = (a[1] - b[1]) / l;
      const lean = hill ? 0.17 : form === 3 ? 0.42 : 0.3, walk = max(-lean, min(lean, fall * rnd(0.35, 0.65)));
      const ry = atan2(dz, dx) + vary(0.25), off = hill ? vary(1.2) : vary(3), ey = 11;
      put(rockFaces(Rn, { ex: (L - jump) * 0.68 + 1.2, ey, ez: hill ? rnd(7, 9.5) : form === 1 ? rnd(10, 16) : rnd(6, 9), up: [walk, 1, vary(0.05)], cap: 0.62, ry, n: 11 }),
        m[0] - (dz / l) * off, m[1] - 0.62 * ey, m[2] + (dx / l) * off, L, { foot: true });
      if (s > 25 && s + L < total - 40 && Rn() < 0.3) arches.push([m, dx / l, dz / l, 5.5]);
      s += L;
    }
  }
  // Под каждой бочкой и лагерем на горах — ровная плита, и место над ней свободно.
  // Ещё одна — где сходятся обе дороги перед вершиной: там отдыхают.
  for (const [x, z] of [...BARRELS, ...CAMPS, ...RIDGES.map((_, i) => ridgePoint(i, 380, 0))]) {
    if (hypot(x, z) < 156) continue;
    let y = stand(x, z);
    for (let a = 0; a < 8; a++) y = max(y, stand(x + cos(a * PI / 4) * 1.4, z + sin(a * PI / 4) * 1.4));
    y += 0.15;
    put(rockFaces(Rn, { ex: 3.4, ey: 5, ez: 3.4, up: [0, 1, 0], cap: 0.62, ry: Rn() * TAU, n: 9 }), x, y - 3.1, z, 6, { foot: true });
    keep(x, y, z, 3.6, true);
  }
  { const { line, half } = ROADS[0];
    // Поперёк тропы местами лежит камень по пояс, а кое-где над ней арка.
    for (let i = 14; i < line.length - 14; i += 13 + floor(Rn() * 8)) {
      const [x, y, z] = line[i], q = line[i + 1], ey = 5;
      put(rockFaces(Rn, { ex: rnd(2.6, 4), ey, ez: 8, up: [vary(0.06), 1, vary(0.06)], cap: 0.62, ry: atan2(q[2] - z, q[0] - x), n: 9 }), x, y + rnd(0.5, 0.95) - 0.62 * ey, z, 6, { foot: true });
    }
    for (const i of [22, 38, 56, 74, 96, 118, 140, 163]) { const p = line[i], q = line[i + 2], l = hypot(q[0] - p[0], q[2] - p[2]); arches.push([p, (q[0] - p[0]) / l, (q[2] - p[2]) / l, half + 1]); }
    // Бока тропы: снизу её подпирают глыбы чуть ниже кромки, сверху нависают стенки.
    for (let i = 3; i < line.length - 12; i += 3) for (const side of [-1, 1]) {
      const [x, y, z] = line[i], q = line[i + 1], l = hypot(q[0] - x, q[2] - z) || 1, L = 8 + 18 * Rn() ** 1.5;
      const o = side * (half + L * 0.5), u = x - ((q[2] - z) / l) * o, v = z + ((q[0] - x) / l) * o, T = target(u, v);
      drop(u, v, L, 'ramp', () => T > y ? max(T, y + rnd(2, 8)) : y - rnd(1.6, 5));
    } }
  // Арка: два камня по бокам и упавшая на них плита. Под ней проходишь, по ней переходишь на другую сторону.
  for (const [[x, y0, z], ux, uz, half] of arches) {
    let y = y0;   // дорога идёт в гору: просвет считаем от её верхней точки под плитой
    roadsNear(x, z, (q) => { if (hypot(q[0] - x, q[2] - z) < 8) y = max(y, q[1]); });
    const h = rnd(6.8, 8.6), px = -uz, pz = ux, ry = atan2(pz, px) + vary(0.2);
    let legs = 0;
    for (const side of [-1, 1]) {
      const o = side * (half + 5.5), u = x + px * o, v = z + pz * o, b = min(ground(u, v), y) - 3, ey = (y + h + 5 - b) / 1.6;
      legs += put(rockFaces(Rn, { ex: rnd(3.8, 4.8), ey, ez: rnd(4, 6), up: [vary(0.05), 1, vary(0.05)], cap: 0.85, ry, n: 11 }), u, b + ey * 0.75, v, 9, { loose: true });
    }
    if (legs === 2 && put(rockFaces(Rn, { ex: half + 9.5, ey: 2.5, ez: rnd(4, 6), tilt: 0.07, ry, n: 14 }), x, y + h + 3.4, z, 14, { loose: true, held: 0.02 }))
      list.push({ x, z, L: 14, top: y + h + 3, kind: 'arch' });
  }

  // УТЁС — стопка пластов разной толщины. Каждый следующий сдвинут вверх по склону или нависает, поэтому сбоку
  // это не один валун, а лестница: отвесная стенка, полка с мхом, снова стенка. Толщина соседних пластов разная:
  // порог в рост, стенка на один рывок, стена, перед которой надо отдохнуть.
  const TALL = [[3.6, 5.5], [7, 11], [10.5, 13.5]];
  function cliff(x, z, W, top, { hat = 0, lean = 1, thin = 1 } = {}) {
    const r = hypot(x, z), th = atan2(z, x), b0 = ground(x, z);
    if (r > wall(th) + 4 || r - W < 158 || freeAt(x, z, W) < 0) return null;
    if (x < -wall(PI) + 48 + W && z > -30 - W && z < 16 + W) return null;
    const e = 9, gx = ground(x + e, z) - ground(x - e, z), gz = ground(x, z + e) - ground(x, z - e), g = hypot(gx, gz) || 1;
    const ux = gx / g, uz = gz / g, ry = atan2(uz, ux) + PI / 2 + vary(0.5);   // длинной стороной поперёк склона
    let low = b0; for (let i = 0; i < 6; i++) low = min(low, ground(x + cos(i) * W * 0.7, z + sin(i) * W * 0.7));
    let y = low - 3, w = W, cx = x, cz = z, last = -1, laid = 0, long = rnd(1, 1.35);
    while (y < top - 2.5) {
      let k; do k = floor(Rn() * 3); while (k === last); last = k;
      let h = laid ? rnd(...TALL[k]) * thin : max(rnd(...TALL[2]), b0 - low + 5);
      if (top - y - h < 3.5) h = top - y;
      const head = hat && y + h >= top - 0.1, q = head ? w * hat : w;
      for (const [u, c, v] of cornice) if (hypot(u - cx, v - cz) < q * 1.2 + 6 && y + h > c - 4) return laid;
      const F = plate(Rn, { ex: q * long, ez: q / long, h: h / 2 + 0.9, ry: ry + vary(0.35), tip: laid ? 0.09 : 0.05, bulge: head ? 0.2 : 0.11 });
      if (!put(F, cx, y + h / 2 - 0.9, cz, q * 1.7, { loose: true, held: laid ? 0.3 : 0.45, round: min(3.4, h * 0.26, q * 0.2) })) {
        // мешает дорога или ветка: пласт поменьше, отступив вверх по склону
        if (w < 5.5) break;
        w *= 0.72; cx += ux * w * 0.45; cz += uz * w * 0.45; continue;
      }
      laid++; y += h;
      if (y < top - 2.5) { const o = w * rnd(-0.12, 0.3) * lean; cx += ux * o + vary(w * 0.1); cz += uz * o + vary(w * 0.1); w *= rnd(0.84, 1.02); }
    }
    if (laid) list.push({ x: cx, z: cz, y, L: w * 2, top: y, kind: 'cliff', low });
    return laid;
  }
  const near = (cells, C, x, z, s) => {
    for (let p = -1; p <= 1; p++) for (let q = -1; q <= 1; q++)
      for (const o of cells.get(floor(x / C + p) * 4096 + floor(z / C + q)) || []) if (hypot(o[0] - x, o[1] - z) < s(o[2])) return true;
    return false;
  };
  const mark = (cells, C, x, z, L) => { const k = floor(x / C) * 4096 + floor(z / C); (cells.get(k) || cells.set(k, []).get(k)).push([x, z, L]); };
  stage(1);
  // Площадка от вершины дороги до хода в стене: над ней и вокруг неё место свободно.
  for (const [th, rw, y] of exits) for (let r = 416; r < rw - 6; r += 6) {
    const x = cos(th) * r, z = sin(th) * r, q = y - 6 * (1 - sm(414, rw - 12, r));
    put(rockFaces(Rn, { ex: 5.5, ey: 11, ez: 6.5, up: [0, 1, 0], cap: 0.62, ry: th, n: 10 }), x, q - 0.62 * 11, z, 8, { foot: true });
    keep(x, q, z, 5); keep(x, q + 4, z, 5);
  }
  stage(2);
  // БОЛЬШИЕ МОСТЫ: каменный хребет от стены зала дугой спускается на террасы. По нему поднимаются пешком и руками,
  // под ним открытый воздух. Место ищем до утёсов, а потом держим просвет.
  const spans = [];
  for (let i = 0; i < 6000 && spans.length < 3; i++) {
    const a = Rn() * TAU, b = a + (Rn() < 0.5 ? -1 : 1) * rnd(0.22, 0.5), rw = wall(a), r1 = rnd(215, 290);
    if (spans.some((o) => abs(angD(o, a)) < 1.3) || abs(angD(a, PI)) < 0.55 || cornice.some(([u, , v]) => abs(angD(atan2(v, u), a)) < 0.08)) continue;
    const A = [cos(a) * (rw - 6), rnd(118, 160), sin(a) * (rw - 6)], x1 = cos(b) * r1, z1 = sin(b) * r1, B = [x1, ground(x1, z1), z1];
    const bow = vary(22), dx = A[0] - B[0], dz = A[2] - B[2], l = hypot(dx, dz), P = [];
    if (l < 120 || l > 215 || B[1] > 62) continue;
    const at = (t) => [B[0] + dx * t - dz / l * bow * sin(PI * t), B[1] + (A[1] - B[1]) * (0.3 * sin(min(1, t * 5) * PI / 2) + 0.7 * max(0, t) ** 0.86), B[2] + dz * t + dx / l * bow * sin(PI * t)];
    let ok = true;
    for (let t = 0; ok && t <= 1; t += 0.025) {
      const p = at(t); P.push(p);
      ok = freeAt(p[0], p[2], 9) > 0 && trunkAt(p[0], p[2]) > 30 && clear(p[0], p[1] - 9, p[2], 7) && (t < 0.12 || t > 0.86 || p[1] - stand(p[0], p[2]) > 17);
    }
    if (!ok) continue;
    spans.push(a);
    // опора внизу и пятка у стены, между ними звенья разной толщины
    for (let t = -0.02, j = 0; t < 1.02; j++) {
      const L = j % 3 === 1 ? rnd(10, 13) : rnd(14, 20), k = L / l, p = at(t), q = at(min(1.05, t + k)), m = p.map((v, i) => (v + q[i]) / 2), run = hypot(q[0] - p[0], q[2] - p[2]);
      const ey = rnd(8, 10.5), slope = max(-0.5, min(0.62, (p[1] - q[1]) / run)), F = rockFaces(Rn, { ex: L * 0.98, ey, ez: rnd(7, 9.5) * (j % 3 === 1 ? 0.8 : 1), up: [t < 0.12 ? slope * 0.3 : slope * rnd(0.75, 1), 1, vary(0.09)], cap: 0.5, ry: atan2(q[2] - p[2], q[0] - p[0]) + vary(0.1), n: 12 });
      put(F, m[0], m[1] - 0.5 * ey, m[2], L, { foot: t < 0.03, round: 2 });
      t += k;
    }
    // Быки: мост стоит на столбах, между ними пролёты
    for (const t of [rnd(0.3, 0.38), rnd(0.62, 0.7)]) {
      const p = at(t), n = list.length;
      if (cliff(p[0], p[2], rnd(8, 10), p[1] - 5, { lean: 0 })) list[n].kind = 'pier';
    }
    for (const p of P) { keep(p[0], p[1] - 15, p[2], 9); keep(p[0], p[1], p[2], 9); }
    list.push({ x: P[20][0], z: P[20][2], L: l, top: P[20][1], kind: 'span', path: P });
  }
  stage(3);
  // Одинокие столбы на террасах: видны от луча, с них хорошо прыгать с планером.
  { const at = [];
    for (let i = 0; i < 1500 && at.length < 9; i++) {
      const th = Rn() * TAU, r = rnd(178, 300), x = cos(th) * r, z = sin(th) * r, g = ring(x, z);
      if (target(x, z) - g > 14 || freeAt(x, z, 14) < 0 || trunkAt(x, z) < 36 || at.some((o) => hypot(o[0] - x, o[1] - z) < 60)) continue;
      if (cliff(x, z, rnd(8, 12), g + rnd(26, 58), { hat: rnd(1.25, 1.55), lean: 0.15 }) > 1) { at.push([x, z]); list.at(-1).kind = 'pillar'; }
    } }
  stage(4);
  // Стена зала: контрфорсы до самого свода, между ними тёмные ниши.
  for (let th = Rn(); th < TAU + 0.6;) {
    const W = rnd(13, 25), rw = wall(th), r = rw - rnd(4, 16), x = cos(th) * r, z = sin(th) * r, T = target(x, z);
    cliff(x, z, W, max(T, ring(x, z) + 30) * rnd(0.72, 1.12) + rnd(0, 26), { lean: 0.8, thin: 1.35, hat: Rn() < 0.2 ? 1.18 : 0 });
    th += W * rnd(1.05, 1.9) / r;
  }
  stage(5);
  // Выше утёсов стена тоже не голая: из неё выступают широкие пласты. Над карнизом и под ним они есть, на самой полке нет.
  for (let th = 0; th < TAU;) {
    const W = rnd(13, 23), u = cos(th), v = sin(th);
    if (abs(angD(th, PI)) > 0.1) {
      let edge = -1e9; for (const [a, c, b] of cornice) if (abs(angD(atan2(b, a), th)) < 0.07) edge = max(edge, c);
      const seen = stand(u * (wall(th) - 14), v * (wall(th) - 14));
      for (let y = max(ring(u * 330, v * 330) + 12, edge > 0 ? 0 : min(seen, 150)); y < 196;) {
        if (y > edge - 32 && y < edge + 10) { y = edge + 10; continue; }   // полка карниза остаётся чистой
        const h = rnd(10, 23), r = face(th, min(192, y + h * 0.7)) + W * 0.45 - rnd(0.5, 4), ry = th + PI / 2 + vary(0.16), o = vary(W * 0.4);
        put(plate(Rn, { ex: W * 1.2, ez: W * 0.7, h: h / 2 + 1, ry, tip: 0.12, bulge: 0.1 }), u * r - v * o, y + h / 2, v * r + u * o, W * 3, { loose: true, held: 0.2, round: min(3.2, h * 0.24) });
        y += h * rnd(0.85, 1.25);
      }
    }
    th += W * rnd(1.5, 2) / wall(th);
  }
  stage(6);
  // Крупные утёсы, потом поменьше вокруг них. Часть стоит заметно выше соседей: их видно издалека.
  for (const [a, b, tries, gap, up] of [[15, 25, 2600, 0.98, 0.2], [7.5, 13, 5200, 0.98, 0.12]]) {
    const C = b * 2.4, cells = new Map();
    for (let i = 0; i < tries; i++) {
      const th = Rn() * TAU, r = 165 + (R - 165) * Math.sqrt(Rn()), x = cos(th) * r, z = sin(th) * r, T = target(x, z), rise = T - ring(x, z);
      if (rise < a * 0.55) continue;
      const W = a + (b - a) * Rn() ** 1.5;
      if (near(cells, C, x, z, (o) => gap * (o + W))) continue;
      const tower = Rn() < up, top = T + (tower ? rnd(0.7, 1.7) * W : rnd(-0.25, 0.4) * W);
      if (cliff(x, z, tower ? W * 0.8 : W, top, { hat: tower && Rn() < 0.6 ? rnd(1.2, 1.45) : 0, lean: tower ? 0.3 : 1 })) mark(cells, C, x, z, W);
    }
  }
  stage(7);
  // Обкатанные валуны в щелях и у подножий.
  { const C = 14, cells = new Map();
    for (let i = 0; i < 1500; i++) {
      const th = Rn() * TAU, r = 165 + (R - 165) * Math.sqrt(Rn()), x = cos(th) * r, z = sin(th) * r, T = target(x, z), L = 5 + 13 * Rn() ** 2;
      if (T - ring(x, z) < 6 || near(cells, C, x, z, (o) => 1.1 * (o + L) * 0.5)) continue;
      const g = ground(x, z);
      if (abs(ground(x + 4, z) - ground(x - 4, z)) + abs(ground(x, z + 4) - ground(x, z - 4)) > 12) continue;   // на отвесе валун не лежит
      if (drop(x, z, L, Rn() < 0.3 ? 'wall' : 'pile', (ey) => g + rnd(0.5, 1.3) * ey)) mark(cells, C, x, z, L);
    } }
  // Лианы свисают с краёв утёсов: по ним поднимаются на полку, до которой по голой стене далеко.
  const hangs = [];
  for (const o of list.filter((o) => o.kind === 'cliff' || o.kind === 'pillar' || o.kind === 'pier').sort((a, b) => (b.kind === 'pillar') - (a.kind === 'pillar'))) {
    if (hangs.length > 47 || hypot(o.x, o.z) > 405 || hangs.some((h) => hypot(h.x - o.x, h.z - o.z) < 30)) continue;
    const top = stand(o.x, o.z);
    let best = null;
    for (let a = 0; a < 16; a++) {
      const u = cos(a * TAU / 16), v = sin(a * TAU / 16);
      let d = 1; while (d < 26 && stand(o.x + u * d, o.z + v * d) > top - 4) d += 0.5;
      const lip = stand(o.x + u * (d - 1.6), o.z + v * (d - 1.6)), low = stand(o.x + u * (d + 1.2), o.z + v * (d + 1.2)), far = stand(o.x + u * (d + 3), o.z + v * (d + 3)), h = lip - low;
      if ([[1.2, 1], [1.2, -1], [2.2, 1.2], [2.2, -1.2], [3, 0]].some(([r, q]) => abs(stand(o.x + u * (d + r) - v * q, o.z + v * (d + r) + u * q) - low) > 1.6)) continue;   // внизу нужно место, чтобы встать
      if (d > 24 || d < 3 || abs(lip - top) > 3 || h < 10 || h > 30 || abs(far - low) > 2.2) continue;
      if (!best || h > best.h) best = { x: o.x, z: o.z, u, v, d, lip, low, h };
    }
    if (best) hangs.push(best);
  }
  list.hangs = hangs;
  stage(8);
  // Кромки террас вокруг луга одеты камнем: глыбы разной ширины стоят вплотную, верх вровень с верхней травой
  // или чуть ниже. Стенка отвесная, на неё лезут руками. Пандусы, дороги и находки остаются свободными.
  for (let th = 0; th < TAU;) {
    let step = 0;
    for (let r = 152; r < 325; r++) {
      const at = (d) => ring(cos(th) * (r + d), sin(th) * (r + d));
      if (at(1) - at(-1) < 2.6) continue;
      const lo = at(-7), hi = at(6), L = rnd(8, 15), x = cos(th) * (r + 0.6), z = sin(th) * (r + 0.6);
      if (hi - lo > 8 && ground(x, z) < hi + 1.5 && freeAt(x, z, 6) > 0 && Rn() < 0.9 && trunkAt(x, z) > 11) {
        const top = hi + rnd(-2.2, 0.3), ey = (top - lo - 0.5) / 0.8;
        put(rockFaces(Rn, { ex: L * 0.56, ey, ez: rnd(4, 5.2), up: [vary(0.1), 1, vary(0.1)], cap: 0.8, ry: th + PI / 2 + vary(0.2), n: 10, wall: true }), x, lo + 0.5, z, L, { foot: true, loose: true, held: 0, shy: true });   // низ уходит в землю: навес не давал бы вылезти
      }
      step = max(step, L * 0.8 / r);
      r += 14;
    }
    th += step || 0.03;
  }
  return list;
}
