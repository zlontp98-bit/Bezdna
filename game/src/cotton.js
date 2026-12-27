// Хлопок: куст с белыми коробочками. Собирается рукой, как ягоды (pickups.js), правила — RULES.cotton в world.js.
// Растёт на лугу (buildFlora) и в Долине луча, вне жилого кольца (planValley).
import * as THREE from '../vendor/three.min.js';
import { part, merge, T } from './flora.js';

const TAU = Math.PI * 2;
export const COTTON = { meadow: 34, valley: 40, apart: 9 };

export function cottonGeo() {
  const parts = [], up = new THREE.Vector3(0, 1, 0), dir = new THREE.Vector3(), q = new THREE.Quaternion();
  const puff = new THREE.IcosahedronGeometry(1, 0), cup = new THREE.ConeGeometry(0.1, 0.13, 5), one = new THREE.Vector3(1, 1, 1);
  // лист: две грани с изломом по жилке, видны с обеих сторон
  const leaf = new THREE.BufferGeometry();
  leaf.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, -0.13, 0.07, 0.17, 0, 0.03, 0.38, 0.13, 0.07, 0.17], 3));
  leaf.setIndex([0, 1, 2, 0, 2, 3, 2, 1, 0, 3, 2, 0]);
  const stem = (from, to, r) => {
    dir.subVectors(to, from);
    const len = dir.length(), m = new THREE.Matrix4().compose(from.clone().add(to).multiplyScalar(0.5), q.setFromUnitVectors(up, dir.normalize()), one);
    parts.push(part(new THREE.CylinderGeometry(r * 0.6, r, len, 5, 1, true), 0x7a6040, { sway: 0.4, m }));
  };
  const boll = (p, s) => {
    parts.push(part(cup, 0x8a6a3e, { sway: 0.6, m: T(p.x, p.y - 0.05 * s, p.z, s, s, s) }));
    for (let i = 0; i < 3; i++) {
      const a = (i / 2) * TAU + p.x * 9, d = i === 2 ? 0 : 0.075 * s, c = new THREE.Vector3(p.x + Math.cos(a) * d, p.y + (i === 2 ? 0.13 : 0.06) * s, p.z + Math.sin(a) * d);
      const r = 0.115 * s;
      parts.push(part(puff, i % 2 ? 0xfffdf4 : 0xf1ece0, { sway: 0.6, glow: 0.12, round: c, m: T(c.x, c.y, c.z, r, r, r) }));
    }
  };
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU + 0.3, r = i ? 0.3 + 0.07 * (i % 2) : 0.04, h = i ? 0.72 + 0.12 * ((i * 2) % 3) : 1.12;
    const foot = new THREE.Vector3(Math.cos(a) * 0.05, -0.08, Math.sin(a) * 0.05), top = new THREE.Vector3(Math.cos(a) * r, h, Math.sin(a) * r);
    stem(foot, top, 0.032);
    boll(top, 1.25);
    const side = foot.clone().lerp(top, 0.62), b = a + 1.1, end = new THREE.Vector3(side.x + Math.cos(b) * 0.2, side.y + 0.13, side.z + Math.sin(b) * 0.2);
    stem(side, end, 0.02);
    boll(end, 0.95);
    for (let k = 0; k < 4; k++) {
      const p = foot.clone().lerp(top, 0.25 + k * 0.18);
      parts.push(part(leaf, k % 2 ? 0x5f9a3e : 0x4a8236, { sway: 0.6, m: T(p.x, p.y, p.z, 1.05 - k * 0.13, 1, 1.05 - k * 0.13, a + k * 2.2) }));
    }
  }
  return merge(parts);
}
