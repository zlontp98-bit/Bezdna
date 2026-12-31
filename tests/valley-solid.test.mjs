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

// Андрюха 2026-12-31: в горах странные текстуры, а за ними пустота. Причин было две: щели в стене у вершин и вывернутые грани
test('Стена у вершин гор цельная, свод не свисает занавесом', () => {
  const { CE } = data, n = Math.sqrt(CE.length);
  let hang = 0;
  for (let k = 0; k < CE.length; k++) { const x = (k % n) * 3 - 528, z = Math.floor(k / n) * 3 - 528; if (Math.hypot(x, z) < 470 && !(x < -400 && Math.abs(z) < 30) && CE[k] < 190) hang++; }
  assert.equal(hang, 0);
});
test('Камни не видны насквозь: изнанку глыбы снаружи почти нигде не встретить', () => {
  const V = data.SOLID, S = 50, body = new Map();
  V.id.forEach((r, t) => { if (!body.has(r)) body.set(r, []); body.get(r).push(t); });
  let rays = 0, bad = 0;
  for (const [r, list] of body) {
    if (r % 5) continue;
    let lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    for (const t of list) for (let k = 0; k < 9; k++) { const v = V.pos[t * 9 + k] / S; lo[k % 3] = Math.min(lo[k % 3], v); hi[k % 3] = Math.max(hi[k % 3], v); }
    for (const ax of [0, 2]) for (const dir of [1, -1]) for (let i = 1; i < 8; i++) for (let j = 1; j < 8; j++) {
      const b = ax === 0 ? 2 : 0, u = lo[b] + (hi[b] - lo[b]) * (i / 8 + 0.0031), y = lo[1] + (hi[1] - lo[1]) * (j / 8 + 0.0017);
      let best = 1e9, face = 0;
      for (const t of list) {
        const p = (k, c) => V.pos[t * 9 + k * 3 + c] / S, [a, q, c] = [0, 1, 2].map((k) => [p(k, b) - u, p(k, 1) - y]);
        const w0 = q[0] * c[1] - q[1] * c[0], w1 = c[0] * a[1] - c[1] * a[0], w2 = a[0] * q[1] - a[1] * q[0], d = w0 + w1 + w2;
        if (d === 0 || ((w0 < 0 || w1 < 0 || w2 < 0) && (w0 > 0 || w1 > 0 || w2 > 0))) continue;
        const at = dir * (p(0, ax) * w0 + p(1, ax) * w1 + p(2, ax) * w2) / d;
        if (at < best) { best = at; face = Math.sign(d) * (ax === 0 ? -1 : 1) * dir; }   // куда смотрит ближайшая грань
      }
      if (face) { rays++; if (face > 0) bad++; }
    }
  }
  assert.ok(rays > 20000 && bad < rays * 0.001, `изнанка в ${bad} из ${rays}`);
});
