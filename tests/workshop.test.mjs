import test from 'node:test';
import assert from 'node:assert/strict';
import { Inventory, ITEMS } from '../game/src/inventory.js';
import { Crafting } from '../game/src/craft.js';
import { World, RULES } from '../game/src/world.js';
import { RESPAWN_MS, STUDIES, WEB, nextStudy, opened, reachable } from '../game/src/workshop.js';

function game(data = new Map()) {
  const store = { get: (k,d) => data.get(k) ?? d, set: (k,v) => data.set(k,v) };
  const inv = new Inventory(store);
  const world = new World(store, inv);
  const craft = new Crafting(inv, world, () => {});
  world.now = () => world.offset + 500000;
  const station = (what, action = 'research') => world.send({type:'workshop',what,action});
  const salvage = (site,action='break') => world.send({type:'salvage',site,action});
  function build(what) {
    world.send({type:'build',what});
    world.offset += RULES.build[what].ms;
  }
  return {inv, world, craft, data, salvage, build, station};
}

test('Взятая часть добычи не дублируется, остаток переживает перезапуск, отсчёт начинается с пустого мешка', () => {
  const g = game();
  g.inv.add('glub',ITEMS.glub.max-1);
  g.inv.add('stone',14*ITEMS.stone.max);
  g.salvage(0);
  g.salvage(0,'take');
  assert.equal(g.inv.count('glub'),ITEMS.glub.max);
  const h = game(g.data);
  h.world.offset = RESPAWN_MS * 2;
  h.salvage(0);
  assert.equal(h.world.snapshot().salvage.sites[0].left.glub,4);
  h.inv.remove('stone',4*ITEMS.stone.max);
  h.salvage(0,'take');
  h.salvage(0,'take');
  assert.equal(h.inv.count('glub'),ITEMS.glub.max+4);
  h.salvage(0);
  assert.equal(h.world.snapshot().salvage.sites[0].cycle,1);
  h.world.offset += RESPAWN_MS;
  h.salvage(0);
  assert.equal(h.world.snapshot().salvage.sites[0].cycle,2);
});

test('Борода платит за три разных места один раз. После задания можно сразу собрать деталь', () => {
  const g = game();
  for (const i of [0,1,1]) {
    g.salvage(i);
    g.salvage(i,'take');
  }
  const claim = () => g.world.send({type:'contract'});
  claim();
  assert.equal(g.inv.count('stone'),0);
  g.salvage(2);
  g.salvage(2,'take');
  claim();
  claim();
  assert.equal(g.inv.count('stone'),8);
  assert.equal(g.inv.count('glub'),15);
  assert.equal(g.inv.count('coil'),0);
  const h = game(g.data);
  h.world.send({type:'contract'});
  assert.equal(h.inv.count('stone'),8);
  assert(h.craft.canMake('gear'));
  h.craft.make('gear');
  assert.equal(h.inv.count('gear'),1);
  assert.equal(h.inv.count('glub'),9);
  assert(h.craft.known.includes('hammer'));
  assert(!h.craft.known.includes('sail'));
});

test('Вклад нельзя потерять при полном рюкзаке, второй уровень даёт бонус к разбору', () => {
  const g = game();
  g.build('house');
  g.inv.add('gear',1);
  g.inv.add('log',14*ITEMS.log.max);
  g.station('gear','recycle');
  assert.equal(g.inv.count('gear'),1);
  assert.equal(g.inv.count('glub'),0);
  g.inv.remove('log',2*ITEMS.log.max);
  g.station('gear','recycle');
  assert.equal(g.inv.count('glub'),4);
  assert.equal(g.inv.count('metal'),1);
  g.inv.add('coil',2);
  g.station('coil','recycle');
  assert.equal(g.inv.count('glub'),7);
  g.build('hall');
  g.station('coil','recycle');
  assert.equal(g.inv.count('glub'),11);
  assert.equal(g.inv.count('coil'),0);
});

test('Взрывчатка: до изучения не сделать, платишь один раз, остаётся после перезапуска', () => {
  const g = game(), price = STUDIES.crossbow.cost.glub + STUDIES.charge.cost.glub, cost = RULES.recipes.charge.cost;
  for (const id in cost) g.inv.add(id, cost[id]);
  g.inv.add('glub', price * 2);
  const had = g.inv.count('glub');
  g.station('charge');                       // дома ещё нет
  g.world.send({ type: 'craft', what: 'charge' });
  g.world.send({ type: 'learn', what: 'charge' });
  assert.deepEqual([g.inv.count('glub'), g.inv.count('charge'), g.craft.known.includes('charge')], [had, 0, false]);
  g.build('house');
  g.station('charge');                       // сперва арбалет: через голову не изучить
  assert.equal(g.inv.count('glub'), had);
  g.station('crossbow'); g.station('charge'); g.station('charge');
  assert.equal(g.inv.count('glub'), had - price);
  const h = game(g.data);
  h.craft.make('charge');
  assert.equal(h.inv.count('charge'), 1);
});

test('Сложные вещи сперва изучают, простые открыты сразу', () => {
  const g = game();
  const hard = ['backpack', 'charge', 'crossbow', 'firebolt', 'flamer', 'gate', 'glider', 'molotov', 'rod', 'spyglass', 'zapper'];
  assert.deepEqual(Object.keys(RULES.recipes).filter((id) => !g.craft.known.includes(id)).sort(), hard);
  assert.deepEqual(Object.keys(STUDIES).sort(), hard);
  g.inv.add('berry', 2); g.inv.add('shroom', 1);
  g.craft.make('ration');
  assert.equal(g.inv.count('ration'), 1);
});

test('Верстак: изучение дома только за Глуб, без верстака нельзя', () => {
  for (const s of Object.values(STUDIES)) assert.deepEqual(Object.keys(s.cost), ['glub']);
  const g = game();
  g.inv.add('glub', 100);
  const study = () => g.world.send({ type: 'workshop', action: 'research', what: 'crossbow', bench: true });
  study();
  assert.deepEqual(g.world.snapshot().known, []);
  g.world.send({ type: 'camp', op: 'place', obj: { kind: 'bench', x: 543, y: -522, z: -205, yaw: 0 } });
  study();
  assert.deepEqual(g.world.snapshot().known, ['crossbow']);
});

test('До первого металла можно дойти без металла, а изучать и делать железное — уже с ним', () => {
  for (const id of ['axe', 'pickaxe', 'hammer', 'spear', 'furnace', 'stash', 'campfire', 'door', 'bedroll']) assert.ok(!RULES.recipes[id].cost.metal && !RULES.recipes[id].study, id);
  assert.ok(!RULES.recipes.axe.cost.log, 'бревна без топора не добыть');
  for (const id of ['bars', 'gear', 'bench', 'charge', 'crossbow', 'flamer', 'backpack', 'spyglass']) assert.ok(RULES.recipes[id].cost.metal, id);
});

test('Паутина изучения: в ней только то, что изучают, до всего можно дойти по порядку', () => {
  const known = [];
  for (let k = 0; k < 9; k++) for (const id of Object.keys(STUDIES)) if (!known.includes(id) && reachable(id, known)) known.push(id);
  assert.equal(known.length, Object.keys(STUDIES).length);
  assert.deepEqual(Object.keys(WEB).sort(), Object.keys(STUDIES).sort());
  assert.ok(!reachable('flamer', []) && reachable('flamer', ['molotov']));
  // всё оружие — одна ветка от арбалета, а к дальнему идут по шагам
  const root = (id) => (WEB[id].from.length ? root(WEB[id].from[0]) : id);
  for (const id of Object.keys(STUDIES)) assert.equal(root(id) === 'crossbow', RULES.recipes[id].cat === 'weapon', id);
  assert.deepEqual([[], ['crossbow'], ['crossbow', 'firebolt'], ['molotov']].map((k) => nextStudy('flamer', k)), ['crossbow', 'firebolt', 'molotov', 'flamer']);
  for (const [id, n] of Object.entries(WEB)) assert.ok(RULES.recipes[id], id), n.from.forEach((q) => assert.ok(WEB[q], q));
});
