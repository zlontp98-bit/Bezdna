// Кожаная броня на герое: куртка с меховым воротом, штаны с заплатами, ботинки и шлем с костяными рогами.
// Каждая вещь — свои меши, прикреплённые к туловищу, голове, рукам и ногам модели из player.js:
// они двигаются вместе с ними. Строятся, когда вещь впервые надели.
import { weld } from './weld.js';
import * as THREE from '../vendor/three.min.js';
import { part, merge, T, heroMaterial } from './flora.js';
import { wearIds } from './armor.js';

const PI = Math.PI, HIDE = 0x9a5f34, DARK = 0x6f4024, LIGHT = 0xc48a52, FUR = 0xe6d0a8, STRAP = 0x3f2616, BONE = 0xf6ecd4;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const at = (x, y, z, sx = 1, sy = sx, sz = sx, ax = 0, ay = 0, az = 0) => new THREE.Matrix4().compose(
  V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(ax, ay, az)), V(sx, sy, sz));
const ball = (w = 10, h = 7, from = 0, len = PI) => new THREE.SphereGeometry(1, w, h, 0, PI * 2, from, len);
// меховая опушка: кольцо из комочков
function fur(out, n, x, y, z, rx, rz, r, tilt = 0) {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * PI * 2, k = 0.86 + 0.28 * ((i * 7) % 5) / 4, px = x + Math.cos(a) * rx, pz = z + Math.sin(a) * rz, py = y - Math.sin(a) * rz * tilt;
    out.push(part(ball(6, 5), FUR, { m: T(px, py + (i % 2 ? 0.12 : -0.12) * r, pz, r * k), round: V(x + (px - x) * 0.72, py - r * 0.35, z + (pz - z) * 0.72) }));
  }
}

const SHAPE = {
  hide_helmet() {
    const c = V(0, 0.3, 0), p = [];
    // купол сдвинут назад, чтобы не закрывать глаза
    p.push(part(ball(18, 8, 0, PI * 0.5), HIDE, { m: at(0, 0.42, -0.035, 0.452, 0.27, 0.4, -0.2), round: c }));
    p.push(part(new THREE.TorusGeometry(1, 0.05, 5, 18, PI), DARK, { m: at(0, 0.42, -0.035, 0.462, 0.28, 0.4, -0.2) }));
    fur(p, 30, 0, 0.425, -0.035, 0.44, 0.38, 0.062, -0.2);
    for (const s of [-1, 1]) {
      // рога: два изогнутых куска кости
      p.push(part(new THREE.CylinderGeometry(0.045, 0.064, 0.15, 8), BONE, { m: at(s * 0.4, 0.62, -0.04, 1, 1, 1, 0, 0, -s * 0.85) }));
      p.push(part(new THREE.ConeGeometry(0.047, 0.19, 8), BONE, { m: at(s * 0.482, 0.752, -0.04, 1, 1, 1, 0, 0, -s * 0.18) }));
      p.push(part(new THREE.TorusGeometry(0.066, 0.016, 5, 10), STRAP, { m: at(s * 0.352, 0.578, -0.04, 1, 1, 1, PI / 2, s * 0.85, 0) }));
    }
    return { head: p };
  },
  hide_jacket() {
    const c = V(0, 0.66, 0), p = [];
    p.push(part(ball(20, 12, 0.35, PI * 0.62), HIDE, { m: T(0, 0.675, 0.008, 0.332, 0.275, 0.332), round: c }));
    fur(p, 20, 0, 0.88, 0.0, 0.215, 0.2, 0.062);
    // подол, полоса застёжки и костяные пуговицы
    p.push(part(new THREE.TorusGeometry(1, 0.055, 5, 20), DARK, { m: at(0, 0.49, 0.008, 0.262, 0.265, 0.4, PI / 2) }));
    for (const [y, z, a] of [[0.79, 0.311, -0.45], [0.7, 0.337, -0.1], [0.61, 0.33, 0.25]]) {
      p.push(part(new THREE.BoxGeometry(0.1, 0.095, 0.014), LIGHT, { m: at(0, y, z - 0.004, 1, 1, 1, a) }));
      p.push(part(new THREE.CapsuleGeometry(0.012, 0.055, 2, 6), BONE, { m: at(0, y, z + 0.011, 1, 1, 1, a, 0, PI / 2) }));
    }
    // заплата и ремень через грудь
    p.push(part(new THREE.BoxGeometry(0.1, 0.09, 0.016), DARK, { m: at(0.185, 0.6, 0.273, 1, 1, 1, 0.22, 0.6) }));
    p.push(part(new THREE.BoxGeometry(0.075, 0.065, 0.02), LIGHT, { m: at(0.186, 0.6, 0.275, 1, 1, 1, 0.22, 0.6) }));
    const sleeve = () => {
      const q = [part(new THREE.CapsuleGeometry(0.068, 0.17, 3, 9), HIDE, { m: T(0, -0.125, 0), round: V(0, -0.125, 0) }),
        part(ball(10, 7), DARK, { m: T(0, -0.015, 0, 0.096, 0.075, 0.096), round: V(0, -0.05, 0) })];
      fur(q, 12, 0, -0.262, 0, 0.056, 0.056, 0.036);
      return q;
    };
    return { rig: p, armL: sleeve(), armR: sleeve() };
  },
  hide_pants() {
    const p = [
      part(ball(20, 9, PI * 0.5, PI * 0.5), DARK, { m: T(0, 0.535, 0.005, 0.312, 0.265, 0.3), round: V(0, 0.55, 0) }),
      part(new THREE.TorusGeometry(1, 0.075, 6, 20), STRAP, { m: at(0, 0.53, 0.005, 0.305, 0.292, 0.36, PI / 2) }),
      part(new THREE.BoxGeometry(0.085, 0.07, 0.03), BONE, { m: at(0, 0.53, 0.312) }),
    ];
    const leg = (s) => [
      part(new THREE.CapsuleGeometry(0.093, 0.075, 3, 9), DARK, { m: T(0, -0.095, 0), round: V(0, -0.095, 0) }),
      part(new THREE.BoxGeometry(0.075, 0.07, 0.03), LIGHT, { m: at(s * 0.015, -0.11, 0.085, 1, 1, 1, 0, 0, s * 0.12) }),
    ];
    return { rig: p, legL: leg(-1), legR: leg(1) };
  },
  hide_boots() {
    const boot = () => {
      const q = [
        part(ball(12, 8), HIDE, { m: T(0, -0.255, 0.05, 0.142, 0.092, 0.202), round: V(0, -0.3, 0.05) }),
        part(ball(12, 5), STRAP, { m: T(0, -0.312, 0.05, 0.148, 0.034, 0.21), round: V(0, -0.27, 0.05) }),
        part(new THREE.CylinderGeometry(0.105, 0.105, 0.1, 12), HIDE, { m: T(0, -0.2, 0), round: V(0, -0.2, 0) }),
        part(new THREE.BoxGeometry(0.15, 0.02, 0.03), LIGHT, { m: at(0, -0.176, 0.155, 1, 1, 1, 0.75) }),
      ];
      fur(q, 17, 0, -0.15, 0, 0.098, 0.098, 0.038);
      return q;
    };
    return { legL: boot(), legR: boot() };
  },
};

// одна форма на всех: броня у героя и ботов одинаковая
const shapes = {};
const shape = (id) => (shapes[id] ||= Object.fromEntries(Object.entries(SHAPE[id]()).map(([k, list]) => [k, weld(merge(list))])));
// m — модель героя (buildModel), code — что надето (wearCode)
export function wearModel(m, code = 0) {
  if ((m.wearing || 0) === code) return;
  m.wearing = code;
  const on = new Set(wearIds(code)), have = (m.wear ||= {});
  for (const id of on) if (!have[id] && SHAPE[id]) {
    const parts = shape(id);
    have[id] = Object.keys(parts).map((k) => {
      const mesh = new THREE.Mesh(parts[k], heroMaterial());
      mesh.frustumCulled = false;
      mesh.layers.mask = m.root.layers.mask;
      m[k].add(mesh);
      return mesh;
    });
  }
  for (const id in have) for (const mesh of have[id]) mesh.visible = on.has(id);
}
