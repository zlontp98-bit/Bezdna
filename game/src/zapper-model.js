// Модель кристального автомата: корпус — один гранёный фиолетовый кристалл в стальных обручах, магазин тоже кристалл.
// Держат за рукоять в начале координат, как огнемёт, бьёт в сторону +x. Собирается в held-items.js (m — Model оттуда).
import * as THREE from '../vendor/three.min.js';
const { sin, cos, PI, min, max } = Math, TAU = 2 * PI;
const rgb = (hex) => new THREE.Color(hex), mix = (a, b, t) => a.clone().lerp(b, max(0, min(1, t)));
const hash = (n) => { const h = sin(n * 127.1 + 311.7) * 43758.5453; return h - Math.floor(h); };
const M4 = (x, y, z, sx = 1, sy = sx, sz = sx, rx = 0, ry = 0, rz = 0) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
const box = (m, x, y, z, w, h, d, c, gloss = 0) => m.add(new THREE.BoxGeometry(w, h, d), M4(x, y, z), c, { gloss });
const STEEL = [rgb(0x6d7787), rgb(0xa7b1c0)];
const DARK = [rgb(0x232a38), rgb(0x343e50), rgb(0x4d5a70)], LILAC = [rgb(0x5a14c0), rgb(0xa44dff), rgb(0xf0d6ff)], BRASS = rgb(0xe0a04a);
// профиль сбоку, выдавленный в толщину, со скошенными краями
function prof(m, pts, w, c, { bev = 0.006, gloss = 0.6, glow = 0, z = 0, holes = [] } = {}) {
  const sh = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
  for (const h of holes) sh.holes.push(new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x, y))));
  m.add(new THREE.ExtrudeGeometry(sh, { depth: w - 2 * bev, bevelEnabled: true, bevelSize: bev, bevelThickness: bev, bevelOffset: -bev, bevelSegments: 2, curveSegments: 6 }).translate(0, 0, bev - w / 2 + z), null, c, { gloss, glow });
}
// гранёный кристалл вдоль ствола: сечения [x, середина y, полувысота, полуширина]
function shard(m, S, { n = 6, glow = 0.3, turn = PI / 6 } = {}) {
  const at = ([x, y, h, w], k) => { const a = turn + k / n * TAU; return [x, y + sin(a) * h, cos(a) * w]; };
  const tint = (a) => { const l = hash(a); return l < 0.5 ? mix(LILAC[0], LILAC[1], 0.25 + l * 1.4) : mix(LILAC[1], LILAC[2], (l - 0.5) * 1.1); };
  for (let i = 0; i + 1 < S.length; i++) for (let k = 0; k < n; k++) {
    const a = at(S[i], k), b = at(S[i + 1], k), c = at(S[i + 1], k + 1), d = at(S[i], k + 1), q = i * 31 + k * 7 + S.length;
    if (k & 1) { m.face(a, c, b, tint(q), 1, glow); m.face(a, d, c, tint(q + 3), 1, glow); } else { m.face(a, d, b, tint(q), 1, glow); m.face(b, d, c, tint(q + 3), 1, glow); }
  }
  for (const [e, o] of [[S[0], 1], [S.at(-1), 0]]) for (let k = 1; k + 1 < n; k++) { const t = [at(e, 0), at(e, k), at(e, k + 1)]; m.face(...(o ? t : t.reverse()), tint(k * 5 + o), 1, glow); }
}
const rod = (m, x0, x1, r0, r1, y, c, o = {}, z = 0, n = 18) => m.add(new THREE.CylinderGeometry(r1, r0, x1 - x0, n), M4((x0 + x1) / 2, y, z, 1, 1, 1, 0, 0, -PI / 2), c, { gloss: 0.7, ...o });
const crystal = (m, x, y, z, h, r, rx = 0, rz = 0, glow = 0.75) => {
  const paint = (yy, i) => mix(LILAC[0], i % 3 ? LILAC[1] : LILAC[2], 0.35 + 0.65 * hash(i * 3 + h * 50));
  m.add(new THREE.CylinderGeometry(r, r * 0.8, h * 0.66, 6, 1), M4(x, y, z, 1, 1, 1, rx, 0, rz), paint, { flat: true, gloss: 1, glow });
  m.add(new THREE.ConeGeometry(r, h * 0.34, 6), M4(x, y, z, 1, 1, 1, rx, 0, rz).multiply(M4(0, h * 0.5, 0)), paint, { flat: true, gloss: 1, glow });
};
function cog(m, x, y, z, r, w, teeth, c, axisX = false, hole = 0.45) {
  const sh = new THREE.Shape(), n = teeth * 4;
  for (let i = 0; i < n; i++) { const a = i / n * TAU, q = i % 4 < 2 ? r : r * 0.8; sh[i ? 'lineTo' : 'moveTo'](cos(a) * q, sin(a) * q); }
  if (hole) sh.holes.push(new THREE.Path().absarc(0, 0, r * hole, 0, TAU, true));
  m.add(new THREE.ExtrudeGeometry(sh, { depth: w, bevelEnabled: true, bevelSize: 0.0015, bevelThickness: 0.0015, bevelSegments: 1, curveSegments: 10 }).translate(0, 0, -w / 2), M4(x, y, z, 1, 1, 1, 0, axisX ? PI / 2 : 0), c, { gloss: 0.9 });
}
function pistolGrip(m, Y) {
  prof(m, [[-0.022, Y - 0.02], [0.028, Y - 0.02], [0.02, -0.05], [0.012, -0.07], [-0.034, -0.07], [-0.03, -0.04]], 0.036, DARK[1], { bev: 0.009, gloss: 0.15 });
  prof(m, [[0.03, Y - 0.022], [0.082, Y - 0.022], [0.078, Y - 0.062], [0.03, Y - 0.066]], 0.012, DARK[0], { bev: 0.003, holes: [[[0.036, Y - 0.03], [0.036, Y - 0.058], [0.071, Y - 0.055], [0.074, Y - 0.03]]] });
  box(m, 0.045, Y - 0.042, 0, 0.007, 0.022, 0.008, BRASS, 0.8);
}
// стальной обруч по форме кристалла
function shell(m, x, y, h, w, L, c = DARK[2]) {
  const P = (k, X) => { const a = PI / 6 + k / 6 * TAU; return [X, y + sin(a) * h, cos(a) * w]; };
  for (let k = 0; k < 6; k++) { const a = P(k, x), b = P(k, x + L), d = P(k + 1, x), e = P(k + 1, x + L) ; m.face(a, d, b, c, 0.8); m.face(b, d, e, c, 0.8); const q = (v, X) => [X, y + (v[1] - y) * 0.86, v[2] * 0.86]; for (const [u, v, X, o] of [[a, d, x, 0], [b, e, x + L, 1]]) { const f = [[u, v, q(v, X)], [u, q(v, X), q(u, X)]]; for (const t of f) m.face(...(o ? t : t.reverse()), c, 0.6); } }
}
// clip: false — без кристалла-магазина, пока его меняют
export function zapper(m, clip = true) {
  const Y = 0.078;
  pistolGrip(m, Y);
  shard(m, [[-0.165, Y + 0.008, 0.012, 0.01], [-0.125, Y + 0.01, 0.036, 0.029], [-0.01, Y + 0.013, 0.042, 0.034], [0.1, Y + 0.011, 0.038, 0.031], [0.215, Y + 0.008, 0.029, 0.025], [0.3, Y + 0.005, 0.013, 0.013]]);
  prof(m, [[-0.055, Y - 0.018], [0.27, Y - 0.006], [0.262, Y - 0.026], [0.14, Y - 0.04], [-0.045, Y - 0.04]], 0.042, DARK[1], { bev: 0.007 });
  // стальные обручи держат кристалл, сбоку шестерёнка
  for (const [x, h, w] of [[-0.07, 0.0445, 0.0365], [0.11, 0.0415, 0.0345]]) shell(m, x, Y + 0.012, h, w, 0.02);
  for (const s of [-1, 1]) cog(m, -0.06, Y + 0.012, s * 0.039, 0.021, 0.006, 9, BRASS);
  rod(m, 0.29, 0.35, 0.0145, 0.0145, Y + 0.004, DARK[1]); rod(m, 0.335, 0.362, 0.02, 0.018, Y + 0.004, STEEL[1]); rod(m, 0.3605, 0.364, 0.012, 0.012, Y + 0.004, LILAC[2], { glow: 1 });
  // приклад-скоба
  prof(m, [[-0.14, Y + 0.026], [-0.27, Y + 0.02], [-0.285, Y - 0.062], [-0.258, Y - 0.066], [-0.246, Y - 0.018], [-0.14, Y - 0.008]], 0.026, DARK[1], { bev: 0.006, holes: [[[-0.15, Y + 0.012], [-0.15, Y + 0.002], [-0.232, Y - 0.006], [-0.244, Y + 0.007]]] });
  prof(m, [[-0.268, Y + 0.026], [-0.284, Y + 0.022], [-0.3, Y - 0.066], [-0.28, Y - 0.07]], 0.038, STEEL[0], { bev: 0.005 });
  // кристалл-магазин
  prof(m, [[0.083, Y - 0.03], [0.135, Y - 0.03], [0.14, Y - 0.056], [0.088, Y - 0.056]], 0.042, DARK[0], { bev: 0.004 });
  if (clip) crystal(m, 0.122, Y - 0.085, 0, 0.088, 0.019, 0, PI + 0.16);
}
// сам кристалл-магазин в руке, остриём вниз
export const zapClip = (m) => crystal(m, 0, 0, 0, 0.1, 0.021, 0, PI);
// патроны: осколок кристалла в железной гильзе. Горстка на ладони
export function slugs(m) {
  for (const [x, z, a] of [[-0.03, 0, 0.12], [0, 0.014, -0.04], [0.03, -0.006, -0.16]]) {
    const at = M4(x, 0, z, 1, 1, 1, 0, 0, a);
    m.add(new THREE.CylinderGeometry(0.0125, 0.0125, 0.06, 10), at.clone().multiply(M4(0, 0.03, 0)), STEEL[0], { gloss: 0.8 });
    m.add(new THREE.CylinderGeometry(0.014, 0.014, 0.008, 10), at.clone().multiply(M4(0, 0.004, 0)), BRASS, { gloss: 0.9 });
    m.add(new THREE.ConeGeometry(0.0115, 0.045, 6), at.clone().multiply(M4(0, 0.082, 0)), (y, i) => mix(LILAC[0], LILAC[2], hash(i * 3 + x * 90)), { flat: true, gloss: 1, glow: 0.7 });
  }
}
