// ГЕНЕРАТОР ПЛАНА ПЕЩЕРЫ (шаг 2): по seed сам раскладывает линии пещеры на разной высоте и узлы-задачи —
// завалы с лазом, щели вниз, окна наверху, яму с красным облаком и окнами на дальней стене.
// Потом план засыпается слитными глыбами и формами (fused.js, shapes.js), проверяется путь пешком;
// если какой-то узел не проходится — берётся следующая попытка того же seed.
// Числа плана — CAVE в codex.js.
import { CAVE } from './codex.js';
import { rng, n3, fbm, smin, smax, makeBoulder, boulderD } from './fused.js';
import { stemD } from './shapes.js';

const V = (o) => o.v, R = (r, a) => a[0] + (a[1] - a[0]) * r();

function segInfo(p, a, b) {   // ближайшая точка на отрезке a-b в плане XZ
  const dx = b[0] - a[0], dz = b[2] - a[2], L2 = dx * dx + dz * dz || 1;
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[2] - a[2]) * dz) / L2));
  return { t, hd: Math.hypot(p[0] - a[0] - dx * t, p[2] - a[2] - dz * t), fy: a[1] + (b[1] - a[1]) * t };
}
// точка на ломаной по x (линии идут с запада на восток)
function atX(pts, x) {
  for (let i = 0; i + 1 < pts.length; i++) if (x <= pts[i + 1][0] || i + 2 === pts.length) {
    const a = pts[i], b = pts[i + 1], t = Math.max(0, Math.min(1, (x - a[0]) / (b[0] - a[0])));
    return [x, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  }
}

// ---- план ----
export function planCave(seed, attempt = 0) {
  const r = rng(seed * 7727 + attempt * 101 + 1), C = CAVE;
  const nL = Math.round(R(r, V(C.lines.count))), x0 = V(C.area.x)[0];
  const pit = { c: [R(r, V(C.pit.x)), 0, (r() - 0.5) * 16], r: [R(r, V(C.pit.rx)), 60, R(r, V(C.pit.rz))] };
  const xEnd = pit.c[0] - pit.r[0] * 0.75;
  const lines = [];
  for (let i = 0; i < nL; i++) {
    const y = V(C.lines.top) - i * R(r, V(C.lines.drop)), zc = (i - (nL - 1) / 2) * R(r, V(C.lines.gap));
    const pts = [], n = 6;
    let z = zc;
    for (let k = 0; k <= n; k++) {
      const x = x0 + (xEnd - x0) * k / n;
      z = zc + (r() - 0.5) * 2 * V(C.lines.wander);
      pts.push([x, y + (k && k < n ? (r() - 0.5) * 3 : 0), k === n ? pit.c[2] + (zc - pit.c[2]) * 0.5 : z]);
    }
    lines.push({ pts, hw: R(r, V(C.lines.hw)), hh: R(r, V(C.lines.hh)), y });
  }
  pit.c[1] = lines[nL - 1].y - 10; pit.cloud = lines[nL - 1].y - V(C.pit.cloudBelow);
  pit.r[1] = lines[0].y + 16 - pit.c[1];   // свод ямы чуть выше верхней линии
  // связи между соседними линиями: хотя бы одна щель вниз и одно окно вверх (петля), по местам вдоль x
  const used = [], cracks = [], windows = [];
  const freeX = (lo, hi, gap) => { for (let t = 0; t < 40; t++) { const x = R(r, [lo, hi]); if (used.every((u) => Math.abs(u - x) > gap)) { used.push(x); return x; } } return null; };
  for (let i = 0; i + 1 < nL; i++) {
    const up = lines[i], dn = lines[i + 1];
    const kinds = ['crack', 'window']; if (r() < V(C.links.extra)) kinds.push(r() < 0.5 ? 'crack' : 'window');
    for (const kind of kinds) {
      const x = freeX(x0 + 18, xEnd - 14, V(C.links.spacing)); if (x === null) continue;
      const a = atX(up.pts, x), b = atX(dn.pts, x + (r() - 0.5) * 8);
      if (kind === 'crack') cracks.push({ from: [a[0], a[1], a[2] + Math.sign(b[2] - a[2]) * up.hw * 0.5], to: [b[0], b[1], b[2] - Math.sign(b[2] - a[2]) * dn.hw * 0.4], hw: R(r, V(C.crack.hw)), hh: 6, step: R(r, V(C.crack.step)) });
      else {
        const wy = b[1] + R(r, V(C.window.height)), side = Math.sign(a[2] - b[2]);
        windows.push({ from: [b[0], wy, b[2] + side * dn.hw * 0.6], to: [a[0], a[1], a[2] - side * up.hw * 0.4], base: [b[0] + 2, b[1], b[2] - side * 1.5], hw: 2.8, hh: 3.4 });   // окно с запасом: в игре сетка 1,2 м
      }
    }
  }
  // край ямы на каждой линии: последняя точка линии вне ямы (тут игрок видит облако)
  for (const L of lines) for (let x = xEnd; x > x0; x -= 0.5) { const p = atX(L.pts, x); if (((x - pit.c[0]) / pit.r[0]) ** 2 + ((p[2] - pit.c[2]) / pit.r[2]) ** 2 > 1.15) { L.ledge = [x - 2, p[1], p[2]]; break; } }
  // завалы: 1–2 на линию, подальше от связей и входа
  const chokes = [];
  for (const L of lines) for (let k = Math.round(R(r, V(C.choke.count))); k > 0; k--) {
    const x = freeX(x0 + 14, xEnd - 12, 12); if (x === null) continue;
    const p = atX(L.pts, x); chokes.push({ at: p, gap: R(r, V(C.choke.gap)), hw: L.hw, line: L });
  }
  // окна на дальней стене ямы (туда не попасть) и столбы, растущие из облака
  const farWindows = [];
  for (let k = Math.round(R(r, V(C.pit.farWindows))); k > 0; k--) {
    const a = (r() - 0.5) * 2.2, y = R(r, [pit.cloud + 8, V(C.lines.top) + 8]);
    const px = pit.c[0] + Math.cos(a) * pit.r[0] * 0.95, pz = pit.c[2] + Math.sin(a) * pit.r[2] * 0.95;
    farWindows.push([[px, y, pz], [px + Math.cos(a) * 12, y + 1, pz + Math.sin(a) * 12]]);
  }
  const pillars = [];
  for (let k = Math.round(R(r, V(C.pit.pillars))); k > 0; k--) {
    const a = r() * Math.PI * 2, d = R(r, [0.15, 0.6]);
    pillars.push({ x: pit.c[0] + Math.cos(a) * pit.r[0] * d, z: pit.c[2] + Math.sin(a) * pit.r[2] * d, top: R(r, [pit.cloud + 13, lines[0].y + 2]), kind: r() < 0.6 ? 'mushroom' : 'spire' });
  }
  return { seed, attempt, lines, cracks, windows, chokes, pit, farWindows, pillars, entry: lines[0].pts[0] };
}

// ---- поле ----
// opts.air(x, y, z) — доп. воздух (вход из туннеля игры): > 0 внутри, без шума стен
export function buildCave(seed = 1, attempt = 0, opts = {}) {
  const P = planCave(seed, attempt), r = rng(seed * 104729 + attempt * 7 + 7), S = seed * 17 + attempt;
  const segs = [];
  for (const L of P.lines) for (let i = 0; i + 1 < L.pts.length; i++) segs.push({ a: L.pts[i], b: L.pts[i + 1], hw: L.hw, hh: L.hh, kind: 'line' });
  for (const c of P.cracks) segs.push({ a: c.from, b: c.to, hw: c.hw, hh: c.hh, kind: 'crack', step: c.step });
  for (const w of P.windows) {   // окно: сперва ровный порог на высоте окна (с верхней ступени — подтянуться), потом подъём к верхней линии
    const dx = w.to[0] - w.from[0], dz = w.to[2] - w.from[2], L = Math.hypot(dx, dz) || 1, m = [w.from[0] + dx / L * 3.5, w.from[1], w.from[2] + dz / L * 3.5];
    segs.push({ a: w.from, b: m, hw: w.hw, hh: w.hh, kind: 'window' }, { a: m, b: w.to, hw: w.hw, hh: w.hh, kind: 'window', step: V(CAVE.crack.step)[0] });   // подъём уступами, как щель
  }
  for (const [a, b] of P.farWindows) segs.push({ a, b, hw: 3.2, hh: 3.2, kind: 'far' });
  for (const s of segs) { s.x0 = Math.min(s.a[0], s.b[0]) - s.hw - 6; s.x1 = Math.max(s.a[0], s.b[0]) + s.hw + 6; s.z0 = Math.min(s.a[2], s.b[2]) - s.hw - 6; s.z1 = Math.max(s.a[2], s.b[2]) + s.hw + 6; s.y0 = Math.min(s.a[1], s.b[1]) - 4; s.y1 = Math.max(s.a[1], s.b[1]) + s.hh * 2 + 4; }
  const segAir = (s, x, y, z) => {
    const g = segInfo([x, y, z], s.a, s.b);
    let fy = g.fy;
    if (s.step) { const n = Math.max(1, Math.round(Math.abs(s.a[1] - s.b[1]) / s.step)); fy = s.a[1] + (s.b[1] - s.a[1]) * Math.min(1, Math.floor(g.t * n + 0.5) / n); }
    if (s.kind === 'line') fy += 1.1 * fbm(x / 9, 0.3, z / 9, S + 5);
    const cy = fy + s.hh * 0.55;
    return smax((Math.hypot(g.hd / s.hw, (y - cy) / s.hh) - 1) * Math.min(s.hw, s.hh), fy - y, 0.8);
  };
  const pit = P.pit;
  const pitAir = (x, y, z) => (Math.hypot((x - pit.c[0]) / pit.r[0], (y - pit.c[1]) / pit.r[1], (z - pit.c[2]) / pit.r[2]) - 1) * Math.min(pit.r[0], pit.r[2]);

  // ---- глыбы и формы ----
  const B = [], extra = [];   // extra — формы со своим полем (столбы в яме)
  const add = (tier, sz, x, y, z, ex) => { const b = makeBoulder(r, tier, sz, x, y, z, { id: B.length, ...ex }); B.push(b); return b; };
  const pts = [...P.chokes.map((c) => c.at), ...P.windows.flatMap((w) => [w.base, w.to]), ...P.cracks.flatMap((c) => [c.from, c.to]), ...P.lines.map((L) => L.ledge), P.entry];
  const nearNode = (x, y) => pts.some((q) => Math.abs(x - q[0]) < 8 && Math.abs(y - q[1]) < 4);
  const C = CAVE;
  for (const s of segs) {
    if (s.kind !== 'line') continue;
    const dx = s.b[0] - s.a[0], dz = s.b[2] - s.a[2], L = Math.hypot(dx, dz), ux = dx / L, uz = dz / L;
    for (let d = 3 + r() * 3; d < L - 2; d += R(r, V(C.fill.step))) {
      const side = r() < 0.5 ? -1 : 1, fy = s.a[1] + (s.b[1] - s.a[1]) * d / L;
      const cx = s.a[0] + ux * d, cz = s.a[2] + uz * d;
      if (nearNode(cx, fy)) continue;
      const roll = r();
      if (roll < V(C.fill.arch)) {               // арка: перемычка поперёк хода, под ней идут
        const b = add(1, 3, cx, 0, cz, { lump: 0.1 }); b.rx = 2.6; b.rz = s.hw + 2.5; b.ry = 2.2; b.yaw = Math.atan2(uz, ux); b.top = 0.9; b.y = fy + R(r, [4.2, 5.5]) + b.ry;
        continue;
      }
      if (roll < V(C.fill.arch) + V(C.fill.cornice)) {   // карниз: глыба из стены вбок, плоский низ на высоте
        const off = s.hw * 0.95, h = R(r, [3.2, 6]);
        const b = add(1, R(r, [3.5, 5]), cx - uz * side * off, 0, cz + ux * side * off, { lump: 0.08 }); b.ry *= 0.55; b.y = fy + h + b.ry * 0.5; b.flatBottom = fy + h;
        continue;
      }
      const sz = R(r, V(C.fill.size)), off = s.hw * (0.75 + r() * 0.35) + sz * 0.15;
      const b = add(1, sz, cx - uz * side * off, 0, cz + ux * side * off);
      if (r() < V(C.fill.faceted)) { b.cutK = 0.04; b.lump = 0.04; }
      b.y = fy + b.ry * (1 - 2 * (0.15 + r() * 0.2));
      if (r() < 0.55) { const c = add(2, sz * (0.4 + r() * 0.3), b.x + (r() - 0.5) * b.rx, 0, b.z + (r() - 0.5) * b.rz); c.y = b.y + b.ry * b.top + c.ry * 0.5; }
      if (r() < 0.7) { const a2 = r() * Math.PI * 2, rs = 0.8 + r() * 1.2; const c = add(3, rs, b.x + Math.cos(a2) * (b.rx + rs * 0.3), 0, b.z + Math.sin(a2) * (b.rz + rs * 0.3)); c.y = fy + c.ry * 0.1; }
    }
  }
  // завалы: гигант заклинил ход, низ на высоте лаза; осыпь по бокам
  for (const ch of P.chokes) {
    const [x, fy, z] = ch.at, ry = 4.2;
    const b = add(1, 6, x, 0, z, { lump: 0.06, cuts: [] }); b.rx = 4.8; b.ry = ry; b.rz = ch.hw + 3; b.yaw = 0.15; b.tilt = 0.05; b.top = 0.95;
    b.y = fy + ch.gap + 0.5 + ry;
    const c = add(2, 3, x + 1.5, b.y + ry * 0.8, z - 2.5); c.ry *= 0.8;
    for (let i = 0; i < 6; i++) { const side = i % 2 ? -1 : 1, rs = 1.2 + r() * 1.1; const d = add(3, rs, x + (r() - 0.5) * 8, 0, z + side * (2.2 + r() * 3.2)); d.y = fy + d.ry * 0.25; }
  }
  // окна: ступени-глыбы под ними
  for (const w of P.windows) {
    // ступени идут от основания до самого порога окна (последняя — вплотную к стене под ним)
    const dx = w.to[0] - w.from[0], dz = w.to[2] - w.from[2], dl = Math.hypot(dx, dz) || 1;
    const [bx, by, bz] = w.base, wy = w.from[1], wx = w.from[0] + dx / dl * 1.5, wz = w.from[2] + dz / dl * 1.5, n = Math.ceil((wy - by) / 1.6);
    for (let i = 1; i <= n; i++) {
      const t = i / n, top = by + (wy - by) * i / n - 0.1;
      const b = add(1, 2.2 + (n - i) * 0.4, bx + (wx - bx) * t + 1.2 * (i % 2 ? 1 : -1) * (1 - t), 0, bz + (wz - bz) * t, { cuts: [] }); b.top = 0.8; b.tilt = 0;
      b.y = top - b.ry * b.top;
    }
  }
  // столбы в яме: растут из облака (грибы и шпили)
  for (const p of P.pillars) {
    const base = pit.cloud - 25, H = p.top - base, st = R(r, [2.2, 3.4]), s = Math.floor(r() * 99);
    if (p.kind === 'mushroom') {
      extra.push({ box: [p.x - 14, p.x + 14, p.z - 14, p.z + 14], f: (x, y, z) => stemD(x, y, z, p.x, p.z, base, p.top, (t) => st * (1 - 0.35 * Math.sin(Math.PI * Math.min(1, (t - 0.6) * 2.5 + 0.5))), s) });
      const c = add(1, st * 2.2, p.x, 0, p.z, { lump: 0.1 }); c.ry = st * 0.9; c.top = 0.9; c.y = p.top + c.ry * 0.3;
    } else {
      extra.push({ box: [p.x - 10, p.x + 10, p.z - 10, p.z + 10], f: (x, y, z) => stemD(x, y, z, p.x + 0.8 * Math.sin(y * 0.15), p.z, base, p.top + 8, (t) => (st + 1.5) * Math.pow(1 - t, 0.8) + 0.3, s) });
    }
  }

  const CB = 8, buck = new Map();
  for (const b of B) {
    b.br = Math.max(b.rx, b.ry, b.rz) * (1 + b.lump) + 3;
    for (let i = Math.floor((b.x - b.br) / CB); i <= Math.floor((b.x + b.br) / CB); i++)
      for (let j = Math.floor((b.z - b.br) / CB); j <= Math.floor((b.z + b.br) / CB); j++) { const k = i * 1000 + j; if (!buck.has(k)) buck.set(k, []); buck.get(k).push(b); }
  }
  const field = (x0, y, z0, out) => {
    const x = x0 + 1.2 * n3(x0 / 12, y / 12, z0 / 12, S + 21), z = z0 + 1.2 * n3(x0 / 12, y / 12, z0 / 12, S + 22);
    let air = pitAir(x, y, z);
    let quiet = 0;   // у окна шум стен почти гасим: иначе он ломает уступы подъёма (выше подтягивания)
    for (const s of segs) {
      if (x < s.x0 || x > s.x1 || z < s.z0 || z > s.z1 || y < s.y0 - 6 || y > s.y1 + 6) continue;
      air = smin(air, segAir(s, x, y, z), s.kind === 'line' ? 3 : 1.2);
      if (s.kind === 'window') quiet = Math.max(quiet, Math.min(1, Math.max(0, 1 - (segInfo([x, y, z], s.a, s.b).hd - s.hw) / 3)));
    }
    air += V(C.wall.amp) * fbm(x / V(C.wall.len), y / V(C.wall.len), z / V(C.wall.len), S + 3) * (1 - 0.8 * quiet);
    if (opts.air) { const ta = opts.air(x0, y, z0); if (ta > -8) air = smin(air, -ta, 2); }   // air тут < 0 в воздухе
    let d = -air, who = -1, best = d;
    for (const e of extra) if (x > e.box[0] && x < e.box[1] && z > e.box[2] && z < e.box[3]) d = smin(d, e.f(x, y, z), 2);
    const list = buck.get(Math.floor(x / CB) * 1000 + Math.floor(z / CB));
    if (list) for (const b of list) {
      if (Math.abs(y - b.y) > b.br) continue;
      let db = boulderD(b, x, y, z);
      if (b.flatBottom !== undefined) db = smax(db, b.flatBottom - y, 0.4);
      if (db < best) { best = db; who = b.id; }
      d = smin(d, db, b.tier === 3 ? 0.7 : b.tier === 2 ? 1.3 : 2.2);
    }
    if (out) out.who = who;
    return d;
  };
  const ys = P.lines.map((L) => L.y), xa = V(C.area.x);
  const bounds = { x: [xa[0] - 6, pit.c[0] + pit.r[0] + 16], y: [pit.cloud - 8, Math.max(...ys) + 18], z: [-48, 48] };
  const floorAt = (x, z) => { let best = 0, bd = 1e9; for (const s of segs) if (s.kind === 'line') { const g = segInfo([x, 0, z], s.a, s.b); if (g.hd < bd) { bd = g.hd; best = g.fy; } } return best; };
  return { seed, field, boulders: B, bounds, plan: P, NET: { pit: P.pit }, HX: 70, HY: 10, HZ: 44, floorH: floorAt };
}

// узлы, которые должны проходиться пешком от входа
export function caveNodes(P) {
  const n = [];
  P.chokes.forEach((c, i) => n.push({ name: `завал ${i + 1}`, p: [c.at[0] + 8, c.at[1], c.at[2]] }));
  P.cracks.forEach((c, i) => n.push({ name: `низ щели ${i + 1}`, p: c.to }));
  P.windows.forEach((w, i) => n.push({ name: `окно ${i + 1}`, p: w.from }));
  P.lines.forEach((L, i) => n.push({ name: `край ямы, линия ${i + 1}`, p: L.ledge }));
  return n;
}
export function reachNodes(M, C, nodes) {
  const { nx, ny, cell, b } = M.grid;
  return nodes.map((nd) => {
    const p = nd.p, i0 = Math.round((p[0] - b.x[0]) / cell), j0 = Math.round((p[1] - b.y[0]) / cell), k0 = Math.round((p[2] - b.z[0]) / cell), Rr = Math.ceil(3 / cell);
    let ok = false;
    for (let k = k0 - Rr; k <= k0 + Rr && !ok; k++) for (let j = j0 - Rr; j <= j0 + 2 * Rr && !ok; j++) for (let i = i0 - Rr; i <= i0 + Rr; i++) { if (C.seen[(k * ny + j) * nx + i]) { ok = true; break; } }
    return { ...nd, ok };
  });
}

// собрать пещеру по seed: попытки, пока все узлы не проходятся пешком (не больше tries)
export function buildValidCave(seed, cell, meshFused, walkCheck, tries = 6, opts = {}) {
  let last = null;
  for (let at = 0; at < tries; at++) {
    const W = buildCave(seed, at, opts), M = meshFused(W, cell), P = W.plan;
    const C = walkCheck(W, M, [P.entry[0] + 2, P.entry[2]]), nodes = reachNodes(M, C, caveNodes(P));
    last = { W, M, C, nodes, attempt: at };
    if (nodes.every((n) => n.ok)) return last;
  }
  return last;
}
