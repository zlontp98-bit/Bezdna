// Утёсы, большие мосты и лианы у луча (valley-alps.js): стена закрыта до свода, по лианам и мостам герой поднимается сам
import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.location = { search: '', hash: '' };
globalThis.Image = class {};
const T = await import('../game/vendor/three.min.js');
const { UW, buildUnderworld, uwGround, uwSpace, uwInside, uwReach, lakeLevel } = await import('../game/src/underworld.js');
const { setUwSpace } = await import('../game/src/terrain.js');
const { Player } = await import('../game/src/player.js');
const { hangLayout, registerThorns } = await import('../game/src/thorn-vines.js');
const { ROADS } = await import('../game/src/valley-alps.js');
const scene = new T.Scene();
buildUnderworld(scene);
setUwSpace(uwSpace, lakeLevel);
registerThorns(hangLayout(UW.CX, UW.Y0, UW.CZ, UW.hangs));
const { cos, sin, PI } = Math;

test('У стены зала нет ровной площадки под самым сводом', () => {
  let open = 0;
  for (let a = 0; a < 2 * PI; a += 0.02) for (let r = 474; r < 520; r += 6) {
    const x = UW.CX + cos(a) * r, z = UW.CZ + sin(a) * r;
    if (Math.abs(a - PI) < 0.1) continue;   // здесь выход из туннеля
    for (let y = 186; y < 215; y += 3) if (uwInside(x, z, UW.Y0 + y) && uwSpace(x, z, UW.Y0 + y) != null) open++;
  }
  assert.equal(open, 0);
});

test('По каждой лиане герой влезает на полку', () => {
  assert.ok(UW.hangs.length >= 25, 'лиан ' + UW.hangs.length);
  const bad = [];
  UW.hangs.forEach((h, i) => {
    const at = (r, s) => [UW.CX + h.x + h.u * r - h.v * s, UW.CZ + h.z + h.v * r + h.u * s];
    let up = false;
    for (const s of [0, 0.6, -0.6]) {
      if (up) break;
      const [x, z] = at(h.d + 2, s), a = new Player(scene, new T.Vector3(x, uwGround(x, z), z), []), p = a.pos;
      a.safe.set(x, uwGround(x, z), z); a.respawn();
      for (let t = 0; t < 30 * 40 && !up; t++) {
        a.update(1 / 30, { mx: 0, my: 1, grab: !a.climbing && a.canGrab && t % 10 === 5, jump: false, sprint: false }, Math.atan2(h.u, h.v));   // идёт прямо к скале
        up = p.y - UW.Y0 > h.lip - 0.6 && a.grounded;
      }
    }
    if (!up) bad.push(i);
  });
  assert.deepEqual(bad, []);
});

test('Большие мосты: герой проходит от террасы до стены зала', () => {
  const spans = UW.alps.filter((o) => o.kind === 'span');
  assert.equal(spans.length, 3);
  for (const { path } of spans) {
    const pts = path.slice(3, -5).map(([x, , z]) => [UW.CX + x, UW.CZ + z]), a = new Player(scene, new T.Vector3(), []), p = a.pos;
    a.safe.set(pts[0][0], uwGround(...pts[0]), pts[0][1]); a.respawn();
    let i = 1, idle = 0;
    for (let t = 0; t < 30 * 200 && i < pts.length; t++) {
      const [x, z] = pts[i], dx = x - p.x, dz = z - p.z, rest = a.grounded && a.st < 40;
      if (Math.hypot(dx, dz) < 2) { i++; idle = 0; continue; }
      idle++;
      a.update(1 / 30, { mx: 0, my: rest ? 0 : 1, grab: !a.climbing && a.canGrab && idle % 20 === 10 && idle > 30, jump: idle % 40 === 39 && !a.climbing, sprint: false }, Math.atan2(-dx, -dz));
    }
    assert.equal(i, pts.length, JSON.stringify([p.x - UW.CX, p.y - UW.Y0, p.z - UW.CZ].map(Math.round)));
  }
});

test('До верха каждой дороги можно дойти с поляны', () => {
  for (const r of ROADS) for (const [x, , z] of [r.line[4], r.line.at(-4)]) assert.ok([-2, 0, 2].some((d) => uwReach(UW.CX + x + d, UW.CZ + z)), `${x | 0} ${z | 0}`);
});
