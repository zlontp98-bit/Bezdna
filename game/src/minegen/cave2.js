// БОЛЬШАЯ ПЕЩЕРА (план 29.11, «Давай» Андрюхи): одна на всех, в мировых координатах игры.
// Оба туннеля от озера ведут в пещеру (A — верхняя линия, B — средняя), ходы 16–22 м, залы 30–40 м,
// спуски уступами, щели-сюрпризы (узко → вдруг огромное), яма с облаком и полками по стенам,
// нижняя линия и колодец, по которому спускаются по глыбам до −350 м (внизу завал — будущий вход дальше).
// Поле: > 0 — воздух, < 0 — порода. Точки — [x, y, z], y — высота.
import { rng, n3, fbm, smin, smax, makeBoulder, boulderD } from './fused.js';
import { stemD } from './shapes.js';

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
  // щели вниз (уступами) и окна наверх (уступами, под ними ступени-глыбы)
  cracks: [{ from: [110, -199, -160], to: [124, -227, -194], hw: 2, step: 1.5 }, { from: [-122, -209, -138], to: [-100, -235, -232], hw: 2.2, step: 1.5 }],
  windows: [{ from: [36, -225, -252], to: [44, -206, -220], hw: 2.8, hh: 3.4 }],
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
        segs.push({ a: prev.slice(0, 3), b: q.slice(0, 3), hw: slit ? 1.5 : (prev[3] + q[3]) / 2, hh: (prev[4] + q[4]) / 2, kind: slit ? 'slit' : 'line', drop: prev[5] === 'drop', line: name });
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
  for (const k of ['A', 'B']) segs.push({ a: lerp(ANCHORS[k].mouth, ANCHORS[k].end, 0.06), b: ANCHORS[k].end, hw: 6.5, hh: 9, kind: 'tunnel' });
  // колодец: выход нижней линии на его край, внизу — короткий ход, кончается завалом
  const W = P.well;
  segs.push({ a: [W.c[0] - 18, W.floor, W.c[1] - 10], b: [W.c[0] - 42, W.floor - 1, W.c[1] - 22], hw: 6, hh: 7, kind: 'line', bottom: true });
  for (const s of segs) {
    const L = Math.hypot(s.b[0] - s.a[0], s.b[2] - s.a[2]);
    s.len = L; s.x0 = Math.min(s.a[0], s.b[0]) - s.hw - 8; s.x1 = Math.max(s.a[0], s.b[0]) + s.hw + 8; s.z0 = Math.min(s.a[2], s.b[2]) - s.hw - 8; s.z1 = Math.max(s.a[2], s.b[2]) + s.hw + 8;
    s.y0 = Math.min(s.a[1], s.b[1]) - 8; s.y1 = Math.max(s.a[1], s.b[1]) + s.hh * 2 + 6;
  }
  const segFloor = (s, x, z, g) => {
    let fy = s.a[1] + (s.b[1] - s.a[1]) * g.t;
    if (s.step) { const n = Math.max(1, Math.round(Math.abs(s.a[1] - s.b[1]) / s.step)); fy = s.a[1] + (s.b[1] - s.a[1]) * Math.min(1, Math.floor(g.t * n + 0.5) / n); }
    else if (s.drop) fy = g.t < 0.55 ? s.a[1] : s.b[1];   // уступ вниз посередине
    if (s.kind === 'line') fy += 1.2 * fbm(x / 9, 0.3, z / 9, S + 5);
    return fy;
  };
  const segAir = (s, x, y, z) => {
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
  const nodes = [...P.cracks.flatMap((c) => [c.from, c.to]), ...P.windows.flatMap((w) => [w.from, w.to]), ...Object.values(lineEnds), ANCHORS.A.end, ANCHORS.B.end];
  const nearNode = (x, y, z) => nodes.some((q) => Math.hypot(x - q[0], z - q[2]) < 9 && Math.abs(y - q[1]) < 5);
  // вдоль линий: гиганты у стен, на них поменьше, осыпь
  for (const s of segs) {
    if (s.kind !== 'line' || s.bottom) continue;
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
    if (s.kind !== 'line' || s.bottom || s.drop || s.len < 37 || puzzles.filter((q) => q.s.line === s.line).length >= 2) continue;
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
  const rB = rng(seed * 977 + 3), barriers = [], mazes = [], nPre = B.length;
  const nearRoom = (x, z) => rooms.some((m) => Math.hypot(x - m.c[0], z - m.c[2]) < m.r + 8);
  // завал-лабиринт: от стены до стены плотно лежат глыбы разной высоты (ряды через ~3 м), пола между ними нет.
  // По двум случайным «тропам» соседние глыбы отличаются не больше чем на 1,3 м — там можно перелезать;
  // в стороне — столбы повыше и ямы пониже (тупики, путаница). Высота растёт к середине завала и спадает к выходу.
  const barrier = (s, d, len) => {
    const ux = (s.b[0] - s.a[0]) / s.len, uz = (s.b[2] - s.a[2]) / s.len, SP = 3.1;
    const fyAt = (al) => s.a[1] + (s.b[1] - s.a[1]) * Math.max(0, Math.min(1, al / s.len));
    // высоты абсолютные: от каждого конца тропа поднимается ступенями по 1,1 м до вершины, вершина на 2,4–3,6 м
    // выше более высокого конца. На крутом ходу завал длиннее (ряды добавляются, пока подъём не сойдётся).
    const lift = R(rB, [2.6, 3.6]), slope = Math.abs(s.b[1] - s.a[1]) / s.len, st = Math.min(1.8, Math.max(1.7, slope * SP + 0.6));   // 1,7: на сетке 1,2 м даже по диагонали круче 0,9 — пешком не взойти, перелезть можно (до 1,9)   // на крутом ходу ступень выше
    let rows = Math.max(5, Math.round(len / SP)), d0, E0, E1, peak;
    for (;; rows++) {
      d0 = d - (rows - 1) * SP / 2; E0 = fyAt(d0); E1 = fyAt(d0 + (rows - 1) * SP);   // пол под крайними рядами
      peak = Math.max(E0, E1) + lift;
      let top = -1e9; for (let i = 0; i < rows; i++) top = Math.max(top, Math.min(E0 + 1.5 + st * i, E1 + 1.5 + st * (rows - 1 - i)));
      if (top >= peak || rows > 16) break;
    }
    if (rows > 16) return false;
    const a0 = d0 - SP, a1 = d0 + rows * SP;
    if (inPuzzle(s, a0, a1)) return false;
    // не перекрывать устья других ходов (щели, боковые ходы), что примыкают к этому участку
    const own = (e) => Math.hypot(e[0] - s.a[0], e[2] - s.a[2]) < 1 || Math.hypot(e[0] - s.b[0], e[2] - s.b[2]) < 1;
    const ends = segs.filter((o) => o !== s).flatMap((o) => [o.a, o.b]).filter((e) => !own(e));
    for (let al = a0; al <= a1; al += 3) { const x = s.a[0] + ux * al, z = s.a[2] + uz * al, y = fyAt(al); if (ends.some((e) => Math.hypot(e[0] - x, e[2] - z) < s.hw + 6 && Math.abs(e[1] - y) < 8)) return false; }
    if ([a0, (a0 + a1) / 2, a1].some((al) => { const tt = al / s.len, xx = s.a[0] + ux * al, zz = s.a[2] + uz * al; return tt < 0.02 || tt > 0.98 || nearNode(xx, fyAt(al), zz) || nearRoom(xx, zz); })) return false;
    const cols = Math.max(3, Math.ceil((2 * s.hw + 6) / SP) + 1);
    const route = new Set(), pick = [];
    // у стен — высокие столбы (на 2 ступени выше ряда): иначе подножие стены — пологая горка мимо ступеней
    const oj = (j) => (j - (cols - 1) / 2) * SP, nearWall = (j) => Math.abs(oj(j)) > s.hw - 2.5;
    let cMin = 0; while (nearWall(cMin)) cMin++;
    const cMax = cols - 1 - cMin;
    for (let k = 0; k < 2; k++) {                       // две тропы; сдвиг вбок — в том же ряду, чтобы ячейки тропы делили сторону
      let c = Math.floor(R(rB, [cMin, cMax + 1]));
      for (let i = 0; i < rows; i++) { route.add(i * cols + c); const c2 = Math.max(cMin, Math.min(cMax, c + Math.round(R(rB, [-1.4, 1.4])))); if (c2 !== c) route.add(i * cols + c2); c = c2; }
    }
    // вне тропы: на ступень ниже (яма-тупик) или на 1–2 выше; у стен — на 2 выше
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) pick.push(route.has(i * cols + j) ? 0 : nearWall(j) ? 2 : [-1, 1, 1, 2][Math.floor(rB() * 4)]);
    // поле высот: ячейки Вороного (центры с разбросом), внутри ячейки камень до высоты H, между ячейками —
    // крутой уступ. За концами завала — «призрачные» ряды без камня. Сверху — глыбы для вида.
    const cells = [];
    for (let i = -1; i <= rows; i++) for (let j = 0; j < cols; j++) {
      const ghost = i < 0 || i >= rows;
      const al = d0 + i * SP + (ghost ? 0 : R(rB, [-0.6, 0.6])), o = (j - (cols - 1) / 2) * SP + (ghost ? 0 : R(rB, [-0.6, 0.6]));
      const cl = { al, o, i, j, H: -1e9, deco: null }; cells.push(cl);
      // глыба-бугор — только на ячейках вне троп и не шире ячейки: иначе её бок — горка на соседнюю ступень
      if (ghost || route.has(i * cols + j) || rB() > 0.7) continue;
      const b = add(3, R(rB, [1.1, 1.5]), s.a[0] + ux * al - uz * o, 0, s.a[2] + uz * al + ux * o, { lump: 0.08, k: 0.4, cuts: [] }, rB);
      b.top = 0.55; b.dh = R(rB, [0.2, 0.7]); cl.deco = b;
    }
    // высоты считаются от пола у концов: сперва от прямой оценки, потом (после сборки поля) от настоящего пола.
    // В каждой половине высота = «конец + 1,5 + st·n»: соседние ячейки различаются на 0 или ≥ st
    const heights = (E0, E1) => {
      const prof = (i) => Math.min(E0 + 1.5 + st * i, E1 + 1.5 + st * (rows - 1 - i));
      for (const c of cells) {
        if (c.i < 0 || c.i >= rows) continue;
        const f = E0 + (E1 - E0) * c.i / (rows - 1);   // ≥ 1,4 м над полом хода — низом не пройти
        let h = prof(c.i) + st * pick[c.i * cols + c.j];
        while (h < f + 1.4) h += st;
        c.H = h;
        if (c.deco) c.deco.y = h + c.deco.dh - c.deco.ry * 0.55;
      }
    };
    heights(E0, E1);
    const cxm = s.a[0] + ux * d, czm = s.a[2] + uz * d, rr = Math.hypot((rows + 2) * SP / 2, (cols + 1) * SP / 2);
    mazes.push({ s, ux, uz, cells, d0, rows, cols, E0, E1, st, SP, heights, box: [cxm - rr, cxm + rr, czm - rr, czm + rr] });
    // глыбы линии, что лежали тут раньше, убираем: их бока — пологие горки на завал в обход ступеней
    for (let n = 0; n < nPre; n++) { const g = B[n], px = g.x - s.a[0], pz = g.z - s.a[2], gl = px * ux + pz * uz; if (gl > d0 - SP - g.rx - 1 && gl < d0 + rows * SP + g.rx + 1 && Math.abs(-px * uz + pz * ux) < s.hw + 12) g.y = -1e5; }
    barriers.push([cxm, peak, czm, rows * SP]);
    return a1 - d;
  };
  for (const s of segs) {
    if (!((s.kind === 'line' && !s.bottom) || s.kind === 'tunnel') || s.len < 16) continue;
    for (let d = R(rB, [9, 13]); d < s.len - 7; d += R(rB, [12, 20])) {
      const t = d / s.len;
      if (s.drop && t > 0.3 && t < 0.9) continue;
      if (s.kind === 'tunnel' && t < 0.35) continue;
      const got = barrier(s, d, R(rB, [13, 18]));
      if (got) d += got;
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
      .map((s) => { const o = Math.hypot(s.a[0] - m.c[0], s.a[2] - m.c[2]) < 1 ? s.b : s.a; return Math.atan2(o[2] - m.c[2], o[0] - m.c[0]); });
    for (let i = 0; i < 6; i++) {
      const a = r() * Math.PI * 2, sz = R(r, [5, 9]);
      if (doors.some((d) => Math.abs(Math.atan2(Math.sin(a - d), Math.cos(a - d))) < 0.6)) continue;
      const b = add(1, sz, m.c[0] + Math.cos(a) * (m.r + sz * 0.3), 0, m.c[2] + Math.sin(a) * (m.r + sz * 0.3)); b.y = m.c[1] + b.ry * 0.4;
    }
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
  { const a0 = Math.atan2(-236 - W.c[1], -108 - W.c[0]);
    // площадка прямо у выхода нижней линии: с неё начинается спуск и на неё же вылезают обратно
    flatTop(add(1, 4.5, W.c[0] + Math.cos(a0) * (W.r - 4), 0, W.c[1] + Math.sin(a0) * (W.r - 4), { cuts: [], lump: 0.05 }, rS), -235.4);
    let a = a0 + 0.3, top = -237;
    while (top > W.floor + 0.3) {
      // то у самой стены, то дальше от неё; размер и шаг разные — не «бусы», а россыпь
      const rr = W.r - R(r, [2.5, 7]), x = W.c[0] + Math.cos(a) * rr, z = W.c[1] + Math.sin(a) * rr, sz = R(r, [3, 6.5]);
      const b = add(1, sz, x, 0, z, { lump: R(r, [0.04, 0.1]) }); b.yaw = -a + R(r, [-0.6, 0.6]); flatTop(b, top); b.tilt = R(r, [-0.08, 0.08]);
      if (r() < 0.35) { const c = add(1, sz * 0.7, x - Math.cos(a) * sz * 0.9, 0, z - Math.sin(a) * sz * 0.9, { lump: 0.08 }); flatTop(c, top - R(r, [1, 3])); }   // соседняя глыба пониже
      well.push([x, top, z]);
      // обычно соседняя глыба вплотную и ниже на 1,1–1,7 м; иногда — щель, через которую прыгать (тогда почти без спуска, чтобы и обратно допрыгнуть)
      const gap = r() < 0.25;
      a += (sz * (gap ? R(r, [1.1, 1.3]) : R(r, [0.75, 0.95])) + (gap ? R(r, [1.2, 2]) : R(r, [0, 0.8]))) / rr; top -= gap ? R(r, [0.2, 0.6]) : R(r, [1.1, 1.7]);
      if (r() < 0.3) { const c = add(2, R(r, [1.5, 2.5]), x + Math.cos(a) * 2, 0, z + Math.sin(a) * 2); c.y = top + 2 + c.ry * 0.5; }
    }
    for (let i = 0; i < 3; i++) {   // стопки глыб из дна: на них можно перепрыгнуть с лестницы
      const a2 = r() * Math.PI * 2, rr = R(r, [3, 9]), x = W.c[0] + Math.cos(a2) * rr, z = W.c[1] + Math.sin(a2) * rr;
      let y = W.floor; const h = R(r, [20, 55]);
      while (y < W.floor + h) { const b = add(1, R(r, [3.5, 5.5]), x + (r() - 0.5) * 3, 0, z + (r() - 0.5) * 3, { lump: 0.08 }); b.top = 0.9; b.y = y + b.ry * 0.6; y += b.ry * 1.3; }
    }
    // внизу: завал в конце хода (будущий вход дальше)
    const e = [W.c[0] - 42, W.floor - 1, W.c[1] - 22];
    const b = add(1, 6, e[0], 0, e[2], { cuts: [], lump: 0.06 }); b.rx = 6; b.rz = 7; b.ry = 5; b.y = e[1] + 3;
  }

  // ---- ускорение: корзины 16 м по xz для ходов, залов и глыб ----
  const CB = 16, put = (map, x0, x1, z0, z1, v) => { for (let i = Math.floor(x0 / CB); i <= Math.floor(x1 / CB); i++) for (let j = Math.floor(z0 / CB); j <= Math.floor(z1 / CB); j++) { const k = i * 4096 + j; if (!map.has(k)) map.set(k, []); map.get(k).push(v); } };
  const bs = new Map(), bb = new Map();
  for (const s of segs) put(bs, s.x0, s.x1, s.z0, s.z1, s);
  for (const m of rooms) { m.x0 = m.c[0] - m.r - 6; m.x1 = m.c[0] + m.r + 6; m.z0 = m.c[2] - m.r - 6; m.z1 = m.c[2] + m.r + 6; put(bs, m.x0, m.x1, m.z0, m.z1, m); }
  for (const b of B) { b.br = Math.max(b.rx, b.ry, b.rz) * (1 + b.lump) + 3; put(bb, b.x - b.br, b.x + b.br, b.z - b.br, b.z + b.br, b); }
  const field = (x0, y, z0, out) => {
    const x = x0 + 1.4 * n3(x0 / 12, y / 12, z0 / 12, S + 21), z = z0 + 1.4 * n3(x0 / 12, y / 12, z0 / 12, S + 22);
    let air = smin(pitAir(x, y, z), wellAir(x, y, z), 4), quiet = 0;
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
    const bl = bb.get(Math.floor(x0 / CB) * 4096 + Math.floor(z0 / CB));
    if (bl) for (const b of bl) {
      if (Math.abs(y - b.y) > b.br) continue;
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
    // у устьев туннелей: точный ход игры (стык с аркой и трубой tunnels.js), дальше плавно в ход пещеры
    if (opts.tube) { const o = opts.tube(x0, y, z0); if (o) d = o.k >= 1 ? o.d : d + (o.d - d) * o.k; }
    if (out) out.who = who;
    return d;
  };
  // концы «путаниц» — на настоящий пол линии (у него шум ±2 м): ищем его в поле без путаниц
  // то же для завалов: ступени считаются от настоящего пола у обоих концов (среднее по ширине хода)
  let pzOn = false, mzOn = false;
  const realFloor = (p) => { let y = p[1] + 6; while (field(p[0], y, p[2]) > 0 && y > p[1] - 6) y -= 0.05; return y; };
  for (const q of puzzles) { q.cut[0].a[1] = realFloor(q.cut[0].a); const e = q.cut[q.exit]; e.b[1] = realFloor(e.b) - 0.2; }
  for (const m of mazes) {
    // пол у каждого конца: самый низкий из «под крайним рядом» и «на шаг дальше», по трём точкам поперёк хода
    const s = m.s, fl = (al, e) => { let v = 1e9; for (const o of [-3, 0, 3]) v = Math.min(v, realFloor([s.a[0] + m.ux * al - m.uz * o, e, s.a[2] + m.uz * al + m.ux * o])); return v; };
    const e0 = m.d0, e1 = m.d0 + (m.rows - 1) * m.SP;
    m.heights(Math.min(fl(e0, m.E0), fl(e0 - m.SP, m.E0)), Math.min(fl(e1, m.E1), fl(e1 + m.SP, m.E1)));
  }
  pzOn = mzOn = true;
  const bounds = { x: [-200, 150], y: [-362, -150], z: [-300, 40] };
  const nodesOut = [
    { name: 'верхняя линия: зал', p: rooms[0].c }, { name: 'верхняя линия: край ямы', p: lineEnds.L1.slice(0, 3) },
    { name: 'средняя линия: зал', p: rooms.find((m) => m.line === 'L2').c }, { name: 'средняя линия: край ямы', p: lineEnds.L2.slice(0, 3) },
    { name: 'нижняя линия: зал', p: rooms.find((m) => m.line === 'L3').c }, { name: 'нижняя линия: окно в яму', p: [-52, -234, -213] },
    { name: 'колодец: дно (−350)', p: [W.c[0], W.floor + 1, W.c[1]] }, { name: 'низ: завал', p: [W.c[0] - 34, W.floor, W.c[1] - 18] },
  ];
  return { seed, field, boulders: B, bounds, plan: { ...P, segs, rooms, barriers, mazes, puzzles: puzzles.map((q) => q.at), puzzleInfo: puzzles.map((q) => q.info), ledges, pillars, well, nodes: nodesOut, entries: [ANCHORS.A.end, ANCHORS.B.end] }, NET: { pit: { c: pit.c, r: pit.r, cloud: pit.cloud } } };
}
