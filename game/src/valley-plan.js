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

// Большая общая полка, две стороны скального зубца и гребень у выхода.
// Номера мест добычи постоянны, чтобы сохранялись мешки и таймеры.
export const BARRELS = [
  [15, 8, 0],
  [9, -9, 0],
  [-4, 16, 0],
  [-6, -14, 0],
  [-16, 10, 1],
  [-15, -10, 0],
  [28, 8, 0],
  [30, -10, 1],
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
  [-4, -10],
  [10, 15],
  [-15, -14],
  ...RIDGES.flatMap((_, i) => [ridgePoint(i, 277, 10), ridgePoint(i, 339, -18), ridgePoint(i, 394, 6)]),
];
