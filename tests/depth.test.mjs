// Глубина в шейдерах: мир лежит в сотнях метров от нуля, и порядок умножения матриц решает, мигают ли доски домов.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import * as T from '../game/vendor/three.min.js';

const SRC = new URL('../game/src/', import.meta.url);
test('Во всех шейдерах точка сначала переводится к камере, и только потом на экран', () => {
  const files = readdirSync(SRC, { recursive: true }).filter((f) => f.endsWith('.js'));
  assert.ok(files.length > 50);
  for (const f of files) assert.doesNotMatch(readFileSync(new URL(f, SRC), 'utf8'), /projectionMatrix\s*\*\s*viewMatrix/, f + ': нужно projectionMatrix * (viewMatrix * точка)');
});

test('Так глубина точнее щели между доской и серединкой пола (12 мм) даже с near 5 см', () => {
  const f = Math.fround, cam = new T.PerspectiveCamera(62, 16 / 9, 0.05, 1400);
  cam.position.set(560, -508, -312); cam.lookAt(560, -526, -320); cam.updateMatrixWorld();
  const P = cam.projectionMatrix.elements.map(f), V = cam.matrixWorldInverse.elements.map(f);
  const row = (m, r, v) => { let s = 0; for (let c = 0; c < 4; c++) s = f(s + f(m[c * 4 + r] * v[c])); return s; };
  const mul = (a, b) => a.map((_, i) => row(a, i % 4, b.slice(i - i % 4, i - i % 4 + 4)));
  const PV = mul(P, V), depth = (c) => c[2] / c[3], metres = (z) => 2 * 1400 * 0.05 / (1400.05 - z * 1399.95);
  let good = 0, bad = 0;
  for (let i = 0; i < 400; i++) {
    const w = [f(553 + (i % 20) * 0.7), f(-526), f(-327 + Math.floor(i / 20) * 0.7), 1], view = [0, 1, 2, 3].map((r) => row(V, r, w)), real = -new T.Vector3(...w).applyMatrix4(cam.matrixWorldInverse).z;
    good = Math.max(good, Math.abs(metres(depth([0, 1, 2, 3].map((r) => row(P, r, view)))) - real));
    bad = Math.max(bad, Math.abs(metres(depth([0, 1, 2, 3].map((r) => row(PV, r, w)))) - real));
  }
  assert.ok(good < 0.006, 'ошибка ' + good); assert.ok(bad > 0.012, 'раньше ошибка была ' + bad);
});
