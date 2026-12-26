import test from 'node:test';
import assert from 'node:assert/strict';
import { Inventory, ITEMS, PICK_MAX, durability } from '../game/src/inventory.js';
import { Survival, remaining } from '../game/src/survival.js';
import { World } from '../game/src/world.js';
import { Crafting } from '../game/src/craft.js';

const place = { x: 543, y: -522, z: -205, yaw: 1.55 };
function start(store = new Map()) {
  const inv = new Inventory(store);
  const camp = new Survival(inv, new World(store, inv));
  const craft = new Crafting(inv, camp.world, () => {});
  return { inv, camp, store, craft };
}

test('Два спальника, независимые 60 секунд, смена имени и перезагрузка', () => {
  const { inv, camp, store, craft } = start();
  inv.add('fiber', 4);
  inv.add('log', 2);
  craft.make('bedroll');
  craft.make('bedroll');
  inv.tap(inv.slots.findIndex((s) => s?.id === 'bedroll'));
  const a = camp.place(place, 'bedroll');
  const b = camp.place({ ...place, z: -200 }, 'bedroll');
  assert.equal(inv.count('bedroll'), 0);
  assert.ok(camp.rename(a, '  У   реки  '));
  assert.equal(a.name, 'У реки');
  assert.equal(camp.rename(a, '   '), false);
  const time = Date.now();
  camp.die(place, 'Долина', 1);
  assert.ok(camp.revive(a.id, time));
  assert.equal(camp.revive(b.id, time), false);
  assert.equal(remaining(a, time), 60);
  assert.equal(remaining(b, time), 0);
  assert.equal(camp.packUp(a), false);
  assert.ok(camp.rename(a, 'Новый дом'));
  camp.die(place, 'Долина', 1);
  const { camp: loaded } = start(store);
  assert.equal(loaded.beds[0].name, 'Новый дом');
  assert.equal(remaining(loaded.beds[0], time + 59999), 1);
  assert.equal(loaded.revive(a.id, time + 59999), false);
  assert.ok(loaded.revive(b.id, time + 2000));
  loaded.die(place, 'Долина', 1);
  assert.ok(loaded.revive(a.id, time + 60000));
  assert.equal(remaining(loaded.beds[1], time + 60000), 2);
});

test('Сундук сохраняет Глуб, рюкзак возвращает все 16 слотов с износом, даже после перезапуска', () => {
  const { inv, camp, store } = start();
  inv.add('stash');
  inv.tap(1);
  const box = camp.place(place, 'stash');
  inv.add('glub', 17);
  assert.ok(camp.transfer(box, 1, true));
  assert.equal(camp.packUp(box), false);
  inv.add('pickaxe');
  inv.add('berry', 19);
  inv.add('dust', 40);
  inv.add('log', 12 * ITEMS.log.max);
  inv.tap(1);
  inv.strikePick(inv.held, () => {});
  const before = structuredClone(inv.slots);
  assert.ok(before.every(Boolean));
  camp.die(place, 'Уступ', 0);
  assert.ok(inv.slots.every((s) => !s));
  const { camp: loaded, inv: bag } = start(store);
  const [chest, pack] = loaded.objects;
  assert.equal(pack.slots.length, 16);
  assert.equal(chest.slots[0].n, 17);
  assert.equal(loaded.transfer(pack, 'all'), false);
  assert.ok(loaded.revive('beam'));
  assert.ok(loaded.transfer(pack, 'all'));
  assert.deepEqual(bag.slots, before);
  assert.equal(bag.held.hp, 59);
  assert.equal(loaded.transfer(pack, 'all'), false);
  assert.equal(loaded.transfer(chest, 'all'), false);
  assert.equal(chest.slots[0].n, 17);
  bag.discard(0);
  assert.ok(loaded.transfer(chest, 'all'));
  assert.equal(bag.count('glub'), 17);
  assert.equal(start(store).camp.objects.length, 1);
});

test('Остаток при нехватке места и несколько потерянных рюкзаков', () => {
  const { camp, inv, store } = start();
  inv.add('log', 16);
  const first = camp.die(place, 'Луг', 0);
  camp.revive('camp');
  inv.add('stone', 15 * ITEMS.stone.max);
  inv.add('log', ITEMS.log.max - 2);
  assert.ok(camp.transfer(first, 'all'));
  assert.equal(inv.count('log'), ITEMS.log.max);
  assert.equal(first.slots[1].n, 14);
  assert.ok(camp.die({ ...place, x: 540 }, 'Луг', 0));
  const { camp: later } = start(store);
  assert.equal(later.objects.length, 2);
  assert.ok(later.revive('beam'));
  assert.ok(later.transfer(later.objects[0], 'all'));
  assert.equal(later.inv.count('log'), 14);
  assert.equal(later.inv.count('axe'), 1);
});

test('Кирка ломается на 60-м попадании. Для ремонта нужны и камень, и бревно', () => {
  const { inv, store } = start();
  inv.add('pickaxe');
  inv.tap(1);
  const tool = inv.held;
  assert.equal(durability(tool), 60);
  inv.tap(0);
  assert.equal(
    inv.strikePick(tool, () => {}),
    false
  );
  inv.tap(1);
  for (let n = 0; n < PICK_MAX; n++) assert.ok(inv.strikePick(tool, () => {}));
  const next = start(store).inv;
  assert.equal(durability(next.held), 0);
  assert.equal(
    next.strikePick(next.held, () => {}),
    false
  );
  next.add('log');
  assert.equal(next.repair(next.active), false);
  assert.equal(next.count('log'), 1);
  next.add('stone');
  assert.equal(next.repair(next.active), true);
  assert.equal(next.count('log') + next.count('stone'), 0);
  assert.equal(durability(start(store).inv.held), PICK_MAX);
});

globalThis.location = { search: '', hash: '' };
globalThis.Image = class {};
test('Урон за попадание по валуну и кристаллу, замах не портит кирку', async () => {
  const { Miner } = await import('../game/src/mine.js');
  const { Deep } = await import('../game/src/deep.js');
  for (const type of [Miner, Deep]) {
    const { inv } = start();
    inv.add('pickaxe');
    inv.tap(1);
    inv.held.hp = 1;
    const target = { state: 'idle', kind: 'crystal', hp: 3, x: 1, z: 0 };
    const m = Object.assign(Object.create(type.prototype), {
      player: { pos: { x: 0, z: 0 }, grounded: true, held: 'pickaxe' },
      inv,
      world: { now: () => 0 },
      find: () => target,
      place() {},
      toast() {},
      busy: [],
      cd: 0,
      flying: [],
      puddles: { update: () => false },
      stomp() {},
      stuckT: 0,
    });
    m.update(0.01, true, true);
    assert.ok(m.pending);
    assert.equal(inv.held.hp, 1);
    m.update(0.3, true, false);
    assert.equal(target.hp, 2);
    assert.equal(inv.held.hp, 0);
    for (let i = 0; i < 10; i++) m.update(0.1, true, true);
    assert.equal(m.pending, null);
    assert.equal(target.hp, 2);
  }
});

test('Перетаскивание в сундуке меняет предметы местами, из рюкзака с места гибели можно только забирать', () => {
  const { camp, inv, store } = start();
  inv.add('stash');
  inv.tap(1);
  const box = camp.place(place, 'stash');
  inv.add('log', 30);
  assert.ok(camp.drag(box, { bag: true, i: 1 }, { bag: false, i: 7 }));
  assert.deepEqual(box.slots[7], { id: 'log', n: 30 });
  assert.ok(camp.drag(box, { bag: true, i: 0 }, { bag: false, i: 7 }));
  assert.equal(inv.slots[0].id, 'log');
  assert.equal(start(store).camp.objects[0].slots[7].id, 'axe');
  const pack = camp.die(place, 'Луг', 0);
  camp.revive('camp');
  inv.add('stone', 2);
  assert.equal(camp.drag(pack, { bag: true, i: 0 }, { bag: false, i: 5 }), false);
  assert.equal(camp.drag(pack, { bag: false, i: 0 }, { bag: true, i: 0 }), false);
  assert.ok(camp.drag(pack, { bag: false, i: 0 }, { bag: true, i: 3 }));
  assert.equal(inv.slots[3].n, 30);
  assert.equal(camp.objects.includes(pack), false);
});
