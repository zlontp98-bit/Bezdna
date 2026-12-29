import test from 'node:test';
import assert from 'node:assert/strict';
import { Inventory } from '../game/src/inventory.js';
import { World } from '../game/src/world.js';
import * as B from '../game/src/build/engine.js';
import * as U from '../game/src/build/upkeep.js';

const H = 3600000;
function game(data = new Map()) {
  const store = { get: (k, d) => (data.has(k) ? JSON.parse(data.get(k)) : d), set: (k, v) => data.set(k, JSON.stringify(v)) };
  const inv = new Inventory(store), world = new World(store, inv), clock = { t: 1.8e12 }, seen = [];
  world.now = () => clock.t;
  world.on((ev) => seen.push(ev));
  // сколько-то часов игры: мир узнаёт о времени раз в две секунды
  const play = (hours) => { for (const end = clock.t + hours * H; clock.t < end;) { clock.t += 2000; world.send({ type: 'tick' }); } };
  // дом: фундамент, стены и крыша ступени g; Сердце по желанию
  const house = (g = 1, heart = true, by = world.me) => {
    const D = world.auth.base, y = -500, put = (t, more = {}) => { const p = { id: D.next++, t, g: t === 'heart' ? 0 : g, x: 0, y, z: 0, r: 0, by, at: clock.t - H, ...more }; D.pieces.push(p); return p; };
    const f = put('fnd'), walls = [0, 1, 2, 3].map((k) => put('wall', { x: [1.5, 0, -1.5, 0][k], z: [0, 1.5, 0, -1.5][k], r: k * Math.PI / 2, y: y + 0.2 }));
    return { f, walls, heart: heart ? put('heart', { auth: [by], y: y + 0.2 }) : null };
  };
  return { data, inv, world, clock, seen, play, house, all: () => world.auth.base.pieces };
}

test('Цена содержания: десятая часть дома за час, у большого дома больше', () => {
  const g = game(), h = g.house(2), n = U.hourly(U.wards(g.all()).map.get(h.heart));
  assert.ok(Math.abs(n.stone - (12 + 4 * 6) * 0.1) < 1e-9);
  assert.equal(n.log, undefined);
  const big = Array.from({ length: 80 }, (_, i) => ({ id: i, t: 'wall', g: 1 }));
  assert.ok(Math.abs(U.hourly(big).log - 80 * 3 * 0.15) < 1e-9);
});

test('С запасом дом стоит и тратит его, без запаса рушится, а вернёшь ресурсы — зарастает', () => {
  const g = game(), h = g.house(1), id = h.heart.id;
  g.inv.add('log', 100);
  g.world.send({ type: 'bStock', id, put: { log: 20, glub: 5 } });
  assert.deepEqual(h.heart.stock, { log: 20 });
  g.play(5.05);
  assert.equal(h.heart.stock.log, 20 - 10);         // 9 ушло, десятое начато: 18 брёвен дома × 10% × 5 часов
  assert.ok(g.all().every((p) => !p.hp));
  h.heart.stock = {}; h.heart.pre = {};
  g.play(0.7);
  assert.ok(h.walls.some((p) => p.rot > 50), 'без запаса должно рушиться');
  assert.equal(g.all().length, 6);
  g.world.send({ type: 'bStock', id, put: { log: 10 } });
  g.play(0.3);
  assert.ok(g.all().every((p) => !p.hp && !p.rot), JSON.stringify(g.all()));
  h.heart.stock = {};
  g.play(5);
  assert.deepEqual(g.all().filter((p) => p.t !== 'heart'), [], 'за пять часов без запаса от дерева ничего не остаётся');
  assert.ok(g.seen.some((e) => e.type === 'bRemoved' && e.rot));
});

test('Каменный дом без запаса держится дольше деревянного, урон от взрыва время не лечит', () => {
  const g = game(), h = g.house(2);
  g.play(1.5);
  assert.equal(g.all().length, 6);
  const w = h.walls[0];
  g.world.send({ type: 'bStock', id: h.heart.id, put: { stone: 40 } });
  w.hp = { body: 200 }; delete w.rot;
  g.play(1);
  assert.equal(B.partHp(w, 'body'), 200);
});

test('Дом без Сердца рушится, свежую деталь полчаса не трогаем, дверь и Сердце от времени не портятся', () => {
  const g = game(), h = g.house(1, false);
  for (const p of g.all()) p.at = g.clock.t;
  g.play(0.4);
  assert.ok(g.all().every((p) => !p.hp));
  g.play(0.5);
  assert.ok(h.walls.every((p) => p.rot > 0));
  const k = game(), q = k.house(3);
  k.play(1);
  assert.ok(!q.heart.hp);
});

test('Пока игра закрыта, ничего не тратится и не рушится; старым домам даётся три часа игры', () => {
  const g = game(), h = g.house(1);
  g.play(0.1);
  const hp = JSON.stringify(g.all().map((p) => p.hp));
  g.clock.t += 48 * H;
  g.world.send({ type: 'tick' });
  assert.equal(JSON.stringify(g.all().map((p) => p.hp)), hp);
  assert.ok(h);
  // сохранение до этого правила
  const saved = JSON.parse(JSON.parse(g.data.get('bezdna.world')));
  saved.base = { next: g.world.auth.base.next, pieces: g.all().map((p) => { const { hp: _, rot, pre, ...r } = p; return r; }) };
  const old = game(new Map([['bezdna.world', JSON.stringify(JSON.stringify(saved))], ['bezdna.me', g.data.get('bezdna.me')]]));
  assert.equal(old.world.grace, U.FREE_MS);
  old.play(2.9);
  assert.ok(old.all().length === 6 && old.all().every((p) => !p.hp));
  old.world.auth.save();
  const again = game(old.data);
  assert.ok(Math.abs(again.world.grace - 0.1 * H) < 5000, 'срок не начинается заново');
  again.play(1);
  assert.ok(again.all().some((p) => p.rot));
  assert.equal(game().world.grace, 0);
});

test('Запас кладут и забирают только записанные, больше суток не влезает', () => {
  const g = game(), h = g.house(1, true, 'сосед'), id = h.heart.id;
  g.world.send({ type: 'bStock', id, put: { log: 5 } });
  assert.equal(g.seen.at(-1).type, 'bDenied');
  h.heart.auth.push(g.world.me);
  g.world.send({ type: 'bStock', id, put: { log: 900 } });
  assert.equal(g.seen.at(-1).cost.log, 44);
  g.world.send({ type: 'bStock', id, take: true });
  assert.deepEqual(g.seen.at(-1).give, { log: 44 });
  g.world.send({ type: 'bStock', id, take: true });
  assert.equal(g.seen.at(-1).type, 'bDenied');
});

test('Сломанное Сердце высыпает запас на землю, снос возвращает его хозяину', () => {
  const g = game(), h = g.house(1);
  g.world.send({ type: 'bStock', id: h.heart.id, put: { log: 30 } });
  g.world.auth.damage(h.heart, 'body', 1e6, g.clock.t, (o) => g.world.emit({ ...o, by: 'x' }));
  assert.ok(g.world.camp.objects.some((o) => o.kind === 'drop' && JSON.stringify(o).includes('"log"') && JSON.stringify(o).includes('30')));
  const k = game(), q = k.house(1);
  k.world.send({ type: 'bStock', id: q.heart.id, put: { log: 30 } });
  k.world.send({ type: 'bDemolish', id: q.heart.id });
  const r = k.seen.find((e) => e.type === 'bRemoved');
  assert.ok(r.refund.log >= 30);
});

test('Гость видит те же прочность и запас, что и хозяин, а дом ушедшего гостя замирает', () => {
  const g = game(), h = g.house(1), guest = game();
  guest.world.joinShared(JSON.parse(JSON.stringify(g.world.auth.snapshot())));
  g.world.on((ev) => guest.world.fromHost(JSON.parse(JSON.stringify(ev))));
  g.world.send({ type: 'bStock', id: h.heart.id, put: { log: 1 } });
  g.play(1.5);
  const see = (l) => l.map((p) => [p.id, Math.round(B.partHp(p, 'body')), Math.round(p.rot || 0), p.stock?.log]);
  assert.deepEqual(see(guest.world.shared.base), see(g.all()));
  const away = game();
  away.house(1, true, 'гость');
  away.world.auth.isOnline = (id) => id !== 'гость';
  away.play(2);
  assert.ok(away.all().every((p) => !p.hp));
});
