import test from 'node:test';
import assert from 'node:assert/strict';
import { Inventory } from '../game/src/inventory.js';
import { World } from '../game/src/world.js';
import { Coop } from '../game/src/net.js';

// Две «вкладки» без сети: доставка — прямые вызовы, как у LanNet (open/msg/close)
function pair() {
  const mk = () => { const data = new Map(); return { get: (k, d) => data.get(k) ?? d, set: (k, v) => data.set(k, v), data }; };
  const hs = mk(), gs = mk();
  const hInv = new Inventory(hs), gInv = new Inventory(gs);
  const host = new World(hs, hInv), guest = new World(gs, gInv);
  const hc = new Coop(hs), gc = new Coop(gs);
  const q = [];
  hc.net = { host: () => ['10.0.0.1'], sendTo: (cid, m) => q.push(() => gc.event('msg', 0, m)), stopHost() {}, kick() {} };
  gc.net = { join: () => q.push(() => gc.event('connected', 0, '')), send: (m) => q.push(() => hc.event('msg', 1, m)), leave() {} };
  const flush = () => { while (q.length) q.shift()(); };
  hc.startHost(host, { color: 1 });
  return { host, guest, hc, gc, hInv, gInv, flush };
}

test('Гость входит в мир хозяина и рубит дерево: срублено у обоих, брёвна у гостя', async () => {
  const { host, guest, hc, gc, hInv, gInv, flush } = pair();
  host.send({ type: 'chop', id: 'tree:1:1' });
  const p = gc.join('10.0.0.1', { id: guest.me, color: 2 });
  flush();
  const welcome = await p;
  gc.attachGuest(guest, welcome);
  assert.ok(guest.snapshot().cut['tree:1:1'], 'гость видит, что хозяин уже срубил');
  assert.equal(hc.peers.size, 1);
  const seen = { host: [], guest: [] };
  host.on((e) => seen.host.push(e));
  guest.on((e) => seen.guest.push(e));
  guest.send({ type: 'chop', id: 'tree:2:2' });
  flush();
  assert.equal(seen.host[0]?.type, 'chopped');
  assert.equal(seen.host[0].by, guest.me);
  assert.equal(seen.guest[0]?.by, guest.me, 'брёвна достанутся гостю');
  assert.ok(host.snapshot().cut['tree:2:2']);
  // повторно то же дерево — мир хозяина не даст
  guest.send({ type: 'chop', id: 'tree:2:2' });
  flush();
  assert.equal(seen.guest.length, 1);
  void hInv; void gInv;
});

test('Крафт и кошелёк гостя решает его телефон, а не хозяин', async () => {
  const { host, guest, gc, flush } = pair();
  const p = gc.join('x', { id: guest.me, color: 2 });
  flush();
  gc.attachGuest(guest, await p);
  const got = [];
  guest.on((e) => got.push(e.type));
  host.on((e) => got.push('host:' + e.type));
  guest.send({ type: 'craft', what: 'axe' });
  flush();
  assert.deepEqual(got, ['crafted']);
});

test('Сундук: добыча кладётся в рюкзак гостя, а не хозяина', async () => {
  const { host, guest, gc, hInv, gInv, flush } = pair();
  const p = gc.join('x', { id: guest.me, color: 2 });
  flush();
  gc.attachGuest(guest, await p);
  const id = host.snapshot().chest.id;
  const hostPick = hInv.count('pickaxe');
  guest.send({ type: 'openChest', id });
  flush();
  assert.equal(gInv.count('pickaxe'), 1);
  assert.equal(hInv.count('pickaxe'), hostPick);
  assert.ok(guest.snapshot().chest.opened > 0);
});

test('Положение гостя доходит до хозяина', async () => {
  const { guest, hc, gc, flush } = pair();
  const p = gc.join('x', { id: guest.me, color: 2 });
  flush();
  gc.attachGuest(guest, await p);
  gc.player = { m: fakeModel(), held: 'axe' };
  gc.tick(1, false);
  flush();
  const peer = hc.peers.get(guest.me);
  assert.equal(peer.pose[0], 5);
  assert.equal(peer.held, 'axe');
});

function fakeModel() {
  const r = () => ({ x: 0, y: 0, z: 0 });
  return { root: { position: { x: 5, y: 1, z: 2 }, rotation: r(), visible: true }, rig: { rotation: r(), position: r() }, armL: { rotation: r() }, armR: { rotation: r() }, legL: { rotation: r() }, legR: { rotation: r() }, head: { rotation: r() } };
}

// Два героя рядом: позы, удары и здоровье
async function fighters() {
  const g = { ...pair(), x: 1.5 }, { host, guest, hc, gc, flush } = g, body = (x) => { const p = Array(18).fill(0); p[0] = x; p[17] = 1; return p; };
  const joined = gc.join('x', { id: guest.me, color: 2 });
  flush();
  gc.attachGuest(guest, await joined);
  hc.myPose = () => body(0); gc.myPose = () => body(g.x);
  hc.player = gc.player = { held: null };
  hc.weapon = gc.weapon = (id) => (id === 'spear' ? { dmg: 22, reach: 2.9 } : { dmg: 16, reach: 2.3 });
  const hits = { host: [], guest: [] };
  hc.onHit = (p, W) => hits.host.push([p.id, W.dmg]); gc.onHit = (p, W) => hits.guest.push([p.id, W.dmg]);
  const step = () => { hc.tick(1); gc.tick(1); flush(); };
  step();
  return { ...g, hits, step, go: (x) => { g.x = x; } };
}

test('Драка игроков: выключена по умолчанию, включает хозяин, удар доходит в обе стороны', async () => {
  const { host, guest, hc, gc, hits, flush } = await fighters();
  hc.strike(guest.me, 'spear'); gc.strike(host.me, 'axe'); flush();
  assert.deepEqual(hits, { host: [], guest: [] });
  gc.setPvp(true); flush();
  assert.ok(!hc.pvp && !gc.pvp, 'гость включить не может');
  hc.setPvp(true); flush();
  assert.ok(gc.pvp);
  hc.strike(guest.me, 'spear'); gc.strike(host.me, 'axe'); flush();
  assert.deepEqual(hits, { host: [[guest.me, 16]], guest: [[host.me, 22]] });
  gc.strike(host.me, 'axe'); flush();
  assert.equal(hits.host.length, 1, 'два удара подряд быстрее взмаха');
});

test('Драка игроков: издалека не достать, о победе узнают оба, здоровье видно соседу', async () => {
  const { host, guest, hc, gc, hits, flush, step, go } = await fighters(), said = [];
  hc.setPvp(true); flush();
  hc.onToast = (t) => said.push('х ' + t); gc.onToast = (t) => said.push('г ' + t);
  gc.hp = () => 38; step();
  assert.equal(hc.peers.get(guest.me).hp, 38);
  gc.slain(host.me); flush();
  assert.ok(said.some((t) => /^х .*Ты победил/.test(t)) && said.some((t) => /^г .*Тебя победил/.test(t)), said.join());
  go(20); step();
  gc.strike(host.me, 'spear'); flush();
  assert.equal(hits.host.length, 0);
});

test('Драка игроков: болт достаёт издалека, выстрел виден соседу', async () => {
  const { host, guest, hc, gc, hits, flush, step, go } = await fighters(), seen = [];
  const near = hc.weapon;
  hc.weapon = gc.weapon = (id) => (id === 'bolt' ? { dmg: 60, reach: 0, range: 150 } : near(id));
  hc.setPvp(true); flush();
  hc.onBolt = (b) => seen.push(b);
  go(60); step();
  gc.shot([60, 1, 0, -75, 0, 0]); gc.strike(host.me, 'bolt'); flush();
  assert.deepEqual(hits.host, [[guest.me, 60]]);
  assert.deepEqual(seen, [[60, 1, 0, -75, 0, 0]]);
});

test('Толчок со стены: доходит только до того, кто лезет рядом, и только при включённых драках', async () => {
  const { host, guest, hc, gc, step, flush, go } = await fighters(), got = [];
  hc.onPush = (p) => got.push(['host', p.id]); gc.onPush = (p) => got.push(['guest', p.id]);
  const climb = (c, on) => { const was = c.myPose; c.myPose = () => { const p = was(); p[18] = on; return p; }; };
  climb(gc, 2); step();
  hc.push(guest.me); flush();
  assert.equal(got.length, 0, 'драки выключены');
  hc.setPvp(true); flush();
  hc.push(guest.me); gc.push(host.me); flush();
  assert.deepEqual(got, [['guest', host.me]], 'хозяин не лезет — его не столкнуть');
  hc.push(guest.me); flush();
  assert.equal(got.length, 1, 'не чаще раза в секунду');
  go(12); step(); hc.pushes.clear();
  hc.push(guest.me); flush();
  assert.equal(got.length, 1, 'издалека не достать');
  climb(hc, 2); go(1.5); step();
  gc.push(host.me); flush();
  assert.deepEqual(got[1], ['host', guest.me]);
});
