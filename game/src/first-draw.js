// Первый рисунок каждого шейдера — под экраном загрузки.
//
// renderer.compile только собирает шейдеры. Доделывает их драйвер телефона, когда шейдер рисует в первый раз,
// и кадр в это время стоит. Огонь, вещи в руках и прочее спрятанное впервые рисовалось уже посреди игры.
// Здесь от каждого шейдера, который ещё не рисовал, один раз рисуем по одному треугольнику.

import * as THREE from '../vendor/three.min.js';

// Образец для материала, предметы из которого появятся в мире позже: спрятан и нужен только первому рисунку.
// packed — пачка одинаковых предметов с цветами: шейдер у неё другой
export function sample(material, packed = false) {
  const g = new THREE.BufferGeometry(), v = (n) => new THREE.BufferAttribute(new Float32Array(3 * n), n);
  for (const [k, n] of [['position', 3], ['normal', 3], ['color', 3], ['uv', 2], ['aW', 2]]) g.setAttribute(k, v(n));
  if (!packed) return new THREE.Mesh(g, material);
  const m = new THREE.InstancedMesh(g, material, 1); m.setColorAt(0, new THREE.Color(1, 1, 1)); return m;
}

// Кого рисовать: по одному предмету на шейдер. seen — шейдеры, которые уже нарисованы
export function pick(scene, programOf, seen) {
  const out = [];
  scene.traverse((o) => {
    if (!o.material || !(o.isMesh || o.isPoints || o.isLine) || !o.geometry?.attributes.position?.count) return;
    if (o.isInstancedMesh && (!o.instanceMatrix.count || (!o.count && !o.instanceColor))) return;   // пустая пачка ещё без цветов: шейдер у неё будет другой
    const how = `${+!!o.isInstancedMesh}${+!!o.instanceColor}${+!!o.isSkinnedMesh}`;   // тот же материал у пачки и у одиночного предмета — разные шейдеры
    let fresh = false;
    for (const m of [o.material].flat()) {
      const p = m.visible && programOf(m), key = p && p.id + '/' + how;
      if (p && !seen.has(key)) { seen.add(key); fresh = true; }
    }
    if (fresh) out.push(o);
  });
  return out;
}

const shown = (o) => { for (; o; o = o.parent) if (!o.visible) return false; return true; };

export function firstDraw(renderer, scene, camera, seen = new Set()) {
  const list = pick(scene, (m) => renderer.properties.get(m).currentProgram, seen);
  if (!list.length) return 0;
  const back = [], set = (o, k, v) => { back.push([o, k, o[k]]); o[k] = v; }, keep = new Set(list);
  const mask = camera.layers.mask, auto = renderer.autoClear;
  // спрятанный свет так и остаётся спрятанным: от числа ламп зависят сами шейдеры
  const dark = new Set(); scene.traverse((o) => { if (o.isLight && !shown(o)) dark.add(o); });
  try {
    scene.traverse((o) => {
      if (dark.has(o)) set(o, 'visible', false); else if (!o.visible) set(o, 'visible', true);
      if (o.isMesh || o.isPoints || o.isLine || o.isSprite) { if (!keep.has(o)) { const m = o.layers.mask; back.push([o.layers, 'mask', m]); o.layers.mask = 0; } }
    });
    for (const o of list) {
      set(o, 'frustumCulled', false);
      if (o.isInstancedMesh) set(o, 'count', 1);
      const g = o.geometry;
      if (g.isInstancedBufferGeometry) set(g, 'instanceCount', 1);
      set(g, 'drawRange', { start: g.drawRange.start, count: 3 });
      if (o.layers.mask === 0) { back.push([o.layers, 'mask', 0]); o.layers.mask = 1; }
    }
    camera.layers.enableAll();
    renderer.autoClear = false;
    renderer.render(scene, camera);
  } finally {
    for (const [o, k, v] of back.reverse()) o[k] = v;
    camera.layers.mask = mask; renderer.autoClear = auto;
  }
  return list.length;
}
