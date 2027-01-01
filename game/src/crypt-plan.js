// План данжа у луча: заброшенные комнаты полумесяцем под террасами долины, в два этажа. Только числа и чистые функции.
//
//   три входа в скалах террас → лестницы вниз → верхний ярус; четвёртый вход выше — через шахту с лестницей и клетью
//   ярусы связаны шахтой посередине и двумя башнями с лестницей по концам полумесяца
import { mix, clamp, ss } from './station-plan.js';
const { hypot, sin, cos, abs, max, min, sqrt, floor, round, PI, atan2, ceil } = Math, TAU = PI * 2;
export const C = { x: 452, z: -205, y: -526 };                                    // луч и пол поляны
export const UP = C.y - 5, LOW = UP - 9.6, FLOORS = [LOW, UP];
export const R = 216, STEP = 8.05 * PI / 180, A0 = -11.5 * PI / 180, N = 17;       // комнаты 0…16, по концам башни −1 и 17
export const PITCH = 2 * R * sin(STEP / 2), RR = 7, PW = 1.35, PH = 3.5;          // шаг, радиус комнаты, полуширина и высота хода
export const angle = (i) => A0 + i * STEP;
export const centre = (i, r = R) => [C.x + cos(angle(i)) * r, C.z + sin(angle(i)) * r];
// Что где: ярус → вид комнаты. gate — сюда приходит лестница снаружи, hub — ход к шахте, shrine — с тайником
export const KINDS = [
  ['fall', 'store', 'feast', 'shrine', 'fall', 'sleep', 'shrine', 'hub', 'feast', 'sleep', 'shrine', 'store', 'fall', 'feast', 'shrine', 'sleep', 'fall'],
  ['gate', 'sleep', 'shrine', 'store', 'shrine', 'feast', 'fall', 'hub', 'sleep', 'store', 'feast', 'gate', 'shrine', 'sleep', 'fall', 'store', 'gate'],
];
export const SPINS = [-1, N];
export const WELL = { i: 7, r: 253, x: centre(7, 253)[0], z: centre(7, 253)[1] };
export const VAULT = { r: R + 16.5, rad: 4, h: 4.6 };
// Витая лестница: край и стена, площадка у двери ±land
export const HELIX = { r0: 4.5, r1: 6.55, land: 0.34, rise: 0.3, wall: 7 };
// Входы: M — место проёма (от луча r0), y — земля перед ним, u — метры внутрь скалы
export const MOUTHS = [{ id: 'east', i: 0, r0: 185, y: 4.35 }, { id: 'south', i: 11, r0: 185, y: 3.75 }, { id: 'west', i: 16, r0: 189, y: 4.95, off: 1.8 }, { id: 'top', i: 7, r0: 234, y: 14.6 }].map((m) => {
  // off — на сколько проём сдвинут вдоль дуги от глыб; ось идёт от него прямо к двери комнаты
  const a = angle(m.i), top = m.id === 'top', o = m.off || 0, x = C.x + cos(a) * m.r0 - sin(a) * o, z = C.z + sin(a) * m.r0 + cos(a) * o, [dx, dz] = centre(m.i, top ? WELL.r - HELIX.wall : R - RR), l = hypot(dx - x, dz - z);
  return { ...m, top, a, y: C.y + m.y, x, z, fx: (dx - x) / l, fz: (dz - z) / l, end: top ? WELL.r - m.r0 - 6.4 : R - RR - m.r0 + 0.6, s0: 6.5, s1: R - RR - m.r0 - 1 };
});
export const TOP = MOUTHS[3].y;
// ---------- винтовые лестницы ----------
// Ярусы, сколько оборотов между ними; у двери (угол door) — ровная площадка ±LAND
const helix = (x, z, door, levels, turns, deck) => ({ x, z, door, levels, turns, deck });
export const TURRETS = [
  ...SPINS.map((i) => { const [x, z] = centre(i), [a, b] = centre(i < 0 ? 0 : N - 1); return { ...helix(x, z, atan2(b - z, a - x), [LOW, UP], [1], false), i, h: 15.6 }; }),
  { ...helix(WELL.x, WELL.z, angle(WELL.i) + PI, [LOW, UP, TOP], [1, 2], true), i: 'well', h: TOP - LOW + 7 },
];
export const CAGE = { r: 1.55 };
const rel = (a) => ((a % TAU) + TAU) % TAU;
// Высота ступени на витке: k — пролёт, th — сколько прошли от двери (с оборотами)
export function stepY(H, k, th) {
  const t = clamp((th - HELIX.land) / (TAU * H.turns[k] - 2 * HELIX.land)), rise = H.levels[k + 1] - H.levels[k], n = round(rise / HELIX.rise);
  return H.levels[k] + ceil(t * n - 1e-6) / n * rise;
}
function helixFloor(H, x, z, y) {
  const dx = x - H.x, dz = z - H.z, r = hypot(dx, dz), base = H.levels[0];
  if (r > HELIX.r1 || y > base + H.h - 1 || y < base - 1.3) return undefined;
  const th = rel(atan2(dz, dx) - H.door), c = cos(th) * r, w = abs(sin(th) * r); let f = base;
  const put = (h, thick) => { if (h <= y + 0.62) f = max(f, h); else if (h - thick < y + 1.55) f = undefined; };
  const gap = H.deck && w < 1 && c > 0;                                           // мостик к клети
  // последний виток на ладонь длиннее: площадка верхней двери кончается за ней
  if (r > HELIX.r0) for (let k = 0; k < H.turns.length; k++) for (let m = 0; m <= H.turns[k]; m++) {
    if (m === H.turns[k] && (k < H.turns.length - 1 || th > HELIX.land)) continue;
    const h = stepY(H, k, th + m * TAU); if (h <= base + 0.01) continue;
    if (r < HELIX.r0 + 0.2 && !(gap && H.levels.includes(h))) { if (h > base + 1 && y > h - 0.4 && y < h + 1.05) return h + 1.05; continue; }   // перила
    put(h, 0.35); if (f === undefined) return f;
  }
  else if (gap && r > CAGE.r - 0.1) for (const h of H.levels) { if (h === base) continue; if (w > 0.86 && y > h - 0.4 && y < h + 1.05) return h + 1.05; put(h, 0.35); if (f === undefined) return f; }
  return f;
}
// ---------- комнаты и ходы ----------
export const dome = (r, h, rad) => 2 + (h - 2) * sqrt(max(0, 1 - (r / rad) ** 2.4));   // свод комнаты над полом
export const HEIGHT = { gate: 6, sleep: 5.6, feast: 6.2, store: 5.6, shrine: 6.4, hub: 6, fall: 6, vault: VAULT.h };
const arch = (w) => 1.5 + (PH - 1.5) * sqrt(max(0, 1 - (w / (PW + 0.3)) ** 2));
// Лестница от проёма: u — метры внутрь
export function stairY(m, u) {
  if (m.top || u < m.s0) return m.y;
  const n = round((m.y - UP) / 0.3), t = clamp((u - m.s0) / (m.s1 - m.s0)); return m.y - floor(t * n + 1e-6) / n * (m.y - UP);
}
const _m = { m: null, u: 0, w: 0 };
export function atMouth(x, z, pad = 0) {
  for (const m of MOUTHS) {
    const dx = x - m.x, dz = z - m.z; if (abs(dx) > 32 || abs(dz) > 32) continue;
    const u = dx * m.fx + dz * m.fz, w = dz * m.fx - dx * m.fz;
    if (u > -6 - pad && u < m.end && abs(w) < 7 + pad) { _m.m = m; _m.u = u; _m.w = w; return _m; }
  }
  return null;
}
export const MW = 1.7, MH = 3.7;                                                  // проём: полуширина и высота
export const mouthRoof = (w) => 1.7 + (MH - 1.7) * sqrt(max(0, 1 - (w / 2.05) ** 2));
// Толща, вынутая у входа: так решают и физика, и вырез в сетке долины
// Потолок лестницы — ровный скат: пол под ним идёт ступенями
export const mouthTop = (m, u) => (m.top ? m.y : mix(m.y, UP, clamp((u - m.s0) / (m.s1 - m.s0))));
// Толща, вынутая у входа: по ней режем сетку долины (underworld.js)
export const inMouth = (q, y) => q.u > 1.3 && abs(q.w) < 2.25 && y > q.m.y - 0.1 && y < mouthTop(q.m, q.u) + mouthRoof(min(2, abs(q.w))) + 0.25;
function mouthFloor(x, z, y) {
  const q = atMouth(x, z); if (!q || q.u < 1.2 || abs(q.w) > MW) return undefined;
  const f = stairY(q.m, q.u); return y > f - 1.4 && y < mouthTop(q.m, q.u) + mouthRoof(q.w) ? f : undefined;
}
const pass = (dx, dz, i) => {                                                     // ход от комнаты i к i+1: ось — хорда
  const a = angle(i + 0.5), rm = R * cos(STEP / 2), lx = dx * cos(a) + dz * sin(a) - rm, lz = dz * cos(a) - dx * sin(a);
  return abs(lx) < PW && abs(lz) < PITCH / 2 ? abs(lx) : -1;
};
export function cryptFloor(x, z, y) {
  const dx = x - C.x, dz = z - C.z, r = hypot(dx, dz);
  if (r < 183 || r > 260 || y < LOW - 1.5 || y > TOP + 7) return undefined;
  let a = atan2(dz, dx); const k = (a - A0) / STEP; if (k < -2 || k > N + 1) return undefined;
  const m = mouthFloor(x, z, y); if (m !== undefined) return m;
  for (const H of TURRETS) if (abs(x - H.x) < 7 && abs(z - H.z) < 7) { const f = helixFloor(H, x, z, y); if (f !== undefined) return f; }
  const fl = y > UP - 1.4 ? 1 : 0, f = FLOORS[fl], h = y - f; if (h > 6.4) return undefined;
  const i = round(k), lx = dx * cos(angle(i)) + dz * sin(angle(i)) - R, lz = dz * cos(angle(i)) - dx * sin(angle(i)), kind = KINDS[fl][i];
  if (kind) {
    const d = hypot(lx, lz); if (d < RR - 0.5) return h < dome(d, HEIGHT[kind], RR) - 0.2 ? f : undefined;
    if (kind === 'hub' && lx > 0 && abs(lz) < PW && lx < WELL.r - R - 6.3) return h < arch(lz) ? f : undefined;
    if (kind === 'shrine' && lx > 0) { if (abs(lz) < PW && lx < VAULT.r - R) return h < arch(lz) ? f : undefined; const v = hypot(lx - (VAULT.r - R), lz); if (v < VAULT.rad - 0.4) return h < dome(v, VAULT.h, VAULT.rad) ? f : undefined; }
  }
  const j = floor(k); if (j < -1 || j >= N) return undefined;
  const w = pass(dx, dz, j); return w >= 0 && h < arch(w) ? f : undefined;
}
export const inCrypt = (x, z, y) => y < TOP + 6 && y > LOW - 1.5 && cryptFloor(x, z, y) !== undefined;
// Кусок по месту (что рисовать): комната и ярус
export function spotAt(x, z) { const dx = x - C.x, dz = z - C.z; return { k: (atan2(dz, dx) - A0) / STEP, r: hypot(dx, dz) }; }
// ---------- вещи ----------
// Местная точка комнаты → мир: lx — от луча, lz — по дуге, a — поворот (0 — лицом вдоль дуги)
export const spot = (i, lx, lz) => { const a = angle(i); return [C.x + cos(a) * (R + lx) - sin(a) * lz, C.z + sin(a) * (R + lx) + cos(a) * lz]; };
// Мебель: [вид, lx, lz, радиус или полуразмеры, высота]. Её же ставит рисунок (crypt-view.js)
export const SOLID = {
  gate: [['c', 4.4, 3.4, 0.75, 2.6], ['c', 4.4, -3.4, 0.75, 2.6]],
  sleep: [['b', 4.9, 2.1, 0.75, 1.15, 0.62], ['b', 4.9, -2.1, 0.75, 1.15, 0.62], ['b', -4.7, 2.3, 0.75, 1.15, 0.62], ['b', -4.7, -2.3, 0.75, 1.15, 0.62], ['c', 0, 0, 0.75, 0.55]],
  feast: [['b', 1.2, 0, 0.75, 2.5, 0.9], ['c', 5.5, 0, 0.95, 2.4]],
  store: [['b', 4.7, 0, 0.6, 2.4, 2.3], ['b', -4.7, 0, 0.6, 2.2, 2.3], ['c', 0.4, 0, 0.62, 3]],
  shrine: [['c', -2.9, 0, 1.25, 2.9], ['c', -1.3, 4.5, 0.55, 4], ['c', -1.3, -4.5, 0.55, 4], ['c', 3.4, 3.4, 0.55, 4], ['c', 3.4, -3.4, 0.55, 4]],
  hub: [['c', -3.9, 2.2, 0.6, 4], ['c', -3.9, -2.2, 0.6, 4]],
  fall: [['c', 3.4, 1.3, 1.75, 2.6], ['c', 1.9, -1.6, 0.85, 1.1], ['c', -4.3, 3, 0.9, 1.5], ['c', -3.9, -3.4, 0.6, 1]],
  vault: [],
};
// Где в комнате стоят сундуки и кувшины: [lx, lz, куда смотрит (0 — по дуге), размер]; rich — богатая добыча
const CHEST = { gate: [[4.9, 0, -PI / 2, 1.1]], sleep: [[5.3, 0, -PI / 2, 1]], feast: [[-5.1, 2.6, 2.2, 1.1]], store: [[2.9, 4.3, -2.5, 1.15], [-2.7, -4.6, 0.6, 1]], shrine: [[VAULT.r - R + 2.2, 0.9, -PI / 2, 1.2, 1], [VAULT.r - R + 2.2, -0.9, -PI / 2, 1.2, 1]], hub: [], fall: [[5.2, -2.2, -1.2, 1.1]] };
const JAR = { gate: [[-4.6, 3.6, 1.1]], sleep: [[0.9, 5.1, 1]], feast: [[3.1, 4.3, 1.1], [3.9, 3.7, 0.9]], store: [[3.9, -3.6, 1.2], [3.1, -4.4, 1]], shrine: [[VAULT.r - R + 0.4, 2.7, 1]], hub: [[4, 4, 1.2], [4.6, -3.5, 1]], fall: [[-1.2, 5.2, 1]] };
const all = (T, fn) => KINDS.flatMap((l, fl) => l.flatMap((kind, i) => T[kind].map((q, n) => fn(q, i, fl, n))));
// через раз комната без кувшина: пустые места тоже нужны
export const LOOT = [...all(CHEST, ([lx, lz, a, k, rich], i, fl, n) => { const [x, z] = spot(i, lx, lz); return { key: `k${fl}.${i}.${n}`, rich: !!rich, at: [x, FLOORS[fl], z, a - angle(i), k] }; }).filter((q, i) => q.rich || i % 4 !== 1),
  ...SPINS.map((i, n) => { const H = TURRETS[n], a = H.door + PI; return { key: 'kt' + n, rich: true, at: [H.x + cos(a) * 2.6, LOW, H.z + sin(a) * 2.6, atan2(-cos(a), -sin(a)), 1.25] }; })].map((q, i) => ({ ...q, crypt: 1, crate: true, tint: i % 2 }));
export const JARS = all(JAR, ([lx, lz, k], i, fl, n) => { const [x, z] = spot(i, lx, lz); return { key: `kj${fl}.${i}.${n}`, at: [x, FLOORS[fl], z, 0, k], crypt: 1, tint: (i + n) % 2 }; }).filter((q, i) => i % 5 !== 2);
