// План «Подъёмника»: одна вертикаль от луга до Долины луча и станция между ними.
// Только числа и чистые функции, чтобы план читали и воркер пещеры, и проверки.
//
//   луг         TOP    копёр с клетью
//   станция     ST     зал с путями, от него штольня к пещерам
//   свод долины VAULT  ствол кончается, дальше решётчатая башня
//   долина      BOT    лебёдка (высота берётся по полу долины, здесь запасная)
export const X = 163, Z = -16;
export const TOP = 0.45, ST = -240, VAULT = -307.25, BOT = -478.35;
export const RS = 3.2;          // радиус ствола
export const RC = 2.5;          // радиус пола клети
export const RP = 6;            // площадка копра
export const RB = 8.5;          // основание башни
export const FARE = 5;          // Глуб за поездку
export const REPAIR = { gear: 2, log: 20 };

// Зал станции. Платформа — от западной стены до EDGE, дальше путь на метр ниже.
export const HALL = { x0: 155.4, x1: 172, z0: -66, z1: -8, edge: 166.8, rail: 169.4, drop: 1, side: 4.6, rise: 4.6 };
export function hallRoof(x) {
  const u = (x - (HALL.x0 + HALL.x1) / 2) / ((HALL.x1 - HALL.x0) / 2);
  return ST + HALL.side + HALL.rise * Math.sqrt(Math.max(0, 1 - u * u));
}

// Штольня: ось и пол. Первая точка — на путях в зале, последняя — на полу пещеры.
const PATH = [
  [HALL.rail, ST - 1, -14], [HALL.rail, ST - 1, -40], [HALL.rail, ST - 1, -66], [HALL.rail, ST - 0.7, -88], [165.5, -238, -120],
  [157, -233.8, -150], [149, -230.4, -178], [141, -227.8, -195.5], [132.4, -226.9, -200], [124.5, -226.6, -200.6],
];
export const TW = 2.3, TH = 3.7; // полуширина и высота хода
const N = 200;
const catmull = (t) => {
  const f = t * (PATH.length - 1), i = Math.min(PATH.length - 2, Math.floor(f)), u = f - i;
  const a = PATH[Math.max(0, i - 1)], b = PATH[i], c = PATH[i + 1], d = PATH[Math.min(PATH.length - 1, i + 2)];
  return b.map((_, k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * u + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * u * u + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * u ** 3));
};
// Равные шаги по длине: вагонетка едет ровно, шпалы лежат через одно расстояние.
export const RAIL = (() => {
  const raw = Array.from({ length: 1201 }, (_, i) => catmull(i / 1200)), len = [0];
  for (let i = 1; i < raw.length; i++) len.push(len[i - 1] + Math.hypot(...raw[i].map((v, k) => v - raw[i - 1][k])));
  const total = len.at(-1), pts = [];
  for (let i = 0, j = 1; i <= N; i++) {
    const s = (total * i) / N;
    while (j < len.length - 1 && len[j] < s) j++;
    const u = (s - len[j - 1]) / (len[j] - len[j - 1]);
    pts.push(raw[j - 1].map((v, k) => v + (raw[j][k] - v) * u));
  }
  return { pts, length: total };
})();
export function railAt(s) {
  const f = Math.max(0, Math.min(N - 1e-6, (s / RAIL.length) * N)), i = Math.floor(f), u = f - i;
  const a = RAIL.pts[i], b = RAIL.pts[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  return { p: a.map((v, k) => v + (b[k] - v) * u), d: a.map((v, k) => (b[k] - v) / l) };
}
const _near = { d: 0, y: 0, s: 0 };
// Ближайшая точка оси: расстояние вбок, высота пола, путь от начала.
export function nearRail(x, z) {
  let best = 1e9, bi = 0;
  for (let i = 0; i <= N; i += 4) {
    const p = RAIL.pts[i], d = (p[0] - x) ** 2 + (p[2] - z) ** 2;
    if (d < best) { best = d; bi = i; }
  }
  best = 1e9;
  for (let i = Math.max(0, bi - 4); i < Math.min(N, bi + 4); i++) {
    const a = RAIL.pts[i], b = RAIL.pts[i + 1], dx = b[0] - a[0], dz = b[2] - a[2];
    const u = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[2]) * dz) / (dx * dx + dz * dz)));
    const d = Math.hypot(x - a[0] - dx * u, z - a[2] - dz * u);
    if (d < best) { best = d; _near.d = d; _near.y = a[1] + (b[1] - a[1]) * u; _near.s = ((i + u) / N) * RAIL.length; }
  }
  return _near;
}
export const roofAt = (d, y) => y + 1.7 + (TH - 1.7) * Math.sqrt(Math.max(0, 1 - (d / TW) ** 2));

// Пол станции и штольни под точкой; undefined — здесь порода.
export function stationFloor(x, z, y) {
  if (y < -243.5 || y > -221.5) return undefined;
  if (x > HALL.x0 && x < HALL.x1 && z > HALL.z0 && z < HALL.z1) {
    return y > ST - HALL.drop - 1.5 && y < hallRoof(x) ? ST - HALL.drop : undefined;
  }
  if (z > HALL.z0 || z < -204) return undefined;
  const n = nearRail(x, z);
  if (n.d > TW || n.s > RAIL.length - 0.05) return undefined;
  return y > n.y - 1.5 && y < roofAt(n.d, n.y) ? n.y : undefined;
}
// Где штольня выходит в пещеру: метры пути до устья. Стенку пещеры в проёме не рисуем (cave.js),
// неровный край закрывает воротник из той же породы (lift-view.js, buildMouth).
export const MOUTH = nearRail(133.2, -199.7).s;
export function inLiftMouth(x, y, z) {
  if (x < 129 || x > 140 || y < -230 || y > -220 || z < -206 || z > -193) return false;
  const n = nearRail(x, z);
  return Math.abs(n.s - MOUTH) < 4.5 && n.d < TW + 0.35 && y > n.y + 0.12 && y < roofAt(Math.min(n.d, TW), n.y) + 0.5;
}
