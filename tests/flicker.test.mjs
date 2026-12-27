import test from 'node:test';
import assert from 'node:assert/strict';

// Мигание досок: две видимые грани разного цвета в одной плоскости — телефон рисует то одну, то другую.
// Собираем дом из всех деталей и ищем такие пары.
globalThis.location ??= { search: '', hash: '' };
globalThis.Image ??= class {};
const { pieceParts } = await import('../game/src/base.js');

const Q = Math.PI / 2, AX = [0, 1, 2];
function house(g, open) {
  let n = 0;
  const a = (t, x, y, z, r = 0, more = {}) => ({ id: 'p' + n++, t, g, x, y, z, r, ...more });
  return [
    a('fnd', 0, 1, 0), a('fnd', 3, 1, 0), a('fnd', 0, 1, 3), a('fnd', 3, 1, 3),
    a('wall', 0, 1, -1.5), a('window', 3, 1, -1.5, 0, { bars: 1 }), a('wall', -1.5, 1, 0, Q), a('doorway', -1.5, 1, 3, Q, { door: { open, lock: { auth: [] } } }),
    a('wall', 4.5, 1, 0, Q), a('window', 4.5, 1, 3, Q), a('wall', 0, 1, 4.5), a('wall', 3, 1, 4.5), a('doorway', 1.5, 1, 0, Q),
    a('floor', 0, 4, 0), a('floor', 3, 4, 0), a('floor', 0, 4, 3), a('roof', 0, 7, 0), a('roof', 3, 7, 0), a('roof', 3, 7, 3, 2 * Q), a('stairs', 3, 1, 3),
    a('wall', 0, 4, -1.5), a('wall', -1.5, 4, 0, Q), a('doorway', 1.5, 4, 0, Q), a('window', 0, 4, 1.5),
  ];
}
// Треугольники деталей и закрытые прямые коробки (за ними ничего не видно)
function read(pieces) {
  const tris = [], boxes = [];
  for (const p of pieces) for (const { attributes: { position: { array: A }, color: { array: C } } } of pieceParts(p, null)) {
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], color = [...C.slice(0, 3)].join();
    A.forEach((v, i) => { lo[i % 3] = Math.min(lo[i % 3], v); hi[i % 3] = Math.max(hi[i % 3], v); });
    if (A.length === 108 && A.every((v, i) => Math.min(v - lo[i % 3], hi[i % 3] - v) < 1e-3)) boxes.push({ lo, hi });
    for (let i = 0; i < A.length; i += 9) {
      const P = [0, 3, 6].map((k) => [A[i + k], A[i + k + 1], A[i + k + 2]]), [u, w] = [1, 2].map((k) => AX.map((m) => P[k][m] - P[0][m]));
      const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n);
      if (l > 1e-6) tris.push({ t: p.t, P, color, area: l / 2, n: n.map((v) => v / l), d: AX.reduce((q, m) => q + n[m] / l * P[0][m], 0) });
    }
  }
  return { tris, boxes };
}
const inside = (T, x) => [0, 1, 2].every((k) => {
  const a = T.P[k], b = T.P[(k + 1) % 3], e = AX.map((m) => b[m] - a[m]), v = AX.map((m) => x[m] - a[m]);
  return T.n[0] * (e[1] * v[2] - e[2] * v[1]) + T.n[1] * (e[2] * v[0] - e[0] * v[2]) + T.n[2] * (e[0] * v[1] - e[1] * v[0]) > 1e-4;
});
function fights(pieces) {
  const { tris, boxes } = read(pieces), found = [], N = 12;
  const hidden = (x) => boxes.some((b) => AX.every((k) => x[k] > b.lo[k] + 1e-4 && x[k] < b.hi[k] - 1e-4));
  tris.sort((a, b) => a.d - b.d);
  for (let i = 0; i < tris.length; i++) for (let j = i + 1; j < tris.length && tris[j].d - tris[i].d < 0.004; j++) {
    let a = tris[i], b = tris[j];
    if (a.color === b.color || a.n[0] * b.n[0] + a.n[1] * b.n[1] + a.n[2] * b.n[2] < 0.9999) continue;
    if (a.area > b.area) [a, b] = [b, a];
    let seen = 0, all = 0;
    for (let u = 0.5; u < N; u++) for (let v = 0.5; u + v < N; v++) {
      all++;
      const x = AX.map((m) => a.P[0][m] + (a.P[1][m] - a.P[0][m]) * u / N + (a.P[2][m] - a.P[0][m]) * v / N);
      if (inside(b, x) && !hidden(AX.map((m) => x[m] + a.n[m] * 0.006))) seen++;
    }
    if (seen) found.push({ pair: `${a.t}+${b.t} ${a.n.map((v) => v.toFixed(1))}`, area: a.area * seen / all });
  }
  return found;
}

test('Доски и камни дома не мигают: видимых граней в одной плоскости нет', () => {
  for (const g of [1, 2]) for (const open of [false, true]) {
    const list = fights(house(g, open)), area = list.reduce((n, f) => n + f.area, 0);
    assert.ok(area < 0.05, `уровень ${g}: ${area.toFixed(3)} м² — ${[...new Set(list.map((f) => f.pair))].join(', ')}`);
  }
});
