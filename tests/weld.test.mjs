import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../game/vendor/three.min.js';
import { weld } from '../game/src/weld.js';

globalThis.location ??= { search: '', hash: '' };
globalThis.Image ??= class {};
const { heldGeometry, TOOL_IDS } = await import('../game/src/held-items.js');
const { RemotePlayers } = await import('../game/src/remote.js');
const flat = (g) => { const f = g.index ? g.toNonIndexed() : g; return Object.fromEntries(Object.entries(f.attributes).map(([k, a]) => [k, Array.from(a.array)])); };

test('Общие вершины складываются, а треугольники остаются те же и в том же порядке', () => {
  const g = new THREE.SphereGeometry(1, 18, 12).toNonIndexed(), was = flat(g), n = g.attributes.position.count;
  weld(g);
  assert.ok(g.index && g.attributes.position.count < n / 3);
  assert.deepEqual(flat(g), was);
  const box = new THREE.PlaneGeometry(1, 1).toNonIndexed(); box.attributes.normal.setXYZ(0, 1, 0, 0); const b = flat(box); weld(box); assert.deepEqual(flat(box), b);
});
test('Вещи в руках стали легче', () => {
  let before = 0, after = 0;
  for (const id of TOOL_IDS) { const g = heldGeometry(id); after += g.attributes.position.count; before += g.index ? g.index.count : g.attributes.position.count; }
  assert.ok(after < before / 2.5, `${before} → ${after}`);
});
test('Соседа за спиной не рисуем, перед камерой рисуем', () => {
  const v = new RemotePlayers(new THREE.Scene(), null), cam = new THREE.PerspectiveCamera(60, 2, 0.1, 500), who = (z) => ({ cur: [0, 0, z], m: { root: { visible: true } } });
  cam.updateMatrixWorld();
  const list = { front: who(-10), back: who(10), near: who(1) }; for (const k in list) v.list.set(k, list[k]);
  v.cull(cam);
  assert.deepEqual(Object.values(list).map((r) => r.m.root.visible), [true, false, true]);
});
