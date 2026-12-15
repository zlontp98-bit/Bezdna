import * as THREE from '../vendor/three.min.js';
import { merge, part, propMaterial, T } from './flora.js';

// Тара экспедиции. Печать повторена со всех сторон, цвет кристалла
// показывает разряд груза. Вся группа использует обычный свет и туман мира.
const TAU = Math.PI * 2;
const BRASS = 0xffbf57, GOLD = 0xffe6a1, IRON = 0x173341, JADE = 0x24827f;
const GEMS = [0x30ffd8, 0x6daaff, 0xffb538].map(c => new THREE.Color(c));
const cube = new THREE.BoxGeometry(), jewel = new THREE.OctahedronGeometry();
const piece = (g, c, m, glow = 0) => part(g, c, { m, glow, stone: -1 });

// Непрерывный профиль с фасками. Участки без краски — дубовые клёпки
// с тёмными швами и светлым срезом. Щелей и перекрывающихся поверхностей нет.
function profile(parts, rows, sides) {
  const planks = [0x91512e, 0xa2643a, 0x84472d, 0xab673b, 0x8e4e32];
  for (let j = 1; j < rows.length; j++) {
    const [y, r] = rows[j - 1], [top, radius, paint, glow] = rows[j];
    const band = new THREE.CylinderGeometry(radius, r, top - y, paint ? sides : 3 * sides, 1, true, -Math.PI / sides);
    if (!paint) {
      const p = band.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const k = i % (sides * 3 + 1);
        const a = (Math.floor(k / 3) - 0.5 + [0, 0.06, 0.15][k % 3]) * TAU / sides;
        const edge = (k % 3 === 1 ? 0.988 : 1) * (p.getY(i) > 0 ? radius : r);
        p.setX(i, edge * Math.sin(a));
        p.setZ(i, edge * Math.cos(a));
      }
    }
    const g = piece(band, paint || 0xffffff, T(0, (top + y) * 0.5, 0), glow);
    if (!paint) {
      const c = g.attributes.color;
      for (let i = 0; i < sides; i++) {
        const wood = new THREE.Color(planks[i % planks.length]);
        for (let v = 0; v < 18; v++) {
          const light = v < 6 ? 0.38 : v < 12 ? 1.31 : 1;
          c.setXYZ(i * 18 + v, wood.r * light, wood.g * light, wood.b * light);
        }
      }
    }
    parts.push(g);
  }
}

function cask() {
  const parts = [];
  profile(parts, [
    [-0.08, 0.413], [0.07, 0.423, IRON], [0.09, 0.425, BRASS], [0.23, 0.442],
    [0.24, 0.475, IRON], [0.32, 0.49, JADE], [0.337, 0.468, 0x62c5a5],
    [0.62, 0.502], [0.903, 0.468], [0.92, 0.49, IRON], [1, 0.475, JADE],
    [1.01, 0.442, 0x62c5a5], [1.15, 0.425], [1.16, 0.437, IRON],
    [1.215, 0.438, 0x23615f], [1.235, 0.423, BRASS, 0.14],
  ], 12);
  // Дощатая крышка с обечайкой и латунной пробкой.
  parts.push(piece(new THREE.RingGeometry(0.375, 0.423, 12, 1, Math.PI / 12).rotateX(-Math.PI / 2), BRASS, T(0, 1.235, 0)));
  parts.push(piece(new THREE.CircleGeometry(0.375, 12, Math.PI / 12).rotateX(-Math.PI / 2), 0x905330, T(0, 1.235, 0)));
  for (const x of [-0.225, -0.075, 0.075, 0.225]) {
    parts.push(piece(cube, 0x452920, T(x, 1.236, 0, 0.012, 0.004, Math.abs(x) > 0.1 ? 0.575 : 0.72)));
  }
  parts.push(piece(new THREE.CylinderGeometry(0.085, 0.1, 0.024, 8), BRASS, T(0, 1.247, 0)));
  parts.push(piece(new THREE.CylinderGeometry(0.057, 0.06, 0.022, 8), IRON, T(0, 1.26, 0)));
  for (let i = 0; i < 12; i++) {
    const a = i * TAU / 12, x = Math.sin(a), z = Math.cos(a);
    for (const y of [0.28, 0.96]) {
      parts.push(piece(jewel, GOLD, T(x * 0.467, y, z * 0.467, 0.027, 0.027, 0.024, a), 0.25));
    }
    if (i % 3) continue;
    for (const [radius, w, color, glow] of [[0.469, 0.32, IRON, 0], [0.487, 0.275, BRASS, 0.43], [0.499, 0.2, IRON, 0]]) {
      parts.push(piece(cube, color, T(x * radius, 0.62, z * radius, w, w, 0.04, a, Math.PI / 4), glow));
    }
    parts.push(piece(jewel, GOLD, T(x * 0.5, 0.384, z * 0.5, 0.03, 0.055, 0.022, a), 0.6));
  }
  return merge(parts);
}

function sack() {
  const parts = [];
  profile(parts, [
    [-0.06, 0.24], [0.08, 0.31, 0x56372d], [0.11, 0.325, BRASS],
    [0.27, 0.36, 0x215c63], [0.39, 0.322, JADE], [0.55, 0.132, 0x42a895],
    [0.56, 0.16, 0x985139], [0.615, 0.16, BRASS, 0.38], [0.69, 0.22, JADE],
  ], 10);
  parts.push(piece(new THREE.CircleGeometry(0.22, 10, 0).rotateX(-Math.PI / 2), IRON, T(0, 0.689, 0)));
  for (let i = 0; i < 5; i++) {
    const a = i * TAU / 5;
    parts.push(piece(jewel, GOLD, T(0.337 * Math.sin(a), 0.271, 0.337 * Math.cos(a), 0.049, 0.089, 0.049, a), 0.64));
    parts.push(piece(jewel, i % 2 ? GOLD : 0x7affea, T(0.107 * Math.sin(a), 0.68, 0.107 * Math.cos(a), 0.074, 0.12, 0.074, a, 0.4), 0.52));
  }
  return merge(parts);
}

function instances(scene, geo, count) {
  const mesh = new THREE.InstancedMesh(geo, propMaterial(), count);
  mesh.frustumCulled = mesh.matrixAutoUpdate = mesh.visible = false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(mesh);
  return mesh;
}

const pos = new THREE.Vector3(), scale = new THREE.Vector3(), q = new THREE.Quaternion();
const angles = new THREE.Euler(), matrix = new THREE.Matrix4();
function place(mesh, x, y, z, yaw, sx = 1, sy = sx, sz = sx, tilt = 0, color = null) {
  matrix.compose(pos.set(x, y, z), q.setFromEuler(angles.set(0, yaw, tilt)), scale.set(sx, sy, sz));
  if (color) mesh.setColorAt(mesh.count, color);
  mesh.setMatrixAt(mesh.count++, matrix);
}

export class SalvageView {
  constructor(scene, sites) {
    this.sites = sites;
    const n = sites.length;
    this.barrels = instances(scene, cask(), n);
    this.bags = instances(scene, sack(), n);
    this.gems = instances(scene, piece(jewel, 0xffffff, null, 0.86), 4 * n);
    this.chips = instances(scene, piece(cube, 0xb37246), 10 * n);
    this.batches = [this.barrels, this.bags, this.gems, this.chips];
  }

  update(time, playerPos) {
    for (const mesh of this.batches) mesh.count = 0;
    for (const s of this.sites) {
      const { x, y, z } = s;
      if ((x - playerPos.x) ** 2 + (y - playerPos.y) ** 2 + (z - playerPos.z) ** 2 > 64 ** 2) continue;
      const age = time - s.brokenTime, yaw = x * 1.7 + z * 0.43;
      const tint = GEMS[s.kind];
      if (s.stage === 'barrel') {
        const t = time - s.hitTime;
        const tilt = t >= 0 && t < 0.3 ? 0.11 * Math.sin(41 * t) * (1 - t / 0.3) : 0;
        place(this.barrels, x, y, z, yaw, 1, 1, 1, tilt);
        for (let i = 0; i < 4; i++) {
          // Камни движутся вместе с печатью даже во время удара.
          const a = yaw + i * TAU / 4;
          const dx = Math.sin(i * TAU / 4) * 0.519;
          const shift = dx * (Math.cos(tilt) - 1) - 0.62 * Math.sin(tilt);
          const up = dx * Math.sin(tilt) + 0.62 * Math.cos(tilt);
          place(this.gems, x + Math.sin(a) * 0.519 + shift * Math.cos(yaw), y + up,
            z + Math.cos(a) * 0.519 - shift * Math.sin(yaw), a, 0.085, 0.123, 0.047, 0, tint);
        }
      } else {
        if (s.stage === 'loot') {
          const k = Math.max(0, Math.min(1, age / 0.55));
          const base = y + (1 - k) * (0.32 + 1.5 * k);
          place(this.bags, x, base, z, yaw + k * 1.8);
          place(this.gems, x, base + 1.04 + Math.sin(time * 3) * 0.068, z, time, 0.087, 0.152, 0.087, 0, tint);
        }
        // Разлёт досок заканчивается независимо от того, успели ли уже забрать мешок.
        if (age >= 0 && age < 0.68) {
          for (let i = 0; i < 10; i++) {
            const a = yaw + i * TAU / 10, r = 0.34 + age * (0.87 + i % 3 * 0.39);
            const h = 0.62 + age * (1.3 + i % 4 * 0.53 - 6 * age);
            const k = Math.min(1, (0.68 - age) * 5);
            place(this.chips, x + r * Math.sin(a), y + Math.max(0.045, h), z + r * Math.cos(a),
              a + age * 5, 0.129 * k, (0.31 + i % 3 * 0.123) * k, 0.051 * k, age * 9 + i * 0.12);
          }
        }
      }
    }
    for (const mesh of this.batches) {
      mesh.visible = mesh.count > 0;
      if (!mesh.visible) continue;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }
}
