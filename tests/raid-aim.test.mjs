import test from 'node:test';
import assert from 'node:assert/strict';
import { raidFirst, facing } from '../game/src/hold.js';

const hero = { x: 0, y: 0, z: 0 };   // yaw 0: смотрит на −z, там чужая дверь
const yields = (o, raid = { dmg: 10 }, yaw = 0, spot = null) => raidFirst(raid, o, spot, hero, yaw);
const furnace = (x, z, kind = 'furnace') => ({ kind, x, y: 0, z });

test('Печь сбоку или за спиной не забирает кнопку у чужой двери под прицелом', () => {
  assert.ok(yields(furnace(1.5, -0.3)));
  assert.ok(yields(furnace(0, 1.5)));
  assert.ok(yields(furnace(-1.2, 1, 'stash')));
});

test('Смотришь на саму печь или сундук — кнопка их, а не двери', () => {
  assert.ok(!yields(furnace(0.3, -1.4)));
  assert.ok(!yields(furnace(1.5, 0), { dmg: 10 }, -Math.PI / 2));
  assert.ok(facing(hero, 0, furnace(0, -2)) && !facing(hero, 0, furnace(0, 2)));
});

test('Без топора, у камня, со своим рюкзаком и при установке вещи всё по-старому', () => {
  assert.ok(!yields(furnace(1.5, 0), null));
  assert.ok(!yields(furnace(1.5, 0), { dmg: 0 }));
  assert.ok(!yields(furnace(1.5, 0, 'lostpack')));
  const spot = furnace(1.5, 0);
  assert.ok(!yields(spot, { dmg: 10 }, 0, spot));
  assert.ok(!yields(null));
});
