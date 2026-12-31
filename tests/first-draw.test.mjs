import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../game/vendor/three.min.js';
import { firstDraw } from '../game/src/first-draw.js';

// Вместо видеокарты: у каждого материала своя программа, render запоминает, что камера увидела
function fake() {
  const ids = new Map(), drawn = [];
  const r = { autoClear: true, drawn, lamps: 0, properties: { get: (m) => ({ currentProgram: ids.get(m) || (ids.set(m, { id: ids.size + 1 }), ids.get(m)) }) } };
  r.render = (scene, cam) => { scene.traverseVisible((o) => { if (o.isLight) r.lamps++; if (o.isMesh && o.layers.test(cam.layers)) drawn.push([o.name, o.geometry.drawRange.count, o.isInstancedMesh ? o.count : 1]); }); };
  return r;
}
test('Каждый шейдер, даже спрятанный, рисует один раз под экраном загрузки, потом всё как было', () => {
  const s = new THREE.Scene(), cam = new THREE.PerspectiveCamera(), box = () => new THREE.BoxGeometry(), mat = () => new THREE.MeshBasicMaterial(), r = fake();
  const add = (name, o, to = s) => { o.name = name; to.add(o); return o; }, M = mat();
  add('дом', new THREE.Mesh(box(), M)); add('второй дом', new THREE.Mesh(box(), M));
  const hut = new THREE.Group(); hut.visible = false; s.add(hut);
  const axe = add('топор', new THREE.Mesh(box(), mat()), hut), lamp = new THREE.PointLight(); hut.add(lamp);
  const fire = add('огонь', new THREE.InstancedMesh(box(), mat(), 5)); fire.count = 0; fire.visible = false; fire.setColorAt(0, new THREE.Color());
  add('пустая пачка', new THREE.InstancedMesh(box(), mat(), 5)).count = 0;
  axe.layers.set(3); cam.layers.set(2);
  const was = () => JSON.stringify([axe, fire, hut, lamp].map((o) => [o.visible, o.layers.mask, o.frustumCulled, o.count ?? 0, o.geometry?.drawRange.count === Infinity])) + cam.layers.mask + r.autoClear, a = was();
  assert.equal(firstDraw(r, s, cam), 3);
  assert.deepEqual(r.drawn, [['дом', 3, 1], ['топор', 3, 1], ['огонь', 3, 1]]);
  assert.equal(r.lamps, 0, 'спрятанный свет не зажигается: от него меняются шейдеры');
  assert.equal(was(), a);
});
test('Если видеокарта подвела, мир всё равно остаётся прежним', () => {
  const s = new THREE.Scene(), cam = new THREE.PerspectiveCamera(), m = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial()), r = fake();
  m.visible = false; s.add(m); r.render = () => { throw new Error('нет'); };
  assert.throws(() => firstDraw(r, s, cam)); assert.equal(m.visible, false); assert.equal(m.geometry.drawRange.count, Infinity); assert.equal(r.autoClear, true);
});
