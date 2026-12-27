import test from 'node:test';
import assert from 'node:assert/strict';
import { Inventory, PICK_MAX } from '../game/src/inventory.js';
import { Crafting } from '../game/src/craft.js';
import { World, RULES } from '../game/src/world.js';
import { STUDIES } from '../game/src/workshop.js';

function game() {
  const data = new Map(), store = { get: (k, d) => data.get(k) ?? d, set: (k, v) => data.set(k, v) };
  const inv = new Inventory(store), world = new World(store, inv), craft = new Crafting(inv, world, () => {});
  world.now = () => world.offset + 500000;
  world.send({ type: 'build', what: 'house' });
  world.offset += RULES.build.house.ms;
  return { inv, world, craft };
}
const study = (g, what) => g.world.send({ type: 'workshop', action: 'research', what });

test('Админ изучает и создаёт любую вещь без ресурсов и в любом порядке', () => {
  const g = game();
  g.inv.free = true;
  for (const id of Object.keys(STUDIES).reverse()) study(g, id);
  assert.deepEqual(g.world.snapshot().known.sort(), Object.keys(STUDIES).sort());
  for (const id of Object.keys(RULES.recipes)) {
    g.inv.slots.fill(null);
    g.craft.make(id);
    assert.ok(id === 'backpack' ? g.inv.pack : g.inv.count(id) > 0, id);
  }
});

test('Свои материалы у админа не тратятся, а выключенный режим возвращает обычные правила', () => {
  const g = game();
  g.inv.free = true;
  g.inv.add('log', 50); g.inv.add('stone', 50);
  g.craft.make('hammer');
  assert.equal(g.inv.count('log'), 50);
  assert.ok(g.inv.pay({ glub: 5 }));
  g.inv.free = false;
  assert.equal(g.inv.pay({ glub: 5 }), false);
  study(g, 'charge');
  assert.ok(!(g.world.snapshot().known || []).includes('charge'));
  g.craft.make('spear');
  assert.ok(g.inv.count('log') < 50);
});

test('Кирка у админа не изнашивается, а разобрать можно только то, что есть', () => {
  const g = game();
  g.inv.free = true;
  g.craft.make('pickaxe');
  g.inv.active = g.inv.slots.findIndex((s) => s?.id === 'pickaxe');
  for (let i = 0; i < PICK_MAX + 5; i++) assert.ok(g.inv.strikePick(g.inv.held, () => {}));
  g.world.send({ type: 'workshop', action: 'recycle', what: 'gear' });
  assert.equal(g.inv.count('glub'), 0);
});
