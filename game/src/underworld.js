// ГЛАВНАЯ ЛОКАЦИЯ ПОД ПЕЩЕРАМИ (08.12, макет v3 «Зеркало луга», Андрюха: «займись локацией после шахт»).
// Огромная круглая пещера ~940 м, высота ~200 м (пол ≈ −526 м, свод ≈ −327 м). В центре — луч света из воронки
// в своде, он освещает всё как днём; под лучом холм с руинами. Вокруг луг с рощами и кольца-террасы с тремя
// пандусами (как первая локация наверху, только вместо дыры в центре — луч). У стен три горы как в PEAK:
// груды огромных скруглённых плит 20–90 м с плоскими верхами в мху; на вершине каждой — подъём (ход в стене,
// пока кончается завалом — дальше будут локации выше). Озера нет.
// Вход: нижний ход пещеры (cave2.js, −353 м) больше не кончается завалом — он выходит щелью в западную стену
// на балкон высоко над лугом. С балкона вниз по стене идёт карниз.
//
// Устройство: пол и стены — одна карта высот (сетка 3 м), свод — вторая. Плиты гор — отдельные сетки; их верх
// «впечатан» в карту столкновений (сетка 1 м), так что по ним ходят и лезут по бокам как по стенам шахт
// (terrainAt → uwSpace; лазание — solids.js mineRockIn). Свет свой: тёплый от луча, бирюзовый туман.
import { RIDGES, ridgePoint } from './valley-plan.js';
import * as THREE from '../vendor/three.min.js';
import { fbm as fbm2 } from './noise.js';
import { rng, n3 } from './minegen/fused.js';
import { mat, U, LITE } from './shaders.js';

const TAU = Math.PI * 2;
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const angD = (a, b) => { let d = (a - b) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
const f2 = (x, z, o = 3) => fbm2(x, z, o) * 0.5 + 0.5;   // 0..1

// ---- план ----
// Стык с пещерой: конец нижнего хода у x = JX (cave2.js), пол там −353 м. Щель в стене идёт от центра на запад.
export const JX = -64, J_FLOOR = -353;
const R = 470, CEIL = 205, EXT = R + 58;
export const UW = { R, Y0: -526, CX: 0, CZ: -205, ready: false };
export const VALLEY_LAYER = 5;
UW.CX = JX + R + 46;                                   // щель кончается на 46 м за краем — там стык с ходом пещеры
const ENTRY_TH = Math.PI, BAL_Y = 178, SLOT_HW = 6.5, SLOT_H = 9;
const MTN = [
  { th: 0.0, w: 0.62, peaks: [[0, 395, 178, 82], [-0.3, 330, 100, 55], [0.32, 345, 125, 60], [0.12, 285, 60, 42]] },
  { th: 2.05, w: 0.55, peaks: [[0.08, 395, 160, 76], [-0.25, 340, 90, 50], [0.28, 320, 72, 45]] },
  { th: -1.8, w: 0.55, peaks: [[0, 392, 150, 70], [0.25, 330, 80, 46], [-0.22, 320, 64, 42]] },
];
const BEAM = { x: 0, z: 0, r: 15 };

// ---- форма (локальные координаты: центр (0,0), y = 0 — уровень луга у луча) ----
const wallR = (th) => R - 40 * f2(Math.cos(th) * 3 + 5, Math.sin(th) * 3) - 10 * f2(Math.cos(th) * 14, Math.sin(th) * 14 + 3)
  - 6 * Math.abs(Math.sin(th * 38 + 3 * f2(Math.cos(th) * 6, Math.sin(th) * 6 + 9)));
const ridged = (x, z) => { let v = 0, a = 0.55, f = 1; for (let i = 0; i < 3; i++) { v += a * (1 - Math.abs(fbm2(x * f + i * 7.1, z * f, 1))); a *= 0.5; f *= 2.1; } return v; };
// карниз: от балкона вниз по стене против часовой (угол растёт), до верхнего кольца террас
const CORN = { th0: ENTRY_TH + 0.035, th1: ENTRY_TH + 0.75, y0: BAL_Y, y1: 46, w: 10 };
const cornY = (th) => { const t = (angD(th, CORN.th0) + 0) / (CORN.th1 - CORN.th0); return t < 0 || t > 1 ? null : CORN.y0 + (CORN.y1 - CORN.y0) * t; };
// подъёмы наверх (щели в стене у вершин гор) — высоту ставим после гор
const EXITS = MTN.map((M) => ({ th: M.th + M.peaks[0][0], y: null }));

function ceilL(x, z) {
  const r = Math.hypot(x, z);
  return CEIL + 30 * (1 - (r / R) ** 2) + 10 * f2(x * 0.01, z * 0.01 + 4) - 6 + 70 * (1 - sm(14, 70, r));
}
// низ щели (вход и подъёмы): [пол, свод] или null
function slotAt(x, z) {
  const r = Math.hypot(x, z), th = Math.atan2(z, x);
  // вход: вдоль оси на запад, от балкона до стыка с пещерой
  if (x < 0) {
    const u = -x, v = z, rw = wallR(ENTRY_TH);
    if (u > rw - 46 && Math.abs(v) < SLOT_HW + 7) {
      const t = sm(rw - 10, R + 46, u), fl = BAL_Y + (J_FLOOR - UW.Y0 - BAL_Y) * t;
      const side = Math.abs(v) - SLOT_HW + 1.2 * (f2(u * 0.2, v * 0.2 + 1) - 0.5);
      if (u > rw - 30) return [fl + Math.max(0, side) * 3.0, fl + SLOT_H + 1.5 * f2(u * 0.15, 7)];
    }
    // балкон: выступ из стены 16 м и полка, вырубленная в стене к югу — с неё начинается карниз
    if (u > rw - 46 && u < rw + 2 && v > -24 - 3 * f2(u * 0.1, 5) && v < 11 + 3 * f2(u * 0.1, 3)) return [BAL_Y, 1e9];
  }
  for (const E of EXITS) {
    if (E.y === null) continue;
    const d = angD(th, E.th), rw = wallR(E.th), v = d * r;
    if (Math.abs(v) < 12 && r > rw - 12 && r < rw + 30) {
      const fl = E.y + 0.06 * (r - rw), side = Math.abs(v) - 5 + (f2(r * 0.2, v * 0.2) - 0.5);
      const end = sm(rw + 20, rw + 28, r) * 20;   // в конце — завал
      return [fl + Math.max(0, side) * 3 + end, fl + 8];
    }
  }
  return null;
}
function floorL(x, z, raw = false) {
  const r = Math.hypot(x, z), th = Math.atan2(z, x);
  let h = 5 * f2(x * 0.012, z * 0.012) + 2.5 * f2(x * 0.04 + 3, z * 0.04);
  h += 9 * (1 - sm(0, 70, r));                                     // холм под лучом
  // кольца-террасы по 11 м, три спиральных пандуса
  const rr = r + 14 * (f2(Math.cos(th) * 1.7, Math.sin(th) * 1.7 + 2) - 0.5) * 2;
  const t = (rr - 150) / 45, k = Math.floor(t), f = t - k;
  let ring = t > 0 ? 11 * Math.min(4, k + sm(0.78, 0.98, f)) : 0;
  const arm = Math.min(...[0.9, 3.0, 5.1].map((a) => Math.abs(angD(th - (r - 150) * 0.004, a))));
  ring += (11 * Math.min(4, Math.max(0, t)) - ring) * (1 - sm(0.06, 0.13, arm));
  h += ring * (1 - sm(330, 360, r)) + 44 * sm(330, 360, r);
  let m = 0;
  for (const M of MTN) { const d = Math.abs(angD(th, M.th)) / M.w; m = Math.max(m, (1 - sm(0.6, 1.05, d)) * sm(250, 400, r) * 18 * (0.35 + 0.65 * ridged(x * 0.0075, z * 0.0075))); }
  h = Math.max(h, h * 0.4 + m);
  const rw = wallR(th);
  h += (CEIL - 10 - h) * sm(rw - 30, rw + 6, r);
  // карниз: полоса у стены на своей высоте
  const cy = raw ? null : cornY(th);
  if (cy !== null) { const rc = cornR(th, cy); if (r > rc - CORN.w && r < rc + 2) h = Math.max(h, cy); }
  return 12 + (h-12)*sm(27,39,r);
}
// где стена поднимается до высоты y (для карниза) — по таблице углов
const CR = new Map();
function cornR(th, y) {
  const key = Math.round(th * 400);
  if (CR.has(key)) return CR.get(key);
  let r = wallR(th) + 6;
  while (r > 300 && floorL(Math.cos(th) * r, Math.sin(th) * r, true) > y - 1) r -= 0.5;
  CR.set(key, r); return r;
}
function surfL(x, z) {
  const s = slotAt(x, z), c = ceilL(x, z);
  if (s) return [s[0], Math.min(c, s[1])];
  return [Math.min(floorL(x, z), c - 1), c];
}

// ---- сетки пола и свода (3 м) ----
const GC = 3, GN = Math.ceil(EXT * 2 / GC) + 1;
let FL = null, CE = null;     // высоты пола / свода в узлах
function buildGrids(x0 = 0, z0 = 0, radius = EXT) {
  const lo = p => Math.max(0, Math.floor((p - radius + EXT) / GC));
  const hi = p => Math.min(GN - 1, Math.ceil((p + radius + EXT) / GC));
  const imax = hi(x0), jmax = hi(z0), imin = lo(x0);
  for (let j = lo(z0); j <= jmax; j++) for (let i = imin; i <= imax; i++) {
    const x = -EXT + i * GC, z = -EXT + j * GC, [f, c] = surfL(x, z);
    FL[j * GN + i] = f; CE[j * GN + i] = Math.max(c, f);
  }
}
// высота пола карты (как у треугольников сетки: диагональ a→d)
function gridH(A, x, z) {
  const gx = (x + EXT) / GC, gz = (z + EXT) / GC, i = Math.floor(gx), j = Math.floor(gz);
  if (i < 0 || j < 0 || i >= GN - 1 || j >= GN - 1) return null;
  const fx = gx - i, fz = gz - j, a = A[j * GN + i], b = A[j * GN + i + 1], c = A[(j + 1) * GN + i], d = A[(j + 1) * GN + i + 1];
  return fx > fz ? a + (b - a) * fx + (d - b) * fz : a + (c - a) * fz + (d - c) * fx;
}

// ---- горы как в PEAK: плиты кидаются в груду ----
function slabGeo(Rn, ex, ey, ez, det, ledge = false) {
  const g = new THREE.IcosahedronGeometry(1, det), p = g.attributes.position, n = 3.2 + Rn() * 1.6, sd = Rn() * 100;
  const tx = (Rn() - 0.5) * (ledge ? .034 : .25), tz = (Rn() - 0.5) * (ledge ? .034 : .25);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = Math.pow(Math.abs(x) ** n + Math.abs(y) ** n + Math.abs(z) ** n, -1 / n);
    let X = x * k * ex, Y = y * k * ey, Z = z * k * ez;
    if (Y > 0.6 * ey) Y = 0.6 * ey + (Y - 0.6 * ey) * (ledge ? .045 : .3);     // плоский верх с кромкой
    const w = 1 + 0.07 * (n3(x * 1.6 + sd, y * 1.6, z * 1.6, 3) - 0.5) * 2;
    X *= w; Z *= w; Y = Y * (Y > 0 ? 1 : w) + (Y > 0 ? X * tx + Z * tz : 0);
    p.setXYZ(i, X, Y, Z);
  }
  return g;
}
function smoothNormals(g) {
  const p = g.attributes.position, n = p.count, acc = new Map(), key = (i) => Math.round(p.getX(i) * 50) + ',' + Math.round(p.getY(i) * 50) + ',' + Math.round(p.getZ(i) * 50);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), nor = new Float32Array(n * 3);
  for (let i = 0; i < n; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2);
    const f = b.clone().sub(a).cross(c.clone().sub(a));
    for (let k = 0; k < 3; k++) { const kk = key(i + k), v = acc.get(kk) || [0, 0, 0]; v[0] += f.x; v[1] += f.y; v[2] += f.z; acc.set(kk, v); }
  }
  for (let i = 0; i < n; i++) { const v = acc.get(key(i)), L = Math.hypot(...v) || 1; nor[i * 3] = v[0] / L; nor[i * 3 + 1] = v[1] / L; nor[i * 3 + 2] = v[2] / L; }
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
}
// карта верха камней (1 м): камни — сплошные «столбы» от верха вниз (под навесы не пролезть, как у PEAK)
const RC = 1, RN = Math.ceil(EXT * 2 / RC);
let RT = null;
function stampTris(pos) {
  for (let t = 0; t < pos.length; t += 9) {
    const ax = pos[t], ay = pos[t + 1], az = pos[t + 2], bx = pos[t + 3], by = pos[t + 4], bz = pos[t + 5], cx = pos[t + 6], cy = pos[t + 7], cz = pos[t + 8];
    const x0 = Math.floor((Math.min(ax, bx, cx) + EXT) / RC), x1 = Math.ceil((Math.max(ax, bx, cx) + EXT) / RC);
    const z0 = Math.floor((Math.min(az, bz, cz) + EXT) / RC), z1 = Math.ceil((Math.max(az, bz, cz) + EXT) / RC);
    const den = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
    if (Math.abs(den) < 1e-6) { const i = Math.round((ax + EXT) / RC), j = Math.round((az + EXT) / RC); if (i >= 0 && j >= 0 && i < RN && j < RN) RT[j * RN + i] = Math.max(RT[j * RN + i], ay, by, cy); continue; }
    for (let j = Math.max(0, z0); j <= Math.min(RN - 1, z1); j++) for (let i = Math.max(0, x0); i <= Math.min(RN - 1, x1); i++) {
      const px = -EXT + (i + 0.5) * RC, pz = -EXT + (j + 0.5) * RC;
      const l1 = ((bz - cz) * (px - cx) + (cx - bx) * (pz - cz)) / den, l2 = ((cz - az) * (px - cx) + (ax - cx) * (pz - cz)) / den, l3 = 1 - l1 - l2;
      if (l1 < -0.02 || l2 < -0.02 || l3 < -0.02) continue;
      const y = l1 * ay + l2 * by + l3 * cy, k = j * RN + i;
      if (y > RT[k]) RT[k] = y;
    }
  }
}
// верх камня: по центрам ячеек плавно (иначе ступеньки по 10 см между ячейками останавливают героя)
function rockTop(x, z) {
  const gx = (x + EXT) / RC - 0.5, gz = (z + EXT) / RC - 0.5, i = Math.floor(gx), j = Math.floor(gz);
  if (i < 0 || j < 0 || i >= RN - 1 || j >= RN - 1) return -1e9;
  const a = RT[j * RN + i], b = RT[j * RN + i + 1], c = RT[(j + 1) * RN + i], d = RT[(j + 1) * RN + i + 1];
  const fx = gx - i, fz = gz - j;
  // пустые ячейки — «глубоко внизу» (−200): у края камня спад крутой, но непрерывный, max с полом без ступенек
  return (a * (1 - fx) + b * fx) * (1 - fz) + (c * (1 - fx) + d * fx) * fz;
}

function pileMountains(Rn, det) {
  const C = 4, N = Math.ceil(EXT * 2 / C), hp = new Float32Array(N * N).fill(-1e9), geos = [], rocks = [];
  const gi = (x, z) => { const i = Math.floor((x + EXT) / C), j = Math.floor((z + EXT) / C); return i < 0 || j < 0 || i >= N || j >= N ? -1 : j * N + i; };
  const top = (x, z) => { const i = gi(x, z), g = gridH(FL, x, z) ?? 0; return Math.max(g, i < 0 ? -1e9 : hp[i]); };
  const place = (x, z, ex, ey, ez, y, tilt, { bearing, spire, scatter } = {}) => {
    // Проходимые рёбра сохраняют один профиль на телефоне и на компьютере.
    const g = slabGeo(Rn, ex, ey, ez, bearing == null ? det : 3, bearing != null);
    const ry = bearing ?? Rn() * TAU;
    if (spire) {
      // Скальный зуб между двумя путями. Разломы наклонены в разные стороны.
      const v = g.attributes.position;
      for (let i=0; i<v.count; i++) {
        const h = Math.max(0, v.getY(i) / ey);
        const u = v.getX(i) / ex;
        v.setXYZ(i, v.getX(i)*(1-h*.47), v.getY(i)+spire*u*h*13, v.getZ(i)*(1-h*.62)+spire*h*5);
      }
    }
    g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler((Rn() - 0.5) * tilt, ry, (Rn() - 0.5) * tilt)));
    // Подошва скал уходит в склон. Не оставляем зазоров под висящими осыпями.
    if (scatter) {
      const v = g.attributes.position;
      for (let i = 0; i < v.count; i++) {
        const f = sm(0.06, 0.68, -v.getY(i) / ey);
        if (!f) continue;
        const foot = gridH(FL, x + v.getX(i), z + v.getZ(i)) - y - 3;
        v.setY(i, v.getY(i) + Math.min(0, foot - v.getY(i)) * f);
      }
    }
    smoothNormals(g);
    g.translate(x, y, z); geos.push(g); rocks.push({ x, y, z, ex, ey, ez });
    const c = Math.cos(ry), s = Math.sin(ry);
    for (let dz = -ex; dz <= ex; dz += C) for (let dx = -ex; dx <= ex; dx += C) {
      const lx = dx * c - dz * s, lz = dx * s + dz * c;
      if (Math.abs(lx / ex) ** 4 + Math.abs(lz / ez) ** 4 > 0.85) continue;
      const i = gi(x + dx, z + dz); if (i >= 0) hp[i] = Math.max(hp[i], y + ey * 0.92);
    }
  };
  for (const [index,M] of MTN.entries()) {
    // Несущие рёбра задают силуэт до расстановки осыпей. Камень уходит
    // в склон до основания. Верхние полки плоские, бока остаются крутыми.
    const axis=RIDGES[index];
    const scale=[1,.9,.82][index], flip=index===1?-1:1;
    const rib=(r,d,length,width,h,turn=0,spire=0)=>{
      const [x,z]=ridgePoint(index,r,d*flip);
      const summit=27+(h-27)*scale;
      const halfHeight=Math.max(9,(summit-gridH(FL,x,z)+12)/1.52);
      place(x,z,length,halfHeight,width,summit-.618*halfHeight,0,{bearing:-axis+turn*flip,spire});
    };
    rib(250,0,19,21,32);
    rib(274,1,18,26,43,-.22);
    rib(310,1,21,11,[101,88,117][index],.05,[1,-1.2,.72][index]);
    for(const side of [-1,1]){
      const hard=side===1;
      rib(296,side*24,16,hard?10:15,hard?62:55,-side*.27);
      rib(318,side*26,16,hard?9:14,hard?77:68,side*.18);
      rib(340,side*17,15,14,83,side*.44);
    }
    rib(362,0,17,26,98,.12);
    rib(381,0,14,17,113,-.24);
    rib(398,0,14,21,127);
    rib(414,0,12,16,139);
    const target = (x, z) => { let t = 0; for (const [da, rr, hh, w] of M.peaks) { const px = Math.cos(M.th + da) * rr, pz = Math.sin(M.th + da) * rr, q = Math.hypot(x - px, z - pz) / (w * 1.25); t = Math.max(t, hh * 1.1 * Math.exp(-q * q)); } return t; };
    let placed = 0;
    for (let tries = 0; tries < 60000 && placed < 165; tries++) {
      const a = M.th + (Rn() * 2 - 1) * M.w * 0.9, r = 250 + Rn() * (R - 250), x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (r > wallR(a) - 8) continue;
      const tg = target(x, z), cur = top(x, z);
      if (tg < 12 || cur > tg - 6 || Rn() > Math.pow((tg - cur) / tg, 0.5)) continue;
      const u = Rn(), L = u < 0.2 ? 70 + Rn() * 20 : u < 0.65 ? 38 + Rn() * 22 : 20 + Rn() * 14;
      const ex = L * (0.42 + Rn() * 0.16), ez = L * (0.32 + Rn() * 0.16), ey = Math.max(8, Math.min(tg - cur + 10, L * (0.3 + Rn() * 0.25)));
      // Случайные массы не заслоняют обе стороны прохода.
      if (Math.abs(Math.sin(a-axis)*r)<46+Math.max(ex,ez)*1.21) continue;
      let base = 1e9; for (const [ox, oz] of [[0, 0], [0.6, 0], [-0.6, 0], [0, 0.6], [0, -0.6]]) base = Math.min(base, top(x + ox * ex, z + oz * ez));
      place(x, z, ex, ey, ez, Math.max(base, cur - ey * 0.4) + ey * (0.15 + Rn() * 0.3), 0.45, { scatter: true });
      placed++;
    }
  }
  // разобранный завал у входа (прикрывает стык с ходом пещеры) и валуны-ориентиры на лугу
  const rwE = wallR(ENTRY_TH);
  for (const [u, v, s] of [[R + 40, -10, 2.6], [R + 40, 10, 2.8], [R + 30, -10, 2.4], [R + 30, 10.5, 2.6], [rwE - 20, -9, 2.6], [rwE - 18, 9, 2.2]]) {
    const x = -u, z = v, y = gridH(FL, x, z) ?? BAL_Y; place(x, z, s * 1.2, s, s, y - s * 0.3, 0.6);
  }
  for (let n = 0, t = 0; n < 60 && t < 4000; t++) {
    const x = (Rn() * 2 - 1) * R, z = (Rn() * 2 - 1) * R, r = Math.hypot(x, z), th = Math.atan2(z, x);
    if (r < 158 || r > 330 || MTN.some((M) => Math.abs(angD(th, M.th)) < M.w)) continue;
    const s = 3 + Rn() * 7, y = Math.min(gridH(FL, x, z), gridH(FL, x + s, z), gridH(FL, x - s, z), gridH(FL, x, z + s), gridH(FL, x, z - s));
    place(x, z, s * 1.3, s * 0.7, s, y - s * 0.25, 0.4); n++;
  }
  return { geos, rocks, top };
}

// ---- материал: свет от луча, бирюзовая тень, мох на верхах (aK.x = 1 — камень гор, 0 — пол/стены) ----
const UWU = { uBeamP: { value: new THREE.Vector4(0, 0, 0, 0) } };
function uwMaterial(kind) {
  return mat({
    side: kind === 'leaf' ? THREE.DoubleSide : THREE.FrontSide,
    uniforms: UWU,
    vertexShader: /* glsl */ `
      attribute vec3 color; varying vec3 vC; varying vec3 vW; varying vec3 vN;
      void main(){ vC = color; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `
      uniform vec4 uBeamP; uniform sampler2D uRockMtn, uGrass;
      varying vec3 vC; varying vec3 vW; varying vec3 vN;
      void main(){
        vec3 n = normalize(vN), alb = vC;
        ${kind === 'leaf' ? 'n = vec3(0.0, 1.0, 0.0);' : `
        vec3 w3 = pow(abs(n), vec3(4.0)); w3 /= w3.x + w3.y + w3.z;
        float rk = dot(texture2D(uRockMtn, vW.zy / 14.0).rgb * w3.x + texture2D(uRockMtn, vW.xz / 14.0).rgb * w3.y + texture2D(uRockMtn, vW.xy / 14.0).rgb * w3.z, vec3(0.33)) / 0.5;
        float gr = dot(texture2D(uGrass, vW.xz / 6.0).rgb, vec3(0.33)) / 0.38;
        float up = smoothstep(0.62, 0.8, n.y);
        alb *= mix(mix(1.0, rk, ${kind === 'rock' ? '0.25' : '0.45'}), gr, up * ${kind === 'rock' ? '0.5' : '0.8'}) * 0.9 + 0.1;`}
        // свет луча: ближайшая точка на столбе луча
        vec3 bp = vec3(uBeamP.x, clamp(vW.y, uBeamP.y, uBeamP.y + 300.0), uBeamP.z);
        vec3 L = bp - vW; float dl = length(L); L /= max(.01,dl);
        float nd = smoothstep(-0.15, 0.6, dot(n, L));
        float fall = 1.0 / (1.0 + dl * dl / (380.0 * 380.0));
        vec3 amb = mix(vec3(.21,.22,.35),vec3(.62,.67,.79),n.y*.5+.5);
        float sun=max(0.,dot(n,normalize(vec3(.54,.77,-.34))));
        amb+=vec3(.75,.51,.26)*sun*(.68+.32*sin(vW.x*.084+vW.z*.067));
        // Боковой свет показывает кромки, на которых можно восстановить силы.
        vec3 col = alb * (amb + vec3(1.0, 0.78, 0.52) * nd * fall * .85);
        ${kind === 'rock' ? `
        float band = vnoise(vW.xz*.033 + vW.y*.13);
        float strata = fract(vW.y*.11+vW.x*.016+vW.z*.009+.28*band);
        float seam = smoothstep(.62,.95,strata)*(1.-smoothstep(.95,1.,strata));
        float ledge = smoothstep(.5,.83,n.y);
        vec3 side = vec3(.90,.77,.71) * (.78+band*.58);
        side += vec3(.98,.64,.28)*max(0.,dot(n,normalize(vec3(-.72,.43,.65))));
        col += alb * mix(side, vec3(.71,.64,.31),ledge)*.59;
        col *= mix(.78,1.24,rk) * (1.-.2*seam*(1.-ledge));
        col *= mix(vec3(.77,.85,.98),vec3(1.,.94,.76),band);
        ` : ''}
        gl_FragColor = vec4(applyFog(col, vW), 1.0);
      }`,
  });
}

// ---- растения: кусты из выгнутых листьев ----
function fern(Rn, x, y, z, s, out) {
  const n = 7 + Math.floor(Rn() * 6);
  for (let k = 0; k < n; k++) {
    const a = k / n * TAU + Rn() * 0.5, L = s * (0.7 + Rn() * 0.6), W = L * 0.13, lift = 0.6 + Rn() * 0.7, dx = Math.cos(a), dz = Math.sin(a), px = -dz, pz = dx;
    let prev = null;
    for (let j = 0; j <= 4; j++) {
      const t = j / 4, w = W * Math.sin(Math.PI * Math.min(1, t * 1.15 + 0.05)) * (1 - 0.6 * t);
      const cx = x + dx * L * t, cz = z + dz * L * t, cy = y + L * lift * (t * 0.9 - t * t * 0.85);
      const l = [cx + px * w, cy, cz + pz * w], r = [cx - px * w, cy, cz - pz * w];
      if (prev) out.push(...prev[0], ...prev[1], ...l, ...prev[1], ...r, ...l);
      prev = [l, r];
    }
  }
}

// ---- сборка ----
let group = null, beamGroup = null;
function toWorld(g) { g.translate(UW.CX, UW.Y0, UW.CZ); return g; }
function gridGeo(A, down, trim) {
  const pos = new Float32Array(GN * GN * 3), col = new Float32Array(GN * GN * 3), idx = [];
  for (let j = 0; j < GN; j++) for (let i = 0; i < GN; i++) { const k = j * GN + i; pos[k * 3] = -EXT + i * GC; pos[k * 3 + 1] = A[k]; pos[k * 3 + 2] = -EXT + j * GC; }
  for (let j = 0; j < GN - 1; j++) for (let i = 0; i < GN - 1; i++) {
    const a = j * GN + i, b = a + 1, c = a + GN, d = c + 1;
    // за стыком с пещерой (западнее JX) не рисуем: там уже ход пещеры
    if (-EXT + (i + 0.5) * GC + UW.CX < JX - 3) continue;
    // пол там, где он слился со сводом (внутри скалы), — тоже
    if (trim && A[a] >= CE[a] - 1.2 && A[b] >= CE[b] - 1.2 && A[c] >= CE[c] - 1.2 && A[d] >= CE[d] - 1.2) continue;
    if (down) idx.push(a, b, d, a, d, c); else idx.push(a, d, b, a, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  const n = g.attributes.normal;
  for (let k = 0; k < GN * GN; k++) {
    const x = pos[k * 3], y = pos[k * 3 + 1], z = pos[k * 3 + 2], ny = Math.abs(n.getY(k)), v = f2(x * 0.03, z * 0.03 + y * 0.03);
    let c;
    if (down) { const q = 0.07 + 0.04 * v; c = [q * 0.8, q * 1.1, q * 1.15]; }
    else {
      const grass = [0.17 + 0.12 * v, 0.35 + 0.18 * v, 0.12 + .04*v], rock = [0.11 + 0.04 * v, 0.15 + 0.04 * v, 0.16 + 0.04 * v];
      const gk = sm(0.72, 0.86, ny) * (1 - sm(110, 150, y));
      c = rock.map((q, i) => q + (grass[i] - q) * gk);
      const cap = sm(0.8, 0.9, ny) * sm(60, 90, y);
      c = c.map((q, i) => q + ([0.17, 0.4, 0.14][i] - q) * cap * 0.8);
      const r = Math.hypot(x, z);
      c = c.map((q) => q * (1 - 0.35 * sm(250, R, r)) * (1 - 0.4 * sm(90, 190, y) * (1 - sm(0.75, 0.9, ny))));
    }
    col.set(c, k * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return toWorld(g);
}

export function generateUnderworld() {
  const t0 = performance.now(), Rn = rng(808);
  FL = new Float32Array(GN * GN); CE = new Float32Array(GN * GN);
  buildGrids();
  // подъёмы: высота — верх груды у стены (ставим после гор, но гора не зависит от щели)
  const det = LITE ? 2 : 3;
  RT = new Float32Array(RN * RN).fill(-200);
  const P = pileMountains(Rn, det);
  for (const E of EXITS) { const rw = wallR(E.th), x = Math.cos(E.th) * (rw - 16), z = Math.sin(E.th) * (rw - 16); E.y = Math.min(ceilL(x, z) - 14, Math.max(60, P.top(x, z))); }
  // Только окрестности трёх щелей изменились (30 м по радиусу и 12 м поперёк).
  for (const e of EXITS) {
    const r = wallR(e.th);
    buildGrids(r * Math.cos(e.th), r * Math.sin(e.th), 36);
  }
  const parts = [];
  function pack(kind, g) {
    g.computeBoundingSphere();
    const sphere = g.boundingSphere;
    const attrs = Object.fromEntries(Object.entries(g.attributes).map(([k,a]) => [k,a.array]));
    parts.push({ kind, attrs, index: g.index?.array, center: sphere.center.toArray(), radius: sphere.radius });
  }
  // Пол и свод раньше рисовались целиком даже с видом прямо в землю.
  // Считаем нормали один раз до разрезания, чтобы стыки не были видны.
  function packGrid(grid) {
    const cells = Math.ceil((GN-1)/4);
    const tiles = Array.from({length:16},()=>[]);
    const ix=grid.index.array;
    for (let i=0;i<ix.length;i+=6) {
      const a=ix[i], x=a%GN, z=Math.floor(a/GN);
      const list=tiles[Math.floor(z/cells)*4+Math.floor(x/cells)];
      const offset=Math.floor(z/cells)*cells*GN+Math.floor(x/cells)*cells;
      const stride=Math.min(cells+1, GN-(offset%GN));
      for (let j=i;j<i+6;j++) {
        const k=ix[j]-offset;
        list.push(Math.floor(k/GN)*stride+k%GN);
      }
    }
    tiles.forEach((list,k)=>{
      if(!list.length) return;
      const tile=new THREE.BufferGeometry();
      const x=(k%4)*cells, z=Math.floor(k/4)*cells;
      const width=Math.min(cells+1,GN-x)*3, height=Math.min(cells+1,GN-z);
      for(const [name,attr] of Object.entries(grid.attributes)) {
        const data=new Float32Array(width*height);
        for(let row=0;row<height;row++) {
          const a=((z+row)*GN+x)*3;
          data.set(attr.array.subarray(a,a+width),row*width);
        }
        tile.setAttribute(name,new THREE.BufferAttribute(data,3));
      }
      tile.setIndex(list);
      pack('floor',tile);
    });
  }
  packGrid(gridGeo(FL, false, true));
  packGrid(gridGeo(CE, true, false));
  // плиты гор: одна сетка (в мир), их верх — в карту столкновений
  let n = 0; for (const g of P.geos) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3); let o = 0;
  for (const g of P.geos) { pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3); o += g.attributes.position.count; }
  stampTris(pos);
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2], ny = nor[i * 3 + 1], mn = n3(x * 0.08, y * 0.08, z * 0.08, 9);
    const up = sm(0.5 + 0.2 * mn, 0.6 + 0.2 * mn, ny), v = 0.9 + 0.2 * n3(x * 0.03, y * 0.03, z * 0.03, 5), under = 0.55 + 0.45 * sm(-0.6, 0.1, ny);
    const dim = 1 - 0.3 * sm(250, R, Math.hypot(x, z));
    const side = [0.24 * v * under, 0.21 * v * under, 0.255 * v * under], cap = [0.17 * v, 0.42 * v, 0.14 * v];
    col.set(side.map((q, k) => (q + (cap[k] - q) * up) * dim), i * 3);
  }
  const rg = new THREE.BufferGeometry();
  rg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); rg.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); rg.setAttribute('color', new THREE.BufferAttribute(col, 3));
  pack('rock', toWorld(rg));
  // листья на макушках камней и кусты по лугу
  const lv = [];
  for (let i = 0; i < n; i += 3) {
    if (nor[i * 3 + 1] < 0.75 || Rn() > (LITE ? 0.006 : 0.014)) continue;
    const c = 2 + Math.floor(Rn() * 5);
    for (let k = 0; k < c; k++) fern(Rn, pos[i * 3] + (Rn() - 0.5) * 7, pos[i * 3 + 1] - 0.3, pos[i * 3 + 2] + (Rn() - 0.5) * 7, 1.6 + Rn() * 3, lv);
  }
  for (let k = 0; k < (LITE ? 700 : 1500); k++) {
    const x = (Rn() * 2 - 1) * R, z = (Rn() * 2 - 1) * R, y = gridH(FL, x, z);
    if (Math.hypot(x,z)<29 || y === null || y > 60 || Math.hypot(x, z) > R - 40 || fbm2(x * 0.01, z * 0.01 + 33, 2) < 0.05) continue;
    fern(Rn, x, y - 0.1, z, 1 + Rn() * 1.6, lv);
  }
  { const g = new THREE.BufferGeometry(), lp = new Float32Array(lv), nn = new Float32Array(lv.length), lc = new Float32Array(lv.length);
    for (let i = 1; i < nn.length; i += 3) nn[i] = 1;
    for (let i = 0; i < lv.length / 3; i++) { const t = (i % 15) / 15, v = 0.8 + 0.4 * (((i / 30 | 0) * 2654435761 >>> 0) % 997) / 997; lc.set([(0.09 + 0.08 * t) * v, (0.27 + 0.14 * t) * v, (0.07 + 0.04 * t) * v], i * 3); }
    g.setAttribute('position', new THREE.BufferAttribute(lp, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nn, 3)); g.setAttribute('color', new THREE.BufferAttribute(lc, 3));
    pack('leaf', toWorld(g)); }
  // подъёмы: светящийся мох по краю щели (подсказка, как в пещере)
  { const gs = [];
    for (const E of EXITS) {
      const rw = wallR(E.th), r0 = rw - 13, x = Math.cos(E.th) * r0, z = Math.sin(E.th) * r0;
      const g = new THREE.TorusGeometry(7.5, 0.7, 6, 24, Math.PI); g.rotateY(-E.th + Math.PI / 2); g.translate(x, E.y, z); gs.push(g.toNonIndexed());
    }
    let m = 0; for (const g of gs) m += g.attributes.position.count;
    const p3 = new Float32Array(m * 3); o = 0; for (const g of gs) { p3.set(g.attributes.position.array, o * 3); o += g.attributes.position.count; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p3, 3));
    pack('moss', toWorld(g)); }
  UW.stats = { ms: Math.round(performance.now() - t0), rocks: P.rocks.length, tris: Math.round(n / 3), leaves: Math.round(lv.length / 9) };
  return { parts, FL, CE, RT, exits: EXITS.map(e => e.y), stats: UW.stats };
}

// В основном потоке подключаем только готовые массивы и материалы сцены.
export function buildUnderworld(scene, data = generateUnderworld()) {
  ({ FL, CE, RT } = data);
  EXITS.forEach((e,i) => { e.y = data.exits[i]; });
  group = new THREE.Group(); group.name = 'underworld';
  const materials = new Map();
  for (const {kind, attrs, index, center, radius} of data.parts) {
    if (!materials.has(kind)) materials.set(kind, kind === 'moss'
      ? new THREE.MeshBasicMaterial({ color: 0x7dffb0, fog: false }) : uwMaterial(kind));
    const g = new THREE.BufferGeometry();
    for (const [k,a] of Object.entries(attrs)) g.setAttribute(k, new THREE.BufferAttribute(a, 3));
    if (index) g.setIndex(new THREE.BufferAttribute(index, 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3().fromArray(center), radius);
    group.add(new THREE.Mesh(g, materials.get(kind)));
  }
  beamGroup = buildBeam(); group.add(beamGroup);
  UWU.uBeamP.value.set(UW.CX + BEAM.x, UW.Y0 + gridH(FL, 0, 0), UW.CZ + BEAM.z, 1);
  for (const m of group.children) { m.layers.set(1); m.frustumCulled = true; }
  beamGroup.traverse((m) => m.layers.set(1));
  group.traverse(m=>m.layers.enable(VALLEY_LAYER));
  group.visible = false;
  scene.add(group);
  UW.ready = true;
  UW.exits = EXITS.map((E) => { const rw = wallR(E.th); return [UW.CX + Math.cos(E.th) * (rw - 14), UW.Y0 + E.y, UW.CZ + Math.sin(E.th) * (rw - 14)]; });
  UW.balcony = [UW.CX - wallR(ENTRY_TH) + 36, UW.Y0 + BAL_Y, UW.CZ];
  UW.beam = [UW.CX, UW.Y0 + gridH(FL, 0, 0), UW.CZ];
  UW.stats = data.stats;
  return UW.stats;
}

function buildBeam() {
  const g0 = new THREE.Group(), bot = gridH(FL, 0, 0) - 2, top = ceilL(0, 0) + 5, h = top - bot;
  const mk = (r0, r1, op, col) => {
    const g = new THREE.CylinderGeometry(r0, r1, h, 40, 1, true);
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { uC: { value: new THREE.Color(col) }, uO: { value: op } },
      vertexShader: 'varying vec2 vU; varying vec3 vN; varying vec3 vV; void main(){ vU = uv; vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position,1.0); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'uniform vec3 uC; uniform float uO; varying vec2 vU; varying vec3 vN; varying vec3 vV; void main(){ float f = pow(abs(dot(vN, vV)), 2.0); gl_FragColor = vec4(uC * f * uO * (0.55 + 0.45 * vU.y), 1.0); }' });
    const me = new THREE.Mesh(g, m); me.position.set(UW.CX + BEAM.x, UW.Y0 + bot + h / 2, UW.CZ + BEAM.z); me.renderOrder = 5; g0.add(me);
  };
  mk(1.8, 2.8, .27, 0xfff8d1); mk(4, 8, .115, 0xffdf8f); mk(10, 16, .052, 0xffce88);
  const pool = new THREE.Mesh(new THREE.CircleGeometry(16, 40), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: 'varying vec2 vU; void main(){ float d = length(vU - 0.5) * 2.0; gl_FragColor = vec4(vec3(1.0, 0.92, 0.7) * pow(max(0.0, 1.0 - d), 3.0) * 0.45, 1.0); }' }));
  pool.rotation.x = -Math.PI / 2; pool.position.set(UW.CX + BEAM.x, UW.Y0 + bot + 3.88, UW.CZ + BEAM.z); g0.add(pool);
  return g0;
}

// ---- карта травы долины: та же трава-ковёр, что наверху (flora.js buildGrass), но по полу долины ----
// RGBA half: r — высота пола ОТ уровня долины (Y0; в half-float мировые −526 м огрубились бы до полуметра),
// g — густота: трава на пологом полу, не на камнях гор, не у луча и не под низким сводом.
// Ячейка ≈ 2 м, центры ячеек — как у LinearFilter текстуры (−EXT + (i + 0.5)·cell).
export function valleyGrassMap() {
  if (!UW.ready) return null;
  if (UW.grassTex) return UW.grassTex;
  const N = 512, cell = (2 * EXT) / N, data = new Uint16Array(N * N * 4), half = THREE.DataUtils.toHalfFloat;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = -EXT + (i + 0.5) * cell, z = -EXT + (j + 0.5) * cell, o = (j * N + i) * 4;
    const g = gridH(FL, x, z), c = gridH(CE, x, z);
    let d = 0;
    if (g !== null && c !== null && x + UW.CX > JX + 3 && c - g > 2.5 && Math.hypot(x, z) < R - 4) {
      // крутизна пола по соседям сетки (как у цвета пола: трава только где пол пологий)
      const e = 1.5, gx = (gridH(FL, x + e, z) - gridH(FL, x - e, z)) / (2 * e), gz = (gridH(FL, x, z + e) - gridH(FL, x, z - e)) / (2 * e);
      const ny = 1 / Math.hypot(gx, 1, gz);
      d = sm(0.62, 0.8, ny) * (1 - sm(100, 140, g));      // как трава на текстуре пола (uwMaterial: up)
      // на камнях гор и у их подножия — нет (камень выше пола хотя бы в одной точке рядом)
      for (const [dx, dz] of [[0, 0], [1.3, 0], [-1.3, 0], [0, 1.3], [0, -1.3]]) if (rockTop(x + dx, z + dz) > g + 0.1) { d = 0; break; }
      d *= sm(BEAM.r + 2, BEAM.r + 8, Math.hypot(x - BEAM.x, z - BEAM.z));   // у подножия луча — светлая площадка
      if (d > 0 && slotAt(x, z)) d = 0;
    }
    data[o] = half(g ?? 0); data[o + 1] = half(d); data[o + 2] = 0; data[o + 3] = 0;
  }
  const tex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat, THREE.HalfFloatType);
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  UW.grassTex = tex; UW.grassExt = EXT;
  return tex;
}

// ---- столкновения: пол под точкой (мир). undefined — не наша область; null — стена (как у пещеры) ----
export function uwInside(x, z, y) {
  if (!UW.ready || y > UW.Y0 + CEIL + 110 || y < UW.Y0 - 80) return false;
  if (x < JX) return false;
  const lx = x - UW.CX, lz = z - UW.CZ;
  if (Math.abs(lx) > EXT - GC || Math.abs(lz) > EXT - GC) return false;
  // только внутри оболочки: под сводом (выше — порода, там могут быть ходы пещеры)
  return y - UW.Y0 < gridH(CE, lx, lz) + 1;
}
export function uwSpace(x, z, y) {
  if (!uwInside(x, z, y)) return undefined;
  const lx = x - UW.CX, lz = z - UW.CZ, ly = y - UW.Y0;
  const g = gridH(FL, lx, lz), c = gridH(CE, lx, lz), r = rockTop(lx, lz);
  let f = Math.max(g, r);
  if (c !== null && f >= c - 1.4) return null;                    // внутри скалы стены/свода
  if (f <= ly + 3) return UW.Y0 + f;                               // шаг или уступ — залезть
  // камень выше: если точка над полом и под камнем (навес) — считаем стеной
  return null;
}
// вне локации падать дальше нельзя: ниже луга — возврат на уступ
export const UW_FALL_Y = UW.Y0 - 40;

// ---- каждый кадр: видна ли локация, туман и свет ----
const _v = new THREE.Vector3();
export function uwTick(cam) {
  if (!group) return false;
  const inside = uwInside(cam.x, cam.z, cam.y);
  const near = cam.y < -300 && cam.x > JX - 160 && Math.abs(cam.z - UW.CZ) < EXT + 60 && cam.x < UW.CX + EXT + 60;
  group.visible = near;
  if (U.uUW) U.uUW.value.set(UW.CX, UW.CZ, R + 60, inside ? 1 : 0);
  return inside;
}
// Для свай нужна истинная высота, без ограничения на высоту шага в uwSpace.
export function uwGround(x, z) {
  const u = x-UW.CX, v = z-UW.CZ;
  if (!UW.ready || x < JX || Math.hypot(u,v)>R) return null;
  return UW.Y0 + Math.max(gridH(FL,u,v), rockTop(u,v));
}
export function meadow(x,z) {
  const lx=x-UW.CX, lz=z-UW.CZ, r=Math.hypot(lx,lz);
  if (x<JX+6 || r<80 || r>145) return false;
  // Продолжение трёх дорожек к пандусам. Площадка прибытия у восточной поляны.
  const angle=Math.atan2(lz,lx)-(r-150)*.004;
  return ![.9,3,5.1].some(a=>Math.abs(angD(angle,a))*r < 6) && Math.hypot(lx-100,lz)>6;
}
export function uwCanBuild(x, y, z) {
  return meadow(x,z) && uwInside(x,z,y) && y >= uwGround(x,z)-1 && !slotAt(x-UW.CX,z-UW.CZ);
}
// для проверок: точки середины карниза (мир), от балкона вниз
export function uwCornicePath(step = 0.01) {
  const out = [[UW.CX - wallR(ENTRY_TH) + 38, UW.Y0 + BAL_Y, UW.CZ], [UW.CX - wallR(ENTRY_TH) + 38, UW.Y0 + BAL_Y, UW.CZ - 16]];
  for (let th = CORN.th0 + 0.005; th <= CORN.th1; th += step) { const y = cornY(th), r = cornR(th, y) - CORN.w / 2; out.push([UW.CX + Math.cos(th) * r, UW.Y0 + y, UW.CZ + Math.sin(th) * r]); }
  return out;
}
