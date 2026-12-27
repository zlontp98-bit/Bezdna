import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.location ??= { search: '' };
const B = await import('../game/src/build/engine.js');
const F = await import('../game/src/build/fire.js');
const { World, RULES } = await import('../game/src/world.js');
const { Inventory, ITEMS } = await import('../game/src/inventory.js');
const { fly, Crossbow } = await import('../game/src/crossbow.js');
const { scald, landing, TORCH } = await import('../game/src/fire-arms.js');
const { tongues } = await import('../game/src/fire.js');

const BOT = 'bot:x';
function town(g = 1) {
  const data = new Map(), world = new World({ get: (k, d) => data.get(k) ?? d, set: (k, v) => data.set(k, v) }), clock = { t: 1e12 }, log = [];
  world.now = () => clock.t;
  world.on((e) => log.push(e));
  const at = (id, t, x, y, z, r = 0, more = {}) => ({ id, t, g, x, y, z, r, by: BOT, at: 0, ...more });
  world.auth.base = { next: 50, pieces: [
    at('f', 'fnd', 0, 1, 0), at('w1', 'wall', 0, 1, 1.5), at('w3', 'wall', -1.5, 1, 0, Math.PI / 2), at('w2', 'wall', 1.5, 1, 0, Math.PI / 2),
    at('d', 'doorway', 0, 1, -1.5, 0, { door: { open: false } }), at('r', 'floor', 0, 1 + B.H, 0),
  ] };
  const find = (id) => world.auth.base.pieces.find((p) => p.id === id);
  const run = (s) => { for (let i = 0; i < s * 4; i++) { clock.t += 250; world.tickFires(); } };
  const lit = (kind, x, y, z) => world.send({ type: 'fire', kind, x, y, z });
  return { world, clock, log, find, run, lit };
}

test('Молотов как в Rust: дверь с двух, деревянная стена с четырёх', () => {
  const g = town();
  let n = 0;
  while (g.find('d')?.door && n < 9) { g.lit('molotov', 0, 1, -1.9); g.run(21); n++; }
  assert.equal(n, 2);
  const w = town();
  for (n = 0; w.find('w1') && n < 9; n++) { w.lit('molotov', 0, 1, 1.9); w.run(21); }
  assert.equal(n, 4);
  assert.ok(w.find('f'), 'фундамент не горит');
  assert.equal(w.world.auth.fires.length, 0);
});

test('Камень горит плохо: пятно гаснет втрое быстрее и почти не вредит', () => {
  const g = town(2);
  g.lit('molotov', -0.2, 1, 1.9);
  const f = g.log.find((e) => e.type === 'fireSet');
  assert.equal(F.lifeOf(f), 7000);
  g.run(21);
  assert.ok(B.partHp(g.find('w1'), 'body') > 495, String(B.partHp(g.find('w1'), 'body')));
  // дверь в каменной стене деревянная, она горит
  for (let i = 0; i < 9 && g.find('d').door; i++) { g.lit('molotov', 0, 1, -1.9); g.run(21); }
  assert.ok(!g.find('d').door);
  assert.ok(g.find('d'));
});

test('Огненный болт поджигает стену: горит 10 секунд, потом гаснет; чинить можно через полминуты', () => {
  const g = town();
  g.lit('bolt', 0, 2.2, 1.7);
  g.run(5);
  const half = B.partHp(g.find('w1'), 'body');
  assert.equal(half, 240);
  g.run(20);
  assert.equal(B.partHp(g.find('w1'), 'body'), 230);
  assert.ok(B.calmLeft(g.find('w1'), g.clock.t) > 0);
  assert.equal(B.partHp(g.find('w3'), 'body'), 250);
});

test('Огнемёт: струя в одно место держит одно пятно, стена сгорает меньше чем за минуту', () => {
  const g = town();
  let s = 0;
  for (; g.find('w1') && s < 100; s += TORCH.tick) { g.lit('flame', 0, 2, 1.7); assert.equal(g.world.auth.fires.length, 1); g.clock.t += TORCH.tick * 1000; g.world.tickFires(); }
  assert.ok(s > 20 && s < 45, String(s));
  assert.ok(s * TORCH.use > 40, 'топлива на это нужно заметно');
});

test('Дом того, кого нет в игре, не горит; чужие данные и лишние пятна не ломают мир', () => {
  const g = town();
  for (const p of g.world.auth.base.pieces) p.by = 'gone';
  g.lit('molotov', 0, 1, 1.9); g.run(21);
  assert.equal(g.find('w1').hp, undefined);
  g.lit('constructor', 0, 1, 1); g.lit('bolt', NaN, 1, 1);
  assert.equal(g.world.auth.fires.length, 0);
  for (let i = 0; i < 90; i++) g.lit('bolt', i * 3, 1, 50);
  assert.equal(g.world.auth.fires.length, F.MAX_FIRES);
});

test('Жжёт того, кто внутри пятна; разгорается постепенно; за стеной не достаёт', () => {
  const f = { kind: 'molotov', at: 0, until: 20000, x: 0, y: 0, z: 0, by: 'a' }, at = (x, y = 0) => ({ x, y, z: 0 });
  assert.equal(F.heat([f], at(2), 100).n, 0);
  assert.equal(F.heat([f], at(2), 5000).n, F.FIRES.molotov.hurt);
  assert.equal(F.heat([f, { ...f, by: 'b' }], at(1), 5000).n, F.FIRES.molotov.hurt);
  assert.equal(F.heat([f], at(1), 5000, () => false).n, 0);
  assert.equal(F.heat([f], at(1, 5), 5000).n, 0);
  assert.equal(F.heat([f], at(1), 20001).n, 0);
});

test('Струя задевает тех, кто перед раструбом, но не сквозь стену; бутылка падает на землю и гаснет в воде', () => {
  const man = (x, z) => ({ x, y: 0, z, y0: 0.1, y1: 1.45, r: 0.4, head: 0.98 }), o = { x: 0, y: 1, z: 0 }, d = { x: 1, y: 0, z: 0 };
  const a = man(4, 0), b = man(4, 2), c = man(-2, 0), far = man(9, 0);
  assert.deepEqual(scald(o, d, 7, [a, b, c, far], () => false), [a]);
  assert.deepEqual(scald(o, d, 7, [a], (x) => x > 2 && x < 2.3), []);
  assert.deepEqual(landing({ x: 1, y: 3, z: 2 }, () => 0.5, () => -1e9), { x: 1, y: 0.5, z: 2 });
  assert.equal(landing({ x: 1, y: 3, z: 2 }, () => 0.5, () => 2), null);
  const p = { ...o }, v = { x: 5, y: 0, z: 0 };
  fly(p, v, 0.1, () => false, [], 20);
  assert.ok(Math.abs(v.y + 2) < 1e-9);
});

test('Арбалет заряжают обычным или огненным болтом', () => {
  const inv = new Inventory({ get: (k, d) => d, set() {} }), bow = Object.assign(Object.create(Crossbow.prototype), { inv, pick: 'bolt', toast() {} });
  inv.add('firebolt', 2);
  assert.equal(bow.ammo, 'firebolt');
  assert.equal(bow.both, false);
  inv.add('bolt', 5);
  assert.equal(bow.ammo, 'bolt');
  bow.pick = 'firebolt';
  assert.equal(bow.bolts, 2);
  for (const id of ['firebolt', 'molotov', 'flamer']) { assert.ok(ITEMS[id]); assert.ok(RULES.recipes[id].cost.dust, 'топливо из синих кристаллов'); }
});

test('Пламя лижет деревянные стены и не лезет сквозь них', () => {
  const g = town(), f = { id: 3, kind: 'molotov', at: 0, until: 9, x: 0, y: 1, z: 1.95 };
  const list = tongues(f, g.world.auth.base.pieces, () => 1, () => false);
  assert.ok(list.some((q) => q.y > 1.5 && Math.abs(q.z - 1.69) < 0.01), 'языки на стене снаружи');
  const stone = town(2);
  assert.ok(!tongues(f, stone.world.auth.base.pieces, () => 1, () => false).some((q) => q.y > 1.5));
  assert.equal(tongues(f, [], () => 1, (x, y, z) => z < 1.7).filter((q) => q.z < 1.7).length, 0);
});
