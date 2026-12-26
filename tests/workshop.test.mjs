import test from 'node:test';
import assert from 'node:assert/strict';
import { Inventory, ITEMS } from '../game/src/inventory.js';
import { Crafting } from '../game/src/craft.js';
import { World, RULES } from '../game/src/world.js';
import { RESPAWN_MS, STUDIES, WEB, opened, reachable } from '../game/src/workshop.js';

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

test('Борода платит за три разных места один раз. После задания можно исследовать и собрать деталь', () => {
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
  assert(!g.craft.canMake('gear'));
  g.world.send({type:'craft',what:'gear'});
  g.world.send({type:'learn',what:'gear'});
  g.station('gear');
  assert.equal(g.inv.count('gear'),0);
  assert.equal(g.inv.count('glub'),15);
  g.build('house');
  g.station('gear');
  assert.equal(g.inv.count('glub'),6);
  const h = game(g.data);
  h.world.send({type:'contract'});
  assert.equal(h.inv.count('stone'),8);
  assert(h.craft.canMake('gear'));
  h.craft.make('gear');
  assert.equal(h.inv.count('gear'),1);
  assert.equal(h.inv.count('glub'),0);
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
  assert.equal(g.inv.count('glub'),5);
  assert.equal(g.inv.count('stone'),2);
  g.inv.add('coil',2);
  g.station('coil','recycle');
  assert.equal(g.inv.count('glub'),8);
  g.build('hall');
  g.station('coil','recycle');
  assert.equal(g.inv.count('glub'),12);
  assert.equal(g.inv.count('coil'),0);
});

test('Плата за исследования списывается однократно, эффект и рецепт остаются, зал нужен только для посадки', () => {
  const g = game();
  g.inv.add('glub',80);
  g.inv.add('berry',5);
  g.inv.add('shroom',1);
  g.build('house');
  g.station('landing');
  assert.equal(g.inv.count('glub'),80);
  for (const id of ['grip','ration']) { g.station(id); g.station(id); }
  assert.equal(g.inv.count('glub'),60);
  g.craft.make('ration');
  assert.equal(g.inv.count('ration'),1);
  g.world.send({type:'build',what:'hall'});
  g.station('landing');
  assert.equal(g.inv.count('glub'),60);
  g.world.offset += RULES.build.hall.ms;
  g.station('landing');
  const h = game(g.data);
  assert.deepEqual(h.world.snapshot().known,['grip','ration','landing']);
  assert.equal(h.inv.count('glub'),60-STUDIES.landing.cost.glub);
});

test('Верстак: изучение дома только за Глуб, без верстака нельзя', () => {
  for (const s of Object.values(STUDIES)) for (const id of Object.keys(s.cost)) assert.equal(id, 'glub');
  const g = game();
  g.inv.add('glub', 100); g.inv.add('log', 100);
  const study = (what) => g.world.send({ type: 'workshop', action: 'research', what, bench: true });
  study('gear');
  assert.deepEqual(g.world.snapshot().known, []);
  g.world.send({ type: 'camp', op: 'place', obj: { kind: 'bench', x: 543, y: -522, z: -205, yaw: 0 } });
  study('gear'); study('landing');
  assert.deepEqual(g.world.snapshot().known, ['gear']); // мягкая посадка ждёт зала гильдии
  assert.equal(g.inv.count('glub'), 100 - STUDIES.gear.cost.glub);
});

test('Паутина изучения: у каждого рецепта своё место, до всех можно дойти, перепрыгнуть нить нельзя', () => {
  for (const id of Object.keys(STUDIES)) assert.ok(WEB[id], id);
  for (const [id, n] of Object.entries(WEB)) assert.ok(RULES.recipes[id] || STUDIES[id], id), n.from.forEach((q) => assert.ok(WEB[q], q));
  const known = [];
  for (let i = 0; i < 9; i++) for (const id of Object.keys(STUDIES)) if (!opened(id, known) && reachable(id, known)) known.push(id);
  assert.equal(known.length, Object.keys(STUDIES).length);
  const g = game();
  g.inv.add('glub', 100);
  g.build('house'); g.build('hall');
  g.station('landing');
  assert.deepEqual(g.world.snapshot().known, []); // сначала паёк или хват
  g.station('ration'); g.station('landing');
  assert.deepEqual(g.world.snapshot().known, ['ration', 'landing']);
});
