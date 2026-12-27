import { n3, fbm, smax } from './fused.js';

// ПАУЧЬИ ГНЁЗДА: три боковые комнаты в пещере после озера. Каждая в стороне от дороги, вход — низкий лаз.
// Комнаты вырезаем из готовой пещеры последними: ни один камень, кристалл или кусок руды не сдвигается,
// и дороги ботов (bots/routes.js) остаются прежними.
// door — точка в ходе, откуда идёт лаз; c — середина комнаты (x, z); r — радиус, h — до свода.
export const NEST_PLAN = [
  { id: 'n1', door: [66, -206, -206], c: [73, -230], r: 8, h: 6.6 },       // верхняя линия, за залом у озера
  { id: 'n2', door: [-149, -204, -134], c: [-150, -154], r: 8.5, h: 7 },   // верхний ход от второго зала
  { id: 'n3', door: [-49, -234, -245], c: [-54, -270], r: 9, h: 7.4 },     // нижняя линия, по дороге к спуску
];
const HW = 2.3, HH = 3.6, S = 7100;

// Высоты считаем от настоящего пола хода (field — готовая пещера)
export function placeNests(field) {
  return NEST_PLAN.map((q) => {
    const [x, y0, z] = q.door;
    let y = y0 + 2;
    for (let k = 0; k < 40 && field(x, y, z) < 0; k++) y += 0.2;
    for (let k = 0; k < 160 && field(x, y, z) > 0; k++) y -= 0.05;
    const L = Math.hypot(q.c[0] - x, q.c[1] - z);
    return { ...q, a: [x, y, z], c: [q.c[0], y - 0.4, q.c[1]], ux: (q.c[0] - x) / L, uz: (q.c[1] - z) / L, L };
  });
}

// > 0 в воздухе комнаты или лаза, примерно расстояние до стены
function nestAir(q, x, y, z) {
  const bump = 0.35 * fbm(x / 4, 1.3, z / 4, S), n = 1.1 * n3(x / 4.5, y / 4.5, z / 4.5, S + 3) + 0.45 * n3(x / 2, y / 2, z / 2, S + 5);
  const fy = q.c[1] + bump, dx = x - q.c[0], dz = z - q.c[2];
  // пол, на нём купол: стены у пола расходятся, свод неровный
  const k = Math.hypot(dx / q.r, dz / q.r, Math.max(0, y - fy) / q.h);
  const room = Math.min((1 - k) * Math.min(q.r, q.h) + n, y - fy);
  // лаз чуть петляет, пол ведёт от пола хода к полу комнаты
  const al = (x - q.a[0]) * q.ux + (z - q.a[2]) * q.uz, t = Math.max(0, Math.min(1, al / q.L));
  const side = (x - q.a[0]) * -q.uz + (z - q.a[2]) * q.ux - 1.3 * Math.sin(t * Math.PI * 2);
  const cy = q.a[1] + (q.c[1] - q.a[1]) * t + bump * t;
  const end = Math.max(0, al - q.L, -al);
  const lane = Math.min((1 - Math.hypot(side / HW, Math.max(0, y - cy) / HH, end / HW)) * HW + n * 0.35, y - cy);
  return Math.max(room, lane);
}

// поле пещеры с вырезанными гнёздами
export function carveNests(field, nests) {
  return (x, y, z, out) => {
    let d = field(x, y, z, out);
    for (const q of nests) {
      if (Math.abs(y - q.c[1]) > 26 || Math.hypot(x - (q.a[0] + q.c[0]) / 2, z - (q.a[2] + q.c[2]) / 2) > q.L / 2 + q.r + 18) continue;
      d = smax(d, nestAir(q, x, y, z), 0.3);
    }
    return d;
  };
}
