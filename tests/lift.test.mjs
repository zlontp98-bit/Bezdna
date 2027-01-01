import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../game/src/lift-plan.js';
import * as P from '../game/src/station-plan.js';
import { Train, carFloor, RUN } from '../game/src/train.js';

const side = (s, w) => { const { p, d } = P.railAt(s), l = Math.hypot(d[0], d[2]); return [p[0] - d[2] / l * w, p[1], p[2] + d[0] / l * w]; };

test('Путь поезда ровный, без обрывов и крутых мест, пол туннеля лежит под рельсами', () => {
  let prev = null;
  for (let s = 0; s <= P.LINE.length; s += 0.5) {
    const { p, d } = P.railAt(s);
    assert.ok(Math.abs(d[1]) < 0.1, 'уклон на ' + s);
    if (prev) assert.ok(Math.hypot(p[0] - prev[0], p[1] - prev[1], p[2] - prev[2]) < 0.6);
    prev = p;
    if (s < P.GATE_W.s + 4 || s > P.GATE_E.s - 4) continue;   // в самом проёме уже
    for (const w of [0, -2.9, 2.9]) {
      const q = side(s, w), inHall = Math.abs(q[2] - P.HALL.z) < P.HALL.half + 0.2 && q[0] > 105;
      if (w === 2.9 && inHall) continue;   // тут уже платформа
      const f = P.stationFloor(q[0], q[2], q[1] + 0.3);
      assert.ok(f !== undefined && f < p[1] + 0.2 && f > p[1] - 0.45, `пол на ${s}, вбок ${w}: ${f}`);
    }
  }
});

test('Залы закрыты породой, ходы между ними открыты, ступени не выше шага', () => {
  const H = P.HALL, room = P.LIFT_ROOM;
  assert.equal(P.stationFloor(L.X, L.Z, L.ST), L.ST);
  for (const [x, z] of [[room.x + room.r + 0.5, room.z], [room.x, room.z - room.r - 0.5], [H.x + 12, -60], [H.x - 14, -40], [P.SHAFT.x, P.SHAFT.z + 9.2]]) assert.equal(P.stationFloor(x, z, L.ST), undefined, `${x} ${z}`);
  assert.equal(P.stationFloor(L.X, L.Z, -100), undefined);
  for (let x = 121; x < 160; x += 0.25) if (Math.abs(x - P.SHAFT.x) > 6) assert.equal(P.stationFloor(x, P.SHAFT.z, L.ST), P.Y0, 'ход на ' + x);
  // лестница-спираль: снизу доверху на жилой этаж
  let y = P.Y0;
  for (let i = 0; i <= 200; i++) {
    const a = P.STAIR.a0 + i / 200 * P.STAIR.turn, f = P.stationFloor(P.SHAFT.x + Math.cos(a) * 4.5, P.SHAFT.z + Math.sin(a) * 4.5, y + 0.1);
    assert.ok(f !== undefined && Math.abs(f - y) < 0.5, 'ступень ' + i); y = f;
  }
  assert.ok(Math.abs(y - P.YUP) < 0.01);
  assert.equal(P.stationFloor(P.LIVE.x, P.LIVE.z, P.YUP + 0.1), P.YUP);
  // ступени с платформы к рельсам на обоих концах
  for (const e of [-1, 1]) for (let q = 35, h = P.Y0; q < 39.4; q += 0.1) { const f = P.stationFloor(H.x + 0.9, H.z - e * q, h + 0.1); assert.ok(h - f < 0.3 && h - f > -0.01, 'сход ' + q); h = f; }
});

test('Пещеру режем только в проёмах ворот', () => {
  for (const g of P.GATES) {
    assert.ok(L.inLiftMouth(g.x - 1, g.y + 1.5, g.z));
    assert.ok(!L.inLiftMouth(g.x - 1, g.y - 0.2, g.z));
    assert.ok(!L.inLiftMouth(g.x - 1, g.y + 9, g.z));
    assert.ok(!L.inLiftMouth(g.x - 1, g.y + 1.5, g.z + 6));
    assert.ok(!L.inLiftMouth(g.x - 9, g.y + 1.5, g.z));
  }
});

test('Поезд едет вперёд и назад, сам тормозит у концов пути и по звонку приходит точно на место', () => {
  const t = new Train(), dt = 1 / 60, run = (sec, stick) => { for (let i = 0; i < sec * 60; i++) t.step(dt, stick, true); };
  assert.equal(t.s, P.TRAIN.stop);
  t.driving = true;
  run(5, 1); assert.ok(t.v > 6 && t.v <= RUN.top);
  run(3, 0); assert.ok(t.v > 6, 'без стика катится');
  run(60, 1); assert.ok(Math.abs(t.s - P.TRAIN.max) < 0.1 && Math.abs(t.v) < 0.3);
  run(4, -1); assert.ok(t.v < -3 && t.v >= -RUN.back, 'назад');
  run(130, -1); assert.ok(Math.abs(t.s - P.TRAIN.min) < 0.1);
  t.driving = false; t.call(P.TRAIN.stop); run(90, 0);
  assert.equal(t.s, P.TRAIN.stop); assert.equal(t.v, 0); assert.equal(t.goal, null);
  // весь состав на рельсах и внутри туннеля даже у концов
  for (const s of [P.TRAIN.min, P.TRAIN.max]) { t.s = s; t.pose(); for (const c of t.cars) { const n = P.nearLine(c.x, c.z); assert.ok(Math.abs(n.w) < 0.8 && n.s - c.half > P.GATE_W.s && n.s + c.half < P.GATE_E.s); } }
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
  for (const s of [90, 250, 520, 640]) {
    const q = P.railAt(s).p; st.was = null;
    pl.pos.set(q[0], q[1] + 0.2, q[2]); st.keep();
    assert.equal(st.free(pl.pos.x, pl.pos.y, pl.pos.z), 2, `путь на ${s} м свободен`);
    for (let i = 0; i < 400; i++) { pl.pos.y += 0.05; st.keep(); }                // лезет вверх
    assert.ok(pl.pos.y < q[1] + 4.4, `на ${s} м вылез на ${pl.pos.y - q[1]}`);
    pl.pos.y = 0.75; st.keep();                                                   // выкинуло на поверхность
    assert.ok(pl.pos.y < q[1] + 4.4);
    st.was = null; pl.pos.set(q[0], Math.min(-216.5, q[1] + 9), q[2]); st.keep();                     // вошёл в игру уже снаружи
    assert.equal(st.free(pl.pos.x, pl.pos.y, pl.pos.z), 2);
  }
});
