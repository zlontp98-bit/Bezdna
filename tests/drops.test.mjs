import test from 'node:test';
import assert from 'node:assert/strict';
import { Inventory, ITEMS, HOT, BAG, EXTRA } from '../game/src/inventory.js';
import { World } from '../game/src/world.js';
import { Survival } from '../game/src/survival.js';
import { Crafting } from '../game/src/craft.js';
import { DROP_MS, MAX_DROPS } from '../game/src/storage.js';

const at = { x: 543, y: -522, z: -205 };
function game(data = new Map()) {
  const store = { get: (k, d) => data.get(k) ?? d, set: (k, v) => data.set(k, v) };
  const inv = new Inventory(store), world = new World(store, inv), camp = new Survival(inv, world);
  let t = 1e9;
  world.now = () => t;
  return { inv, world, camp, data, craft: new Crafting(inv, world, () => {}), wait: (ms) => { t += ms; world.send({ type: 'tick' }); } };
}
const drops = (g) => g.world.camp.objects.filter((o) => o.kind === 'drop');
const toss = (g, id, n, extra = {}, pos = at) => { const item = { id, n, ...extra }; g.camp.toss(item, pos, 0); };

test('Выброшенное лежит на земле, поднимается целиком вместе с износом и переживает перезапуск', () => {
  const g = game();
  toss(g, 'pickaxe', 1, { hp: 7 });
  toss(g, 'log', 20, {}, { ...at, x: 550 });
  assert.equal(drops(g).length, 2);
  const h = game(g.data);
  assert.ok(h.camp.transfer(drops(h)[0], 'all'));
  assert.equal(h.inv.slots.find((s) => s?.id === 'pickaxe').hp, 7);
  assert.ok(h.camp.transfer(drops(h)[0], 'all'));
  assert.equal(h.inv.count('log'), 20);
  assert.equal(drops(h).length, 0);
});

test('Одинаковое складывается в кучку, через 5 минут пропадает, лишнее вытесняет самое старое', () => {
  const g = game(), seen = [];
  g.world.on((ev) => ev.type === 'camp' && ev.op === 'gone' && seen.push(ev.obj.slots[0].id));
  toss(g, 'log', 5); toss(g, 'log', 1); toss(g, 'stone', 3);
  assert.deepEqual(drops(g).map((o) => o.slots[0].n), [6, 3]);
  g.wait(DROP_MS - 1000);
  toss(g, 'log', 1);               // кучку обновили
  assert.equal(drops(g).length, 2);
  g.wait(2000);
  assert.deepEqual([seen, drops(g).map((o) => o.slots[0].n)], [['stone'], [7]]);
  for (let i = 0; i < MAX_DROPS + 3; i++) { toss(g, 'log', 1, {}, { ...at, x: 600 + i * 3 }); g.wait(10); }
  assert.ok(drops(g).length <= MAX_DROPS);
});

test('Не влезло: на земле остаётся остаток; чужую вещь берёт любой, но один раз', () => {
  const g = game();
  g.inv.slots.fill({ id: 'jelly', n: 20 });
  g.inv.slots[3] = { id: 'log', n: ITEMS.log.max - 4 };
  toss(g, 'log', 10);
  const o = drops(g)[0];
  assert.ok(g.camp.fits(o));
  g.camp.transfer(o, 'all');
  assert.equal(o.slots[0].n, 6);
  assert.ok(!g.camp.fits(o));
  const got = [];
  g.world.on((ev) => ev.type === 'camp' && ev.op === 'take' && got.push(ev.got?.[0].item.n));
  const list = [{ i: 0, item: 'log', n: 6, to: -1 }];
  g.world.fromGuest('друг', { type: 'camp', op: 'take', id: o.id, list });
  g.world.fromGuest('другой', { type: 'camp', op: 'take', id: o.id, list });
  assert.deepEqual(got, [6, undefined]);
});

test('Выбросить нельзя мусор и чужой вид: мир проверяет предмет', () => {
  const g = game();
  for (const item of [null, { id: 'нет', n: 1 }, { id: 'log', n: 0 }]) g.camp.toss(item, at, 0);
  g.camp.toss({ id: 'log', n: 1 }, { ...at, x: NaN }, 0);
  assert.equal(drops(g).length, 0);
  toss(g, 'log', 1e9);
  assert.equal(drops(g)[0].slots[0].n, ITEMS.log.max);
});

test('Рюкзак: сначала изучить, потом сделать; надевается сам и даёт 12 ячеек, второй не делается', () => {
  const g = game();
  g.inv.add('cotton', 80); g.inv.add('metal', 20); g.inv.add('glub', 25);
  g.craft.make('backpack');
  assert.ok(!g.inv.pack);
  g.world.send({ type: 'camp', op: 'place', obj: { kind: 'bench', ...at, yaw: 0 } });
  g.world.send({ type: 'workshop', action: 'research', what: 'backpack', bench: true });
  assert.equal(g.inv.count('glub'), 0);
  g.craft.make('backpack');
  assert.equal(g.inv.slots.length, HOT + BAG + EXTRA);
  assert.equal(g.inv.count('backpack'), 0);
  g.craft.make('backpack');
  assert.equal(g.inv.count('metal'), 10);
  g.inv.slots[20] = { id: 'log', n: 3 }; g.inv.changed();
  const h = game(g.data);
  assert.ok(h.inv.pack);
  assert.equal(h.inv.slots[20].n, 3);
});

test('Погиб с рюкзаком: все вещи и сам рюкзак ждут на месте, «Забрать всё» возвращает как было', () => {
  const g = game();
  g.inv.wear();
  for (let i = 0; i < g.inv.slots.length; i++) g.inv.slots[i] = { id: 'log', n: i + 1 };
  const before = structuredClone(g.inv.slots), pack = g.camp.die(at, 'Долина луча', 0);
  assert.equal(g.inv.slots.length, HOT + BAG);
  g.camp.revive('camp');
  assert.ok(g.camp.transfer(pack, 'all'));
  assert.deepEqual(g.inv.slots, before);
  assert.ok(!g.world.camp.objects.includes(pack));
});

test('Погиб с рюкзаком: брать по одной вещи тоже можно, рюкзак с земли надевается', () => {
  const g = game();
  g.inv.wear();
  g.inv.slots.fill(null); g.inv.slots[25] = { id: 'stone', n: 9 };
  const pack = g.camp.die(at, 'Долина луча', 0);
  g.camp.revive('camp');
  assert.ok(g.camp.transfer(pack, 25));
  assert.equal(g.inv.count('stone'), 9);
  assert.ok(!g.inv.pack);
  assert.ok(g.camp.transfer(pack, HOT + BAG + EXTRA));
  assert.ok(g.inv.pack);
  assert.equal(g.inv.count('stone'), 9);
  toss(g, 'backpack', 1);
  const h = game(g.data); h.inv.slots = Array(HOT + BAG).fill({ id: 'jelly', n: 20 });
  assert.ok(h.camp.fits(drops(h)[0]));            // даже с полными карманами
  h.camp.transfer(drops(h)[0], 'all');
  assert.ok(h.inv.pack);
});
