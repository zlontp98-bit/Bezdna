// План метро на −240 м: кольцо вокруг всех пещер, зал с мостами у подъёмника, остановки и ходы к воротам в пещеры.
// Только числа и чистые функции: план читают и воркер пещеры, и рисунок, и проверки.
//
//   круглый зал с главным подъёмником → шахта с лестницей и клетью-фонарём → зал метро: платформа, галереи, мосты
//   жилой этаж — наверху шахты; по кольцу — остановки, от каждой ход к воротам в пещеры или в заброшенное депо.
const { hypot, sin, cos, abs, max, min, sqrt, sign, floor, PI, atan2 } = Math, TAU = PI * 2;
export const mix = (a, b, t) => a + (b - a) * t;
export const clamp = (x, a = 0, b = 1) => max(a, min(b, x));
export const ss = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

export const Y0 = -240, UP = 9.6, YUP = Y0 + UP, RAIL_Y = Y0 - 1.1, BED = 0.32;   // BED — насколько ложе ниже рельса
export const YMAX = -199, YMIN = -257;                                            // выше и ниже этого метро нет
export const LIFT_ROOM = { x: 163, z: -16, r: 9, h: 9.5 };                       // зал главного подъёмника
export const SHAFT = { x: 140.6, z: -16, r: 8.75, h: 17 };
// Зал метро: платформа-остров |lx| < edge, пути на ±rail, боковые кромки от side до wall, галереи на up. Местный x = HALL.x − x, z = HALL.z − z
export const HALL = { x: 112.6, z: -38.5, half: 41, door: -22.5, edge: 4.75, rail: 6.6, side: 9.2, wall: 14.4, up: 7, ends: 37, gal: 10.1 };
export const LIVE = { x: 140.6, z: -42.9, half: 16 };                            // нора: вдоль z, вход с юга, очаг на севере
export const CAGE = { r: 1.55, y0: Y0 + 0.4, y1: YUP + 0.02 };

// ---------- кольцо ----------
// Куски по UNIT метров: прямые и дуги по 22.5°. Местные оси куска: z — по ходу поезда, x — внутрь кольца
export const UNIT = 22.5, ARC = PI / 8, RC = UNIT / ARC, INNER = 2.75, FLARE = HALL.rail - INNER;
export const RING = (() => {
  const out = []; let x = HALL.x, z = HALL.z + HALL.half, a = PI, s = 0;          // a — направление: (sin a, cos a)
  const add = (type, len, turn = 0) => {
    const u = { i: out.length, type, len, turn, s, a: a + turn / 2 };
    if (turn) { const r = len / turn, ox = x + cos(a) * r, oz = z - sin(a) * r; u.r = r; u.ox = ox; u.oz = oz; a += turn; u.x = ox - cos(u.a) * r; u.z = oz + sin(u.a) * r; x = ox - cos(a) * r; z = oz + sin(a) * r; }
    else { u.x = x + sin(a) * len / 2; u.z = z + cos(a) * len / 2; x += sin(a) * len; z += cos(a) * len; }
    out.push(u); s += len;
  };
  const arcs = (n, t) => { for (let i = 0; i < n; i++) add('arc', UNIT, t * ARC); }, line = (len) => { const n = Math.round(len / UNIT); for (let i = 0; i < n; i++) add('line', len / n); };
  add('hall', HALL.half * 2); add('throatB', UNIT);
  arcs(2, -1); line(45.03); arcs(2, 1);                                            // обходим восточный бок пещер
  line(62.8); arcs(4, 1); line(288.4); arcs(4, 1); line(302.7); arcs(4, 1); line(222.94); arcs(4, 1);
  add('throatA', UNIT);
  return Object.assign(out, { total: s, end: [x, z] });
})();
export const wrap = (s) => ((s % RING.total) + RING.total) % RING.total;
export const ahead = (a, b) => wrap(b - a);                                       // сколько ехать вперёд от a до b
const unitAt = (() => { const t = new Uint8Array(Math.ceil(RING.total / 4) + 1); RING.forEach((u) => { for (let i = Math.ceil(u.s / 4); i * 4 < u.s + u.len; i++) t[i] = u.i; }); return (s) => { let i = t[floor(s / 4)]; while (i < RING.length - 1 && s >= RING[i].s + RING[i].len) i++; while (s < RING[i].s) i--; return RING[i]; }; })();
// На сколько пути разошлись в раструбе перед залом; lz — место в куске
export const flare = (u, lz) => (u.type === 'hall' ? FLARE : u.type === 'throatA' ? FLARE * ss(-9, 11, lz) : u.type === 'throatB' ? FLARE * ss(9, -11, lz) : 0);
// Точка кольца: lx — внутрь от середины туннеля
export function ringAt(s, lx = 0) {
  s = wrap(s); const u = unitAt(s), lz = s - u.s - u.len / 2;
  if (!u.turn) { const fx = sin(u.a), fz = cos(u.a); return [u.x + fx * lz + fz * lx, RAIL_Y, u.z + fz * lz - fx * lx]; }
  const a = u.a + lz / u.r, r = u.r - lx; return [u.ox - cos(a) * r, RAIL_Y, u.oz + sin(a) * r];
}
// Путь поезда — внутренний. p — верх рельса, d — направление
export function railAt(s) {
  s = wrap(s); const u = unitAt(s), lz = s - u.s - u.len / 2, a = u.turn ? u.a + lz / u.r : u.a;
  return { p: ringAt(s, INNER + flare(u, lz)), d: [sin(a), 0, cos(a)] };
}
const GC = 12, GX0 = -260, GZ0 = -370, GW = 42, GH = 42, CELLS = Array.from({ length: GW * GH }, () => []);
RING.forEach((u) => { const seen = new Set(); for (let q = -u.len / 2; q <= u.len / 2; q += 3) for (let w = -16; w <= 16; w += 4) { const p = ringAt(u.s + u.len / 2 + clamp(q, -u.len / 2 + 0.01, u.len / 2 - 0.01), w); for (const [dx, dz] of [[0, 0], [4, 0], [-4, 0], [0, 4], [0, -4]]) seen.add(floor((p[2] + dz - GZ0) / GC) * GW + floor((p[0] + dx - GX0) / GC)); } seen.forEach((c) => CELLS[c]?.push(u)); });
const _ring = { u: null, lx: 0, lz: 0, s: 0 };
// Где точка относительно кольца: кусок, вбок (внутрь — плюс), вдоль куска и метры пути. null — далеко
export function nearRing(x, z) {
  const i = floor((x - GX0) / GC), j = floor((z - GZ0) / GC); if (i < 0 || j < 0 || i >= GW || j >= GH) return null;
  for (const u of CELLS[j * GW + i]) {
    let lx, lz;
    if (!u.turn) { const dx = x - u.x, dz = z - u.z, fx = sin(u.a), fz = cos(u.a); lz = dx * fx + dz * fz; lx = dx * fz - dz * fx; }
    else { const dx = x - u.ox, dz = z - u.oz, sg = sign(u.r); let a = atan2(dz * sg, -dx * sg) - u.a; a -= Math.round(a / TAU) * TAU; lz = a * u.r; lx = u.r - sg * hypot(dx, dz); }
    if (abs(lz) > u.len / 2 + 1e-6 || abs(lx) > 16) continue;
    _ring.u = u; _ring.lx = lx; _ring.lz = lz; _ring.s = u.s + u.len / 2 + lz; return _ring;
  }
  return null;
}
// ---------- остановки, ходы и ворота ----------
// Ход: от ворот в пещеру (точка проёма, пол в нём) ломаной до внутренней стены кольца
const WALK = RAIL_Y + 0.62;                                                       // тропа вдоль стены туннеля
export const STOPS = [
  { id: 'hall', name: 'Подъёмник', x: HALL.x, z: HALL.z },
  { id: 'east', name: 'Восточные ворота', x: 178, z: -246.3, way: [[132.5, -198.1], [152, -198.1], [152, -246.3]], y: -226.7 },
  { id: 'reef', name: 'Каменный сад', x: 65, z: -335, way: [[67, -266], [74.5, -279]], y: -232.6 },
  { id: 'south', name: 'Южные ворота', x: -79, z: -335, way: [[-77, -282.5], [-71, -292.9]], y: -248.35 },
  { id: 'west', name: 'Западный спуск', x: -225, z: -105, way: [[-129.5, -124.5], [-143.4, -116.5], [-180, -105]], y: -209.7 },
  { id: 'depot', name: 'Брошенный посёлок', x: -60, z: 82.3 },
].map((q, i) => {
  if (!i) return { ...q, i, unit: RING[0], door: RING[0].len / 2 };
  // дверь — посередине ближайшего куска
  let u = null; for (const r of RING) if (r.type === 'line' && hypot(r.x - q.x, r.z - q.z) < hypot((u?.x ?? 1e9) - q.x, (u?.z ?? 0) - q.z)) u = r;
  u.type = 'stop'; u.stop = i; const d = u.s + u.len / 2, p = ringAt(d, 6.5), e = ringAt(d, 10.6);
  return { ...q, i, unit: u, door: d, wall: p, hole: e };
});
// где встаёт середина локомотива: в зале — вдоль платформы, на остановке — дверью сразу за ходом
for (const q of STOPS) q.s = wrap(q.i ? q.door + 8.3 : q.door + 17.4);
export const STEP = 1;
export const ADITS = STOPS.filter((q) => q.way).map((q) => {
  const C = [...q.way.map((p) => [...p]), [q.hole[0], q.hole[2]]], n0 = C.length, R = 11;
  // последний отрезок входит в стену прямо: подвинем излом под дверь
  if (n0 > 2 && hypot(C[n0 - 2][0] - C[n0 - 1][0], C[n0 - 2][1] - C[n0 - 1][1]) < 60 && q.id === 'east') { const k = C[n0 - 2], e = C[n0 - 1]; if (abs(cos(q.unit.a)) > 0.5) k[1] = e[1]; else k[0] = e[0]; } else { const k = C[n0 - 2], e = C[n0 - 1]; C.splice(n0 - 1, 0, abs(cos(q.unit.a)) > 0.5 ? [e[0] + sign(k[0] - e[0]) * 13, e[1]] : [e[0], e[1] + sign(k[1] - e[1]) * 13]); }
  const raw = [C[0]];
  for (let i = 1; i < C.length - 1; i++) {
    const [p, c, n] = [C[i - 1], C[i], C[i + 1]], a = [p[0] - c[0], p[1] - c[1]], b = [n[0] - c[0], n[1] - c[1]], la = hypot(...a), lb = hypot(...b), t = min(R, la * 0.5, lb * 0.5);
    for (let j = 0; j <= 12; j++) { const k = j / 12, A = [c[0] + a[0] / la * t, c[1] + a[1] / la * t], B = [c[0] + b[0] / lb * t, c[1] + b[1] / lb * t]; raw.push([0, 1].map((m) => (1 - k) ** 2 * A[m] + 2 * k * (1 - k) * c[m] + k * k * B[m])); }
  }
  raw.push(C.at(-1));
  const len = [0]; for (let i = 1; i < raw.length; i++) len.push(len[i - 1] + hypot(raw[i][0] - raw[i - 1][0], raw[i][1] - raw[i - 1][1]));
  const length = len.at(-1), n = Math.round(length / STEP), pts = [];
  for (let i = 0, j = 1; i <= n; i++) {
    const s = length * i / n; while (j < len.length - 1 && len[j] < s) j++; const u = (s - len[j - 1]) / (len[j] - len[j - 1] || 1);
    const a = 9, L = length - a - 7, w = 7, d = WALK - q.y, t = clamp(s - a, 0, L), g = d / (L - w);   // у ворот и у кольца ровно, между ними ровный уклон
    pts.push([mix(raw[j - 1][0], raw[j][0], u), q.y + BED + (t < w ? g * t * t / (2 * w) : t > L - w ? d - g * (L - t) ** 2 / (2 * w) : g * (t - w / 2)), mix(raw[j - 1][1], raw[j][1], u)]);
  }
  return { id: q.id, stop: q.i, pts, n, length };
});
// Точка хода: p — на BED выше пола, d — направление от ворот к кольцу
export function aditAt(A, s) {
  const f = clamp(s / A.length * A.n, 0, A.n - 1e-6), i = floor(f), u = f - i, a = A.pts[i], b = A.pts[i + 1], l = hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  return { p: a.map((v, k) => v + (b[k] - v) * u), d: a.map((v, k) => (b[k] - v) / l) };
}
// Крупная сетка по карте: в клетке — ближайшая точка ходов
const AC = 6, REACH = 7, AMAP = new Map();
ADITS.forEach((A, k) => A.pts.forEach((p, n) => { for (let j = floor((p[2] - REACH) / AC); j <= floor((p[2] + REACH) / AC); j++) for (let i = floor((p[0] - REACH) / AC); i <= floor((p[0] + REACH) / AC); i++) { const d = (p[0] - (i + 0.5) * AC) ** 2 + (p[2] - (j + 0.5) * AC) ** 2, c = j * 4096 + i, o = AMAP.get(c); if (!o || d < o.d) AMAP.set(c, { d, k, n }); } }));
const _near = { w: 0, y: 0, s: 0, A: null };
// Ближайшая точка хода: w — вбок, y — уровень пола + BED, s — метры от ворот. null — ходов рядом нет
export function nearAdit(x, z) {
  const c = AMAP.get(floor(z / AC) * 4096 + floor(x / AC)); if (!c) return null;
  const A = ADITS[c.k]; let best = 1e9;
  for (let q = max(0, c.n - 7); q < min(A.n, c.n + 7); q++) {
    const a = A.pts[q], b = A.pts[q + 1], dx = b[0] - a[0], dz = b[2] - a[2], u = clamp(((x - a[0]) * dx + (z - a[2]) * dz) / (dx * dx + dz * dz)), ex = x - a[0] - dx * u, ez = z - a[2] - dz * u, d = ex * ex + ez * ez;
    if (d < best) { best = d; _near.w = sign(ez * dx - ex * dz) * sqrt(d); _near.y = a[1] + (b[1] - a[1]) * u; _near.s = (q + u) / A.n * A.length; }
  }
  _near.A = A; return _near;
}
// ---------- сечения ----------
export const TW = 3.75;                                                          // ход: сколько можно отойти от оси вбок
export const tunnelFloor = (w, y) => y - BED + 0.21 * max(0, abs(w) - 2.4) ** 1.6;
export const tunnelRoof = (w, y) => y + 1.6 + 4.7 * sqrt(max(0, 1 - (w / 4.1) ** 2));
export const HEAD = 2;                                                            // ноги героя не ближе к верху туннеля
// большой туннель: w — вбок без раструба
export const bigRoof = (w) => RAIL_Y + 2.1 + 6.7 * sqrt(max(0, 1 - min(1, abs(w) / 6.6) ** 2.3));
export const WALKW = 6.2;
const hallRoof = (lx) => { const c = min(1, abs(lx) / 15) ** 1.39; return Y0 - 2 + 19 * (1 - c * c) ** 0.35; };
const vault = (d, r, h) => 1.3 + (h - 1.3) * sqrt(max(0, 1 - (d / r) ** 2));     // свод круглого хода над его полом
// ---------- шахта ----------
export const STAIR = { a0: 1.71, turn: TAU * 1.35, n: 44, r0: 3.2, r1: 5.72 };
const A1 = STAIR.a0 + STAIR.turn;                                                 // тут лестница приходит на верхний ярус
export const DECK = { a: A1 - 0.15, b: A1 + 1.5, r: 5.45, bridge: 0.72 };
const rel = (a) => ((a % TAU) + TAU) % TAU;
function shaftFloor(x, z, y) {
  const dx = x - SHAFT.x, dz = z - SHAFT.z, r = hypot(dx, dz);
  if (r > 8.35 || y > Y0 + 15.5) return undefined;
  const a = rel(atan2(dz, dx) - STAIR.a0); let f = Y0;
  const put = (h, thick) => { if (h <= y + 0.62) f = max(f, h); else if (h - thick < y + 1.55 && h > y + 0.62) f = undefined; };
  if (r > STAIR.r0 && r < STAIR.r1 + 0.2) for (let k = 0; k < 2; k++) {
    const u = (a + k * TAU) / STAIR.turn, i = Math.round(u * STAIR.n); if (i < 1 || u > 1.012) continue;
    const h = Y0 + i / STAIR.n * UP;
    if (r > STAIR.r1) { if (i > 3 && y > h - 0.4 && y < h + 1.1 && u < 0.985) return h + 1.1; continue; }   // перила
    put(h, 0.3); if (f === undefined) return f;
  }
  const inDeck = r > DECK.r && rel(atan2(dz, dx) - DECK.a) < DECK.b - DECK.a, onBridge = abs(dx) < DECK.bridge && dz < -CAGE.r + 0.1 && r < DECK.r + 0.2;
  if (inDeck || onBridge) put(YUP, r > 6.5 ? 1.2 : 0.35);
  return f;
}
// ---------- пол под точкой ----------
// Ворота: место перед створками снаружи считает lift.js вместе с полом пещеры
const N = STOPS.at(-1);
export const LIVE2 = { x: N.hole[0], z: N.wall[2] - 19.3, y: WALK };              // брошенный посёлок у северной остановки
export const PASSAGES = [   // прямые ходы между залами: ось, концы, полуширина, высота, пол
  { id: 'hall', ax: 'x', c: SHAFT.z, a: 126.6, b: 132.6, w: 1.45, h: 3.3, y: Y0 },
  { id: 'lift', ax: 'x', c: SHAFT.z, a: 148.4, b: 155.2, w: 1.45, h: 3.3, y: Y0 },
  { id: 'nook', ax: 'z', c: SHAFT.x, a: -27.4, b: -23.8, w: 1.3, h: 3.05, y: Y0 },
  { id: 'live', ax: 'z', c: SHAFT.x, a: -28, b: -23.8, w: 1.3, h: 3.05, y: YUP },
];
export const NOOK = { x: SHAFT.x, z: -30.2, r: 3.3, h: 4 };
export const liveBend = (lz) => 0.7 * sin(lz * 0.16);
// Лестницы зала: вдоль стен на галереи и вокруг столбов с платформы на мосты
export const FLIGHT = { z0: -17, z1: -4, x0: 11.9, x1: 14.3, n: 28, hole: -9.6 };
export const BRIDGES = [-22, 0, 22];
export const SPIRAL = [[-22, 1], [22, -1]].map(([z, d]) => ({ z: z + d * 4.6, d })), SP = { n: 27, turn: TAU * 0.985, r0: 0.62, r1: 3.3 };
const bridgeY = (lx) => HALL.up + 0.5 * max(0, 1 - (lx / 9.9) ** 2);
const perch = (h, top, edge) => (h > top - 0.45 && h < top + 1.05 ? top + 1.05 : edge);   // перила: через них не перешагнуть
function hallFloor(x, z, y) {
  const lx = HALL.x - x, lz = HALL.z - z, w = abs(lx), e = abs(lz), h = y - Y0;
  if (e > HALL.half || w > HALL.wall || y > hallRoof(lx)) return undefined;
  if (e > HALL.half - 1.6 && (w > 10 || h > 7)) return undefined;
  if (w > HALL.wall - ss(3.5, 7, h)) return undefined;                             // к своду стена сходится
  let f = w > HALL.side ? 0 : w > HALL.edge || e > HALL.ends ? -1.42 : 0;
  if (w < 1.05 && e > HALL.ends) f = max(-1.42, -0.284 * (1 + floor((e - HALL.ends) / 0.92)));   // ступени по концам платформы
  if (h < f - 0.9) return undefined;
  const put = (t, thick) => { if (t <= h + 0.62) f = max(f, t); else if (t - thick < h + 1.55) f = undefined; };
  // столб и ступени вокруг него
  if (w < 3.6) for (const q of SPIRAL) {
    const r = hypot(lx, lz - q.z); if (r > 3.45) continue;
    if (r < SP.r0) return 60;
    const a = atan2(lz - q.z, lx), u = 1 - rel(-q.d * PI / 2 - a) / SP.turn; if (u < -0.02) break;
    const t = min(SP.n, max(1, Math.round(u * SP.n))) / SP.n * HALL.up;
    if (r > 3.1) { if (t > 0.9 && t < HALL.up - 0.3 && h > t - 0.4 && h < t + 1.1) return Y0 + t + 1.1; break; }
    put(t, 0.3); if (f === undefined) return f; break;
  }
  // лестницы на галереи
  const F = FLIGHT, inFlight = w > F.x0 && w < F.x1 && lz > F.z0 && lz < F.z1;
  if (inFlight) put((floor((lz - F.z0) / (F.z1 - F.z0) * F.n) + 1) / F.n * HALL.up, 0.35);
  if (f === undefined) return f;
  // галереи и мосты
  const B = BRIDGES.find((b) => abs(lz - b) < 1.62);
  if (w > HALL.gal - 0.2) {
    const open = w > F.x0 && lz > F.hole && lz < F.z1;
    if (!open) { put(HALL.up, 0.5); if (f === undefined) return f; if (w < HALL.gal + 0.12 && (B === undefined || abs(lz - B) > 1.35)) { const p = perch(h, HALL.up, -9); if (p > 0) return Y0 + p; } if (abs(w - F.x0 + 0.1) < 0.14 && lz > F.hole && lz < F.z1 - 0.2 || (w > F.x0 && lz > F.hole - 0.2 && lz <= F.hole)) { const p = perch(h, HALL.up, -9); if (p > 0) return Y0 + p; } }
  } else if (B !== undefined) {
    const t = bridgeY(lx), side = abs(lz - B) > 1.38, gap = SPIRAL.some((q) => abs(q.z - B) < 5 && sign(lz - B) === q.d) && w < 1.5;
    if (side && !gap) { const p = perch(h, t, -9); if (p > 0) return Y0 + p; }
    if (!side || gap) { put(t, 0.4); if (f === undefined) return f; }
  }
  return Y0 + f;
}
const lived = (x, z, y, L, y0) => { const lx = x - L.x, lz = z - L.z, h = y - y0; return h > -1.5 && h < 3.7 && lz > -12.7 && lz < 15.4 && abs(lx - liveBend(lz)) < 2.4; };
export function roomFloor(x, z, y) {
  if (y < Y0 - 3.5 || y > Y0 + 18) return undefined;
  if (z > 30 && z < 80 && abs(x - LIVE2.x) < 4 && lived(x, z, y, LIVE2, LIVE2.y)) return LIVE2.y;
  if (x < 96 || x > 174 || z > 3 || z < -80) return undefined;
  const dy = y - Y0;
  if (x < HALL.x + HALL.wall) { const f = hallFloor(x, z, y); if (f !== undefined || x < 125) return f; }
  for (const p of PASSAGES) {
    const u = p.ax === 'x' ? x : z, d = abs((p.ax === 'x' ? z : x) - p.c);
    if (u > p.a && u < p.b && d < p.w && y > p.y - 1.2 && y < p.y + vault(d, p.w + 0.35, p.h)) return p.y;
  }
  if (hypot(x - SHAFT.x, z - SHAFT.z) < 8.35) return shaftFloor(x, z, y);
  if (hypot(x - LIFT_ROOM.x, z - LIFT_ROOM.z) < LIFT_ROOM.r - 0.75) return dy < LIFT_ROOM.h - 1.2 ? Y0 : undefined;
  if (dy < 5 && hypot(x - NOOK.x, z - NOOK.z) < NOOK.r - 0.5) return dy < NOOK.h - 0.6 ? Y0 : undefined;
  return lived(x, z, y, LIVE, YUP) ? YUP : undefined;
}
// Переезд у зала: доски через пути и ступеньки на обе тропы
export const CROSS = { lz: 8, half: 1.25 };
export const crossing = (u, lz) => (u.type === 'throatA' ? abs(lz + CROSS.lz) : u.type === 'throatB' ? abs(lz - CROSS.lz) : 9) < CROSS.half;
// Большой туннель и двери остановок в его стене
export function ringFloor(x, z, y) {
  if (y < RAIL_Y - 1.5 || y > RAIL_Y + 9) return undefined;
  const n = nearRing(x, z); if (!n || n.u.type === 'hall') return undefined;
  const k = flare(n.u, n.lz), w = max(0, abs(n.lx) - k), side = n.lx > 0;
  if (w > WALKW) {
    if (!side || n.u.type !== 'stop') return undefined;
    const d = abs(n.lz); return d < 1.7 && n.lx < 10.8 && y < WALK + vault(d, 2.05, 3.7) ? WALK : undefined;
  }
  if (y > bigRoof(w)) return undefined;
  if (w > 4.52) return y > WALK - 1.6 ? WALK : undefined;
  if (crossing(n.u, n.lz)) return RAIL_Y + (w > 4.1 ? 0.33 : 0.03);
  return RAIL_Y - BED;
}
export function aditFloor(x, z, y) {
  const n = nearAdit(x, z); if (!n || abs(n.w) > TW || n.s <= 0 || n.s >= n.A.length) return undefined;
  const end = n.s, w = abs(n.w);
  if (end < 3.6 && w > 2.6) return undefined;                                     // проём ворот уже хода
  if (n.A.length - n.s < 0.5 && w > 1.7) return undefined;
  const f = tunnelFloor(n.w, n.y) + (end < 6 ? 0.1 * (1 - ss(2, 6, end)) : 0);
  return y > f - 1.4 && y < tunnelRoof(n.w, n.y) ? f : undefined;
}
// Пол метро; undefined — здесь порода
export function stationFloor(x, z, y) {
  if (y > YMAX || y < YMIN || x < -240 || x > 190 || z < -350 || z > 97) return undefined;
  return roomFloor(x, z, y) ?? ringFloor(x, z, y) ?? aditFloor(x, z, y);
}
// Залы без туннеля: там над поездом высоко, и на крышах вагонов стоять можно
export const roomAt = (x, z, y) => roomFloor(x, z, y) !== undefined;
// Можно ли стоять здесь ногам: голова не выше свода. Крыши вагонов в туннель не проходят
export function tunnelAt(x, z, y) {
  const n = nearRing(x, z);
  if (n && n.u.type !== 'hall') { const w = max(0, abs(n.lx) - flare(n.u, n.lz)); if (w <= WALKW + 0.05 ? y < bigRoof(w) - HEAD && y > RAIL_Y - 2 : ringFloor(x, z, y + 0.3) !== undefined) return true; }
  const a = nearAdit(x, z);
  return !!a && abs(a.w) < TW + 0.1 && y < tunnelRoof(a.w, a.y) - HEAD && aditFloor(x, z, max(y + 0.3, a.y - 1.5)) !== undefined;
}
export const inStation = (x, z, y) => stationFloor(x, z, y) !== undefined;
// Ворота: k — масштаб, (ox, oz) — наружу, в пещеру
export const GATES = ADITS.map((A) => { const q = aditAt(A, 0), l = hypot(q.d[0], q.d[2]), ox = -q.d[0] / l, oz = -q.d[2] / l; return { id: A.id, stop: A.stop, x: q.p[0], z: q.p[2], y: q.p[1] - BED, k: 0.95, ox, oz }; });
// Место точки у ворот: u — наружу, w — вбок, h — вверх, всё в размере модели
export const gateAt = (g, x, y, z) => { const dx = x - g.x, dz = z - g.z; return [(dx * g.ox + dz * g.oz) / g.k, (dx * g.oz - dz * g.ox) / g.k, (y - g.y) / g.k]; };
export const gateOut = (g, u, w) => [g.x + (g.ox * u + g.oz * w) * g.k, g.z + (g.oz * u - g.ox * w) * g.k];
// Стенку пещеры в проёмах ворот не рисуем (cave.js): там начинаются ходы метро
export function inGateMouth(x, y, z) {
  if (y > YMAX || y < YMIN) return false;
  for (const g of GATES) {
    if (abs(x - g.x) > 15 || abs(z - g.z) > 15) continue;
    const [u, w, h] = gateAt(g, x, y, z);
    if (u < 3.4 && u > -14 && abs(w) < 4.4 && h > (u > 0 ? 0.05 : -1.5) && h < 1.8 + 5.2 * sqrt(1 - (w / 4.4) ** 2)) return true;
  }
  return false;
}
// ---------- поезд ----------
// Три вагона на одной нитке: s — середина локомотива, дальше назад
export const CARS = [{ id: 'loco', back: 0, half: 10, doors: [-5.3], floor: 1.46 }, { id: 'cargo', back: 19.4, half: 8, doors: [], floor: 1.37 }, { id: 'cabin', back: 36.8, half: 8, doors: [30.2 - 36.8], floor: 1.46 }];
export const TRAIN = { w: 1.75, bogie: 0.62 };
// ---------- добыча ----------
// Сундуки (c) и кувшины (b): место, поворот, размер. car — едет в грузовом вагоне, координаты от его середины
const onAdit = (A, s, w, k) => { const { p, d } = aditAt(A, s), l = hypot(d[0], d[2]), y = aditAt(A, s).p[1]; return [p[0] - d[2] / l * w, tunnelFloor(w, y), p[2] + d[0] / l * w, atan2(d[2] * sign(w), -d[0] * sign(w)), k]; };
const onHall = ([x, z, a, s, y = 0]) => [HALL.x - x, Y0 + 0.02 + y, HALL.z - z, a + PI, s], onShaft = ([x, y, z, a, s]) => [SHAFT.x + x, Y0 + y, SHAFT.z + z, a, s];
const niche = (i, z, s) => [LIVE.x + liveBend(z) + s * 3.95, YUP + 0.32, LIVE.z + z - 0.35, -s * PI / 2, 0.95], dk = A1 + 1.25;
export const LOOT = [
  ...[[2.6, -11, -1.2, 1.2], [-2.8, 13, 1.4, 1.1], [2.4, 31, -1.9, 1.25], [-12.6, 27.5, 1.57, 1.2, 7], [12.8, 13, -1.57, 1.1, 7], [12.6, -33, -1.57, 1.15]].map((q, i) => ({ key: 'h' + i, at: onHall(q) })),
  ...ADITS.flatMap((A, i) => [0.36, 0.7].map((t, j) => ({ key: 'a' + i + j, at: onAdit(A, A.length * t, j ? -2.9 : 2.9, 1.1) }))),
  ...[[-5.4, 1, 1], [3, -1, 1], [8.6, 1, 1]].map(([z, s], i) => ({ key: 'p' + i, rich: true, at: [LIVE2.x + liveBend(z) + s * 1.9, LIVE2.y, LIVE2.z + z, -s * PI / 2, 1.15] })),
  { key: 's0', at: onShaft([-4.7, 0.02, 5.9, 2.4, 1.2]) }, { key: 's1', at: onShaft([cos(dk) * 7.6, UP, sin(dk) * 7.6, -PI / 2 - dk, 1.05]) },
  { key: 'l0', at: niche(2, -5.4, 1) }, { key: 'l1', at: niche(5, 3, -1) }, { key: 'l2', at: niche(8, 11.4, 1) },
  { key: 'n0', rich: true, at: [NOOK.x - 1.35, Y0, NOOK.z - 1.75, 0.45, 1.25] }, { key: 'n1', rich: true, at: [NOOK.x + 1.35, Y0, NOOK.z - 1.75, -0.45, 1.25] },
  { key: 'd0', at: [LIFT_ROOM.x + 4.6, Y0, LIFT_ROOM.z - 5.2, -0.72, 1.1] },
  { key: 'w0', car: 1, at: [-0.72, 1.38, -6.1, 0.2, 1] }, { key: 'w1', car: 1, at: [-0.65, 1.38, 0.6, 0.1, 1.05] },
].map((q, i) => ({ ...q, crate: true, tint: i % 2 }));
export const JARS = [
  ...[[-2.9, -10.5, 0, 1.2], [-2.3, -9.7, 1, 0.9], [2.9, 12, 2, 1.1], [-3, 30, 3, 1.1], [-12.5, -30, 0, 1.2], [13, 20, 1, 1.1, 7], [-12.9, -14, 2, 1, 7]].map((q, i) => ({ key: 'hj' + i, at: onHall(q) })),
  { key: 'sj0', at: onShaft([-6, 0, 5, 0, 1.2]) }, { key: 'sj1', at: onShaft([-3.3, 0, 7, 1, 0.95]) },
  { key: 'lj0', at: [LIVE.x - 2.35, YUP, LIVE.z - 11.6, 0, 1.05] }, { key: 'lj1', at: [LIVE.x + 1.3, YUP, LIVE.z - 12.3, 1, 0.9] },
  { key: 'nj0', at: [NOOK.x + 2.5, Y0, NOOK.z + 0.3, 0, 1.15] }, { key: 'nj1', at: [NOOK.x - 2.5, Y0, NOOK.z + 0.1, 1, 0.9] },
  ...ADITS.map((A, i) => ({ key: 'aj' + i, at: onAdit(A, A.length * 0.55, -2.9, 1.1) })), { key: 'pj0', at: [LIVE2.x - 2.2, LIVE2.y, LIVE2.z - 11.6, 0, 1.05] }, { key: 'pj1', at: [LIVE2.x + 1.6, LIVE2.y, LIVE2.z + 13.4, 1, 1] },
  { key: 'dj0', at: [LIFT_ROOM.x + 5.6, Y0, LIFT_ROOM.z - 3.6, 0, 1.15] },
  { key: 'wj0', car: 1, at: [0.85, 1.38, -4.4, 0, 1.1] }, { key: 'wj1', car: 1, at: [0.9, 1.38, 1.6, 1, 1] }, { key: 'wj2', car: 1, at: [-0.8, 1.38, 5.9, 2, 1.2] },
].map((q, i) => ({ ...q, tint: i % 2 }));
