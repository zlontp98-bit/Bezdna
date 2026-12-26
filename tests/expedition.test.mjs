import test from 'node:test';
import assert from 'node:assert/strict';
import { makeRift, walk } from './rift-walk.mjs';
import { Inventory, ITEMS, HOT, BAG } from '../game/src/inventory.js';
import * as B from '../game/src/build/engine.js';
import { World, RULES } from '../game/src/world.js';
import { Crafting } from '../game/src/craft.js';

const T = await import('../game/vendor/three.min.js');
const { UW, uwSpace, uwCanBuild, uwGround, buildUnderworld, meadow } = await import('../game/src/underworld.js');
const { Player } = await import('../game/src/player.js');
const { RX } = await import('../game/src/minegen/rift.js');
const { addBox, addMeshTop, removeSolid } = await import('../game/src/solids.js');

test('У скал, свода, растительности и светлячков нет испорченных вершин', async () => {
  const { buildRiftView } = await import('../game/src/rift-view.js');
  const map = makeRift();
  try {
    const view = buildRiftView(new T.Scene(), map);
    view.traverse((m) => {
      if (!m.geometry) return;
      const { attributes } = m.geometry;
      for (const [name, attr] of Object.entries(attributes)) {
        assert.equal(attr.count, attributes.position.count, name);
        assert.ok(attr.array.every(Number.isFinite), name);
      }
      m.geometry.computeBoundingSphere();
      assert.ok(Number.isFinite(m.geometry.boundingSphere.radius));
    });
  } finally {
    map.dispose();
  }
});

test('Разлом → три пути → лес → святилище и назад с общими началом и концом', () => {
  let passes = 0;
  for (const seed of [3, 1, 2, 4, 5, 6, 7, 8, 9, 10]) {
    const map = makeRift(seed);
    try {
      for (let i = 0; i < 3; i++) {
        const path = [map.entry, ...map.paths[i], map.paths[1].at(-1), ...map.paths[3]];
        for (const hz of seed === 3 ? [20, 30, 60] : [30])
          for (const reverse of [false, true]) {
            const result = walk(reverse ? path.slice().reverse() : path, hz);
            const context = JSON.stringify({ seed, i, hz, reverse, ...result });
            assert.ok(result.ok && result.hurt === 0 && result.low > 0, context);
            assert.ok(result.climbs > 0, context);
            if (seed === 3 && i === 2) assert.ok(result.jumps > 0, context);
            passes++;
          }
      }
    } finally {
      map.dispose();
    }
  }
  assert.equal(passes, 72);
});

test('У кромки приоритет имеет стена по направлению стика. Отпущенный стик разрешает спуск', () => {
  const slab = (a, b, c, d, h) =>
    addMeshTop([a, h, c, b, h, c, a, h, d, b, h, c, b, h, d, a, h, d], 0.1, { climb: true, under: -558 });
  const floor = slab(RX - 3, RX + 3, -3, 3, -550),
    wall = slab(RX + 0.6, RX + 2.6, 0, 4, -545);
  const hero = () => {
    const p = new Player(new T.Scene(), new T.Vector3(), []);
    p.safe.set(RX, -550, 2.7);
    p.respawn();
    p.facing = 0;
    return p;
  };
  try {
    let a = hero();
    a.update(1 / 30, { mx: 1, my: 0, grab: true }, 0);
    assert.ok(a.climbing && a.face.s === wall && a.pos.y === -550);
    a = hero();
    a.update(1 / 30, { mx: 0, my: 0, grab: true }, 0);
    assert.ok(a.climbing && a.face.s === floor && a.pos.y < -550);
  } finally {
    removeSolid(wall);
    removeSolid(floor);
  }
});

test('Прыгучий гриб расходуется ровно на один прыжок. Парус гасит падение', () => {
  const box = addBox(RX, 0, 5, 5, 0, -558, -563);
  const a = new Player(new T.Scene(), new T.Vector3(), []);
  try {
    a.safe.set(RX, -558, 0);
    a.respawn();
    a.spring = 15;
    a.update(1 / 30, { mx: 0, my: 0, jump: true }, 0);
    assert.ok(a.vel.y > 15 && !a.spring);
    for (const sail of [0, 7]) {
      a.safe.set(RX, -544, 0);
      a.respawn();
      a.grounded = false;
      a.sail = sail;
      for (let i = 0; i < 180 && !a.grounded; i++) a.update(1 / 30, { mx: 0, my: 0 }, 0);
      assert.ok(a.grounded);
      assert.equal(a.landHurt, sail ? 0 : 36);
    }
  } finally {
    removeSolid(box);
  }
});

test('Рецепты доступны, расходники складываются, полный рюкзак не поглощает материалы', () => {
  const values = new Map();
  const store = { get: (k, d) => values.get(k) ?? d, set: (k, v) => values.set(k, v) };
  const inv = new Inventory(store),
    world = new World(store, inv),
    craft = new Crafting(inv, world, () => {});
  for (const id of ['spring', 'sail', 'echo', 'shelf_spore', 'rope_coil', 'grip_resin']) {
    for (const [item, n] of Object.entries(RULES.recipes[id].cost)) inv.add(item, n * 2);
    craft.make(id);
    craft.make(id);
    assert.equal(inv.count(id), 2);
    assert.equal(new Inventory(store).count(id), 2);
  }
  inv.add('rope_coil', 1);
  inv.add('fiber', 10);
  inv.add('stone', ITEMS.stone.max * (HOT + BAG));
  const before = JSON.stringify(inv.slots);
  craft.make('rope_coil');
  assert.equal(JSON.stringify(inv.slots), before);
});

test('Долина. Высота фундамента, запрет на дороге, у центра и на верхнем лугу, проверка края детали', () => {
  const scene = new T.Scene();
  buildUnderworld(scene);
  const pieces = scene.getObjectByName('underworld').children.filter((m) => m.geometry?.index);
  assert.ok(pieces.length > 2);
  for (const { geometry: g } of pieces) {
    const p = g.attributes.position;
    for (let i = 0; i < g.index.count; i += 3) {
      const a = g.index.getX(i),
        b = g.index.getX(i + 1),
        c = g.index.getX(i + 2);
      assert.ok(Math.max(a, b, c) < p.count);
      // Треугольники пола и свода остаются внутри шага сетки (3 м) и на стыках.
      assert.ok(Math.abs(p.getX(a) - p.getX(b)) <= 3 && Math.abs(p.getZ(a) - p.getZ(c)) <= 3);
    }
  }
  const x = UW.CX + 90,
    z = UW.CZ;
  const env = { ground: uwGround, zone: (x, z, y) => (uwCanBuild(x, y, z) ? '' : 'Вне поляны') };
  const f = B.freeFoundation(x, z, 0.21, uwGround);
  assert.ok(f.y < -510 && f.y > -530);
  assert.equal(uwSpace(x, z, f.y), uwGround(x, z));
  assert.equal(B.check(f, [], new Map(), env), '');
  for (const p of [
    { ...f, y: 1 },
    { ...f, x: UW.CX },
    { ...f, x: UW.CX + 100 },
    { ...f, x: UW.CX + 80.5 },
    { ...f, x: UW.CX + 145.5 },
    { ...f, x: UW.CX + 220 },
  ]) {
    assert.equal(B.check(p, [], new Map(), env), 'Вне поляны');
  }
  const theta = 0.9 + (100 - 150) * 0.004;
  assert.equal(meadow(UW.CX + 100 * Math.cos(theta), z + 100 * Math.sin(theta)), false);
});

test('Дом на поляне переживает перезапуск, а без фундамента теряет опору', () => {
  if (!UW.ready) buildUnderworld(new T.Scene());
  const saved = new Map();
  const store = { get: (k, d) => saved.get(k) ?? d, set: (k, v) => saved.set(k, v) };
  const restore = () => {
    const world = new World(store, new Inventory(store));
    world.auth.buildEnv = { ground: uwGround, zone: (x, z, y) => (uwCanBuild(x, y, z) ? '' : 'Вне поляны') };
    return world;
  };
  const world = restore();
  let event;
  world.on((e) => {
    event = e;
  });
  const add = (p) => {
    world.send({ type: 'bPlace', p });
    assert.equal(event.type, 'bPlaced', event.why);
    return event.piece;
  };
  const foundation = add(B.freeFoundation(UW.CX + 90, UW.CZ, 0.21, uwGround));
  const walls = ['doorway', 'wall', 'window', 'wall'].map((type, i) => add(B.sockets(type, [foundation])[i]));
  const roof = B.sockets('roof', walls).find((s) => Math.hypot(s.x - foundation.x, s.z - foundation.z) < 0.1);
  add(roof);
  world.send({ type: 'bAddon', id: walls[0].id, what: 'door' });
  assert.equal(event.type, 'bChanged');
  const loaded = restore();
  assert.equal(loaded.snapshot().base.length, 6);
  loaded.send({ type: 'bDoor', id: walls[0].id });
  assert.equal(loaded.snapshot().base.find((p) => p.id === walls[0].id).door.open, true);
  loaded.send({ type: 'bDemolish', id: foundation.id });
  assert.equal(loaded.snapshot().base.length, 0);
});
