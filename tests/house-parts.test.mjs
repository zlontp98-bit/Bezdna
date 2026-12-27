import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../game/vendor/three.min.js';
import * as B from '../game/src/build/engine.js';
import { World } from '../game/src/world.js';
import { Inventory } from '../game/src/inventory.js';

// Детали домов по образцу Rust: куда встают, что держат, можно ли по ним ходить
globalThis.location ??= { search: '', hash: '' };
globalThis.Image ??= class {};
const { Base, pieceSolids } = await import('../game/src/base.js');
const { Player } = await import('../game/src/player.js');
const { addBox, removeSolid } = await import('../game/src/solids.js');

const env = { ground: () => 0.5, me: 'a' };
let next = 0;
// поставить деталь t в место, ближайшее к (x, y, z)
function put(all, t, x, y, z, rot = 0) {
  const s = B.sockets(t, all, rot).filter((q) => !B.occupied(q, all)).sort((a, b) => Math.hypot(a.x - x, a.y - y, a.z - z) - Math.hypot(b.x - x, b.y - y, b.z - z))[0];
  assert.ok(s && Math.hypot(s.x - x, s.y - y, s.z - z) < 0.6, `${t}: нет места у ${x}, ${y}, ${z}`);
  const p = { t, g: 1, x: s.x, y: s.y, z: s.z, r: s.r, id: 'n' + next++, by: 'a' };
  assert.equal(B.check(p, all, B.stability(all), env), '', t);
  if (t === 'hatch') p.door = { open: true };
  all.push(p);
  return p;
}
const start = () => [{ id: 'f', t: 'fnd', g: 1, x: 0, y: 1, z: 0, r: 0, by: 'a' }];
const box4 = (all, t = 'wall', y = 1) => { for (const [x, z] of [[0, 1.5], [0, -1.5], [1.5, 0], [-1.5, 0]]) put(all, t, x, y, z); };

test('Полстены приподнимают крышу и пол, на перила ничего не поставить', () => {
  const all = start();
  box4(all); box4(all, 'half', 4);
  const roof = put(all, 'roof', 0, 5.5, 0);
  assert.equal(roof.y, 5.5);
  const low = start(); box4(low, 'low');
  assert.equal(B.sockets('floor', low).length, 0);
  // половина на половину — обычная стена
  const two = start(); put(two, 'half', 0, 1, 1.5); put(two, 'half', 0, 2.5, 1.5);
  assert.ok(B.occupied({ t: 'wall', x: 0, y: 1, z: 1.5, r: 0 }, two));
});

test('Треугольники стыкуются с квадратами и друг с другом: шесть треугольников — круг', () => {
  const all = start(), t = put(all, 'tfnd', 0, 1, 1.5 + B.TR);
  assert.ok(B.edgeOf(t, 0, 1.5));
  for (const e of B.edges(t).slice(1)) put(all, 'wall', e.x, 1, e.z);
  put(all, 'wall', 0, 1, 1.5);
  put(all, 'tfloor', t.x, 4, t.z);
  const top = put(all.filter((p) => p.t !== 'tfloor'), 'troof', t.x, 4, t.z);
  assert.ok(B.edgeOf(top, 0, 1.5));
  const ring = [{ id: 't', t: 'tfnd', g: 1, x: 0, y: 1, z: 0, r: 0, by: 'a' }];
  const [cx, cz] = B.corners(ring[0])[2];
  for (let i = 0; i < 5; i++) {
    const last = ring.at(-1), s = B.sockets('tfnd', [last]).filter((q) => B.corners(q).some(([x, z]) => Math.hypot(x - cx, z - cz) < 0.01) && !B.occupied(q, ring))[0];
    assert.ok(s, 'сектор ' + i);
    ring.push({ ...s, id: 'r' + i });
  }
  assert.ok(B.sockets('tfnd', ring).every((q) => !B.corners(q).some(([x, z]) => Math.hypot(x - cx, z - cz) < 0.01) || B.occupied(q, ring)), 'круг замкнут');
  assert.ok(B.occupied({ t: 'fnd', x: 1, y: 1, z: 1, r: 0.3 }, ring), 'на занятое место не встать');
});

test('Ступени держатся на фундаменте, скат продолжается скатом', () => {
  const all = start(), s = put(all, 'steps', 0, 1, -3);
  assert.deepEqual(B.collapseAfter(all, ['f']).map((p) => p.id), [s.id]);
  box4(all);
  const a = put(all, 'roof', 0, 4, 0), c = B.sockets('roof', [a]).find((q) => Math.abs(q.y - 5.5) < 0.01);
  assert.ok(c && B.stabilityOf(c, all, B.stability(all)) >= B.MIN_STAB);
});

test('Железо: третья ступень, четыре заряда, топор не берёт', () => {
  const mem = new Map(), store = { get: (k, d) => mem.get(k) ?? d, set: (k, v) => mem.set(k, v) }, world = new World(store, new Inventory(store)), log = [];
  world.on((e) => log.push(e));
  world.auth.base = { next: 9, pieces: [{ ...start()[0], by: world.me }, { id: 'w', t: 'wall', g: 2, x: 0, y: 1, z: 1.5, r: 0, by: world.me, at: 0 }] };
  world.send({ type: 'bUpgrade', id: 'w', g: 4 });
  assert.equal(log.length, 0);
  world.send({ type: 'bUpgrade', id: 'w', g: 3 });
  assert.equal(log.at(-1).piece.g, 3); assert.deepEqual(log.at(-1).cost, { metal: 5 });
  const w = log.at(-1).piece;
  assert.equal(B.hitDamage(w, 'body', 'axe'), 0);
  assert.equal(Math.ceil(B.partMax(w, 'body') / 275), 4);
  // Сердце, замок и решётка — готовые вещи из сумки
  world.auth.buildEnv = { ground: () => 0.5 };
  world.send({ type: 'bPlace', item: true, p: { t: 'heart', x: 0, y: 1, z: 0, r: 0 } });
  assert.deepEqual(log.at(-1).cost, { heart: 1 });
  world.send({ type: 'bDemolish', id: log.at(-1).piece.id });
  assert.deepEqual(log.at(-1).refund, { heart: 1 });
  world.send({ type: 'bPlace', item: true, p: { t: 'wall', x: 1.5, y: 1, z: 0, r: Math.PI / 2 } });
  assert.deepEqual(log.at(-1).cost, { log: 3 }, 'деталь стены вещью не бывает');
});

const Y = 700, NO = { mx: 0, my: 0, jump: false, grab: false, sprint: false };
addBox(0, 0, 40, 40, 0, Y, Y - 5);
// пройти по точкам: true, если дошёл до всех
function walk(pieces, from, points) {
  const solids = pieces.flatMap((p) => { const l = pieceSolids({ ...p, y: p.y + Y }, () => Y); for (const s of l) s.base = true; return l; });
  const pl = new Player(new THREE.Group(), new THREE.Vector3(from[0], Y + from[1], from[2]), []);
  pl.pos.set(from[0], Y + from[1], from[2]); pl.grounded = true;
  let fail = '';
  try {
    for (const [x, y, z] of points) {
      let t = 0;
      for (; t < 240; t++) {
        const dx = x - pl.pos.x, dz = z - pl.pos.z, d = Math.hypot(dx, dz);
        if (d < 0.18) break;
        const yaw = Math.atan2(-dx, -dz), k = Math.min(1, d * 1.5);
        pl.update(1 / 30, { ...NO, my: k * 0.7 }, yaw);
      }
      for (let i = 0; pl.mantle && i < 30; i++) pl.update(1 / 30, NO, 0);
      // по винтовой можно срезать ступеньку-другую вверх
      if (t === 240 || pl.pos.y - Y - y < -0.35 || pl.pos.y - Y - y > (z === points.at(-1)[2] ? 0.35 : 0.8)) { fail = `не дошёл до ${[x, y, z]}: ${[pl.pos.x, pl.pos.y - Y, pl.pos.z].map((v) => v.toFixed(2))}`; break; }
    }
  } finally { for (const s of solids) removeSolid(s); }
  return fail;
}
test('По лестницам, ступеням и через люк можно пройти вверх и вниз', () => {
  const base = [{ t: 'fnd', x: 0, y: 1, z: 0, r: 0, g: 1 }, { t: 'fnd', x: 0, y: 1, z: -3, r: 0, g: 1 }, { t: 'floor', x: 0, y: 4, z: -3, r: 0, g: 1 }];
  const ways = {
    hatch: [[{ t: 'hatch', x: 0, y: 4, z: 0, r: 0, g: 1, door: { open: true } }], [[0.83, 1, -1.7], [0.83, 4, 0.95], [-0.6, 4, 0.95], [-0.6, 4, -2.5]]],
    ustairs: [[{ t: 'ustairs', x: 0, y: 1, z: 0, r: 0, g: 1 }], [[-0.68, 1, -1.8], [-0.68, 2.5, 0.95], [0.68, 2.5, 0.95], [0.68, 4, -1.9]]],
    spiral: [[{ t: 'spiral', x: 0, y: 1, z: 0, r: 0, g: 1 }], [...Array.from({ length: 12 }, (_, i) => { const a = Math.PI + (i + 0.5) * Math.PI / 6; return [Math.sin(a) * 0.85, 1 + (i + 1) / 4, Math.cos(a) * 0.85]; }), [0.3, 4, -2.2]]],
  };
  for (const [name, [parts, points]] of Object.entries(ways)) {
    assert.equal(walk([...base, ...parts], [points[0][0], 1, -2.4], points), '', name + ' вверх');
    const back = [...points].reverse(), [x, , z] = back[0];
    assert.equal(walk([...base, ...parts], [x, 4, z], back.slice(1)), '', name + ' вниз');
  }
  const st = [{ t: 'fnd', x: 0, y: 1.6, z: 0, r: 0, g: 1 }, { t: 'steps', x: 0, y: 1.6, z: -3, r: Math.PI, g: 1 }];
  assert.equal(walk(st, [0, 0, -5], [[0, 1.6, 0], [0, 0, -5]]), '', 'ступени');
  // закрытый люк не пускает
  assert.notEqual(walk([...base, { ...ways.hatch[0][0], door: { open: false } }], [0.83, 1, -2.4], ways.hatch[1]), '');
});
test('Арка пропускает, перила и полстены — нет', () => {
  const f = { t: 'fnd', x: 0, y: 1, z: 0, r: 0, g: 1 }, f2 = { ...f, z: -3 };
  const go = (t) => walk([f, f2, { t, x: 0, y: 1, z: -1.5, r: 0, g: 1 }], [0.8, 1, -3], [[0.8, 1, 0]]);
  assert.equal(go('arch'), ''); assert.notEqual(go('low'), ''); assert.notEqual(go('half'), '');
});

test('Герой у двери: кнопка открывает её, куда бы ни падал прицел по высоте; от двери и вдоль стены — нет', () => {
  const door = { id: 'd', t: 'doorway', x: 0, y: 1, z: -1.5, r: 0, g: 1, door: { open: false } }, base = { pieces: new Map([['d', door]]) };
  const at = (z, dx, dy, dz, x = 0, r = 0) => {
    const [px, pz] = B.rot(x, z, r), [vx, vz] = B.rot(dx, dz, r), [qx, qz] = B.rot(0, -1.5, r);
    Object.assign(door, { x: qx, z: qz, r });
    // камера в 3 м за спиной
    return Base.prototype.facedDoor.call(base, { x: px, y: 1, z: pz }, { x: px - vx * 3, y: 3, z: pz - vz * 3 }, { x: vx, y: dy, z: vz })?.id;
  };
  for (const r of [0, Math.PI / 2, 2.1]) {
    assert.equal(at(0, 0, -0.5, -1, 0, r), 'd', 'изнутри'); assert.equal(at(-3, 0, 0.4, 1, 0, r), 'd', 'снаружи');
    assert.equal(at(0, 0, 0, 1, 0, r), undefined, 'спиной'); assert.equal(at(0, 1, 0, -0.05, 0, r), undefined, 'вдоль стены');
    assert.equal(at(0, 0, 0, -1, 1.3, r), undefined, 'в стену рядом с дверью');
  }
});
