// Прыжок на верхушке большого дерева и зелёные стебли: внутрь провалиться нельзя.
import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.location = { search: '', hash: '' };
globalThis.Image = class {};
const T = await import('../game/vendor/three.min.js');
const { UW, buildUnderworld, uwGround, uwSpace, meadow } = await import('../game/src/underworld.js');
const { setUwSpace } = await import('../game/src/terrain.js');
const { rockAt } = await import('../game/src/solids.js');
const { groveLayout, registerGrove } = await import('../game/src/grove.js');
const { thornLayout, registerThorns } = await import('../game/src/thorn-vines.js');
const { section, insideBole } = await import('../game/src/mother-tree.js');
const { Player } = await import('../game/src/player.js');
buildUnderworld(new T.Scene());
setUwSpace(uwSpace);
const grove = groveLayout(UW.CX, UW.CZ, uwGround);
registerGrove(grove);
const thorns = thornLayout(UW.CX, UW.CZ, uwGround, meadow, []);
registerThorns(thorns);
const player = new Player(new T.Scene(), new T.Vector3(), []), p = player.pos;
const put = (x, y, z) => { player.safe.set(x, y, z); player.respawn(); p.set(x, y, z); player.fallTop = y; };

test('Прыжок на верхушке ствола: герой приземляется на неё, а не внутрь дерева', () => {
  for (const [id, t] of grove.trees.entries()) for (let k = 0; k < 9; k++) for (const dt of [1 / 60, 1 / 30, 1 / 15]) {
    const c = section(t, t.height), top = t.y + t.height, a = k * 0.8, r = k ? c.r * 0.6 : 0;
    put(c.x + Math.cos(a) * r, top + 0.02, c.z + Math.sin(a) * r);
    for (let i = 0; i < 1.6 / dt; i++) player.update(dt, { mx: 0, my: 0, jump: i === 3 }, 0);
    assert.ok(player.grounded && p.y > top - 0.1, JSON.stringify([id, k, dt, p.y - top]));
  }
});

test('Быстрое падение вдоль расширяющегося ствола не уводит внутрь коры', () => {
  let n = 0;
  for (const t of grove.trees) for (let k = 0; k < 12; k++) {
    const a = k * 0.52, c = section(t, t.height * 0.7);
    put(c.x + Math.cos(a) * (c.r + 1.2), t.y + t.height * 0.7, c.z + Math.sin(a) * (c.r + 1.2));
    if (rockAt(p.x, p.z, p.y + 0.5)) continue;
    player.grounded = false; player.airT = 1; player.vel.y = -28; player.fallTop = p.y + 30;
    let inside = 0;
    for (let i = 0; i < 30 && !player.grounded; i++) {
      player.update(1 / 15, { mx: 0, my: 0 }, 0);
      inside = insideBole(t, p.x, p.z, p.y + 0.6) && p.y > t.y ? inside + 1 : 0;
      assert.ok(inside < 3, JSON.stringify([grove.trees.indexOf(t), k, p.y - t.y]));
    }
    n++;
  }
  assert.ok(n > 100, 'проверено ' + n);
});

test('Зелёные стебли твёрдые внутри по всей длине', () => {
  let n = 0;
  for (const { vines } of thorns) for (const { rings } of vines) for (let i = 1; i < rings.length; i++) {
    const [a, b] = [rings[i - 1], rings[i]];
    if (Math.min(a.r, b.r) < 0.25) continue;
    const [x, y, z] = [0, 1, 2].map((j) => (a.c[j] + b.c[j]) / 2);
    assert.ok(rockAt(x, z, y), JSON.stringify([x, y, z, a.r]));
    n++;
  }
  assert.ok(n > 800, 'проверено ' + n);
});
