import test from 'node:test';
import assert from 'node:assert/strict';
import { Spyglass, ZOOMS } from '../game/src/spyglass.js';

const run = (s, can = true) => { for (let i = 0; i < 90; i++) s.update(1 / 30, can); };

test('Подзорная труба: ×4, ×8, убрать', () => {
  const s = new Spyglass(), seen = [];
  for (let i = 0; i < 3; i++) { s.press(); run(s); seen.push(+s.zoom.toFixed(1)); }
  assert.deepEqual(seen, [...ZOOMS, 1]);
  assert.equal(s.fov(62), 62);
});

test('Подзорная труба опускается сама, если убрать её из рук', () => {
  const s = new Spyglass();
  s.press(); run(s);
  assert.ok(s.inside && s.fov(62) < 18);
  s.update(1 / 30, false);
  assert.ok(!s.on && !s.inside);
  run(s, false);
  assert.equal(s.zoom, 1);
});
