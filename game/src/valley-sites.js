import { UW, uwGround, uwSpace } from './underworld.js';
import { TEMPLE_FLOOR } from './valley-plan.js';
import { ruinSpot } from './ruins-plan.js';

// На скалах ищем ровную опору вокруг метки, не переносим добычу на соседний ярус.
// ruin — номер мини-данжа: бочка стоит в нём.
export function valleySite([dx, dz, kind, floor, ruin]) {
  if (ruin !== undefined) {
    const spot = ruinSpot(ruin, 'barrel');
    return spot && { x: spot.x, y: spot.y, z: spot.z, kind };
  }
  const cx = UW.CX + dx,
    cz = UW.CZ + dz;
  if (floor !== undefined) return { x: cx, z: cz, y: UW.Y0 + TEMPLE_FLOOR + floor, kind };
  const base = uwGround(cx, cz);
  for (let i = 0; i < 100; i++) {
    const x = cx + Math.cos(i * 2.4) * 0.5 * Math.sqrt(i),
      z = cz + Math.sin(i * 2.4) * 0.5 * Math.sqrt(i);
    const y = uwGround(x, z);
    if (Math.abs(y - base) > 1.2 || uwSpace(x, z, y + 2) == null) continue;
    if (
      [
        [0.75, 0],
        [-0.75, 0],
        [0, 0.75],
        [0, -0.75],
      ].every(([a, b]) => Math.abs(uwGround(x + a, z + b) - y) < 0.24)
    )
      return { x, y, z, kind };
  }
  return null;
}
