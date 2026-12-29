import * as THREE from '../vendor/three.min.js';
import { mat, LITE } from './shaders.js';
import { mulberry32 } from './noise.js';

// Животные: ушан, валунник, долгоног и череполов.
// Мягкое тело лепится из округлых конусов, которые плавно сливаются (поле расстояний), и один раз превращается в сетку.
// Шерсть — короткие пряди по коже, твёрдое (глаза, рога, когти, камень) — отдельные фигуры. Всё вместе — одна сетка на зверя.
// Зверь смотрит в сторону +z, земля — y = 0, размеры в метрах.
// Двигают зверя суставы (bone): каждая вершина помнит два сустава и долю второго, сгибает их вершинный шейдер.
// Лепка идёт порциями (генераторы), чтобы первая встреча со зверем не останавливала игру. На телефоне сетка и шерсть реже.
const ROUGH = LITE ? 1.5 : 1.1, HAIR = LITE ? 0.4 : 0.7, LOCK = LITE ? 1.35 : 1.12;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const { sin, cos, PI, max, min, abs, exp, sqrt, floor, ceil } = Math, TAU = PI * 2;
const C = (h) => new THREE.Color(h);
const sm = (a, b, x) => { const t = min(1, max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

const FAR = 0.22;   // дальше этого часть не влияет на поверхность: больше любого радиуса слияния k

class Body {
  constructor(seed) { this.parts = []; this.P = []; this.N = []; this.K = []; this.M = []; this.B = []; this.I = []; this.bones = []; this.cur = 0; this.rnd = mulberry32(seed); }
  // ---------- суставы ----------
  bone(name, parent, x, y, z) { this.cur = this.bones.push({ name, up: parent ? this.id(parent) : -1, at: V(x, y, z) }) - 1; return this; }
  id(name) { return this.bones.findIndex((b) => b.name === name); }
  on(name) { this.cur = this.id(name); return this; }
  // ---------- мягкое ----------
  limb(pts, color, k = 0.06) {   // pts: [x, y, z, радиус]
    const c = C(color);
    for (let i = 0; i + 1 < pts.length; i++) {
      const p = pts[i], q = pts[i + 1], d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
      this.parts.push({ p, d, l2: d[0] ** 2 + d[1] ** 2 + d[2] ** 2 || 1e-9, r0: p[3], r1: q[3], c, k, b: this.cur, box: [0, 1, 2].map((j) => [min(p[j] - p[3], q[j] - q[3]), max(p[j] + p[3], q[j] + q[3])]) });
    }
  }
  blob(x, y, z, r, color, k = 0.08, s = null) {   // s — растяжение [x, y, z]
    const S = s || [1, 1, 1];
    this.parts.push({ e: [x, y, z], R: S.map((v) => v * r), c: C(color), k, b: this.cur, box: [x, y, z].map((v, j) => [v - S[j] * r, v + S[j] * r]) });
  }
  one(q, x, y, z) {
    if (q.e) {
      const a = (x - q.e[0]) / q.R[0], b = (y - q.e[1]) / q.R[1], c = (z - q.e[2]) / q.R[2], k0 = sqrt(a * a + b * b + c * c), k1 = sqrt((a / q.R[0]) ** 2 + (b / q.R[1]) ** 2 + (c / q.R[2]) ** 2);
      return k0 < 1e-6 ? -min(...q.R) : k0 * (k0 - 1) / k1;
    }
    const a = x - q.p[0], b = y - q.p[1], c = z - q.p[2], t = min(1, max(0, (a * q.d[0] + b * q.d[1] + c * q.d[2]) / q.l2));
    return sqrt((a - q.d[0] * t) ** 2 + (b - q.d[1] * t) ** 2 + (c - q.d[2] * t) ** 2) - q.r0 - (q.r1 - q.r0) * t;
  }
  dist(x, y, z) {
    let d = 9;
    for (const q of this.parts) {
      const w = q.box; if (x < w[0][0] - FAR || x > w[0][1] + FAR || y < w[1][0] - FAR || y > w[1][1] + FAR || z < w[2][0] - FAR || z > w[2][1] + FAR) continue;
      const e = this.one(q, x, y, z), h = max(0, q.k - abs(d - e)) / q.k; d = min(d, e) - h * h * q.k * 0.25; }
    return d;
  }
  grad(p, e = 0.004) {
    return V(this.dist(p.x + e, p.y, p.z) - this.dist(p.x - e, p.y, p.z), this.dist(p.x, p.y + e, p.z) - this.dist(p.x, p.y - e, p.z), this.dist(p.x, p.y, p.z + e) - this.dist(p.x, p.y, p.z - e)).normalize();
  }
  // цвет и суставы точки — от ближайших частей
  tint(p) {
    const c = C(0), w0 = 0.03, own = new Map(); let sum = 0;
    for (const q of this.parts) {
      const d = this.one(q, p.x, p.y, p.z), w = exp(-d / w0); c.r += q.c.r * w; c.g += q.c.g * w; c.b += q.c.b * w; sum += w;
      own.set(q.b, (own.get(q.b) || 0) + exp(-d / 0.045));
    }
    const [a, b] = [...own].sort((u, v) => v[1] - u[1]);
    return { c: c.multiplyScalar(1 / (sum || 1)), b: [a[0], b ? b[0] : a[0], b ? b[1] / (a[1] + b[1]) : 0] };
  }
  // сетка по полю: по точке на каждую ячейку, где поверхность проходит насквозь
  *skin(h, paint = (p, n, c) => c, gloss = 0.1) {
    h *= ROUGH;
    const lo = [0, 1, 2].map((j) => min(...this.parts.map((q) => q.box[j][0])) - h * 2.5), n = lo.map((v, j) => ceil((max(...this.parts.map((q) => q.box[j][1])) + h * 2.5 - v) / h) + 1);
    const F = new Float32Array(n[0] * n[1] * n[2]).fill(9), at = (i, j, k) => i + n[0] * (j + n[1] * k);
    // поле считаем только рядом с частями
    for (const q of this.parts) {
      const a = q.box.map(([u], j) => max(0, floor((u - FAR - lo[j]) / h))), b = q.box.map(([, u], j) => min(n[j] - 1, ceil((u + FAR - lo[j]) / h)));
      for (let k = a[2]; k <= b[2]; k++) for (let j = a[1]; j <= b[1]; j++) for (let i = a[0]; i <= b[0]; i++) {
        const e = this.one(q, lo[0] + i * h, lo[1] + j * h, lo[2] + k * h), w = at(i, j, k), d = F[w], m = max(0, q.k - abs(d - e)) / q.k; F[w] = min(d, e) - m * m * q.k * 0.25;
      }
      yield;
    }
    const id = new Map(), pts = [], EDGE = [];
    for (let a = 0; a < 8; a++) for (const b of [1, 2, 4]) if (!(a & b)) EDGE.push([a, a | b]);
    for (let k = 0; k + 1 < n[2]; k++) for (let j = 0; j + 1 < n[1]; j++) { if (!(j % 8)) yield; for (let i = 0; i + 1 < n[0]; i++) {
      const f = []; let m = 0;
      for (let a = 0; a < 8; a++) { f[a] = F[at(i + (a & 1), j + (a >> 1 & 1), k + (a >> 2))]; if (f[a] < 0) m |= 1 << a; }
      if (!m || m === 255) continue;
      let x = 0, y = 0, z = 0, c = 0;
      for (const [a, b] of EDGE) if ((f[a] < 0) !== (f[b] < 0)) {
        const t = f[a] / (f[a] - f[b]);
        x += (a & 1) + ((b & 1) - (a & 1)) * t; y += (a >> 1 & 1) + ((b >> 1 & 1) - (a >> 1 & 1)) * t; z += (a >> 2) + ((b >> 2) - (a >> 2)) * t; c++;
      }
      const p = V(lo[0] + (i + x / c) * h, lo[1] + (j + y / c) * h, lo[2] + (k + z / c) * h), g = this.grad(p);
      p.addScaledVector(g, -this.dist(p.x, p.y, p.z));
      const T = this.tint(p);
      id.set(at(i, j, k), pts.length); pts.push({ p, n: g, c: paint(p, g, T.c), b: T.b });
    } }
    this.faces = [];
    const quad = (a, b, c, d, flip) => { const q = [a, b, c, d].map((v) => pts[id.get(v)]); if (q.some((v) => !v)) return; if (flip) q.reverse(); this.faces.push([q[0], q[1], q[2]], [q[0], q[2], q[3]]); };
    for (let k = 1; k + 1 < n[2]; k++) for (let j = 1; j + 1 < n[1]; j++) for (let i = 1; i + 1 < n[0]; i++) {
      const f = F[at(i, j, k)] < 0;
      if (f !== F[at(i + 1, j, k)] < 0) quad(at(i, j - 1, k - 1), at(i, j, k - 1), at(i, j, k), at(i, j - 1, k), !f);
      if (f !== F[at(i, j + 1, k)] < 0) quad(at(i - 1, j, k - 1), at(i - 1, j, k), at(i, j, k), at(i, j, k - 1), !f);
      if (f !== F[at(i, j, k + 1)] < 0) quad(at(i - 1, j - 1, k), at(i, j - 1, k), at(i, j, k), at(i - 1, j, k), !f);
    }
    yield;
    for (const v of pts) v.i = this.point(v.p, v.n, v.c, gloss, 0, v.b);
    for (const f of this.faces) for (const v of f) this.I.push(v.i);
  }
  // пряди: comb(p, n) — куда причёсана шерсть; len(p, n) — длина, 0 — голая кожа
  *fur(per, comb, len, paint = (p, c) => c, wide = 0.28) {
    const a = V(), b = V(); let turn = 0;
    per *= HAIR;
    for (const [u, v, w] of this.faces) {
      if (!(++turn % 60)) yield;
      const area = a.subVectors(v.p, u.p).cross(b.subVectors(w.p, u.p)).length() / 2;
      for (let q = area * per; q > 0 && this.rnd() < q; q--) {
        let s = this.rnd(), t = this.rnd(); if (s + t > 1) { s = 1 - s; t = 1 - t; }
        const mixv = (k) => u[k].clone().multiplyScalar(1 - s - t).addScaledVector(v[k], s).addScaledVector(w[k], t);
        const p = mixv('p'), n = mixv('n').normalize(), l = len(p, n) * (0.7 + this.rnd() * 0.6) * LOCK;
        if (l < 0.012) continue;
        const d = comb(p, n).clone(); d.addScaledVector(n, -d.dot(n)).normalize();
        d.applyAxisAngle(n, (this.rnd() - 0.5) * 0.9);
        const side = d.clone().cross(n).normalize().multiplyScalar(l * wide), up = n.clone();
        const c = u.c.clone().lerp(v.c, s).lerp(w.c, t), lite = paint(p, c.clone()).multiplyScalar(1.12 + this.rnd() * 0.22);
        const p0 = p.clone().addScaledVector(n, -0.006), mid = p0.clone().addScaledVector(d, l * 0.5).addScaledVector(n, l * 0.3), tip = p0.clone().addScaledVector(d, l).addScaledVector(n, l * 0.26);
        const dark = c.clone().multiplyScalar(0.9), P = (q, k) => this.point(q, up, k, 0, 0, u.b);
        const l0 = P(p0.clone().sub(side), dark), r0 = P(p0.clone().add(side), dark), top = P(tip, lite);
        if (LITE) { this.I.push(l0, r0, top); continue; }
        side.multiplyScalar(0.75);
        const l1 = P(mid.clone().sub(side), c), r1 = P(mid.clone().add(side), c);
        this.I.push(l0, r0, r1, l0, r1, l1, l1, r1, top);
      }
    }
  }
  // ---------- твёрдое ----------
  vert(...v) { this.I.push(this.point(...v)); }
  point(p, n, c, gloss, glow, b = [this.cur, this.cur, 0]) { this.P.push(p.x, p.y, p.z); this.N.push(n.x, n.y, n.z); this.K.push(c.r, c.g, c.b); this.M.push(gloss, glow); this.B.push(...b); return this.P.length / 3 - 1; }
  solid(geo, m, color, { gloss = 0.3, glow = 0, flat = false, paint = null } = {}) {
    const g = geo.index ? geo.toNonIndexed() : geo; if (m) g.applyMatrix4(m); if (flat) g.computeVertexNormals();
    const p = g.attributes.position, n = g.attributes.normal, c = C(color), a = V(), b = V();
    for (let i = 0; i < p.count; i++) { a.fromBufferAttribute(p, i); b.fromBufferAttribute(n, i).normalize(); this.vert(a, b, paint ? paint(a, b, c.clone()) : c, gloss, glow); }
  }
  ball(x, y, z, r, color, o = {}) { const s = o.s || [1, 1, 1]; this.solid(new THREE.SphereGeometry(1, 16, 12), new THREE.Matrix4().makeScale(r * s[0], r * s[1], r * s[2]).setPosition(x, y, z), color, { gloss: 0.8, ...o }); }
  // рог, коготь, зуб: загнутый конус по точкам, радиус сходит на нет
  horn(pts, r, color, o = {}) {
    const K = o.sides || 7, S = o.steps || 10, cur = new THREE.CatmullRomCurve3(pts.map((p) => V(...p))), fr = cur.computeFrenetFrames(S, false), tipC = C(o.tip ?? color), c = C(color), rows = [];
    for (let i = 0; i <= S; i++) {
      const t = i / S, rr = r * (o.tube ? 1 - t * 0.45 : (1 - t) ** 0.75 * (1 + (o.ribs || 0) * sin(t * 40))), p = cur.getPointAt(t);
      rows.push(Array.from({ length: K }, (_, j) => { const a = j / K * TAU, n = fr.normals[i].clone().multiplyScalar(cos(a)).addScaledVector(fr.binormals[i], sin(a)); return { p: p.clone().addScaledVector(n, rr), n, c: c.clone().lerp(tipC, t) }; }));
    }
    for (let i = 0; i < S; i++) for (let j = 0; j < K; j++) { const q = (a, b) => rows[a][b % K]; for (const v of [q(i, j), q(i + 1, j + 1), q(i + 1, j), q(i, j), q(i, j + 1), q(i + 1, j + 1)]) this.vert(v.p, v.n, v.c, o.gloss ?? 0.4, o.glow || 0); }
  }
  leaf(p, d, up, l, w, color, glow = 0) {   // листок с двух сторон
    const s = d.clone().cross(up).normalize(), a = p, b = p.clone().addScaledVector(d, l * 0.5).addScaledVector(s, w), c = p.clone().addScaledVector(d, l).addScaledVector(up, -l * 0.15), e = p.clone().addScaledVector(d, l * 0.5).addScaledVector(s, -w), k = C(color), k2 = k.clone().multiplyScalar(1.35);
    for (const [q, n] of [[[a, b, c, a, c, e], up], [[a, c, b, a, e, c], up]]) q.forEach((v, i) => this.vert(v, n, v === c ? k2 : k, 0.1, glow));
  }
  geo() {
    const g = new THREE.BufferGeometry();
    for (const [name, a, n] of [['position', this.P, 3], ['normal', this.N, 3], ['aK', this.K, 3], ['aM', this.M, 2], ['aB', this.B, 3]]) g.setAttribute(name, new THREE.Float32BufferAttribute(a, n));
    g.setIndex(this.I);
    g.computeBoundingSphere(); g.boundingSphere.radius *= 1.35;   // с запасом на прыжки и замахи
    return g;
  }
}

const eye = (o, x, y, z, r, d, { iris = 0xf2b632, pupil = 0x120c14, slit = false, glow = 0 } = {}) => {   // d — куда смотрит
  const n = V(...d).normalize(), at = (k) => [x + n.x * r * k, y + n.y * r * k, z + n.z * r * k];
  o.ball(x, y, z, r, 0x1a1218);
  const disc = (k, rr, c, g, sx = 1) => { const p = at(k), q = new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), n); o.solid(new THREE.SphereGeometry(1, 14, 10), new THREE.Matrix4().compose(V(...p), q, V(rr * sx, rr, rr * 0.45)), c, { gloss: 1, glow: g }); };
  disc(0.62, r * 0.82, iris, glow); disc(0.84, r * 0.5, pupil, 0, slit ? 0.36 : 1);
  const h = at(0.95); o.ball(h[0] + r * 0.26, h[1] + r * 0.34, h[2], r * 0.15, 0xffffff, { glow: 0.8 });
};

// Каждый зверь: сначала суставы, потом мягкое тело, шерсть и твёрдое. yield* — лепка порциями
const KINDS = {
  // Ушан: пушистый одноглазый прыгун, уши длиннее его самого
  *ushan() {
    const o = new Body(11), F = 0xc9652c, L = 0xf6dcae, S = (s) => (s < 0 ? 'L' : 'R');
    o.bone('body', '', 0, 0.3, 0).bone('head', 'body', 0, 0.44, 0.06).bone('tail', 'body', 0, 0.32, -0.28);
    for (const s of [-1, 1]) o.bone('ear' + S(s), 'head', s * 0.075, 0.7, 0.08).bone('leg' + S(s), 'body', s * 0.19, 0.26, -0.06);
    o.on('body');
    o.blob(0, 0.36, -0.03, 0.25, F, 0.1, [0.98, 1, 1.12]); o.blob(0, 0.3, 0.1, 0.19, L, 0.1, [0.95, 0.95, 0.9]); o.on('head'); o.blob(0, 0.55, 0.13, 0.2, F, 0.12, [1.02, 0.94, 0.95]);
    o.blob(0, 0.475, 0.285, 0.085, L, 0.05, [1.15, 0.72, 0.8]);
    for (const s of [-1, 1]) {
      o.on('leg' + S(s)); o.blob(s * 0.19, 0.25, -0.06, 0.145, F, 0.05, [0.72, 1.1, 1.15]);
      o.limb([[s * 0.2, 0.13, -0.1, 0.055], [s * 0.2, 0.05, 0.02, 0.05], [s * 0.205, 0.045, 0.24, 0.062]], L, 0.05);
      o.on('body'); o.limb([[s * 0.1, 0.32, 0.23, 0.04], [s * 0.085, 0.24, 0.31, 0.032]], L, 0.03);
      const e = [[0.075, 0.7, 0.08], [0.17, 0.9, 0.03], [0.32, 1.1, -0.04], [0.46, 1.13, -0.1]];
      o.on('ear' + S(s)); o.limb(e.map((p, i) => [s * p[0], p[1], p[2], [0.04, 0.072, 0.066, 0.02][i]]), F, 0.05);
    }
    o.on('tail'); o.limb([[0, 0.3, -0.26, 0.06], [0, 0.36, -0.42, 0.035], [0, 0.56, -0.52, 0.03]], F, 0.05); o.blob(0, 0.66, -0.52, 0.1, L, 0.05, [1, 1.2, 1]);
    const spot = (p) => max(0, 1 - ((p.z + 0.12) ** 2 + (p.y - 0.56) ** 2) * 14) ;
    yield* o.skin(0.024, (p, n, c) => {
      const back = sm(0.42, 0.6, p.y) * sm(0.08, -0.06, p.z) * (sin(p.z * 60) > 0.1 ? 1 : 0); c.lerp(C(0x7b3416), back * 0.75);
      if (p.y > 0.84 && abs(p.x) > 0.1) c.lerp(C(0xef9a8c), sm(0.25, 0.75, n.z) * 0.9), c.lerp(C(0x5c2614), sm(1.09, 1.15, p.y) * sm(0.35, 0.42, abs(p.x)));
      return c;
    });
    yield* o.fur(2600, (p) => p.y > 0.8 && abs(p.x) > 0.08 ? V(Math.sign(p.x), 0.7, -0.2) : V(p.x * 1.2, -0.75, p.z > 0.1 ? 0.1 : -0.6), (p, n) => p.y < 0.1 ? 0.022 : p.y > 0.84 && n.z > 0.3 ? 0 : p.z < -0.42 && p.y > 0.5 ? 0.1 : p.z > 0.28 ? 0.02 : 0.055);
    o.on('head'); eye(o, 0, 0.6, 0.265, 0.115, [0, 0.05, 1], { iris: 0x37b6a4 });
    o.ball(0, 0.505, 0.352, 0.02, 0x3c1a1c, { s: [1.3, 0.8, 0.8] });
    for (const s of [-1, 1]) { o.on('head'); o.horn([[s * 0.015, 0.465, 0.345], [s * 0.017, 0.435, 0.35], [s * 0.016, 0.415, 0.345]], 0.015, 0xfff6e2); o.on('leg' + S(s)); for (const k of [-1, 0, 1]) o.horn([[s * 0.205 + k * 0.035, 0.045, 0.28], [s * 0.205 + k * 0.04, 0.045, 0.32], [s * 0.205 + k * 0.042, 0.015, 0.345]], 0.014, 0x3a2620); }
    return o;
  },
  // Валунник: шестиногий тяжёлый зверь с мшистым валуном вместо спины. Лежит — не отличишь от камня
  *valunnik() {
    const o = new Body(23), F = 0x7f7391, D = 0x5b506f, L = 0xb9a9b8, FEET = [[0.62, 0.1], [-0.12, 0.03], [-0.86, -0.06]], leg = (s, i) => (s < 0 ? 'L' : 'R') + i;
    o.bone('body', '', 0, 0.8, 0).bone('head', 'body', 0, 0.86, 0.95).bone('tail', 'body', 0, 0.85, -1.05);
    for (const s of [-1, 1]) FEET.forEach(([z, f], i) => o.bone('leg' + leg(s, i), 'body', s * 0.44, 0.76, z).bone('low' + leg(s, i), 'leg' + leg(s, i), s * 0.62, 0.44, z + f));
    o.on('body');
    o.blob(0, 0.86, -0.1, 0.62, F, 0.2, [0.98, 0.72, 1.55]); o.blob(0, 0.68, -0.05, 0.55, L, 0.2, [0.9, 0.6, 1.5]);
    o.limb([[0, 0.92, 0.75, 0.42], [0, 0.82, 1.08, 0.36]], F, 0.18);
    o.on('head'); o.blob(0, 0.78, 1.36, 0.34, F, 0.14, [1.08, 0.86, 1.02]); o.blob(0, 0.63, 1.6, 0.27, L, 0.14, [1.28, 0.74, 0.86]); o.blob(0, 0.5, 1.45, 0.24, L, 0.1, [1.1, 0.5, 1]);
    for (const s of [-1, 1]) {
      for (const [i, [z, f]] of FEET.entries()) {
        o.on('leg' + leg(s, i)); o.limb([[s * 0.44, 0.8, z, 0.25], [s * 0.62, 0.46, z + f, 0.185]], F, 0.12);
        o.on('low' + leg(s, i)); o.limb([[s * 0.62, 0.46, z + f, 0.185], [s * 0.6, 0.14, z + f * 1.3, 0.17]], F, 0.12); o.blob(s * 0.61, 0.09, z + f * 1.3 + 0.05, 0.2, D, 0.07, [1, 0.52, 1.1]);
      }
      o.on('head'); o.limb([[s * 0.3, 0.98, 1.22, 0.07], [s * 0.5, 0.96, 1.12, 0.075], [s * 0.62, 0.84, 1.08, 0.03]], D, 0.06);   // ушки
      o.blob(s * 0.17, 0.99, 1.44, 0.1, F, 0.07); o.blob(s * 0.13, 0.76, 1.79, 0.06, D, 0.05);
    }
    o.on('tail'); o.limb([[0, 0.85, -1.0, 0.2], [0, 0.6, -1.36, 0.12], [0, 0.34, -1.52, 0.07]], F, 0.12); o.blob(0, 0.26, -1.55, 0.13, 0x8c8779, 0.05);
    yield* o.skin(0.055, (p, n, c) => {
      const w = sin(p.y * 38 + sin(p.z * 7 + p.x * 9) * 1.6); c.multiplyScalar(1 - 0.13 * sm(0.5, 0.95, w) * sm(0.25, 0.4, p.y));
      const s = sin(p.x * 13 + 2) * sin(p.y * 14 + p.z * 5) * sin(p.z * 12); return c.lerp(C(0x55c0b2), sm(0.42, 0.6, s) * 0.6 * sm(0.35, 0.6, p.y));
    }, 0.22);
    yield;
    // валун: гранёный камень, сверху мох
    o.on('body');
    const R = o.rnd, rock = (x, y, z, r, s, seed) => {
      const g = new THREE.IcosahedronGeometry(1, LITE ? 6 : 9), q = g.attributes.position, v = V(), cut = Array.from({ length: 24 }, (_, i) => { const a = i * 2.4 + seed, h = 1 - 2 * (i + 0.5) / 24; return { n: V(cos(a) * sqrt(1 - h * h), h, sin(a) * sqrt(1 - h * h)), d: 0.9 + 0.08 * sin(i * 12.9 + seed * 7) }; });
      for (let i = 0; i < q.count; i++) { v.fromBufferAttribute(q, i); let t = 1.05; for (const c of cut) { const k = v.dot(c.n); if (k > 0.05) t = min(t, c.d / k); } v.multiplyScalar(t); q.setXYZ(i, v.x, v.y, v.z); }
      o.solid(g, new THREE.Matrix4().makeScale(r * s[0], r * s[1], r * s[2]).setPosition(x, y, z), 0x8f8a7c, { gloss: 0.05, flat: true, paint: (p, n, c) => { const m = sm(0.5, 0.72, n.y + 0.13 * sin(p.x * 7) * sin(p.z * 6 + 1)); return c.multiplyScalar(0.78 + 0.26 * sm(0.7, 1.7, p.y)).lerp(C(0x5f9a35), m); } });
      return (px, pz) => { let best = 9; const a = (px - x) / (r * s[0]), b = (pz - z) / (r * s[2]); let h = sqrt(max(0, 1.05 ** 2 - a * a - b * b)); for (const c of cut) if (c.n.y > 0.05) h = min(h, (c.d - a * c.n.x - b * c.n.z) / c.n.y); best = y + h * r * s[1]; return best; };
    };
    const top = rock(0, 1.2, -0.2, 0.86, [0.86, 0.84, 1.24], 1.3); rock(0.3, 1.24, 0.6, 0.38, [1, 0.9, 1], 4.1); rock(-0.4, 1.14, -1.0, 0.36, [1, 0.9, 1.1], 6.2);
    for (let i = 0; i < (LITE ? 150 : 330); i++) {   // мох и травинки на макушке
      const a = R() * TAU, d = sqrt(R()), x = cos(a) * d * 0.62, z = -0.18 + sin(a) * d * 0.95, y = top(x, z) - 0.015;
      const u = R() * TAU, l = 0.07 + R() * 0.12; o.leaf(V(x, y, z), V(cos(u) * 0.55, 1, sin(u) * 0.55).normalize(), V(sin(u), 0.6, -cos(u)).normalize(), l, l * 0.17, R() < 0.5 ? 0x6fae3a : 0x4e8a2d);
    }
    for (const [x, z, c] of [[0.2, 0.2, 0xf39ac0], [-0.25, -0.1, 0xfff1c4], [0.05, -0.55, 0xf39ac0], [-0.2, 0.42, 0xfff1c4], [0.35, -0.45, 0xf39ac0]]) {
      const y = top(x, z); o.horn([[x, y - 0.02, z], [x + 0.02, y + 0.1, z], [x + 0.03, y + 0.2, z + 0.02]], 0.012, 0x4e8a2d, { tube: true, steps: 4, sides: 4 });
      for (let k = 0; k < 6; k++) { const a = k / 6 * TAU; o.leaf(V(x + 0.03, y + 0.2, z + 0.02), V(cos(a), 0.45, sin(a)).normalize(), V(-cos(a) * 0.4, 1, -sin(a) * 0.4).normalize(), 0.1, 0.035, c); }
      o.ball(x + 0.03, y + 0.215, z + 0.02, 0.022, 0xf4b942);
    }
    for (const s of [-1, 1]) {
      o.on('head'); eye(o, s * 0.2, 1.02, 1.52, 0.072, [s * 0.75, 0.15, 0.8], { iris: 0xf3c04b }); eye(o, s * 0.335, 0.87, 1.5, 0.045, [s, 0, 0.7], { iris: 0xf3c04b });
      o.ball(s * 0.13, 0.77, 1.835, 0.024, 0x2b2230, { gloss: 0.2 });
      o.horn([[s * 0.27, 0.52, 1.66], [s * 0.37, 0.5, 1.82], [s * 0.38, 0.68, 1.95], [s * 0.33, 0.84, 1.96]], 0.068, 0xd9c9a4, { tip: 0xfff8e6, steps: 12 });
      for (const [i, [z, f]] of FEET.entries()) for (const k of [-1, 0, 1]) o.on('low' + leg(s, i)).ball(s * 0.61 + k * 0.115, 0.055, z + f * 1.3 + 0.25 - abs(k) * 0.03, 0.055, 0x3d3448, { s: [0.95, 0.9, 1], gloss: 0.4 });
    }
    return o;
  },
  // Долгоног: пугливый зверь на ходулях, глаз нет, видит светящимся шаром на рогах
  *dolgonog() {
    const o = new Body(37), F = 0xeadfc6, D = 0x35506a, B = 0x74a7b4, S = (s) => (s < 0 ? 'L' : 'R');
    o.bone('body', '', 0, 2.05, 0).bone('neck', 'body', 0, 2.24, 0.4).bone('neck2', 'neck', 0, 2.75, 0.73).bone('head', 'neck2', 0, 3.27, 0.74).bone('tail', 'body', 0, 2.2, -0.5);
    for (const s of [-1, 1]) o.bone('leg0' + S(s), 'body', s * 0.17, 2.02, 0.3).bone('low0' + S(s), 'leg0' + S(s), s * 0.255, 1.16, 0.455).bone('leg1' + S(s), 'body', s * 0.18, 2.03, -0.38).bone('low1' + S(s), 'leg1' + S(s), s * 0.27, 1.08, -0.74);
    o.on('body');
    o.blob(0, 2.12, -0.05, 0.34, F, 0.12, [0.86, 0.92, 1.45]); o.blob(0, 2.02, 0.05, 0.28, 0xfff4dc, 0.12, [0.85, 0.9, 1.4]);
    o.on('neck'); o.limb([[0, 2.22, 0.36, 0.17], [0, 2.52, 0.68, 0.115], [0, 2.75, 0.73, 0.102]], F, 0.12); o.on('neck2'); o.limb([[0, 2.75, 0.73, 0.102], [0, 2.92, 0.76, 0.092], [0, 3.22, 0.72, 0.09]], F, 0.12);
    o.on('head'); o.blob(0, 3.32, 0.8, 0.135, F, 0.08, [0.85, 0.85, 1.2]); o.limb([[0, 3.29, 0.92, 0.085], [0, 3.17, 1.16, 0.052], [0, 3.1, 1.24, 0.045]], B, 0.07);
    for (const s of [-1, 1]) {
      o.on('leg0' + S(s)); o.limb([[s * 0.17, 2.05, 0.3, 0.12], [s * 0.25, 1.2, 0.46, 0.05]], D, 0.06); o.on('low0' + S(s)); o.limb([[s * 0.26, 1.16, 0.455, 0.062], [s * 0.27, 0.1, 0.3, 0.032]], D, 0.06);
      o.on('leg1' + S(s)); o.limb([[s * 0.18, 2.06, -0.38, 0.15], [s * 0.26, 1.42, -0.3, 0.06], [s * 0.27, 1.08, -0.74, 0.055]], D, 0.06); o.on('low1' + S(s)); o.limb([[s * 0.27, 1.08, -0.74, 0.055], [s * 0.28, 0.1, -0.56, 0.032]], D, 0.06);
      for (const z of [0.3, -0.56]) { o.on((z > 0 ? 'low0' : 'low1') + S(s)); o.blob(s * 0.275, 0.05, z + 0.03, 0.06, 0x22303e, 0.03, [0.9, 0.9, 1.35]); }
      o.on('head'); o.limb([[s * 0.09, 3.38, 0.7, 0.032], [s * 0.26, 3.42, 0.6, 0.05], [s * 0.4, 3.34, 0.55, 0.015]], B, 0.03);
    }
    o.on('tail'); o.limb([[0, 2.2, -0.5, 0.07], [0, 2.05, -0.72, 0.045], [0, 1.72, -0.8, 0.025]], F, 0.06); o.blob(0, 1.6, -0.8, 0.075, D, 0.04, [0.8, 1.7, 0.8]);
    yield* o.skin(0.034, (p, n, c) => {
      if (p.y < 1.9 && abs(p.x) > 0.13) c.lerp(C(F), sm(0.2, 0.5, sin(p.y * 21)) * 0.85 * sm(0.18, 0.4, p.y));
      if (p.y > 1.95 && p.z < 0.9) { const m = sin(p.z * 15 + sin(p.y * 9) * 1.2) * 0.6 + sin(p.y * 17 + p.x * 9) * 0.6; c.lerp(C(B), sm(0.3, 0.5, m) * sm(2.1, 2.3, p.y + (p.z > 0.3 ? 0.2 : 0)) * 0.85); }
      return c;
    });
    yield* o.fur(900, (p) => p.y > 2.4 ? V(0, -1, -0.5) : V(p.x, -0.7, -0.8), (p) => p.y < 1.4 ? 0 : p.y < 1.75 && p.z < -0.6 ? 0.16 : p.y > 2.3 && p.z < 0.75 && abs(p.x) < 0.05 ? 0.15 : p.y > 3.08 ? 0.03 : 0.075);
    o.on('head');
    for (const s of [-1, 1]) {   // рога-ветки с огоньками
      const h = [[s * 0.05, 3.42, 0.74], [s * 0.16, 3.62, 0.66], [s * 0.15, 3.86, 0.7], [s * 0.3, 4.06, 0.72]]; o.horn(h, 0.034, 0x4f3a35, { tip: 0xb79a7c, tube: true });
      for (const [a, b, c] of [[[s * 0.16, 3.64, 0.66], [s * 0.3, 3.74, 0.58], [s * 0.36, 3.9, 0.56]], [[s * 0.155, 3.84, 0.7], [s * 0.05, 3.98, 0.78], [s * 0.05, 4.12, 0.8]]]) { o.horn([a, b, c], 0.022, 0x6a5044, { tip: 0xb79a7c, tube: true }); o.ball(...c, 0.045, 0x7ff5e2, { glow: 0.9 }); }
      o.ball(s * 0.3, 4.08, 0.72, 0.06, 0x7ff5e2, { glow: 0.9 });
      o.ball(s * 0.03, 3.12, 1.275, 0.012, 0x1d2a35);
    }
    for (let i = 0; i < 4; i++) for (const s of [-1, 1]) o.ball(s * (0.112 - i * 0.012), 3.34 - i * 0.05, 0.86 + i * 0.075, 0.016, 0x7ff5e2, { glow: 0.7 });
    return o;
  },
  // Череполов: хищник в костяной маске
  *cherepolov() {
    const o = new Body(53), F = 0x3a2c44, D = 0x211826, B = 0xe9dcbd, S = 0x8b7a68, side = (s) => (s < 0 ? 'L' : 'R');
    o.bone('body', '', 0, 0.9, 0).bone('head', 'body', 0, 1.04, 0.72).bone('jaw', 'head', 0, 0.9, 0.98).bone('tail', 'body', 0, 0.86, -0.98).bone('tail2', 'tail', 0.05, 0.72, -1.35);
    for (const s of [-1, 1]) o.bone('leg0' + side(s), 'body', s * 0.27, 0.95, 0.42).bone('low0' + side(s), 'leg0' + side(s), s * 0.39, 0.55, 0.34).bone('leg1' + side(s), 'body', s * 0.2, 0.82, -0.72).bone('low1' + side(s), 'leg1' + side(s), s * 0.31, 0.44, -0.72);
    o.on('body');
    o.blob(0, 0.98, 0.32, 0.36, F, 0.16, [0.88, 1, 1.15]); o.blob(0, 0.86, -0.3, 0.27, F, 0.2, [0.85, 0.9, 1.35]); o.blob(0, 0.82, -0.72, 0.26, F, 0.14, [0.92, 1, 1.05]);
    o.on('head'); o.limb([[0, 1.05, 0.55, 0.25], [0, 1.02, 0.86, 0.19]], F, 0.14);
    for (const s of [-1, 1]) {
      o.on('leg0' + side(s)); o.limb([[s * 0.27, 0.98, 0.42, 0.19], [s * 0.4, 0.62, 0.3, 0.12]], F, 0.08); o.on('low0' + side(s)); o.limb([[s * 0.4, 0.62, 0.3, 0.12], [s * 0.37, 0.34, 0.5, 0.085], [s * 0.37, 0.1, 0.6, 0.075]], F, 0.08); o.blob(s * 0.37, 0.07, 0.68, 0.11, D, 0.05, [1.05, 0.6, 1.25]);
      o.on('leg1' + side(s)); o.limb([[s * 0.2, 0.82, -0.72, 0.21], [s * 0.31, 0.52, -0.55, 0.13]], F, 0.08); o.on('low1' + side(s)); o.limb([[s * 0.31, 0.52, -0.55, 0.13], [s * 0.31, 0.36, -0.88, 0.07], [s * 0.31, 0.09, -0.8, 0.065]], F, 0.08); o.blob(s * 0.31, 0.06, -0.73, 0.095, D, 0.05, [1, 0.6, 1.3]);
    }
    o.on('tail'); o.limb([[0, 0.88, -0.95, 0.1], [0.05, 0.72, -1.35, 0.063]], F, 0.08); o.on('tail2'); o.limb([[0.05, 0.72, -1.35, 0.063], [0.14, 0.72, -1.65, 0.05], [0.2, 0.92, -1.88, 0.025]], F, 0.08);
    o.on('jaw'); o.limb([[0, 0.84, 0.94, 0.12], [0, 0.72, 1.2, 0.075], [0, 0.73, 1.38, 0.045]], D, 0.05);   // нижняя челюсть
    yield* o.skin(0.034, (p, n, c) => { c.lerp(C(0x6d4a63), sm(0.2, -0.6, n.y) * 0.45 * sm(0.5, 0.8, p.y)); return p.z < 0.1 && p.z > -1 && p.y > 0.75 ? c.lerp(C(0x8d3f4e), sm(0.55, 0.9, sin(p.z * 17 + 0.5)) * 0.7) : c; });
    yield* o.fur(1500, (p) => V(p.x * 0.8, -0.35, -1), (p, n) => p.y < 0.2 ? 0 : p.z > 0.9 ? 0.05 : p.y > 1.0 && p.z > 0.1 ? 0.26 : p.z < -1 ? 0.13 : p.z > 0.1 && p.y > 0.75 ? 0.17 : 0.085, (p, c) => c.lerp(C(0x8a6d8f), 0.16), 0.2);
    // маска-череп: отдельное тело, чтобы край кости был чётким
    const m = new Body(5);
    m.cur = o.id('head');
    m.blob(0, 1.12, 0.96, 0.215, B, 0.05, [1.0, 0.86, 1.05]); m.limb([[0, 1.06, 1.12, 0.14], [0, 0.94, 1.36, 0.092], [0, 0.88, 1.56, 0.062]], B, 0.09);
    for (const s of [-1, 1]) { m.limb([[s * 0.17, 1.02, 1.02, 0.062], [s * 0.13, 0.93, 1.24, 0.05], [s * 0.05, 0.88, 1.5, 0.045]], B, 0.05); m.limb([[s * 0.05, 1.25, 1.1, 0.045], [s * 0.18, 1.19, 1.08, 0.04]], B, 0.05); }
    yield* m.skin(0.026, (p, n, c) => { c.lerp(C(S), sm(0.1, -0.7, n.y) * 0.75); for (const s of [-1, 1]) c.lerp(C(0x1a1016), sm(1.25, 0.85, Math.hypot((p.x - s * 0.13) / 0.075, (p.y - 1.1) / 0.062, (p.z - 1.15) / 0.12)) + sm(1.2, 0.8, Math.hypot((p.x - s * 0.04) / 0.022, (p.y - 0.94) / 0.05, (p.z - 1.5) / 0.07))); c.lerp(C(0x1a1016), sm(1.2, 0.85, Math.hypot(p.x / 0.05, (p.y - 1.235) / 0.05, (p.z - 1.13) / 0.1))); return c.lerp(C(0x6d5a4c), sm(0.93, 0.99, sin(p.z * 50 + p.x * 30 + sin(p.y * 40))) * 0.35); }, 0.25);
    const base = o.P.length / 3;
    for (const k of ['P', 'N', 'K', 'M', 'B']) o[k] = o[k].concat(m[k]);
    o.I = o.I.concat(m.I.map((i) => i + base));
    const e = { glow: 1 };
    for (const s of [-1, 1]) {
      o.on('head'); o.ball(s * 0.152, 1.1, 1.13, 0.036, 0xffb52e, e);
      o.horn([[s * 0.15, 1.24, 0.92], [s * 0.36, 1.42, 0.8], [s * 0.46, 1.66, 0.92], [s * 0.36, 1.84, 1.1]], 0.07, 0x5f5146, { tip: 0xe9dcbd, ribs: 0.05, steps: 22, sides: 9 });
      o.horn([[s * 0.18, 1.08, 0.88], [s * 0.34, 1.05, 0.78], [s * 0.42, 1.14, 0.62]], 0.042, 0x5f5146, { tip: 0xe9dcbd });
      for (let i = 0; i < 5; i++) { const z = 1.2 + i * 0.08, x = 0.115 - i * 0.02, l = i === 3 ? 0.15 : 0.07; o.horn([[s * x, 0.9 - i * 0.008, z], [s * (x + 0.012), 0.9 - i * 0.008 - l * 0.6, z + 0.01], [s * x, 0.9 - i * 0.008 - l, z]], i === 3 ? 0.024 : 0.017, 0xf6edd6, { steps: 4, sides: 5 }); }
      for (let i = 0; i < 4; i++) o.on('jaw').horn([[s * (0.07 - i * 0.01), 0.76, 1.15 + i * 0.075], [s * (0.078 - i * 0.01), 0.81, 1.155 + i * 0.075], [s * (0.07 - i * 0.01), 0.84, 1.15 + i * 0.075]], 0.014, 0xf6edd6, { steps: 4, sides: 5 });
      for (const k of [-1, 0, 1]) { o.on('low0' + side(s)); o.horn([[s * 0.37 + k * 0.065, 0.08, 0.77], [s * 0.37 + k * 0.075, 0.1, 0.87], [s * 0.37 + k * 0.08, 0.01, 0.95]], 0.026, 0xcdbd98, { tip: 0x5f5146 }); o.on('low1' + side(s)); o.horn([[s * 0.31 + k * 0.055, 0.06, -0.63], [s * 0.31 + k * 0.06, 0.07, -0.56], [s * 0.31 + k * 0.06, 0.01, -0.5]], 0.02, 0xcdbd98, { tip: 0x5f5146 }); }
    }
    o.on('head').ball(0, 1.235, 1.155, 0.026, 0xffb52e, e);
    o.on('body');
    for (let i = 0; i < 7; i++) { const z = 0.42 - i * 0.2, y = 1.3 - i * 0.052 - (i > 4 ? 0.05 : 0), l = 0.3 - i * 0.03; o.horn([[0, y - 0.07, z], [0, y + l * 0.55, z - 0.05], [0, y + l, z - 0.17]], 0.045 - i * 0.003, 0x8b7a68, { tip: 0xf6edd6 }); }
    return o;
  },
};

export const MAX_BONES = 16;
const beastMaterial = () => mat({
  uniforms: { uHit: { value: 0 }, uK: { value: 1 }, uQ: { value: Array.from({ length: MAX_BONES }, () => new THREE.Vector4(0, 0, 0, 1)) }, uT: { value: Array.from({ length: MAX_BONES }, () => V(0, 0, 0)) } },
  side: THREE.DoubleSide,
  vertexShader: /* glsl */ `
    uniform vec4 uQ[${MAX_BONES}]; uniform vec3 uT[${MAX_BONES}];
    attribute vec3 aK, aB; attribute vec2 aM; varying vec3 vW, vN, vK, vL; varying vec2 vM;
    vec3 turn(vec4 q, vec3 v){ return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
    void main(){
      vK = aK; vM = aM; vL = position;
      int a = int(aB.x + 0.5), b = int(aB.y + 0.5);
      vec3 p = mix(turn(uQ[a], position) + uT[a], turn(uQ[b], position) + uT[b], aB.z), n = mix(turn(uQ[a], normal), turn(uQ[b], normal), aB.z);
      vec4 w = modelMatrix * vec4(p, 1.0); vW = w.xyz; vN = mat3(modelMatrix) * n; gl_Position = projectionMatrix * (viewMatrix * w);
    }`,
  fragmentShader: /* glsl */ `
    uniform float uHit, uK; varying vec3 vW, vN, vK, vL; varying vec2 vM;
    void main(){
      float cd = distance(vW, cameraPosition), dth = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
      if (dth > uK || (cd < 1.0 && dth > smoothstep(0.3, 1.0, cd))) discard;
      vec3 n = normalize(vN), v = normalize(cameraPosition - vW);
      float f = pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 3.0);
      vec3 alb = vK * (0.9 + 0.2 * vnoise(vL.xz * 14.0 + vL.y * 11.0));
      float ao = mix(0.62, 1.0, smoothstep(-0.9, 0.35, n.y));   // низ тела темнее: туда падает меньше света
      vec3 c = shade(alb, n, 0.9) * ao + alb * uAmbHi * f * 0.7;
      c += uSunCol * vM.x * pow(max(dot(n, normalize(v + uSun)), 0.0), 38.0) * 0.45;
      c = mix(c, vK * 1.15, vM.y);
      c = applyFog(c, vW); c = mix(c, vK, vM.y * exp(-cd * 0.02) * 0.8);
      gl_FragColor = vec4(mix(c, vec3(1.0, 0.95, 0.9), uHit * 0.6), 1.0);
    }`,
});

// ---------- готовые фигуры ----------
const shapes = {}, making = {};
function finish(kind, o) { shapes[kind] = { geo: o.geo(), bones: o.bones }; delete making[kind]; }
// лепить зверя не дольше ms миллисекунд; true — фигура готова
export function sculpt(kind, ms = 3) {
  if (shapes[kind]) return true;
  const g = making[kind] ||= KINDS[kind](), end = performance.now() + ms;
  do { const r = g.next(); if (r.done) { finish(kind, r.value); return true; } } while (performance.now() < end);
  return false;
}
export const SHAPES = Object.keys(KINDS);
export function shapeOf(kind) { sculpt(kind, Infinity); return shapes[kind]; }

// Один зверь на экране. turn(сустав, x, y, z) — повороты, shift — сдвиг всего тела; apply() отправляет позу в шейдер
const _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = V(0, 0, 0);
export class Puppet {
  constructor(kind) {
    const { geo, bones } = shapeOf(kind);
    this.bones = bones; this.mesh = new THREE.Mesh(geo, beastMaterial()); this.u = this.mesh.material.uniforms;
    this.rot = bones.map(() => [0, 0, 0]); this.shift = V(0, 0, 0); this.byName = Object.fromEntries(bones.map((b, i) => [b.name, i]));
    this.Q = bones.map(() => new THREE.Quaternion()); this.At = bones.map(() => V(0, 0, 0));
  }
  reset() { for (const r of this.rot) r[0] = r[1] = r[2] = 0; this.shift.set(0, 0, 0); }
  turn(name, x, y = 0, z = 0) { const r = this.rot[this.byName[name]]; r[0] += x; r[1] += y; r[2] += z; }
  apply() {
    this.bones.forEach((b, i) => {
      _q.setFromEuler(_e.set(...this.rot[i]));
      if (b.up < 0) { this.Q[i].copy(_q); this.At[i].copy(b.at).add(this.shift); } else {
        this.Q[i].copy(this.Q[b.up]).multiply(_q);
        this.At[i].copy(b.at).sub(this.bones[b.up].at).applyQuaternion(this.Q[b.up]).add(this.At[b.up]);
      }
      const q = this.Q[i]; this.u.uQ.value[i].set(q.x, q.y, q.z, q.w);
      this.u.uT.value[i].copy(this.At[i]).sub(_p.copy(b.at).applyQuaternion(q));
    });
  }
}
