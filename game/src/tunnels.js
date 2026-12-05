import * as THREE from '../vendor/three.min.js';
import { TUNNELS, tunLocal, tunFloor, tunRoof, tunC, tunHW, tunH, heightAt, meshHeightAt, rockMat, GROT_W } from './terrain.js';
import { STONEAPI } from './descent.js';
import { chunkMesh } from './chunks.js';
import { fbm, mulberry32, SEED, smoothstep } from './noise.js';

// Два больших туннеля из шахты у самого дна (описание и физика пола у входа — terrain.js TUNNELS / terrainAt).
// Рисуем только устье: стену шахты у входа заново, с аркой (кусок сетки рельефа там вырезан), и первые
// метры хода — каменную трубу (TUBE_L). Дальше ход — уже пещера нашего вида (cave.js, minegen/cave2.js):
// поле пещеры в этих метрах повторяет сечение трубы, и стык не виден.
const TUBE_L = 6.6;   // чуть дальше, чем cave.js TUBE_T: куски пещеры и трубы заходят друг на друга

const TAU = Math.PI * 2;
const at = (T, t, w) => [T.x + T.dx * t + T.nx * w, T.z + T.dz * t + T.nz * w];
function meshFrom(pos, idx, scene) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const ng = g.toNonIndexed();
  ng.setAttribute('aB', new THREE.Float32BufferAttribute(new Float32Array(ng.attributes.position.count * 2), 2));
  const m = chunkMesh(ng, rockMat);
  scene.add(m);
  return m;
}

// точка хода: t вдоль, u — поперёк от середины хода (она петляет)
const atU = (T, t, u) => at(T, t, tunC(T, t) + u);
// ниши в стенах: у каждого хода свои (t, сторона, высота над полом)
function niches(T, rnd) {
  const out = [];
  for (let t = 8 + rnd() * 6; t < T.L - 6; t += 9 + rnd() * 9) out.push({ t, sd: rnd() < 0.5 ? -1 : 1, y: 1.3 + rnd() * 1.5, h: 1.8 + rnd() * 1.6, l: 2 + rnd() * 2, d: 1.6 + rnd() * 1.2 });
  return out;
}
// сдвиг стены внутрь хода (+) или в скалу (−) в точке (t, a): выступы и уступы, трещины, ниши
function wallShift(T, t, a, yUp, N) {
  const n1 = fbm(t * 0.3 + T.seed * 13, a * 2.2 + 4, 2);
  const rid = 1 - Math.abs(fbm(t * 0.16 + T.seed * 3, a * 3.1 + 1, 2));          // гребни: выступы и карнизы
  let d = 0.35 + 0.3 * n1 + 0.65 * rid * rid * rid;
  const cr = 1 - Math.abs(fbm(t * 0.75 + T.seed * 7, a * 0.9 - 2, 2));            // узкие трещины
  d -= 0.9 * smoothstep(0.86, 0.97, cr);
  for (const q of N) {                                                         // ниша: углубление в скалу
    const side = q.sd > 0 ? a < 1.2 : a > Math.PI - 1.2;
    if (!side) continue;
    const kt = 1 - smoothstep(q.l * 0.5, q.l * 0.5 + 1.2, Math.abs(t - q.t)), ky = 1 - smoothstep(q.h * 0.5, q.h * 0.5 + 0.8, Math.abs(yUp - q.y - q.h * 0.5));
    d -= q.d * kt * ky;
  }
  return Math.min(1.25, d);
}

// пол трубы в точке (t, u): у входа чуть ниже пола хода — там поверх него ещё лежит пол шахты (сетка рельефа),
// и никогда не выше травы: земля у входа местами ниже F0, и пол трубы торчал над ней плитой с тёмной
// кромкой («юбкой») и мерцал с травой. На самом пороге (t = 0) — ровно трава, без ступеньки
function floorY(T, t, c, u) {
  const [x, z] = atU(T, t, u);
  return Math.min(tunFloor(T, t, c + u) - 0.1 * (1 - smoothstep(2, 5, t)), meshHeightAt(x, z) - 0.15 * Math.min(1, t / 0.3));
}
// ход: кольца поперёк через 0.7 м; сечение — свод (почти отвесные стены, верх; в провалах — высокая щель) и пол
function tube(T, rnd, scene) {
  const KA = 30, KF = 12, DT = 0.7, LT = TUBE_L, NT = Math.ceil(LT / DT) + 1;
  const N = niches(T, rnd);
  const pos = [], idx = [];
  const ring = [];
  for (let i = 0; i < NT; i++) {
    const t = Math.min(LT, i * DT), c = tunC(T, t), hw = tunHW(T, t), H = tunH(T, t), f0 = tunFloor(T, t, c);
    // у самого входа стены спокойнее (стык со стеной шахты), к концу трубы — ровно по сечению хода: там стык с пещерой (cave.js)
    const kM = (0.8 + 0.2 * smoothstep(1, 6, t)) * (1 - smoothstep(3.5, 6, t));   // грот: у входа стены неровные сразу
    const r = [];
    // свод: a = 0 (правый низ) … π (левый низ)
    for (let k = 0; k <= KA; k++) {
      const a = (k / KA) * Math.PI, ca = Math.cos(a), sa = Math.sin(a);
      let u = hw * Math.sign(ca) * Math.pow(Math.abs(ca), 0.25);
      let y = floorY(T, t, c, u) + H * sa;
      // сдвиг — к оси хода (внутрь) или в скалу; у пола сходит на нет
      const d = wallShift(T, t, a, y - f0, N) * kM * Math.min(1, sa * 4);
      const cx = -u, cy = Math.min(H, 10) * 0.45 - (y - f0), cl = Math.hypot(cx, cy) || 1;
      u += (cx / cl) * d; y += (cy / cl) * d;
      const [x, z] = atU(T, t, u);
      r.push(pos.length / 3); pos.push(x, y, z);
    }
    // пол: от левой стены к правой (между краями свода)
    for (let k = 1; k < KF; k++) {
      const u = -hw + (2 * hw * k) / KF, [x, z] = atU(T, t, u), y = floorY(T, t, c, u);
      r.push(pos.length / 3); pos.push(x, y, z);
    }
    ring.push(r);
  }
  const n = ring[0].length;
  const air = (v) => heightAt(pos[v * 3], pos[v * 3 + 2]) < pos[v * 3 + 1] - 0.1;   // точка снаружи скалы (в шахте)
  for (let i = 0; i + 1 < NT; i++) {
    for (let k = 0; k < n; k++) {
      const a = ring[i][k], b = ring[i][(k + 1) % n], c = ring[i + 1][k], d = ring[i + 1][(k + 1) % n];
      const floor = k >= KA;          // пол рисуем весь, свод — только там, где он в толще скалы (без «козырька»)
      if (!floor && air(a) && air(b) && air(c) && air(d)) continue;
      idx.push(a, b, c, b, d, c);
    }
  }
  // «юбка» у входа: от края пола хода вниз на 1.5 м — пол шахты перед входом местами чуть ниже, и щели под краем не видно
  const R0 = ring[0], sk = [];
  for (let k = KA; k <= n; k++) { const v = R0[k % n]; sk.push(pos.length / 3); pos.push(pos[v * 3], pos[v * 3 + 1] - 1.5, pos[v * 3 + 2]); }
  for (let k = KA, j = 0; k < n; k++, j++) { const a = R0[k], b = R0[(k + 1) % n]; idx.push(a, sk[j], b, b, sk[j], sk[j + 1]); }
  // «воротник» на конце трубы: край сечения отогнут наружу (пол — вниз) на 1.2 м. Пол пещеры за трубой
  // местами ниже пола трубы, и из пещеры, глядя на выход, была видна чёрная щель под краем
  const RE = ring[NT - 1], fl = [];
  const tE = Math.min(LT, (NT - 1) * DT), cE = tunC(T, tE), fE = tunFloor(T, tE, cE), HE = Math.min(tunH(T, tE), 10);
  for (let k = 0; k < n; k++) {
    const v = RE[k], x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2];
    const [, w] = tunLocal(T, x, z), u = w - cE, floor = k > KA;
    let ou = floor ? 0 : u, oy = floor ? -1 : y - (fE + HE * 0.45);
    const ol = Math.hypot(ou, oy) || 1; ou = (ou / ol) * 1.2; oy = (oy / ol) * 1.2;
    const [x2, z2] = atU(T, tE, u + ou);
    fl.push(pos.length / 3); pos.push(x2, y + oy, z2);
  }
  for (let k = 0; k < n; k++) { const a = RE[k], b = RE[(k + 1) % n], c = fl[k], d = fl[(k + 1) % n]; idx.push(a, b, c, b, d, c, a, c, b, b, c, d); }
  return meshFrom(pos, idx, scene);
}

// стена шахты у входа: тот же профиль, что у сетки рельефа (стыки совпадают), но мельче и с аркой
function mouthWall(T, scene) {
  const b = T.band, SUB = 2, M = 80, MD = 60;   // MD точек — на нижние 30 м профиля (пол и арка), остальные — на стену выше
  const pos = [], idx = [], grid = [];
  const nTh = b.n * SUB;
  for (let i = 0; i <= nTh; i++) {
    const th = ((b.c0 + i / SUB) / b.cols) * TAU, c = Math.cos(th), s = Math.sin(th);
    // профиль стены вдоль радиуса и его длина
    const pr = [];
    let len = 0, px = 0, py = 0;
    for (let r = b.rA; r <= b.rB + 1e-6; r += 0.1) {
      const y = meshHeightAt(c * r, s * r);
      if (pr.length) len += Math.hypot(r - px, y - py);
      pr.push([r, y, len]); px = r; py = y;
    }
    const col = [];
    let q = 0;
    for (let j = 0; j <= M; j++) {
      const Ld = Math.min(len * 0.5, 30), L = j <= MD ? (Ld * j) / MD : Ld + ((len - Ld) * (j - MD)) / (M - MD);
      while (q < pr.length - 2 && pr[q + 1][2] < L) q++;
      const p0 = pr[q], p1 = pr[q + 1], f = p1[2] > p0[2] ? (L - p0[2]) / (p1[2] - p0[2]) : 0;
      const r = p0[0] + (p1[0] - p0[0]) * f, y = p0[1] + (p1[1] - p0[1]) * f;
      col.push(pos.length / 3); pos.push(c * r, y, s * r);
    }
    grid.push(col);
  }
  const hole = (v) => {
    const x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2];
    const [t, w] = tunLocal(T, x, z);
    if (t < 0.3 || t > T.L) return false;   // перед входом стену шахты не трогаем; край заходит за порог на 0.3 м — стык со стенами грота без щели
    // вырез чуть меньше сечения хода: край стены заходит на свод, и щёлок по краю арки нет
    const u = Math.abs(w - tunC(T, t)), hw = tunHW(T, t);
    // пол в проёме тоже вырезаем: его рисует труба (тем же камнем). Раньше здесь оставалась полоска у подножия
    // стены — наклонная «ступенька» поперёк арки с тёмным краем и зубцами
    // трава заходит в грот неровным языком (1–3 м от порога), под ней — пол пещеры чуть ниже
    if (y < tunFloor(T, t, w) + 0.5 && t < 1 + 2 * Math.max(0, fbm(w * 0.35 + T.seed * 5, 1.3, 2) + 0.5)) return false;
    // стены грота у входа неровные (выступы внутрь до 1.1 м, cave.js) — край стены шахты заходит на них с запасом
    return u < hw - 2.0 && y < tunRoof(T, t, tunC(T, t) + Math.min(u, hw)) - 1.5;
  };
  for (let i = 0; i < nTh; i++) for (let j = 0; j < M; j++) {
    const a = grid[i][j], bb = grid[i + 1][j], c = grid[i][j + 1], d = grid[i + 1][j + 1];
    if (hole(a) + hole(bb) + hole(c) + hole(d) >= 2) continue;   // у порога под краем травы — пол грота (чуть ниже)
    idx.push(a, bb, c, bb, d, c);
  }
  // нормали — в шахту: если вышли наружу, перевернём
  const m = meshFrom(pos, idx, scene);
  const P = m.geometry.attributes.position.array, N = m.geometry.attributes.normal.array;
  let dot = 0;
  for (let v = 0; v < P.length; v += 3) dot += -(P[v] * N[v] + P[v + 2] * N[v + 2]);
  if (dot < 0) {
    for (let v = 0; v < N.length; v++) N[v] = -N[v];
    for (let v = 0; v < P.length; v += 9) for (let k = 0; k < 3; k++) { const t = P[v + 3 + k]; P[v + 3 + k] = P[v + 6 + k]; P[v + 6 + k] = t; const u = N[v + 3 + k]; N[v + 3 + k] = N[v + 6 + k]; N[v + 6 + k] = u; }
  }
  return m;
}

export const TUN_LIGHTS = [];   // фонарей в туннелях больше нет: дальше устья — тёмная пещера (cave.js)

// глыбы карты, убранные туннелями: мостики и фонари берут их в расчёт (порядок выбора — как раньше), но к ним не строят
export const TUN_GONE = [];

export function buildTunnels(scene) {
  const rnd = mulberry32(SEED + 5113);
  const stats = [];
  for (const T of TUNNELS) {
    // глыбы карты, стоящие прямо перед входом и в проходе, убираем, чтобы арку было видно от озера.
    // Глыбы, поставленные в редакторе (kind 'built'), не трогаем — кроме низких у самого пола в проходе.
    let gone = 0;
    for (const s of STONEAPI.all()) {
      const sp = s.spec, R = Math.max(sp.A, sp.B) * (sp.hs ?? 1);
      if (R > 20 || sp.y < T.F0 + 0.5 || sp.y - (sp.T || 3) > T.F0 + 12) continue;
      const [t, w] = tunLocal(T, sp.x, sp.z);
      const low = sp.y < T.F0 + 4;
      const inMouth = t > -7 - R * 0.5 && t < 2 + R * 0.5 && Math.abs(w) < T.hw * (1 + GROT_W) - 1.5 + R * 0.5 && low;
      const inView = sp.kind !== 'built' && t > -12 - R && t < 1 + R && Math.abs(w) - R * 0.8 < 5.5 + T.hw * GROT_W;
      if (inMouth || inView) { TUN_GONE.push(s); STONEAPI.remove(s.id); gone++; }
    }
    // грот: дальше грибов у входа — слабые бирюзовые отсветы по стенам, к 25 м гаснут совсем
    [[10, 1, 0.45], [16, -1, 0.32], [23, 1, 0.2]].forEach(([t, sd, k]) => {
      const w = tunC(T, t) + sd * (tunHW(T, t) - 1.5);
      TUN_LIGHTS.push({ x: T.x + T.dx * t + T.nx * w, y: tunFloor(T, t, w) - 1.2 - t * 0.12, z: T.z + T.dz * t + T.nz * w, r: 6, k, col: [0.3, 0.85, 0.85] });
    });
    const meshes = [mouthWall(T, scene)];   // сам ход от порога рисует пещера (cave.js: грот)
    for (const m of meshes) m.userData.tunnel = true;
    stats.push({ gone, meshes: meshes.length, tris: meshes.reduce((q, m) => q + m.geometry.attributes.position.count / 3, 0) });
  }
  buildTunnels.stats = stats;
  return stats;
}
