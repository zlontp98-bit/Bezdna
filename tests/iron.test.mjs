import test from 'node:test';
import assert from 'node:assert/strict';
import { Inventory, ITEMS } from '../game/src/inventory.js';
import { World, RULES, rockRule } from '../game/src/world.js';
import { SITES, salvageLoot } from '../game/src/workshop.js';

test('Железная глыба даёт руду, обычная — камень, обе вырастают снова', () => {
  const store = new Map(), inv = new Inventory(store), world = new World(store, inv), got = [];
  let now = 1e12;
  world.now = () => now;
  world.on((ev) => ev.type === 'mined' && got.push(ev.reward));
  const hit = (id) => world.send({ type: 'mine', id, s: 1.2 });
  hit('iron:10:20'); hit('iron:10:20'); hit('rock:10:20');
  assert.equal(got.length, 2);
  assert.ok(got[0].iron_ore >= 3 && !got[0].stone);
  assert.ok(got[1].stone >= 2 && !got[1].iron_ore);
  now += RULES.iron.respawnMs('iron:10:20') + 1;
  hit('iron:10:20');
  assert.equal(got.length, 3);
  assert.equal(rockRule('iron:1:1'), RULES.iron);
});

test('Куски металла есть в каждой бочке и в старом ящике', () => {
  for (const i of SITES.keys()) assert.ok(salvageLoot(i, 0.5).metal >= 2);
  assert.ok(RULES.chest.loot.metal > 0 && ITEMS.metal && ITEMS.iron_ore);
});
