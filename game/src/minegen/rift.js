// Боковой разлом Долины. Местные координаты: x поперёк, t вглубь (-Z), d вниз.
// Сначала определяем места отдыха и переходы, затем выращиваем вокруг них массивы.
// Одни и те же треугольники идут в рендер, камеру, физику и проверку маршрутов.
import { addMeshTop, removeSolid, groundAt, fieldTop } from '../solids.js';

// За пределами карты высот Долины, включая край гор и зону отсечения.
export const RX = 1280,
  RIM = -544,
  LAKE_Y = RIM - 95;
export const riftWater = (x, z) => (Math.abs(x - RX) < 45 && z < -196 && z > -260 ? LAKE_Y : undefined);
export const inRift = (p) => Math.abs(p.x - RX) < 88 && p.z < 45 && p.z > -282 && p.y < -415;
export function riftFloor(x, z, y) {
  if (x > RX - 88 && x < RX + 88 && z < 45 && z > -282 && y < -415)
    return RIM - Math.min(101, 28 + Math.max(0, -z) * 0.48);
}
export function randomStream(seed) {
  let s = seed >>> 0;
  return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
}

// [начало, глубина, уклон вдоль пути, ось, полуширина]. Мох — пологие
// обходы, хребет — контруклоны с хватами, карниз — короткие узкие переходы.
const routes = [
  [
    [8, 1, 0.34, -22, 14],
    [25, 9, 0.29, -27, 13],
    [37, 16, 0.47, -25, 12],
    [50, 19, 0.31, -20, 11],
    [60, 26, 0.17, -24, 14],
    [75, 33, 0.43, -28, 12],
    [92, 42, 0.35, -24, 14],
    [102, 43, 0.32, -21, 14],
    [114, 50, 0.28, -20, 14],
  ],
  [
    [8, 2, 0.22, 0, 10],
    [19, 9, 0.32, 2, 9],
    [30, 7, 0.14, 0, 9],
    [43, 14, 0.45, -2, 10],
    [54, 25, 0.22, -3, 10],
    [66, 23, 0.32, 1, 10],
    [80, 34, 0.18, 4, 10],
    [89, 42, 0.28, 0, 9],
    [100, 40, 0.34, -2, 10],
    [112, 49, 0.2, 1, 10],
  ],
  [
    [8, 4, 0.34, 22, 12],
    [23, 14, 0.2, 25, 10],
    [33, 11, 0.42, 27, 9],
    [50, 23, 0.18, 25, 9],
    [61, 31, 0.24, 23, 9],
    [72, 33.2, 0.12, 24, 8],
    [84, 38, 0.44, 28, 8],
    [98, 48, 0.18, 25, 11],
    [110, 46, 0.37, 22, 12],
  ],
];
const roots = [
  [130, 54, 0.34, 0, 16],
  [144, 64, 0.28, -5, 13],
  [157, 64, 0.27, -8, 14],
  [170, 72, 0.25, 0, 17],
  [185, 80, 0.23, 5, 14],
  [197, 87, 0.29, 5, 9],
  [209, 92, 0.03, -1, 6],
  [221, 93, 0.09, -6, 5],
  [232, 91, 0.02, 0, 9],
];

export function makeRift(seed = 3) {
  const rand = randomStream(seed),
    vary = (a) => (rand() * 2 - 1) * a;
  const rocks = [],
    tracks = [],
    samples = [],
    banks = [];
  // Угловатая шапка со скошенными углами и выбоинами, излом у подошвы.
  // Вершины идут против часовой стрелки при взгляде сверху.
  function mass(x, a, b, w, depth, grade = 0, options = {}) {
    const { cant = vary(0.095), under, bend = 0, wall = false, ruin = false } = options;
    const c = (a + b) / 2,
      h = (b - a) / 2;
    const skew = ruin ? 0 : vary(Math.min(h * 0.26, options.lip ? 0.28 : 1.35));
    const q = ruin ? 0.05 : 0.25 + rand() * 0.32;
    const outline = [
      [-1 + q, -1],
      [0.48 + rand() * 0.32, -1],
      [1, -1 + q],
      [1, 0.36 + rand() * 0.45],
      [1 - q, 1],
      [-0.65 + vary(0.18), 1],
      [-1, 1 - q],
      [-1, -1 + q],
    ];
    const cap = [],
      tris = [],
      base = [];
    const top = ([u, v]) => [
      RX + x + w * u + bend * v,
      RIM - depth - grade * (h * v + h) - cant * w * u,
      -c - h * v - skew * u,
    ];
    const center = top([0, 0]);
    const edge = outline.map(([u, v]) => top([u * (1 + (ruin ? 0 : vary(0.06))), v]));
    // Массивы прорастают сквозь основание. Отдельная нижняя грань нужна только у сводовых перемычек.
    const bottom = edge.map(([xx, y, z]) => [xx, under ?? Math.min(y - 3, riftFloor(xx, z, y) - 3), z]);
    const ring = edge.map(([xx, y, z], i) => {
      const k = ruin ? 1 : 0.9 + rand() * 0.08;
      return [
        center[0] + (xx - center[0]) * k,
        y + (ruin ? 0 : Math.min(0.5, w * 0.04)),
        center[2] + (z - center[2]) * k,
      ];
    });
    for (let i = 0; i < edge.length; i++) {
      const j = (i + 1) % edge.length,
        e = edge[i],
        f = edge[j],
        g = bottom[i],
        k = bottom[j];
      cap.push(...center, ...ring[i], ...ring[j], ...ring[i], ...e, ...f, ...ring[i], ...f, ...ring[j]);
      tris.push(...e, ...g, ...f, ...g, ...k, ...f);
      if (under && i > 0 && j) base.push(...bottom[0], ...k, ...g);
    }
    const solid = addMeshTop(cap, wall ? 0.36 : 0.16, {
      slope: true,
      climb: true,
      under,
      full: under ? [...cap, ...tris, ...base] : null,
    });
    rocks.push({ cap, sides: tris.concat(base), solid, x, a, b, w, wall, ruin, under, center });
  }

  // Две общие площадки. Все три пути можно проходить в обоих направлениях.
  mass(0, -14, 10, 37, 0, 0.01, { cant: 0 });
  mass(0, 119, 134, 37, 53, 0, { cant: 0.012 });
  for (const [ri, plan] of [...routes, roots].entries()) {
    const nodes = plan.map(([t, d, s, x, w]) => [t + vary(0.45), d, s, x + vary(0.72), w + vary(0.6)]);
    const track = [];
    if (ri < 3) track.push([nodes[0][3], 2]);
    for (const [i, [t, d, s, x, w]] of nodes.entries()) {
      const end = nodes[i + 1]?.[0] ?? (ri === 3 ? 249 : 121);
      const bend = ((nodes[i + 1]?.[3] ?? x) - x) * 0.28;
      // Перелом пласта на карнизе. Губы разнесены на 2,35 м, внизу
      // есть выход на соседнюю тропу и возможность подняться по стенке.
      const start = ri === 2 && i === 5 ? 1.15 : -1.6;
      const finish = ri === 2 && i === 4 ? -1.2 : 1.6;
      mass(x, t + start, end + finish, w, d + start * s, s, { bend, cant: vary(0.047), lip: start > 0 || finish < 0 });
      banks.push({ rock: rocks.at(-1), ri });
      const mid = (t + end) * 0.5;
      track.push([x, mid]);
      // Плиты на стыках разных слоёв образуют убежища при срыве с гребня.
      if (ri < 3) {
        const side = ri === 0 ? -1 : 1;
        mass(x + side * (w + 2), t - 3, end + 4, 3 + rand() * 1.5, d + 7 + rand() * 4, s * 0.6);
      }
    }
    if (ri < 3) track.push([nodes.at(-1)[3], 125]);
    tracks.push(track);
  }
  // Дно расселины.
  mass(23, 67, 77, 11, 38, 0.09, { cant: 0 });

  // Сросшиеся контрфорсы по краям, скальный зуб с рассечённой вершиной.
  // Не перекрываем траекторию и пространство для камеры над площадками.
  for (const side of [-1, 1]) {
    for (let t = -25; t < 248; ) {
      const len = 17 + rand() * 21,
        d = Math.min(94, t * 0.45);
      const inner = (t < 125 ? 37 : 23) + rand() * 3;
      mass(side * (inner + 15), t - 8, t + len + 9, 15, d - 40 + vary(15), 0.19, { wall: true, cant: side * -0.5 });
      for (let j = 0; j < 3; j++) {
        const a = t + rand() * len;
        mass(side * (inner + 3 + vary(3)), a - 8, a + 9, 5 + rand() * 5, d + vary(17), vary(0.4), { wall: true });
      }
      t += len;
    }
  }
  for (const [x, a, b, w, d, s] of [
    [-13, 24, 57, 5, -11, 0.38],
    [-12, 41, 71, 5, -3, 0.65],
    [-12, 75, 92, 6, 20, 0.25],
    [13, 45, 82, 3.8, 3, 0.54],
    [13, 64, 88, 4, 22, 0.55],
    [12, 99, 113, 5, 32, 0.32],
    [-17, 136, 157, 6, 39, 0.32],
    [16, 142, 174, 7, 37, 0.6],
    [-18, 169, 192, 6, 52, 0.36],
  ]) {
    mass(x, a + vary(1), b, w, d, s, { wall: true });
    mass(x + vary(1), a - 2, b - 4, w + 0.7, d + 8, s * 0.8, { wall: true });
  }
  mass(-23, 46, 54, 15, 8, 0.32, { under: RIM - 13, wall: true });
  mass(-1, 149, 160, 20, 43, 0.25, { under: RIM - 50, wall: true });
  // Торцевые стены
  for (const x of [-36, -13, 13, 36]) {
    mass(x, -29, -10, 19, -48 + vary(6), 0, { wall: true });
    mass(x, 245, 268, 19, 49 + vary(10), 0.3, { wall: true });
  }
  // Низ затопленного святилища. Разорванная колоннада, две уцелевшие арки.
  for (const t of [211, 226, 240]) {
    for (const side of [-1, 1]) {
      const x = side * 11 - 2;
      mass(x, t - 2.8, t + 2.8, 2.7, 89, 0.03, { ruin: true, cant: 0 });
      mass(x, t - 1.48, t + 1.48, 1.48, t === 226 && side > 0 ? 86 : 77, 0, { ruin: true, cant: 0 });
    }
    if (t !== 226) mass(-2, t - 1.3, t + 1.3, 13, 75, 0, { under: RIM - 77.5, ruin: true, cant: 0 });
  }
  const point = ([x, t], y = RIM) => [RX + x, groundAt(RX + x, -t, y), -t];
  // Расколотые края, погружённые в родительский пласт. Берём высоту
  // у реальной грани, оставляем свободным переход между двумя опорами.
  for (const { rock, ri } of banks) {
    const { x, a, b, w, solid } = rock;
    if (a > 196) continue;
    for (const sign of [-1, 1]) {
      if (rand() < 0.24) continue;
      const t = (a + b) * 0.5 + vary(1.7),
        ox = x + sign * w * (0.64 + rand() * 0.16);
      const y = fieldTop(solid, RX + ox, -t);
      const r = Math.min(w * 0.25, 1.3 + rand() * 2.2);
      if (y < -800 || tracks[ri].some(([tx, tt]) => Math.abs(t - tt) < 12 && Math.abs(ox - tx) < r + 3.4)) continue;
      mass(ox, t - r * 1.6, t + r * 1.6, r, RIM - y - 0.6 - rand() * 3, vary(0.36), { cant: sign * vary(0.67) });
      mass(ox + sign * r * 0.7, t + 0.7, t + r * 2.35, r * 0.85, RIM - y - 0.45, vary(0.32));
    }
  }
  // Внешний пласт за контрфорсами смыкается со сводом. Через швы
  // между косыми гранями не просвечивает фон, проходы остаются свободны.
  for (const sign of [-1, 1]) {
    for (let t = -22; t < 235; t += 32) {
      mass(sign * 56, t - 16, t + 46, 8, 0.45 * t - 58, 0.45, { wall: true, cant: 0 });
    }
  }
  // Свод тоже твёрдый. Его высота меняется вместе с направлением разлома.
  const ceiling = [],
    back = [];
  function roof(x, t) {
    const height = 39 + 5 * Math.sin(0.17 * x + 0.13 * t) + 2.4 * Math.cos(0.21 * t - 0.12 * x) - 0.014 * x * x;
    return [RX + x, RIM - Math.min(95, 0.45 * t) + height, -t];
  }
  for (let t = -26; t < 260; t += 6)
    for (let x = -54; x < 54; x += 6) {
      const a = roof(x, t),
        b = roof(x + 6, t),
        c = roof(x, t + 6),
        d = roof(x + 6, t + 6);
      ceiling.push(...a, ...c, ...b, ...c, ...d, ...b);
      for (const [px, , pz] of [a, b, c, c, b, d]) back.push(px, RIM + 80, pz);
    }
  const over = addMeshTop(back, 0.55, { climb: false, full: ceiling.concat(back) });
  rocks.push({ sides: ceiling, cap: [], solid: over, wall: true, center: [RX, RIM, 0] });
  const entry = point([0, 6]);
  // Узлы берут высоту с поверхности под сводом.
  for (const [i, path] of tracks.entries()) {
    const plan = i < 3 ? routes[i] : roots;
    const points = path.map(([x, t]) => {
      const n = plan.findLast((row) => row[0] <= t);
      return point([x, t], RIM - (n ? n[1] + (t - n[0]) * n[2] : 0));
    });
    samples.push(points);
  }
  return {
    rocks,
    paths: samples,
    entry,
    dispose() {
      for (const r of rocks) removeSolid(r.solid);
    },
  };
}
