import { boles } from '../assets/grove/boles.js';
// Материнское дерево. Все высоты отсчитываются от его корней.
const { sin, cos, PI } = Math;
export const SUMMIT = 127;
export const BLOOMS = [25, 89, SUMMIT];

// Сечение используется и для контакта с корой, и для видимой сетки.
// Плавно смещаем ось, не создавая горизонтальных ступеней между кольцами.
export function section(tree, h) {
  const rings = tree.bole;
  const t = Math.max(0, Math.min(1, h / tree.height)) * (rings.length - 1);
  const a = rings[Math.floor(t)],
    b = rings[Math.ceil(t)],
    f = t % 1;
  return {
    x: tree.x + a[0] + (b[0] - a[0]) * f,
    z: tree.z + a[1] + (b[1] - a[1]) * f,
    r: a[2] + (b[2] - a[2]) * f,
    a,
    b,
    f,
  };
}

// Радиусы Blender записаны по кольцам, отклонения от оси в сантиметрах.
export function radiusAt(c, angle) {
  const n = c.a.length - 3;
  const t = ((((angle / (2 * PI)) % 1) + 1) % 1) * n;
  const i = Math.floor(t) % n;
  const j = (i + 1) % n;
  const r0 = c.a[i + 3] + (c.b[i + 3] - c.a[i + 3]) * c.f;
  const r1 = c.a[j + 3] + (c.b[j + 3] - c.a[j + 3]) * c.f;
  return c.r + (r0 + (r1 - r0) * (t % 1)) * 0.01;
}

export function insideBole(tree, x, z, y) {
  const c = section(tree, y - tree.y);
  const dx = x - c.x,
    dz = z - c.z;
  if (dx * dx + dz * dz > (c.r + 1.4) ** 2) return false;
  const r = radiusAt(c, Math.atan2(dz, dx));
  return dx * dx + dz * dz <= r * r;
}

export function shapeTree(tree, ground, mother) {
  tree.mother = mother;
  tree.bole = boles[mother ? 0 : 1 + (tree.seed % 2)];
  if (!mother) {
    // Приводим ось внутреннего изгиба и гладкую сторону к началу маршрута.
    const facing = tree.arms[0].angle;
    tree.bole = tree.bole.map(([x, z, r, ...folds], i) => {
      const f = 0.52 * Math.min(1, Math.max(0, (i - 9) / 15));
      return [
        f * (x * cos(facing) - z * sin(facing)),
        f * (x * sin(facing) + z * cos(facing)),
        r,
        ...folds.map((v, j) => v * Math.min(1, Math.max(0, 1.2 - 2 * cos((j * 2 * PI) / folds.length - facing)))),
      ];
    });
  } else {
    // Над последней развилкой чуть сглаживаем внутреннюю кромку для хвата.
    const start = tree.bole.length - 9;
    tree.bole = tree.bole.map(([x, z, r, ...folds], i) => [
      x * cos(tree.face) - z * sin(tree.face),
      x * sin(tree.face) + z * cos(tree.face),
      r,
      ...folds.map((_, j) => {
        // Поворот рощи кратен одному сектору коры, сохраняем выступы под хват.
        const k = Math.round(folds.length * tree.face / (2 * PI));
        const v = folds[(j + folds.length - k) % folds.length];
        const facing = cos((j * 2 * PI) / folds.length - tree.face - 2.36);
        return v * Math.min(1, Math.max(0, 1.5 - 2 * facing, start - i));
      }),
    ]);
  }
  tree.height = mother ? SUMMIT : 66 + (tree.seed % 3) * 12;
  // Ствол у края террасы нависает над склоном: продолжаем его вниз до самой земли.
  const base = section(tree, 0);
  let low = tree.y;
  for (let i = 0; i < 24; i++) low = Math.min(low, ground(base.x + (base.r + 1.5) * cos(i * PI / 12), base.z + (base.r + 1.5) * sin(i * PI / 12)) ?? tree.y);
  tree.sunk = Math.max(4, Math.min(17, tree.y - low + 1.5));   // глубже 18 м у ствола нет и опоры
  tree.roots = [];
  tree.forks = [];
  // Две цепочки развилок над старыми маршрутами. Основной путь идёт
  // вдоль обращённой к соседу стороны, второй обходит дерево сзади.
  const heading = tree.arms[0].angle;
  if (mother)
    for (const [i, h] of [69, 76, 82, 89, 95, 102, 109, 115, 121, SUMMIT].entries()) {
      const back = i % 2 === 0;
      tree.arms.push({
        tier: 9 + i,
        y: tree.y + h,
        angle: heading + (back ? PI : 0) + 0.18 * sin(i * 1.6) - (h === 102 ? 0.4 : 0),
        rest: true,
      });
    }
  if (!mother)
    for (let h = 74; h < tree.height; h += 12) {
      tree.arms.push({ tier: tree.arms.length, y: tree.y + h, angle: heading + 0.12, rest: true });
    }
  for (const b of tree.arms) {
    const h = b.y - tree.y;
    const c = section(tree, h);
    b.x = c.x;
    b.z = c.z;
    b.base = c.r - 2.7;
    b.width = (b.tier === 0 ? 9 : 7.6) - h * 0.023 + 0.42 * cos(b.tier * 1.71);
    b.bend = b.tier === 0 ? -1.6 : 3.6 * sin(1.5 + b.tier * 2.26);
    b.rise = 2.25 + 2.55 * sin(b.tier * 2.36);
    b.dip = 1.1 * cos(b.tier * 1.6);
    if (!mother) {
      b.bend *= 0.55;
      b.width = b.tier === 0 ? 9.1 : 7.1 - 0.022 * h;
      b.rise *= 0.56;
      b.dip *= 0.56;
      continue;
    }
    if (b.tier < 9 && [4, 6, 8].includes(b.tier)) b.angle = heading + PI + 0.2 * sin(b.tier);
  }
  // Обходной маршрут по внешней стороне. Свободный сектор над
  // строительной поляной оставляем за пределами кончиков ветвей.
  if (mother)
    for (const [i, h] of [14, 29, 43, 59, 73, 87, 101, 114].entries()) {
      const c = section(tree, h);
      tree.arms.push({
        x: c.x,
        z: c.z,
        y: tree.y + h,
        angle: tree.face + 0.64 + 0.22 * cos(i * 1.6),
        base: c.r - 2.7,
        tier: 19 + i,
        width: 7 - h * 0.016,
        bend: 3.2 * cos(i * 2),
        rise: 3 + 1.9 * sin(i * 2),
        dip: cos(i * 2),
        mother: true,
        rest: true,
      });
    }
  // Дальняя часть корня входит в землю. Под двумя дугами можно пройти.
  for (let i = 0; i < (mother ? 9 : 6); i++) {
    const angle = heading - 0.5 + ((i + 0.5) * 2 * PI) / (mother ? 9 : 6);
    const length = cos(angle - tree.face) > 0.25 ? 22 : (mother ? 32 : 25) + 4 * sin(i * 2.7);
    const root = {
      x: tree.x,
      z: tree.z,
      angle,
      base: 8,
      length,
      width: 6.7,
      bend: 2 * sin(2 * i),
      y: tree.y,
      arch: i === 1 || i === 6,
      ground,
      root: true,
    };
    // Упёрся в скалу — уходит в её подножие, а не лезет по отвесу наверх.
    for (let q = root.base, last = tree.y; q < length; q += 0.5) {
      const y = ground(tree.x + q * cos(angle), tree.z + q * sin(angle)) ?? tree.y;
      if (y > last + 2.5) {
        root.length = Math.max(root.base + 6, q);
        const foot = last + 0.8;
        root.ground = (x, z) => Math.min(ground(x, z) ?? tree.y, Math.hypot(x - tree.x, z - tree.z) > q - 3 ? foot : 1e9);
        break;
      }
      last = y;
    }
    tree.roots.push(root);
  }
}

const ROOT_STEPS = 10;
// Задаём естественную ширину, боковой изгиб, подъём и поперечный уклон.
// Отметка под ногами вычисляется той же функцией, что и у видимой коры.
export function limbPoint(b, t, s = 0, h = 0) {
  const u = Math.max(0, Math.min(1, t));
  const v = b.vine ? Math.min(1, u / 0.88) : u;
  const blend = v * v * (3 - 2 * v);
  const span = b.length - b.base;
  const r = b.base + span * t;
  const width = b.width * (1 - (b.root ? 0.82 : 0.54) * blend + 0.055 * sin(12 * u));
  const offset = b.split ? (4.62 + 3.1 * sin(PI * u) ** 2) * Math.max(0, Math.min(1, (u - 0.255) / 0.33)) : 0;
  const flex = Math.max(0, Math.min(1, (r - b.base - 4) / (span - 4)));
  const sweep = b.sweep || 0;
  const side =
    offset +
    b.bend * (b.steep ? Math.max(0, (u - 0.46) / 0.54) ** 2 : sin(PI * u) ** 2) +
    sweep * flex * flex * (3 - 2 * flex) +
    width * 0.5 * s;
  const x = b.x + r * cos(b.angle) - side * sin(b.angle);
  const z = b.z + r * sin(b.angle) + side * cos(b.angle);
  let y;
  if (b.root) {
    // Корень рисуется отрезками. У края террасы прямой отрезок срезал бы угол, и земля торчала бы сквозь корень:
    // приподнимаем концы ровно настолько, чтобы весь отрезок лёг на землю.
    const at = (d) => b.ground(x + d * cos(b.angle), z + d * sin(b.angle)) ?? b.y;
    const here = at(0), d = span / ROOT_STEPS;
    let earth = here;
    for (const e of [d, -d]) { const far = at(e); for (const f of [0.25, 0.5, 0.75]) earth = Math.max(earth, here + at(e * f) - here - (far - here) * f); }
    y =
      earth +
      0.45 * Math.min(1, (1 - u) * 8) - 0.25 +   // в землю уходит только самый кончик
      (b.arch ? 18 : 13.2) * (1 - u) ** 3 +
      (b.arch ? 7.1 * sin(PI * u) ** 2 : 1.1 * (1 - u)) -
      s * s * (1 - u) * 1.3;
  } else if (b.steep) {
    // Небольшой вход с площадки ствола, крутой участок и длинное
    // плечо для ходьбы. Уклон средней части 1.30 (около 52 градусов).
    const d = span * u;
    const run = Math.min(b.run, span * 0.42);
    // Округление переходов не меняет ни высоту выхода, ни уклон середины.
    const soft = (x) => (x <= -1 ? 0 : x >= 1 ? x : (x + 1) ** 2 / 4);
    const climb = soft(d - 4) - soft(d - 4 - run);
    const shoulder = Math.max(0, d - 4 - run) / (span - 4 - run);
    y =
      b.y +
      climb * 1.3 +
      shoulder * b.rise -
      0.14 * s * s +
      0.32 * sin(shoulder * 2 * PI) +
      (b.split ? -0.19 * Math.max(0, 1 - (u - 0.3) * 5) : 0);
  } else {
    const stem = b.fork ? 1 : Math.max(0, Math.min(1, (r - b.base - 3.5) / 4));
    y =
      b.y +
      stem * (b.rise * blend - b.dip * sin(PI * v) ** 2) +
      stem *
        Math.min(1, u * 2.5) *
        (b.vine ? Math.min(1, (1 - u) * 7) : 1) *
        (0.17 * s * sin(u * 8 + b.angle) - 0.34 * s * s);
  }
  return [x, y + h, z];
}

// Развилка растёт из ствола. Все несущие ветви, включая верхние,
// попадают в skin до создания меша и карты столкновений.
export function spreadForks(tree, id) {
  const cap = section(tree, tree.height);
  const a = tree.mother ? tree.face + 3.84 : id < 4 ? tree.face + 3.15 : tree.arms[0].angle + 1.16;
  const twin = tree.mother || id === 6 || id === 13;
  const reach = tree.mother ? 45 : 32;
  const limb = (angle, length, rise, bend) => ({
    x: cap.x,
    y: tree.y + tree.height,
    z: cap.z,
    angle,
    base: cap.r - 2.8,
    width: 5.8,
    length,
    rise,
    bend,
    run: 9,
    steep: true,
    tier: tree.arms.length,
  });
  const first = limb(a, reach, tree.mother ? 6.6 : 1.3, tree.mother ? 6 : 1.5);
  tree.forks.push(first);
  if (twin) {
    // Два плеча расходятся, затем сходятся. На концах остаётся
    // просвет около 1.8 м и перепад чуть меньше метра.
    const last = { ...first, rise: first.rise + 0.8 };
    // На высоте прыжка ветви должны идти параллельно. Плавно
    // сводим их к заданному интервалу по поперечной координате.
    last.split = true;
    first.jumpTo = last;
    tree.forks.push(last);
  }
  tree.forks.push({ ...limb(a + 1.52, id < 4 ? 28 : 37, 2.8, -4.1), run: 6.6 });
  tree.forks.push({ ...limb(a + (id < 4 ? 3.15 : 3.72), id < 4 ? 20 : 33, 0.9, 2.9), run: 7.8 });
  if (tree.mother) tree.forks.push(limb(tree.face + 1.08, 39, 5.8, -6.4));
  // Две крупные кроны на разных высотах. Точки входа растут из
  // уже проходимых плеч и не перекрывают подход к стволу.
  if (tree.mother) {
    for (const [tier, dir, len, bend, run] of [
      [12, 3.69, 30, -5.7, 8],
      [16, 1.56, 27, 5.6, 7],
    ]) {
      const arm = tree.arms[tier];
      const [x, y, z] = limbPoint(arm, 0.69);
      tree.forks.push({ ...limb(dir + tree.face, len, 5, bend), x, y, z, base: 0, width: 6.7, run, leader: true });
    }
  }
  // Небольшое число боковых ответвлений, без сетки площадок.
  for (const arm of tree.arms) {
    if (arm.tier % 4 !== 1 || arm.vine || arm.tier > 18) continue;
    const sign = arm.tier % 8 === 1 ? 1 : -1;
    const [x, y, z] = limbPoint(arm, 0.48, 0.1 * sign);
    const angle = arm.angle + sign * 1.14;
    const length = id < 4 ? 11 : 16 + 2 * cos(arm.tier);
    if (
      id < 4 &&
      Math.hypot(
        x - tree.x + 54 * cos(tree.face) + length * cos(angle),
        z - tree.z + 54 * sin(tree.face) + length * sin(angle)
      ) > 76
    )
      continue;
    tree.forks.push({
      x,
      y,
      z,
      angle,
      length,
      base: 0,
      width: 4,
      bend: sign * 1.6,
      rise: 3.4,
      dip: 0.7,
      fork: true,
      tier: arm.tier,
    });
  }
}

// Проходимые поверхности и рендер разделяют одну сетку. Низ ветки
// повторяет её изгиб, поэтому под поднятым концом не висит невидимая стена.
export function skin(b, emit) {
  const steps = b.steep ? 36 : b.root ? ROOT_STEPS : 20;
  const row = [
    [-1, 0],
    [-0.5, 0],
    [0, 0],
    [0.5, 0],
    [1, 0],
    [0.94, 0.37],
    [0.61, 0.84],
    [0, 1],
    [-0.61, 0.84],
    [-0.94, 0.37],
  ];
  let prev;
  for (let i = b.split ? 11 : 0; i <= steps; i++) {
    const t = i / steps;
    const depth = b.width * (0.48 - 0.28 * t + 0.17 * sin(PI * t) ** 2);
    const pts = row.map(([s, d]) => limbPoint(b, t, s, -depth * d));
    if (prev) {
      for (let j = 0; j < row.length; j++) {
        const k = (j + 1) % row.length;
        emit(prev[j], pts[j], prev[k], pts[k], j, t, 1 / steps);
      }
    }
    prev = pts;
  }
  // Торец.
  for (let i = 1; i < row.length - 1; i++) emit(prev[0], prev[i], prev[i + 1], prev[i + 1], 8, 1, 0);
}
