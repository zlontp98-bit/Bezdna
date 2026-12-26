import { BLOOMS, insideBole, section, shapeTree, limbPoint, spreadForks, skin } from './mother-tree.js';
import { addColumn, addCyl, addMeshTop } from './solids.js';
import { mulberry32 } from './noise.js';

export const REGROW = { twig: 120000, bellfruit: 300000, log: 120000, blue_egg: 600000 };
export const GRIP_HEIGHT = 2.1;

export const RESINS = ['amber_shell', 'amber_wing', 'amber_beetle'];
const LIFT = 0.48,
  RIDE_SPEED = 11;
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
export const branchPoint = limbPoint;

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
  for (let i = 0; i < 4; i++) plant((i * PI) / 2 + (6 * PI) / 32, 54);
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
  // Три дальние пары на свободных участках внешних террас.
  for (const [angle, r] of [
    [4.5, 366],
    [18.4, 348],
    [26.5, 369],
  ]) {
    const a = plant((angle * PI) / 16, r),
      b = plant((angle * PI) / 16 + 81 / r, r);
    links.push([a, 0, b, 1], [a, 4, b, 6]);
  }
  for (const tree of trees) {
    for (const [tier, h] of [12, 19, 25, 31, 38, 44, 51, 56, 62].entries()) {
      tree.arms.push({ tier, y: tree.y + h, angle: tree.angle + 2.35 + tier * 2.4 });
    }
  }
  // Разрыв между корнями ориентируем к первому подъёму после привязки лиан.
  for (const [left, i, right] of links)
    if (i === 0) left.arms[0].angle = Math.atan2(right.z - left.z, right.x - left.x);
  for (const tree of trees) {
    shapeTree(tree, ground, tree === trees[0]);
    branches.push(...tree.arms);
  }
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
      if (!b.vine) {
        // Отводим длинные плечи внутрь поляны или в свободное пространство снаружи.
        b.length = 34 + 6 * sin(2.31 * b.tier + tree.seed);
        // Плавно раскрываем веер ветвей, сохраняя подход от ствола и лианы.
        const turn = sin(1.87 * b.tier + 0.38 * tree.seed);
        b.sweep = (tree.mother ? 12 : 7) * turn;
        if (tree.mother && cos(b.angle - tree.angle) < 0) b.length += 7;
        b.rise += Math.max(0, cos(b.tier * 2.34)) * (tree.mother ? 5 : 3);
        if (id < 4) {
          if (cos(b.angle - tree.angle) > 0.15) b.sweep *= 0.34;
          while (
            b.length > 19 &&
            Math.hypot(
              b.x - cx + b.length * cos(b.angle) - b.sweep * sin(b.angle),
              b.z - cz + b.length * sin(b.angle) + b.sweep * cos(b.angle)
            ) > 75
          )
            b.length--;
        }
      }
      if (b.tier >= 9) continue;
      // Сохраняем старые ключи рубки, в том числе у первого дерева.
      for (const [slot, t, s, kind] of [
        [0, 0.42, 0.8, 'top'],
        [3, 0.68, -0.84, 'side'],
        [4, 0.81, 0.86, 'down'],
      ]) {
        const pos = branchPoint(b, t + 0.045 * sin(t * 16 + b.tier), s);
        const serial = id < 12 ? (id * 9 + b.tier) * 7 + slot : 2000 + id * 100 + b.tier * 7 + slot;
        nodes.push({
          id: 'log',
          count: 6,
          tree: id,
          pos,
          kind,
          height: pos[1] - tree.y,
          serial,
          angle: b.angle,
          sign: Math.sign(s),
          size: 3.3 + rand() * 1.5,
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
  trees.forEach((tree, id) => {
    spreadForks(tree, id);
    for (const b of tree.forks)
      if (b.jumpTo) {
        nodes.push({ id: 'bellfruit', count: 1, tree: id, pos: branchPoint(b.jumpTo, 0.963, 0.48) });
      }
  });
  const mother = trees[0];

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
        serial: 756 + (b.tier - 9) * 4 + ['side', 'top', 'down'].indexOf(kind),
        angle: b.angle,
        sign: Math.sign(s),
        size: 3.9 + 0.55 * cos(b.tier + t),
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

// Рубимые побеги тоже имеют тело. Кольца перпендикулярны оси побега,
// поэтому верхние, боковые и свисающие побеги используют один меш.
export function shootSkin(n, emit) {
  const [x, y, z] = n.pos;
  const angle = n.angle + (n.sign * PI) / 2;
  const h = n.size;
  const path =
    n.kind === 'top'
      ? [
          [0.26, -0.44],
          [0.55, 0.44],
          [0.62, h * 0.5],
          [1.32, h],
        ]
      : n.kind === 'side'
        ? [
            [0.18, -0.34],
            [0.84, 0.22],
            [h * 0.62, 0.43],
            [h, 1.2],
          ]
        : [
            [0.16, -0.32],
            [0.78, 0.22],
            [1.3, -0.48],
            [1.7, -h * 0.83],
          ];
  const center = (r, v, w = 0) => [x + r * cos(angle) - w * sin(angle), y + v, z + r * sin(angle) + w * cos(angle)];
  let prev;
  for (let i = 0; i < path.length; i++) {
    const [r, v] = path[i],
      a = path[Math.max(0, i - 1)],
      b = path[Math.min(i + 1, path.length - 1)];
    const tilt = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const radius = [0.36, 0.34, 0.27, 0.15][i];
    const row = [];
    for (let j = 0; j < 8; j++) {
      const d = radius * cos((j * PI) / 4);
      row.push(center(r - d * sin(tilt), v + d * cos(tilt), radius * sin((j * PI) / 4)));
    }
    if (prev)
      for (let j = 0; j < 8; j++) {
        const k = (j + 1) % 8;
        emit(prev[j], row[j], prev[k]);
        emit(prev[k], row[j], row[k]);
      }
    prev = row;
  }
  for (let j = 1; j < 7; j++) emit(prev[0], prev[j], prev[j + 1]);
  return path.map(([r, v]) => center(r, v));
}

export function registerGrove(layout) {
  for (const n of layout.nodes) {
    if (!n.kind) continue;
    const full = [];
    shootSkin(n, (a, b, c) => full.push(...a, ...b, ...c));
    n.solid = addMeshTop([], 0.115, { climb: true, roof: true, full });
  }
  for (const t of layout.trees) {
    const top = t.y + t.height;
    const trunk = addColumn(
      (y) => section(t, y - t.y),
      26,
      t.x,
      t.z,
      top,
      top,
      t.y - 18,
      false,
      (x, z, y) => insideBole(t, x, z, y)
    );
    const cap = section(t, t.height);
    addCyl(cap.x, cap.z, cap.r, top, top - 0.3, true);
    trunk.arms = t.arms;
    for (const b of [...t.arms, ...t.roots, ...t.forks]) {
      const full = [];
      skin(b, (a, c, d, e) => {
        full.push(...a, ...c, ...d, ...d, ...c, ...e);
      });
      const solid = addMeshTop([], b.root ? 0.32 : b.steep ? 0.2 : 0.22, {
        climb: true,
        roof: true,
        slope: !!b.steep,
        full,
      });
      solid.limb = b;
    }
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
    const lateral = dz * cos(b.angle) - dx * sin(b.angle) - b.bend * sin(PI * t) ** 2;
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

const bound = (x, max = 1) => Math.max(-max, Math.min(max, x));
const smooth = (x) => x * x * (3 - 2 * x);
const rope = 1.65;
// Насколько герой подтянут к лиане на руках (только показ, физика прежняя).
export const RIDE_LIFT = .52;
export const vineY = ({ a, b, sag }, t) => a[1] + (b[1] - a[1]) * t - 4 * sag * t * (1 - t);

// Где ладонь обхватывает лиану: точка на самой кривой, на `ahead` метров
// впереди героя, с тем же прогибом, что и у видимой лианы.
export function gripPoint(ride, ahead, out) {
  const { vine, reverse, load } = ride, { a, b, length } = vine;
  let t = Math.max(0, Math.min(1, ride.t + ahead / length));
  if (reverse) t = 1 - t;
  return out.set(a[0] + (b[0] - a[0]) * t, vineY(vine, t) - load * sin(PI * t), a[2] + (b[2] - a[2]) * t);
}

// Ближайшее место на пролёте на высоте поднятых рук. Концы доступны
// и с ветки, середина — только в полёте. Направление задаёт разбег.
export function vineCatch(player, vine) {
  const { pos: p, vel: v } = player;
  const { a, b, length } = vine;
  if (player.grounded) {
    if (canReachVine(p, a)) return { vine, reverse: false, t: 0 };
    if (canReachVine(p, b)) return { vine, reverse: true, t: 0 };
    return null;
  }
  if (player.climbCd > 0) return null;
  const dx = (b[0] - a[0]) / length, dz = (b[2] - a[2]) / length;
  const t = ((p.x - a[0]) * dx + (p.z - a[2]) * dz) / length;
  if (t <= 0 || t >= 1) return null;
  const side = (p.z - a[2]) * dx - (p.x - a[0]) * dz;
  const gap = vineY(vine, t) - p.y;
  if (gap < 1.06 || gap > 2.64 || Math.hypot(side, gap - 1.88) > 1.08) return null;
  const along = v.x * dx + v.z * dz;
  const reverse = Math.abs(along) > .65 ? along < 0 : dx * sin(player.facing) + dz * cos(player.facing) < 0;
  return { vine, reverse, t: reverse ? 1 - t : t };
}

export function beginRide(player, vine, reverse) {
  if (player.down || player.mantle || player.tired || player.ride || player.climbing || player.swimming) return false;
  const hit = vineCatch(player, vine);
  if (!hit || hit.reverse !== reverse) return false;
  const { pos: p, vel: v } = player;
  const a = reverse ? vine.b : vine.a, b = reverse ? vine.a : vine.b;
  const dx = (b[0] - a[0]) / vine.length, dz = (b[2] - a[2]) / vine.length;
  const slope = (b[1] - a[1] - 4 * vine.sag * (1 - 2 * hit.t)) / vine.length;
  const speed = bound((v.x * dx + v.z * dz + v.y * slope) / Math.hypot(1, slope), RIDE_SPEED);
  player.ride = {
    ...hit, dx, dz, age: 0, speed: player.grounded ? Math.max(0, speed) : speed,
    swing: 0, angular: bound((v.z * dx - v.x * dz) / rope, 3),
    load: 0, bounce: bound(-v.y * .32, 4), from: [p.x, p.y, p.z],
  };
  player.facing = Math.atan2(dx, dz);
  v.set(0, 0, 0);
  player.grounded = player.sliding = player.canGrab = false;
  player.launchT = player.jumpBuffer = player.airT = 0;
  return true;
}

export function rideStep(player, dt, inp) {
  const r = player.ride;
  const { vine, reverse, from, dx, dz } = r;
  const { length, sag } = vine;
  const a = reverse ? vine.b : vine.a, b = reverse ? vine.a : vine.b;
  const drive = bound(inp.my || 0), side = bound(inp.mx || 0);
  const slopeAt = t => (b[1] - a[1] - 4 * sag * (1 - 2 * t)) / length;
  // Скорость по дуге. Тяжесть тянет к низшей точке, встречный
  // ввод тормозит, а затем позволяет вручную подняться по склону.
  const slope = slopeAt(r.t), metric = Math.hypot(1, slope);
  const pull = drive * (drive * r.speed < 0 ? 21 : 14.5);
  const drag = .36 + 1.55 * Math.abs(drive);
  r.speed = bound(r.speed + (pull - 9.81 * slope / metric - drag * r.speed) * dt, RIDE_SPEED);
  const t = r.t = Math.max(0, Math.min(1, r.t + r.speed * dt / (length * metric)));
  if (!t && !drive && r.speed < 0 && !r.departed) r.speed = 0;
  if (t > .01) r.departed = true;
  const weight = sin(PI * t);
  // Маятник поперёк пролёта и пружинящий прогиб под нагрузкой.
  r.angular += (side * 6.4 - (9.81 / rope) * sin(r.swing) - .92 * r.angular) * dt;
  r.swing = bound(r.swing + r.angular * dt, 1.04);
  if (Math.abs(r.swing) >= 1.04 && r.angular * r.swing > 0) r.angular = 0;
  r.bounce += (82 * (.48 * weight - r.load) - 7 * r.bounce) * dt;
  r.load += r.bounce * dt;
  const angle = r.swing * weight, shift = rope * sin(angle);
  const x = a[0] + dx * length * t, z = a[2] + dz * length * t;
  const y = vineY(vine, reverse ? 1 - t : t) - GRIP_HEIGHT - r.load * weight;
  const lift = smooth(Math.min(1, Math.min(t, 1 - t) * length / 1.45));
  r.age += dt;
  const blend = smooth(Math.min(1, r.age / .18));
  player.pos.set(
    from[0] + (x - dz * shift - from[0]) * blend,
    from[1] + (y - LIFT * (1 - lift) + rope * (1 - cos(angle)) - from[1]) * blend,
    from[2] + (z + dx * shift - from[2]) * blend
  );
  player.fallTop = player.pos.y;
  if (!player.bellGrip) player.spend(6 * dt);
  if (t === 1 || (t === 0 && (drive < 0 || r.speed < 0))) {
    player.ride = null;
    player.pos.set(...(t ? b : a));
    player.pos.y -= GRIP_HEIGHT + LIFT;
    player.grounded = true;
    player.vel.set(0, 0, 0);
    player.climbCd = .25;
  } else if (r.release || inp.grab || inp.jump || player.st <= 0) {
    player.ride = null;
    player.airT = 1;
    player.launchT = .72;
    player.climbCd = .24;
    player.jumpBuffer = 0;
    // Производная положения в точке отрыва, включая раскачку и прогиб.
    const slope = slopeAt(t), forward = r.speed / Math.hypot(1, slope);
    const dw = PI * cos(PI * t) * forward / length;
    const angular = r.angular * weight + r.swing * dw;
    const lateral = rope * cos(angle) * angular;
    const vy = slope * forward + rope * sin(angle) * angular - r.bounce * weight - r.load * dw;
    player.vel.set(dx * forward - dz * lateral, inp.jump ? 6.6 + Math.max(0, vy) : vy, dz * forward + dx * lateral);
  }
}
