import * as THREE from '../vendor/three.min.js';
import { merge, part, propMaterial, T } from './flora.js';
import { addBox, addCyl } from './solids.js';
import { UW } from './underworld.js';
import { TEMPLE_FLOOR } from './valley-plan.js';
import { mulberry32 } from './noise.js';

const stone = 0x848786,
  pale = 0xa5a393,
  slate = 0x434956,
  jade = 0x2d6871,
  gold = 0xf5b551,
  light = 0x64ffe1;
const block = new THREE.BoxGeometry(),
  gem = new THREE.OctahedronGeometry(),
  pebble = new THREE.DodecahedronGeometry();
const tau = Math.PI * 2;

// Местный ноль — пол внутреннего двора. Неподвижная кладка рисуется одним мешем.
export function buildTemple(scene, seals) {
  const root = new THREE.Group(),
    rng = mulberry32(512);
  root.position.set(UW.CX, UW.Y0 + TEMPLE_FLOOR, UW.CZ);
  scene.add(root);
  const parts = [];
  function flush() {
    const mesh = new THREE.Mesh(merge(parts), propMaterial());
    root.add(mesh);
    parts.length = 0;
    return mesh;
  }
  function draw(g, c, x, y, z, w, h, d, turn = 0, glow = 0, tilt = 0) {
    parts.push(
      part(g, c, { m: T(x, y, z, w, h, d, turn, tilt), stone: [stone, pale, slate].includes(c) ? 1 : 0, glow })
    );
  }
  const box = (...v) => draw(block, ...v);
  function wall(c, x, base, z, w, h, d, roof = false) {
    box(c, x, base + h / 2, z, w, h, d);
    const a = addBox(UW.CX + x, UW.CZ + z, w / 2, d / 2, 0, root.position.y + base + h, root.position.y + base);
    a.roof = roof;
    a.climb = !roof;
    return a;
  }
  function disc(c, x, y, z, r, h, ratio = 1) {
    draw(new THREE.CylinderGeometry(ratio, 1, 1, 12), c, x, y, z, r, h, r);
  }
  function garden(x, y, z, w) {
    for (let j = 0; j < 6; j++) {
      const a = x + (rng() - 0.5) * w,
        b = z + (rng() - 0.5) * w;
      draw(pebble, j % 2 ? 0x648440 : 0x95ab42, a, y, b, 0.42 + rng() * 0.52, 0.2 + rng() * 0.33, 0.56, j);
      for (let k = 0, n = Math.floor(rng() * 6); k < n; k++)
        draw(gem, k % 2 ? 0x437948 : 0x72933e, a, y - 0.34 * k, b, 0.15, 0.45, 0.2, 0, 0, 0.36 * Math.sin(k * 2));
    }
  }
  function pillar(x, z, h) {
    addCyl(UW.CX + x, UW.CZ + z, 1.21, root.position.y + h, root.position.y, true);
    box(slate, x, 0.25, z, 3.3, 0.5, 3.3);
    disc(pale, x, 0.82, z, 1.64, 0.72, 0.81);
    disc(jade, x, 1.4, z, 1.3, 0.54);
    disc(gold, x, 1.65, z, 1.33, 0.11);
    const count = Math.ceil((h - 2.6) / 1.8);
    const dh = (h - 2.6) / count;
    for (let j = 0; j < count; j++)
      disc(j % 3 ? pale : stone, x, 1.7 + (j + 0.5) * dh, z, 1.17 - (0.1 * j) / count, dh - 0.025, 0.98);
    disc(jade, x, h - 0.75, z, 1.17, 0.37, 1.3);
    disc(gold, x, h - 0.54, z, 1.53, 0.1);
    box(pale, x, h - 0.25, z, 3.23, 0.5, 3.23);
    for (let k = 0; k < 4; k++) {
      const a = (k * tau) / 4;
      draw(gem, gold, x + Math.cos(a) * 1.13, 2.38, z + Math.sin(a) * 1.13, 0.34, 0.81, 0.34);
    }
    garden(x, h, z, 2.8);
    // Свисающие лианы и светлые соцветия на наружных гранях.
    for (let j = 0; j < 4; j++) {
      const length = 2 + Math.floor(rng() * (h - 0.8));
      const a = z + 1.8 * rng() - 1;
      for (let k = 0; k < length; k++) {
        const v = a + 0.18 * Math.sin(k * 0.89);
        draw(gem, k % 2 ? 0x47845b : 0x629442, x + 1.65, h - k * 0.47, v, 0.21, 0.56, 0.14, 0, 0, 0.24 * Math.cos(k));
        if (k === length - 1) draw(gem, 0xff995d, x + 1.78, h - k * 0.47 - 0.4, v, 0.13, 0.31, 0.16, 0, 0.7);
      }
    }
  }
  wall(slate, 0, -3, 0, 38, 3, 36);
  // Ряды старых облицовочных блоков на цоколе.
  for (const side of [-1, 1])
    for (let i = 0; i < 5; i++) {
      const z = side * (6.55 + i * 2.52);
      box(i % 2 ? slate : stone, 19, -1.05, z, 0.46, 1.8, 2.48);
      box(pale, 19, -0.17, z, 0.79, 0.38, 2.5);
      garden(19.3, 0.03, z, 1.6);
    }
  // Швы между плитами открывают тёмное основание.
  for (let i = 0; i < 10; i++)
    for (let j = 0; j < 10; j++)
      box(rng() < 0.72 ? stone : pale, i * 3.8 - 17.1, -0.08, j * 3.6 - 16.2, 3.77, 0.2, 3.57);
  for (let i = 0; i < 8; i++) wall(i % 2 ? pale : stone, 24.25 - i * 0.7, -2.5, 0, 0.701, 0.925 + i * 0.225, 10);
  for (const side of [-1, 1]) {
    pillar(17, side * 6.4, 11);
    pillar(16, side * 15, side === 1 ? 6 : 9);
    pillar(-7, side * 8, side === 1 ? 8 : 4);
    pillar(6, side * 7.5, side === 1 ? 4.7 : 7);
    for (let j = 0; j < 3; j++) wall(pale, 17, 8.6 + j * 0.8, side * (5.2 - 0.49 * j), 2.52, 0.8, 1.4 + j * 0.48, true);
    box(gold, 17, 11.15, side * 4, 2.95, 0.22, 7.8);
    garden(17, 12.58, side * 5, 3.8);
    for (let j = 0; j < 4; j++) {
      const z = side * (8.5 + j * 2);
      wall(stone, 18, -0.05, z, 1.1, 1.4 + 0.85 * Math.sin(j + side), 2);
    }
    for (let j = 0; j < 5; j++) {
      const z = side * (8.6 + j * 2);
      wall(stone, -18, -0.1, z, 1.55, 2 + 1.23 * Math.cos(j + side), 2);
    }
  }
  wall(jade, 17, 11.28, 0, 2.78, 1, 16, true);
  box(pale, 17, 12.44, 0, 3.38, 0.33, 17);
  // Разорванная корона и солнечная розетка над входом.
  for (let j = 0; j < 3; j++) box(j === 1 ? gold : slate, 17, 12.94 + j * 0.49, 0, 2.8, 0.51, 10 - j * 2.7);
  function crest(x, y, z, r) {
    for (const [k, c] of [
      [1, gold],
      [0.84, jade],
      [0.68, slate],
    ])
      draw(new THREE.TorusGeometry(k * r, 0.09 * r, 5, 24), c, x, y, z, 1, 1, 1, Math.PI / 2);
    for (let j = 0; j < 8; j++) {
      const a = (j * tau) / 8;
      draw(
        gem,
        gold,
        x,
        y + Math.sin(a) * r,
        z + Math.cos(a) * r,
        0.1 * r,
        0.37 * r,
        0.09 * r,
        -Math.PI / 2,
        0,
        a - Math.PI / 2
      );
    }
    draw(gem, light, x, y, z, r * 0.32, r * 0.72, r * 0.44, 0, 0.94);
  }
  crest(18.64, 12.5, 0, 1.84);
  // Кольцо вокруг луча и узор, указывающий на боковые алтари.
  for (const [r, c, w] of [
    [5.6, jade, 0.52],
    [5.98, gold, 0.12],
    [4.3, gold, 0.14],
    [2.5, jade, 0.7],
  ]) {
    const ring = new THREE.RingGeometry(r - w, r, 60).rotateX(-Math.PI / 2);
    draw(ring, c, 0, 0.038, 0, 1, 1, 1);
  }
  for (let i = 0; i < 24; i++) {
    const a = (tau * i) / 24;
    box(gold, 4.76 * Math.cos(a), 0.045, 4.76 * Math.sin(a), 0.41, 0.03, 0.41, -a + 0.785);
  }
  wall(slate, 0, 0, -15, 6, 4, 6);
  for (let j = 0; j < 16; j++) wall(j % 2 ? pale : stone, 12.3 - j * 0.6, 0, -15, 0.602, (j + 1) * 0.25, 4.5);
  for (const [x, y, z] of seals) {
    disc(jade, x, y + 0.18, z, 1.2, 0.36, 0.78);
    disc(pale, x, y + 0.77, z, 0.81, 0.82, 0.67);
    disc(gold, x, y + 1.23, z, 0.67, 0.16, 1.24);
    addCyl(UW.CX + x, UW.CZ + z, 0.78, root.position.y + y + 1.31, root.position.y + y);
    draw(gem, 0xff9859, x, y + 2.35, z, 0.51, 0.91, 0.51, 0, 0.92);
    for (let j = 0; j < 3; j++)
      draw(gem, gold, x, y + 3.69 + j * 0.6, z, 0.24 - 0.06 * j, 0.28, 0.24 - 0.06 * j, 0, 0.75);
  }
  // Закрытая комната. Все четыре стены, перекрытие и дверь участвуют в физике.
  wall(slate, -18.5, 0, 0, 1, 7, 13);
  for (const s of [-1, 1]) {
    wall(slate, -14, 0, s * 6, 8, 7, 1);
    wall(stone, -10, 0, s * 4.25, 1.2, 7, 4.5);
    pillar(-8.8, s * 3.52, 7);
    for (let j = 0; j < 5; j++) draw(gem, light, -12 - j, 3, s * 5.45, 0.16, 0.53, 0.14, 0, 0.91);
  }
  wall(jade, -10, 4.5, 0, 1.2, 2.5, 4, true);
  wall(pale, -14, 7, 0, 10.8, 0.86, 14, true);
  for (let j = 0; j < 4; j++) box(j === 0 ? gold : jade, -14, 8 + j * 0.52, 0, 10 - j * 2, 0.52, 13 - j * 2);
  crest(-8.28, 8, 0, 1.83);
  garden(-10, 7.9, 4, 4);
  garden(-10, 7.9, -4, 4);
  box(jade, -15, 0.38, 0, 1.25, 0.76, 2);
  for (const z of [-0.87, 0.87]) box(gold, -15, 0.43, z, 1.32, 0.86, 0.14);
  box(gold, -14.32, 0.65, 0, 0.15, 0.45, 0.42);
  flush();
  const barrier = wall(jade, -10, 0, 0, 0.82, 4.51, 4);
  for (let i = -2; i <= 2; i++) box(gold, -9.55, 2.22, i * 0.78, 0.1, 4.35, 0.055);
  crest(-9.24, 2.2, 0, 1.2);
  const door = flush();
  box(gold, -15, 0.93, 0, 1.37, 0.32, 2.14);
  draw(gem, light, -15, 1.69, 0, 0.32, 0.6, 0.32, 0, 1);
  const lid = flush();
  const halos = seals.map(([x, y, z], i) => {
    draw(new THREE.TorusGeometry(1.05, 0.069, 5, 24), light, x, y + 2.35, z, 1, 1, 1, Math.PI / 2, 1);
    draw(gem, light, -7.55, 3.5, i ? -3.52 : 3.52, 0.26, 0.88, 0.36, 0, 1);
    return flush();
  });
  return {
    root,
    sync({ bits, ready }) {
      barrier.off = bits === 3;
      door.visible = !barrier.off;
      lid.visible = !ready;
      halos.forEach((m, i) => (m.visible = !!(bits & (1 << i))));
    },
  };
}
