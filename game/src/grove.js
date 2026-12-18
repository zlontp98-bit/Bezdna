import { SUMMIT, BLOOMS, section, shapeMother, limbPoint, spreadForks, skin } from './mother-tree.js';
import { addColumn, addCyl, addMeshTop } from './solids.js';
import { mulberry32 } from './noise.js';

export const REGROW = { twig: 120000, bellfruit: 300000, log: 120000 };
export const GRIP_HEIGHT = 2.1;
export const TRUNK = 10.7;
export const RESINS = ['amber_shell', 'amber_wing', 'amber_beetle'];
const LIFT = 0.48,
  RIDE_SPEED = 4.8;
const { sin, cos, PI } = Math;

// Одна проба на весь срок жизни побега. Срок предыдущей рубки сохраняется
// в picked и служит номером поколения, в том числе после перезапуска.
export function resinChance(height) {
  return 0.01 + 0.05 * Math.max(0, Math.min(1, (height - 10) / 50));
}
export function resinFor(seed, node, generation = 0) {
  const rand = mulberry32(seed ^ Math.imul(node.serial + 1, 0x9e3779b1) ^ generation);
  if (rand() >= resinChance(node.height)) return null;
  const r = rand();
  return RESINS[r < 0.62 ? 0 : r < 0.91 ? 1 : 2];
}

// Одна и та же кривая для верхней поверхности, коллизии и точек сбора.
// t вдоль ветки, s поперёк от −1 до +1.
export function branchPoint(b, t, s = 0, h = 0) {
  if (b.mother) return limbPoint(b, t, s, h);
  const r = 8 + (b.length - 8) * t;
  const side = b.bend * sin(PI * t) + s * b.width * 0.5 * (1 - 0.4 * t * t);
  return [
    b.x + r * cos(b.angle) - side * sin(b.angle),
    b.y + 1.6 * t * t + h,
    b.z + r * sin(b.angle) + side * cos(b.angle),
  ];
}

export function groveLayout(cx, cz, ground) {
  const trees = [],
    branches = [],
    vines = [],
    nodes = [];
  function plant(angle, r) {
    const x = cx + r * cos(angle),
      z = cz + r * sin(angle);
    const tree = { x, z, y: ground(x, z), angle, seed: 7 + 47 * trees.length, arms: [] };
    trees.push(tree);
    return tree;
  }
  const links = [];
  // Луч и кольцо застройки (80–145 м) оставляем свободными.
  for (let i = 0; i < 4; i++) plant((i * PI) / 2, 54);
  for (let i = 0; i < 4; i++) {
    const a = trees[i],
      b = trees[(i + 1) % 4];
    links.push([a, 0, b, 1], [a, 5, b, 3]);
  }
  for (const angle of [0.2, 1.77, 3.73, 5.5]) {
    const a = plant(angle, 201),
      b = plant(angle + PI / 8, 201);
    links.push([a, 0, b, 1], [a, 4, b, 6]);
  }
  for (const tree of trees) {
    const rand = mulberry32(tree.seed);
    for (const [tier, h] of [12, 19, 25, 31, 38, 44, 51, 56, 62].entries()) {
      const angle = tree.angle + 2.35 + tier * 2.4;
      const b = {
        x: tree.x,
        z: tree.z,
        y: tree.y + h,
        angle,
        length: 26 + rand() * 5,
        bend: (rand() - 0.5) * 3,
        width: 8.9 - tier * 0.28,
        tier,
      };
      tree.arms.push(b);
      branches.push(b);
    }
  }
  shapeMother(trees[0], ground);
  branches.push(...trees[0].arms.slice(9));
  for (const [left, i, right, j] of links) {
    const angle = Math.atan2(right.z - left.z, right.x - left.x);
    const start = left.arms[i],
      end = right.arms[j];
    start.angle = angle;
    end.angle = angle + PI;
    start.length = end.length = 30;
    start.vine = end.vine = true;
    const a = branchPoint(start, 0.96, 0, GRIP_HEIGHT + LIFT),
      b = branchPoint(end, 0.96, 0, GRIP_HEIGHT + LIFT);
    const length = Math.hypot(a[0] - b[0], a[2] - b[2]);
    vines.push({
      a,
      b,
      startTree: trees.indexOf(left),
      endTree: trees.indexOf(right),
      sag: 2.5 + sin(vines.length * 7) * 0.8,
      length,
    });
  }
  for (const [id, tree] of trees.entries()) {
    const rand = mulberry32(tree.seed + 542);
    // Подъём с местами для отдыха каждые 11–19 м. У второй стороны
    // дальней пары этот маршрут проходит напротив креплений лиан.
    const route = id < 4 ? [0, 2, 5, 7] : id % 2 ? [0, 2, 4, 7] : [0, 2, 4, 6, 8];
    const bearing = tree.arms[0].angle;
    for (const [step, tier] of route.entries()) {
      const b = tree.arms[tier];
      if (!b.vine) b.angle = bearing + (step % 2 ? 0.28 : 0);
      b.rest = true;
    }
    for (const b of tree.arms) {
      // Разводим последовательные развилки. Закреплённые концы лиан не поворачиваем.
      if (!b.vine && !b.rest && !tree.mother) {
        for (let k = 0; k < 16; k++) {
          const close = tree.arms.some(
            (q) =>
              q !== b &&
              (q.tier < b.tier || q.vine || q.rest) &&
              Math.abs(q.tier - b.tier) <= 1 &&
              cos(q.angle - b.angle) > 0.48
          );
          if (!close) break;
          b.angle += 0.48;
        }
      }
      if (id < 4 && !b.mother && !b.vine && Math.abs(cos(b.angle - tree.angle)) > 0.74) b.length = 21;
      if (b.tier >= 9) continue;
      for (const [t, s, kind] of [
        [0.28, 0.61, 'top'],
        [0.53, -0.63, 'top'],
        [0.78, 0.59, 'top'],
        [0.42, 1, 'side'],
        [0.65, 1, 'down'],
        [0.83, -1, 'side'],
      ]) {
        // У нижнего ответвления рубят видимую шейку на самом краю тропы.
        const pos = tree.mother
            ? branchPoint(b, t + 0.052 * sin(t * 16 + b.tier), s * (kind === 'top' ? 1.15 : 0.85))
            : branchPoint(b, t, s),
          height = pos[1] - tree.y;
        nodes.push({
          id: 'log',
          count: 6,
          tree: id,
          pos,
          kind,
          height,
          serial: nodes.length,
          angle: b.angle,
          sign: Math.sign(s),
          size: 5.4 + rand() * 3.2,
        });
      }
      nodes.push({
        id: b.tier % 2 ? 'twig' : 'bellfruit',
        count: b.tier % 2 ? 3 : 1,
        pos: branchPoint(b, 0.34, -0.53),
        tree: id,
      });
    }
  }
  // Добавляем после исходных 648 побегов, чтобы не сдвинуть ключи сохранений.
  const mother = trees[0];
  spreadForks(mother);
  for (const b of mother.arms.slice(9)) {
    for (const [t, s, kind] of [
      [0.33, -0.85, 'side'],
      [0.56, 0.74, 'top'],
      [0.73, -0.86, 'down'],
    ]) {
      const pos = branchPoint(b, t + 0.06 * sin(b.tier + 9 * t), s);
      nodes.push({
        id: 'log',
        count: 6,
        tree: 0,
        pos,
        kind,
        height: pos[1] - mother.y,
        serial: nodes.length,
        angle: b.angle,
        sign: Math.sign(s),
        size: 5.8 + 1.5 * cos(b.tier + t),
      });
    }
    nodes.push({ id: 'bellfruit', count: 1, tree: 0, pos: branchPoint(b, 0.25, 0.5) });
  }
  const blooms = BLOOMS.map((h) => {
    const arm = mother.arms.find((b) => Math.abs(b.y - mother.y - h) < 0.01);
    return branchPoint(arm, 0.92);
  });
  return { trees, branches, nodes, vines, blooms };
}

export function registerGrove(layout) {
  for (const t of layout.trees) {
    const trunk = t.mother
      ? addColumn((y) => section(t, y - t.y), 15, t.x, t.z, t.y + SUMMIT, t.y + SUMMIT, t.y - 18)
      : addCyl(t.x, t.z, TRUNK, t.y + 66, t.y - 18, true);
    if (t.mother) {
      const cap = section(t, SUMMIT);
      addCyl(cap.x, cap.z, cap.r, t.y + SUMMIT, t.y + SUMMIT - 0.3, true);
    }
    trunk.arms = t.arms;
  }
  const mother = layout.trees[0];
  for (const b of [...layout.branches, ...mother.roots, ...mother.forks]) {
    if (b.mother || b.root) {
      const top = [],
        full = [];
      skin(b, (a, c, d, e, j) => {
        if (j < 4) top.push(...a, ...c, ...d, ...d, ...c, ...e);
        full.push(...a, ...c, ...d, ...d, ...c, ...e);
      });
      addMeshTop(top, 0.18, { climb: true, roof: true, full });
      continue;
    }
    const tris = [];
    for (let i = 0; i < 10; i++) {
      const a = branchPoint(b, i / 10, -1),
        c = branchPoint(b, i / 10, 1);
      const d = branchPoint(b, (i + 1) / 10, -1),
        e = branchPoint(b, (i + 1) / 10, 1);
      tris.push(...a, ...c, ...d, ...d, ...c, ...e);
    }
    addMeshTop(tris, 0.24, { under: b.y - 2.2, climb: true, roof: true });
  }
}

// При движении строго вверх под навесом следуем вдоль коры к ближнему краю.
// Боковое движение игрока всегда имеет приоритет.
export function forkGuide(trunk, p) {
  for (const b of trunk.arms) {
    const dh = b.y - p.y;
    if (dh < 1 || dh > 9) continue;
    const dx = p.x - b.x,
      dz = p.z - b.z;
    if (dx * cos(b.angle) + dz * sin(b.angle) < (b.base ?? 8)) continue;
    const t = 2.4 / (b.length - (b.base ?? 8));
    const lateral = dz * cos(b.angle) - dx * sin(b.angle) - b.bend * sin(PI * t) ** (b.mother ? 2 : 1);
    const d = b.width * 0.5 + 0.52 - Math.abs(lateral);
    if (d < -0.95) continue;
    return (lateral < 0 ? 1 : -1) * Math.max(-1, Math.min(1, d * 3));
  }
  return 0;
}

// Когда руки на уровне соседней развилки, подтягиваемся через её край.
// Ограничиваем вылет и проверяем фактическую высоту опоры в Player.
export function nearbyFork(trunk, p) {
  for (const arm of trunk.arms) {
    if (arm.y < p.y - 0.2 || arm.y > p.y + 1.12) continue;
    for (const side of [-0.86, 0.86]) {
      const [x, y, z] = branchPoint(arm, 3.1 / (arm.length - (arm.base ?? 8)), side);
      if (Math.hypot(x - p.x, z - p.z) < 1.95) return { x, y, z };
    }
  }
}

export function canReachVine(p, end) {
  return Math.abs(end[1] - GRIP_HEIGHT - LIFT - p.y) <= 0.6 && Math.hypot(end[0] - p.x, end[2] - p.z) <= 1.65;
}

// В точке старта и финиша ноги над веткой. В середине они ниже неё.
// В отличие от прыжка, раньше отпущенная лиана сохраняет скорость по касательной.
export function beginRide(player, vine, reverse) {
  const start = reverse ? vine.b : vine.a;
  const p = player.pos;
  if (!player.grounded || player.down || player.mantle || player.tired || player.ride || !canReachVine(p, start))
    return false;
  player.ride = { vine, reverse, t: 0, swing: 0, angular: 0, from: [p.x, p.y, p.z] };
  player.vel.set(0, 0, 0);
  player.grounded = player.sliding = player.canGrab = false;
  player.jumpBuffer = player.airT = 0;
  return true;
}

export function rideStep(player, dt, inp) {
  const ride = player.ride;
  const { vine, reverse, from } = ride,
    { sag, length } = vine;
  const a = reverse ? vine.b : vine.a,
    b = reverse ? vine.a : vine.b;
  const speed = RIDE_SPEED * Math.max(-1, Math.min(1, inp.my || 0));
  const t = (ride.t = Math.max(0, Math.min(1, ride.t + (speed * dt) / length)));
  const x = a[0] + (b[0] - a[0]) * t,
    z = a[2] + (b[2] - a[2]) * t;
  const y = a[1] + (b[1] - a[1]) * t - 4 * sag * t * (1 - t) - GRIP_HEIGHT;
  const u = Math.min(1, t / 0.09),
    blend = u * u * (3 - 2 * u);
  const end = Math.max(0, (t - 0.91) / 0.09);
  // Поперечное движение маятника. В точках посадки амплитуда
  // плавно сходит на нет. Без бокового ввода петля остаётся по центру.
  const side = Math.max(-1, Math.min(1, inp.mx || 0));
  const rope = 1.65;
  ride.angular += (side * 5.4 - (9.81 / rope) * sin(ride.swing) - 1.45 * ride.angular) * dt;
  ride.swing = Math.max(-1.04, Math.min(1.04, ride.swing + ride.angular * dt));
  if (Math.abs(ride.swing) >= 1.04 && ride.angular * ride.swing > 0) ride.angular = 0;
  const angle = ride.swing * sin(PI * t);
  const sx = -(b[2] - a[2]) / length,
    sz = (b[0] - a[0]) / length;
  const shift = rope * sin(angle);
  player.pos.set(
    from[0] + (x - from[0]) * blend + sx * shift,
    from[1] + (y - from[1]) * blend - LIFT * end * end + rope * (1 - cos(angle)),
    from[2] + (z - from[2]) * blend + sz * shift
  );
  player.facing = Math.atan2(b[0] - a[0], b[2] - a[2]);
  player.fallTop = player.pos.y;
  if (!player.bellGrip) player.spend(6 * dt);
  if (t === 1 || (t === 0 && inp.my < 0)) {
    player.ride = null;
    player.grounded = true;
    player.vel.set(0, 0, 0);
    player.climbCd = 0.25;
  } else if (ride.release || inp.grab || inp.jump || player.st <= 0) {
    player.ride = null;
    player.airT = 1;
    player.climbCd = 0.3;
    player.jumpBuffer = 0;
    const k = speed / length;
    const angular = ride.angular * sin(PI * t) + ride.swing * PI * k * cos(PI * t);
    const lateral = rope * cos(angle) * angular;
    player.vel.set(
      (b[0] - a[0]) * k + sx * lateral,
      (inp.jump ? 6 : (b[1] - a[1] - 4 * sag * (1 - 2 * t)) * k) + rope * sin(angle) * angular,
      (b[2] - a[2]) * k + sz * lateral
    );
  }
}
