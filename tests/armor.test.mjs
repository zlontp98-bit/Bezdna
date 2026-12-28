import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
globalThis.location = { search: '', hash: '' };
globalThis.Image = class {};
globalThis.fetch = async () => ({ json: async () => ({}) });
const { Inventory, ITEMS, HOT, BAG, EXTRA } = await import('../game/src/inventory.js');
const { World, RULES } = await import('../game/src/world.js');
const { Survival } = await import('../game/src/survival.js');
const { Crafting } = await import('../game/src/craft.js');
const { Vitals } = await import('../game/src/vitals.js');
const { ARMOR, wearCode, wearIds } = await import('../game/src/armor.js');

const at = { x: 543, y: -522, z: -205 }, IDS = Object.keys(ARMOR);
function game(data = new Map()) {
  const store = { get: (k, d) => data.get(k) ?? d, set: (k, v) => data.set(k, v) };
  const inv = new Inventory(store), world = new World(store, inv), camp = new Survival(inv, world);
  world.now = () => 1e9;
  return { inv, world, camp, data, craft: new Crafting(inv, world, () => {}) };
}
const dressed = (data) => { const g = game(data); for (const id of IDS) g.inv.add(id, 1); return g; };

test('Броня шьётся без изучения, сразу надевается, второй такой не делается', () => {
  const g = game();
  for (const id of IDS) for (const [k, n] of Object.entries(RULES.recipes[id].cost)) g.inv.add(k, n * 2);
  for (const id of IDS) { g.craft.make(id); g.craft.make(id); }
  assert.deepEqual(g.inv.wearing, IDS);
  assert.equal(g.inv.count('hide'), IDS.reduce((s, id) => s + RULES.recipes[id].cost.hide, 0));
  assert.ok(Math.abs(g.inv.guard - 0.3) < 1e-9);
  for (const id of IDS) assert.ok(existsSync(new URL(`../game/assets/items/${id}.svg`, import.meta.url)), id);
});

test('Снял — остаётся в сумке и после перезапуска, надел — снова защищает', () => {
  const g = dressed();
  assert.ok(g.inv.takeOff('body', 7));
  assert.equal(g.inv.slots[7].id, 'hide_jacket');
  g.inv.add('log', 1);                      // любые дела с сумкой обратно не надевают
  const h = game(g.data);
  assert.equal(h.inv.wornAt('body'), null);
  assert.equal(h.inv.wornAt('head'), 'hide_helmet');
  assert.ok(h.inv.equip(7));
  assert.equal(h.inv.wornAt('body'), 'hide_jacket');
  assert.equal(h.inv.count('hide_jacket'), 0);
  assert.ok(!h.inv.equip(h.inv.slots.findIndex((s) => s?.id === 'log')));
});

test('Выбросил снятое — новая вещь снова наденется сама; полная сумка не даёт снять', () => {
  const g = dressed();
  g.inv.takeOff('head', 6); g.inv.discard(6);
  g.inv.add('hide_helmet', 1);
  assert.equal(g.inv.wornAt('head'), 'hide_helmet');
  g.inv.slots = g.inv.slots.map(() => ({ id: 'jelly', n: 20 }));
  assert.ok(!g.inv.takeOff('head'));
  assert.ok(!g.inv.takeOff('back'));        // рюкзака и нет
  assert.equal(g.inv.wornAt('head'), 'hide_helmet');
  assert.ok(g.inv.takeOff('head', -1, false));   // выбросить прямо с тела можно
  assert.equal(g.inv.wornAt('head'), null);
});

test('Рюкзак снимается, только когда вещи помещаются в карманы, и ничего не теряется', () => {
  const g = game(), sum = () => g.inv.count('log') + g.inv.count('stone');
  g.inv.slots.fill(null); g.inv.wear();
  for (let i = 0; i < HOT + BAG; i++) g.inv.slots[i] = { id: 'jelly', n: 20 };
  g.inv.slots[20] = { id: 'log', n: 5 };
  assert.ok(!g.inv.takeOff('back'));
  assert.ok(g.inv.pack && g.inv.slots[20].n === 5);
  g.inv.slots[2] = g.inv.slots[9] = null;
  g.inv.slots[27] = { id: 'pickaxe', n: 1, hp: 7 }; g.inv.slots[5] = { id: 'log', n: 10 };
  assert.ok(g.inv.takeOff('back', 9));
  assert.equal(g.inv.slots.length, HOT + BAG);
  assert.equal(g.inv.slots[9].id, 'backpack');
  assert.equal(g.inv.slots.find((s) => s?.id === 'pickaxe').hp, 7);
  assert.equal(sum(), 15);
  const h = game(g.data);
  assert.ok(!h.inv.pack);
  assert.ok(h.inv.equip(9));
  assert.equal(h.inv.slots.length, HOT + BAG + EXTRA);
});

test('Погиб в броне и с рюкзаком: всё ждёт на месте и надевается обратно даже при полных ячейках', () => {
  const g = dressed();
  g.inv.wear();
  for (let i = 0; i < g.inv.slots.length; i++) g.inv.slots[i] = { id: 'log', n: i + 1 };
  const before = structuredClone(g.inv.slots), all = g.inv.wearing, pack = g.camp.die(at, 'Долина луча', 0);
  assert.deepEqual([g.inv.wearing, g.inv.guard, g.inv.slots.some(Boolean)], [[], 0, false]);
  g.camp.revive('camp');
  assert.ok(g.camp.transfer(pack, 'all'));
  assert.deepEqual(g.inv.slots, before);
  assert.deepEqual(g.inv.wearing, all);
  assert.ok(!g.world.camp.objects.includes(pack));
});

test('Вторая такая же вещь из рюкзака ложится в ячейку, лишнего не появляется', () => {
  const g = dressed();
  const pack = g.camp.drop([{ id: 'hide_jacket', n: 1 }, { id: 'hide_jacket', n: 1 }], at, 0, 'Долина луча', 0).obj;
  g.inv.takeOff('body', -1, false);
  g.camp.transfer(pack, 'all');
  assert.equal(g.inv.wornAt('body'), 'hide_jacket');
  assert.equal(g.inv.count('hide_jacket'), 1);
});

test('Броня смягчает удары и взрывы, но не падение, огонь и туман', () => {
  const hit = (why, guard) => {
    const v = Object.assign(Object.create(Vitals.prototype), { hp: 100, calm: 0, flash: 0, ouchT: 9, god: false });
    if (guard) v.guard = () => guard;
    v.hurt(20, why);
    return Math.round((100 - v.hp) * 10) / 10;
  };
  for (const why of ['beast', 'spider', 'bot', 'pvp', 'miner', 'bomb', 'sting']) assert.deepEqual([hit(why, 0.3), hit(why)], [14, 20], why);
  for (const why of ['fall', 'fire', 'fog', 'beam']) assert.equal(hit(why, 0.3), 20, why);
});

test('Надетое уходит по сети одним числом', () => {
  assert.deepEqual(wearIds(wearCode(['backpack', 'hide_boots', 'hide_jacket'])), ['hide_jacket', 'hide_boots']);
  assert.equal(wearCode(['backpack']), 1);
  assert.equal(wearCode([]), 0);
  for (const id of IDS) assert.equal(ITEMS[id].max, 1);
});
