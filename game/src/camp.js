import * as THREE from '../vendor/three.min.js';
import { heightAt } from './terrain.js';
import { lantern } from './lodge.js';
import { part, merge, T, propMaterial } from './flora.js';

// Лагерь исследователя у места старта: палатка, костёр, указатель, ящики.
// Всё слито в одну модель — один вызов отрисовки.
export function buildCamp(scene, spawn) {
  const parts = [], colliders = [], blobs = [];
  const wood = 0x8a5a3a, woodD = 0x6b432b, canvas = 0xe8d9b8, canvasD = 0xc9b48c, stone = 0x8f8c88;
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const cyl = (a, b, h, n = 7) => new THREE.CylinderGeometry(a, b, h, n);
  // поставить часть на землю в точке (dx, dz) от центра лагеря
  const cx = spawn.x + 5.5, cz = spawn.z - 5;
  const put = (geo, color, dx, dz, dy, opt = {}, sx = 1, sy = sx, sz = sx, ry = 0, rz = 0) => {
    const x = cx + dx, z = cz + dz;
    parts.push(part(geo, color, { ...opt, m: T(dx, heightAt(x, z) + dy, dz, sx, sy, sz, ry, rz) }));
  };

  const tentCol = { x: cx + 3.2, z: cz + 1.5, r: 1.5 };
  const before = parts.length;
  // палатка: двускатная, с тёмным входом
  {
    const s = new THREE.Shape();
    s.moveTo(-1.5, 0); s.lineTo(1.5, 0); s.lineTo(0, 1.9); s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: 3, bevelEnabled: false }).translate(0, 0, -1.5);
    put(g, canvas, 3.2, 1.5, -0.05, {}, 1, 1, 1, -2.2);
    const door = new THREE.Shape();
    door.moveTo(-0.6, 0); door.lineTo(0.6, 0); door.lineTo(0, 1.25); door.closePath();
    const a = -2.2, fx = Math.sin(a) * 1.52, fz = Math.cos(a) * 1.52;
    put(new THREE.ShapeGeometry(door), 0x3b3340, 3.2 + fx, 1.5 + fz, -0.02, {}, 1, 1, 1, a);
    put(cyl(0.05, 0.05, 2.2, 5), woodD, 3.2 + fx * 1.02, 1.5 + fz * 1.02, 1.05);
    put(box(3.2, 0.1, 0.35), canvasD, 3.2, 1.5, 1.86, {}, 1, 1, 1, a + Math.PI / 2);
    colliders.push(tentCol);
    blobs.push({ x: cx + 3.2, z: cz + 1.5, r: 3.2, h: 1.2 });
  }
  // палатка — отдельной моделью: когда построят дом, она исчезнет
  const tentParts = parts.splice(before);
  // бревно-скамья
  put(cyl(0.24, 0.27, 2.3, 8), wood, -1.5, 1.3, 0.2, {}, 1, 1, 1, 0.7, Math.PI / 2);
  colliders.push({ x: cx - 1.5, z: cz + 1.3, r: 0.75 });
  // Склад лагеря. Короба с накладками хорошо отличаются от бочек с добычей.
  const crate = (x,z,h,k,a) => {
    const y = heightAt(cx+x,cz+z) + h;
    const board = (dx,dy,dz,w,b,d,c) => parts.push(part(box(w*k,b*k,d*k), c, {
      m:T(x+(dx*Math.cos(a)+dz*Math.sin(a))*k, y+dy*k, z+(dz*Math.cos(a)-dx*Math.sin(a))*k,1,1,1,a)
    }));
    board(0,0,0,1,1,1,wood);
    for(const side of [-1,1]) {
      board(0,side*.405,0,1.06,.105,1.06,woodD);
      board(0,side*.34,0,1.025,.035,1.025,0xd3984b);
      board(side*.36,0,0,.052,1.02,1.02,0x354854);
      board(0,0,side*.36,1.02,1.02,.052,0x354854);
    }
  };
  crate(1.9,-2.3,.38,.8,.3);
  crate(2.02,-2.26,1.09,.6,.87);
  crate(2.89,-2.56,.36,.78,-.12);
  colliders.push({ x: cx + 2.0, z: cz - 2.3, r: 0.7 }, { x: cx + 2.89, z: cz - 2.56, r: 0.4 });
  blobs.push({ x: cx + 2.3, z: cz - 2.4, r: 1.6, h: 0.5 });
  // указатель в сторону провала
  put(cyl(0.06, 0.08, 2.1, 6), woodD, -4.2, -1.2, 1.0);
  put(box(1.15, 0.3, 0.06), wood, -4.55, -1.2, 1.75, {}, 1, 1, 1, 0.25, 0.06);
  put(box(0.9, 0.26, 0.06), 0xa06c44, -3.95, -1.2, 1.38, {}, 1, 1, 1, 0.25 + Math.PI, -0.05);
  colliders.push({ x: cx - 4.2, z: cz - 1.2, r: 0.15 });
  // фонарь на столбике
  put(cyl(0.05, 0.07, 1.7, 6), woodD, -2.6, 3.4, 0.85);
  put(box(0.5, 0.06, 0.06), woodD, -2.4, 3.4, 1.66);
  lantern(parts,-2.18,heightAt(cx-2.6,cz+3.4)+1.4,3.4,0.82);
  colliders.push({ x: cx - 2.6, z: cz + 3.4, r: 0.15 });

  const mesh = new THREE.Mesh(merge(parts), propMaterial());
  // модель стоит в центре лагеря, чтобы тень бралась отсюда, а не из центра мира
  mesh.position.set(cx, 0, cz);
  mesh.updateMatrix();
  mesh.matrixAutoUpdate = false;
  mesh.frustumCulled = false;
  scene.add(mesh);
  const tent = new THREE.Mesh(merge(tentParts), propMaterial());
  tent.position.set(cx, 0, cz);
  tent.updateMatrix();
  tent.matrixAutoUpdate = false;
  tent.frustumCulled = false;
  scene.add(tent);
  // место под дом: там же, где палатка, входом к костру (угол a — как у палатки)
  // у всех препятствий лагеря — высота, иначе они невидимыми столбами стоят и над, и под лагерем
  for (const c of colliders) { const h = heightAt(c.x, c.z); c.y0 = h - 0.6; c.y1 = h + 2.5; }
  return { colliders, blobs, tent, tentCol, site: { x: cx + 3.2, z: cz + 1.5, a: -2.2 }, fire: { x: cx, z: cz } };
}
