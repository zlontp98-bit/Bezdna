import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../game/vendor/three.min.js';
import * as B from '../game/src/build/engine.js';

// Залезть на дом снаружи: стены, окна, крыша; внутрь закрытого дома так не попасть
globalThis.location ??= { search: "", hash: "" };
globalThis.Image ??= class {};
const { pieceSolids } = await import('../game/src/base.js');
const { Player } = await import('../game/src/player.js');
const { addBox, groundAt, removeSolid } = await import('../game/src/solids.js');

const Y = 600, Q = Math.PI / 2, NO = { mx: 0, my: 0, jump: false, grab: false, sprint: false };
const ground = () => Y;
addBox(0, 0, 40, 40, 0, Y, Y - 5);   // ровная площадка высоко над землёй
const at = (t, x, y, z, r = 0, more = {}) => ({ id: t + x + y + z, t, g: 1, x, y: Y + y, z, r, ...more });
// Дом в одну клетку: фундамент 1 м, этаж 3 м; front — что стоит спереди (z = −1.5)
const house = (front = [at('wall', 0, 1, -1.5)], up = [at('floor', 0, 4, 0)]) =>
  [at('fnd', 0, 1, 0), at('wall', 0, 1, 1.5), at('wall', 1.5, 1, 0, Q), at('wall', -1.5, 1, 0, Q), ...front, ...up];
function play(pieces, x, y, z, facing, steps, top = 3.5) {
  const solids = pieces.flatMap((p) => { const l = pieceSolids(p, ground); for (const s of l) s.base = true; return l; });
  const pl = new Player(new THREE.Group(), new THREE.Vector3(x, Y + y, z), []);
  pl.pos.set(x, Y + y, z); pl.facing = facing; pl.grounded = true;
  const log = [];
  try {
    for (const [sec, inp, yaw = facing + Math.PI] of steps) for (let t = 0; t < sec * 30; t++) {
      if (inp.my > 0 && pl.grounded && pl.pos.y > Y + top) break;   // залез — отпускаем стик
      pl.update(1 / 30, { ...NO, ...inp, grab: !!inp.grab && t === 0, jump: !!inp.jump && t === 0 }, yaw);
      log.push([pl.pos.x, pl.pos.y - Y, pl.pos.z]);
    }
  } finally { for (const s of solids) removeSolid(s); }
  return { pl, log, y: pl.pos.y - Y };
}
const UP = [[0.2, { grab: true }], [5, { my: 1 }], [0.7, {}]];

test('На дом залезают по стене, по окну и по закрытой двери', () => {
  for (const [name, front] of Object.entries({
    стена: [at('wall', 0, 1, -1.5)], окно: [at('window', 0, 1, -1.5)], решётка: [at('window', 0, 1, -1.5, 0, { bars: 1 })],
    дверь: [at('doorway', 0, 1, -1.5, 0, { door: { open: false } })],
  })) {
    const r = play(house(front), 0, 0, -2.1, 0, UP);
    assert.ok(Math.abs(r.y - 4) < 0.1, `${name}: высота ${r.y}`); assert.ok(r.pl.grounded, name);
    assert.ok(r.log.every(([, y, z]) => y > 3 || z < -1.5), name + ': прошёл сквозь стену');
  }
});

test('Фундамент любой высоты над землёй не мешает', () => {
  for (const h of [0.3, 0.5, 0.65, 0.7, 0.75, 0.8, 0.9, 1.2, 1.6]) {
    const r = play([at('fnd', 0, h, 0), at('wall', 0, h, -1.5), at('wall', 0, h, 1.5), at('wall', 1.5, h, 0, Q), at('wall', -1.5, h, 0, Q), at('floor', 0, h + 3, 0)], 0, 0, -2.2, 0, UP, h + 2.5);
    assert.ok(Math.abs(r.y - h - 3) < 0.1, `фундамент ${h}: высота ${r.y}`);
  }
});

test('Два этажа и скат крыши', () => {
  const two = [at('floor', 0, 4, 0), at('wall', 0, 4, -1.5), at('wall', 0, 4, 1.5), at('wall', 1.5, 4, 0, Q), at('wall', -1.5, 4, 0, Q), at('floor', 0, 7, 0)];
  assert.ok(Math.abs(play(house(undefined, two), 0, 0, -2.1, 0, [UP[0], [7, { my: 1 }], UP[2]], 6.5).y - 7) < 0.1);
  for (const r of [0, Q, 2 * Q, 3 * Q]) { const y = play(house(undefined, [at('roof', 0, 4, 0, r)]), 0, 0, -2.1, 0, UP).y; assert.ok(y > 4.1 && y < 5.8, `крыша ${r}: ${y}`); }
});

test('Изнутри сквозь потолок не вылезти, а в доме без крыши встаёшь на стену', () => {
  const r = play(house(), 0, 1, -0.7, Math.PI, UP);
  assert.ok(r.log.every(([x, y, z]) => y < 3 && z > -1.5 && Math.abs(x) < 1.5), 'вышел наружу');
  assert.ok(play(house(undefined, []), 0, 0, -2.1, 0, UP).log.some(([, y]) => Math.abs(y - 4) < 0.05));
});

test('С крыши можно повиснуть и слезть', () => {
  const r = play(house(), 0, 4, -1.2, Math.PI, [[0.1, { grab: true }], [0.4, {}], [4, { my: -1 }]]);
  assert.ok(r.log[8][1] < 3 && r.log[8][1] > 2, 'повис на ' + r.log[8][1]);
  assert.ok(r.y < 0.1 && r.pl.grounded && r.pl.pos.z < -1.5, `${r.y}`);
});

test('Сама стена дома не хватает: пока жмёшь на неё стиком, герой стоит', () => {
  const r = play(house(), 0, 0, -2.1, 0, [[2, { my: 1 }]]);
  assert.ok(!r.pl.climbing && r.y < 0.1);
});
