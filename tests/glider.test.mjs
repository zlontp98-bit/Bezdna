import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../game/vendor/three.min.js';
import { GLIDE } from '../game/src/glider.js';

globalThis.location = { search: '', hash: '' };
globalThis.Image = class {};
const { UW, uwSpace, uwGround, uwCanBuild, buildUnderworld } = await import('../game/src/underworld.js');
const { setUwSpace } = await import('../game/src/terrain.js');
const { groveLayout, registerGrove } = await import('../game/src/grove.js'), { limbPoint } = await import('../game/src/mother-tree.js');
const { planValley } = await import('../game/src/valley-trees.js');
const { ROADS } = await import('../game/src/valley-alps.js');
const { groundAt } = await import('../game/src/solids.js');
const { Player, FALL_SAFE } = await import('../game/src/player.js');
const { World, RULES, objId } = await import('../game/src/world.js');
const { Inventory } = await import('../game/src/inventory.js');
const { Bots } = await import('../game/src/bots/bots.js');
const { STUDIES } = await import('../game/src/workshop.js');
const { SERVERS } = await import('../game/src/servers.js');
buildUnderworld(new T.Scene());
setUwSpace(uwSpace);
const grove = groveLayout(UW.CX, UW.CZ, uwGround);
registerGrove(grove);
const plan = planValley(grove), id = (kind) => (t) => ({ ...t, id: objId(kind, t.x, t.z) });
const trees = [...plan.leaf, ...plan.pine].map(id('tree')), rocks = plan.rock.map(id('rock'));

const STILL = { mx: 0, my: 0, jump: false, grab: false, sprint: false };
// герой в воздухе над поляной на высоте h
function drop(h, glider = true) {
  const a = new Player(new T.Scene(), new T.Vector3(), []), x = UW.CX + 100, z = UW.CZ;
  a.pos.set(x, uwGround(x, z) + h, z); a.vel.set(0, 0, 0); a.grounded = false; a.airT = 0.5; a.fallTop = a.pos.y; a.hasGlider = glider;
  const step = (inp = {}, sec = 1 / 60, yaw = Math.PI) => { for (let t = 0; t < sec - 1e-6; t += 1 / 60) a.update(1 / 60, { ...STILL, ...inp }, yaw); };
  return { a, step };
}

test('Планер: раскрывается вторым прыжком, несёт далеко и сажает без урона', () => {
  const { a, step } = drop(40), x = a.pos.x, z = a.pos.z;
  step({}, 0.3); step({ jump: true });
  assert.ok(a.gliding);
  let t = 0;
  for (; t < 60 && !a.grounded && !a.swimming; t += 0.1) step({ my: 1 }, 0.1);
  const far = Math.hypot(a.pos.x - x, a.pos.z - z);
  assert.ok(far > 80, 'пролетел ' + far.toFixed(0));
  assert.ok(t > 8, 'летел ' + t.toFixed(1));
  assert.equal(a.landHurt, 0); assert.ok(!a.gliding && !a.down);
});

test('Планер: бег пикирует, прыжок складывает, дальше обычное падение', () => {
  const slow = drop(60), fast = drop(60);
  for (const g of [slow, fast]) g.step({ jump: true });
  slow.step({ my: 1 }, 3); fast.step({ my: 1, sprint: true }, 3);
  assert.ok(fast.a.pos.y < slow.a.pos.y - 5);
  assert.ok(Math.hypot(fast.a.vel.x, fast.a.vel.z) > Math.hypot(slow.a.vel.x, slow.a.vel.z) + 3);
  slow.step({ jump: true });
  assert.ok(!slow.a.gliding);
  slow.step({}, 6);
  assert.ok(slow.a.grounded && slow.a.landHurt > 0);
});

test('Планер: без него, у самой земли и со стоячего места не раскрыть', () => {
  const none = drop(40, false); none.step({ jump: true }); assert.ok(!none.a.gliding);
  const low = drop(GLIDE.open - 1); low.step({ jump: true }); assert.ok(!low.a.gliding);
  low.step({}, 1); low.step({ jump: true }); low.step({}, 0.3); low.step({ jump: true }); assert.ok(!low.a.gliding, 'прыжок с земли');
});

test('Планер: раскрыл в последний миг — удар слабее, но не пропадает', () => {
  const free = drop(40, false), late = drop(40);
  free.step({}, 5);
  while (late.a.pos.y > uwGround(late.a.pos.x, late.a.pos.z) + 5) late.step();
  late.step({ jump: true }); late.step({}, 3);
  assert.ok(late.a.landHurt < free.a.landHurt, late.a.landHurt + ' < ' + free.a.landHurt);
  assert.ok(late.a.landHurt > 0 && FALL_SAFE > 0);
});

function crew() {
  const data = new Map(), store = { get: (k, d) => (data.has(k) ? JSON.parse(data.get(k)) : d), set: (k, v) => data.set(k, JSON.stringify(v)) };
  const world = new World(store, new Inventory(store)), clock = { t: 1.8e12 };
  world.now = () => clock.t;
  world.auth.buildEnv = { ground: uwGround, zone: (x, z, y) => (uwCanBuild(x, y, z) ? '' : 'Вне поляны') };
  const player = new Player(new T.Scene(), new T.Vector3(), []);
  const bots = new Bots({ world, store, player, trees, rocks, cast: SERVERS[1].cast, giants: grove.trees, rnd: () => 0.5 });
  bots.pace = 1e9; bots.hero.dead = () => true;
  for (const c of bots.list) bots.quit(c, bots.wait(1e9));
  const run = (b, gen, sec, eye) => {
    let done = false, out;
    bots.quit(b, (function* () { out = yield* gen; done = true; yield* bots.wait(1e9); })());
    for (let t = 0; t < sec && !done; t += 1 / 30) { clock.t += 1000 / 30; b.lookCd = 1e9; bots.budget = 1e9; eye(); bots.step(b); }
    return { done, out };
  };
  return { bots, player, run, b: bots.list[0] };
}

test('Боты слетают с гор и веток к дому и приземляются целыми', () => {
  const { bots, player, run, b } = crew(), p = b.av.pos, spots = [];
  for (const r of ROADS.filter((q) => q.hill)) r.line.forEach((q, i) => {
    const x = UW.CX + q[0], z = UW.CZ + q[2], h = bots.nav.height(bots.nav.cell(x, z));
    if (i % 10 === 0 && h < 1e8) spots.push([x, h, z, 'гора']);
  });
  for (const t of grove.trees) for (const arm of t.arms.filter((q) => q.rest)) {
    const [x, y, z] = limbPoint(arm, 0.44), h = groundAt(x, z, y + 1);
    if (Math.abs(h - y) < 1.5) spots.push([x, h, z, 'ветка']);
  }
  b.inv.glider = 1;
  const ways = spots.filter(([x, y, z]) => { bots.place(b, x, y, z); return y - UW.Y0 > 14 && bots.airway(b, b.spot.x, b.spot.z); });
  const kinds = (k) => ways.filter((w) => w[3] === k);
  assert.ok(kinds('гора').length >= 3 && kinds('ветка').length >= 5);
  const pick = (l, n) => l.filter((_, i) => i % Math.ceil(l.length / n) === 0);
  for (const near of [true, false]) for (const [x, y, z, kind] of [...pick(kinds('гора'), 12), ...pick(kinds('ветка'), 6)]) {
    b.hp = 100; b.war = null; b.esc = 0; b.av.gliding = null; bots.place(b, x, y, z); b.near = near;
    const w = bots.airway(b, b.spot.x, b.spot.z);
    const { done, out } = run(b, bots.soar(b, b.spot.x, b.spot.z), 70, () => player.pos.set(p.x + (near ? 0 : 90), p.y + (near ? 15 : 0), p.z));
    const at = `${kind} ${x.toFixed(0)},${(y - UW.Y0).toFixed(0)},${z.toFixed(0)} ${near ? 'вблизи' : 'вдали'}`;
    const miss = Math.hypot(p.x - w.x, p.z - w.z);
    assert.ok(done && out, at + ': не прилетел'); assert.ok(b.hp > 90, `${at}: здоровье ${b.hp}`);
    assert.ok(p.y < y - 10, at + ': остался наверху'); assert.ok(miss < 30, `${at}: мимо на ${miss}`);
    assert.ok(!b.av.gliding);
  }
});

test('Бот шьёт планер из шкур и костей, но сперва изучает', () => {
  const { bots, run, b, player } = crew(), eye = () => player.pos.set(b.av.pos.x + 90, b.av.pos.y, b.av.pos.z);
  bots.indoors = () => ({ ok: true });
  assert.equal(run(b, bots.sew(b), 10, eye).out, false);
  Object.assign(b.inv, RULES.recipes.glider.cost, STUDIES.glider.cost); b.home.known = ['backpack'];
  run(b, bots.sew(b), 10, eye); assert.ok(bots.knows(b, 'glider')); assert.equal(b.inv.glub, 0);
  run(b, bots.sew(b), 10, eye); assert.equal(b.inv.glider, 1); assert.equal(b.inv.hide, 0);
  assert.equal(run(b, bots.sew(b), 5, eye).out, false);
});

test('Боты шьют броню: рейдер сразу, мирный после планера; она смягчает удар, видна и выпадает', () => {
  const { bots, run, player } = crew(), b = bots.list.find((q) => q.T.raid), calm = bots.list.find((q) => !q.T.raid);
  bots.indoors = () => ({ ok: true });
  const sew = (q) => run(q, bots.tailor(q), 10, () => player.pos.set(q.av.pos.x + 90, q.av.pos.y, q.av.pos.z)).out;
  const need = { hide: 16, cotton: 20, bone: 6 }, ids = ['hide_jacket', 'hide_helmet', 'hide_pants', 'hide_boots'];
  assert.equal(sew(b), false);
  Object.assign(b.inv, need); Object.assign(calm.inv, need);
  assert.equal(sew(calm), false);
  calm.inv.glider = 1; sew(calm); assert.equal(calm.inv.hide_jacket, 1);
  for (const id of ids) { sew(b); assert.equal(b.inv[id], 1, id); }
  assert.deepEqual([b.inv.hide, b.inv.cotton, b.inv.bone, sew(b)], [0, 0, 0, false]);
  bots.show(); assert.equal(bots.peers.get(b.id).wear, 30);
  b.hp = 100; bots.wound(b, 20, bots.hero); assert.ok(Math.abs(b.hp - 86) < 1e-6);
  b.hp = 100; bots.wound(b, 20, bots.hero, true); assert.equal(b.hp, 80);
  bots.place(b, b.spot.x + 12, uwGround(b.spot.x + 12, b.spot.z), b.spot.z); bots.drop(b);
  const left = bots.pack(b).slots.map((s) => s?.id);
  for (const id of ids) assert.ok(left.includes(id), id);
  assert.equal(bots.armorOf(b), 0);
});
