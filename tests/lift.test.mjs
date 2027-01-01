import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../game/src/lift-plan.js';
import * as P from '../game/src/station-plan.js';
import { Train, carFloor, RUN } from '../game/src/train.js';

test('Кольцо замкнуто, поезд едет ровно, под рельсами и на тропах есть пол', () => {
  assert.ok(Math.hypot(P.RING.end[0] - P.HALL.x, P.RING.end[1] - P.HALL.z - P.HALL.half) < 0.1, 'концы кольца сошлись');
  let prev = null;
  for (let s = 0; s <= P.RING.total; s += 0.5) {
    const { p } = P.railAt(s), [cx, , cz] = P.ringAt(s, 2), { u, lz, lx, s: at } = P.nearRing(cx, cz);
    assert.ok(Math.abs(lx - 2) < 0.01 && Math.abs(P.wrap(at - s + 9) - 9) < 0.02, 'место на кольце ' + s);
    if (prev) assert.ok(Math.hypot(p[0] - prev[0], p[1] - prev[1], p[2] - prev[2]) < 0.75, 'рывок на ' + s);
    prev = p;
    const f = P.stationFloor(p[0], p[2], p[1] + 0.3);
    assert.ok(f !== undefined && f < p[1] + 0.1 && f > p[1] - 0.45, `пол под рельсами на ${s}: ${f}`);
    if (u.type !== 'hall') for (const e of [-1, 1]) { const q = P.ringAt(s, e * (5.4 + P.flare(u, lz))); assert.equal(P.stationFloor(q[0], q[2], P.RAIL_Y + 0.9), P.RAIL_Y + 0.62, `тропа на ${s}`); }
  }
});

test('По каждому ходу можно пройти от ворот до кольца: ступени не выше шага', () => {
  for (const A of P.ADITS) {
    const q = P.STOPS[A.stop], pts = []; let y = P.GATES.find((g) => g.id === A.id).y;
    for (let s = 1; s < A.length; s += 0.25) { const p = P.aditAt(A, s).p; pts.push([p[0], p[2]]); }
    for (let lx = 10.6; lx > 5; lx -= 0.2) { const p = P.ringAt(q.door, lx); pts.push([p[0], p[2]]); }
    for (const [x, z] of pts) { const f = P.stationFloor(x, z, y + 0.3); assert.ok(f !== undefined && Math.abs(f - y) < 0.45, `${A.id} ${x} ${z}: ${f} после ${y}`); y = f; }
    assert.equal(y, P.RAIL_Y + 0.62);
  }
});

test('Залы закрыты породой, ходы между ними открыты, ступени не выше шага', () => {
  const H = P.HALL, room = P.LIFT_ROOM;
  assert.equal(P.stationFloor(L.X, L.Z, L.ST), L.ST);
  for (const [x, z] of [[room.x + room.r + 0.5, room.z], [room.x, room.z - room.r - 0.5], [H.x + 15, -60], [H.x - 15, -40], [P.SHAFT.x, P.SHAFT.z + 9.2]]) assert.equal(P.stationFloor(x, z, L.ST), undefined, `${x} ${z}`);
  assert.equal(P.stationFloor(L.X, L.Z, -100), undefined);
  for (let x = 123; x < 160; x += 0.25) if (Math.abs(x - P.SHAFT.x) > 6) assert.equal(P.stationFloor(x, P.SHAFT.z, L.ST), P.Y0, 'ход на ' + x);
  // лестница-спираль: снизу доверху на жилой этаж
  let y = P.Y0;
  for (let i = 0; i <= 200; i++) {
    const a = P.STAIR.a0 + i / 200 * P.STAIR.turn, f = P.stationFloor(P.SHAFT.x + Math.cos(a) * 4.5, P.SHAFT.z + Math.sin(a) * 4.5, y + 0.1);
    assert.ok(f !== undefined && Math.abs(f - y) < 0.5, 'ступень ' + i); y = f;
  }
  assert.ok(Math.abs(y - P.YUP) < 0.01);
  assert.equal(P.stationFloor(P.LIVE.x, P.LIVE.z, P.YUP + 0.1), P.YUP);
  // ступени с платформы к рельсам на обоих концах
  for (const e of [-1, 1]) for (let q = 35, h = P.Y0; q < 41; q += 0.1) { const f = P.stationFloor(H.x + 0.5, H.z - e * q, h + 0.1); assert.ok(h - f < 0.3 && h - f > -0.01, 'сход ' + q); h = f; }
  // лестница с кромки на галерею и шляпки вокруг столба на мост
  for (const e of [-1, 1]) { let h = P.Y0; for (let z = P.FLIGHT.z0 - 0.5; z < P.FLIGHT.z1 + 0.6; z += 0.1) { const f = P.stationFloor(H.x + e * 13, H.z - z, h + 0.1); assert.ok(f !== undefined && Math.abs(f - h) < 0.3, `лестница ${e} ${z}`); h = f; } assert.equal(h, P.Y0 + H.up); }
  for (const q of P.SPIRAL) { let h = P.Y0; for (let i = 0; i < 27; i++) { const a = -q.d * Math.PI / 2 - (1 - (i + 1) / 27) * Math.PI * 2 * 0.985, f = P.stationFloor(H.x - Math.cos(a) * 1.95, H.z - q.z - Math.sin(a) * 1.95, h + 0.1); assert.ok(f !== undefined && Math.abs(f - h) < 0.5, `столб ${q.z} ${i}: ${f}`); h = f; } assert.ok(Math.abs(h - P.Y0 - H.up) < 0.01); }
});

test('Пещеру режем только в проёмах ворот', () => {
  for (const g of P.GATES) for (const [u, w, h, yes] of [[1, 0, 1.5, 1], [1, 0, -0.2, 0], [1, 0, 9, 0], [1, 6, 1.5, 0], [9, 0, 1.5, 0]]) { const [x, z] = P.gateOut(g, u, w); assert.equal(L.inLiftMouth(x, g.y + h, z), !!yes, `${g.id} ${u} ${w} ${h}`); }
});

test('Поезд сам ходит по кругу со всеми остановками, его можно вести и позвать', () => {
  const t = new Train(), dt = 1 / 60, run = (sec, stick = 0) => { for (let i = 0; i < sec * 60; i++) t.step(dt, stick); };
  const arrive = () => { let n = 0; while (t.goal !== null && n++ < 1e5) t.step(dt, 0); return P.STOPS.findIndex((q) => Math.abs(q.s - t.s) < 1e-6); };
  assert.equal(t.s, P.STOPS[0].s);
  const seen = []; for (let i = 0; i < 7; i++) { run(RUN.wait + 1); seen.push(arrive()); }
  assert.deepEqual(seen, [1, 2, 3, 4, 5, 0, 1]);
  t.driving = true; run(6, 1); assert.ok(t.v > 6 && t.v <= RUN.top);
  run(3); assert.ok(t.v > 6, 'без стика катится');
  run(200, 1); assert.equal(t.v, RUN.top, 'кольцо без тупиков');
  run(12, -1); assert.ok(t.v < -3 && t.v >= -RUN.back, 'назад');
  t.driving = false; const [to, left] = t.next(-1); assert.ok(left < 0); t.call(to, -1); assert.equal(arrive(), to); assert.equal(t.v, 0);
  for (const q of P.STOPS) { t.call(q.i); assert.equal(arrive(), q.i, q.id); for (const c of t.cars) { const n = P.nearRing(c.x, c.z); assert.ok(n && Math.abs(n.lx - P.INNER - P.flare(n.u, n.lz)) < 1.3, `${q.id} ${c.id}`); } }
});

test('В вагоны заходят через двери, сквозь стены нельзя, с дороги поезд сдвигает', () => {
  const t = new Train(), [loco, cargo, cabin] = t.cars;
  assert.equal(carFloor(loco, 1.6, -5.3, 1.5), loco.floor); assert.equal(carFloor(loco, 1.6, 2, 1.5), 60);
  assert.equal(carFloor(cabin, 0, 0, 1.5), cabin.floor); assert.equal(carFloor(cabin, 1.6, 0, 1.5), 60);
  assert.equal(carFloor(cargo, 0, 0, 1.4), cargo.floor);
  for (const c of [loco, cabin]) for (const s of [1, -1]) { let h = 0; for (const x of [2.7, 2.3, 2, 1.6]) { const f = carFloor(c, s * x, c.doors[0], h + 0.05); assert.ok(f - h <= 0.5 && f >= h, `подножка ${c.id} ${x}`); h = f; } }
  const p = { x: loco.x, y: loco.y - 0.3, z: loco.z };
  assert.ok(t.shove(p)); assert.ok(Math.abs(t.local(loco, p.x, p.z)[0]) > 2.2); assert.ok(!t.shove(p));
});

test('Сундуки и кувшины стоят на полу станции, ключи не повторяются', () => {
  const all = [...P.LOOT, ...P.JARS];
  assert.equal(new Set(all.map((b) => b.key)).size, all.length);
  for (const b of all) if (!b.car && !/^l\d/.test(b.key)) { const [x, y, z] = b.at, f = P.stationFloor(x, z, y + 0.2); assert.ok(f !== undefined && Math.abs(f - y) < 0.4, `${b.key}: ${f}`); }
});

test('герой не выходит за своды станции: ни по стене, ни с крыши вагона', async () => {
  globalThis.location ??= { search: '' };
  const { Station } = await import('../game/src/station.js');
  const v = (x, y, z) => ({ x, y, z, set(a, b, c) { this.x = a; this.y = b; this.z = c; return this; }, copy(q) { return this.set(q.x, q.y, q.z); } });
  const pl = { pos: v(0, 0, 0), vel: v(0, 0, 0), viewPos: v(0, 0, 0), safe: v(0, 0, 0), free: v(0, 0, 0) };
  const st = { player: pl, was: null, free: Station.prototype.free, keep: Station.prototype.keep };
  for (const s of [120, 250, 520, 940, 1300]) {
    const q = P.railAt(s).p; st.was = null;
    pl.pos.set(q[0], q[1] + 0.2, q[2]); st.keep();
    assert.equal(st.free(pl.pos.x, pl.pos.y, pl.pos.z), 2, `путь на ${s} м свободен`);
    for (let i = 0; i < 400; i++) { pl.pos.y += 0.05; st.keep(); }                // лезет вверх
    assert.ok(pl.pos.y < q[1] + 7, `на ${s} м вылез на ${pl.pos.y - q[1]}`);
    pl.pos.y = 0.75; st.keep();                                                   // выкинуло на поверхность
    assert.ok(pl.pos.y < q[1] + 7);
    st.was = null; pl.pos.set(q[0], q[1] + 12, q[2]); st.keep();                     // вошёл в игру уже снаружи
    assert.equal(st.free(pl.pos.x, pl.pos.y, pl.pos.z), 2);
  }
});
