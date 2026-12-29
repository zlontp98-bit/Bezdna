// БОЛЬШАЯ ПЕЩЕРА (план 29.11, «Давай» Андрюхи): одна на всех, в мировых координатах игры.
// Оба туннеля от озера ведут в пещеру (A — верхняя линия, B — средняя), ходы 16–22 м, залы 30–40 м,
// спуски уступами, щели-сюрпризы (узко → вдруг огромное), яма с облаком и полками по стенам,
// нижняя линия и колодец, по которому спускаются по глыбам до −350 м (внизу завал — будущий вход дальше).
// Поле: > 0 — воздух, < 0 — порода. Точки — [x, y, z], y — высота.
import { rng, n3, fbm, smin, smax, makeBoulder, boulderD } from './fused.js';
import { stemD } from './shapes.js';
import { makeWorld, runSpawner, PRE } from './spawn.js';
import { placeNests, carveNests } from './nest-rooms.js';
import { buildFinale } from './finale.js';

const R = (r, a) => a[0] + (a[1] - a[0]) * r();
const lerp = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

function segInfo(p, a, b) {
  const dx = b[0] - a[0], dz = b[2] - a[2], L2 = dx * dx + dz * dz || 1;
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[2] - a[2]) * dz) / L2));
  return { t, hd: Math.hypot(p[0] - a[0] - dx * t, p[2] - a[2] - dz * t) };
}

// ---- план: опорные точки в мире игры ----
// концы туннелей (из игры, terrain.js TUNNELS: конец хода) и их устья у озера
export const ANCHORS = {
  A: { mouth: [34.3, -173.4, -45.4], end: [77.3, -195.9, -103.1] },
  B: { mouth: [-56.3, -173.4, 10.3], end: [-121.7, -192.5, 19.5] },
};
export const PLAN2 = {
  pit: { c: [-60, -222, -178], r: [36, 58, 30], cloud: -262 },
  well: { c: [-128, -225] , r: 24, top: -226, floor: -352 },
  lines: {
    // [x, y, z, полуширина, высота свода, вид]: вид 'slit' — узкая щель, 'drop' — дальше уступ вниз
    L1: [[77, -196, -103, 7, 9], [96, -197, -132, 9, 10], [104, -199, -165, 10, 11, 'hall'], [92, -199, -186, 9, 9, 'drop'], [72, -205, -204, 9, 10], [42, -206, -214, 10, 10], [14, -206, -206, 1.5, 7, 'slit'], [-4, -207, -198, 1.5, 7], [-22, -207, -192, 5, 7], [-34, -207, -188, 5, 7]],
    L2: [[-122, -192.5, 19.5, 7, 9], [-148, -195, -12, 9, 10], [-160, -197, -42, 1.5, 6, 'slit'], [-161, -198, -54, 1.5, 6], [-160, -200, -80, 9, 11, 'hall'], [-142, -201, -110, 9, 9, 'drop'], [-124, -209, -134, 9, 10], [-104, -210, -152, 8, 9], [-88, -210, -160, 6, 8], [-80, -210, -165, 6, 8]],
    L3: [[124, -227, -196, 8, 9], [104, -229, -238, 10, 10], [62, -231, -262, 9, 10], [16, -232, -262, 11, 12, 'hall'], [-28, -233, -244, 9, 10], [-50, -234, -215, 6, 8], [-57, -234, -205, 6, 8, 'end'], [-30, -233, -244, 9, 10, 'branch'], [-80, -235, -246, 9, 10], [-108, -235, -236, 8, 9]],
  },
  // спуск (01.12) по замерам Альп PEAK: не ход, а два наклонных зала змейкой, засыпанных камнями-холмами 15–40 м.
  // a — верх (пол-основа), b — низ, w — ширина, h — высота свода над основой. Верхушки камней — на ~12 м выше основы,
  // поэтому основа опущена на 12 м ниже входа и выхода.
  slopes: [{ a: [-100, -249, -268], b: [-212, -302, -268], w: 60, h: 44 }, { a: [-222, -306, -222], b: [-116, -364, -212], w: 54, h: 44 }],
  // щели вниз (уступами) и окна наверх (уступами, под ними ступени-глыбы)
  cracks: [{ from: [110, -199, -160], to: [124, -227, -194], hw: 2, step: 1.5 }, { from: [-122, -209, -138], to: [-100, -235, -232], hw: 2.2, step: 1.5 }],
  windows: [{ from: [36, -225, -252], to: [44, -206, -220], hw: 2.8, hh: 3.4 }],
  // 05.12 «интереснее лазать» (сравнение с PEAK: у нас ~0–2 препятствия на 100 м и 1–2 пути, у PEAK ~12 и 5):
  // lines — ходы, где поперёк через 8–12 м что-то стоит (уступ, провал, груда, стенка руками);
  // uppers — верхние выходы из залов: ledge — уступ на стене (up м над полом зала, туда лезть), дальше ход pts;
  // chimney — дыра в своде у стены (низ дыры на up м, к ней завал-ступени), над ней галерея на gal м и ход pts.
  // dir — направление от центра зала. dome — гладкий скат под уступом. Над верхними выходами — лучи света.
  climb: {
    lines: ['L1', 'L2', 'L3'],
    // гладкие купола на большом спуске: зал (0/1), t — доля по длине, o — сдвиг вбок (доля полуширины), над основой на top м
    slopeDomes: [[0, 0.3, 0.45, 15], [0, 0.62, -0.5, 14], [0, 0.85, 0.3, 13], [1, 0.3, -0.45, 15], [1, 0.65, 0.5, 14]],
    uppers: [
      { hall: 'L1', name: 'U1a', kind: 'ledge', dir: [1, 0.25], up: 9, hw: 3.4, hh: 4.6, dome: true, pts: [[124, -191, -148], [120, -193, -128], [104, -196, -114], [96, -197, -116]] },
      { hall: 'L1', name: 'U1b', kind: 'chimney', dir: [-1, -0.1], up: 10.6, gal: 16, r: 2.6, hw: 3, hh: 4.2, side: 1, pts: [[78, -184, -170], [62, -190, -182], [50, -199, -198], [48, -204, -207]] },
      { hall: 'L2', name: 'U2a', kind: 'ledge', dir: [-1, -0.2], up: 9, hw: 3.4, hh: 4.6, dome: true, pts: [[-190, -192, -100], [-186, -195, -120], [-164, -202, -134], [-134, -207, -135]] },
      { hall: 'L2', name: 'U2b', kind: 'chimney', dir: [1, 0.3], up: 10.6, gal: 16, r: 2.6, hw: 3, hh: 4.2, side: -1, pts: [[-134, -186, -64], [-132, -190, -40], [-142, -194, -18]] },
      { hall: 'L3', name: 'U3a', kind: 'ledge', dir: [-0.62, -0.78], up: 9, hw: 3.4, hh: 4.6, dome: true, pts: [[-20, -224, -290], [-48, -229, -292], [-66, -235, -289], [-81, -241, -282]] },
      { hall: 'L3', name: 'U3b', kind: 'chimney', dir: [-0.55, 0.83], up: 10.6, gal: 16, r: 2.6, hw: 3, hh: 4.2, side: -1, pts: [[2, -213, -233], [5, -208, -212], [5, -207, -203]] },
    ],
  },
};

// ---- поле ----
export function buildCave2(seed = 3, opts = {}) {
  const r = rng(seed * 7727 + 5), S = seed * 17, P = PLAN2;
  const segs = [], rooms = [];
  // линии: последовательные точки — отрезки; 'branch' начинает новую ветку от этой точки
  const lineEnds = {};
  for (const [name, pts] of Object.entries(P.lines)) {
    let prev = null;
    for (const q of pts) {
      if (q[5] === 'branch') { prev = q; continue; }
      if (prev) {
        const slit = prev[3] < 2.5 || q[3] < 2.5;
        segs.push({ a: prev.slice(0, 3), b: q.slice(0, 3), hw: slit ? 1.5 : (prev[3] + q[3]) / 2, hh: (prev[4] + q[4]) / 2, kind: slit ? 'slit' : 'line', drop: prev[5] === 'drop', line: name, desc: name[0] === 'D' });
      }
      if (q[5] === 'hall') rooms.push({ c: [q[0], q[1], q[2]], r: R(r, [15, 19]), h: R(r, [13, 17]), line: name });
      prev = q;
    }
    lineEnds[name] = pts[pts.length - 1];
  }
  for (const c of P.cracks) segs.push({ a: c.from, b: c.to, hw: c.hw, hh: 6, kind: 'crack', step: c.step });
  for (const w of P.windows) {
    const dx = w.to[0] - w.from[0], dz = w.to[2] - w.from[2], L = Math.hypot(dx, dz) || 1, m = [w.from[0] + dx / L * 3.5, w.from[1], w.from[2] + dz / L * 3.5];
    segs.push({ a: w.from, b: m, hw: w.hw, hh: w.hh, kind: 'window' }, { a: m, b: w.to, hw: w.hw, hh: w.hh, kind: 'window', step: 1.3 });
  }
  // туннели от озера: ход нашего вида от устья до линии (первые метры у устья в игре задаёт сама игра — opts.tube)
  for (const q of P.slopes) segs.push({ a: q.a, b: q.b, hw: q.w / 2, hh: q.h, kind: 'slope' });
  // ---- 05.12 верхние выходы из залов (план P.climb): ход от уступа на стене и дыра в своде с галереей ----
  const CLB = P.climb, rU = rng(seed * 389 + 29), uppers = [], domes = [], beams = [], hints = [];
  for (const u of CLB.uppers) {
    const m = rooms.find((q) => q.line === u.hall); if (!m) continue;
    const L = Math.hypot(u.dir[0], u.dir[1]), dx = u.dir[0] / L, dz = u.dir[1] / L, fl = m.c[1];
    if (u.kind === 'ledge') {
      const R0 = m.r * 0.95 + 1.5, st = [m.c[0] + dx * R0, fl + u.up, m.c[2] + dz * R0], pts = [st, ...u.pts];
      for (let i = 0; i + 1 < pts.length; i++) segs.push({ a: pts[i], b: pts[i + 1], hw: u.hw, hh: u.hh, kind: 'line', line: u.name, upper: true });
      uppers.push({ ...u, start: st, room: m, dx, dz });
    } else {
      const R0 = m.r * 0.72, hole = [m.c[0] + dx * R0, fl + u.up, m.c[2] + dz * R0], top = [hole[0], fl + u.gal, hole[2]], pts = [top, ...u.pts];
      segs.push({ a: [hole[0], hole[1] - 1, hole[2]], b: top, hw: u.r, hh: 3, kind: 'shaft' });
      for (let i = 0; i + 1 < pts.length; i++) segs.push({ a: pts[i], b: pts[i + 1], hw: u.hw, hh: u.hh, kind: 'line', line: u.name, upper: true });
      uppers.push({ ...u, start: hole, hole, top, room: m, dx, dz });
    }
  }
  segs.push({ a: [-108, -235, -236], b: [-104, -236, -246], hw: 7, hh: 9, kind: 'line', link: true });
  for (const k of ['A', 'B']) segs.push({ a: lerp(ANCHORS[k].mouth, ANCHORS[k].end, 0.06), b: ANCHORS[k].end, hw: 6.5, hh: 9, kind: 'tunnel' });
  // колодец: выход нижней линии на его край, внизу — короткий ход, кончается завалом
  const W = P.well;
  segs.push({ a: [-112, -352, -212], b: [-56, -353, -205], hw: 6, hh: 7, kind: 'line', bottom: true });   // низ спуска → ход; с 08.12 он выходит щелью в главную локацию (underworld.js, стык у x = −64)
  const rD = rng(seed * 613 + 19);
  for (const s of segs) if (s.desc && s.a[1] - s.b[1] > 1) {
    const drop = s.a[1] - s.b[1], n = Math.max(2, Math.round(drop / 1.6)), w = Array.from({ length: n }, () => 0.5 + rD() * 1.5), sw = w.reduce((a, b) => a + b, 0);
    s.terr = w.map((v, i) => [0.08 + 0.84 * ((i + 0.3 + rD() * 0.4) / n), -drop * v / sw]);
  }
  for (const s of segs) {
    const L = Math.hypot(s.b[0] - s.a[0], s.b[2] - s.a[2]);
    s.len = L; s.x0 = Math.min(s.a[0], s.b[0]) - s.hw - 8; s.x1 = Math.max(s.a[0], s.b[0]) + s.hw + 8; s.z0 = Math.min(s.a[2], s.b[2]) - s.hw - 8; s.z1 = Math.max(s.a[2], s.b[2]) + s.hw + 8;
    s.y0 = Math.min(s.a[1], s.b[1]) - 8; s.y1 = Math.max(s.a[1], s.b[1]) + s.hh * 2 + 6;
  }
  const segFloor = (s, x, z, g) => {
    let fy = s.a[1] + (s.b[1] - s.a[1]) * g.t;
    if (s.step) { const n = Math.max(1, Math.round(Math.abs(s.a[1] - s.b[1]) / s.step)); fy = s.a[1] + (s.b[1] - s.a[1]) * Math.min(1, Math.floor(g.t * n + 0.5) / n); }
    else if (s.drop) fy = g.t < 0.55 ? s.a[1] : s.b[1];   // уступ вниз посередине
    else if (s.terr) {   // спуск: уступы разной высоты (0,8–2,6 м) в случайных местах, кромка чуть скруглена
      let h = 0; for (const [t0, dh] of s.terr) h += dh * Math.min(1, Math.max(0, (g.t - t0) / 0.035 + 0.5));
      fy = s.a[1] + h;
    }
    if (s.kind === 'line') fy += 1.2 * fbm(x / 9, 0.3, z / 9, S + 5);
    return fy;
  };
  const segAir = (s, x, y, z) => {
    if (s.kind === 'shaft') {   // дыра в своде: стоячая труба, стенки неровные (за них держаться)
      const rr = Math.hypot(x - s.a[0], z - s.a[2]) - s.hw * (1 + 0.18 * n3(x / 2.5, y / 2.5, z / 2.5, S + 71));
      return Math.max(rr, s.a[1] - y, y - s.b[1] - 2);
    }
    if (s.kind === 'slope') {   // наклонный зал: стены неровные, свод куполом, пол-основа с волной 2 м (её всё равно закроют камни)
      const g = segInfo([x, y, z], s.a, s.b), fy = s.a[1] + (s.b[1] - s.a[1]) * g.t + 2 * fbm(x / 14, 0.7, z / 14, S + 61);
      const side = g.hd - s.hw * (1 + 0.12 * n3(x / 17, y / 17, z / 17, S + 62)), roof = y - fy - s.hh * (1 - 0.35 * (g.hd / s.hw) ** 2);
      return smax(Math.max(side, roof), fy - y, 2);
    }
    const g = segInfo([x, y, z], s.a, s.b), fy = segFloor(s, x, z, g), cy = fy + s.hh * 0.55;
    return smax((Math.hypot(g.hd / s.hw, (y - cy) / s.hh) - 1) * Math.min(s.hw, s.hh), fy - y, 0.8);
  };
  const roomAir = (m, x, y, z) => {   // зал: сплюснутый купол, пол бугристый
    const fy = m.c[1] + 1.4 * fbm(x / 7, 1.1, z / 7, S + 9);
    return smax((Math.hypot((x - m.c[0]) / m.r, (y - fy - m.h * 0.3) / m.h, (z - m.c[2]) / m.r) - 1) * Math.min(m.r, m.h), fy - y, 1);
  };
  const pit = P.pit;
  const pitAir = (x, y, z) => (Math.hypot((x - pit.c[0]) / pit.r[0], (y - pit.c[1]) / pit.r[1], (z - pit.c[2]) / pit.r[2]) - 1) * Math.min(pit.r[0], pit.r[2]);
  const wellAir = (x, y, z) => {   // колодец: цилиндр, стенки неровные, верх — купол
    const rr = Math.hypot(x - W.c[0], z - W.c[1]) - W.r * (1 + 0.12 * n3(Math.atan2(z - W.c[1], x - W.c[0]) * 2, y / 14, 0.5, S + 31));
    const top = y - (W.top + 12 - 0.02 * (x - W.c[0]) ** 2), bot = W.floor + 0.8 * fbm(x / 6, 2.2, z / 6, S + 33) - y;
    return smax(smax(rr, top, 4), bot, 1);
  };

  // ---- глыбы ----
  const B = [], extra = [];
  const add = (tier, sz, x, y, z, ex, rr = r) => { const b = makeBoulder(rr, tier, sz, x, y, z, { id: B.length, ...ex }); B.push(b); return b; };
  const rS = rng(seed * 131 + 7);   // ступени — своим счётчиком: их правка не сдвигает случайность остальных глыб
  const flatTop = (b, top) => { b.top = 0.85; b.tilt = 0; b.y = top - b.ry * b.top; return b; };
  const nodes = [...P.cracks.flatMap((c) => [c.from, c.to]), ...P.windows.flatMap((w) => [w.from, w.to]), ...Object.values(lineEnds), ANCHORS.A.end, ANCHORS.B.end, ...uppers.flatMap((u) => u.pts)];
  const nearNode = (x, y, z) => nodes.some((q) => Math.hypot(x - q[0], z - q[2]) < 9 && Math.abs(y - q[1]) < 5);
  // вдоль линий: гиганты у стен, на них поменьше, осыпь
  for (const s of segs) {
    if (s.kind !== 'line' || s.bottom || s.link || s.upper) continue;
    const ux = (s.b[0] - s.a[0]) / s.len, uz = (s.b[2] - s.a[2]) / s.len;
    for (let d = 4 + r() * 3; d < s.len - 3; d += R(r, [6, 10])) {
      const t = d / s.len, side = r() < 0.5 ? -1 : 1, cx = s.a[0] + ux * d, cz = s.a[2] + uz * d;
      const fy = s.drop ? (t < 0.55 ? s.a[1] : s.b[1]) : s.a[1] + (s.b[1] - s.a[1]) * t;
      if (nearNode(cx, fy, cz)) continue;
      const sz = R(r, [3.5, 7.5]), off = s.hw * R(r, [0.7, 1.05]) + sz * 0.15;
      const b = add(1, sz, cx - uz * side * off, 0, cz + ux * side * off);
      if (r() < 0.25) { b.cutK = 0.04; b.lump = 0.04; }
      b.y = fy + b.ry * (1 - 2 * R(r, [0.15, 0.35]));
      if (r() < 0.55) { const c = add(2, sz * R(r, [0.4, 0.7]), b.x + (r() - 0.5) * b.rx, 0, b.z + (r() - 0.5) * b.rz); c.y = b.y + b.ry * b.top + c.ry * 0.5; }
      if (r() < 0.7) { const a2 = r() * Math.PI * 2, rs = R(r, [0.8, 2]); const c = add(3, rs, b.x + Math.cos(a2) * (b.rx + rs * 0.3), 0, b.z + Math.sin(a2) * (b.rz + rs * 0.3)); c.y = fy + c.ry * 0.1; }
    }
    // уступ: под ним большая глыба (на неё спрыгнуть, дальше вниз)
    if (s.drop) {
      const cx = s.a[0] + ux * s.len * 0.62, cz = s.a[2] + uz * s.len * 0.62; flatTop(add(1, 3.2, cx + uz * s.hw * 0.4, 0, cz - ux * s.hw * 0.4, { cuts: [] }), (s.a[1] + s.b[1]) / 2);
      // у другой стены — ступени из глыб обратно наверх (≤ 1,4 м), чтобы снизу можно было вернуться к озеру
      // верхняя ступень — чуть выше верхнего пола (он бугристый), у самого края уступа
      const h = s.a[1] - s.b[1] + 1, n = Math.ceil(h / 1.3), ex = s.a[0] + ux * s.len * 0.55, ez = s.a[2] + uz * s.len * 0.55, o = -s.hw * 0.3;
      for (let i = 1; i <= n; i++) {
        const back = (n - i) * 1.9 + 0.6;
        flatTop(add(1, 2.3, ex + ux * back - uz * o, 0, ez + uz * back + ux * o, { cuts: [], lump: 0.05 }, rS), s.b[1] + h * i / n - 0.1);
      }
    }
  }
  // «путаница»: участок линии заделан камнем, сквозь него прорезаны узкие ходы. Узкая щель → расширение (грот) →
  // тупик прямо; слева низкий лаз → узкий ход → ступенчатая щель вверх → верхняя галерея → ступени вниз в линию.
  // Вторая развилка из грота: груда глыб к окну в дальней стене, из окна ход в ту же галерею.
  const rP = rng(seed * 563 + 11), puzzles = [];
  for (const s of segs) {
    if (s.kind !== 'line' || s.bottom || s.drop || s.upper || s.len < 37 || puzzles.filter((q) => q.s.line === s.line).length >= 2) continue;
    // размеры в метрах, без растяжки: ступени 1,2 м на 1,7 м по ходу (уже 1,2-метровой сетки игры они не бывают)
    const L = 34, p0 = (s.len - L) / 2, p1 = p0 + L;
    const ux = (s.b[0] - s.a[0]) / s.len, uz = (s.b[2] - s.a[2]) / s.len, side = rP() < 0.5 ? -1 : 1, hw = s.hw;
    const fyAt = (al) => s.a[1] + (s.b[1] - s.a[1]) * Math.max(0, Math.min(1, al / s.len));
    if ([p0 - 4, (p0 + p1) / 2, p1 + 4].some((al) => nearNode(s.a[0] + ux * al, fyAt(al), s.a[2] + uz * al))) continue;
    const W3 = (al, o, h) => [s.a[0] + ux * (p0 + al) - uz * o * side, fyAt(p0 + al) + h, s.a[2] + uz * (p0 + al) + ux * o * side];
    const cut = [], seg = (a, b, w, hh, step) => cut.push({ a, b, hw: w, hh, kind: 'slit', step, len: Math.hypot(b[0] - a[0], b[2] - a[2]) });
    const up = 4.8, wl = -(hw - 2);                                   // высота верхней галереи; ход вдоль левой стены
    seg(W3(-4, 0.5, 0), W3(8, 1.5, 0), 1.4, 2.4);                     // узкая щель на входе
    const grot = { c: W3(13.5, 0.5, 0), r: R(rP, [5.5, 6.5]), h: 6.5 };   // расширение
    seg(W3(13.5, 0.5, 0), W3(22.5, 1.5, 0.2), 2.3, 2.6);              // прямо — тупик
    seg(W3(11, -3, 0), W3(11, wl, 0.1), 1.4, 2.1);                    // низкий лаз влево
    seg(W3(11, wl, 0.1), W3(18, wl, 0.1), 1.4, 2.2);                  // узкий ход вдоль стены
    seg(W3(17.5, wl, 0.1), W3(24.5, wl + 0.5, up), 1.7, 3.4, 1.6);    // щель вверх: 3 ступени по 1,6 м (ниже — на сетке игры сольются в горку)
    seg(W3(24, wl + 0.5, up), W3(28, 0, up), 1.7, 2.8);               // верхняя галерея
    const exit = cut.length; seg(W3(25.5, 0, up), W3(35, 0, 0), 2.2, 3.4, 1.7);              // ступени вниз в линию
    // вторая развилка: на дальней стене грота окно на высоте галереи, к нему груда глыб ступенями по 1,2 м
    seg(W3(18, 4, up), W3(28, 0.5, up), 1.5, 2.6);
    const pile = [];
    // ступени — столбы с плоским верхом (у круглых глыб бока сливаются в горку): 3 по 1,6 м
    for (let i = 1; i <= 3; i++) { const [x, , z] = W3(11.8 + i * 2.2, 3.7, 0); pile.push({ x, z, r: 1.45, top: fyAt(p0 + 12 + i * 2.2) + i * 1.6, br: 2 }); }
    const wy = up;
    for (const c of cut) c.x0 = Math.min(c.a[0], c.b[0]) - c.hw - 3, c.x1 = Math.max(c.a[0], c.b[0]) + c.hw + 3, c.z0 = Math.min(c.a[2], c.b[2]) - c.hw - 3, c.z1 = Math.max(c.a[2], c.b[2]) + c.hw + 3;
    const cx = s.a[0] + ux * (p0 + p1) / 2, cz = s.a[2] + uz * (p0 + p1) / 2, rr = Math.hypot(L / 2 + 6, hw + 6);
    puzzles.push({ s, ux, uz, p0, p1, hw, cut, grot, pile, exit, info: { a: s.a, b: s.b, len: s.len, ux, uz, side, p0, p1, K: 1, hw, up, wy, wl }, box: [cx - rr, cx + rr, cz - rr, cz + rr], at: [cx, fyAt((p0 + p1) / 2), cz] });
  }
  const inPuzzle = (s, a0, a1) => puzzles.some((q) => q.s === s && a1 > q.p0 - 6 && a0 < q.p1 + 6);
  // завалы поперёк хода: глыбы от стены до стены, прямо не пробежать — надо залезть по ступеням
  // (1–1,8 м) и спуститься с другой стороны. Своим счётчиком случайностей, чтобы не сдвигать остальное.
  const rB = rng(seed * 977 + 3), barriers = [], mazes = [], chokes = [], scree = [], nPre = B.length;
  const nearRoom = (x, z) => rooms.some((m) => Math.hypot(x - m.c[0], z - m.c[2]) < m.r + 8);
  // завал-лабиринт: от стены до стены плотно лежат глыбы разной высоты (ряды через ~3 м), пола между ними нет.
  // По двум случайным «тропам» соседние глыбы отличаются не больше чем на 1,3 м — там можно перелезать;
  // в стороне — столбы повыше и ямы пониже (тупики, путаница). Высота растёт к середине завала и спадает к выходу.
  // завал из громадных глыб (как у PEAK): поперёк хода от стены до стены 2–4 сросшихся гиганта 4–7 м высотой,
  // понизу щелей нет. Поверх — глыба на глыбе. Путь для новичка — ступени из глыб поменьше (≤ 1,6 м) на спину
  // гиганта и такие же вниз с другой стороны; короче — руками по боку гиганта. Глыбы ставятся от прямого пола,
  // потом (после сборки поля) — от настоящего пола под каждой (b.snap).
  const barrier = (s, d, len) => {
    const ux = (s.b[0] - s.a[0]) / s.len, uz = (s.b[2] - s.a[2]) / s.len;
    const fyAt = (al) => s.a[1] + (s.b[1] - s.a[1]) * Math.max(0, Math.min(1, al / s.len));
    const a0 = d - 12, a1 = d + 12;
    if (inPuzzle(s, a0, a1)) return false;
    const own = (e) => Math.hypot(e[0] - s.a[0], e[2] - s.a[2]) < 1 || Math.hypot(e[0] - s.b[0], e[2] - s.b[2]) < 1;
    const ends = segs.filter((o) => o !== s).flatMap((o) => [o.a, o.b]).filter((e) => !own(e));
    for (let al = a0; al <= a1; al += 3) { const x = s.a[0] + ux * al, z = s.a[2] + uz * al, y = fyAt(al); if (ends.some((e) => Math.hypot(e[0] - x, e[2] - z) < s.hw + 6 && Math.abs(e[1] - y) < 8)) return false; }
    if ([a0, d, a1].some((al) => { const tt = al / s.len, xx = s.a[0] + ux * al, zz = s.a[2] + uz * al; return tt < 0.02 || tt > 0.98 || (al === d && nearNode(xx, fyAt(al), zz)) || nearRoom(xx, zz); })) return false;
    const P3 = (al, o) => [s.a[0] + ux * al - uz * o, s.a[2] + uz * al + ux * o];
    const put = (tier, al, o, rx, ry, rz, h, ex = {}) => {   // глыба, верх на h над полом
      const [x, z] = P3(al, o), b = add(tier, Math.max(rx, rz), x, 0, z, { lump: 0.12, k: tier === 1 ? 0.25 : 0.3, cutK: 0.2, ...ex }, rB);
      b.rx = rx; b.ry = ry; b.rz = rz; b.top = ex.top ?? R(rB, [0.72, 0.85]); b.tilt = R(rB, [-0.18, 0.18]);
      const base = fyAt(al); b.y = base + h - b.ry * b.top; b.snap = base; b.choke = chokes.length; return b;
    };
    // гиганты поперёк: от −(hw+3) до hw+3, шаг ~0,75 суммы полуосей (срастаются, щели нет)
    const W2 = s.hw + 3, giants = [];
    let o = -W2 + R(rB, [1, 2.5]);
    while (o < W2) {
      const rx = R(rB, [4.8, 6.8]), rz = R(rB, [4.8, 7]), ry = R(rB, [4.6, 6.2]), h = R(rB, [6, 8.5]);
      const al = d + R(rB, [-2.5, 2.5]);
      giants.push(put(1, al, o, rx, ry, rz, h, { top: R(rB, [0.6, 0.78]) }));
      const step = R(rB, [1.8, 2.05]) * Math.min(rx, rz);
      // между гигантами — клин пониже (верх 2,6–3,4 м): понизу щели нет, а сверху между ними глубокая расселина
      if (o + step < W2 + 2) put(2, (al + d) / 2 + R(rB, [-1, 1]), o + step / 2, R(rB, [2.4, 3.2]), R(rB, [2.2, 2.8]), R(rB, [2.4, 3.2]), R(rB, [2.6, 3.4]));
      o += step;
    }
    // глыба на глыбе: 1–2 поверх, чуть со сдвигом
    for (let k = 0; k < 1 + (rB() < 0.5); k++) {
      const g = giants[Math.floor(rB() * giants.length)], [gx, gz] = [g.x, g.z];
      const al = (gx - s.a[0]) * ux + (gz - s.a[2]) * uz + R(rB, [-1.5, 1.5]), oo = -(gx - s.a[0]) * uz + (gz - s.a[2]) * ux + R(rB, [-1.5, 1.5]);
      const top = g.y + g.ry * g.top - g.snap;
      put(2, al, oo, R(rB, [2, 3]), R(rB, [1.8, 2.6]), R(rB, [2, 3]), top + R(rB, [1.4, 2.2]));
    }
    // ступени новичка: с обеих сторон, у случайного гиганта; верх каждой на 1,4–1,6 выше прошлой
    for (const dir of [-1, 1]) {
      const g = giants[Math.floor(rB() * giants.length)];
      const gl = (g.x - s.a[0]) * ux + (g.z - s.a[2]) * uz, go = -(g.x - s.a[0]) * uz + (g.z - s.a[2]) * ux;
      const top = g.y + g.ry * g.top - g.snap, n = Math.max(2, Math.ceil(top / 1.5) - 1);
      const side = rB() < 0.5 ? -1 : 1;
      for (let i = 0; i < n; i++) {
        const t = (i + 1) / (n + 1), dist = g.rx * 0.6 + (n - i) * 1.9;
        put(2, gl + dir * dist, go + side * (n - i) * 0.5, R(rB, [1.6, 2.1]), R(rB, [1.6, 2.2]), R(rB, [1.6, 2.1]), top * t, { top: 0.85 });
      }
    }
    // глыбы хода, что лежали тут раньше, убираем: они рвут завал
    for (let n = 0; n < nPre; n++) { const g = B[n], px = g.x - s.a[0], pz = g.z - s.a[2], gl = px * ux + pz * uz; if (gl > a0 - g.rx && gl < a1 + g.rx && Math.abs(-px * uz + pz * ux) < s.hw + 12) g.y = -1e5; }
    barriers.push([s.a[0] + ux * d, fyAt(d) + 5, s.a[2] + uz * d, 24]);
    chokes.push({ s, d, ux, uz });
    return 14;
  };
  // «дорога из глыб» (как поля валунов у PEAK): пол хода на участке провален на 5–7 м, провал заполнен громадными
  // круглыми глыбами. Верхушки — на уровне пола ±0,9 м, между ними щели 1,2–2 м вниз. Идёшь по верхушкам,
  // перешагиваешь и перепрыгиваешь; упал в щель — вылезаешь по стене.
  const road = (s, d) => {
    const ux = (s.b[0] - s.a[0]) / s.len, uz = (s.b[2] - s.a[2]) / s.len;
    const fyAt = (al) => s.a[1] + (s.b[1] - s.a[1]) * Math.max(0, Math.min(1, al / s.len));
    const Lr = Math.min(R(rB, [14, 22]), 2 * (Math.min(d, s.len - d) - 8)), a0 = d - Lr / 2, a1 = d + Lr / 2;
    if (Lr < 11 || inPuzzle(s, a0 - 4, a1 + 4)) return false;
    const own = (e) => Math.hypot(e[0] - s.a[0], e[2] - s.a[2]) < 1 || Math.hypot(e[0] - s.b[0], e[2] - s.b[2]) < 1;
    const ends = segs.filter((o) => o !== s).flatMap((o) => [o.a, o.b]).filter((e) => !own(e));
    for (let al = a0 - 1; al <= a1 + 1; al += 2) { const x = s.a[0] + ux * al, z = s.a[2] + uz * al, y = fyAt(al); if (ends.some((e) => Math.hypot(e[0] - x, e[2] - z) < s.hw + 1 && Math.abs(e[1] - y) < 8)) return false; }
    if ([a0 - 1, d, a1 + 1].some((al) => { const tt = al / s.len, xx = s.a[0] + ux * al, zz = s.a[2] + uz * al; return tt < 0.02 || tt > 0.98 || (al === d && nearNode(xx, fyAt(al), zz)) || nearRoom(xx, zz); })) return false;
    // (30.11) вместо провала с рядами круглых глыб — россыпь гранёных камней по полу (кидается позже, после поля)
    const W2 = s.hw + 2;
    for (let n = 0; n < nPre; n++) { const g = B[n], px = g.x - s.a[0], pz = g.z - s.a[2], gl = px * ux + pz * uz; if (gl > a0 - g.rx && gl < a1 + g.rx && Math.abs(-px * uz + pz * ux) < s.hw + 12) g.y = -1e5; }
    scree.push({ s, a0, a1, ux, uz });
    const cx = s.a[0] + ux * d, cz = s.a[2] + uz * d, rr = Math.hypot(Lr / 2 + 4, W2 + 4);
    void rr; barriers.push([cx, fyAt(d) + 5, cz, Lr]);
    return Lr / 2 + 6;
  };
  for (const s of segs) {
    // входные тоннели A/B оставляем простыми (для новичков), дороги — в линиях
    if (s.kind !== 'line' || s.bottom || s.link || s.upper) continue;
    if (s.desc) { scree.push({ s, a0: 3, a1: s.len - 3, ux: (s.b[0] - s.a[0]) / s.len, uz: (s.b[2] - s.a[2]) / s.len, desc: true }); continue; }
    if (s.len < 24) continue;
    for (const f of [0.5, 0.4, 0.6, 0.3, 0.7]) {
      if (s.drop && f > 0.3 && f < 0.9) continue;
      if (road(s, s.len * f)) break;
    }
  }
  // ---- 05.12 препятствия поперёк хода через 8–12 м: уступ (подтянуться), провал (перепрыгнуть), груда камней,
  // стенка 3,6–5,2 м (лезть руками). Не у залов, узлов, «путаниц», россыпей и завалов. Высота — от настоящего пола (ниже).
  const crossers = [], CL = new Set([...CLB.lines, ...uppers.map((u) => u.name)]), DECK = ['step', 'gap', 'pile', 'wall', 'step', 'gap', 'step', 'pile', 'wall', 'gap'];
  let deckI = 0;
  for (const s of segs) {
    if ((s.kind !== 'line' && s.kind !== 'slit') || s.bottom || s.link || s.desc || !CL.has(s.line)) continue;
    const ux = (s.b[0] - s.a[0]) / s.len, uz = (s.b[2] - s.a[2]) / s.len;
    const fyAt = (al) => s.a[1] + (s.b[1] - s.a[1]) * Math.max(0, Math.min(1, al / s.len));
    const own = (e) => Math.hypot(e[0] - s.a[0], e[2] - s.a[2]) < 1 || Math.hypot(e[0] - s.b[0], e[2] - s.b[2]) < 1;
    const ends = segs.filter((o) => o !== s && o.kind !== 'slope').flatMap((o) => [o.a, o.b]).filter((e) => !own(e));
    const inSlope = (x, y, z) => segs.some((o) => o.kind === 'slope' && segInfo([x, y, z], o.a, o.b).hd < o.hw + 6 && Math.abs(y - (o.a[1] + o.b[1]) / 2) < 50);
    for (let d = R(rU, [6, 9]); d < s.len - 6;) {
      const x = s.a[0] + ux * d, z = s.a[2] + uz * d, y = fyAt(d);
      const bad = inPuzzle(s, d - 5, d + 5) || inSlope(x, y, z) || nearRoom(x, z) || (!s.upper && nearNode(x, y, z)) || ends.some((e) => Math.hypot(e[0] - x, e[2] - z) < s.hw + 5 && Math.abs(e[1] - y) < 10)
        || chokes.some((c) => c.s === s && Math.abs(c.d - d) < 16) || segs.some((o) => o !== s && o.drop && segInfo([x, y, z], o.a, o.b).hd < o.hw + 8 && segInfo([x, y, z], o.a, o.b).t > 0.3) || (s.drop && d / s.len > 0.4 && d / s.len < 0.8);
      if (bad) { d += 2; continue; }
      // на россыпи — только уступ или стенка (в провал насыплются камни, груда сольётся с россыпью)
      const onScree = scree.some((q) => q.s === s && d > q.a0 - 5 && d < q.a1 + 5);
      let type = s.kind === 'slit' ? 'step' : DECK[deckI++ % DECK.length]; if ((s.upper || onScree) && type === 'pile') type = 'step'; if (s.upper && type === 'wall') type = 'step';   // в низком верхнем ходе стенка упрётся в свод if (onScree && type === 'gap') type = 'step';
      const c = { s, d, ux, uz, type, hw: s.hw, x, z, y };
      if (type === 'step') { c.h = R(rU, [1.25, 1.6]); c.th = R(rU, [2.5, 5]); }
      else if (type === 'wall') { c.h = R(rU, [3.6, 5.2]); c.th = R(rU, [3, 5]); }
      else if (type === 'gap') { c.w = R(rU, [2.4, 3.4]); c.D = R(rU, [4, 6]); }
      else c.th = 5;
      const rr = s.hw + 9; c.box = [x - rr, x + rr, z - rr, z + rr];
      crossers.push(c); d += R(rU, [7, 10]) + (c.th || c.w) / 2;
    }
  }
  // залы: груда глыб посередине — уступами по 1,3 м по кругу (залезть наверх и оглядеться), по краям гиганты
  // в стенах, но не там, где в зал входит ход
  for (const m of rooms) {
    const n = Math.round(R(r, [4, 6])), a0 = r() * Math.PI * 2;
    for (let i = 0; i < n; i++) {
      const t = i / n, sz = R(r, [2.6, 4]) * (1.1 - t * 0.4), a = a0 + i * 2.1, rr = (1 - t) * m.r * 0.3;
      const b = add(1, sz, m.c[0] + Math.cos(a) * rr, 0, m.c[2] + Math.sin(a) * rr, { lump: 0.08 }); flatTop(b, m.c[1] + 1.3 * (i + 1)); b.tilt = R(r, [-0.06, 0.06]);
    }
    const doors = segs.filter((s) => Math.hypot(s.a[0] - m.c[0], s.a[2] - m.c[2]) < 1 || Math.hypot(s.b[0] - m.c[0], s.b[2] - m.c[2]) < 1)
      .map((s) => { const o = Math.hypot(s.a[0] - m.c[0], s.a[2] - m.c[2]) < 1 ? s.b : s.a; return Math.atan2(o[2] - m.c[2], o[0] - m.c[0]); })
      .concat(uppers.filter((u) => u.room === m).flatMap((u) => [Math.atan2(u.dz, u.dx), Math.atan2(u.dz, u.dx) + (u.side || 1) * 0.6]));
    for (let i = 0; i < 6; i++) {
      const a = r() * Math.PI * 2, sz = R(r, [5, 9]);
      if (doors.some((d) => Math.abs(Math.atan2(Math.sin(a - d), Math.cos(a - d))) < 0.6)) continue;
      const b = add(1, sz, m.c[0] + Math.cos(a) * (m.r + sz * 0.3), 0, m.c[2] + Math.sin(a) * (m.r + sz * 0.3)); b.y = m.c[1] + b.ry * 0.4;
    }
  }
  // верхние выходы: гладкий скат под уступом (верх — на 1,7 м ниже порога, ставится по настоящему полу ниже),
  // к дыре в своде — завал-ступени вдоль стены (по 1,45 м), последняя — под самой дырой
  for (const u of uppers) {
    const m = u.room, fl = m.c[1], a0 = Math.atan2(u.dz, u.dx);
    if (u.kind === 'ledge') {
      if (u.dome) {
        const R1 = m.r * 0.95 - 2.2, b = add(1, 7, m.c[0] + u.dx * R1, 0, m.c[2] + u.dz * R1, { cuts: [], lump: 0, slick: true, col: true, k: 1 }, rU);
        b.rx = 7.5; b.rz = 6.5; b.ry = 8.5; b.top = 0.97; b.tilt = 0; b.yaw = a0; b.y = fl + u.up - 1.7 - b.ry * b.top; domes.push({ b, u });
      }
      const st = u.start;
      beams.push({ a: [st[0] - u.dx * 3, fl + 21, st[2] - u.dz * 3], b: [st[0] - u.dx * 4, fl, st[2] - u.dz * 4], r0: 1.1, r1: 2.3 });
      hints.push({ p: [st[0] - u.dx * 2, fl + u.up + 0.5, st[2] - u.dz * 2], r: 6 });   // подсказка «сюда лезть» — у кромки уступа
    } else {
      const Rs = m.r * 0.72, n = Math.ceil((u.up + 0.4) / 1.45), side = u.side || 1;
      for (let i = 1; i <= n; i++) {
        const a = a0 + side * (n - i + 0.45) * 1.85 / Rs, top = fl + (u.up + 0.4) * i / n;
        flatTop(add(1, 2.3 + (n - i) * 0.12, m.c[0] + Math.cos(a) * Rs, 0, m.c[2] + Math.sin(a) * Rs, { cuts: [], lump: 0.06 }, rU), top);
      }
      for (let i = 0; i < 4; i++) {   // россыпь у подножия: завал, а не лестница
        const a = a0 + side * (n + R(rU, [-1, 2])) * 1.85 / Rs, rr = Rs + R(rU, [-3, 1]), b = add(2, R(rU, [1.8, 2.8]), m.c[0] + Math.cos(a) * rr, 0, m.c[2] + Math.sin(a) * rr, {}, rU);
        b.y = fl + b.ry * 0.2;
      }
      beams.push({ a: [u.hole[0], fl + u.gal + 4, u.hole[2]], b: [u.hole[0], fl, u.hole[2]], r0: u.r * 0.75, r1: u.r * 1.25 });
      hints.push({ p: [u.hole[0], fl + u.up + 2.5, u.hole[2]], r: 6 });
    }
  }
  // гладкие купола на большом спуске: стоят среди камней-холмов, внизу — площадка (ниже по склону)
  for (const [qi, t, o, top] of CLB.slopeDomes || []) {
    const q = P.slopes[qi]; if (!q) continue;
    const ux = q.b[0] - q.a[0], uz = q.b[2] - q.a[2], L = Math.hypot(ux, uz), vx = -uz / L, vz = ux / L, hw = q.w / 2;
    const x = q.a[0] + ux * t + vx * o * hw, z = q.a[2] + uz * t + vz * o * hw, base = q.a[1] + (q.b[1] - q.a[1]) * t;
    const b = add(1, 9, x, 0, z, { cuts: [], lump: 0, slick: true, col: true, k: 1.2 }, rU);
    b.rx = R(rU, [8, 10]); b.rz = R(rU, [7, 9]); b.ry = R(rU, [8, 10]); b.top = 0.96; b.tilt = 0; b.yaw = rU() * Math.PI; b.y = base + top - b.ry * b.top;
    domes.push({ b, slope: true });
  }
  // окно: ступени-глыбы до порога
  for (const w of P.windows) {
    const dx = w.to[0] - w.from[0], dz = w.to[2] - w.from[2], dl = Math.hypot(dx, dz) || 1, base = [w.from[0] - dx / dl * 7, w.from[1] - 6, w.from[2] - dz / dl * 7];
    const wx = w.from[0] + dx / dl * 1.5, wz = w.from[2] + dz / dl * 1.5, n = Math.ceil((w.from[1] - base[1]) / 1.6);
    for (let i = 1; i <= n; i++) { const t = i / n; flatTop(add(1, 2.2 + (n - i) * 0.4, base[0] + (wx - base[0]) * t, 0, base[2] + (wz - base[2]) * t, { cuts: [] }), base[1] + (w.from[1] - base[1]) * t - 0.1); }
  }
  // яма: полки-глыбы по стенам — кольцо с востока (верхняя линия) и с запада (средняя) вниз к нижней (юг)
  const ledges = [];
  const ringPath = (a0, a1, y0, y1, n, narrowEvery) => {
    for (let i = 1; i < n; i++) {
      const t = i / n, a = a0 + (a1 - a0) * t, top = y0 + (y1 - y0) * t;
      const ex = pit.c[0] + Math.cos(a) * pit.r[0], ez = pit.c[2] + Math.sin(a) * pit.r[2];
      // полуширина в стене зависит от того, на какой высоте эллипсоид ямы
      const k = Math.sqrt(Math.max(0.05, 1 - ((top - pit.c[1]) / pit.r[1]) ** 2)), wx = pit.c[0] + Math.cos(a) * pit.r[0] * k, wz = pit.c[2] + Math.sin(a) * pit.r[2] * k;
      const narrow = narrowEvery && i % narrowEvery === 0, out = narrow ? 1.8 : R(r, [3, 4.2]);
      const b = add(1, 4, wx - Math.cos(a) * (out - 2.5), 0, wz - Math.sin(a) * (out - 2.5), { cuts: [], lump: 0.06 });
      b.rx = 5.5; b.rz = narrow ? 2.6 : 3.6; b.ry = 2.2; b.yaw = -a + Math.PI / 2; flatTop(b, top);
      ledges.push([b.x, top, b.z, narrow]);
      void ex; void ez;
    }
  };
  const aE = Math.atan2(-192 - pit.c[2], -22 - pit.c[0]), aW = Math.atan2(-160 - pit.c[2], -88 - pit.c[0]), aS = Math.atan2(-212 - pit.c[2], -56 - pit.c[0]);
  ringPath(aE, aS, -207, -234, 14, 4);              // восток → юг: с верхней линии к нижней, 2 м вниз за шаг
  ringPath(aW, aS + Math.PI * 2, -210, -234, 13, 5);   // запад → юг (по другой стороне ямы)
  // столбы из облака: шляпки на высоте полок рядом (допрыгнуть 2–3 м)
  const pillars = [];
  for (let i = 0; i < 4; i++) {
    const L = ledges[Math.floor((i + 0.5) * ledges.length / 4)], a = Math.atan2(L[2] - pit.c[2], L[0] - pit.c[0]);
    const st = R(r, [2.4, 3.4]), cap = st * 2.1, d = Math.hypot((L[0] - pit.c[0]) / pit.r[0], (L[2] - pit.c[2]) / pit.r[2]);
    const px = pit.c[0] + Math.cos(a) * pit.r[0] * (d - (cap + 6.5) / pit.r[0]), pz = pit.c[2] + Math.sin(a) * pit.r[2] * (d - (cap + 6.5) / pit.r[2]);
    const top = L[1] - R(r, [0.5, 2]), base = pit.cloud - 30, s2 = Math.floor(r() * 99);
    extra.push({ box: [px - 14, px + 14, pz - 14, pz + 14], f: (x, y, z) => stemD(x, y, z, px, pz, base, top - 1, (t) => st * (1 - 0.3 * Math.sin(Math.PI * Math.min(1, (t - 0.6) * 2.5 + 0.5))), s2) });
    const c = add(1, cap, px, 0, pz, { lump: 0.08, cuts: [] }); c.rx = cap; c.rz = cap * 0.9; c.ry = st * 0.8; flatTop(c, top);
    pillars.push([px, top, pz]);
  }
  // колодец: винтовая лестница из глыб вдоль стены (ступень 1,1–1,7 м — вниз прыгаешь, наверх залезаешь; щели ≤ 2 м) + стопки в середине
  const well = [];
  {   // (30.11) каскад глыб в колодце убран вместе с колодцем
    // внизу: завал в конце хода (будущий вход дальше)
    const e = [-80, -354, -205];
    const b = add(1, 6, e[0], 0, e[2], { cuts: [], lump: 0.06 }); b.rx = 6; b.rz = 7; b.ry = 5; b.y = e[1] - 60;   // 08.12: завал разобран (глыба ушла в породу ниже поля) — ход ведёт в главную локацию
  }

  // ---- ускорение: корзины 16 м по xz для ходов, залов и глыб ----
  const CB = 16, put = (map, x0, x1, z0, z1, v) => { for (let i = Math.floor(x0 / CB); i <= Math.floor(x1 / CB); i++) for (let j = Math.floor(z0 / CB); j <= Math.floor(z1 / CB); j++) { const k = i * 4096 + j; if (!map.has(k)) map.set(k, []); map.get(k).push(v); } };
  const bs = new Map(), bb = new Map();
  for (const s of segs) put(bs, s.x0, s.x1, s.z0, s.z1, s);
  for (const m of rooms) { m.x0 = m.c[0] - m.r - 6; m.x1 = m.c[0] + m.r + 6; m.z0 = m.c[2] - m.r - 6; m.z1 = m.c[2] + m.r + 6; put(bs, m.x0, m.x1, m.z0, m.z1, m); }
  for (const b of B) { b.br = Math.max(b.rx, b.ry, b.rz) * (1 + b.lump) + 3; put(bb, b.x - b.br, b.x + b.br, b.z - b.br, b.z + b.br, b); }
  const field = (x0, y, z0, out) => {
    const x = x0 + 1.4 * n3(x0 / 12, y / 12, z0 / 12, S + 21), z = z0 + 1.4 * n3(x0 / 12, y / 12, z0 / 12, S + 22);
    let air = pitAir(x, y, z), quiet = 0;   // колодца больше нет (30.11): вниз ведут ходы D1/D2
    const key = Math.floor(x / CB) * 4096 + Math.floor(z / CB), list = bs.get(key);
    if (list) for (const s of list) {
      if (x < s.x0 || x > s.x1 || z < s.z0 || z > s.z1) continue;
      if (s.c) { air = smin(air, roomAir(s, x, y, z), 4); continue; }
      if (y < s.y0 - 6 || y > s.y1 + 6) continue;
      air = smin(air, segAir(s, x, y, z), s.kind === 'line' ? 3 : 1.2);
      if (s.kind === 'window' || s.kind === 'slit' || s.kind === 'crack') quiet = Math.max(quiet, Math.min(1, Math.max(0, 1 - (segInfo([x, y, z], s.a, s.b).hd - s.hw) / 3)));
    }
    air += 2.6 * fbm(x / 9, y / 9, z / 9, S + 3) * (1 - 0.8 * quiet);
    let d = -air, who = -1, best = d;
    for (const e of extra) if (x > e.box[0] && x < e.box[1] && z > e.box[2] && z < e.box[3]) d = smin(d, e.f(x, y, z), 2);
    if (mzOn) for (const m of mazes) {
      if (x < m.box[0] || x > m.box[1] || z < m.box[2] || z > m.box[3]) continue;
      const s = m.s, px = x - s.a[0], pz = z - s.a[2], al = px * m.ux + pz * m.uz, o = -px * m.uz + pz * m.ux;
      let d1 = 1e9, d2 = 1e9, h1 = 0, h2 = 0;
      for (const c of m.cells) {
        const q = (al - c.al) ** 2 + (o - c.o) ** 2;
        if (q < d1) { d2 = d1; h2 = h1; d1 = q; h1 = c.H; } else if (q < d2) { d2 = q; h2 = c.H; }
      }
      // расстояние до границы ячеек ≈ (d2 − d1) / (2·|c1c2|); |c1c2| ≈ шаг 3,1
      // граница ячеек резкая: узел сетки берёт высоту одной ячейки, а не среднюю, — иначе уступ на сетке
      // расплывается в пологий пандус на две клетки
      const hf = h1;
      if (hf < -1e6) continue;
      d = smin(d, y - hf, 0.3);
    }
    for (const c of chokes) {   // провал под «дорогой из глыб»
      if (!c.trench || x < c.box[0] || x > c.box[1] || z < c.box[2] || z > c.box[3]) continue;
      const s = c.s, t = c.trench, px = x - s.a[0], pz = z - s.a[2], al = px * c.ux + pz * c.uz, o = -px * c.uz + pz * c.ux;
      const fy = s.a[1] + (s.b[1] - s.a[1]) * Math.max(0, Math.min(1, al / s.len)) + (c.dy || 0);
      const w = 1.2 * n3(al / 4, o / 4, y / 4, S + 51);
      const box = Math.max(t.a0 - al + w, al - t.a1 + w, Math.abs(o) - t.W2 + w, fy - t.D - y, y - fy - 0.5);
      d = Math.max(d, -box);
    }
    const bl = noB ? null : bb.get(Math.floor(x0 / CB) * 4096 + Math.floor(z0 / CB));
    if (bl) for (const b of bl) {
      if (Math.abs(y - b.y) > b.br || (b.snap !== undefined && !mzOn)) continue;
      const db = boulderD(b, x, y, z);
      if (db < best) { best = db; who = b.id; }
      d = smin(d, db, b.k ?? (b.tier === 3 ? 0.7 : b.tier === 2 ? 1.3 : 2.2));   // у завалов k меньше: без пологих наплывов, по которым можно взбежать
    }
    // «путаница»: пробка поперёк линии (концы неровные), потом прорезанные ходы и грот
    if (pzOn) for (const q of puzzles) {
      if (x < q.box[0] || x > q.box[1] || z < q.box[2] || z > q.box[3]) continue;
      const s = q.s, px = x - s.a[0], pz = z - s.a[2], al = px * q.ux + pz * q.uz;
      const wob = 1.5 * n3(y / 5, (-px * q.uz + pz * q.ux) / 5, 0.5, S + 41);
      d = smin(d, Math.max(q.p0 - al + wob, al - q.p1 + wob), 0.8);
      let air = roomAir(q.grot, x, y, z);
      for (const c of q.cut) if (x > c.x0 && x < c.x1 && z > c.z0 && z < c.z1) air = smin(air, segAir(c, x, y, z), 0.8);
      d = smax(d, -air, 0.5);
      for (const g of q.pile) if (Math.abs(x0 - g.x) < g.br + 1 && Math.abs(z0 - g.z) < g.br + 1) d = smin(d, Math.max(Math.hypot(x - g.x, z - g.z) - g.r, y - g.top, g.top - 7 - y), 0.15);   // груда к окну — после прорезки
    }
    // 05.12 препятствия поперёк хода: уступ/стенка — плита от стены до стены с плоским верхом; провал — вырез вниз
    if (crOn) for (const c of crossers) {
      if (c.type === 'pile' || x < c.box[0] || x > c.box[1] || z < c.box[2] || z > c.box[3]) continue;
      const s = c.s, px = x - s.a[0], pz = z - s.a[2], al = px * c.ux + pz * c.uz - c.d, o = -px * c.uz + pz * c.ux;
      if (c.type === 'gap') {
        if (y > c.ref + 6 || y < c.ref - c.D - 2) continue;
        const w = 0.5 * n3(o / 3, y / 3, c.d, S + 81);
        d = Math.max(d, -Math.max(Math.abs(al) - c.w / 2 + w, Math.abs(o) - c.hw - 1, c.ref - c.D - y, y - c.ref - 5));
      } else {
        if (y > c.top + 2 || y < c.top - 16) continue;
        const w = 0.6 * n3(o / 3, y / 3, c.d, S + 83), tw = 0.25 * n3(al / 2.5, o / 2.5, c.d, S + 85);
        d = smin(d, Math.max(Math.abs(al) - c.th / 2 + w, Math.abs(o) - c.hw - 6, y - c.top + tw), 0.5);
      }
    }
    // у устьев туннелей: точный ход игры (стык с аркой и трубой tunnels.js), дальше плавно в ход пещеры
    if (opts.tube) { const o = opts.tube(x0, y, z0); if (o) d = o.k >= 1 ? o.d : d + (o.d - d) * o.k; }
    if (out) out.who = who;
    return d;
  };
  // концы «путаниц» — на настоящий пол линии (у него шум ±2 м): ищем его в поле без путаниц
  // то же для завалов: ступени считаются от настоящего пола у обоих концов (среднее по ширине хода)
  let pzOn = false, mzOn = false, noB = false, crOn = false;
  const realFloor = (p) => { let y = p[1] + 6; while (field(p[0], y, p[2]) > 0 && y > p[1] - 6) y -= 0.05; return y; };
  for (const q of puzzles) { q.cut[0].a[1] = realFloor(q.cut[0].a); const e = q.cut[q.exit]; e.b[1] = realFloor(e.b) - 0.2; }
  // глыбы завалов — на настоящий пол под каждой (у пола шум ±2 м)
  for (const [ci, c] of chokes.entries()) {   // весь завал сдвигаем одинаково: ступени держат высоты друг относительно друга
    const s = c.s, fl = s.a[1] + (s.b[1] - s.a[1]) * c.d / s.len; let sum = 0;
    for (const al of c.trench ? [c.trench.a0 - 2, c.trench.a1 + 2] : [c.d - 9, c.d + 9]) for (const o of [-3, 0, 3]) sum += realFloor([s.a[0] + c.ux * al - c.uz * o, fl, s.a[2] + c.uz * al + c.ux * o]);
    c.dy = sum / 6 - fl;
  }
  for (const g of B) if (g.snap !== undefined && g.y > -1e4) g.y += chokes[g.choke].dy;
  pzOn = mzOn = true;
  // препятствия и скаты — от настоящего пола: уступ на h выше самого высокого пола рядом (подтянуться можно хоть где-то)
  const floorNear = (p) => {   // пол у точки: из камня сначала вверх до воздуха (в узком ходе от +6 м попадали в свод)
    let y = p[1] + 1.5; for (let k = 0; k < 40 && field(p[0], y, p[2]) < 0; k++) y += 0.2;
    while (field(p[0], y, p[2]) > 0 && y > p[1] - 8) y -= 0.05; return y;
  };
  for (const c of crossers) {
    const s = c.s, P3 = (al, o) => [s.a[0] + c.ux * (c.d + al) - c.uz * o, c.y, s.a[2] + c.uz * (c.d + al) + c.ux * o];
    const e = (c.th || c.w) / 2 + 1.5, fs = [];
    for (const al of [-e, e]) for (const o of [-c.hw * 0.5, 0, c.hw * 0.5]) fs.push(floorNear(P3(al, o)));
    fs.sort((p, q) => p - q); const med = (fs[2] + fs[3]) / 2, ok = fs.filter((f) => Math.abs(f - med) < 1.5);   // глыба у стены — не пол
    c.ref = c.type === 'gap' ? ok.reduce((p, q) => p + q, 0) / ok.length : Math.max(...ok); if (c.h) c.top = c.ref + c.h;
  }
  crOn = true;
  for (const { b, u } of domes) if (u) {   // порог уступа: настоящий пол в 2 м вглубь хода
    const st = u.start, p = [st[0] + u.dx * 2, st[1], st[2] + u.dz * 2], lip = floorNear(p);
    b.y = lip - 1.7 - b.ry * b.top; u.lip = lip;
  }
  // ---- висящие глыбы (01.12): глыба, у которой после всех правок (яма, наклонные залы, завалы срезали пол
  // или убрали глыбу-основание) нет опоры, висела в воздухе. Проверяем по узлам сетки игры (1,2 м, как
  // рисуется): от глыбы по камню, не отрываясь, должны дойти до породы (поле без глыб). Нет — убираем.
  const BND = { x: [-262, 150], y: [-380, -150], z: [-332, 40] }, GC = 1.2;
  const snapG = (v, o) => o + Math.round((v - o) / GC) * GC;
  const rockNB = (x, y, z) => { noB = true; const v = field(x, y, z); noB = false; return v < 0; };
  const floating = [];
  const anchored = (b) => {
    const R2 = (b.br + 14) ** 2, seen = new Set(), q = [];
    const x0 = snapG(b.x, BND.x[0]), y0 = snapG(b.y, BND.y[0]), z0 = snapG(b.z, BND.z[0]);
    const key = (i, j, k) => (i + 512) * 1048576 + (j + 512) * 1024 + (k + 512);
    // начало — узлы внутри глыбы около центра; быстрый путь — столбик вниз по камню до породы
    for (let j = 0; j < 12; j++) {
      const y = y0 - j * GC; if (field(x0, y, z0) >= 0) break;
      if (rockNB(x0, y, z0)) return true;
    }
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) for (let k = -2; k <= 2; k++) {
      const x = x0 + i * GC, y = y0 + j * GC, z = z0 + k * GC;
      if (boulderD(b, x, y, z) < 0 && field(x, y, z) < 0) { seen.add(key(i, j, k)); q.push([i, j, k]); }
    }
    for (let h = 0; h < q.length && h < 40000; h++) {
      const [i, j, k] = q[h];
      if (rockNB(x0 + i * GC, y0 + j * GC, z0 + k * GC)) return true;
      for (const [a, c, e] of [[1, 0, 0], [-1, 0, 0], [0, -1, 0], [0, 1, 0], [0, 0, 1], [0, 0, -1]]) {
        const ii = i + a, jj = j + c, kk = k + e, kk2 = key(ii, jj, kk);
        if (seen.has(kk2)) continue; seen.add(kk2);
        const x = x0 + ii * GC, y = y0 + jj * GC, z = z0 + kk * GC;
        if ((x - b.x) ** 2 + (y - b.y) ** 2 + (z - b.z) ** 2 > R2 || field(x, y, z) >= 0) continue;
        q.push([ii, jj, kk]);
      }
    }
    return !q.length;   // глыба целиком в породе (её не видно) — не трогаем
  };
  for (let pass = 0, again = true; again && pass < 4; pass++) {
    again = false;
    for (const b of B) if (b.y > -1e4 && !anchored(b)) { floating.push({ id: b.id, at: [b.x, b.y, b.z].map(Math.round) }); b.y = -1e5; again = true; }
  }
  // ---- броски по-PEAKовски (30.11): полки и навесы на стенах залов и ямы. Колоды с точным числом видов,
  // проверки до/после, осыпь у подножия. Ходы и устья не заваливаем (keepOut по осям ходов).
  const TW = makeWorld(field, { march: 0.6 }), thrown = TW.rocks, rT = rng(seed * 977 + 41), idRef = { id: 100000 }, tlog = [];
  if (opts.throw !== false) {
    const caps = segs.filter((s) => s.kind !== 'crack').map((s) => [[s.a[0], s.a[1] + 1.5, s.a[2]], [s.b[0], s.b[1] + 1.5, s.b[2]], s.hw * 0.75 + 1]);
    for (const n of nodes) caps.push([[n[0], n[1] + 1.5, n[2]], [n[0], n[1] + 1.5, n[2]], 6]);
    const wallPre = (lo, hi) => [PRE.slope(55, 125), PRE.height(lo, hi), PRE.keepOut(caps), PRE.spacing(1.3)];
    const airAt = (x, y, z, up) => { for (let k = 0; k < 40; k++, y += up) if (field(x, y, z) > 1.5) return [x, y, z]; return [x, y, z]; };   // центр сферы — в воздухе, не в глыбе
    for (const m of rooms) runSpawner(TW, rT, { name: 'зал ' + m.line, shape: 'sphere', s: { c: airAt(m.c[0], m.c[1] + m.h * 0.45, m.c[2], 0.5) },
      cards: [{ kind: 'slab', count: 14, r: [2, 3.4], tilt: 0.15 }, { kind: 'boulder', count: 6, r: [2.5, 4.2] }, { kind: 'overhang', count: 3, r: [3, 4.5] }, { kind: 'wedge', count: 6, r: [1.5, 2.5] }],
      pre: wallPre(m.c[1] + 1.5, m.c[1] + m.h * 1.1), pen: [0.15, 0.35], children: { minR: 3, rubble: 2 }, childPre: [PRE.keepOut(caps)] }, idRef, tlog);
    for (let y = pit.cloud + 10; y < pit.c[1] + pit.r[1] * 0.85; y += 12) runSpawner(TW, rT, { name: 'яма ' + Math.round(y), shape: 'sphere', s: { c: [pit.c[0], y, pit.c[2]] },
      cards: [{ kind: 'slab', count: 12, r: [2.2, 3.6], tilt: 0.15 }, { kind: 'boulder', count: 5, r: [2.5, 4.5] }, { kind: 'overhang', count: 2, r: [3.5, 5] }, { kind: 'pillar', count: 2, r: [2.5, 3.5] }, { kind: 'wedge', count: 4, r: [1.5, 2.5] }],
      pre: wallPre(y - 8, y + 8), pen: [0.15, 0.35], children: { minR: 3.2, rubble: 2 }, childPre: [PRE.keepOut(caps)] }, idRef, tlog);
    // россыпи (как пол у PEAK): камни 0,6–4 м падают сверху на пол хода и врастают на 35–60 %, разный наклон;
    // на спусках гуще и крупнее. Поперёк хода — через каждые 6–10 м что-то лежит.
    for (const q of scree) {
      const { s, a0, a1, ux, uz } = q, L = a1 - a0, mid = (a0 + a1) / 2, fy = s.a[1] + (s.b[1] - s.a[1]) * mid / s.len;
      const k = Math.max(1, Math.round(L / 8));
      runSpawner(TW, rT, { name: (q.desc ? 'спуск ' : 'россыпь ') + s.line, shape: 'rect', s: { c: [s.a[0] + ux * mid, fy + s.hh * 0.8, s.a[2] + uz * mid], u: [ux, 0, uz], v: [-uz, 0, ux], su: L / 2, sv: s.hw * 0.95, dir: [0, -1, 0], jit: 0.1 },
        // размеры 2,4–5 м: в игре сетка 1,2 м, мельче камень расплывается в бугор
        cards: [{ kind: 'boulder', count: k * (q.desc ? 2 : 1), r: [2.6, q.desc ? 5 : 4.2] }, { kind: 'slab', count: k * 2, r: [2.6, 4.5], tilt: 0.5 }, { kind: 'wedge', count: k, r: [2.2, 3.2] }, { kind: 'pillar', count: q.desc ? k : 0, r: [2.4, 3.4] }],
        pre: [PRE.slope(0, 45), PRE.spacing(1.0)], pen: [0.3, 0.5] }, idRef, tlog);
    }
    // наклонные залы спуска: камни-холмы как в Альпах PEAK (замеры 30.11: длина 19–74 м, медиана 35; внизу крупнее;
    // центр внутри соседа у 70 %; верхушки плоские — треть поверхности ровная). Бросаем сверху вниз слоями:
    // гиганты → крупные → средние в щели → мелочь. Входы и выход не заваливаем.
    const mouths = [[[-108, -235, -236], [-100, -236, -252], 9], [[-112, -352, -212], [-125, -352, -212], 9], ...uppers.map((u) => { const e = u.pts[u.pts.length - 1]; return [e, [e[0] - 6, e[1] - 4, e[2]], 8]; }), ...domes.filter((d) => d.slope).map(({ b }) => [[b.x, b.y, b.z], [b.x, b.y + b.ry, b.z], Math.max(b.rx, b.rz) + 1])];
    for (const [qi, q] of P.slopes.entries()) {
      const ux = q.b[0] - q.a[0], uz = q.b[2] - q.a[2], L = Math.hypot(ux, uz), u = [ux / L, 0, uz / L], v = [-uz / L, 0, ux / L];
      const half = (t0, t1) => { const m = (t0 + t1) / 2; return { c: [q.a[0] + ux * m, q.a[1] + (q.b[1] - q.a[1]) * m + q.h * 0.85, q.a[2] + uz * m], u, v, su: L * (t1 - t0) / 2, sv: q.w * 0.46, dir: [0, -1, 0], jit: 0.08 }; };
      const pre = (mn, mx) => [PRE.slope(mn, mx), PRE.keepOut(mouths)];
      const low = (h) => h.p[1] < q.a[1] + (q.b[1] - q.a[1]) * segInfo(h.p, q.a, q.b).t + 8;   // средние и мелочь — только в щели внизу, макушки гигантов остаются чистыми
      const go = (name, s, cards, p, pen) => runSpawner(TW, rT, { name: name + ' ' + (qi + 1), shape: 'rect', s, cards, pre: p, pen, tries: 24 }, idRef, tlog);
      // низ зала (вторая половина) — крупнее
      go('гиганты низ', half(0.5, 1), [{ kind: 'boulder', count: 6, r: [13, 19], tilt: 0.15, cap: [0.3, 0.55] }, { kind: 'slab', count: 4, r: [12, 17], tilt: 0.15 }], pre(0, 60), [0.4, 0.55]);
      go('гиганты верх', half(0, 0.5), [{ kind: 'boulder', count: 6, r: [10, 15], tilt: 0.15, cap: [0.3, 0.55] }, { kind: 'slab', count: 5, r: [10, 14], tilt: 0.15 }], pre(0, 60), [0.4, 0.55]);
      go('крупные', half(0, 1), [{ kind: 'boulder', count: 14, r: [7, 11], tilt: 0.2, cap: [0.35, 0.6] }, { kind: 'slab', count: 14, r: [7, 10], tilt: 0.2 }, { kind: 'wedge', count: 6, r: [6, 9] }], pre(0, 70), [0.3, 0.5]);
      go('средние в щели', half(0, 1), [{ kind: 'boulder', count: 24, r: [3, 6] }, { kind: 'wedge', count: 12, r: [3, 5] }, { kind: 'slab', count: 12, r: [3, 5.5], tilt: 0.4 }], [...pre(0, 80), low], [0.3, 0.5]);
      go('мелочь', half(0, 1), [{ kind: 'chunk', count: 30, r: [1.5, 2.6] }], [...pre(0, 80), low], [0.3, 0.5]);
    }
    // 05.12 груды поперёк хода — последними и своим счётчиком (не сдвигают остальные броски)
    const rT2 = rng(seed * 977 + 83);
    for (const c of crossers) if (c.type === 'pile') runSpawner(TW, rT2, { name: 'груда ' + c.s.line, shape: 'rect', s: { c: [c.x, c.ref + c.s.hh * 0.8, c.z], u: [c.ux, 0, c.uz], v: [-c.uz, 0, c.ux], su: 2.5, sv: c.hw * 0.9, dir: [0, -1, 0], jit: 0.1 },
      cards: [{ kind: 'boulder', count: 3, r: [2.8, 3.8] }, { kind: 'slab', count: 3, r: [2.6, 4], tilt: 0.4 }, { kind: 'wedge', count: 2, r: [2.2, 3] }], pre: [PRE.slope(0, 50), PRE.spacing(0.6)], pen: [0.25, 0.4] }, idRef, tlog);
  }
  const bounds = BND;
  const nodesOut = [
    { name: 'верхняя линия: зал', p: rooms[0].c }, { name: 'верхняя линия: край ямы', p: lineEnds.L1.slice(0, 3) },
    { name: 'средняя линия: зал', p: rooms.find((m) => m.line === 'L2').c }, { name: 'средняя линия: край ямы', p: lineEnds.L2.slice(0, 3) },
    { name: 'нижняя линия: зал', p: rooms.find((m) => m.line === 'L3').c }, { name: 'нижняя линия: окно в яму', p: [-52, -234, -213] },
    { name: 'спуск: середина (−275)', p: [-140, -275, -205] }, { name: 'спуск: дно (−352)', p: [-146, -351, -235] }, { name: 'низ: завал', p: [W.c[0] - 34, W.floor, W.c[1] - 18] },
  ];
  const nests = placeNests(TW.field);   // паучьи гнёзда: вырезаем из готовой пещеры, камни вокруг не сдвигаются
  const fin = buildFinale(carveNests(TW.field, nests), seed);   // последний зал и ход к лучу — самым последним
  for (let i = domes.length; i--;) if (fin.inside(domes[i].b.x, domes[i].b.y, domes[i].b.z)) domes.splice(i, 1);
  const slickNear = (x, y, z) => domes.some(({ b }) => Math.abs(x - b.x) < b.rx + 2 && Math.abs(z - b.z) < b.rx + 2 && Math.abs(y - b.y) < b.ry + 2);
  return { seed, field: fin.field, finale: fin, before: TW.field, slickNear, thrown, throwLog: tlog, boulders: B, bounds, plan: { ...P, scree: scree.map((q) => ({ a: q.s.a, b: q.s.b, desc: !!q.desc, line: q.s.line })), segs, rooms, nests, barriers, mazes, chokes, puzzles: puzzles.map((q) => q.at), puzzleInfo: puzzles.map((q) => q.info), floating, ledges, pillars, well, nodes: nodesOut,
    crossers: crossers.map((c) => ({ type: c.type, at: [c.x, c.ref, c.z], line: c.s.line, h: c.h, w: c.w })), uppers: uppers.map((u) => ({ name: u.name, kind: u.kind, start: u.start, end: u.pts[u.pts.length - 1], lip: u.lip })),
    hints, domes: domes.map(({ b }) => ({ id: b.id, x: b.x, y: b.y, z: b.z, rx: b.rx, ry: b.ry, rz: b.rz, yaw: b.yaw, top: b.top })), beams, entries: [ANCHORS.A.end, ANCHORS.B.end] }, NET: { pit: { c: pit.c, r: pit.r, cloud: pit.cloud } } };
}
