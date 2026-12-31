import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../game/vendor/three.min.js';
import { STUDIES } from '../game/src/workshop.js';

globalThis.location = { search: '', hash: '' };
globalThis.Image = class {};
const { clear } = await import('../game/src/bots/archer.js');
const { UW, uwSpace, uwInside, uwGround, uwCanBuild, buildUnderworld, nearLake } = await import('../game/src/underworld.js');
const { setUwSpace } = await import('../game/src/terrain.js');
const { groveLayout, registerGrove } = await import('../game/src/grove.js');
const { planValley } = await import('../game/src/valley-trees.js');
const { Player } = await import('../game/src/player.js');
const { World, objId } = await import('../game/src/world.js');
const { Inventory } = await import('../game/src/inventory.js');
const { Bots } = await import('../game/src/bots/bots.js');
const { env } = await import('../game/src/bots/sites.js');
const { PLANS, houseSteps, stepCost, stepDone, findPiece, entry } = await import('../game/src/bots/house.js');
const B = await import('../game/src/build/engine.js');
const U = await import('../game/src/build/upkeep.js');
const { SERVERS, worldStorage, openServer, untilWipe, currentServer } = await import('../game/src/servers.js');

buildUnderworld(new T.Scene());
setUwSpace(uwSpace);
const grove = groveLayout(UW.CX, UW.CZ, uwGround);
registerGrove(grove);
const plan = planValley(grove);
const trees = [...plan.leaf, ...plan.pine].map((t) => ({ ...t, id: objId('tree', t.x, t.z) }));
const rocks = plan.rock.map((t) => ({ ...t, id: objId('rock', t.x, t.z) }));
const iron = plan.iron.map((t) => ({ ...t, ore: 'iron', id: objId('iron', t.x, t.z) }));

function seeded(s) {
  return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function game(cast, data = new Map()) {
  const store = { get: (k, d) => (data.has(k) ? JSON.parse(data.get(k)) : d), set: (k, v) => data.set(k, JSON.stringify(v)) };
  const world = new World(store, new Inventory(store)), clock = { t: 1.8e12 };
  world.now = () => clock.t;
  world.auth.buildEnv = env;
  const player = new Player(new T.Scene(), new T.Vector3(), []);
  player.pos.set(UW.CX + 100, uwGround(UW.CX + 100, UW.CZ), UW.CZ);
  const start = (more = {}) => new Bots({ world, store, player, trees, rocks, iron, cast, rnd: seeded(7), ...more });
  const live = (bots, sec) => { for (let t = 0; t < sec; t += 1 / 30) { clock.t += 1000 / 30; bots.update(1 / 30); } };
  return { world, player, clock, data, start, live };
}

test('Все чертежи складываются по правилам стройки, у каждого дома есть дверь и Сердце', () => {
  for (const name in PLANS) {
    const all = [];
    for (const s of houseSteps(name, { x: 0, z: 0, r: 0.4 }, 1, { tier: 3, lock: true, bars: true })) {
      if (!s.p) { assert.ok(findPiece(all, s.on), name); continue; }
      assert.equal(B.check(s.p, all, B.stability(all), { ground: () => 0.6, me: 'a' }), '', `${name}: ${s.p.t}`);
      all.push({ ...s.p, g: 0, id: all.length + 1, auth: ['a'] });
      assert.ok(Object.keys(stepCost(s)).length);
    }
    assert.ok(all.some((p) => p.t === 'heart') && all.some((p) => p.t === 'doorway'), name);
  }
});

test('Боты сами добывают и строят, не уходя в долг и не трогая рюкзак игрока', () => {
  const g = game(SERVERS[0].cast), bag = JSON.stringify(g.world.inv.slots), bots = g.start();
  assert.equal(bots.list.length, SERVERS[0].cast.length);
  for (let k = 0; k < 15; k++) {
    g.live(bots, 60);
    for (const b of bots.list) assert.ok(b.inv.log >= 0 && b.inv.stone >= 0, `${b.name}: ${JSON.stringify(b.inv)}`);
  }
  for (const H of bots.bases) assert.ok(g.world.auth.base.pieces.some((p) => p.by === H.id), H.name + ' ничего не построил');
  assert.equal(JSON.stringify(g.world.inv.slots), bag);
  // сохранение: дома и соседи на месте, а пока игра была закрыта, дома подросли
  bots.save();
  const again = game(SERVERS[0].cast, g.data);
  again.clock.t = g.clock.t + 30 * 60000;
  const back = again.start(), done = (list, b) => b.steps.filter((s) => stepDone(list, s)).length;
  let before = 0, after = 0;
  back.list.forEach((b, i) => {
    assert.deepEqual(b.spot, bots.list[i].spot);
    const was = done(g.world.auth.base.pieces, bots.list[i]), now = done(again.world.auth.base.pieces, b);
    assert.ok(now >= was); before += was; after += now;
  });
  assert.ok(after > before, `${before} → ${after}`);
});

test('Рядом с игроком бот ходит настоящей физикой и не разбивается', () => {
  const g = game(SERVERS[0].cast.slice(0, 2)), bots = g.start(), b = bots.list[0];
  for (let t = 0; t < 240 * 30; t++) {
    g.clock.t += 1000 / 30;
    g.player.pos.set(b.av.pos.x + 16, b.av.pos.y, b.av.pos.z);
    bots.update(1 / 30);
  }
  assert.ok(b.near && b.mile > 60, 'прошёл ' + b.mile);
  assert.equal(b.deaths, 0);
  assert.ok(b.inv.log > 0 || g.world.auth.base.pieces.some((p) => p.by === b.home.id));
});

test('Игрок занял поляну бота — бот селится в другом месте', () => {
  const g = game(SERVERS[0].cast.slice(0, 1)), bots = g.start(), b = bots.list[0], { x, z } = b.spot;
  g.world.auth.base.pieces.push({ id: 'h', t: 'heart', g: 0, x, y: uwGround(x, z), z, r: 0, by: g.world.me, auth: [g.world.me] });
  g.live(bots, 400);
  assert.ok(Math.hypot(b.spot.x - x, b.spot.z - z) >= B.HEART_R * 2);
  assert.ok(g.world.auth.base.pieces.some((p) => p.by === b.home.id));
});

test('У каждого сервера своё сохранение, настройки общие, вайп не трогает обычный мир', () => {
  const m = new Map(), raw = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), key: (i) => [...m.keys()][i], get length() { return m.size; } };
  raw.setItem('bezdna.world', 'мой'); raw.setItem('bezdna.color', '5');
  assert.equal(currentServer(raw, null), null);
  assert.equal(worldStorage(raw, null, undefined), raw);
  const s = SERVERS[1], own = worldStorage(raw, null, s.id), day = 86400000;
  assert.equal(untilWipe(raw, null, s, 1000), null);
  assert.equal(openServer(raw, null, s, 1000), false);
  assert.equal(own.getItem('bezdna.world'), null);
  assert.equal(own.getItem('bezdna.color'), '5');
  own.setItem('bezdna.world', 'сервер'); own.setItem('bezdna.color', '6');
  assert.equal(raw.getItem('bezdna.color'), '6');
  assert.equal(openServer(raw, null, s, 6 * day), false);
  assert.equal(own.getItem('bezdna.world'), 'сервер');
  assert.equal(openServer(raw, null, s, 8 * day), true);
  assert.equal(own.getItem('bezdna.world'), null);
  assert.equal(raw.getItem('bezdna.world'), 'мой');
  assert.equal(untilWipe(raw, null, s, 8 * day), 7 * day);
});

test('Дороги по уровням цельные, встык и без смертельных прыжков', async () => {
  const { ROUTES } = await import('../game/src/bots/routes.js');
  for (const [k, line] of Object.entries(ROUTES)) for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]];
    assert.ok(Math.max(Math.abs(a[0] - b[0]), Math.abs(a[2] - b[2])) === 1 && a[1] - b[1] < 8.1, k + ' ' + i);
  }
  for (const way of [['bal', 'J', 'well', 'mouth', 'station'], ['top', 'lake', 'mouth', 'well', 'J', 'bal']])
    for (let i = 2; i < way.length; i++) {
      const end = ROUTES[way[i - 2] + '>' + way[i - 1]].at(-1), start = ROUTES[way[i - 1] + '>' + way[i]][0];
      assert.ok(Math.hypot(...end.map((v, n) => v - start[n])) < 4, way[i - 1]);
    }
});

test('Дом по гайдам: сперва укрытие, соты последними, к Сердцу не меньше трёх дверей, забытая стена остаётся слабой', () => {
  const at = { x: 0, z: 0, r: 0 }, full = houseSteps('fort', at, 1, { tier: 2, lock: true }), E = entry('fort', at, 1, false);
  for (let i = 1; i < full.length; i++) assert.ok(full[i].stage >= full[i - 1].stage);
  assert.equal(full.at(-1).stage, 4);   // после сот — перила
  assert.equal(E.way.length, 3);
  for (const w of E.way) assert.ok(full.some((s) => s.what === 'door' && s.on.x === w.door.x && s.on.z === w.door.z));
  // Сердце не в той комнате, где сундуки: между ними своя дверь
  const boxRoom = E.way.at(-1).to;
  assert.ok(Math.hypot(E.heart.x - boxRoom[0], E.heart.z - boxRoom[2]) > 2.5);
  assert.equal(full.filter((s) => s.what === 'door').length, full.filter((s) => s.what === 'lock').length);
  assert.equal(full.length - houseSteps('fort', at, 1, { tier: 2, lock: true, flaw: 2 }).length, 2);   // по одной стене в доме и в сотах
});

test('Новые детали в домах ботов: треугольные соты, люк, крыша на полстены, перила, ступени и железо у Сердца', () => {
  const at = { x: 0, z: 0, r: 0.4 }, build = (name, more) => houseSteps(name, at, 1, { tier: 3, ...more }), has = (name, t) => build(name).filter((s) => s.p?.t === t).length;
  assert.ok(has('star', 'tfnd') >= 5 && has('star', 'tfnd') === has('star', 'tfloor'));
  assert.ok(has('villa', 'hatch') === 1 && !has('villa', 'stairs') && has('villa', 'low') >= 4);
  assert.ok(has('cottage', 'half') === 8 && has('cottage', 'steps') === 1);
  const iron = build('quad').filter((s) => s.g === B.METAL);
  assert.ok(iron.length >= 5 && iron.every((s) => B.isWall(s.on.t)));
  assert.equal(houseSteps('quad', at, 1, { tier: 2 }).filter((s) => s.g === B.METAL).length, 0);
});

for (const metal of [0, 20]) test(`Бот сам добывает железо и обшивает им стены у Сердца, в начале железа ${metal}`, () => {
  const g = game([{ id: 'bot:zed', name: 'Зед', color: 1, trait: 'builder' }]), bots = g.start(), b = bots.list[0], H = b.home;
  // дом уже готов, кроме железа
  for (const s of H.steps) if (s.stage < 5) { const p = s.p; if (p) assert.ok(bots.act(b, { type: 'bPlace', p }), p.t); else assert.ok(bots.apply(b, s), JSON.stringify(s)); }
  b.inv = { log: 400, stone: 400, metal };
  let done = 0, dug = 0;
  for (let k = 0; k < 90 && !(done && dug); k++) { g.live(bots, 60); dug = Math.max(dug, bots.total(b, 'iron_ore')); done = g.world.auth.base.pieces.filter((p) => p.g === B.METAL).length; assert.ok(!(b.inv.metal < 0)); }
  assert.ok(done, `железа ${bots.total(b, 'metal')}, руды ${bots.total(b, 'iron_ore')}, ${b.doing}, ${b.aim}`);
  assert.ok(dug, 'за рудой не ходил: железо только из бочек');
});

test('Команда живёт в одном доме, чужие дома далеко, на дом тратят, только когда есть запас', () => {
  const g = game(SERVERS[1].cast), bots = g.start(), team = bots.list.filter((b) => b.team === 'Корни');
  assert.equal(bots.list.length, 8); assert.equal(bots.bases.length, 5);
  assert.ok(team.length === 3 && team.every((b) => b.home === team[0].home));
  for (const p of bots.bases) for (const q of bots.bases) if (p !== q) assert.ok(Math.hypot(p.spot.x - q.spot.x, p.spot.z - q.spot.z) > 70);
  const apply = bots.apply.bind(bots);
  let late = 0;
  // запас команды: сундуки и рюкзаки всех своих (пока один строит, другой мог взять камень из сундука)
  const stock = (b, id) => b.home.mates.reduce((n, m) => n + (m === b ? 0 : m.inv[id] || 0), bots.total(b, id));
  bots.apply = (b, s) => {
    const c = stepCost(s);
    if (s.stage > 0) { late++; for (const id in c) if (id !== 'metal') assert.ok(stock(b, id) - c[id] >= 20 * b.home.mates.length, `${b.name}: этап ${s.stage}, ${id} ${stock(b, id)}`); }
    return apply(b, s);
  };
  // поиск пути делят по времени процессора: на занятой машине боты строят позже, поэтому ждём до 80 минут игры
  for (let k = 0; k < 80 && (k < 45 || late <= 5); k++) g.live(bots, 60);
  assert.ok(late > 5, 'дальше укрытия никто не построил');
  const pieces = g.world.auth.base.pieces, ids = new Set(bots.bases.map((H) => H.id));
  assert.ok(pieces.length && pieces.every((p) => ids.has(p.by)));
  assert.ok(team.filter((b) => b.stored > 0).length > 1, 'в общий сундук складывает только один');
});

test('Соседи со старой версии переезжают: старый дом убран, запас цел, новый сразу начат', () => {
  const g = game([]), A = g.world.auth, c = { ...SERVERS[1].cast[3] }, x = UW.CX + 40, z = UW.CZ + 100, y = uwGround(x, z);
  for (let k = 0; k < 20; k++) A.base.pieces.push({ id: 'o' + k, t: 'wall', g: 1, x, y, z, r: 0, by: c.id });
  const slots = Array(12).fill(null); slots[0] = { id: 'log', n: 70 };
  A.camp.objects.push({ id: 1, kind: 'stash', x, y, z, yaw: 0, by: c.id, slots }); A.camp.next = 2;
  A.save();
  g.data.set('bezdna.bots', JSON.stringify(JSON.stringify({ at: g.clock.t, list: { [c.id]: { spot: { x, z, r: 0 }, house: 'hut', inv: { log: 5, stone: 3, glub: 9 }, hp: 100 } } })));
  const next = game([c], g.data), bots = next.start(), b = bots.list[0];
  assert.ok(!next.world.auth.base.pieces.some((p) => String(p.id).startsWith('o')));
  assert.ok(next.world.auth.base.pieces.some((p) => p.by === c.id && p.t === 'heart'));
  assert.equal(bots.total(b, 'glub'), 9); assert.equal(b.inv.stash, undefined);
  assert.ok(Object.values(b.inv).every((n) => n >= 0));
});

test('Дом бота стоял там, где теперь озеро: бот переезжает на сушу, вещи с ним', () => {
  const g = game([]), A = g.world.auth, c = { ...SERVERS[1].cast[3] }, x = UW.CX - 88, z = UW.CZ + 80, y = uwGround(x, z);
  for (let k = 0; k < 20; k++) A.base.pieces.push({ id: 'o' + k, t: 'wall', g: 1, x, y, z, r: 0, by: c.id });
  A.save();
  g.data.set('bezdna.bots', JSON.stringify(JSON.stringify({ v: 2, at: g.clock.t, bases: { [c.id]: { spot: { x, z, r: 0 }, house: 'hut' } }, list: { [c.id]: { inv: { glub: 9 }, hp: 100 } } })));
  const next = game([c], g.data), bots = next.start(), b = bots.list[0];
  assert.ok(!nearLake(b.home.spot.x, b.home.spot.z, 9));
  assert.ok(!next.world.auth.base.pieces.some((p) => String(p.id).startsWith('o')));
  assert.equal(bots.total(b, 'glub'), 9);
});

test('Бот ломает бочку: добыча его, в задание игрока не засчитана', async () => {
  const { openedSites } = await import('../game/src/workshop.js');
  const g = game([]), seen = [];
  g.world.on((ev) => seen.push(ev));
  g.world.fromBot('bot:x', { type: 'salvage', action: 'break', site: 0 });
  g.world.fromBot('bot:x', { type: 'salvage', action: 'take', site: 0 });
  assert.ok(seen.at(-1).by === 'bot:x' && seen.at(-1).got.glub > 0);
  assert.ok(g.world.inv.slots.every((s) => !s || s.id !== 'glub'));
  assert.equal(openedSites(g.world.auth.salvage), 0);
  g.world.send({ type: 'salvage', action: 'break', site: 1 });
  assert.equal(openedSites(g.world.auth.salvage), 1);
});

test('Бот складывает в сундук и берёт обратно, вещи не теряются и не удваиваются', () => {
  const g = game(SERVERS[0].cast.slice(2, 3)), bots = g.start(), b = bots.list[0];
  for (let k = 0; k < 90 && !bots.boxes(b).length; k++) g.live(bots, 60);
  assert.ok(bots.boxes(b).length, 'сундука нет');
  // физику героя здесь никто не крутит, поэтому бот идёт как вдали от игрока
  const run = (it) => { for (let i = 0; i < 30 * 200; i++) { bots.budget = 5; b.near = false; if (it.next().done) return; } assert.fail('не дошёл'); };
  b.inv = { log: 30, stone: 9, glub: 7 };
  const was = ['log', 'stone', 'glub'].map((id) => bots.total(b, id));
  run(bots.stash(b, { log: 5 }));
  assert.deepEqual([b.inv.log, b.inv.stone, b.inv.glub], [5, 0, 0]);
  run(bots.fetch(b, { log: 25 }));
  assert.equal(b.inv.log, 25);
  assert.deepEqual(['log', 'stone', 'glub'].map((id) => bots.total(b, id)), was);
  // погиб: всё в рюкзаке на месте; дошёл — забрал
  const log = b.inv.log;
  b.hp = 0;
  run(bots.fallen(b));
  assert.equal(b.inv.log, log);
  assert.ok(!bots.pack(b));
});

test('Журнал ботов: одинаковые случаи складываются, переживает перезапуск, больное место бот обходит', async () => {
  const { Diary } = await import('../game/src/bots/diary.js');
  const data = new Map(), store = { get: (k, d) => data.get(k) ?? d, set: (k, v) => data.set(k, v) }, bot = (name) => ({ name, doing: 'идёт за деревом', av: { pos: { x: 10, y: 1, z: 5 } } });
  const d = new Diary(store, () => 5);
  d.note('stuck', bot('Мох')); d.note('stuck', bot('Рысь')); d.note('fall', bot('Мох'), { x: 90, y: 1, z: 5 }, '−12 здоровья');
  d.tick(90, ''); d.tick(30, 'ищет дорогу'); d.save();
  const again = new Diary(store, () => 5), text = again.text('проверка');
  assert.equal(again.list.size, 2);
  assert.match(text, /застрял ×2 \(10, 1, 5\) идёт за деревом: Мох, Рысь/);
  assert.match(text, /2 мин, из них стояли 25% \(ищет дорогу 25%\)/);
  for (let i = 0; i < 400; i++) again.note('still', bot('Мох'), { x: i * 9, y: 0, z: 0 });
  assert.ok(again.list.size <= 200 && [...again.list.values()].some((e) => e.n === 2), 'частые случаи не вытесняются');
  const g = game(SERVERS[0].cast.slice(2, 3)), bots = g.start(), N = bots.nav, { x, z } = bots.list[0].spot;
  const find = () => { for (const it = N.path(x + 12, z, x + 12, z + 25, 1, null, 60000, bots.sore);;) { const r = it.next(); if (r.done) return r.value; } };
  const mid = find()[12];
  const [mx, , mz] = N.point(mid);
  bots.shun(mx, mz, 3);
  assert.ok(!find().includes(mid));
});

test('Драка: удары доходят, побеждённый роняет рюкзак, чужие вплотную дерутся, свои нет, трусливый убегает', async () => {
  const { Duel, weapon } = await import('../game/src/bots/fight.js');
  const g = game(SERVERS[1].cast), bots = g.start(), pl = g.player, by = (n) => bots.list.find((b) => b.name === n);
  const stop = (b, x, y, z) => { bots.quit(b, (function* () {})()); bots.place(b, x, y, z); b.gone = b.hidden = false; b.hp = 100; b.truce = 0; };
  for (const b of bots.list) b.truce = 1e15;
  const a = by('Уголёк'), [x, y, z] = bots.porch(a), duel = new Duel({ player: pl, bots });
  // игрок бьёт топором
  for (const b of bots.list) if (b !== a) b.gone = true;   // соседи не подходят под руку
  stop(a, x, y, z); a.truce = 1e15; a.inv.log = 21;
  pl.pos.set(x + 1.6, y, z); pl.held = 'axe';
  const hit = () => { for (let t = 0; t < 30 * 20 && a.hp > 0; t++) { const q = a.av.pos; pl.pos.set(q.x + 1.5, q.y, q.z); g.clock.t += 1000 / 30; duel.update(1 / 30, true, Math.PI / 2); bots.update(1 / 30); } };
  duel.update(1 / 30, true, Math.PI / 2);
  assert.equal(duel.close, a);
  duel.find(-Math.PI / 2); assert.equal(duel.target, null, 'спиной не бьют');
  hit();
  assert.equal(a.hp, 0); assert.equal(weapon('axe').dmg > weapon('hammer').dmg, true);
  g.live(bots, 1.5);
  assert.equal(bots.pack(a).slots.find((s) => s?.id === 'log').n, 21);
  pl.pos.set(x + 300, y, z);
  // чужие дерутся, свои нет, трусливый не лезет
  const war = (p, q) => { const [i, j] = [by(p), by(q)]; for (const b of bots.list) { stop(b, ...bots.porch(b)); b.truce = 1e15; } const s = bots.porch(i); stop(i, ...s); stop(j, s[0] + 3, uwGround(s[0] + 3, s[2]), s[2]); g.live(bots, 3); return [i.war && !i.war.run, j.war && !j.war.run].map(Boolean); };
  assert.deepEqual(war('Кремень', 'Рысь'), [true, true]);
  assert.deepEqual(war('Кремень', 'Мох'), [false, false]);
  assert.deepEqual(war('Гром', 'Мох'), [false, false], 'союзники из одного клана');
  const cow = by('Шишка'); stop(cow, ...bots.porch(cow));
  bots.wound(cow, 10, bots.hero);
  assert.equal(cow.war.run, true); assert.equal(cow.hp, 90);
});

test('Дорога к сундуку: в каменный дом — через двери, забытая деревянная стена не спасает, снаружи не подойти — рейда нет', async () => {
  const { breach, barrier } = await import('../game/src/bots/raid.js');
  for (const name in PLANS) {
    const at = { x: 0, z: 0, r: 0.4 }, all = [], E = entry(name, at, 1, false);
    for (const s of houseSteps(name, at, 1, { tier: 2, lock: true })) {
      if (s.p) { all.push({ ...s.p, g: 1, id: all.length + 1, by: 'a' }); continue; }
      const q = findPiece(all, s.on);
      if (s.what === 'door' || s.what === 'gate') q.door = {}; else if (s.what === 'lock') q.door.lock = { auth: ['a'] }; else if (s.g) q.g = s.g;
    }
    const box = { x: E.box[0][0], y: E.box[0][1], z: E.box[0][2] }, P = breach(all, box, 'b', () => 0.4);
    assert.ok(P && P.steps.length === E.way.length && P.hits < 100 * E.way.length + 10, `${name}: ${P?.hits}`);
    assert.ok(breach(all, box, 'a', () => 0.4).hits < 10, 'хозяину открыто');
    assert.equal(breach(all, box, 'b', () => null), null);
  }
  assert.equal(barrier({ t: 'wall', g: 2 }, 'b'), Infinity);
});

test('Рейд: свои идут вместе, вещи не теряются, хозяева чинят дом; игрока сперва не трогают, на тихом сервере не грабят', () => {
  const g = game(SERVERS[1].cast), bots = g.start(), by = (n) => bots.list.find((b) => b.name === n), now = () => g.world.now();
  bots.pace = 50; g.player.pos.set(UW.CX, 900, UW.CZ);
  for (const H of bots.bases) bots.grow(H, 900);
  for (const b of bots.list) { b.truce = 1e15; b.raidAt = 1e15; }
  const a = by('Уголёк'), v = by('Рысь'), siege = bots.siege, sum = () => bots.wealth({ slots: bots.boxes(v).flatMap((o) => o.slots) });
  // дом игрока: первые минуты в список целей не попадает
  assert.ok(!bots.victims(a).some((q) => q.me));
  assert.ok(!bots.victims(a).some((q) => q.H && bots.friends(a, q.H.mates[0])), 'своих не грабят');
  g.clock.t += 11 * 60000;
  assert.ok(bots.victims(a).some((q) => q.me));
  a.raidAt = 0; bots.raids = false; assert.equal(bots.mayScout(a), false);
  a.raidAt = 1e15; bots.raids = true;
  // рейд, пока хозяин не мешает
  bots.siege = () => {}; v.home.pause = 1e15;
  bots.quit(v, (function* () { for (;;) yield; })());   // хозяин стоит: идя домой, он сам открыл бы двери грабителям
  const doors = () => bots.near(v).filter((p) => p.by === v.home.id && p.t === 'doorway' && p.door).length, whole = doors();
  const before = sum(), P = bots.prize(a, v.home.id);
  assert.ok(P.loot > 20);
  bots.place(a, ...P.out); bots.quit(a, (function* () {})());
  const pal = by('Барсук'); bots.place(pal, ...bots.porch(v)); bots.quit(pal, (function* () {})()); pal.hp = 100; pal.indoor = pal.gone = pal.hidden = false;
  const R = bots.muster(a, { id: v.home.id, name: v.home.name });
  assert.ok(bots.party(R).length > 1);
  for (let k = 0; k < 420 && bots.banded(); k++) g.live(bots, 1);
  assert.ok(R.taken > 0, 'ничего не унесли');
  assert.equal(before - sum(), R.taken);
  assert.ok(!bots.banded());
  const broken = doors();
  assert.ok(broken < whole, 'грабители не выбили ни одной двери');
  // хозяин ставит двери обратно и чинит побитое
  bots.quit(v, (function* () {})());
  bots.siege = siege; v.home.pause = 0; v.inv.log += 60; v.inv.stone += 60;
  const w = bots.near(v).find((p) => p.by === v.home.id && p.t === 'wall'); w.hp = { body: 9 }; w.hitAt = now() - 1e6;
  g.live(bots, 300);
  assert.ok(doors() > broken); assert.equal(bots.pieces().find((p) => p.id === w.id).hp, undefined);
  // дом ломает игрок: хозяин бежит защищать
  bots.quit(v, (function* () {})()); bots.place(v, ...bots.porch(v)); v.gone = v.hidden = false; v.hp = 100;
  v.home.siegeAt = 0; g.player.pos.set(...bots.porch(v)); g.player.pos.x += 3;
  const door = bots.near(v).find((p) => p.by === v.home.id && p.door);
  g.world.send({ type: 'bHit', id: door.id, tool: 'axe' });
  assert.equal(v.war?.foe, bots.hero); assert.ok(v.grudge > now());
});

test('Копьё бот делает сам из дерева и камня, в сундук не прячет, с убитого оно выпадает', () => {
  const g = game(SERVERS[1].cast), bots = g.start(), b = bots.list.find((c) => c.T.spear);
  bots.pace = 50; g.player.pos.set(UW.CX, 900, UW.CZ);
  assert.ok(bots.list.every((c) => !c.inv.spear && c.arms === 'axe'), 'копьё ни у кого не с начала');
  bots.grow(b.home, 500);
  bots.quit(b, bots.forge(b)); Object.assign(b.inv, { log: 0, stone: 0 }); g.live(bots, 0.1);
  assert.equal(b.arms, 'axe', 'не из чего');
  Object.assign(b.inv, { log: 5, stone: 5 }); bots.quit(b, bots.forge(b)); g.live(bots, 4);
  assert.equal(b.arms, 'spear'); assert.deepEqual([b.inv.log, b.inv.stone], [2, 3]);
  bots.grow(b.home, 1);
  assert.equal(b.inv.spear, 1);
  bots.place(b, ...bots.porch(b)); b.gone = b.hidden = false; b.hp = 5;
  bots.wound(b, 50, bots.hero); g.live(bots, 1.5);
  assert.ok(bots.pack(b).slots.some((s) => s?.id === 'spear')); assert.equal(b.arms, 'axe');
});

test('Ник виден, только когда героя не заслоняет стена', async () => {
  const { inSight } = await import('../game/src/solids.js');
  const y = uwGround(UW.CX + 100, UW.CZ) + 1.3, a = { x: UW.CX + 100, y, z: UW.CZ }, b = { x: UW.CX + 100, y, z: UW.CZ + 6 };
  assert.ok(inSight(a, b)); assert.ok(!inSight(a, { ...b, y: y - 6 }), 'сквозь землю не видно');
});

test('Взрывчатка: бот делает заряд из накопленного, взрывает, свои целы, посторонний отбегает', () => {
  const g = game(SERVERS[1].cast), bots = g.start(), by = (n) => bots.list.find((b) => b.name === n), a = by('Уголёк'), pal = by('Барсук'), v = by('Рысь');
  const live = (sec, fn = () => {}) => { for (let t = 0; t < sec * 30; t++) { g.live(bots, 1 / 31); g.world.tickBombs(); fn(); } };
  bots.pace = 50; g.player.pos.set(UW.CX, 900, UW.CZ);
  for (const H of bots.bases) bots.grow(H, 1200);
  for (const b of bots.list) { b.truce = b.raidAt = 1e15; }
  bots.quit(a, bots.brew(a)); live(0.2); assert.ok(!a.inv.charge, 'не из чего');
  Object.assign(a.inv, { pdust: 20, glub: 20, metal: 10 });
  bots.quit(a, bots.brew(a)); live(5); assert.ok(!a.inv.charge, 'ещё не изучил');
  // взрывчатка на ветке после арбалета: дом изучает по порядку
  a.home.known = []; a.inv.glub += 70; bots.quit(a, (function* () { yield* bots.brew(a); yield* bots.brew(a); yield* bots.wait(1e9); })()); live(10);
  assert.deepEqual(a.home.known, ['crossbow', 'charge']); assert.equal(a.inv.glub, 20);
  for (let k = 0; k < 2; k++) { bots.quit(a, bots.brew(a)); live(5); }
  assert.equal(a.inv.charge, 2); assert.ok(!a.inv.pdust);
  // три заряда на двоих: дорога короче, чем одним топором
  pal.inv.charge = 1;
  const slow = bots.prize(a, v.home.id, 0), P = bots.prize(a, v.home.id, 3);
  assert.ok(P.hits < slow.hits && P.steps.some((s) => s.boom));
  bots.siege = () => {}; v.home.pause = 1e15;
  for (const b of [a, pal]) { bots.quit(b, (function* () {})()); bots.place(b, ...P.out); b.hp = 100; b.gone = b.hidden = b.indoor = false; }
  const R = bots.muster(a, { id: v.home.id, name: v.home.name });
  let near = 1e9;   // ближе всего к заряду в момент взрыва
  g.world.on((e) => { if (e.type === 'bombBoom') for (const b of [a, pal]) near = Math.min(near, Math.hypot(b.av.pos.x - e.x, b.av.pos.z - e.z)); });
  for (let k = 0; k < 200 && bots.banded(); k++) live(1);
  assert.ok(R.taken > 0); assert.ok(near > 5.5, 'стоял в ' + near); assert.ok(a.inv.charge + pal.inv.charge < 3);
  // чужой заряд у ног
  const w = by('Мох'); bots.quit(w, bots.wait(60)); bots.place(w, ...bots.porch(w)); w.gone = w.hidden = w.indoor = false;
  const [x, y, z] = bots.porch(w);
  // меряем в миг взрыва: потом бот волен вернуться к своим делам
  let far = null; g.world.on((e) => { if (e.type === 'bombBoom') far = Math.hypot(w.av.pos.x - e.x, w.av.pos.z - e.z); });
  g.world.fromBot(a.id, { type: 'bomb', x: x + 1, y, z }); live(7);
  assert.ok(far > 5.5, 'в миг взрыва стоял в ' + far);
});

test('Спальники: места в каждом доме не мешают Сердцу, сундукам и друг другу', async () => {
  const { bedSpots } = await import('../game/src/bots/bed.js');
  const team = { hall: 3, manor: 3, keep: 3, fort: 3, post: 2 };
  // углы и середины краёв лежащего спальника
  const box = ([x, , z, yaw]) => { const out = []; for (const a of [-0.4, 0, 0.4]) for (const b of [-0.85, -0.4, 0, 0.4, 0.85]) { const [u, v] = B.rot(a, b, yaw); out.push([x + u, z + v]); } return out; };
  const within = (q, [x, z], hx = 0.42, hz = 0.9) => { const [u, v] = B.rot(x - q[0], z - q[2], -q[3]); return Math.abs(u) < hx && Math.abs(v) < hz; };
  for (const name in PLANS) for (const mirror of [false, true]) {
    const at = { x: 3, z: 7, r: 0.5 }, spots = bedSpots(name, at, 1, mirror).slice(0, team[name] || 1), E = entry(name, at, 1, mirror);
    assert.equal(spots.length, team[name] || 1, name);
    const floors = houseSteps(name, at, 1, { mirror }).filter((s) => s.p?.t === 'fnd' && s.stage === 0).map((s) => s.p);
    spots.forEach((s, i) => {
      for (const q of box(s)) assert.ok(floors.some((f) => within([f.x, 0, f.z, f.r], q, 1.5, 1.5)), name + ': торчит из дома');
      assert.ok(!box(s).some((q) => within([E.heart.x, 0, E.heart.z, E.heart.r], q, 0.43, 0.43)), name + ': на Сердце');
      for (const b of E.box) assert.ok(!within(s, [b[0], b[2]], 0.7, 1.2), name + ': у сундука');
      for (const o of spots.slice(0, i)) assert.ok(!box(s).some((q) => within(o, q)), name + ': друг на друге');
    });
  }
});

test('Бот стелет спальник дома и возрождается на нём, а если сломать — где-то у луча', () => {
  const g = game(SERVERS[1].cast), bots = g.start(), b = bots.list.find((c) => c.name === 'Рысь'), live = (s) => g.live(bots, s);
  bots.pace = 50; g.player.pos.set(UW.CX, 900, UW.CZ);
  for (const c of bots.list) c.truce = c.raidAt = 1e15;
  // дома ещё нет
  bots.place(b, ...bots.porch(b)); b.hp = 1; bots.wound(b, 50, bots.hero); live(26);
  assert.equal(b.woke, 'у луча'); assert.ok(b.hp > 0);
  bots.grow(b.home, 400);
  for (const o of [...g.world.auth.camp.objects]) if (o.kind === 'bedroll') g.world.auth.camp.objects.splice(g.world.auth.camp.objects.indexOf(o), 1);
  // стелет сам, из своего
  b.inv = { log: 60, stone: 60, cotton: 60 }; b.gone = b.hidden = b.indoor = false; bots.place(b, ...bots.porch(b));
  assert.ok(bots.wantsBed(b));
  bots.quit(b, bots.nest(b));
  for (let k = 0; k < 160 && (k < 40 || b.indoor); k++) live(1);   // постелил и, бывает, ещё посидел дома
  const bed = bots.bed(b);
  assert.ok(bed && bed.who === 'Рысь'); assert.ok(b.inv.log < 60 || b.inv.cotton < 60);
  assert.ok(!b.indoor, 'вышел на улицу');
  // погиб — очнулся на спальнике и вышел через двери
  const die = () => { b.hp = 1; bots.wound(b, 50, bots.hero); live(24.6); };
  bots.place(b, ...bots.wild(b)); die();
  assert.equal(b.woke, 'дома');
  assert.ok(bed.until > g.world.now());
  let out = false;   // вышел через двери; потом может вернуться к сундуку за материалами
  for (let k = 0; k < 25 && !out; k++) { live(1); out = !b.indoor && Math.hypot(b.av.pos.x - bed.x, b.av.pos.z - bed.z) > 2.5; }
  assert.ok(out);
  // свой не ломают, чужой — за несколько ударов
  g.clock.t += 120000;
  const hit = () => g.world.send({ type: 'camp', op: 'hit', id: bed.id, tool: 'axe' });
  for (let k = 0; k < 3; k++) hit();
  assert.equal(bots.bed(b), bed); hit();
  assert.equal(bots.bed(b), undefined);
  assert.ok(!bots.wantsBed(b), 'новый стелет не сразу');
  b.gone = b.hidden = false; die();
  assert.equal(b.woke, 'у луча');
  assert.ok(uwInside(b.av.pos.x, b.av.pos.z, b.av.pos.y + 1));
});

test('Арбалет: самый смелый сам добывает руду, плавит в печи дома и делает его с болтами', () => {
  const g = game(SERVERS[1].cast), bots = g.start(), b = bots.list.find((c) => c.name === 'Рысь');
  bots.pace = 50; g.player.pos.set(UW.CX, 900, UW.CZ);
  assert.deepEqual(bots.list.filter((c) => c.archer).map((c) => c.T.brave), [1, 0.7], 'только двое смелых');
  bots.grow(b.home, 50);
  assert.ok(!b.inv.crossbow, 'сразу его нет');
  for (const c of bots.list) { c.truce = c.raidAt = 1e15; if (c !== b) bots.quit(c, bots.wait(1e9)); }
  Object.assign(b.inv, { cotton: 20, log: 60, stone: 40, glub: STUDIES.crossbow.cost.glub });
  const seen = new Set(), mind = function* () { while (!(b.inv.bolt > 0)) { b.hp = 100; yield* bots.arm(b); yield* bots.wait(0.1); seen.add(b.doing); } yield* bots.wait(1e9); };
  bots.quit(b, mind());
  for (let t = 0; t < 40 && !b.inv.bolt; t++) g.live(bots, 60);
  assert.equal(b.inv.crossbow, 1); assert.equal(b.inv.bolt, 12); assert.ok(b.home.known.includes('crossbow')); assert.equal(b.inv.glub, 0);
  assert.ok(seen.has('добывает руду'), [...seen].join()); assert.ok(bots.oven(b), 'печь дома');
  for (const id in b.inv) assert.ok(b.inv[id] >= 0, id);
});

test('Бот с арбалетом стреляет издалека, сквозь стену не бьёт, с убитого арбалет выпадает', () => {
  const g = game(SERVERS[1].cast), bots = g.start(), b = bots.list.find((c) => c.name === 'Уголёк'), H = bots.hero, me = g.player.pos;
  bots.pace = 50;
  for (const c of bots.list) { c.truce = c.raidAt = c.pickAt = 1e15; if (c !== b) bots.quit(c, bots.wait(1e9)); }
  const out = bots.wild(b);
  let hurt = 0; H.hurt = (n) => { hurt += n; };
  Object.assign(b.inv, { crossbow: 1, bolt: 30 });
  // стоит в 25 м на виду
  let at = null;
  for (let a = 0; a < 6.28 && !at; a += 0.1) { const x = out[0] + 25 * Math.cos(a), z = out[2] + 25 * Math.sin(a), y = uwGround(x, z); if (y !== null && Math.abs(y - out[1]) < 4 && clear({ x: out[0], y: out[1], z: out[2] }, { x, y, z })) at = [x, y, z]; }
  assert.ok(at); me.set(...at); bots.place(b, ...out);
  bots.quit(b, bots.fight(b, H), { foe: H, run: false }); g.live(bots, 45);
  assert.ok(b.shots >= 6, 'выстрелов ' + b.shots); assert.ok(b.hits > 1 && b.hits <= b.shots, `попал ${b.hits} из ${b.shots}`);
  assert.ok(hurt >= b.hits * 30); assert.equal(b.inv.bolt, 30 - b.shots);
  // крадущегося за 25 м не замечает, идущего видит
  b.av.facing = Math.atan2(me.x - b.av.pos.x, me.z - b.av.pos.z);
  assert.ok(bots.spots(b) < 30 || Math.hypot(me.x - b.av.pos.x, me.z - b.av.pos.z) >= 29);
  Object.assign(g.player, { crouch: true, grounded: true }); assert.equal(bots.spots(b), 1e9); g.player.crouch = false;
  // игрок глубоко под полом: не видно — не стреляет
  bots.place(b, ...out); const n = b.shots; me.y -= 12;
  const s = bots.snipe(b, H); assert.equal(s.next().value, false); assert.equal(b.shots, n);
  b.hp = 1; bots.wound(b, 50, H); g.live(bots, 1.5);
  assert.ok(bots.pack(b).slots.some((q) => q?.id === 'crossbow') && bots.pack(b).slots.some((q) => q?.id === 'bolt')); assert.ok(!b.inv.crossbow);
});

test('Кристальный автомат: самый смелый бот изучает и делает его с патронами, бьёт очередями, пустой меняет на арбалет', () => {
  const g = game(SERVERS[1].cast), bots = g.start(), b = bots.list.find((c) => c.gunner), H = bots.hero, me = g.player.pos;
  assert.equal(bots.list.filter((c) => c.gunner).length, 1); assert.ok(b.archer);
  bots.pace = 50; me.set(UW.CX, 900, UW.CZ);
  for (const c of bots.list) { c.truce = c.raidAt = c.pickAt = 1e15; if (c !== b) bots.quit(c, bots.wait(1e9)); }
  Object.assign(b.inv, { crossbow: 1, bolt: 30, glub: 90, metal: 60, pdust: 20, dust: 10, coal: 4 });
  const home = bots.indoors; bots.indoors = () => ({ ok: true }); bots.rnd = () => 0.9;
  for (let k = 0; k < 12 && !(b.inv.slug >= 24); k++) { bots.quit(b, (function* () { yield* bots.gunsmith(b); yield* bots.wait(1e9); })()); g.live(bots, 8); }
  bots.indoors = home; bots.rnd = Math.random;
  assert.equal(b.inv.zapper, 1); assert.equal(b.inv.slug, 40); assert.equal(b.inv.pdust, 0); assert.ok(b.inv.metal >= 0 && b.inv.glub >= 0);
  const out = bots.wild(b);
  let hurt = 0, most = 0; H.hurt = (n) => { hurt += n; most = Math.max(most, n); };
  let at = null;
  for (let a = 0; a < 6.28 && !at; a += 0.1) { const x = out[0] + 18 * Math.cos(a), z = out[2] + 18 * Math.sin(a), y = uwGround(x, z); if (y !== null && Math.abs(y - out[1]) < 4 && clear({ x: out[0], y: out[1], z: out[2] }, { x, y, z })) at = [x, y, z]; }
  assert.ok(at); me.set(...at); bots.place(b, ...out); b.hits = b.shots = 0;
  bots.quit(b, bots.fight(b, H), { foe: H, run: false }); g.live(bots, 12);
  assert.ok(b.shots >= 8 && b.shots <= 40, 'пуль ' + b.shots); assert.equal(b.inv.slug, 40 - b.shots);
  assert.ok(b.hits >= 2 && b.hits < b.shots, `попал ${b.hits} из ${b.shots}`); assert.ok(most <= 10); assert.ok(hurt / 12 < 14, 'урон в секунду ' + hurt / 12);
  b.inv.slug = 0; assert.ok(!bots.auto(b) && bots.ranged(b));
});

test('Молотов: бот делает его из синей пыли и хлопка, поджигает дом в рейде, сам в огонь не лезет, чужой огонь обходит', () => {
  const g = game(SERVERS[1].cast), bots = g.start(), by = (n) => bots.list.find((b) => b.name === n), a = by('Уголёк'), v = by('Рысь');
  const live = (sec, fn = () => {}) => { for (let t = 0; t < sec * 30; t++) { g.live(bots, 1 / 31); g.world.tickFires(); fn(); } };
  bots.pace = 50; g.player.pos.set(UW.CX, 900, UW.CZ);
  for (const b of bots.list) b.truce = b.raidAt = 1e15;
  a.archer = false;
  Object.assign(a.inv, { dust: 5, cotton: 20 });
  bots.quit(a, bots.cook(a)); live(0.2); assert.ok(!a.inv.molotov, 'пыли мало');
  a.inv.dust = 20;
  bots.quit(a, bots.cook(a)); live(0.2); assert.ok(!a.inv.molotov, 'ещё не изучил');
  a.home.known.push('crossbow', 'firebolt'); a.inv.glub = STUDIES.molotov.cost.glub;
  for (let k = 0; k < 3; k++) { bots.quit(a, bots.cook(a)); live(5); }
  assert.equal(a.inv.molotov, 2); assert.equal(a.inv.glub, 0); assert.equal(a.inv.dust, 0); assert.equal(a.inv.cotton, 0);
  // деревянный дом: рейд начинается с огня
  bots.grow(v.home, 130);
  for (const p of g.world.auth.base.pieces) if (p.by === v.home.id) p.g = B.WOOD;
  const P = bots.prize(a, v.home.id, 0) || (bots.world.auth.camp.objects.filter((o) => o.by === v.home.id && o.kind === 'stash').forEach((o) => { o.slots[0] = { id: 'log', n: 200 }; }), bots.prize(a, v.home.id, 0));
  assert.ok(P?.steps.length, 'есть дорога к сундуку');
  bots.siege = () => {}; v.home.pause = 1e15;
  bots.quit(a, (function* () {})()); bots.place(a, ...P.out); a.hp = 100; a.gone = a.hidden = a.indoor = false;
  const R = { id: v.home.id, name: v.home.name, me: false, until: g.clock.t + 7 * 60000, wait: 0, done: false, taken: 0 };
  a.band = R;
  let lit = 0, burnt = 0, inside = 0;
  g.world.on((e) => { if (e.type === 'fireSet' && e.by === a.id) lit++; if (e.type === 'bHurt' && e.by === a.id && g.world.auth.fires.length) burnt++; });
  for (let k = 0; k < 90 && a.band; k++) live(1, () => { if (g.world.auth.fires.some((f) => f.until > g.clock.t && g.clock.t - f.at > 4500) && bots.blaze(a.av.pos, 0)) inside++; });
  assert.ok(lit >= 1, 'поджёг'); assert.ok(burnt > 5, 'дом горел'); assert.ok(inside < 15, 'стоял в огне шагов: ' + inside);
  // огонь у ног постороннего: отходит
  const w = by('Мох'); bots.quit(w, bots.wait(60)); w.hp = 100; bots.place(w, ...bots.porch(w)); w.gone = w.hidden = w.indoor = false; w.band = null;
  const [x, y, z] = bots.porch(w);
  g.world.fromBot(a.id, { type: 'fire', kind: 'molotov', x: x + 0.6, y, z }); live(7);
  assert.ok(Math.hypot(w.av.pos.x - x - 0.6, w.av.pos.z - z) > 2.6, 'ушёл на ' + Math.hypot(w.av.pos.x - x - 0.6, w.av.pos.z - z));
});

test('Большие деревья: бот лезет по коре в обход веток, не проходит сквозь ствол и слезает целым', async () => {
  const { solidObjectAt } = await import('../game/src/solids.js');
  const g = game(SERVERS[1].cast);
  const bots = new Bots({ world: g.world, store: { get: (k, d) => d, set() {} }, player: g.player, trees, rocks, cast: SERVERS[1].cast, giants: grove.trees, rnd: seeded(5) });
  bots.pace = 1e9; bots.hero.dead = () => true; bots.seen = () => true;
  for (const c of bots.list) bots.quit(c, bots.wait(1e9));
  const b = bots.list[0], p = b.av.pos, falls = [], note = bots.diary.note;
  bots.diary.note = function (kind, ...a) { if (kind === 'fall' || kind === 'tree') falls.push(kind); return note.call(this, kind, ...a); };
  for (const near of [true, false]) for (const i of [2, 5, 14]) {
    const t = grove.trees[i], low = t.arms.filter((q) => q.rest).sort((a, c) => a.y - c.y)[0];
    for (let r = 14; r < 40; r++) {
      const x = t.x + r * Math.cos(low.angle), z = t.z + r * Math.sin(low.angle), h = bots.nav.height(bots.nav.cell(x, z));
      if (h < 1e8) { bots.place(b, x, h, z); break; }
    }
    let done = false, top = 0, inside = 0, s = 0;
    bots.quit(b, (function* () { yield* bots.climb(b, t); done = true; yield* bots.wait(1e9); })());
    for (; s < 30 * 400 && !done; s++) {
      g.clock.t += 1000 / 30; b.hp = 100; b.lookCd = 1e9; bots.budget = 1e9;
      g.player.pos.set(t.x + (near ? 0 : 80), Math.max(t.y, p.y) + (near ? 20 : 0), t.z);
      bots.step(b);
      top = Math.max(top, p.y - t.y);
      if (solidObjectAt(p.x, p.y + 0.8, p.z, 0, true)) inside++;
    }
    const at = `дерево ${i} ${near ? 'вблизи' : 'вдали'}`;
    assert.ok(done, at + ': не вернулся');
    assert.ok(top > 12, `${at}: поднялся на ${top.toFixed(0)} м`);
    assert.ok(inside < 60, `${at}: в древесине ${(inside / 30).toFixed(1)} с`);
    assert.ok(p.y - t.y < 8, at + ': остался наверху');
  }
  assert.deepEqual(falls, []);
});

test('Толчки: сорванный бот разбивается, победа за тем, кто столкнул; обиженный бот сталкивает игрока со стены', async () => {
  const { shoved, Shover } = await import('../game/src/shove.js'), { groundAt, solidAt } = await import('../game/src/solids.js');
  const g = game(SERVERS[1].cast), bots = g.start(), pl = g.player, by = (n) => bots.list.find((b) => b.name === n), said = [];
  bots.say = (t) => said.push(t);
  for (const b of bots.list) { b.truce = 1e15; b.pickAt = 1e15; b.gone = true; }
  // точки на стволе большого дерева, где можно повиснуть
  const t = grove.trees[0], hangAt = (h, k0 = 0) => {
    for (let k = k0; k < k0 + 60; k++) {
      const a = k / 60 * Math.PI * 2, y = t.y + h;
      for (let r = 12; r > 0.5; r -= 0.1) {
        const x = t.x + Math.cos(a) * r, z = t.z + Math.sin(a) * r;
        if (!solidAt(x - Math.cos(a) * 0.4, y + 0.9, z - Math.sin(a) * 0.4, 0, true)) continue;
        return [x, y, z, a];
      }
    }
  };
  const hang = (av, h, k) => {
    for (let n = k; n < k + 60; n++) {
      const [x, y, z, a] = hangAt(h, n);
      if (groundAt(x, z, y) > y || y - groundAt(x, z, y) < h - 3) continue;
      av.pos.set(x, y, z); av.vel.set(0, 0, 0); av.grounded = false; av.airT = 1; av.fallTop = y; av.climbCd = 0; av.down = av.mantle = av.loose = null; av.st = 100; av.swimming = false; av.facing = Math.atan2(-Math.cos(a), -Math.sin(a));
      if (av.grabFace(-Math.cos(a), -Math.sin(a), 0.3)) return n;
    }
    assert.fail('негде повиснуть');
  };
  const quiet = (b) => { b.gone = b.hidden = false; b.hp = 100; b.near = true; bots.quit(b, (function* () { while (b.hp > 0) yield { mx: 0, my: 0, jump: false, grab: false, sprint: false, yaw: 0 }; })()); };
  // игрок висит рядом и толкает
  const a = by('Уголёк');
  quiet(a); const k = hang(a.av, 30, 0);
  pl.pos.copy(a.av.pos); pl.pos.y -= 1; pl.pos.x += 0.3; pl.climbing = true; pl.st = 100; pl.swimming = pl.grounded = false;
  bots.rnd = () => 0.99;                         // удержится, а схватиться на лету не сможет
  const s = new Shover({ player: pl, foes: bots });
  const push = () => { for (let i = 0; i < 30; i++) s.update(1 / 30, i === 0, 0); };
  push();
  assert.ok(a.av.climbing && a.av.st < 90 && pl.st < 90, 'удержался, но оба устали');
  assert.match(said.at(-1), /удержался/);
  bots.rnd = () => 0; s.cd = 0; push();          // теперь сорвётся
  assert.ok(!a.av.climbing && a.av.loose); assert.match(said.at(-1), /сорвался/);
  a.deft = false; a.inv.log = 9;
  pl.climbing = false;
  g.live(bots, 4);
  assert.ok(a.hp <= 0, 'упал с 30 м');
  assert.equal(a.killer, null); assert.ok(/ты/.test(a.doing), a.doing);
  assert.equal(bots.pack(a).slots.find((q) => q?.id === 'log').n, 9);
  // обиженный бот толкает игрока
  a.gone = true;
  const c = by('Кремень'); quiet(c);
  hang(pl, 30, k); bots.hero.hp = () => 100;
  c.av.pos.copy(pl.pos); c.av.pos.y -= 0.6; c.av.climbing = true; c.av.st = 100; c.grudge = g.world.now() + 1e6;
  bots.rnd = () => 0.15;
  assert.ok(bots.reaches(c, bots.hero));
  c.hp = 40; assert.equal(bots.jostle(c), false, 'раненый не лезет в драку'); c.hp = 100;
  c.T = { ...c.T, clumsy: 0 };
  assert.ok(bots.jostle(c));
  for (let i = 0; i < 15; i++) bots.shoving(c);
  assert.ok(!pl.climbing && pl.loose, 'не столкнул'); assert.match(said.at(-1), /столкнул тебя/);
  // сорванный ловкий бот успевает схватиться обратно
  pl.pos.x += 25; pl.pos.y = t.y + 45;
  const caught = [];
  for (const h of [25, 35, 45, 55, 65]) {
    quiet(c); hang(c.av, h, k); c.av.loose = null;
    assert.ok(shoved(c.av, { pos: pl.pos }, () => 0)); c.deft = true;
    const y0 = c.av.pos.y;
    for (let i = 0; i < 90 && !c.av.climbing && !c.av.grounded; i++) g.live(bots, 1 / 30);
    if (c.av.climbing) caught.push(y0 - c.av.pos.y);   // остальные упали на ветку или корень
  }
  assert.ok(caught.length >= 2 && caught.every((d) => d > 5 && d < 17), 'пролетел ' + caught);
});

test('Дома в горах и на деревьях: дом встаёт целиком, к нему есть дорога, после перезахода он на месте', () => {
  for (const [seed, server] of [[3, 0], [4, 1], [5, 2]]) {
    const g = game(SERVERS[server].cast), bots = g.start({ giants: grove.trees, rnd: seeded(seed) });
    assert.equal(bots.list.length, SERVERS[server].cast.length);
    for (const H of bots.bases) {
      const b = H.mates[0], name = `${H.name} ${H.house}`;
      assert.equal(H.lane ? 'tree' : H.yard ? 'hill' : '', H.T.where || '', name);
      b.inv = { log: 1e5, stone: 1e5, metal: 1e5 };
      for (const st of H.steps) assert.ok(stepDone(bots.near(b), st) || bots.apply(b, st), `${name}: ${b.denied}`);
      assert.ok(bots.indoors(b).ok, name);
      if (H.lane) continue;
      const [x, , z] = bots.porch(b), it = bots.nav.path(UW.CX + 70, UW.CZ + 45, x, z, 1.5, null, 400000);
      let r; do r = it.next(); while (!r.done);
      assert.ok(r.value, `${name}: к дому нет дороги`);
    }
    bots.save();
    const again = g.start({ giants: grove.trees });
    assert.deepEqual(again.bases.map((H) => [H.spot, H.house, H.steps.every((q) => stepDone(again.near(H.mates[0]), q))]), bots.bases.map((H) => [H.spot, H.house, true]));
  }
});

test('Старое сохранение: в горы и на дерево соседи переезжают один раз, запас и постройка не пропадают', () => {
  const cast = SERVERS[1].cast, g = game(cast), flat = g.start();   // без больших деревьев и раньше — все на полянах
  const c = cast.find((q) => q.trait === 'climber');
  flat.catchUp(300); flat.save();
  const old = JSON.parse(JSON.parse(g.data.get('bezdna.bots'))), b0 = flat.list.find((q) => q.id === c.id), was = flat.pieces().filter((p) => p.by === c.id).length;
  assert.ok(was > 10 && !b0.home.lane);
  g.data.set('bezdna.bots', JSON.stringify(JSON.stringify({ ...old, v: 2 })));
  const bots = g.start({ giants: grove.trees }), b = bots.list.find((q) => q.id === c.id), mine = bots.pieces().filter((p) => p.by === c.id);
  assert.ok(b.home.lane && mine.length > 10, `${mine.length} из ${was}`);
  assert.ok(mine.every((p) => Math.hypot(p.x - b.spot.x, p.z - b.spot.z) < 14), 'старый дом убран');
  assert.ok(bots.total(b, 'log') + bots.total(b, 'stone') > 0);
  bots.save();
  assert.deepEqual(g.start({ giants: grove.trees }).bases.map((H) => H.spot), bots.bases.map((H) => H.spot));
});

test('Боты носят запас в Сердце, и их дома не рушатся', () => {
  const g = game(SERVERS[0].cast), bots = g.start();
  let lost = 0;
  g.world.on((ev) => { if (ev.type === 'bRemoved' && ev.rot) lost += ev.ids.length; });
  for (let k = 0; k < 150 * 30; k++) { g.live(bots, 2); g.world.send({ type: 'tick' }); }
  const all = g.world.auth.base.pieces, hearts = all.filter((p) => p.t === 'heart');
  assert.ok(hearts.length >= bots.bases.length - 1, 'Сердец: ' + hearts.length);
  const rot = all.filter((p) => p.rot).length, fed = bots.list.reduce((s, b) => s + (b.fed || 0), 0);
  assert.ok(fed >= hearts.length, 'носили раз: ' + fed);
  assert.equal(lost, 0, 'рассыпалось деталей: ' + lost);
  assert.ok(rot < all.length * 0.1, `рушится ${rot} из ${all.length}`);
  for (const b of bots.list) for (const id of U.STOCK) assert.ok((b.inv[id] || 0) >= 0, `${b.name}: ${id} ${b.inv[id]}`);
});

test('Сосед, который переезжает, забирает запас из Сердца', () => {
  const g = game(SERVERS[0].cast), bots = g.start();
  g.live(bots, 900);
  const h = g.world.auth.base.pieces.find((p) => p.t === 'heart'), s = { inv: {} };
  h.stock = { log: 77 };
  bots.moveOut(h.by, s);
  assert.ok(g.world.auth.base.pieces.every((p) => p.by !== h.by));
  assert.ok(s.inv.log >= 77);
});

test('Взорвали крышу бота сверху: дом поднимает тревогу, потом крышу ставят снова', () => {
  const g = game(SERVERS[0].cast), bots = g.start();
  const roofs = () => g.world.auth.base.pieces.filter((p) => (B.isRoof(p.t) || p.t === 'floor') && String(p.by).startsWith('bot:'));
  for (let k = 0; k < 90 && !roofs().length; k++) g.live(bots, 60);
  const top = roofs().sort((a, b) => b.y - a.y)[0], H = bots.bases.find((q) => q.id === top.by), same = () => g.world.auth.base.pieces.some((p) => p.t === top.t && Math.hypot(p.x - top.x, p.y - top.y, p.z - top.z) < 0.1);
  let sieged = 0;
  const siege = bots.siege; bots.siege = function (h, foe) { if (h === H) sieged++; return siege.call(this, h, foe); };
  for (let k = 0; k < 4 && same(); k++) { g.world.send({ type: 'bomb', x: top.x, y: B.topAt(top, top.x, top.z), z: top.z }); g.clock.t += 6100; g.world.tickBombs(); }
  assert.ok(!same(), 'крыша цела');
  assert.ok(sieged > 0, 'тревоги нет');
  for (let k = 0; k < 60 && !same(); k++) g.live(bots, 60);
  assert.ok(same(), 'за час крышу не вернули');
});
