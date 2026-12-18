// Материнское дерево. Все высоты отсчитываются от его корней.
const { sin, cos, PI } = Math;
export const SUMMIT = 127;
export const BLOOMS = [25, 89, SUMMIT];

// Сечение используется и для контакта с корой, и для видимой сетки.
// Плавно смещаем ось, не создавая горизонтальных ступеней между кольцами.
export function section(tree, h) {
  h = Math.max(0, Math.min(h, SUMMIT));
  const u = h / SUMMIT;
  const curve = Math.max(0, h - 11);
  return {
    x: tree.x + (cos(curve * 0.085) - 1) * 1.45 - u * 2.2,
    z: tree.z + 1.65 * sin(curve * 0.076) - 0.55 * sin(curve * 0.16),
    r: 10.7 - 5.85 * u + 0.36 * sin(h * 0.115),
  };
}

export function shapeMother(tree, ground) {
  tree.mother = true;
  tree.roots = [];
  tree.forks = [];
  // Две цепочки развилок над старыми маршрутами. Основной путь идёт
  // вдоль обращённой к лучу стороны, второй обходит дерево сзади.
  const heading = PI * 0.75;
  for (const [i, h] of [69, 76, 82, 89, 95, 102, 109, 115, 121, SUMMIT].entries()) {
    const back = i % 2 === 0;
    tree.arms.push({
      tier: 9 + i,
      y: tree.y + h,
      angle: heading + (back ? PI : 0) + 0.18 * sin(i * 1.6),
      length: back ? 21 : 29 + 4 * sin(i),
      rest: true,
    });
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
    b.mother = true;
    if (b.tier < 9 && [4, 6, 8].includes(b.tier)) b.angle = heading + PI + 0.2 * sin(b.tier);
    if (b.tier >= 9 && cos(b.angle) > 0.4) b.length = 20;
  }
  // Обходной маршрут по внешней стороне. Свободный сектор над
  // строительной поляной оставляем за пределами кончиков ветвей.
  for (const [i, h] of [14, 29, 43, 59, 73, 87, 101, 114].entries()) {
    const c = section(tree, h);
    tree.arms.push({
      x: c.x,
      z: c.z,
      y: tree.y + h,
      angle: 0.64 + 0.22 * cos(i * 1.6),
      base: c.r - 2.7,
      tier: 19 + i,
      length: 21 + 2 * sin(i * 1.8),
      width: 7 - h * 0.016,
      bend: 3.2 * cos(i * 2),
      rise: 3 + 1.9 * sin(i * 2),
      dip: cos(i * 2),
      mother: true,
      rest: true,
    });
  }
  // Дальняя часть корня входит в землю. Под двумя дугами можно пройти.
  for (let i = 0; i < 9; i++) {
    const angle = heading - 0.5 + ((i + 0.5) * 2 * PI) / 9;
    const length = cos(angle) > 0.4 ? 22 : 25 + 5 * sin(i * 2.7);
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
  const side = b.bend * sin(PI * u) ** 2 + width * 0.5 * s;
  const x = b.x + r * cos(b.angle) - side * sin(b.angle);
  const z = b.z + r * sin(b.angle) + side * cos(b.angle);
  let y;
  if (b.root) {
    const earth = b.ground(x, z) ?? b.y;
    y = earth - 0.25 + 11.5 * (1 - u) ** 4 + (b.arch ? 5.4 * sin(PI * u) ** 2 : 1.1 * (1 - u)) - s * s * (1 - u) * 1.3;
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

export function spreadForks(tree) {
  for (const arm of tree.arms) {
    if ((arm.tier % 2 && arm.tier < 9) || arm.tier === 18) continue;
    const sign = arm.tier % 3 ? 1 : -1;
    const [x, y, z] = limbPoint(arm, 0.48, 0.15 * sign);
    const angle = arm.angle + sign * 1.08;
    const length = Math.min(11 + 4 * cos(arm.tier), cos(angle) > 0.1 ? 76 - (x - tree.x + 54) : 18);
    if (length < 6) continue;
    tree.forks.push({
      x,
      y,
      z,
      angle,
      length,
      base: 0,
      width: 3.75,
      bend: sign * 1.55,
      rise: 2.2 * sin(arm.tier + 1),
      dip: 0.68,
      mother: true,
      fork: true,
      tier: arm.tier,
    });
  }
}

// Проходимые поверхности и рендер разделяют одну сетку. Низ ветки
// повторяет её изгиб, поэтому под поднятым концом не висит невидимая стена.
export function skin(b, emit) {
  const steps = 20;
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
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const depth = b.width * (0.48 - 0.28 * t);
    const pts = row.map(([s, d]) => limbPoint(b, t, s, -depth * d));
    if (i) {
      for (let j = 0; j < row.length; j++) {
        const k = (j + 1) % row.length;
        emit(prev[j], pts[j], prev[k], pts[k], j, t);
      }
    }
    prev = pts;
  }
  // Торец.
  for (let i = 1; i < row.length - 1; i++) emit(prev[0], prev[i], prev[i + 1], prev[i + 1], 8, 1);
}
