import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../game/vendor/three.min.js';
import { InstanceCull } from '../game/src/instance-cull.js';

const N = 60;
function world() {
  const scene = new THREE.Scene(), group = new THREE.Group(), cam = new THREE.PerspectiveCamera(60, 2, 0.05, 300);
  const pack = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 12, 8), new THREE.MeshBasicMaterial(), N), m = new THREE.Matrix4();
  for (let i = 0; i < N; i++) { const a = i / N * Math.PI * 2; pack.setMatrixAt(i, m.makeTranslation(Math.sin(a) * 40, 0, Math.cos(a) * 40)); }
  group.position.x = 3; group.add(pack); scene.add(group); scene.updateMatrixWorld();
  const look = (a) => { cam.rotation.y = a; cam.updateMatrixWorld(); };
  look(0);
  return { scene, cam, pack, look };
}
const at = (mat, i) => Array.from(mat.array.slice(i * 16, i * 16 + 16)).join();
// что должно быть в кадре: предмет хотя бы краем внутри пирамиды камеры
function must({ cam, pack }) {
  const f = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorld.clone().invert()));
  const s = new THREE.Sphere(), m = new THREE.Matrix4(), out = [];
  for (let i = 0; i < N; i++) { pack.getMatrixAt(i, m); s.center.setFromMatrixPosition(m.premultiply(pack.matrixWorld)); s.radius = 1; if (f.intersectsSphere(s)) out.push(at(pack.instanceMatrix, i)); }
  return out;
}

test('На время кадра в пачке остаётся всё видимое и почти ничего лишнего, потом она прежняя', () => {
  const w = world(), c = new InstanceCull(w.scene), own = w.pack.instanceMatrix, was = Array.from(own.array);
  c.before(w.cam); assert.equal(w.pack.count, N, 'первый кадр — целиком'); c.after();
  for (const a of [0, .4, .41, 2, 5, 3, 3.01, 0]) {
    w.look(a);
    const need = must(w);
    c.before(w.cam);
    const have = Array.from({ length: w.pack.count }, (_, i) => at(w.pack.instanceMatrix, i));
    assert.ok(need.length && need.every((k) => have.includes(k)), 'всё, что в кадре, на месте');
    assert.ok(have.length < need.length + 6, 'лишнего почти нет');
    c.after();
    assert.equal(w.pack.instanceMatrix, own); assert.equal(w.pack.count, N); assert.deepEqual(Array.from(own.array), was);
  }
});

test('Предмет убрали или пачку сдвинули: в кадре сразу новое', () => {
  const w = world(), c = new InstanceCull(w.scene), zero = new THREE.Matrix4().makeScale(0, 0, 0);
  c.before(w.cam); c.after();
  c.before(w.cam); assert.ok(w.pack.count < N); c.after();
  w.pack.setMatrixAt(N / 2, zero); w.pack.instanceMatrix.needsUpdate = true;
  c.before(w.cam); assert.equal(w.pack.count, N); assert.equal(at(w.pack.instanceMatrix, N / 2), Array.from(zero.elements).join()); c.after();
  c.before(w.cam); assert.ok(w.pack.count < N); c.after();
  w.pack.parent.position.x = 50; w.scene.updateMatrixWorld();
  c.before(w.cam); assert.equal(w.pack.count, N); c.after();
});

test('Посмотрел вправо, увидел всё, посмотрел влево: в кадре левое дерево, а не правое', () => {
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(60, 1, 0.05, 300), m = new THREE.Matrix4();
  const pack = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 60, 40), new THREE.MeshBasicMaterial(), 2);
  pack.setMatrixAt(0, m.makeTranslation(-10, 0, -30)); pack.setMatrixAt(1, m.makeTranslation(10, 0, -30)); scene.add(pack); scene.updateMatrixWorld();
  const c = new InstanceCull(scene), see = (a) => { cam.rotation.y = a; cam.updateMatrixWorld(); c.before(cam); const r = Array.from({ length: pack.count }, (_, i) => pack.instanceMatrix.array[i * 16 + 12]); c.after(); return r; };
  see(0);
  assert.deepEqual(see(-.6), [10]); assert.deepEqual(see(0), [-10, 10]); assert.deepEqual(see(.6), [-10]);
});
