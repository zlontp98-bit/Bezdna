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
    a('floor', 0, 4, 0), a('floor', 3, 4, 0), a('floor', 0, 4, 3), a('stairs', 3, 1, 3),
    a('wall', 0, 4, -1.5), a('wall', -1.5, 4, 0, Q), a('doorway', 1.5, 4, 0, Q), a('window', 0, 4, 1.5),
  ];
}
// прямые коробки детали: габариты и цвет
function boxes(pieces) {
  const out = [];
  for (const p of pieces) for (const { attributes: { position: { array: A }, color: { array: C } } } of pieceParts(p, null)) {
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    A.forEach((v, i) => { lo[i % 3] = Math.min(lo[i % 3], v); hi[i % 3] = Math.max(hi[i % 3], v); });
    if (A.length === 108 && A.every((v, i) => Math.min(v - lo[i % 3], hi[i % 3] - v) < 1e-3)) out.push({ t: p.t, lo, hi, color: C.slice(0, 3).join() });
  }
  return out;
}
function fights(pieces) {
  const B = boxes(pieces), found = [];
  const hidden = (x) => B.some((b) => AX.every((k) => x[k] > b.lo[k] + 1e-4 && x[k] < b.hi[k] - 1e-4));
  for (const ax of AX) for (const side of ['lo', 'hi']) {
    const F = [...B].sort((a, b) => a[side][ax] - b[side][ax]), [u, w] = AX.filter((k) => k !== ax), sg = side === 'hi' ? 1 : -1;
    for (let i = 0; i < F.length; i++) for (let j = i + 1; j < F.length && F[j][side][ax] - F[i][side][ax] < 0.004; j++) {
      const a = F[i], b = F[j], at = (k) => [Math.max(a.lo[k], b.lo[k]), Math.min(a.hi[k], b.hi[k])], U = at(u), W = at(w);
      if (a.color === b.color || U[1] - U[0] < 0.004 || W[1] - W[0] < 0.004) continue;
      let seen = 0;
      for (let m = 0; m < 25; m++) {
        const x = [];
        x[ax] = (sg > 0 ? Math.max(a.hi[ax], b.hi[ax]) : Math.min(a.lo[ax], b.lo[ax])) + sg * 0.006;
        x[u] = U[0] + (U[1] - U[0]) * ((m % 5) + 0.5) / 5; x[w] = W[0] + (W[1] - W[0]) * (Math.floor(m / 5) + 0.5) / 5;
        if (!hidden(x)) seen++;
      }
      const area = (U[1] - U[0]) * (W[1] - W[0]) * seen / 25;
      if (area > 0.002) found.push({ pair: `${a.t}+${b.t} ${'xyz'[ax]}${sg}`, area });
    }
  }
  return found;
}

test('Доски и камни дома не мигают: видимых граней в одной плоскости нет', () => {
  for (const g of [1, 2]) for (const open of [false, true]) {
    const list = fights(house(g, open)), area = list.reduce((n, f) => n + f.area, 0);
    assert.ok(area < 0.05, `уровень ${g}: ${area.toFixed(3)} м² — ${[...new Set(list.map((f) => f.pair))].join(', ')}`);
  }
});
