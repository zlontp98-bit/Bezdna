// МАКЕТ (08.12): главная локация под пещерами. Не код игры — только картинка для обсуждения с Андрюхой.
// Координаты макета: центр локации (0, 0), y = 0 — нижний уровень луга у луча (в мире ≈ −560 м),
// свод ≈ 200 м выше (в мире ≈ −360 м). Вход — из завала в конце нижнего хода пещеры (−353 м),
// он выходит на балкон высоко на стене с северной стороны (z < 0).
// Варианты: A «Зеркало луга» (круглая, кольца-террасы как наверху, 3 горные зоны у стен),
//           B «Разлом» (вытянутая долина, озеро с островом под лучом, два горных хребта вдоль стен).
import * as THREE from '../../vendor/three.min.js';
import { rng, n3, fbm } from '../minegen/fused.js';

const TAU = Math.PI * 2;
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const angD = (a, b) => { let d = (a - b) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
const ridged = (x, z, s) => { let v = 0, a = 0.55, f = 1; for (let i = 0; i < 4; i++) { v += a * (1 - Math.abs(n3(x * f, 0.37 * i, z * f, s + i) * 2 - 1)); a *= 0.5; f *= 2.1; } return v; };

// ---------- план каждого варианта ----------
export const PLANS = {
  A: {
    name: 'A «Зеркало луга»',
    R: 470, ceil: 205,
    beam: [0, 0],
    // вход: балкон на стене, отсюда карниз-спуск по стене вниз (как карниз по стене шахты наверху)
    entry: { th: -Math.PI / 2 + 0.15, y: 178 },
    mtn: [{ th: 0.35, w: 0.75, h: 150, peaks: [[0, 400, 165, 80], [-0.3, 330, 95, 55], [0.35, 360, 120, 60], [0.15, 290, 55, 40]] },
          { th: 2.45, w: 0.7, h: 135, peaks: [[0.1, 400, 150, 75], [-0.3, 340, 85, 50], [0.32, 320, 70, 45]] },
          { th: 4.25, w: 0.55, h: 120, peaks: [[0, 395, 135, 65], [0.25, 330, 75, 45]] }],
    exits: [],
  },
  B: {
    name: 'B «Разлом»',
    LX: 640, LZ: 300, ceil: 205,
    beam: [0, 0],
    entry: { x: -560, y: 178 },
    exits: [],
  },
};

// ---------- рельеф ----------
export const wallR = (P, th) => P.R - 40 * fbm(Math.cos(th) * 3, 0, Math.sin(th) * 3, 9) - 10 * fbm(Math.cos(th) * 14, 1, Math.sin(th) * 14, 13) - 7 * Math.abs(Math.sin(th * 38 + 3 * fbm(Math.cos(th) * 6, 2, Math.sin(th) * 6, 5)));
function floorA(P, x, z) {
  const r = Math.hypot(x, z), th = Math.atan2(z, x);
  // холмистый луг
  let h = 5 * fbm(x * 0.012, 0, z * 0.012, 3) + 2.5 * fbm(x * 0.04, 1, z * 0.04, 5);
  // в центре под лучом — пологий холм с руинами
  h += 9 * (1 - sm(0, 70, r));
  // кольца-террасы, как на лугу наверху: уступы по 11 м на 150…330 м, три спиральных пандуса
  const rr = r + 14 * (fbm(Math.cos(th) * 1.7, 0, Math.sin(th) * 1.7, 41) - 0.5) * 2;
  const t = (rr - 150) / 45, k = Math.floor(t), f = t - k;
  let ring = 0;
  if (t > 0) ring = 11 * Math.min(4, k + sm(0.78, 0.98, f));
  const arm = Math.min(...[0.9, 3.0, 5.1].map((a) => Math.abs(angD(th - (r - 150) * 0.004, a))));
  const ramp = 11 * Math.min(4, Math.max(0, t));
  ring = ring + (ramp - ring) * (1 - sm(0.06, 0.13, arm));
  h += ring * (1 - sm(330, 360, r)) + 44 * sm(330, 360, r);
  // горные зоны у стен: хребты из гребневого шума, растут к стене
  let m = 0;
  for (const M of P.mtn) {
    const d = Math.abs(angD(th, M.th)) / M.w, mask = (1 - sm(0.6, 1.05, d)) * sm(250, 400, r);
    m = Math.max(m, mask * M.h * 0.45 * (0.35 + 0.65 * ridged(x * 0.0075, z * 0.0075, 11)));
    // массивы-вершины: несколько больших гор в зоне, к стене выше
    for (const [da, rr2, hh, w] of M.peaks) {
      const px = Math.cos(M.th + da) * rr2, pz = Math.sin(M.th + da) * rr2, q = Math.hypot(x - px, z - pz) / w;
      m = Math.max(m, hh * 1.12 * Math.exp(-q * q * 1.3) * (0.8 + 0.35 * ridged(x * 0.02, z * 0.02, 17)));
    }
  }
  h = Math.max(h, h * 0.4 + m);
  // стена: от края пол уходит вверх к своду
  const Rw = wallR(P, th);
  h += (P.ceil - 10 - h) * sm(Rw - 30, Rw + 6, r);
  return h;
}
function ceilA(P, x, z) {
  const r = Math.hypot(x, z);
  let c = P.ceil + 30 * (1 - (r / P.R) ** 2) + 10 * fbm(x * 0.01, 3, z * 0.01, 21) - 6;
  // воронка над лучом: из неё бьёт свет
  c += 70 * (1 - sm(14, 70, r));
  return c;
}

function floorB(P, x, z) {
  const ex = Math.abs(x) / P.LX, ez = Math.abs(z) / P.LZ, e = Math.hypot(ex, ez * 0.98);
  let h = 4 * fbm(x * 0.012, 0, z * 0.012, 3) + 2.5 * fbm(x * 0.04, 1, z * 0.04, 5);
  // озеро вокруг острова под лучом
  const r = Math.hypot(x, z);
  h -= 9 * (1 - sm(60, 130, r)); h += 18 * (1 - sm(18, 46, r));
  // долина поднимается к торцам ступенями
  const t = Math.max(0, (Math.abs(x) - 260) / 60), k = Math.floor(t);
  h += 12 * Math.min(4, k + sm(0.75, 0.97, t - k));
  // два хребта вдоль длинных стен, с перевалами
  const side = sm(0.38, 0.85, ez), pass = 1 - 0.75 * (1 - sm(0.05, 0.12, Math.abs(Math.sin(x * 0.009 + (z > 0 ? 1.3 : 0)))));
  const m = side * 145 * (0.3 + 0.7 * ridged(x * 0.0075, z * 0.0075, 11)) * pass * (1 - sm(0.75, 0.95, ex));
  h = Math.max(h, h * 0.4 + m);
  h += (P.ceil - 10 - h) * sm(0.93, 1.02, e + 0.03 * fbm(x * 0.02, 0, z * 0.02, 9));
  return h;
}
function ceilB(P, x, z) {
  const ex = x / P.LX, ez = z / P.LZ, r = Math.hypot(x, z);
  return P.ceil + 30 * (1 - ex * ex - ez * ez) + 10 * fbm(x * 0.01, 3, z * 0.01, 21) - 6 + 70 * (1 - sm(14, 70, r));
}

export function makeTerrain(v) {
  const P = PLANS[v];
  const F = v === 'A' ? (x, z) => floorA(P, x, z) : (x, z) => floorB(P, x, z);
  const C = v === 'A' ? (x, z) => ceilA(P, x, z) : (x, z) => ceilB(P, x, z);
  const H = (x, z) => Math.min(F(x, z), C(x, z) - 1);
  return { P, F, C, H, ext: v === 'A' ? P.R + 30 : P.LX + 30, extZ: v === 'A' ? P.R + 30 : P.LZ + 30 };
}

// ---------- сетка ----------
function grid(T, fn, cell, down) {
  const nx = Math.ceil(T.ext * 2 / cell) + 1, nz = Math.ceil(T.extZ * 2 / cell) + 1;
  const pos = new Float32Array(nx * nz * 3);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const x = -T.ext + i * cell, z = -T.extZ + j * cell, k = (j * nx + i) * 3;
    pos[k] = x; pos[k + 1] = fn(x, z); pos[k + 2] = z;
  }
  const idx = [];
  for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
    if (down) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

// цвет по наклону/высоте: трава на пологом, камень на крутом, мох на верхах скал
function paint(g, T, kind) {
  const p = g.attributes.position, n = g.attributes.normal, col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), ny = Math.abs(n.getY(i));
    const r = Math.hypot(x, z), v = fbm(x * 0.03, y * 0.03, z * 0.03, 4);
    let c;
    if (kind === 'ceil') { const k = 0.1 + 0.05 * v; c = [k, k * 0.98, k * 1.08]; }
    else {
      const grass = [0.2 + 0.08 * v, 0.33 + 0.1 * v, 0.11], dry = [0.42, 0.38, 0.22], rock = [0.2 + 0.06 * v, 0.19 + 0.05 * v, 0.2 + 0.05 * v];
      const g = sm(0.72, 0.86, ny) * (1 - sm(110, 150, y));
      const base = [0, 1, 2].map((k) => grass[k] * (1 - 0.35 * sm(0.4, 0.8, v)) + dry[k] * 0.35 * sm(0.4, 0.8, v));
      c = [0, 1, 2].map((k) => rock[k] + (base[k] - rock[k]) * g);
      // мох/светлая шапка на верхах скал в горах
      const cap = sm(0.8, 0.9, ny) * sm(60, 90, y);
      c = c.map((q, k) => q + ([0.36, 0.42, 0.3][k] - q) * cap * 0.6);
      // тёмнее у стен (свет луча туда хуже доходит)
      const dim = T.P.R ? 1 - 0.45 * sm(250, T.P.R, r) : 1 - 0.45 * sm(0.35, 1, Math.hypot(x / T.P.LX, z / T.P.LZ));
      c = c.map((q) => q * dim * (1 - 0.45 * sm(90, 190, y) * (1 - sm(0.75, 0.9, ny))));
    }
    col.set(c, i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
}

// трипланарная текстура поверх цвета вершин
function terrainMat(tex, side) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0, side });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { tG: { value: tex.grass }, tR: { value: tex.rock } });
    sh.vertexShader = 'varying vec3 vWP; varying vec3 vWN;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n vWP = (modelMatrix * vec4(transformed, 1.0)).xyz; vWN = normalize(mat3(modelMatrix) * objectNormal);');
    sh.fragmentShader = 'varying vec3 vWP; varying vec3 vWN; uniform sampler2D tG, tR;\n' + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      vec3 nw = normalize(vWN), w = pow(abs(nw), vec3(4.0)); w /= w.x + w.y + w.z;
      vec3 rk = texture2D(tR, vWP.zy / 14.0).rgb * w.x + texture2D(tR, vWP.xz / 14.0).rgb * w.y + texture2D(tR, vWP.xy / 14.0).rgb * w.z;
      vec3 gr = texture2D(tG, vWP.xz / 6.0).rgb;
      float up = smoothstep(0.72, 0.88, abs(nw.y));
      float lr = dot(rk, vec3(0.33)) / 0.45, lg = dot(gr, vec3(0.33)) / 0.35;
      diffuseColor.rgb *= mix(lr * 0.85, lg, up) * 0.9 + 0.1;`);
  };
  return m;
}

// ---------- гигантские камни-холмы (15–40 м), гранёные, наполовину в земле ----------
function rockGeo(R, r) {
  const g = new THREE.IcosahedronGeometry(1, 1), p = g.attributes.position;
  const sx = 0.8 + R() * 0.6, sy = 0.45 + R() * 0.4, sz = 0.8 + R() * 0.6, cut = 0.25 + R() * 0.35;
  const seed = R() * 100;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = 0.82 + 0.3 * n3(x * 1.3 + seed, y * 1.3, z * 1.3, 2);
    x *= k * sx; y *= k * sy; z *= k * sz;
    if (y > cut * sy) y = cut * sy + (y - cut * sy) * 0.25;   // плоская верхушка, по ней ходят
    p.setXYZ(i, x * r, y * r, z * r);
  }
  const ng = g.toNonIndexed(); ng.computeVertexNormals();
  return ng;
}

function scatterRocks(T, R, list) {
  const P = T.P, geos = [];
  const add = (x, z, r, sink) => {
    const g = rockGeo(R, r), k = r * 0.7, y = Math.min(T.H(x, z), T.H(x + k, z), T.H(x - k, z), T.H(x, z + k), T.H(x, z - k)) - r * sink * 0.6;
    const e = new THREE.Euler((R() - 0.5) * 0.4, R() * TAU, (R() - 0.5) * 0.4);
    g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(e)); g.translate(x, y, z);
    geos.push(g); list.push({ x, y, z, r });
  };
  const inMtn = (x, z) => {
    if (P.R) { const r = Math.hypot(x, z), th = Math.atan2(z, x); return P.mtn.some((M) => Math.abs(angD(th, M.th)) < M.w * 0.85) && r > 260 && r < P.R - 30; }
    const ez = Math.abs(z) / P.LZ, ex = Math.abs(x) / P.LX; return ez > 0.4 && ez < 0.85 && ex < 0.8;
  };
  // горы: степень (мало огромных, больше средних)
  let tries = 0;
  for (let n = 0; n < 700 && tries < 20000; tries++) {
    const x = (R() * 2 - 1) * T.ext, z = (R() * 2 - 1) * T.extZ;
    if (!inMtn(x, z)) continue;
    const u = R(), r = u < 0.15 ? 26 + R() * 18 : u < 0.5 ? 15 + R() * 10 : 6 + R() * 7;
    add(x, z, r, 0.3 + R() * 0.25); n++;
  }
  // равнина: редкие валуны-ориентиры
  for (let n = 0; n < 70; tries++) {
    const x = (R() * 2 - 1) * T.ext, z = (R() * 2 - 1) * T.extZ;
    if (inMtn(x, z) || T.H(x, z) > 60 || Math.hypot(x, z) < 60) continue;
    add(x, z, 4 + R() * 9, 0.35); n++;
  }
  const merged = mergeGeos(geos);
  const col = new Float32Array(merged.attributes.position.count * 3), nn = merged.attributes.normal, pp = merged.attributes.position;
  for (let i = 0; i < col.length / 3; i++) {
    const up = sm(0.75, 0.9, nn.getY(i)), v = 0.85 + 0.3 * n3(pp.getX(i) * 0.05, pp.getY(i) * 0.05, pp.getZ(i) * 0.05, 7);
    const dim = P.R ? 1 - 0.4 * sm(250, P.R, Math.hypot(pp.getX(i), pp.getZ(i))) : 1 - 0.4 * sm(0.35, 1, Math.hypot(pp.getX(i) / P.LX, pp.getZ(i) / P.LZ));
    const c = [0.27 * v, 0.26 * v, 0.28 * v].map((q, k) => (q + ([0.42, 0.46, 0.33][k] - q) * up * 0.7) * dim);
    col.set(c, i * 3);
  }
  merged.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return merged;
}

function mergeGeos(gs) {
  let n = 0; for (const g of gs) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3); let o = 0;
  for (const g of gs) { pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3); o += g.attributes.position.count; }
  const m = new THREE.BufferGeometry();
  m.setAttribute('position', new THREE.BufferAttribute(pos, 3)); m.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  return m;
}

// ---------- деревья-великаны, руины, герой ----------
function trees(T, R) {
  const trunk = [], crown = [];
  for (let n = 0, t = 0; n < 160 && t < 9000; t++) {
    const x = (R() * 2 - 1) * T.ext, z = (R() * 2 - 1) * T.extZ, y = T.H(x, z);
    const e = 2, sl = Math.abs(T.H(x + e, z) - T.H(x - e, z)) + Math.abs(T.H(x, z + e) - T.H(x, z - e));
    if (sl > 1.6 || y > 70 || Math.hypot(x, z) < 40) continue;
    if (fbm(x * 0.008, 0, z * 0.008, 31) < 0.5) continue;   // рощами
    const big = R() < 0.25, h = big ? 34 + R() * 16 : 12 + R() * 8, w = big ? 1.6 : 0.6;
    const tg = new THREE.CylinderGeometry(w * 0.7, w, h, 6).toNonIndexed(); tg.translate(x, y + h / 2, z); tg.computeVertexNormals(); trunk.push(tg);
    for (let k = 0; k < (big ? 5 : 3); k++) {
      const cr = (big ? 9 : 4) * (0.7 + R() * 0.5), cg = new THREE.IcosahedronGeometry(cr, 0).toNonIndexed();
      cg.translate(x + (R() - 0.5) * cr * 1.4, y + h * (0.75 + R() * 0.3), z + (R() - 0.5) * cr * 1.4); cg.computeVertexNormals(); crown.push(cg);
    }
    n++;
  }
  const g = new THREE.Group();
  g.add(new THREE.Mesh(mergeGeos(trunk), new THREE.MeshStandardMaterial({ color: 0x4a3828, roughness: 1, flatShading: true })));
  g.add(new THREE.Mesh(mergeGeos(crown), new THREE.MeshStandardMaterial({ color: 0x3f6a2c, roughness: 1, flatShading: true })));
  return g;
}

function ruins(T, R, cx, cz) {
  const gs = [];
  const box = (x, z, w, h, d, ry) => { const g = new THREE.BoxGeometry(w, h, d).toNonIndexed(); g.rotateY(ry); g.translate(x, T.H(x, z) + h / 2 - 0.5, z); g.computeVertexNormals(); gs.push(g); };
  for (let k = 0; k < 14; k++) { const a = k / 14 * TAU, rr = 26; box(cx + Math.cos(a) * rr, cz + Math.sin(a) * rr, 2.4, 6 + R() * 12, 2.4, a); }
  box(cx + 10, cz - 6, 14, 3, 3, 0.4); box(cx - 8, cz + 9, 3, 2.5, 12, 0.2);
  return new THREE.Mesh(mergeGeos(gs), new THREE.MeshStandardMaterial({ color: 0x8a8070, roughness: 1, flatShading: true }));
}

export function hero(x, y, z, s = 1) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.32 * s, 1.0 * s, 4, 8), new THREE.MeshStandardMaterial({ color: 0xc0462e, roughness: 0.8 }));
  body.position.y = 0.85 * s; g.add(body);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.24 * s, 12, 10), new THREE.MeshStandardMaterial({ color: 0xe8c4a0 }));
  head.position.y = 1.65 * s; g.add(head);
  g.position.set(x, y, z); return g;
}

// ---------- луч ----------
function beam(T, scene) {
  const P = T.P, [bx, bz] = P.beam, top = T.C(bx, bz) + 5, bot = T.H(bx, bz) - 2, h = top - bot;
  const mk = (r0, r1, op, col) => {
    const g = new THREE.CylinderGeometry(r0, r1, h, 48, 1, true);
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { uC: { value: new THREE.Color(col) }, uO: { value: op } },
      vertexShader: 'varying vec2 vU; varying vec3 vN; varying vec3 vV; void main(){ vU = uv; vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position,1.0); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'uniform vec3 uC; uniform float uO; varying vec2 vU; varying vec3 vN; varying vec3 vV; void main(){ float f = pow(abs(dot(vN, vV)), 2.0); float y = 0.55 + 0.45 * vU.y; gl_FragColor = vec4(uC * f * uO * y, 1.0); }' });
    const me = new THREE.Mesh(g, m); me.position.set(bx, bot + h / 2, bz); me.renderOrder = 5; scene.add(me);
  };
  mk(16, 13, 1.2, 0xfff2d0); mk(34, 26, 0.35, 0xffe6b0); mk(70, 52, 0.12, 0xffdca0);
  // пятно света на земле
  const pool = new THREE.Mesh(new THREE.CircleGeometry(90, 48), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: 'varying vec2 vU; void main(){ float d = length(vU - 0.5) * 2.0; gl_FragColor = vec4(vec3(1.0, 0.92, 0.7) * pow(1.0 - d, 3.0) * 0.5, 1.0); }' }));
  pool.rotation.x = -Math.PI / 2; pool.position.set(bx, T.H(bx, bz) + 1.2, bz); scene.add(pool);
  // свет: как от солнца в центре — тёплый, сильный, далеко
  const L = new THREE.PointLight(0xfff0d8, 3.2, 0, 0); L.position.set(bx, top - 40, bz); scene.add(L);
  const L2 = new THREE.PointLight(0xfff0d8, 2.0, 0, 0); L2.position.set(bx, bot + 20, bz); scene.add(L2);
  return { bx, bz, top, bot };
}

// ---------- выходы наверх (тёмные дыры в стене/своде, по краю светится мох) ----------
function exitsAndEntry(T, scene) {
  const P = T.P, marks = [];
  const glow = new THREE.MeshBasicMaterial({ color: 0x7dffb0 });
  const hole = new THREE.MeshBasicMaterial({ color: 0x020203 });
  const put = (x, z, y, name, ny) => {
    const d = new THREE.Mesh(new THREE.CircleGeometry(9, 20), hole);
    const ring = new THREE.Mesh(new THREE.RingGeometry(9, 10.5, 24), glow);
    for (const m of [d, ring]) { m.position.set(x, y, z); m.lookAt(ny ? x : 0, ny ? y - 10 : y, ny ? z : 0); scene.add(m); }
    marks.push({ name, p: [x, y, z] });
  };
  if (P.R) {
    // подъёмы наверх: на вершине каждой горной зоны дыра в своде/стене
    for (const [i, M] of P.mtn.entries()) {
      const r = wallR(P, M.th) - 12, x = Math.cos(M.th) * r, z = Math.sin(M.th) * r;
      put(x, z, M.peaks[0][2] * 1.12 + 6, 'подъём наверх ' + (i + 1), false);
    }
    const th = P.entry.th, r = wallR(P, th) - 26, x = Math.cos(th) * r, z = Math.sin(th) * r;
    marks.push({ name: 'вход из пещеры (балкон)', p: [x, P.entry.y, z], entry: true });
  } else {
    for (const [x, z] of [[-300, 230], [160, 240], [320, -235], [-120, -240]]) put(x, z, Math.min(T.C(x, z) - 2, T.H(x, z) + 40), 'подъём наверх', false);
    marks.push({ name: 'вход из пещеры (балкон)', p: [-P.LX + 30, P.entry.y, 0], entry: true });
  }
  return marks;
}

// балкон у входа и карниз-спуск по стене (как карниз по стене шахты наверху)
function entryPath(T, scene, R) {
  const P = T.P, gs = [], pts = [];
  if (P.R) {
    let th = P.entry.th, y = P.entry.y;
    while (y > 45) {
      let r = wallR(P, th) + 6;
      while (r > 0 && T.H(Math.cos(th) * r, Math.sin(th) * r) > y - 1) r -= 1;
      r -= 2.5; const x = Math.cos(th) * r, z = Math.sin(th) * r;
      pts.push([x, y, z]); th += 0.012; y -= 0.95;
    }
  } else {
    let x = -P.LX + 30, y = P.entry.y, z = 0, a = 0;
    while (y > 50) { pts.push([x, y, z]); z = 40 * Math.sin(a); a += 0.04; x += 4; y -= 1.6; }
  }
  for (const [i, [x, y, z]] of pts.entries()) {
    const w = i < 4 ? 9 : 5;
    const g = new THREE.BoxGeometry(w, 2.5, w).toNonIndexed(); g.translate(x, y - 1.25, z); g.computeVertexNormals(); gs.push(g);
  }
  scene.add(new THREE.Mesh(mergeGeos(gs), new THREE.MeshStandardMaterial({ color: 0x5a5148, roughness: 1, flatShading: true })));
  return pts;
}

export function buildUnderworld(scene, v = 'A', tex) {
  const T = makeTerrain(v), R = rng(v === 'A' ? 7 : 9);
  const fl = grid(T, T.H, 3, false); paint(fl, T, 'floor');
  scene.add(new THREE.Mesh(fl, terrainMat(tex, THREE.DoubleSide)));
  const ce = grid(T, (x, z) => Math.max(T.C(x, z), T.F(x, z)), 4, true); paint(ce, T, 'ceil');
  const ceil = new THREE.Mesh(ce, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide }));
  ceil.name = 'ceil'; scene.add(ceil);
  const rocks = [];
  scene.add(new THREE.Mesh(scatterRocks(T, R, rocks), terrainMat(tex, THREE.FrontSide)));
  scene.add(trees(T, R));
  scene.add(ruins(T, R, T.P.beam[0], T.P.beam[1]));
  const B = beam(T, scene);
  if (!T.P.R) {   // озеро вокруг острова под лучом
    const w = new THREE.Mesh(new THREE.CircleGeometry(150, 64), new THREE.MeshStandardMaterial({ color: 0x2a4a58, roughness: 0.15, metalness: 0.3, transparent: true, opacity: 0.88 }));
    w.rotation.x = -Math.PI / 2; w.position.y = 1.2; scene.add(w);
  }
  const marks = exitsAndEntry(T, scene);
  const path = entryPath(T, scene, R);
  return { T, B, marks, rocks, path, ceil };
}
