import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../game/vendor/three.min.js';

globalThis.location ??= { search: process.env.LITE ? '?lite' : '', hash: '' };
globalThis.Image ??= class {};
const { UW, uwSpace, buildUnderworld, uwGround } = await import('../game/src/underworld.js');
const { setUwSpace } = await import('../game/src/terrain.js');
const { groundAt, solidAt } = await import('../game/src/solids.js');
const { Player } = await import('../game/src/player.js');
const { LOOT, PAD, RISE, RUN, ZONES, ruinPoint, ruinSites } = await import('../game/src/ruins-plan.js');
const { Ruins } = await import('../game/src/ruins-view.js');
const { ROADS } = await import('../game/src/valley-alps.js');
const { SITES } = await import('../game/src/workshop.js');
const { valleySite } = await import('../game/src/valley-sites.js');

const scene = new THREE.Scene();
buildUnderworld(scene);
setUwSpace(uwSpace);
new Ruins(scene);
const sites = ruinSites();
const pl = new Player(scene, new THREE.Vector3(), []);
const p = pl.pos;
const name = (s) => s.index + ' ' + s.kind;
const place = (s, at) => {
  const q = ruinPoint(s, at);
  pl.safe.set(q.x, q.y, q.z);
  pl.respawn();
};
// Идти к местной точке; если впереди уступ — прыгать.
function go(s, [u, h, v], { jump = false, edge = -99, reach = 0.9 } = {}) {
  const q = ruinPoint(s, [u, h, v]);
  for (let i = 0; i < 300; i++) {
    const d = Math.hypot(p.x - q.x, p.z - q.z);
    if (d < reach && pl.grounded && Math.abs(p.y - q.y) < 0.5) return true;
    pl.hp = pl.st = 100;
    pl.update(1 / 30, { mx: 0, my: Math.min(1, d * 1.4), grab: false, sprint: jump, jump: jump && pl.grounded && (edge > -99 ? where(s).split(' ')[0] > edge : i % 12 === 6) }, Math.atan2(p.x - q.x, p.z - q.z));
  }
  return false;
}
const where = (s) => {
  const x = p.x - s.x, z = p.z - s.z, c = Math.cos(s.yaw), n = Math.sin(s.yaw);
  return [x * c - z * n, p.y - s.y, x * n + z * c].map((t) => +t.toFixed(2)).join(' ');
};

test('Мини-данжи нашли места на всех горах и на спуске, далеко друг от друга и рядом с дорогой', () => {
  assert.ok(sites.length >= 6, 'мест ' + sites.length);
  assert.equal(new Set(sites.map((s) => s.kind)).size, 4, 'видов меньше четырёх');
  for (const s of sites) {
    for (const o of sites) if (o !== s) assert.ok(Math.hypot(o.x - s.x, o.z - s.z) > 12, name(s));
    const road = Math.min(...ROADS.flatMap((r) => r.line.map((q) => Math.hypot(q[0] + UW.CX - s.x, q[2] + UW.CZ - s.z))));
    assert.ok(road < 24, name(s) + ' до дороги ' + road);
    for (let u = -PAD; u <= PAD; u += 0.5) for (let v = -PAD; v <= PAD; v += 0.5) {
      const q = ruinPoint(s, [u, 0, v]);
      assert.ok(uwGround(q.x, q.z) < s.y + 0.4, `${name(s)}: камень торчит из пола ${u} ${v}`);
    }
  }
});

test('Бочка и останки стоят на полу и не в стене', () => {
  for (const s of sites) for (const what of ['barrel', 'bones']) {
    const q = ruinPoint(s, LOOT[s.kind][what]);
    assert.ok(Math.abs(groundAt(q.x, q.z, q.y + 0.1) - q.y) < 0.1, `${name(s)} ${what}: опора ${groundAt(q.x, q.z, q.y + 0.1) - q.y}`);
    for (let a = 0; a < 6.3; a += 0.7) assert.ok(!solidAt(q.x + 0.5 * Math.cos(a), q.y + 0.6, q.z + 0.5 * Math.sin(a), 0, true), `${name(s)} ${what} в стене`);
  }
  const barrels = SITES.map((q, i) => ({ q, spot: valleySite(q), i })).filter((b) => b.q[4] !== undefined);
  assert.equal(barrels.length, ZONES.length);
  assert.equal(barrels.filter((b) => b.spot).length, sites.length);
});

const ROUTE = {
  tomb: [[[4.4, 0, 0]], [[2.2, 0, 0]], [[2, 0, -1.6]], [[-3.2, 0, -1.7]], [[2, 0, -1.4]], [[1.9, 0, 1.8]], [[-2.8, 0, 2.6]]],
  tower: [[[3, 0, 0]], [[0, 0, 0]], [[-2.7, 0, -1.3]], [[0.2, 0, 0]], [[0.5, 0, 2.05]], [[-3.7, 4, 2.05]], [[-3.3, 4, -0.7]]],
  camp: [[[3, 0, -2.4]], [[-2.4, 0, -2.4]], [[-3.4, 0, -2.8]], [[-2.8, 0, 2]], [[-4.8, 0, 1]], [[3.4, 0, 1], { jump: true, edge: -1.4 }]],
  bridge: [[[3.6, 0, 0]], [[-0.8, 0, 2.9]], [[3.3, 0, -1.6]], [[1.9, 0.8, -3.7], { jump: true, reach: 0.5 }], [[-0.2, 1.6, -3.6], { jump: true, reach: 0.5 }], [[-3.4, 2.6, -1], { jump: true }]],
};
test('Герой доходит от дороги до останков и до бочки в каждом данже', () => {
  for (const s of sites) {
    const foot = PAD + s.steps * RUN + 0.6;
    place(s, [foot, -s.steps * RISE + 0.6, 0]);
    for (let i = 0; i < 20; i++) pl.update(1 / 30, { mx: 0, my: 0 }, 0);
    for (const [to, how] of [[[5, 0, 0]], ...ROUTE[s.kind]]) assert.ok(go(s, to, how), `${name(s)}: не дошёл до ${to}, стоит в ${where(s)}`);
  }
});

test('Случайная беготня по данжам: не в камне, не под полом', () => {
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  for (const s of sites) for (let run = 0; run < 8; run++) {
    place(s, [2.6, 0, 0]);
    let yaw = rnd() * 6.28, act = 0, stuck = 0;
    for (let i = 0; i < 400; i++) {
      if (i % 18 === 0) { if (rnd() < 0.5) yaw = rnd() * 6.28; act = rnd(); }
      const old = p.clone(), from = where(s) + (pl.climbing ? ' лезет' : pl.mantle ? ' перелезает' : pl.grounded ? '' : ' летит');
      pl.hp = pl.st = 100;
      pl.update(1 / 30, { mx: 0, my: 1, sprint: run % 2 === 0, jump: act < 0.5 && i % 18 < 2, grab: act > 0.7 && i % 18 < 2 }, yaw);
      const x = p.x - s.x, z = p.z - s.z;
      if (Math.hypot(x, z) > 9) break;
      assert.ok(p.distanceTo(old) < 2.2, `${name(s)} рывок из ${from} в ${where(s)}`);
      stuck = !pl.mantle && solidAt(p.x, p.y + 0.9, p.z, -0.05, true) ? stuck + 1 : 0;
      assert.ok(stuck < 3, `${name(s)} в камне ${where(s)}`);
    }
  }
});
