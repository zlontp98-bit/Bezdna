import test from 'node:test';
import assert from 'node:assert/strict';
import { Inventory, ITEMS, HOT, BAG, withIcons } from '../game/src/inventory.js';
import { Crafting } from '../game/src/craft.js';
import { World } from '../game/src/world.js';

function game() {
  const data = new Map();
  const store = { get: (k, fallback) => data.get(k) ?? fallback, set: (k, v) => data.set(k, v) };
  const inv = new Inventory(store);
  return { inv, store, craft: new Crafting(inv, new World(store, inv), () => {}) };
}

test('Звоногрушу можно взять из рюкзака в четвёртый слот и потратить по одной', () => {
  const { inv, store } = game();
  inv.add('stone', (HOT - 1) * ITEMS.stone.max);
  inv.add('bellfruit', 2);
  inv.tap(HOT - 1);
  inv.open = true;
  inv.tap(HOT);
  assert.deepEqual(inv.held, { id: 'bellfruit', n: 2 });
  assert.equal(inv.count('stone'), (HOT - 1) * ITEMS.stone.max);
  inv.discard(inv.active, 1);
  assert.deepEqual(new Inventory(store).held, { id: 'bellfruit', n: 1 });
  assert.match(withIcons(ITEMS.bellfruit.icon), /bellfruit\.svg/);
  assert.match(withIcons('🍃'), /vine\.svg/);
  assert.equal(ITEMS.vine, undefined);
});

test('Три веточки дают бревно без исследования, даже если свободна только их ячейка', () => {
  const { inv, craft, store } = game();
  inv.add('twig', 2);
  inv.add('stone', (HOT + BAG - 2) * ITEMS.stone.max);
  assert.ok(inv.slots.every(Boolean));
  assert.equal(craft.canMake('log'), false);
  inv.add('twig');
  const row = craft.list().find(r => r.what === 'log');
  assert.equal(row.can, true);
  assert.match(row.need, /twig\.svg/);
  craft.make('log');
  assert.equal(inv.count('twig'), 0);
  assert.equal(new Inventory(store).count('log'), 1);
});

test('Полный рюкзак сохраняет лишние веточки при сборе и блокирует крафт без места', () => {
  const { inv, craft } = game();
  inv.add('twig', ITEMS.twig.max - 1);
  inv.add('stone', (HOT + BAG - 2) * ITEMS.stone.max);
  assert.equal(inv.add('twig', 3), 2);
  assert.equal(inv.add('bellfruit'), 1);
  assert.equal(craft.list().find(r => r.what === 'log').full, true);
  craft.make('log');
  assert.equal(inv.count('log'), 0);
  assert.equal(inv.count('twig'), ITEMS.twig.max);
});
