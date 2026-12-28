import { addMeshTop, solidObjectAt } from './solids.js';
import { mulberry32 } from './noise.js';
import { RIDGES } from './valley-plan.js';

// Толстые шипастые лианы долины: арки, по которым можно пробежать верхом,
// и завитки вокруг них. Форма, столкновения и рисунок берут одни и те же кольца.
const { sin, cos, PI, hypot, atan2, max, min } = Math;
const TAU = 2 * PI;
export const SIDES = 8;

const catmull = (p, t) => {
  const f = max(0, min(p.length - 1.0001, t * (p.length - 1))), i = Math.floor(f), u = f - i;
  const [a, b, c, d] = [p[max(0, i - 1)], p[i], p[i + 1], p[min(p.length - 1, i + 2)]];
  return b.map((_, k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * u + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * u * u
    + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * u * u * u));
};
const unit = (v) => { const l = hypot(...v) || 1; return v.map((x) => x / l); };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

// Кольца вокруг осевой линии. Рамка переносится вдоль кривой, поэтому завитки не перекручиваются.
function sweep(points, radius, step) {
  let len = 0;
  for (let i = 1, q = catmull(points, 0); i <= 60; i++) {
    const w = catmull(points, i / 60);
    len += hypot(w[0] - q[0], w[1] - q[1], w[2] - q[2]);
    q = w;
  }
  const n = Math.ceil(len / step), rings = [];
  let side;
  for (let i = 0; i <= n; i++) {
    const t = i / n, c = catmull(points, t);
    const a = catmull(points, max(0, t - 0.004)), b = catmull(points, min(1, t + 0.004));
    const axis = unit([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
    if (!side) side = unit(cross(axis, Math.abs(axis[1]) < 0.8 ? [0, 1, 0] : [1, 0, 0]));
    const up = unit(cross(side, axis));
    side = unit(cross(axis, up));
    const r = radius(t);
    const at = (ang, k) => c.map((v, j) => v + k * (side[j] * cos(ang) + up[j] * sin(ang)));
    rings.push({ c, r, t, axis, at, row: Array.from({ length: SIDES }, (_, j) => at((TAU * j) / SIDES, r)) });
  }
  return rings;
}

// Арка между двумя точками на земле. Концы уходят в грунт.
function arch(a, b, height, bow, lean) {
  const dx = b[0] - a[0], dz = b[2] - a[2], l = hypot(dx, dz), sx = -dz / l, sz = dx / l;
  return [[0, -2.4, 0], [0.07, 0.4, 0.15], [0.24 + lean * 0.7, 0.8, 0.9], [0.5 + lean, 1, 0.7], [0.76 + lean * 0.6, 0.74, -0.2], [0.95, 0.33, -0.35], [1, -2.4, 0]]
    .map(([t, h, w]) => [
      a[0] + dx * t + sx * bow * w,
      a[1] + (b[1] - a[1]) * t + (h < 0 ? h : h * height),
      a[2] + dz * t + sz * bow * w,
    ]);
}
// Побег поднимается из земли, делает петлю и сходит на нет.
function curl(p, dir, h, r) {
  const at = (f, y, s = 0) => [p[0] + cos(dir) * f - sin(dir) * s, p[1] + y, p[2] + sin(dir) * f + cos(dir) * s];
  return [at(0, -2), at(-1.2, h * 0.32), at(0.6, h * 0.72, 0.6), at(r * 1.1, h, 0.9), at(r * 2.1, h * 0.86, 0.6), at(r * 2.2, h * 0.58, -0.4),
    at(r * 1.2, h * 0.46, -1.5), at(r * 0.42, h * 0.64, -2.2), at(r * 0.9, h * 0.86, -2.6), at(r * 1.7, h * 0.95, -3.1)];
}

// Высокий побег перегибается дугой, кончик свисает.
function whip(p, dir, h) {
  const at = (f, y, s = 0) => [p[0] + cos(dir) * f * h - sin(dir) * s * h, p[1] + y * h, p[2] + sin(dir) * f * h + cos(dir) * s * h];
  return [at(0, -0.16), at(-0.08, 0.34, 0.04), at(0.08, 0.76, 0.12), at(0.45, 1, 0.1), at(0.82, 0.86, -0.04), at(0.96, 0.55, -0.1), at(0.84, 0.4, -0.06)];
}

// `ground` высота земли или null, `taken(x, z)` место занято (добыча, поляна для домов),
// `spans` лианы для езды и ветви: рядом с ними арки не ставим.
export function thornLayout(cx, cz, ground, taken, spans) {
  const rand = mulberry32(4471), list = [];
  const free = (x, z) => ground(x, z) != null && !taken(x, z);
  const flat = (x, z) => [[1.5, 0], [-1.5, 0], [0, 1.5], [0, -1.5]].every(([i, j]) => {
    const g = ground(x + i, z + j);
    return g != null && Math.abs(g - ground(x, z)) < 1.6;
  });
  const clear = (rings, walk) => rings.every(({ c, r }, i) => {
    const g = ground(c[0], c[2]);
    if (g == null) return false;
    // в землю уходят только концы: середина арки не должна тонуть в скале
    if (c[1] < g + 0.4) return !walk || i < rings.length * 0.2 || i > rings.length * 0.8;
    if (solidObjectAt(...c, r + 0.7)) return false;
    // верхом бегут во весь рост: над аркой не должно быть ветвей
    if (walk && [1.8, 3, 4.2, 5.4].some((h) => solidObjectAt(c[0], c[1] + h, c[2], 0.7))) return false;
    if (list.some((g) => hypot(g.x - c[0], g.z - c[2]) < 60 && g.vines.some((v) => v.rings.some(({ c: q }) =>
      Math.abs(q[0] - c[0]) < 4 && Math.abs(q[2] - c[2]) < 4 && Math.abs(q[1] - c[1]) < 6)))) return false;
    return spans.every((s) => hypot(s[0] - c[0], s[1] - c[1], s[2] - c[2]) > r + 3.4);
  });
  const near = (x, z, d) => list.some((v) => hypot(v.x - x, v.z - z) < d);
  // Две зоны: у первых деревьев рощи и на дальних террасах. Поляна 80–145 м свободна.
  for (const [count, r0, r1, gap] of [[5, 34, 74, 24], [15, 152, 390, 50]]) {
    let made = 0;
    for (let k = 0; k < count * 60 && made < count; k++) {
      const ang = rand() * TAU, r = r0 + (r1 - r0) * rand();
      const x = cx + r * cos(ang), z = cz + r * sin(ang);
      const dir = rand() * TAU, len = (r0 < 80 ? 17 : 25) + rand() * (r0 < 80 ? 9 : 20);
      const ends = [-0.5, 0.5].map((s) => [x + cos(dir) * len * s, z + sin(dir) * len * s]);
      if (near(x, z, gap) || !ends.every(([u, v]) => free(u, v) && flat(u, v))) continue;
      if (r0 < 80 && ends.some(([u, v]) => hypot(u - cx, v - cz) > 78 || hypot(u - cx, v - cz) < 30)) continue;
      // хребты с добычей остаются проходимыми
      if (r0 > 80 && RIDGES.some((q) => cos(ang - q) > 0.995)) continue;
      const [a, b] = ends.map(([u, v]) => [u, ground(u, v), v]);
      if (Math.abs(a[1] - b[1]) > 9) continue;
      const thick = 0.72 + rand() * 0.34;
      const rings = sweep(arch(a, b, len * (0.36 + rand() * 0.2), (rand() < 0.5 ? -1 : 1) * len * (0.16 + rand() * 0.2), (rand() - 0.5) * 0.3), (t) => thick * (1 - 0.3 * sin(PI * t)), 1.15);
      if (!clear(rings, true)) continue;
      const group = { x, z, vines: [{ rings, solid: true }] };
      for (let j = 0; j < 3; j++) {
        const base = j % 2 ? a : b, d = rand() * TAU, off = 2.6 + rand() * 4;
        const px = base[0] + cos(d) * off, pz = base[2] + sin(d) * off;
        if (!free(px, pz)) continue;
        const tall = j === 2, h = tall ? 13 + rand() * 9 : 6 + rand() * 8, w = (tall ? 0.42 : 0.24) + rand() * 0.2;
        const loop = sweep(tall ? whip([px, ground(px, pz), pz], d, h) : curl([px, ground(px, pz), pz], d, h, 1.7 + rand() * 2), (t) => w * (1 - 0.86 * t * t), tall ? 1.05 : 0.8);
        // над аркой оставляем место для бегущего
        const over = loop.some(({ c, r: q }) => rings.some(({ c: m, t }) =>
          t > 0.1 && t < 0.9 && c[1] > m[1] - 0.4 && c[1] - m[1] < 4.4 && hypot(c[0] - m[0], c[2] - m[2]) < q + 1.9));
        if (!over && clear(loop)) group.vines.push({ rings: loop, solid: w > 0.3 });
      }
      list.push(group);
      made++;
    }
  }
  return list;
}

// Гладкие лианы со скал (места даёт valley-alps.js): начало лежит на полке, конец висит у земли.
// Возвращает группы по шесть секторов, чтобы не плодить отдельные сетки.
export function hangLayout(cx, cy, cz, hangs) {
  const groups = new Map();
  hangs.forEach(({ x, z, u, v, d, lip, low }, i) => {
    const at = (r, y, s = 0) => [cx + x + u * r - v * s, cy + y, cz + z + v * r + u * s], h = lip - low, k = i % 2 ? 1 : -1;
    const points = [at(d - 3.6, lip - 0.5, 0.9 * k), at(d - 1.6, lip + 0.12, 0.3 * k), at(d + 0.1, lip + 0.05), at(d + 0.75, lip - 1.6), at(d + 0.8, lip - h * 0.35, 0.12 * k), at(d + 0.8, lip - h * 0.7, -0.1 * k), at(d + 0.8, low - 0.7)];
    const key = Math.floor((atan2(z, x) + PI) / TAU * 5.999), g = groups.get(key) || groups.set(key, { x: cx + x, z: cz + z, vines: [] }).get(key);
    g.vines.push({ rings: sweep(points, (t) => 0.32 - 0.06 * t, 1), solid: true, hang: true });
  });
  return [...groups.values()];
}

// Карта высот одного тела не описывает петлю, поэтому режем лиану на короткие звенья.
export function registerThorns(list) {
  for (const { vines } of list)
    for (const v of vines) {
      for (let i = 0; i + 1 < v.rings.length; i += 2) {
        // тонкий завиток твёрдый, пока он толще руки; его кончик не мешает
        if (!v.solid && v.rings[i].r < 0.16) break;
        const part = v.rings.slice(i, i + 3), full = [];
        for (let k = 1; k < part.length; k++)
          for (let j = 0; j < SIDES; j++) {
            const n = (j + 1) % SIDES, a = part[k - 1].row, b = part[k].row;
            full.push(...a[j], ...b[j], ...a[n], ...a[n], ...b[j], ...b[n]);
          }
        // Торцы звена закрываем: у отвесного стебля сверху видны только они, без них он внутри пустой
        for (const { row } of [part[0], part[part.length - 1]])
          for (let j = 1; j + 1 < SIDES; j++) full.push(...row[0], ...row[j], ...row[j + 1]);
        addMeshTop([], 0.2, { climb: true, roof: true, slope: false, full, easy: !!v.hang });
      }
    }
}
