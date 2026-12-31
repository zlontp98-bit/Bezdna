// Скалы у луча поменялись: дома игрока в горах не должны висеть в воздухе или сидеть в камне
import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../game/vendor/three.min.js';
import * as B from '../game/src/build/engine.js';

globalThis.location = { search: '', hash: '' };
globalThis.Image = class {};
const { UW, uwSpace, uwGround, buildUnderworld } = await import('../game/src/underworld.js');
const { setUwSpace } = await import('../game/src/terrain.js');
const { groveLayout, registerGrove, branchPoint } = await import('../game/src/grove.js');
const { canBuildAt } = await import('../game/src/build/zones.js');
const { resettle, settleOnce, outOfRock } = await import('../game/src/build/resettle.js');
const { World } = await import('../game/src/world.js');
const { Inventory } = await import('../game/src/inventory.js');

buildUnderworld(new T.Scene());
setUwSpace(uwSpace);
const grove = groveLayout(UW.CX, UW.CZ, uwGround);
registerGrove(grove);
// домик два на два с дверью, стоит на высоте y
const home = (x, y, z, id) => [[-1.5, -1.5], [1.5, -1.5], [-1.5, 1.5], [1.5, 1.5]].map(([a, b], i) => ({ id: id + i, t: 'fnd', x: x + a, y, z: z + b, r: 0, g: 1, by: 'me' }))
  .concat({ id: id + 4, t: 'wall', x, y, z: z - 3, r: 0, g: 1, by: 'me' });
const max = (x, z) => uwGround(x, z);
const spots = [];
for (let a = 0; a < 6.28 && spots.length < 24; a += 0.13) { const x = UW.CX + Math.cos(a) * 300, z = UW.CZ + Math.sin(a) * 300; if (uwGround(x, z) !== null) spots.push([x, z]); }

test('Дом в воздухе и дом в камне встают на ровное место рядом', () => {
  for (const [x, z] of spots) for (const off of [25, -25]) {
    const house = home(x, uwGround(x, z) + off, z, 1), [m] = resettle(house);
    assert.ok(m, 'дом не заметили');
    assert.equal(m.house.length, 5);
    const [dx, dy, dz] = m.by;
    assert.ok(Math.hypot(dx, dz) < 49);
    for (const p of house.slice(0, 4)) {
      const g = B.groundRange({ ...p, x: p.x + dx, z: p.z + dz }, max);
      assert.ok(g.max < p.y + dy && !canBuildAt(p.x + dx, p.y + dy, p.z + dz), `${x | 0} ${z | 0}`);
    }
    assert.equal(resettle(house.map((p) => ({ ...p, x: p.x + dx, y: p.y + dy, z: p.z + dz }))).length, 0, 'второй раз переезжать незачем');
  }
});

test('Переезд один раз, вместе с сундуком; дома на полянах не трогаем', () => {
  const data = new Map(), store = { get: (k, d) => data.get(k) ?? d, set: (k, v) => data.set(k, v) }, world = new World(store, new Inventory({ get: (k, d) => d, set() {} }));
  const [x, z] = spots[3], y = uwGround(x, z) + 30, X = UW.CX - 100, Z = UW.CZ - 30, flat = home(X, uwGround(X, Z) + 9, Z, 50), was = JSON.stringify(flat);
  world.auth.base.pieces = [...home(x, y, z, 1), ...flat];
  world.camp.objects.push({ id: 1, kind: 'stash', x: x + 1, y: y + 0.2, z: z + 1 }, { id: 2, kind: 'stash', x: x + 30, y, z });
  const seen = []; world.on((e) => seen.push(e.type));
  assert.equal(settleOnce(world, store), 1);
  const p = world.auth.base.pieces[0], [box, far] = world.camp.objects;
  assert.ok(Math.abs(box.y - p.y - 0.2) < 1e-6 && Math.abs(box.x - p.x - 2.5) < 1e-6);
  assert.equal(far.y, y);
  assert.equal(JSON.stringify(world.auth.base.pieces.slice(5)), was);
  assert.equal(seen.filter((t) => t === 'bChanged').length, 5);
  assert.equal(settleOnce(world, store), 0);
});

test('Сердце лагеря переезжает вместе с домом, сарай рядом остаётся в его круге, запас цел', () => {
  let n = 0, moved = 0;
  for (const [x, z] of spots) {
    const main = home(x, uwGround(x, z) + 25, z, 1), shed = home(x + 14, uwGround(x + 14, z) + 25, z, 20);
    if (!Number.isFinite(shed[0].y)) continue;
    const heart = { id: 9, t: 'heart', x: x + 1.5, y: main[0].y, z: z + 1.5, r: 0, g: 1, by: 'me', auth: ['me'], stock: { log: 40 }, pre: { log: 0.5 } }, all = [...shed, ...main, heart], data = new Map();
    const store = { get: (k, d) => data.get(k) ?? d, set: (k, v) => data.set(k, v) }, world = new World(store, new Inventory({ get: (k, d) => d, set() {} }));
    world.auth.base.pieces = all;
    if (settleOnce(world, store) !== 2) continue;   // рядом ветка дерева: такой дом не трогаем
    moved++;
    assert.ok(Math.abs(heart.x - main[0].x - 3) < 1e-6 && Math.abs(heart.y - main[0].y) < 1e-6);
    assert.deepEqual([heart.stock, heart.pre], [{ log: 40 }, { log: 0.5 }]);
    if (shed.every((p) => Math.hypot(p.x - heart.x, p.z - heart.z) < B.HEART_R)) n++;
  }
  assert.ok(moved > 12 && n >= moved * 0.9, `в круге осталось ${n} из ${moved}`);
});

test('Щели у вершин закрылись: вещи и герой оттуда выходят на землю рядом, остальное не трогаем', () => {
  for (const [x, y, z] of [[461, 146, 0], [-239, 135, 381], [-103, 126, -443]]) {
    const p = outOfRock(UW.CX + x, UW.Y0 + y, UW.CZ + z);
    assert.ok(p && Math.hypot(p[0] - UW.CX - x, p[2] - UW.CZ - z) < 60 && Math.abs(p[1] - UW.Y0 - y) < 15, `${x} ${z}: ${p && [p[0] - UW.CX, p[1] - UW.Y0, p[2] - UW.CZ].map(Math.round)}`);
    assert.equal(outOfRock(...p), null);
  }
  const data = new Map([['bezdna.rocks', 2]]), store = { get: (k, d) => data.get(k) ?? d, set: (k, v) => data.set(k, v) }, world = new World(store, new Inventory({ get: (k, d) => d, set() {} }));
  const [x, z] = spots[3], y = uwGround(x, z);
  world.camp.objects.push({ id: 1, kind: 'bedroll', x: UW.CX + 461, y: UW.Y0 + 146, z: UW.CZ }, { id: 2, kind: 'stash', x, y, z });
  settleOnce(world, store);
  assert.ok(world.camp.objects[0].x < UW.CX + 450);
  assert.deepEqual([world.camp.objects[1].x, world.camp.objects[1].y], [x, y]);
});

test('Камни ушли из-под корней великанов: дом и вещи у дерева встают на землю, дальний дом не трогаем', () => {
  const data = new Map([['bezdna.rocks', 3]]), store = { get: (k, d) => data.get(k) ?? d, set: (k, v) => data.set(k, v) }, world = new World(store, new Inventory({ get: (k, d) => d, set() {} }));
  const t = grove.trees[14], [x, z] = [t.x + 36, t.z], y = uwGround(x, z);   // у дальнего великана вокруг ровно
  const away = spots.find(([u, v]) => grove.trees.every((q) => Math.hypot(q.x - u, q.z - v) > 60)), far = home(away[0], uwGround(...away) + 9, away[1], 50), was = JSON.stringify(far);
  world.auth.base.pieces = [...home(x, y + 9, z, 1), ...far];
  const bx = t.x, bz = t.z + 40;
  world.camp.objects.push({ id: 1, kind: 'bedroll', x: bx, y: uwGround(bx, bz) + 5, z: bz });
  assert.equal(settleOnce(world, store), 1);
  const f = world.auth.base.pieces.slice(0, 4);
  assert.ok(f.every((p) => p.y - uwGround(p.x, p.z) < 2.5), 'дом ещё висит');
  assert.equal(JSON.stringify(world.auth.base.pieces.slice(5)), was);
  assert.equal(world.camp.objects[0].y, uwGround(bx, bz));
});
