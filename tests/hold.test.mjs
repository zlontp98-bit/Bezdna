import test from 'node:test';
import assert from 'node:assert/strict';
import { Hold, OPEN_S, RING_R, openable, ringPlace } from '../game/src/hold.js';

const box = { id: 'a', x: 0, z: 0, s: 1 };
// держим кнопку n кадров по 0,05 с, сколько раз открылось
const press = (h, n, b = box) => { let c = 0; for (let i = 0; i < n; i++) c += h.update(0.05, true, i === 0, b); return c; };

test('Кружок: открывается только полным и один раз за нажатие', () => {
  const h = new Hold();
  assert.equal(press(h, 15), 0);
  assert.ok(h.k > 0.7);
  h.update(0.05, false, false, box);
  assert.equal(h.k, 0);                // отпустил раньше — сначала
  assert.equal(press(h, 60), 1);       // держит дальше — второй раз не открывает
});

test('Кружок: сброс, если отошёл или цель другая; чужое удержание не считается', () => {
  const h = new Hold();
  press(h, 15);
  h.update(0.05, true, false, null);
  assert.equal(h.k, 0);
  press(h, 15);
  h.update(0.05, true, false, { ...box, id: 'b' });
  assert.equal(h.k, 0);
  for (let i = 0; i < 60; i++) assert.equal(h.update(0.05, true, false, box), false);
});

test('Кружок нужен сундукам и рюкзакам, а спальнику, печи и пустому рюкзаку нет', () => {
  const spot = { id: 9, kind: 'stash', x: 0, z: 0 };
  const g = (o, mine = true) => ({ campView: { target: o, spot }, survival: { isMine: () => mine } });
  const kind = (k, mine) => openable('camp', g({ id: 1, kind: k, x: 1, z: 2 }, mine))?.s;
  assert.deepEqual([kind('stash'), kind('stash', false), kind('lostpack'), kind('cargo')], [OPEN_S.own, OPEN_S.box, OPEN_S.pack, OPEN_S.own]);
  assert.deepEqual(['bedroll', 'furnace', 'bench', 'campfire'].map((k) => kind(k)), [undefined, undefined, undefined, undefined]);
  assert.equal(openable('camp', g(spot)), null);     // сундук ещё в руках, его ставят
  const starter = { remTarget: { id: 'x', bx: 1, bz: 1 }, S: { rem: {} } };
  assert.equal(openable('remains', { starter }).s, OPEN_S.pack);
  starter.S.rem.x = { ready: 5 };
  assert.equal(openable('remains', { starter }), null);
  assert.equal(openable('door', {}), null);
});

test('Кружок держится вещи, не заходит на героя и не прыгает', () => {
  const hero = { x: 400, top: 180, bottom: 260, w: 25 }, W = 844, H = 390;
  let last = null;
  for (let x = 300; x <= 500; x += 1) {         // вещь проходит за спиной героя
    const [rx, ry] = ringPlace({ x, y: 200 }, hero, 1, W, H);
    assert.ok(rx - RING_R > hero.x + hero.w, 'налез на героя');
    assert.equal(ry, 200);
    if (last !== null) assert.ok(Math.abs(rx - last) <= 1, 'прыжок');
    last = rx;
  }
  assert.deepEqual(ringPlace({ x: 120, y: 200 }, hero, -1, W, H), [120, 200]);
  assert.deepEqual(ringPlace({ x: 400, y: 90 }, hero, 1, W, H), [400, 90]);   // вещь выше героя
  assert.deepEqual(ringPlace({ x: 400, y: 200 }, null, 1, W, H), [400, 200]); // от первого лица
});
