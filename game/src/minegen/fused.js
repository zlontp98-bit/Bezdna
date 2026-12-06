// СЛИТНЫЙ РЕЛЬЕФ: земля, стены и глыбы — одно поле расстояний (SDF), без швов.
// Отрицательное значение — порода, положительное — воздух.
// Глыбы растут из земли (мягкое слияние smin), лежат одна на другой, между ними — проходы.
// Числа берутся из FUSED в codex.js. Работает и в браузере, и в node (для проверок).
import { FUSED, HERO } from './codex.js';

const V = (o) => o.v;

// ---- случайные числа и шум ----
export function rng(seed) { let s = (seed >>> 0) || 1; return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function h3(i, j, k, s) { let n = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(k, 2147483647 & 0x5bd1e995) + Math.imul(s, 1442695041)) | 0; n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296 * 2 - 1; }
export function n3(x, y, z, s = 0) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), fx = x - i, fy = y - j, fz = z - k;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), w = fz * fz * (3 - 2 * fz);
  const L = (a, b, t) => a + (b - a) * t;
  return L(L(L(h3(i, j, k, s), h3(i + 1, j, k, s), u), L(h3(i, j + 1, k, s), h3(i + 1, j + 1, k, s), u), v),
           L(L(h3(i, j, k + 1, s), h3(i + 1, j, k + 1, s), u), L(h3(i, j + 1, k + 1, s), h3(i + 1, j + 1, k + 1, s), u), v), w);
}
export const fbm = (x, y, z, s) => n3(x, y, z, s) * 0.62 + n3(x * 2.03, y * 2.03, z * 2.03, s + 7) * 0.27 + n3(x * 4.1, y * 4.1, z * 4.1, s + 13) * 0.11;
export const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
export const smax = (a, b, k) => -smin(-a, -b, k);
const R = (r, a) => a[0] + (a[1] - a[0]) * r();

// ---- одна глыба: эллипсоид, комки, срезанный верх, сколы ----
export function makeBoulder(r, tier, sz, x, y, z, extra = {}) {
  const F = FUSED;
  const rx = sz * R(r, V(F.boulder.aspectX)), rz = sz * R(r, V(F.boulder.aspectZ)), ry = sz * R(r, V(F.boulder.aspectY));
  const cuts = [], n = Math.round(R(r, V(F.boulder.cuts)));
  // сколы: несколько плоскостей срезают бока — камень, а не капля (широкие грани, как у валунов PEAK)
  for (let i = 0; i < n; i++) {
    const a = r() * Math.PI * 2, e = (r() - 0.35) * 1.1, nx = Math.cos(a) * Math.cos(e), ny = Math.sin(e), nz = Math.sin(a) * Math.cos(e);
    cuts.push([nx, ny, nz, Math.hypot(rx * nx, ry * ny, rz * nz) * R(r, V(F.boulder.cutDepth))]);
  }
  return { tier, x, y, z, rx, ry, rz, yaw: r() * Math.PI, tilt: (r() - 0.5) * V(F.boulder.tilt) * Math.PI / 180,
    top: R(r, V(F.boulder.topCut)), lump: V(F.boulder.lump), id: 0, cuts, ...extra };
}
export function boulderD(b, x, y, z) {
  let dx = x - b.x, dy = y - b.y, dz = z - b.z;
  const c = Math.cos(b.yaw), s = Math.sin(b.yaw); let lx = dx * c + dz * s, lz = -dx * s + dz * c;
  const ct = Math.cos(b.tilt), st = Math.sin(b.tilt); let ly = dy * ct - lx * st; lx = lx * ct + dy * st;
  if (b.shape === 'pipe') {   // (06.12) гладкий скат-«рампа»: вогнутая дуга от пола (полого) к уступу (отвесно)
    const R = b.R, u = -lx, h = dy, w = Math.abs(lz) - b.W / 2;
    return smax(Math.max(R - Math.hypot(u - R, h - R), u - R, h - R), w, 1.5);
  }
  if (b.col && ly < 0) ly = 0;                                    // столб вниз (гладкий скат): под куполом нет пустоты
  const k0 = Math.hypot(lx / b.rx, ly / b.ry, lz / b.rz), k1 = Math.hypot(lx / (b.rx * b.rx), ly / (b.ry * b.ry), lz / (b.rz * b.rz));
  let d = k0 * (k0 - 1) / (k1 || 1e-6);                          // приближённое расстояние до эллипсоида
  const m = Math.min(b.rx, b.ry, b.rz), w = m * 0.75;
  d += b.lump * m * fbm(x / w, y / w, z / w, b.id * 3 + 5);       // комковатость: не яйцо, а камень
  d = smax(d, ly - b.ry * b.top, m * 0.3);                       // срезанный верх — на нём стоят
  for (const c2 of b.cuts) d = smax(d, lx * c2[0] + ly * c2[1] + lz * c2[2] - c2[3], m * (b.cutK ?? 0.12));
  return d;
}

// ---- сборка мира ----
export function buildFused(seed = 1, opt = {}) {
  const r = rng(seed * 7919 + 13), F = FUSED, S = seed * 31;
  const [HX, HY, HZ] = V(F.cave.half);                 // полуразмеры пещеры, м
  const wallA = V(F.cave.wallAmp), wallL = V(F.cave.wallLen);
  const flA = V(F.floor.amp), flL = V(F.floor.len), flBase = V(F.floor.base);
  // пол: крупные бугры (высота над низом пещеры)
  const floorH = (x, z) => flBase + flA * (fbm(x / flL, 0.5, z / flL, S + 1) + 0.35) + 0.25 * flA * n3(x / (flL * 0.35), 3.3, z / (flL * 0.35), S + 2);
  // воздух пещеры: скруглённый ящик, стены «дышат» шумом (выпирают и уходят)
  const caveAir = (x, y, z) => {
    const qx = Math.abs(x) - HX, qy = Math.abs(y - HY) - HY, qz = Math.abs(z) - HZ;
    const box = Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0);
    return box + wallA * fbm(x / wallL, y / wallL, z / wallL, S + 3) + 0.3 * wallA * n3(x / (wallL * 0.33), y / (wallL * 0.33), z / (wallL * 0.33), S + 4);
  };

  // глыбы: эллипсоид с комковатым шумом, срезанным верхом (площадка) и поворотом
  const B = [];
  const gap = V(F.passage.min), kFloor = V(F.blend.floor), kRock = V(F.blend.rock);
  const surfR = (b, dx, dz) => { // горизонтальный «радиус» глыбы в направлении (dx,dz)
    const c = Math.cos(b.yaw), s = Math.sin(b.yaw), lx = dx * c + dz * s, lz = -dx * s + dz * c, L = Math.hypot(lx, lz) || 1;
    return 1 / Math.hypot(lx / L / b.rx, lz / L / b.rz);
  };
  // проход или слияние: соседи либо срастаются заметно, либо между ними щель ≥ проход
  const fits = (nb) => {
    for (const b of B) {
      if (b.tier !== nb.tier && nb.parent === b) continue;
      const dx = nb.x - b.x, dz = nb.z - b.z, d = Math.hypot(dx, dz);
      if (Math.abs(nb.y - b.y) > (nb.ry + b.ry) * 1.1) continue;
      const g = d - surfR(b, dx, dz) - surfR(nb, -dx, -dz);
      if (g > -V(F.passage.fuseDepth) && g < gap) return false;   // ни то ни сё: узкая щель — запрещено
      if (g < -V(F.passage.fuseMax) * Math.min(b.rx, b.rz, nb.rx, nb.rz) && nb.parent !== b) return false;   // слишком глубоко — капля
    }
    return true;
  };
  const make = (tier, sz, x, z, y, extra = {}) => makeBoulder(r, tier, sz, x, y, z, { id: B.length, ...extra });
  // ярус 1 — гиганты, растут из пола
  let tries = 0;
  const n1 = Math.round(R(r, V(F.giant.count)));
  while (B.filter((b) => b.tier === 1).length < n1 && tries++ < 4000) {
    const sz = R(r, V(F.giant.size));
    let x = (r() * 2 - 1) * (HX - sz * 0.3), z = (r() * 2 - 1) * (HZ - sz * 0.2);
    const b = make(1, sz, 0, 0, 0), g1 = B.filter((o) => o.tier === 1);
    // чаще ставим рядом с уже стоящей: либо срастается с ней, либо оставляет ровно проход
    if (g1.length && r() < V(F.giant.cluster)) {
      const p = g1[Math.floor(r() * g1.length)], a = r() * Math.PI * 2, dx = Math.cos(a), dz = Math.sin(a);
      const want = r() < V(F.giant.fuseShare) ? -R(r, [V(F.passage.fuseDepth), V(F.passage.fuseMax) * Math.min(p.rx, p.rz, b.rx, b.rz)]) : R(r, [gap, gap + 3]);
      b.x = 0; b.z = 0; const d = surfR(p, dx, dz) + surfR(b, -dx, -dz) + want;
      x = p.x + dx * d; z = p.z + dz * d;
      if (Math.abs(x) > HX + 2 || Math.abs(z) > HZ + 2) continue;
    }
    if (Math.abs(x) > HX - 6 && Math.abs(z) < 7) continue;        // входы с торцов свободны
    b.x = x; b.z = z;
    b.y = floorH(x, z) + b.ry * (1 - 2 * R(r, V(F.giant.sink)));    // утоплен в пол на долю высоты
    if (fits(b)) B.push(b);
  }
  // ярус 1б — глыбы из стен: центр в стене, наружу торчит часть
  tries = 0;
  const nw = Math.round(R(r, V(F.wallBoulder.count)));
  while (B.filter((b) => b.tier === 1.5).length < nw && tries++ < 1500) {
    const sz = R(r, V(F.wallBoulder.size)), side = r() < 0.5 ? -1 : 1, x = (r() * 2 - 1) * (HX - 8);
    const b = make(1.5, sz, x, side * (HZ + sz * (0.15 - R(r, V(F.wallBoulder.out)) + 0.5)), 0);
    b.y = floorH(x, b.z) + r() * HY * 0.9;
    if (fits(b)) B.push(b);
  }
  // ярус 2 — «глыба на глыбе»: сидит на верхушке родителя, вдавлена в него
  for (const p of B.slice()) {
    if (r() > V(F.stack.chance)) continue;
    const k = Math.round(R(r, V(F.stack.count)));
    for (let i = 0; i < k; i++) {
      const sz = Math.max(p.rx, p.rz) * R(r, V(F.stack.size)), a = r() * Math.PI * 2, o = R(r, [0.3, 0.85]);
      const x = p.x + Math.cos(a) * p.rx * o, z = p.z + Math.sin(a) * p.rz * o;
      const b = make(2, sz, x, z, 0, { parent: p });
      b.y = p.y + p.ry * (p.top + 0.02) + b.ry * (1 - 2 * R(r, V(F.stack.sink)));
      if (b.y + b.ry < 2 * HY - 2.5 && fits(b)) B.push(b);
    }
  }
  // ярус 3 — осыпь у подножий: мелкие глыбы, наполовину в земле
  const nr = Math.round(R(r, V(F.rubble.count)));
  for (let i = 0, t = 0; i < nr && t < 600; t++) {
    const p = B[Math.floor(r() * B.length)], a = r() * Math.PI * 2;
    const sz = R(r, V(F.rubble.size)), x = p.x + Math.cos(a) * (p.rx + sz * 0.3), z = p.z + Math.sin(a) * (p.rz + sz * 0.3);
    if (Math.abs(z) > HZ + 2 || Math.abs(x) > HX + 2) continue;
    const b = make(3, sz, x, z, 0);
    b.y = floorH(x, z) + b.ry * (1 - 2 * R(r, V(F.rubble.sink)));
    B.push(b); i++;
  }

  // корзины по XZ, чтобы не считать все глыбы в каждой точке
  const CB = 8, pad = kFloor + 2, buck = new Map();
  for (const b of B) {
    b.br = Math.max(b.rx, b.ry, b.rz) * (1 + b.lump) + pad;
    for (let i = Math.floor((b.x - b.br) / CB); i <= Math.floor((b.x + b.br) / CB); i++)
      for (let j = Math.floor((b.z - b.br) / CB); j <= Math.floor((b.z + b.br) / CB); j++) {
        const key = i * 1000 + j; if (!buck.has(key)) buck.set(key, []); buck.get(key).push(b);
      }
  }
  const warpA = V(F.warp.amp), warpL = V(F.warp.len);
  // главное поле: < 0 — порода
  const field = (x0, y, z0, out) => {
    // общий изгиб пространства: прямые линии исчезают
    const x = x0 + warpA * n3(x0 / warpL, y / warpL, z0 / warpL, S + 21), z = z0 + warpA * n3(x0 / warpL, y / warpL, z0 / warpL, S + 22);
    let d = Math.min(-caveAir(x, y, z), (y - floorH(x, z)) * 0.8), who = -1, best = d;
    const list = buck.get(Math.floor(x / CB) * 1000 + Math.floor(z / CB));
    if (list) for (const b of list) {
      if (Math.abs(y - b.y) > b.br) continue;
      const db = boulderD(b, x, y, z);
      if (db < best) { best = db; who = b.id; }
      d = smin(d, db, b.tier === 3 ? kRock * 0.5 : b.tier === 2 ? kRock : kFloor);
    }
    if (out) out.who = who;
    return d;
  };
  const bounds = { x: [-HX - 6, HX + 6], y: [-2, 2 * HY + 6], z: [-HZ - 6, HZ + 6] };
  return { seed, field, floorH, boulders: B, bounds, HX, HY, HZ };
}

// ---- сетка поверхности (surface nets); нормали — по градиенту поля ----
export function meshFused(W, cell = V(FUSED.mesh.cell)) {
  const { bounds: b, field } = W;
  const nx = Math.ceil((b.x[1] - b.x[0]) / cell) + 1, ny = Math.ceil((b.y[1] - b.y[0]) / cell) + 1, nz = Math.ceil((b.z[1] - b.z[0]) / cell) + 1;
  const val = new Float32Array(nx * ny * nz), I = (i, j, k) => (k * ny + j) * nx + i;
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++)
    val[I(i, j, k)] = field(b.x[0] + i * cell, b.y[0] + j * cell, b.z[0] + k * cell);
  const vid = new Int32Array(nx * ny * nz).fill(-1), pos = [], who = [], idx = [], o = {};
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let neg = 0; for (let c = 0; c < 8; c++) if (val[I(i + (c & 1), j + ((c >> 1) & 1), k + (c >> 2))] < 0) neg++;
    if (neg === 0 || neg === 8) continue;
    let sx = 0, sy = 0, sz = 0, cnt = 0;
    for (let a = 0; a < 12; a++) {
      const ax = a >> 2, o1 = a & 1, o2 = (a >> 1) & 1;
      const p0 = ax === 0 ? [i, j + o1, k + o2] : ax === 1 ? [i + o1, j, k + o2] : [i + o1, j + o2, k];
      const p1 = [p0[0] + (ax === 0), p0[1] + (ax === 1), p0[2] + (ax === 2)];
      const v0 = val[I(...p0)], v1 = val[I(...p1)];
      if ((v0 < 0) === (v1 < 0)) continue;
      const f = v0 / (v0 - v1); sx += p0[0] + (p1[0] - p0[0]) * f; sy += p0[1] + (p1[1] - p0[1]) * f; sz += p0[2] + (p1[2] - p0[2]) * f; cnt++;
    }
    vid[I(i, j, k)] = pos.length / 3;
    const px = b.x[0] + sx / cnt * cell, py = b.y[0] + sy / cnt * cell, pz = b.z[0] + sz / cnt * cell;
    pos.push(px, py, pz); field(px, py, pz, o); who.push(o.who);
  }
  const q = (a, bb, c, d, flip) => { if (a < 0 || bb < 0 || c < 0 || d < 0) return; if (flip) idx.push(a, c, bb, a, d, c); else idx.push(a, bb, c, a, c, d); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const v0 = val[I(i, j, k)], s0 = v0 < 0;
    if ((val[I(i + 1, j, k)] < 0) !== s0) q(vid[I(i, j - 1, k - 1)], vid[I(i, j, k - 1)], vid[I(i, j, k)], vid[I(i, j - 1, k)], !s0);
    if ((val[I(i, j + 1, k)] < 0) !== s0) q(vid[I(i - 1, j, k - 1)], vid[I(i - 1, j, k)], vid[I(i, j, k)], vid[I(i, j, k - 1)], !s0);
    if ((val[I(i, j, k + 1)] < 0) !== s0) q(vid[I(i - 1, j - 1, k)], vid[I(i, j - 1, k)], vid[I(i, j, k)], vid[I(i - 1, j, k)], !s0);
  }
  // нормали по градиенту поля (гладкие округлые формы) и затенение щелей (AO по полю)
  const N = pos.length / 3, nor = new Float32Array(N * 3), ao = new Float32Array(N), e = cell * 0.5;
  for (let v = 0; v < N; v++) {
    const x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2];
    let gx = field(x + e, y, z) - field(x - e, y, z), gy = field(x, y + e, z) - field(x, y - e, z), gz = field(x, y, z + e) - field(x, y, z - e);
    const L = Math.hypot(gx, gy, gz) || 1; gx /= L; gy /= L; gz /= L;
    nor[v * 3] = gx; nor[v * 3 + 1] = gy; nor[v * 3 + 2] = gz;
    let a = 0; for (const s of [0.8, 2, 4]) a += Math.min(1, Math.max(0, field(x + gx * s, y + gy * s, z + gz * s) / s));
    ao[v] = a / 3;
  }
  return { pos: new Float32Array(pos), nor, ao, who: new Int32Array(who), idx: N > 65535 ? new Uint32Array(idx) : new Uint16Array(idx), grid: { val, nx, ny, nz, cell, b } };
}

// ---- проверка пути: от входа (−X) до выхода (+X) пешком, с подтягиванием и спуском ----
export function walkCheck(W, M, start = [-W.HX + 2, 0]) {
  const { val, nx, ny, nz, cell, b } = M.grid, I = (i, j, k) => (k * ny + j) * nx + i;
  const solid = (i, j, k) => j < 0 ? false : i < 0 || k < 0 || i >= nx || j >= ny || k >= nz || val[I(i, j, k)] < 0;
  const head = Math.ceil(HERO.H.v * 1.1 / cell), up = Math.floor(HERO.mantle.v[1] / cell), down = Math.floor(HERO.dropMax.v / cell);
  const stand = (i, j, k) => !solid(i, j, k) && solid(i, j - 1, k) && (() => { for (let h = 1; h <= head; h++) if (solid(i, j + h, k)) return false; return true; })();
  const seen = new Uint8Array(nx * ny * nz), qu = [];
  const i0 = Math.round((start[0] - b.x[0]) / cell), k0 = Math.round((start[1] - b.z[0]) / cell);
  for (let kk = k0 - 4; kk <= k0 + 4; kk++) for (let j = 0; j < ny; j++) if (stand(i0, j, kk)) { seen[I(i0, j, kk)] = 1; qu.push(I(i0, j, kk)); }
  let reach = 0, far = -1e9;
  for (let h = 0; h < qu.length; h++) {
    const c = qu[h], i = c % nx, j = Math.floor(c / nx) % ny, k = Math.floor(c / (nx * ny));
    reach++; far = Math.max(far, b.x[0] + i * cell);
    for (const [di, dk] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const a = i + di, kk = k + dk;
      for (let dj = up; dj >= -down; dj--) {
        const jj = j + dj; if (jj < 1 || jj >= ny) continue;
        if (dj > 0) { let ok = true; for (let h = 1; h <= head + dj; h++) if (solid(i, j + h, k)) { ok = false; break; } if (!ok) continue; }
        if (!stand(a, jj, kk)) continue;
        if (dj < 0) { let ok = true; for (let h = 0; h <= head; h++) if (solid(a, jj + h - dj, kk) && h - dj > 0 && jj + h - dj <= j + head) { ok = false; break; } if (!ok) continue; }
        const n = I(a, jj, kk); if (!seen[n]) { seen[n] = 1; qu.push(n); }
        break;
      }
    }
  }
  return { reach, far, ok: far > W.HX - 3, seen };
}
