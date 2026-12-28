// Железная руда: серая глыба с рыжими жилами. Разбивается киркой тем же кодом, что и валуны (mine.js),
// правила — RULES.iron в world.js. В пещерах её много (planIronCave), в горах мало: нижние склоны
// вокруг луга (planIronHills) и скалы Долины луча (planValley в valley-trees.js).
import * as THREE from '../vendor/three.min.js';
import { part, merge, rockSolid } from './flora.js';
import { mulberry32, SEED } from './noise.js';
import { heightAt, normalAt, streamAt, waterAt, POOLS } from './terrain.js';
import { blockedByStone } from './solids.js';
import { footR } from './player.js';
import { inLiftMouth } from './lift-plan.js';
import { ROUTES } from './bots/routes.js';

const TAU = Math.PI * 2;
export const IRON = { cave: 90, apart: 9, hills: 12, valley: 22 };

export function ironGeo(rock) {
  const P = rock.attributes.position, v = new THREE.Vector3(), best = new THREE.Vector3(), d = new THREE.Vector3();
  const parts = [];
  const lump = new THREE.DodecahedronGeometry(1, 0), COL = [0xc4602f, 0xe08a48, 0xb5532a, 0xcdb294];
  for (let i = 0; i < 13; i++) {
    // точки ровно по верхней половине камня, вершина модели, самая дальняя в эту сторону
    const h = 0.12 + 0.84 * ((i + 0.5) / 13), a = i * 2.4, r = Math.sqrt(1 - h * h);
    d.set(Math.cos(a) * r, h, Math.sin(a) * r);
    let top = -1;
    for (let k = 0; k < P.count; k++) { const q = v.fromBufferAttribute(P, k).dot(d); if (q > top) { top = q; best.copy(v); } }
    const s = 0.17 + 0.09 * ((i * 7) % 5) / 4;
    const m = new THREE.Matrix4().compose(best.multiplyScalar(0.86), new THREE.Quaternion().setFromEuler(new THREE.Euler(i, i * 2, i * 3)), new THREE.Vector3(s * 1.35, s, s * 0.85));
    parts.push(part(lump, COL[i % 4], { m, glow: 0.1 }));
  }
  const base = rock.clone(), C = base.attributes.color;
  for (let k = 0; k < C.count; k++) C.setXYZ(k, 0.39, 0.365, 0.355);
  return merge([base, ...parts]);
}

// Наборы экземпляров по клеткам: чего не видно, то не рисуется. Возвращает записи для Miner.
export function buildIron(scene, list, geo, rockGeo, material, cell = 64) {
  const cells = new Map(), records = [], meshes = [], dummy = new THREE.Object3D();
  for (const t of list) { const k = Math.floor(t.x / cell) + ',' + Math.floor(t.z / cell); (cells.get(k) || cells.set(k, []).get(k)).push(t); }
  for (const L of cells.values()) {
    const mesh = new THREE.InstancedMesh(geo, material, L.length);
    L.forEach((t, i) => {
      dummy.position.set(t.x, t.y - 0.15 * t.s, t.z);
      dummy.rotation.set((t.hue - 0.5) * 0.3, t.rot, 0);
      dummy.scale.set(t.s, t.s * (0.8 + t.hue * 0.25), t.s * 0.95);
      dummy.updateMatrix();
      const m = dummy.matrix.clone();
      mesh.setMatrixAt(i, m);
      records.push({ ore: 'iron', mesh, i, x: t.x, y: t.y, z: t.z, s: t.s, m, solid: rockSolid(rockGeo, m, t) });
    });
    mesh.computeBoundingSphere();
    mesh.boundingSphere.radius += 1;
    mesh.matrixAutoUpdate = false;
    scene.add(mesh); meshes.push(mesh);
  }
  return { records, meshes };
}

// Тропы, по которым ходят боты: глыба на них не встаёт
const trail = new Set();
export function onTrail(x, y, z, r) {
  if (!trail.size) for (const p of Object.values(ROUTES)) for (const q of p) trail.add(Math.round(q[0]) + ',' + Math.round(q[2]) + ',' + Math.round(q[1] / 6));
  const R = Math.ceil(r), yy = y / 6;
  for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) for (const h of [Math.floor(yy), Math.ceil(yy)])
    if (trail.has((Math.round(x) + i) + ',' + (Math.round(z) + j) + ',' + h)) return true;
  return false;
}

// Пещеры: у стен ходов, залов и спусков. Инструменты (пол, ровное место, занятость) даёт planCave.
export function planIronCave({ F, floor, flatAt, free, used, inPit, inBox, spots, slick }) {
  const rnd = mulberry32(SEED + 91), out = [];
  const wall = (x, y, z, dx, dz) => { let d = 0; while (d < 14 && F(x + dx * d, y, z + dz * d) > 0) d += 0.7; return d; };
  // пол под опорными точками ищем один раз: это самая долгая часть
  const places = spots.filter(([x, y, z]) => inBox(x, y, z)).map(([x, y, z]) => [x, floor(x, y, z, 30), z]).filter((q) => q[1] !== null);
  for (let pass = 0; pass < 6 && out.length < IRON.cave; pass++) for (const [cx, g, cz] of places) {
    if (out.length >= IRON.cave) break;
    const a = rnd() * TAU, s = 0.8 + rnd() * 0.6, hue = rnd(), rot = rnd() * TAU;
    if (out.some((o) => Math.abs(o.y - g) < 8 && Math.hypot(o.x - cx, o.z - cz) < IRON.apart * 0.6)) continue;   // здесь уже есть
    const dx = Math.cos(a), dz = Math.sin(a), to = wall(cx, g + 1.2, cz, dx, dz), back = wall(cx, g + 1.2, cz, -dx, -dz);
    if (to >= 13.9 || to + back < 2 * s + 3) continue;            // проход рядом с глыбой остаётся
    const k = Math.max(0, to - s * 1.1), x = cx + dx * k, z = cz + dz * k, y = floor(x, g + 1.6, z, 4);
    if (y === null || !inBox(x, y, z) || inPit(x, y, z) || slick?.(x, y, z) || inLiftMouth(x, y + 1, z)) continue;
    if (out.some((o) => Math.hypot(o.x - x, o.z - z) < 1 || (Math.abs(o.y - y) < 8 && Math.hypot(o.x - x, o.z - z) < IRON.apart))) continue;
    if (!free(x, y, z, s + 0.2) || onTrail(x, y, z, s + 1.5) || !flatAt(x, y, z, s * 0.5, 1.4 * s)) continue;
    used.push([x, y, z, s + 0.3]);
    out.push({ x, y, z, s, rot, hue });
  }
  return out;
}

// Горы вокруг луга: нижние склоны, куда героя пускает невидимая стена (footR)
export function planIronHills(trees) {
  const rnd = mulberry32(SEED + 92), out = [], n = new THREE.Vector3();
  for (let i = 0; i < 6000 && out.length < IRON.hills; i++) {
    const a = rnd() * TAU, x0 = Math.cos(a), z0 = Math.sin(a), r = footR(x0 * 230, z0 * 230) - 3 - rnd() * 16;
    const x = x0 * r, z = z0 * r, y = heightAt(x, z), s = 0.95 + rnd() * 0.6, hue = rnd(), rot = rnd() * TAU;
    normalAt(x, z, n, 0.8);
    if (n.y < 0.78 || y < 8 || streamAt(x, z) > 0.01 || waterAt(x, z) > -1e8 || blockedByStone(x, z, s + 0.4)) continue;
    if (POOLS.some((p) => Math.hypot(x - p.x, z - p.z) < p.rad + 6)) continue;
    if (trees.some((t) => Math.hypot(t.x - x, t.z - z) < 1.6 + s) || out.some((o) => Math.hypot(o.x - x, o.z - z) < 45)) continue;
    out.push({ x, y, z, s, rot, hue });
  }
  return out;
}
