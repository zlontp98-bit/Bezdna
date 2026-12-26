import * as THREE from '../vendor/three.min.js';
import { part, merge, T, propMaterial } from './flora.js';
import { star, lantern } from './lodge.js';
import { caveRock } from './cave.js';
import { mulberry32, fbm } from './noise.js';
import * as P from './lift-plan.js';

// Рисунок «Подъёмника»: копёр на лугу, клеть, ствол, станция, штольня и башня в долине.
// Зелёная медь, морёный дуб и тёплые фонари те же, что у дома следопытов (lodge.js).
const { sin, cos, PI, hypot } = Math, TAU = PI * 2;
const oak = 0x7a4c33, dark = 0x4a2e26, pale = 0x9a6a43, copper = 0xd78142, brass = 0xffc963, iron = 0x3f4c57;
const teal = 0x23737a, deepTeal = 0x17505a, stone = 0xa9a49a, slab = 0x8d8a86, gem = 0x50f9e3, amber = 0xffab45, leaf = 0x5f9a45;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0), BOX = new THREE.BoxGeometry(), GEM = new THREE.OctahedronGeometry(1);

// Набор деталей одной модели. Всё сливается в одну сетку.
function kit() {
  const parts = [];
  const add = (g, color, m, fx) => { parts.push(part(g, color, { ...fx, m })); return k; };
  const k = {
    parts, add,
    box: (w, h, d, c, x, y, z, ry = 0, rz = 0, fx) => add(BOX, c, T(x, y, z, w, h, d, ry, rz), fx),
    cyl: (a, b, h, n, c, x, y, z, fx) => add(new THREE.CylinderGeometry(a, b, h, n), c, T(x, y, z), fx),
    beam(a, b, w, c, fx, d = w) {
      const A = V(...a), B = V(...b), dir = B.clone().sub(A), l = dir.length();
      const q = new THREE.Quaternion().setFromUnitVectors(UP, dir.normalize());
      return add(BOX, c, new THREE.Matrix4().compose(A.add(B).multiplyScalar(0.5), q, V(w, l, d)), fx);
    },
    tube: (pts, r, c, n = 14, rad = 6, fx) =>
      add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => V(...p))), n, r, rad), c, null, fx),
    ring(r, t, c, y, n = 24, fx) {
      return add(new THREE.TorusGeometry(r, t, 5, n), c, new THREE.Matrix4().makeRotationX(PI / 2).setPosition(0, y, 0), fx);
    },
    disc: (r0, r1, y, c, n = 32, fx) => add(new THREE.RingGeometry(r0, r1, n).rotateX(-PI / 2), c, T(0, y, 0), fx),
    // кристаллы пучком
    gems(x, y, z, s, n, seed, down = 1) {
      const R = mulberry32(seed);
      for (let i = 0; i < n; i++) {
        const a = R() * TAU, r = i ? s * (0.25 + 0.35 * R()) : 0, h = s * (i ? 0.45 + 0.4 * R() : 1);
        add(GEM, i % 3 === 1 ? 0x8fdcff : gem, new THREE.Matrix4().compose(V(x + cos(a) * r, y + down * h * 0.4, z + sin(a) * r),
          new THREE.Quaternion().setFromEuler(new THREE.Euler(cos(a) * 0.4, 0, -sin(a) * 0.4)), V(h * 0.22, h * 0.62, h * 0.22)), { glow: 0.62 });
      }
      return k;
    },
    // плющ вокруг стойки: pts — ось, от корня вверх
    ivy(pts, r, seed, flowers = 0xffa6c9) {
      const R = mulberry32(seed), c = new THREE.CatmullRomCurve3(pts.map((p) => V(...p))), n = Math.ceil(c.getLength() * 3.2);
      const line = [];
      for (let i = 0; i <= n; i++) {
        const u = i / n, q = c.getPoint(u), a = u * n * 0.42, rr = r * (1.05 + 0.2 * R());
        q.x += cos(a) * rr; q.z += sin(a) * rr; line.push(q.toArray());
        const s = (0.16 + 0.17 * R()) * (1 - u * 0.45);
        add(new THREE.IcosahedronGeometry(1, 0), [leaf, 0x3f7d43, 0x7fb552][i % 3], T(q.x, q.y, q.z, s * 1.3, s * 0.75, s * 1.3, R() * 6, R() - 0.5), { sway: 0.12 });
        if (i % 6 === 3) add(GEM, flowers, T(q.x + cos(a) * 0.14, q.y + 0.05, q.z + sin(a) * 0.14, 0.085), { glow: 0.45, sway: 0.12 });
      }
      return k.tube(line, 0.035, 0x4d5a2d, n, 4);
    },
    // часть в своих осях: fn рисует в k2, m ставит на место
    sub(m, fn) { const s = kit(); fn(s); for (const g of s.parts) { g.applyMatrix4(m); parts.push(g); } return k; },
    mesh(x, y, z) { const m = new THREE.Mesh(merge(parts), propMaterial()); m.position.set(x, y, z); return m; },
  };
  return k;
}
// Крыша-колокол с загнутым краем: медные рёбра, тёмная подшивка.
function bell(k, profile, y, n, c = teal, rib = copper) {
  const pts = profile.map(([r, h]) => new THREE.Vector2(r, h));
  const top = new THREE.LatheGeometry(pts, n), low = top.clone();
  const ix = low.index.array;
  for (let i = 0; i < ix.length; i += 3) [ix[i], ix[i + 1]] = [ix[i + 1], ix[i]];
  k.add(top, c, T(0, y, 0)); k.add(low, dark, T(0, y - 0.06, 0));
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    k.tube(profile.map(([r, h]) => [sin(a) * r, y + h + 0.03, cos(a) * r]), 0.055, rib, 7, 4);
  }
  const [r0, h0] = profile[0];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU, b = ((i + 1) / n) * TAU;
    k.beam([sin(a) * r0, y + h0, cos(a) * r0], [sin(b) * r0, y + h0, cos(b) * r0], 0.13, rib);
  }
}
function wheel(k, r, x) {
  const rot = new THREE.Matrix4().makeTranslation(0, 0, x);
  k.add(new THREE.TorusGeometry(r, 0.13, 6, 32), brass, rot);
  k.add(new THREE.TorusGeometry(r * 0.86, 0.07, 5, 32), copper, rot);
  for (let i = 0; i < 8; i++) {
    const a = (i * TAU) / 8;
    k.beam([cos(a) * 0.3, sin(a) * 0.3, x], [cos(a) * r * 0.95, sin(a) * r * 0.95, x], 0.1, i % 2 ? copper : iron);
  }
  k.add(new THREE.CylinderGeometry(0.36, 0.36, 0.3, 10).rotateX(PI / 2), copper, rot);
  for (const s of [-1, 1]) k.add(GEM, gem, T(0, 0, x + s * 0.17, 0.17, 0.17, 0.1), { glow: 0.7 });
}
function sign(text, w, h, bg = '#17505a') {
  const c = document.createElement('canvas'); c.width = 1024; c.height = Math.round((1024 * h) / w);
  const g = c.getContext('2d'), H = c.height;
  g.fillStyle = bg; g.fillRect(0, 0, 1024, H);
  g.strokeStyle = '#ffc963'; g.lineWidth = 12; g.strokeRect(20, 20, 984, H - 40);
  let size = H * 0.5; g.font = `800 ${size}px sans-serif`;
  size *= Math.min(1, 850 / g.measureText(text).width); g.font = `800 ${size}px sans-serif`;
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#ffe6b0'; g.fillText(text, 512, H * 0.53);
  const t = new THREE.CanvasTexture(c); t.anisotropy = 4;
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t }));
}
const turn = (x, y, z, ry) => new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z);

// ---------- луг ----------
function headframe() {
  const g = new THREE.Group(), k = kit();
  g.position.set(P.X, P.TOP, P.Z);
  // площадка: каменное кольцо с медным ободом у ствола
  k.add(new THREE.CylinderGeometry(6.02, 6.35, 1.5, 28, 1, true), stone, T(0, -0.75, 0), { stone: 1 });
  k.disc(P.RS, 6.05, 0, slab, 40, { stone: 1 });
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * TAU, r = 4.95;
    k.box(1.42, 0.09, 1.65, i % 2 ? 0xb3aca0 : 0x99958f, cos(a) * r, 0.0, sin(a) * r, -a + PI / 2, 0, { stone: 1 });
  }
  k.ring(P.RS + 0.1, 0.13, brass, 0.03, 36); k.ring(6.02, 0.1, copper, -0.06, 36);
  // стенка колодца под площадкой, видна только изнутри
  const well = new THREE.CylinderGeometry(P.RS, P.RS, 1.6, 28, 1, true); well.scale(-1, 1, 1);
  k.add(well, stone, T(0, -0.8, 0), { stone: 1 });
  for (let i = 0; i < 2; i++) {
    k.box(0.75, 0.9, 3.4 + i * 0.5, i ? stone : 0xb8b1a4, -6.35 - i * 0.62, -0.76 - i * 0.31, 0, 0, 0, { stone: 1 });
  }
  // ноги копра
  const legs = [[1, 1], [1, -1], [-1, -1], [-1, 1]];
  const at = (y) => 1.25 + 2.55 * (1 - y / 12) ** 1.5;           // расстояние ноги от оси на высоте y
  const L = ([a, b], y) => [a * at(y), y, b * at(y)];
  for (const l of legs) {
    k.tube([0, 2, 4, 6.5, 9, 12].map((y) => L(l, y)), 0.29, oak, 16, 7);
    k.box(1.15, 0.7, 1.15, stone, l[0] * 3.8, 0.3, l[1] * 3.8, 0, 0, { stone: 1 });
    k.box(0.84, 0.14, 0.84, copper, l[0] * 3.75, 0.72, l[1] * 3.75);
    for (const y of [3.2, 8.2, 11.6]) { const p = L(l, y); k.box(0.74, 0.2, 0.74, copper, ...p); }
  }
  for (const [y, w] of [[3.2, 0.3], [8.2, 0.26], [11.6, 0.34]]) legs.forEach((l, i) => {
    const q = legs[(i + 1) % 4];
    if (y > 4 || i !== 2) k.beam(L(l, y), L(q, y), w, dark);
    if (y === 8.2) { k.beam(L(l, 8.2), L(q, 11.6), 0.17, dark); k.beam(L(q, 8.2), L(l, 11.6), 0.17, dark); }
  });
  bell(k, [[4.95, -0.1], [4.3, 0.12], [3.5, 0.75], [2.75, 1.7], [2.2, 2.5]], 4.2, 8);
  k.ring(2.2, 0.16, brass, 6.7, 16);
  for (let i = 0; i < 8; i++) { const a = ((i + 0.5) / 8) * TAU; lantern(k.parts, sin(a) * 4.5, 3.72, cos(a) * 4.5, 1.25); k.box(0.03, 0.4, 0.03, iron, sin(a) * 4.5, 4.15, cos(a) * 4.5); }
  // звезда путеводной гильдии на фасаде и опоры колёс
  k.sub(turn(-2.35, 9.35, 0, -PI / 2), (s) => star(s.parts, 0, 0, 0, 0.95));
  for (const s of [-1, 1]) {
    k.beam([-1.25, 11.6, s * 1.2], [0, 13.6, s * 1.2], 0.3, oak); k.beam([1.25, 11.6, s * 1.2], [0, 13.6, s * 1.2], 0.3, oak);
    k.box(0.5, 0.42, 0.42, copper, 0, 13.6, s * 1.2);
    k.box(0.3, 0.16, 3.2, dark, s * 1.25, 11.75, 0);
  }
  k.box(0.2, 0.2, 2.9, iron, 0, 13.6, 0);
  // домик лебёдки с восточной стороны
  k.sub(turn(7.4, -0.95, 0, 0), (s) => {
    s.box(2.6, 0.9, 3.4, stone, 0, 0.35, 0, 0, 0, { stone: 1 });
    for (const [x, z] of [[-1.1, -1.5], [-1.1, 1.5], [1.1, -1.5], [1.1, 1.5]]) s.box(0.22, 2.2, 0.22, oak, x, 1.8, z);
    s.add(new THREE.CylinderGeometry(0.72, 0.72, 2.1, 14).rotateX(PI / 2), copper, T(0, 1.62, 0));
    for (const z of [-1.1, 1.1]) s.add(new THREE.CylinderGeometry(0.98, 0.98, 0.12, 14).rotateX(PI / 2), brass, T(0, 1.62, z));
    for (let i = -4; i <= 4; i++) s.add(new THREE.TorusGeometry(0.75, 0.045, 4, 14), 0xc9a878, T(0, 1.62, i * 0.2));
    for (const sd of [-1, 1]) { s.box(1.85, 0.12, 4.1, teal, sd * 0.8, 3.2, 0, 0, -sd * 0.5); s.box(0.12, 0.16, 4.2, copper, sd * 1.6, 2.79, 0); }
    s.box(0.2, 0.2, 4.3, copper, 0, 3.62, 0); s.gems(0, 3.7, 1.9, 0.5, 1, 5); s.gems(0, 3.7, -1.9, 0.5, 1, 6);
  });
  for (const s of [-0.45, 0.45]) k.beam([1.7, 14.1, s], [7.1, 1.2, s], 0.05, 0x8a7a63);
  // вход: арка с вывеской, столбики с кристаллами
  for (const s of [-1, 1]) {
    k.box(0.7, 0.8, 0.7, stone, -6.7, -0.6, s * 2.45, 0, 0, { stone: 1 });
    k.tube([[-6.7, -0.3, s * 2.45], [-6.72, 1.4, s * 2.42], [-6.7, 2.7, s * 2.15], [-6.7, 3.35, s * 1.2], [-6.7, 3.5, 0]], 0.16, oak, 14, 6);
    k.box(0.44, 0.16, 0.44, copper, -6.7, 0.1, s * 2.45); lantern(k.parts, -7.0, 2.1, s * 2.35, 1.1); k.beam([-6.7, 2.55, s * 2.3], [-7.0, 2.5, s * 2.35], 0.05, iron);
    k.box(0.34, 1.0, 0.34, stone, -8.6, -0.62, s * 1.9, 0.4, 0, { stone: 1 }); k.gems(-8.6, 0.05, s * 1.9, 0.5, 3, 11 + s);
  }
  k.box(0.14, 1.06, 3.7, copper, -6.7, 2.9, 0); k.gems(-6.7, 3.65, 0, 0.6, 3, 21);
  // плющ, мох, груз у площадки
  k.ivy([0, 2, 4, 6.5, 8.5].map((y) => L(legs[1], y)), 0.33, 31); k.ivy([0, 1.6, 3.4, 5].map((y) => L(legs[3], y)), 0.33, 32, 0xffe08a);
  k.ivy([[-6.7, -0.6, -2.45], [-6.72, 1.3, -2.42], [-6.7, 2.5, -2.2]], 0.2, 33);
  const R = mulberry32(77);
  for (let i = 0; i < 15; i++) {
    const a = 0.75 + (i / 15) * 4.8 + R() * 0.2, s = 0.35 + R() * 0.5; // запад оставляем свободным
    const b = a + PI; k.add(new THREE.IcosahedronGeometry(1, 1), [0x55803c, 0x6d9a45][i % 2], T(cos(b) * 6.35, -0.8 + R() * 0.25, sin(b) * 6.35, s * 1.4, s * 0.6, s, R() * 6), { stone: 5 });
  }
  for (const [x, z, s, a] of [[-1.9, 5.05, 0.95, 0.3], [-0.75, 5.2, 0.75, -0.2], [-1.65, 5.1, 0.6, 0.8]]) crate(k, x, s === 0.6 ? 0.95 : 0, z, s, a);
  const m = k.mesh(0, 0, 0); m.frustumCulled = false; g.add(m);
  const w = kit(); wheel(w, 1.75, -0.62); wheel(w, 1.75, 0.62);
  const wheels = w.mesh(0, 13.6, 0); g.add(wheels);
  const board = sign('ПОДЪЁМНИК', 3.5, 0.86); board.position.set(-6.79, 2.9, 0); board.rotation.y = -PI / 2; g.add(board);
  const grate = grating(); grate.position.y = 0.02; g.add(grate);
  g.traverse((o) => o.layers.set(2)); // видно только с поверхности (main.js, зоны)
  return { root: g, wheels, grate };
}
function crate(k, x, y, z, s, ry) {
  k.sub(turn(x, y, z, ry), (c) => {
    c.box(s, s, s, oak, 0, s / 2, 0);
    for (const h of [0.1, 0.9]) c.box(s * 1.06, s * 0.12, s * 1.06, dark, 0, s * h, 0);
    for (const a of [-1, 1]) for (const b of [-1, 1]) c.box(s * 0.14, s, s * 0.14, copper, a * s * 0.47, s / 2, b * s * 0.47);
  });
}
// Решётка, что закрывает ствол, пока клеть не здесь.
function grating() {
  const k = kit();
  k.disc(0, P.RS, -0.12, 0x0b1216, 28);
  for (let i = -4; i <= 4; i++) {
    const w = Math.sqrt(P.RS ** 2 - (i * 0.7) ** 2) * 2;
    k.box(w, 0.07, 0.09, iron, 0, 0, i * 0.7); k.box(0.09, 0.07, w, iron, i * 0.7, -0.03, 0);
  }
  k.box(6.3, 0.1, 0.24, copper, 0, 0.01, 0); k.ring(P.RS - 0.1, 0.09, copper, 0, 28);
  const m = k.mesh(0, 0, 0); return m;
}

// ---------- клеть ----------
export const DOORS = [0, 1, 2, 3].map((i) => (i * PI) / 2);
function cage() {
  const k = kit(), r = P.RC;
  k.cyl(r, r - 0.15, 0.24, 24, dark, 0, -0.13, 0);
  for (let i = -5; i <= 5; i++) { const w = Math.sqrt((r - 0.1) ** 2 - (i * 0.42) ** 2) * 2; k.box(w, 0.05, 0.4, i % 2 ? oak : pale, 0, -0.005, i * 0.42); }
  k.ring(r - 0.03, 0.09, brass, -0.02, 28);
  k.sub(new THREE.Matrix4().makeRotationX(-PI / 2).setPosition(0, 0.0, 0), (s) => {
    for (let i = 0; i < 8; i++) { const a = (i * TAU) / 8, l = i % 2 ? 0.5 : 0.95; s.add(GEM, i % 2 ? copper : brass, T(-sin(a) * l * 0.5, cos(a) * l * 0.5, 0.01, 0.11, l * 0.5, 0.03, 0, a)); }
  });
  for (let i = 0; i < 8; i++) {
    const a = ((i + 0.5) * TAU) / 8, x = cos(a) * (r - 0.12), z = sin(a) * (r - 0.12);
    k.box(0.13, 3.05, 0.13, iron, x, 1.5, z, -a); k.box(0.2, 0.14, 0.2, copper, x, 1.12, z, -a); k.box(0.22, 0.2, 0.22, copper, x, 0.1, z, -a);
  }
  // решётчатые бока по диагоналям, четыре проёма по сторонам света
  for (let i = 0; i < 4; i++) {
    const a0 = (2 * i + 0.5) * TAU / 8, m = a0 + TAU / 16, c = (q, h) => [cos(q) * (r - 0.12), h, sin(q) * (r - 0.12)];
    const A = a0, B = a0 + TAU / 8;
    k.beam(c(A, 1.12), c(B, 1.12), 0.1, brass); k.beam(c(A, 0.18), c(B, 0.18), 0.09, copper);
    k.beam(c(A, 0.2), c(B, 1.1), 0.06, copper); k.beam(c(B, 0.2), c(A, 1.1), 0.06, copper);
    const p = c(m, 0.65), n = 0.94; k.add(GEM, gem, T(p[0] * n, 0.65, p[2] * n, 0.13), { glow: 0.65 });
  }
  k.ring(r - 0.12, 0.1, brass, 3.02, 28);
  bell(k, [[2.85, 0], [2.45, 0.18], [1.75, 0.72], [0.95, 1.2], [0.35, 1.75]], 3.0, 8);
  k.cyl(0.2, 0.36, 0.3, 8, brass, 0, 4.85, 0); k.gems(0, 5.0, 0, 0.55, 1, 3);
  lantern(k.parts, 0, 2.62, 0, 1.4);
  // пульт с рычагом
  k.sub(turn(1.62, 0, -1.62, 0.8), (s) => {
    s.box(0.36, 0.86, 0.3, deepTeal, 0, 0.43, 0); s.box(0.46, 0.1, 0.4, copper, 0, 0.88, 0);
    s.beam([0, 0.9, 0], [0.16, 1.32, 0], 0.05, brass); s.add(GEM, 0xff7a4a, T(0.17, 1.36, 0, 0.09), { glow: 0.7 });
  });
  const m = k.mesh(P.X, P.TOP, P.Z); m.frustumCulled = false;
  return m;
}

// ---------- порода ----------
// Поверхность из рядов точек. Лицо смотрит внутрь хода; keep решает, рисовать ли клетку.
function rockGrid(rows, keep = () => true, flip = false) {
  const nU = rows[0].length, pos = [], idx = [];
  for (const r of rows) for (const p of r) pos.push(...p);
  for (let i = 0; i + 1 < rows.length; i++) for (let j = 0; j + 1 < nU; j++) {
    if (!keep(rows[i][j], rows[i + 1][j + 1], rows[i][j + 1], rows[i + 1][j])) continue;
    const a = i * nU + j, b = a + 1, c = a + nU, d = c + 1;
    if (flip) idx.push(a, c, b, b, c, d); else idx.push(a, b, c, b, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  const ab = new Float32Array(pos.length); for (let i = 0; i < ab.length; i += 3) ab[i] = 0.08;
  g.setAttribute('aB', new THREE.BufferAttribute(ab, 3));
  g.computeBoundingSphere();
  return new THREE.Mesh(g, caveRock());
}
const rough = (x, y, z, k) => k * (0.5 + 0.5 * fbm(x * 0.33 + y * 0.21, z * 0.33 - y * 0.27, 2));

// ---------- ствол ----------
function shaft() {
  const g = new THREE.Group();
  const SEG = 22;
  const tube = (y1, y0) => {
    const rows = [], n = Math.ceil((y1 - y0) / 2.4);
    for (let i = 0; i <= n; i++) {
      const y = y1 + (y0 - y1) * i / n, row = [];
      for (let j = 0; j <= SEG; j++) {
        const a = ((j % SEG) / SEG) * TAU, r = P.RS + rough(cos(a) * 9, y, sin(a) * 9, 0.55) * (i && i < n ? 1 : 0.2);
        row.push([P.X + cos(a) * r, y, P.Z + sin(a) * r]);
      }
      rows.push(row);
    }
    g.add(rockGrid(rows, undefined, true));
  };
  const roof = P.hallRoof(P.X);
  tube(P.TOP - 1.5, -120); tube(-120, roof - 0.7); tube(P.ST - 0.9, P.VAULT - 3.5);
  // крепь, направляющие и фонари — кусками, чтобы невидимые отсекались
  for (let top = -4; top > P.VAULT; top -= 60) {
    const k = kit(), low = Math.max(P.VAULT - 2, top - 60);
    for (let y = top; y > low; y -= 6) {
      if (y < roof + 0.4 && y > P.ST - 1) continue;
      for (let i = 0; i < 8; i++) {
        const a = (i * TAU) / 8, b = ((i + 1) * TAU) / 8, r = P.RS + 0.02;
        k.beam([cos(a) * r, y, sin(a) * r], [cos(b) * r, y, sin(b) * r], 0.26, i % 2 ? oak : dark);
      }
      const n = Math.round(-y / 6), a = n * 0.8;
      if (n % 2 === 0) for (const s of [0, PI]) lantern(k.parts, cos(a + s) * 2.92, y - 0.42, sin(a + s) * 2.92, 0.95);
      if (n % 5 === 3) k.gems(cos(a) * 3.05, y + 1.8, sin(a) * 3.05, 0.6, 4, 900 + n);
    }
    for (let i = 0; i < 4; i++) {
      const a = ((i + 0.5) * TAU) / 4, x = cos(a) * 2.86, z = sin(a) * 2.86, hallTop = roof - 0.2;
      for (const [t, b] of [[top + 3, Math.max(low, hallTop)], [Math.min(top, P.ST - 0.6), low]]) if (t > b && !(t < hallTop && t > P.ST)) k.box(0.13, t - b, 0.13, iron, x, (t + b) / 2, z);
    }
    const m = k.mesh(P.X, 0, P.Z); g.add(m);
  }
  return g;
}

// ---------- станция ----------
const { x0, x1, z0, z1, edge, rail } = P.HALL, HX = (x0 + x1) / 2, HW = (x1 - x0) / 2, ST = P.ST;
// контур зала: от подножия западной стены через свод к восточной; s — 0..1
function profile(s, out = 0) {
  if (s < 0.22) return [x0 - out, ST - 1.2 + (P.HALL.side + 1.2) * (s / 0.22)];
  if (s > 0.78) return [x1 + out, ST - 1.2 + (P.HALL.side + 1.2) * ((1 - s) / 0.22)];
  const a = PI * (1 - (s - 0.22) / 0.56);
  return [HX + cos(a) * (HW + out), ST + P.HALL.side + sin(a) * (P.HALL.rise + out)];
}
export const LAMPS = [-17, -25, -33, -41, -49, -57].map((z) => [HX - 0.6, ST + 6.4, z]);
export const CRATES = [[157.2, -27.5, 0.2], [157, -44, -0.3], [165, -52.5, 0.5], [158.2, -63, 0.15]];
export const CASKS = [[157, -36.4], [165.4, -62.8]];
const PILES = [[157.1, -52.8, 1.3], [156.6, -11.5, 1.2]];
export const BLOCKS = [...PILES.map(([x, z, r]) => [x, z, r]), [156.6, -21.5, 0.55], [156.6, -23, 0.55], [156.6, -31.2, 0.55], [156.6, -32.7, 0.55],
  [156.6, -57.2, 0.55], [156.6, -58.7, 0.55]];
function station() {
  const g = new THREE.Group();
  const rows = [], NU = 26;
  for (let z = z1; z >= z0 - 0.01; z -= 2) {
    const row = [];
    for (let j = 0; j <= NU; j++) { const s = j / NU, [px, py] = profile(s), o = rough(px * 1.7, py, z, 0.7); const q = profile(s, o); row.push([q[0], q[1], z]); }
    rows.push(row);
  }
  g.add(rockGrid(rows, (a, b) => !(a[1] > ST + 7 && hypot((a[0] + b[0]) / 2 - P.X, (a[2] + b[2]) / 2 - P.Z) < P.RS + 0.4), true));
  // торцы: веер от пола к своду; в северном — проём штольни
  for (const [z, open] of [[z1, false], [z0, true]]) {
    const wall = [];
    for (let i = 0; i <= 9; i++) {
      const row = [];
      for (let j = 0; j <= 30; j++) {
        const x = x0 - 0.8 + (HW * 2 + 1.6) * (j / 30), h = P.hallRoof(Math.max(x0, Math.min(x1, x))) + 0.9, y = ST - 1.3 + (h - ST + 1.3) * (i / 9);
        const near = open && Math.abs(x - rail) < 3.4 && y < ST + 4;
        row.push([x, y, z + (open ? -1 : 1) * (near ? 0 : rough(x, y, z, 0.8))]);
      }
      wall.push(row);
    }
    g.add(rockGrid(wall, (a, b) => !(open && Math.abs((a[0] + b[0]) / 2 - rail) < P.TW - 0.1 && (a[1] + b[1]) / 2 < ST - 1 + P.TH - 0.4), !open));
  }
  // ложе пути
  const bed = [];
  for (let z = z1 + 0.5; z >= z0 - 0.5; z -= 3) bed.push([edge - 0.4, (edge + x1) / 2, x1 + 0.6].map((x) => [x, ST - 1.02, z]));
  g.add(rockGrid(bed));

  const k = kit();
  // платформа: плиты, кант у путей, кольцо вокруг ствола
  const nx = 6, w = (edge - 0.35 - x0) / nx, nz = 30, d = (z1 - z0) / nz;
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const x = x0 + (i + 0.5) * w, z = z0 + (j + 0.5) * d;
    if (hypot(Math.max(Math.abs(x - P.X) - w / 2, 0), Math.max(Math.abs(z - P.Z) - d / 2, 0)) < P.RS + 0.05) continue;
    const u = (i * 7 + j * 5) % 4;
    k.box(w - 0.05, 0.2, d - 0.05, [0x8f8b84, 0x9b968c, 0x827f7b, 0xa39c8f][u], x, -0.1 + ((i * 13 + j * 7) % 5) * 0.006, z, 0, 0, { stone: 1 });
  }
  k.box(edge - x0, 0.5, z1 - z0, 0x1d2022, (x0 + edge) / 2, -0.47, (z0 + z1) / 2 - 0);
  k.box(0.36, 1.1, z1 - z0, stone, edge - 0.18, -0.53, (z0 + z1) / 2, 0, 0, { stone: 1 });
  k.box(0.2, 0.05, z1 - z0, brass, edge - 0.18, 0.035, (z0 + z1) / 2);
  for (let z = z0 + 2; z < z1; z += 4) k.box(0.14, 0.07, 0.9, amber, edge - 0.55, 0.0, z, 0, 0, { glow: 0.55 });
  k.sub(new THREE.Matrix4().makeTranslation(P.X, 0, P.Z), (s) => {
    s.disc(P.RS, 5.1, 0.035, 0x77736f, 40, { stone: 1 }); s.ring(P.RS + 0.08, 0.12, brass, 0.03, 36); s.ring(5.05, 0.06, copper, 0.02, 40);
    s.add(new THREE.TorusGeometry(P.RS + 0.35, 0.34, 6, 28).rotateX(PI / 2), copper, T(0, P.hallRoof(P.X) - ST - 0.15, 0));
    for (const [r, h, c] of [[P.RS + 0.75, 0.5, oak], [P.RS + 0.4, 1.0, dark]]) for (let i = 0; i < 12; i++) {
      const a = (i * TAU) / 12, b = ((i + 1) * TAU) / 12, y = P.hallRoof(P.X) - ST - h;
      s.beam([cos(a) * r, y, sin(a) * r], [cos(b) * r, y, sin(b) * r], 0.24, c);
    }
  });
  for (const z of [-10.2, -64.6]) for (let i = 0; i < 2; i++) k.box(0.55, 0.35 * (2 - i), 1.5, stone, edge + 0.28 + i * 0.55, -1 + 0.175 * (2 - i), z, 0, 0, { stone: 1 });
  // арки крепи с фонарями
  for (let z = -21; z >= z0 + 1; z -= 8) {
    const pts = []; for (let i = 0; i <= 16; i++) { const q = profile(0.05 + 0.9 * (i / 16), -0.12); pts.push([q[0], Math.max(q[1] - ST, -1), z]); }
    for (let i = 0; i < 16; i++) k.beam(pts[i], pts[i + 1], 0.46, i % 2 ? oak : dark, undefined, 0.5);
    for (const i of [2, 5, 11, 14]) k.box(0.62, 0.3, 0.64, copper, ...pts[i]);
    k.box(0.9, 0.9, 0.9, stone, x0 + 0.35, 0.3, z, 0, 0, { stone: 1 }); k.box(0.72, 0.14, 0.72, copper, x0 + 0.35, 0.8, z);
    k.sub(turn(HX, 8.55, z + 0.32, 0), (s) => star(s.parts, 0, 0, 0, 0.42));
    lantern(k.parts, x0 + 0.75, 2.7, z + 0.42, 1.2); k.beam([x0 + 0.2, 3.1, z + 0.42], [x0 + 0.75, 3.06, z + 0.42], 0.06, iron);
  }
  for (const [x, , z] of LAMPS) {
    k.box(0.04, 2.6, 0.04, iron, x, 7.7, z); lantern(k.parts, x, 6.1, z, 2.2);
    k.sub(new THREE.Matrix4().makeTranslation(x, 6.02, z), (s) => { s.ring(0.72, 0.05, brass, 0, 16); for (let i = 0; i < 6; i++) { const a = (i * TAU) / 6; s.gems(cos(a) * 0.72, -0.12, sin(a) * 0.72, 0.22, 1, 40 + i, -1); } });
  }
  // скамьи, завалы, кристаллы, стяги
  for (const z of [-22.2, -32, -58]) k.sub(turn(156.6, 0, z, PI / 2), (s) => {
    for (const x of [-0.9, 0.9]) s.box(0.12, 0.5, 0.55, copper, x, 0.25, 0);
    for (const q of [-0.17, 0.03, 0.23]) s.box(2.3, 0.07, 0.17, pale, 0, 0.52, q); for (const h of [0.75, 0.98]) s.box(2.3, 0.17, 0.07, pale, 0, h, -0.33);
    for (const x of [-0.9, 0.9]) s.box(0.1, 0.7, 0.08, copper, x, 0.75, -0.36);
  });
  const R = mulberry32(240);
  for (const [x, z, s] of PILES) {
    for (let i = 0; i < 9; i++) { const a = R() * TAU, r = R() * s, q = 0.35 + R() * 0.45; k.add(new THREE.DodecahedronGeometry(1), 0x8a8682, T(x + cos(a) * r, q * 0.4, z + sin(a) * r, q * 1.1, q * 0.8, q, R() * 6, R()), { stone: 1 }); }
    k.beam([x - 0.9, 0.2, z + 0.9], [x + 0.6, 2.1, z - 0.6], 0.24, oak); k.gems(x + 0.4, 0.5, z + 0.5, 0.9, 5, 61);
  }
  k.gems(171.4, -0.9, -24, 1.3, 7, 71); k.gems(171.5, -0.9, -47, 1.0, 6, 72); k.gems(155.9, 3.6, -48.6, 0.8, 5, 73); k.gems(165.9, 0.02, -64.9, 0.7, 5, 74);
  // портал штольни
  portal(k, rail, -1, z0 + 0.25, 0, 1); k.box(3.4, 0.5, 0.3, stone, rail, -0.8, -9.3, 0, 0, { stone: 1 });
  for (const s of [-0.65, 0.65]) k.box(0.3, 0.7, 0.8, iron, rail + s, -0.45, -9.9);
  k.box(1.9, 0.36, 0.22, copper, rail, -0.3, -10.35); // упор в тупике
  const m = k.mesh(0, ST, 0); m.frustumCulled = false; g.add(m);
  const name = sign('СТАНЦИЯ  −240', 6.4, 1.15); name.position.set(x0 + 0.32, ST + 3.75, -41); name.rotation.y = PI / 2; g.add(name);
  const f = kit(); f.box(0.12, 1.4, 6.7, copper, x0 + 0.22, 3.75, -41); g.add(f.mesh(0, ST, 0));
  const n2 = sign('К ПЕЩЕРАМ', 3.4, 0.62); n2.position.set(rail - 0.0, ST + 3.75, z0 + 0.75); g.add(n2);
  const grate = grating(); grate.position.set(P.X, ST + 0.02, P.Z); g.add(grate);
  g.add(track(), ...tunnel());
  return { root: g, grate };
}
function portal(k, x, y, z, ry, s) {
  k.sub(turn(x, y, z, ry), (p) => {
    for (const a of [-1, 1]) { p.box(0.5, 2.7, 0.55, oak, a * (P.TW + 0.12), 1.3, 0); p.box(0.7, 0.4, 0.75, copper, a * (P.TW + 0.12), 0.2, 0); p.beam([a * (P.TW + 0.1), 2.5, 0], [a * 1.1, 3.75, 0], 0.42, dark); }
    p.beam([-1.5, 3.72, 0], [1.5, 3.72, 0], 0.46, oak); p.gems(0, 3.6, 0.3 * s, 0.5, 3, 81, -1);
    lantern(p.parts, -P.TW + 0.35, 2.3, 0.35 * s, 1); lantern(p.parts, P.TW - 0.35, 2.3, 0.35 * s, 1);
  });
}
// ---------- штольня ----------
function tunnel() {
  const rows = [], bed = [], SEG = 12, L = P.RAIL.length, k = kit(), out = [];
  const s0 = P.nearRail(rail, z0 + 0.2).s;
  for (let s = s0; s < P.MOUTH + 1; s += 2) {
    const { p, d } = P.railAt(s), h = hypot(d[0], d[2]), sx = -d[2] / h, sz = d[0] / h, row = [];
    const end = s < s0 + 1 || s + 2 >= P.MOUTH + 1;
    for (let j = 0; j <= SEG; j++) {
      const a = PI * (j / SEG), o = end ? 0.12 : 0.1 + rough(p[0] + cos(a) * 6, a * 3, p[2], 0.55), w = cos(a) * (P.TW + o), y = j === 0 || j === SEG ? -0.15 : 0.9 + sin(a) ** 0.7 * (P.TH - 0.9 + o);
      row.push([p[0] + sx * w, p[1] + y, p[2] + sz * w]);
    }
    rows.push(row);
    bed.push([1, 0, -1].map((q) => [p[0] + sx * q * (P.TW + 0.5), p[1] - 0.02, p[2] + sz * q * (P.TW + 0.5)]));
  }
  for (let s = P.MOUTH + 1; s < P.MOUTH + 5; s += 1) {
    const { p, d } = P.railAt(s), h = hypot(d[0], d[2]);
    bed.push([1, 0, -1].map((q) => [p[0] - d[2] / h * q * (P.TW + 0.5), p[1] - 0.02 - (s - P.MOUTH) * 0.05, p[2] + d[0] / h * q * (P.TW + 0.5)]));
  }
  out.push(rockGrid(rows), rockGrid(bed, undefined, true));
  for (let s = s0 + 7, i = 0; s < P.MOUTH - 4; s += 7, i++) {
    const { p, d } = P.railAt(s);
    k.sub(turn(p[0], p[1], p[2], Math.atan2(d[0], d[2])), (t) => {
      for (const a of [-1, 1]) t.box(0.26, 2.7, 0.3, oak, a * (P.TW - 0.02), 1.3, 0), t.beam([a * P.TW, 2.4, 0], [a * 1.3, 3.5, 0], 0.24, dark);
      t.beam([-1.5, 3.5, 0], [1.5, 3.5, 0], 0.28, oak);
      if (i % 2 === 0) lantern(t.parts, i % 4 ? 1.95 : -1.95, 2.15, 0.3, 1.05); else if (i % 3 === 0) t.gems(2.1, 0.1, 1.5, 0.8, 5, 300 + i);
    });
  }
  const e = P.railAt(P.MOUTH); portal(k, e.p[0], e.p[1], e.p[2], Math.atan2(e.d[0], e.d[2]), 1);
  out.push(k.mesh(0, 0, 0));
  return out;
}
// Воротник устья: порода от крепи до настоящей стенки пещеры. solid(x, y, z) — камень ли в точке.
export function buildMouth(solid) {
  const { p, d } = P.railAt(P.MOUTH), h = hypot(d[0], d[2]), ux = d[0] / h, uz = d[2] / h, rows = [];
  for (let i = 0; i <= 7; i++) {
    const row = [], o = i ? -0.1 + (i - 1) * 0.6 : -0.1;
    for (let j = 0; j <= 26; j++) {
      const a = -0.25 + (PI + 0.5) * (j / 26), w = cos(a) * (P.TW + 0.1 + o), y = p[1] + 0.8 + sin(a) * (P.TH - 0.7 + o);
      const at = (t) => [p[0] - uz * w + ux * t, y, p[2] + ux * w + uz * t];
      let t = 5;
      if (i) { while (t > -3 && !solid(...at(t))) t -= 0.2; for (let k = 0, q = 0.1; k < 5; k++, q /= 2) t += solid(...at(t)) ? q : -q; }
      row.push(at(i ? Math.min(3.5, t + 0.07) : -0.6));
    }
    rows.push(row);
  }
  return rockGrid(rows);
}
export const TUNNEL_LAMPS = (() => {
  const out = [], s0 = P.nearRail(rail, z0 + 0.2).s;
  for (let s = s0 + 7; s < P.MOUTH - 4; s += 14) { const { p } = P.railAt(s); out.push([p[0], p[1] + 2.4, p[2]]); }
  const e = P.railAt(P.MOUTH + 1).p; out.push([e[0], e[1] + 2.6, e[2]]);
  return out;
})();
function track() {
  const k = kit(), L = P.RAIL.length;
  let prev = null;
  for (let s = 0.6; s < L - 0.6; s += 1.6) {
    const { p, d } = P.railAt(s), h = hypot(d[0], d[2]), sx = -d[2] / h, sz = d[0] / h;
    const cur = [-0.55, 0.55].map((q) => [p[0] + sx * q, p[1] + 0.13, p[2] + sz * q]);
    if (prev) for (const i of [0, 1]) k.beam(prev[i], cur[i], 0.1, 0x46505a);
    k.box(1.75, 0.1, 0.28, dark, p[0], p[1] + 0.03, p[2], Math.atan2(d[0], d[2]));
    prev = cur;
  }
  const { p, d } = P.railAt(L - 0.8); k.box(1.9, 0.5, 0.35, oak, p[0], p[1] + 0.3, p[2], Math.atan2(d[0], d[2]));
  const m = k.mesh(0, 0, 0); return m;
}
function cart() {
  const k = kit();
  const tub = new THREE.CylinderGeometry(1.12, 0.86, 0.85, 4, 1).rotateY(PI / 4); tub.scale(0.9, 1, 1.32);
  k.add(tub, deepTeal, T(0, 0.78, 0)); k.box(1.2, 0.05, 1.8, 0x241a18, 0, 1.21, 0);
  for (const s of [-1, 1]) {
    k.box(0.12, 0.13, 2.2, copper, s * 0.73, 1.23, 0); k.box(1.56, 0.13, 0.12, copper, 0, 1.23, s * 1.06);
    for (const z of [-0.62, 0.62]) k.add(new THREE.CylinderGeometry(0.27, 0.27, 0.12, 12).rotateZ(PI / 2), brass, T(s * 0.55, 0.38, z));
    k.box(0.14, 0.14, 2.0, iron, s * 0.36, 0.4, 0);
  }
  lantern(k.parts, 0, 1.45, 1.12, 1.1); k.gems(-0.5, 1.2, 0.6, 0.45, 4, 91); k.sub(turn(0, 0.8, 1.02, 0), (s) => star(s.parts, 0, 0, 0, 0.26));
  return k.mesh(0, 0, 0);
}

// ---------- долина ----------
function tower(bot) {
  const g = new THREE.Group(), k = kit(), H = P.VAULT - bot, W = 3.5;
  g.position.set(P.X, bot, P.Z);
  for (const [r, y, c] of [[9.7, -0.62, 0x918d86], [9.1, -0.31, 0xa39d93], [P.RB, 0, 0xb1a99c]]) {
    k.add(new THREE.CylinderGeometry(r, r + 0.12, 1.6, 32), c, T(0, y - 0.8, 0), { stone: 1 });
  }
  k.disc(2.7, 3.1, 0.012, brass, 36); k.disc(5.6, 5.8, 0.012, copper, 36);
  for (let i = 0; i < 24; i++) { const a = (i / 24) * TAU; k.box(1.6, 0.05, 1.5, i % 2 ? 0xc0b7a8 : 0x9f998f, cos(a) * 6.9, 0.0, sin(a) * 6.9, -a + PI / 2, 0, { stone: 1 }); }
  const q = [[1, 1], [1, -1], [-1, -1], [-1, 1]];
  for (const [a, b] of q) {
    k.beam([a * W, 0, b * W], [a * W, H + 1, b * W], 0.5, oak);
    k.box(1.3, 1.1, 1.3, stone, a * W, 0.45, b * W, 0, 0, { stone: 1 }); k.box(0.95, 0.18, 0.95, copper, a * W, 1.08, b * W);
    k.beam([a * 7.2, 0, b * 7.2], [a * W, 13, b * W], 0.36, dark); k.box(1, 0.6, 1, stone, a * 7.15, 0.2, b * 7.15, 0, 0, { stone: 1 });
  }
  const step = 8.6;
  for (let y = 5.2, n = 0; y < H; y += step, n++) for (let i = 0; i < 4; i++) {
    const p = q[i], r = q[(i + 1) % 4], t = Math.min(H, y + step);
    k.beam([p[0] * W, y, p[1] * W], [r[0] * W, y, r[1] * W], 0.34, dark);
    k.beam([p[0] * W, y, p[1] * W], [r[0] * W, t, r[1] * W], 0.17, copper); k.beam([r[0] * W, y, r[1] * W], [p[0] * W, t, p[1] * W], 0.17, dark);
    k.box(0.72, 0.26, 0.72, copper, p[0] * W, y, p[1] * W);
  }
  // ярусы с фонарями и зелёными козырьками: их видно со всей долины
  for (let y = 5.2 + step * 3; y < H - 8; y += step * 3) {
    k.sub(new THREE.Matrix4().makeTranslation(0, y, 0), (s) => {
      s.add(new THREE.RingGeometry(3.1, 6.2, 8).rotateX(-PI / 2).rotateY(PI / 8), pale, T(0, 0.22, 0));
      s.add(new THREE.RingGeometry(3.1, 6.2, 8).rotateX(PI / 2).rotateY(PI / 8), dark, T(0, 0.0, 0));
      for (let i = 0; i < 8; i++) {
        const a = ((i + 0.5) / 8) * TAU, b = ((i + 1.5) / 8) * TAU;
        s.beam([sin(a) * 6.1, 0.1, cos(a) * 6.1], [sin(b) * 6.1, 0.1, cos(b) * 6.1], 0.28, copper);
        s.beam([sin(a) * 6.1, 1.2, cos(a) * 6.1], [sin(b) * 6.1, 1.2, cos(b) * 6.1], 0.12, oak); s.box(0.16, 1.2, 0.16, oak, sin(a) * 6.1, 0.7, cos(a) * 6.1);
        s.beam([sin(a) * 6.0, 0, cos(a) * 6.0], [sin(a) * 4.4, -2.6, cos(a) * 4.4], 0.2, dark);
        if (i % 2) lantern(s.parts, sin(a) * 6.1, 2.0, cos(a) * 6.1, 3);
      }
    });
    bell(k, [[6.6, -0.1], [5.6, 0.25], [4.7, 1.2]], y + 4.6, 8);
    for (const [a, b] of q) k.gems(a * W, y + 6.4, b * W, 1.2, 1, 8);
  }
  // ворота, фонари и плющ у подножия
  for (let i = 0; i < 4; i++) k.sub(new THREE.Matrix4().makeRotationY((i * PI) / 2), (s) => {
    s.tube([[-3.1, 3.4, W], [-1.7, 4.55, W + 0.05], [0, 4.95, W + 0.05], [1.7, 4.55, W + 0.05], [3.1, 3.4, W]], 0.15, copper, 14, 5);
    star(s.parts, 0, 5.3, W + 0.2, 0.55); lantern(s.parts, -2.6, 3.0, W + 0.35, 1.5); lantern(s.parts, 2.6, 3.0, W + 0.35, 1.5);
    s.gems(8.0, 0.0, 2.2, 1.1, 6, 120 + i); s.gems(8.05, 0.0, -2.3, 0.8, 5, 130 + i);
  });
  k.ivy([0, 4, 9, 15, 22].map((y) => [W, y, W]), 0.4, 141); k.ivy([0, 4, 8, 13].map((y) => [-W, y, -W]), 0.4, 142, 0xffe08a); k.ivy([0, 5, 10, 17].map((y) => [W, y, -W]), 0.4, 143, 0x9fe9ff);
  // каменный воротник под сводом
  const R = mulberry32(307), rim = [];
  for (let i = 0; i <= 5; i++) {
    const u = i / 5, row = [];
    for (let j = 0; j <= 20; j++) { const a = ((j % 20) / 20) * TAU, r = P.RS + 0.15 + (i === 5 ? 9.5 : 8 * u ** 1.5) + (i ? rough(cos(a) * 7, i * 4, sin(a) * 7, 1.6) : 0); row.push([cos(a) * r, H - 4 + 6.5 * u ** 0.8 + (i === 5 ? 1.5 : 0), sin(a) * r]); }
    rim.push(row);
  }
  {
    const pos = [];
    for (let i = 0; i < 5; i++) for (let j = 0; j < 20; j++) { const a = rim[i][j], b = rim[i][j + 1], c = rim[i + 1][j], d = rim[i + 1][j + 1]; pos.push(...a, ...c, ...b, ...b, ...c, ...d); }
    const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    k.add(rg, 0x7d8583, null, { stone: 1 });
  }
  k.ring(P.RS + 0.2, 0.35, copper, H - 4, 28);
  for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU + R(), r = 5 + R() * 4; k.gems(cos(a) * r, H - 2.6 + (r - 5) * 0.75, sin(a) * r, 2.2 + R() * 1.6, 5, 150 + i, -1); }
  const m = k.mesh(0, 0, 0); m.frustumCulled = false; g.add(m);

  // лебёдка: рама стоит всегда, шестерни и свет появляются после починки
  const f = kit(), on = kit(), off = kit();
  for (const s of [f]) {
    s.box(2.4, 0.35, 3.0, stone, 0, 0.17, 0, 0, 0, { stone: 1 });
    for (const z of [-1.25, 1.25]) { s.beam([-0.8, 0.3, z], [0, 1.9, z], 0.26, oak); s.beam([0.8, 0.3, z], [0, 1.9, z], 0.26, oak); s.box(0.5, 0.42, 0.34, copper, 0, 1.75, z); }
    s.add(new THREE.CylinderGeometry(0.66, 0.66, 2.1, 14).rotateX(PI / 2), copper, T(0, 1.75, 0));
    for (let i = -4; i <= 4; i++) s.add(new THREE.TorusGeometry(0.7, 0.05, 4, 14), 0xc9a878, T(0, 1.75, i * 0.2));
    s.box(0.7, 1.15, 0.7, deepTeal, 0.7, 0.9, -2.0); s.box(0.8, 0.12, 0.8, copper, 0.7, 1.5, -2.0);
  }
  const cog = (s, r, y, x) => {
    s.add(new THREE.CylinderGeometry(r, r, 0.16, 16).rotateX(PI / 2), brass, T(x, y, 1.6));
    for (let i = 0; i < 12; i++) { const a = (i * TAU) / 12; s.box(0.15, 0.2, 0.18, brass, x + cos(a) * r * 1.05, y + sin(a) * r * 1.05, 1.6, 0, a); }
    s.add(GEM, gem, T(x, y, 1.72, 0.16, 0.16, 0.1), { glow: 0.7 });
  };
  cog(on, 0.72, 1.75, 0); cog(on, 0.4, 0.75, -0.62); on.gems(0.7, 1.55, -2.0, 0.8, 4, 161);
  off.box(1.7, 0.16, 0.3, pale, -1.3, 1.25, 0, PI / 2, 0.5); off.box(1.7, 0.16, 0.3, pale, -1.3, 1.25, 0, PI / 2, -0.5);
  for (const [x, z] of [[-1.5, 1.6], [-1.1, 2.0], [1.4, 1.9]]) off.box(0.9, 0.18, 0.2, oak, x, 0.1, z, x * 3, 0.1);
  const [, fixed, broken] = [f, on, off].map((s) => { const q = s.mesh(6.4, 0, 0); q.rotation.y = PI; g.add(q); return q; });
  g.traverse((o) => { o.layers.enable(4); o.layers.enable(5); });
  return { root: g, fixed, broken };
}

// ---------- фонарщик ----------
// Потерянные рудокопы станции: каска, красный фонарь и кирка.
export function miner() {
  const g = new THREE.Group(), cloth = 0x3a4650, skin = 0x9aa79a;
  const body = kit();
  body.add(new THREE.CylinderGeometry(0.2, 0.3, 0.72, 8), cloth, T(0, 0.96, 0)); body.add(new THREE.CylinderGeometry(0.31, 0.37, 0.24, 8), 0x2c353d, T(0, 0.6, 0));
  body.box(0.64, 0.07, 0.46, 0x7a4f30, 0, 0.8, 0); body.box(0.12, 0.12, 0.06, brass, 0, 0.8, 0.24);
  body.add(new THREE.IcosahedronGeometry(0.24, 1), skin, T(0, 1.5, 0.03, 1, 1.05, 1));
  body.add(new THREE.SphereGeometry(0.29, 10, 5, 0, TAU, 0, PI / 2), copper, T(0, 1.55, 0)); body.cyl(0.36, 0.36, 0.035, 12, copper, 0, 1.56, 0.03);
  body.add(GEM, 0xff5a3c, T(0, 1.68, 0.27, 0.09), { glow: 0.9 });
  for (const s of [-1, 1]) body.add(GEM, 0xffd27a, T(s * 0.09, 1.48, 0.245, 0.04), { glow: 1 });
  body.add(new THREE.ConeGeometry(0.17, 0.34, 6), 0x5a5148, T(0, 1.27, 0.14, 1, 1, 0.8, 0, PI)); // борода
  body.box(0.42, 0.5, 0.22, 0x6a4a33, 0, 1.0, -0.3); body.cyl(0.11, 0.11, 0.5, 8, 0x8a3b32, 0, 1.33, -0.3);
  const limb = (fn, x, y) => { const k = kit(); fn(k); const m = k.mesh(x, y, 0); g.add(m); return m; };
  const b = body.mesh(0, 0, 0); g.add(b);
  const leg = (k) => { k.box(0.17, 0.42, 0.19, 0x2c353d, 0, -0.2, 0); k.box(0.19, 0.17, 0.32, 0x4a3125, 0, -0.45, 0.05); };
  const legs = [limb(leg, -0.13, 0.54), limb(leg, 0.13, 0.54)];
  const pick = limb((k) => {
    k.box(0.14, 0.5, 0.15, cloth, 0, -0.2, 0); k.box(0.13, 0.13, 0.14, skin, 0, -0.5, 0);
    k.beam([0, -0.52, -0.3], [0, -0.52, 0.72], 0.06, pale); k.beam([0, -0.2, 0.62], [0, -0.52, 0.74], 0.09, iron); k.beam([0, -0.84, 0.6], [0, -0.52, 0.74], 0.09, iron);
  }, 0.33, 1.27);
  const lamp = limb((k) => {
    k.box(0.14, 0.5, 0.15, cloth, 0, -0.2, 0); k.box(0.13, 0.13, 0.14, skin, 0, -0.5, 0);
    k.cyl(0.02, 0.02, 0.2, 5, iron, 0, -0.65, 0.05); k.cyl(0.12, 0.12, 0.26, 7, 0xff4a32, 0, -0.86, 0.05, { glow: 1 }); k.cyl(0.05, 0.17, 0.1, 7, iron, 0, -0.7, 0.05); k.cyl(0.15, 0.13, 0.06, 7, iron, 0, -1.0, 0.05);
  }, -0.33, 1.27);
  g.scale.setScalar(1.06);
  return { root: g, body: b, legs, pick, lamp };
}
export function lootBox() {
  const b = kit(), l = kit();
  b.box(1.25, 0.62, 0.85, oak, 0, 0.32, 0); b.box(1.05, 0.04, 0.65, 0x1b1210, 0, 0.645, 0);
  for (const x of [-0.5, 0.5]) b.box(0.13, 0.66, 0.91, copper, x, 0.33, 0);
  b.box(1.3, 0.09, 0.9, dark, 0, 0.05, 0);
  l.box(1.29, 0.2, 0.89, pale, 0, 0.1, 0.44); for (const x of [-0.5, 0.5]) l.box(0.14, 0.24, 0.94, copper, x, 0.11, 0.44);
  l.box(0.24, 0.26, 0.07, brass, 0, 0.02, 0.91); l.add(GEM, gem, T(0, 0.03, 0.95, 0.08), { glow: 0.7 });
  const g = new THREE.Group(), lid = l.mesh(0, 0.65, -0.44); g.add(b.mesh(0, 0, 0), lid);
  return { root: g, lid };
}
export function cask() {
  const k = kit();
  k.add(new THREE.CylinderGeometry(0.36, 0.36, 1.05, 12), deepTeal, T(0, 0.53, 0)); k.cyl(0.44, 0.44, 0.4, 12, teal, 0, 0.53, 0);
  for (const y of [0.1, 0.36, 0.7, 0.97]) k.ring(y > 0.2 && y < 0.9 ? 0.44 : 0.38, 0.045, copper, y, 12);
  k.cyl(0.33, 0.33, 0.04, 12, dark, 0, 1.06, 0); k.add(GEM, amber, T(0, 0.53, 0.45, 0.1, 0.14, 0.05), { glow: 0.5 });
  return k.mesh(0, 0, 0);
}
export const rope = () => { const k = kit(); k.cyl(0.05, 0.05, 1, 6, 0x8a7a63, 0, 0.5, 0); const m = k.mesh(P.X, 0, P.Z); m.frustumCulled = false; return m; };
export const buildTop = headframe, buildCage = cage, buildShaft = shaft, buildStation = station, buildTower = tower, buildCart = cart;
