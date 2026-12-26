// СКАЛЫ ДОЛИНЫ ЛУЧА «как Альпы в PEAK» (26.12). Только форма: где поднимается склон и какие глыбы на нём лежат.
//
// Порядок как в PEAK: сначала план (куда ведёт склон), потом глыбы.
//  1) alpBase — подложка: пологий снизу, крутой сверху склон без провалов. Входит в карту пола долины.
//  2) buildAlps — глыбы трёх размеров, брошенные на подложку: гиганты 40–80 м, крупные 16–34 м, и мелкие
//     4–12 м, которые заклинивает в щелях. Мелкие и есть лестница между гигантами.
// Глыба — выпуклый многогранник: почти отвесные бока, плоская наклонённая макушка, сколотые рёбра.
//
// Координаты местные: центр у луча, y = 0 — луг. Склон-спуск идёт от балкона пещеры (−x) к лугу.
import { n3 } from './minegen/fused.js';
import { fbm } from './noise.js';
import { RIDGES } from './valley-plan.js';

const { sin, cos, min, max, abs, hypot, PI, exp, floor, atan2 } = Math, TAU = 2 * PI;
const sm = (a, b, x) => { const t = min(1, max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const angD = (a, b) => { let d = (a - b) % TAU; if (d > PI) d -= TAU; if (d < -PI) d += TAU; return d; };
const nz01 = (x, z, o = 2) => fbm(x, z, o) * 0.5 + 0.5;

// ---- план ----
// Свободные круги: башня «Подъёмника» и дальние великаны (grove.js groveLayout).
export const FREE = [[-289, 189, 32]];
for (const [a, r] of [[4.5, 366], [18.4, 348], [26.5, 369]])
  for (const th of [(a * PI) / 16, (a * PI) / 16 + 81 / r]) FREE.push([cos(th) * r, sin(th) * r, 19]);
export const freeAt = (x, z, pad = 0) => { let d = 1e9; for (const [u, v, r] of FREE) d = min(d, hypot(x - u, z - v) - r - pad); return d; };

// Три массива с разным характером: монолиты, иглы, груда.
export const MASSIFS = [
  { th: RIDGES[0], w: 0.62, kind: 'slab', scale: 1, peaks: [[0, 398, 182, 74], [-0.34, 372, 128, 50], [0.36, 380, 150, 48], [0.2, 300, 70, 38], [-0.2, 292, 56, 34]] },
  { th: RIDGES[1], w: 0.5, kind: 'spire', scale: 0.9, peaks: [[0.03, 398, 176, 60], [-0.3, 372, 138, 40], [0.2, 345, 104, 32], [-0.16, 300, 78, 30]] },
  { th: RIDGES[2], w: 0.55, kind: 'pile', scale: 0.82, peaks: [[0, 396, 160, 70], [0.3, 378, 112, 44], [-0.27, 372, 134, 46], [-0.12, 302, 60, 36]] },
];
// Высоты рёбер с добычей (underworld.js rib): подложка вдоль них держится ниже полок.
const RIB = [[236, 14], [250, 32], [274, 43], [300, 57], [318, 70], [340, 83], [362, 98], [381, 113], [398, 127], [414, 139], [440, 150]];
function ribTop(r, scale) {
  let i = 1; while (i < RIB.length - 1 && RIB[i][0] < r) i++;
  const [a, ha] = RIB[i - 1], [b, hb] = RIB[i], h = ha + (hb - ha) * min(1, max(0, (r - a) / (b - a)));
  return 27 + (h - 27) * scale;
}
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
const RGRID = new Map(), RC = 24;
for (const road of ROADS) {
  const P = road.pts, out = [], N = 16;
  for (let i = 0; i < P.length - 1; i++) for (let k = 0; k < N; k++) {
    const t = k / N, a = P[max(0, i - 1)], b = P[i], c = P[i + 1], d = P[min(P.length - 1, i + 2)];
    out.push(b.map((_, j) => j === 2 ? b[2] + (c[2] - b[2]) * t : 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3)));
  }
  out.push(P.at(-1)); road.line = out.map(([u, v, y]) => [-u, y, v]);
  for (const q of road.line) { const k = floor(q[0] / RC) * 4096 + floor(q[2] / RC); (RGRID.get(k) || RGRID.set(k, []).get(k)).push({ q, road }); }
}
// Точки дорог в пределах reach от места
export function roadsNear(x, z, fn, reach = 12) {
  if (x > -120 || x < -440 || z < -130 || z > 170) return;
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
  let b = max(ring, t * (1 - 0.14 * (1 - ramp)) - 5 - 5 * nz01(x * 0.03, z * 0.03 + 8));
  for (const M of MASSIFS) {
    const d = angD(th, M.th), lat = abs(sin(d) * r);
    if (abs(d) > 1 || lat > 70) continue;
    const cap = max(ring, ribTop(cos(d) * r, M.scale) - 13);
    b = min(b, cap + (b - cap) * sm(38, 66, lat));
  }
  if (cornice !== null) b = min(b, max(ring, cornice - 16 + 60 * (1 - sm(rw - 60, rw - 30, r))));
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
// ex, ey, ez — полуразмеры; taper 0 — отвесная плита, 1 — зуб; lean — наклон макушки; ry — поворот.
export function rockFaces(Rn, { ex, ey, ez, taper = 0.15, lean = 0.16, ry = 0, facets = 4, up = null }) {
  const pl = [], sup = (n) => hypot(ex * n[0], ey * n[1], ez * n[2]);
  const add = (nx, ny, nz, k) => { const L = hypot(nx, ny, nz), n = [nx / L, ny / L, nz / L]; pl.push([n, sup(n) * k]); };
  const sides = 6 + floor(Rn() * 4), a0 = Rn() * TAU;
  for (let i = 0; i < sides; i++) {
    const a = a0 + ((i + (Rn() - 0.5) * 0.7) / sides) * TAU;
    add(cos(a), taper * (0.4 + Rn() * 1.1) + (Rn() - 0.5) * 0.1, sin(a), 0.8 + Rn() * 0.18);
  }
  for (let i = 0; i < facets; i++) { const a = Rn() * TAU; add(cos(a), 0.55 + Rn() * 0.9, sin(a), 0.78 + Rn() * 0.14); }
  // сколы под кромкой: узкие грани, на которых держится снег
  for (let i = 0; i < 3; i++) { const a = Rn() * TAU; add(cos(a), 0.35 + Rn() * 0.4, sin(a), 0.9 + Rn() * 0.05); }
  const la = Rn() * TAU;
  pl.push([[0, -1, 0], ey]);
  { const n = up || [cos(la) * lean, 1, sin(la) * lean], L = hypot(...n); pl.push([n.map((v) => v / L), (ey * (taper > 0.45 ? 0.92 : 0.78)) / L]); }
  const big = 4 * max(ex, ey, ez), c = cos(ry), s = sin(ry), faces = [];
  for (let i = 0; i < pl.length; i++) {
    const [n, d] = pl[i], u = abs(n[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    let a = [u[1] * n[2] - u[2] * n[1], u[2] * n[0] - u[0] * n[2], u[0] * n[1] - u[1] * n[0]]; const L = hypot(...a); a = a.map((v) => v / L);
    const b = [n[1] * a[2] - n[2] * a[1], n[2] * a[0] - n[0] * a[2], n[0] * a[1] - n[1] * a[0]];
    let poly = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([p, q]) => [0, 1, 2].map((k) => n[k] * d + big * (p * a[k] + q * b[k])));
    for (let j = 0; j < pl.length && poly.length > 2; j++) if (j !== i) poly = clip(poly, pl[j][0], pl[j][1]);
    if (poly.length > 2) faces.push(poly.map(([x, y, z]) => [x * c - z * s, y, x * s + z * c]));
  }
  return faces;
}
// Грани → треугольники в месте установки. foot(x, z) — высота подложки: низ глыбы уходит в неё.
export function rockMesh(faces, x, y, z, foot, cell, rough) {
  const out = [], pull = ([a, b, c]) => {
    const p = [a + x, b + y, c + z];
    if (b < 0) p[1] = min(p[1], foot(p[0], p[2]) - 3);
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
  for (const f of faces) {
    const P = f.map(pull);
    for (let i = 1; i < P.length - 1; i++) split(P[0], P[i], P[i + 1]);
  }
  return out;
}

// ---- бросок ----
// env: ground(x,z) — подложка, ring(x,z), wall(th), cornice — точки карниза [x,y,z], put(faces,x,y,z,size) — принять глыбу.
export function buildAlps(Rn, env) {
  const { ground, ring, wall, put, cornice, R } = env, list = [];
  const target = (x, z) => alpTarget(x, z, ring(x, z), wall(atan2(z, x)));
  const nearRib = (x, z, pad) => {
    const r = hypot(x, z), th = atan2(z, x);
    return MASSIFS.some((M) => { const d = angD(th, M.th); return abs(d) < 1.2 && r > 225 && abs(sin(d) * r) < 27 + pad; });
  };
  const kindAt = (x, z) => {
    if (rampIn(x, z) > 0.4) return 'ramp';
    const th = atan2(z, x);
    for (const M of MASSIFS) if (abs(angD(th, M.th)) < M.w) return M.kind;
    return 'wall';
  };
  const SHAPE = {
    //      ширина    глубина    высота от длины  taper  lean
    slab:  [[0.44, 0.56], [0.34, 0.5], [0.3, 0.46], [0.04, 0.2], [0.05, 0.2]],
    pile:  [[0.42, 0.54], [0.38, 0.5], [0.34, 0.5], [0.12, 0.34], [0.12, 0.36]],
    spire: [[0.3, 0.42], [0.26, 0.38], [0.62, 0.95], [0.16, 0.4], [0.1, 0.5]],
    wall:  [[0.4, 0.54], [0.3, 0.42], [0.45, 0.8], [0.08, 0.28], [0.08, 0.3]],
    ramp:  [[0.44, 0.56], [0.38, 0.5], [0.26, 0.4], [0.06, 0.26], [0.06, 0.26]],
  };
  const pick = ([a, b]) => a + Rn() * (b - a);
  function drop(x, z, L, lift, kind, fixed) {
    const S = SHAPE[kind], ex = L * pick(S[0]), ez = L * pick(S[1]), ey = max(3.2, L * pick(S[2]));
    const ext = max(ex, ez), r = hypot(x, z), th = atan2(z, x);
    if (r > wall(th) - 2 || r - ext < 158 || freeAt(x, z, ext) < 0 || nearRib(x, z, ext * 0.92)) return false;
    // Балкон и выход из пещеры открыты: глыбы начинаются под кромкой.
    if (x < -wall(PI) + 48 + ext && z > -30 - ext && z < 16 + ext) return false;
    const base = ground(x, z), top = fixed ?? max(base + ey * 0.18, target(x, z) + lift * ey);
    const y = top - ey * 0.78;
    // Дороги глыба не перекрывает: поворачиваем её боком, пока не встанет вплотную к тропе.
    let ry = 0, fits = false;
    for (let k = 0; k < 7 && !fits; k++) {
      ry = Rn() * TAU; fits = true;
      const c = cos(ry), s = sin(ry);
      roadsNear(x, z, (q, { half }) => {
        if (top < q[1] - 1.5) return;
        const dx = q[0] - x, dz = q[2] - z, lx = abs(dx * c + dz * s) / (ex + half), lz = abs(dz * c - dx * s) / (ez + half);
        if (lx ** 3 + lz ** 3 < 1) fits = false;
      }, ext);
    }
    if (!fits) return false;
    for (const [u, h, v] of cornice) if (hypot(u - x, v - z) < ext + 7 && top > h - 4) return false;
    const taper = pick(S[3]), lean = pick(S[4]);
    put(rockFaces(Rn, { ex, ey, ez, taper, lean, ry, facets: L > 34 ? 5 : 3 }), x, y, z, L);
    list.push({ x, z, L, top, kind });
    return true;
  }
  // Плиты дорог: пологая плита, потом уступ 1,5–6 м, снова плита. Уступы подряд не повторяются.
  for (const { kind, line } of ROADS) {
    if (kind !== 'slabs') continue;
    let len = [0]; for (let i = 1; i < line.length; i++) len.push(len[i - 1] + hypot(line[i][0] - line[i - 1][0], line[i][2] - line[i - 1][2]));
    const at = (s) => { let i = 1; while (i < line.length - 1 && len[i] < s) i++; const t = min(1, max(0, (s - len[i - 1]) / (len[i] - len[i - 1]))); return line[i - 1].map((v, k) => v + (line[i][k] - v) * t); };
    const total = len.at(-1);
    for (let s = 3, i = 0; s < total - 3; i++) {
      const L = min(total - s, [9, 14, 7.5, 11.5, 16, 8][(i + floor(Rn() * 2)) % 6]), a = at(s), b = at(s + L), m = at(s + L / 2);
      const dx = b[0] - a[0], dz = b[2] - a[2], l = hypot(dx, dz) || 1, fall = (a[1] - b[1]) / l, walk = min(0.36, fall * (0.35 + 0.3 * Rn()));
      const ry = atan2(dz, dx), side = (Rn() - 0.5) * 0.12, ey = 11, off = (Rn() - 0.5) * 6;
      // нормаль плиты в её осях: вдоль дороги вниз
      put(rockFaces(Rn, { ex: L * 0.64 + 1, ey, ez: i % 3 === 1 ? 10 + Rn() * 7 : 5.5 + Rn() * 4, taper: 0.03, facets: 0, up: [walk, 1, side], ry: ry + (Rn() - 0.5) * 0.6 }), m[0] - (dz / l) * off, m[1] - 0.78 * ey, m[2] + (dx / l) * off, L);
      s += L;
    }
  }
  // Поперёк тропы местами лежит плита по пояс: перешагиваешь, а не бежишь прямо.
  { const line = ROADS[0].line;
    for (let i = 14; i < line.length - 14; i += 13 + floor(Rn() * 8)) {
      const [x, y, z] = line[i], q = line[i + 1], ey = 5;
      put(rockFaces(Rn, { ex: 2.6 + Rn() * 1.4, ey, ez: 7, taper: 0.1, facets: 2, lean: 0.05, ry: atan2(q[2] - z, q[0] - x) }), x, y + 0.45 + Rn() * 0.35 - 0.78 * ey, z, 6);
    } }
  // Бока тропы: снизу её подпирают глыбы чуть ниже кромки, сверху нависают стенки. Иначе это голая насыпь.
  { const { line, half } = ROADS[0];
    for (let i = 3; i < line.length - 12; i += 2) for (const side of [-1, 1]) {
      const [x, y, z] = line[i], q = line[i + 1], l = hypot(q[0] - x, q[2] - z) || 1, L = 9 + 17 * Rn() ** 1.5;
      const o = side * (half + L * 0.5), u = x - ((q[2] - z) / l) * o, v = z + ((q[0] - x) / l) * o, T = target(u, v);
      drop(u, v, L, 0, 'ramp', T > y ? max(T, y + 2 + 6 * Rn()) : y - 1.6 - 3.5 * Rn());
    } }
  // Классы размеров: [длина от, до, сколько попыток, просвет до своих, подъём над целью]
  for (const [a, b, tries, gap, lo, hi] of [
    [44, 78, 900, 0.62, -0.25, 0.3],
    [20, 38, 5200, 0.6, -0.25, 0.42],
    [9, 17, 7000, 0.95, -0.1, 0.45],
    [4, 8, 5000, 1.9, 0, 0.6],
  ]) {
    const mine = [], C = b, cells = new Map(), key = (x, z) => floor(x / C) * 4096 + floor(z / C);
    for (let i = 0; i < tries; i++) {
      const th = Rn() * TAU, r = 165 + (R - 165) * Math.sqrt(Rn()), x = cos(th) * r, z = sin(th) * r;
      const rg = ring(x, z), T = target(x, z), up = T - rg;
      if (up < 9 || up < a * 0.3) continue;
      const kind = kindAt(x, z);
      let L = a + (b - a) * Rn() ** 1.6;
      if (kind === 'pile' && a > 40) L *= 0.72;
      if (kind === 'spire' && a > 40) L *= 0.86;
      let ok = true;
      for (let p = -1; ok && p <= 1; p++) for (let q = -1; ok && q <= 1; q++)
        for (const o of cells.get(key(x + p * C, z + q * C)) || []) if (hypot(o.x - x, o.z - z) < gap * 0.5 * (o.L + L)) { ok = false; break; }
      if (!ok || !drop(x, z, L, lo + (hi - lo) * Rn(), kind)) continue;
      const o = { x, z, L }, k = key(x, z); mine.push(o);
      cells.has(k) ? cells.get(k).push(o) : cells.set(k, [o]);
    }
  }
  return list;
}
