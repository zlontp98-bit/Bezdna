import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.location ??= { search: '' };
const { fly, BOW } = await import('../game/src/crossbow.js');
const { weapon } = await import('../game/src/bots/fight.js');
const { Inventory } = await import('../game/src/inventory.js');
const { RULES } = await import('../game/src/world.js');

const man = (x, z) => ({ x, y: 0, z, y0: 0.1, y1: 1.45, r: 0.4, head: 0.98 });
// выстрел с высоты y вдоль x, кадры по 1/dt в секунду
function shoot(y, targets, solid = (x, h) => h < 0, fps = 60) {
  const o = { x: 0, y, z: 0 }, v = { x: BOW.speed, y: 0, z: 0 };
  for (let i = 0; i < fps * 4; i++) { const hit = fly(o, v, 1 / fps, solid, targets); if (hit) return { ...hit, o }; }
  return null;
}

test('Болт попадает в тело и в голову, даже когда игра идёт медленно', () => {
  const t = man(30, 0);
  for (const fps of [60, 12]) {
    const body = shoot(1, [t], undefined, fps), head = shoot(1.9, [t], undefined, fps);
    assert.equal(body.t, t); assert.equal(body.head, false);
    assert.equal(head.t, t); assert.equal(head.head, true);
  }
  assert.ok(shoot(1, [man(30, 2)]).stop, 'мимо — летит до земли');
});

test('Стена дома толщиной 0.24 м останавливает болт', () => {
  const wall = (x, y) => y < 0 || (x > 20 && x < 20.24), hit = shoot(1.2, [man(30, 0)], wall, 12);
  assert.ok(hit.stop && hit.o.x <= 20);
});

test('Крафт: болтов выходит три, арбалет один', () => {
  const inv = new Inventory(new Map());
  for (const [id, n] of Object.entries({ log: 5, stone: 1, metal: 25, cotton: 20 })) inv.add(id, n);
  assert.ok(inv.craft('bolt', RULES.recipes.bolt.cost, RULES.recipes.bolt.n));
  assert.equal(inv.count('bolt'), 3);
  assert.ok(inv.craft('crossbow', RULES.recipes.crossbow.cost, RULES.recipes.crossbow.n));
  assert.equal(inv.count('crossbow'), 1); assert.equal(inv.count('metal'), 0);
  assert.ok(inv.planCraft('crossbow', {}).have);
});

test('Урон: бота валят два болта в тело, самим арбалетом бьют как рукой', () => {
  assert.ok(weapon('bolt').dmg * 2 >= 100 && weapon('bolt').dmg < 100);
  assert.ok(weapon('boltHead').dmg > weapon('bolt').dmg);
  assert.equal(weapon('crossbow').dmg, weapon('').dmg);
});
