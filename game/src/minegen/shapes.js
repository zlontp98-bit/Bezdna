// ФОРМЫ СЛИТНОГО РЕЛЬЕФА: столб-гриб, шпиль, карниз, арка, каньон с нависанием, округлая груда, гранёная глыба.
// Каждая форма — набор кусков поля (глыбы fused.js + свои примитивы), всё сливается с землёй мягким швом.
// Числа — FUSED.shapes в codex.js (по скриншотам PEAK, второй набор). Здесь — галерея: все формы на одной бугристой земле.
import { FUSED } from './codex.js';
import { rng, n3, fbm, smin, smax, makeBoulder, boulderD } from './fused.js';

const SH = FUSED.shapes, V = (o) => o.v, R = (r, a) => a[0] + (a[1] - a[0]) * r();

// вертикальная ножка с профилем радиуса rad(t), t = 0 низ … 1 верх
export function stemD(x, y, z, cx, cz, y0, y1, rad, s) {
  const t = Math.max(0, Math.min(1, (y - y0) / (y1 - y0)));
  const w = 1 + 0.18 * n3(x / 2.2, y / 2.2, z / 2.2, s);   // неровная кора камня
  const dr = Math.hypot(x - cx, z - cz) - rad(t) * w;
  return smax(dr * 0.85, Math.max(y0 - 3 - y, y - y1), 0.6);
}

export function makeShapes(r, kind, x, z, g) {   // g(x,z) — высота земли; возвращает { parts, box, label }
  const parts = [], gy = g(x, z);
  const B = (sz, bx, by, bz, extra, k = 1.2) => { const b = makeBoulder(r, 1, sz, bx, by, bz, { id: Math.floor(r() * 1e6), ...extra }); parts.push({ f: (px, py, pz) => boulderD(b, px, py, pz), k }); return b; };
  if (kind === 'mushroom') {
    const H = R(r, V(SH.mushroom.height)), st = R(r, V(SH.mushroom.stem)), wa = R(r, V(SH.mushroom.waist)), cap = st * R(r, V(SH.mushroom.cap));
    const s = Math.floor(r() * 99);
    parts.push({ f: (px, py, pz) => stemD(px, py, pz, x, z, gy - 2, gy + H, (t) => st * (1 - (1 - wa) * Math.sin(Math.PI * Math.min(1, t * 1.15))) * (t < 0.12 ? 1.35 - t * 2.9 : 1), s), k: 2.5 });
    const c = B(cap, x, 0, z, { lump: 0.1 }); c.rx = cap; c.rz = cap * 0.85; c.ry = cap * 0.42; c.top = 0.9; c.y = gy + H + c.ry * 0.25;
    if (r() < 0.6) { const c2 = B(cap * 0.5, x + cap * 0.4, 0, z - cap * 0.2); c2.y = c.y + c.ry * 0.7; }
  } else if (kind === 'spire') {
    const H = R(r, V(SH.spire.height)), b0 = R(r, V(SH.spire.base)), n = Math.round(R(r, V(SH.spire.chunks))), s = Math.floor(r() * 99);
    parts.push({ f: (px, py, pz) => stemD(px, py, pz, x + 0.8 * Math.sin(py * 0.15), z, gy - 2, gy + H, (t) => b0 * Math.pow(1 - t, 0.85) + 0.3, s), k: 2 });
    for (let i = 0; i < n; i++) { const t = (i + 0.5) / n, sz = b0 * (1.1 - t * 0.8); const c = B(sz, x + (r() - 0.5) * sz * 0.6, 0, z + (r() - 0.5) * sz * 0.6); c.ry = sz * 0.6; c.y = gy + H * t * 0.92; }
  } else if (kind === 'cornice') {
    // стена-скала, из неё вбок торчит глыба с плоским низом
    const reach = R(r, V(SH.cornice.reach)), h = R(r, V(SH.cornice.height));
    const wall = B(9, x - 5, 0, z, { cuts: [], lump: 0.1 }); wall.rx = 5; wall.ry = 16; wall.rz = 15; wall.y = gy + 6; wall.top = 0.95; wall.yaw = 0; wall.tilt = 0;
    const c = B(reach, x + reach * 0.55, 0, z, { lump: 0.08 }); c.rx = reach; c.ry = reach * 0.45; c.rz = reach * 0.9; c.yaw = 0; c.tilt = 0.12; c.top = 0.85; c.y = gy + h + c.ry * 0.55;
    const k0 = c.y - c.ry * 0.55;   // плоский низ карниза — навес
    parts.push({ f: (px, py, pz) => smax(boulderD(c, px, py, pz), k0 - py, 0.5), k: 1.5, replace: parts.length - 1 });
  } else if (kind === 'arch') {
    const span = R(r, V(SH.arch.span)), clear = R(r, V(SH.arch.clear));
    const p1 = B(3.4, x - span / 2 - 2, 0, z); p1.rx = 3; p1.ry = clear * 0.75 + 1.5; p1.rz = 3.6; p1.y = gy + p1.ry * 0.55; p1.top = 0.95;
    const p2 = B(3.4, x + span / 2 + 2, 0, z); p2.rx = 3.2; p2.ry = clear * 0.75 + 1.5; p2.rz = 3.4; p2.y = gy + p2.ry * 0.55; p2.top = 0.95;
    const L = B(span, x, 0, z, { lump: 0.1 }); L.rx = span / 2 + 4; L.ry = 2.6; L.rz = 3.8; L.yaw = 0; L.tilt = (r() - 0.5) * 0.15; L.top = 0.85; L.y = gy + clear + L.ry * 0.9;
    const c = B(2.6, x + (r() - 0.5) * 3, 0, z); c.y = L.y + L.ry * 0.85 + c.ry * 0.4;
  } else if (kind === 'canyon') {
    // две слоистые стены, наклонены внутрь; слои-плиты выступают на разную длину
    const w = R(r, V(SH.canyon.width)), lean = R(r, V(SH.canyon.lean)), Hc = 15, len = 30, s = Math.floor(r() * 99);
    const layers = []; for (let y = gy - 2; y < gy + Hc; y += R(r, V(SH.canyon.layer))) layers.push([y, r() * 1.4 - 0.3, r() * 1.4 - 0.3]);
    const lay = (py, side) => { let o = 0; for (const L of layers) if (py >= L[0]) o = L[side]; return o; };
    parts.push({ f: (px, py, pz) => {
      const h = Math.max(0, py - gy), half = Math.max(0.45, w / 2 - lean * h) + 0.35 * fbm(px / 4, py / 4, pz / 4, s);
      const dz = Math.abs(pz - z), side = pz > z ? 1 : 2;
      const inner = half - lay(py, side) * 0.8 - dz;               // > 0 — в щели (воздух)
      const ex = Math.abs(px - x) - len / 2, ez = dz - (w / 2 + 9), top = py - (gy + Hc) - 2.5 * fbm(px / 9, 0, pz / 9, s + 1);
      const box = Math.max(ex, ez) > 0 ? Math.hypot(Math.max(ex, 0), Math.max(ez, 0)) - 5 * (1 - Math.min(1, Math.max(0, py - gy) / Hc)) : Math.max(ex, ez);
      return Math.max(smax(box, top, 3), inner);
    }, k: 1.5 });
  } else if (kind === 'heap') {
    const n = Math.round(R(r, V(SH.heap.count)));
    for (let i = 0; i < n; i++) {
      const t = i / n, sz = R(r, V(SH.heap.size)) * (1.15 - t * 0.55), a = i * 2.4 + r(), rr = (1 - t) * 9 * (0.5 + 0.5 * r());
      const c = B(sz, x + Math.cos(a) * rr, 0, z + Math.sin(a) * rr, { lump: 0.08 }, 0.5); c.top = 0.98;
      c.y = gy + t * 8 + c.ry * 0.35;
    }
  } else if (kind === 'faceted') {
    const c = B(7.5, x, 0, z, { lump: 0.03 }); c.cutK = V(SH.faceted.edge);
    c.cuts = []; const n = Math.round(R(r, V(SH.faceted.cuts)));
    for (let i = 0; i < n; i++) { const a = r() * Math.PI * 2, e = (r() - 0.25) * 1.3, nx = Math.cos(a) * Math.cos(e), ny = Math.sin(e), nz = Math.sin(a) * Math.cos(e);
      c.cuts.push([nx, ny, nz, Math.hypot(c.rx * nx, c.ry * ny, c.rz * nz) * R(r, V(SH.faceted.cutDepth))]); }
    c.y = gy + c.ry * 0.5;
    const c2 = B(4, x + 6, 0, z + 3, { lump: 0.03 }); c2.cutK = 0.03; c2.y = gy + c2.ry * 0.3;
  }
  // ящик, где форма заметна (для ускорения)
  return { parts: parts.filter((p, i) => !parts.some((q) => q.replace === i)), box: [x - 22, x + 22, z - 22, z + 22], label: SH[kind].name, at: [x, gy, z] };
}

export const GALLERY = ['mushroom', 'spire', 'cornice', 'arch', 'canyon', 'heap', 'faceted'];

export function buildGallery(seed = 1) {
  const r = rng(seed * 6151 + 3), S = seed * 13;
  const g = (x, z) => 2.2 * fbm(x / 22, 0.7, z / 22, S + 1) + 0.8 * n3(x / 7, 1.3, z / 7, S + 2);
  const items = [];
  GALLERY.forEach((k, i) => items.push(makeShapes(r, k, -60 + (i % 4) * 40, i < 4 ? -20 : 22, g)));
  const field = (x, y, z, out) => {
    let d = (y - g(x, z)) * 0.85, who = -1;
    for (let i = 0; i < items.length; i++) {
      const it = items[i]; if (x < it.box[0] || x > it.box[1] || z < it.box[2] || z > it.box[3]) continue;
      for (const p of it.parts) { const dp = p.f(x, y, z); if (dp < d) who = i * 10 + it.parts.indexOf(p); d = smin(d, dp, p.k); }
    }
    if (out) out.who = who;
    return d;
  };
  return { seed, field, items, bounds: { x: [-84, 84], y: [-4, 30], z: [-44, 46] }, HX: 80, HY: 10, HZ: 44, floorH: g };
}
