// ПРИМЕР СЕТИ ХОДОВ на слитном рельефе (макет).
// План: две линии пещеры на разной высоте + узлы-задачи: завал с лазом, щель вниз,
// окно наверху, яма-обрыв в красное облако. Потом всё засыпается слитными глыбами (fused.js).
// Поле: < 0 — порода. Размеры в метрах. Числа плана — в NET ниже (макет; в кодекс переедут, когда план утвердят).
import { rng, n3, fbm, smin, smax, makeBoulder, boulderD } from './fused.js';

export const NET = {
  A: { name: 'Верхняя линия', hw: 6.5, hh: 6, pts: [[-60, 10, -14], [-44, 10, -16], [-28, 10, -16], [-8, 10, -10], [12, 10, -12], [30, 10, -8], [42, 10, -6]] },
  B: { name: 'Нижняя линия', hw: 7, hh: 6.5, pts: [[-60, -6, 16], [-36, -6, 18], [-18, -6, 14], [2, -6, 16], [22, -6, 12], [42, -6, 10]] },
  choke: { at: [-44, 10, -16], gap: 2.3, name: 'Завал: глыба заклинила ход, под ней лаз' },
  crack: { from: [-24, 10, -12], to: [-20, -6, 12], hw: 1.8, hh: 6, step: 1.6, name: 'Щель: спуск по уступам вниз' },
  window: { from: [16, 0, 9], to: [12, 10, -7], hw: 2.4, hh: 2.6, base: [18, -6, 13], name: 'Окно наверху: залезть по глыбам — и ты в верхней линии' },
  pit: { c: [60, -6, 2], r: [17, 40, 26], cloud: -20, name: 'Яма: обрыв в красное облако' },
  farWindows: [[[74, 6, -12], [86, 6, -14]], [[72, -4, 16], [86, -4, 18]], [[66, 20, 20], [80, 22, 26]], [[76, 14, 4], [88, 14, 2]]],
  wallAmp: 2.6, wallLen: 9,
};

function segInfo(p, a, b) {   // ближайшая точка на отрезке a-b в плане XZ
  const dx = b[0] - a[0], dz = b[2] - a[2], L2 = dx * dx + dz * dz || 1;
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[2] - a[2]) * dz) / L2));
  const qx = a[0] + dx * t, qz = a[2] + dz * t;
  return { t, hd: Math.hypot(p[0] - qx, p[2] - qz), fy: a[1] + (b[1] - a[1]) * t, qx, qz };
}

export function buildNet(seed = 1) {
  const r = rng(seed * 104729 + 7), S = seed * 17;
  const segs = [];   // все ходы: { a, b, hw, hh, kind }
  for (const L of [NET.A, NET.B]) for (let i = 0; i + 1 < L.pts.length; i++) segs.push({ a: L.pts[i], b: L.pts[i + 1], hw: L.hw, hh: L.hh, kind: 'line' });
  segs.push({ a: NET.crack.from, b: NET.crack.to, hw: NET.crack.hw, hh: NET.crack.hh, kind: 'crack', step: NET.crack.step });
  segs.push({ a: NET.window.from, b: NET.window.to, hw: NET.window.hw, hh: NET.window.hh, kind: 'window' });
  for (const [a, b] of NET.farWindows) segs.push({ a, b, hw: 3.5, hh: 3.5, kind: 'far' });
  for (const s of segs) { s.x0 = Math.min(s.a[0], s.b[0]) - s.hw - 6; s.x1 = Math.max(s.a[0], s.b[0]) + s.hw + 6; s.z0 = Math.min(s.a[2], s.b[2]) - s.hw - 6; s.z1 = Math.max(s.a[2], s.b[2]) + s.hw + 6; }

  // воздух одного хода: овал в разрезе, снизу — бугристый пол; у щели пол ступенями
  const segAir = (s, x, y, z) => {
    const g = segInfo([x, y, z], s.a, s.b);
    let fy = g.fy;
    if (s.kind === 'crack') { const n = Math.round(Math.abs(s.a[1] - s.b[1]) / s.step); fy = s.a[1] + (s.b[1] - s.a[1]) * Math.min(1, Math.floor(g.t * n + 0.5) / n); }
    fy += s.kind === 'line' ? 1.1 * fbm(x / 9, 0.3, z / 9, S + 5) : 0;
    const cy = fy + s.hh * 0.55;
    const e = (Math.hypot(g.hd / s.hw, (y - cy) / s.hh) - 1) * Math.min(s.hw, s.hh);
    return smax(e, fy - y, 0.8);
  };
  const P = NET.pit;
  const pitAir = (x, y, z) => (Math.hypot((x - P.c[0]) / P.r[0], (y - P.c[1]) / P.r[1], (z - P.c[2]) / P.r[2]) - 1) * Math.min(...P.r);

  // ---- глыбы ----
  const B = [];
  const add = (tier, sz, x, y, z, extra) => { const b = makeBoulder(r, tier, sz, x, y, z, { id: B.length, ...extra }); B.push(b); return b; };
  const floorAt = (x, z) => { let best = null, bd = 1e9; for (const s of segs) if (s.kind === 'line') { const g = segInfo([x, 0, z], s.a, s.b); if (g.hd < bd) { bd = g.hd; best = g.fy; } } return best; };
  // вдоль линий: гиганты у стен, поочерёдно с двух сторон, середина хода свободна
  for (const s of segs) {
    if (s.kind !== 'line') continue;
    const dx = s.b[0] - s.a[0], dz = s.b[2] - s.a[2], L = Math.hypot(dx, dz), ux = dx / L, uz = dz / L;
    for (let d = 3 + r() * 3; d < L - 2; d += 5 + r() * 4) {
      const side = r() < 0.5 ? -1 : 1, sz = 2.8 + r() * 3.4;
      const off = s.hw * (0.75 + r() * 0.35) + sz * 0.15;
      const x = s.a[0] + ux * d - uz * side * off, z = s.a[2] + uz * d + ux * side * off, fy = s.a[1] + (s.b[1] - s.a[1]) * d / L;
      if (Math.abs(x - NET.choke.at[0]) < 7 && Math.abs(fy - NET.choke.at[1]) < 3) continue;   // у завала свой рисунок
      const b = add(1, sz, x, 0, z);
      b.y = fy + b.ry * (1 - 2 * (0.15 + r() * 0.2));
      if (r() < 0.55) { const c = add(2, sz * (0.4 + r() * 0.3), b.x + (r() - 0.5) * b.rx, 0, b.z + (r() - 0.5) * b.rz); c.y = b.y + b.ry * b.top + c.ry * 0.5; }
      if (r() < 0.7) { const a2 = r() * Math.PI * 2, rs = 0.8 + r() * 1.2; const c = add(3, rs, b.x + Math.cos(a2) * (b.rx + rs * 0.3), 0, b.z + Math.sin(a2) * (b.rz + rs * 0.3)); c.y = fy + c.ry * 0.1; }
    }
  }
  // завал: гигант заклинил ход, его низ — на высоте лаза; по бокам осыпь
  { const [x, fy, z] = NET.choke.at, ry = 4.2;
    const b = add(1, 6, x, 0, z, { lump: 0.06, cuts: [] }); b.rx = 4.8; b.ry = ry; b.rz = NET.A.hw + 3; b.yaw = 0.15; b.tilt = 0.05; b.top = 0.95;
    b.y = fy + NET.choke.gap + 0.5 + ry;
    const c = add(2, 3, x + 1.5, b.y + ry * 0.8, z - 2.5); c.ry *= 0.8;
    for (let i = 0; i < 6; i++) { const side = i % 2 ? -1 : 1, rs = 1.2 + r() * 1.1; const d = add(3, rs, x + (r() - 0.5) * 8, 0, z + side * (2.2 + r() * 3.2)); d.y = fy + d.ry * 0.25; } }
  // окно: ступени-глыбы под ним (каждая выше прошлой не больше чем на 1,7 м)
  { const [bx, by, bz] = NET.window.base, [wx, wy, wz] = NET.window.from;
    const n = Math.ceil((wy - by) / 1.7);
    for (let i = 1; i <= n; i++) {
      const t = i / (n + 0.6), top = by + (wy - by) * i / n - 0.1;
      const x = bx + (wx - bx) * t * 0.5 + 2.2 * (i % 2 ? 1 : -1), z = bz + (wz - bz) * t * 0.5;
      const b = add(1, 2.2 + (n - i) * 0.4, x, 0, z, { cuts: [] }); b.top = 0.8; b.tilt = 0;
      b.y = top - b.ry * b.top;
    } }

  // корзины
  const CB = 8, buck = new Map();
  for (const b of B) {
    b.br = Math.max(b.rx, b.ry, b.rz) * (1 + b.lump) + 3;
    for (let i = Math.floor((b.x - b.br) / CB); i <= Math.floor((b.x + b.br) / CB); i++)
      for (let j = Math.floor((b.z - b.br) / CB); j <= Math.floor((b.z + b.br) / CB); j++) { const k = i * 1000 + j; if (!buck.has(k)) buck.set(k, []); buck.get(k).push(b); }
  }
  const field = (x0, y, z0, out) => {
    const x = x0 + 1.2 * n3(x0 / 12, y / 12, z0 / 12, S + 21), z = z0 + 1.2 * n3(x0 / 12, y / 12, z0 / 12, S + 22);
    let air = pitAir(x, y, z);
    for (const s of segs) { if (x < s.x0 || x > s.x1 || z < s.z0 || z > s.z1) continue; air = smin(air, segAir(s, x, y, z), s.kind === 'line' ? 3 : 1.2); }
    air += NET.wallAmp * fbm(x / NET.wallLen, y / NET.wallLen, z / NET.wallLen, S + 3);
    let d = -air, who = -1, best = d;
    const list = buck.get(Math.floor(x / CB) * 1000 + Math.floor(z / CB));
    if (list) for (const b of list) {
      if (Math.abs(y - b.y) > b.br) continue;
      const db = boulderD(b, x, y, z);
      if (db < best) { best = db; who = b.id; }
      d = smin(d, db, b.tier === 3 ? 0.7 : b.tier === 2 ? 1.3 : 2.2);
    }
    if (out) out.who = who;
    return d;
  };
  const bounds = { x: [-66, 92], y: [-40, 26], z: [-30, 34] };
  return { seed, field, boulders: B, bounds, NET, HX: 60, HY: 10, HZ: 30, floorH: (x, z) => floorAt(x, z) ?? 0 };
}

// какие узлы достижимы пешком из входа (запад верхней линии)
export function netCheck(W, M, C) {
  const { nx, ny, cell, b } = M.grid;
  const near = (p, rad) => {
    const i0 = Math.round((p[0] - b.x[0]) / cell), j0 = Math.round((p[1] - b.y[0]) / cell), k0 = Math.round((p[2] - b.z[0]) / cell), R = Math.ceil(rad / cell);
    for (let k = k0 - R; k <= k0 + R; k++) for (let j = j0 - R; j <= j0 + 2 * R; j++) for (let i = i0 - R; i <= i0 + R; i++) { const c = (k * ny + j) * nx + i; if (C.seen[c]) return true; }
    return false;
  };
  const N = W.NET, a = N.A.pts, bb = N.B.pts;
  return {
    'за завалом': near([N.choke.at[0] + 8, N.choke.at[1], N.choke.at[2]], 2.5),
    'низ щели (нижняя линия)': near(N.crack.to, 3),
    'нижняя линия, восток': near(bb[bb.length - 2], 3),
    'окно наверху': near(N.window.from, 2.5),
    'край ямы (верх)': near(a[a.length - 1], 3),
    'край ямы (низ)': near(bb[bb.length - 1], 3),
  };
}
