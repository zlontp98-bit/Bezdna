import * as THREE from '../vendor/three.min.js';
import { mat } from './shaders.js';
import { mulberry32, SEED } from './noise.js';

// Вид кристального паука и паутины.
// Паук — одна сетка и один вызов отрисовки. Тело твёрдое, а каждая нога — два заострённых кристалла,
// которые вершинный шейдер ставит между бедром, коленом и ступнёй. Где стоят ступни, решает spiders.js.
const V = (x, y, z) => new THREE.Vector3(x, y, z);
export const LEGS = [];   // бедро в осях тела (z — вперёд) и где ступня стоит в покое
for (const side of [-1, 1]) for (const [hz, out, fz] of [[0.3, 0.95, 1.25], [0.16, 1.3, 0.5], [0.02, 1.3, -0.35], [-0.12, 1.05, -1.2]])
  LEGS.push({ hip: V(side * 0.22, 0.02, hz), foot: V(side * out, 0, fz) });
export const FEMUR = 0.86, TIBIA = 1.16;

const SHELL = 0, GEM = 1, EYE = 2, FANG = 3;

function spiderGeo() {
  const P = [], N = [], A = [], C = [];
  const a = V(), b = V(), c = V(), n = V();
  // a: x — часть (0 голова и грудь, 1 брюшко, 2 нога), y — номер ноги, z — бедро 0 или голень 1; c: вид поверхности и высота вдоль кристалла
  const tri = (p, q, r, part, kind, h) => {
    n.subVectors(b.copy(q), a.copy(p)).cross(c.subVectors(r, p)).normalize();
    [p, q, r].forEach((v, i) => { P.push(v.x, v.y, v.z); N.push(n.x, n.y, n.z); A.push(...part); C.push(kind, h[i]); });
  };
  const blob = (geo, m, part, kind) => {
    const g = geo.index ? geo.toNonIndexed() : geo, q = g.attributes.position, v = [V(), V(), V()];
    for (let i = 0; i < q.count; i += 3) {
      const h = v.map((w, k) => { w.fromBufferAttribute(q, i + k); const y = w.y * 0.5 + 0.5; w.applyMatrix4(m); return y; });
      tri(v[0], v[1], v[2], part, kind, h);
    }
  };
  const at = (x, y, z, sx, sy = sx, sz = sx, rx = 0) => new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, 0, 0)), V(sx, sy, sz));
  // гранёный кристалл: основание в точке o, вершина по направлению d
  const shard = (o, d, r, len, part, kind = GEM, sides = 6, neck = 0.72) => {
    const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.clone().normalize());
    const ring = (y, rr, turn) => Array.from({ length: sides }, (_, i) => { const t = (i + turn) / sides * Math.PI * 2; return V(Math.cos(t) * rr, y * len, Math.sin(t) * rr * 0.86).applyQuaternion(q).add(o); });
    const lo = ring(0, r * 0.75, 0), mid = ring(neck, r, 0), tip = V(r * 0.12, len, 0).applyQuaternion(q).add(o);
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides;
      tri(lo[i], mid[i], mid[j], part, kind, [0, neck, neck]); tri(lo[i], mid[j], lo[j], part, kind, [0, neck, 0]);
      tri(mid[i], tip, mid[j], part, kind, [neck, 1, neck]);
    }
  };
  const ico = (d) => new THREE.IcosahedronGeometry(1, d);
  const body = [0, 0, 0], back = [1, 0, 0];
  blob(ico(1), at(0, 0.02, 0.1, 0.27, 0.19, 0.36), body, SHELL);
  blob(ico(1), at(0, 0.05, 0.43, 0.19, 0.16, 0.18), body, SHELL);
  blob(ico(1), at(0, 0.17, -0.62, 0.42, 0.34, 0.52, -0.22), back, SHELL);
  // друза на спине: большой кристалл в середине, вокруг поменьше, веером назад
  const rnd = mulberry32(SEED ^ 0x591d);
  for (const [x, z, dx, dz, r, len] of [[0, -0.66, 0, -0.32, 0.17, 0.84], [-0.19, -0.5, -0.5, -0.1, 0.12, 0.56], [0.2, -0.54, 0.46, -0.2, 0.13, 0.62], [-0.17, -0.84, -0.42, -0.75, 0.11, 0.54], [0.16, -0.88, 0.36, -0.85, 0.1, 0.48],
    [0.02, -0.36, 0.06, 0.32, 0.1, 0.4], [0.33, -0.7, 1.1, -0.3, 0.085, 0.36], [-0.34, -0.68, -1.1, -0.35, 0.085, 0.38], [0, -1.02, 0, -1.7, 0.09, 0.42]])
    shard(V(x, 0.33 - 0.5 * (x * x) - 0.35 * (z + 0.62) ** 2, z), V(dx, 1, dz), r, len, back, GEM, 6, 0.66 + rnd() * 0.12);
  for (const [x, z, r, len] of [[0.1, 0.02, 0.055, 0.2], [-0.11, 0.08, 0.05, 0.17], [0, 0.2, 0.045, 0.14]]) shard(V(x, 0.16, z), V(x * 3, 1, -0.4), r, len, body, GEM, 5);
  // глаза и клыки
  for (const s of [-1, 1]) {
    blob(ico(1), at(s * 0.075, 0.13, 0.565, 0.05), body, EYE);
    blob(ico(0), at(s * 0.15, 0.12, 0.5, 0.032), body, EYE);
    blob(ico(0), at(s * 0.055, 0.2, 0.515, 0.026), body, EYE);
    shard(V(s * 0.08, 0, 0.55), V(s * 0.12, -1, 0.42), 0.045, 0.27, body, FANG, 5, 0.5);
  }
  // ноги: x, z — поперёк, y — вдоль звена от 0 до 1. Колено — остриё, торчит над суставом
  const SEG = [[[0, 0.05], [0.4, 0.07], [1, 0.045]], [[-0.14, 0], [0.03, 0.068], [0.3, 0.052], [1, 0.004]]];
  LEGS.forEach((_, leg) => SEG.forEach((prof, seg) => {
    for (let k = 0; k + 1 < prof.length; k++) for (let i = 0; i < 5; i++) {
      const p = (row, j) => { const t = j / 5 * Math.PI * 2; return V(Math.cos(t) * row[1], row[0], Math.sin(t) * row[1]); };
      const lo = prof[k], hi = prof[k + 1], h = (row) => seg ? Math.max(0, row[0]) : 0.15, part = [2, leg, seg], kind = seg ? GEM : SHELL;
      if (hi[1]) tri(p(lo, i), p(hi, i), p(hi, i + 1), part, kind, [h(lo), h(hi), h(hi)]);
      if (lo[1]) tri(p(lo, i), p(hi, i + 1), p(lo, i + 1), part, kind, [h(lo), h(hi), h(lo)]);
    }
  }));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('aS', new THREE.Float32BufferAttribute(A, 3));
  g.setAttribute('aC', new THREE.Float32BufferAttribute(C, 2));
  g.boundingSphere = new THREE.Sphere(V(0, 0, 0), 2.6);
  return g;
}

const spiderMaterial = () => mat({
  uniforms: {
    uHp: { value: LEGS.map(() => V(0, 0, 0)) }, uKn: { value: LEGS.map(() => V(0, 0, 0)) }, uFt: { value: LEGS.map(() => V(0, 0, 0)) },
    uUp: { value: V(0, 1, 0) }, uSize: { value: 1 }, uTint: { value: new THREE.Color() }, uHit: { value: 0 }, uK: { value: 1 }, uRage: { value: 0 }, uBack: { value: 0 },
  },
  vertexShader: /* glsl */ `
    uniform vec3 uHp[8], uKn[8], uFt[8], uUp; uniform float uSize, uBack;
    attribute vec3 aS; attribute vec2 aC;
    varying vec3 vW; varying vec3 vN; varying vec3 vL; varying vec2 vC;
    void main(){
      vC = aC; vL = position + aS;
      if (aS.x > 1.5) {
        int i = int(aS.y + 0.5);
        vec3 a = aS.z < 0.5 ? uHp[i] : uKn[i], b = aS.z < 0.5 ? uKn[i] : uFt[i];
        vec3 d = b - a; float l = length(d); d /= max(l, 1e-4);
        vec3 s = normalize(cross(d, uUp) + vec3(1e-4, 0.0, 0.0)), t = cross(s, d);
        vW = modelMatrix[3].xyz + a + d * position.y * l + (s * position.x + t * position.z) * uSize;
        vN = normalize(s * normal.x + t * normal.z + d * normal.y * 0.3);
      } else {
        vec3 p = position, n = normal;
        if (aS.x > 0.5) {   // брюшко качается относительно груди
          float cs = cos(uBack), sn = sin(uBack); vec3 q = p - vec3(0.0, 0.05, -0.2);
          p = vec3(q.x, q.y * cs - q.z * sn, q.y * sn + q.z * cs) + vec3(0.0, 0.05, -0.2);
          n = vec3(n.x, n.y * cs - n.z * sn, n.y * sn + n.z * cs);
        }
        vec4 wp = modelMatrix * vec4(p, 1.0); vW = wp.xyz; vN = normalize(mat3(modelMatrix) * n);
      }
      gl_Position = projectionMatrix * (viewMatrix * vec4(vW, 1.0));
    }`,
  fragmentShader: /* glsl */ `
    uniform vec3 uTint; uniform float uHit, uK, uRage;
    varying vec3 vW; varying vec3 vN; varying vec3 vL; varying vec2 vC;
    void main(){
      float cd = distance(vW, cameraPosition);
      float dth = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
      if (dth > uK || (cd < 1.0 && dth > smoothstep(0.3, 1.0, cd))) discard;
      vec3 n = normalize(vN), v = normalize(cameraPosition - vW);
      float fres = pow(1.0 - abs(dot(n, v)), 2.0), h = vC.y;
      vec3 alb, em;
      if (vC.x < 0.5) {          // панцирь: тёмный камень, по нему светящиеся трещинки
        float t = vnoise(vL.xz * 9.0 + vL.y * 5.0);
        alb = mix(vec3(0.085, 0.08, 0.14), uTint * 0.34, 0.25 + 0.25 * t);
        em = uTint * (smoothstep(0.045, 0.0, abs(vnoise(vL.zy * 7.0 + vL.x * 5.0) - 0.5)) * 0.4 + fres * 0.22);
      } else if (vC.x < 1.5) {   // кристалл: тёмное основание, светлая вершина
        float band = vnoise(vec2(h * 9.0, (vL.x + vL.z) * 6.0));
        alb = uTint * 0.3;
        em = uTint * (0.07 + 0.72 * h * h) * (0.7 + 0.5 * band) + mix(uTint, vec3(1.0), 0.35) * fres * 0.35;
        em *= 0.85 + 0.15 * sin(uTime * 1.6 + vW.x) + 0.25 * uRage;
      } else if (vC.x < 2.5) {   // глаза
        float gl = pow(max(dot(n, normalize(v + vec3(0.2, 0.9, 0.1))), 0.0), 18.0);   // стеклянные бусины с бликом
        alb = vec3(0.12, 0.01, 0.02); em = vec3(0.95, 0.13, 0.07) * (0.3 + 0.35 * uRage + 0.45 * fres + 0.25 * (1.0 - h)) + vec3(1.0, 0.85, 0.8) * gl;
      } else { alb = vec3(0.75, 0.78, 0.9) * (0.4 + 0.5 * h); em = uTint * 0.1; }
      vec3 c = applyFog(shade(alb, n, 0.7), vW) + em * exp(-cd * 0.02);
      c = mix(c, vec3(1.0, 0.95, 1.0), uHit * 0.65);
      float mx = max(max(c.r, c.g), c.b);
      if (mx > 0.95) c *= 0.95 / mx;
      gl_FragColor = vec4(c, 1.0);
    }`,
});

let shape;
const BLUE = new THREE.Color().setHSL(0.58, 0.85, 0.55), VIOLET = new THREE.Color().setHSL(0.755, 0.78, 0.6);
export function spiderMesh(violet) {
  const m = new THREE.Mesh(shape ||= spiderGeo(), spiderMaterial());
  m.material.uniforms.uTint.value.copy(violet ? VIOLET : BLUE);
  m.matrixAutoUpdate = false; m.layers.set(1);
  return m;
}

// ---------- паутина ----------
// Две нарисованные текстуры: клин ловчей сети (u — от нити к нити, v — от середины к краю) и войлок для комков и коконов
function drawn(w, h, draw) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const g = cv.getContext('2d'); g.strokeStyle = '#fff'; g.lineCap = 'round'; draw(g, mulberry32(SEED ^ 0x3eb));
  const t = new THREE.CanvasTexture(cv); t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 4;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
let _net, _felt;
const net = () => _net ||= drawn(128, 256, (g, rnd) => {
  g.lineWidth = 7; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, 256); g.moveTo(128, 0); g.lineTo(128, 256); g.stroke();
  for (let i = 0; i < 11; i++) {
    const v = 14 + i * 22 + rnd() * 6; g.lineWidth = 2.6 + rnd() * 1.6; g.globalAlpha = 0.6 + rnd() * 0.4;
    if (i > 2 && rnd() < 0.12) continue;
    g.beginPath(); g.moveTo(0, v); g.quadraticCurveTo(64, v - 15 - rnd() * 6, 128, v); g.stroke();
  }
});
const felt = () => _felt ||= drawn(256, 256, (g, rnd) => {
  g.fillStyle = 'rgba(255,255,255,.2)'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 230; i++) {
    const x = rnd() * 256, y = rnd() * 256, a = rnd() * 6.28, l = 50 + rnd() * 120, k = (rnd() - 0.5) * 60;
    g.lineWidth = 0.8 + rnd() * 1.9; g.globalAlpha = 0.25 + rnd() * 0.5;
    for (const ox of [-256, 0, 256]) for (const oy of [-256, 0, 256]) {
      g.beginPath(); g.moveTo(x + ox, y + oy);
      g.quadraticCurveTo(x + ox + Math.cos(a) * l / 2 - Math.sin(a) * k, y + oy + Math.sin(a) * l / 2 + Math.cos(a) * k, x + ox + Math.cos(a) * l, y + oy + Math.sin(a) * l); g.stroke();
    }
  }
});

// aW: x — сеть 0, войлок 1 или плотный войлок 2, y — плотность в этой вершине. uWrap — сколько кокона уже намотано (снизу вверх)
let _web;
const webShader = (extra = {}) => mat({
  uniforms: { tNet: { value: net() }, tFelt: { value: felt() }, uWrap: { value: 9 } },
  transparent: true, depthWrite: false, side: THREE.DoubleSide,
  vertexShader: /* glsl */ `
    attribute vec2 aW; varying vec2 vU; varying vec2 vA; varying vec3 vW; varying vec3 vN; varying float vY;
    void main(){
      mat4 mm = modelMatrix;
      #ifdef USE_INSTANCING
        mm = modelMatrix * instanceMatrix;
      #endif
      vU = uv; vA = aW; vY = position.y;
      vec4 wp = mm * vec4(position, 1.0);
      vW = wp.xyz; vN = normalize(mat3(mm) * normal);
      gl_Position = projectionMatrix * (viewMatrix * wp);
    }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tNet, tFelt; uniform float uWrap;
    varying vec2 vU; varying vec2 vA; varying vec3 vW; varying vec3 vN; varying float vY;
    void main(){
      if (vY > uWrap + 0.12 * sin(vU.x * 19.0)) discard;
      float cd = distance(vW, cameraPosition);
      float t = vA.x < 0.5 ? texture2D(tNet, vU).a : texture2D(tFelt, vU).a;
      float a = (vA.x < 0.5 ? t : vA.x < 1.5 ? smoothstep(0.12, 0.75, t) : 0.5 + 0.5 * smoothstep(0.2, 0.7, t)) * vA.y * (vA.x < 0.5 ? smoothstep(0.7, 3.0, cd) : smoothstep(0.35, 1.3, cd));
      if (a < 0.02) discard;
      vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n;
      vec3 c = shade(vec3(0.62, 0.68, 0.8) * (0.65 + 0.5 * t), n, 0.7) * 0.8 + vec3(0.02, 0.025, 0.045);
      gl_FragColor = vec4(applyFog(c, vW), a);
    }`,
  ...extra,
});
export const webMaterial = () => _web ||= webShader({ polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });

// Накопитель: вся неподвижная паутина одного места — одна сетка
export class WebBuf {
  constructor() { this.p = []; this.n = []; this.u = []; this.w = []; this.i = []; }
  v(p, n, u, v, kind, a) { this.p.push(p.x, p.y, p.z); this.n.push(n.x, n.y, n.z); this.u.push(u, v); this.w.push(kind, a); return this.p.length / 3 - 1; }
  // ловчая сеть: из середины c нити к опорам на камне, между ними провисающие кольца
  sheet(c, ends, n) {
    const R = 4, S = V(0, 0, 0);
    for (let k = 0; k < ends.length; k++) {
      const a = ends[k], b = ends[(k + 1) % ends.length], rows = [];
      if (a.clone().sub(c).cross(S.subVectors(b, c)).dot(n) <= 0) continue;   // разрыв: соседней опоры нет
      for (let r = 0; r <= R; r++) {
        const t = r / R, row = [];
        for (let s = 0; s <= 2; s++) {
          const e = a.clone().lerp(b, s / 2); if (s === 1) e.lerp(c, 0.24);   // край между опорами вогнут
          const p = c.clone().lerp(e, 0.03 + 0.97 * t);
          row.push(this.v(p, n, s / 2, t * 0.98, 0, 0.92));
        }
        rows.push(row);
      }
      for (let r = 0; r < R; r++) for (let s = 0; s < 2; s++) this.i.push(rows[r][s], rows[r + 1][s], rows[r + 1][s + 1], rows[r][s], rows[r + 1][s + 1], rows[r][s + 1]);
    }
  }
  // нить: две узкие скрещённые полосы
  strand(a, b, w = 0.02) {
    const d = b.clone().sub(a).normalize(), s = V(d.z, 0, -d.x); if (s.lengthSq() < 0.01) s.set(1, 0, 0); s.normalize();
    for (const q of [s, d.clone().cross(s)]) {
      const o = q.clone().multiplyScalar(w), n = d.clone().cross(q), k = [a.clone().sub(o), a.clone().add(o), b.clone().sub(o), b.clone().add(o)].map((p) => this.v(p, n, 0, 0.5, 0, 0.8));
      this.i.push(k[0], k[2], k[1], k[1], k[2], k[3]);
    }
  }
  // войлок по камню; hug(p) сажает точку на поверхность и возвращает нормаль
  patch(c, n, r, hug, rnd) {
    const x = Math.abs(n.y) < 0.9 ? V(0, 1, 0).cross(n).normalize() : V(1, 0, 0).cross(n).normalize(), z = n.clone().cross(x), ring = [], K = 11, u0 = rnd();
    for (let q = 0; q <= 3; q++) {
      const row = [];
      for (let k = 0; k <= K; k++) {
        const a = (k % K) / K * Math.PI * 2, rr = r * q / 3 * (1 + 0.25 * Math.sin(a * 3 + u0 * 9)), p = c.clone().addScaledVector(x, Math.cos(a) * rr).addScaledVector(z, Math.sin(a) * rr);
        const m = hug(p); p.addScaledVector(m, 0.09);
        row.push(this.v(p, m, u0 + Math.cos(a) * rr * 0.3, u0 + Math.sin(a) * rr * 0.3, 1, [0.95, 0.85, 0.5, 0][q]));
      }
      ring.push(row);
    }
    for (let q = 0; q < 3; q++) for (let k = 0; k < K; k++) this.i.push(ring[q][k], ring[q + 1][k + 1], ring[q + 1][k], ring[q][k], ring[q][k + 1], ring[q + 1][k + 1]);
  }
  add(geo, m) {
    const o = this.p.length / 3, g = geo.attributes, p = V(0, 0, 0), n = V(0, 0, 0);
    for (let k = 0; k < g.position.count; k++) { p.fromBufferAttribute(g.position, k).applyMatrix4(m); n.fromBufferAttribute(g.normal, k).transformDirection(m); this.v(p, n, g.uv.getX(k), g.uv.getY(k), g.aW.getX(k), g.aW.getY(k)); }
    for (const q of geo.index.array) this.i.push(o + q);
  }
  geo() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2)); g.setAttribute('aW', new THREE.Float32BufferAttribute(this.w, 2)); g.setIndex(this.i);
    return g;
  }
}

// тело вращения с войлоком: prof — [высота, радиус, плотность]
function lathe(prof, K, wob, uv) {
  const B = new WebBuf(), rows = prof.map(([y, r, a], q) => Array.from({ length: K + 1 }, (_, k) => {
    const t = (k % K) / K * Math.PI * 2, rr = r * (1 + wob * Math.sin(t * 3 + q * 1.7) + wob * 0.6 * Math.sin(t * 5 - q));
    return B.v(V(Math.cos(t) * rr, y, Math.sin(t) * rr), V(Math.cos(t), 0.4, Math.sin(t)).normalize(), k / K * uv, y * uv * 0.45, 2, a);
  }));
  for (let q = 0; q + 1 < rows.length; q++) for (let k = 0; k < K; k++) B.i.push(rows[q][k], rows[q + 1][k], rows[q + 1][k + 1], rows[q][k], rows[q + 1][k + 1], rows[q][k + 1]);
  return B;
}
let _cocoon;
export const cocoonGeo = () => _cocoon ||= lathe([[-0.1, 0.05, 1], [0, 0.24, 1], [0.3, 0.42, 1], [0.7, 0.52, 1], [1.15, 0.5, 1], [1.5, 0.36, 1], [1.72, 0.12, 1], [1.8, 0.03, 1]], 12, 0.05, 2).geo();
export const cocoonMaterial = () => webShader();
// комок паутины, который собирают: мягкий холмик и несколько нитей от него
export function clumpGeo() {
  const B = lathe([[-0.05, 0.62, 0], [0.04, 0.5, 0.75], [0.17, 0.4, 1], [0.3, 0.25, 1], [0.37, 0.1, 1], [0.39, 0, 1]], 10, 0.13, 1.6), rnd = mulberry32(SEED ^ 0x77);
  for (let k = 0; k < 6; k++) { const a = (k + rnd() * 0.6) / 6 * Math.PI * 2; B.strand(V(Math.cos(a) * 0.18, 0.31, Math.sin(a) * 0.18), V(Math.cos(a) * (0.75 + rnd() * 0.3), 0.02, Math.sin(a) * (0.75 + rnd() * 0.3)), 0.011); }
  return B.geo();
}
// нить от паука к герою: единичный отрезок вниз, растягивается матрицей
export function threadMesh() {
  const B = new WebBuf(); B.strand(V(0, 0, 0), V(0, -1, 0), 1);
  const m = new THREE.Mesh(B.geo(), webMaterial());
  m.frustumCulled = false; m.matrixAutoUpdate = false; m.visible = false; m.layers.set(1);
  return m;
}
