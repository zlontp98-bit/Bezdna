import * as THREE from '../vendor/three.min.js';
import { COTTON } from './cotton.js';
import { IRON, buildIron } from './iron.js';
import { mulberry32 } from './noise.js';
import { propMaterial, rockSolid, stoneTint, T } from './flora.js';
import { UW, VALLEY_LAYER, uwGround, uwSpace, uwReach, meadow, nearLake, onRamp, stampShade, commitShade } from './underworld.js';
import { solidObjectAt } from './solids.js';
import { branchPoint } from './grove.js';
import { roadsNear } from './valley-alps.js';

const { sin, cos, PI, hypot } = Math,
  TAU = 2 * PI;

// Рощицы стоят на ровных полках: у корней великанов и на трёх террасах. Жилое кольцо
// (80–145 м) остаётся свободным, чтобы деревья не вырастали внутри построенных домов.
const RINGS = [
  [68, 78, 3],
  [148, 181, 7],
  [198, 226, 4],
  [244, 270, 3],
];

// Одинаковая расстановка у всех игроков: только место, без сеток. busy — занятые точки [x, z, радиус].
export function planValley(grove, busy = []) {
  const rnd = mulberry32(9127);
  const out = { leaf: [], pine: [], bush: [], rock: [], iron: [], cotton: [] };
  const taken = [...busy];
  function put(kind, x, z, s, room) {
    const y = uwGround(x, z);
    if (y == null || meadow(x, z) || nearLake(x, z, room + 2) || uwSpace(x, z, y + 3) == null || !uwReach(x, z) || onRamp(x, z, room + 3)) return false;
    for (const [i, j] of [[1.2, 0], [-1.2, 0], [0, 1.2], [0, -1.2]])
      if (Math.abs((uwGround(x + i, z + j) ?? 1e9) - y) > 0.55) return false;
    if (grove.trees.some((t) => hypot(t.x - x, t.z - z) < 15 + room)) return false;
    if (taken.some(([u, v, r]) => hypot(u - x, v - z) < r + room)) return false;
    // Дерево не должно протыкать ветки, лианы и другие тела над собой, поэтому проверяем всю его высоту.
    for (let h = 1; h <= (kind === 'leaf' || kind === 'pine' ? 6.5 * s : 1); h += 1.2)
      if (solidObjectAt(x, y + h, z, h > 3 ? 2 : 1)) return false;
    taken.push([x, z, room]);
    out[kind].push({ x, y, z, s, rot: rnd() * TAU, hue: rnd() });
    return true;
  }
  for (const [r0, r1, count] of RINGS) {
    const start = rnd() * TAU;
    for (let g = 0, tries = 0; g < count && tries < count * 12; tries++) {
      const a = start + ((g + 0.55 * rnd()) / count) * TAU + tries * 0.21,
        r = r0 + rnd() * (r1 - r0);
      const cx = UW.CX + r * cos(a),
        cz = UW.CZ + r * sin(a);
      const pine = rnd() < 0.3;
      if (!put(pine ? 'pine' : 'leaf', cx, cz, 1.25 + rnd() * 0.5, 2.6)) continue;
      g++;
      const around = (kind, n, near, far, size, room) => {
        for (let i = 0, k = 0; i < n && k < n * 6; k++) {
          const b = rnd() * TAU,
            d = near + rnd() * (far - near);
          if (put(kind, cx + d * cos(b), cz + d * sin(b), size(), room)) i++;
        }
      };
      around(pine ? 'pine' : 'leaf', 1 + Math.floor(rnd() * 2), 4.8, 8, () => 0.8 + rnd() * 0.6, 2.2);
      around('rock', 1, 4, 8, () => 1.3 + rnd() * 1.1, 1.8);
      around('rock', 1, 4, 10, () => 0.6 + rnd() * 0.4, 0.8);
      around('bush', 3, 2.6, 9, () => 0.8 + rnd() * 0.7, 1);
    }
  }
  // Одинокие ёлки на макушках скал: по ним видно, насколько велики глыбы.
  for (let n = 0, tries = 0; n < 46 && tries < 5000; tries++) {
    const a = rnd() * TAU, r = 175 + rnd() * 250, x = UW.CX + r * cos(a), z = UW.CZ + r * sin(a);
    // Дороги склона и балкон пещеры остаются свободны.
    let road = r > 385 && Math.abs(z - UW.CZ) < 40 && x < UW.CX;
    roadsNear(x - UW.CX, z - UW.CZ, (q, { half }) => { if (hypot(q[0] - x + UW.CX, q[2] - z + UW.CZ) < half + 3) road = true; });
    if (road) continue;
    const up = (uwGround(x, z) ?? -1e9) - UW.Y0;   // у самого свода ёлке тесно
    if (up > 48 + rnd() * 30 && up < 165 && put('pine', x, z, 1.1 + rnd() * 0.9, 2.4)) n++;
  }
  // Железная руда: немного, только на скалах, в стороне от дорог
  for (let tries = 0; out.iron.length < IRON.valley && tries < 6000; tries++) {
    const a = rnd() * TAU, r = 150 + rnd() * 270, x = UW.CX + r * cos(a), z = UW.CZ + r * sin(a), s = 0.95 + rnd() * 0.6;
    if ((uwGround(x, z) ?? -1e9) - UW.Y0 < 14 || (r > 385 && Math.abs(z - UW.CZ) < 40 && x < UW.CX)) continue;
    let near = out.iron.some((o) => hypot(o.x - x, o.z - z) < 32);
    roadsNear(x - UW.CX, z - UW.CZ, (q, { half }) => { if (hypot(q[0] - x + UW.CX, q[2] - z + UW.CZ) < half + 2.5) near = true; });
    if (!near) put('iron', x, z, s, s + 0.8);
  }
  // Хлопок: на ровных местах по обе стороны от жилого кольца
  for (let tries = 0; out.cotton.length < COTTON.valley && tries < 6000; tries++) {
    const a = rnd() * TAU, r = tries % 4 ? 149 + rnd() * 140 : 62 + rnd() * 16, x = UW.CX + r * cos(a), z = UW.CZ + r * sin(a);
    if (out.cotton.every((o) => hypot(o.x - x, o.z - z) > COTTON.apart)) put('cotton', x, z, 0.95 + rnd() * 0.35, 0.9);
  }
  return out;
}

// Мягкие тени от крон великанов и от маленьких деревьев ложатся в общую карту тени долины.
export function shadeValley(grove, plan) {
  for (const t of grove.trees) {
    stampShade(t.x, t.z, 21, 0, 0.62);
    for (const b of [...t.arms, ...t.forks]) {
      const [x, y, z] = branchPoint(b, 0.98, 0);
      stampShade(x, z, b.fork ? 6 : 12, y - (uwGround(x, z) ?? t.y), 0.5);
    }
  }
  for (const { x, z, s } of [...plan.leaf, ...plan.pine]) stampShade(x, z, 3.7 * s, 2.5 * s, 0.6);
  for (const { x, z, s } of [...plan.rock, ...plan.bush, ...plan.iron]) stampShade(x, z, 1.7 * s, 0, 0.45);
  commitShade();
}

export function plantValley({ scene, geos, grove, player, wood, mine, busy, covered }) {
  const plan = planValley(grove, busy);
  // Дом стоит на месте дерева или камня: убираем их уже после расстановки, иначе от одного дома сдвинулся бы весь лес
  for (const kind in plan) plan[kind] = plan[kind].filter((o) => !covered?.(o));
  shadeValley(grove, plan);
  const col = new THREE.Color();
  const meshes = {};
  for (const [kind, list] of Object.entries(plan)) {
    if (!list.length || kind === 'iron' || kind === 'cotton') continue;
    const mesh = (meshes[kind] = new THREE.InstancedMesh(geos[kind], propMaterial(), list.length));
    list.forEach((o, i) => {
      const rock = kind === 'rock';
      o.m = rock
        ? T(o.x, o.y - 0.12 * o.s, o.z, o.s, o.s * (0.75 + 0.3 * o.hue), o.s * 0.9, o.rot, (o.hue - 0.5) * 0.3)
        : T(o.x, o.y - 0.1, o.z, o.s, o.s, o.s, o.rot);
      mesh.setMatrixAt(i, o.m);
      if (rock) stoneTint(col.setScalar(0.5 + 0.14 * o.hue));
      else if (kind === 'pine') col.setHSL(0.38 + 0.05 * o.hue, 0.44, 0.27 + 0.05 * o.hue);
      else if (kind === 'leaf' && o.hue > 0.86) col.setHSL(0.09, 0.58, 0.43);
      else col.setHSL(0.27 + 0.09 * o.hue, 0.46, kind === 'bush' ? 0.36 : 0.3 + 0.05 * o.hue);
      mesh.setColorAt(i, col);
    });
    mesh.computeBoundingSphere();
    mesh.boundingSphere.radius += 6;
    mesh.matrixAutoUpdate = false;
    mesh.layers.set(VALLEY_LAYER);
    scene.add(mesh);
  }
  // Обычные деревья рубятся тем же топором, а камни разбиваются той же киркой, что и наверху.
  const trees = [];
  for (const kind of ['leaf', 'pine'])
    plan[kind].forEach((o, i) => {
      const c = { x: o.x, z: o.z, r: (kind === 'leaf' ? 0.42 : 0.36) * o.s, y0: o.y - 0.6, y1: o.y + 4.5 * o.s };
      player.addCollider(c);
      trees.push({ mesh: meshes[kind], i, x: o.x, y: o.y - 0.1, z: o.z, s: o.s, rot: o.rot, col: c });
    });
  wood.add(trees, VALLEY_LAYER);
  mine.add(
    plan.rock.map((o, i) => ({
      mesh: meshes.rock, i, x: o.x, y: o.y, z: o.z, s: o.s, m: o.m, solid: rockSolid(geos.rock, o.m, o),
    })),
    VALLEY_LAYER
  );
  const iron = buildIron(scene, plan.iron, geos.iron, geos.rock, propMaterial(), 160);
  for (const mesh of iron.meshes) mesh.layers.set(VALLEY_LAYER);
  mine.add(iron.records, VALLEY_LAYER);
  return plan;
}
