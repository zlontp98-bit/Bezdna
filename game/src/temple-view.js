import * as THREE from '../vendor/three.min.js';
import { merge, part, propMaterial, T } from './flora.js';
import { addBox, addCyl, addMeshTop } from './solids.js';
import { UW } from './underworld.js';
import { TEMPLE_FLOOR } from './valley-plan.js';
import { CELL, HALF, SECRETS, STOREY, VAULT, WALLS, YARD, cellOf, slabAt } from './temple-plan.js';
import { mulberry32 } from './noise.js';

const stone = 0x8d8c86,
  pale = 0xb3ad98,
  slate = 0x505663,
  dark = 0x3a404b,
  jade = 0x2d6871,
  gold = 0xf5b551,
  light = 0x64ffe1,
  moss = [0x648440, 0x7f9a40, 0x4f7a45],
  granite = 0x7d9a97,
  rocky = new Set([stone, pale, slate, dark, granite]);
const block = new THREE.BoxGeometry(),
  gem = new THREE.OctahedronGeometry(),
  pebble = new THREE.DodecahedronGeometry(),
  puff = new THREE.IcosahedronGeometry(1, 1),
  tuft = new THREE.IcosahedronGeometry(),
  round = new THREE.CylinderGeometry(1, 1, 1, 10),
  cone = new THREE.CylinderGeometry(0.86, 1, 1, 10);
const { sin, cos, PI, max, min, abs, hypot } = Math,
  tau = PI * 2;

// Свет запекаем в цвет вершин: под перекрытиями сумрак, стороны к лучу тёплые.
function bakeLight(g) {
  const p = g.attributes.position,
    n = g.attributes.normal,
    c = g.attributes.color,
    fx = g.attributes.aFx;
  for (let i = 0; i < p.count; i++) {
    if (fx.getX(i) > 0) continue;
    const x = p.getX(i) + n.getX(i) * 0.1,
      y = p.getY(i) + n.getY(i) * 0.1,
      z = p.getZ(i) + n.getZ(i) * 0.1,
      out = max(abs(x), abs(z)),
      r = hypot(x, z);
    let k = 1;
    if (out < HALF - 0.05 && out > YARD)
      for (let s = 1; s <= 3; s++)
        if (y < s * STOREY - 0.4 && slabAt(s, cellOf(x), cellOf(z))) {
          k = 0.46 + 0.3 * Math.exp(-(out - YARD) / 5);
          break;
        }
    const face = max(0, 0.3 - (0.7 * (n.getX(i) * x + n.getZ(i) * z)) / (r || 1));
    const warm = out > HALF ? 0 : 0.62 * face * Math.exp(-max(0, r - 6) / 13);
    c.setXYZ(i, c.getX(i) * k + warm * 0.95, c.getY(i) * k + warm * 0.68, c.getZ(i) * k + warm * 0.32);
  }
  return g;
}

export function buildTemple(scene, seals) {
  const root = new THREE.Group(),
    rng = mulberry32(512),
    Y = UW.Y0 + TEMPLE_FLOOR;
  root.position.set(UW.CX, Y, UW.CZ);
  scene.add(root);
  const parts = [];
  function flush() {
    const mesh = new THREE.Mesh(bakeLight(merge(parts)), propMaterial());
    root.add(mesh);
    parts.length = 0;
    return mesh;
  }
  const put = (g, c, m, glow = 0) => parts.push(part(g, c, { m, stone: rocky.has(c) ? 1 : 0, glow }));
  const draw = (g, c, x, y, z, w, h, d, ry = 0, glow = 0, rz = 0) => put(g, c, T(x, y, z, w, h, d, ry, rz), glow);
  // Коробка от своего низа: рисунок и, если нужно, тело.
  const box = (c, x, base, z, w, h, d, ry = 0) => draw(block, c, x, base + h / 2, z, w, h, d, ry);
  function solid(x, base, z, w, h, d, roof = false, ry = 0) {
    const a = addBox(UW.CX + x, UW.CZ + z, w / 2, d / 2, ry, Y + base + h, Y + base);
    a.roof = roof;
    a.climb = true; // по камню храма можно лезть
    return a;
  }
  function wall(c, x, base, z, w, h, d, roof, ry = 0) {
    box(c, x, base, z, w, h, d, ry);
    return solid(x, base, z, w, h, d, roof, ry);
  }
  const drum = (x, base, z, r, h) => addCyl(UW.CX + x, UW.CZ + z, r, Y + base + h, Y + base, true);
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
    const w = (g.index ? g.toNonIndexed() : g.clone()).applyMatrix4(m).translate(UW.CX, Y, UW.CZ);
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
  function crest(x, y, z, r, side = 1) {
    for (const [k, c] of [
      [1, gold],
      [0.84, jade],
      [0.66, slate],
    ])
      draw(new THREE.TorusGeometry(k * r, 0.09 * r, 5, 28), c, x, y, z, 1, 1, 1, PI / 2);
    for (let j = 0; j < 12; j++) {
      const a = (j * tau) / 12;
      draw(gem, gold, x, y + sin(a) * r, z + cos(a) * r, 0.09 * r, 0.32 * r, 0.09 * r, -PI / 2, 0, a - PI / 2);
    }
    draw(gem, light, x + side * 0.05 * r, y, z, r * 0.3, r * 0.62, r * 0.4, 0, 0.94);
  }

  // ---- цоколь, лестница, пол ----
  for (let i = 0; i < 8; i++)
    for (let j = 0; j < 8; j++) solid(-28 + i * 8, -4, -28 + j * 8, 8, 4, 8);
  for (const s of [-1, 1])
    for (const ax of ['x', 'z']) {
      const [x, z] = at(ax, 0, s * 31.7);
      solid(x, -4, z, ax === 'x' ? 64.4 : 1, 3.5, ax === 'x' ? 1 : 64.4);
      solid(x, -0.5, z, ax === 'x' ? 64.9 : 1.5, 0.5, ax === 'x' ? 1.5 : 64.9);
    }
  for (const s of [-1, 1])
    for (let k = 0; k < 16; k++) {
      const u = -30 + k * 4;
      for (const ax of ['x', 'z']) {
        const [x, z] = at(ax, u, s * 31.7);
        box(k % 3 ? slate : stone, x, -4, z, ax === 'x' ? 3.94 : 1, 3.5, ax === 'x' ? 1 : 3.94);
        box(pale, x, -0.5, z, ax === 'x' ? 3.96 : 1.5, 0.47, ax === 'x' ? 1.5 : 3.96);
        if (rng() < 0.55) garden(x + (ax === 'z' ? s * 0.7 : 0), -0.4, z + (ax === 'x' ? s * 0.7 : 0), 2, 3);
      }
    }
  for (let k = 0; k < 6; k++) wall(k % 2 ? pale : stone, 35.55 - k * 0.7, -2.4, 0, 0.71, 0.9 + k * 0.3, 17);
  function tiles(i, j, y) {
    for (let a = 0; a < 3; a++)
      for (let b = 0; b < 3; b++)
        if (rng() < 0.94) {
          const d = 8 / 3;
          box(rng() < 0.66 ? stone : rng() < 0.7 ? pale : slate, -32 + i * 8 + (a + 0.5) * d, y - 0.2, -32 + j * 8 + (b + 0.5) * d, d - 0.05, 0.19 + rng() * 0.02, d - 0.05);
        }
  }
  for (let i = 0; i < 8; i++)
    for (let j = 0; j < 8; j++) {
      box(dark, -28 + i * 8, -0.6, -28 + j * 8, 8, 0.45, 8);
      tiles(i, j, 0);
      if (rng() < 0.4) garden(-28 + i * 8 + rng() * 5 - 2.5, 0, -28 + j * 8 + rng() * 5 - 2.5, 2.4, 4);
    }

  // ---- перекрытия с рваными краями ----
  for (let s = 1; s <= 3; s++)
    for (let i = 0; i < 8; i++)
      for (let j = 0; j < 8; j++) {
        if (!slabAt(s, i, j)) continue;
        const x = -28 + i * 8,
          z = -28 + j * 8,
          y = s * STOREY;
        solid(x, y - 0.6, z, 8, 0.6, 8, true);
        box(slate, x, y - 0.6, z, 8, 0.42, 8);
        tiles(i, j, y);
        for (const [a, b] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ]) {
          const u = i + a,
            v = j + b;
          if (u < 0 || v < 0 || u > 7 || v > 7 || slabAt(s, u, v)) continue;
          const yard = u > 1 && u < 6 && v > 1 && v < 6;
          const stair = (s === 1 && v === 0 && (u === 3 || u === 4)) || (s === 2 && v === 7 && (u === 3 || u === 4));
          if (yard) {
            // Карниз двора, перила с проломами и плети.
            const [ex, ez] = [x + a * 4, z + b * 4];
            wall(pale, ex, y - 0.9, ez, a ? 0.7 : 8, 0.5, a ? 8 : 0.7, true);
            box(gold, ex + a * -0.02, y - 1.02, ez + b * -0.02, a ? 0.5 : 8, 0.12, a ? 8 : 0.5);
            for (let k = 0; k < 4; k++) {
              if (rng() < 0.3) continue;
              const m = -3 + k * 2,
                px = ex - a * 0.35 + (a ? 0 : m),
                pz = ez - b * 0.35 + (a ? m : 0);
              box(pale, px, y + 0.85, pz, a ? 0.42 : 1.98, 0.25, a ? 1.98 : 0.42);
              for (const q of [-0.6, 0, 0.6]) draw(cone, stone, px + (a ? 0 : q), y + 0.43, pz + (a ? q : 0), 0.15, 0.86, 0.15);
              solid(px, y, pz, a ? 0.42 : 1.98, 1.1, a ? 1.98 : 0.42);
            }
            for (let k = 0; k < 2; k++) if (rng() < 0.75) creeper(ex + a * 0.45 + (a ? 0 : rng() * 7 - 3.5), y - 0.4, ez + b * 0.45 + (a ? rng() * 7 - 3.5 : 0), 1 + rng() * 3.6);
          } else if (!stair) {
            for (let k = 0; k < 6; k++) {
              const d = 0.2 + rng() * 1.3,
                m = -3.33 + k * 1.33,
                px = x + a * (4 + d / 2) + (a ? 0 : m),
                pz = z + b * (4 + d / 2) + (a ? m : 0);
              wall(pick(stone, slate, pale), px, y - 0.55, pz, a ? d : 1.3, 0.52, a ? 1.3 : d, true);
              if (rng() < 0.3) creeper(px, y - 0.5, pz, 1 + rng() * 2.4);
            }
          }
        }
        if (rng() < 0.45) garden(x + rng() * 5 - 2.5, y, z + rng() * 5 - 2.5, 2.4, s === 3 ? 9 : 4);
      }

  // ---- наружные стены ----
  for (const [s, plan] of WALLS.entries())
    for (const [side, map] of Object.entries(plan))
      for (let k = 0; k < 8; k++) {
        const ax = side === 'n' || side === 's' ? 'x' : 'z',
          l = (side === 'n' || side === 'w' ? -1 : 1) * 31.4,
          a = -32 + k * 8,
          y = s * STOREY;
        if (map[k] === 'w') windowed(ax, l, a, y);
        else if (map[k] === 's') line(ax, l, a, a + 8, y, y + STOREY, 1.2);
        else if (map[k] === 'b') broken(ax, l, a, y);
        else if (map[k] === 'p') broken(ax, l, a, y, 1.6);
      }
  // Угловые башни над третьим этажом, все разной сохранности.
  for (const [i, j, tall] of [
    [7, 7, 13],
    [7, 0, 5],
    [0, 0, 8],
    [0, 7, 2.2],
  ]) {
    const x = -32 + i * 8,
      z = -32 + j * 8;
    for (const [ax, l, a] of [
      ['x', z + 0.6, x],
      ['x', z + 7.4, x],
      ['z', x + 0.6, z],
      ['z', x + 7.4, z],
    ])
      broken(ax, l, a, 21, tall * (0.75 + rng() * 0.4));
  }

  // ---- колонны двора в три яруса, арки между ними ----
  for (let s = 0; s < 3; s++)
    for (let i = 2; i <= 6; i++)
      for (let j = 2; j <= 6; j++) {
        if (i > 2 && i < 6 && j > 2 && j < 6) continue;
        const x = -32 + i * 8,
          z = -32 + j * 8,
          y = s * STOREY;
        const near = [
          [i - 1, j - 1],
          [i, j - 1],
          [i - 1, j],
          [i, j],
        ];
        const over = near.some(([a, b]) => slabAt(s + 1, a, b)),
          under = !s || near.some(([a, b]) => slabAt(s, a, b));
        if (!under) continue;
        const cx = x + Math.sign(x) * (abs(x) === 16 ? 0.9 : 0),
          cz = z + Math.sign(z) * (abs(z) === 16 ? 0.9 : 0);
        if (over) column(cx, cz, y, STOREY - 0.6);
        else if (rng() < 0.75) column(cx, cz, y, 1.2 + rng() * 3.6, 0.95, false);
      }
  for (let s = 0; s < 3; s++)
    for (const side of [-1, 1])
      for (const ax of ['x', 'z'])
        for (let k = 0; k < 4; k++) {
          const m = -12 + k * 8,
            [cx, cz] = at(ax, m, side * 20);
          if (!slabAt(s + 1, cellOf(cx), cellOf(cz))) continue;
          for (let q = 0; q < 10; q++) {
            const t = (q + 0.5) / 10,
              up = 1.9 * sin(PI * t),
              u = m - 3.2 + 6.4 * t;
            const [x, z] = at(ax, u, side * 16.9);
            const y = s * STOREY + 4.15 + up;
            wall(q % 2 ? pale : stone, x, y, z, ax === 'x' ? 0.68 : 0.9, (s + 1) * STOREY - 0.6 - y, ax === 'x' ? 0.9 : 0.68, true);
          }
        }
  // Внутренние столбы галерей держат стыки плит.
  for (let s = 0; s < 3; s++)
    for (let k = -3; k <= 3; k++)
      for (const [x, z] of [
        [-24, k * 8],
        [24, k * 8],
        ...(abs(k) < 3
          ? [
              [k * 8, -24],
              [k * 8, 24],
            ]
          : []),
      ]) {
        const y = s * STOREY,
          near = [
            [x - 1, z - 1],
            [x + 1, z - 1],
            [x - 1, z + 1],
            [x + 1, z + 1],
          ].map(([a, b]) => [cellOf(a), cellOf(b)]);
        if (s && !near.some(([a, b]) => slabAt(s, a, b))) continue;
        const full = near.some(([a, b]) => slabAt(s + 1, a, b));
        const h = full ? STOREY - 0.6 : 0.8 + rng() * 4;
        // Не загораживаем вход и лестницы.
        if ((z === 0 && (x === 24 ? s !== 1 : x === -24 && s === 0)) || (x === 0 && ((s === 0 && z === -24) || (s === 1 && z === 24)))) continue;
        solid(x, y, z, 1.1, h, 1.1);
        wall(slate, x, y, z, 1.7, 0.45, 1.7);
        box(rng() < 0.5 ? stone : pale, x, y + 0.45, z, 1.1, h - 0.45, 1.1);
        if (full) {
          wall(pale, x, y + h - 0.7, z, 1.8, 0.7, 1.8, true);
          box(gold, x, y + h - 0.85, z, 1.3, 0.12, 1.3);
          if (rng() < 0.3) draw(gem, 0xff9859, x + (x > 0 ? -0.72 : 0.72), y + 3.1, z, 0.16, 0.42, 0.16, 0, 0.85);
        } else garden(x, y + h, z, 1, 3);
      }

  // ---- лестницы ----
  // На второй этаж — целая, на третий — с выбитой половиной ступеней.
  for (let k = 0; k < 20; k++) {
    const h = (k + 1) * 0.35;
    wall(k % 3 ? stone : pale, 7 - (k + 0.5) * 0.75, 0, -28, 0.76, h, 5.4);
    const gap = k > 7 && k < 13;
    wall(k % 3 ? stone : pale, -7 + (k + 0.5) * 0.75, 7, gap ? 26.5 : 28, 0.76, h, gap ? 2.4 : 5.4);
    if (k % 4 === 1) garden(-7 + k * 0.75, 7 + h, 25.8, 0.9, 2);
  }
  // Рухнувшая плита стала пологим подъёмом на второй этаж с другой стороны.
  body(block, stone, new THREE.Matrix4().compose(new THREE.Vector3(-27.6, 3.05, 17.4), new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.atan2(7, 13), 0, 0)), new THREE.Vector3(5.6, 0.8, 15.2)));
  heap(-25.4, 0, 20.5, 3, 5);
  // Упавшая колонна — мост через провал третьего этажа.
  body(round, pale, new THREE.Matrix4().compose(new THREE.Vector3(-20, 13.55, -4), new THREE.Quaternion().setFromEuler(new THREE.Euler(PI / 2, 0, 0.0)), new THREE.Vector3(1.05, 11.4, 1.05)), 0.2);
  heap(20, 0, 20, 6, 8, 2);
  heap(15, 7, -28, 5, 5, 1.5);
  heap(-20, 7, -4, 4, 4, 1.3);
  heap(0, 0, 20.5, 9, 6, 1.5);
  heap(-28, 7, -12, 4, 4, 1.4);

  // ---- парадный вход: портик в два этажа, фронтон с солнцем ----
  for (const z of [-7, -2.9, 2.9]) column(30.2, z, 0, 13.4, 1.25);
  column(30.2, 7, 0, 5.2, 1.25, false);
  for (const [x, y, z, turn] of [
    [38.5, -0.7, 6.4, 0.5],
    [42.4, -0.75, 9.6, 1.1],
  ])
    body(cone, pale, new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(PI / 2, 0, turn)), new THREE.Vector3(1.2, 3.4, 1.2)), 0.2);
  box(gold, 31.95, 12.75, 0, 0.3, 0.24, 17);
  wall(jade, 31.5, 13, 0, 1.4, 1.1, 18, true);
  for (let r = 0; r < 8; r++) {
    const w = 15.6 - r * 1.75,
      right = r < 2 ? w : min(w, 9.5 - r * 0.9 + rng() * 1.4);
    line('z', 31.4, -w, right, 14 + r, 15 + r, 1.3);
    wall(r % 2 ? pale : gold, 31.5, 14.8 + r, -w + 0.35, 1.7, 0.22, 1);
    garden(31.4, 15 + r, right - 0.6, 1.2, 2);
  }
  crest(32.15, 17.9, 0, 2.6);
  heap(39, -1.8, -4.6, 3, 3, 1.2);
  // Два каменных стража. У правого голова лежит у ног.
  for (const side of [-1, 1]) {
    const x = 39.5,
      z = side * 13.4,
      y = -1.85;
    wall(slate, x, y - 0.6, z, 6.4, 1.6, 5.4);
    box(gold, x, y + 0.86, z, 6.5, 0.18, 5.5);
    wall(granite, x + 0.9, y + 1, z, 2.6, 2.3, 1.4);
    wall(granite, x - 1.3, y + 1, z, 2.8, 2.4, 4.2);
    for (const s of [-1, 1]) {
      wall(granite, x + 0.9, y + 2.3, z + s * 1.05, 3.4, 1.25, 1.35);
      wall(granite, x + 2.1, y + 1, z + s * 1.05, 1.2, 2, 1.3);
      body(cone, granite, T(x - 0.9, y + 5.1, z + s * 1.75, 0.55, 2.7, 0.55, 0, -0.18), 0.2);
      wall(granite, x + 0.5, y + 3.5, z + s * 1.35, 2.6, 0.62, 0.72);
    }
    body(cone, granite, T(x - 1.2, y + 4.8, z, 1.55, 3.2, 1.7), 0.2);
    box(jade, x - 0.4, y + 4.9, z, 1.6, 0.5, 2.4);
    crest(x + 0.44, y + 5.6, z, 0.55);
    const [hx, hy, hz, tilt] = side < 0 ? [x - 1, y + 7.3, z, 0] : [x + 5, y + 0.75, z - 2.5, 1.2];
    body(block, granite, T(hx, hy, hz, 2, 2.2, 1.9, side < 0 ? 0 : 0.8, tilt), 0.2);
    if (side < 0) {
      draw(gem, gold, hx, hy + 1.5, hz, 0.5, 1.1, 1.1);
      for (const s of [-1, 1]) draw(gem, light, hx + 1.0, hy + 0.15, hz + s * 0.4, 0.09, 0.14, 0.24, 0, 0.95);
    }
    garden(x - 1, y + 6.2, z, 3, 7);
    creeper(x - 0.9, y + 6, z + side * 2.4, 4);
  }

  // ---- двор луча ----
  for (const [r, c, w] of [
    [15, slate, 0.5],
    [12.9, gold, 0.16],
    [12.4, jade, 0.7],
    [9.6, gold, 0.16],
    [6.5, 0xfff0c0, 6.5],
  ])
    draw(new THREE.RingGeometry(max(0.01, r - w), r, 64).rotateX(-PI / 2), c, 0, 0.045, 0, 1, 1, 1, 0, c === 0xfff0c0 ? 1 : 0);
  for (let i = 0; i < 24; i++) {
    const a = (tau * i) / 24;
    box(gold, 10.9 * cos(a), 0.03, 10.9 * sin(a), i % 3 ? 0.5 : 1.5, 0.03, 0.4, -a);
  }
  // Каменный бортик: последняя черта перед лучом.
  for (let i = 0; i < 20; i++) {
    if (i === 3 || i === 11 || i === 16) continue;
    const a = (tau * i) / 20,
      h = 0.55 + (i % 5 === 0 ? 0.25 : 0);
    box(i % 2 ? pale : slate, 7.9 * cos(a), 0, 7.9 * sin(a), 0.85, h, 2.35, -a);
    addBox(UW.CX + 7.9 * cos(a), UW.CZ + 7.9 * sin(a), 0.43, 1.18, -a, Y + h, Y);
  }
  for (let i = 0; i < 8; i++) {
    const a = (tau * (i + 0.5)) / 8,
      x = 11.6 * cos(a),
      z = 11.6 * sin(a),
      h = [5.4, 5.4, 2.1, 5.4, 1.4, 5.4, 5.4, 3][i];
    solid(x, 0, z, 1.3, h, 1.3, false, -a);
    wall(slate, x, 0, z, 1.9, 0.5, 1.9, false, -a);
    draw(new THREE.CylinderGeometry(0.6, 0.92, 1, 4).rotateY(PI / 4), dark, x, 0.5 + (h - 0.5) / 2, z, 0.85, h - 0.5, 0.85, -a);
    for (let k = 1; k < h - 0.6; k++) draw(gem, light, x - 0.62 * cos(a), k + 0.4, z - 0.62 * sin(a), 0.07, 0.24, 0.13, -a, 0.9);
    if (h > 5) draw(gem, gold, x, h + 0.55, z, 0.42, 0.8, 0.42, 0, 0.6);
    else boulder(x + 1.9 * cos(a + 1), 0, z + 1.9 * sin(a + 1), 1.1, dark);
  }
  // Выцветшие полотнища между ярусами.
  for (const [x, z, y, l, turn] of [
    [-16.2, -5, 13, 4.6, 0],
    [-16.2, 10, 13, 5.4, 0],
    [16.2, -10.5, 13, 5, 0],
    [16.2, 11, 13, 3.8, 0],
    [-11, 16.2, 6, 3, 1],
    [11, -16.2, 13, 5.2, 1],
    [-4, -16.2, 13, 4.2, 1],
  ])
    for (let k = 0; k < 6; k++) {
      const h = l * (0.62 + 0.38 * abs(sin(k * 2.3 + x + z)));
      draw(block, k === 0 || k === 5 ? gold : 0x8f3a3c, x + (turn ? k * 0.36 : 0), y - h / 2, z + (turn ? 0 : k * 0.36), turn ? 0.36 : 0.05, h, turn ? 0.05 : 0.36);
    }

  // ---- дерево проросло сквозь провал ----
  {
    const stem = [
      [20.5, 0, 21, 1.15],
      [20.1, 5, 20.4, 0.95],
      [19.2, 9.5, 20.8, 0.72],
      [19.7, 13, 19.6, 0.42],
    ];
    const wood = 0x6b5138,
      up = new THREE.Vector3(0, 1, 0);
    // Ствол, корни и толстые ветки твёрдые, сквозь листву пройти можно.
    const limb = (a, b, r) => {
      const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]),
        l = d.length();
      body(cone, wood, new THREE.Matrix4().compose(new THREE.Vector3((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), new THREE.Quaternion().setFromUnitVectors(up, d.normalize()), new THREE.Vector3(r, l * 1.04, r)), 0.15);
    };
    for (let k = 0; k < 3; k++) limb(stem[k], stem[k + 1], stem[k][3]);
    const crown = (x, y, z, s) => {
      limb(stem[2], [x, y, z], 0.24);
      const c = new THREE.Vector3(x, y, z);
      parts.push(part(puff, pick(0x86a83f, 0x6f9a45, 0xa7b84a), { m: T(x, y, z, s, s * 0.72, s, rng() * 6), stone: 2, round: c }));
    };
    for (const [x, y, z, s] of [
      [19.7, 13.6, 19.4, 2.6],
      [22.4, 12.3, 21.6, 1.9],
      [17.4, 12, 22, 2],
      [17.8, 12.6, 18.2, 1.8],
      [21.6, 11.4, 17.9, 1.6],
    ])
      crown(x, y, z, s);
    for (let k = 0; k < 6; k++) limb([20.5, 0.9, 21], [20.5 + 3.2 * cos(k), -0.1, 21 + 3.2 * sin(k)], 0.36);
  }

  // ---- печати ----
  for (const [x, y, z] of seals) {
    draw(round, jade, x, y + 0.18, z, 1.2, 0.36, 1.2);
    draw(cone, pale, x, y + 0.77, z, 0.81, 0.82, 0.81);
    draw(round, gold, x, y + 1.23, z, 0.8, 0.16, 0.8);
    drum(x, y, z, 1.18, 0.36);
    drum(x, y, z, 0.78, 1.31);
    draw(gem, 0xff9859, x, y + 2.35, z, 0.51, 0.91, 0.51, 0, 0.92);
    for (let j = 0; j < 3; j++) draw(gem, gold, x, y + 3.69 + j * 0.6, z, 0.24 - 0.06 * j, 0.28, 0.24 - 0.06 * j, 0, 0.75);
  }

  // ---- комнаты за дверями ----
  function chest([x, y, z], side) {
    solid(x, y, z, 1.4, 0.95, 2.1);
    box(jade, x, y, z, 1.25, 0.76, 2);
    for (const d of [-0.87, 0.87]) box(gold, x, y, z + d, 1.32, 0.86, 0.14);
    box(gold, x + side * 0.68, y + 0.42, z, 0.15, 0.45, 0.42);
  }
  // Сокровищница занимает две клетки, вход напротив луча.
  for (const s of [-1, 1]) {
    line('x', s * 7.5, -31, -23.5, 0, 6.4, 1);
    line('z', -24, s > 0 ? 2 : -7.5, s > 0 ? 7.5 : -2, 0, 6.4, 1);
    for (let j = 0; j < 4; j++) draw(gem, light, -30 + j * 1.6, 3, s * 6.9, 0.16, 0.53, 0.14, 0, 0.91);
  }
  line('z', -24, -2, 2, 4.5, 6.4, 1, true);
  crest(-23.3, 5.5, 0, 0.8);
  chest(VAULT.chest, 1);
  for (const r of SECRETS) {
    const { x, y, z, side } = r,
      wx = x + side * 4,
      wz = z - Math.sign(z) * 4;
    line('x', wz, x - 4, x + 4, y, y + 6.4, 0.9);
    line('z', wx, z - 4, z - 1.3, y, y + 6.4, 0.9);
    line('z', wx, z + 1.3, z + 4, y, y + 6.4, 0.9);
    line('z', wx, z - 1.3, z + 1.3, y + 3.4, y + 6.4, 0.9, true);
    chest(r.chest, side);
    // Стойка под оружие: пока пустая.
    const rz = z + Math.sign(z) * 2.3;
    box(0x5b4330, x, y + 0.5, rz, 3.4, 0.16, 0.3);
    box(0x5b4330, x, y + 1.9, rz, 3.4, 0.16, 0.3);
    for (const d of [-1.6, 0, 1.6]) box(0x5b4330, x + d, y, rz, 0.16, 2.5, 0.16);
    solid(x, y, rz, 3.5, 2.3, 0.45);
    for (const d of [-2.6, 2.6]) draw(gem, light, x - side * 2.9, y + 3.6, z + d, 0.22, 0.7, 0.22, 0, 0.95);
  }
  root.userData.main = flush();

  // Двери и крышки — отдельные меши: их состояние меняется.
  const lid = ([x, y, z]) => {
    box(gold, x, y + 0.77, z, 1.37, 0.32, 2.14);
    draw(gem, light, x, y + 1.69, z, 0.32, 0.6, 0.32, 0, 1);
    return flush();
  };
  const barrier = wall(jade, -24, 0, 0, 0.7, 4.5, 4);
  for (let i = -2; i <= 2; i++) box(gold, -23.6, 0.06, i * 0.78, 0.1, 4.35, 0.055);
  crest(-23.5, 2.2, 0, 1.2);
  const vault = { barrier, door: flush(), lid: lid(VAULT.chest) };
  const secrets = Object.fromEntries(
    SECRETS.map((r) => {
      const [x, y, z] = r.door;
      // Дверь сложена как стена. Выдаёт её только замочная скважина.
      course('z', x, z - 1.3, z + 1.3, y, y + 3.4, 0.86, stone);
      const barrier = solid(x, y, z, 0.86, 3.4, 2.6),
        f = x + r.side * 0.5;
      draw(round, gold, f, y + 1.55, z, 0.3, 0.12, 0.3, 0, 0, PI / 2);
      draw(gem, light, f + r.side * 0.08, y + 1.6, z, 0.06, 0.13, 0.08, 0, 1);
      box(light, f + r.side * 0.06, y + 1.36, z, 0.05, 0.2, 0.06);
      return [r.id, { barrier, door: flush(), lid: lid(r.chest) }];
    })
  );
  const halos = seals.map(([x, y, z], i) => {
    draw(new THREE.TorusGeometry(1.05, 0.069, 5, 24), light, x, y + 2.35, z, 1, 1, 1, PI / 2, 1);
    draw(gem, light, -23.3, 3.5, i ? -2.9 : 2.9, 0.26, 0.88, 0.36, 0, 1);
    return flush();
  });
  return {
    root,
    sync({ bits, ready, rooms }) {
      vault.barrier.off = bits === 3;
      vault.door.visible = !vault.barrier.off;
      vault.lid.visible = !ready;
      halos.forEach((m, i) => (m.visible = !!(bits & (1 << i))));
      for (const [id, v] of Object.entries(secrets)) {
        const r = rooms?.[id];
        v.barrier.off = !!r;
        v.door.visible = !r;
        v.lid.visible = !r?.ready;
      }
    },
  };
}
