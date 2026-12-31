import * as THREE from '../../vendor/three.min.js';
import { L } from './metro-tex.js';
import { Kit, halos, cone } from './metro-kit.js';
import { mulberry32 } from '../noise.js';
const { sin, cos, PI, hypot, sqrt } = Math, TAU = PI * 2;
const conc = 0xb9b4aa, concD = 0x8d8c8a, teal = 0x3d8d92, tealD = 0x24606a, copper = 0xd98a4e, brass = 0xf0bd62, iron = 0x6d7880, dark = 0x3a4047, red = 0xb4513e, cream = 0xe9dcc0, wood = 0xffffff, gem = 0x62f5e2;
export const WARM = [1, 0.62, 0.3], COOL = [0.55, 0.95, 1], FIRE = [1, 0.45, 0.14];
const M = (x, y, z, ry = 0, s = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), new THREE.Vector3(s, s, s));
const RX = new THREE.Matrix4().makeRotationX(PI / 2), RZ = new THREE.Matrix4().makeRotationZ(PI / 2);
const rot = (m, x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z).multiply(m);

// ---- мелочи, из которых собраны все комнаты ----
export class Room {
  constructor(cell) { this.k = new Kit(cell); this.lamps = []; this.glows = []; this.cones = []; }
  light(p, c, k, r, s = 1.1, gk = 0.8) { this.lamps.push({ p, c, k, r }); if (s) this.glows.push({ p, c, s, k: gk }); return this; }
  // настенный фонарь в латунной клетке; d — куда смотрит от стены
  sconce(p, d, k = 1.5, r = 9) {
    const q = this.k, c = [p[0] + d[0] * 0.3, p[1], p[2] + d[2] * 0.3];
    q.box([p[0] + d[0] * 0.05, p[1], p[2] + d[2] * 0.05], [d[0] ? 0.1 : 0.34, 0.5, d[2] ? 0.1 : 0.34], L.smooth, brass, { s: 1 });
    q.cyl(c, 0.12, 0.12, 0.3, L.smooth, 0xffd9a0, { n: 8, glow: 1 }); q.cyl([c[0], c[1] + 0.2, c[2]], 0.2, 0.06, 0.14, L.smooth, tealD, { n: 8 }); q.cyl([c[0], c[1] - 0.18, c[2]], 0.07, 0.15, 0.08, L.smooth, brass, { n: 8 });
    for (let i = 0; i < 4; i++) { const a = i * PI / 2 + 0.78; q.bar([c[0] + cos(a) * 0.16, c[1] - 0.17, c[2] + sin(a) * 0.16], [c[0] + cos(a) * 0.16, c[1] + 0.15, c[2] + sin(a) * 0.16], 0.022, L.smooth, brass); }
    return this.light([c[0] + d[0] * 0.25, c[1], c[2] + d[2] * 0.25], WARM, k, r, 1.0, 0.75);
  }
  // длинная лампа-трубка под потолком с кристальным светом
  tube(p, len, ax, k = 1.5, r = 13, c = COOL) {
    const q = this.k, d = ax === 'x' ? [len, 0.12, 0.5] : [0.5, 0.12, len];
    q.box([p[0], p[1] + 0.1, p[2]], d, L.smooth, tealD, { s: 2 });
    for (const s of [-0.13, 0.13]) q.bar(ax === 'x' ? [p[0] - len / 2 + 0.12, p[1] - 0.02, p[2] + s] : [p[0] + s, p[1] - 0.02, p[2] - len / 2 + 0.12], ax === 'x' ? [p[0] + len / 2 - 0.12, p[1] - 0.02, p[2] + s] : [p[0] + s, p[1] - 0.02, p[2] + len / 2 - 0.12], 0.1, L.smooth, c === COOL ? 0xc4fbff : 0xffdca4, { glow: 1 });
    for (const s of [-1, 1]) q.box(ax === 'x' ? [p[0] + s * len / 2, p[1] + 0.03, p[2]] : [p[0], p[1] + 0.03, p[2] + s * len / 2], [0.55, 0.26, 0.55].map((v, i) => (i === (ax === 'x' ? 0 : 2) ? 0.1 : v)), L.smooth, brass, { s: 1 });
    this.lamps.push({ p: [p[0], p[1] - 0.35, p[2]], c, k, r });
    for (const s of [-0.3, 0, 0.3]) this.glows.push({ p: ax === 'x' ? [p[0] + s * len, p[1] - 0.05, p[2]] : [p[0], p[1] - 0.05, p[2] + s * len], c, s: 1.15, k: 0.4 });
    return this;
  }
  gems(x, y, z, s, n, seed, dir = [0, 1, 0], light = 0.7) {
    const R = mulberry32(seed), up = new THREE.Vector3(...dir);
    for (let i = 0; i < n; i++) {
      const h = s * (i ? 0.4 + 0.5 * R() : 1), t = up.clone().add(new THREE.Vector3(R() - 0.5, R() - 0.5, R() - 0.5).multiplyScalar(i ? 1.1 : 0.25)).normalize();
      const o = new THREE.Vector3(R() - 0.5, 0, R() - 0.5).multiplyScalar(i ? s * 0.7 : 0).addScaledVector(t, h * 0.42).add(new THREE.Vector3(x, y, z));
      this.k.geo(new THREE.OctahedronGeometry(1).toNonIndexed(), L.smooth, [gem, 0x8ce6ff, 0x3fd8cf][i % 3], { glow: 0.55, m: new THREE.Matrix4().compose(o, new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), t), new THREE.Vector3(h * 0.17, h * 0.6, h * 0.17)) });
    }
    return light ? this.light([x + dir[0] * s, y + dir[1] * s * 0.6 + 0.2, z + dir[2] * s], [0.25, 0.95, 0.9], light, 5, s * 1.7, 0.35) : this;
  }
  crate(x, y, z, s = 1, ry = 0, kind = 0) {
    this.k.at(M(x, y, z, ry, s), (k) => {
      const w = 1.3, h = 0.95, d = 0.95;
      if (kind === 1) { // железный сундук с латунью и кристаллом
        k.box([0, h * 0.36, 0], [w, h * 0.72, d], L.plate, teal, { s: 2 }); k.geo(new THREE.CylinderGeometry(d / 2, d / 2, w, 14, 1, false, 0, PI), L.plate, teal, { m: rot(RZ, 0, h * 0.72, 0).multiply(new THREE.Matrix4().makeRotationY(PI)), su: 1, sv: 0.6 });
        for (const u of [-0.5, 0, 0.5]) { k.box([u * w * 0.86, h * 0.36, 0], [0.12, h * 0.74, d + 0.06], L.smooth, copper, { s: 1 }); k.geo(new THREE.CylinderGeometry(d / 2 + 0.03, d / 2 + 0.03, 0.12, 14, 1, false, 0, PI), L.smooth, copper, { m: rot(RZ, u * w * 0.86, h * 0.72, 0).multiply(new THREE.Matrix4().makeRotationY(PI)) }); }
        k.box([0, h * 0.66, d / 2 + 0.05], [0.3, 0.34, 0.1], L.smooth, brass, { s: 1 }); k.geo(new THREE.OctahedronGeometry(0.11), L.smooth, gem, { glow: 1, m: new THREE.Matrix4().makeTranslation(0, h * 0.66, d / 2 + 0.12) });
      } else {
        k.box([0, h / 2, 0], [w - 0.08, h - 0.08, d - 0.08], L.wood, 0xd9b98c, { s: 1.6 });
        for (const a of [-1, 1]) for (const b of [-1, 1]) { k.box([a * (w / 2 - 0.05), h / 2, b * (d / 2 - 0.05)], [0.14, h, 0.14], L.wood, wood, { s: 1.4, rot: 1 }); for (const e of [0.07, h - 0.07]) k.box([0, e, b * (d / 2 - 0.05)], [w, 0.14, 0.15], L.wood, wood, { s: 1.4 }); k.box([a * (w / 2 - 0.05), b > 0 ? 0.07 : h - 0.07, 0], [0.15, 0.14, d], L.wood, wood, { s: 1.4 }); k.box([a * (w / 2 - 0.02), b > 0 ? 0.1 : h - 0.1, b * (d / 2 - 0.02)], [0.2, 0.2, 0.2], L.smooth, copper, { s: 1 }); }
        for (const b of [-1, 1]) k.bar([-w / 2 + 0.12, 0.12, b * (d / 2 - 0.02)], [w / 2 - 0.12, h - 0.12, b * (d / 2 - 0.02)], 0.12, L.wood, wood, { s: 1.4, d: 0.06 });
      }
    }); return this;
  }
  cask(x, y, z, c = teal) {
    const pts = [[0, 0], [0.43, 0], [0.46, 0.04], [0.44, 0.1], [0.44, 0.42], [0.47, 0.46], [0.44, 0.5], [0.44, 0.82], [0.47, 0.86], [0.44, 0.9], [0.44, 1.18], [0.46, 1.24], [0.42, 1.25], [0.4, 1.2], [0, 1.2]].map((p) => new THREE.Vector2(...p));
    this.k.geo(new THREE.LatheGeometry(pts, 18), L.smooth, c, { su: 2, sv: 1.2, m: M(x, y, z, x * 7) });
    for (const h of [0.46, 0.86]) this.k.geo(new THREE.TorusGeometry(0.465, 0.03, 5, 18), L.smooth, brass, { m: rot(RX, x, y + h, z) });
    return this;
  }
  pipes(pts, list) { for (const [dx, dy, dz, r, c, l] of list) { const q = pts.map((p) => [p[0] + dx, p[1] + dy, p[2] + dz]); this.k.tube(q, r, l ?? L.smooth, c, { rad: 10 }); } return this; }
  // хомуты вдоль прямой трубы
  clamps(a, b, r, step, c = brass) { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), n = Math.max(1, Math.round(A.distanceTo(B) / step)), d = B.clone().sub(A).normalize(), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d); for (let i = 0; i <= n; i++) this.k.geo(new THREE.CylinderGeometry(r * 1.24, r * 1.24, r * 0.7, 12), L.smooth, c, { m: new THREE.Matrix4().compose(A.clone().lerp(B, (i + 0.5) / (n + 1)), q, new THREE.Vector3(1, 1, 1)) }); return this; }
  rail(pts, h = 1.05, c = red, step = 1.5) {
    const k = this.k;
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i], b = pts[i + 1], l = hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), n = Math.max(1, Math.round(l / step));
      for (const e of [h, h * 0.52]) k.tube([[a[0], a[1] + e, a[2]], [b[0], b[1] + e, b[2]]], e === h ? 0.05 : 0.032, L.smooth, e === h ? brass : c, { curve: false, rad: 7 });
      for (let j = i ? 1 : 0; j <= n; j++) { const u = j / n, p = a.map((v, q) => v + (b[q] - v) * u); k.bar(p, [p[0], p[1] + h, p[2]], 0.065, L.smooth, c); k.geo(new THREE.SphereGeometry(0.075, 8, 6), L.smooth, brass, { m: new THREE.Matrix4().makeTranslation(p[0], p[1] + h, p[2]) }); }
    } return this;
  }
  stairs(a, b, w, ax, c = red) {     // железный марш от a (низ) к b (верх)
    const k = this.k, dy = b[1] - a[1], n = Math.round(dy / 0.27), dx = b[0] - a[0], dz = b[2] - a[2], len = hypot(dx, dz) || 1, sx = -dz / len * w / 2, sz = dx / len * w / 2, ry = Math.atan2(dx, dz);
    for (let i = 0; i < n; i++) { const u = (i + 0.5) / n; k.box([a[0] + dx * u, a[1] + dy * (i + 1) / n - 0.04, a[2] + dz * u], [w, 0.08, len / n + 0.08], L.mesh, 0xc9b6a4, { s: 1.6, ry }); }
    for (const s of [-1, 1]) { const o = [sx * s, 0, sz * s], A = a.map((v, i) => v + o[i]), B = b.map((v, i) => v + o[i]); k.bar([A[0], A[1] + 0.02, A[2]], [B[0], B[1] - 0.1, B[2]], 0.1, L.plate, c, { d: 0.34, s: 1.4 }); this.rail([A, B], 1.05, c, 1.3); }
    return this;
  }
  sign(p, w, h, text, ry, bg = '#174f5a', fg = '#ffe9b8', glow = false) {
    const c = document.createElement('canvas'); c.width = 1024; c.height = Math.round(1024 * h / w); const g = c.getContext('2d'), H = c.height;
    g.fillStyle = bg; g.fillRect(0, 0, 1024, H); g.strokeStyle = '#f0bd62'; g.lineWidth = 16; g.strokeRect(22, 22, 980, H - 44); let s = H * 0.52; g.font = `800 ${s}px sans-serif`; s *= Math.min(1, 860 / g.measureText(text).width); g.font = `800 ${s}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = fg; g.fillText(text, 512, H * 0.53);
    const t = new THREE.CanvasTexture(c); t.anisotropy = 8; const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t, color: glow ? 0xffffff : 0xb8b0a0 })); m.position.set(...p); m.rotation.y = ry; (this.extra ||= []).push(m);
    this.k.at(M(p[0], p[1], p[2], ry), (k) => k.box([0, 0, -0.08], [w + 0.2, h + 0.2, 0.13], L.smooth, copper, { s: 1.5 })); return this;
  }
  done(mat, amb) { const g = new THREE.Group(); this.k.bake(this.lamps, amb); g.add(this.k.mesh(mat), halos(this.glows), ...this.cones, ...(this.extra || [])); g.userData = { verts: this.k.pos.length / 3, lamps: this.lamps, room: this }; return g; }
}
// колонна из бетона в железном корсете: из кадров со станции
function column(r, x, y0, y1, z, w = 1.05) {
  const k = r.k, h = y1 - y0; k.box([x, y0 + h / 2, z], [w, h, w], L.concrete, conc, { s: 3, occ: 1, skip: 'yY' });
  for (const a of [-1, 1]) for (const b of [-1, 1]) { k.box([x + a * w / 2, y0 + h / 2, z + b * (w / 2 - 0.12)], [0.09, h, 0.3], L.plate, red, { s: 1.5, skip: 'yY' }); k.box([x + a * (w / 2 - 0.12), y0 + h / 2, z + b * w / 2], [0.3, h, 0.09], L.plate, red, { s: 1.5, skip: 'yY' }); }
  for (const e of [0.18, h * 0.42, h - 0.45]) k.box([x, y0 + e, z], [w + 0.2, e === 0.18 ? 0.36 : 0.26, w + 0.2], L.plate, e === 0.18 ? 0x8a4538 : red, { s: 1.5 });
  k.box([x, y0 + h * 0.42, z], [w + 0.26, 0.07, w + 0.26], L.smooth, brass, { s: 1 });
  k.box([x, y1 - 0.12, z], [w + 0.7, 0.24, w + 0.7], L.concrete, concD, { s: 2 });
}
function track(r, x, y, z0, z1) {
  const k = r.k; for (let z = z0; z < z1; z += 0.85) k.box([x, y + 0.1, z], [2.5, 0.18, 0.34], L.wood, 0x9b7b66, { s: 1.5, skip: 'y', cell: 3 });
  for (const s of [-0.8, 0.8]) { k.box([x + s, y + 0.27, (z0 + z1) / 2], [0.1, 0.16, z1 - z0], L.rust, 0xb9a49a, { s: 2, skip: 'yzZ', cell: 1.6 }); k.box([x + s, y + 0.36, (z0 + z1) / 2], [0.14, 0.05, z1 - z0], L.smooth, 0xdfe6ea, { s: 2, skip: 'yzZ', spec: 1, cell: 1.6 }); }
}

// ---- ПЛАТФОРМА ----  путь вдоль z; платформа x −10…0, пути x=2.6 и x=7.4, стена x=10.6; вход из шахты слева
export function hall() {
  const r = new Room(1.15), k = r.k, X0 = -10, X1 = 10.6, Z0 = -32, Z1 = 32, W = X1 - X0, CX = (X0 + X1) / 2, cy = (x) => 6.4 + 3.6 * sqrt(Math.max(0, 1 - ((x - CX) / (W / 2)) ** 2));
  k.quad([X0, 0, Z1], [10 - 0.7, 0, 0], [0, 0, Z0 - Z1], L.tile, 0xd7d4cc, { s: 4.4, spec: 0.55 });
  k.quad([-0.7, 0.01, Z1], [0.7, 0, 0], [0, 0, Z0 - Z1], L.hazard, 0xffffff, { s: 1.4, rot: 1 });
  k.quad([0, -1.25, Z1], [0, 0, Z0 - Z1], [0, 1.26, 0], L.concrete, concD, { s: 3 }); k.box([-0.02, -0.08, 0], [0.16, 0.18, Z1 - Z0], L.smooth, copper, { s: 2, skip: 'zZ', cell: 2 });
  k.quad([0, -1.25, Z1], [X1, 0, 0], [0, 0, Z0 - Z1], L.gravel, 0xb9b4b0, { s: 2.6 });
  track(r, 2.6, -1.25, Z0, Z1); track(r, 7.4, -1.25, Z0, Z1);
  // стены: крашеная панель снизу, бетон сверху, медный пояс
  k.quad([X0, 0, Z1], [0, 0, Z0 - Z1], [0, 1.5, 0], L.plate, teal, { s: 3 }); k.quad([X0, 1.5, Z1], [0, 0, Z0 - Z1], [0, 5, 0], L.concrete, conc, { s: 4 }); k.box([X0 + 0.05, 1.55, 0], [0.16, 0.16, Z1 - Z0], L.smooth, copper, { s: 2, skip: 'xzZ', cell: 1.5 });
  k.quad([X1, -1.25, Z0], [0, 0, Z1 - Z0], [0, 7.7, 0], L.concrete, 0xaaa79f, { s: 4 }); k.box([X1 - 0.35, -0.55, 0], [0.7, 1.4, Z1 - Z0], L.concrete, concD, { s: 3, skip: 'XyzZ' });
  // свод
  const N = 16; for (let i = 0; i < N; i++) { const a = X1 - (W * i) / N, b = X1 - (W * (i + 1)) / N; k.quad([a, cy(a), Z0], [0, 0, Z1 - Z0], [b - a, cy(b) - cy(a), 0], L.concrete, 0x9c9a98, { s: 4, v0: i * 1.4 }); }
  for (let z = Z0 + 4; z < Z1; z += 8) { // рёбра свода и полуколонны
    for (let i = 0; i < N; i++) { const a = X0 + (W * i) / N, b = X0 + (W * (i + 1)) / N; k.bar([a, cy(a) - 0.18, z], [b, cy(b) - 0.18, z], 0.55, L.plate, 0x9c5143, { d: 0.95, s: 2 }); }
    for (const x of [X0 + 0.2, X1 - 0.2]) { k.box([x, 2.6, z], [0.6, 7.8, 1.1], L.concrete, conc, { s: 3, skip: 'yY' }); k.box([x, 6.2, z], [0.85, 0.5, 1.35], L.smooth, copper, { s: 2 }); }
    if (Math.abs(z) < 30) { column(r, -4.6, 0, cy(-4.6) - 0.4, z); k.bar([-4.1, 5, z], [-1.9, 7.4, z], 0.28, L.plate, red, { s: 1.5 }); k.bar([-5.1, 5, z], [-7.3, 7.2, z], 0.28, L.plate, red, { s: 1.5 }); }
  }
  // трубы и кабели
  for (const [y, rad, c, dx] of [[4.9, 0.3, copper, 0.55], [5.6, 0.2, tealD, 0.42], [4.35, 0.12, 0x9a4434, 0.3]]) { k.tube([[X1 - dx, y, Z0], [X1 - dx, y, Z1]], rad, L.smooth, c, { curve: false, rad: 12, n: 40 }); r.clamps([X1 - dx, y, Z0], [X1 - dx, y, Z1], rad, 4); }
  for (const x of [-2.6, 0.4]) for (const d of [0, 0.35, 0.62]) k.tube(Array.from({ length: 17 }, (_, i) => [x + d, cy(x + d) - 0.75 - (i % 2 ? 0.12 : 0), Z0 + i * 4]), d ? 0.05 : 0.14, L.smooth, d ? dark : copper, { rad: 6, n: 48 });
  // лампы
  for (let z = Z0 + 8; z < Z1; z += 8) { r.tube([-1.6, 6.5, z], 3, 'z', 2.1, 15); for (const s of [-1.2, 1.2]) k.bar([-1.6, 6.6, z + s], [-1.6, 9, z + s], 0.03, L.smooth, dark); if (z % 16 === 0) r.tube([-7.4, 5.7, z], 2.4, 'z', 1.35, 12, WARM); r.sconce([X1 - 0.02, 2.2, z], [-1, 0, 0], 1.3, 9); }
  // балкон над платформой с лестницей
  const by = 3.7; k.box([-7.6, by - 0.1, 21.5], [4.8, 0.2, 15], L.mesh, 0xc9beb0, { s: 2, occ: 1 }); for (const z of [14.2, 21, 28.6]) { k.box([-5.3, by / 2, z], [0.26, by, 0.26], L.plate, red, { s: 1.2 }); k.bar([-5.3, by - 0.9, z], [-6.4, by - 0.2, z], 0.16, L.plate, red); } k.box([-5.2, by - 0.18, 21.5], [0.16, 0.42, 15], L.plate, red, { s: 1.5 });
  r.stairs([-6.4, 0, 7.6], [-6.4, by, 13.9], 1.8, 'z'); r.rail([[-7.4, by, 14.05], [-9.9, by, 14.05]]); r.rail([[-5.2, by, 14.05], [-5.2, by, 28.9]]); k.quad([-10, by, 29], [0, 0, 0.01], [0, 0.01, 0], L.mesh, dark);
  for (const [x, z, s, a, q] of [[-8.8, 17, 1.1, 1.5, 1], [-9, 19.2, 1, 1.6, 0], [-8.8, 26, 1.1, 1.45, 1], [-8.9, 24, 0.9, 1.7, 0]]) r.crate(x, by, z, s, a, q);
  // вход из шахты: железные двери нараспашку
  for (const z of [-3.2, 3.2]) k.box([X0 + 0.25, 2.1, z], [0.8, 4.2, 0.7], L.plate, red, { s: 1.6, occ: 1 }); k.box([X0 + 0.25, 4.4, 0], [0.85, 0.7, 7.2], L.plate, red, { s: 1.6 }); k.box([X0 + 0.68, 4.4, 0], [0.06, 0.2, 6.6], L.smooth, brass, { s: 1 }); k.quad([X0 + 0.03, 0, 2.9], [0, 0, -5.8], [0, 4.1, 0], L.smooth, 0x1b2a30); r.light([X0 + 1.4, 3, 0], WARM, 1.2, 8, 0);
  k.box([X0 + 1.1, 2, 3.4], [1.9, 3.9, 0.16], L.plate, teal, { s: 2, ry: 0.35, occ: 0 }); k.box([X0 + 1.1, 2, -3.4], [1.9, 3.9, 0.16], L.plate, teal, { s: 2, ry: -0.35 });
  // добро и мусор
  for (const [x, z, s, a, q] of [[-8.6, -10, 1.15, 1.5, 1], [-8.7, -13, 1.2, 1.35, 0], [-8.6, -14.8, 1, 1.6, 0], [-8.7, -13.2, 0.8, 1.2, 0], [-3, -19.5, 1.05, 0.3, 0], [-2.4, 11.2, 1, 2, 0], [-6.8, -26, 1.15, 0.4, 1]]) r.crate(x, z === -13.2 ? 1.14 : 0, z, s, a, q);
  for (const [x, z, c] of [[-8.9, -6.6, teal], [-8, -6, red], [-9, -5.4, teal], [-3.2, -21.2, red], [-6, 3.6, teal], [-8.9, 9.5, red]]) r.cask(x, 0, z, c);
  for (const z of [-24, -8]) { k.box([-6.2, 0.55, z], [0.7, 0.1, 3], L.wood, wood, { s: 1.6, rot: 1 }); k.box([-6.5, 1, z], [0.1, 0.55, 3], L.wood, wood, { s: 1.6, rot: 1 }); for (const s of [-1.1, 1.1]) { k.box([-6.2, 0.27, z + s], [0.6, 0.54, 0.12], L.smooth, copper, { s: 1 }); k.bar([-6.5, 0.5, z + s], [-6.55, 1.25, z + s], 0.1, L.smooth, copper); } }
  r.gems(-9.5, 0, -18.5, 1.1, 7, 5); r.gems(9.7, 0.1, -12, 1.2, 8, 9); r.gems(9.8, 0.1, 9, 0.9, 6, 12); r.gems(-9.6, 0, 11, 0.8, 6, 17); r.gems(-9.7, 5.6, -21, 0.9, 6, 31, [0.8, -0.5, 0]);
  for (const z of [-16, 16]) { r.sign([-1.6, 5.35, z + 0.4], 4.6, 0.95, 'СТАНЦИЯ «ДНО»', 0, '#174f5a', '#ffe9b8', true); r.sign([-1.6, 5.35, z - 0.4], 4.6, 0.95, 'СТАНЦИЯ «ДНО»', PI, '#174f5a', '#ffe9b8', true); for (const s of [-1.9, 1.9]) k.bar([-1.6 + s, 5.8, z], [-1.6 + s, 9, z], 0.05, L.smooth, brass); k.box([-1.6, 5.35, z], [4.75, 1.1, 0.6], L.smooth, tealD, { s: 1.5 }); }
  // торцы: порталы туннеля
  for (const s of [-1, 1]) { const z = s * 32, R = 5.1, px = 5, n = 22, pts = []; for (let i = 0; i <= n; i++) { const a = (i / n) * PI; pts.push([px + cos(a) * R, 0.5 + sin(a) * R * 0.98]); }
    const top = (x) => cy(x); for (let i = 0; i < n; i++) { const [ax, ay] = pts[i], [bx, by2] = pts[i + 1]; const A = [ax, ay, z], tA = top(Math.min(10.5, Math.max(-9.9, ax))), tB = top(Math.min(10.5, Math.max(-9.9, bx))); if (s < 0) k.quad([bx, by2, z], [ax - bx, 0, 0], [0, (tA + tB) / 2 - (ay + by2) / 2, 0], L.concrete, conc, { s: 4 }); else k.quad([ax, ay, z], [bx - ax, 0, 0], [0, (tA + tB) / 2 - (ay + by2) / 2, 0], L.concrete, conc, { s: 4 }); k.bar([ax, ay, z - s * 0.25], [bx, by2, z - s * 0.25], 0.55, L.concrete, 0xc9c1b1, { d: 0.7, s: 2 }); k.bar([ax * 0.965 + px * 0.035, ay * 0.97, z - s * 0.5], [bx * 0.965 + px * 0.035, by2 * 0.97, z - s * 0.5], 0.14, L.smooth, copper); }
    if (s < 0) k.quad([-10, 0, z], [9.9, 0, 0], [0, 9, 0], L.concrete, conc, { s: 4 }); else k.quad([-0.1, 0, z], [-9.9, 0, 0], [0, 9, 0], L.concrete, conc, { s: 4 }); }
  tunnelInto(r, 5, -32, -1);
  return r;
}
// Туннель: сводчатый, с трубами, лампами и поворотом. Начинается у (px, z0), идёт по −z
const curve = (t) => [-0.0016 * t * t * (t > 0 ? 1 : 0), 0];
function tunnelInto(r, px, z0, dir, len = 110) {
  const k = r.k, R = 4.95, n = 14, step = 2.4, at = (t) => [px + curve(t)[0], z0 - t], c = (t, a, q = 1) => { const [x, z] = at(t); return [x + cos(a) * R * q, 0.5 + sin(a) * R * 0.98 * q, z]; };
  for (let t = 0; t < len; t += step) {
    for (let i = 0; i < n; i++) { const a = (i / n) * PI, b = ((i + 1) / n) * PI, p = c(t, a), q = c(t + step, a), o = c(t, b); k.quad(q, [p[0] - q[0], p[1] - q[1], p[2] - q[2]].map((v) => v * 1.001), [o[0] - p[0], o[1] - p[1], o[2] - p[2]], L.concrete, 0xa8a49c, { s: 4, u0: -t, v0: i * 1.1, cell: 2.6 }); }
    const A = at(t), B = at(t + step), d = [B[0] - A[0], 0, B[1] - A[1]];
    k.quad([A[0] - R, -1.25, A[1]], [2 * R, 0, 0], d, L.gravel, 0xb0aaa6, { s: 2.6, u0: 0, v0: t }); for (const s of [-1, 1]) { const e = [A[0] + s * R, -1.25, A[1]]; if (s < 0) k.quad(e, d, [0, 1.8, 0], L.concrete, concD, { s: 3, u0: t }); else k.quad([e[0] + d[0], -1.25, e[2] + d[2]], [-d[0], 0, -d[2]], [0, 1.8, 0], L.concrete, concD, { s: 3, u0: -t }); }
    for (const off of [-2.4, 2.4]) { // пути; дальний сходится со средним на стрелке
      const sh = (u) => off > 0 ? off : off, xa = A[0] + sh(t), xb = B[0] + sh(t + step); for (const s of [-0.8, 0.8]) { k.bar([xa + s, -0.98, A[1]], [xb + s, -0.98, B[1]], 0.1, L.rust, 0xb9a49a, { d: 0.16, cell: 3 }); k.bar([xa + s, -0.89, A[1]], [xb + s, -0.89, B[1]], 0.14, L.smooth, 0xe2e8ea, { d: 0.05, spec: 1, cell: 3 }); }
      for (let j = 0; j < 3; j++) { const u = j / 3; k.box([xa + (xb - xa) * u, -1.15, A[1] + (B[1] - A[1]) * u], [2.5, 0.18, 0.34], L.wood, 0x9b7b66, { s: 1.5, skip: 'y', cell: 3 }); } }
  }
  for (let t = 4.8; t < len; t += 7.2) for (let i = 0; i < n; i++) k.bar(c(t, (i / n) * PI, 0.975), c(t, ((i + 1) / n) * PI, 0.975), 0.34, L.plate, 0x8d4a3e, { d: 0.7, s: 1.6, cell: 2 });
  const line = (a, q) => Array.from({ length: 24 }, (_, i) => c((i / 23) * len, a, q));
  for (const [a, q, rad, col] of [[2.72, 0.9, 0.3, copper], [2.5, 0.93, 0.2, tealD], [2.33, 0.95, 0.13, 0x9a4434], [0.36, 0.92, 0.24, 0x9a4434], [0.6, 0.95, 0.13, copper]]) { k.tube(line(a, q), rad, L.smooth, col, { rad: 9, n: 46 }); for (let t = 4.8; t < len; t += 7.2) { const p = c(t, a, q); k.box(p, [rad * 2.6, rad * 2.6, 0.24], L.smooth, brass, { s: 1 }); } }
  for (let t = 8.4, i = 0; t < len; t += 14.4, i++) { const p = c(t, PI / 2, 0.95); r.tube(p, 2.6, 'z', 1.7, 14); const w = c(t + 7.2, 0.18, 0.96); r.lamps.push({ p: [w[0] - 0.6, w[1], w[2]], c: WARM, k: 1.4, r: 10 }); r.glows.push({ p: [w[0] - 0.3, w[1], w[2]], c: WARM, s: 1.3, k: 0.9 }); k.cyl([w[0] - 0.2, w[1], w[2]], 0.14, 0.14, 0.34, L.smooth, 0xffd9a0, { n: 8, glow: 1 }); k.box([w[0] + 0.05, w[1], w[2]], [0.3, 0.6, 0.34], L.smooth, brass, { s: 1 }); }
}
export function tunnel() { const r = new Room(1.3); tunnelInto(r, 0, 0, -1, 120); r.gems(-4.6, -1.1, -13, 1.2, 8, 3); r.gems(4.5, -1.1, -31, 1.4, 9, 6); return r; }

// ---- ПОЕЗД ---- стоит вдоль z, кабина смотрит в −z; начало координат на головке рельсов
export function train() {
  const r = new Room(0.8), k = r.k;
  const bogie = (z) => { k.box([0, 0.62, z], [1.9, 0.34, 2.4], L.plate, dark, { s: 1.4 }); for (const s of [-1, 1]) { k.box([s * 0.98, 0.66, z], [0.16, 0.42, 2.5], L.plate, 0x9c5143, { s: 1.2 }); for (const d of [-0.78, 0.78]) { k.cyl([s * 0.8, 0.46, z + d], 0.46, 0.46, 0.16, L.smooth, 0x59636b, { n: 20, m: RZ }); k.cyl([s * 0.9, 0.46, z + d], 0.34, 0.34, 0.1, L.smooth, 0x9aa4aa, { n: 18, m: RZ }); k.cyl([s * 1.08, 0.46, z + d], 0.17, 0.13, 0.14, L.smooth, brass, { n: 12, m: RZ }); for (let q = 0; q < 3; q++) k.geo(new THREE.TorusGeometry(0.1, 0.03, 5, 10), L.smooth, brass, { m: rot(RX, s * 1.08, 0.8 + q * 0.07, z + d * 0.35) }); } } };
  // локомотив: рама z −5.6…5, кабина сзади, котёл-кристалл спереди
  bogie(-3.6); bogie(3.1);
  k.box([0, 1.02, -0.3], [2.7, 0.34, 10.8], L.plate, 0x9c5143, { s: 1.6 }); k.box([0, 1.02, -0.3], [2.78, 0.1, 10.86], L.smooth, brass, { s: 1.5 }); k.box([0, 1.25, -0.3], [2.86, 0.12, 10.9], L.mesh, 0xbfb6aa, { s: 1.6 });
  // котёл с медными обручами и окнами на живой кристалл
  const B = rot(RX, 0, 2.08, -2.3); k.cyl([0, 0, 0], 0.8, 0.8, 4.6, L.plate, teal, { n: 28, m: B, spec: 0.35 }); for (const z of [-4.5, -3.35, -2.15, -0.95, -0.15]) k.geo(new THREE.CylinderGeometry(0.87, 0.87, 0.17, 28), L.smooth, copper, { m: rot(RX, 0, 2.08, z), spec: 0.4 });
  k.geo(new THREE.SphereGeometry(0.8, 24, 10, 0, TAU, 0, PI / 2), L.plate, teal, { m: rot(new THREE.Matrix4().makeRotationX(-PI / 2).multiply(new THREE.Matrix4().makeScale(1, 0.42, 1)), 0, 2.08, -4.6), su: 3, sv: 1 });
  for (const s of [-1, 1]) for (const z of [-3.9, -2.75, -1.55]) { k.cyl([s * 0.79, 2.14, z], 0.3, 0.3, 0.14, L.smooth, brass, { n: 18, m: RZ }); k.cyl([s * 0.82, 2.14, z], 0.22, 0.22, 0.14, L.smooth, gem, { n: 14, m: RZ, glow: 1 }); r.glows.push({ p: [s * 0.98, 2.14, z], c: [0.25, 0.95, 0.9], s: 0.75, k: 0.6 }); r.lamps.push({ p: [s * 1.7, 2.3, z], c: [0.25, 0.95, 0.9], k: 0.5, r: 3 }); }
  // верх котла: купол, труба, свисток
  k.cyl([0, 2.95, -4.0], 0.3, 0.24, 0.5, L.smooth, copper, { n: 16 }); k.cyl([0, 3.3, -4.0], 0.28, 0.4, 0.3, L.smooth, brass, { n: 16 }); k.geo(new THREE.SphereGeometry(0.38, 18, 10), L.smooth, brass, { m: M(0, 2.82, -2.6), spec: 0.5 }); k.cyl([0, 3.3, -2.6], 0.07, 0.05, 0.34, L.smooth, copper, { n: 8 });
  // большая фара
  k.cyl([0, 2.2, -5.12], 0.5, 0.58, 0.42, L.smooth, brass, { n: 24, m: RX.clone().multiply(new THREE.Matrix4().makeRotationX(PI)) }); k.cyl([0, 2.2, -5.3], 0.44, 0.44, 0.1, L.smooth, 0xfff0c4, { n: 22, m: RX, glow: 1 }); r.glows.push({ p: [0, 2.2, -5.6], c: [1, 0.85, 0.55], s: 2.2, k: 0.8 });
  for (const s of [-1, 1]) { k.cyl([s * 0.95, 1.6, -5.7], 0.2, 0.2, 0.2, L.smooth, brass, { n: 14, m: RX }); k.cyl([s * 0.95, 1.6, -5.8], 0.15, 0.15, 0.08, L.smooth, 0xffc46b, { n: 12, m: RX, glow: 1 }); r.glows.push({ p: [s * 0.95, 1.6, -5.95], c: WARM, s: 0.8, k: 0.8 }); }
  // отбойник
  for (let i = -4; i <= 4; i++) k.bar([i * 0.15, 1.05, -5.75], [i * 0.33, 0.24, -6.5 + Math.abs(i) * 0.12], 0.1, L.plate, i % 2 ? red : 0xd8b04a, { d: 0.13 }); k.bar([-1.35, 0.24, -6.02], [0, 0.24, -6.52], 0.12, L.smooth, brass); k.bar([1.35, 0.24, -6.02], [0, 0.24, -6.52], 0.12, L.smooth, brass); k.box([0, 1.05, -5.78], [2.6, 0.3, 0.12], L.hazard, 0xffffff, { s: 1 });
  // трубы вдоль котла и поручни площадки
  for (const s of [-1, 1]) { k.tube([[s * 0.9, 1.5, -4.6], [s * 1.12, 1.62, -4.2], [s * 1.12, 1.62, -0.6], [s * 1.0, 2.1, 0.1]], 0.08, L.smooth, copper, { n: 20 }); r.rail([[s * 1.36, 1.3, -5.5], [s * 1.36, 1.3, -0.1]], 0.9, 0x9c5143, 1.35); for (const q of [0, 1, 2]) k.box([s * 1.42, 0.45 + q * 0.32, 0.55], [0.36, 0.06, 0.7], L.mesh, 0xc9beb0, { s: 1 }); }
  // кабина z 0…3.3
  const c0 = 0.0, c1 = 3.4, y0 = 1.3, y1 = 4.1, w = 1.4;
  k.box([0, y0 + 0.03, 1.7], [2.8, 0.06, 3.4], L.wood, wood, { s: 1.6 });
  for (const s of [-1, 1]) { k.box([s * w, y0 + 0.62, 2.15], [0.12, 1.25, 2.5], L.plate, teal, { s: 1.6 }); k.box([s * w, y0 + 1.27, 1.7], [0.2, 0.1, 3.4], L.smooth, brass, { s: 1 }); k.box([s * w, y1 - 0.22, 1.7], [0.13, 0.44, 3.4], L.plate, teal, { s: 1.6 }); for (const z of [c0 + 0.07, 1.0, 2.2, c1 - 0.07]) k.box([s * w, (y0 + y1) / 2, z], [0.18, y1 - y0, 0.18], L.smooth, copper, { s: 1.4 }); k.box([s * (w + 0.05), y0 + 0.62, 2.2], [0.06, 0.6, 1.3], L.smooth, cream, { s: 1.4 }); k.geo(new THREE.OctahedronGeometry(0.2), L.smooth, gem, { glow: 0.9, m: new THREE.Matrix4().makeTranslation(s * (w + 0.09), y0 + 0.62, 2.2).multiply(new THREE.Matrix4().makeScale(0.35, 1.2, 1)) }); }
  k.box([0, y0 + 0.62, c0], [2.8, 1.25, 0.12], L.plate, teal, { s: 1.6 }); k.box([0, y1 - 0.22, c0], [2.8, 0.44, 0.13], L.plate, teal, { s: 1.6 }); k.box([0, (y0 + y1) / 2, c0], [0.14, 2.8, 0.16], L.smooth, copper); k.box([0, y0 + 1.27, c0], [2.9, 0.1, 0.22], L.smooth, brass);
  k.box([0, y1 - 0.22, c1], [2.8, 0.44, 0.13], L.plate, teal, { s: 1.6 }); for (const s of [-1, 1]) k.box([s * 0.95, y0 + 0.62, c1], [0.85, 1.25, 0.12], L.plate, teal, { s: 1.6 });
  // крыша с загнутым краем
  const n = 12, rf = (i) => { const u = i / n * 2 - 1; return [u * 1.78, y1 + 0.52 * (1 - u * u) + 0.12 * Math.abs(u) ** 6]; }; for (let i = 0; i < n; i++) { const [ax, ay] = rf(i), [bx, by] = rf(i + 1); k.quad([ax, ay, c1 + 0.4], [bx - ax, by - ay, 0], [0, 0, -4.2], L.plate, 0xb9604a, { s: 1.8 }); k.quad([bx, by - 0.07, c1 + 0.4], [ax - bx, ay - by, 0], [0, 0, -4.2], L.wood, 0xb98d6a, { s: 1.6 }); for (const z of [c1 + 0.4, -0.4]) k.bar([ax, ay, z], [bx, by, z], 0.12, L.smooth, brass); for (const z of [c1 - 0.05, c0]) { const h = (ay + by) / 2 - y1; if (h > 0) k.box([(ax + bx) / 2 * 0.8, y1 + h / 2 - 0.02, z], [0.26, h, 0.1], L.plate, teal, { s: 1.6 }); } }
  for (const s of [-1, 1]) k.tube([[s * 1.78, y1 + 0.12, c1 + 0.45], [s * 1.78, y1 + 0.12, -0.45]], 0.07, L.smooth, brass, { curve: false });
  k.cyl([0, y1 + 0.66, 1.7], 0.34, 0.24, 0.3, L.smooth, copper, { n: 14 });
  // пульт: приборы, рычаг хода, кнопка гудка
  k.box([0, y0 + 0.86, 0.42], [2.5, 0.3, 0.72], L.smooth, 0x9c5143, { s: 1.4 }); k.box([0, y0 + 0.4, 0.4], [2.4, 0.8, 0.6], L.plate, tealD, { s: 1.4 }); k.box([0, y0 + 1.08, 0.24], [2.5, 0.42, 0.14], L.wood, wood, { s: 1.4, rx: -0.35 });
  for (const [x, q] of [[-0.92, 0.17], [-0.5, 0.17], [-0.12, 0.12]]) { const m = rot(new THREE.Matrix4().makeRotationX(PI / 2 - 0.35), x, y0 + 1.12, 0.35); k.geo(new THREE.CylinderGeometry(q * 1.2, q * 1.2, 0.08, 18), L.smooth, brass, { m }); k.geo(new THREE.CylinderGeometry(q, q, 0.1, 18), L.smooth, 0xfff1cf, { m, glow: 0.8 }); k.box([x, y0 + 1.15, 0.41], [0.025, q * 1.1, 0.02], L.smooth, 0x8c2a22, { rz: x * 3 + 1, glow: 0.7 }); }
  for (let i = 0; i < 5; i++) k.geo(new THREE.SphereGeometry(0.06, 10, 8), L.smooth, [0xff6a4a, 0xffc14d, gem, 0xffc14d, 0xff6a4a][i], { glow: 0.85, m: M(0.32 + i * 0.17, y0 + 1.06, 0.62) });
  k.box([0.95, y0 + 1.05, 0.62], [0.3, 0.12, 0.5], L.smooth, brass, { s: 1 }); k.bar([0.95, y0 + 1.05, 0.62], [0.95, y0 + 1.62, 0.42], 0.06, L.smooth, 0xdfe6ea); k.geo(new THREE.SphereGeometry(0.11, 12, 10), L.smooth, 0xd2452f, { m: M(0.95, y0 + 1.66, 0.4), spec: 0.6 });
  k.box([0, y0 + 0.62, 1.75], [0.7, 0.14, 0.62], L.cloth, 0xb5533f, { s: 1 }); k.box([0, y0 + 1.05, 2.05], [0.7, 0.75, 0.14], L.cloth, 0xb5533f, { s: 1, rx: 0.12 }); k.cyl([0, y0 + 0.3, 1.75], 0.09, 0.09, 0.6, L.smooth, brass, { n: 10 });
  k.cyl([0.0, y1 - 0.2, 1.4], 0.13, 0.13, 0.22, L.smooth, 0xffd9a0, { n: 10, glow: 1 }); r.light([0, y1 - 0.45, 1.3], [1, 0.78, 0.55], 0.95, 5, 0.7, 0.4);
  // задняя площадка
  r.rail([[-1.36, 1.3, 3.5], [-1.36, 1.3, 5.05], [-0.5, 1.3, 5.05]], 0.95, 0x9c5143, 0.9); r.rail([[1.36, 1.3, 3.5], [1.36, 1.3, 5.05], [0.5, 1.3, 5.05]], 0.95, 0x9c5143, 0.9); r.cask(-0.8, 1.3, 4.3, red);
  k.box([0, 0.95, 5.5], [0.3, 0.24, 0.9], L.smooth, dark, { s: 1 }); k.cyl([0, 0.95, 5.95], 0.2, 0.2, 0.26, L.smooth, brass, { n: 12 });
  // вагон z 6.4…14.4
  bogie(8); bogie(12.8); k.box([0, 1.02, 10.4], [2.7, 0.34, 8], L.plate, 0x9c5143, { s: 1.6 }); k.box([0, 1.02, 10.4], [2.78, 0.1, 8.06], L.smooth, brass, { s: 1.5 }); k.box([0, 1.25, 10.4], [2.86, 0.14, 8.1], L.wood, wood, { s: 1.8, rot: 1 });
  for (const s of [-1, 1]) { for (const e of [0.25, 0.6]) k.box([s * 1.38, 1.3 + e, 10.4], [0.09, 0.26, 7.9], L.wood, 0xe8d6bd, { s: 1.6 }); for (let z = 6.5; z < 14.5; z += 1.3) { k.box([s * 1.4, 1.72, z], [0.15, 0.95, 0.15], L.smooth, copper, { s: 1 }); k.geo(new THREE.SphereGeometry(0.1, 8, 6), L.smooth, brass, { m: M(s * 1.4, 2.22, z) }); } } for (const z of [6.45, 14.35]) for (const e of [0.25, 0.6]) k.box([0, 1.3 + e, z], [2.7, 0.26, 0.09], L.wood, 0xe8d6bd, { s: 1.6 });
  r.crate(-0.55, 1.32, 7.5, 1.05, 0.05); r.crate(0.6, 1.32, 7.7, 1, 1.5, 1); r.crate(-0.5, 2.32, 7.6, 0.85, 0.3); r.crate(0.1, 1.32, 9.3, 1.25, 0.1); r.cask(-0.75, 1.32, 11, teal); r.cask(0.2, 1.32, 11.2, red); r.crate(0.35, 1.32, 13, 1.15, 1.7, 1); r.crate(-0.75, 1.32, 13.2, 0.95, 1.5);
  // брезент поверх ящиков
  k.geo((() => { const g = new THREE.PlaneGeometry(2.7, 2.3, 16, 12); g.rotateX(-PI / 2); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), e = Math.max(Math.abs(x) - 0.85, Math.abs(z) - 0.75, 0); p.setY(i, -e * 1.5 + 0.05 * sin(x * 9 + z * 5) * Math.min(1, e * 4 + 0.2)); p.setX(i, x * (1 - e * 0.18)); } g.computeVertexNormals(); return g; })(), L.cloth, 0x6d9a63, { m: M(0.05, 2.62, 9.35), su: 2, sv: 2 });
  r.gems(-0.5, 1.35, 9.9, 0.55, 5, 44, [0, 1, 0], 0.5);
  return r;
}

// ---- ШАХТА: лифт по этажам в середине круглой лестницы ----
export function shaft() {
  const r = new Room(1), k = r.k, R = 7.4, TOP = 24, N = 40, rise = 11.2;
  k.geo(new THREE.CircleGeometry(R, 40, 0, TAU).rotateX(-PI / 2), L.tile, 0xd7d4cc, { su: R * 2 / 4.4, sv: R * 2 / 4.4, spec: 0.5 });
  { const g = new THREE.RingGeometry(0.01, R, 48, 8).rotateX(-PI / 2), u = g.attributes.uv, p = g.attributes.position; for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i) / 4.4, p.getZ(i) / 4.4); k.geo(g, L.tile, 0xd7d4cc, { m: M(0, 0.012, 0), spec: 0.5 }); }
  const wall = (y0, y1, tint, layer, s) => { for (let i = 0; i < N; i++) { const a = (i / N) * TAU, b = ((i + 1) / N) * TAU; if (y0 < 4 && Math.abs(((a + b) / 2 + PI) % TAU - PI) < 0.24) { if (y1 > 4) k.quad([cos(a) * R, 4, sin(a) * R], [(cos(b) - cos(a)) * R, 0, (sin(b) - sin(a)) * R], [0, y1 - 4, 0], layer, tint, { s, u0: -i * 1.16 }); continue; } k.quad([cos(a) * R, y0, sin(a) * R], [(cos(b) - cos(a)) * R, 0, (sin(b) - sin(a)) * R], [0, y1 - y0, 0], layer, tint, { s, u0: i * 1.16 }); } };
  // нормаль внутрь: обход против часовой
  wall(0, 1.5, teal, L.plate, 3); wall(1.5, TOP, conc, L.concrete, 4);
  for (const y of [1.5, 11, 22]) k.geo(new THREE.TorusGeometry(R - 0.05, 0.11, 6, 48), L.smooth, copper, { m: rot(RX, 0, y, 0), su: 20 });
  for (const y of [9.4, 20.6]) k.geo(new THREE.TorusGeometry(R - 0.1, 0.3, 6, 48), L.plate, red, { m: rot(RX, 0, y, 0), su: 16 });
  // лестница: полтора оборота
  const a0 = 0.95, turns = 1.55, steps = Math.round((rise * turns * 1.35) / 0.27), A = (i) => a0 + (i / steps) * turns * TAU, H = (i) => 0.27 * i, ri = 4.7;
  for (let i = 0; i < steps; i++) {
    const a = A(i), b = A(i + 1.12), y = H(i + 1), c = [[cos(a) * ri, sin(a) * ri], [cos(a) * R, sin(a) * R], [cos(b) * R, sin(b) * R], [cos(b) * ri, sin(b) * ri]];
    k.quad([c[0][0], y, c[0][1]], [c[3][0] - c[0][0], 0, c[3][1] - c[0][1]], [c[1][0] - c[0][0], 0, c[1][1] - c[0][1]], L.concrete, 0xcfc8ba, { s: 2.2, cell: 1.4 }); k.quad([c[3][0], y, c[3][1]], [c[0][0] - c[3][0], 0, c[0][1] - c[3][1]], [c[2][0] - c[3][0], 0, c[2][1] - c[3][1]], L.concrete, 0xcfc8ba, { s: 2.2, cell: 1.4 });
    k.quad([c[1][0], y - 0.27, c[1][1]], [c[0][0] - c[1][0], 0, c[0][1] - c[1][1]], [0, 0.27, 0], L.concrete, 0xa39f97, { s: 2.2 }); k.quad([c[0][0], y - 0.27, c[0][1]], [c[1][0] - c[0][0], 0, c[1][1] - c[0][1]], [0, 0.27, 0], L.concrete, 0xa39f97, { s: 2.2 });
    k.bar([c[0][0], y - 0.02, c[0][1]], [c[1][0], y - 0.02, c[1][1]], 0.07, L.smooth, copper);
    if (y > 2.6) { k.quad([c[0][0], y - 0.62, c[0][1]], [c[1][0] - c[0][0], 0, c[1][1] - c[0][1]], [c[3][0] - c[0][0], 0.27, c[3][1] - c[0][1]], L.concrete, 0x8d8a86, { s: 3 }); }
  }
  // парапет и поручень
  const par = []; for (let i = 0; i <= steps; i += 2) par.push([cos(A(i)) * (ri - 0.08), H(i), sin(A(i)) * (ri - 0.08)]);
  for (let i = 0; i + 1 < par.length; i++) { const p = par[i], q = par[i + 1], d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], low = Math.min(0.75, p[1]); const n = [cos(A(i * 2 + 1)) * 0.22, 0, sin(A(i * 2 + 1)) * 0.22]; k.quad([q[0] - n[0], q[1] - low, q[2] - n[2]], d.map((v) => -v), [0, 1.0 + low, 0], L.concrete, conc, { s: 3, u0: -i }); k.quad([p[0], p[1] - low, p[2]], d, [0, 1.0 + low, 0], L.concrete, conc, { s: 3, u0: i }); k.quad([p[0], p[1] + 1, p[2]], d, [-n[0], 0, -n[2]], L.concrete, 0xd9d2c4, { s: 2 }); }
  k.tube(par.map(([x, y, z]) => [x * 0.975, y + 1.22, z * 0.975]), 0.055, L.smooth, brass, { n: par.length * 2, spec: 0.5 }); for (let i = 0; i < par.length; i += 3) k.bar([par[i][0] * 0.975, par[i][1] + 1, par[i][2] * 0.975], [par[i][0] * 0.975, par[i][1] + 1.22, par[i][2] * 0.975], 0.05, L.smooth, brass);
  // тумбы у входа в лифт
  for (const [s0, s1] of [[-0.98, -0.5], [0.5, 0.86]]) { const n = 7, rr = 4.62, w = 0.55; for (let i = 0; i < n; i++) { const a = s0 + (s1 - s0) * i / n, b = s0 + (s1 - s0) * (i + 1) / n, p = (q, t) => [cos(t) * q, 0, sin(t) * q]; const [o1, o2, i1, i2] = [p(rr, a), p(rr, b), p(rr - w, a), p(rr - w, b)], sub = (u, v) => u.map((e, j) => e - v[j]); k.quad(o2, sub(o1, o2), [0, 1.15, 0], L.concrete, conc, { s: 3 }); k.quad(i1, sub(i2, i1), [0, 1.15, 0], L.concrete, conc, { s: 3 }); k.quad([i1[0], 1.15, i1[2]], sub(i2, i1), sub(o1, i1), L.concrete, 0xd9d2c4, { s: 2 }); if (!i) k.quad(o1, sub(i1, o1), [0, 1.15, 0], L.concrete, conc, { s: 3 }); if (i === n - 1) k.quad(i2, sub(o2, i2), [0, 1.15, 0], L.concrete, conc, { s: 3 }); } k.tube(Array.from({ length: 8 }, (_, i) => { const a = s0 + (s1 - s0) * i / 7; return [cos(a) * (rr - 0.28), 1.34, sin(a) * (rr - 0.28)]; }), 0.055, L.smooth, brass, { spec: 0.5 }); for (const a of [s0 + 0.05, s1 - 0.05]) k.bar([cos(a) * (rr - 0.28), 1.1, sin(a) * (rr - 0.28)], [cos(a) * (rr - 0.28), 1.34, sin(a) * (rr - 0.28)], 0.05, L.smooth, brass); }
  // решётчатая шахта лифта
  const w = 1.95; for (const a of [-1, 1]) for (const b of [-1, 1]) { k.box([a * w, TOP / 2, b * w], [0.24, TOP, 0.24], L.plate, red, { s: 1.4, skip: 'yY', cell: 1.6 }); k.box([a * w, 0.2, b * w], [0.5, 0.4, 0.5], L.smooth, copper, { s: 1 }); }
  for (let y = 3.6; y < TOP; y += 2.4) for (let f = 0; f < 4; f++) k.at(new THREE.Matrix4().makeRotationY(f * PI / 2), (q) => { q.box([w, y, 0], [0.14, 0.16, 2 * w], L.smooth, copper, { s: 1.4 }); q.bar([w, y, -w], [w, y + 2.4, w], 0.07, L.smooth, 0x8a5a4b); q.bar([w, y, w], [w, y + 2.4, -w], 0.07, L.smooth, 0x8a5a4b); });
  for (let f = 1; f < 4; f++) k.at(new THREE.Matrix4().makeRotationY(f * PI / 2), (q) => { for (let i = 1; i < 12; i++) q.box([w, 1.8, -w + (i / 12) * 2 * w], [0.05, 3.6, 0.05], L.smooth, iron, { s: 2, cell: 4 }); q.box([w, 1.2, 0], [0.09, 0.1, 2 * w], L.smooth, copper); });
  // клеть и раздвижная решётка-гармошка
  k.box([0, 0.08, 0], [3.5, 0.16, 3.5], L.mesh, 0xd0c4b2, { s: 1.6 }); k.box([0, 3.35, 0], [3.5, 0.14, 3.5], L.plate, tealD, { s: 1.8 }); k.box([0, 3.22, 0], [3.56, 0.1, 3.56], L.smooth, brass, { s: 1.4 }); for (const z of [-1.62, 1.62]) { k.box([0, 1.15, z], [3.3, 0.08, 0.08], L.smooth, brass); k.box([0, 0.65, z], [3.3, 0.06, 0.06], L.smooth, copper); }
  k.cyl([0, 2.95, 0], 0.14, 0.14, 0.26, L.smooth, 0xffd9a0, { n: 10, glow: 1 }); k.cyl([0, 3.12, 0], 0.26, 0.1, 0.16, L.smooth, tealD, { n: 10 }); r.light([0, 2.6, 0], WARM, 1.9, 7, 1.3, 0.8);
  for (let i = 0; i < 7; i++) { const z = w - 0.12 - i * 0.2, z2 = z - 0.2; k.bar([w, 0.1, z], [w, 3.3, z], 0.045, L.smooth, iron); for (let j = 0; j < 5; j++) { k.bar([w, 0.25 + j * 0.62, z], [w, 0.56 + j * 0.62, z2], 0.03, L.smooth, 0xa8b2b6); k.bar([w, 0.25 + j * 0.62, z2], [w, 0.56 + j * 0.62, z], 0.03, L.smooth, 0xa8b2b6); } }
  for (const s of [-1, 1]) k.tube([[w + 0.05, 0.1, s * 1.72], [w + 0.05, 1.05, s * 1.72], [w + 0.75, 1.05, s * 1.72], [w + 0.75, 0.05, s * 1.72]], 0.05, L.smooth, 0xf0c04c, { n: 22 });
  k.tube([[0.2, 3.4, 0], [0.2, TOP, 0]], 0.04, L.smooth, dark, { curve: false }); k.tube([[-0.2, 3.4, 0], [-0.2, TOP, 0]], 0.04, L.smooth, dark, { curve: false });
  // стойка вызова
  k.box([w + 0.12, 1.55, -2.3], [0.34, 0.62, 0.34], L.smooth, brass, { s: 1 }); k.box([w + 0.12, 0.65, -2.3], [0.16, 1.3, 0.16], L.smooth, copper, { s: 1 }); k.cyl([w + 0.32, 1.62, -2.3], 0.1, 0.1, 0.08, L.smooth, gem, { n: 14, m: RZ, glow: 1 }); k.cyl([w + 0.32, 1.4, -2.3], 0.07, 0.07, 0.06, L.smooth, 0xff7a4a, { n: 12, m: RZ, glow: 0.9 }); r.glows.push({ p: [w + 0.45, 1.6, -2.3], c: [0.3, 1, 0.9], s: 0.5, k: 0.8 });
  // свет по спирали
  for (let i = 0; i < 9; i++) { const a = a0 + 0.35 + i * 1.12, y = H(((a - a0) / (turns * TAU)) * steps) + 2.7; if (y < TOP - 1) { const c = cos(a), s = sin(a); const p = [c * (R - 0.4), y, s * (R - 0.4)]; k.box([c * (R - 0.08), y, s * (R - 0.08)], [0.36, 0.6, 0.36], L.smooth, brass, { s: 1 }); k.cyl(p, 0.13, 0.13, 0.32, L.smooth, 0xffd9a0, { n: 8, glow: 1 }); k.cyl([p[0], y + 0.22, p[2]], 0.22, 0.06, 0.14, L.smooth, tealD, { n: 8 }); r.light([c * (R - 0.9), y, s * (R - 0.9)], WARM, 1.7, 9, 1.2, 0.8); } }
  r.tube([4.6, 3.55, -4.0], 2.2, 'x', 1.7, 9); r.tube([4.6, 3.55, 3.4], 0.01, 'x', 0.7, 7);
  for (const [a, c, rr] of [[-1.35, copper, 0.2], [-1.45, tealD, 0.13], [-1.27, 0x9a4434, 0.1]]) { k.tube([[cos(a) * (R - 0.3), 0, sin(a) * (R - 0.3)], [cos(a) * (R - 0.3), TOP, sin(a) * (R - 0.3)]], rr, L.smooth, c, { curve: false, rad: 10, n: 16 }); r.clamps([cos(a) * (R - 0.3), 0, sin(a) * (R - 0.3)], [cos(a) * (R - 0.3), TOP, sin(a) * (R - 0.3)], rr, 2.6); }
  r.gems(cos(-1.0) * 6.9, 0, sin(-1.0) * 6.9, 0.9, 7, 21); r.crate(cos(-0.7) * 6.3, 0, sin(-0.7) * 6.3, 0.95, 2.4, 1); r.cask(cos(-1.75) * 6.6, 0, sin(-1.75) * 6.6, teal);
  k.occ.push([-1.9, 3.25, -1.9, 1.9, 3.45, 1.9]);
  return r;
}

// ---- ЖИЛОЙ ЭТАЖ ----  коридор вдоль z, ширина 7, высота 4
export function living() {
  const r = new Room(0.95), k = r.k, X = 3.6, Z0 = -26, Z1 = 6, H = 4;
  k.quad([-X, 0, Z1], [2 * X, 0, 0], [0, 0, Z0 - Z1], L.concrete, 0xb5a998, { s: 4, spec: 0.12 }); k.quad([-X, H, Z0], [2 * X, 0, 0], [0, 0, Z1 - Z0], L.concrete, 0xb09c82, { s: 4 });
  for (const s of [-1, 1]) { const a = s < 0 ? Z1 : Z0, d = s < 0 ? Z0 - Z1 : Z1 - Z0; k.quad([s * X, 0, a], [0, 0, d], [0, H, 0], L.brick, 0xffffff, { s: 2.4 }); k.box([s * (X - 0.06), 0.18, (Z0 + Z1) / 2], [0.14, 0.36, Z1 - Z0], L.concrete, 0x9b9184, { s: 3, skip: 'yzZ' }); for (let z = Z0 + 4; z < Z1; z += 6.4) { k.box([s * (X - 0.17), H / 2, z], [0.36, H, 0.8], L.concrete, 0xcdb892, { s: 3, skip: 'yY', occ: 1 }); k.box([s * (X - 0.17), H - 0.3, z], [0.5, 0.4, 0.96], L.smooth, copper, { s: 1.5 }); } k.tube([[s * (X - 0.24), 1.12, Z0], [s * (X - 0.24), 1.12, Z1]], 0.04, L.smooth, brass, { curve: false, n: 20 }); }
  for (let z = Z0 + 4; z < Z1; z += 6.4) k.box([0, H - 0.2, z], [2 * X, 0.4, 0.5], L.plate, 0x9c5143, { s: 2 });
  k.quad([-X, 0, Z0], [2 * X, 0, 0], [0, H, 0], L.brick, 0xe8dcd8, { s: 2.4 });
  // трубы под потолком
  for (const [x, y, rad, c] of [[-1.6, 3.28, 0.2, copper], [-1.15, 3.34, 0.13, 0xe0a24e], [-0.8, 3.36, 0.1, copper], [1.0, 3.3, 0.18, tealD], [1.42, 3.34, 0.13, 0xe0a24e], [1.75, 3.36, 0.1, 0x9a4434], [-2.7, 3.2, 0.26, 0x55626a]]) { k.tube([[x, y, Z0], [x, y, Z1]], rad, L.smooth, c, { curve: false, rad: 10, n: 26, spec: 0.4 }); r.clamps([x, y, Z0], [x, y, Z1], rad, 3.2, x < 0 ? brass : copper); }
  k.tube([[-2.7, 3.2, -8], [-2.9, 3.0, -7.6], [-3.1, 1.6, -7.6], [-3.1, 0, -7.6]], 0.2, L.smooth, 0x55626a, { n: 16 }); k.geo(new THREE.TorusGeometry(0.3, 0.045, 6, 18), L.smooth, 0xd2452f, { m: M(-2.78, 1.5, -7.6, PI / 2) }); for (let i = 0; i < 3; i++) k.bar([-2.78, 1.5 + 0.3 * sin(i * 1.05), -7.6 + 0.3 * cos(i * 1.05)], [-2.78, 1.5 - 0.3 * sin(i * 1.05), -7.6 - 0.3 * cos(i * 1.05)], 0.035, L.smooth, 0xd2452f);
  for (const z of [1.2, -5.6, -18.6]) r.tube([0.1, 3.42, z], 2, 'z', z < -10 ? 1.2 : 0.75, 9);
  // бочка с огнём
  const bx = 0.9, bz = -8.4; r.cask(bx, 0, bz, 0x9fa6a4); k.cyl([bx, 1.22, bz], 0.4, 0.4, 0.06, L.smooth, 0xffb040, { n: 14, glow: 1 }); for (const [dx, dz, h, s, c] of [[0, 0, 1.15, 0.36, 0xff7a24], [0.12, 0.05, 0.85, 0.25, 0xffa53a], [-0.13, 0.04, 0.72, 0.22, 0xffa53a], [0.02, 0.1, 0.62, 0.17, 0xffe08a], [0.05, -0.14, 0.95, 0.2, 0xff8c2c]]) { const g = new THREE.LatheGeometry([[0, 0], [0.75, 0.1], [1, 0.28], [0.72, 0.52], [0.36, 0.76], [0, 1]].map((p) => new THREE.Vector2(...p)), 9); const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) + sin(p.getY(i) * 5 + dx * 30) * 0.35 * p.getY(i)); k.geo(g, L.smooth, c, { glow: 1, m: M(bx + dx, 1.2, bz + dz).multiply(new THREE.Matrix4().makeScale(s, h, s)) }); }
  r.light([bx, 2.15, bz], FIRE, 4.2, 15, 2.6, 0.75); r.lamps.push({ p: [bx, 1.7, bz + 0.9], c: FIRE, k: 1.6, r: 8 });
  // диван
  k.at(M(-2.45, 0, -10.6, PI / 2 + 0.05), (q) => { const c = 0xd98a3c; q.box([0, 0.3, 0], [2.5, 0.42, 1], L.cloth, 0xb56a2e, { s: 1.4, occ: 0 }); for (const s of [-0.58, 0.58]) q.geo(new THREE.SphereGeometry(1, 16, 10), L.cloth, c, { m: new THREE.Matrix4().makeTranslation(s, 0.55, 0.08).multiply(new THREE.Matrix4().makeScale(0.6, 0.18, 0.5)), su: 2, sv: 1 }); q.geo(new THREE.CapsuleGeometry(0.26, 1.9, 6, 14), L.cloth, c, { m: rot(RZ, 0, 0.98, -0.4).multiply(new THREE.Matrix4().makeScale(1.35, 1, 0.8)), su: 2, sv: 3 }); for (const s of [-1, 1]) { q.geo(new THREE.CapsuleGeometry(0.2, 0.62, 6, 12), L.cloth, c, { m: rot(RX, s * 1.24, 0.72, 0) }); q.box([s * 1.24, 0.36, 0], [0.32, 0.56, 0.98], L.cloth, 0xb56a2e, { s: 1.4 }); } q.box([0.4, 0.8, -0.05], [0.42, 0.42, 0.16], L.cloth, teal, { s: 0.8, rx: -0.4, rz: 0.2 }); });
  // коврик, стол, полка, ящики
  k.quad([-1.7, 0.02, -9], [2, 0, 0.12], [0.1, 0, -3.2], L.cloth, 0x9a3f3a, { s: 1.6 }); k.quad([-1.5, 0.028, -9.2], [1.62, 0, 0.1], [0.08, 0, -2.8], L.cloth, 0xe0b25c, { s: 1.6 }); k.quad([-1.38, 0.034, -9.34], [1.4, 0, 0.08], [0.07, 0, -2.52], L.cloth, 0x2f6f77, { s: 1.6 });
  k.box([2.9, 1.9, -13], [0.5, 0.08, 2.6], L.wood, wood, { s: 1.4, rot: 1 }); k.box([2.9, 1.1, -13], [0.5, 0.08, 2.6], L.wood, wood, { s: 1.4, rot: 1 }); k.box([2.9, 0.3, -13], [0.5, 0.08, 2.6], L.wood, wood, { s: 1.4, rot: 1 }); for (const z of [-14.3, -11.7]) k.box([2.9, 1.15, z], [0.5, 2.3, 0.09], L.wood, wood, { s: 1.4, rot: 1 }); for (let i = 0; i < 11; i++) { const h = [1.94, 1.14, 0.34][i % 3], z = -14 + (i * 0.62) % 2.1, c = [teal, red, brass, cream, 0x6d9a63][i % 5]; if (i % 2) k.cyl([2.88, h + 0.16, z], 0.12, 0.1, 0.32, L.smooth, c, { n: 10 }); else k.box([2.9, h + 0.2, z], [0.3, 0.4, 0.16], L.cloth, c, { s: 0.8 }); } r.gems(2.86, 1.95, -12.1, 0.42, 5, 8, [0, 1, 0], 0.6);
  r.crate(-2.7, 0, -4, 1, 1.5); r.crate(-2.75, 0, -2.4, 0.9, 1.7, 1); r.crate(-2.7, 0.95, -4, 0.75, 1.2); r.cask(2.95, 0, -4.8, red); r.cask(2.9, 0, -5.8, teal); r.crate(2.7, 0, -18, 1.1, -1.5, 1);
  // дверь к платформе
  const D = 1.2; k.at(M(X - 0.02, 0, -1.4, -PI / 2), (q) => { for (const s of [-1, 1]) q.box([s * 1.05, 1.4, 0.08], [0.26, 2.8, 0.34], L.smooth, cream, { s: 1.6 }); q.box([0, 2.86, 0.08], [2.36, 0.26, 0.36], L.smooth, cream, { s: 1.6 }); q.box([0, 1.36, 0.06], [1.86, 2.72, 0.14], L.plate, red, { s: 2 }); q.box([-0.45, 1.85, 0.14], [0.3, 0.95, 0.06], L.smooth, 0xbdf6ff, { glow: 0.7 }); q.box([-0.45, 1.85, 0.13], [0.42, 1.07, 0.06], L.smooth, copper); q.box([0, 0.95, 0.15], [1.8, 0.16, 0.03], L.hazard, 0xffffff, { s: 0.8 }); q.box([0.7, 1.15, 0.2], [0.09, 0.4, 0.12], L.smooth, brass); });
  r.sign([X - 0.35, 3.24, -1.4], 1.9, 0.42, 'ПЛАТФОРМА', -PI / 2, '#d8f36a', '#22301a', true); r.light([X - 0.9, 3.1, -1.4], [0.75, 1, 0.35], 0.6, 4, 1.4, 0.25);
  // лампа и растения у стен
  r.sconce([-X, 2.4, -14.6], [1, 0, 0], 1.3, 8); r.gems(-3.3, 0, -20, 1, 8, 13); r.gems(3.35, 0, -22, 0.8, 7, 19);
  const R = mulberry32(5); for (let i = 0; i < 26; i++) { const s = R() < 0.5 ? -1 : 1, x = s * (1.9 + R() * 1.3), z = Z0 + 2 + R() * (Z1 - Z0 - 3); k.quad([x, 0.02 + i * 0.0006, z], [0.34 * cos(i), 0, 0.34 * sin(i)], [0.24 * sin(i), 0.03, -0.24 * cos(i)], L.cloth, [cream, 0xbcae95, 0x8f8778][i % 3], { s: 1 }); }
  return r;
}

// ---- ВОРОТА В СКАЛЕ ----  смотрят в +x, порог в начале координат
export function gate() {
  const r = new Room(0.9), k = r.k, W = 4.6, H = 7.2, D = 9;
  // каменный портал: пилоны, арка, замковый камень
  for (const s of [-1, 1]) { k.box([-1.6, 3.4, s * (W + 1.3)], [4.6, 7.6, 2.6], L.concrete, 0xc7bfae, { s: 3.4, occ: 1 }); k.box([-1.4, 0.35, s * (W + 1.3)], [5.2, 1.5, 3.1], L.concrete, 0xa49d90, { s: 3 }); for (const y of [2.2, 6.3]) k.box([-1.5, y, s * (W + 1.3)], [4.9, 0.34, 2.9], L.smooth, copper, { s: 2 }); k.box([0.78, 4.2, s * (W + 1.3)], [0.14, 2.7, 1.5], L.plate, teal, { s: 1.6 }); k.geo(new THREE.OctahedronGeometry(0.5), L.smooth, gem, { glow: 0.85, m: new THREE.Matrix4().makeTranslation(0.92, 4.2, s * (W + 1.3)).multiply(new THREE.Matrix4().makeScale(0.35, 1.5, 0.75)) }); r.light([1.8, 4.2, s * (W + 1.3)], [0.25, 0.95, 0.9], 0.7, 6, 1.7, 0.4); }
  const n = 16, P = (i, q) => { const a = (i / n) * PI; return [sin(a) * q * 0.62 + 5.2, cos(a) * q]; };
  for (let i = 0; i < n; i++) { const [ay, az] = P(i, W + 0.75), [by, bz] = P(i + 1, W + 0.75); k.bar([-1.4, ay, az], [-1.4, by, bz], i === 7 || i === 8 ? 1.8 : 1.5, L.concrete, i % 2 ? 0xcfc7b6 : 0xb5ad9f, { d: 4.4, s: 2.6 }); const [cy, cz] = P(i, W + 0.02), [dy, dz] = P(i + 1, W + 0.02); k.bar([0.86, cy + 0.1, cz], [0.86, dy + 0.1, dz], 0.26, L.smooth, brass, { d: 0.3 }); }
  k.box([-1.2, 9.35, 0], [4.9, 0.9, 14.6], L.concrete, 0xc7bfae, { s: 3.4 }); k.box([-1.1, 9.95, 0], [5.4, 0.34, 15.2], L.smooth, copper, { s: 2.4 }); for (const s of [-1, 1]) for (const q of [0, 1]) k.box([-1.4, 7.9 + q * 0.7, s * (W + 0.9 + q * -0.9)], [4.5, 1.3, 3.4], L.concrete, 0xb9b1a2, { s: 3 });
  k.geo(new THREE.TorusGeometry(0.95, 0.15, 8, 32), L.smooth, brass, { m: M(1.35, 8.55, 0, PI / 2) }); k.geo(new THREE.CylinderGeometry(0.88, 0.88, 0.16, 28), L.plate, tealD, { m: rot(RZ, 1.3, 8.55, 0) }); for (let i = 0; i < 4; i++) k.geo(new THREE.OctahedronGeometry(1), L.smooth, i % 2 ? copper : brass, { m: new THREE.Matrix4().makeTranslation(1.45, 8.55, 0).multiply(new THREE.Matrix4().makeRotationX(i * PI / 4)).multiply(new THREE.Matrix4().makeScale(0.1, i % 2 ? 0.55 : 0.8, 0.13)) }); k.geo(new THREE.OctahedronGeometry(0.26), L.smooth, gem, { glow: 1, m: M(1.5, 8.55, 0) }); r.glows.push({ p: [1.9, 8.55, 0], c: [0.3, 1, 0.92], s: 1.5, k: 0.5 });
  // створки: толстые, в раме, с засовами. Левая почти закрыта, правая отворена
  for (const [s, open] of [[-1, 0.5], [1, 1.12]]) {
    const w = W - 0.05, m = new THREE.Matrix4().makeTranslation(-0.6, 0.12, s * W).multiply(new THREE.Matrix4().makeRotationY(s * open));
    k.at(m, (q) => { // в осях створки: петли в нуле, полотно идёт к середине
      const d = -s, hh = (u) => 5 + 0.62 * sqrt(Math.max(0, W * W - (W - u) ** 2)) + 0.02, N = 9; for (let i = 0; i < N; i++) { const u = (i + 0.5) * w / N, h = hh(u); q.box([0, h / 2, d * u], [0.26, h, w / N + 0.01], L.plate, teal, { s: 2.6, u0: i * w / N, skip: i ? (d > 0 ? 'z' : 'Z') : '' }); }
      for (const [e, t] of [[0.06, 0.34], [w - 0.18, 0.34], [w / 2, 0.24]]) { const h = hh(Math.max(0.3, e)); q.box([0, h / 2, d * (e + 0.05)], [0.42, h, t], L.plate, red, { s: 1.5 }); } for (const y of [0.25, 2.5, 4.9]) { q.box([0, y, d * w / 2], [0.42, 0.36, w], L.plate, red, { s: 1.5 }); for (let i = 0; i < 9; i++) for (const f of [-1, 1]) q.geo(new THREE.SphereGeometry(0.075, 7, 5), L.smooth, brass, { m: M(f * 0.22, y, d * (0.3 + i * (w - 0.6) / 8)) }); }
      for (const f of [-1, 1]) { q.bar([f * 0.2, 0.45, d * 0.35], [f * 0.2, 2.35, d * (w / 2 - 0.2)], 0.16, L.smooth, copper, { d: 0.07 }); q.bar([f * 0.2, 2.35, d * (w / 2 + 0.25)], [f * 0.2, 0.45, d * (w - 0.4)], 0.16, L.smooth, copper, { d: 0.07 }); q.geo(new THREE.TorusGeometry(0.52, 0.08, 8, 24), L.smooth, brass, { m: M(f * 0.42, 3.65, d * (w - 1.25), PI / 2) }); for (let i = 0; i < 3; i++) q.bar([f * 0.42, 3.65 + 0.5 * cos(i * 1.047), d * (w - 1.25) + 0.5 * sin(i * 1.047)], [f * 0.42, 3.65 - 0.5 * cos(i * 1.047), d * (w - 1.25) - 0.5 * sin(i * 1.047)], 0.07, L.smooth, brass); q.cyl([f * 0.3, 3.65, d * (w - 1.25)], 0.12, 0.12, 0.3, L.smooth, copper, { n: 10, m: RZ }); }
      for (const y of [1, 3.8]) q.cyl([0, y, 0], 0.27, 0.27, 0.7, L.smooth, brass, { n: 12 });
    });
  }
  // зал за воротами
  k.quad([-D, 0.1, W], [D + 1.4, 0, 0], [0, 0, -2 * W], L.tile, 0xd7d4cc, { s: 4.4, spec: 0.3 }); for (const s of [-1, 1]) k.quad(s > 0 ? [0.6, 0, W] : [-D, 0, -W], s > 0 ? [-D - 0.6, 0, 0] : [D + 0.6, 0, 0], [0, 6.2, 0], L.concrete, conc, { s: 4 });
  for (let i = 0; i < n; i++) { const [ay, az] = P(i, W), [by, bz] = P(i + 1, W); k.quad([0.6, ay, az], [-D - 0.6, 0, 0], [0, by - ay, bz - az], L.concrete, 0xaaa59c, { s: 4 }); }
  k.quad([-D, 0, W], [0, 0, -2 * W], [0, 8.4, 0], L.concrete, 0x8d8c8a, { s: 4 }); k.box([-D + 0.2, 1.7, 0], [0.4, 3.4, 3], L.smooth, 0x1c2a30); for (const s of [-1, 1]) k.box([-D + 0.3, 1.8, s * 1.7], [0.6, 3.6, 0.45], L.plate, red, { s: 1.5 }); k.box([-D + 0.3, 3.7, 0], [0.7, 0.5, 4], L.plate, red, { s: 1.5 }); r.sign([-D + 0.72, 4.5, 0], 3.6, 0.8, 'К ПОЕЗДАМ', PI / 2, '#174f5a', '#ffe9b8', true);
  r.sconce([-4.5, 2.9, -W], [0, 0, 1], 1.8, 9); r.sconce([-4.5, 2.9, W], [0, 0, -1], 1.8, 9); r.light([-7, 5.4, 0], WARM, 2.2, 13, 2.2, 0.5); k.cyl([-7, 5.6, 0], 0.2, 0.2, 0.36, L.smooth, 0xffd9a0, { n: 10, glow: 1 }); k.cyl([-7, 5.88, 0], 0.42, 0.1, 0.24, L.smooth, tealD, { n: 12 });
  for (const s of [-1, 1]) r.sconce([0.72, 3.05, s * (W + 1.3)], [1, 0, 0], 1.7, 8);
  r.crate(-3.4, 0.1, 3.4, 1.05, 0.2, 1); r.crate(-5.2, 0.1, 3.5, 1.1, 0); r.cask(-3.6, 0.1, -3.7, teal); r.cask(-4.6, 0.1, -3.5, red);
  // рельсы вагонеток, ступени, кристаллы и камни у порога
  for (let i = 0; i < 3; i++) k.box([1.6 + i * 0.7, 0.0 - i * 0.16, 0], [0.75, 0.3, 11 + i * 0.9], L.concrete, i % 2 ? 0xb9b1a2 : 0xcfc7b6, { s: 2.6 });
  r.gems(2.6, -0.2, 7.3, 1.5, 9, 3); r.gems(2.2, -0.2, -7.6, 1.2, 8, 4); r.gems(2.9, -0.2, -6.4, 0.7, 6, 14);
  r.k.occ.push([-10, 9, -8, 1, 10, 8]);
  return r;
}
