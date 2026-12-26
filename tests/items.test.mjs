import test from 'node:test';
import assert from 'node:assert/strict';
import { Inventory, ITEMS, RETIRED } from '../game/src/inventory.js';
import { RULES } from '../game/src/world.js';
import { CATS } from '../game/src/craft.js';
import { RECYCLE, SITES, STUDIES, salvageLoot, yieldFor } from '../game/src/workshop.js';

const clean = (loot, where) => {
  for (const id of Object.keys(loot)) assert.ok(ITEMS[id] && !RETIRED.has(id), where + ': ' + id);
};

test('Убранные предметы не нужны и не получаются ни в крафте, ни в изучении, ни в разборке', () => {
  for (const [id, r] of Object.entries(RULES.recipes)) {
    clean({ [id]: 1, ...r.cost }, 'рецепт ' + id);
    assert.ok(CATS[r.cat], 'раздел у ' + id);
  }
  for (const [id, s] of Object.entries(STUDIES)) clean({ ...s.cost, ...s.recipe }, 'изучение ' + id);
  for (const id of Object.keys(RECYCLE)) for (const level of [1, 2]) clean(yieldFor(id, level), 'разборка ' + id);
});

test('Из бочек выпадает только то, что есть в игре', () => {
  for (const i of SITES.keys()) for (let roll = 0; roll < 1; roll += 0.05) clean(salvageLoot(i, roll), 'бочка ' + i);
});

test('Шестерёнку невыгодно делать ради разборки', () => {
  for (const level of [1, 2]) assert.ok(yieldFor('gear', level).glub <= RULES.recipes.gear.cost.glub);
});

test('Старый рюкзак с убранными вещами открывается, но старая добыча их больше не даёт', () => {
  const data = new Map();
  const slots = Array(16).fill(null);
  slots[0] = { id: 'axe', n: 1 };
  slots[5] = { id: 'rope_coil', n: 2 };
  data.set('bezdna.inv', JSON.stringify({ slots, active: 0 }));
  const inv = new Inventory({ get: (k, d) => data.get(k) ?? d, set: (k, v) => data.set(k, v) });
  assert.equal(inv.count('rope_coil'), 2);
  assert.deepEqual(inv.collect({ glub: 3, coil: 1, sail: 1 }), { got: { glub: 3 }, left: {} });
  assert.equal(inv.count('coil'), 0);
});
