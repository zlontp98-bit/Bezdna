// Материнское дерево. Все высоты отсчитываются от его корней.
const { sin, cos, PI } = Math;
export const SUMMIT = 127;
export const BLOOMS = [25, 89, SUMMIT];

// Сечение используется и для контакта с корой, и для видимой сетки.
// Плавно смещаем ось, не создавая горизонтальных ступеней между кольцами.
export function section(tree, h) {
  h = Math.max(0, Math.min(h, tree.height));
  const u = h / tree.height;
  if (!tree.mother) {
    // Полноразмерное основание, вытянутый изгиб у вершины. Ориентация
    // меняется от дерева к дереву, а маршрут отдыха остаётся у ствола.
    const lean = Math.max(0, u - 0.52);
    return {
      x: tree.x + lean * 5 * cos(tree.seed),
      z: tree.z + lean * 5 * sin(tree.seed),
      r: 10.7 - 1.6 * u - 3.1 * u * u + 0.18 * sin(h * 0.16),
    };
  }
  const curve = Math.max(0, h - 11);
  return {
    x: tree.x + (cos(curve * 0.085) - 1) * 1.45 - u * 2.2,
    z: tree.z + 1.65 * sin(curve * 0.076) - 0.55 * sin(curve * 0.16),
    r: 10.7 - 5.85 * u + 0.36 * sin(h * 0.115),
  };
}

export function shapeTree(tree, ground, mother) {
  tree.mother = mother;
  tree.height = mother ? SUMMIT : 66 + (tree.seed % 3) * 12;
  tree.roots = [];
  tree.forks = [];
  // Две цепочки развилок над старыми маршрутами. Основной путь идёт
  // вдоль обращённой к лучу стороны, второй обходит дерево сзади.
  const heading = mother ? PI * 0.75 : tree.arms[0].angle;
  if (mother)
    for (const [i, h] of [69, 76, 82, 89, 95, 102, 109, 115, 121, SUMMIT].entries()) {
      const back = i % 2 === 0;
      tree.arms.push({
        tier: 9 + i,
        y: tree.y + h,
        angle: heading + (back ? PI : 0) + 0.18 * sin(i * 1.6),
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
        angle: 0.64 + 0.22 * cos(i * 1.6),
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
    const length = !mother ? 20 + 2 * sin(i * 2.7) : cos(angle) > 0.4 ? 22 : 25 + 5 * sin(i * 2.7);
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
    tree.roots.push(root);
  }
}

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
  const side = offset + b.bend * (b.steep ? Math.max(0, (u - 0.55) / 0.45) ** 2 : sin(PI * u) ** 2) + width * 0.5 * s;
  const x = b.x + r * cos(b.angle) - side * sin(b.angle);
  const z = b.z + r * sin(b.angle) + side * cos(b.angle);
  let y;
  if (b.root) {
    const earth = b.ground(x, z) ?? b.y;
    y = earth - 0.25 + 11.5 * (1 - u) ** 4 + (b.arch ? 5.4 * sin(PI * u) ** 2 : 1.1 * (1 - u)) - s * s * (1 - u) * 1.3;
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
  const a = tree.mother ? 3.84 : id < 4 ? tree.angle + 3.15 : tree.arms[0].angle + 1.16;
  const twin = tree.mother || id === 6 || id === 13;
  const reach = tree.mother ? 36 : 32;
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
  const first = limb(a, reach, 1.3, 1.5);
  tree.forks.push(first);
  if (twin) {
    // Два плеча расходятся, затем сходятся. На концах остаётся
    // просвет около 1.8 м и перепад чуть меньше метра.
    const last = limb(a, reach, 2.1, 1.5);
    // На высоте прыжка ветви должны идти параллельно. Плавно
    // сводим их к заданному интервалу по поперечной координате.
    last.split = true;
    first.jumpTo = last;
    tree.forks.push(last);
  }
  tree.forks.push({ ...limb(a + 1.52, id < 4 ? 28 : 37, 2.8, -4.1), run: 6.6 });
  tree.forks.push({ ...limb(a + (id < 4 ? 3.15 : 3.72), id < 4 ? 20 : 33, 0.9, 2.9), run: 7.8 });
  if (tree.mother) tree.forks.push(limb(1.08, 30, 3.8, -3.4));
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
        x - tree.x + 54 * cos(tree.angle) + length * cos(angle),
        z - tree.z + 54 * sin(tree.angle) + length * sin(angle)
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
  const steps = b.steep ? 36 : b.root ? 10 : 20;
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
    const depth = b.width * (0.48 - 0.28 * t);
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
