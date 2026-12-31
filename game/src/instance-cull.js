// Деревья, кусты и камни одного вида рисуются одной пачкой, и видеокарта считала всю пачку, даже если
// на экране из неё одно дерево. Перед кадром оставляем в пачке только то, что попадает в кадр.
//
// Сами пачки не трогаем: на время рисования подставляем вторую таблицу мест, потом возвращаем свою.
// Поэтому рубка, сбор и подсветка работают с пачкой как раньше.
import * as THREE from '../vendor/three.min.js';

const HEAVY = 3000;  // вершин в пачке: мелкие дешевле нарисовать целиком
const PAD = 1;       // м: запас на качание от ветра
const _m = new THREE.Matrix4(), _i = new THREE.Matrix4(), _c = new THREE.Vector3(), _f = new THREE.Frustum();

export class InstanceCull {
  constructor(scene) { this.scene = scene; this.list = []; this.wait = 0; this.on = []; this.of = new WeakMap(); }

  // пачки, которые есть смысл разбирать; новые находим раз в секунду, до того они рисуются целиком
  find() {
    this.list.length = 0;
    this.scene.traverse((o) => {
      if (!o.isInstancedMesh || o.instanceColor || o.morphTexture || o.count < 2) return;
      const g = o.geometry, at = Object.values(g.attributes);
      if (at.some((a) => a.isInstancedBufferAttribute)) return;
      if (g.attributes.position.count * o.count >= HEAVY) this.list.push(o);
    });
  }

  // где стоит каждый предмет пачки: x, y, z и радиус
  spheres(o, S) {
    const n = o.count, g = o.geometry, src = o.instanceMatrix;
    if (!g.boundingSphere) g.computeBoundingSphere();
    const all = src.count;   // места с запасом: число предметов в пачке меняется, а таблица в видеопамяти остаётся одна
    if (S.vis?.count !== all) { S.at = new Float32Array(all * 4); S.ids = new Int32Array(all); S.vis = new THREE.InstancedBufferAttribute(new Float32Array(all * 16), 16).setUsage(THREE.DynamicDrawUsage); }
    for (let i = 0; i < n; i++) {
      _m.fromArray(src.array, i * 16).premultiply(o.matrixWorld);
      _c.copy(g.boundingSphere.center).applyMatrix4(_m);
      S.at[i * 4] = _c.x; S.at[i * 4 + 1] = _c.y; S.at[i * 4 + 2] = _c.z;
      S.at[i * 4 + 3] = g.boundingSphere.radius * _m.getMaxScaleOnAxis() + PAD;
    }
    S.src = src; S.v = src.version; S.n = n; S.g = g; (S.world ||= new THREE.Matrix4()).copy(o.matrixWorld);
    S.shown = -1;
  }

  // перед кадром; матрицы камеры и сцены уже посчитаны
  before(camera) {
    if (--this.wait <= 0) { this.wait = 60; this.find(); }
    _f.setFromProjectionMatrix(_m.multiplyMatrices(camera.projectionMatrix, _i.copy(camera.matrixWorld).invert()));
    const P = _f.planes;
    for (const o of this.list) {
      if (!o.visible || !o.layers.test(camera.layers)) continue;
      let S = this.of.get(o); const src = o.instanceMatrix;
      if (!S) this.of.set(o, S = {});
      if (S.src !== src || S.v !== src.version || S.n !== o.count || S.g !== o.geometry || !S.world.equals(o.matrixWorld)) {
        // пачка только что изменилась: этот кадр рисуем целиком, а места запоминаем на следующий
        this.spheres(o, S);
        continue;
      }
      let k = 0, same = true;
      for (let i = 0; i < S.n; i++) {
        const x = S.at[i * 4], y = S.at[i * 4 + 1], z = S.at[i * 4 + 2], r = -S.at[i * 4 + 3];
        let inside = true;
        for (let p = 0; p < 6 && inside; p++) { const q = P[p], n = q.normal; inside = n.x * x + n.y * y + n.z * z + q.constant >= r; }
        if (!inside) continue;
        if (S.ids[k] !== i) { S.ids[k] = i; same = false; }
        k++;
      }
      if (k === S.n) { S.shown = -1; continue; }   // видно всё: S.ids уже новый, а таблица в видеопамяти прежняя, поэтому потом соберём её заново
      if (!same || k > S.shown) {
        for (let j = 0; j < k; j++) { const a = S.ids[j] * 16; for (let e = 0; e < 16; e++) S.vis.array[j * 16 + e] = src.array[a + e]; }
        S.vis.clearUpdateRanges(); S.vis.addUpdateRange(0, k * 16); if (k) S.vis.needsUpdate = true;
        S.shown = k;
      }
      // общую границу пачки three считает по таблице: считаем заранее, пока она полная
      if (o.frustumCulled && !o.boundingSphere) o.computeBoundingSphere();
      o.instanceMatrix = S.vis; o.count = k;
      this.on.push(o);
    }
  }

  after() {
    for (const o of this.on) { const S = this.of.get(o); o.instanceMatrix = S.src; o.count = S.n; }
    this.on.length = 0;
  }
}
