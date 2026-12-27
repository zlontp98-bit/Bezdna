import test from 'node:test';
import assert from 'node:assert/strict';
import { Inventory, ITEMS, HOT, BAG } from '../game/src/inventory.js';
import { World } from '../game/src/world.js';
import { Crafting } from '../game/src/craft.js';

function storage() {
  const values = new Map();
  return { get: (k, fallback) => values.get(k) ?? fallback, set: (k, v) => values.set(k, v) };
}

function game(store = storage()) {
  const inv = new Inventory(store);
  const world = new World(store, inv);
  return { inv, world, craft: new Crafting(inv, world, () => {}) };
}

test('Старое сохранение получает четвёртый слот без смещения предмета в руке', () => {
  const store = storage();
  const slots = [{id:'axe',n:1},null,{id:'stone',n:2},{id:'berry',n:9},...Array(11).fill(null)];
  store.set('bezdna.inv', JSON.stringify({slots, active:2}));
  const {inv} = game(store);
  assert.equal(inv.slots.length, 16);
  assert.deepEqual(inv.held, slots[2]);
  assert.equal(inv.slots[3], null);
  assert.deepEqual(inv.slots[4], slots[3]);
  inv.tap(3);
  assert.equal(game(store).inv.active, 3);
});

function fullBag(logs) {
  const {inv, craft} = game();
  inv.add('log', logs);
  inv.add('stone', (HOT+BAG-2)*ITEMS.stone.max);
  assert.ok(inv.slots.every(Boolean));
  return {inv, craft};
}

test('Полный рюкзак блокирует крафт и сохраняет все ресурсы', () => {
  const {inv, craft} = fullBag(ITEMS.log.max);
  assert.equal(craft.list().find(r => r.what === 'hammer').full, true);
  craft.make('hammer');
  assert.equal(inv.count('log'), ITEMS.log.max);
  assert.equal(inv.count('hammer'), 0);
});

test('Можно использовать ячейку, которая освободится при крафте', () => {
  const {inv, craft} = fullBag(2);
  assert.equal(craft.canMake('hammer'), true);
  craft.make('hammer');
  assert.equal(inv.count('log'), 0);
  assert.equal(inv.count('hammer'), 1);
});

test('Недостаток второго ресурса не тратит первый', () => {
  const {inv, craft} = game();
  inv.add('log', 3);
  inv.add('stone', 1);
  craft.make('pickaxe');
  assert.equal(inv.count('pickaxe'), 0);
  assert.equal(inv.count('log'), 3);
  assert.equal(inv.count('stone'), 1);
});

test('После перезапуска в ящике остаётся только неполученная добыча', () => {
  const store = storage();
  const {inv, world} = game(store);
  inv.add('gear', 1);
  inv.add('stone', (HOT+BAG-2)*ITEMS.stone.max);
  const id = world.snapshot().chest.id;
  const open = {type:'openChest', id};
  world.send(open);
  assert.equal(inv.count('gear'), 2);
  assert.deepEqual(world.snapshot().chest.left, {pickaxe:1,metal:6});
  const resumed = game(store);
  resumed.world.send(open);
  assert.equal(resumed.inv.count('gear'), 2);
  assert.equal(resumed.inv.count('pickaxe'), 0);
  resumed.inv.discard(HOT);
  resumed.world.send(open);
  assert.equal(resumed.inv.count('pickaxe'), 1);
  assert.ok(!resumed.world.snapshot().chest.opened); // металлу ещё нет места
  resumed.inv.discard(HOT + 1);
  resumed.world.send(open);
  assert.equal(resumed.inv.count('metal'), 6);
  assert.ok(resumed.world.snapshot().chest.opened);
  assert.deepEqual(resumed.world.snapshot().chest.left, {});
});

test('В одной ячейке помещается 1000 брёвен или камней, лишнее идёт в следующую', () => {
  const store = storage();
  const {inv} = game(store);
  inv.add('log', 1000);
  inv.add('stone', 1001);
  const want = [{id:'log',n:1000}, {id:'stone',n:1000}, {id:'stone',n:1}];
  assert.deepEqual(inv.slots.slice(1, 4), want);
  assert.deepEqual(game(store).inv.slots.slice(1, 4), want);
});

test('Старые стопки по 20 складываются перетаскиванием в одну', () => {
  const store = storage();
  const slots = Array(16).fill(null);
  slots[4] = {id:'log',n:20}; slots[5] = {id:'log',n:20};
  store.set('bezdna.inv', JSON.stringify({slots, active:0}));
  const {inv} = game(store);
  assert.ok(inv.move(4, 5));
  assert.equal(inv.slots[4], null);
  assert.deepEqual(inv.slots[5], {id:'log',n:40});
});

test('Перетаскивание: пустая ячейка, обмен, доливка до полной стопки', () => {
  const {inv} = game();
  inv.slots.fill(null);
  inv.slots[0] = {id:'pickaxe', n:1, hp:12};
  inv.slots[5] = {id:'log', n:700};
  inv.slots[6] = {id:'log', n:600};
  assert.equal(inv.move(5, 5), false);
  assert.equal(inv.move(9, 5), false);
  inv.move(0, 8);
  assert.deepEqual([inv.slots[0], inv.slots[8]], [null, {id:'pickaxe', n:1, hp:12}]);
  inv.move(5, 6);
  assert.deepEqual([inv.slots[5].n, inv.slots[6].n], [300, 1000]);
  inv.move(8, 6);
  assert.deepEqual([inv.slots[6].id, inv.slots[8].n], ['pickaxe', 1000]);
});

test('Касание в открытом рюкзаке только выбирает, предметы не двигаются', () => {
  const {inv} = game();
  inv.add('log', 5); inv.add('stone', 5);
  inv.open = true;
  const before = structuredClone(inv.slots);
  inv.tap(1); assert.equal(inv.pick, 1);
  inv.tap(2); assert.equal(inv.pick, 2);
  inv.tap(2); assert.equal(inv.pick, -1);
  inv.tap(1); inv.tap(9); assert.equal(inv.pick, -1);
  assert.deepEqual(inv.slots, before);
});

test('Выброшенное можно вернуть целиком, с износом кирки, даже если ячейку заняли', () => {
  const {inv} = game();
  inv.slots[5] = {id:'pickaxe', n:1, hp:7};
  const item = inv.toss(5);
  assert.equal(inv.count('pickaxe'), 0);
  inv.slots[5] = {id:'log', n:1};
  assert.equal(inv.untoss(item, 5), null);
  assert.deepEqual(inv.slots.find(s => s?.id === 'pickaxe'), {id:'pickaxe', n:1, hp:7});
  const logs = inv.toss(5);
  inv.slots.fill({id:'jelly', n:20});
  assert.equal(inv.untoss(logs, 5), logs);
});
