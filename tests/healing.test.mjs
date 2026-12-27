import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
globalThis.location = { search: '', hash: '' };
globalThis.Image = class {};
globalThis.fetch = async () => ({ json: async () => ({}) });
const { FOOD, HP, Vitals } = await import('../game/src/vitals.js');
const { ITEMS } = await import('../game/src/inventory.js');
const { RULES } = await import('../game/src/world.js');
const { FINDS, findBow } = await import('../game/src/finds.js');
const { Starter } = await import('../game/src/starter.js');

// герой без экрана: только здоровье и сумка из одной ячейки
function hero(hp) {
  const v = Object.assign(Object.create(Vitals.prototype), { store: { set() {} }, player: { st: 100, landHurt: 0 }, hp, calm: 99, flash: 0, ouchT: 0, saveT: 0, fx: null, draw() {}, layout() {} });
  const wait = (sec) => { for (let t = 0; t < sec - 1e-6; t += 0.05) v.update(0.05); };
  const eat = (id) => v.eat({ active: 0, slots: [{ id, n: 1 }], discard() {} }, id, (t) => (v.said = t));
  return { v, wait, eat };
}

test('Сразу здоровье дают только зелья', () => {
  for (const [id, f] of Object.entries(FOOD)) assert.equal(f.hp > 0, id === 'potion', id);
  for (const id in FOOD) {
    const { v, eat } = hero(40);
    v.player.st = 10; eat(id);
    assert.equal(v.hp, id === 'potion' ? 40 + FOOD.potion.hp : 40, id);
  }
});

test('Еда ускоряет заживление: сырое слабо, жареное сильнее, в драке не лечит', () => {
  const after = (id) => { const { v, wait, eat } = hero(20); if (id) eat(id); wait(5); return v.hp - 20; };
  const none = after(), berry = after('berry'), raw = after('meat'), meat = after('fried_meat'), fish = after('fried_yado');
  assert.ok(Math.abs(none - 5 * HP.regen) < 0.2);
  assert.ok(berry > none * 1.4 && raw > none * 1.4 && meat > raw * 1.8 && fish > raw * 1.8);
  const { v, wait, eat } = hero(60);
  v.hurt(10, 'bot'); eat('fried_meat'); wait(HP.regenDelay - 1);
  assert.equal(v.hp, 50);
  assert.equal(v.fx.t, FOOD.fried_meat.fx[1], 'пока раны не заживают, сытость ждёт');
  wait(6);
  assert.ok(v.hp > 65);
});

test('Зелье снимает яд, его не сделать и не изучить', () => {
  const { v, eat } = hero(50);
  eat('fish_yado'); assert.ok(v.fx.rate < 0);
  eat('potion'); assert.equal(v.fx, null); assert.match(v.said, /яд прошёл/);
  assert.ok(!RULES.recipes.potion);
  assert.ok(existsSync(new URL('../game/assets/items/potion.svg', import.meta.url)));
});

test('Находки у останков: зелья часто, арбалет иногда, огненные болты очень редко', () => {
  const roll = Starter.prototype.roll, n = { potion: 0, crossbow: 0, bolt: 0, firebolt: 0 }, N = 20000;
  assert.equal(roll('lake').potion, 1);
  for (let i = 0; i < N; i++) { const out = roll('cave'); for (const id in out) { assert.ok(ITEMS[id], id); if (id in n) n[id]++; } }
  assert.ok(Math.abs(n.potion / N - FINDS.potion) < 0.03);
  assert.ok(n.crossbow > 0 && n.crossbow < N * 0.07 && n.bolt === n.crossbow);
  assert.ok(n.firebolt > 0 && n.firebolt < n.crossbow / 4);
  assert.deepEqual(findBow(0), {});
});
