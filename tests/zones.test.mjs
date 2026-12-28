import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../game/vendor/three.min.js';
import * as B from '../game/src/build/engine.js';

globalThis.location = { search: '', hash: '' };
globalThis.Image = class {};
const { UW, uwSpace, uwGround, uwCanBuild, buildUnderworld } = await import('../game/src/underworld.js');
const { setUwSpace } = await import('../game/src/terrain.js');
const { groveLayout, registerGrove, branchPoint, vineY } = await import('../game/src/grove.js');
const { section } = await import('../game/src/mother-tree.js');
const { canBuildAt, footAt } = await import('../game/src/build/zones.js');
const { ruinSites } = await import('../game/src/ruins-plan.js');
const { ROADS } = await import('../game/src/valley-alps.js');
const { World } = await import('../game/src/world.js');
const { Inventory } = await import('../game/src/inventory.js');
const { BARRELS } = await import('../game/src/valley-plan.js');
const LIFT = await import('../game/src/lift-plan.js');

buildUnderworld(new T.Scene());
setUwSpace(uwSpace);
const grove = groveLayout(UW.CX, UW.CZ, uwGround);
registerGrove(grove);
const env = { ground: (x, z, y) => footAt(x, y, z), zone: (x, z, y) => canBuildAt(x, y, z), me: 'a' };
const fnd = (x, z, y, r = 0) => B.freeFoundation(x, z, r, env.ground, 'fnd', y);
const why = (p, all = []) => B.check(p, all, B.stability(all), env);

test('На полянах можно строить везде, где раньше', () => {
  let n = 0;
  for (let x = -150; x <= 150; x += 4) for (let z = -150; z <= 150; z += 4) {
    const X = UW.CX + x, Z = UW.CZ + z, y = uwGround(X, Z);
    if (y === null || !uwCanBuild(X, y + 0.5, Z)) continue;
    n++; assert.equal(canBuildAt(X, y + 0.5, Z), '', `${x} ${z}`);
  }
  assert.ok(n > 1000, n);
});

test('В горах мест для дома много, на каждой из трёх гор', () => {
  const hills = [0, 0, 0];
  for (let r = 180; r < 410; r += 6) for (let a = 0; a < 6.28; a += 6 / r) {
    const x = UW.CX + Math.cos(a) * r, z = UW.CZ + Math.sin(a) * r, y = uwGround(x, z);
    if (y === null) continue;
    const w = why(fnd(x, z, y, a));
    if (w) continue;
    [0, 2.13, -1.8].forEach((t, i) => { if (Math.cos(a - t) > 0.75 && y > UW.Y0 + 35) hills[i]++; });
  }
  assert.ok(Math.min(...hills) > 60, String(hills));
});

test('Запретные места: храм, дороги, мини-данжи, подъёмник, бочки, гнёзда, лианы', () => {
  const no = (x, z, y = uwGround(x, z) + 0.5) => assert.ok(canBuildAt(x, y, z), `${x - UW.CX} ${z - UW.CZ}`);
  for (const [x, z] of [[0, 0], [30, 30], [-38, 10], [60, 0]]) no(UW.CX + x, UW.CZ + z);
  for (const { line } of ROADS) for (let i = 4; i < line.length - 4; i += 9) no(UW.CX + line[i][0], UW.CZ + line[i][2], UW.Y0 + line[i][1] + 0.5);
  assert.ok(ruinSites().length);
  for (const s of ruinSites()) for (const [u, v] of [[0, 0], [6, 6], [-9, 0]]) no(s.x + u, s.z + v, s.y + 0.5);
  no(LIFT.X, LIFT.Z); no(LIFT.X + 10, LIFT.Z);
  for (const [x, z, , up] of BARRELS) if (up === undefined) no(UW.CX + x + 2, UW.CZ + z);
  const nest = grove.trees[0], cap = section(nest, nest.height); no(cap.x, cap.z, nest.y + nest.height + 0.5);
  for (const v of grove.vines) no((v.a[0] + v.b[0]) / 2, (v.a[2] + v.b[2]) / 2, vineY(v, 0.5) + 0.3);
});

const side = (q, n) => { const [dx, dz] = B.rot(n * 3, 0, q.r); return { t: 'fnd', x: q.x + dx, y: q.y, z: q.z + dz, r: q.r }; };
// клетка на ветке, у которой соседняя висит
function treeHouse() {
  for (const t of grove.trees) for (const b of t.arms) for (const k of [0.4, 0.5, 0.6]) {
    const [x, y, z] = branchPoint(b, k), [x2, , z2] = branchPoint(b, k + 0.03), f = fnd(x, z, y + 0.3, Math.atan2(x2 - x, z2 - z));
    if (why(f) || !why(side(f, 1)) || why(side(f, 1), [{ ...f, id: 1 }])) continue;   // сбоку от ветки уже пусто
    return { t, b, y, f: { ...f, id: 1, g: 1 } };
  }
}
test('На ветке большого дерева стоит дом: пол у коры, соседняя клетка висит на первой, дальше опоры нет', () => {
  const h = treeHouse();
  assert.ok(h, 'ни на одной ветке не встал фундамент');
  assert.ok(Math.abs(h.f.y - h.y) < 1.6 && h.y > uwGround(h.f.x, h.f.z) + 8);
  const s1 = side(h.f, 1), s2 = side(h.f, 2);
  assert.ok(why(s1), 'висит в воздухе один');
  assert.equal(why(s1, [h.f]), '');
  assert.ok(why(s2, [h.f, { ...s1, id: 2, g: 1, hang: 1 }]), 'третья клетка уже без опоры');
  // стены, пол и крыша ставятся как обычно
  const all = [h.f];
  for (const t of ['wall', 'wall', 'wall', 'doorway', 'roof', 'heart']) {
    const s = B.sockets(t, all, 0).find((q) => !B.occupied(q, all) && !why(q, all));
    assert.ok(s, t); all.push({ ...s, id: all.length + 5, g: 1 });
  }
});

test('Мир помнит, что клетка висит на соседней: убрали опору — упала', () => {
  const data = new Map(), store = { get: (k, d) => (data.has(k) ? JSON.parse(data.get(k)) : d), set: (k, v) => data.set(k, JSON.stringify(v)) };
  const w = new World(store, new Inventory(store)), log = [], h = treeHouse(), [dx, dz] = B.rot(3, 0, h.f.r);
  w.auth.buildEnv = env; w.on((e) => log.push(e));
  w.send({ type: 'bPlace', p: h.f }); w.send({ type: 'bPlace', p: { ...h.f, x: h.f.x + dx, z: h.f.z + dz } });
  assert.deepEqual(log.map((e) => e.type), ['bPlaced', 'bPlaced']);
  assert.equal(log[1].piece.hang, 1);
  w.send({ type: 'bDemolish', id: log[0].piece.id });
  assert.equal(log[2].ids.length, 2);
});

test('Дом в горах не сдвигает деревья и камни долины, а убирает только те, что под ним', async () => {
  const { planValley } = await import('../game/src/valley-trees.js');
  const main = (await import('node:fs')).readFileSync(new URL('../game/src/main.js', import.meta.url), 'utf8');
  const call = main.slice(main.indexOf('plantValley({'), main.indexOf('base.reground()'));
  assert.ok(!/busy:[^\]]*base\.pieces/.test(call) && /covered:/.test(call), 'расстановка не должна зависеть от домов');
  assert.deepEqual(JSON.stringify(planValley(grove, [])), JSON.stringify(planValley(grove, [])));
});

test('Проверка места быстрая', () => {
  const t0 = performance.now();
  for (let i = 0; i < 20000; i++) { const a = i * 0.7, r = 90 + (i % 300), x = UW.CX + Math.cos(a) * r, z = UW.CZ + Math.sin(a) * r; canBuildAt(x, (uwGround(x, z) ?? -500) + 0.5, z); }
  const ms = performance.now() - t0;
  assert.ok(ms < 1500, ms + ' мс на 20 000 точек');
});
