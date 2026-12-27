// Центр долины (мир): ось луча.
export const VALLEY = { x: 452, z: -205 };
// Координаты в метрах от луча. Вход в храм со стороны жилой поляны (+X).
export const TEMPLE_FLOOR = 13.8;
export const RIDGES = [0, 2.13, -1.8];
export function ridgePoint(i, distance, across) {
  const x = Math.cos(RIDGES[i]),
    z = Math.sin(RIDGES[i]);
  return [x * distance - z * across, z * distance + x * across];
}

// Четыре старших великана (первый — Материнское дерево) стоят двумя парами на ровных террасах,
// подальше от храма. Между соседями 76,4 м: на эту длину рассчитаны ветви и лианы.
const PAIR = 76.4;
export const ELDERS = [[271.16, 218], [21, 262]].flatMap(([deg, r]) => {
  const a = (deg * Math.PI) / 180;
  return [[a, r], [a + 2 * Math.asin(PAIR / 2 / r), r]];
});

// [x, z, вид, высота над полом храма]. Без высоты бочка стоит на земле.
// Первые восемь — в храме и у его входа, дальше полки трёх гор. Номера мест добычи постоянны, чтобы сохранялись мешки и таймеры.
export const BARRELS = [
  [38, 20, 0],
  [13, -13, 0, 0],
  [-20, 20, 0, 0],
  [-13, -21, 0, 7],
  [20, 28, 1, 7],
  [-5, -20.5, 0, 14],
  [38, -20, 0],
  [20, 10, 1, 14],
  ...RIDGES.flatMap((_, i) =>
    [
      [254, 3, 0],
      [295, -25, 1],
      [321, 25, 1],
      [364, 0, 2],
      [396, -4, 2],
    ].map(([r, d, k]) => [...ridgePoint(i, r, d), k])
  ),
];
export const CAMPS = [
  [-13, 6, 0, 0],
  [28, -12, 0, 7],
  [-28, -20, 0, 14],
  ...RIDGES.flatMap((_, i) => [ridgePoint(i, 277, 10), ridgePoint(i, 339, -18), ridgePoint(i, 394, 6)]),
];
// Бочки мини-данжей: места у них нет, его находит ruins-plan.js на готовых горах. Последнее число — номер данжа.
export const RUIN_BARRELS = Array.from({ length: 8 }, (_, i) => [0, 0, i % 2 ? 2 : 1, undefined, i]);
