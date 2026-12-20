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
