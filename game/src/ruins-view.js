// МИНИ-ДАНЖИ: четыре вида заброшенных площадок на горах. Где они стоят, решает ruins-plan.js.
// Местные координаты: пол — ноль, вход и ступени со стороны +X, ноль — середина площадки.
import * as THREE from '../vendor/three.min.js';
import { stampShade, uwGround } from './underworld.js';
import { mulberry32 } from './noise.js';
import { stonework, stone, pale, slate, dark, jade, gold, light, gem, round, cone, block } from './stonework.js';
import { PAD, RISE, RUN, STAIR, ruinPoint, ruinSites } from './ruins-plan.js';

const wood = 0x584838,
  plank = 0x7a6850,
  ember = 0xff9859,
  cloth = 0x8f3a3c,
  SEE = 330;

// Под крышей сумрак: в комнате гробницы и в башне светят только кристаллы. boxes — [x0, x1, y1, z0, z1]
const gloom = (boxes) => (g) => {
  const { position: p, normal: n, color: c, aFx } = g.attributes;
  for (let i = 0; i < p.count; i++) {
    if (aFx.getX(i) > 0) continue;
    const x = p.getX(i) + n.getX(i) * 0.1,
      y = p.getY(i) + n.getY(i) * 0.1,
      z = p.getZ(i) + n.getZ(i) * 0.1;
    if (boxes.some(([x0, x1, y1, z0, z1]) => x > x0 && x < x1 && z > z0 && z < z1 && y > -0.1 && y < y1)) c.setXYZ(i, c.getX(i) * 0.6, c.getY(i) * 0.6, c.getZ(i) * 0.62);
  }
  return g;
};

// Опоры, пол и ступени — общие для всех видов.
function footing(k, s, rng, floorOf) {
  const ground = (u, v) => {
    const p = ruinPoint(s, [u, 0, v]);
    return (uwGround(p.x, p.z) ?? s.y - 3) - s.y;
  };
  for (const u of [-4.7, 0, 4.7])
    for (const v of [-4.7, 0, 4.7]) {
      const low = Math.min(ground(u, v), ground(u - 0.6, v), ground(u + 0.6, v), ground(u, v - 0.6), ground(u, v + 0.6)) - 0.6;
      k.wall(rng() < 0.5 ? stone : slate, u, low, v, 1.3, -0.5 - low, 1.3);
      if (low < -3) k.wall(pale, u, -1, v, 1.8, 0.5, 1.8);
    }
  // Там, где до камня близко, под полом сплошная кладка: в низкую щель герой втискивался и застревал
  for (let i = 0; i < 5; i++)
    for (let j = 0; j < 5; j++) {
      const u = -4.36 + i * 2.18,
        v = -4.36 + j * 2.18;
      let low = 0,
        high = -99;
      for (const a of [-1.1, -0.4, 0.4, 1.1])
        for (const b of [-1.1, -0.4, 0.4, 1.1]) {
          const h = ground(u + a, v + b);
          low = Math.min(low, h);
          high = Math.max(high, h);
        }
      if (high > -2.6) k.wall((i + j) % 2 ? stone : slate, u, low - 0.4, v, 2.18, -0.5 - low + 0.4, 2.18);
    }
  floorOf();
  for (let i = 1; i <= s.steps; i++) {
    const u = PAD + (i - 0.5) * RUN,
      top = -i * RISE;
    let low = top - 0.4;
    for (const v of [-1.3, 0, 1.3]) low = Math.min(low, ground(u, v) - 0.4);
    k.wall(i % 3 ? stone : pale, u, low, 0, RUN + 0.01, top - low, STAIR);
  }
}
function slabs(k, rng, x0 = -PAD, x1 = PAD) {
  k.solid((x0 + x1) / 2, -0.5, 0, x1 - x0, 0.5, 2 * PAD);
  k.box(dark, (x0 + x1) / 2, -0.5, 0, x1 - x0, 0.36, 2 * PAD);
  const n = Math.round((x1 - x0) / 2.2),
    w = (x1 - x0) / n;
  for (let i = 0; i < n; i++)
    for (let j = 0; j < 5; j++)
      if (rng() < 0.93) k.box(rng() < 0.7 ? stone : pale, x0 + (i + 0.5) * w, -0.18, -PAD + (j + 0.5) * 2.2, w - 0.05, 0.18, 2.15);
}
// Низкий побитый край с проломами. Со стороны входа — столбики.
function rim(k, rng, sides = ['x-', 'z-', 'z+']) {
  for (const side of sides)
    for (let i = 0; i < 5; i++) {
      if (rng() < 0.35) continue;
      const m = -4.4 + i * 2.2,
        h = 0.5 + rng() * 0.6,
        e = side[1] === '-' ? -5.25 : 5.25;
      if (side[0] === 'x') k.wall(pale, e, 0, m, 0.5, h, 2.1);
      else k.wall(pale, m, 0, e, 2.1, h, 0.5);
      if (rng() < 0.4) k.garden(side[0] === 'x' ? e : m, h, side[0] === 'x' ? m : e, 1.2, 2);
    }
  for (const z of [-2, 2]) {
    k.wall(slate, 5.05, 0, z, 0.8, 1.5, 0.8);
    k.draw(gem, z < 0 ? ember : light, 5.05, 1.95, z, 0.2, 0.42, 0.2, 0, 0.9);
  }
}
const lamp = (k, x, y, z, c = light) => k.draw(gem, c, x, y, z, 0.18, 0.5, 0.18, 0, 0.92);

const BUILD = {
  // Гробница: две комнаты за углом, крыша с проломом.
  tomb(k, s, rng) {
    footing(k, s, rng, () => slabs(k, rng));
    const H = 3.8;
    k.line('x', -4.9, -5.2, 4, 0, H, 0.7);
    k.line('x', 4.9, -5.2, 4, 0, H, 0.7);
    k.line('z', -4.9, -4.55, 4.55, 0, H, 0.7);
    k.line('z', 3.65, -4.55, -1.4, 0, H, 0.7);
    k.line('z', 3.65, 1.4, 4.55, 0, H, 0.7);
    k.line('z', 3.65, -1.4, 1.4, 2.7, H, 0.7, true);
    k.line('x', 0.3, -4.55, 0.4, 0, H, 0.6);
    for (let i = 0; i < 3; i++)
      for (let j = 0; j < 3; j++) {
        if (i === 1 && j === 2) continue; // пролом над комнатой с бочкой
        const x = -4 + i * 3.4,
          z = -3.6 + j * 3.6;
        k.wall(j % 2 ? slate : stone, x, H, z, 3.4, 0.45, 3.6, true);
        if (rng() < 0.7) k.garden(x, H + 0.45, z, 2.6, 6);
      }
    k.heap(-0.4, 0, 3.6, 1.2, 3, 0.9);
    // саркофаг со сдвинутой крышкой
    k.wall(slate, -1.4, 0, -3.3, 2.6, 0.8, 1.3);
    k.wall(pale, -1.1, 0.8, -3, 2.7, 0.22, 1.4, false, 0.25);
    k.draw(gem, gold, -1.1, 1.2, -3, 0.18, 0.12, 0.3, 0.25, 0.3);
    for (const z of [-2.2, 2.2]) k.column(4.6, z, 0, 3.4, 0.42, z < 0);
    k.wall(jade, 4.4, H, 0, 0.9, 0.6, 6, true);
    k.draw(gem, gold, 4.4, H + 1.1, 0, 0.3, 0.6, 0.3, 0, 0.6);
    lamp(k, -4.3, 2.2, -1);
    lamp(k, 0.9, 2.3, 0.3, ember);
    lamp(k, -4.3, 2.2, 2);
    k.creeper(4.2, H, 3.4, 2.4);
    return [[-4.6, 3.4, H, -4.6, 4.6]];
  },
  // Сторожевая башня: внизу останки, по лестнице вдоль стены — бочка на втором этаже.
  tower(k, s, rng) {
    footing(k, s, rng, () => slabs(k, rng));
    rim(k, rng);
    const H = 4,
      x0 = -5,
      x1 = 1.6;
    k.line('x', -3.4, x0, x1, 0, H, 0.6);
    k.line('x', 3.4, x0, x1, 0, H, 0.6);
    k.line('z', x0 + 0.3, -3.1, 3.1, 0, H, 0.6);
    k.line('z', x1 - 0.3, -3.1, -1.1, 0, H, 0.6);
    k.line('z', x1 - 0.3, 1.1, 3.1, 0, H, 0.6);
    k.line('z', x1 - 0.3, -1.1, 1.1, 2.8, H, 0.6, true);
    k.wall(slate, -1.7, H - 0.4, -1.05, 6, 0.4, 4.1, true);
    for (let i = 0; i < 9; i++) if (i !== 6) k.box(rng() < 0.6 ? plank : wood, -4.36 + i * 0.665, H, -1.05 + rng() * 0.1, 0.63, 0.03, 3.9 - rng() * 0.2);
    for (let i = 0; i < 12; i++) k.wall(i % 3 ? stone : pale, -0.2 - i * 0.36, 0, 2.05, 0.37, ((i + 1) * H) / 12, 2.1);
    // верх обвалился: стены разной высоты
    for (const [ax, l, a0, a1, h] of [
      ['x', -3.4, x0, x1, 3.6],
      ['x', 3.4, x0, x1, 1.3],
      ['z', x0 + 0.3, -3.1, 3.1, 4.4],
      ['z', x1 - 0.3, -3.1, 3.1, 1.6],
    ])
      for (let i = 0, n = 5, w = (a1 - a0) / 5; i < n; i++) k.line(ax, l, a0 + i * w, a0 + (i + 1) * w, H, H + 0.6 + h * (ax === 'x' ? 1 - i / n : 0.45 + 0.55 * Math.abs(i / 2 - 1)) * (0.7 + rng() * 0.4), 0.6);
    k.heap(3.4, 0, -3.6, 2, 4, 1.1);
    // знамя видно с дороги
    k.box(wood, 1.95, H + 0.4, 0, 0.12, 0.12, 2.2);
    for (let i = 0; i < 5; i++) k.draw(block, i % 4 ? cloth : gold, 2, H + 0.4 - (1 + 0.35 * Math.sin(i * 2.3)) * 0.9, -0.8 + i * 0.4, 0.05, 1.8 + 0.63 * Math.sin(i * 2.3), 0.4);
    lamp(k, -4.2, 2.4, 0);
    lamp(k, -4.2, H + 2, -1.6, ember);
    k.creeper(-1, H + 1, 3.85, 3);
    return [[x0 + 0.3, x1 - 0.3, H - 0.4, -3.1, 3.1]];
  },
  // Лагерь горняков: дощатый настил с проломом. Перепрыгни или пройди по балке.
  camp(k, s, rng) {
    const deck = (x0, x1) => {
      k.solid((x0 + x1) / 2, -0.35, 0, x1 - x0, 0.35, 2 * PAD);
      for (let i = 0; i < 16; i++) {
        const cut = rng() * 0.25;
        k.box(rng() < 0.6 ? plank : wood, (x0 + x1) / 2, -0.17, -PAD + (i + 0.5) * 0.6875, x1 - x0 - cut, 0.17, 0.65);
      }
      for (const z of [-4.7, 0, 4.7]) k.box(wood, (x0 + x1) / 2, -0.45, z, x1 - x0, 0.28, 0.4);
    };
    footing(k, s, rng, () => {
      deck(-PAD, -0.7);
      deck(1.4, PAD);
      k.wall(wood, 0.35, -0.3, -2.4, 2.4, 0.3, 0.55);
    });
    for (const [x, z] of [[-5.1, -5.1], [-5.1, 5.1], [-1.2, -5.1], [-1.2, 5.1]]) k.wall(wood, x, 0, z, 0.34, x < -3 ? 2.7 : 3.4, 0.34);
    // навес наклонён к скале, одной доски нет
    for (let i = 0; i < 8; i++) {
      if (i === 5) continue;
      const z = -4.8 + i * 1.37;
      k.draw(block, i % 2 ? plank : wood, -3.2, 3.15, z, 4.9, 0.14, 1.32, 0, 0, 0.17);
      for (let j = 0; j < 4; j++) k.solid(-5 + j * 1.2, 2.72 + j * 0.2, z, 1.22, 0.28, 1.32, true);
    }
    for (const [x, z, a, b] of [[-1.9, 4.2, 1, 0.2], [-1.9, 4.2, 0.7, 0.5], [3.9, 4.3, 1.1, 0.1], [2.9, 4.5, 0.8, 0.6], [-4.6, 0.3, 0.9, 0.3]]) {
      const y = x === -1.9 && a < 1 ? 1 : 0;
      k.wall(plank, x, y, z, a, a, a, false, b);
      k.box(wood, x, y + a * 0.42, z, a + 0.05, 0.1, a + 0.05, b);
    }
    // журавль с фонарём над обрывом
    k.wall(wood, 4.6, 0, -4.6, 0.4, 4.6, 0.4);
    k.draw(block, wood, 4.6, 4.7, -6, 0.26, 0.26, 4);
    k.draw(block, 0xb39b6b, 4.6, 3.6, -7.6, 0.06, 2.1, 0.06);
    k.draw(gem, ember, 4.6, 2.3, -7.6, 0.32, 0.5, 0.32, 0, 0.95);
    lamp(k, -1.2, 2.5, -4.85, ember);
    lamp(k, 5, 1.2, 1.9, ember);
    k.wall(wood, 5, 0, 1.9, 0.2, 0.9, 0.2);
    return [[-PAD, -0.9, 2.7, -PAD, PAD]];
  },
  // Обломок моста: бочка на высоком быке, к ней ведут прыжки по обломкам.
  bridge(k, s, rng) {
    footing(k, s, rng, () => slabs(k, rng));
    rim(k, rng, ['z-', 'z+']);
    k.wall(pale, -4, 2.15, 0, 3, 0.45, 5.4, true);
    for (const z of [-2, 2]) k.wall(stone, -4, 0, z, 2.2, 2.15, 1.3);
    for (const [x, z, h, r] of [[1.9, -3.7, 0.8, 0.85], [-0.2, -3.6, 1.6, 0.8]]) {
      k.drum(x, 0, z, r, h);
      k.draw(cone, pale, x, h / 2, z, r, h, r);
      k.draw(round, stone, x, h - 0.08, z, r * 1.08, 0.16, r * 1.08);
    }
    // арка, под которой входишь: одна сторона цела, другая обвалилась
    for (const z of [-3.3, 3.3]) k.wall(slate, 3, 0, z, 1.3, z < 0 ? 5 : 3.4, 1.1);
    for (let q = 0; q < 7; q++) {
      const a = Math.PI * (1 - (q + 0.5) / 10);
      k.wall(q % 2 ? pale : stone, 3, 4.6 + 2.2 * Math.sin(a), 3.3 * Math.cos(a), 1.2, 0.75, 1.05, true);
    }
    k.draw(gem, gold, 3, 5.5, -3.3, 0.25, 0.55, 0.25, 0, 0.6);
    k.heap(1.4, 0, 4.1, 1.6, 4, 1);
    // обрубок пролёта над пропастью
    for (let i = 0; i < 3; i++) k.wall(i % 2 ? stone : pale, -5.9 - i * 0.7, 2.2 + i * 0.03, -0.6 + i * 0.5, 0.9, 0.38, 4 - i * 1.1, true);
    lamp(k, -4, 1.5, 0.9);
    k.creeper(-2.45, 2.5, 1.6, 1.6);
    k.creeper(3, 4.6, -2.7, 2);
    return [[-5.4, -2.6, 2.1, -2.6, 2.6]];
  },
};

export class Ruins {
  constructor(scene) {
    this.list = ruinSites().map((s) => {
      const root = new THREE.Group();
      root.position.set(s.x, s.y, s.z);
      root.rotation.y = s.yaw;
      scene.add(root);
      const shades = [],
        k = stonework(root, mulberry32(900 + s.index), gloom(shades));
      shades.push(...BUILD[s.kind](k, s, mulberry32(70 + s.index)));
      k.flush();
      stampShade(s.x, s.z, 9, 2, 0.45);
      return { ...s, root };
    });
  }
  update(p, visible) {
    for (const s of this.list) s.root.visible = visible && Math.hypot(p.x - s.x, p.z - s.z) < SEE;
  }
}
