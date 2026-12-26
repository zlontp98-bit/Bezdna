import test from 'node:test';
import assert from 'node:assert/strict';
import { Inventory, ITEMS } from '../game/src/inventory.js';
import { World } from '../game/src/world.js';
import { Survival } from '../game/src/survival.js';
import { Coop } from '../game/src/net.js';

const at = { x: 543, y: -522, z: -205, yaw: 1.5 };
const mem = () => { const data = new Map(); return { get: (k, d) => data.get(k) ?? d, set: (k, v) => data.set(k, v) }; };
function solo(store = mem()) {
  const inv = new Inventory(store), world = new World(store, inv);
  return { store, inv, world, camp: new Survival(inv, world) };
}
// Хозяин и гость, доставка — очередь: ответ хозяина приходит, только когда вызван flush
async function pair() {
  const host = solo(), guest = solo(), q = [];
  const hc = new Coop(host.store), gc = new Coop(guest.store);
  hc.net = { host: () => [], sendTo: (cid, m) => q.push(() => gc.event('msg', 0, m)), stopHost() {}, kick() {} };
  gc.net = { join: () => q.push(() => gc.event('connected', 0, '')), send: (m) => q.push(() => hc.event('msg', 1, m)), leave() {} };
  const flush = () => { while (q.length) q.shift()(); };
  const enter = async () => {
    hc.startHost(host.world, { color: 1 });
    const p = gc.join('x', { id: guest.world.me, color: 2 });
    flush();
    gc.attachGuest(guest.world, await p);
  };
  return { host, guest, flush, enter };
}
function chest(p, items = {}) {
  p.inv.slots[p.inv.active] = { id: 'stash', n: 1 };
  p.camp.place(at, 'stash');
  for (const id in items) { p.inv.add(id, items[id]); p.camp.transfer(p.camp.mine[0], p.inv.slots.findIndex((s) => s?.id === id), true); }
  return p.camp.mine[0];
}
const total = (p, id) => p.inv.count(id);
const inBox = (box, id) => box.slots.reduce((a, s) => a + (s?.id === id ? s.n : 0), 0);

test('Гость открывает сундук хозяина и забирает вещи, у обоих сундук одинаковый', async () => {
  const { host, guest, flush, enter } = await pair();
  chest(host, { glub: 30, stone: 5 });
  await enter();
  const box = guest.camp.objects.find((o) => o.kind === 'stash');
  assert.equal(guest.camp.isMine(box), false);
  assert.ok(guest.camp.transfer(box, 0));
  assert.equal(total(guest, 'glub'), 0, 'до ответа хозяина вещей ещё нет');
  assert.equal(guest.camp.transfer(box, 0), false, 'второй раз, пока ждём ответ, не просим');
  flush();
  assert.equal(total(guest, 'glub'), 30);
  assert.equal(inBox(host.camp.mine[0], 'glub'), 0);
  assert.deepEqual(box.slots, host.camp.mine[0].slots);
  assert.equal(guest.camp.packUp(box), false, 'чужой сундук не унести');
});

test('Двое берут одну вещь одновременно: достаётся одному', async () => {
  const { host, guest, flush, enter } = await pair();
  chest(host, { gold: 7 });
  await enter();
  guest.camp.transfer(guest.camp.objects[0], 'all');
  host.camp.transfer(host.camp.mine[0], 'all');
  flush();
  assert.equal(total(host, 'gold') + total(guest, 'gold'), 7);
  assert.equal(total(host, 'gold'), 7);
});

test('Гость кладёт и меняет вещи местами, износ кирки сохраняется', async () => {
  const { host, guest, flush, enter } = await pair();
  chest(host, { log: 4 });
  await enter();
  guest.inv.slots[2] = { id: 'pickaxe', n: 1, hp: 13 };
  const box = guest.camp.objects[0];
  assert.ok(guest.camp.drag(box, { bag: false, i: 0 }, { bag: true, i: 2 }));
  flush();
  assert.deepEqual(guest.inv.slots[2], { id: 'log', n: 4 });
  assert.deepEqual(host.camp.mine[0].slots[0], { id: 'pickaxe', n: 1, hp: 13 });
});

test('Пока шёл ответ, рюкзак гостя заполнился: остаток лежит рядом, ничего не пропало', async () => {
  const { host, guest, flush, enter } = await pair();
  chest(host, { gold: 9 });
  await enter();
  guest.camp.transfer(guest.camp.objects[0], 'all');
  guest.inv.slots = guest.inv.slots.map(() => ({ id: 'stone', n: ITEMS.stone.max }));
  flush();
  const pack = host.camp.objects.find((o) => o.kind === 'lostpack');
  assert.equal(inBox(pack, 'gold'), 9);
  assert.equal(pack.by, guest.world.me);
});

test('Сундук убрали, пока гость клал вещь: она вернулась к нему', async () => {
  const { host, guest, flush, enter } = await pair();
  chest(host);
  await enter();
  guest.inv.slots[5] = { id: 'dust', n: 8 };
  guest.camp.transfer(guest.camp.objects[0], 5, true);
  assert.equal(total(guest, 'dust'), 0);
  assert.ok(host.camp.packUp(host.camp.mine[0]));
  flush();
  assert.deepEqual(guest.inv.slots[5], { id: 'dust', n: 8 });
});

test('Рюкзак погибшего гостя может забрать хозяин, спальник гостя — только сам гость', async () => {
  const { host, guest, flush, enter } = await pair();
  await enter();
  guest.inv.slots[guest.inv.active] = { id: 'bedroll', n: 1 };
  guest.camp.place(at, 'bedroll');
  flush();
  assert.equal(total(guest, 'bedroll'), 0);
  assert.equal(host.camp.beds.length, 0);
  assert.equal(guest.camp.beds.length, 1);
  guest.inv.add('gold', 3);
  guest.camp.die(at, 'Долина луча', 0);
  flush();
  const pack = host.camp.objects.find((o) => o.kind === 'lostpack');
  assert.ok(host.camp.transfer(pack, 'all'));
  flush();
  assert.equal(total(host, 'gold'), 3);
  assert.equal(guest.camp.objects.some((o) => o.kind === 'lostpack'), false);
  assert.ok(guest.camp.revive(guest.camp.beds[0].id));
  flush();
  assert.ok(host.camp.objects[0].until > Date.now());
});

test('Старое сохранение: сундук, спальник и рюкзак переезжают в мир один раз, ящик подъёмника остаётся', () => {
  const store = mem();
  const slots = Array(12).fill(null); slots[3] = { id: 'glub', n: 77 };
  store.set('bezdna.inv', JSON.stringify({ slots: Array(16).fill(null), active: 0, camp: { next: 9, death: null, objects: [
    { id: 2, kind: 'stash', ...at, slots }, { id: 4, kind: 'bedroll', ...at, name: 'Дом', until: 5 },
    { id: 7, kind: 'cargo', ...at, slots: Array(12).fill(null) }, { id: 8, kind: 'lostpack', ...at, area: 'Луг', active: 0, slots: [{ id: 'log', n: 3 }] },
  ] } }));
  solo(store);
  const { camp, world } = solo(store);
  assert.deepEqual(world.camp.objects.map((o) => [o.id, o.kind]), [[2, 'stash'], [4, 'bedroll'], [8, 'lostpack']]);
  assert.equal(world.camp.objects[0].slots[3].n, 77);
  assert.equal(camp.beds[0].name, 'Дом');
  assert.deepEqual(camp.state.objects.map((o) => o.id), ['cargo']);
  assert.equal(new Set(camp.objects.map((o) => o.id)).size, 4);
});

test('Сердце: друг записывается, после очистки хозяин записывается снова, Сердце бота закрыто', () => {
  const { world } = solo(), me = world.me, denied = [];
  world.on((e) => e.type === 'bDenied' && denied.push(e.by));
  const heart = { id: 'b1', t: 'heart', g: 0, x: 0, y: 0, z: 0, r: 0, by: me, auth: [me] };
  const bot = { ...heart, id: 'b2', x: 100, by: 'bot:x', auth: ['bot:x'] };
  world.auth.base = { next: 3, pieces: [heart, bot] };
  world.fromGuest('друг', { type: 'bAuth', id: 'b1', op: 'clear' });
  assert.deepEqual(heart.auth, [me], 'незаписанный не может очистить список');
  world.fromGuest('друг', { type: 'bAuth', id: 'b1', op: 'add' });
  assert.deepEqual(heart.auth, [me, 'друг']);
  world.send({ type: 'bAuth', id: 'b1', op: 'clear' });
  world.send({ type: 'bAuth', id: 'b1', op: 'add' });
  assert.deepEqual(heart.auth, [me]);
  world.send({ type: 'bAuth', id: 'b2', op: 'add' });
  assert.deepEqual(bot.auth, ['bot:x']);
  assert.deepEqual(denied, ['друг', me]);
});
