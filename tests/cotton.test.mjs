import test from 'node:test';
import assert from 'node:assert/strict';
import { Inventory } from '../game/src/inventory.js';
import { World, RULES } from '../game/src/world.js';
import { Crafting } from '../game/src/craft.js';

test('Хлопок: с куста 10, пока не вырос снова — ничего; трёх кустов хватает на спальник', () => {
  const store = { get: (k, d) => d, set() {} }, inv = new Inventory(store), world = new World(store, inv);
  const craft = new Crafting(inv, world, () => {});
  let now = 1e6;
  world.now = () => now;
  world.on((ev) => ev.type === 'picked' && Object.entries(ev.reward).forEach(([id, n]) => inv.add(id, n)));
  const pick = (id) => world.send({ type: 'pick', id });
  pick('cotton:1:1'); pick('cotton:1:1');
  assert.equal(inv.count('cotton'), RULES.cotton.n);
  now += RULES.cotton.respawnMs('cotton:1:1') + 1;
  pick('cotton:1:1'); pick('cotton:2:1');
  assert.equal(inv.count('cotton'), 30);
  craft.make('bedroll');
  assert.deepEqual([inv.count('bedroll'), inv.count('cotton')], [1, 0]);
  pick('pebble:1:1'); pick('bush:1:1');
  assert.deepEqual([inv.count('stone'), inv.count('berry')], [RULES.pebble.stones, RULES.bush.berries]);
});
