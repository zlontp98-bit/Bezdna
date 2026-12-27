// Озеро у луча: в нём плавают и из него выходят в любую сторону, вокруг него ходят боты, в воде ничего не растёт и не строится.
import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.location = { search: '', hash: '' };
globalThis.Image = class {};
const T = await import('../game/vendor/three.min.js');
const { UW, buildUnderworld, uwGround, uwSpace, uwWalk, meadow, lakeLevel, nearLake } = await import('../game/src/underworld.js');
const { LAKE, lakeD } = await import('../game/src/valley-plan.js');
const { setUwSpace, waterAt } = await import('../game/src/terrain.js');
const { Player } = await import('../game/src/player.js');
const { groveLayout } = await import('../game/src/grove.js');
const { planValley } = await import('../game/src/valley-trees.js');
const { Nav } = await import('../game/src/bots/nav.js');
buildUnderworld(new T.Scene());
setUwSpace(uwSpace, lakeLevel);
const player = new Player(new T.Scene(), new T.Vector3(), []), p = player.pos, X = UW.CX + LAKE.x, Z = UW.CZ + LAKE.z, level = UW.Y0 + LAKE.y;

test('Вода есть только в озере, посередине глубоко, берег пологий', () => {
  assert.equal(waterAt(X, Z, level), level);
  assert.ok(waterAt(X + 60, Z, level) < -1e8);
  assert.ok(waterAt(X, Z, level + 200) < -1e8, 'в пещере над озером воды нет');
  assert.ok(level - uwGround(X + 4, Z - 6) > 2.5);
  for (let a = 0; a < 6.28; a += 0.1) for (let r = 15; r < 45; r++) {
    const x = LAKE.x + Math.cos(a) * r, z = LAKE.z + Math.sin(a) * r, d = lakeD(x, z), y = uwWalk(UW.CX + x, UW.CZ + z) - level;
    if (d > 0.6 && d < 9) assert.ok(y > -0.1, `суша ниже воды ${x} ${z} ${y}`);
  }
});
test('Герой плывёт и выходит на берег в любую сторону', () => {
  for (let a = 0; a < 6.28; a += 0.2) {
    if (a > 1.7 && a < 3) continue;   // в той стороне островок
    p.set(X + 5, level - 1, Z - 5); player.vel.set(0, 0, 0); player.fallTop = p.y; player.swimming = player.grounded = player.climbing = false; player.mantle = null;
    let swam = false, out = 0;
    for (let k = 0; k < 900 && !out; k++) {
      player.update(1 / 30, { mx: 0, my: 1, jump: false, grab: false, sprint: false }, Math.atan2(-Math.cos(a), -Math.sin(a)));
      swam ||= player.swimming;
      if (lakeD(p.x - UW.CX, p.z - UW.CZ) > 2.5) out = k;
    }
    assert.ok(swam && out, `сторона ${a.toFixed(1)}: плыл ${swam}, застрял ${(p.x - UW.CX).toFixed(1)} ${(p.z - UW.CZ).toFixed(1)} ${(p.y - level).toFixed(1)}`);
  }
});
test('В воде и у кромки не строят, деревья и находки туда не попадают', () => {
  for (let a = 0; a < 6.28; a += 0.2) for (const r of [0, 10, 20]) assert.ok(!meadow(X + Math.cos(a) * r, Z + Math.sin(a) * r));
  for (const o of Object.values(planValley(groveLayout(UW.CX, UW.CZ, uwGround))).flat()) assert.ok(!nearLake(o.x, o.z, 1.5));
});
test('Боты обходят озеро, а упавший в воду выбирается', () => {
  const nav = new Nav(new Map()), run = (a, b) => { const it = nav.path(...a, ...b); let q; while (!(q = it.next()).done); return q.value; };
  const way = run([X - 42, Z], [X + 42, Z]);
  assert.ok(way?.length > 60);
  for (const k of way) { const [x, , z] = nav.point(k); assert.ok(!nearLake(x, z), 'идёт по дну'); }
  assert.ok(run([X, Z - 4], [X + 42, Z]), 'со дна нет дороги');
});
