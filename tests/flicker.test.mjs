import test from 'node:test';
import assert from 'node:assert/strict';

// Мигание досок: две видимые грани разного цвета в одной плоскости — телефон рисует то одну, то другую.
// Собираем дом из всех деталей и ищем такие пары.
globalThis.location ??= { search: '', hash: '' };
globalThis.Image ??= class {};
const { pieceParts } = await import('../game/src/base.js');

// второй дом рядом: в нём остальные детали
function more(a) {
  const X = 20, TR = 3 / (2 * Math.sqrt(3)), k = [[0.75, TR / 2, Math.PI / 3], [-0.75, TR / 2, -Math.PI / 3]], cz = 4.5 + TR;
  const cells = [[0, 0], [3, 0], [0, 3], [3, 3]];
  return [
    ...cells.map(([x, z]) => a('fnd', X + x, 1, z)), a('steps', X, 1, -3, Math.PI), a('arch', X, 1, -1.5, 0, { door: { open: true } }), a('wall', X + 3, 1, -1.5), a('wall', X + 3, 1, 4.5), a('arch', X, 1, 4.5, 0, { door: { open: false, lock: { auth: [] } } }),
    ...[0, 3].flatMap((z) => [a('wall', X - 1.5, 1, z, Q), a('window', X + 4.5, 1, z, Q)]), a('ustairs', X, 1, 3), a('spiral', X + 3, 1, 3),
    a('hatch', X + 3, 4, 0, 0, { door: { open: false, lock: { auth: [] } } }), a('hatch', X, 4, 0, 0, { door: { open: true } }),
    a('arch', X + 1.5, 1, 3, Q),
    a('tfnd', X, 1, cz), a('tfloor', X, 4, cz), a('troof', X, 7, cz), ...k.flatMap(([x, z, r]) => [a('window', X + x, 1, cz + z, r), a('low', X + x, 4, cz + z, r), a('wall', X + x, 5.5, cz + z, r)]),
    ...[-1.5, 4.5].flatMap((z) => [0, 3].flatMap((x) => [a('half', X + x, 4, z), a('low', X + 6 + x, 4, z)])), a('roof', X, 5.5, 0), a('roof', X + 3, 5.5, 0), a('roof', X, 5.5, 3, Math.PI), a('roof', X + 3, 5.5, 3, Math.PI),
  ];
}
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
    // новые детали: ступени, треугольный эркер под шатром, люк, лестницы, арка, перила, полстены под крышей
    ...more(a),
  ];
}
// Треугольники деталей и закрытые прямые коробки (за ними ничего не видно)
function read(pieces) {
  const tris = [], boxes = [];
  for (const p of pieces) for (const { attributes: { position: { array: A }, color: { array: C }, aFx: { array: F }, uv } } of pieceParts(p, null, pieces)) {
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], color = [...C.slice(0, 3)].join() + (F[2] > 5.5 && F[2] < 8.5 ? ' рисунок ' + F[2] + ' ' + [...uv.array.slice(0, 6)].join() : '');   // с рисунком одного цвета мало: доски разные
    A.forEach((v, i) => { lo[i % 3] = Math.min(lo[i % 3], v); hi[i % 3] = Math.max(hi[i % 3], v); });
    if (A.length === 108 && A.every((v, i) => Math.min(v - lo[i % 3], hi[i % 3] - v) < 1e-3)) boxes.push({ lo, hi });
    for (let i = 0; i < A.length; i += 9) {
      const P = [0, 3, 6].map((k) => [A[i + k], A[i + k + 1], A[i + k + 2]]), [u, w] = [1, 2].map((k) => AX.map((m) => P[k][m] - P[0][m]));
      const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n);
      if (l > 1e-6) tris.push({ t: p.t, P, color, lo: AX.map((m) => Math.min(P[0][m], P[1][m], P[2][m])), hi: AX.map((m) => Math.max(P[0][m], P[1][m], P[2][m])), area: l / 2, n: n.map((v) => v / l), d: AX.reduce((q, m) => q + n[m] / l * P[0][m], 0) });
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
    if (AX.some((m) => a.lo[m] > b.hi[m] + 0.01 || b.lo[m] > a.hi[m] + 0.01)) continue;   // далеко друг от друга
    if (a.color === b.color || a.n[0] * b.n[0] + a.n[1] * b.n[1] + a.n[2] * b.n[2] < 0.9999) continue;
    if (a.area > b.area) [a, b] = [b, a];
    let seen = 0, all = 0;
    for (let u = 0.5; u < N; u++) for (let v = 0.5; u + v < N; v++) {
      all++;
      const x = AX.map((m) => a.P[0][m] + (a.P[1][m] - a.P[0][m]) * u / N + (a.P[2][m] - a.P[0][m]) * v / N);
      if (inside(b, x) && !hidden(AX.map((m) => x[m] + a.n[m] * 0.006))) seen++;
    }
    if (seen) found.push({ pair: `${a.t}+${b.t} ${a.n.map((v) => v.toFixed(1))} d${a.d.toFixed(2)}`, area: a.area * seen / all });
  }
  return found;
}

const top = (list) => { const m = {}; for (const f of list) m[f.pair] = (m[f.pair] || 0) + f.area; return Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, 14).map(([k, v]) => k + ' = ' + v.toFixed(3)).join('; '); };
test('Доски и камни дома не мигают: видимых граней в одной плоскости нет', () => {
  for (const g of [1, 2, 3]) for (const open of [false, true]) {
    const list = fights(house(g, open)), area = list.reduce((n, f) => n + f.area, 0);
    assert.ok(area < 0.05, `уровень ${g}: ${area.toFixed(3)} м² — ${top(list)}`);
  }
});

// Стены улучшают по одной, поэтому рядом стоят дерево, камень и железо
test('На стыках разных материалов дом тоже не мигает', () => {
  let R = 7;
  const rnd = () => (R = (R * 16807) % 2147483647) / 2147483647;
  for (let k = 0; k < 3; k++) {
    const H = house(1, false);
    for (const p of H) p.g = 1 + Math.floor(rnd() * 3);
    const list = fights(H).filter((f) => !/ 0.0,-1.0,0.0 /.test(f.pair)), area = list.reduce((n, f) => n + f.area, 0);   // снизу на стену не посмотреть: там пол
    assert.ok(area < 0.05, `дом ${k}: ${area.toFixed(3)} м² — ${top(list)}`);
  }
});

// Щель тоньше точки экрана рассыпается в пунктир и рябит: серединка под обшивкой должна уметь светлеть (код 9, flora.js)
test('Под полом и стенами серединка с кодом 9, щели между рядами попадают на целые числа', () => {
  for (const g of [1, 2, 3]) for (const [t, pitch] of [['fnd', g === 1 ? 0.3 : g === 2 ? 0.75 : 1], ['floor', g === 1 ? 0.3 : g === 2 ? 0.75 : 1], ['wall', 0], ['tfloor', 0], ['hatch', 0]]) {
    const parts = pieceParts({ id: 'q', t, g, x: 0, y: 0, z: 0, r: 0 }, null), cores = parts.filter((q) => q.attributes.aFx.array[2] > 8.5);
    assert.ok(cores.length, `${t} уровень ${g}: нет серединки с кодом 9`);
    for (const q of cores) { const k = (q.attributes.aFx.array[2] - 9) * 100; assert.ok(k > 1 && k < 40, `${t} ${g}: светлеет в ${k} раз`); }
    if (pitch) { const q = cores.at(-1), P = q.attributes.position, U = q.attributes.uv; for (let i = 0; i < P.count; i++) assert.ok(Math.abs(U.getX(i) - (P.getX(i) + 1.5) / pitch) < 1e-4, t); }
  }
});

// Сквозь щель боковины светил верх нижней доски: оранжевый пунктир на тёмной стороне фундамента
test('У боковины фундамента нет граней, смотрящих вверх в щель, а за щелью есть серединка', () => {
  for (const t of ['fnd', 'tfnd']) for (const g of [1, 2, 3]) {
    const parts = pieceParts({ id: 'q', t, g, x: 0, y: 0, z: 0, r: 0 }, null);
    let skirts = 0, cores = 0;
    for (const q of parts) {
      const P = q.attributes.position.array, N = q.attributes.normal.array, ys = [];
      for (let i = 1; i < P.length; i += 3) ys.push(P[i]);
      const h = Math.max(...ys) - Math.min(...ys), top = Math.max(...ys);
      if (q.attributes.aFx.array[2] > 8.5) { if (h > 1) cores++; continue; }
      if (top > -0.125 || h > 0.5) continue;   // настил и столбики
      skirts++;
      for (let i = 1; i < N.length; i += 3) assert.ok(Math.abs(N[i]) < 0.5, `${t} уровень ${g}: видна верхняя или нижняя грань`);
    }
    assert.ok(skirts > 10 && cores > 0, `${t} ${g}: рядов ${skirts}, серединок ${cores}`);
  }
});
