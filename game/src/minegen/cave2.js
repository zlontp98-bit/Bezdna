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
    const bl = bb.get(Math.floor(x0 / CB) * 4096 + Math.floor(z0 / CB));
    if (bl) for (const b of bl) {
      if (Math.abs(y - b.y) > b.br) continue;
      const db = boulderD(b, x, y, z);
      if (db < best) { best = db; who = b.id; }
      d = smin(d, db, b.tier === 3 ? 0.7 : b.tier === 2 ? 1.3 : 2.2);
    }
    // у устьев туннелей: точный ход игры (стык с аркой и трубой tunnels.js), дальше плавно в ход пещеры
    if (opts.tube) { const o = opts.tube(x0, y, z0); if (o) d = o.k >= 1 ? o.d : d + (o.d - d) * o.k; }
    if (out) out.who = who;
    return d;
  };
  const bounds = { x: [-200, 150], y: [-362, -150], z: [-300, 40] };
  const nodesOut = [
    { name: 'верхняя линия: зал', p: rooms[0].c }, { name: 'верхняя линия: край ямы', p: lineEnds.L1.slice(0, 3) },
    { name: 'средняя линия: зал', p: rooms.find((m) => m.line === 'L2').c }, { name: 'средняя линия: край ямы', p: lineEnds.L2.slice(0, 3) },
    { name: 'нижняя линия: зал', p: rooms.find((m) => m.line === 'L3').c }, { name: 'нижняя линия: окно в яму', p: [-52, -234, -213] },
    { name: 'колодец: дно (−350)', p: [W.c[0], W.floor + 1, W.c[1]] }, { name: 'низ: завал', p: [W.c[0] - 34, W.floor, W.c[1] - 18] },
  ];
  return { seed, field, boulders: B, bounds, plan: { ...P, segs, rooms, ledges, pillars, well, nodes: nodesOut, entries: [ANCHORS.A.end, ANCHORS.B.end] }, NET: { pit: { c: pit.c, r: pit.r, cloud: pit.cloud } } };
}
