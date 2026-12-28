// Уступы вокруг луга берутся руками: прыжками на них не забраться.
import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.location = { search: '', hash: '' };
globalThis.Image = class {};
const T = await import('../game/vendor/three.min.js');
const { UW, buildUnderworld, uwGround, uwSpace } = await import('../game/src/underworld.js');
const { setUwSpace } = await import('../game/src/terrain.js');
const { Player } = await import('../game/src/player.js');
const scene = new T.Scene();
buildUnderworld(scene);
setUwSpace(uwSpace);
const player = new Player(scene, new T.Vector3(), []), p = player.pos;
const h = (r, a) => uwGround(UW.CX + Math.cos(a) * r, UW.CZ + Math.sin(a) * r) - UW.Y0;

// Стенки: на 7 м вперёд земля поднимается на 8–14 м, снизу и сверху ровно, глыб рядом нет.
const walls = [];
for (let a = 0; a < Math.PI * 2; a += 0.045) for (let r = 150; r < 262; r++) {
  const up = h(r + 7, a) - h(r, a);
  if (up < 8 || up > 14 || Math.abs(h(r, a) - h(r - 3, a)) > 1 || Math.abs(h(r + 10, a) - h(r + 7, a)) > 1) continue;
  // глыба рядом ломает стенку: по сторонам она должна идти так же
  if ([-2, 2].some((s) => [0, 3, 7, 10].some((d) => Math.abs(h(r + d, a + s / r) - h(r + d, a)) > 4))) continue;
  walls.push([r, a]);
  r += 8;
}
function climb([r, a], input) {
  const x = UW.CX + Math.cos(a) * (r - 2), z = UW.CZ + Math.sin(a) * (r - 2);
  player.safe.set(x, uwGround(x, z), z);
  player.respawn();
  const y0 = p.y, goal = h(r + 7, a) + UW.Y0 - y0;   // старт бывает выше подножия
  let top = y0, hop = 0;
  for (let k = 0; k < 450 && top - y0 < goal - 0.6; k++) {
    const held = player.climbing || player.mantle;
    player.update(1 / 30, { mx: 0, my: 1, grab: false, sprint: false, ...input(k) }, Math.atan2(-Math.cos(a), -Math.sin(a)));
    if (p.y > top) { if (!held && !player.climbing) hop += p.y - top; top = p.y; }
  }
  return { done: top - y0 >= goal - 0.6, hop, goal };
}
test('Уступы долины: стик вверх — герой хватается сам и вылезает наверх', () => {
  assert.ok(walls.length > 40, 'стенок ' + walls.length);
  for (const w of walls) assert.ok(climb(w, () => ({ jump: false })).done, JSON.stringify(w));
});
test('Уступы долины: прыжками можно взять только первые метры', () => {
  for (const w of walls) {
    const { hop, goal } = climb(w, (k) => ({ jump: k % 4 === 0 && !player.climbing }));
    assert.ok(hop < 4, JSON.stringify([w, hop, goal]));
  }
});
test('Долина: сорвался в щели внутри скалы — остаётся в долине, а не на поверхности', () => {
  let n = 0;
  for (let a = 0; a < 6.28; a += 0.05) for (const r of [270, 300, 330]) {
    const x = UW.CX + Math.cos(a) * r, z = UW.CZ + Math.sin(a) * r, y = uwGround(x, z);
    if (uwSpace(x, z, y - 6) !== null || uwSpace(x, z, y + 0.1) === null) continue;   // нужна сплошная скала под ногами
    player.safe.set(x, y, z);
    player.respawn();
    player.update(1 / 30, { mx: 0, my: 0 }, 0);
    p.y = y - 6; player.grounded = false; player.climbing = false;
    for (let k = 0; k < 30; k++) player.update(1 / 30, { mx: 0, my: 0 }, 0);
    assert.ok(p.y < -300, JSON.stringify([r, a, p.y]));
    n++;
  }
  assert.ok(n > 50, 'проверено ' + n);
});
