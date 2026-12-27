import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
globalThis.location ??= { search: '', hash: '' };
globalThis.Image ??= class {};
const { FISH, FISH_FOOD, POISON_FLOOR, addFx, boost, cookOf, friedId, pickFish, rawId, stepFx } = await import('../game/src/fish.js');
const { ITEMS, withIcons, Inventory } = await import('../game/src/inventory.js');
const { FIRE, burn, holds } = await import('../game/src/storage.js');
const { heldGeometry } = await import('../game/src/held-items.js');
const { RULES } = await import('../game/src/world.js');
const kinds = Object.keys(FISH);

test('У каждой рыбы есть сырой и жареный предмет, свой рисунок и своя модель', () => {
  const pouch = heldGeometry('нет такой').attributes.position.count;
  for (const id of ['rod', ...kinds.flatMap((k) => [rawId(k), friedId(k)])]) {
    assert.ok(ITEMS[id], id);
    assert.ok(existsSync(new URL(`../game/assets/items/${id}.png`, import.meta.url)), 'значок ' + id);
    assert.ok(heldGeometry(id).attributes.position.count > pouch, 'модель ' + id);
    assert.equal(withIcons(`+1 ${ITEMS[id].icon} рыба`), `+1 <img class="mi" src="./assets/items/${id}.png" alt="" draggable="false"> рыба`);
  }
});

test('Клюёт каждая рыба, глубинные — только в глубине, чёткая подсечка чаще даёт редкую', () => {
  const run = (deep, sharp) => { const n = {}; for (let i = 0; i < 2000; i++) { const k = pickFish(i / 2000, deep, sharp); n[k] = (n[k] || 0) + 1; } return n; };
  const deep = run(true), top = run(false), sharp = run(true, true);
  for (const k of kinds) { assert.ok(deep[k] > 0, k); assert.equal(!!top[k], !FISH[k].deep, k); }
  assert.ok(sharp.udilshik > deep.udilshik * 1.5 && sharp.yado > deep.yado * 1.5);
  assert.ok(deep.karas + deep.okun < 2000 * 0.35, 'чудных должно быть больше, чем обычных');
});

test('Костёр жарит рыбу: одна на бревно, ничего не теряется; в печь рыба не лезет', () => {
  for (const k of kinds) { assert.ok(holds('campfire', rawId(k))); assert.ok(!holds('furnace', rawId(k))); assert.equal(cookOf(friedId(k)), null); }
  const fire = { kind: 'campfire', lit: 1000, slots: [{ id: 'log', n: 5 }, { id: 'fish_som', n: 2 }, { id: 'fish_yado', n: 1 }, null, null, null] };
  const n = (id) => fire.slots.reduce((a, s) => a + (s?.id === id ? s.n : 0), 0);
  burn(fire, 1000 + FIRE.campfire.ms * 2);
  assert.deepEqual([n('fish_som'), n('fried_som'), n('fish_yado'), n('log'), n('coal')], [0, 2, 1, 3, 2]);
  burn(fire, 1000 + FIRE.campfire.ms * 50);
  assert.deepEqual([n('fried_som'), n('fried_yado'), n('log'), n('coal'), fire.lit], [2, 1, 0, 5, 0]);
  // дров меньше, чем рыбы: лишняя останется сырой
  const poor = { kind: 'campfire', lit: 1000, slots: [{ id: 'log', n: 1 }, { id: 'fish_karas', n: 3 }, null, null, null, null] };
  burn(poor, 1e6);
  assert.equal(poor.slots.find((s) => s?.id === 'fish_karas').n, 2);
});

test('Рыба сама здоровья не даёт, а ускоряет заживление; яд не убивает, жареная снимает яд', () => {
  const eat = (id, hp, sec) => { const fx = addFx(null, FISH_FOOD[id].fx); for (let t = 0; t < sec; t += 0.05) hp = stepFx(fx, hp, 0.05); return hp; };
  for (const k of kinds) {
    assert.ok(FISH[k].fried[0] > Math.max(1, FISH[k].raw[0]) && FISH[k].fried[1] > FISH[k].raw[1], k);
    assert.equal(boost(addFx(null, FISH[k].fried)), FISH[k].fried[0]);
    assert.equal(boost(addFx(null, FISH[k].raw)), FISH[k].toxic ? 1 : FISH[k].raw[0]);
    assert.equal(FISH[k].raw[0] < 0, !!FISH[k].toxic, k);
    assert.equal(eat(friedId(k), 10, 60), 10, k);
  }
  assert.equal(eat('fish_yado', 20, 60), POISON_FLOOR);
  assert.equal(eat('fish_yado', 3, 60), 3, 'кто уже при смерти, того яд не лечит');
  const cured = addFx(addFx(null, FISH.yado.raw), FISH.karas.fried);
  assert.ok(cured.rate > 0);
  assert.ok(addFx(addFx(null, FISH.yado.fried), FISH.yado.fried).t <= 60);
});

test('Удочка делается из дерева и хлопка', () => {
  const inv = new Inventory(new Map());
  for (const [id, n] of Object.entries(RULES.recipes.rod.cost)) inv.add(id, n);
  assert.ok(inv.craft('rod', RULES.recipes.rod.cost));
  assert.equal(inv.count('rod'), 1);
});
