// Пределы тяжести моделей (game/src/limits.js). Новые вещи, звери и детали дома попадают сюда сами.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../game/vendor/three.min.js';
globalThis.location ??= { search: '', hash: '' };
globalThis.Image ??= class {};
const { MODELS, PLACES, FRAME_MAX } = await import('../game/src/limits.js');
const { PATHS } = await import('../game/src/bench.js');
const { weigh } = await import('../game/src/frame-weight.js');
const { heldGeometry } = await import('../game/src/held-items.js');
const { ITEMS } = await import('../game/src/inventory.js');
const { SHAPES, shapeOf } = await import('../game/src/beast-view.js');
const { spiderMesh } = await import('../game/src/spider-view.js');
const { buildModel } = await import('../game/src/player.js');
const { pieceParts } = await import('../game/src/base.js');
const B = await import('../game/src/build/engine.js');

const meshes = (root, all) => { const out = []; const go = (o) => { if (!all && !o.visible) return; if (o.geometry?.attributes.position) out.push(o); o.children.forEach(go); }; go(root); return out; };
const sum = (list) => list.reduce((s, m) => s + weigh(m.geometry, m), 0);
// сразу все нарушители, с весом: видно, что облегчать
function check(kind, list) {
  assert.ok(list.length, kind);
  for (const [name, n] of list) assert.ok(n > 0, `${name}: вес не посчитан`);
  const heavy = list.filter(([, n]) => n > MODELS[kind]).map(([name, n]) => `${name} ${n}`);
  assert.deepEqual(heavy, [], `тяжелее предела «${kind}» (${MODELS[kind]} вершин)`);
  if (process.env.WEIGHTS) console.log(kind, MODELS[kind], list.sort((a, b) => b[1] - a[1]).slice(0, 6).map((q) => q.join(' ')).join(', '));
}
test('Вещи в руке', () => check('вещь в руке', Object.keys(ITEMS).map((id) => [id, weigh(heldGeometry(id))])));
test('Герой и всё, что на нём бывает', () => {
  const root = buildModel({ color: 0xff7a52 }).root;
  check('герой', [['герой', sum(meshes(root))]]);
  check('часть героя', meshes(root, true).map((m, i) => [m.name || 'часть ' + i, weigh(m.geometry, m)]));
});
test('Звери и пауки', () => {
  check('зверь', SHAPES.map((k) => [k, weigh(shapeOf(k).geo)]));
  check('паук', [false, true].map((v) => [v ? 'фиолетовый' : 'обычный', sum(meshes(spiderMesh(v), true))]));
});
test('Детали дома из каждого материала', () => {
  const list = [];
  for (const t of Object.keys(B.PIECES)) for (const g of Object.keys(B.TIERS).map(Number)) {
    const p = { id: 'p', t, g, x: 0, y: 1, z: 0, r: 0, by: 'a', ...(['doorway', 'hatch', 'arch'].includes(t) ? { door: { open: false } } : {}) };
    list.push([`${t}, материал ${g}`, pieceParts(p, () => 0.5, [p], false).reduce((s, q) => s + weigh(q), 0)]);
  }
  check('деталь дома', list);
});
test('У каждого места на пути замера есть предел', () => {
  assert.deepEqual(Object.values(PATHS).flatMap((P) => P.legs.map((L) => L.id)).sort(), Object.keys(PLACES).sort());
  assert.ok(FRAME_MAX > 0);
});
test('Вес считается по нарисованному: общие вершины один раз, копии — каждая', () => {
  const g = new THREE.BoxGeometry(), flat = g.toNonIndexed();
  assert.equal(weigh(g), 24); assert.equal(weigh(flat), 36);
  assert.equal(weigh(g, new THREE.InstancedMesh(g, null, 5)), 120);
  assert.equal(weigh(flat, null, { start: 0, count: 6 }), 6);
  flat.setDrawRange(0, 12); assert.equal(weigh(flat), 12);
});
