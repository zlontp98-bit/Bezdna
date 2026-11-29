// Генератор камеры-ствола (тип Shaft) для шахт Bezdna.
// Своя реализация по docs/peak-research/09-arhitektura-generatora.md и 13-tretiy-zahod.md:
//   1) оболочка ствола  2) маршрут вниз  3) посадочные плиты под маршрутом
//   4) «броски» с оси ствола: луч наружу до стены или прошлой плиты, плита врастает в найденное
//   5) детали (кристаллы в швах)  6) проверка проходимости по вокселям + починка.
// Без зависимостей: работает и в браузере, и в Node (для тестов).

export const H = 1.6;                 // рост героя, м
export const MOVE = { STEP: 0.5, MANTLE: 1.9, DROP: 6, JUMP_GAP: 2.5 };
const TAU = Math.PI * 2;

// ---- случайные числа: свой поток на каждый этап (в отличие от PEAK, где поток общий) ----
function mulberry32(a) {
  return function () {
    a = (a + 0x6d2b79f5) >>> 0; let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hashStr(seed, s) {
  let h = (seed ^ 0x9e3779b9) >>> 0;
  for (let i = 0; i < s.length; i++) { h = Math.imul(h ^ s.charCodeAt(i), 2654435761) >>> 0; h ^= h >>> 15; }
  return h >>> 0;
}
export const stream = (seed, name) => mulberry32(hashStr(seed, name));
const lognorm = (r, m, s) => m * Math.exp(s * Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(TAU * r()));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ---- параметры по умолчанию (в ростах героя, пересчитываются в метры) ----
export const DEFAULTS = {
  height: 40 * H,       // высота ствола
  radius: 8.5 * H,      // средний радиус стены
  throws: 220,          // сколько бросков с оси
  openCore: 0.42,       // доля радиуса у оси, куда массы не заходят (пустая середина ствола)
  voxel: 0.5,
  shelfL: [3 * H, 7 * H], ribL: [4 * H, 9 * H],
};

export function generateShaft(seed = 1, opt = {}) {
  const P = { ...DEFAULTS, ...opt };
  for (let attempt = 0; attempt < 6; attempt++) {
    const g = build(seed + attempt * 1013, P);
    if (g.report.ok) return { ...g, seed, attempt };
    if (attempt === 5) return { ...g, seed, attempt };
  }
}

function build(seed, P) {
  const V = P.voxel, R0 = P.radius, HT = P.height;
  const NX = Math.ceil((R0 * 2 + 12) / V), NZ = NX, NY = Math.ceil((HT + 4) / V);
  const ox = -NX * V / 2, oz = -NZ * V / 2;           // начало сетки
  const grid = new Uint8Array(NX * NY * NZ);           // 0 пусто, 1 стена, 2 плита
  const id = (i, j, k) => i + NX * (k + NZ * j);

  // 1) оболочка: радиус стены зависит от высоты и угла, ось слегка гуляет
  const rw = stream(seed, 'wall');
  const ph = [rw() * TAU, rw() * TAU, rw() * TAU, rw() * TAU];
  const tilt = [(rw() - 0.5) * 3, (rw() - 0.5) * 3];
  const axis = (y) => [tilt[0] * Math.sin(y / HT * Math.PI + ph[0]), tilt[1] * Math.sin(y / HT * Math.PI * 1.3 + ph[1])];
  const wallR = (y, a) => R0 + 2.2 * Math.sin(a * 2 + y * 0.09 + ph[2]) + 1.4 * Math.sin(a * 5 - y * 0.21 + ph[3]) + 1.6 * Math.sin(y * 0.05 + ph[0]);
  for (let j = 0; j < NY; j++) {
    const y = j * V, [ax, az] = axis(y);
    for (let k = 0; k < NZ; k++) for (let i = 0; i < NX; i++) {
      const x = ox + (i + 0.5) * V - ax, z = oz + (k + 0.5) * V - az;
      if (Math.hypot(x, z) > wallR(y, Math.atan2(z, x)) || j < 2) grid[id(i, j, k)] = 1;
    }
  }
  const cell = (x, y, z) => {
    const i = Math.floor((x - ox) / V), j = Math.floor(y / V), k = Math.floor((z - oz) / V);
    if (i < 0 || k < 0 || j < 0 || i >= NX || k >= NZ || j >= NY) return 1;
    return grid[id(i, j, k)];
  };

  // 2) маршрут: спираль вниз со сменой направления, спуски 1–4 м, иногда подъём
  const rr = stream(seed, 'route');
  const route = [];
  let a = rr() * TAU, y = HT - 2, dir = rr() < 0.5 ? 1 : -1, sinceTurn = 0;
  while (y > 1.5) {
    const [ax, az] = axis(y), R = wallR(y, a), inset = 2.2 + rr() * 1.6;
    route.push({ x: ax + Math.cos(a) * (R - inset), y, z: az + Math.sin(a) * (R - inset), a, inset });
    const up = route.length > 3 && rr() < 0.12;              // редкий подъём: путь не только вниз
    y -= up ? -(0.8 + rr() * 0.9) : 1.2 + rr() * 2.6;
    a += dir * (3.6 + rr() * 2.4) / R;                       // шаг 3.6–6 м по дуге
    if (++sinceTurn > 4 && rr() < 0.25) { dir = -dir; sinceTurn = 0; a += dir * 0.4; }
  }
  route.push({ x: axis(1)[0], y: 1, z: axis(1)[1], a, inset: R0, bottom: true });

  // капсулы прохода: между соседними узлами место для героя должно оставаться пустым
  const caps = [];
  for (let n = 0; n + 1 < route.length; n++) caps.push([route[n], route[n + 1]]);
  function inCapsule(x, y, z) {
    for (const [p, q] of caps) {
      const dx = q.x - p.x, dz = q.z - p.z, L2 = dx * dx + dz * dz || 1;
      let t = ((x - p.x) * dx + (z - p.z) * dz) / L2; t = clamp(t, 0, 1);
      const cx = p.x + dx * t, cz = p.z + dz * t, fy = Math.max(p.y, q.y * t + p.y * (1 - t));
      if (Math.hypot(x - cx, z - cz) < 1.1 && y > fy + 0.05 && y < fy + 1.45 * H) return true;
    }
    return false;
  }

  // ---- плита: ориентированная коробка с фасками; вокселизация ----
  const slabs = [];
  function makeSlab(kind, cx, cy, cz, ux, uz, L, Wd, T, pitch, stage) {
    return { kind, c: [cx, cy, cz], u: [ux, uz], L, W: Wd, T, pitch, stage };
  }
  function slabCells(s) {
    const out = []; const [cx, cy, cz] = s.c, [ux, uz] = s.u, vx = -uz, vz = ux;
    const cp = Math.cos(s.pitch), sp = Math.sin(s.pitch), rad = Math.hypot(s.L, s.W, s.T) / 2 + V;
    for (let yy = cy - rad; yy <= cy + rad; yy += V) for (let zz = cz - rad; zz <= cz + rad; zz += V) for (let xx = cx - rad; xx <= cx + rad; xx += V) {
      const dx = xx - cx, dy = yy - cy, dz = zz - cz;
      let al = dx * ux + dz * uz; const ac = dx * vx + dz * vz; let up = dy;
      const al2 = al * cp + up * sp; up = -al * sp + up * cp; al = al2;
      const wide = s.kind === 'rib' ? up : ac, thick = s.kind === 'rib' ? ac : up;
      if (Math.abs(al) > s.L / 2 || Math.abs(wide) > s.W / 2 || Math.abs(thick) > s.T / 2) continue;
      if (Math.abs(al) / (s.L / 2) + Math.abs(wide) / (s.W / 2) * 0.6 > 1.38) continue;   // скол углов
      out.push([xx, yy, zz]);
    }
    return out;
  }
  function place(s, cells) {
    for (const [x, yy, z] of cells) {
      const i = Math.floor((x - ox) / V), j = Math.floor(yy / V), k = Math.floor((z - oz) / V);
      if (i >= 0 && j >= 0 && k >= 0 && i < NX && j < NY && k < NZ && !grid[id(i, j, k)]) grid[id(i, j, k)] = 2;
    }
    slabs.push(s);
  }

  // 3) посадочные плиты под каждым узлом маршрута: корень в стене, верх = высота узла
  const rl = stream(seed, 'landing');
  for (const p of route) {
    if (p.bottom) continue;
    const ux = Math.cos(p.a), uz = Math.sin(p.a);
    const L = p.inset + 1.6 + (p.inset + 1.6) * (0.35 + rl() * 0.15);       // от стены за узел + корень
    const T = clamp(lognorm(rl, 1.0 * H, 0.3), 0.7 * H, 1.6 * H), Wd = clamp(2.2 * H + rl() * 1.6 * H, 2.2 * H, 4 * H);
    const R = wallR(p.y, p.a), [ax, az] = axis(p.y), wallX = ax + ux * R, wallZ = az + uz * R;
    const cx = wallX - ux * (L / 2 - (L - p.inset - 1.6)), cz = wallZ - uz * (L / 2 - (L - p.inset - 1.6));
    const s = makeSlab('shelf', cx, p.y - T / 2, cz, ux, uz, L, Wd, T, (rl() - 0.5) * 0.08, 'landing');
    place(s, slabCells(s));
  }

  // 4) броски с оси ствола (как линейный спаунер): луч наружу до первой твёрдой клетки
  const rm = stream(seed, 'masses');
  let rejRoute = 0, rejFloat = 0, rejHead = 0, rejCore = 0;
  for (let n = 0; n < P.throws; n++) {
    const yy = 3 + rm() * (HT - 6), a2 = rm() * TAU, ux = Math.cos(a2), uz = Math.sin(a2), [ax, az] = axis(yy);
    let r = 0; while (r < R0 + 6 && !cell(ax + ux * r, yy, az + uz * r)) r += V * 0.5;
    const hx = ax + ux * r, hz = az + uz * r;
    const kind = rm() < 0.62 ? 'shelf' : 'rib';
    const Lr = kind === 'shelf' ? P.shelfL : P.ribL;
    const L = clamp(lognorm(rm, (Lr[0] + Lr[1]) / 2, 0.4), Lr[0], Lr[1]);
    const Wd = L * (0.45 + rm() * 0.4), T = clamp(lognorm(rm, 1.1 * H, 0.35), 0.6 * H, 1.8 * H);
    const root = L * (0.35 + rm() * 0.2);                    // насколько врастает в найденное
    const pitch = kind === 'shelf' ? (rm() - 0.5) * 0.45 : (rm() - 0.5) * 1.3;
    const s = makeSlab(kind, hx - ux * (L / 2 - root), yy, hz - uz * (L / 2 - root), ux, uz, L, Wd, T, pitch, 'mass');
    const tip = Math.hypot(s.c[0] - ux * L / 2 - ax, s.c[2] - uz * L / 2 - az);   // конец плиты, ближний к оси
    if (tip < P.openCore * R0) { rejCore++; continue; }       // середина ствола остаётся пустой: видно вниз, в бездну
    const cells = slabCells(s); let touch = 0, hit = false;
    for (const [x, y2, z] of cells) { if (cell(x, y2, z)) touch++; if (!hit && inCapsule(x, y2, z)) hit = true; }
    if (hit) { rejRoute++; continue; }
    if (touch < cells.length * 0.12) { rejFloat++; continue; }   // «парящий» камень
    if (kind === 'shelf') {                                    // над полкой 2 H свободно, иначе это щель-ловушка
      let blocked = false; for (let h = s.T / 2 + V; h < s.T / 2 + 2 * H; h += V) if (cell(s.c[0], s.c[1] + h, s.c[2]) === 2) { blocked = true; break; }
      if (blocked) { rejHead++; continue; }
    }
    place(s, cells);
  }

  // 5) детали: кристаллы на боковых гранях плит у маршрута (ориентиры в темноте)
  const rd = stream(seed, 'details');
  const crystals = [];
  for (const s of slabs) {
    if (rd() > (s.stage === 'landing' ? 0.55 : 0.25)) continue;
    const side = rd() < 0.5 ? 1 : -1, vx = -s.u[1], vz = s.u[0];
    const t = (rd() - 0.5) * s.L * 0.6;
    crystals.push({ x: s.c[0] + s.u[0] * t + vx * side * s.W * 0.5, y: s.c[1] - s.T * 0.2, z: s.c[2] + s.u[1] * t + vz * side * s.W * 0.5,
      nx: vx * side, nz: vz * side, size: 0.5 + rd() * 0.9, hue: rd() });
  }

  // 6) проверка: где можно стоять, куда можно дойти от входа
  const report = validate();
  function validate() {
    const HEAD = Math.ceil(1.4 * H / V);
    const stand = new Uint8Array(NX * NY * NZ);
    for (let j = 1; j < NY - HEAD; j++) for (let k = 1; k < NZ - 1; k++) for (let i = 1; i < NX - 1; i++) {
      if (grid[id(i, j, k)] || !grid[id(i, j - 1, k)]) continue;
      let ok = true; for (let h = 1; h < HEAD; h++) if (grid[id(i, j + h, k)]) { ok = false; break; }
      if (ok) stand[id(i, j, k)] = 1;
    }
    const UP = Math.round(MOVE.MANTLE / V), DOWN = Math.round(MOVE.DROP / V);
    const near = (p) => { let best = -1, bd = 1e9; const pj = Math.round(p.y / V);
      for (let j = Math.max(1, pj - 6); j < Math.min(NY, pj + 6); j++) for (let k = 0; k < NZ; k++) for (let i = 0; i < NX; i++) { const c = id(i, j, k); if (!stand[c]) continue;
        const d = Math.hypot(ox + (i + .5) * V - p.x, j * V - p.y, oz + (k + .5) * V - p.z); if (d < bd) { bd = d; best = c; } } return [best, bd]; };
    const [s0] = near(route[0]);
    // поиск пути с ценой: спуск больше 2,5 м и перелезание дороже ходьбы, чтобы бот шёл как игрок, а не прыгал вниз
    const prev = new Int32Array(NX * NY * NZ).fill(-2), cost = new Float32Array(NX * NY * NZ).fill(Infinity);
    const heap = [], push = (c, d) => { heap.push([d, c]); let i = heap.length - 1; while (i > 0) { const pa = (i - 1) >> 1; if (heap[pa][0] <= heap[i][0]) break; [heap[pa], heap[i]] = [heap[i], heap[pa]]; i = pa; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i;
      if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
    if (s0 >= 0) {
      prev[s0] = -1; cost[s0] = 0; push(s0, 0);
      while (heap.length) { const [d, c] = pop(); if (d > cost[c]) continue; const i = c % NX, k = Math.floor(c / NX) % NZ, j = Math.floor(c / (NX * NZ));
        for (const [di, dk] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const i2 = i + di, k2 = k + dk;
          for (let dj = -DOWN; dj <= UP; dj++) { const j2 = j + dj; if (j2 < 1 || j2 >= NY) continue; const n = id(i2, j2, k2); if (!stand[n]) continue;
            let ok = true; const top = Math.max(j, j2) + HEAD - 1; for (let jj = j2; jj <= top; jj++) if (grid[id(i2, jj, k2)]) { ok = false; break; } if (!ok) continue;
            const dm = -dj * V, step = dj * V > MOVE.STEP ? 1.5 + dj * V : dm > 2.5 ? 2 + dm * 2 : 1;
            const nd = d + step; if (nd < cost[n]) { cost[n] = nd; prev[n] = c; push(n, nd); } } } }
    }
    let total = 0, reach = 0, lowest = 1e9, bottomCell = -1;
    for (let c = 0; c < stand.length; c++) if (stand[c]) { total++; if (prev[c] !== -2) { reach++; const yv = Math.floor(c / (NX * NZ)) * V; if (yv < lowest) { lowest = yv; bottomCell = c; } } }
    const path = [];
    for (let c = bottomCell; c >= 0; c = prev[c]) path.push([ox + (c % NX + .5) * V, Math.floor(c / (NX * NZ)) * V, oz + (Math.floor(c / NX) % NZ + .5) * V]);
    path.reverse();
    let maxDrop = 0; for (let n = 1; n < path.length; n++) maxDrop = Math.max(maxDrop, path[n - 1][1] - path[n][1]);
    let nodesReached = 0; for (const p of route) { const [c, d] = near(p); if (c >= 0 && d < 2.5 && prev[c] !== -2) nodesReached++; }
    return { ok: lowest < 3, standCells: total, reachable: reach, reachRatio: +(reach / Math.max(1, total)).toFixed(2), lowest: +lowest.toFixed(1),
      nodes: route.length, nodesReached, maxDrop: +maxDrop.toFixed(1), path };
  }

  return {
    params: { R0, HT, V, ph, tilt }, axis, wallR, route, slabs, crystals, report,
    stats: { slabs: slabs.length, landings: slabs.filter((s) => s.stage === 'landing').length, rejRoute, rejFloat, rejHead, rejCore },
    grid: { data: grid, NX, NY, NZ, ox, oz, V },
  };
}
