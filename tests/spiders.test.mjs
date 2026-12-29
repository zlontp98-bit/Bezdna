import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.location ??= { search: '', hash: '' };
globalThis.Image ??= class {};
globalThis.document ??= { createElement: () => ({ getContext: () => null, style: {} }) };
const { Inventory, ITEMS, RETIRED } = await import('../game/src/inventory.js');
const { World, RULES } = await import('../game/src/world.js');
const { buildCave2 } = await import('../game/src/minegen/cave2.js');
const { planDeep } = await import('../game/src/deep.js');
const { SILK } = await import('../game/src/bots/fisher.js');
const { ROUTES } = await import('../game/src/bots/routes.js');
const { Fights } = await import('../game/src/bots/fight.js');

const make = () => {
  const store = { get: (k, d) => d, set() {} }, inv = new Inventory(store), world = new World(store, inv);
  const s = { now: 1e6 };
  world.now = () => s.now;
  return Object.assign(s, { inv, world });
};

test('Нитки: ком собирается один раз, потом вырастает снова', () => {
  const g = make(), got = [];
  g.world.on((ev) => ev.type === 'picked' && got.push(ev.reward));
  g.world.send({ type: 'pick', id: 'web:1:1' }); g.world.send({ type: 'pick', id: 'web:1:1' });
  assert.deepEqual(got, [{ web: RULES.web.n }]);
  g.now += RULES.web.respawnMs('web:1:1') + 1;
  g.world.send({ type: 'pick', id: 'web:1:1' });
  assert.equal(got.length, 2);
});

test('Паук: убит один раз, добыча из настоящих вещей, потом возвращается', () => {
  const g = make(), evs = [], id = 'spider:n1:0';
  g.world.on((ev) => ev.type === 'hunted' && evs.push(ev));
  g.world.send({ type: 'hunt', id, kind: 'spider' }); g.world.send({ type: 'hunt', id, kind: 'spider' });
  assert.equal(evs.length, 1);
  for (const k of Object.keys(evs[0].reward)) assert.ok(ITEMS[k] && !RETIRED.has(k), k);
  assert.ok(evs[0].reward.web >= 5, 'с крупного паука ниток больше');
  g.now += RULES.mob.spider.respawnMs(id) + 1;
  g.world.send({ type: 'hunt', id, kind: 'spider', bot: true });
  assert.equal(evs.length, 2);
  assert.ok(evs[1].bot, 'видно, что паука убил бот');
});

test('Гнёзда вырезаны в пещере, а кристаллы и руда остались на местах', () => {
  const W = buildCave2(3), all = (w) => { const p = planDeep([], w); return [...Object.values(p.lists).flat(), ...(p.iron || [])].map((q) => [q.x, q.y, q.z].map((v) => (+v).toFixed(2)).join()); };
  assert.equal(W.plan.nests.length, 3);
  for (const q of W.plan.nests) {
    const [x, y, z] = q.c;
    assert.ok(W.before(x, y + 2.5, z) < 0, q.id + ': раньше здесь был камень');
    for (let k = 0; k <= 1; k += 0.05) assert.ok(W.field(q.a[0] + (x - q.a[0]) * k + 1.3 * Math.sin(k * Math.PI * 2) * -q.uz, q.a[1] + (y - q.a[1]) * k + 1.4, q.a[2] + (z - q.a[2]) * k + 1.3 * Math.sin(k * Math.PI * 2) * q.ux) > 0, `${q.id}: лаз свободен, ${k.toFixed(2)}`);
  }
  // последний зал перед лучом вырезан заново (finale.js), там всё разложено по новому рельефу
  const old = (s) => { const [x, y, z] = s.split(',').map(Number); return !W.finale.inside(x, y, z); };
  const was = all({ ...W, field: W.before, finale: null }).filter(old), now = new Set(all(W).filter(old));
  const lost = was.filter((s) => !now.has(s));
  assert.ok(now.size <= was.length && lost.length <= 2, 'пропало: ' + lost.join(' | '));
  for (const s of now) assert.ok(was.includes(s), 'сдвинулось: ' + s);
});

test('Боты: от паука не бегут, пока есть силы, и бьют его по-настоящему', () => {
  const foe = { hp: 50, spider(dmg, by) { this.hp -= dmg; this.by = by; } }, bot = { hp: 60, T: { brave: 0 } };
  assert.ok(Fights.brave(bot, foe));
  assert.ok(!Fights.brave({ ...bot, hp: 20 }, foe));
  assert.ok(!Fights.brave(bot, { hp: 50 }), 'от людей робкий бот убегает');
  Fights.wound(foe, 20, bot);
  assert.deepEqual([foe.hp, foe.by], [30, bot]);
});

test('Удочка из ниток: хватает одного комка паутины и двух брёвен', () => {
  const cost = RULES.recipes.rod.cost, { inv } = make();
  assert.deepEqual(cost, { log: 2, web: RULES.web.n });
  for (const id in cost) inv.add(id, cost[id]);
  assert.ok(inv.craft('rod', cost));
  assert.deepEqual([inv.count('rod'), inv.count('web')], [1, 0]);
});

test('Боты: комки паутины, за которыми они ходят, лежат у самой дороги', () => {
  const line = ['well>mouth', 'mouth>lake'].flatMap((k) => ROUTES[k]);
  for (const q of SILK) assert.ok(line.some((p) => Math.abs(p[1] - q.y) < 1.5 && Math.hypot(p[0] - q.x, p[2] - q.z) < 2.5), q.id);
});
