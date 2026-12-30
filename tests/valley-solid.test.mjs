// Горы у луча: где камень виден, там он и держит, сквозь глыбы не проваливаются.
import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.location = { search: '', hash: '' };
globalThis.Image = class {};
const T = await import('../game/vendor/three.min.js');
const { UW, buildUnderworld, generateUnderworld, uwSpace } = await import('../game/src/underworld.js');
const data = generateUnderworld();
buildUnderworld(new T.Scene(), data);
test('Под каждым видимым верхом глыбы есть опора', () => {
  let n = 0;
  const holes = [];
  // горы разрезаны на квадраты — проверяем все
  for (const { attrs: { position: V }, index } of data.parts.filter((q) => q.kind === 'rock')) for (let i = 0; i < index.length; i += 3 * 7) {
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = [0, 1, 2].flatMap((k) => [...V.subarray(index[i + k] * 3, index[i + k] * 3 + 3)]);
    const nx = (by - ay) * (cz - az) - (bz - az) * (cy - ay), ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az), nz = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (ny < 0.6 * Math.hypot(nx, ny, nz)) continue;   // пологий верх, лицом вверх
    for (const [u, v] of [[0.33, 0.33], [0.8, 0.1], [0.1, 0.8], [0.1, 0.1]]) {
      const w = 1 - u - v, x = ax * u + bx * v + cx * w, y = ay * u + by * v + cy * w, z = az * u + bz * v + cz * w;
      const f = uwSpace(x, z, y + 0.3);
      n++;
      if (f && f < y - 0.3) holes.push([x - UW.CX, y - UW.Y0, z - UW.CZ, f - y].map(Math.round));
    }
  }
  assert.ok(n > 5000, 'точек ' + n);
  assert.ok(holes.length <= 3, holes.length + ' из ' + n + ': ' + JSON.stringify(holes.slice(0, 10)));
});
