import test from 'node:test';
import assert from 'node:assert/strict';
import * as B from '../game/src/build/engine.js';
import { World } from '../game/src/world.js';

const BOT = 'bot:x';
const mem = () => { const data = new Map(); return { get: (k, d) => data.get(k) ?? d, set: (k, v) => data.set(k, v) }; };
// Дом бота: фундамент, четыре стены (одна с запертой дверью), пол сверху, рядом Сердце бота
function town(g = 1, store = mem()) {
  const world = new World(store), clock = { t: 1e12 }, log = [];
  world.now = () => clock.t;
  world.on((e) => log.push(e));
  const at = (id, t, x, y, z, r = 0, more = {}) => ({ id, t, g, x, y, z, r, by: BOT, at: 0, ...more });
  world.auth.base = { next: 50, pieces: [
    at('f', 'fnd', 0, 1, 0), at('w1', 'wall', 0, 1, 1.5), at('w2', 'window', 1.5, 1, 0, Math.PI / 2, { bars: 1 }), at('w3', 'wall', -1.5, 1, 0, Math.PI / 2),
    at('d', 'doorway', 0, 1, -1.5, 0, { door: { open: false, lock: { auth: [BOT] } } }), at('r', 'floor', 0, 1 + B.H, 0), at('h', 'heart', 0, 1, 0, 0, { auth: [BOT] }),
  ] };
  const find = (id) => world.auth.base.pieces.find((p) => p.id === id);
  const hit = (id, tool, by) => (by ? world.fromGuest(by, { type: 'bHit', id, tool }) : world.send({ type: 'bHit', id, tool }));
  const swings = (id, tool, done) => { let n = 0; while (!done() && n < 1000) { hit(id, tool); n++; } return n; };
  return { world, clock, log, find, hit, swings };
}

test('Дерево ломает только топор и долго, камень — ничто', () => {
  const wood = town(1);
  wood.hit('w1', 'pickaxe'); wood.hit('w1', undefined); wood.hit('w1', 'constructor');
  assert.equal(wood.find('w1').hp, undefined);
  const wall = wood.swings('w1', 'axe', () => !wood.find('w1'));
  const door = wood.swings('d', 'axe', () => !wood.find('d').door);
  assert.ok(wall > 100 && door < wall * 0.7, `стена ${wall}, дверь ${door}`);
  const stone = town(2);
  assert.equal(stone.swings('w1', 'axe', () => !stone.find('w1')), 1000);
  assert.ok(stone.swings('d', 'axe', () => !stone.find('d').door) < 1000, 'дверь в каменном доме всё равно деревянная');
  assert.ok(stone.find('d'), 'проём остался');
});

test('Рушится то, что держалось на сломанном', () => {
  const g = town(1);
  g.swings('f', 'axe', () => !g.find('f'));
  const out = g.log.at(-1);
  assert.equal(out.type, 'bRemoved');
  assert.equal(out.broke, 'body');
  assert.equal(out.refund, undefined);
  assert.ok(out.fell > 0);
  assert.equal(g.world.auth.base.pieces.filter((p) => B.isWall(p.t)).length, 0);
});

test('Починка: только записанный, через 30 секунд, за часть цены; прочность снова полная', () => {
  const g = town(1);
  for (let i = 0; i < 60; i++) g.hit('w1', 'axe');
  assert.equal(B.partHp(g.find('w1'), 'body'), 160);
  g.clock.t += 40000;
  g.world.send({ type: 'bRepair', id: 'w1' });
  assert.equal(g.log.at(-1).type, 'bDenied');
  g.hit('w1', 'axe');
  g.world.fromGuest(BOT, { type: 'bRepair', id: 'w1' });
  assert.match(g.log.at(-1).why, /подожди 30 с/);
  g.world.fromGuest(BOT, { type: 'bUpgrade', id: 'w1', g: 2 });
  assert.equal(g.log.at(-1).type, 'bDenied');
  g.clock.t += 30001;
  g.world.fromGuest(BOT, { type: 'bRepair', id: 'w1' });
  assert.deepEqual(g.log.at(-1).cost, { log: 1 });
  assert.equal(g.find('w1').hp, undefined);
});

test('Свой дом не ломается, дом того, кого нет в игре, — тоже', () => {
  const g = town(1), me = g.world.me;
  g.find('w1').by = me;
  g.hit('w1', 'axe');
  assert.equal(g.find('w1').hp, undefined);
  g.find('w3').by = 'ушедший';
  g.hit('w3', 'axe');
  assert.match(g.log.at(-1).why, /нет в игре/);
  g.world.auth.isOnline = () => true;
  g.hit('w3', 'axe');
  assert.ok(g.find('w3').hp);
  // бот бьёт дом игрока тем же событием
  g.find('h').auth = [];
  g.world.fromBot(BOT, { type: 'bHit', id: 'w1', tool: 'axe' });
  assert.equal(B.partHp(g.find('w1'), 'body'), 248.5);
});

test('Прочность переживает перезапуск и видна гостю', () => {
  const store = mem(), g = town(1, store);
  g.hit('w1', 'axe'); g.hit('w2', 'axe');
  const again = new World(store).auth.base.pieces;
  assert.equal(again.find((p) => p.id === 'w1').hp.body, 248.5);
  assert.equal(again.find((p) => p.id === 'w2').hp.bars, 98.5);
  const guest = new World(mem());
  guest.joinShared(g.world.snapshot(), g.clock.t, () => {});
  g.hit('w1', 'axe');
  guest.fromHost(JSON.parse(JSON.stringify(g.log.at(-1))));
  assert.equal(guest.shared.base.find((p) => p.id === 'w1').hp.body, 247);
});

test('Деталь сразу ставится из досок, каркасы старых сохранений становятся дощатыми', () => {
  const store = mem(), g = town(1, store);
  for (const p of g.world.auth.base.pieces) p.g = 0;
  g.world.auth.save();
  const again = new World(store);
  assert.ok(again.auth.base.pieces.every((p) => p.g === B.WOOD));
  again.auth.base.pieces = [];
  const log = [];
  again.on((e) => log.push(e));
  again.send({ type: 'bPlace', p: { t: 'fnd', x: 0, y: 0.5, z: 0, r: 0 } });
  assert.equal(log.at(-1).piece?.g, B.WOOD, log.at(-1).why);
  assert.deepEqual(log.at(-1).cost, { log: 6 });
});

test('Взрывчатка: деревянную стену один заряд, каменную два, фундамент цел', () => {
  for (const [g, n] of [[1, 1], [2, 2]]) {
    const G = town(g), set = () => { G.world.send({ type: 'bomb', x: 0, y: 0.4, z: 2 }); assert.equal(G.log.at(-1).type, 'bombSet'); G.world.tickBombs(); };
    for (let i = 0; i < n; i++) {
      assert.ok(G.find('w1'), `ступень ${g}, заряд ${i + 1}`);
      set();
      G.clock.t += 3000; G.world.tickBombs();
      assert.equal(G.log.at(-1).type, 'bombSet', 'рано');
      G.clock.t += 3001; G.world.tickBombs();
    }
    assert.ok(G.log.some((e) => e.type === 'bombBoom') && !G.find('w1') && G.find('f') && G.find('d').door);
  }
});

test('Взрыв сносит дверь, проём остаётся; дом того, кого нет в игре, цел; мимо — ничего', () => {
  const g = town(2), boom = (at) => { g.world.send({ type: 'bomb', ...at }); g.clock.t += 6001; g.world.tickBombs(); };
  boom({ x: 0, y: 0.4, z: -2 });
  assert.ok(g.find('d') && !g.find('d').door);
  const was = JSON.stringify(g.world.auth.base.pieces);
  boom({ x: 40, y: 0.4, z: 0 });
  assert.equal(JSON.stringify(g.world.auth.base.pieces), was);
  g.world.auth.isOnline = () => false;
  boom({ x: 0, y: 0.4, z: 2 });
  assert.equal(JSON.stringify(g.world.auth.base.pieces), was);
  g.world.send({ type: 'bomb', x: NaN, y: 0, z: 0 });
  assert.equal(g.log.at(-1).type, 'bDenied');
});
