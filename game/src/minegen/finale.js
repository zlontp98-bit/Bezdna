// ПОСЛЕДНИЙ ЗАЛ ПЕРЕД ЛУЧОМ и ход из него в долину (28.12, просьба Андрюхи: «там очень скучно, сделай на уровне
// высококлассной игры» и «текстуры расходятся между туннелем и входом в локацию луча»).
//
// Зал: пещера 120 × 80 м, вход высоко на западе. Посередине разлом до −371 м, в нём стоит столб из громадных глыб.
// Путей четыре:
//   тропа — вдоль южной стены до самого низа, пешком (по ней ходят и боты);
//   уступы — рядом с тропой, террасы по 6–8 м: слезать руками или прыгать;
//   мосты — с южной террасы на столб, со столба на северную, дальше верхняя галерея в стене;
//   разлом — спуститься на дно и подняться по завалу у выхода.
// Дальше ход: изгиб закрывает долину (из зала её не видно и не рисуем), грот, и арка на балкон.
// Весь ход рисует одна сетка пещеры. Раньше с x = −64 его продолжала карта высот долины, и две сетки не сходились.
//
// Зал вырезаем из готовой пещеры последним, как паучьи гнёзда: остальные камни и кристаллы не сдвигаются.
// Поле: > 0 — воздух, < 0 — порода.
import { rng, n3, fbm, smax, smin } from './fused.js';
import { makeRock, rockD } from './rocklib.js';

const S = 9100, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), lerp = (a, b, t) => a + (b - a) * t;
const ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const along = (K, x) => { let i = 1; while (i < K.length - 1 && x > K[i][0]) i++; const [a, u] = K[i - 1], [b, v] = K[i]; return lerp(u, v, clamp((x - a) / (b - a), 0, 1)); };

// Граница двух миров: x < GATE_X — порода пещеры, дальше балкон долины (underworld.js: ниша в стене под арку).
export const GATE_X = 2, GATE_Z = -205, GATE_Y = -348;
export const FIN = { x: [-258, 34], y: [-379, -246], z: [-262, -146] };
const EX = -168, EZ = -206, RX = 63, RZ = 41;                      // зал: центр и полуоси
const SOUTH = [[-240, -303], [-203, -309], [-187, -316.5], [-171, -324], [-155, -331.5], [-140, -339.5], [-127, -346.5], [-116, -352]];
const NORTH = [[-240, -318], [-196, -321], [-179, -327], [-160, -332.5], [-143, -339.5], [-127, -346], [-116, -352]];
const TRAIL = [[-226, -303], [-212, -304.5], [-120, -350.5], [-112, -352]];
const DEEP = [[-206, -362], [-196, -370], [-160, -371], [-146, -367], [-124, -352.5]];
export const PASS = [   // ход в долину: x, пол, z, полуширина, высота
  [-122, -352, -211, 11, 21], [-100, -352, -205, 9, 17], [-80, -351.4, -190, 8, 14], [-60, -350.6, -186, 13, 21],
  [-38, -350, -195, 8, 13], [-16, -349, -204, 8, 14], [3, -348.1, -205, 8.2, 14.5], [30, -348.1, -205, 9, 16],
];
const GALLERY = [[-137, -333, -170, 3.6, 5], [-122, -334, -160, 2.7, 4.2], [-100, -336, -161, 2.7, 4.2], [-80, -337.5, -169, 2.8, 4.4], [-66, -338.5, -178, 3.4, 5]];

const ENTRY = [[-222, -303, -262, 12, 17], [-214, -303, -243, 12, 19], [-203, -304, -226, 13, 22]];   // сюда приходят из верхнего зала

const riftZ = (x) => -205 + 5 * Math.sin((x + 170) / 15), riftW = (x) => (9.5 + 2.5 * Math.sin(x / 11 + 1)) * ss(-211, -196, x) * (1 - ss(-138, -120, x));
export const trailZ = (x) => lerp(-243, -237 + 2.5 * Math.sin(x / 13), ss(-226, -205, x)) + 24 * ss(-128, -110, x);
export const trailY = (x) => along(TRAIL, x);
// террасы: ровная площадка, потом обрыв; кромки идут наискось и неровно
function terrace(K, x, z) {
  const u = x + 5 * fbm(x / 17, 0.4, z / 13, S + 1) + (z - EZ) * 0.22;
  let i = 0; while (i < K.length - 1 && u > K[i + 1][0]) i++;
  if (i >= K.length - 1) return K[K.length - 1][1];
  const [a, y0] = K[i], [b, y1] = K[i + 1], t = (u - a) / (b - a);
  return lerp(y0, y1, 0.18 * t + 0.82 * ss(0.8, 0.98, t));
}
function ground(x, z) {
  const north = ss(-207, -203, z), h0 = lerp(terrace(SOUTH, x, z), terrace(NORTH, x, z), x < -206 ? ss(-215, -206, z) : north);
  const k = 1 - ss(3.2, 6.5, Math.abs(z - trailZ(x)));              // тропа у южной стены: ровный спуск ~26°
  return lerp(h0, trailY(x), k) + 0.7 * fbm(x / 8, 1.7, z / 8, S + 2);
}

const seg = (P, i, x, z) => { const a = P[i], b = P[i + 1], dx = b[0] - a[0], dz = b[2] - a[2]; const t = clamp(((x - a[0]) * dx + (z - a[2]) * dz) / (dx * dx + dz * dz), 0, 1); return [t, Math.hypot(x - a[0] - dx * t, z - a[2] - dz * t)]; };
export function passAt(P, x, z) {   // ближайшее место хода: пол, полуширина, высота, расстояние от оси
  let best = null;
  for (let i = 0; i < P.length - 1; i++) { const [t, d] = seg(P, i, x, z), a = P[i], b = P[i + 1], k = ss(0, 1, t), w = lerp(a[3], b[3], k); if (!best || d - w < best.d - best.w) best = { d, w, h: lerp(a[4], b[4], k), y: lerp(a[1], b[1], t) }; }
  return best;
}
// выступы стен: полка, над ней стена отступает и снова наползает наружу — за полку цепляются, на ней стоят
const strata = (x, y, z, step, k) => { const q = y / step + 0.7 * fbm(x / 26, 0.2, z / 26, S + 7), f = q - Math.floor(q); return k * (ss(0, 0.16, f) - f); };

function hallAir(x, y, z) {
  const e = Math.pow(Math.pow(Math.abs(x - EX) / RX, 2.6) + Math.pow(Math.abs(z - EZ) / RZ, 2.6), 1 / 2.6);
  if (e > 1.6) return -20;
  const side = (1 - e) * RZ + strata(x, y, z, 9.5, 3.2) + 3.4 * fbm(x / 15, y / 18, z / 15, S + 11);
  const roof = lerp(-258, -309, clamp((x + 230) / 120, 0, 1)) - 13 * e * e * e + 6 * fbm(x / 19, 0.9, z / 19, S + 13) - y;
  const h = ground(x, z), gx = ground(x + 0.8, z) - h, gz = ground(x, z + 0.8) - h;
  let floor = (y - h) / Math.sqrt(1 + (gx * gx + gz * gz) / 0.64);
  const w = riftW(x);
  if (w > 0.05) {   // разлом: стены почти отвесные, с полками
    const half = w + Math.min(1, w / 7) * (1.6 * fbm(x / 9, y / 9, z / 9, S + 15) + strata(x, y, z, 7.5, 2.2) + clamp((y + 350) * 0.06, -1, 2));
    const dy = along(DEEP, x) + 1.2 * fbm(x / 7, 0.1, z / 7, S + 17);
    floor = Math.max(floor, Math.min(half - Math.abs(z - riftZ(x)), (y - dy) * 0.9));
  }
  return smax(-1e9, Math.min(smin(side, roof, 5), floor), 0.1);
}
function passAir(P, x, y, z, rough) {
  const p = passAt(P, x, z); if (p.d > p.w + 14 || y > p.y + p.h + 16) return -16;
  const fy = p.y + rough * 0.55 * fbm(x / 7, 0.6, z / 7, S + 21), u = Math.max(0, y - fy);
  const w = p.w + rough * (2.2 * fbm(x / 9, y / 8, z / 9, S + 23) + strata(x, y, z, 5.2, 1.7));
  const h = p.h * (1 + 0.22 * rough * fbm(x / 12, 0.3, z / 12, S + 25));
  // свод стрельчатый: книзу стены отвесные, вверху сходятся
  const r = Math.pow(Math.pow(p.d / w, 2.4) + Math.pow(u / h, 2.4), 1 / 2.4);
  return Math.min((1 - r) * Math.min(w, h), y - fy);
}

export function buildFinale(before, seed = 3) {
  const R = rng(seed * 7001 + 29), rocks = [], CELL = 8, PAD = 9.5, bins = new Map();
  const key = (x, y, z) => (Math.floor(x / CELL) + 512) * 1048576 + (Math.floor(y / CELL) + 512) * 1024 + Math.floor(z / CELL) + 512;
  const keep = [];                                                     // [x, y, z, радиус]: сюда камни не кидаем
  const add = (k) => {
    rocks.push(k); const b = k.bound + PAD;
    for (let i = k.x - b; i <= k.x + b + CELL; i += CELL) for (let j = k.y - b; j <= k.y + b + CELL; j += CELL) for (let m = k.z - b; m <= k.z + b + CELL; m += CELL) { const q = key(i, j, m); let L = bins.get(q); if (!L) bins.set(q, L = []); if (L[L.length - 1] !== k) L.push(k); }
    return k;
  };
  let id = 500000;
  // камень с верхом ровно на высоте top (по его макушке над серединой)
  const setTop = (k, top) => { let y = k.y + k.bound; while (y > k.y - k.bound && rockD(k, k.x, y, k.z) > 0) y -= 0.1; k.y += top - y; return k; };
  const rock = (kind, x, y, z, r, o = {}) => { const k = makeRock(kind, id++, x, y, z, r, { tilt: o.tilt ?? 0.2, cap: o.cap }); if (o.top !== undefined) setTop(k, o.top); if (o.sx) k.sx = o.sx; return add(k); };

  // ---- столб посреди разлома: глыбы друг на друге со сдвигом, на поясах — полки ----
  const COL = [-173, -204], colTop = -317.5;
  for (const [dy, r, ox, oz] of [[-51, 11, 1, 0], [-41, 9.5, -2, 2], [-31, 8.6, 2, -1], [-21, 8.2, -1, -2], [-11, 9, 1.5, 1.5]]) rock('boulder', COL[0] + ox, colTop + dy, COL[1] + oz, r, { tilt: 0.25 });
  rock('boulder', COL[0], 0, COL[1], 8.6, { top: colTop, cap: 0.5, tilt: 0.06 });
  rock('pillar', COL[0] + 5.5, colTop + 4, COL[1] + 3.5, 5, { tilt: 0.2 });          // зуб на столбе — ориентир
  // ---- мосты: цепочка плит, верх по дуге; b — где кончается ----
  const bridges = [];
  const bridge = (a, b, r, sag, gap) => {
    const L = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.max(2, Math.round(L / (r * 0.95)));
    for (let i = 0; i <= n; i++) {
      const t = i / n; if (gap && Math.abs(t - gap) < 0.6 / n) continue;           // выпавшая плита: перепрыгнуть
      const x = lerp(a[0], b[0], t) + (R() - 0.5) * 0.8, z = lerp(a[2], b[2], t) + (R() - 0.5) * 0.8, y = lerp(a[1], b[1], t) + sag * Math.sin(Math.PI * t);
      rock(i % 3 === 1 ? 'boulder' : 'slab', x, y, z, r * (0.92 + R() * 0.2), { top: y, cap: 0.45, tilt: 0.1 });
    }
    bridges.push({ a, b });
    for (let i = 0; i <= 8; i++) keep.push([lerp(a[0], b[0], i / 8), lerp(a[1], b[1], i / 8) + 2, lerp(a[2], b[2], i / 8), 3.5]);
  };
  bridge([-184, -315.8, -223], [-176, -317.3, -208], 3.4, 0.6);                       // южная терраса → столб
  bridge([-169, -317.8, -199], [-161, -327.5, -183], 3.2, 0.8, 0.55);                 // столб → северная терраса, с провалом
  bridge([-152, -331.2, -224], [-146, -334, -186], 4.2, 3.2);                         // большой мост-арка через разлом
  // ---- острова в восточной половине: с моста на мост прыжками к завалу у выхода ----
  const isles = [];
  for (const [x, z, top, r] of [[-141.5, -209.5, -337.6, 3.7], [-134.5, -203.5, -340.8, 3.5], [-128, -209, -344.4, 3.6]]) {
    for (let y = top - r * 1.9, q = r * 1.05; y > along(DEEP, x) - 2; y -= q * 1.45, q *= 1.13) rock('pillar', x + (R() - 0.5) * 1.6, y, z + (R() - 0.5) * 1.6, q, { tilt: 0.15 });
    rock('boulder', x, 0, z, r * 1.15, { top, cap: 0.45, tilt: 0.06 }); isles.push([x, top, z]);
  }
  // ---- рёбра: рухнувшие столбы-великаны наискось через зал. По первому можно влезть на верхний ярус ----
  const rib = (a, b, r0, r1) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), n = Math.round(L / ((r0 + r1) * 0.42)); for (let i = 0; i <= n; i++) { const t = i / n, r = lerp(r0, r1, t) * (0.88 + R() * 0.26); rock(['boulder', 'wedge', 'pillar'][i % 3], lerp(a[0], b[0], t) + (R() - 0.5) * r * 0.35, lerp(a[1], b[1], t) + (R() - 0.5) * r * 0.3, lerp(a[2], b[2], t) + (R() - 0.5) * r * 0.35, r, { tilt: 0.5 }); } };
  rib([-206, -276, -174], [-157, -325, -169], 7.5, 6);
  rib([-190, -262, -232], [-128, -297, -172], 8.5, 6.5);
  rib([-150, -322, -250], [-131, -297, -238], 6.5, 7.5);
  // ---- ворота: арка из сцепленных глыб перед ходом ----
  const arch = (x, z, y, span, h, r, n, dx = 0) => { for (let i = 0; i <= n; i++) { const a = Math.PI * i / n, c = Math.cos(a), s = Math.sin(a), q = r * (1.22 - 0.36 * s + (R() - 0.5) * 0.2); rock(i === 0 || i === n ? 'boulder' : ['wedge', 'boulder', 'slab'][i % 3], x + dx * s + (R() - 0.5) * r * 0.5, y + s * (h + q * 0.75), z + c * (span / 2 + q * 0.8), q, { tilt: 0.45 }); } };
  arch(-112, -208, -353, 19, 19, 5.6, 9, 3);
  // выход на балкон: глыбы выступают из стены долины и закрывают край ниши
  arch(6.5, GATE_Z, GATE_Y - 1, 14.5, 12.5, 4.6, 9, 1.5);
  for (const [x, z, y, r] of [[11, -217.5, -346.6, 3.4], [10.5, -192.5, -347, 3.2], [14, -216, -347.6, 2], [6, -220, -338, 5], [6, -190, -337, 5.2], [4, -205, -326.5, 6.4], [5, -214, -328.5, 5], [5, -196, -328, 5.2]]) rock('boulder', x, y, z, r, { tilt: 0.4 });

  // ---- ход: поперёк лежит плита (под ней пройти, на неё влезть), у стен глыбы ----
  rock('slab', -89, -343.6, -197, 8.2, { tilt: 0.45 }); rock('boulder', -92, -349, -206.5, 5, {}); rock('boulder', -84, -348.5, -185, 4.6, {});
  for (const [x, z, r, up] of [[-68, -176, 5.5, 1], [-55, -197.5, 4.4, 0.5], [-49, -174.5, 5, 1.5], [-41, -186.5, 3.6, 0.4], [-28, -208, 3.4, 0.4], [-21, -194.5, 3.2, 0.3], [-101, -196, 4.4, 0.6], [-108, -216, 5, 0.6], [-8, -212.5, 2.8, 0.2]]) { const p = passAt(PASS, x, z); rock('boulder', x, p.y + up + r * 0.25, z, r, { tilt: 0.35 }); }
  // из верхней галереи — окно над гротом; под ним уступы, чтобы вернуться
  for (const [x, z, top, r] of [[-60.5, -177, -341.4, 3], [-55, -177.5, -344.8, 2.9]]) {
    for (let y = top - r * 1.7; y > -352; y -= r * 1.5) rock('pillar', x + (R() - 0.5), y, z + 0.6, r * 1.1, { tilt: 0.15 });
    rock('boulder', x, 0, z, r, { top, cap: 0.5, tilt: 0.08 });
  }

  // ---- поле без россыпи ----
  const base = (x, y, z) => {
    let a = Math.max(hallAir(x, y, z), passAir(PASS, x, y, z, 1 - 0.75 * ss(-14, 0, x)), passAir(GALLERY, x, y, z, 0.5), passAir(ENTRY, x, y, z, 0.8));
    if (x > GATE_X - 12) a = Math.max(a, Math.min(x - GATE_X, 34 - x, y + 368, -316 - y, z + 236, -178 - z));   // за воротами воздух долины
    if (x > GATE_X && y < GATE_Y + 6) a = Math.min(a, Math.max(y - GATE_Y + 0.1 + 0.22 * Math.max(0, x - 6), Math.abs(z - GATE_Z) - 15, x - 15));   // порог под полом балкона
    return a;
  };
  const field = (x, y, z, out) => {
    let d = before(x, y, z, out);
    if (x < FIN.x[0] || x > FIN.x[1] || y < FIN.y[0] || y > FIN.y[1] || z < FIN.z[0] || z > FIN.z[1]) return d;
    // старый зал и ход засыпаем, кроме нижнего края верхнего зала (z < −243), откуда сюда приходят
    const fill = Math.max(-243 + 1.5 * n3(x / 9, y / 9, z / 9, S + 31) - z, y + (x > -108 ? 290 : 252), -376 - y, -256 - x, x - 34, z + 150);
    const b = base(x, y, z), d0 = d;
    d = Math.max(Math.min(d, fill), b);
    let who = d === d0 ? null : -1;
    const L = bins.get(key(x, y, z));
    if (L) for (const k of L) { const e = rockD(k, x, y, z, true); if (e < d) who = k.id; d = smin(d, e, 1.1); }   // камень врастает: в щели мягкий изгиб, а не излом
    if (out && who !== null) out.who = who;
    return d;
  };

  // ---- россыпь: камни падают сверху и врастают; крупные к стенам, мелочь в щели. Тропа остаётся чистой ----
  for (let x = -226; x <= -108; x += 2) keep.push([x, trailY(x) + 1.5, trailZ(x), 3]);
  for (let i = 0; i < PASS.length - 1; i++) for (let t = 0; t < 1; t += 0.1) { const a = PASS[i], b = PASS[i + 1]; keep.push([lerp(a[0], b[0], t), lerp(a[1], b[1], t) + 1.5, lerp(a[2], b[2], t), 3.4]); }
  for (const q of GALLERY) keep.push([q[0], q[1] + 1.5, q[2], 4.5]);
  for (const q of ENTRY) keep.push([q[0], q[1] + 3, q[2], 8]);
  for (const q of isles) keep.push([q[0], q[1] + 1, q[2], 4]);
  keep.push([COL[0], colTop + 1.5, COL[1], 6]);
  const drop = (n, r0, r1, kinds, where, pen, slope = 0.55) => {
    for (let i = 0, t = 0; i < n && t < n * 14; t++) {
      const [x, y0, z] = where(), r = r0 + R() * (r1 - r0); let y = y0;
      if (field(x, y, z) < 1) continue;
      while (y > FIN.y[0] + 4) { const d = field(x, y, z); if (d < 0) break; y -= Math.max(0.3, d * 0.6); }
      if (y < FIN.y[0] + 5) continue;
      const e = 0.8, ny = field(x, y + e, z) - field(x, y - e, z), g = Math.hypot(ny, field(x + e, y, z) - field(x - e, y, z), field(x, y, z + e) - field(x, y, z - e)) || 1;
      if (ny / g < slope) continue;
      if (keep.some((k) => Math.hypot(k[0] - x, (k[1] - y) * 0.8, k[2] - z) < k[3] + r * 0.95)) continue;
      rock(kinds[Math.floor(R() * kinds.length)], x, y + r * (0.45 - pen), z, r, { tilt: 0.5 }); i++;
    }
  };
  const inHall = (edge) => () => { const a = R() * Math.PI * 2, e = edge ? 0.72 + R() * 0.2 : Math.sqrt(R()) * 0.9, x = EX + Math.cos(a) * RX * e; return [x, ground(x, EZ) + 16, EZ + Math.sin(a) * RZ * e]; };
  drop(16, 5, 8.5, ['boulder', 'boulder', 'wedge', 'slab'], inHall(true), 0.35, 0.3);
  drop(22, 2.6, 4.6, ['boulder', 'slab', 'wedge'], inHall(false), 0.35);
  drop(12, 2.4, 4, ['boulder', 'wedge', 'slab'], () => { const x = -200 + R() * 72; return [x, -345, riftZ(x) + (R() - 0.5) * 14]; }, 0.35);
  drop(26, 1.6, 2.5, ['chunk', 'boulder'], inHall(false), 0.3);
  drop(20, 1.5, 2.7, ['chunk', 'boulder', 'wedge'], () => { const x = -104 + R() * 98, p = passAt(PASS, x, -200), z0 = PASS.reduce((q, k) => (Math.abs(k[0] - x) < Math.abs(q[0] - x) ? k : q))[2]; return [x, p.y + 6, z0 + (R() - 0.5) * 18]; }, 0.3);

  // лишнее у ворот: дальние стенки коробки с воздухом долины не рисуем — там рисует сама долина
  const outside = (x, y, z) => x > GATE_X + 4 && (x > 19 || y > -319.5 || z < -232.5 || z > -181.5 || y < GATE_Y - 3.5);
  return { field, rocks, bridges, isles, column: [COL[0], colTop, COL[1]], outside,
    inside: (x, y, z) => x > FIN.x[0] && x < FIN.x[1] && z > -242 && z < FIN.z[1] && y < -254 && y > FIN.y[0] };
}
