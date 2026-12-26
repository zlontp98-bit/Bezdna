import * as THREE from '../vendor/three.min.js';
import { mulberry32 } from './noise.js';
import { part, merge, propMaterial, T } from './flora.js';
import { section } from './mother-tree.js';
import { addCyl } from './solids.js';

const { sin, cos, PI } = Math;
const tau = PI * 2;

// Сколько яиц на верхушке каждого из 18 деревьев рощи; null — гнезда нет.
// Первое дерево — материнское, самое высокое.
export const CLUTCH = [3, 1, 0, 1, null, 3, 1, 0, 1, null, 0, 3, 1, null, 3, 0, null, 1];

// Гнездо стоит у края спила, посередине самого широкого просвета между
// ветвями: центр и все выходы на ветки остаются свободными.
export function nestLayout(grove) {
  const nests = [];
  grove.trees.forEach((tree, id) => {
    const eggs = CLUTCH[id];
    if (eggs == null) return;
    const cap = section(tree, tree.height);
    const ways = tree.forks
      .filter((b) => b.steep && !b.leader)
      .map((b) => ((b.angle % tau) + tau) % tau)
      .sort((a, b) => a - b);
    let gap = 0,
      angle = 0;
    ways.forEach((a, i) => {
      const next = i + 1 < ways.length ? ways[i + 1] : ways[0] + tau;
      if (next - a > gap) {
        gap = next - a;
        angle = (a + next) / 2;
      }
    });
    const r = cap.r - 1.9;
    nests.push({
      tree: id,
      eggs,
      yaw: tree.seed,
      pos: [cap.x + r * cos(angle), tree.y + tree.height, cap.z + r * sin(angle)],
    });
  });
  return nests;
}

const solid = { stone: -1 }; // не тает вплотную к камере

function nestShape() {
  const rng = mulberry32(4107),
    list = [];
  const stick = new THREE.CylinderGeometry(0.5, 0.8, 1, 5);
  const woods = [0x6b4a2f, 0x8a6238, 0xa67c48, 0x574034, 0x94703f];
  // Плотная чаша под прутьями, чтобы сквозь них не просвечивал спил.
  const bowl = new THREE.LatheGeometry(
    [[0, 0.1], [0.62, 0.13], [0.9, 0.36], [1.05, 0.38], [1.24, 0.2], [1.3, 0]].map(([x, y]) => new THREE.Vector2(x, y)), 20);
  list.push(part(bowl, 0x4e3828, solid));
  // Прутья идут по кругу, каждый со своим наклоном, концы торчат наружу.
  const up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < 84; i++) {
    const a = i * 2.39996,
      ring = i % 4;
    const r = [1.24, 1.12, 0.96, 1.05][ring] + (rng() - 0.5) * 0.1,
      y = [0.13, 0.31, 0.37, 0.45][ring] + (rng() - 0.5) * 0.08;
    const lean = (rng() - 0.35) * 0.45;
    const dir = new THREE.Vector3(-sin(a) + cos(a) * lean, (rng() - 0.5) * 0.36, cos(a) + sin(a) * lean).normalize();
    const w = 0.055 + rng() * 0.05;
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(r * cos(a), y, r * sin(a)),
      new THREE.Quaternion().setFromUnitVectors(up, dir),
      new THREE.Vector3(w, 0.75 + rng() * 0.6, w));
    list.push(part(stick, woods[Math.floor(rng() * woods.length)], { ...solid, m }));
  }
  // Подстилка из листьев и пара голубых перьев.
  const leaf = new THREE.OctahedronGeometry(1);
  for (let i = 0; i < 16; i++) {
    const a = rng() * tau,
      r = 0.2 + rng() * 0.6;
    list.push(part(leaf, [0x6f8f3a, 0x93a846, 0xb99b4e][i % 3],
      { ...solid, m: T(r * cos(a), 0.17 + r * 0.12, r * sin(a), 0.19, 0.03, 0.1, rng() * tau) }));
  }
  for (const [a, s] of [[0.8, 1], [3.9, 0.8]])
    list.push(part(leaf, 0x67b9e8, { ...solid, m: T(1.12 * cos(a), 0.62, 1.12 * sin(a), 0.07 * s, 0.36 * s, 0.02, -a, 0.5) }));
  return merge(list);
}

// Радиус яйца на высоте v (от −1 до 1): книзу шире, кверху острее.
const eggRadius = (v) => Math.sqrt(1 - v * v) * (0.74 - 0.13 * v);

function eggShape() {
  const rng = mulberry32(911);
  const profile = Array.from({ length: 15 }, (_, i) => {
    const v = -cos((PI * i) / 14);
    return new THREE.Vector2(eggRadius(v), v);
  });
  const center = new THREE.Vector3();
  const list = [part(new THREE.LatheGeometry(profile, 20), 0x2f86e6, { ...solid, glow: 0.12, round: center })];
  // Крапинки: плоские пятнышки, лежащие на скорлупе.
  const dot = new THREE.SphereGeometry(1, 7, 4),
    z = new THREE.Vector3(0, 0, 1);
  for (let i = 0; i < 46; i++) {
    const v = 0.93 - (i / 45) * 1.75,
      a = i * 2.39996 + rng() * 0.5,
      r = eggRadius(v);
    const e = 0.01;
    const slope = (eggRadius(v + e) - eggRadius(v - e)) / (2 * e);
    const n = new THREE.Vector3(cos(a), -slope, sin(a)).normalize();
    const s = 0.035 + rng() ** 2 * 0.085;
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(r * cos(a), v, r * sin(a)),
      new THREE.Quaternion().setFromUnitVectors(z, n),
      new THREE.Vector3(s, s * (0.7 + rng() * 0.5), 0.014));
    list.push(part(dot, i % 4 ? 0x173a86 : 0xbfe6ff, { ...solid, m }));
  }
  return merge(list);
}

// Места яиц в гнезде: одно лежит посередине, три — венком.
const SIZE = 0.48; // половина высоты яйца, м
function eggMatrix(nest, i) {
  const a = nest.yaw + (i * tau) / 3,
    r = nest.eggs > 1 ? 0.42 : 0;
  const [x, y, z] = nest.pos;
  return T(x + r * cos(a), y + 0.14 + SIZE * 0.93, z + r * sin(a), SIZE, SIZE, SIZE, -a, nest.eggs > 1 ? -0.2 : 0.16);
}

// Сколько яиц сейчас лежит в гнезде.
export function eggsLeft(exp, nest, now = Date.now()) {
  const held = nest.node && exp.state.picked[nest.node.key];
  return held?.until > now ? held.left : nest.eggs;
}

export function valleyNests(exp, grove) {
  const nests = nestLayout(grove);
  const total = nests.reduce((n, nest) => n + nest.eggs, 0);
  const make = (geo, n) => {
    const mesh = new THREE.InstancedMesh(geo, propMaterial(), n);
    mesh.frustumCulled = mesh.visible = false;
    exp.scene.add(mesh);
    return mesh;
  };
  const bowls = make(nestShape(), nests.length),
    eggs = make(eggShape(), total);
  nests.forEach((nest, i) => {
    const [x, y, z] = nest.pos;
    bowls.setMatrixAt(i, T(x, y, z, 1, 1, 1, nest.yaw));
    addCyl(x, z, 1.2, y + 0.3, y - 0.3, false, true);
    if (!nest.eggs) return;
    nest.solid = addCyl(x, z, nest.eggs > 1 ? 0.7 : 0.35, y + 1.05, y, false, true);
    exp.node([x, y, z], 'blue_egg', nest.eggs);
    nest.node = exp.nodes.at(-1);
    Object.assign(nest.node, { key: 'nest:' + nest.tree, patch: true, nest });
  });
  let shown = '';
  return function update(p, visible, now) {
    bowls.visible = eggs.visible = visible;
    if (!visible) return;
    const left = nests.map((nest) => eggsLeft(exp, nest, now));
    if (left.join() === shown) return;
    shown = left.join();
    let k = 0;
    nests.forEach((nest, i) => {
      if (nest.solid) nest.solid.off = !left[i];
      for (let j = 0; j < left[i]; j++) eggs.setMatrixAt(k++, eggMatrix(nest, j));
    });
    eggs.count = k;
    eggs.instanceMatrix.needsUpdate = true;
  };
}
