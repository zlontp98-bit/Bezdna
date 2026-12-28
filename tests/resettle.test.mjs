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
const { resettle, settleOnce } = await import('../game/src/build/resettle.js');
const { World } = await import('../game/src/world.js');
const { Inventory } = await import('../game/src/inventory.js');

buildUnderworld(new T.Scene());
setUwSpace(uwSpace);
registerGrove(groveLayout(UW.CX, UW.CZ, uwGround));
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
