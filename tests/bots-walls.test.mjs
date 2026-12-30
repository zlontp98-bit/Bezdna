// Боты там, где всё твёрдое, как в игре: стены домов, стволы, храм. Случаи из журнала Андрюхи (27 декабря)
import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../game/vendor/three.min.js';

globalThis.location = { search: '', hash: '' };
globalThis.Image = class {};
const { UW, uwSpace, uwInside, uwGround, uwCanBuild, buildUnderworld, nearLake } = await import('../game/src/underworld.js');
const { setUwSpace } = await import('../game/src/terrain.js');
const { groveLayout, registerGrove } = await import('../game/src/grove.js');
const { planValley } = await import('../game/src/valley-trees.js');
const { Player } = await import('../game/src/player.js');
const { World, objId } = await import('../game/src/world.js');
const { Inventory } = await import('../game/src/inventory.js');
const { Bots } = await import('../game/src/bots/bots.js');
const { env } = await import('../game/src/bots/sites.js');
const { SERVERS } = await import('../game/src/servers.js');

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
const { pieceSolids } = await import('../game/src/base.js');
const { removeSolid, wallBetween } = await import('../game/src/solids.js');
const { Temple } = await import('../game/src/temple.js');

const data = new Map(), clock = { t: 1.8e12 }, store = { get: (k, d) => (data.has(k) ? JSON.parse(data.get(k)) : d), set: (k, v) => data.set(k, JSON.stringify(v)) };
const world = new World(store, new Inventory(store)), player = new Player(new T.Scene(), new T.Vector3(), []);
world.now = () => clock.t;
world.auth.buildEnv = env;
new Temple({ scene: new T.Scene(), state: {}, player, valley: true, save() {}, toast() {} });
for (const kind of ['leaf', 'pine']) for (const o of plan[kind]) player.addCollider({ x: o.x, z: o.z, r: (kind === 'leaf' ? 0.42 : 0.36) * o.s, y0: o.y - 0.6, y1: o.y + 4.5 * o.s });
const walls = new Map();
const drop = (id) => { for (const s of walls.get(id) || []) removeSolid(s); walls.delete(id); };
world.on((ev) => {
  if (ev.type === 'bPlaced' || ev.type === 'bChanged') { drop(ev.piece.id); const l = pieceSolids(ev.piece, env.ground); for (const s of l) s.base = true; walls.set(ev.piece.id, l); }
  if (ev.type === 'bRemoved') ev.ids.forEach(drop);
});
// игру закрыли на шесть часов: у всех готовые дома
store.set('bezdna.bots', JSON.stringify({ v: 2, at: clock.t - 6 * 3600e3, list: {}, bases: {} }));
const bots = new Bots({ world, store, player, trees, rocks, iron, giants: grove.trees, cast: SERVERS[2].cast, rnd: seeded(5) });
bots.pace = 1e9; bots.hero.dead = () => true; bots.seen = () => true;
for (const c of bots.list) bots.quit(c, bots.wait(1e9));
const run = (g) => { for (;;) { const r = g.next(); if (r.done) return r.value; } };
// делает job рядом с игроком; возвращает, что записано в журнал
function live(b, job, sec, at = () => b.av.pos) {
  const notes = [], note = bots.diary.note;
  bots.diary.note = function (kind, c, ...a) { if (c === b) notes.push(kind); return note.call(this, kind, c, ...a); };
  let done = false;
  bots.quit(b, (function* () { yield* job; done = true; yield* bots.wait(1e9); })());
  for (let s = 0; s < sec * 30 && !done; s++) {
    clock.t += 1000 / 30; b.hp = 100; b.lookCd = 1e9; bots.budget = 1e9;
    const p = at(); player.pos.set(p.x + 6, p.y + 2, p.z);
    bots.step(b);
  }
  bots.diary.note = note;
  return { done, notes };
}

test('До каждого дерева долины есть дорога, даже до толстых', () => {
  const bad = trees.filter((t) => !run(bots.nav.path(UW.CX + 100, UW.CZ, t.x, t.z, 1.15 + 0.42 * t.s, null, 300000)));
  assert.deepEqual(bad.map((t) => t.id), []);
});

test('Долинная дорога не идёт сквозь дома', () => {   // под свисающим с края скалы полом (hang) пройти можно
  for (const H of bots.bases) if (!H.lane) for (const q of world.auth.base.pieces) if (q.t === 'fnd' && !q.hang && q.by === H.id) assert.ok(bots.nav.height(bots.nav.cell(q.x, q.z)) > 1e8, H.name);
});

test('Дома на бота напали снаружи: выходит через дверь, а не лезет в стену', () => {
  for (const H of bots.bases) {
    const b = H.mates[0], room = bots.indoors(b).way.at(-1).to;
    bots.place(b, ...room);
    assert.ok(bots.within(b), H.house);
    const r = live(b, bots.exit(b), 60);
    assert.ok(r.done && !bots.within(b), `${H.house}: не вышел`);
    assert.deepEqual(r.notes, [], H.house);
  }
});

test('Боты ходят в храм за бочками на первый и второй этаж и возвращаются', () => {
  const b = bots.list[4], inside = bots.barrels.filter((t) => t.i < 8);
  assert.deepEqual(inside.map((t) => t.i), [0, 1, 2, 3, 4, 6]);
  for (const t of inside) {
    bots.place(b, UW.CX + 70, uwGround(UW.CX + 70, UW.CZ + 10), UW.CZ + 10);
    let there = false, back = false;
    const r = live(b, (function* () { there = yield* bots.go(b, t.x, t.z, 1.5, t.y); back = yield* bots.go(b, UW.CX + 70, UW.CZ + 10, 2); })(), 200);
    assert.ok(r.done && there && back, `бочка ${t.i}: дошёл ${there}, вернулся ${back}`);
  }
});

test('Вдали от игрока бот тоже не проходит сквозь стены, а закрытую дверь своего дома открывает', () => {
  const far = (b, job, sec) => {
    let done = false, crossed = 0;
    bots.quit(b, (function* () { yield* job; done = true; yield* bots.wait(1e9); })());
    player.pos.set(UW.CX, UW.Y0 + 300, UW.CZ);
    for (let s = 0; s < sec * 30 && !done; s++) {
      const p = b.av.pos, [x, y, z] = [p.x, p.y, p.z];
      clock.t += 1000 / 30; b.hp = 100; bots.budget = 1e9;
      bots.step(b);
      const w = wallBetween(x, y, z, p.x, p.y, p.z);
      const step = Math.hypot(p.x - x, p.z - z) < 3;   // дальше — это выбрался к порогу, пока никто не видит (pry)
      if (step && w?.base && Math.min(w.hx, w.hz) < 0.2 && w.top > y + 1.3) crossed++;
    }
    return { done, crossed };
  };
  for (const H of bots.bases) {
    const b = H.mates[0], room = bots.indoors(b).way.at(-1).to, [x, z] = [H.spot.x + 14 * Math.sin(H.spot.r), H.spot.z + 14 * Math.cos(H.spot.r)];
    bots.place(b, ...bots.porch(b));
    const r = far(b, bots.trek(b, [bots.porch(b), room], true), 40);
    assert.ok(r.done && !r.crossed, `${H.house}: ${JSON.stringify(r)}`);
    bots.place(b, ...room);
    const q = far(b, bots.walk(b, x, z, 6), 60);
    assert.ok(q.done && !q.crossed && !bots.within(b), `${H.house}: из дома ${JSON.stringify(q)}`);
  }
});

test('Скалолаз залезает к своему дому на ветке, заходит, выходит и слезает на землю', () => {
  const b = bots.list.find((q) => q.trait === 'climber'), H = b.home, t = grove.trees[H.spot.tree], [x, , z] = bots.porch(b);
  assert.ok(H.lane && bots.indoors(b).ok);
  for (const near of [true, false]) {
    const at = () => (near ? b.av.pos : { x: UW.CX, y: UW.Y0 + 300, z: UW.CZ });
    bots.place(b, t.x + 16, uwGround(t.x + 16, t.z), t.z);
    assert.ok(live(b, bots.walk(b, x, z, 2), 200, at).done && bots.aloft(b), 'залез');
    let inside = false;
    assert.ok(live(b, bots.inside(b, function* () { inside = bots.within(b); }), 60, at).done && inside && !bots.within(b), 'зашёл и вышел');
    assert.ok(live(b, bots.dismount(b), 120, at).done && b.av.pos.y < t.y + 3, 'слез');
  }
});
test('Ошибся деталью, а тут драка: лишняя стена не остаётся на месте двери', () => {
  const b = bots.list.find((q) => !q.home.lane && bots.indoors(q).ok), H = b.home, door = H.entry.way.at(-1).door, had = bots.pieces().find((q) => q.t === 'doorway' && Math.hypot(q.x - door.x, q.z - door.z) < 0.3 && Math.abs(q.y - door.y) < 0.3);
  const s = H.steps.find((q) => q.p?.t === 'doorway' && Math.hypot(q.p.x - had.x, q.p.z - had.z) < 0.3 && Math.abs(q.p.y - had.y) < 0.3), odd = () => bots.wrong(bots.pieces(), s.p);
  bots.act(b, { type: 'bDemolish', id: had.id });
  b.inv.log = 500;
  const job = bots.blunder(b, s);
  job.next();
  assert.ok(odd(), 'поставил стену вместо двери');
  assert.equal(bots.indoors(b).ok, false);
  job.return();
  assert.ok(!odd(), 'драка прервала стройку, но стену убрал');
  // в старых сохранениях такая стена уже стоит: убирает перед тем, как поставить дверь
  bots.act(b, { type: 'bPlace', p: { ...s.p, t: 'wall' } });
  assert.ok(odd());
  bots.place(b, ...bots.porch(b));
  live(b, bots.craft(b, s), 60);
  assert.ok(!odd() && bots.pieces().some((q) => q.t === 'doorway' && Math.hypot(q.x - had.x, q.z - had.z) < 0.3 && Math.abs(q.y - had.y) < 0.3), 'дверь на месте');
});
test('Оказался за глухой стеной дома: со второго раза выбирается к порогу', () => {
  const b = bots.list.find((q) => q.home.lane), H = b.home, far = () => ({ x: UW.CX, y: UW.Y0 + 300, z: UW.CZ });
  const at = [...bots.porch(b)];
  b.jam = null; b.wallAt = { x: H.spot.x, z: H.spot.z, bottom: H.spot.y - 50 };
  bots.place(b, H.spot.x + 1, H.spot.y, H.spot.z);
  live(b, bots.unblock(b), 5, far);
  assert.ok(b.jam, 'первый раз ищет обход сам');
  live(b, bots.unblock(b), 5, far);
  assert.ok(Math.hypot(b.av.pos.x - at[0], b.av.pos.z - at[2]) < 6 && !bots.within(b), 'у порога');
});
test('С любой горы, куда бот может залезть, есть дорога вниз', () => {
  const N = bots.nav;
  let low = 0;
  for (let k = 0; k < 400; k++) {
    const a = k * 2.4, r = 60 + (k * 37) % 300, c = N.cell(UW.CX + Math.cos(a) * r, UW.CZ + Math.sin(a) * r);
    for (const d of [1, -1, 960, -960]) if (N.height(c) < 1e8 && N.height(c + d) < 1e8 && N.cost(c, d % 960, Math.trunc(d / 960)) < 1e9) { low++; assert.ok(N.cost(c + d, -(d % 960), -Math.trunc(d / 960)) < 1e9); }
  }
  assert.ok(low > 500);
});
