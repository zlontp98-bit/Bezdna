// Большое дерево у луча: за ствол можно схватиться везде, у корней и веток герой не срывается.
import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.location = { search: '', hash: '' };
globalThis.Image = class {};
const T = await import('../game/vendor/three.min.js');
const { UW, buildUnderworld, uwGround, uwSpace } = await import('../game/src/underworld.js');
const { setUwSpace } = await import('../game/src/terrain.js');
const { groundAt, solidObjectAt } = await import('../game/src/solids.js');
const { groveLayout, registerGrove } = await import('../game/src/grove.js');
const { section, radiusAt } = await import('../game/src/mother-tree.js');
const { Player } = await import('../game/src/player.js');
const scene = new T.Scene();
buildUnderworld(scene);
setUwSpace(uwSpace);
const grove = groveLayout(UW.CX, UW.CZ, uwGround);
registerGrove(grove);
const player = new Player(scene, new T.Vector3(), []), p = player.pos;
const tree = grove.trees[0];
const toTrunk = () => { const c = section(tree, Math.max(0, p.y - tree.y)); return Math.atan2(p.x - c.x, p.z - c.z); };

// Свободные места вплотную к коре, по всей высоте и вокруг ствола
const spots = [];
for (let h = 1.2; h < tree.height - 4; h += 2.2) for (let k = 0; k < 20; k++) {
  const a = (k / 20) * Math.PI * 2, ux = Math.cos(a), uz = Math.sin(a), y = tree.y + h, c = section(tree, h + 0.9);
  for (let e = 0.45; e < 1.1; e += 0.1) {
    const r = radiusAt(c, a) + e, x = c.x + ux * r, z = c.z + uz * r;
    if (groundAt(x, z, y) > y || solidObjectAt(x, y + 0.9, z) || solidObjectAt(x, y + 1.3, z)) continue;
    spots.push([x, y, z, ux, uz]);
    break;
  }
}
function jumpAt([x, y, z, ux, uz]) {
  player.safe.set(x, y, z);
  player.respawn();
  p.set(x, y, z);
  player.grounded = false; player.airT = 0.3; player.fallTop = y;
  player.vel.set(-ux * 2, 2, -uz * 2);
  for (let i = 0; i < 25; i++) {
    player.update(1 / 30, { mx: 0, my: 1, grab: i % 5 === 0 }, toTrunk());
    if (player.climbing || player.mantle || player.grounded) return true;
  }
  return false;
}
test('В прыжке герой хватается за ствол в любом месте', () => {
  assert.ok(spots.length > 900, 'мест ' + spots.length);
  const miss = spots.filter((s) => !jumpAt(s));
  assert.deepEqual(miss.map((s) => +(s[1] - tree.y).toFixed(1)), []);
});
test('Стоя на ветке у ствола герой хватается за кору на 29 и 56 м', () => {
  for (const [h, k] of [[29, 10], [29, 12], [29, 14], [56, 38], [56, 40]]) {
    const a = (k / 72) * Math.PI * 2 + tree.face - (3 * Math.PI) / 16, r = radiusAt(section(tree, h), a) + 0.8, c = section(tree, h);
    player.safe.set(c.x + Math.cos(a) * r, tree.y + h + 0.1, c.z + Math.sin(a) * r);
    player.respawn();
    let ok = false;
    for (let i = 0; i < 60 && !ok; i++) {
      player.update(1 / 30, { mx: 0, my: 1, grab: i > 12 && i % 8 === 0 }, toTrunk());
      ok = player.climbing;
    }
    assert.ok(ok, 'высота ' + h + ', место ' + k);
  }
});
test('Герой лезет вверх по стволу и не срывается у корней и веток', () => {
  const fell = [];
  for (const s of spots) {
    const [x, y, z, ux, uz] = s;
    player.safe.set(x, y, z);
    player.respawn();
    p.set(x, y, z);
    player.grounded = false; player.airT = 0.3; player.fallTop = y;
    if (!player.grab(-ux, -uz)) continue;
    for (let i = 0; i < 120; i++) {
      player.update(1 / 30, { mx: 0, my: 1 }, toTrunk());
      player.st = 100;
      if (player.grounded || player.mantle) break;
      if (!player.climbing) { fell.push(+(s[1] - tree.y).toFixed(1)); break; }
    }
  }
  assert.deepEqual(fell, []);
});
