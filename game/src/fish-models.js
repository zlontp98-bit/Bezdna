import * as THREE from '../vendor/three.min.js';

// Рыбы: модели для руки, костра и значков в рюкзаке. Одна фигура — четыре вида: сырая, жареная, на земле и на крючке.
// Рыба смотрит в сторону +x, бок к +z, брюхо у начала координат (y = 0), длина около 0.15 м.
// Жареная — та же рыба, только румяная, с полосами от огня и на палочке.
const { sin, cos, PI, max, min, abs, sqrt } = Math, TAU = PI * 2;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const mix = (a, b, t) => a.clone().lerp(b, max(0, min(1, t)));
const bell = (t, at, w) => Math.exp(-(((t - at) / w) ** 2));
const TAN = new THREE.Color(0xc9772b), CHAR = new THREE.Color(0x54260f);

// m — Model из held-items.js, fried — жареная
class Maker {
  constructor(m, fried) { this.m = m; this.fried = fried; }
  c(hex, x = 9, y = 0) {
    const c = new THREE.Color(hex);
    if (!this.fried) return c;
    const l = (c.r + c.g + c.b) / 3, out = mix(c, TAN.clone().multiplyScalar(0.62 + l * 0.75), 0.86);
    return x < 9 ? mix(out, CHAR, 0.8 * max(0, sin((x + y * 0.55) * 150) - 0.62) / 0.38) : out;
  }
  glow(k) { return this.fried ? 0 : k; }
  // Тело: сечения вдоль x от хвоста (t = 0) к носу (t = 1). up и low — верх и низ, w — полуширина, paint(t, v) — цвет, v от −1 (брюхо) до 1 (спина)
  body(x0, x1, up, low, w, paint, { bend = () => 0, rings = 20, sides = 14, gloss = 0.45, glow = 0 } = {}) {
    const at = (i, j) => {
      const t = i / rings, a = (TAU * j) / sides, h = (up(t) - low(t)) / 2, mid = (up(t) + low(t)) / 2, v = sin(a);
      return V(x0 + (x1 - x0) * t, mid + h * v, bend(t) + w(t) * cos(a));
    };
    const col = (i, j) => { const t = i / rings, v = sin((TAU * j) / sides); return this.c(paint(t, v), x0 + (x1 - x0) * t, up(t) * v); };
    const nor = (i, j) => {
      const a = at(min(rings, i + 1), j).sub(at(max(0, i - 1), j)), b = at(i, j + 1).sub(at(i, j - 1)), n = b.cross(a).negate();
      if (n.lengthSq() < 1e-14) n.set(i ? 1 : -1, 0, 0);
      return n.normalize();
    };
    const g = this.glow(glow);
    for (let i = 0; i < rings; i++) for (let j = 0; j < sides; j++)
      for (const [p, q] of [[i, j], [i + 1, j], [i + 1, j + 1], [i, j], [i + 1, j + 1], [i, j + 1]]) this.m.vert(at(p, q).toArray(), nor(p, q).toArray(), col(p, q), gloss, g);
  }
  // Плавник: веер из точек [x, y], z — у основания; видно с обеих сторон
  fin(pts, color, { z = 0, out = 0, glow = 0 } = {}) {
    const P = pts.map(([x, y], i) => [x, y, z + (i ? out : 0)]), a = this.c(color), b = mix(a, new THREE.Color(0xffffff), 0.28), g = this.glow(glow);
    for (let i = 1; i < P.length - 1; i++) {
      this.m.face(P[0], P[i], P[i + 1], [a, b, b], 0.3, g);
      this.m.face(P[0], P[i + 1], P[i], [a, b, b], 0.3, g);
    }
  }
  ball(x, y, z, r, color, { glow = 0, gloss = 0.6, s = [1, 1, 1] } = {}) {
    this.m.add(new THREE.SphereGeometry(1, 12, 9), new THREE.Matrix4().makeScale(r * s[0], r * s[1], r * s[2]).setPosition(x, y, z), this.c(color), { gloss, glow: this.glow(glow) });
  }
  // глаза с обеих сторон
  eyes(x, y, z, r, { white = 0xffffff, pupil = 0x15121a, glow = 0, sides = [1, -1] } = {}) {
    for (const s of sides) {
      this.ball(x, y, s * z, r, this.fried ? 0xfff6e0 : white, { glow });
      this.ball(x + r * 0.25, y, s * (z + r * 0.62), r * 0.56, pupil, { gloss: 1 });
    }
  }
  cone(x, y, z, r, h, dir, color, glow = 0) {
    const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), dir.clone().normalize());
    this.m.add(new THREE.ConeGeometry(r, h, 5).translate(0, h / 2, 0), new THREE.Matrix4().makeRotationFromQuaternion(q).setPosition(x, y, z), this.c(color), { gloss: 0.5, glow: this.glow(glow) });
  }
  stick(pts, r, color, glow = 0) {
    const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => V(...p))), 12, r, 5);
    this.m.add(g, null, this.c(color), { gloss: 0.3, glow: this.glow(glow) });
  }
  mouth(x, y, z, len, color = 0x4a1f28) {
    for (const s of [1, -1]) this.stick([[x, y + 0.001, 0.2 * z * s], [x - len * 0.5, y, z * 0.8 * s], [x - len, y - 0.003, z * s]], 0.0016, color);
  }
  skewer(x0, x1, y) {
    if (!this.fried) return;
    const g = new THREE.CylinderGeometry(0.0034, 0.0034, x1 - x0, 7).rotateZ(-PI / 2);
    this.m.add(g, new THREE.Matrix4().makeTranslation((x0 + x1) / 2, y, 0), new THREE.Color(0xd9a566), {});
  }
}
const round = (t, p = 0.5) => max(0, 1 - (2 * t - 1) ** 2) ** p;
const tail = (o, x, y, l, h, color, k) => o.fin([[x + 0.012, y], [x - l, y + h], [x - l * 0.72, y + h * 0.3], [x - l * 0.6, y], [x - l * 0.72, y - h * 0.3], [x - l, y - h]], color, k);
// обычная рыба: веретено; y — ось, H — полувысота, W — полуширина
function plain(o, { x0 = -0.05, x1 = 0.072, y = 0.034, H = 0.032, W = 0.017, back, side, belly, stripe = () => 0, dark = back, gloss = 0.6 }) {
  const shape = (t) => 0.2 * (1 - t) ** 2 + round(0.08 + t * 0.92, 0.62) * (0.62 + 0.5 * bell(t, 0.62, 0.3));
  const A = new THREE.Color(back), B = new THREE.Color(side), C = new THREE.Color(belly), D = new THREE.Color(dark);
  o.body(x0, x1, (t) => y + H * shape(t), (t) => y - H * 0.92 * shape(t), (t) => W * shape(t), (t, v) => {
    const c = v > 0 ? mix(B, A, v * 1.35 - 0.15) : mix(B, C, -v * 1.6), scale = 0.06 * sin(t * 70) * sin(v * 9 + t * 35);
    return mix(c, D, stripe(t, v)).offsetHSL(0, 0, scale);
  }, { gloss });
}

const SHAPES = {
  karas(o) {
    plain(o, { H: 0.037, W: 0.018, back: 0x9a6a1c, side: 0xe6a93c, belly: 0xffe7a0 });
    tail(o, -0.05, 0.034, 0.036, 0.032, 0xe0762c);
    o.fin([[-0.02, 0.06], [-0.04, 0.074], [-0.01, 0.084], [0.024, 0.078], [0.034, 0.064]], 0xd86a28);
    o.fin([[-0.016, 0.012], [-0.036, -0.002], [-0.012, 0.0]], 0xe0762c);
    for (const s of [1, -1]) o.fin([[0.03, 0.026], [0.006, 0.03], [0.004, 0.016], [0.016, 0.01]], 0xe0762c, { z: s * 0.017, out: s * 0.012 });
    o.eyes(0.052, 0.042, 0.0115, 0.0072); o.mouth(0.072, 0.03, 0.007, 0.012); o.skewer(-0.11, 0.115, 0.034);
  },
  okun(o) {
    plain(o, { x0: -0.056, x1: 0.076, H: 0.029, W: 0.016, back: 0x35602c, side: 0x8cb047, belly: 0xf2f0c4, dark: 0x203a22, stripe: (t, v) => (v > -0.55 && t < 0.74 ? 0.85 * max(0, sin(t * 38 + 0.6) - 0.1) : 0) });
    tail(o, -0.056, 0.034, 0.032, 0.026, 0xe0452c);
    o.fin([[0.012, 0.055], [-0.018, 0.062], [-0.014, 0.082], [0, 0.08], [0.008, 0.088], [0.018, 0.082], [0.03, 0.084], [0.036, 0.062]], 0x4f7a5a);
    o.fin([[-0.03, 0.05], [-0.05, 0.062], [-0.026, 0.066]], 0x4f7a5a);
    o.fin([[-0.018, 0.014], [-0.038, 0.0], [-0.012, 0.002]], 0xe0452c); o.fin([[0.03, 0.01], [0.01, -0.004], [0.032, 0.0]], 0xe0452c);
    for (const s of [1, -1]) o.fin([[0.034, 0.028], [0.012, 0.03], [0.012, 0.018]], 0xe0652c, { z: s * 0.015, out: s * 0.012 });
    o.eyes(0.055, 0.041, 0.0105, 0.0068, { white: 0xffc93a }); o.mouth(0.076, 0.031, 0.007, 0.016); o.skewer(-0.115, 0.12, 0.034);
  },
  // трёхглазый карп: болотно-зелёный, лишний глаз на лбу, усы, светящиеся пятна
  karp(o) {
    plain(o, { x0: -0.054, x1: 0.074, H: 0.036, W: 0.022, back: 0x4b7a25, side: 0x9ccc45, belly: 0xe9f3a8 });
    tail(o, -0.054, 0.034, 0.036, 0.034, 0x5f9a34);
    o.fin([[-0.03, 0.058], [-0.046, 0.07], [-0.02, 0.082], [0.014, 0.08], [0.022, 0.066]], 0x5f9a34);
    for (const s of [1, -1]) {
      o.fin([[0.03, 0.024], [0.004, 0.028], [0.0, 0.01], [0.016, 0.006]], 0x5f9a34, { z: s * 0.02, out: s * 0.014 });
      o.stick([[0.068, 0.024, s * 0.006], [0.078, 0.014, s * 0.012], [0.074, 0.004, s * 0.017]], 0.0015, 0xd6e27a);
      for (const [x, y, r] of [[-0.012, 0.042, 0.0056], [0.008, 0.05, 0.004], [-0.03, 0.036, 0.0042], [0.004, 0.032, 0.0045]]) o.ball(x, y, s * 0.0195 * sqrt(max(0.1, 1 - ((y - 0.034) / 0.034) ** 2)), r, 0xd8ff4a, { glow: 0.9, s: [1, 1, 0.5] });
    }
    o.eyes(0.05, 0.04, 0.0145, 0.0078, { white: 0xfff3a0 });
    // третий глаз — на лбу, самый большой
    o.ball(0.047, 0.063, 0, 0.0115, 0xffffff); o.ball(0.0525, 0.0665, 0.003, 0.0068, 0xe0342c, { glow: 0.4 }); o.ball(0.0562, 0.0685, 0.0045, 0.0034, 0x15121a);
    o.mouth(0.074, 0.026, 0.009, 0.012); o.skewer(-0.115, 0.118, 0.034);
  },
  // рыба-топорик: серебряный топор без топорища, глаза смотрят вверх, внизу ряд огоньков
  topor(o) {
    const up = (t) => 0.066 + 0.012 * bell(t, 0.8, 0.25) - 0.012 * (1 - t) ** 2, low = (t) => 0.062 - 0.06 * max(0, min(1, (t - 0.22) / 0.3)) ** 0.7 * (t > 0.62 ? sqrt(max(0, 1 - ((t - 0.62) / 0.38) ** 2)) : 1) - 0.004;
    const S = new THREE.Color(0xd4e2ee), K = new THREE.Color(0x3b4a78), L = new THREE.Color(0x8fa6c8);
    o.body(-0.062, 0.05, up, low, (t) => 0.0035 + 0.0085 * bell(t, 0.66, 0.26), (t, v) => mix(v > 0.45 ? mix(S, K, (v - 0.45) * 2.6) : S, L, 0.5 * max(0, sin(t * 60)) * (v < 0.4 ? 1 : 0)), { gloss: 0.95, rings: 26 });
    tail(o, -0.06, 0.058, 0.026, 0.024, 0x7fa0d0);
    o.fin([[-0.006, 0.07], [-0.03, 0.09], [-0.006, 0.09], [0.008, 0.074]], 0x7fa0d0);
    for (const s of [1, -1]) {
      for (let i = 0; i < 7; i++) { const t = 0.36 + i * 0.075, x = -0.062 + 0.112 * t; o.ball(x, low(t) + 0.008, s * 0.0065, 0.0042, 0x45d8ff, { glow: 1 }); }
      o.fin([[0.018, 0.044], [-0.008, 0.056], [-0.004, 0.036]], 0x7fa0d0, { z: s * 0.012, out: s * 0.01 });
    }
    o.eyes(0.034, 0.066, 0.0085, 0.0112, { white: 0xb8ffe8, glow: 0.35 });
    o.mouth(0.051, 0.052, 0.004, 0.01); o.skewer(-0.1, 0.095, 0.052);
  },
  // рыба-капля: розовый кисель, висячий нос и уголки рта вниз
  kaplya(o) {
    const P = new THREE.Color(0xf09aa8), Q = new THREE.Color(0xc96478), W = new THREE.Color(0xffc9c8);
    o.body(-0.07, 0.056, (t) => 0.02 + 0.058 * round(0.1 + t * 0.86, 0.6) * min(1, 0.35 + t * 1.05), (t) => 0.018 - 0.018 * min(1, t * 2.2) + 0.012 * max(0, t - 0.9) * 10, (t) => 0.007 + 0.036 * round(0.06 + t * 0.92, 0.6) * min(1, 0.2 + t * 1.1), (t, v) => mix(mix(P, Q, v * 0.7 - 0.1), W, -v * 0.9 + 0.12 * sin(t * 24)), { gloss: 0.9 });
    tail(o, -0.066, 0.022, 0.026, 0.018, 0xd9788a);
    // нос-груша, губы скобкой вниз
    o.ball(0.06, 0.036, 0, 0.0145, 0xf7aab4, { gloss: 0.9, s: [0.9, 1.15, 1] });
    o.stick([[0.038, 0.008, 0.032], [0.054, 0.018, 0.019], [0.06, 0.02, 0], [0.054, 0.018, -0.019], [0.038, 0.008, -0.032]], 0.0042, 0xb9506a);
    for (const s of [1, -1]) {
      o.ball(0.044, 0.056, s * 0.021, 0.0085, 0xfff6ee); o.ball(0.0495, 0.0555, s * 0.0245, 0.0048, 0x15121a, { gloss: 1 });
      o.ball(0.0435, 0.0615, s * 0.0215, 0.0092, 0xd9788a, { s: [1, 0.55, 1] });   // тяжёлые веки
      o.fin([[0.0, 0.024], [-0.026, 0.032], [-0.03, 0.012], [-0.012, 0.004]], 0xd9788a, { z: s * 0.034, out: s * 0.014 });
    }
    o.skewer(-0.115, 0.11, 0.03);
  },
  // двухголовый сом: одно тело, две головы в стороны, усы
  som(o) {
    const B = new THREE.Color(0x6f68a8), D = new THREE.Color(0x3f3a70), L = new THREE.Color(0xc4b6c9), G = new THREE.Color(0x8fd14a);
    const paint = (t, v) => mix(v > 0 ? mix(B, D, v) : mix(B, L, -v * 1.3), G, v > -0.2 ? 0.75 * max(0, sin(t * 21 + v * 5) * sin(t * 13 - v * 7) - 0.45) : 0);
    o.body(-0.08, 0.02, (t) => 0.026 + 0.026 * t ** 0.7, (t) => 0.02 - 0.018 * t ** 0.6, (t) => 0.004 + 0.022 * t ** 0.8, paint, { gloss: 0.8 });
    o.ball(0.018, 0.026, 0, 0.026, 0x6f68a8, { s: [0.8, 1, 0.95], gloss: 0.8 });
    for (const s of [1, -1]) {
      const z = (t) => s * (0.007 + 0.04 * t ** 1.1);
      o.body(0.006, 0.076, (t) => 0.031 + 0.029 * round(0.35 + t * 0.62, 0.5), (t) => 0.022 - 0.022 * round(0.35 + t * 0.62, 0.5), (t) => 0.028 * round(0.32 + t * 0.66, 0.45), paint, { bend: z, gloss: 0.8, rings: 14 });
      for (const e of [1, -1]) {
        o.ball(0.055, 0.05, z(0.7) + e * 0.0165, 0.0088, 0xfff27a, { glow: 0.5 }); o.ball(0.0595, 0.0525, z(0.7) + e * 0.0195, 0.0048, 0x15121a);
        o.stick([[0.07, 0.026, z(0.9) + e * 0.01], [0.09, 0.03, z(1) + e * 0.02], [0.098, 0.012, z(1) + e * 0.028]], 0.0016, 0x8d84a8);
      }
      o.stick([[0.06, 0.018, z(1) + 0.019], [0.0755, 0.021, z(1)], [0.06, 0.018, z(1) - 0.019]], 0.0026, 0xe79aa6);
      o.fin([[-0.004, 0.018], [-0.03, 0.016], [-0.02, 0.004]], 0x544d8c, { z: s * 0.02, out: s * 0.02 });
    }
    o.fin([[-0.036, 0.034], [-0.095, 0.046], [-0.108, 0.026], [-0.095, 0.006], [-0.036, 0.012]], 0x544d8c);
    o.fin([[-0.012, 0.046], [-0.036, 0.066], [-0.006, 0.07], [0.004, 0.052]], 0x544d8c);
    o.skewer(-0.13, 0.1, 0.03);
  },
  // рыба-гадюка: длинная, как змея, челюсть-капкан с иглами, цепочка огоньков
  gaduka(o) {
    const B = new THREE.Color(0x16384a), S = new THREE.Color(0x2f8f9a), L = new THREE.Color(0x9fe6d8);
    const wave = (t) => 0.01 * sin(t * 6.4) * (1 - t), H = (t) => 0.005 + 0.015 * min(1, t * 1.5) ** 0.8;
    const paint = (t, v) => mix(v > 0 ? mix(S, B, v * 1.5) : mix(S, L, -v), B, 0.5 * max(0, sin(t * 44)));
    o.body(-0.095, 0.04, (t) => 0.04 + H(t) + 0.4 * wave(t), (t) => 0.038 - H(t) + 0.4 * wave(t), (t) => 0.003 + 0.0105 * min(1, t * 1.4), paint, { bend: wave, gloss: 0.9, rings: 28 });
    // верх головы и отвисшая челюсть
    o.body(0.03, 0.082, (t) => 0.055 + 0.004 * sin(t * PI) - 0.004 * t, (t) => 0.034 + 0.011 * t, (t) => 0.0135 * (1 - t * 0.45) * round(0.4 + 0.58 * t, 0.5), paint, { gloss: 0.9, rings: 10 });
    o.body(0.022, 0.09, (t) => 0.032 - 0.026 * t ** 0.8 + 0.002, (t) => 0.024 - 0.024 * t ** 0.7, (t) => 0.0125 * (1 - t * 0.35) * round(0.42 + 0.56 * t, 0.5), (t, v) => (v > 0.4 ? 0xb03a56 : paint(t, v)), { gloss: 0.9, rings: 10 });
    for (const s of [1, -1]) {
      for (let i = 0; i < 5; i++) o.cone(0.048 + i * 0.0072, 0.043 + i * 0.0006, s * (0.0095 - i * 0.001), 0.0021, 0.014 + (i === 3 ? 0.012 : (i % 2) * 0.005), V(0.12, -1, 0), 0xf6fbff, 0.25);
      for (let i = 0; i < 5; i++) o.cone(0.05 + i * 0.008, 0.018 - i * 0.0026, s * (0.0095 - i * 0.0008), 0.0021, 0.013 + (i === 4 ? 0.02 : (i % 2) * 0.006), V(0.1, 1, 0), 0xf6fbff, 0.25);
      for (let i = 0; i < 9; i++) { const t = 0.16 + i * 0.095; o.ball(-0.095 + 0.135 * t, 0.038 - H(t) * 0.55 + 0.4 * wave(t), wave(t) + s * (0.003 + 0.0092 * min(1, t * 1.4)), 0.0031, 0x7dfcff, { glow: 1 }); }
    }
    o.eyes(0.052, 0.053, 0.0095, 0.0078, { white: 0xc8ff62, glow: 0.55 });
    // удочка на спине
    o.stick([[0.012, 0.054, 0], [0.004, 0.082, 0], [0.03, 0.098, 0], [0.056, 0.09, 0]], 0.0013, 0x2f8f9a); o.ball(0.057, 0.0885, 0, 0.0046, 0x7dfcff, { glow: 1 });
    tail(o, -0.09, 0.04, 0.022, 0.018, 0x2f8f9a);
    o.fin([[-0.05, 0.05], [-0.074, 0.062], [-0.044, 0.064]], 0x2f8f9a); o.fin([[-0.05, 0.03], [-0.074, 0.018], [-0.044, 0.016]], 0x2f8f9a);
    o.skewer(-0.135, 0.125, 0.04);
  },
  // удильщик: тёмный шар с огромной пастью и фонариком
  udilshik(o) {
    const B = new THREE.Color(0x3a2a4e), D = new THREE.Color(0x1f1830), L = new THREE.Color(0x7a5a8c);
    const paint = (t, v) => mix(mix(B, D, v * 0.9), L, max(0, -v) * 0.7 + 0.35 * max(0, sin(t * 27 + v * 4) * sin(v * 11 + t * 9) - 0.3));
    o.body(-0.052, 0.05, (t) => 0.05 + 0.038 * round(0.06 + t * 0.8, 0.55) * min(1, 0.3 + t * 1.6), (t) => 0.044 - 0.044 * round(0.05 + t * 0.78, 0.55) * min(1, 0.3 + t * 1.5), (t) => 0.004 + 0.034 * round(0.05 + t * 0.82, 0.5) * min(1, 0.3 + t * 1.3), paint, { gloss: 0.5 });
    // пасть: тёмная яма, нижняя губа выпирает
    o.ball(0.045, 0.038, 0, 0.027, 0x5c1428, { s: [0.55, 0.95, 1.02], gloss: 0.2 });
    o.stick([[0.03, 0.05, 0.033], [0.05, 0.062, 0.02], [0.056, 0.0635, 0], [0.05, 0.062, -0.02], [0.03, 0.05, -0.033]], 0.0052, 0x4a3560);
    o.stick([[0.03, 0.05, 0.034], [0.05, 0.018, 0.026], [0.063, 0.011, 0], [0.05, 0.018, -0.026], [0.03, 0.05, -0.034]], 0.006, 0x4a3560);
    for (let i = -3; i <= 3; i++) {
      const a = i * 0.36, x = 0.03 + 0.03 * cos(a), z = 0.031 * sin(a);
      o.cone(x + 0.003, 0.016 + abs(i) * 0.0055, z, 0.0031, i % 2 ? 0.024 : 0.017, V(-0.05, 1, 0), 0xf4ffe6, 0.25);
      if (abs(i) < 3) o.cone(x - 0.002, 0.061 - abs(i) * 0.002, z * 0.9, 0.0028, i % 2 ? 0.014 : 0.02, V(0, -1, 0), 0xf4ffe6, 0.25);
    }
    o.eyes(0.026, 0.07, 0.0245, 0.0062, { white: 0xbff4ff, glow: 0.3 });
    o.stick([[0.012, 0.086, 0], [0.018, 0.112, 0], [0.05, 0.122, 0], [0.074, 0.104, 0]], 0.0021, 0x5a4470);
    o.ball(0.0755, 0.098, 0, 0.0105, 0x9ffcff, { glow: 1 }); if (!o.fried) o.ball(0.0755, 0.098, 0, 0.0065, 0xffffff, { glow: 1 });
    tail(o, -0.048, 0.046, 0.034, 0.028, 0x5a4470);
    o.fin([[-0.03, 0.076], [-0.05, 0.092], [-0.026, 0.1], [-0.008, 0.088]], 0x5a4470);
    for (const s of [1, -1]) o.fin([[-0.006, 0.034], [-0.034, 0.046], [-0.038, 0.028], [-0.024, 0.016]], 0x5a4470, { z: s * 0.032, out: s * 0.016 });
    o.skewer(-0.115, 0.11, 0.042);
  },
  // ядобрюх: раздутый шар в шипах, светится ядовито-зелёным
  yado(o) {
    const Y = new THREE.Color(0xd9ff3c), G = new THREE.Color(0x2f9e3a), W = new THREE.Color(0xf6ffc0), P = new THREE.Color(0x7a2f9a), r = 0.046, cy = 0.05;
    o.body(-0.05, 0.05, (t) => cy + r * round(0.02 + t * 0.96), (t) => cy - r * round(0.02 + t * 0.96), (t) => r * round(0.02 + t * 0.96), (t, v) => mix(v > -0.15 ? mix(Y, G, v * 1.2) : mix(Y, W, -v * 1.4), P, v > 0 ? 0.95 * max(0, sin(t * 19 + 1) * sin(v * 8 + t * 5) - 0.35) * 1.6 : 0), { gloss: 0.6, glow: 0.3 });
    for (let i = 0; i < 46; i++) {
      const y = 1 - (2 * i + 1) / 46, q = sqrt(1 - y * y), a = i * 2.39996, d = V(q * cos(a), y, q * sin(a));
      if (d.x > 0.72) continue;
      o.cone(d.x * r * 0.97, cy + d.y * r * 0.97, d.z * r * 0.97, 0.0042, 0.0175, d, 0xf2ff9a, 0.45);
    }
    o.eyes(0.032, 0.066, 0.023, 0.0112, { white: 0xffffff });
    o.ball(0.0505, 0.046, 0, 0.0095, 0xff7aa8, { s: [0.6, 0.8, 1.25] }); o.ball(0.0545, 0.046, 0, 0.0052, 0x4a1030, { s: [0.6, 0.75, 1.25] });
    tail(o, -0.046, 0.05, 0.03, 0.022, 0x8a3fb0, { glow: 0.3 });
    for (const s of [1, -1]) o.fin([[0.008, 0.046], [-0.018, 0.062], [-0.024, 0.044], [-0.012, 0.03]], 0x8a3fb0, { z: s * 0.044, out: s * 0.016, glow: 0.3 });
    o.skewer(-0.115, 0.115, 0.05);
  },
};
export const buildFish = (m, k, fried) => SHAPES[k](new Maker(m, fried));
