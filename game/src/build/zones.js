// Где в Долине луча можно строить дом. Одни правила для игрока, ботов и вещей лагеря, без сцены:
//   canBuildAt(x, y, z) → '' или причина простыми словами;
//   footAt(x, y, z)     → высота опоры для фундамента у высоты y: верх ветки, если она рядом, иначе камень или земля.
// Поляны разрешены, как раньше. Горы и ветки больших деревьев — тоже, кроме отдельных мест (храм, дороги, мини-данжи…).
import { UW, uwCanBuild, uwCornicePath, uwGround, uwOpen, nearLake } from '../underworld.js';
import { BARRELS, CAMPS } from '../valley-plan.js';
import { ROADS } from '../valley-alps.js';
import { ruinSites } from '../ruins-plan.js';
import { HALF } from '../temple-plan.js';
import { limbTop, rockAt } from '../solids.js';
import { grove, vineY } from '../grove.js';
import { section } from '../mother-tree.js';
import { CLUTCH } from '../nests.js';
import * as LIFT from '../lift-plan.js';
import { MOUTHS } from '../crypt-plan.js';

const { abs, floor, hypot, max } = Math;
const CELL = 12;
export const MOUTH_R = 9;       // столько места оставляем у входа в данж под террасами
export const FAR_DOWN = 1000;   // под точкой нет никакой опоры

// Запретные места: шары и столбы [x, z, радиус, низ, верх, причина], разложенные по клеткам
let places = null, from = null;
function build() {
  const map = new Map(), put = (x, z, r, y0, y1, why) => {
    for (let i = floor((x - r) / CELL); i <= floor((x + r) / CELL); i++) for (let j = floor((z - r) / CELL); j <= floor((z + r) / CELL); j++) {
      const k = i + ',' + j;
      (map.get(k) || map.set(k, []).get(k)).push([x, z, r * r, y0, y1, why]);
    }
  };
  for (const { kind, half, line } of ROADS) line.forEach(([x, y, z], i) => { if (i % 2 === 0) put(UW.CX + x, UW.CZ + z, (kind === 'trail' ? half : 3.4) + 1, UW.Y0 + y - 8, UW.Y0 + y + 7, 'Здесь дорога: её не застраивают'); });
  for (const [x, y, z] of uwCornicePath(0.02)) put(x, z, 5, y - 6, y + 7, 'Здесь дорога: её не застраивают');
  for (const s of ruinSites()) put(s.x, s.z, 13, s.y - 12, s.y + 16, 'Рядом с мини-данжем строить нельзя');
  put(LIFT.X, LIFT.Z, LIFT.RB + 7, -1e4, 1e4, 'Рядом с подъёмником строить нельзя');
  for (const m of MOUTHS) put(m.x, m.z, MOUTH_R, m.y - 6, m.y + 13, 'Здесь вход в данж: не загораживай его');
  put(UW.CX + 100, UW.CZ, 8, -1e4, 1e4, 'Место прибытия. Отойди на 8 м к лучу');
  for (const [x, z] of [...BARRELS, ...CAMPS]) { const y = uwGround(UW.CX + x, UW.CZ + z); if (y !== null) put(UW.CX + x, UW.CZ + z, 5, y - 5, y + 6, 'Здесь появляется добыча: отойди на 5 м'); }
  for (const [i, t] of (grove?.trees || []).entries()) if (CLUTCH[i] != null) {
    const cap = section(t, t.height);
    put(cap.x, cap.z, cap.r + 2, t.y + t.height - 4, t.y + t.height + 12, 'Здесь гнездо: строить нельзя');
  }
  for (const v of grove?.vines || []) for (let n = Math.ceil(hypot(v.b[0] - v.a[0], v.b[2] - v.a[2]) / 1.5), i = 0; i <= n; i++) {
    const t = i / n, y = vineY(v, t);
    put(v.a[0] + (v.b[0] - v.a[0]) * t, v.a[2] + (v.b[2] - v.a[2]) * t, 2.2, y - 5, y + 2, 'Здесь лиана: не перекрывай её');
  }
  return map;
}

export function canBuildAt(x, y, z) {
  if (!UW.ready || y > -350) return 'Дома строят внизу, в Долине луча';
  if (hypot(x - UW.CX - 100, z - UW.CZ) < 6) return 'Место прибытия. Отойди на 8 м к лучу';
  if (uwCanBuild(x, y, z) && !limbTop(x, z, y + 3, 3)) return '';   // поляны: здесь строили всегда, ничего не запрещаем задним числом
  if (!uwOpen(x, z, y)) return 'Здесь скала: места для дома нет';
  const u = x - UW.CX, v = z - UW.CZ;
  if (max(abs(u), abs(v)) < HALF + 10 || (u > 0 && u < 80 && abs(v) < 10)) return 'Рядом с храмом строить нельзя';
  if (nearLake(x, z, 3)) return 'Здесь озеро';
  if (!places || from !== grove) { places = build(); from = grove; }
  for (const [a, b, r, y0, y1, why] of places.get(floor(x / CELL) + ',' + floor(z / CELL)) || [])
    if (y > y0 && y < y1 && (a - x) ** 2 + (b - z) ** 2 < r) return why;
  for (const h of [0.7, 1.8]) { const s = rockAt(x, z, y + h); if (s && !s.base) return s.limb || s.col ? 'Мешает дерево' : 'Мешает камень'; }
  return '';
}

// Высота опоры у высоты y. Ветка считается, если её верх не выше y + 1,2 м и не ниже y − 6 м
export function footAt(x, y, z) {
  const g = uwGround(x, z) ?? y - FAR_DOWN, limb = limbTop(x, z, y + 1.2, 7.2);
  return limb === null ? g : max(g, limb);
}
