// МЕСТА МИНИ-ДАНЖЕЙ НА ГОРАХ У ЛУЧА.
// Координат тут нет: место ищется по готовым глыбам и дорогам, поэтому на новых горах данжи сами встанут по-новому.
// Каждая площадка лежит поверх камней сбоку от дороги, а к дороге от неё спускаются ступени.
import { UW, uwGround } from './underworld.js';
import { ROADS, freeAt } from './valley-alps.js';
import { BARRELS, CAMPS, RIDGES } from './valley-plan.js';

const { hypot, atan2, min, max, abs } = Math;
// Половина площадки, ширина ступеней, высота и длина ступени.
export const PAD = 5.5,
  STAIR = 2.6,
  RISE = 0.3,
  RUN = 0.5;
// Где стоят: [сколько от луча, вид]. На каждую гору — один данж у подножия и один наверху.
export const KINDS = ['tomb', 'tower', 'camp', 'bridge'];
const BANDS = [
  [262, 322],
  [334, 412],
];
// И два на большом спуске от пещеры.
export const ZONES = [
  ...RIDGES.flatMap((th) => BANDS.map(([r0, r1]) => ({ hill: true, th, r0, r1 }))),
  { th: Math.PI, r0: 285, r1: 360 },
  { th: Math.PI, r0: 190, r1: 275 },
];
// Что внутри, в местных координатах: вход со стороны +X, пол площадки — ноль. [x, высота, z]
export const LOOT = {
  tomb: { barrel: [-3.6, 0, 3.2], bones: [-3.7, 0, -2.6], face: 1.2 },
  tower: { barrel: [-3.6, 4, -1.6], bones: [-3.6, 0, -1.5], face: 1.57 },
  camp: { barrel: [-4.2, 0, -3.6], bones: [-3.4, 0, 2.6], face: 1.57 },
  bridge: { barrel: [-4, 2.6, 0], bones: [-1.6, 0, 3.6], face: 2.2 },
};

// Проверка одного места. null — не встанет. loose — второй заход, где годится место похуже.
function fit(x, z, yaw, q, half, loose) {
  const c = Math.cos(yaw),
    s = Math.sin(yaw),
    at = (u, v) => uwGround(UW.CX + x + u * c + v * s, UW.CZ + z - u * s + v * c);
  let top, mean;
  // Сначала девять точек: почти все негодные места отпадают уже на них.
  for (const step of [PAD, 1.1]) {
    let sum = 0,
      n = 0;
    top = -1e9;
    for (let u = -PAD; u <= PAD + 0.01; u += step)
      for (let v = -PAD; v <= PAD + 0.01; v += step) {
        const h = at(u, v);
        if (h === null || h - UW.Y0 > q[1] + 11) return null;
        top = max(top, h);
        sum += h;
        n++;
      }
    mean = sum / n;
    if (top + 0.35 - mean > (step === PAD ? 17 : 15) + (loose ? 4 : 0) || top - UW.Y0 < q[1] - 5) return null; // стояла бы на ходулях или в яме
  }
  const y = top + 0.35;
  // Ступени: вниз к дороге, пока не лягут на камень.
  for (let k = 1; k <= 26; k++) {
    const u = PAD + k * RUN,
      h = y - k * RISE;
    let lo = 1e9,
      hi = -1e9;
    for (const v of [-1.2, -0.6, 0, 0.6, 1.2])
      for (const e of [0.1, 0.45]) {
        const g = at(u - e, v);
        if (g === null) return null;
        lo = min(lo, g);
        hi = max(hi, g);
      }
    if (hi > h + 0.45) return null; // камень поперёк лестницы
    if (lo > h - 0.35) {
      const foot = hypot(x + u * c - q[0], z - u * s - q[2]);
      return foot < half + (loose ? 3.5 : 1.5) && abs(h - UW.Y0 - q[1]) < (loose ? 7 : 5) ? { x, z, y, yaw, steps: k, cost: y - mean + k * 0.3 } : null;
    }
  }
  return null;
}

let sites = null;
export function ruinSites() {
  if (sites) return sites;
  if (!UW.ready) return [];
  sites = [];
  const busy = [...BARRELS, ...CAMPS].map(([x, z]) => [x, z]);
  for (const [index, { hill, th, r0, r1 }] of ZONES.entries()) {
    let best = null;
    // Ничего не нашлось — ищем чаще, с поворотом площадки и по мягким правилам.
    for (const [loose, turns] of [[false, [0]], [true, [0, -0.6, 0.6]]])
      for (const road of best ? [] : ROADS) {
      const { line, half } = road;
      if (!!road.hill !== !!hill) continue;
      for (let i = 2; i < line.length - 2; i += loose ? 2 : 3) {
        const q = line[i],
          r = hypot(q[0], q[2]);
        if (best?.cost < (loose ? 12 : 4.5) || r < r0 || r > r1 || Math.cos(atan2(q[2], q[0]) - th) < 0.85) continue;
        const dx = line[i + 2][0] - line[i - 2][0],
          dz = line[i + 2][2] - line[i - 2][2],
          l = hypot(dx, dz) || 1;
        for (const side of [-1, 1])
          for (let d = half + PAD + 0.5; d < half + PAD + 10; d += 1.5) {
            const x = q[0] - (dz / l) * side * d,
              z = q[2] + (dx / l) * side * d;
            if (freeAt(x, z, 9) < 0 || busy.some(([a, b]) => hypot(a - x, b - z) < 12)) continue;
            // лицом к дороге: местная ось +X смотрит на точку дороги
            for (const turn of turns) {
              const f = fit(x, z, atan2(z - q[2], q[0] - x) + turn, q, half, loose);
              if (f && (!best || f.cost < best.cost)) best = f;
            }
          }
      }
    }
    if (!best) continue;
    busy.push([best.x, best.z]);
    // Номер — от зоны, а не по порядку: на нём держатся сохранённые бочки и рюкзаки. Вид — по порядку, чтобы на любых горах были все четыре.
    sites.push({ ...best, x: UW.CX + best.x, z: UW.CZ + best.z, kind: KINDS[sites.length % KINDS.length], index });
  }
  return sites;
}
// Местная точка данжа → мир
export function ruinPoint(s, [u, h, v]) {
  const c = Math.cos(s.yaw),
    n = Math.sin(s.yaw);
  return { x: s.x + u * c + v * n, y: s.y + h, z: s.z - u * n + v * c };
}
// Бочка или останки данжа с этим номером: место в мире, или null, если данжа на этих горах нет
export function ruinSpot(index, what) {
  const s = ruinSites().find((q) => q.index === index);
  return s ? { ...ruinPoint(s, LOOT[s.kind][what]), face: s.yaw + LOOT[s.kind].face } : null;
}
