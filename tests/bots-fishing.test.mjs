import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../game/vendor/three.min.js';
globalThis.location = { search: '', hash: '' };
globalThis.Image = class {};
const { UW, uwSpace, uwGround, uwCanBuild, buildUnderworld } = await import('../game/src/underworld.js');
const { setUwSpace } = await import('../game/src/terrain.js');
const { Player } = await import('../game/src/player.js');
const { World, RULES } = await import('../game/src/world.js');
const { Inventory } = await import('../game/src/inventory.js');
const { Bots } = await import('../game/src/bots/bots.js');
const { FISH, friedId, rawId } = await import('../game/src/fish.js');
const { STUDIES } = await import('../game/src/workshop.js');
const { SERVERS } = await import('../game/src/servers.js');
buildUnderworld(new T.Scene());
setUwSpace(uwSpace);

function setup() {
  const data = new Map(), store = { get: (k, d) => (data.has(k) ? JSON.parse(data.get(k)) : d), set: (k, v) => data.set(k, JSON.stringify(v)) };
  const world = new World(store, new Inventory(store)), clock = { t: 1.8e12 };
  world.now = () => clock.t;
  world.auth.buildEnv = { ground: uwGround, zone: (x, z, y) => (uwCanBuild(x, y, z) ? '' : 'Вне поляны') };
  const player = new Player(new T.Scene(), new T.Vector3(), []);
  player.pos.set(UW.CX + 100, uwGround(UW.CX + 100, UW.CZ), UW.CZ);
  let s = 5;
  const bots = new Bots({ world, store, player, trees: [], rocks: [], cast: SERVERS[0].cast, rnd: () => (s = (s * 16807) % 2147483647) / 2147483647 });
  const live = (sec) => { for (let t = 0; t < sec; t += 1 / 30) { clock.t += 1000 / 30; bots.update(1 / 30); } };
  return { bots, live };
}
const run = (b, job) => { b.mind = (function* () { yield* job; for (;;) yield { mx: 0, my: 0, jump: false, grab: false, sprint: false, yaw: 0 }; })(); };
const count = (b, ids) => ids.reduce((n, id) => n + (b.inv[id] || 0), 0);

test('Бот ловит рыбу, а поплавок после рыбалки убирает', () => {
  const { bots, live } = setup(), b = bots.list[0], p = b.av.pos;
  b.inv.rod = 1;
  run(b, (function* () { for (let i = 0; i < 5; i++) yield* bots.angle(b, { x: p.x + 5, y: p.y, z: p.z }); })());
  let seen = false;
  for (let i = 0; i < 400; i++) { live(1); seen ||= !!b.float; }
  assert.ok(seen, 'поплавка нет');
  assert.ok(count(b, Object.keys(FISH).map(rawId)) > 0);
  assert.equal(b.float, null);
});

test('Раненый бот ест только жареную рыбу, и раны заживают быстрее', () => {
  const { bots, live } = setup(), [b] = bots.list;
  b.hp = 30; b.rest = 0; b.inv[rawId('yado')] = 1;
  run(b, bots.dine(b)); live(3);
  assert.equal(b.inv[rawId('yado')], 1); assert.ok(!b.fx);
  b.hp = 30; b.rest = 0; b.inv[friedId('yado')] = 1;
  run(b, bots.dine(b)); live(9);
  assert.equal(b.inv[friedId('yado')], 0);
  assert.equal(b.hp, 30, 'еда сама здоровья не даёт');
  live(5);
  assert.ok(b.hp > 50, 'здоровье ' + b.hp);
});

test('Бот при смерти сразу пьёт зелье, а целый его бережёт', () => {
  const { bots, live } = setup(), [b] = bots.list;
  b.inv.potion = 2; b.hp = 60; b.rest = 0;
  run(b, (function* () {})()); live(1);
  assert.equal(b.inv.potion, 2);
  b.hp = 20; b.rest = 0; live(1);
  assert.equal(b.inv.potion, 1); assert.equal(b.hp, 80);
  let n = 0;
  for (let i = 0; i < 40; i++) { b.inv.potion = 0; bots.rummage(b); n += b.inv.potion; }
  assert.ok(n > 4 && n < 28, 'зелий ' + n);
});

test('Удочку бот сперва изучает за Глуб', () => {
  const { bots, live } = setup(), b = bots.list.find((q) => q.trait === 'gatherer');
  Object.assign(b.inv, { log: 2, web: RULES.recipes.rod.cost.web, glub: 0 });
  b.home.known = [];
  run(b, bots.fish(b)); live(6);
  assert.ok(!b.inv.rod && !bots.knows(b, 'rod'));
  b.inv.glub = STUDIES.rod.cost.glub;
  run(b, (function* () { yield* bots.learn(b, 'rod'); yield* bots.produce(b, 'rod'); })()); live(12);
  assert.ok(bots.knows(b, 'rod')); assert.equal(b.inv.glub, 0); assert.equal(b.inv.rod, 1);
});

test('Рыбак без удочки сам приносит нитки из пещеры и делает удочку', () => {
  const { bots, live } = setup(), b = bots.list.find((q) => q.trait === 'gatherer');
  b.inv.log = 2; b.inv.web = 0;
  // дорога дальняя: бот может сорваться или попасть в драку, тогда идёт ещё раз
  for (let n = 0; n < 5 && !b.inv.web; n++) {
    b.hp = 100; run(b, bots.journey(b, 'silk'));
    for (let i = 0; i < 700 && !b.inv.web && b.hp > 0; i++) live(1);
  }
  assert.ok(b.inv.web >= RULES.recipes.rod.cost.web, `ниток ${b.inv.web}, ${b.doing}`);
  run(b, bots.produce(b, 'rod')); live(8);
  assert.equal(b.inv.rod, 1);
});
