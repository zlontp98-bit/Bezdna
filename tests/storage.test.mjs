import test from 'node:test';
import assert from 'node:assert/strict';
import { Inventory, ITEMS } from '../game/src/inventory.js';
import { World } from '../game/src/world.js';
import { Survival } from '../game/src/survival.js';
import { Coop } from '../game/src/net.js';
import { holds, zoneAt } from '../game/src/storage.js';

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

// Печь: брёвна сгорают в уголь по часам мира
function hearth(kind, items, p = solo()) {
  let now = 1e12;
  p.world.now = () => now;
  p.inv.slots[p.inv.active] = { id: kind, n: 1 };
  p.camp.place(at, kind);
  const obj = p.camp.mine.at(-1);
  for (const id in items) { p.inv.add(id, items[id]); p.camp.transfer(obj, p.inv.slots.findIndex((s) => s?.id === id), true); }
  return { ...p, obj, wait: (ms) => { now += ms; } };
}

test('Печь пережигает дерево в уголь, огонь гаснет сам, пустую печь можно забрать', () => {
  const h = hearth('furnace', { log: 10, stone: 3 });
  assert.equal(inBox(h.obj, 'stone'), 0);
  assert.equal(h.inv.count('stone'), 3); // камень в печь не лезет и остаётся у героя
  h.wait(60000);
  h.camp.burn(h.obj);
  assert.equal(inBox(h.obj, 'log'), 10); // без огня ничего не сгорает
  h.camp.fire(h.obj, true);
  h.wait(7000);
  h.camp.burn(h.obj);
  assert.deepEqual([inBox(h.obj, 'log'), inBox(h.obj, 'coal'), h.obj.lit > 0], [7, 3, true]);
  assert.equal(h.camp.packUp(h.obj), false);
  h.wait(3600000);
  assert.ok(h.camp.transfer(h.obj, 'all'));
  assert.deepEqual([h.inv.count('coal'), h.inv.count('log'), h.obj.lit], [10, 0, 0]);
  assert.ok(h.camp.packUp(h.obj));
  assert.equal(h.inv.count('furnace'), 1);
});

test('Печь горит и пока игра закрыта; погашенная не горит', () => {
  const store = mem(), h = hearth('furnace', { log: 500 }, solo(store));
  h.camp.fire(h.obj, true);
  h.wait(20000);
  h.camp.fire(h.obj, false);
  h.wait(20000);
  h.camp.fire(h.obj, true);
  const again = solo(store), box = again.camp.mine[0];
  again.world.now = () => 1e12 + 40000 + 100000;
  again.camp.burn(box);
  assert.deepEqual([inBox(box, 'log'), inBox(box, 'coal')], [440, 60]);
});

test('Полная печь: углю нет места, дерево не пропадает', () => {
  const h = hearth('furnace', {}), max = ITEMS.log.max;
  h.obj.slots.fill(null).forEach((_, i) => { h.obj.slots[i] = { id: 'log', n: max }; });
  h.camp.fire(h.obj, true);
  assert.equal(h.obj.lit, 0);
  h.obj.slots[0] = { id: 'coal', n: ITEMS.coal.max - 2 };
  h.camp.fire(h.obj, true);
  h.wait(60000);
  h.camp.burn(h.obj);
  assert.deepEqual([inBox(h.obj, 'log'), inBox(h.obj, 'coal'), h.obj.lit], [5 * max - 2, ITEMS.coal.max, 0]);
});

test('Гость топит печь хозяина: у обоих внутри одно и то же', async () => {
  const { host, guest, flush, enter } = await pair();
  host.inv.slots[host.inv.active] = { id: 'furnace', n: 1 };
  host.camp.place(at, 'furnace');
  await enter();
  const box = guest.camp.objects[0];
  guest.inv.add('log', 5);
  guest.camp.transfer(box, guest.inv.slots.findIndex((s) => s?.id === 'log'), true);
  flush();
  guest.camp.fire(box, true);
  flush();
  assert.equal(inBox(host.camp.mine[0], 'log'), 5);
  assert.ok(host.camp.mine[0].lit > 0 && guest.camp.objects[0].lit === host.camp.mine[0].lit);
});

test('Печь плавит железную руду в металл, пока горит дерево; в костёр руда не лезет', () => {
  const h = hearth('furnace', { log: 10, iron_ore: 6 });
  h.camp.fire(h.obj, true);
  h.wait(8000);
  h.camp.burn(h.obj);
  assert.deepEqual(['log', 'coal', 'iron_ore', 'metal'].map((id) => inBox(h.obj, id)), [6, 4, 2, 4]);
  h.wait(600000);
  h.camp.burn(h.obj);
  assert.deepEqual(['log', 'coal', 'iron_ore', 'metal', 'x'].map((id) => inBox(h.obj, id)), [0, 10, 0, 6, 0]);
  const c = hearth('campfire', { log: 3, iron_ore: 2 });
  assert.equal(inBox(c.obj, 'iron_ore'), 0);
  assert.equal(c.inv.count('iron_ore'), 2);
});

test('Печь без места для металла гаснет, руда и дерево не пропадают', () => {
  const h = hearth('furnace', {}), S = h.obj.slots;
  S[0] = { id: 'log', n: 50 }; S[2] = { id: 'iron_ore', n: 50 };
  S[4] = { id: 'coal', n: ITEMS.coal.max }; S[5] = { id: 'coal', n: 1 };
  h.camp.fire(h.obj, true);
  h.wait(10000);
  h.camp.burn(h.obj);
  assert.deepEqual([h.obj.lit, inBox(h.obj, 'iron_ore'), inBox(h.obj, 'log')], [0, 50, 50]);
});

test('У печи свои ячейки: дрова, руда и готовое, вещь сама ложится на место', () => {
  const h = hearth('furnace', { log: 20, iron_ore: 5 }), S = h.obj.slots;
  assert.deepEqual(S.map((s) => s?.id), ['log', undefined, 'iron_ore', undefined, undefined, undefined]);
  h.inv.add('metal', 3); h.inv.add('coal', 2); h.inv.add('iron_ore', 4);
  const at = (id) => h.inv.slots.findIndex((s) => s?.id === id);
  for (const id of ['metal', 'coal']) assert.ok(!holds('furnace', id) && !h.camp.transfer(h.obj, at(id), true), id);
  assert.ok(!h.camp.canDrag(h.obj, { i: 0 }, { i: 2 }) && h.camp.canDrag(h.obj, { i: 0 }, { i: 1 }));
  // руду отпустили над дровами — она всё равно у руды
  assert.ok(h.camp.drag(h.obj, { bag: true, i: at('iron_ore') }, { i: 1 }));
  assert.deepEqual([S[1], S[2].n], [null, 9]);
  assert.ok(!h.camp.canDrag(h.obj, { i: 0 }, { bag: true, i: at('metal') }), 'дрова на чужую стопку не ложатся');
});

test('Печь из старого сохранения раскладывает вещи по местам и ничего не теряет', () => {
  const h = hearth('furnace', {}), S = h.obj.slots;
  [['coal', 7], ['metal', 5], ['log', 9], ['log', 30], ['iron_ore', 4]].forEach(([id, n], i) => { S[i] = { id, n }; });
  h.camp.burn(h.obj);
  assert.deepEqual(['log', 'coal', 'iron_ore', 'metal'].map((id) => inBox(h.obj, id)), [39, 7, 4, 5]);
  S.forEach((s, i) => s && assert.equal(zoneAt('furnace', i), { log: 'fuel', iron_ore: 'raw' }[s.id] || 'done'));
  const was = JSON.stringify(S);
  h.camp.burn(h.obj);
  assert.equal(JSON.stringify(S), was);
});

test('Последнее бревно сгорело, пока его тащили на занятую ячейку: ничего не ломается', () => {
  const p = solo(), o = { id: 7, kind: 'furnace', ...at, by: p.world.me, lit: 0, slots: [null, null, null, null, null, null] };
  p.world.auth.camp.objects.push(o); p.inv.slots[0] = { id: 'stone', n: 3 };
  assert.equal(p.camp.canDrag(o, { bag: false, i: 0 }, { bag: true, i: 0 }), false);
});
test('Костёр, где готовому нет места, не поджигается и говорит почему', () => {
  const p = solo(), why = [], o = { id: 8, kind: 'campfire', ...at, by: p.world.me, lit: 0, slots: [{ id: 'log', n: 5 }, { id: 'meat', n: 2 }, null, { id: 'fried_karas', n: 1 }, { id: 'fried_okun', n: 1 }, { id: 'coal', n: 4 }] };
  p.world.auth.camp.objects.push(o); p.world.on((ev) => ev.op === 'fire' && why.push(ev.why));
  p.world.send({ type: 'camp', op: 'fire', id: 8, on: true });
  assert.match(why[0], /нет места/); assert.ok(!o.lit);
  o.slots[3] = null; p.world.send({ type: 'camp', op: 'fire', id: 8, on: true });
  assert.equal(why[1], undefined); assert.ok(o.lit);
});
