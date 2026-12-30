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


const S = SERVERS.find((s) => s.clan), MIN = 60000;
const { pieceSolids } = await import('../game/src/base.js');
const { removeSolid } = await import('../game/src/solids.js');
// стены домов, как в игре
function walls(world) {
  const S = new Map(), drop = (id) => { for (const s of S.get(id) || []) removeSolid(s); S.delete(id); };
  world.on((ev) => {
    if (ev.type === 'bPlaced' || ev.type === 'bChanged') { const p = ev.piece; drop(p.id); const l = pieceSolids(p, env.ground); for (const s of l) s.base = true; S.set(p.id, l); }
    if (ev.type === 'bRemoved') for (const id of ev.ids) drop(id);
  });
  return () => { for (const id of [...S.keys()]) drop(id); };
}
function war(data) {
  const g = game(S.cast, data), begin = g.start, said = [], hurt = [];
  let dead = false;
  const start = () => begin({ clan: S.clan, say: (t) => said.push(t), hero: { hurt: (n) => hurt.push(n), dead: () => dead, hp: () => 100 } });
  return Object.assign(g, { said, hurt, start, die: (v) => { dead = v; } });
}
const local = (H, p) => B.rot(p.x - H.spot.x, p.z - H.spot.z, -H.spot.r);
const run = (g, bots, b, gen, sec) => { let done = false, out; b.mind = (function* () { out = yield* gen; done = true; for (;;) yield { mx: 0, my: 0 }; })(); for (let t = 0; t < sec && !done; t++) g.live(bots, 1); return done ? out : 'не успел'; };
const rich = (H) => { H.known.push('gate'); H.mates[0].inv.gear = 2; };   // ворота изучены, шестерёнки есть
const only = (bots, b) => { for (const m of bots.list) if (m !== b) { m.hidden = m.gone = true; m.av.pos.x += 5000; } };

test('Клан: двадцать ботов, база и два поста на своих местах; крепость, двор и посты строятся целиком', () => {
  const g = war(), bots = g.start(), H = bots.fort();
  assert.equal(bots.list.length, 20);
  assert.equal(new Set(bots.list.map((b) => b.name)).size, 20);
  assert.equal(bots.bases.length, 3);
  for (const P of bots.bases.filter((q) => q !== H)) {
    const d = Math.hypot(P.spot.x - H.spot.x, P.spot.z - H.spot.z);
    assert.ok(P.post && d > B.HEART_R * 2 && d < 90, 'пост в ' + d);
    assert.ok(bots.early(P), 'пост ждёт крепости');
  }
  rich(H); bots.grow(H, 1e4);
  for (const P of bots.bases) if (P.post) bots.grow(P, 1e4);
  for (const P of bots.bases) assert.deepEqual(P.steps.filter((s) => !(P.big ? s.ok : stepDone(bots.pieces(), s))), [], P.name);
  assert.ok(bots.pieces().filter((p) => p.by === H.id).length < 600);
  assert.ok(bots.fenced(H));
  const G = bots.gate(H);
  assert.ok(B.isGate(G) && G.door.lock, 'во дворе железные ворота с замком');
  // без изучения и шестерёнок стройка не стоит, а сломанные ворота ставят заново
  delete G.door; H.known = [];
  g.world.emit({ type: 'bChanged', piece: B.pack(G), by: 'x', broke: 'door', at: g.clock.t });
  assert.equal(bots.nextStep(H.mates[0]), undefined);
  rich(H); H.mates[0].inv.metal = 12;
  assert.equal(bots.nextStep(H.mates[0])?.what, 'gate');
});

test('Клан: ворота двора пропускают своих в обе стороны, вблизи и вдали, дозорный ходит по стене и слезает', (t) => {
  const g = war(), bots = g.start(), H = bots.fort(), b = bots.list.find((m) => m.trait === 'guard' && m.home === H);
  t.after(walls(g.world));
  rich(H); bots.grow(H, 1e4);
  only(bots, b);
  const { inn, out } = H.entry.court.gate;
  for (const near of [true, false]) {
    g.player.pos.set(H.spot.x + (near ? 0 : 200), inn[1] + 25, H.spot.z);
    bots.place(b, ...inn);
    g.live(bots, 0.1);
    assert.equal(b.near, near);
    const [x, z] = [out[0] * 3 - inn[0] * 2, out[2] * 3 - inn[2] * 2];
    assert.equal(run(g, bots, b, bots.walk(b, x, z, 2), 60), true, 'наружу');
    assert.ok(!bots.inYard(H, b.av.pos.x, b.av.pos.z));
    assert.equal(run(g, bots, b, bots.walk(b, inn[0], inn[2], 2), 60), true, 'внутрь');
    assert.ok(bots.inYard(H, b.av.pos.x, b.av.pos.z));
    g.live(bots, 3);
    if (!near) { const [fx, fz] = [H.spot.x + 60, H.spot.z]; bots.place(b, fx, uwGround(fx, fz), fz); g.live(bots, 2); assert.equal(bots.gate(H).door.open, false, 'ворота за собой закрыли'); bots.place(b, ...inn); }
  }
  g.player.pos.set(H.spot.x, inn[1] + 25, H.spot.z);
  bots.place(b, ...inn);
  let falls = 0, up = 0;
  const walk = bots.sentinel(b, H);
  b.mind = (function* () { yield* walk; b.over = true; for (;;) yield { mx: 0, my: 0 }; })();
  for (let t = 0; t < 420 && !b.over; t++) { g.live(bots, 1); if (bots.lofty(H, b.av.pos)) up++; else if (up) falls++; }
  assert.ok(b.over && up > 180 && !falls, `на стене ${up} с, упал ${falls}`);
  assert.equal(run(g, bots, b, bots.walk(b, inn[0], inn[2], 2), 90), true, 'слез');
  assert.ok(b.av.pos.y < H.entry.heart.y + 1);
});

test('Клан: первые 15 минут мир, потом разведчик находит дом игрока и только через пять минут рейд', () => {
  const g = war(), bots = g.start(), b = bots.list.find((m) => m.trait === 'thug' && m.home.big), p = b.av.pos;
  only(bots, b);
  bots.place(b, bots.fort().spot.x + 12, uwGround(bots.fort().spot.x + 12, bots.fort().spot.z), bots.fort().spot.z);
  g.player.pos.set(p.x + 5, p.y, p.z);
  g.live(bots, 5);
  assert.ok(!b.war, 'в мирное время не нападает');
  assert.ok(g.said.some((t) => t.includes('Пока мир')));
  assert.equal(bots.heroRaid, 1e18);
  const me = g.world.me, [hx, hz] = [UW.CX + 60, UW.CZ + 10], y = uwGround(hx, hz);
  bots.pieces().push({ id: 9001, t: 'heart', x: hx, y, z: hz, r: 0, g: 0, by: me, auth: [me], stock: {} });
  g.clock.t += 19 * MIN;
  g.player.pos.set(p.x + 200, p.y, p.z);
  assert.equal(run(g, bots, b, bots.duty(b), 300), true);
  assert.ok(bots.clan.spied && g.said.some((t) => t.includes('нашёл твой дом')), g.said.join());
  const wait = bots.heroRaid - g.clock.t;
  assert.ok(wait > 3 * MIN && wait <= 5 * MIN, 'рейд через ' + wait);
  g.player.pos.set(p.x + 5, p.y, p.z);
  b.again = 0;
  g.live(bots, 4);
  assert.equal(b.war?.foe, bots.hero, 'после мира нападает');
  g.die(true); g.live(bots, 2); g.die(false);
  assert.ok(!bots.hostile(b), 'после смерти игрока передышка');
});

test('Клан: сломанное Сердце — победа, двери открыты, база не растёт; потом приходит новый клан, всё помнится после выхода', () => {
  const g = war();
  let bots = g.start(), H = bots.fort();
  rich(H); bots.grow(H, 1e4);
  const heart = bots.pieces().find((p) => p.t === 'heart' && p.by === H.id), n = () => bots.pieces().filter((p) => p.by === H.id).length;
  bots.pieces().splice(bots.pieces().indexOf(heart), 1);
  g.world.emit({ type: 'bRemoved', ids: [heart.id], by: H.id, at: g.clock.t, fell: 0 });
  assert.ok(bots.clan.down);
  g.live(bots, 3);
  assert.ok(bots.list.every((b) => b.hp <= 0 && b.gone));
  assert.ok(bots.pieces().filter((p) => p.door && p.by === H.id).every((p) => p.door.open && !p.door.lock));
  assert.ok(g.said.some((t) => t.includes('разбит')));
  const was = n();
  bots.save();
  const old = bots.clan.n;
  g.clock.t += 600 * MIN;   // игра закрыта: новый клан без игрока не приходит
  bots = g.start(); H = bots.fort();
  assert.ok(bots.clan.down);
  assert.equal(n(), was);
  g.live(bots, 5);
  assert.equal(bots.clan.n, old);
  g.clock.t += S.clan.rest;
  g.player.pos.set(H.spot.x, uwGround(H.spot.x, H.spot.z), H.spot.z);
  g.live(bots, 3);
  assert.ok(bots.clan.down, 'пока игрок у старой базы, она стоит');
  g.player.pos.set(H.spot.x + 90, -500, H.spot.z);
  g.live(bots, 3);
  assert.equal(bots.clan.down, 0);
  assert.equal(bots.clan.n, old + 1);
  assert.ok(bots.list.every((b) => b.hp > 0 && !b.gone && b.clan !== S.cast[0].clan));
  assert.ok(n() < 200, 'старая база исчезла');
  assert.ok(bots.clan.peace > g.clock.t);
  bots.save();
  const names = bots.list.map((b) => b.name);
  bots = g.start();
  assert.deepEqual(bots.list.map((b) => b.name), names);
});

test('Клан: пока игра закрыта, база растёт не больше чем за двадцать минут, мир не кончается', () => {
  const g = war();
  let bots = g.start();
  g.live(bots, 60);
  bots.save();
  const left = bots.clan.peace - g.clock.t;
  g.clock.t += 3000 * MIN;
  bots = g.start();
  assert.ok(Math.abs(bots.clan.peace - g.clock.t - left) < 10000);
  assert.ok(!bots.fenced(bots.fort()) && bots.fort().steps.filter((s) => s.ok).length > 20);
});
