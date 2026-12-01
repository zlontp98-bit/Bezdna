import * as THREE from '../vendor/three.min.js';
import { part, merge, T } from './flora.js';

// ОСТАНКИ ПРОШЛЫХ ИСКАТЕЛЕЙ (вместо ящиков). Пока — только модели для макета.
// Вид: 'sit' — сидит у стены, привалившись, рюкзак рядом, тусклый фонарь;
//      'grave' — могилка: кучка камней, палка с обрывком ткани, рюкзак у камней;
//      'deep' — лежит лицом вниз, тянется вперёд, порос светящимися грибами.
// Локальные координаты: y вверх, лицо смотрит в +z, спина (стена) — в −z.
const BONE = 0xb0a586, BONE2 = 0x8c826b, DARK = 0x16110d, CANVAS = 0x5d4c33, CANVAS2 = 0x4a3b27,
  ROLL = 0x6a3528, STRAP = 0x2f241a, IRON = 0x3d3a36, CLOTH = 0x7a2c25, CLOTH2 = 0x5a2620, WOOD = 0x4a3524;

const V = (a) => new THREE.Vector3(a[0], a[1], a[2]);
// кость (или палка) между двумя точками
function bone(P, a, b, r, col = BONE, seg = 5) {
  const va = V(a), vb = V(b), d = vb.clone().sub(va), L = d.length();
  const g = new THREE.CylinderGeometry(r * 0.85, r, L, seg);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  P.push(part(g, col, { m: new THREE.Matrix4().compose(va.add(vb).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1)) }));
  // утолщения-суставы на концах
  P.push(part(new THREE.SphereGeometry(r * 1.35, 5, 4), col, { m: T(a[0], a[1], a[2]) }));
  P.push(part(new THREE.SphereGeometry(r * 1.35, 5, 4), col, { m: T(b[0], b[1], b[2]) }));
}
const M = (p, rx, ry, rz, s = [1, 1, 1]) => new THREE.Matrix4().compose(V(p), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), V(s));

// череп: p — центр, rx/ry/rz — наклон. Глазницы — тёмные впадины, нижняя челюсть чуть отвисла
function skull(P, p, rx, ry, rz) {
  const m = M(p, rx, ry, rz), at = (x, y, z, s) => m.clone().multiply(M([x, y, z], 0, 0, 0, s));
  P.push(part(new THREE.SphereGeometry(0.115, 9, 7), BONE, { m: at(0, 0.02, -0.01, [0.92, 1, 1.08]) }));
  P.push(part(new THREE.BoxGeometry(0.15, 0.08, 0.1), BONE, { m: at(0, -0.06, 0.05, [1, 1, 1]) }));   // скулы
  for (const x of [-0.045, 0.045]) P.push(part(new THREE.SphereGeometry(0.03, 6, 5), DARK, { m: at(x, -0.02, 0.095, [1, 1.1, 0.6]) }));
  P.push(part(new THREE.ConeGeometry(0.018, 0.04, 3), DARK, { m: at(0, -0.065, 0.1, [1, 1, 0.5]) }));   // нос
  P.push(part(new THREE.BoxGeometry(0.12, 0.035, 0.08), BONE2, { m: at(0, -0.125, 0.06).multiply(M([0, 0, 0], 0.35, 0, 0)) })); // челюсть
  for (let i = -2; i <= 2; i++) P.push(part(new THREE.BoxGeometry(0.014, 0.02, 0.012), 0xe2dac2, { m: at(i * 0.022, -0.095, 0.105) }));
}

// грудная клетка: дуги-рёбра, открытые вперёд, позвоночник сзади
function ribs(P, base, top, lean) {
  for (let i = 0; i < 6; i++) {
    const t = i / 5, y = base[1] + (top[1] - base[1]) * t, z = base[2] + (top[2] - base[2]) * t, x = base[0] + (top[0] - base[0]) * t;
    const r = 0.1 + Math.sin(t * Math.PI * 0.85 + 0.25) * 0.055;
    const g = new THREE.TorusGeometry(r, 0.011, 3, 10, Math.PI * 1.45);
    P.push(part(g, i === 2 ? BONE2 : BONE, { m: M([x, y, z], Math.PI / 2 + lean + 0.25, 0, Math.PI * 0.27 + Math.PI, [1, 0.8, 1]) }));
  }
}

// рюкзак: мешок, клапан, скатка сверху, лямки; open — клапан откинут, нутро тёмное
function backpack(P, p, ry, tilt = 0.12, open = false) {
  const m = M(p, tilt, ry, 0.08), at = (x, y, z, s = [1, 1, 1], rx = 0, rz = 0) => m.clone().multiply(M([x, y, z], rx, 0, rz, s));
  P.push(part(new THREE.SphereGeometry(0.2, 8, 6), CANVAS, { m: at(0, 0.24, 0, [1.05, 1.35, 0.75]) }));
  P.push(part(new THREE.BoxGeometry(0.3, 0.32, 0.24), CANVAS, { m: at(0, 0.2, -0.01) }));
  P.push(part(new THREE.BoxGeometry(0.26, 0.16, 0.06), CANVAS2, { m: at(0, 0.16, 0.14) }));                  // карман
  if (open) {
    P.push(part(new THREE.CylinderGeometry(0.12, 0.13, 0.04, 8), DARK, { m: at(0, 0.47, 0) }));             // горловина
    P.push(part(new THREE.BoxGeometry(0.3, 0.025, 0.24), CANVAS2, { m: at(0, 0.4, 0.2, [1, 1, 1], -1.2) })); // клапан висит спереди
  } else P.push(part(new THREE.BoxGeometry(0.32, 0.03, 0.27), CANVAS2, { m: at(0, 0.45, 0.03, [1, 1, 1], 0.25) }));
  P.push(part(new THREE.CylinderGeometry(0.075, 0.075, 0.42, 8).rotateZ(Math.PI / 2), ROLL, { m: at(0, 0.52, -0.04) })); // скатка
  for (const x of [-0.12, 0.12]) {
    P.push(part(new THREE.BoxGeometry(0.035, 0.008, 0.18), STRAP, { m: at(x, 0.52, -0.04, [1, 1, 1], 0, 0) }));
    P.push(part(new THREE.TorusGeometry(0.13, 0.014, 3, 8, Math.PI), STRAP, { m: at(x, 0.24, -0.16, [1, 1.3, 0.6], 0, Math.PI / 2).multiply(M([0, 0, 0], 0, Math.PI / 2, 0)) }));
  }
  P.push(part(new THREE.CylinderGeometry(0.05, 0.05, 0.14, 7), IRON, { m: at(0.2, 0.2, 0, [1, 1, 1], 0, 0.1) }));  // фляга
}

// фонарь: каркас + тусклое стекло. Возвращает точку для огонька
function lantern(P, p, lean = 0) {
  const m = M(p, 0, 0, lean), at = (x, y, z, s = [1, 1, 1]) => m.clone().multiply(M([x, y, z], 0, 0, 0, s));
  P.push(part(new THREE.CylinderGeometry(0.075, 0.085, 0.03, 6), IRON, { m: at(0, 0.015, 0) }));
  P.push(part(new THREE.CylinderGeometry(0.055, 0.055, 0.14, 6), 0xffb35a, { glow: 0.85, m: at(0, 0.1, 0) }));
  for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + 0.4; P.push(part(new THREE.BoxGeometry(0.012, 0.16, 0.012), IRON, { m: at(Math.cos(a) * 0.065, 0.1, Math.sin(a) * 0.065) })); }
  P.push(part(new THREE.ConeGeometry(0.08, 0.06, 6), IRON, { m: at(0, 0.2, 0) }));
  P.push(part(new THREE.TorusGeometry(0.04, 0.008, 3, 8, Math.PI), IRON, { m: at(0, 0.23, 0) }));
  return new THREE.Vector3(0, 0.1, 0).applyMatrix4(m);
}

// светящийся гриб на костях (глубокий вид)
function shroom(P, p, s, col = 0x7fe0c8) {
  P.push(part(new THREE.CylinderGeometry(0.012 * s, 0.018 * s, 0.07 * s, 5), 0xd9e6d0, { glow: 0.3, m: T(p[0], p[1] + 0.035 * s, p[2]) }));
  P.push(part(new THREE.SphereGeometry(0.045 * s, 7, 4, 0, Math.PI * 2, 0, Math.PI / 2), col, { glow: 0.9, m: T(p[0], p[1] + 0.065 * s, p[2], 1, 0.6, 1) }));
}

// обрывок ткани: несколько полос-лоскутов, свисающих с точки
function rag(P, p, ry, len, col) {
  for (let i = 0; i < 3; i++) {
    const w = 0.09 - i * 0.02, L = len * (1 - i * 0.22);
    P.push(part(new THREE.PlaneGeometry(w, L, 1, 2), i % 2 ? CLOTH2 : col, { m: M([p[0] + Math.cos(ry) * i * 0.05, p[1] - L / 2, p[2] - Math.sin(ry) * i * 0.05], 0.06 * i, ry, 0.1 - i * 0.08) }));
    P.push(part(new THREE.PlaneGeometry(w, L, 1, 2), i % 2 ? CLOTH2 : col, { m: M([p[0] + Math.cos(ry) * i * 0.05, p[1] - L / 2, p[2] - Math.sin(ry) * i * 0.05], 0.06 * i, ry + Math.PI, -(0.1 - i * 0.08)) }));
  }
}

function sitter(P) {
  const lights = [];
  // таз и позвоночник: спина привалилась назад, голова свесилась набок
  P.push(part(new THREE.TorusGeometry(0.1, 0.03, 4, 8, Math.PI * 1.3), BONE, { m: M([0, 0.12, -0.02], -0.3, 0, Math.PI * 1.15) }));
  const spine = [[0, 0.14, -0.06], [0.01, 0.3, -0.12], [0.02, 0.46, -0.17], [0.04, 0.6, -0.18]];
  for (let i = 1; i < spine.length; i++) bone(P, spine[i - 1], spine[i], 0.022, BONE2);
  ribs(P, [0.015, 0.36, -0.06], [0.035, 0.58, -0.1], -0.35);
  // ключицы
  bone(P, [0.04, 0.6, -0.15], [0.19, 0.57, -0.15], 0.012); bone(P, [0.04, 0.6, -0.15], [-0.13, 0.58, -0.14], 0.012);
  skull(P, [0.13, 0.7, -0.07], 0.55, 0.35, -0.55);
  // правая рука висит, кисть на земле; левая лежит на коленях
  bone(P, [0.19, 0.56, -0.15], [0.27, 0.31, -0.08], 0.018); bone(P, [0.27, 0.31, -0.08], [0.31, 0.05, 0.12], 0.014);
  for (let i = 0; i < 4; i++) bone(P, [0.31, 0.04, 0.12], [0.33 + i * 0.015, 0.015, 0.2 + i * 0.01], 0.006);
  bone(P, [-0.13, 0.57, -0.14], [-0.22, 0.33, 0.0], 0.018); bone(P, [-0.22, 0.33, 0.0], [-0.03, 0.25, 0.2], 0.014);
  // ноги: одна вытянута, другая согнута в колене
  bone(P, [0.08, 0.12, 0.0], [0.13, 0.1, 0.42], 0.026); bone(P, [0.13, 0.1, 0.42], [0.16, 0.04, 0.82], 0.02);
  P.push(part(new THREE.BoxGeometry(0.08, 0.05, 0.16), BONE2, { m: M([0.17, 0.04, 0.9], 0, 0.15, 0.6) }));
  bone(P, [-0.09, 0.12, 0.0], [-0.13, 0.36, 0.3], 0.026); bone(P, [-0.13, 0.36, 0.3], [-0.17, 0.04, 0.5], 0.02);
  P.push(part(new THREE.BoxGeometry(0.08, 0.05, 0.16), BONE2, { m: M([-0.18, 0.03, 0.58], 0, -0.1, 0) }));
  // выцветший шарф на шее — свисает на рёбра
  P.push(part(new THREE.TorusGeometry(0.08, 0.03, 4, 10), CLOTH, { m: M([0.05, 0.61, -0.14], Math.PI / 2 - 0.4, 0, 0) }));
  rag(P, [0.02, 0.6, -0.07], 0.3, 0.3, CLOTH);
  // обломок кирки у бедра
  bone(P, [-0.34, 0.02, 0.32], [-0.05, 0.02, 0.62], 0.02, WOOD);
  P.push(part(new THREE.BoxGeometry(0.3, 0.04, 0.05), IRON, { m: M([-0.34, 0.03, 0.32], 0, 0.8, 0) }));
  backpack(P, [0.6, 0, -0.08], -0.5, 0.15);
  lights.push(lantern(P, [-0.5, 0, 0.12], 0.0));
  return lights;
}

function grave(P) {
  const lights = [];
  // холмик из камней
  const stones = [[0, 0.1, 0, 0.26], [0.32, 0.08, 0.1, 0.2], [-0.3, 0.08, 0.06, 0.21], [0.12, 0.09, 0.4, 0.19], [-0.16, 0.08, 0.42, 0.18], [0.05, 0.27, 0.18, 0.19], [0.2, 0.08, -0.3, 0.17], [-0.2, 0.09, -0.26, 0.18], [0.02, 0.07, 0.72, 0.16], [-0.04, 0.38, -0.02, 0.15]];
  stones.forEach(([x, y, z, r], i) => P.push(part(new THREE.DodecahedronGeometry(r, 0), [0x5b5751, 0x4c4843, 0x67625a][i % 3], { stone: 1, m: T(x, y, z, 1.2, 0.75, 1, i * 1.7, i * 0.3) })));
  // палка-крест с перекладиной, на ней обрывок ткани
  bone(P, [0.0, 0.1, -0.5], [0.04, 1.35, -0.52], 0.03, WOOD, 6);
  bone(P, [-0.22, 1.05, -0.5], [0.28, 1.08, -0.52], 0.022, WOOD, 5);
  P.push(part(new THREE.TorusGeometry(0.035, 0.012, 3, 6), STRAP, { m: M([0.03, 1.06, -0.51], 0, 0, 0) }));
  rag(P, [0.18, 1.07, -0.5], 0.1, 0.55, CLOTH);
  // фонарь висит на перекладине
  bone(P, [-0.16, 1.05, -0.5], [-0.16, 0.86, -0.5], 0.004, IRON, 3);
  lights.push(lantern(P, [-0.16, 0.62, -0.5], 0.05));
  // череп на камнях — как знак
  skull(P, [0.02, 0.56, 0.0], -0.15, 0.3, 0.08);
  // рюкзак прислонён к холмику, рядом кость и фляга
  backpack(P, [0.62, 0, 0.35], -1.1, -0.25, true);
  bone(P, [-0.5, 0.02, 0.5], [-0.2, 0.02, 0.8], 0.022);
  // записка, прижатая камнем
  P.push(part(new THREE.PlaneGeometry(0.16, 0.2).rotateX(-Math.PI / 2), 0xd8ccaa, { m: M([0.38, 0.012, 0.75], 0, 0.4, 0) }));
  P.push(part(new THREE.DodecahedronGeometry(0.06, 0), 0x4c4843, { stone: 1, m: T(0.4, 0.04, 0.7) }));
  return lights;
}

function fallen(P) {
  const lights = [];
  // лежит лицом вниз, правая рука тянется вперёд, рюкзак ещё на спине
  const sp = [[0, 0.08, -0.45], [0, 0.1, -0.25], [0, 0.11, -0.05], [0, 0.1, 0.15]];
  for (let i = 1; i < sp.length; i++) bone(P, sp[i - 1], sp[i], 0.022, BONE2);
  P.push(part(new THREE.TorusGeometry(0.1, 0.03, 4, 8, Math.PI * 1.3), BONE, { m: M([0, 0.07, -0.5], Math.PI / 2, 0, 0) }));
  ribs(P, [0, 0.1, -0.25], [0, 0.12, 0.08], Math.PI / 2 - 0.25);
  skull(P, [0.05, 0.1, 0.32], -1.25, 0.5, 0.2);
  bone(P, [0.15, 0.1, 0.12], [0.32, 0.05, 0.4], 0.018); bone(P, [0.32, 0.05, 0.4], [0.36, 0.03, 0.72], 0.014);
  for (let i = 0; i < 4; i++) bone(P, [0.36, 0.03, 0.72], [0.33 + i * 0.025, 0.015, 0.82], 0.006);
  bone(P, [-0.15, 0.1, 0.12], [-0.3, 0.05, -0.05], 0.018); bone(P, [-0.3, 0.05, -0.05], [-0.25, 0.03, 0.22], 0.014);
  bone(P, [0.09, 0.07, -0.52], [0.14, 0.05, -0.95], 0.026); bone(P, [0.14, 0.05, -0.95], [0.12, 0.04, -1.35], 0.02);
  bone(P, [-0.09, 0.07, -0.52], [-0.25, 0.05, -0.92], 0.026); bone(P, [-0.25, 0.05, -0.92], [-0.18, 0.15, -1.3], 0.02);
  backpack(P, [0, 0.14, -0.18], 0, -Math.PI / 2 + 0.2, true);
  rag(P, [0.1, 0.22, -0.05], 1.2, 0.18, CLOTH);
  // грибы проросли сквозь кости и рюкзак
  [[0.05, 0.16, -0.3, 1.3], [-0.12, 0.12, -0.15, 1], [0.14, 0.12, 0.0, 0.8], [-0.05, 0.25, -0.15, 1.1], [0.0, 0.17, 0.35, 0.7], [-0.25, 0.02, -0.7, 1.6], [0.3, 0.02, -0.6, 1.2], [0.25, 0.03, 0.55, 0.9], [-0.35, 0.02, 0.3, 1.4], [0.1, 0.27, -0.25, 0.8]]
    .forEach(([x, y, z, s], i) => shroom(P, [x, y, z], s * 1.4, i % 3 ? 0x7fe0c8 : 0x9fb8ff));
  // в вытянутой руке — погасший фонарь на боку, чуть тлеет
  const g = lantern(P, [0.48, 0.07, 0.9], Math.PI / 2 - 0.1);
  lights.push(g);
  return lights;
}

// собрать модель: { geo, lights: [Vector3 в локальных координатах] }
export function remainsModel(kind) {
  const P = [];
  const lights = kind === 'grave' ? grave(P) : kind === 'deep' ? fallen(P) : sitter(P);
  return { geo: merge(P), lights };
}
