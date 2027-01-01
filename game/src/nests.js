import * as THREE from '../vendor/three.min.js';
import { mulberry32 } from './noise.js';
import { part, merge, propMaterial, T } from './flora.js';
import { section } from './mother-tree.js';
import { addCyl, addMeshTop } from './solids.js';

const { sin, cos, PI } = Math;
const tau = PI * 2;

// Сколько яиц на верхушке каждого из 18 деревьев рощи; null — гнезда нет.
// Первое дерево — материнское, самое высокое.
export const CLUTCH = [3, 1, 0, 1, null, 3, 1, 0, 1, null, 0, 3, 1, null, 3, 0, null, 1];

const R = 5; // радиус модели гнезда, м
const HALF = 1.7; // половина высоты яйца в такой модели, м
const LEDGE = 0.9; // свободная дорожка вокруг гнезда: на неё вылезают и с неё идут на ветви

// Гнездо занимает почти весь спил. Каждое яйцо лежит и собирается отдельно.
export function nestLayout(grove) {
  const nests = [];
  grove.trees.forEach((tree, id) => {
    const count = CLUTCH[id];
    if (count == null) return;
    const cap = section(tree, tree.height),
      y = tree.y + tree.height,
      size = (cap.r - LEDGE) / R;
    const eggs = Array.from({ length: count }, (_, i) => {
      const angle = tree.seed + (i * tau) / 3,
        r = count > 1 ? 1.62 * size : 0;
      return { angle, r: 0.76 * HALF * size, pos: [cap.x + r * cos(angle), y + 0.12, cap.z + r * sin(angle)] };
    });
    nests.push({ tree: id, eggs, size, yaw: tree.seed, pos: [cap.x, y, cap.z] });
  });
  return nests;
}

const solid = { stone: -1 }; // не тает вплотную к камере

// Поперечный разрез чаши (радиус, высота). Снаружи и внутри пологие склоны,
// поэтому через край герой переходит пешком. По этой же форме идёт опора.
const BOWL = [[0, 0.1], [3, 0.12], [3.55, 0.5], [3.95, 0.86], [4.3, 0.86], [4.65, 0.5], [R, 0]];
const bowlShape = () => new THREE.LatheGeometry(BOWL.map(([x, y]) => new THREE.Vector2(x, y)), 40);

function nestShape() {
  const rng = mulberry32(4107),
    list = [part(bowlShape(), 0x4e3828, solid)];
  const stick = new THREE.CylinderGeometry(0.5, 0.75, 1, 4);
  const woods = [0x6b4a2f, 0x8a6238, 0xa67c48, 0x574034, 0x94703f];
  // Ветки идут по кругу, каждая со своим наклоном, концы торчат наружу.
  const up = new THREE.Vector3(0, 1, 0);
  const rings = [[4.78, 0.2], [4.58, 0.47], [4.36, 0.74], [4.1, 0.84], [3.86, 0.7], [3.6, 0.44]];
  for (let i = 0; i < 168; i++) {
    const a = i * 2.39996,
      [r0, y0] = rings[i % rings.length];
    const r = r0 + (rng() - 0.5) * 0.22,
      y = y0 + (rng() - 0.5) * 0.12;
    const lean = (rng() - 0.4) * 0.42;
    const dir = new THREE.Vector3(-sin(a) + cos(a) * lean, (rng() - 0.5) * 0.24, cos(a) + sin(a) * lean).normalize();
    const w = 0.13 + rng() * 0.13;
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(r * cos(a), y, r * sin(a)),
      new THREE.Quaternion().setFromUnitVectors(up, dir),
      new THREE.Vector3(w, 1.5 + rng() * 1.5, w));
    list.push(part(stick, woods[Math.floor(rng() * woods.length)], { ...solid, m }));
  }
  // Подстилка из листьев и несколько голубых перьев.
  const leaf = new THREE.OctahedronGeometry(1);
  for (let i = 0; i < 60; i++) {
    const a = i * 2.39996,
      r = 3.2 * Math.sqrt((i + 0.5) / 60);
    list.push(part(leaf, [0x6f8f3a, 0x93a846, 0xb99b4e][i % 3],
      { ...solid, m: T(r * cos(a), 0.14, r * sin(a), 0.45 + rng() * 0.2, 0.05, 0.24, rng() * tau) }));
  }
  for (const [a, s] of [[0.8, 1], [2.6, 0.75], [3.9, 0.9], [5.4, 0.7]])
    list.push(part(leaf, 0x67b9e8, { ...solid, m: T(4.15 * cos(a), 1.35, 4.15 * sin(a), 0.2 * s, 0.95 * s, 0.05, -a, 0.5) }));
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
  const dot = new THREE.CircleGeometry(1, 8),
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
      new THREE.Vector3(r * cos(a), v, r * sin(a)).addScaledVector(n, 0.006),
      new THREE.Quaternion().setFromUnitVectors(z, n),
      new THREE.Vector3(s, s * (0.7 + rng() * 0.5), 1));
    list.push(part(dot, i % 4 ? 0x173a86 : 0xbfe6ff, { ...solid, m }));
  }
  return merge(list);
}

function eggMatrix({ size }, { angle, pos: [x, y, z] }, lone) {
  const h = HALF * size;
  return T(x, y + h * 0.95, z, h, h, h, -angle, lone ? 0.12 : -0.1);
}

// Опора чаши: те же склоны, что видит игрок.
function addBowl({ pos: [x, y, z], size }) {
  const g = bowlShape().toNonIndexed();
  g.applyMatrix4(T(x, y, z, size));
  return addMeshTop(g.attributes.position.array, 0.2, { soft: true, under: y - 0.3 });
}

const SEEN = 230; // дальше гнёзда не рисуем, м

export function valleyNests(exp, grove) {
  const nests = nestLayout(grove);
  const make = (geo, n) => {
    const mesh = new THREE.InstancedMesh(geo, propMaterial(), n);
    mesh.frustumCulled = mesh.visible = false;
    mesh.name = 'гнёзда';   // из-под земли их не рисуем (main.js, drawScene)
    exp.scene.add(mesh);
    return mesh;
  };
  const bowls = make(nestShape(), nests.length),
    shells = make(eggShape(), nests.reduce((n, nest) => n + nest.eggs.length, 0));
  for (const nest of nests) {
    nest.matrix = T(...nest.pos, nest.size, nest.size, nest.size, nest.yaw);
    addBowl(nest);
    nest.eggs.forEach((egg, i) => {
      const [x, y, z] = egg.pos;
      egg.matrix = eggMatrix(nest, egg, nest.eggs.length === 1);
      egg.solid = addCyl(x, z, egg.r, y + HALF * 1.9 * nest.size, y - 0.3, false, true);
      exp.node([x, y, z], 'blue_egg', 1);
      egg.node = exp.nodes.at(-1);
      Object.assign(egg.node, { key: `nest:${nest.tree}:${i}`, patch: true, egg });
    });
  }
  let shown = '';
  return function update(p, visible, now) {
    bowls.visible = shells.visible = visible;
    if (!visible) return;
    let mark = '';
    for (const nest of nests) {
      nest.near = Math.hypot(nest.pos[0] - p.x, nest.pos[2] - p.z) < SEEN;
      mark += nest.near ? '+' : '-';
      for (const egg of nest.eggs) {
        const gone = exp.state.picked[egg.node.key]?.until > now;
        // Новое яйцо не вырастает прямо в герое: ждём, пока он отойдёт.
        if (gone) egg.away = true;
        else if (egg.away && Math.hypot(egg.pos[0] - p.x, egg.pos[1] - p.y, egg.pos[2] - p.z) > egg.r + 0.6) egg.away = false;
        egg.solid.off = !!egg.away;
        mark += egg.away ? 0 : 1;
      }
    }
    if (mark === shown) return;
    shown = mark;
    let n = 0,
      k = 0;
    for (const nest of nests) {
      if (!nest.near) continue;
      bowls.setMatrixAt(n++, nest.matrix);
      for (const egg of nest.eggs) if (!egg.away) shells.setMatrixAt(k++, egg.matrix);
    }
    bowls.count = n;
    shells.count = k;
    bowls.instanceMatrix.needsUpdate = shells.instanceMatrix.needsUpdate = true;
  };
}
