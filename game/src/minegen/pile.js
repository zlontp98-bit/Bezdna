// ПРОБНЫЙ КУСОК «по видео PEAK» (30.11, записи Андрюхи, Альпы ~53:00–54:20).
// Пять правил: 1) пола нет — земля буграми, гиганты вросли в неё по пояс; 2) глыбы 1–15 м, каждая со своим
// наклоном, без рядов; 3) поперёк пути каждые 6–10 м что-то лежит (низкая глыба, трещина); 4) стены ущелья —
// сами глыбы; 5) вверх — башня со сдвигом: макушка → вбок по боку → макушка → расщелина.
// Пара ровных пятачков для передышки (просьба Андрюхи). Кусок ~80×44 м, вверх до ~38 м.
// Отрицательное поле — порода. Работает в браузере и в node.
import { rng, fbm, n3, smin, smax } from './fused.js';

// глыба: эллипсоид с наклоном, комками и плоскими сколами (как boulderD в fused.js, но размеры задаём руками)
function B(id, x, y, z, rx, ry, rz, yaw = 0, tilt = 0, o = {}) {
  const r = rng(id * 7919 + 3), cuts = [];
  const n = Math.max(o.cuts ?? 0, 5 + Math.floor(r() * 3));
  for (let i = 0; i < n; i++) {
    const a = r() * Math.PI * 2, e = (r() - 0.4) * 1.2, nx = Math.cos(a) * Math.cos(e), ny = Math.sin(e), nz = Math.sin(a) * Math.cos(e);
    cuts.push([nx, ny, nz, Math.hypot(rx * nx, ry * ny, rz * nz) * (o.deep ?? (0.6 + r() * 0.18))]);
  }
  return { id, x, y, z, rx, ry, rz, yaw: yaw * Math.PI / 180, tilt: tilt * Math.PI / 180, top: o.top ?? 1, lump: o.lump ?? 0.06, cuts,
    R: Math.max(rx, ry, rz) * 1.15 + 0.6, tag: o.tag || '', sharp: o.sharp ?? 0.09 };
}
function bD(b, x, y, z) {
  const dx = x - b.x, dy = y - b.y, dz = z - b.z, far = Math.hypot(dx, dy, dz) - b.R;
  if (far > 1.5) return far + 1;
  const c = Math.cos(b.yaw), s = Math.sin(b.yaw); let lx = dx * c + dz * s; const lz = -dx * s + dz * c;
  const ct = Math.cos(b.tilt), st = Math.sin(b.tilt); const ly = dy * ct - lx * st; lx = lx * ct + dy * st;
  const k0 = Math.hypot(lx / b.rx, ly / b.ry, lz / b.rz), k1 = Math.hypot(lx / (b.rx * b.rx), ly / (b.ry * b.ry), lz / (b.rz * b.rz));
  let d = k0 * (k0 - 1) / (k1 || 1e-6);
  const m = Math.min(b.rx, b.ry, b.rz), w = Math.max(1.5, m * 0.8);
  d += b.lump * m * fbm(x / w, y / w, z / w, b.id * 3 + 5);
  if (b.top < 1) d = smax(d, ly - b.ry * b.top, m * 0.35);
  for (const q of b.cuts) d = smax(d, lx * q[0] + ly * q[1] + lz * q[2] - q[3], m * b.sharp);
  return d;
}

// земля: ущелье идёт по x, слегка петляет; бугры 1–2 м; два ровных пятачка; в середине — лавовый провал
const FLAT = [[12, 1, 4.5], [55, 0, 4]];        // [x, z, радиус] — передышки
export const LAVA = { x0: 31, x1: 47, y: -7 };   // провал со светом снизу (кальдера)
const cz = (x) => Math.sin(x / 13) * 2.5;          // ось ущелья
function groundH(x, z) {
  let h = x * 0.05;
  const bump = n3(x / 6, 0.3, z / 6, 11) * 1.3 + n3(x / 2.8, 1.7, z / 2.8, 12) * 0.45;
  let flat = 0; for (const [fx, fz, fr] of FLAT) flat = Math.max(flat, 1 - Math.min(1, Math.max(0, (Math.hypot(x - fx, z - fz) - fr * 0.6) / (fr * 0.5))));
  h += bump * (1 - flat);
  const side = Math.abs(z - cz(x)) - 15;             // далеко за глыбами — сплошная порода (дыр в пустоту нет)
  if (side > 0) h += side * 3;
  if (x > 80) h += (x - 80) * 5;                     // за башней — стена горы
  if (x < -2) h += (-2 - x) * 4;                      // за входом тоже
  // провал: земля уходит вниз между x0 и x1
  const t = Math.min(x - LAVA.x0, LAVA.x1 - x);
  if (t > -3) h = Math.min(h, h + (LAVA.y - h) * Math.min(1, (t + 3) / 4));
  return h;
}

export function buildPile(seed = 1) {
  const L = [];
  let id = 1; const add = (...a) => { const b = B(id++, ...a); L.push(b); return b; };

  // ---- стены ущелья: гиганты 8–15 м, вросли в землю, наваливаются друг на друга (центр в соседе) ----
  // север (z > 0): плотно, высокие
  add(2, 1, 12, 8, 7, 6, 20, 8);
  add(11, 3, 14, 9, 9, 7, -15, -6);
  add(18, 0, 9.5, 5, 4.5, 4.5, 40, 12, { tag: 'mid' });        // средняя вылезла вперёд, сужает проход
  add(25, 4, 15, 10, 10, 8, 5, 4);
  add(15, 13, 16, 7, 5, 6, 60, -14);                           // лежит сверху на двух — нависает
  // юг (z < 0): асимметрично — ниже, через них видно глубже
  add(5, -1, -10, 7, 5, 6, -25, -5);
  add(13, 0, -9, 4, 3.5, 5, 60, 15, { tag: 'mid' });
  add(22, 2, -14, 11, 8, 8, 10, 3);
  add(28, 0, -9.5, 5, 4, 5, 35, -8);

  // ---- поперёк пути ----
  add(7, 0.2, 1, 1.6, 1.4, 6.5, 80, 6, { cuts: 2 });           // низкая длинная — перешагнуть/перелезть (~1.4 м)
  add(19, 0.4, -1.5, 2.6, 2.4, 7, 100, -8);                    // выше роста (~2.6 м) — руками; с севера щель в обход
  add(20.5, 2.6, 3.3, 1.2, 1.0, 1.4, 20, 20, { cuts: 3 });     //   мелкая вклинилась сверху

  // ---- кальдера (x 31–47): гранёные острова над светом, прыжок/перелаз 1.5–3 м ----
  const isl = [[31, 0.6, 1, 3.4, 4, 3], [35.5, 1.6, -2, 3.0, 4.2, 2.6], [37, 2.8, 4.5, 2.4, 5, 2.4], [40.5, 1.4, 0.5, 3.2, 4.4, 2.8],
    [44, 2.2, -3, 2.8, 4.6, 2.6], [44.5, 0.6, 4, 2.6, 4.4, 2.2], [47.5, 1.8, 1, 3.6, 4.4, 3.2], [39, -1, -6, 2.4, 4, 2.2], [42.5, -0.8, 7.5, 2.6, 4, 2.4]];
  for (const [x, top, z, rx, ry, rz] of isl)
    add(x, top - ry * 0.75, z, rx, ry, rz, (x * 47) % 180, ((x * 13) % 20) - 10, { top: 0.75, cuts: 6, deep: 0.62, sharp: 0.04, lump: 0.04 });
  add(36, -2, -11, 6, 8, 5, 30, 10, { cuts: 6, deep: 0.7, sharp: 0.05, lump: 0.05 });     // стены провала — тоже гранёные
  add(42, -1, 12, 7, 9, 5, -20, -8, { cuts: 6, deep: 0.7, sharp: 0.05, lump: 0.05 });

  // ---- россыпь мелочи 0.6–2 м ----
  const r = rng(seed * 101 + 9);
  for (let k = 0; k < 40; k++) {
    let x = 1 + r() * 74; if (x > LAVA.x0 - 2 && x < LAVA.x1 + 2) x += LAVA.x1 - LAVA.x0 + 4; if (x > 76) continue;
    const z = (r() - 0.5) * 14 + cz(x);
    if (FLAT.some(([fx, fz, fr]) => Math.hypot(x - fx, z - fz) < fr)) continue;
    const s = r() < 0.75 ? 0.5 + r() * 0.7 : 1.2 + r() * 0.9;
    add(x, groundH(x, z) + s * (0.1 + r() * 0.3), z, s * (1 + r() * 0.8), s * (0.6 + r() * 0.3), s, r() * 180, (r() - 0.5) * 40, { cuts: 2 + Math.floor(r() * 2) });
  }

  // ---- после провала: ещё ущелье и поперечная глыба ----
  add(52, 1, 12, 8, 8, 6, -10, 8);
  add(50, 0, -12, 7, 6, 7, 30, -6);
  add(60, 0.5, -1, 3.2, 2.4, 5.5, 75, 12);                     // глыба поперёк, на неё по наклонной спине

  // ---- башня со сдвигом (x 64–82): каждая следующая — сбоку и с нависанием ----
  const T = groundH(70, 0);
  add(70, T + 2, 1, 8, 6.5, 7.5, 15, 6, { top: 0.7, cuts: 7, deep: 0.62 });        // Т1 основание, макушка ~ +7.5
  add(76, T + 11, -6, 6.5, 5, 6, -20, -12, { top: 0.72, cuts: 7, deep: 0.62 });     // Т2 сдвиг вбок-назад, нависает над Т1
  add(68, T + 17, -10, 6, 4.5, 6.5, 40, 10, { top: 0.72, cuts: 7, deep: 0.62 });    // Т3 сдвиг в другую сторону, карниз над Т2
  add(74, T + 23, -2, 6.5, 5, 6, -10, -8, { top: 0.72, cuts: 7, deep: 0.62 });      // Т4
  add(81, T + 20, 6, 7, 9, 6, 20, 4);                          // Т5 боковой гигант: между ним и Т4 — расщелина вверх
  add(64, T + 9, 9, 5, 7, 4.5, 60, -15);                       // клинья и стены вокруг
  add(79, T + 4, -10, 4.5, 4, 4, -40, 10);
  add(72, T + 15, 2, 2.2, 1.8, 2.5, 30, 20);
  add(83, T + 9, -1, 5, 9, 5, 0, -5);
  add(64, T + 6, -12, 6, 8, 5, 20, 6);
  add(66, T + 28, 2, 5, 3.5, 5, 70, 12, { top: 0.8 });         // выход наверх

  // потолок пещеры: бугристый свод, над башней поднимается (кусок — внутри горы, без дыр в небо)
  const ceilH = (x, z) => 21 + x * 0.05 + n3(x / 9, 4.2, z / 9, 21) * 3 + Math.max(0, x - 60) * 1.6 + Math.abs(z - cz(x)) * 0.25;
  function field(x, y, z, o) {
    let d = smin(y - groundH(x, z), ceilH(x, z) - y, 3), who = -1;
    const gw = d;
    for (const b of L) {
      const e = bD(b, x, y, z);
      if (e > d + 1.2) continue;
      const nd = smin(d, e, 0.3);
      if (e < d) who = b.id; d = nd;
    }
    if (o) o.who = gw <= d + 0.05 ? -1 : who;
    return d;
  }
  return { field, groundH, bounds: { x: [-6, 86], y: [-9, T + 44], z: [-20, 20] }, HY: 16, HX: 40, boulders: L, flats: FLAT, lava: LAVA,
    floorH: groundH, start: [1, groundH(1, 0), 0], tower: [70, T, 0] };
}
