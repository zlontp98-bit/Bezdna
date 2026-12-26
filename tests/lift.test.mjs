import test from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../game/src/lift-plan.js';

test('Штольня идёт от станции до пещеры без обрывов и крутых мест', () => {
  let prev = null;
  for (let s = 0; s <= P.RAIL.length; s += 0.5) {
    const { p, d } = P.railAt(s);
    assert.ok(Math.abs(d[1]) < 0.25, 'уклон на ' + s);
    if (prev) assert.ok(Math.hypot(p[0] - prev[0], p[1] - prev[1], p[2] - prev[2]) < 0.6);
    prev = p;
    if (s < P.RAIL.length - 1) {
      const floor = P.stationFloor(p[0], p[2], p[1] + 0.1);
      assert.ok(Math.abs(floor - p[1]) < 0.12, 'пол на ' + s);
    }
  }
  assert.ok(P.MOUTH > 150 && P.MOUTH < P.RAIL.length - 4);
});

test('Зал станции закрыт породой со всех сторон, ствол над ней не открыт', () => {
  const H = P.HALL, floor = P.ST - H.drop;
  assert.equal(P.stationFloor(P.X, P.Z, P.ST), floor);
  assert.equal(P.stationFloor(H.x0 - 0.5, -40, P.ST), undefined);
  assert.equal(P.stationFloor(H.x1 + 0.5, -40, P.ST), undefined);
  assert.equal(P.stationFloor(P.X, H.z1 + 0.5, P.ST), undefined);
  assert.equal(P.stationFloor(P.X, H.z0 - 0.5, P.ST), undefined);
  assert.equal(P.stationFloor(P.X, P.Z, P.hallRoof(P.X) + 0.1), undefined);
  assert.equal(P.stationFloor(P.X, P.Z, -100), undefined);
});

test('Пещеру режем только в проёме штольни', () => {
  const { p } = P.railAt(P.MOUTH);
  assert.ok(P.inLiftMouth(p[0], p[1] + 1.5, p[2]));
  assert.ok(!P.inLiftMouth(p[0], p[1] - 0.2, p[2]));
  assert.ok(!P.inLiftMouth(p[0], p[1] + P.TH + 1, p[2]));
  assert.ok(!P.inLiftMouth(p[0], p[1] + 1.5, p[2] + P.TW + 1.5));
});
