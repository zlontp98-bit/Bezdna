// План станции «внутри древнего зверя» на −240 м: залы, путь поезда, полы и своды.
// Только числа и чистые функции: план читают и воркер пещеры, и рисунок, и проверки.
//
//   круглый зал с главным подъёмником → шахта с лестницей и клетью-фонарём → платформа
//   жилой этаж — наверху шахты; путь поезда — от западных ворот через зал к восточным.
const { hypot, sin, cos, abs, max, min, sqrt, sign, floor, PI, atan2 } = Math, TAU = PI * 2;
export const mix = (a, b, t) => a + (b - a) * t;
export const clamp = (x, a = 0, b = 1) => max(a, min(b, x));
export const ss = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

export const Y0 = -240, UP = 9.6, YUP = Y0 + UP, RAIL_Y = Y0 - 1.1, BED = 0.32;   // BED — насколько ложе ниже рельса
export const LIFT_ROOM = { x: 163, z: -16, r: 9, h: 9.5 };                       // зал главного подъёмника
export const SHAFT = { x: 140.6, z: -16, r: 8.75, h: 17 };
export const HALL = { x: 117.5, z: -38.5, half: 40, door: -22.5 };               // x, z — середина; зал повёрнут: местный x = HALL.x − x
export const LIVE = { x: 140.6, z: -42.9, half: 16 };                            // нора: вдоль z, вход с юга, очаг на севере
export const CAGE = { r: 1.55, y0: Y0 + 0.4, y1: YUP + 0.02 };

// ---------- путь поезда ----------
const R = 28;
const CORNERS = [[-40, -231], [18, -231], [62, 34], [115.35, 34], [115.35, -112], [190, -140], [190, -201.6], [111, -201.6]];
export const STEP = 2;
export const LINE = (() => {
  const raw = [CORNERS[0]];
  for (let i = 1; i < CORNERS.length - 1; i++) {
    const [p, c, n] = [CORNERS[i - 1], CORNERS[i], CORNERS[i + 1]], a = [p[0] - c[0], p[1] - c[1]], b = [n[0] - c[0], n[1] - c[1]], la = hypot(...a), lb = hypot(...b);
    for (const q of [a, b]) { const l = hypot(...q); q[0] /= l; q[1] /= l; }
    const half = Math.acos(clamp(a[0] * b[0] + a[1] * b[1], -1, 1)) / 2, t = R / Math.tan(half);
    if (t > la || t > lb) throw new Error('поворот пути не помещается: ' + i);
    const m = [a[0] + b[0], a[1] + b[1]], lm = hypot(...m), d = R / sin(half), o = [c[0] + m[0] / lm * d, c[1] + m[1] / lm * d];
    const s = [c[0] + a[0] * t, c[1] + a[1] * t], e = [c[0] + b[0] * t, c[1] + b[1] * t], a0 = atan2(s[1] - o[1], s[0] - o[0]); let da = atan2(e[1] - o[1], e[0] - o[0]) - a0;
    while (da > PI) da -= TAU; while (da < -PI) da += TAU;
    const k = Math.ceil(abs(da) * R / 0.5); for (let j = 0; j <= k; j++) raw.push([o[0] + cos(a0 + da * j / k) * R, o[1] + sin(a0 + da * j / k) * R]);
  }
  raw.push(CORNERS.at(-1));
  const len = [0]; for (let i = 1; i < raw.length; i++) len.push(len[i - 1] + hypot(raw[i][0] - raw[i - 1][0], raw[i][1] - raw[i - 1][1]));
  const total = len.at(-1), n = Math.round(total / STEP), pts = [];
  for (let i = 0, j = 1; i <= n; i++) { const s = total * i / n; while (j < len.length - 1 && len[j] < s) j++; const u = (s - len[j - 1]) / (len[j] - len[j - 1] || 1); pts.push([mix(raw[j - 1][0], raw[j][0], u), 0, mix(raw[j - 1][1], raw[j][1], u)]); }
  return { pts, length: total, n };
})();
const along = (test) => { for (let i = 0; i <= LINE.n; i++) if (test(LINE.pts[i])) return i * LINE.length / LINE.n; };
export const GATE_W = { s: 40 - 29, x: -29, z: -231 }, GATE_E = { s: LINE.length - (126 - 111), x: 126, z: -201.6 };
const endAt = (z) => { const s = along((p) => p[0] > 115 && p[2] < z), i = Math.round(s * LINE.n / LINE.length); return s - (z - LINE.pts[i][2]); };   // у зала путь прямой, вдоль −z
export const HALL_S = { a: endAt(HALL.z + HALL.half), b: endAt(HALL.z - HALL.half) };
const WEST_Y = -233.45, EAST_Y = -225.9;
const heightOn = (s) => {
  if (s < HALL_S.a) return mix(WEST_Y, RAIL_Y, ss(GATE_W.s + 16, HALL_S.a - 60, s));
  const a = HALL_S.b + 4, b = GATE_E.s - 14, L = b - a, w = 26, g = (EAST_Y - RAIL_Y) / (L - w), t = clamp(s - a, 0, L);   // ровный подъём с плавными концами
  return RAIL_Y + (t < w ? g * t * t / (2 * w) : t > L - w ? g * (L - w) - g * (L - t) ** 2 / (2 * w) : g * (t - w / 2));
};
LINE.pts.forEach((p, i) => { p[1] = heightOn(i * LINE.length / LINE.n); });
export function railAt(s) {
  const f = clamp(s / LINE.length * LINE.n, 0, LINE.n - 1e-6), i = floor(f), u = f - i, a = LINE.pts[i], b = LINE.pts[i + 1], l = hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  return { p: a.map((v, k) => v + (b[k] - v) * u), d: a.map((v, k) => (b[k] - v) / l) };
}

// ---------- поиск места на пути ----------
// Крупная сетка по карте: в клетке — номер ближайшей точки пути (или −1, если путь далеко)
const GC = 6, REACH = 7, GX0 = min(...LINE.pts.map((p) => p[0])) - REACH, GZ0 = min(...LINE.pts.map((p) => p[2])) - REACH;
const GW = Math.ceil((max(...LINE.pts.map((p) => p[0])) + REACH - GX0) / GC), GH = Math.ceil((max(...LINE.pts.map((p) => p[2])) + REACH - GZ0) / GC);
const NEAR = new Int16Array(GW * GH).fill(-1);
for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) {
  const x = GX0 + (i + 0.5) * GC, z = GZ0 + (j + 0.5) * GC; let best = (REACH + GC * 0.71) ** 2;
  LINE.pts.forEach((p, n) => { const d = (p[0] - x) ** 2 + (p[2] - z) ** 2; if (d < best) { best = d; NEAR[j * GW + i] = n; } });
}
const _near = { w: 0, y: 0, s: 0 };
// Ближайшая точка пути: w — вбок (со знаком, вправо по ходу), y — верх рельса, s — метры пути. null — путь далеко
export function nearLine(x, z) {
  const i = floor((x - GX0) / GC), j = floor((z - GZ0) / GC);
  if (i < 0 || j < 0 || i >= GW || j >= GH) return null;
  const c = NEAR[j * GW + i]; if (c < 0) return null;
  let best = 1e9;
  for (let q = max(0, c - 4); q < min(LINE.n, c + 4); q++) {
    const a = LINE.pts[q], b = LINE.pts[q + 1], dx = b[0] - a[0], dz = b[2] - a[2], u = clamp(((x - a[0]) * dx + (z - a[2]) * dz) / (dx * dx + dz * dz)), ex = x - a[0] - dx * u, ez = z - a[2] - dz * u, d = ex * ex + ez * ez;
    if (d < best) { best = d; _near.w = sign(ez * dx - ex * dz) * sqrt(d); _near.y = a[1] + (b[1] - a[1]) * u; _near.s = (q + u) / LINE.n * LINE.length; }
  }
  return _near;
}
// ---------- сечения ----------
export const TW = 3.75;                                                          // туннель: сколько можно отойти от оси вбок
export const tunnelFloor = (w, y) => y - BED + 0.21 * max(0, abs(w) - 2.4) ** 1.6;
export const tunnelRoof = (w, y) => y + 1.6 + 4.7 * sqrt(max(0, 1 - (w / 4.1) ** 2));
export const HEAD = 2;                                                            // ноги героя не ближе к верху туннеля
const hallRoof = (lx) => { const c = min(1, abs(lx + 0.4) / 13.4) ** 1.25; return Y0 - 2.3 + 15.5 * (1 - c * c) ** 0.36; };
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
export const PASSAGES = [   // прямые ходы между залами: ось, концы, полуширина, высота, пол
  { id: 'hall', ax: 'x', c: SHAFT.z, a: 127.6, b: 132.6, w: 1.45, h: 3.3, y: Y0 },
  { id: 'lift', ax: 'x', c: SHAFT.z, a: 148.4, b: 155.2, w: 1.45, h: 3.3, y: Y0 },
  { id: 'nook', ax: 'z', c: SHAFT.x, a: -27.4, b: -23.8, w: 1.3, h: 3.05, y: Y0 },
  { id: 'live', ax: 'z', c: SHAFT.x, a: -28, b: -23.8, w: 1.3, h: 3.05, y: YUP },
];
export const NOOK = { x: SHAFT.x, z: -30.2, r: 3.3, h: 4 };
export const liveBend = (lz) => 0.7 * sin(lz * 0.16);
export function roomFloor(x, z, y) {
  if (z > 3 || z < -80 || y < Y0 - 3 || y > Y0 + 16) return undefined;
  const dy = y - Y0;
  if (x < HALL.x + 11.4) {                                                        // платформа и пути
    const lx = HALL.x - x, lz = HALL.z - z;
    if (abs(lz) > HALL.half - 0.4 || y > hallRoof(lx) || lx > 10.9 || lx < -11.4) { if (!(lx < -10 && lz > 0)) return undefined; }
    else if (lx > -2.2 && lx < -0.1 && abs(lz) > 35.4) { const h = max(Y0 - 1.42, Y0 - 0.284 * (1 + floor((abs(lz) - 35.4) / 0.92))); return y > h - 0.9 ? h : undefined; }   // ступени по концам платформы
    else if (lx < -0.02) { if (lx > -10.8) { if (y > Y0 - 0.65) return Y0; return lx > -0.12 ? Y0 : undefined; } }
    else return Y0 - 1.42 + 1.2 * max(0, (lx - 10.4) / 2.6) ** 2;
  }
  for (const p of PASSAGES) {
    const u = p.ax === 'x' ? x : z, d = abs((p.ax === 'x' ? z : x) - p.c);
    if (u > p.a && u < p.b && d < p.w && y > p.y - 1.2 && y < p.y + vault(d, p.w + 0.35, p.h)) return p.y;
  }
  if (hypot(x - SHAFT.x, z - SHAFT.z) < 8.35) return shaftFloor(x, z, y);
  if (hypot(x - LIFT_ROOM.x, z - LIFT_ROOM.z) < LIFT_ROOM.r - 0.75) return dy < LIFT_ROOM.h - 1.2 ? Y0 : undefined;
  if (dy < 5 && hypot(x - NOOK.x, z - NOOK.z) < NOOK.r - 0.5) return dy < NOOK.h - 0.6 ? Y0 : undefined;
  const lx = x - LIVE.x, lz = z - LIVE.z;
  if (dy > UP - 1.5 && dy < UP + 3.7 && lz > -12.7 && lz < 15.4 && abs(lx - liveBend(lz)) < 2.4) return YUP;
  return undefined;
}
export function lineFloor(x, z, y) {
  if (y > -217 || y < Y0 - 3) return undefined;
  const n = nearLine(x, z);
  if (!n || abs(n.w) > TW || n.s < GATE_W.s || n.s > GATE_E.s) return undefined;
  if (abs(z - HALL.z) < HALL.half - 0.6 && x > 105) return undefined;
  const end = min(n.s - GATE_W.s, GATE_E.s - n.s), w = abs(n.w);
  if (end < 3.6 && w > 2.6) return undefined;                                     // проём ворот уже туннеля
  const f = tunnelFloor(n.w, n.y) + (end < 6 ? 0.1 * (1 - ss(2, 6, end)) : 0);
  return y > f - 1.4 && y < tunnelRoof(n.w, n.y) ? f : undefined;
}
// Пол станции и туннеля; undefined — здесь порода
export function stationFloor(x, z, y) {
  if (y > -217 || y < Y0 - 3) return undefined;
  const f = x > 105 && z > -80 && z < 3 ? roomFloor(x, z, y) : undefined;
  return f !== undefined ? f : lineFloor(x, z, y);
}
// Залы без туннеля: там над поездом высоко, и на крышах вагонов стоять можно
export const roomAt = (x, z, y) => x > 105 && z > -80 && z < 3 && roomFloor(x, z, y) !== undefined;
export const inStation = (x, z, y) => stationFloor(x, z, y) !== undefined;
// Стенку пещеры в проёмах ворот не рисуем (cave.js): там начинаются ходы станции
export const GATES = [GATE_W, GATE_E].map((g) => ({ ...g, y: nearLine(g.x, g.z).y - 0.21, k: 0.95 }));   // наружу обе смотрят на −x
export function inGateMouth(x, y, z) {
  if (y > -215 || y < Y0 - 2) return false;
  for (const g of GATES) {
    const w = (z - g.z) / g.k, u = (g.x - x) / g.k, h = (y - g.y) / g.k;          // u — наружу
    if (u < 3.4 && u > -14 && abs(w) < 4.4 && h > (u > 0 ? 0.05 : -1.5) && h < 1.8 + 5.2 * sqrt(1 - (w / 4.4) ** 2)) return true;
  }
  return false;
}
// ---------- поезд ----------
// Три вагона на одной нитке: s — середина локомотива, дальше назад
export const CARS = [{ id: 'loco', back: 0, half: 10, doors: [-5.3], floor: 1.46 }, { id: 'cargo', back: 19.4, half: 8, doors: [], floor: 1.37 }, { id: 'cabin', back: 36.8, half: 8, doors: [30.2 - 36.8], floor: 1.46 }];
export const TRAIN = { min: GATE_W.s + 54, max: GATE_E.s - 22, stop: (HALL_S.a + HALL_S.b) / 2 + 17.4, w: 1.75, bogie: 0.62 };
// ---------- добыча ----------
// Сундуки (c) и кувшины (b): место, поворот, размер. car — едет в грузовом вагоне, координаты от его середины
const onHall = ([x, z, a, s]) => [HALL.x - x, Y0 + 0.02, HALL.z - z, a + PI, s], onShaft = ([x, y, z, a, s]) => [SHAFT.x + x, Y0 + y, SHAFT.z + z, a, s];
const niche = (i, z, s) => [LIVE.x + liveBend(z) + s * 3.95, YUP + 0.32, LIVE.z + z - 0.35, -s * PI / 2, 0.95], dk = A1 + 1.25;
export const LOOT = [
  ...[[-7.8, -9, 1.2, 1.05], [-8, 20, 1.3, 1.2], [-7.5, 9.5, 2, 1]].map((q, i) => ({ key: 'h' + i, at: onHall(q) })),
  { key: 's0', at: onShaft([-4.7, 0.02, 5.9, 2.4, 1.2]) }, { key: 's1', at: onShaft([cos(dk) * 7.6, UP, sin(dk) * 7.6, -PI / 2 - dk, 1.05]) },
  { key: 'l0', at: niche(2, -5.4, 1) }, { key: 'l1', at: niche(5, 3, -1) }, { key: 'l2', at: niche(8, 11.4, 1) },
  { key: 'n0', rich: true, at: [NOOK.x - 1.35, Y0, NOOK.z - 1.75, 0.45, 1.25] }, { key: 'n1', rich: true, at: [NOOK.x + 1.35, Y0, NOOK.z - 1.75, -0.45, 1.25] },
  { key: 'd0', at: [LIFT_ROOM.x + 4.6, Y0, LIFT_ROOM.z - 5.2, -0.72, 1.1] },
  { key: 'w0', car: 1, at: [-0.72, 1.38, -6.1, 0.2, 1] }, { key: 'w1', car: 1, at: [-0.65, 1.38, 0.6, 0.1, 1.05] },
].map((q, i) => ({ ...q, crate: true, tint: i % 2 }));
export const JARS = [
  ...[[-8.9, -8, 0, 1.1], [-8.35, -7, 1, 0.8], [-8.8, 10.7, 2, 1.2], [-6.9, 21.1, 3, 0.95]].map((q, i) => ({ key: 'hj' + i, at: onHall(q) })),
  { key: 'sj0', at: onShaft([-6, 0, 5, 0, 1.2]) }, { key: 'sj1', at: onShaft([-3.3, 0, 7, 1, 0.95]) },
  { key: 'lj0', at: [LIVE.x - 2.35, YUP, LIVE.z - 11.6, 0, 1.05] }, { key: 'lj1', at: [LIVE.x + 1.3, YUP, LIVE.z - 12.3, 1, 0.9] },
  { key: 'nj0', at: [NOOK.x + 2.5, Y0, NOOK.z + 0.3, 0, 1.15] }, { key: 'nj1', at: [NOOK.x - 2.5, Y0, NOOK.z + 0.1, 1, 0.9] },
  { key: 'dj0', at: [LIFT_ROOM.x + 5.6, Y0, LIFT_ROOM.z - 3.6, 0, 1.15] },
  { key: 'wj0', car: 1, at: [0.85, 1.38, -4.4, 0, 1.1] }, { key: 'wj1', car: 1, at: [0.9, 1.38, 1.6, 1, 1] }, { key: 'wj2', car: 1, at: [-0.8, 1.38, 5.9, 2, 1.2] },
].map((q, i) => ({ ...q, tint: i % 2 }));
