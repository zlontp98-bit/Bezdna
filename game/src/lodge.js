import * as THREE from '../vendor/three.min.js';
import { part, T } from './flora.js';

// Дом следопытов и зал гильдии объединяют зелёная медь, тёплое стекло и путеводная звезда.
// Детали входят в существующие пакеты геометрии, включая светящиеся вставки.
const oak = 0x573124, dark = 0x351e1c, copper = 0xd78142, brass = 0xffc963;
const blue = 0x19555d, deep = 0x143740, amber = 0xffab45, gem = 0x50f9e3;
const halfPi = Math.PI / 2;
const cube = new THREE.BoxGeometry();

function beam(parts, w, h, d, color, x, y, z, ry = 0, rz = 0, fx = {}) {
  parts.push(part(cube, color, { ...fx, m: T(x, y, z, w, h, d, ry, rz) }));
}

export function star(parts, x, y, z, r) {
  // Рельефная роза ветров на тёмной эмали. Внешний радиус вместе с лучами — 1.2 r.
  for (const [radius, c, dz] of [[1, brass, 0], [0.87, deep, 0.05]]) {
    parts.push(part(new THREE.CylinderGeometry(radius, radius, 0.12, 12).rotateX(halfPi), c,
      { m: T(x, y, z + dz * r, r) }));
  }
  for (let i = 0; i < 4; i++) {
    const a = i * halfPi, l = i % 2 ? 0.85 : 1.2;
    parts.push(part(new THREE.OctahedronGeometry(1), brass,
      { m: T(x - Math.sin(a) * l * r / 2, y + Math.cos(a) * l * r / 2, z + 0.13 * r,
        0.19 * r, l * r / 2, 0.09 * r, 0, a) }));
  }
  parts.push(part(new THREE.OctahedronGeometry(1), gem, { glow: 0.73, m: T(x, y, z + 0.22 * r, r * 0.34, r * 0.43, r * 0.3) }));
}

export function lantern(parts, x, y, z, k) {
  for (const [top, bot, h, dy, c] of [[0.10, 0.17, 0.24, 0.05, amber], [0.17, 0.08, 0.14, -0.14, 0xffdc83],
    [0.045, 0.21, 0.13, 0.23, blue], [0.09, 0.047, 0.09, -0.25, copper], [0.18, 0.18, 0.028, -0.068, oak]]) {
    parts.push(part(new THREE.CylinderGeometry(top, bot, h, 6), c, { glow: dy >= -0.14 && h >= 0.14 ? 0.88 : 0, m: T(x, y + dy * k, z, k) }));
  }
}

// Верстак. В домике два настольных прибора, в зале они вырастают в две отдельные станции.
export function workbench(parts, type, x, y, z, k = 1) {
  const block = (w, h, d, c, dx, dy, dz, rz = 0, glow = 0) =>
    beam(parts, w * k, h * k, d * k, c, x + dx * k, y + dy * k, z + dz * k, 0, rz, { glow });
  const ring = (r, tube, c, dx, dy, dz, ry = 0) =>
    parts.push(part(new THREE.TorusGeometry(r, tube, 4, 16), c, { m: T(x + dx * k, y + dy * k, z + dz * k, k, k, k, ry) }));
  if (type === 'research') {
    // Астролябия с образцом породы в подвесе и раскрытый альбом для зарисовок.
    block(2.18, 0.035, 0.77, blue, 0, 0.02, 0);
    block(0.82, 0.12, 0.53, dark, 0.5, 0.11, 0);
    ring(0.49, 0.052, copper, 0.5, 0.68, 0);
    ring(0.39, 0.03, brass, 0.5, 0.68, 0, 0.98);
    parts.push(part(new THREE.OctahedronGeometry(1), gem,
      { glow: 0.68, m: T(x + 0.5 * k, y + 0.68 * k, z, k * 0.16, k * 0.27, k * 0.16, 0, -0.3) }));
    for (const s of [-1, 1]) {
      block(0.4, 0.1, 0.54, 0xffe6aa, -0.58 + s * 0.2, 0.13, 0, s * 0.15);
      block(0.46, 0.04, 0.6, 0x9c3425, -0.58 + s * 0.22, 0.08, 0, s * 0.15);
      for (let i = 0; i < 4; i++) block(0.24, 0.01, 0.026, oak, -0.58 + s * 0.19, 0.181, -0.15 + i * 0.09, s * 0.15);
    }
  } else {
    // Приёмный раструб, маховик с зубцами и открытый лоток для деталей.
    block(1.96, 1.07, 0.8, deep, 0, 0.535, 0);
    block(2.04, 0.1, 0.88, copper, 0, 1.08, 0);
    block(0.76, 0.52, 0.05, 0x171820, 0.51, 0.55, 0.405);
    block(0.83, 0.09, 0.34, copper, 0.51, 0.28, 0.52);
    block(0.6, 0.075, 0.05, gem, 0.51, 0.91, 0.405, 0, 0.82);
    ring(0.33, 0.076, copper, -0.44, 0.57, 0.47);
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4;
      block(0.12, 0.14, 0.11, brass, -0.44 - Math.sin(a) * 0.405, 0.57 + Math.cos(a) * 0.405, 0.47, a);
      if (i % 2 === 0) block(0.09, 0.6, 0.08, copper, -0.44, 0.57, 0.47, a / 2);
    }
    block(0.19, 0.19, 0.15, brass, -0.44, 0.57, 0.51, Math.PI / 4);
    parts.push(part(new THREE.CylinderGeometry(0.54, 0.32, 0.45, 8), blue, { m: T(x + 0.36 * k, y + 1.34 * k, z, k) }));
    parts.push(part(new THREE.CylinderGeometry(0.46, 0.46, 0.03, 8), dark, { m: T(x + 0.36 * k, y + 1.56 * k, z, k) }));
  }
}

// Размеры совпадают с коллизиями в Settlement. Отсчёт высоты от пола домика.
export function buildLodge({ HW, HD, WALL, TH, DOOR }) {
  const base = [], walls = [], roof = [], inside = [];
  const stone = { stone: 1 }, plaster = 0xffdb9c;
  const w = HW * 2, d = HD * 2, jamb = HW - DOOR;
  const signs = [-1, 1];

  // Цоколь и дощатое крыльцо на высоте коллизии.
  beam(base, w + 0.24, 1.4, d + 0.24, 0x615956, 0, -0.85, 0, 0, 0, stone);
  beam(base, w + 0.31, 0.19, d + 0.31, 0xa39a8b, 0, -0.16, 0, 0, 0, stone);
  beam(base, w, 0.1, d, oak, 0, -0.05, 0);
  for (let i = 0; i < 12; i++) beam(base, w / 12 - 0.014, 0.055, d - TH, i % 3 ? 0xad7147 : 0xb97f53, (i - 5.5) * w / 12, -0.02, 0);
  beam(base, 2.1, 1.12, 0.88, 0x7d7168, 0, -0.8, HD + 0.45, 0, 0, stone);
  for (let i = 0; i < 3; i++) beam(base, 2.12, 0.1, 0.286, 0xad7245, 0, -0.2, HD + 0.15 + i * 0.3);

  // Тёплая штукатурка между тёмными стойками, обшивка нижнего пояса досками.
  for (const s of signs) {
    beam(walls, jamb, WALL, TH, plaster, s * (DOOR + jamb / 2), WALL / 2, HD - TH / 2);
    beam(walls, TH, WALL, d - 2 * TH, plaster, s * (HW - TH / 2), WALL / 2, 0);
    for (const t of signs) {
      const x = s * (HW - 0.1), z = t * (HD - 0.1);
      beam(walls, 0.41, WALL, 0.41, oak, x, WALL / 2, z);
      beam(walls, 0.48, 0.47, 0.48, 0x736962, x, 0.235, z, 0, 0, stone);
      for (const y of [0.53, WALL - 0.38]) beam(walls, 0.45, 0.09, 0.45, copper, x, y, z);
    }
    beam(walls, 0.22, 2.1, TH + 0.25, oak, s * (DOOR + 0.1), 1.05, HD - TH / 2);
    beam(walls, 0.29, 0.4, TH + 0.34, deep, s * (DOOR + 0.1), 0.2, HD - TH / 2);
    beam(walls, 0.46, 1.25, 0.065, blue, s * (DOOR + jamb / 2), 1.5, HD + 0.04);
    star(walls, s * (DOOR + jamb / 2), 1.51, HD + 0.077, 0.27);
    beam(walls, 0.6, 0.08, 0.16, oak, s * (DOOR + jamb / 2), 2.15, HD + 0.065);
    beam(walls, 0.42, 0.044, 0.07, brass, s * (DOOR + jamb / 2), 0.96, HD + 0.047);
    beam(walls, 0.11, 0.12, 0.57, dark, s * 1.16, 2.34, HD + 0.23);
    lantern(walls, s * 1.16, 2.01, HD + 0.41, 1.08);
  }
  beam(walls, w, WALL, TH, plaster, 0, WALL / 2, -HD + TH / 2);
  beam(walls, DOOR * 2 + 0.7, WALL - 2.05, TH + 0.15, oak, 0, (WALL + 2.05) / 2, HD - TH / 2);
  beam(walls, DOOR * 2 + 0.44, 0.075, 0.11, copper, 0, 2.13, HD + 0.06);
  for (let i = 0; i < 4; i++) {
    const c = [dark, 0x925332, 0xab673e, oak][i], y = 0.1 + i * 0.2;
    for (const s of signs) {
      beam(walls, jamb - 0.18, 0.196, TH + 0.13, c, s * (HW - jamb / 2), y, HD - TH / 2);
      beam(walls, TH + 0.13, 0.196, d - 0.54, c, s * (HW - TH / 2), y, 0);
    }
    beam(walls, w - 0.45, 0.196, TH + 0.13, c, 0, y, -HD + TH / 2);
  }

  // Двухсторонние окна с аркой, медным переплётом, ставнями и зеленью под окном.
  for (const s of signs) {
    const cx = s * (HW - TH / 2);
    for (const [r, dy, depth, c, glow] of [[0.69, 0, TH + 0.16, dark, 0], [0.575, 0.1, TH + 0.2, amber, 0.8]]) {
      walls.push(part(new THREE.CylinderGeometry(r, r, depth, 14).rotateZ(halfPi), c, { glow, m: T(cx, 1.64, 0) }));
      beam(walls, depth + 0.02, 0.73 - dy, r * 2, c, cx, 1.275 + dy / 2, 0, 0, 0, { glow });
    }
    beam(walls, TH + 0.27, 1.27, 0.07, oak, cx, 1.62, 0);
    beam(walls, TH + 0.26, 0.075, 1.19, oak, cx, 1.62, 0);
    beam(walls, TH + 0.38, 0.12, 1.6, oak, cx, 0.92, 0);
    for (const t of signs) {
      const z = t * 1.01;
      beam(walls, 0.21, WALL, 0.16, oak, s * HW, WALL / 2, t * 1.41);
      beam(walls, 0.08, 1.06, 0.49, blue, s * (HW + 0.055), 1.49, z);
      for (const y of [1.12, 1.86]) beam(walls, 0.09, 0.075, 0.52, deep, s * (HW + 0.09), y, z);
      beam(walls, 0.15, 0.84, 0.17, oak, s * (HW + 0.22), 2.24, t * 1.41, 0, -s * 0.73);
    }
    beam(walls, 0.34, 0.27, 1.48, 0x86412a, s * (HW + 0.16), 0.76, 0);
    beam(walls, 0.4, 0.06, 1.54, copper, s * (HW + 0.17), 0.86, 0);
    for (let i = -4; i <= 4; i++) {
      const x = s * (HW + 0.31), z = i * 0.15;
      walls.push(part(new THREE.IcosahedronGeometry(0.17), i % 2 ? 0x4d8c46 : 0x8dbd46, { m: T(x, 0.92, z, 1, 0.72, 1) }));
      if (i % 2) walls.push(part(new THREE.OctahedronGeometry(0.093), i < 0 ? 0xff945b : 0xffcd48, { m: T(x + s * 0.08, 1.04, z) }));
    }
  }

  // Крутой конёк и пологие свесы. Каждая полоса — ряд кровли с отдельной кромкой.
  const profile = [[0, 2.15], [1.65, 0.8], [HW + 0.51, 0]];
  const shape = new THREE.Shape();
  for (const [x, y] of [...profile.slice(1).reverse().map(([x,y]) => [-x,y]), ...profile]) shape.lineTo(x, y);
  shape.closePath();
  const gable = new THREE.ExtrudeGeometry(shape, { depth: 0.2, bevelEnabled: false });
  for (const s of signs) {
    roof.push(part(gable, plaster, { m: T(0, WALL, s * HD - 0.1) }));
    beam(roof, w + 1.01, 0.24, 0.3, oak, 0, WALL - 0.06, s * HD);
    for (const t of signs) {
      beam(roof, 0.14, 1.12, 0.19, oak, t * 1.11, WALL + 0.56, s * (HD + 0.13));
      beam(roof, 0.14, 1.48, 0.22, oak, t * 0.56, WALL + 0.55, s * (HD + 0.15), 0, -t * 0.84);
    }
    beam(roof, 0.24, 2.09, 0.25, oak, 0, WALL + 1.04, s * (HD + 0.15));
    beam(roof, 0.27, 0.25, d + 1.27, dark, s * (HW + 0.34), WALL, 0);
    for (let j = 0; j < profile.length - 1; j++) {
      const [x0, y0] = profile[j], [x1, y1] = profile[j + 1];
      const len = Math.hypot(x1 - x0, y1 - y0), a = Math.atan2(y0 - y1, x1 - x0);
      const x = s * (x0 + x1) / 2, y = WALL + (y0 + y1) / 2;
      for (let i = 0; i < 4; i++) {
        const f = (i - 1.5) / 4;
        beam(roof, len / 4 + 0.04, 0.18, d + 1.04, i % 2 ? blue : 0x246970, x + f * s * (x1 - x0), y + f * (y1 - y0) + 0.08, 0, 0, -s * a + s * 0.08);
      }
      for (const t of signs) {
        beam(roof, len + 0.18, 0.28, 0.2, dark, x, y, t * (HD + 0.51), 0, -s * a);
        beam(roof, len + 0.1, 0.073, 0.21, copper, x, y + 0.061, t * (HD + 0.54), 0, -s * a);
      }
    }
  }
  star(roof, 0, WALL + 0.84, HD + 0.31, 0.61);
  beam(roof, 0.34, 0.26, d + 1.42, copper, 0, WALL + 2.19, 0);
  beam(roof, 0.61, 1.63, 0.61, 0x8b7b68, 1.61, WALL + 1.34, -0.95, 0, 0, stone);
  beam(roof, 0.77, 0.16, 0.77, oak, 1.61, WALL + 2.12, -0.95);
  for (const y of [2.26, 2.42]) beam(roof, 0.45, 0.17, 0.45, y < 2.3 ? copper : dark, 1.61, WALL + y, -0.95);
  workbench(inside, 'recycle', HW - 1.11, 0.82, 0.83, 0.19);
  workbench(inside, 'research', HW - 0.64, 0.82, 0.93, 0.21);
  return { base, walls, roof, inside };
}
