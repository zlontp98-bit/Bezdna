// Столкнуть со стены того, кто лезет; на большой скорости руки за камень уже не держат.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../game/vendor/three.min.js';
globalThis.location ??= { search: '', hash: '' };
globalThis.Image ??= class {};
const { Player, CATCH, FALL_SAFE, FALL_HP } = await import('../game/src/player.js');
const { addBox } = await import('../game/src/solids.js');
const { SHOVE, chance, shoved, canShove, Shover } = await import('../game/src/shove.js');
const { beginRide } = await import('../game/src/grove.js');

const Y = 600, H = 120, DT = 1 / 60, NO = { mx: 0, my: 0, jump: false, grab: false, sprint: false };
addBox(0, 0, 60, 60, 0, Y, Y - 5);            // пол
addBox(0, -10, 20, 4, 0, Y + H, Y - 1).climb = true;       // отвесная стена: грань при z = −6
const GO = 0;                                 // камера: вперёд — к стене (−z)
function hero(y, z = -5.6) {
  const pl = new Player(new T.Group(), new T.Vector3(0, Y + y, z), []);
  pl.pos.set(0, Y + y, z); pl.grounded = y === 0; pl.airT = 1; pl.fallTop = Y + y; pl.facing = Math.PI;
  return pl;
}
const step = (pl, inp, n = 1) => { for (let i = 0; i < n; i++) pl.update(DT, { ...NO, ...inp }, GO); };
function hanging(y) { const pl = hero(y); step(pl, { grab: true }); assert.ok(pl.climbing, 'не повис на ' + y); return pl; }
// падает вдоль стены и жмёт «Хват», когда пролетел drop м
function catchAfter(drop, st = 100) {
  const pl = hero(100); pl.st = st;
  while (pl.dropped < drop) step(pl, {});
  step(pl, { grab: true });
  return pl;
}

test('Хват на лету: до 8 м даром, дальше больно, после 16 м не удержаться', () => {
  let pl = catchAfter(6);
  assert.ok(pl.climbing); assert.equal(pl.landHurt, 0); assert.ok(pl.st > 95);
  pl = catchAfter(12);
  assert.ok(pl.climbing); assert.ok(pl.landHurt > 10 && pl.landHurt < 16, pl.landHurt); assert.ok(pl.st < 80);
  pl = catchAfter(12, 20);
  assert.ok(!pl.climbing && pl.tired, 'без сил руки срываются'); assert.ok(pl.fallTop > Y + 99, 'высота падения не забыта');
  pl = catchAfter(CATCH.max + 1);
  assert.ok(!pl.climbing && !pl.canGrab);
});

test('Со ста метров хватом не спастись, как ни жми', () => {
  const pl = hero(100);
  while (pl.dropped < CATCH.max + 0.5) step(pl, {});
  for (let i = 0; i < 400 && !pl.grounded; i++) { step(pl, { my: 1, grab: i % 2 === 0, jump: i % 7 === 0 }); assert.ok(!pl.climbing && !pl.mantle); }
  assert.ok(pl.grounded);
  assert.ok(pl.landHurt > (90 - FALL_SAFE) * FALL_HP, pl.landHurt);
});

test('Лиана тоже не спасает после долгого падения', () => {
  const vine = { a: [-10, Y + 60, -3], b: [10, Y + 60, -3], length: 20, sag: 0 };
  const at = (drop) => { const pl = hero(58.1, -3); pl.fallTop = pl.pos.y + drop; step(pl, {}); pl.pos.y = Y + 58.1; const ok = beginRide(pl, vine, false) || beginRide(pl, vine, true); return ok; };
  assert.equal(at(3), true); assert.equal(at(40), false);
});

test('Толчок: шанс растёт у уставшего и от повторов, удержавшийся теряет силы', () => {
  const pl = hanging(30), by = { pos: { x: 1.5, y: Y + 30, z: -5.6 }, climbing: true };
  const c0 = chance(pl);
  assert.ok(Math.abs(c0 - SHOVE.base) < 0.02);
  assert.equal(shoved(pl, by, () => 0.99), false);
  assert.ok(pl.climbing); assert.ok(pl.st < 90); assert.ok(chance(pl) > c0 + SHOVE.combo);
  step(pl, {}, 60 * 5);
  assert.ok(chance(pl) < c0 + SHOVE.combo, 'через несколько секунд толчки забываются');
  pl.st = 0; assert.ok(chance(pl) >= SHOVE.base + SHOVE.weak);
});

test('Столкнули: первые метры не схватиться, потом «Хватом» можно успеть, само не цепляется', () => {
  const by = { pos: { x: 1.5, y: Y + 80, z: -5.6 }, climbing: true };
  const fall = (inp) => {
    const pl = hanging(80), y0 = pl.pos.y;
    assert.ok(shoved(pl, by, () => 0)); assert.ok(!pl.climbing && pl.loose);
    for (let i = 0; i < 600 && !pl.climbing && !pl.grounded; i++) step(pl, inp(i, pl));
    return { pl, fell: y0 - pl.pos.y };
  };
  const saved = fall((i) => ({ my: 1, grab: i % 4 === 0 }));
  assert.ok(saved.pl.climbing, 'не успел'); assert.ok(saved.fell > CATCH.loose && saved.fell < CATCH.max, saved.fell);
  const slow = fall((i) => (i < 18 ? {} : { my: 1, grab: i % 8 === 0 }));   // опомнился через 0.3 с
  assert.ok(slow.pl.climbing, 'опомнился через 0.3 с и не успел: ' + slow.fell);
  assert.ok(fall(() => ({ my: 1 })).pl.grounded, 'держать стик к стене мало');
  assert.ok(fall(() => ({})).pl.grounded);
  assert.equal(saved.pl.loose === null || (step(saved.pl, {}), saved.pl.loose === null), true);
});

test('Кого можно толкнуть: рядом и на стене', () => {
  const v = hanging(3), me = hero(1.5, -5);
  assert.ok(canShove(me, v));
  me.pos.x = 3; assert.ok(!canShove(me, v)); me.pos.x = 0;
  v.climbing = false; assert.ok(!canShove(me, v)); v.climbing = true;
  const pushes = [], pl = hero(0, -4.6), b = { name: 'Бот', hp: 100, av: v }, s = new Shover({ player: pl, foes: { list: [b], shove: (t) => pushes.push(t) } });
  v.pos.y = Y + 1.8;
  for (let i = 0; i < 60; i++) s.update(DT, true, GO);
  assert.equal(s.target, b); assert.equal(pushes.length, 1, 'раз в ' + SHOVE.cd + ' с');
  for (let i = 0; i < 60; i++) s.update(DT, true, GO);
  assert.equal(pushes.length, 2);
  s.update(DT, true, Math.PI); assert.equal(s.target, null, 'спиной не толкают');
});

test('Планер спасает после долгого падения: с крыла снова можно схватиться за стену', () => {
  const pl = hero(110, -4); pl.hasGlider = true;
  while (pl.dropped < CATCH.max + 4) step(pl, {});
  step(pl, { grab: true }); assert.ok(!pl.climbing, 'слишком быстро');
  step(pl, { jump: true }); assert.ok(pl.gliding);
  step(pl, {}, 90);                            // крыло гасит скорость
  assert.ok(pl.dropped < CATCH.free, 'считается упавшим на ' + pl.dropped);
  for (let i = 0; i < 900 && !pl.climbing && !pl.grounded; i++) step(pl, { my: 1, grab: i % 4 === 0 });
  assert.ok(pl.climbing && !pl.gliding, 'не схватился'); assert.equal(pl.landHurt, 0); assert.ok(!pl.jerks);
  // сложил крыло: счёт падения начинается заново
  const f = hero(110, 10); f.hasGlider = true;
  step(f, {}, 20); step(f, { jump: true }); step(f, {}, 120); step(f, { jump: true }); assert.ok(!f.gliding);
  while (f.dropped < CATCH.max + 1 && !f.grounded) step(f, {});
  assert.ok(!f.grounded && !f.canGrab);
});

test('Раскрыл планер в последний миг: руки помнят скорость', () => {
  const pl = hero(110); pl.hasGlider = true;
  while (pl.dropped < CATCH.max + 14) step(pl, {});
  step(pl, { jump: true }); assert.ok(pl.gliding);
  step(pl, { grab: true, my: 1 }); assert.ok(!pl.climbing);
});

test('Столкнули со стены: планер можно раскрыть, и после него падение забыто', () => {
  const pl = hanging(80); pl.hasGlider = true;
  assert.ok(shoved(pl, { pos: { x: 1.5, y: Y + 80, z: -5.6 }, climbing: true }, () => 0));
  for (let i = 0; i < 90 && !pl.gliding; i++) step(pl, { jump: i % 6 === 0 });
  assert.ok(pl.gliding && !pl.loose);
  step(pl, {}, 60);
  assert.ok(!pl.down); assert.ok(pl.dropped < CATCH.free);
});
