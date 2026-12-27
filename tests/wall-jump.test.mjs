import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../game/vendor/three.min.js';

globalThis.location ??= { search: '', hash: '' };
globalThis.Image ??= class {};
const { Player } = await import('../game/src/player.js');
const { addBox } = await import('../game/src/solids.js');

const Y = 600, NO = { mx: 0, my: 0, jump: false, grab: false, sprint: false };
addBox(0, 0, 20, 20, 0, Y, Y - 5);          // пол
addBox(0, 0, 6, 6, 0, Y + 7, Y + 6.4);      // потолок
addBox(12, 0, 1, 1, 0, Y + 6, Y + 3);       // камень в воздухе
const hero = (x, y, z) => {
  const pl = new Player(new THREE.Group(), new THREE.Vector3(x, Y + y, z), []);
  pl.pos.set(x, Y + y, z); pl.grounded = false; pl.airT = 1;
  return pl;
};

test('Прыжок со стены под самым потолком не проносит сквозь него', () => {
  for (let y = 4.9; y <= 5.3; y += 0.02) {
    const pl = hero(0, y, 0);
    pl.vel.set(0, 7.5, 0);
    let top = 0;
    for (let i = 0; i < 40; i++) { pl.update(1 / 30, NO, 0); top = Math.max(top, pl.pos.y - Y); }
    assert.ok(top < 5.35, `с высоты ${y.toFixed(2)} поднялся на ${top}`);
  }
});

test('Из камня в воздухе выталкивает вбок, а не сразу на пол внизу', () => {
  const pl = hero(12, 2, 0);
  pl.pushOutOfWalls();
  assert.ok(Math.abs(pl.pos.x - 12) > 1 || Math.abs(pl.pos.z) > 1, 'остался в камне');
  assert.ok(Math.abs(pl.pos.y - Y - 2) < 0.01, 'высота ' + (pl.pos.y - Y));
});
