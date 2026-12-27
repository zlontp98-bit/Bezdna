import * as THREE from '../vendor/three.min.js';
import { merge, part, propMaterial, T } from './flora.js';
import { addBox, addCyl, addMeshTop } from './solids.js';
import { CELL, STOREY } from './temple-plan.js';

// Каменная кладка заброшенных построек: рисунок и тело вместе. По ней строятся храм и мини-данжи на горах.
export const stone = 0x8d8c86,
  pale = 0xb3ad98,
  slate = 0x505663,
  dark = 0x3a404b,
  jade = 0x2d6871,
  gold = 0xf5b551,
  light = 0x64ffe1,
  moss = [0x648440, 0x7f9a40, 0x4f7a45],
  granite = 0x7d9a97,
  rocky = new Set([stone, pale, slate, dark, granite]);
export const block = new THREE.BoxGeometry(),
  gem = new THREE.OctahedronGeometry(),
  pebble = new THREE.DodecahedronGeometry(),
  puff = new THREE.IcosahedronGeometry(1, 1),
  tuft = new THREE.IcosahedronGeometry(),
  round = new THREE.CylinderGeometry(1, 1, 1, 10),
  cone = new THREE.CylinderGeometry(0.86, 1, 1, 10);
const { sin, cos, PI, max, min, abs } = Math;

// root — группа, поставленная на место и повёрнутая вокруг вертикали. Все размеры дальше местные, от неё.
export function stonework(root, rng, bake = (g) => g) {
  const Y = root.position.y,
    yaw = root.rotation.y,
    cy = cos(yaw),
    sy = sin(yaw);
  const world = (x, z) => [root.position.x + x * cy + z * sy, root.position.z - x * sy + z * cy];
  const parts = [];
  function flush() {
    const mesh = new THREE.Mesh(bake(merge(parts)), propMaterial());
    root.add(mesh);
    parts.length = 0;
    return mesh;
  }
  const put = (g, c, m, glow = 0) => parts.push(part(g, c, { m, stone: rocky.has(c) ? 1 : 0, glow }));
  const draw = (g, c, x, y, z, w, h, d, ry = 0, glow = 0, rz = 0) => put(g, c, T(x, y, z, w, h, d, ry, rz), glow);
  // Коробка от своего низа: рисунок и, если нужно, тело.
  const box = (c, x, base, z, w, h, d, ry = 0) => draw(block, c, x, base + h / 2, z, w, h, d, ry);
  function solid(x, base, z, w, h, d, roof = false, ry = 0) {
    const a = addBox(...world(x, z), w / 2, d / 2, ry + yaw, Y + base + h, Y + base);
    a.roof = roof;
    a.climb = true; // по камню храма можно лезть
    return a;
  }
  function wall(c, x, base, z, w, h, d, roof, ry = 0) {
    box(c, x, base, z, w, h, d, ry);
    return solid(x, base, z, w, h, d, roof, ry);
  }
  const drum = (x, base, z, r, h) => addCyl(...world(x, z), r, Y + base + h, Y + base, true);
  const pick = (...list) => list[Math.floor(rng() * list.length)];

  // ---- зелень и обломки ----
  function garden(x, y, z, w, n = 5) {
    for (let j = 0; j < n; j++)
      draw(tuft, pick(...moss), x + (rng() - 0.5) * w, y, z + (rng() - 0.5) * w, 0.42 + rng() * 0.6, 0.16 + rng() * 0.3, 0.56, j);
  }
  // Плети свисают с края: ось края ('x' или 'z') и место вдоль него.
  function creeper(x, y, z, length) {
    const s = rng() * 9,
      bloom = rng() < 0.35;
    for (let k = 0; k * 0.5 < length; k++)
      draw(gem, moss[k % 3], x + 0.16 * sin(k * 0.8 + s), y - k * 0.5, z + 0.16 * cos(k * 0.7 + s), 0.24, 0.52, 0.24, k, 0, 0.3 * cos(k));
    if (bloom) draw(gem, 0xff995d, x, y - length - 0.2, z, 0.16, 0.34, 0.16, 0, 0.7);
  }
  function boulder(x, y, z, s, c = pick(stone, pale, slate)) {
    const m = T(x, y + s * 0.32, z, s * (0.8 + rng() * 0.5), s * (0.5 + rng() * 0.3), s * (0.7 + rng() * 0.4), rng() * 6, (rng() - 0.5) * 0.8);
    body(rng() < 0.55 ? block : pebble, c, m);
  }
  // Тело по самой модели: всё, что видно, можно обойти и взобраться.
  function body(g, c, m, cell = 0.25) {
    put(g, c, m);
    const w = (g.index ? g.toNonIndexed() : g.clone()).applyMatrix4(m).rotateY(yaw).translate(root.position.x, Y, root.position.z);
    addMeshTop([], cell, { climb: true, full: [...w.attributes.position.array] });
  }
  function heap(x, y, z, w, n, size = 1.7) {
    for (let i = 0; i < n; i++) boulder(x + (rng() - 0.5) * w, y - 0.1, z + (rng() - 0.5) * w, size * (0.45 + rng() * 0.75));
    garden(x, y + 0.1, z, w, n);
  }

  // ---- кладка ----
  // Отрезок стены вдоль оси ax на линии at. Рисуется рядами камней, тело — одной коробкой.
  function course(ax, at, a0, a1, y0, y1, th, tint) {
    const rows = max(1, Math.round((y1 - y0) / 1.4)),
      h = (y1 - y0) / rows;
    for (let r = 0; r < rows; r++) {
      const n = max(1, Math.round((a1 - a0) / 2.6)),
        w = (a1 - a0) / n,
        shift = r % 2 && n > 1 ? w / 2 : 0;
      for (let k = 0; k <= (shift ? n : n - 1); k++) {
        const u0 = max(a0, a0 + k * w - shift),
          u1 = min(a1, a0 + (k + 1) * w - shift),
          t = th + (rng() - 0.35) * 0.16;
        if (u1 - u0 < 0.05) continue;
        const c = tint || (rng() < 0.62 ? stone : rng() < 0.6 ? pale : slate);
        const u = (u0 + u1) / 2;
        box(c, ax === 'x' ? u : at, y0 + r * h, ax === 'x' ? at : u, ax === 'x' ? u1 - u0 - 0.04 : t, h - 0.04, ax === 'x' ? t : u1 - u0 - 0.04);
      }
    }
  }
  function line(ax, at, a0, a1, y0, y1, th, roof) {
    course(ax, at, a0, a1, y0, y1, th);
    const u = (a0 + a1) / 2,
      w = a1 - a0;
    return ax === 'x' ? solid(u, y0, at, w, y1 - y0, th, roof) : solid(at, y0, u, th, y1 - y0, w, roof);
  }
  const at = (ax, a, b) => (ax === 'x' ? [a, b] : [b, a]);
  function windowed(ax, line0, a0, y) {
    const a1 = a0 + CELL,
      m = a0 + CELL / 2,
      th = 1.2;
    line(ax, line0, a0, m - 1.6, y, y + STOREY, th);
    line(ax, line0, m + 1.6, a1, y, y + STOREY, th);
    line(ax, line0, m - 1.6, m + 1.6, y, y + 1.1, th);
    line(ax, line0, m - 1.6, m + 1.6, y + 5.5, y + STOREY, th, true);
    // Подоконник, скруглённый верх и остатки каменного переплёта.
    const [x, z] = at(ax, m, line0);
    wall(pale, x, y + 1.1, z, ax === 'x' ? 3.7 : 1.6, 0.22, ax === 'x' ? 1.6 : 3.7);
    for (const s of [-1, 1])
      for (let k = 0; k < 2; k++) {
        const [u, v] = at(ax, m + s * (1.4 - k * 0.5), line0);
        const w = 0.5 + k * 0.5;
        wall(slate, u, y + 4.6 + k * 0.45, v, ax === 'x' ? w : 1.05, 0.9 - k * 0.45, ax === 'x' ? 1.05 : w, true);
      }
    if (rng() < 0.6) wall(slate, x, y + 1.3, z, 0.26, 4.2, 0.26);
    if (rng() < 0.5) creeper(...at3(ax, m + rng() * 2 - 1, y + 1.2, line0, 0.85), 1.5 + rng() * 2.6);
    garden(x, y + 1.35, z, 1.4, 2);
  }
  // Точка снаружи стены
  const at3 = (ax, a, y, l, off) => {
    const [x, z] = at(ax, a, l + Math.sign(l) * off);
    return [x, y, z];
  };
  function broken(ax, line0, a0, y, tall = STOREY, len = CELL) {
    const n = Math.round(len / 1.34),
      w = len / n,
      dip = 0.2 + rng() * 0.6,
      low = tall * (0.12 + rng() * 0.2);
    for (let k = 0; k < n; k++) {
      const h = max(0.7, min(tall, low + (tall - low) * abs((k + 0.5) / n - dip) ** 0.8 * (1.1 + rng() * 0.6)));
      line(ax, line0, a0 + k * w, a0 + (k + 1) * w, y, y + h, 1.2);
      const [x, z] = at(ax, a0 + (k + 0.5) * w, line0);
      if (rng() < 0.6) garden(x, y + h, z, 1.1, 2);
      if (h > 3 && rng() < 0.4) creeper(...at3(ax, a0 + (k + 0.5) * w, y + h, line0, 0.8), h * (0.4 + rng() * 0.5));
    }
  }
  // Круглая колонна от пола до потолка или обломок.
  function column(x, z, y, h, r = 0.95, whole = true) {
    drum(x, y, z, r, h);
    wall(slate, x, y, z, r * 2.7, 0.4, r * 2.7);
    drum(x, y, z, r * 1.17, 0.8);
    draw(cone, jade, x, y + 0.6, z, r * 1.22, 0.4, r * 1.22);
    draw(round, gold, x, y + 0.85, z, r * 1.12, 0.1, r * 1.12);
    const top = whole ? h - 0.9 : h,
      n = max(1, Math.round((top - 0.9) / 1.6)),
      d = (top - 0.9) / n;
    for (let j = 0; j < n; j++) draw(cone, j % 3 === 1 ? stone : pale, x, y + 0.9 + (j + 0.5) * d, z, r * (1 - 0.02 * j), d - 0.05, r * (1 - 0.02 * j), rng());
    if (whole) {
      draw(cone, jade, x, y + h - 0.68, z, r * 1.3, 0.4, r * 1.3, 0, 0, PI);
      drum(x, y + h - 0.88, z, r * 1.2, 0.4);
      wall(pale, x, y + h - 0.5, z, r * 2.6, 0.5, r * 2.6, true);
    } else {
      draw(pebble, pale, x, y + h - 0.1, z, r * 0.9, 0.3, r * 0.85, rng() * 6);
      garden(x, y + h, z, r * 1.6, 3);
    }
  }
  return { put, draw, box, solid, wall, drum, pick, garden, creeper, boulder, body, heap, course, line, at, at3, windowed, broken, column, flush, world, parts };
}
