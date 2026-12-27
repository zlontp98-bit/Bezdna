import * as THREE from '../vendor/three.min.js';
import { mulberry32 } from './noise.js';
import { part, merge, propMaterial, T } from './flora.js';
import { UW, uwGround, uwSpace, nearLake } from './underworld.js';
import { BARRELS, CAMPS, ridgePoint, RIDGES } from './valley-plan.js';
import { solidObjectAt } from './solids.js';
import { ruinSites } from './ruins-plan.js';

const tau = Math.PI * 2;
function patch(id) {
  const list = [];
  const gem = new THREE.OctahedronGeometry(),
    rock = new THREE.DodecahedronGeometry();
  const add = (g, c, m, glow = 0, stone = 0) => list.push(part(g, c, { m, glow, stone }));
  if (id === 'stone') {
    add(rock, 0x8c8392, T(0, 0.19, 0, 0.81, 0.64, 0.59, 0.78, 0.26), 0, 1.3);
    add(rock, 0x64775c, T(0, 0.64, 0, 0.53, 0.2, 0.44, 0.78, 0.26), 0, 5);
    add(rock, 0x91869e, T(0.66, 0.09, 0.21, 0.53, 0.31, 0.4, 1.47), 0, 1.3);
    add(rock, 0xafaba9, T(-0.47, 0.05, 0.51, 0.33, 0.23, 0.22, 0.21), 0, 1.3);
  } else if (id === 'shroom') {
    // Венец из светящихся «капель» под синей шляпкой.
    for (const [x, z, s] of [
      [0, 0, 1],
      [0.72, 0.35, 0.55],
      [-0.65, -0.43, 0.42],
    ]) {
      const stem = new THREE.CylinderGeometry(0.075, 0.17, 1.06, 7);
      add(stem, 0x9fe0c5, T(x, 0.45 * s, z, s));
      add(new THREE.CylinderGeometry(0.63, 0.18, 0.16, 10), 0x6fffe0, T(x, 0.95 * s, z, s), 0.77);
      add(new THREE.CylinderGeometry(0.32, 0.68, 0.32, 10), 0x3186ae, T(x, 1.18 * s, z, s));
      add(new THREE.CylinderGeometry(0.05, 0.34, 0.12, 10), 0x62dde6, T(x, 1.39 * s, z, s), 0.4);
      for (let j = 0; j < 7; j++) {
        const a = (tau * j) / 7;
        add(
          gem,
          0xffdb77,
          T(
            x + 0.55 * s * Math.cos(a),
            0.92 * s,
            z + 0.55 * s * Math.sin(a),
            s * 0.055,
            s * (0.12 + (j % 2) * 0.09),
            s * 0.055
          ),
          0.9
        );
      }
    }
  } else {
    // Стеклянный цветок с двумя рядами загнутых лепестков.
    add(new THREE.CylinderGeometry(0.034, 0.1, 1.43, 6), 0x4c9680, T(0, 0.67, 0));
    for (let j = 0; j < 9; j++) {
      const a = (tau * j) / 9;
      const petal = (r, h, w, l, c, lean, glow) =>
        add(gem, c, T(r * Math.cos(a), h, r * Math.sin(a), w, l, w * 1.35, -a, -lean), glow);
      petal(0.38, 0.47, 0.12, 0.75, j % 2 ? 0x389e7f : 0x568b50, 0.75, 0.03);
      petal(0.31, 1.47, 0.12, 0.47, j % 2 ? 0xea5180 : 0xc75baf, 1.18, 0.32);
      petal(0.19, 1.7, 0.1, 0.38, 0xff9284, 0.53, 0.54);
    }
    add(gem, 0xffdf7c, T(0, 1.94, 0, 0.17, 0.34, 0.17), 1);
  }
  return merge(list);
}

// Один пакет экземпляров на вид. У собираемых групп нет второго маркера поверх модели.
export function valleyFlora(exp) {
  const rng = mulberry32(782),
    groups = { shroom: [], pollen: [], stone: [] };
  exp.blossoms = []; // цветы-украшения: рядом с ними не сажаем деревья и камни
  function place(id, dx, dz, size) {
    const x = UW.CX + dx,
      z = UW.CZ + dz,
      y = uwGround(x, z);
    if (y == null || nearLake(x, z, 1.5) || uwSpace(x, z, y + 3) == null || solidObjectAt(x, y + 0.4, z, 1.1)) return;
    if (
      [
        [1, 0],
        [0, 1],
        [-1, 0],
        [0, -1],
      ].some(([i, j]) => Math.abs(uwGround(x + i, z + j) - y) > 0.37)
    )
      return;
    let node = { pos: [x, y, z] }; // розовые цветы — просто украшение, их не собирают
    if (id !== 'pollen') {
      exp.node([x, y, z], id, id === 'stone' ? 3 : 2);
      node = exp.nodes.at(-1);
      node.patch = true;
    } else exp.blossoms.push(node);
    groups[id].push({ node, matrix: T(x, y, z, size, size, size, rng() * tau) });
  }
  for (const sign of [-1, 1]) {
    for (const [x, z, s] of [
      [43, 6, 1.52],
      [36, 25, 1.16],
      [66, 7, 1.38],
      [71, 13, 1.35],
      [-40, 8, 1.32],
      [76, 9, 1.55],
    ]) {
      place(sign > 0 ? 'shroom' : 'pollen', x, z * sign, s);
      place('stone', x - 1.6, (z + 1) * sign, s * 0.8);
      place(sign < 0 ? 'shroom' : 'pollen', x + 1.6, (z + 1.3) * sign, s * 0.63);
    }
  }
  for (const [i] of RIDGES.entries()) {
    for (const [r, d] of [
      [245, 10],
      [252, -10],
      [270, -15],
      [281, 16],
      [296, -30],
      [315, 31],
      [336, -14],
      [361, 15],
      [380, -8],
      [401, 9],
    ]) {
      const [x, z] = ridgePoint(i, r, d);
      place(d > 0 ? 'shroom' : 'pollen', x, z, 1.75);
      place('stone', x + 2, z, 1.13);
    }
  }
  const reserved = [...BARRELS, ...CAMPS];
  const atRuin = (x, z) => ruinSites().some((s) => Math.hypot(s.x - UW.CX - x, s.z - UW.CZ - z) < 13);
  for (let i = 0; i < 165; i++) {
    const a = rng() * tau,
      r = 157 + rng() * 224,
      x = r * Math.cos(a),
      z = r * Math.sin(a);
    if (atRuin(x, z) || reserved.some(([u, v]) => Math.hypot(u - x, v - z) < 6)) continue;
    place(i % 2 ? 'shroom' : 'pollen', x, z, 0.8 + rng() * 0.94);
    if (i % 3) place('stone', x + 1.7, z + 0.5, 1.1);
  }
  const batches = Object.entries(groups).map(([id, plants]) => {
    const mesh = new THREE.InstancedMesh(patch(id), propMaterial(), plants.length);
    mesh.frustumCulled = mesh.visible = false;
    exp.scene.add(mesh);
    return { mesh, plants };
  });
  let lastX = Infinity,
    lastZ = Infinity,
    lastY = Infinity,
    until = 0;
  return function update(p, visible, now) {
    if (!visible) {
      for (const { mesh } of batches) mesh.visible = false;
      lastX = Infinity;
      return;
    }
    if (now < until && Math.hypot(lastX - p.x, lastZ - p.z, lastY - p.y) < 5) return;
    lastX = p.x;
    lastZ = p.z;
    lastY = p.y;
    until = now + 350;
    for (const { mesh, plants } of batches) {
      let count = 0;
      for (const { node, matrix } of plants) {
        const [x, y, z] = node.pos;
        if ((x - p.x) ** 2 + (z - p.z) ** 2 + (y - p.y) ** 2 > 103 ** 2) continue;
        const item = exp.state.picked[node.key];
        if (!item?.left && item?.until > now) continue;
        mesh.setMatrixAt(count++, matrix);
      }
      mesh.count = count;
      mesh.visible = count > 0;
      mesh.instanceMatrix.needsUpdate = true;
    }
  };
}
