import { FINDS, findBow } from './finds.js';
// План заброшенного храма у луча. Местный ноль — ось луча на полу первого этажа, вход со стороны +X.
// Храм стоит на сетке 8×8 клеток по 8 м, в середине двор 4×4 клетки: над ним нет крыши, сквозь него бьёт луч.
export const HALF = 32,
  CELL = 8,
  STOREY = 7,
  YARD = 16;

// Перекрытия над первым, вторым и третьим этажом. Строка — клетки вдоль X, строки идут по Z от −32 к +32.
// # — плита, точка — провал (или лестница), пробел — двор.
export const FLOORS = [
  ['###..###', '########', '##    ##', '##    #.', '##    #.', '.#    ##', '.#####.#', '########'],
  ['#####..#', '########', '.#    ##', '#.    ##', '##    ##', '##    ##', '##...###', '###..###'],
  ['##....##', '#......#', '........', '......#.', '#.......', '#.......', '##....##', '##...###'],
];
export const slabAt = (level, i, j) => FLOORS[level - 1]?.[j]?.[i] === '#';
export const cellOf = (v) => Math.floor((v + HALF) / CELL);

// Наружные стены по этажам: w — окно, s — глухая, b — обвалилась, p — низкий край, точка — проём.
export const WALLS = [
  { n: 'swwwwbws', s: 'wwwbwwws', w: 'wwwssbww', e: 'sww..wws' },
  { n: 'sww.bwws', s: 'wwbwwbww', w: 'swbwwb.w', e: 'wbw..wbw' },
  { n: 'wbp..b.w', s: 'sswbbpbw', w: 'b.bwbpbs', e: 'wb....bw' },
];

// Две печати открывают общую сокровищницу на первом этаже.
export const SEALS = [
  [20, 7, -20],
  [26, 14, 0],
];
export const VAULT = { door: [-24, 0, 0], chest: [-28, 0, 0] };

// Тайные комнаты: угловая клетка, пол и сторона двери. Каждую открывает один ключ.
export const SECRETS = [
  { id: 'low', cell: [7, 7], y: 0, side: -1 },
  { id: 'mid', cell: [0, 0], y: 7, side: 1 },
  { id: 'top', cell: [0, 7], y: 14, side: 1 },
].map((r) => {
  const x = -HALF + (r.cell[0] + 0.5) * CELL,
    z = -HALF + (r.cell[1] + 0.5) * CELL;
  return { ...r, x, z, door: [x + r.side * 4, r.y, z], chest: [x - r.side * 1.6, r.y, z] };
});

// Добыча тайных комнат: [предмет, сколько, шанс]. Арбалет с болтами добавляет findBow.
export const SECRET_LOOT = [
  ['glub', 30, 1],
  ['gear', 2, 1],
  ['charge', 1, 0.6],
  ['ration', 2, 0.5],
];
export function secretLoot(random = Math.random) {
  const loot = {};
  for (const [id, n, chance] of SECRET_LOOT) if (random() < chance) loot[id] = n;
  return Object.assign(loot, findBow(FINDS.temple, random));
}
