// ГЛАВНАЯ ЛОКАЦИЯ ПОД ПЕЩЕРАМИ (08.12, макет v3 «Зеркало луга», Андрюха: «займись локацией после шахт»).
// Огромная круглая пещера ~940 м, высота ~200 м (пол ≈ −526 м, свод ≈ −327 м). В центре — луч света из воронки
// в своде, он освещает всё как днём; под лучом холм с руинами. Вокруг луг с рощами и кольца-террасы с тремя
// пандусами (как первая локация наверху, только вместо дыры в центре — луч). У стен три горы как в PEAK:
// груды огромных скруглённых плит 20–90 м с плоскими верхами в мху; на вершине каждой — подъём (ход в стене,
// пока кончается завалом — дальше будут локации выше). На западной поляне озеро (valley-lake.js).
// Вход: нижний ход пещеры (cave2.js, −353 м) больше не кончается завалом — он выходит щелью в западную стену
// на балкон высоко над лугом. С балкона вниз по стене идёт карниз.
//
// Устройство: пол и стены — одна карта высот (сетка 3 м), свод — вторая. Плиты гор — отдельные сетки; их верх
// «впечатан» в карту столкновений (сетка 1 м), так что по ним ходят и лезут по бокам как по стенам шахт
// (terrainAt → uwSpace; лазание — solids.js mineRockIn). Свет свой: тёплый от луча, бирюзовый туман.
import { weld } from './weld.js';
import { VALLEY, LAKE, lakeD, lakeFloor } from './valley-plan.js';
import { lakeStones, lakePlants, lakeWater } from './valley-lake.js';
import * as THREE from '../vendor/three.min.js';
import * as LIFT from './lift-plan.js';
import { MOUTHS, atMouth, inMouth } from './crypt-plan.js';
import { fbm as fbm2 } from './noise.js';
import { rng } from './minegen/fused.js';
import { mat, U, LITE, VALLEY_EXT } from './shaders.js';
import { groveLayout, vineY } from './grove.js';
import { alpBase, buildAlps, rockFaces, rockMesh, ROADS } from './valley-alps.js';

const TAU = Math.PI * 2;
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const angD = (a, b) => { let d = (a - b) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
const f2 = (x, z, o = 3) => fbm2(x, z, o) * 0.5 + 0.5;   // 0..1

// ---- план ----
// Стык с пещерой: конец нижнего хода у x = JX (cave2.js), пол там −353 м. Щель в стене идёт от центра на запад.
// Ход до балкона рисует пещера (minegen/finale.js), он выходит аркой у x = GATE_X. Долина начинается чуть раньше:
// под арку в стене вырезана ниша до x = JX. Раньше щель до x = −64 рисовала карта высот, и сетки не сходились.
export const JX = -8;
const R = 470, CEIL = 205, EXT = VALLEY_EXT;
export const UW = { R, Y0: -526, CX: VALLEY.x, CZ: VALLEY.z, ready: false };
export const VALLEY_LAYER = 5;
// UW.CX = JX + R + 46: щель кончается на 46 м за краем — там стык с ходом пещеры
const ENTRY_TH = Math.PI, BAL_Y = 178;
const MTN = [
  { th: 0.0, w: 0.62, peaks: [[0, 395, 178, 82], [-0.3, 330, 100, 55], [0.32, 345, 125, 60], [0.12, 285, 60, 42]] },
  { th: 2.05, w: 0.55, peaks: [[0.08, 395, 160, 76], [-0.25, 340, 90, 50], [0.28, 320, 72, 45]] },
  { th: -1.8, w: 0.55, peaks: [[0, 392, 150, 70], [0.25, 330, 80, 46], [-0.22, 320, 64, 42]] },
];
// Луч: r — ослепительный столб, в нём погибают.
export const BEAM_R = 5.2;
const BEAM = { x: 0, z: 0, r: BEAM_R };
export const inBeam = (p, pad = 0) => Math.hypot(p.x - UW.CX, p.z - UW.CZ) < BEAM_R + pad && uwInside(p.x, p.z, p.y);

// ---- форма (локальные координаты: центр (0,0), y = 0 — уровень луга у луча) ----
const wallR = (th) => R - 40 * f2(Math.cos(th) * 3 + 5, Math.sin(th) * 3) - 10 * f2(Math.cos(th) * 14, Math.sin(th) * 14 + 3)
  - 16 * f2(Math.cos(th) * 31 + 50, Math.sin(th) * 31, 2);
const ridged = (x, z) => { let v = 0, a = 0.55, f = 1; for (let i = 0; i < 3; i++) { v += a * (1 - Math.abs(fbm2(x * f + i * 7.1, z * f, 1))); a *= 0.5; f *= 2.1; } return v; };
// карниз: от балкона вниз по стене против часовой (угол растёт), до верхнего кольца террас
const CORN = { th0: ENTRY_TH + 0.035, th1: ENTRY_TH + 0.75, y0: BAL_Y, y1: 46, w: 10 };
const cornY = (th) => { const t = (angD(th, CORN.th0) + 0) / (CORN.th1 - CORN.th0); return t < 0 || t > 1 ? null : CORN.y0 + (CORN.y1 - CORN.y0) * t; };
// где дороги на горы упираются в стену: от этих мест зависит раскладка скал. Щелей в стене там больше нет:
// свод свисал в них занавесом, а за ним была пустота
const EXITS = MTN.map((M) => ({ th: M.th + M.peaks[0][0], y: null }));

function ceilL(x, z) {
  const r = Math.hypot(x, z);
  return CEIL + 30 * (1 - (r / R) ** 2) + 10 * f2(x * 0.01, z * 0.01 + 4) - 6 + 70 * (1 - sm(14, 70, r));
}
// вход в долину: [пол, свод] или null
function slotAt(x, z) {
  // вход: вдоль оси на запад, от балкона до стыка с пещерой
  if (x < 0) {
    const u = -x, v = z, rw = wallR(ENTRY_TH);
    // балкон: выступ из стены 16 м и полка, вырубленная в стене к югу — с неё начинается карниз
    if (u > rw - 46 && u < rw + 2 && v > -24 - 3 * f2(u * 0.1, 5) && v < 11 + 3 * f2(u * 0.1, 3)) return [BAL_Y, 1e9];
    // ниша под каменную арку хода: её края закрыты глыбами арки, пол лежит под полом хода
    if (u >= rw + 2 && u < UW.CX - JX + 3 && Math.abs(v) < 10.5) return [BAL_Y - 4, BAL_Y + 19];
  }
  return null;
}
const ringL = (x, z) => floorL(x, z, true);
function floorL(x, z, raw = false) {
  const r = Math.hypot(x, z), th = Math.atan2(z, x);
  let h = 5 * f2(x * 0.012, z * 0.012) + 2.5 * f2(x * 0.04 + 3, z * 0.04);
  h += 9 * (1 - sm(0, 70, r));                                     // холм под лучом
  // кольца-террасы по 11 м: стенка почти отвесная, на неё лезут руками; пешком — по трём спиральным пандусам
  const rr = r + 14 * (f2(Math.cos(th) * 1.7, Math.sin(th) * 1.7 + 2) - 0.5) * 2;
  const t = (rr - 150) / 45, k = Math.floor(t), f = t - k;
  let ring = t > 0 ? 11 * Math.min(4, k + sm(0.86, 0.97, f)) : 0;
  const arm = Math.min(...[0.9, 3.0, 5.1].map((a) => Math.abs(angD(th - (r - 150) * 0.004, a))));
  ring += (11 * Math.min(4, Math.max(0, t)) - ring) * (1 - sm(0.06, 0.13, arm));
  h += ring * (1 - sm(330, 360, r)) + 44 * sm(330, 360, r);
  const rw = wallR(th);
  // подложка скал (valley-alps.js): под карнизом она держится ниже его полки
  const cy = cornY(th);
  if (!raw) h = alpBase(x, z, h, rw, cy);
  h += (CEIL - 10 - h) * sm(rw - 30, rw + 6, r);
  h += 45 * sm(rw - 1, rw + 9, r);   // стена уходит в свод: раньше она кончалась под ним ровной площадкой
  // карниз: полоса у стены на своей высоте
  if (!raw && cy !== null) { const rc = cornR(th, cy); if (r > rc - CORN.w && r < rc + 2) h = Math.max(h, cy); }
  h = lakeFloor(x, z, h);
  return 12 + (h-12)*sm(46,60,r);   // ровная вершина холма под храм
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
  return [Math.min(floorL(x, z), c), c];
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
// Карта верха камней (1 м) и просвет, в который помещается герой: ниже него навес считаем стеной.
const RC = 1, RN = Math.ceil(EXT * 2 / RC), GAP = 3.2;
let RT = null, spans = null, SOLID = null;
// Коридоры дорог: наименьшая и наибольшая высота дороги в клетке. Чужой камень не должен туда попадать.
let lane = null, trunks = [];
function markRoads() {
  lane = { lo: new Float32Array(RN * RN).fill(1e9), hi: new Float32Array(RN * RN).fill(-1e9) };
  for (const { line, half, kind } of ROADS) for (const [x, y, z] of line) markLane(x, y, z, kind === 'trail' ? half + 0.4 : 3.4);
  // Над находками на ветвях дальних великанов и на пути лиан скал нет: иначе их накрыло бы камнем.
  const grove = groveLayout(0, 0, (u, v) => gridH(FL, u, v)), keep = grove.nodes.map((n) => n.pos);
  trunks = grove.trees.map((t) => [t.x, t.z]);
  for (const v of grove.vines) for (let t = 0; t <= 1; t += 0.04) keep.push([v.a[0] + (v.b[0] - v.a[0]) * t, vineY(v, t) - 2.5, v.a[2] + (v.b[2] - v.a[2]) * t]);
  for (const [x, y, z] of keep) if (Math.hypot(x, z) > 156) markLane(x, y, z, 2.6, true);
}
function markLane(x, y, z, w, open) {
  const n = Math.ceil(w);
  for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) {
      const u = Math.floor(x + EXT) + i, v = Math.floor(z + EXT) + j, c = v * RN + u;
      if (Math.hypot(u + 0.5 - EXT - x, v + 0.5 - EXT - z) > w) continue;
      lane.lo[c] = Math.min(lane.lo[c], y); lane.hi[c] = open ? 1e9 : Math.max(lane.hi[c], y);   // open — над местом не должно быть и навеса
    }
}
// Свободен ли круг: нет дороги, ветки или лианы, которой помешает камень с низом на высоте y
function laneClear(x, y, z, w) {
  const n = Math.ceil(w), u = Math.floor(x + EXT), v = Math.floor(z + EXT);
  for (let j = -n; j <= n; j += 2) for (let i = -n; i <= n; i += 2) { const c = (v + j) * RN + u + i; if (lane.hi[c] > -1e8 && y < lane.hi[c] + 7) return false; }
  return true;
}
// loose — камень брошен случайно: он обязан на что-то опираться и не загораживать дорогу.
// Возвращает false, если камень не годится.
function stampRock(pos, loose, id, share) {
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
  for (let i = 0; i < pos.length; i += 3) { x0 = Math.min(x0, pos[i]); x1 = Math.max(x1, pos[i]); z0 = Math.min(z0, pos[i + 2]); z1 = Math.max(z1, pos[i + 2]); }
  const i0 = Math.max(0, Math.floor(x0 + EXT)), i1 = Math.min(RN - 1, Math.ceil(x1 + EXT)), j0 = Math.max(0, Math.floor(z0 + EXT)), j1 = Math.min(RN - 1, Math.ceil(z1 + EXT));
  const w = i1 - i0 + 1, lo = new Float32Array(w * (j1 - j0 + 1)).fill(1e9), hi = new Float32Array(lo.length).fill(-1e9);
  for (let t = 0; t < pos.length; t += 9) {
    const ax = pos[t], ay = pos[t + 1], az = pos[t + 2], bx = pos[t + 3], by = pos[t + 4], bz = pos[t + 5], cx = pos[t + 6], cy = pos[t + 7], cz = pos[t + 8];
    const den = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
    if (Math.abs(den) < 1e-6) continue;
    const a0 = Math.max(i0, Math.floor(Math.min(ax, bx, cx) + EXT)), a1 = Math.min(i1, Math.ceil(Math.max(ax, bx, cx) + EXT));
    const b0 = Math.max(j0, Math.floor(Math.min(az, bz, cz) + EXT)), b1 = Math.min(j1, Math.ceil(Math.max(az, bz, cz) + EXT));
    for (let j = b0; j <= b1; j++) for (let i = a0; i <= a1; i++) {
      const px = -EXT + (i + 0.5) * RC, pz = -EXT + (j + 0.5) * RC;
      const l1 = ((bz - cz) * (px - cx) + (cx - bx) * (pz - cz)) / den, l2 = ((cz - az) * (px - cx) + (ax - cx) * (pz - cz)) / den, l3 = 1 - l1 - l2;
      if (l1 < -0.02 || l2 < -0.02 || l3 < -0.02) continue;
      const y = l1 * ay + l2 * by + l3 * cy, k = (j - j0) * w + i - i0;
      if (y > hi[k]) hi[k] = y;
      if (y < lo[k]) lo[k] = y;
    }
  }
  if (loose) {
    let all = 0, held = 0;
    for (let k = 0; k < lo.length; k++) {
      if (hi[k] < lo[k]) continue;
      const i = i0 + (k % w), j = j0 + Math.floor(k / w), c = j * RN + i;
      if (hi[k] > lane.lo[c] - 1 && lo[k] < lane.hi[c] + 6.4) return false;   // плиты дороги бывают на 2–3 м выше её линии
      all++;
      let ok = lo[k] < gridH(FL, -EXT + i + 0.5, -EXT + j + 0.5) - 0.5;
      for (let q = spans.head[c]; !ok && q >= 0; q = spans.next[q]) ok = lo[k] < spans.hi[q] - 0.5 && hi[k] > spans.lo[q] + 0.5;
      if (ok) held++;
    }
    if (held < all * share) return false;
  }
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const k = (j - j0) * w + i - i0;
    if (hi[k] < lo[k]) continue;
    const c = j * RN + i;
    if (hi[k] > RT[c]) RT[c] = hi[k];
    spans.id.push(id); spans.lo.push(lo[k]); spans.hi.push(hi[k]); spans.next.push(spans.head[c]); spans.head[c] = spans.lo.length - 1;
  }
  return true;
}
// Сглаженный верх камней по центрам ячеек: для тени, травы и расстановки. Опору героя считает onRocks.
function rockTop(x, z) {
  const gx = (x + EXT) / RC - 0.5, gz = (z + EXT) / RC - 0.5, i = Math.floor(gx), j = Math.floor(gz);
  if (i < 0 || j < 0 || i >= RN - 1 || j >= RN - 1) return -1e9;
  const k = j * RN + i, fx = gx - i, fz = gz - j;
  return (RT[k] * (1 - fx) + RT[k + 1] * fx) * (1 - fz) + (RT[k + RN] * (1 - fx) + RT[k + RN + 1] * fx) * fz;
}

// Опора — сами треугольники глыб (с точностью 2 см), разложенные по клеткам 4 м: где камень видно, там он и держит.
// Раньше опору давала карта с шагом 1 м, и у краёв глыб герой проваливался сквозь видимый камень.
const SQ = 50, SC = 4, SW = Math.ceil(EXT * 2 / SC);
function solidRocks(list) {
  let n = 0; for (const t of list) n += t.length / 9;
  const pos = new Int16Array(n * 9), id = new Uint16Array(n), head = new Uint32Array(SW * SW + 1), box = new Uint16Array(n * 4);
  let o = 0;
  list.forEach((tris, r) => { for (let t = 0; t < tris.length; t += 9, o++) { id[o] = r; for (let k = 0; k < 9; k++) pos[o * 9 + k] = Math.round(tris[t + k] * SQ); } });
  const c = (v) => Math.max(0, Math.min(SW - 1, Math.floor((v / SQ + EXT) / SC)));
  const each = (fn) => { for (let t = 0; t < n; t++) for (let j = box[t * 4 + 2]; j <= box[t * 4 + 3]; j++) for (let i = box[t * 4]; i <= box[t * 4 + 1]; i++) fn(j * SW + i, t); };
  for (let t = 0; t < n; t++) {
    const p = t * 9;
    box[t * 4] = c(Math.min(pos[p], pos[p + 3], pos[p + 6])); box[t * 4 + 1] = c(Math.max(pos[p], pos[p + 3], pos[p + 6]));
    box[t * 4 + 2] = c(Math.min(pos[p + 2], pos[p + 5], pos[p + 8])); box[t * 4 + 3] = c(Math.max(pos[p + 2], pos[p + 5], pos[p + 8]));
  }
  each((k) => { head[k + 1]++; });
  for (let k = 0; k < SW * SW; k++) head[k + 1] += head[k];
  const at = head.slice(), tri = new Uint32Array(head[SW * SW]);
  each((k, t) => { tri[at[k]++] = t; });
  return { pos, id, head, tri };
}
// Тела глыб над точкой: пары [низ, верх] в S, возвращает их число.
const S = new Float32Array(256);
function rockSpans(x, z) {
  const i = Math.floor((x + EXT) / SC), j = Math.floor((z + EXT) / SC);
  if (!SOLID || i < 0 || j < 0 || i >= SW || j >= SW) return 0;
  const { pos, id, head, tri } = SOLID, X = x * SQ, Z = z * SQ;
  let n = 0, was = -1;
  for (let q = head[j * SW + i], end = head[j * SW + i + 1]; q < end; q++) {
    const t = tri[q], p = t * 9, ax = pos[p] - X, az = pos[p + 2] - Z, bx = pos[p + 3] - X, bz = pos[p + 5] - Z, cx = pos[p + 6] - X, cz = pos[p + 8] - Z;
    const u = bx * cz - cx * bz, v = cx * az - ax * cz, w = ax * bz - bx * az;
    if ((u < 0 || v < 0 || w < 0) && (u > 0 || v > 0 || w > 0)) continue;
    const d = u + v + w;
    if (d === 0) continue;
    const y = (pos[p + 1] * u + pos[p + 4] * v + pos[p + 7] * w) / d / SQ;
    if (id[t] !== was) { if (n >= 128) break; was = id[t]; S[n * 2] = S[n * 2 + 1] = y; n++; }
    else { if (y < S[n * 2 - 2]) S[n * 2 - 2] = y; if (y > S[n * 2 - 1]) S[n * 2 - 1] = y; }
  }
  return n;
}
// Точка внутри глыбы r, не ближе 10 см к её верху и низу. В клетке треугольники лежат по порядку глыб.
function inBody(r, x, y, z) {
  const { pos, id, head, tri } = SOLID, k = Math.floor((z + EXT) / SC) * SW + Math.floor((x + EXT) / SC), X = x * SQ, Z = z * SQ, end = head[k + 1];
  let a = head[k], b = end, lo = 1e9, hi = -1e9;
  while (a < b) { const m = (a + b) >> 1; if (id[tri[m]] < r) a = m + 1; else b = m; }
  for (; a < end && id[tri[a]] === r; a++) {
    const p = tri[a] * 9, ax = pos[p] - X, az = pos[p + 2] - Z, bx = pos[p + 3] - X, bz = pos[p + 5] - Z, cx = pos[p + 6] - X, cz = pos[p + 8] - Z;
    const u = bx * cz - cx * bz, v = cx * az - ax * cz, w = ax * bz - bx * az, d = u + v + w;
    if (d === 0 || ((u < 0 || v < 0 || w < 0) && (u > 0 || v > 0 || w > 0))) continue;
    const h = (pos[p + 1] * u + pos[p + 4] * v + pos[p + 7] * w) / d / SQ;
    lo = Math.min(lo, h); hi = Math.max(hi, h);
  }
  return y > lo + 0.1 && y < hi - 0.1;
}
// Поднять опору f до верха видимых камней, в которых стоят ноги (y) или тело выше них.
function onRocks(x, z, y, f) {
  const n = rockSpans(x, z);
  for (let more = n > 0; more;) {
    more = false;
    for (let k = 0; k < n; k++) if (S[k * 2 + 1] > f && S[k * 2] < Math.max(y + 1.2, f + GAP)) { f = S[k * 2 + 1]; more = true; }
  }
  return f;
}

// После скругления у тонких глыб грань иногда выворачивается внутрь: её не рисуют, и камень виден насквозь.
// Подозрительны грани, что смотрят к середине глыбы. Вывернута та, у которой за спиной воздух, а перед лицом — своя же глыба.
function faceOut(t) {
  let x = 0, y = 0, z = 0;
  for (let i = 0; i < t.length; i += 3) { x += t[i]; y += t[i + 1]; z += t[i + 2]; }
  x *= 3 / t.length; y *= 3 / t.length; z *= 3 / t.length;
  const turn = [], n = [0, 0, 0], normal = (i) => {
    const ux = t[i + 3] - t[i], uy = t[i + 4] - t[i + 1], uz = t[i + 5] - t[i + 2], vx = t[i + 6] - t[i], vy = t[i + 7] - t[i + 1], vz = t[i + 8] - t[i + 2];
    n[0] = uy * vz - uz * vy; n[1] = uz * vx - ux * vz; n[2] = ux * vy - uy * vx;
  };
  // сколько своих граней пересекает луч из точки (ox, oy, oz) вдоль нормали грани i
  const cross = (i, ox, oy, oz, k) => {
    const dx = n[0] * k, dy = n[1] * k, dz = n[2] * k;
    let c = 0;
    for (let j = 0; j < t.length; j += 9) {
      if (j === i) continue;
      const ex = t[j + 3] - t[j], ey = t[j + 4] - t[j + 1], ez = t[j + 5] - t[j + 2], fx = t[j + 6] - t[j], fy = t[j + 7] - t[j + 1], fz = t[j + 8] - t[j + 2];
      const px = dy * fz - dz * fy, py = dz * fx - dx * fz, pz = dx * fy - dy * fx, det = ex * px + ey * py + ez * pz;
      if (Math.abs(det) < 1e-12) continue;
      const sx = ox - t[j], sy = oy - t[j + 1], sz = oz - t[j + 2], u = (sx * px + sy * py + sz * pz) / det;
      if (u < 0 || u > 1) continue;
      const qx = sy * ez - sz * ey, qy = sz * ex - sx * ez, qz = sx * ey - sy * ex, v = (dx * qx + dy * qy + dz * qz) / det;
      if (v >= 0 && u + v <= 1 && fx * qx + fy * qy + fz * qz > 0 === det > 0) c++;
    }
    return c;
  };
  for (let i = 0; i < t.length; i += 9) {
    normal(i);
    if (n[0] * (t[i] - x) + n[1] * (t[i + 1] - y) + n[2] * (t[i + 2] - z) >= 0) continue;
    const ox = (t[i] + t[i + 3] + t[i + 6]) / 3, oy = (t[i + 1] + t[i + 4] + t[i + 7]) / 3, oz = (t[i + 2] + t[i + 5] + t[i + 8]) / 3;
    if (!cross(i, ox, oy, oz, -1) && cross(i, ox, oy, oz, 1)) turn.push(i);
  }
  for (const i of turn) for (let k = 3; k < 6; k++) { const q = t[i + k]; t[i + k] = t[i + k + 3]; t[i + k + 3] = q; }
  return turn.length;
}

function pileMountains(Rn) {
  const C = 4, N = Math.ceil(EXT * 2 / C), hp = new Float32Array(N * N).fill(-1e9), geos = [], rocks = [], bodies = [];
  const gi = (x, z) => { const i = Math.floor((x + EXT) / C), j = Math.floor((z + EXT) / C); return i < 0 || j < 0 || i >= N || j >= N ? -1 : j * N + i; };
  const ground = (x, z) => gridH(FL, Math.max(-EXT + 4, Math.min(EXT - 4, x)), Math.max(-EXT + 4, Math.min(EXT - 4, z)));
  const top = (x, z) => { const i = gi(x, z); return Math.max(ground(x, z), i < 0 ? -1e9 : hp[i]); };
  // Сетка одинакова на телефоне и компьютере: по ней же построены столкновения.
  const put = (faces, x, y, z, size, { foot = false, loose = false, held = 0.3, round = Math.min(8, size * 0.17) } = {}) => {
    return lay(rockMesh(faces, x, y, z, foot ? ground : null, 9 + size * 0.2, Math.min(0.7, size * 0.022), round), x, y, z, size, loose, held);
  };
  const lay = (tris, x, y, z, size, loose, held) => {
    if (!stampRock(tris, loose, rocks.length, held)) return false;
    faceOut(tris);
    bodies.push(tris);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(tris), 3));
    rockNormals(g); geos.push(g); rocks.push({ x, y, z, size, n: tris.length / 3 });
    for (let i = 0; i < tris.length; i += 3) { const k = gi(tris[i], tris[i + 2]); if (k >= 0) hp[k] = Math.max(hp[k], tris[i + 1]); }
    return true;
  };
  markRoads();
  const cornice = [];
  for (let th = CORN.th0; th <= CORN.th1; th += 0.02) { const y = cornY(th), r = cornR(th, y) - CORN.w / 2; cornice.push([Math.cos(th) * r, y, Math.sin(th) * r]); }
  const alps = buildAlps(Rn, { ground, ring: ringL, wall: wallR, put, cornice, R, stand: (x, z) => Math.max(ground(x, z), rockTop(x, z)), keep: markLane, clear: laneClear, trunks, exits: EXITS.map((E) => [E.th, wallR(E.th), E.y]), face: (th, y) => { let r = wallR(th) + 6; while (r > 300 && ground(Math.cos(th) * r, Math.sin(th) * r) > y) r -= 1; return r; } });
  // валуны-ориентиры на лугу
  const boulder = (x, z, s, y, flat) => put(rockFaces(Rn, { ex: s * 1.3, ey: s * flat, ez: s, tilt: 0.3, ry: Rn() * TAU }), x, y, z, s, { foot: true });
  // глыбы у входа теперь ставит пещера (finale.js); случайность тратим по-старому, чтобы валуны на лугу не сдвинулись
  for (const s of [2.6, 2.8, 2.4, 2.6, 2.6, 2.2]) rockFaces(Rn, { ex: s * 1.3, ey: s, ez: s, tilt: 0.3, ry: Rn() * TAU });
  for (let n = 0, t = 0; n < 60 && t < 4000; t++) {
    const x = (Rn() * 2 - 1) * R, z = (Rn() * 2 - 1) * R, r = Math.hypot(x, z);
    if (r < 158 || r > 330 || ground(x, z) > ringL(x, z) + 1) continue;
    const s = 3 + Rn() * 7;
    boulder(x, z, s, Math.min(ground(x, z), ground(x + s, z), ground(x - s, z), ground(x, z + s), ground(x, z - s)) - s * 0.25, 0.7); n++;
  }
  for (const [tris, s] of lakeStones(ground)) { lay(tris, tris[0], tris[1], tris[2], s, false, 0); rocks.at(-1).river = s < 0.5 ? 0 : 0.55; }
  SOLID = solidRocks(bodies);
  // Лиана висит у стены: если за ней пустота под навесом, с неё сразу перелезали бы внутрь
  alps.hangs = alps.hangs.filter((h) => {
    const x = h.x + h.u * (h.d - 1), z = h.z + h.v * (h.d - 1);
    return [1, 4, 8].every((q) => h.low + q > h.lip - 3 || onRocks(x, z, h.low + q, gridH(FL, x, z)) > h.low + q + 1);
  });
  geos.forEach((g, id) => { rocks[id].n = dropBuried(g, id); });
  return { geos, rocks, top, alps };
}
// Больше половины поверхности глыб спрятано внутри соседей и под землёй: эти треугольники не рисуем.
function dropBuried(g, id) {
  const P = g.attributes.position.array, N = g.attributes.normal.array, G = g.userData.smooth, pos = [], nor = [], soft = [];
  // Точка внутри соседней глыбы: проверяем по самим глыбам. По карте с шагом 1 м пропадали видимые грани у щелей,
  // и сквозь камень было видно пустоту.
  const buried = (x, y, z) => {
    if (y < gridH(FL, x, z) - 1.5) return true;
    // карта 1 м отсеивает открытые точки: точная проверка дорогая
    const i = Math.floor(x + EXT), j = Math.floor(z + EXT);
    if (i < 0 || j < 0 || i >= RN || j >= RN) return false;
    for (let k = spans.head[j * RN + i]; k >= 0; k = spans.next[k]) if (spans.id[k] !== id && y > spans.lo[k] - 0.5 && y < spans.hi[k] + 0.5 && inBody(spans.id[k], x, y, z)) return true;
    return false;
  };
  const hidden = (t) => {
    const e = (a, b) => Math.hypot(P[a] - P[b], P[a + 1] - P[b + 1], P[a + 2] - P[b + 2]), m = Math.max(2, Math.min(6, Math.ceil(Math.max(e(t, t + 3), e(t + 3, t + 6), e(t, t + 6)) / 1.6)));
    for (let i = 0; i <= m; i++) for (let j = 0; j <= m - i; j++) {
      const a = i / m, b = j / m, c = 1 - a - b;
      if (!buried(P[t] * a + P[t + 3] * b + P[t + 6] * c, P[t + 1] * a + P[t + 4] * b + P[t + 7] * c, P[t + 2] * a + P[t + 5] * b + P[t + 8] * c)) return false;
    }
    return true;
  };
  for (let t = 0; t < P.length; t += 9) {
    if (hidden(t)) continue;
    for (let k = t; k < t + 9; k++) { pos.push(P[k]); nor.push(N[k]); soft.push(G[k]); }
  }
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nor), 3));
  g.userData.smooth = new Float32Array(soft);
  return pos.length / 3;
}
// Насколько темно в точке камня: соседи выше неё закрывают свет, под навесом ещё темнее. Щели между утёсами
// уходят в глубину, а макушки остаются светлыми. Считается один раз, в игре ничего не стоит.
function occlusion(P, N, n) {
  const out = new Float32Array(n), done = new Map(), D = []; for (let a = 0; a < 8; a++) D.push([Math.cos(a * TAU / 8), Math.sin(a * TAU / 8)]);
  for (let i = 0; i < n; i++) {
    const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], nx = N[i * 3], nz = N[i * 3 + 2], key = Math.round(x * 20) + ',' + Math.round(y * 20) + ',' + Math.round(z * 20);
    let v = done.get(key);
    if (v === undefined) {
      let s = 0, w = 0;
      for (const [dx, dz] of D) {
        const k = 1 + 0.9 * (dx * nx + dz * nz);
        if (k < 0.35) continue;
        w += k;
        let h = 0;
        for (const d of [3.5, 9, 20]) h = Math.max(h, (Math.max(rockTop(x + dx * d, z + dz * d), gridH(FL, x + dx * d, z + dz * d) ?? -200) - y) / (d * 1.5));
        s += k * Math.min(1, h);
      }
      let roof = 0;
      const u = Math.floor(x + nx * 1.5 + EXT), t = Math.floor(z + nz * 1.5 + EXT);
      if (u >= 0 && t >= 0 && u < RN && t < RN) for (let q = spans.head[t * RN + u]; q >= 0; q = spans.next[q]) { const d = spans.lo[q] - y; if (d > 0.8 && d < 16) roof = Math.max(roof, 1 - d / 16); }
      v = (1 - 0.62 * (w ? s / w : 0)) * (1 - 0.4 * roof);
      done.set(key, v);
    }
    out[i] = v;
  }
  return out;
}
// Куда можно дойти с поляны: за один приём герой лезет вверх до 13 м и спрыгивает до 5. Сетка 2 м.
// По ней расставляют деревья и руду, чтобы ничего не выросло на столбе, на который не попасть.
const WN = Math.floor(EXT), WC = 2;
let reach = null;
function floodReach() {
  const H = new Float32Array(WN * WN), out = new Uint8Array(WN * WN), stack = [];
  for (let j = 0; j < WN; j++) for (let i = 0; i < WN; i++) {
    const x = -EXT + (i + 0.5) * WC, z = -EXT + (j + 0.5) * WC;
    H[j * WN + i] = Math.max(gridH(FL, x, z) ?? 1e9, rockTop(x, z));
  }
  const start = Math.floor(EXT / WC) * WN + Math.floor((EXT + 100) / WC);
  out[start] = 1; stack.push(start);
  while (stack.length) {
    const k = stack.pop(), i = k % WN;
    for (const [n, ok] of [[k - 1, i > 0], [k + 1, i < WN - 1], [k - WN, k >= WN], [k + WN, k < WN * (WN - 1)]]) {
      if (!ok || out[n] || H[n] - H[k] > 13 || H[n] - H[k] < -5) continue;
      out[n] = 1; stack.push(n);
    }
  }
  return out;
}
export function uwReach(x, z) {
  const i = Math.floor((x - UW.CX + EXT) / WC), j = Math.floor((z - UW.CZ + EXT) / WC);
  return i >= 0 && j >= 0 && i < WN && j < WN && reach?.[j * WN + i] === 1;
}
// Нормаль между «по грани» и сглаженной: грани читаются, но рёбра не режут глаз.
// Сглаженную храним и отдельно: она у соседних граней общая, и видеокарте идёт вершина на точку, а не по одной на грань.
// Долю грани (FACET) к ней добавляет сам материал.
const FACET = 0.12;
function rockNormals(g) {
  smoothNormals(g);
  g.userData.smooth = g.attributes.normal.array.slice();
  const p = g.attributes.position, n = g.attributes.normal, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), v = new THREE.Vector3();
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1).sub(a); c.fromBufferAttribute(p, i + 2).sub(a);
    b.cross(c).normalize();
    for (let k = i; k < i + 3; k++) { v.fromBufferAttribute(n, k).multiplyScalar(1 - FACET).addScaledVector(b, FACET).normalize(); n.setXYZ(k, v.x, v.y, v.z); }
  }
}

// ---- материал: общий свет долины (shaders.js uwLight), мох на пологом, слоистая скала на крутом ----
// Граница мха считается в каждом пикселе и рвётся шумом, поэтому край террасы свисает языками, а не зубцами сетки.
function uwMaterial(kind) {
  const leaf = kind === 'leaf', rock = kind === 'rock';
  // Свод почти целиком растворён в дымке: ему хватает одной выборки, хотя он занимает полкадра.
  if (kind === 'ceil') return mat({
    vertexShader: /* glsl */ `
      varying vec3 vW; varying vec3 vL; varying vec3 vN;
      void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = normal; vL = uwLight(normalize(normal), w.xyz, 0.6); gl_Position = projectionMatrix * (viewMatrix * w); }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uRockMtn; varying vec3 vW; varying vec3 vL; varying vec3 vN;
      void main(){ vec3 a = abs(vN); vec2 uv = a.y > 0.5 * max(a.x, a.z) ? vW.xz : a.x > a.z ? vW.zy : vW.xy;   // на отвесном крае рисунок не тянется
        gl_FragColor = vec4(applyFog(texture2D(uRockMtn, uv / 14.0).rgb * vec3(0.32,0.34,0.33) * vL, vW), 1.0); }`,
  });
  return mat({
    side: leaf ? THREE.DoubleSide : THREE.FrontSide,
    vertexShader: /* glsl */ `
      attribute vec3 color; varying vec3 vC; varying vec3 vW; varying vec3 vN; varying vec3 vG; varying float vSh; varying float vB; ${rock ? 'varying vec3 vR;' : ''}
      void main(){
        vC = color; vB = 0.0; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal);
        ${leaf ? 'vG = color; vSh = mix(0.5, 1.0, uwShade(w.xz));' : 'vG = uwGrass(w.xz); vSh = uwShade(w.xz); vB = vnoise(w.xz * 0.06 + w.y * 0.09);'}
        ${rock ? 'vR = w.xyz - cameraPosition;' : ''}
        gl_Position = projectionMatrix * (viewMatrix * w); }`,
    fragmentShader: leaf ? /* glsl */ `
      varying vec3 vC; varying vec3 vW; varying float vSh;
      void main(){ gl_FragColor = vec4(applyFog(vC * uwLight(vec3(0.0, 1.0, 0.0), vW, vSh), vW), 1.0); }` : /* glsl */ `
      uniform sampler2D uRockMtn, uGrass;
      varying vec3 vC; varying vec3 vW; varying vec3 vN; varying vec3 vG; varying float vSh; varying float vB; ${rock ? 'varying vec3 vR;' : ''}
      void main(){
        vec3 n = normalize(vN);${rock ? `
        n = normalize(n * ${1 - FACET} + normalize(cross(dFdx(vR), dFdy(vR))) * ${FACET});` : ''}
        vec3 w3 = pow(abs(n), vec3(4.0)); w3 /= w3.x + w3.y + w3.z;
        ${LITE ? `float rk = mix(texture2D(uRockMtn, (w3.x > w3.z ? vW.zy : vW.xy) / 14.0).g, texture2D(uRockMtn, vW.xz / 14.0).g, w3.y) / 0.5;`
        : `float rk = dot(texture2D(uRockMtn, vW.zy / 14.0).rgb * w3.x + texture2D(uRockMtn, vW.xz / 14.0).rgb * w3.y + texture2D(uRockMtn, vW.xy / 14.0).rgb * w3.z, vec3(0.33)) / 0.5;`}
        ${rock ? '' : `rk = rk * 0.6 + 0.8 * texture2D(uRockMtn, (w3.y > 0.5 ? vW.xz : w3.x > w3.z ? vW.zy : vW.xy) / 3.7).g;   // мелкий рисунок: стенки уступов вблизи были размыты`}
        float gr = dot(texture2D(uGrass, vW.xz / 6.0).rgb, vec3(0.33)) / 0.38;
        // Языки мха вытянуты вниз по склону: по горизонтали шум частый, по высоте редкий.
        float tongue = vnoise(vec2(vW.x + vW.z * 0.7, vW.z - vW.x * 0.7) * 0.55 + vW.y * 0.05);
        float broad = vB;
        float edge = n.y + (tongue - 0.5) * ${rock ? '0.24' : '0.14'} + (broad - 0.5) * 0.10 + (rk - 1.0) * 0.12;
        float moss = ${rock ? 'smoothstep(0.56, 0.66, edge - vC.b * (0.46 - 0.55 * broad)) * smoothstep(0.0, 0.5, vC.g)' : 'smoothstep(0.71, 0.80, edge) * vC.g'};
        // Слои камня: широкие светлые и тёмные полосы с тонкой щелью между ними.
        float layer = fract(vW.y * 0.115 + vW.x * 0.012 + vW.z * 0.008 + broad * 0.5);
        float seam = smoothstep(0.80, 0.95, layer) * (1.0 - smoothstep(0.95, 1.0, layer)) * (1.0 - abs(n.y))${rock ? ' * (1.0 - vC.b)' : ''};
        ${rock ? 'if (vC.b > 0.5) rk = 0.1 + 1.8 * texture2D(uRockMtn, (w3.y > 0.5 ? vW.xz : w3.x > w3.z ? vW.zy : vW.xy) / 4.6).g;' : ''}
        vec3 stone = mix(vec3(0.31,0.34,0.36), vec3(0.47,0.39,0.30), smoothstep(0.25, 0.75, broad)) * mix(0.55, 1.25, rk) * (1.0 - ${rock ? '0.2' : '0.38'} * seam);
        stone = mix(stone, vG * 0.75, smoothstep(0.62, 0.9, tongue * 0.6 + broad * 0.5) * 0.45 * vC.g);   // пятна мха на стене
        ${rock ? 'stone = mix(stone, mix(vec3(0.40, 0.41, 0.40), vec3(0.47, 0.43, 0.37), broad) * mix(0.75, 1.2, rk), vC.b);' : 'stone = mix(stone, vec3(0.43, 0.39, 0.29) * mix(0.75, 1.15, rk), vC.b);'}
        vec3 alb = mix(stone, vG * mix(0.72, gr, 0.75) * 1.06, moss) * vC.r;
        float sh = mix(${rock ? '0.75' : '0.55'}, 1.0, vSh);
        ${rock ? '' : 'sh = mix(sh, vSh, moss);'}
        gl_FragColor = vec4(applyFog(alb * uwLight(n, vW, sh), vW), 1.0);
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
// от оси «Подъёмника» до ближайшей точки клетки сетки
const holeDist = (i, j) => {
  const u = LIFT.X - UW.CX + EXT - i * GC, v = LIFT.Z - UW.CZ + EXT - j * GC;
  return Math.hypot(Math.max(-u, u - GC, 0), Math.max(-v, v - GC, 0));
};
// Входы данжа (crypt-plan.js): клетки пола, которые они задевают, режем мельче и вынутое не рисуем
const FINE = 10, mouths = new Set();
function findMouths() {
  mouths.clear();
  for (const m of MOUTHS) for (let u = 0; u < 12; u += 0.5) for (let w = -2.5; w <= 2.5; w += 0.5) {
    const x = m.x + m.fx * u - m.fz * w - UW.CX, z = m.z + m.fz * u + m.fx * w - UW.CZ, q = atMouth(x + UW.CX, z + UW.CZ);
    if (q && inMouth(q, UW.Y0 + gridH(FL, x, z))) mouths.add(Math.floor((z + EXT) / GC) * GN + Math.floor((x + EXT) / GC));
  }
}
function mouthPatch(grid) {
  const { position: P, normal: N, color: K } = grid.attributes, out = { position: [], normal: [], color: [] };
  const at = (c, fx, fz, A) => { const b = c + 1, e = c + GN, d = e + 1; return [0, 1, 2].map((k) => { const v = (i) => A.array[i * 3 + k]; return fx > fz ? v(c) + (v(b) - v(c)) * fx + (v(d) - v(b)) * fz : v(c) + (v(e) - v(c)) * fz + (v(d) - v(e)) * fx; }); };
  for (const c of mouths) for (let j = 0; j < FINE; j++) for (let i = 0; i < FINE; i++) {
    const mid = at(c, (i + 0.5) / FINE, (j + 0.5) / FINE, P), q = atMouth(mid[0], mid[2]); if (q && inMouth(q, mid[1])) continue;
    for (const [a, b] of [[0, 0], [1, 1], [1, 0], [0, 0], [0, 1], [1, 1]]) for (const [n, A] of [['position', P], ['normal', N], ['color', K]]) out[n].push(...at(c, (i + a) / FINE, (j + b) / FINE, A));
  }
  const g = new THREE.BufferGeometry(); for (const n in out) g.setAttribute(n, new THREE.BufferAttribute(new Float32Array(out[n]), 3)); return g;
}
function gridGeo(A, down, trim) {
  const pos = new Float32Array(GN * GN * 3), col = new Float32Array(GN * GN * 3), idx = [];
  for (let j = 0; j < GN; j++) for (let i = 0; i < GN; i++) { const k = j * GN + i; pos[k * 3] = -EXT + i * GC; pos[k * 3 + 1] = A[k]; pos[k * 3 + 2] = -EXT + j * GC; }
  for (let j = 0; j < GN - 1; j++) for (let i = 0; i < GN - 1; i++) {
    const a = j * GN + i, b = a + 1, c = a + GN, d = c + 1;
    // за стыком с пещерой (западнее JX) не рисуем: там уже ход пещеры
    if (-EXT + (i + 0.5) * GC + UW.CX < JX - 3) continue;
    // пол там, где он слился со сводом (внутри скалы), — тоже
    if (trim && A[a] >= CE[a] - 1.2 && A[b] >= CE[b] - 1.2 && A[c] >= CE[c] - 1.2 && A[d] >= CE[d] - 1.2) continue;
    // ствол «Подъёмника» выходит сквозь свод: край дыры закрывает каменный воротник (lift-view.js)
    if (down && holeDist(i, j) < LIFT.RS) continue;
    if (!down && mouths.has(j * GN + i)) continue;   // здесь вход в данж: клетку нарисует mouthPatch
    if (down) idx.push(a, b, d, a, d, c); else idx.push(a, d, b, a, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  // Крутые края террас занимают всего 2–3 клетки: сглаживаем нормали, чтобы свет не шёл зубцами.
  const n = g.attributes.normal;
  if (!down) for (let pass = 0; pass < 2; pass++) {
    const src = n.array.slice();
    for (let j = 1; j < GN - 1; j++) for (let i = 1; i < GN - 1; i++) {
      const k = (j * GN + i) * 3, v = [0, 0, 0];
      for (let c = 0; c < 3; c++) v[c] = src[k + c] * 2 + src[k + c - 3] + src[k + c + 3] + src[k + c - GN * 3] + src[k + c + GN * 3];
      const L = Math.hypot(...v) || 1;
      for (let c = 0; c < 3; c++) n.array[k + c] = v[c] / L;
    }
  }
  // цвет вершины: r — яркость (внизу стен и под сводом темнее), g — может ли расти мох
  for (let k = 0; k < GN * GN; k++) {
    const y = pos[k * 3 + 1], r = Math.hypot(pos[k * 3], pos[k * 3 + 2]);
    if (down) continue;
    const d = lakeD(pos[k * 3], pos[k * 3 + 2]);   // b — песок у озера и на его дне
    col.set([(1 - 0.25 * sm(250, R, r)) * (1 - 0.35 * sm(0, 12, -d)), (1 - 0.55 * sm(100, 160, y)) * sm(0, 3.5, d), 1 - sm(0, 3.5, d)], k * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return toWorld(g);
}

// seed — раскладка камней: другое число даёт другие горы при тех же дорогах и находках
export function generateUnderworld(seed = 808) {
  const t0 = performance.now(), Rn = rng(seed);
  FL = new Float32Array(GN * GN); CE = new Float32Array(GN * GN);
  buildGrids();
  RT = new Float32Array(RN * RN).fill(-200);
  spans = { id: [], lo: [], hi: [], next: [], head: new Int32Array(RN * RN).fill(-1) };
  // ход наверх чуть выше последней точки дороги на гору
  const ends = ROADS.filter((r) => r.hill).map((r) => r.line.at(-1));
  for (const E of EXITS) E.y = 6 + Math.max(...ends.filter((q) => Math.abs(angD(Math.atan2(q[2], q[0]), E.th)) < 0.2).map((q) => q[1]));
  const P = pileMountains(Rn);
  const parts = [];
  function pack(kind, g) {
    g.computeBoundingSphere();
    const sphere = g.boundingSphere;
    const attrs = Object.fromEntries(Object.entries(g.attributes).map(([k,a]) => [k,a.array]));
    parts.push({ kind, attrs, index: g.index?.array, center: sphere.center.toArray(), radius: sphere.radius });
  }
  // Пол и свод раньше рисовались целиком даже с видом прямо в землю.
  // Считаем нормали один раз до разрезания, чтобы стыки не были видны.
  function packGrid(kind, grid, side = 4) {
    const cells = Math.ceil((GN-1)/side);
    const tiles = Array.from({length:side*side},()=>[]);
    const ix=grid.index.array;
    for (let i=0;i<ix.length;i+=6) {
      const a=ix[i], x=a%GN, z=Math.floor(a/GN);
      const list=tiles[Math.floor(z/cells)*side+Math.floor(x/cells)];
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
      const x=(k%side)*cells, z=Math.floor(k/side)*cells;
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
      pack(kind,tile);
    });
  }
  // Горы и листва — «россыпь» отдельных треугольников по всей долине. Одним куском они рисовались целиком
  // (350 тыс. треугольников), куда ни смотри. Режем на квадраты: видеокарта берёт только те, что в кадре.
  function packSoup(kind, g, side = 6) {
    const p = g.attributes.position.array, size = 2 * EXT / side, tiles = Array.from({ length: side * side }, () => []);
    const cell = (v, c) => Math.max(0, Math.min(side - 1, Math.floor((v - c + EXT) / size)));
    for (let i = 0; i < p.length; i += 9) {
      const x = (p[i] + p[i + 3] + p[i + 6]) / 3, z = (p[i + 2] + p[i + 5] + p[i + 8]) / 3;
      tiles[cell(z, UW.CZ) * side + cell(x, UW.CX)].push(i);
    }
    for (const list of tiles) {
      if (!list.length) continue;
      const tile = new THREE.BufferGeometry();
      for (const [name, attr] of Object.entries(g.attributes)) {
        const data = new Float32Array(list.length * 9);
        list.forEach((i, k) => data.set(attr.array.subarray(i, i + 9), k * 9));
        tile.setAttribute(name, new THREE.BufferAttribute(data, 3));
      }
      pack(kind, weld(tile));
    }
  }
  findMouths();
  { const grid = gridGeo(FL, false, true); packGrid('floor', grid); if (mouths.size) pack('floor', weld(mouthPatch(grid))); }
  packGrid('ceil', gridGeo(CE, true, false));
  // плиты гор: одна сетка (в мир), их верх — в карту столкновений
  let n = 0; for (const g of P.geos) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), smooth = new Float32Array(n * 3); let o = 0;
  for (const g of P.geos) { smooth.set(g.userData.smooth, o * 3); pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3); o += g.attributes.position.count; }
  const dark = occlusion(pos, nor, n);
  spans = lane = null;
  const col = new Float32Array(n * 3);
  for (let i = 0, r = 0, left = P.rocks[0].n, tone = 1; i < n; i++) {
    while (left === 0) { left = P.rocks[++r].n; tone = 0.86 + 0.26 * ((r * 0.618) % 1); }   // камни чуть разные по цвету
    left--;
    const under = (0.5 + 0.5 * sm(-0.7, 0.05, smooth[i * 3 + 1])) * tone * dark[i], dim = 1 - 0.2 * sm(250, R, Math.hypot(pos[i * 3], pos[i * 3 + 2]));
    const river = P.rocks[r].river;   // b — гладкий камень у озера: мох на нём пятнами, на гальке его нет
    col.set(river === undefined ? [under * dim, 1, 0] : [under * 1.12, river, 1], i * 3);
  }
  const rg = new THREE.BufferGeometry();
  rg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); rg.setAttribute('normal', new THREE.BufferAttribute(smooth, 3)); rg.setAttribute('color', new THREE.BufferAttribute(col, 3));
  packSoup('rock', toWorld(rg));
  // листья на макушках камней и кусты по лугу
  const lv = [];
  for (let i = 0; i < n; i += 3) {
    if (nor[i * 3 + 1] < 0.75 || Rn() > (LITE ? 0.0018 : 0.0045)) continue;
    const c = 2 + Math.floor(Rn() * 5);
    for (let k = 0; k < c; k++) fern(Rn, pos[i * 3] + (Rn() - 0.5) * 7, pos[i * 3 + 1] - 0.3, pos[i * 3 + 2] + (Rn() - 0.5) * 7, 1.6 + Rn() * 3, lv);
  }
  for (let k = 0; k < (LITE ? 700 : 1500); k++) {
    const x = (Rn() * 2 - 1) * R, z = (Rn() * 2 - 1) * R, y = gridH(FL, x, z);
    if (Math.hypot(x,z)<47 || lakeD(x, z) < 1.5 || y === null || y > 60 || Math.hypot(x, z) > R - 40 || fbm2(x * 0.01, z * 0.01 + 33, 2) < 0.05) continue;
    fern(Rn, x, y - 0.1, z, 1 + Rn() * 1.6, lv);
  }
  { const g = new THREE.BufferGeometry(), lp = new Float32Array(lv), nn = new Float32Array(lv.length), lc = new Float32Array(lv.length);
    for (let i = 1; i < nn.length; i += 3) nn[i] = 1;
    for (let i = 0; i < lv.length / 3; i++) { const t = (i % 15) / 15, v = 0.8 + 0.4 * (((i / 30 | 0) * 2654435761 >>> 0) % 997) / 997; lc.set([(0.09 + 0.08 * t) * v, (0.27 + 0.14 * t) * v, (0.07 + 0.04 * t) * v], i * 3); }
    g.setAttribute('position', new THREE.BufferAttribute(lp, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nn, 3)); g.setAttribute('color', new THREE.BufferAttribute(lc, 3));
    packSoup('leaf', toWorld(g)); }
  { const L = lakePlants((x, z) => gridH(FL, x, z)), g = new THREE.BufferGeometry(), up = new Float32Array(L.pos.length);
    for (let i = 1; i < up.length; i += 3) up[i] = 1;
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(L.pos), 3)); g.setAttribute('normal', new THREE.BufferAttribute(up, 3)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(L.col), 3));
    pack('leaf', toWorld(g)); }
  UW.stats = { ms: Math.round(performance.now() - t0), rocks: P.rocks.length, tris: Math.round(n / 3), leaves: Math.round(lv.length / 9) };
  return { parts, FL, CE, RT, SOLID, shade: bakeShade(), reach: floodReach(), alps: P.alps.filter((o) => o.kind === 'span' || o.kind === 'pillar'), hangs: P.alps.hangs, stats: UW.stats };
}

// В основном потоке подключаем только готовые массивы и материалы сцены.
export function buildUnderworld(scene, data = generateUnderworld()) {
  ({ FL, CE, RT, SOLID, reach } = data);
  setShade(data.shade);
  group = new THREE.Group(); group.name = 'underworld';
  const materials = new Map();
  for (const {kind, attrs, index, center, radius} of data.parts) {
    if (!materials.has(kind)) materials.set(kind, uwMaterial(kind));
    const g = new THREE.BufferGeometry();
    for (const [k,a] of Object.entries(attrs)) g.setAttribute(k, new THREE.BufferAttribute(a, 3));
    if (index) g.setIndex(new THREE.BufferAttribute(index, 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3().fromArray(center), radius);
    const m = new THREE.Mesh(g, materials.get(kind)); m.userData.kind = kind; group.add(m);
  }
  group.add(lakeWater((x, z) => gridH(FL, x, z), [UW.CX, UW.Y0, UW.CZ]));
  beamGroup = buildBeam(); group.add(beamGroup);
  for (const m of group.children) { m.layers.set(1); m.frustumCulled = true; }
  beamGroup.traverse((m) => m.layers.set(1));
  group.traverse(m=>m.layers.enable(VALLEY_LAYER));
  group.visible = false;
  scene.add(group);
  UW.ready = true;
  UW.balcony = [UW.CX - wallR(ENTRY_TH) + 36, UW.Y0 + BAL_Y, UW.CZ];
  UW.beam = [UW.CX, UW.Y0 + gridH(FL, 0, 0), UW.CZ];
  UW.stats = data.stats; UW.alps = data.alps; UW.hangs = data.hangs;
  return UW.stats;
}

function buildBeam() {
  const g0 = new THREE.Group(), bot = gridH(FL, 0, 0) - 2, top = ceilL(0, 0) + 5, h = top - bot;
  // core — непрозрачный бело-золотой столб с бегущими вверх струями, остальное — сияние вокруг него.
  const mk = (r, op, col, core) => {
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: core ? THREE.FrontSide : THREE.DoubleSide,
      blending: core ? THREE.NormalBlending : THREE.AdditiveBlending,
      uniforms: { uC: { value: new THREE.Color(col) }, uO: { value: op }, uTime: U.uTime },
      vertexShader: 'varying vec2 vU; varying vec3 vN; varying vec3 vV; void main(){ vU = uv; vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position,1.0); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
      fragmentShader: `uniform vec3 uC; uniform float uO, uTime; varying vec2 vU; varying vec3 vN; varying vec3 vV;
        void main(){
          float f = abs(dot(normalize(vN), normalize(vV)));
          ${core ? `
          float a = vU.x * 6.2832, y = vU.y * 60.0;
          float flow = sin(a * 5.0 + y * 0.6 - uTime * 2.6) * sin(a * 3.0 - y * 0.35 - uTime * 1.7) + 0.5 * sin(a * 11.0 + y * 0.2 - uTime * 4.0);
          vec3 c = mix(uC, vec3(1.0, 0.985, 0.9), smoothstep(0.12, 0.6, f + flow * 0.05));
          gl_FragColor = vec4(c, uO * smoothstep(0.0, 0.3, f));` : `
          gl_FragColor = vec4(uC * f * f * uO * (0.75 + 0.25 * vU.y), 1.0);`}
        }` });
    const me = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 48, 1, true), m);
    me.position.set(UW.CX + BEAM.x, UW.Y0 + bot + h / 2, UW.CZ + BEAM.z); me.renderOrder = core ? 6 : 5; g0.add(me);
  };
  mk(BEAM.r, 0.97, 0xffc65c, true); mk(6.6, 0.3, 0xffdf8f); mk(9.5, 0.15, 0xffce78); mk(14.5, 0.075, 0xffc070);
  return g0;
}

// ---- карта тени (1 — светло): скалы и края террас отбрасывают мягкую тень, у подножий темнее ----
// Считается вместе с долиной (в воркере), кроны деревьев добавляются при входе (valley-trees.js).
const SN = 512, SUN = [0.54 / 0.77, -0.34 / 0.77];
let shade = null, shadeTex = null;
function bakeShade() {
  const out = new Uint8Array(SN * SN), cell = (2 * EXT) / SN, H = new Float32Array(SN * SN);
  for (let j = 0; j < SN; j++) for (let i = 0; i < SN; i++) {
    const x = -EXT + (i + 0.5) * cell, z = -EXT + (j + 0.5) * cell;
    H[j * SN + i] = Math.max(gridH(FL, x, z) ?? 0, rockTop(x, z), lakeD(x, z) < 0 ? LAKE.y : -1e9);
  }
  const at = (i, j) => H[Math.min(SN - 1, Math.max(0, Math.round(j))) * SN + Math.min(SN - 1, Math.max(0, Math.round(i)))];
  for (let j = 0; j < SN; j++) for (let i = 0; i < SN; i++) {
    const h = H[j * SN + i];
    let k = 1;
    // Дальние тени короче настоящих: внизу должно оставаться светло.
    for (let h1 = 3; h1 < 62; h1 *= 1.45) k = Math.min(k, 1 - (at(i + (SUN[0] * h1) / cell, j + (SUN[1] * h1) / cell) - h - h1) / (2 + h1 * 0.35));
    let wall = 0;
    for (const [a, b] of [[2, 0], [-2, 0], [0, 2], [0, -2]]) wall += Math.min(8, Math.max(0, at(i + a, j + b) - h));
    out[j * SN + i] = 255 * Math.max(0.12, Math.min(1, k)) * (1 - 0.022 * wall);
  }
  return out;
}
function setShade(data) {
  shade = data;
  shadeTex = new THREE.DataTexture(shade, SN, SN, THREE.RedFormat);
  shadeTex.magFilter = shadeTex.minFilter = THREE.LinearFilter;
  shadeTex.unpackAlignment = 1;
  shadeTex.needsUpdate = true;
  U.uVShade.value = shadeTex;
}
// пятно тени от кроны в мировой точке: up — высота кроны над полом, тень сдвинута от солнца
export function stampShade(x, z, radius, up, power) {
  const cell = (2 * EXT) / SN, reach = Math.min(up, 26);
  const u = (x - UW.CX - SUN[0] * reach + EXT) / cell - 0.5, v = (z - UW.CZ - SUN[1] * reach + EXT) / cell - 0.5, r = radius / cell;
  for (let j = Math.max(0, Math.ceil(v - r)); j <= Math.min(SN - 1, v + r); j++)
    for (let i = Math.max(0, Math.ceil(u - r)); i <= Math.min(SN - 1, u + r); i++) {
      const k = j * SN + i, d = Math.hypot(i - u, j - v) / r;
      shade[k] = Math.max(Math.min(shade[k], 70), shade[k] * (1 - power * (1 - sm(0.35, 1, d))));
    }
}
export function commitShade() { shadeTex.needsUpdate = true; }

// ---- карта травы долины: та же трава-ковёр, что наверху (flora.js buildGrass), но по полу долины ----
// RGBA half: r — высота пола ОТ уровня долины (Y0; в half-float мировые −526 м огрубились бы до полуметра),
// g — густота: трава на пологом полу, не на камнях гор, не у луча и не под низким сводом.
// Ячейка ≈ 2 м, центры ячеек — как у LinearFilter текстуры (−EXT + (i + 0.5)·cell).
// ms — сколько можно считать за этот вызов: карта большая, и целиком она давала рывок. null — ещё не готова
let grassJob = null;
export function valleyGrassMap(ms = Infinity) {
  if (!UW.ready) return null;
  if (UW.grassTex) return UW.grassTex;
  grassJob ||= grassRows();
  for (const end = performance.now() + ms; ;) {
    const { done, value } = grassJob.next();
    if (done) { grassJob = null; return value; }
    if (performance.now() >= end) return null;
  }
}
function* grassRows() {
  const N = 512, cell = (2 * EXT) / N, data = new Uint16Array(N * N * 4), half = THREE.DataUtils.toHalfFloat;
  for (let j = 0; j < N; j++, yield) for (let i = 0; i < N; i++) {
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
      if (Math.max(Math.abs(x), Math.abs(z)) < 34) d = 0;   // под храмом травы нет
      d *= sm(1.5, 4, lakeD(x, z));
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
  const g = gridH(FL, lx, lz), c = gridH(CE, lx, lz);
  const f = onRocks(lx, lz, ly, g);
  if (c !== null && f >= c - 1.4) return null;                    // внутри скалы стены/свода
  if (f <= ly + 3) return UW.Y0 + f;                               // шаг или уступ — залезть
  // камень выше: если точка над полом и под камнем (навес) — считаем стеной
  return null;
}
// вне локации падать дальше нельзя: ниже луга — возврат на уступ
export const UW_FALL_Y = UW.Y0 - 40;

// ---- каждый кадр: видна ли локация, туман и свет ----
const _v = new THREE.Vector3();
const PEEK_X = -92;   // западнее изгиб хода закрывает долину целиком: её не рисуем
export function uwTick(cam) {
  if (!group) return false;
  const inside = uwInside(cam.x, cam.z, cam.y);
  const near = cam.y < -300 && cam.x > PEEK_X && Math.abs(cam.z - UW.CZ) < EXT + 60 && cam.x < UW.CX + EXT + 60;
  group.visible = near;
  U.uFin.value.z = near ? 1 : 0;
  if (U.uUW) U.uUW.value.set(UW.CX, UW.CZ, EXT * Math.SQRT2, inside ? 1 : 0);   // до углов карты: щель у свода видна издалека
  return inside;
}
// Для свай нужна истинная высота, без ограничения на высоту шага в uwSpace.
export function uwGround(x, z) {
  const u = x-UW.CX, v = z-UW.CZ;
  if (!UW.ready || x < JX || Math.hypot(u,v)>R) return null;
  return UW.Y0 + onRocks(u, v, 1e4, gridH(FL,u,v));
}
export function meadow(x,z) {
  const lx=x-UW.CX, lz=z-UW.CZ, r=Math.hypot(lx,lz);
  if (x<JX+6 || r<80 || r>145 || lakeD(lx,lz)<3) return false;
  // Продолжение трёх дорожек к пандусам. Площадка прибытия у восточной поляны.
  return !onRamp(x,z,6) && Math.hypot(lx-100,lz)>6;
}
// Уровень воды в озере (мир) или undefined
export const lakeLevel = (x, z) => lakeD(x - UW.CX, z - UW.CZ) < 0.5 ? UW.Y0 + LAKE.y : undefined;
export const nearLake = (x, z, pad = 0) => lakeD(x - UW.CX, z - UW.CZ) < pad;
export function onRamp(x,z,half) {
  const lx=x-UW.CX, lz=z-UW.CZ, r=Math.hypot(lx,lz), angle=Math.atan2(lz,lx)-(r-150)*.004;
  return [.9,3,5.1].some(a=>Math.abs(angD(angle,a))*r < half);
}
// в долине, не внутри скалы и не в проходах пещеры
export function uwOpen(x, z, y) {
  const g = uwGround(x, z);
  return g !== null && uwInside(x, z, y + 3) && y >= g - 1 && !slotAt(x - UW.CX, z - UW.CZ);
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
// для проверок: нижний слой, по которому можно пройти (под аркой — её пол)
export function uwWalk(x, z) {
  const u = x - UW.CX, v = z - UW.CZ, f = gridH(FL, u, v) ?? -200;
  return UW.Y0 + onRocks(u, v, f, f);
}
// Земля долины без камней на ней (мир)
export const uwFloor = (x, z) => { const h = UW.ready ? gridH(FL, x - UW.CX, z - UW.CZ) : null; return h === null ? null : UW.Y0 + h; };
