import * as THREE from '../vendor/three.min.js';
import { fbm, smoothstep, clamp, hash2 } from './noise.js';
import { U, mat, LITE } from './shaders.js';
import * as LIFT from './lift-plan.js';

const TAU = Math.PI * 2;

// Форма мира. Сейчас это луг, три пандуса вниз и первое кольцо-терраса,
// за которым обрыв в туман. Следующие кольца добавим позже.
export const W = {
  R: 96,        // радиус края провала
  PITCH: 10,    // шаг уступов по радиусу
  DROP: 13,     // высота одной стены
  ARMS: 3,      // сколько спиральных пандусов
  HOLE: 70,     // край первого кольца: отсюда гигантская стена вниз
  LOW: 48,      // глубина нижнего уступа под стеной
  DEEP: 125,    // и ещё столько вниз — дно шахты (новая локация с озером)
  PIT: 60,      // радиус шахты, уходящей в бездну
  SHELF: [4.55, 1.68], // карниз-спуск по стене: начальный угол и длина дуги (рад)
  MEADOW: 205,  // где луг переходит в горы
  OUTER: 340,   // край мира
  EXT: 232,     // половина стороны квадрата, покрытого текстурами высот/теней
  STREAMS: [2.155, 4.25], // углы, под которыми текут ручьи (сразу за началом пандусов)
  SRC_R: 213,   // радиус чаши под водопадом-истоком у подножия гор
  CRAG: { th: 0.42, r: 141, top: 24, w: 6.5 }, // утёс-смотровая у лагеря: на него лезут по стене
};
// Озеро на дне шахты: сюда стекают водопады с кольца. Глубина берега — со всех сторон камни.
export const LAKE = { x: 0, z: 0, r: 33, level: -(W.LOW + W.DEEP) - 2.0 };
// Два больших туннеля из шахты у самого дна: вход-арка в стене, дальше ход идёт вперёд (от шахты) и полого
// уходит вниз. Рельеф — карта высот без потолков, поэтому туннель — «пустота под скалой»: внутри него земля —
// пол туннеля (terrainAt), а стены и свод у устья рисует tunnels.js; дальше устья ход — пещера (cave.js). Туннели смотрят в разные стороны.
// th — угол на стене шахты, L — длина хода, hw — полуширина у входа, H — высота свода у входа, drop — насколько уходит вниз.
// У каждого хода свой характер, чтобы они не были копиями: изгиб (bend: размах, частота, фаза), ширина и высота
// гуляют по-своему, провалы в потолке (chim: [t, высота, полуширина по t]), уступы пола (steps: [t, высота])
// и ямки с лужами (pools: [t, u, радиус]; u — поперёк от середины хода).
export const TUNNELS = [
  { th: 5.36, L: 72, hw: 6.5, H: 10, drop: 22, seed: 1.7, bend: [4.5, 0.085, 0.8], wv: 0.16, hv: 0.22,
    chim: [[29, 15, 4.5], [57, 11, 3.5]], steps: [[21, 0.35], [46, 0.3]], pools: [[14, -2.6, 1.9], [37, 2.8, 2.4], [51, -1.2, 1.7], [64, 2.2, 2.1]] },
  { th: 2.96, L: 66, hw: 6.5, H: 9, drop: 18, seed: 4.3, bend: [-3.5, 0.11, 2.1], wv: 0.2, hv: 0.3,
    chim: [[40, 19, 5.5]], steps: [[16, 0.3], [33, 0.4], [54, 0.3]], pools: [[11, 2.1, 2.2], [27, -3.0, 1.6], [45, 1.0, 2.5], [59, -2.0, 1.8]] },
].map((T, i) => {
  const c = Math.cos(T.th), s = Math.sin(T.th);
  return { ...T, dx: c, dz: s, nx: -s, nz: c, t0: 0, ready: false, i };   // ready: начало (x, z) и пол F0 — после сетки высот
});
// местные координаты: t — вдоль хода (0 — у подножия стены, растёт вглубь скалы), w — поперёк (от прямой оси)
export const tunLocal = (T, x, z) => [(x - T.x) * T.dx + (z - T.z) * T.dz, (x - T.x) * T.nx + (z - T.z) * T.nz];
// у входа (первые метры) ход ровно такой, как в стене шахты; дальше начинает петлять, сужаться и расширяться
const tunK = (t) => smoothstep(5, 14, t);
// середина хода (сдвиг поперёк от прямой оси), полуширина и высота свода в точке t
export const tunC = (T, t) => { const [A, f, ph] = T.bend; return A * (Math.sin(t * f + ph) - Math.sin(ph)) * tunK(t); };
// грот (05.12, выбор Андрюхи): у озера ход раструбом — у входа в 1.5 раза шире и в 1.45 выше, к 13 м — обычный ход
export const GROT_W = 0.5, GROT_H = 0.45, GROT_L = 13;
export const tunFlare = (t) => 1 - smoothstep(0, GROT_L, t);
const rawHW = (T, t) => T.hw * (1 + GROT_W * tunFlare(t)) * (1 + T.wv * tunK(t) * (0.65 * Math.sin(t * 0.13 + T.seed * 3) + 0.35 * fbm(t * 0.07 + T.seed, 2.5, 2)));
export const tunHW = (T, t) => {
  const k = t / STEP_W, i = Math.floor(k);
  if (i < 0 || i >= 4000 || !reliefDone) return rawHW(T, t);
  const a = T.hwA ||= Float64Array.from({ length: 4001 }, (_, n) => rawHW(T, n * STEP_W));   // гладкая: хватает таблицы
  return a[i] + (a[i + 1] - a[i]) * (k - i);
};
export const tunH = (T, t) => {
  let h = T.H * (1 + GROT_H * tunFlare(t)) * (1 + T.hv * tunK(t) * fbm(t * 0.09 + T.seed * 5, 7.1, 2));
  for (const [tc, hc, rc] of T.chim) h += hc * Math.exp(-(((t - tc) / rc) ** 2));   // провал в потолке: свод уходит высоко вверх
  return h;
};
// плавный уклон: первые метры ровно, дальше вниз с постоянным наклоном (без крутого места посередине)
const tunDrop = (T, t) => {
  const s = Math.max(0, t - 3), r = 7, d = s < r ? (s * s) / (2 * r) : s - r / 2;
  return (T.drop * d) / (T.L - 3 - r / 2);
};
// пол: уклон, неровности, невысокие уступы поперёк хода, ямки с лужами, к стенам чуть выше
const tunBase = (T, t, w) => {
  const u = w - tunC(T, t), k = tunK(t), hw = tunHW(T, t);
  let y = T.F0 - tunDrop(T, t) + fbm(t * 0.21 + T.th * 7, u * 0.21, 2) * 0.25 + Math.min(1, Math.abs(u) / hw) * 0.35;
  y += k * (fbm(t * 0.11 + T.seed * 9, u * 0.15 + 3, 3) * 0.55 + Math.max(0, fbm(t * 0.6 + T.seed, u * 0.6, 2)) * 0.18);   // кочки
  // The first two metres at the opening and the junction at the far end
  // share the original ground. Inside the mine, the path winds around a
  // continuous raised rib with a traversable shelf along its other side.
  const bank = 1 - Math.min(1, Math.abs(u/(.37*hw) - 1.20*Math.sin(t*.106+T.seed)));
  const lip = Math.min(1, Math.abs(u)*1.4/hw);
  y += k * (1 - smoothstep(T.L-12,T.L-2,t)) * (2.7*bank*bank + lip*.55);
  for (const [ts, hs] of T.steps) y -= hs * smoothstep(ts - 0.9, ts + 0.9, t);   // уступ вниз: пологий, пешком проходим и обратно вверх
  for (const [tp, up, rp] of T.pools) { const d = Math.hypot(t - tp, u - up); if (d < rp * 1.6) y -= 0.32 * (1 - smoothstep(rp * 0.5, rp * 1.6, d)); }
  return y;
};
// у входа пол хода плавно подхватывает пол шахты перед стеной (в этой же точке поперёк): ни порога, ни щели
// На пороге (t = 0) пол хода — ровно земля в этой точке: ни ступеньки, ни ямки. Раньше брали землю на 1.5–3 м
// перед входом, а у самого порога она местами на 0.2 м ниже — герой (на рельефе нет шага вверх) упирался в
// этот порог, как в невидимую стену. Если стена у этого края выступает до t = 0 — землю перед ней
const tunFront = (T, w) => {
  const hA = (t) => heightAt(T.x + T.dx * t + T.nx * w, T.z + T.dz * t + T.nz * w);
  const a = hA(0), b = hA(-1.5);
  return a < b + 0.6 ? a : b;
};
// Две поправки у порога зависят только от места поперёк хода и после сборки рельефа не меняются. Считать их для каждой
// точки дорого: у входа от озера камера щупает землю тысячи раз за кадр и тратила на телефоне 25 мс. Держим их в таблице
// с шагом 2 см, между узлами — прямая.
let reliefDone = false;   // рельеф собран: поправки можно запоминать
const WIDE = 24, STEP_W = 0.02, WN = WIDE / STEP_W;
function byWidth(T, key, w, fn) {
  const k = (w + WIDE / 2) / STEP_W, i = Math.floor(k);
  if (i < 0 || i >= WN || !reliefDone) return fn(T, w);
  const a = (T.byW ||= {})[key] ||= new Float64Array(WN + 1).fill(NaN);
  if (a[i] !== a[i]) a[i] = fn(T, i * STEP_W - WIDE / 2);
  if (a[i + 1] !== a[i + 1]) a[i + 1] = fn(T, (i + 1) * STEP_W - WIDE / 2);
  return a[i] + (a[i + 1] - a[i]) * (k - i);
}
const sill = (T, w) => tunFront(T, w) - tunBase(T, 0, w);
const dip = (T, w) => {
  let d = 0;
  for (const ts of DIP_T) d = Math.max(d, tunFloor(T, ts, w) - heightAt(T.x + T.dx * ts + T.nx * w, T.z + T.dz * ts + T.nz * w));
  return d;
};
export const tunFloor = (T, t, w) => {
  const b = tunBase(T, t, w);
  if (t >= 4) return b;
  return b + byWidth(T, 'sill', w, sill) * (1 - smoothstep(0, 4, Math.max(0, t)));
};
// свод: почти отвесные стены, плоский верх
export const tunRoof = (T, t, w, f = tunFloor(T, t, w)) => {
  const u = Math.abs(w - tunC(T, t)), hw = tunHW(T, t);
  return f + tunH(T, t) * Math.sqrt(Math.max(0, 1 - Math.pow(Math.min(1, u / hw), 4)));
};
// перед входом в туннель (подход от озера): тут большие грибы не растут, чтобы не закрывать арку
export function nearTunnelMouth(x, z, r = 0) {
  for (const T of TUNNELS) {
    if (!T.ready) continue;
    const [t, w] = tunLocal(T, x, z);
    if (t > -10 - r && t < 1 + r && Math.abs(w) < T.hw * (1 + GROT_W) + 2 + r) return true;
  }
  return false;
}
// Пол под ногами в устье. Раньше брали min(земля, пол хода): трава у порога местами на 0.2–0.3 м ниже пола хода,
// а у t ≈ 2–3 земля почти отвесно уходит вверх, к подножию стены шахты, — min скачком перескакивал с ямки
// на пол хода. Выходила невидимая ступенька поперёк всего входа, в которую герой упирался на бегу (на рельефе
// шага вверх нет). Теперь пол хода плавно опускается на самую глубокую ямку травы в этой полосе (бугор
// 0 → 1 → 0 по t), а сама земля в расчёт не идёт: пол непрерывный, ноги в ямках прячет трава.
const DIP_T = [0.5, 1, 1.5, 2, 2.5, 3];
function mouthFloor(T, t, w, f) {
  if (t >= 4.5) return f;
  return f - Math.min(byWidth(T, 'dip', w, dip), 0.45) * smoothstep(0, 1, t) * (1 - smoothstep(2.5, 4.5, t));
}
const TUN_PAD = 1.3, TUN_MOUTH = 7;   // физика упирается в стену чуть раньше, чем видна скала (стены неровные, выступы до 1.2 м)
// Земля под ногами на высоте y: внутри туннеля (в толще скалы, ниже свода) — его пол, иначе — обычный рельеф
export function terrainAt(x, z, y) {
  builtFloor = false;
  // метро лежит в тонком слое у −240 м, выше и ниже — только ствол подъёмника
  if (liftSpace && (y < -502 && y > -543 ? x > 290 && x < 715 && z > -300 && z < 60 : y < -199 && y > -257 ? x > -240 && x < 190 && z > -350 && z < 97 : x > 148 && x < 178 && z > -31 && z < -1)) {
    const height = liftSpace(x, z, y);
    if (height !== undefined) { builtFloor = height < 50; return height; }
  }
  if (sideFloor && y < -415) {
    const height = sideFloor(x, z, y);
    if (height !== undefined) return height;
  }
  // Долина луча — раньше всего остального: туннели выше −300 м, а рельеф над долиной ей не нужен.
  // Его расчёт (outer.js) съедал треть работы процессора: по земле щупают и камера, и герой, и каждый бот.
  if (uwSpace && y < -300) { const f = uwSpace(x, z, y); if (f !== undefined) {
    // ворота: ход пещеры выходит на балкон долины. Здесь опора — то, что выше из двух: порода хода или пол долины
    if (x < 20 && y > -374 && y < -314 && z > -237 && z < -177 && mineSpace) {
      const m = mineSpace(x, z, y);
      return f === null || m === null ? heightAt(x, z) : Math.max(f, m);
    }
    return f === null ? heightAt(x, z) : f;
  } }
  const h = heightAt(x, z);
  let noCave = false;
  for (const T of TUNNELS) {
    if (!T.ready) continue;
    const [t, w] = tunLocal(T, x, z);
    if (t < T.t0 - 2.5 || t > TUN_MOUTH) continue;   // дальше устья ход — уже пещера (cave.js): её пол ниже, через mineSpace;
    // перед порогом (до 2.5 м) под травой лежит край пола грота (cave.js TUBE_OUT) — там тоже только трава
    const tt = Math.max(T.t0, t), hw = tunHW(T, tt);
    if (Math.abs(w - tunC(T, tt)) > hw + 1) continue;
    // в устье пол пещеры (сетка поля 1.2 м) не берём: он лежал на 0.3 м ниже и давал ямки и пороги у входа
    noCave = true;
    if (Math.abs(w - tunC(T, tt)) > hw - TUN_PAD) continue;
    const f = tunFloor(T, tt, w);
    // пол хода — как только земля поднимается выше него (раньше — лишь с 0.3 м выше: у подножия стены
    // оставался крутой край высотой 0.3 м, в который герой упирался, как в невидимую стену);
    // где земля в устье ниже пола хода (ямки у порога) — по земле: пол везде непрерывный
    if (t >= T.t0 && y >= f - 1.5 && y < tunRoof(T, tt, w, f) - 0.2) return mouthFloor(T, tt, w, f);
  }
  // пещера после озера (cave.js): воздух в толще скалы — её пол под ногами
  if (mineSpace && y < -154 && !noCave) { const f = mineSpace(x, z, y); if (f !== null && f < h) return f; }
  return h;
}
// Последняя точка — рукотворный пол станции или вагона: его ступени герой перешагивает, как постройки
export let builtFloor = false;
let mineSpace = null, uwSpace = null, liftSpace = null;
let sideFloor, sideWater, valleyWater;
export function setSideCave(floor, water) { sideFloor=floor; sideWater=water; }
export function setLiftSpace(fn) { liftSpace = fn; }
export function setMineSpace(fn) { mineSpace = fn; }
export function setUwSpace(fn, water) { uwSpace = fn; valleyWater = water; }
// Точка внутри долины луча?
export const inValley = (x, z, y) => !!uwSpace && y < -300 && uwSpace(x, z, y) !== undefined;
W.CRAG.x = Math.cos(W.CRAG.th) * W.CRAG.r; W.CRAG.z = Math.sin(W.CRAG.th) * W.CRAG.r;

const angDiff = (a, b) => {
  let d = a - b;
  while (d > Math.PI) d -= TAU;
  while (d < -Math.PI) d += TAU;
  return d;
};

// 0..1 — насколько точка внутри русла ручья
export function streamAt(x, z) {
  const r = Math.hypot(x, z);
  if (r > W.SRC_R - 1 || r < 4) return 0;
  const th = Math.atan2(z, x);
  let c = 0;
  for (const tw of W.STREAMS) {
    const d = Math.abs(angDiff(th, tw)) * r;
    c = Math.max(c, smoothstep(3.4, 1.3, d));
  }
  return c * smoothstep(W.SRC_R - 1, W.SRC_R - 5, r);
}

// то же, но шире: участок стены, который делаем отвесным под водопад
function streamWide(x, z) {
  const r = Math.hypot(x, z);
  if (r > 110 || r < 60) return 0;
  const th = Math.atan2(z, x);
  let c = 0;
  for (const tw of W.STREAMS) c = Math.max(c, smoothstep(6.5, 3.2, Math.abs(angDiff(th, tw)) * r));
  return c;
}

// Чаши под водопадами: { x, z, level } — заполняются перед постройкой сетки
export const POOLS = [];
const warpR = (x, z) => Math.hypot(x, z) + fbm(x * 0.028 + 9, z * 0.028 - 4, 2) * 4.0;

// старая дорога: от лугов к краю, где стоит подъёмник
export const ROAD = [Math.cos(5.80) * 118, Math.sin(5.80) * 118, Math.cos(5.93) * 96.5, Math.sin(5.93) * 96.5];
function segDist(x, z, ax, az, bx, bz) {
  const t = clamp(((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2), 0, 1);
  return Math.hypot(x - (ax + (bx - ax) * t), z - (az + (bz - az) * t));
}

// 0..1 — тропинка: от лагеря к пандусу, по пандусам вниз и вокруг по кольцу
export function pathAt(x, z) {
  const r = Math.hypot(x, z);
  if (r < 66 || r > 124) return 0;
  // кусок старой мощёной дороги к подъёмнику на краю
  const road = segDist(x, z, ROAD[0], ROAD[1], ROAD[2], ROAD[3]);
  if (r > 116) return smoothstep(2.3, 1.6, road) * (1 - streamAt(x, z));
  const wr = warpR(x, z);
  let th = Math.atan2(z, x);
  if (th < 0) th += TAU;
  const phi = (W.ARMS * th) / TAU, pf = phi - Math.floor(phi);
  const lv = (W.R - wr) / W.PITCH;
  const wob = fbm(x * 0.15, z * 0.15, 2) * 0.035;
  let m = smoothstep(0.17, 0.09, Math.abs(lv - (pf + 0.31)) + wob) * smoothstep(0.97, 0.86, pf);
  if (lv > pf + 1.0) m = Math.max(m, smoothstep(1.5, 0.8, Math.abs(wr - 74.5) + wob * 10));
  // от лагеря до начала пандуса
  const ax = 113, az = 4, bx = 93, bz = 1.2;
  const t = clamp(((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2), 0, 1);
  const d = Math.hypot(x - (ax + (bx - ax) * t), z - (az + (bz - az) * t));
  m = Math.max(m, smoothstep(1.7, 0.9, d + wob * 10));
  m = Math.max(m, smoothstep(2.3, 1.6, road + wob * 6));
  return m * (1 - streamAt(x, z));
}

// отдельные вершины хребта: угол, радиус, высота, ширина
// Перевал через горное кольцо. th — угол, hw — полуширина дна ущелья, м
// Перевал закрыт (open: false): в выживании за горы не выйти, большой мир снаружи виден только издали
// (и доступен полётом в «Творчестве»). Открыть — open: true.
export const PASS = { th: 0.08, hw: 16, open: false };
export function passK(x, z, r = Math.hypot(x, z)) {
  if (!PASS.open) return 0;
  const d = Math.abs(angDiff(Math.atan2(z, x), PASS.th)) * r, w = PASS.hw + fbm(x * 0.05 + 3, z * 0.05, 2) * 4;
  return smoothstep(w + 26, w, d) * smoothstep(W.MEADOW - 30, W.MEADOW + 5, r);
}
const PEAKS = [
  [0.35, 300, 85, 55], [1.3, 290, 60, 45], [2.0, 310, 95, 60], [2.9, 285, 55, 40],
  [3.7, 305, 80, 50], [4.6, 295, 70, 48], [5.4, 300, 90, 58], [6.0, 285, 50, 38],
].map(([th, r, h, w]) => ({ x: Math.cos(th) * r, z: Math.sin(th) * r, h, w }));

// контрфорсы: край стены гуляет по углу, получаются колонны и ниши
const edgeR = (x, z) => W.HOLE + 0.6 + fbm(x * 0.11 + 7, z * 0.11 - 3, 3) * 3.2;
export const pitR = (x, z) => W.PIT + fbm(x * 0.09 - 11, z * 0.09 + 5, 3) * 4.0;
// высота карниза на угле th (или null — карниза нет)
export function shelfAt(th) {
  let t = th - W.SHELF[0];
  if (t < -0.04) t += TAU;
  t /= W.SHELF[1];
  if (t < -0.03 || t > 1.15) return null;
  return -W.DROP - (W.LOW - W.DROP) * clamp(t, 0, 1);
}

// ---- истоки ручьёв: водопад со скалы у подножия гор ----
// Локальные координаты истока: a — от центра чаши наружу (к горам), l — поперёк ручья.
// RC — радиус скальной чаши, POOL — радиус пруда, GORGE — длина ущелья над водопадом;
// A0..A1, L — прямоугольник, где рельеф хранится подробно (CELL м).
// Высота стены у каждого истока своя (s.H): кромка водопада стоит на уровне гребня хребта
// за ним, так что вода срывается с самого верха гор, а не из середины скалы.
export const SRC = { RC: 11.5, POOL: 8, GORGE: 52, A0: -26, A1: 70, L: 76, CELL: 0.7, VH: 1.6, WING: 110 };
SRC.NA = Math.floor((SRC.A1 - SRC.A0) / SRC.CELL) + 1;
SRC.NL = Math.floor((2 * SRC.L) / SRC.CELL) + 1;
SRC.LR = ((SRC.NL - 1) * SRC.CELL) / 2;
SRC.AR = SRC.A0 + (SRC.NA - 1) * SRC.CELL;
export const SOURCES = W.STREAMS.map((tw) => ({ tw, base: 0, H: 100, Hm: 160, lipA: 6.5, x: Math.cos(tw) * W.SRC_R, z: Math.sin(tw) * W.SRC_R }));
let srcOn = false;
// дно ущелья: от кромки водопада поднимается в горы ступенями-перекатами
export function gorgeBed(s, a) {
  const t = Math.max(0, a - s.lipA) / 5, k = Math.floor(t);
  // пологие перекаты: вверх по руслу можно пройти пешком
  return s.base + s.H - 2.2 + (k + smoothstep(0.55, 1.0, t - k)) * 0.8;
}
const srcEdge = (x, z) => SRC.RC + fbm(x * 0.22 + 3, z * 0.22, 2) * 1.1;
// «расстояние» от центра заводи: вниз по течению вытянута, чтобы перейти в русло
const basinDist = (s, a, l) => Math.hypot((a - s.pc) * (a < s.pc ? 0.55 : 1.3), l);
function shapeSource(h, x, z, a, l, s) {
  const { POOL, GORGE, WING } = SRC, H = s.H, Hm = s.Hm, base = s.base, al = Math.abs(l);
  // План. Передняя линия массива рваная: глыбы шириной ~15 м то выдвинуты к лугу, то отступают
  // (у самой ниши линия прямая). Посередине — полукруглая ниша под водопадом.
  const bl = Math.floor((l + 200) / 15);
  const jag = (hash2(bl, 9, 7) - 0.42) * 14 * smoothstep(13, 19, al);
  const line = -2 - 0.02 * Math.min(26, Math.max(0, al - 8.5)) ** 2 + jag;
  const dc = Math.hypot(a + 2, l);
  const edge = srcEdge(x, z);
  const inside = Math.max(smoothstep(edge + 0.9, edge - 0.1, dc), smoothstep(0.9, -0.1, a - line + (edge - SRC.RC) * 0.6));
  // Массив: это не отдельная горка, а передний край хребта — широкие плечи уходят в соседние
  // склоны, а гора за истоком выше самой кромки водопада (Hm > H): вода берётся из расщелины
  // между огромными глыбами, а не с вершины.
  const side = smoothstep(WING - 2, 22, al) ** 1.15, far = smoothstep(130, 90, a);
  const depth = Math.max(0, a - line);
  // у ниши глыбы доходят до самого верха; по бокам передние глыбы ниже и сходят уступами
  const bh = 0.5 + 0.5 * hash2(bl, 4, 7);
  const bk = 1 - (1 - bh) * smoothstep(24, 34, al) * (1 - smoothstep(14, 80, depth));
  let top = base + Hm * side * bk + depth * 0.1 + fbm(x * 0.12 + 5, z * 0.12, 3) * 2.2 * (0.3 + 0.7 * smoothstep(5, 9, al));
  // грани и швы между глыбами (те же, что у хребта)
  if (depth > 0) top += blocks(x, z).h * smoothstep(0, 25, depth) * smoothstep(WING, WING - 30, al) * 0.85;
  // Фасад — не отвесная стена, а гигантская лестница уступов: пласты высотой 20–34 м с полками
  // 5–12 м, у каждой глыбы свои. Рядом с нишей (она обрамляет воду) стены остаются высокими.
  if (depth > 0) {
    const sw = smoothstep(15, 23, al), hh = 20 + 14 * hash2(bl, 11, 7), tread = 5 + 7 * hash2(bl, 12, 7);
    const t = depth / tread + hash2(bl, 13, 7), k = Math.floor(t), f = t - k;
    const front = base + hh * (k + smoothstep(0.62, 1.0, f));
    top = top + (Math.min(top, front) - top) * sw;
  }
  let out = h + Math.max(0, top - h) * smoothstep(WING, WING - 24, al) * far;
  // Расщелина: узкая, с почти отвесными стенами, вглубь массива — русло из родника
  if (a > s.lipA - 1.5 && a < GORGE + 6) {
    const w = 3.2 + 1.8 * fbm(a * 0.11 + s.tw * 5, 3.1, 2); // ширина по дну гуляет
    const g = gorgeBed(s, a) + Math.max(0, al - w) * 4.0;
    out += (Math.min(out, g) - out) * smoothstep(GORGE + 6, GORGE + 1, a);
  }
  // перед стеной: ровная галечная площадка, к лугу и к концам стены — естественный рельеф.
  // Под водопадом ручей расширяется в заводь и дальше сужается в обычное русло
  let floor = base + (h - base) * Math.max(smoothstep(-12, -24, a), smoothstep(20, 30, al));
  const pd = basinDist(s, a, l);
  floor -= 0.25 * smoothstep(POOL + 4, POOL, pd) + 2.4 * smoothstep(POOL + 0.6, POOL - 4.4, pd);
  let res = floor * inside + out * (1 - inside);
  // Глыбы-контрфорсы по бокам от падающей воды: выдвинуты вперёд и перекрывают её края
  // с боковых ракурсов — вода видна «в глубине» между скал
  for (const sd of [-1, 1]) {
    const lq = l * sd, k = sd > 0 ? 1 : 0.72;
    for (const [a0, l0, wa, wl, hf] of [[-6.2, 14.2, 3.5, 3.4, 0.46], [-2.6, 19.8, 3.1, 2.8, 0.78]]) {
      const w = smoothstep(wa + 1.0, wa, Math.abs(a - a0)) * smoothstep(wl + 1.0, wl, Math.abs(lq - l0));
      if (w > 0) res += Math.max(0, base + H * hf * k + (a - a0) * 0.25 + (lq - l0) * 0.2 - res) * w;
    }
  }
  return res;
}
function applySources(h, x, z, r, th) {
  if (!srcOn) return h;
  const a = r - W.SRC_R;
  if (a < SRC.A0 - 10 || a > 136) return h;
  for (const s of SOURCES) {
    const l = angDiff(th, s.tw) * r;
    if (Math.abs(l) < SRC.WING + 4) h = shapeSource(h, x, z, a, l, s);
  }
  return h;
}

// Горы уступами: склон делится на пласты по 11–17 м — пологая полка (на ней трава и сосны)
// и крутая стенка. Линии уступов ломаются контрфорсами разного размера, а толщина пластов
// у каждого массива своя, поэтому это не ровная «лестница», а слоистые скальные массивы.
// У подножия (ниже ~8 м) склон остаётся плавным: луг переходит в горы без ступеньки.
function terraced(M, x, z) {
  if (M < 4) return M;
  const st = 17 + fbm(x * 0.006 + 11, z * 0.006 - 7, 2) * 7;
  const off = fbm(x * 0.03 + 2, z * 0.03 + 9, 2) * 0.7 + fbm(x * 0.1, z * 0.1 + 4, 2) * 0.22;
  const t = M / st + off, k = Math.floor(t), f = t - k;
  const Mt = st * (k + 0.1 * f + 0.9 * smoothstep(0.48, 0.86, f) - off);
  return M + (Mt - M) * smoothstep(4, 22, M) * 0.92;
}

// ---- крупные глыбы ----
// Хребет и массив у истока разбиты на огромные неправильные глыбы (ячейки ~70 м): у каждой
// свой наклон верха и своя высота, как у сколотых плит; между глыбами — глубокие швы.
// Те же ячейки отдают шейдеру тёмный шов и оттенок каждой глыбы (атрибут вершины aB).
const BLK = { cell: 70 };
const _b = { h: 0, crease: 0, tint: 0 };
function blocks(x, z) {
  const X = x / BLK.cell, Z = z / BLK.cell, ix = Math.floor(X), iz = Math.floor(Z);
  let f1 = 9, f2 = 9, bi = 0, bj = 0, bx = 0, bz = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const px = ix + i + 0.12 + 0.76 * hash2(ix + i, iz + j, 1), pz = iz + j + 0.12 + 0.76 * hash2(ix + i, iz + j, 2);
    const d = Math.hypot(px - X, pz - Z);
    if (d < f1) { f2 = f1; f1 = d; bi = ix + i; bj = iz + j; bx = px; bz = pz; } else if (d < f2) f2 = d;
  }
  // расстояние до шва между глыбами, м (разность расстояний до двух ближайших центров — половина)
  const edge = (f2 - f1) * BLK.cell * 0.5;
  const r = hash2(bi, bj, 3), sx = (hash2(bi, bj, 4) - 0.5) * 0.7, sz = (hash2(bi, bj, 5) - 0.5) * 0.7;
  _b.h = (r - 0.5) * 38 + sx * (X - bx) * BLK.cell + sz * (Z - bz) * BLK.cell // плоская наклонная грань
    - 16 * (1 - smoothstep(0, 6, edge));                                        // шов
  _b.crease = 1 - smoothstep(0.5, 6.5, edge);
  _b.tint = r - 0.5;
  return _b;
}
// сила глыбистости: у подножия хребта нет, ближе к краю мира — полная
const blockW = (r) => smoothstep(W.MEADOW - 22, W.MEADOW + 28, r);
// для шейдера: шов и оттенок глыбы в точке (атрибут вершины)
function blockAttr(x, z, out, o) {
  const r = Math.hypot(x, z), w = blockW(r);
  if (w < 0.01) { out[o] = 0; out[o + 1] = 0; return; }
  blocks(x, z);
  out[o] = _b.crease * w; out[o + 1] = _b.tint * w;
}

// Аналитическая высота — источник правды, из неё строится сетка
function rawHeight(x, z) {
  const r = Math.hypot(x, z);
  let th = Math.atan2(z, x);
  if (th < 0) th += TAU;

  // луг: мягкие холмы
  let m = 1.2 + fbm(x * 0.011, z * 0.011, 3) * 5.5;
  // горы кольцом вокруг долины
  const mt = smoothstep(W.MEADOW - 30, W.OUTER - 30, r);
  if (mt > 0) {
    // хребет: два слоя «гребней» разного масштаба + отдельные вершины для силуэта
    const r1 = 1 - Math.abs(fbm(x * 0.009 + 40, z * 0.009, 3));
    const r2 = 1 - Math.abs(fbm(x * 0.028 - 7, z * 0.028 + 2, 3));
    const r3 = 1 - Math.abs(fbm(x * 0.07 + 3, z * 0.07 - 9, 2));
    let mh = 14 + r1 * r1 * (70 + r2 * 40) + r2 * r2 * 18 + r3 * 5 * mt;
    for (const pk of PEAKS) {
      const d = Math.hypot(x - pk.x, z - pk.z) / pk.w;
      mh += pk.h * Math.max(0, 1 - d) ** 1.6 * (0.8 + 0.2 * r2);
    }
    // хребет огромный: ×1.45, пласты-уступы и поверх них — глыбы со швами
    let Mv = terraced(mt * mt * mh * 1.45, x, z);
    const bw = blockW(r) * smoothstep(10, 60, Mv);
    if (bw > 0.001) Mv += blocks(x, z).h * bw;
    // перевал: ущелье через хребет — дорога из долины в большой мир (он строится кусками, см. outer.js)
    const pk = passK(x, z, r);
    m += Mv * (1 - pk) + pk * smoothstep(W.MEADOW, W.OUTER, r) * 9;
  }
  m += smoothstep(W.MEADOW - 30, W.MEADOW + 20, r) * 5;
  // утёс-смотровая: столовая скала с отвесными боками
  {
    const C = W.CRAG, d = Math.hypot(x - C.x, z - C.z);
    if (d < C.w + 9) {
      // контур с рёбрами-контрфорсами, стена ~3:1 с парой выпуклостей — по ней лезут, но не ходят
      const ang = Math.atan2(z - C.z, x - C.x);
      const rib = 1 - Math.abs(fbm(Math.cos(ang) * 2.6 + 4, Math.sin(ang) * 2.6, 2));
      const edge = C.w + fbm(x * 0.17 + 2, z * 0.17 - 5, 2) * 1.2 + rib * rib * 1.8;
      let k = clamp((edge + 8 - d) / 8, 0, 1);
      k = k < 0.1 ? k * k * 5 : k > 0.9 ? 1 - (1 - k) * (1 - k) * 5 : k;
      k += Math.sin(k * Math.PI * 3 + rib * 2) * 0.05 * k * (1 - k) * 4;
      const topH = C.top + fbm(x * 0.3, z * 0.3, 2) * 0.5;
      m = m + (topH - m) * k + smoothstep(edge + 9, edge + 2, d) * 1.2 * (1 - k);
      m += k * (1 - k) * 4 * (fbm(x * 0.5 + 1, z * 0.5 - 3, 2) * 0.8 + fbm(x * 1.6, z * 1.6, 1) * 0.2);
    }
  }

  // спираль уступов
  const wr = warpR(x, z);
  const st = streamAt(x, z);
  const phi = (W.ARMS * th) / TAU;
  const u = (W.R - wr) / W.PITCH - phi;
  const k = Math.floor(u), f = u - k;
  // у ручья стена отвесная — там падает водопад
  const sw = streamWide(x, z);
  const s = smoothstep(0.62 + 0.2 * sw, 0.95 - 0.04 * sw, f);
  // пока есть только первое кольцо: ниже него спираль не продолжается
  let sp = Math.max(-W.DROP * (k + s + phi), -W.DROP);
  sp += fbm(x * 0.07, z * 0.07, 2) * 0.4 - (1 - s) * f * 0.5;

  // плавное объединение луга и провала, чтобы край был округлым
  const kk = 2.0;
  const hh = clamp(0.5 + (0.5 * (m - sp)) / kk, 0, 1);
  let h = m + (sp - m) * hh - kk * hh * (1 - hh);

  // гигантская стена от первого кольца вниз до нижнего уступа
  if (r < W.HOLE + 8) {
    const er = edgeR(x, z);
    const wall = smoothstep(er + 0.7, er - 0.7, r);
    if (wall > 0) {
      let low = -W.LOW + fbm(x * 0.06, z * 0.06, 2) * 1.6 + fbm(x * 0.3, z * 0.3, 1) * 0.25;
      // карниз: узкая полка вдоль стены, спускается по дуге
      const hs = shelfAt(th);
      if (hs !== null) {
        const band = smoothstep(er - 5.0, er - 4.3, r);
        low += (Math.max(low, hs + fbm(x * 0.4, z * 0.4, 1) * 0.15) - low) * band;
      }
      // шахта в бездну
      low -= smoothstep(pitR(x, z) + 1.0, pitR(x, z) - 1.5, r) * W.DEEP;
      h += (low - h) * wall;
    }
  }
  // чаша озера на дне: пологий спуск от берега к середине (≈9 м глубины)
  if (r < LAKE.r + 14) h -= 9.5 * smoothstep(LAKE.r + 6, LAKE.r - 14, r) * (1 + fbm(x * 0.08 + 4, z * 0.08 - 2, 2) * 0.2);
  for (const p of POOLS) if (!p.src) h -= 1.5 * smoothstep(5.2, 2.0, Math.hypot(x - p.x, z - p.z)); // чаша под водопадом
  return applySources(h, x, z, r, th);
}

// ---- полярная сетка: густая на стенах, редкая в горах ----
const COLS = 256;
const radii = [];
{
  let r = 1;
  while (r < W.PIT - 7) { radii.push(r); r += 3; }
  while (r < W.R + 8) { radii.push(r); r += 1.0; }
  while (r < W.MEADOW) { radii.push(r); r += 3; }
  while (r < W.MEADOW + 40) { radii.push(r); r += 2.5; }
  while (r < W.OUTER) { radii.push(r); r += 3; } // в горах — чаще: уступам нужны свои ряды
  radii.push(W.OUTER);
}
const ROWS = radii.length;
const LUT_STEP = 0.25;
const rowLUT = new Float32Array(Math.ceil(W.OUTER / LUT_STEP) + 2);
{
  let j = 0;
  for (let i = 0; i < rowLUT.length; i++) {
    const r = i * LUT_STEP;
    while (j < ROWS - 2 && radii[j + 1] <= r) j++;
    rowLUT[i] = clamp(j + (r - radii[j]) / (radii[j + 1] - radii[j]), 0, ROWS - 1);
  }
}
const HG = new Float32Array(ROWS * COLS);
const COSC = new Float64Array(COLS), SINC = new Float64Array(COLS);
for (let c = 0; c < COLS; c++) { COSC[c] = Math.cos((c / COLS) * TAU); SINC[c] = Math.sin((c / COLS) * TAU); }
// вокруг русла ручья: уровень воды, уровень берега и «пологость» (0 — водопад по стене)
const WG = new Float32Array(ROWS * COLS).fill(-1e9);
const LG = new Float32Array(ROWS * COLS).fill(-1e9);
const FG = new Float32Array(ROWS * COLS);
const DG = new Float32Array(ROWS * COLS); // глубина русла от кромки: у обрыва мелеет в перекат
// копия высот для отрисовки: под лентой русла сетка продавлена глубже, чтобы не торчать сквозь неё
let MG = HG;
const BAND = 12;
const OUTER2 = W.OUTER * W.OUTER;
// за кольцом гор — большой мир (outer.js); задаётся из main, чтобы не было круговой зависимости
let outerHeight = () => 0;
export const setOuterHeight = (f) => { outerHeight = f; };
// высота кольца у самого края: с ней сшивается большой мир
export const ringEdge = (th) => sampleGrid(HG, Math.cos(th) * (W.OUTER - 0.01), Math.sin(th) * (W.OUTER - 0.01));

// Местный профиль мокрой стенки, заданный до построения меша и карты высот.
let wallPatch;
export function setWaterfallWall({ th, rMin, rMax, half, bed }) {
  const center = th * COLS / TAU, span = Math.ceil(Math.atan2(half, rMin) * COLS / TAU) + 2;
  const firstRow = Math.max(0, radii.findIndex(r => r >= rMin) - 1);
  const lastRow = radii.findIndex(r => r >= rMax) + 1;
  wallPatch = { th, bed, firstRow, lastRow, firstCol: Math.floor(center) - span, lastCol: Math.ceil(center) + span };
}

// Высота земли в любой точке. Очень дёшево: читает готовую сетку.
// Этим же пользуется физика, поэтому ноги всегда совпадают с картинкой.
export function heightAt(x, z) {
  if (x * x + z * z > OUTER2) return outerHeight(x, z);
  if (PATCHES.length) {
    const v = patchAt(x, z);
    if (v !== null) return v;
  }
  const h = applyChannel(sampleGrid(HG, x, z), x, z);
  return wallPatch ? wallPatch.bed(h, x, z) : h;
}
// Возле истоков рельеф хранится подробно (сетка 0.7 м) — иначе отвесную скалу и пруд не нарисовать
const PATCHES = [];
function patchAt(x, z) {
  const r = Math.sqrt(x * x + z * z), a = r - W.SRC_R;
  if (a < SRC.A0 || a > SRC.AR) return null;
  const th = Math.atan2(z, x);
  for (const P of PATCHES) {
    const l = angDiff(th, P.tw) * r;
    if (l < -SRC.LR || l > SRC.LR) continue;
    return sampleRect(P.F, (a - SRC.A0) / SRC.CELL, (l + SRC.LR) / SRC.CELL);
  }
  return null;
}
// те же два треугольника на клетку, что и в сетке заплатки (диагональ (i,j+1)–(i+1,j))
function sampleRect(F, fa, fl) {
  const NL = SRC.NL;
  let i = Math.floor(fa), j = Math.floor(fl);
  if (i > SRC.NA - 2) i = SRC.NA - 2;
  if (j > NL - 2) j = NL - 2;
  const tx = fa - i, tz = fl - j, k = i * NL + j;
  const c00 = F[k], c01 = F[k + 1], c10 = F[k + NL], c11 = F[k + NL + 1];
  if (tx + tz <= 1) return c00 + (c10 - c00) * tx + (c01 - c00) * tz;
  return c11 + (c01 - c11) * (1 - tx) + (c10 - c11) * (1 - tz);
}
function applyChannel(h, x, z) {
  const r = Math.sqrt(x * x + z * z);
  if (r < W.PIT - 8 || r > W.SRC_R - 3) return h;
  const th = Math.atan2(z, x);
  let d = 1e9;
  for (const tw of W.STREAMS) d = Math.min(d, Math.abs(angDiff(th, tw)) * r);
  if (d > 7.6) return h;
  // русло: плоское дно и берега с уклоном, по которому ещё можно выйти из воды;
  // врезано в сетку точно, а не по её ячейкам
  const flat = sampleGrid(FG, x, z);
  if (flat <= 0.001) return h;
  const rim = sampleGrid(LG, x, z) + 0.25; // кромка берега чуть выше воды
  // Берега пологие: от кромки у воды земля плавно поднимается к лугу на 4–5 метрах (раньше —
  // на 0.8 м, получалась прямоугольная канава с отвесной стенкой), а дно вогнутое, без ступеньки
  const ch = rim + (h - rim) * smoothstep(3.0, 7.4, d) - sampleGrid(DG, x, z) * smoothstep(3.7, 0.7, d);
  return Math.min(h, h + (ch - h) * flat);
}
// Уровень воды под точкой: ручей или чаша; -1e9 — суши
export function waterAt(x, z, y) {
  if (sideWater && y < -415) {
    const level = sideWater(x,z);
    if (level !== undefined) return level;
  }
  if (valleyWater && y < -480 && y > -540) {
    const level = valleyWater(x, z);
    if (level !== undefined) return level;
  }
  let w = -1e9;
  const r = Math.hypot(x, z);
  if (y !== undefined && y < -186 && r > W.PIT + 2) return w;   // в шахтах под землёй воды с поверхности нет
  if (r > W.PIT - 5 && r < W.SRC_R - 1 && streamAt(x, z) > 0.01) {
    w = sampleGrid(WG, x, z);
    // Сетка уровня ручья знает «пологие» места по рельефу до обработки, а стена водопада у полки −16
    // потом стала отвесной: там уровень полки висел над обрывом на 20–30 м, и герой «плыл» по воздуху.
    // Русло не глубже ~2 м, так что вода, стоящая выше дна на 2.4 м и больше, — это не вода.
    if (w - heightAt(x, z) > 2.4) w = -1e9;
  }
  for (const p of POOLS) {
    // в чаше одна ровная гладь: уровень чаши, а не ручья, который через неё течёт
    if (poolDist(p, x, z) < 1.01) w = p.src ? p.level : Math.max(w, p.level);
  }
  if (r < LAKE.r + 0.4) w = Math.max(w, LAKE.level);
  // ручей в ущелье над водопадом: неглубокий, по щиколотку
  const a = r - W.SRC_R;
  if (a > 3 && a < SRC.GORGE + 0.5) {
    const th = Math.atan2(z, x);
    for (const s of SOURCES) if (a > s.lipA - 0.2 && Math.abs(angDiff(th, s.tw) * r) < 4.6) w = Math.max(w, gorgeBed(s, a) + 0.3);
  }
  return w;
}
// 0 — центр чаши, 1 — её берег (чаша под истоком вытянута вниз по течению)
export function poolDist(p, x, z) {
  if (!p.src) return Math.hypot(x - p.x, z - p.z) / p.rad;
  const r = Math.hypot(x, z);
  return basinDist(p.s, r - W.SRC_R, angDiff(Math.atan2(z, x), p.s.tw) * r) / SRC.POOL;
}
// высота самой сетки рельефа (как её рисуем; под глыбами она чуть ниже heightAt) — для стыка стены у входа в туннель
// Для совпадения вырезов у входа воркеру нужны высоты уже построенной стены.
export const caveTerrain = () => ({ heights: MG, ground: HG, tunnels: TUNNELS });
export function useCaveTerrain({ heights, ground, tunnels }) {
  HG.set(ground); // tunFloor читает физический пол, inTube — сетку отрисовки.
  MG = heights;
  tunnels.forEach((t,i) => Object.assign(TUNNELS[i], t));
}
export const meshHeightAt = (x, z) => sampleGrid(MG, x, z);
function sampleGrid(G, x, z) {
  const r = Math.sqrt(x * x + z * z);
  let th = Math.atan2(z, x);
  if (th < 0) th += TAU;
  let fr;
  if (r >= W.OUTER) fr = ROWS - 1;
  else {
    const li = r / LUT_STEP, i0 = li | 0;
    fr = rowLUT[i0] + (rowLUT[i0 + 1] - rowLUT[i0]) * (li - i0);
  }
  const fc = (th / TAU) * COLS;
  let c0 = fc | 0;
  const tc = fc - c0;
  if (c0 >= COLS) c0 -= COLS;
  const c1 = c0 + 1 >= COLS ? 0 : c0 + 1;
  const r0 = fr | 0, r1 = r0 + 1 >= ROWS ? r0 : r0 + 1, tr = fr - r0;
  const a = G[r0 * COLS + c0], b = G[r0 * COLS + c1];
  const c = G[r1 * COLS + c0], d = G[r1 * COLS + c1];
  // те же два треугольника, что и в отрисованной сетке (диагональ b–c), и в тех же
  // мировых координатах — иначе на отвесных стенах физика расходится с картинкой на метры
  if (r1 === r0) return a + (b - a) * tc;
  const ra = radii[r0], rb = radii[r1];
  const ax = COSC[c0] * ra, az = SINC[c0] * ra, bx = COSC[c1] * ra, bz = SINC[c1] * ra;
  const cx = COSC[c0] * rb, cz = SINC[c0] * rb, dx = COSC[c1] * rb, dz = SINC[c1] * rb;
  // по какую сторону диагонали b–c лежит точка (a — по одну, d — по другую)
  const side = (px, pz) => (cx - bx) * (pz - bz) - (cz - bz) * (px - bx);
  const inA = side(x, z) * side(ax, az) >= 0;
  const [p0x, p0z, h0] = inA ? [ax, az, a] : [dx, dz, d];
  // барицентрика в треугольнике (p0, b, c)
  const e1x = bx - p0x, e1z = bz - p0z, e2x = cx - p0x, e2z = cz - p0z;
  const det = e1x * e2z - e2x * e1z;
  if (Math.abs(det) < 1e-9) return a;
  const qx = x - p0x, qz = z - p0z;
  const u = (qx * e2z - e2x * qz) / det, v = (e1x * qz - qx * e1z) / det;
  return h0 + (b - h0) * u + (c - h0) * v;
}

const _n = new THREE.Vector3();
export function normalAt(x, z, out = _n, e = 0.5) {
  out.set(heightAt(x - e, z) - heightAt(x + e, z), 2 * e, heightAt(x, z - e) - heightAt(x, z + e));
  return out.normalize();
}

// костёр лагеря (см. flora.js: spawn, camp.js: центр лагеря) — вокруг него земля вытоптана
const CAMP = { x: W.R + 10 + 5.5, z: 8 - 5 };

// CPU-копия теней, чтобы затенять персонажа и запекать тени деревьев
const SH = 384;
const shadowData = new Uint8Array(SH * SH);
export function shadowAtCPU(x, z) {
  const u = clamp(((x / (2 * W.EXT) + 0.5) * SH) | 0, 0, SH - 1);
  const v = clamp(((z / (2 * W.EXT) + 0.5) * SH) | 0, 0, SH - 1);
  return shadowData[v * SH + u] / 255;
}

function bakeShadows(blobs) {
  const sun = U.uSun.value;
  const hl = Math.hypot(sun.x, sun.z);
  const dx = sun.x / hl, dz = sun.z / hl, tan = sun.y / hl;
  const f = new Float32Array(SH * SH).fill(1), lh = new Float32Array(SH * SH).fill(-1e9);
  const cell = (2 * W.EXT) / SH;
  for (let j = 0; j < SH; j++) {
    const z = (j + 0.5) * cell - W.EXT;
    for (let i = 0; i < SH; i++) {
      const x = (i + 0.5) * cell - W.EXT;
      const r2 = x * x + z * z;
      if (r2 > 235 * 235) continue;
      const y0 = heightAt(x, z) + 0.4;
      let occ = 1, L = -1e9;
      // идём лучом к солнцу; чем ближе луч к скале, тем мягче тень. Заодно — высота, выше которой
      // в этом месте солнце не загорожено ничем (для предметов над землёй: островов, уступов, деревьев)
      for (let t = 1.6; t < 150; t *= 1.22) {
        const hh = heightAt(x + dx * t, z + dz * t), d = (y0 + t * tan - hh) / t;
        if (d * 7 < occ) occ = Math.max(0, d * 7);
        L = Math.max(L, hh - t * tan);
      }
      f[j * SH + i] = occ;
      lh[j * SH + i] = L;
    }
  }
  // пятна тени под деревьями и камнями, сдвинутые от солнца
  for (const b of blobs) {
    const cx = b.x - dx * b.h * 0.8, cz = b.z - dz * b.h * 0.8;
    const rad = b.r, n = Math.ceil(rad / cell) + 1;
    const ci = ((cx + W.EXT) / cell) | 0, cj = ((cz + W.EXT) / cell) | 0;
    for (let j = cj - n; j <= cj + n; j++) {
      if (j < 0 || j >= SH) continue;
      for (let i = ci - n; i <= ci + n; i++) {
        if (i < 0 || i >= SH) continue;
        const px = (i + 0.5) * cell - W.EXT - cx, pz = (j + 0.5) * cell - W.EXT - cz;
        const q = 1 - smoothstep(0.35, 1, Math.hypot(px, pz) / rad);
        f[j * SH + i] *= 1 - 0.62 * q;
      }
    }
  }
  // лёгкое размытие
  for (let j = 0; j < SH; j++) {
    for (let i = 0; i < SH; i++) {
      let s = 0, n = 0;
      for (let b = -1; b <= 1; b++) {
        const jj = j + b;
        if (jj < 0 || jj >= SH) continue;
        for (let a = -1; a <= 1; a++) {
          const ii = i + a;
          if (ii < 0 || ii >= SH) continue;
          s += f[jj * SH + ii]; n++;
        }
      }
      shadowData[j * SH + i] = Math.round(clamp(s / n, 0, 1) * 255);
    }
  }
  const hd = new Uint8Array(SH * SH);
  for (let k = 0; k < SH * SH; k++) hd[k] = Math.round(clamp((lh[k] + 220) / 320, 0, 1) * 255);
  const th = new THREE.DataTexture(hd, SH, SH, THREE.RedFormat, THREE.UnsignedByteType);
  th.magFilter = th.minFilter = THREE.LinearFilter;
  th.needsUpdate = true;
  U.uShadowH.value = th;
  const tex = new THREE.DataTexture(shadowData, SH, SH, THREE.RedFormat, THREE.UnsignedByteType);
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  U.uShadow.value = tex;
}

// Текстура высот для травы: R — высота, G — «здесь растёт трава»
function bakeHeightTexture() {
  const N = 1024;
  const data = new Uint16Array(N * N * 4);
  const cell = (2 * W.EXT) / N;
  const toHalf = THREE.DataUtils.toHalfFloat;
  const n = new THREE.Vector3();
  for (let j = 0; j < N; j++) {
    const z = (j + 0.5) * cell - W.EXT;
    for (let i = 0; i < N; i++) {
      const x = (i + 0.5) * cell - W.EXT;
      const h = heightAt(x, z);
      const r = Math.hypot(x, z);
      let m = 0;
      if (r > W.PIT + 2 && r < 236) {
        normalAt(x, z, n, 0.6);
        m = smoothstep(0.84, 0.94, n.y) * smoothstep(236, 222, r);
      }
      let pth = pathAt(x, z);
      // вытоптанные проплешины на лугу и кольце: редкие, неправильной формы; и пятачок у костра
      if (m > 0.5) {
        const pt = fbm(x * 0.05 + 31, z * 0.05 - 17, 3) + fbm(x * 0.013, z * 0.013 + 5, 2) * 0.6;
        pth = Math.max(pth, smoothstep(0.42, 0.62, pt) * 0.85, smoothstep(3.4, 1.2, Math.hypot(x - CAMP.x, z - CAMP.z)) * 0.9);
      }
      let beach = -2;
      for (const p of POOLS) {
        const d = Math.hypot(x - p.x, z - p.z);
        if (!p.src) { m *= smoothstep(p.rad - 0.8, p.rad + 0.2, d); continue; }
        // у пруда под истоком — широкий галечный берег
        m *= smoothstep(p.rad + 2.5, p.rad + 4.5, d);
        beach = Math.max(beach, -0.45 + 0.4 * smoothstep(p.rad + 4.5, p.rad + 1, d));
      }
      let wl = waterAt(x, z);
      m *= smoothstep(-0.3, -0.9, wl - h); // у воды — галька, не трава
      if (wl < -1e8 && beach > -2) wl = h + beach;
      const o = (j * N + i) * 4;
      data[o] = toHalf(h);
      data[o + 1] = toHalf(m * (1 - smoothstep(0.3, 0.8, pth))); // по краям грунта трава ещё растёт
      data[o + 2] = toHalf(pth);
      data[o + 3] = toHalf(wl > -1e8 ? clamp(wl - h, -2, 4) : -2);
    }
  }
  const tex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat, THREE.HalfFloatType);
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  U.uHmap.value = tex;
}

// Русло: на пологих местах ручей врезан в землю на полтора метра, вода стоит
// на уровне берега. На крутых стенах русла нет — вода бежит по камню.
function carveStreams() {
  MG = HG.slice();
  const preAt = (x, z) => sampleGrid(HG, x, z);
  // Профиль вдоль оси каждого ручья, шаг 0.5 м (вода течёт к центру, r убывает):
  //  flat — пологость (0 — водопад по стене),
  //  lvl  — уровень воды: ниже нижнего берега и никогда не растёт вниз по течению,
  //         поэтому природные пороги русло прорезает насквозь, без запруд;
  //  depth — глубина от кромки: в последние 4.5 м перед обрывом мелеет в перекат,
  //  cut  — сила врезки: ещё 3 м после пологого участка, чтобы срезать каменный гребень
  //         на кромке водопада (иначе вода «перелезала» через горку).
  const R0 = W.PIT - 20, R1 = W.SRC_R - 15, NA = Math.round((R1 - R0) / 0.5) + 1, prof = {};
  for (const tw of W.STREAMS) {
    const cx = Math.cos(tw), cz = Math.sin(tw), px = -cz, pz = cx, e = 1.2;
    const flat = new Float32Array(NA), lvl = new Float32Array(NA), depth = new Float32Array(NA), cut = new Float32Array(NA);
    const lvlCut = new Float32Array(NA); // уровень, до которого режем: на кромке — уровень пологого русла выше
    for (let k = 0; k < NA; k++) {
      const r = R0 + k * 0.5, x = cx * r, z = cz * r;
      const gx = (preAt(x + e, z) - preAt(x - e, z)) / (2 * e), gz = (preAt(x, z + e) - preAt(x, z - e)) / (2 * e);
      flat[k] = smoothstep(1.1, 0.6, Math.hypot(gx, gz));
      lvl[k] = Math.min(preAt(x, z), preAt(x + px * 3.3, z + pz * 3.3), preAt(x - px * 3.3, z - pz * 3.3)) - 0.45;
    }
    for (let k = NA - 2; k >= 0; k--) lvl[k] = Math.min(lvl[k], lvl[k + 1]);
    for (let k = 0; k < NA; k++) {
      let ahead = 1;
      for (let j = 0; j <= 9 && k - j >= 0; j++) ahead = Math.min(ahead, flat[k - j]);
      depth[k] = 0.45 + 1.25 * smoothstep(0.25, 0.9, ahead);
      let behind = 0;
      for (let j = 0; j <= 6 && k + j < NA; j++) behind = Math.max(behind, flat[k + j]);
      cut[k] = behind;
    }
    // идём вниз по течению и помним уровень последнего пологого места: кромку срезаем до него,
    // а скалу ниже не трогаем (местный «уровень» на стене водопада проваливается вместе с ней)
    let lastL = lvl[NA - 1], since = 1e9;
    for (let k = NA - 1; k >= 0; k--) {
      if (flat[k] > 0.8) { lastL = lvl[k]; since = 0; } else since += 0.5;
      lvlCut[k] = since <= 3 ? lastL : lvl[k];
    }
    prof[tw] = { flat, lvl, depth, cut, lvlCut };
  }
  const at = (arr, r) => arr[Math.max(0, Math.min(NA - 1, Math.round((r - R0) / 0.5)))];
  for (let ri = 0; ri < ROWS; ri++) {
    const r = radii[ri];
    if (r < W.PIT - 12 || r > W.SRC_R) continue;
    for (let c = 0; c < COLS; c++) {
      const th = (c / COLS) * TAU;
      let tw = W.STREAMS[0], best = 1e9;
      for (const a of W.STREAMS) { const d = Math.abs(angDiff(th, a)); if (d < best) { best = d; tw = a; } }
      const d = best * r;
      if (d > BAND) continue;
      const i = ri * COLS + c, P = prof[tw];
      const cut = at(P.cut, r), level = at(P.lvlCut, r);
      LG[i] = level; FG[i] = cut; DG[i] = at(P.depth, r);
    }
  }
  // Ряды ленты русла: только там, где русло реально есть — пологое дно или срезанная кромка.
  // На отвесной стене водопада ленты нет (её редкие ряды «срезали бы угол» обрыва).
  for (const tw of W.STREAMS) {
    const on = new Uint8Array(SN), cx = Math.cos(tw), cz = Math.sin(tw), px = -cz, pz = cx;
    for (let k = 0; k < SN; k++) {
      const r = SR0 - k * SDR;
      let carved = at(prof[tw].flat, r) > 0.02;
      for (let o = -4.2; o <= 4.21 && !carved; o += 0.6) {
        const x = cx * r + px * o, z = cz * r + pz * o;
        carved = heightAt(x, z) < sampleGrid(HG, x, z) - 0.02;
      }
      on[k] = carved ? 1 : 0;
    }
    STRIP_ON[tw] = on;
  }
  // вода: на пологом — гладь на уровне, на крутом — плёнка поверх уже прорезанного дна
  for (let ri = 0; ri < ROWS; ri++) {
    const r = radii[ri];
    if (r < W.PIT - 12 || r > W.SRC_R) continue;
    for (let c = 0; c < COLS; c++) {
      const th = (c / COLS) * TAU;
      let tw = W.STREAMS[0], best = 1e9;
      for (const a of W.STREAMS) { const d = Math.abs(angDiff(th, a)); if (d < best) { best = d; tw = a; } }
      if (best * r > BAND) continue;
      const i = ri * COLS + c, P = prof[tw], flat = at(P.flat, r);
      const g = heightAt(Math.cos(th) * r, Math.sin(th) * r);
      WG[i] = Math.max(at(P.lvl, r) * flat + (g + 0.2) * (1 - flat), g + 0.2 * (1 - flat));
      // грубую сетку под лентой русла притапливаем ниже точной поверхности — видна только лента.
      // Только там, где лента закрывает и сам узел, и соседние по радиусу ряды сетки.
      const spacing = (TAU * r) / COLS;
      const dr = Math.max(radii[Math.min(ROWS - 1, ri + 1)] - r, r - radii[Math.max(0, ri - 1)]);
      // На стыке ленты со стеной узел спрятать нельзя (откроется дыра) — опускаем его хотя бы
      // до точного прорезанного дна, чтобы сетка не стояла над руслом.
      if (best * r < STRIP - spacing && stripCovers(tw, r - dr) && stripCovers(tw, r + dr)) MG[i] = Math.min(HG[i], g - 0.3);
      else if (best * r < 4.4) MG[i] = Math.min(HG[i], g);
    }
  }
}
const STRIP = 8; // полуширина ленты русла
// ряды ленты вдоль ручья: от края подробной заплатки истока до шахты
const SR0 = W.SRC_R + SRC.A0, SDR = 0.8, SN = Math.floor((SR0 - (W.PIT - 7)) / 0.8) + 1;
const STRIP_ON = {};
// лента закрывает радиус r: оба соседних ряда существуют
function stripCovers(tw, r) {
  const f = (SR0 - r) / SDR, k = Math.floor(f);
  if (k < 0 || k + 1 >= SN) return false;
  return STRIP_ON[tw][k] === 1 && STRIP_ON[tw][k + 1] === 1;
}

// Уровень дна у чаши (берём луг перед ней), кромка водопада и сам пруд
function setupSources() {
  for (const s of SOURCES) {
    const cx = Math.cos(s.tw), cz = Math.sin(s.tw);
    s.base = rawHeight(cx * (W.SRC_R - 14), cz * (W.SRC_R - 14)) - 0.3;
    // гребень хребта за истоком: самая высокая точка гор в створе ручья
    let ridge = 0;
    for (let r = W.SRC_R + 20; r < W.OUTER - 10; r += 4)
      for (let l = -24; l <= 24; l += 8) ridge = Math.max(ridge, rawHeight(Math.cos(s.tw + l / r) * r, Math.sin(s.tw + l / r) * r));
    // кромка водопада — на ~60% высоты массива: над ней ещё порядочно скалы, а родник в глубине
    s.H = clamp(ridge * 0.62 - s.base, 95, 135);
    s.Hm = clamp(ridge * 1.04 - s.base, s.H * 1.4, s.H * 2.0);
    // кромка: внешний край верха скалы на оси ручья
    let a = 0;
    for (; a < 14; a += 0.05) {
      const x = cx * (W.SRC_R + a), z = cz * (W.SRC_R + a);
      if (a + 2 >= srcEdge(x, z) + 0.9) break;
    }
    s.lipA = a;
    const fallH = s.H - 2.2, T = Math.sqrt((2 * fallH) / 9.8);
    s.hitA = a - SRC.VH * T; // куда бьёт струя
    s.pc = s.hitA - 0.5;     // центр заводи
    const r = W.SRC_R + s.pc;
    POOLS.push({ x: cx * r, z: cz * r, level: s.base - 0.45, dx: -cx, dz: -cz, rad: SRC.POOL, src: true, s });
  }
  srcOn = true;
}
function buildPatches() {
  const { NA, NL, CELL, A0, AR, LR } = SRC;
  for (const s of SOURCES) {
    const F = new Float32Array(NA * NL);
    for (let i = 0; i < NA; i++) {
      const a = A0 + i * CELL, r = W.SRC_R + a;
      for (let j = 0; j < NL; j++) {
        const l = -LR + j * CELL, th = s.tw + l / r, x = Math.cos(th) * r, z = Math.sin(th) * r;
        const coarse = applyChannel(sampleGrid(HG, x, z), x, z);
        const fine = applyChannel(rawHeight(x, z), x, z);
        // у краёв заплатка сходится с общей сеткой, чтобы не было ступеньки
        const w = smoothstep(0, 6, Math.min(a - A0, AR - a, LR - Math.abs(l)));
        F[i * NL + j] = coarse + (fine - coarse) * w;
      }
    }
    PATCHES.push({ tw: s.tw, F });
  }
  // общую сетку под заплаткой прячем: каждый её узел ниже самой низкой точки заплатки
  // в радиусе 8 м — тогда её крупные треугольники нигде не проткнут подробный рельеф
  const reach = Math.ceil(8 / CELL);
  for (let ri = 0; ri < ROWS; ri++) {
    const r = radii[ri], a = r - W.SRC_R;
    if (a < A0 || a > AR) continue;
    for (let c = 0; c < COLS; c++) {
      const th = (c / COLS) * TAU;
      for (const P of PATCHES) {
        const l = angDiff(th, P.tw) * r;
        if (Math.abs(l) > LR) continue;
        const ia = Math.round((a - A0) / CELL), il = Math.round((l + LR) / CELL);
        let mn = 1e9;
        for (let i = Math.max(0, ia - reach); i <= Math.min(NA - 1, ia + reach); i++)
          for (let j = Math.max(0, il - reach); j <= Math.min(NL - 1, il + reach); j++) mn = Math.min(mn, P.F[i * NL + j]);
        const k = ri * COLS + c, sink = smoothstep(0.5, 6, Math.min(a - A0, AR - a, LR - Math.abs(l)));
        MG[k] += (Math.min(MG[k], mn - 1.0) - MG[k]) * sink;
      }
    }
  }
}
function buildPatchMesh(scene, material, P) {
  const { NA, NL, CELL, A0, LR } = SRC, n = new THREE.Vector3();
  const pos = new Float32Array(NA * NL * 3), nor = new Float32Array(NA * NL * 3), bb = new Float32Array(NA * NL * 2), idx = [];
  for (let i = 0; i < NA; i++) {
    const r = W.SRC_R + A0 + i * CELL;
    for (let j = 0; j < NL; j++) {
      const th = P.tw + (-LR + j * CELL) / r, x = Math.cos(th) * r, z = Math.sin(th) * r, k = (i * NL + j) * 3;
      // чуть выше общей сетки, чтобы у краёв не мерцали две поверхности
      pos[k] = x; pos[k + 1] = P.F[i * NL + j] + 0.03; pos[k + 2] = z;
      normalAt(x, z, n, 0.35);
      nor[k] = n.x; nor[k + 1] = n.y; nor[k + 2] = n.z;
      blockAttr(x, z, bb, (i * NL + j) * 2);
    }
  }
  for (let i = 0; i < NA - 1; i++)
    for (let j = 0; j < NL - 1; j++) {
      const v00 = i * NL + j, v01 = v00 + 1, v10 = v00 + NL, v11 = v10 + 1;
      idx.push(v00, v01, v10, v01, v11, v10);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('aB', new THREE.BufferAttribute(bb, 2));
  g.setIndex(idx);
  const mesh = new THREE.Mesh(g, material);
  mesh.matrixAutoUpdate = false;
  scene.add(mesh);
}

// Заплатка под утёс: мелкая круговая сетка по точной высоте, полярная сетка под ней притоплена
const CRAG_R = 27;
function sinkUnderCrag() {
  const C = W.CRAG;
  for (let ri = 0; ri < ROWS; ri++) {
    const r = radii[ri];
    if (Math.abs(r - C.r) > CRAG_R + 4) continue;
    for (let c = 0; c < COLS; c++) {
      const th = (c / COLS) * TAU, x = Math.cos(th) * r, z = Math.sin(th) * r;
      const d = Math.hypot(x - C.x, z - C.z);
      if (d > CRAG_R) continue;
      const i = ri * COLS + c;
      MG[i] = Math.min(MG[i], HG[i] - 0.7 * smoothstep(CRAG_R, CRAG_R - 6, d));
    }
  }
}
function buildCragPatch(scene, material) {
  const C = W.CRAG, SEG = 112, n = new THREE.Vector3();
  const rings = [0];
  for (let r = 0.5; r < CRAG_R; r += r < 17 ? 0.45 : 1.0) rings.push(r);
  rings.push(CRAG_R);
  const pos = [], nor = [], idx = [];
  for (let j = 0; j < rings.length; j++) {
    const rr = rings[j];
    for (let i = 0; i < SEG; i++) {
      const a = (i / SEG) * TAU, x = C.x + Math.cos(a) * rr, z = C.z + Math.sin(a) * rr;
      pos.push(x, heightAt(x, z) + 0.03, z);
      normalAt(x, z, n, 0.3);
      nor.push(n.x, n.y, n.z);
    }
  }
  for (let j = 0; j < rings.length - 1; j++) {
    const a0 = j * SEG, b0 = a0 + SEG;
    for (let i = 0; i < SEG; i++) {
      const i1 = (i + 1) % SEG;
      if (j === 0) { if (i1 === 0) continue; idx.push(a0, b0 + i, b0 + i1); continue; }
      idx.push(a0 + i, b0 + i, a0 + i1, a0 + i1, b0 + i, b0 + i1);
    }
  }
  // первое кольцо замыкаем отдельно
  idx.push(0, SEG + SEG - 1, SEG);
  // Обход выше идёт по часовой стрелке, если смотреть сверху, — лицевая сторона заплатки смотрела вниз.
  // Обычно её тогда не было видно вовсе: рисовалась притопленная на 0.7 м грубая сетка под ней, и трава
  // (она стоит по точной высоте) висела над ней в воздухе. А когда герой лез по стене, скала рисуется
  // с обеих сторон — и вокруг утёса проступала тёмная изнанка заплатки («пятно»). Разворачиваем треугольники.
  for (let t = 0; t < idx.length; t += 3) { const s = idx[t + 1]; idx[t + 1] = idx[t + 2]; idx[t + 2] = s; }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  const mesh = new THREE.Mesh(g, material);
  mesh.matrixAutoUpdate = false;
  mesh.frustumCulled = false;
  scene.add(mesh);
}

// Земля вокруг ствола «Подъёмника»: кольцо по точной высоте вместо вырезанных ячеек сетки.
function buildLiftApron(scene, material) {
  const rr = [LIFT.RS + 0.1, 4.6, 6, 7.5, 9, 10.5], SEG = 40, n = new THREE.Vector3();
  const pos = [], nor = [], idx = [];
  rr.forEach((r, k) => {
    for (let i = 0; i <= SEG; i++) {
      const a = (i / SEG) * TAU, x = LIFT.X + Math.cos(a) * r, z = LIFT.Z + Math.sin(a) * r;
      pos.push(x, heightAt(x, z) + (k === rr.length - 1 ? -0.03 : 0.02), z);
      normalAt(x, z, n, 1.5);
      nor.push(n.x, n.y, n.z);
      if (k && i) { const d = pos.length / 3 - 1, c = d - 1, b = d - SEG - 1, a1 = b - 1; idx.push(a1, b, c, b, d, c); }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aB', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2));
  g.setIndex(idx);
  const mesh = new THREE.Mesh(g, material);
  mesh.matrixAutoUpdate = false;
  scene.add(mesh);
}

// Лента русла: узкая полоса рельефа вдоль ручья, построенная по точной высоте heightAt.
// По краям она лежит на сетке, в середине — повторяет врезанное русло.
function buildChannelStrips(scene, material) {
  // только само русло и узкая кромка; на водопадах (где русла нет) ленты нет
  const offs = [-STRIP, -6.6, -5.4, -4.6, -4.0, -3.5, -3.1, -2.7, -2.2, -1.4, 0, 1.4, 2.2, 2.7, 3.1, 3.5, 4.0, 4.6, 5.4, 6.6, STRIP];
  const K = offs.length, n = new THREE.Vector3();
  for (const th of W.STREAMS) {
    const cx = Math.cos(th), cz = Math.sin(th), px = -cz, pz = cx;
    const pos = [], nor = [], idx = [];
    let row = 0, prevOk = false;
    for (let k = 0; k < SN; k++) {
      const r = SR0 - k * SDR;
      if (!STRIP_ON[th][k] || (wallPatch?.th === th && r >= radii[wallPatch.firstRow] && r <= radii[wallPatch.lastRow])) {
        prevOk = false;
        continue;
      }
      for (let k = 0; k < K; k++) {
        const o = offs[k], x = cx * r + px * o, z = cz * r + pz * o;
        pos.push(x, heightAt(x, z) + (Math.abs(o) > 7 ? 0.02 : 0), z);
        normalAt(x, z, n, Math.abs(o) > 4.3 ? 0.8 : 0.3);
        nor.push(n.x, n.y, n.z);
      }
      if (prevOk) {
        const a = (row - 1) * K, b = row * K;
        for (let k = 0; k < K - 1; k++) idx.push(a + k, b + k, a + k + 1, a + k + 1, b + k, b + k + 1);
      }
      row++; prevOk = true;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setIndex(idx);
    const mesh = new THREE.Mesh(g, material);
    mesh.matrixAutoUpdate = false;
    mesh.frustumCulled = false;
    scene.add(mesh);
  }
}

const terrainMat = () => mat({
  defines: LITE ? { WET: 1, LITE: 1 } : { WET: 1 }, // мокрые скалы у водопадов — только у земли и камня (трава, вода и прочее их не считают)
  vertexShader: /* glsl */ `
    attribute vec2 aB; varying vec2 vB;
    varying vec3 vRel; varying vec3 vN;
    void main(){
      vRel = position - cameraPosition; vN = normal; vB = aB;
      gl_Position = projectionMatrix * (viewMatrix * vec4(position, 1.0));
    }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D uHmap, uRockWall, uRockPlain, uGround, uRockMtn, uGrass, uPath;
    varying vec3 vRel; varying vec3 vN; varying vec2 vB;
    float lumOf(vec3 c){ return dot(c, vec3(0.30, 0.59, 0.11)); }
    // Вплотную (от первого лица, у стены) текстура растянута и видны её пиксели квадратиками.
    // Сглаживаем переход между текселями (кривая вместо прямой) — без лишних выборок; включается только у камеры.
    float nearT;
    vec2 suv(vec2 uv, float res){
      if (nearT <= 0.0) return uv;
      vec2 p = uv*res + 0.5, i = floor(p), f = p - i;
      f = f*f*f*(f*(f*6.0 - 15.0) + 10.0);
      return mix(uv, (i + f - 0.5)/res, nearT);
    }
    void main(){
      vec3 vW = cameraPosition + vRel;
      vec3 n = normalize(vN);
      // При отдельном проходе изнанки Three.js уже меняет порядок обхода.
      #ifdef FLIP_SIDED
      n = -n;
      #else
      if (!gl_FrontFacing) n = -n;
      #endif
      float camD = length(vRel);
      nearT = 1.0 - smoothstep(1.5, 4.0, camD);
      float rr = length(vW.xz);
      // перевал и большой мир за кольцом: внизу — луг, а не горы
      float passA = abs(mod(atan(vW.z, vW.x) - ${PASS.th.toFixed(3)} + 9.42478, 6.28319) - 3.14159) * rr;
      float lowK = ${PASS.open ? 1 : 0}.0 * (1.0 - smoothstep(${PASS.hw + 6}.0, ${PASS.hw + 30}.0, passA)) + smoothstep(${W.OUTER + 30}.0, ${W.OUTER + 120}.0, rr);
      float mtnK = max(smoothstep(14.0, 34.0, vW.y), smoothstep(196.0, 218.0, rr) * (1.0 - clamp(lowK, 0.0, 1.0) * (1.0 - smoothstep(18.0, 34.0, vW.y)))); // «горность»: форма, трава, снег
      float deepK = smoothstep(8.0, 50.0, -vW.y);
      // шахты под озером (и концы туннелей): ниже −190 м и вне шахты — только голый камень, без гор, травы и снега
      float mineW = smoothstep(-157.0, -168.0, vW.y) * smoothstep(58.0, 66.0, rr);
      rr = mix(rr, 120.0, mineW); mtnK *= 1.0 - mineW;
      // Производные берём относительно камеры: вблизи скалы соседние пиксели
      // отличаются на доли миллиметра. Вектор уже направлен к зрителю.
      // Разворот по знаку Y на отвесе менял свет на противоположный через пиксель.
      vec3 dpx = dFdx(vRel), dpy = dFdy(vRel);
      vec3 fn = normalize(cross(dpx, dpy));
      // в горах грани чуть жёстче; а крупные плоскости глыб и так заданы самой формой
      vec3 ng = normalize(mix(n, fn, 0.4 + 0.2*mtnK));
      float steepM = smoothstep(0.2, 0.5, 1.0 - min(ng.y, fn.y + 0.25));
      float facet = vnoise(vW.xz*0.035 + 3.0);
      float facet2 = vnoise(vW.xz*0.012 - 5.0);

      // Трава закрывает землю почти везде на лугу, тогда скала не видна вовсе и 8 выборок текстур
      // можно не делать. Маску травы считаем заранее (по нормали), а скалу — только там, где она нужна.
      float gn0 = mix(n.y, ng.y, mtnK);
      // Сам треугольник крутой (зуб скалы у подножия стены), а сглаженная нормаль от соседнего пола
      // «смотрит вверх» — раньше такой зуб красился травой: зелёный шип на стене. Решает настоящий наклон грани.
      gn0 = min(gn0, fn.y + 0.25);
      float gm0 = smoothstep(mix(0.72, 0.70, mtnK), mix(0.86, 0.84, mtnK), gn0 + (vnoise(vW.xz*0.9)-0.5)*0.08) * (1.0 - smoothstep(84.0, 104.0, vW.y + facet*10.0)) * (1.0 - smoothstep(-235.0, -262.0, vW.y)) * (1.0 - mineW); // на дне шахты и в шахтах травы нет: галька и камень
      vec3 rock = vec3(0.35, 0.3, 0.28), nn = n;
      float snow = 0.0;
      if (gm0 < 0.995) {
      // ---- скала: нарисованные текстуры ----
      // Стены спуска, кольца и бездны — тёплые земляные плиты со мхом (текстура стены);
      // внешние горы — серый камень (отдельная текстура). Отвесные места проецируются по двум
      // осям и плавно переходят друг в друга; плоские — светлая скала сверху.
      // На рёбрах сглаженная нормаль может смотреть вдоль грани. Даём
      // её настоящей нормали больший вес при выборе проекции текстуры.
      vec2 axz = pow(abs(mix(ng.xz, fn.xz, 0.6)) + 1e-3, vec2(4.0));
      float wx = axz.x / (axz.x + axz.y);
      vec3 tW = texture2D(uRockWall, suv(vW.zy*0.085, 1024.0)).rgb * wx + texture2D(uRockWall, suv(vW.xy*0.085 + 0.31, 1024.0)).rgb * (1.0 - wx);
      vec3 tP = texture2D(uRockPlain, suv(vW.xz*0.12 + 0.17, 512.0)).rgb;
      rock = mix(tP, tW, steepM);
      // Переход земляные стены → серые горы: граница рваная (по шуму), растянута на ~25 м высоты
      // и по радиусу, так что горы не «начинаются» ровной линией
      float mixK = clamp(smoothstep(8.0, 36.0, vW.y + (facet - 0.5)*26.0 + (vnoise(vW.xz*0.11) - 0.5)*10.0)
                  + smoothstep(188.0, 222.0, rr + (facet2 - 0.5)*30.0) - 0.0, 0.0, 1.0);
      // Серые горы. Масштаб плавно растёт от подножия к хребту: у долины плитка 20 м, в горах 60 м
      // серый камень гор считаем только там, где он виден: в долине и в шахте это 3–6 выборок текстур даром
      if (mixK > 0.002) {
      float bigK = smoothstep(190.0, 218.0, rr);
      vec3 tM = vec3(0.0);
      if (bigK < 0.999) {
        vec3 a1 = texture2D(uRockMtn, vW.zy*0.05).rgb * wx + texture2D(uRockMtn, vW.xy*0.05 + 0.31).rgb * (1.0 - wx);
        tM += mix(texture2D(uRockMtn, vW.xz*0.06 + 0.17).rgb, a1, steepM) * (1.0 - bigK);
      }
      if (bigK > 0.001) {
        vec3 a2 = texture2D(uRockMtn, vW.zy*0.017).rgb * wx + texture2D(uRockMtn, vW.xy*0.017 + 0.31).rgb * (1.0 - wx);
        tM += mix(texture2D(uRockMtn, vW.xz*0.024 + 0.17).rgb, a2, steepM) * bigK;
      }
      tM = mix(vec3(lumOf(tM)), tM, 0.78) * vec3(0.98,0.98,1.02);
      // Глыбы: у каждой свой оттенок (серо-бурые, песочные, тёплые), между ними тёмные швы
      // (vB.x — шов, vB.y — оттенок из ячеек глыб в terrain.js)
      float bt = vB.y;
      tM *= 1.0 + bt*0.42;
      tM = mix(tM, tM * vec3(1.16,1.04,0.84), smoothstep(0.05, 0.4, bt));     // песочные
      tM = mix(tM, tM * vec3(0.86,0.9,1.0), smoothstep(-0.05, -0.4, bt));      // холодные серые
      tM *= 1.0 - vB.x * 0.62;
      rock = mix(rock, tM, mixK);
      }
      // контраст: картинка нарисована мягко, а в игре её надо читать издалека
      rock = pow(rock, vec3(1.3)) * 1.2;
      // Рисунок вдали усредняется в ровный цвет, поэтому структуру горы задаёт форма:
      // широкие и тонкие пласты, тёмные щели между ними, стенки темнее полок
      float yw = vW.y + (facet - 0.5)*7.0;
      float tang = atan(vW.z, vW.x) * length(vW.xz);
      float strata = vnoise(vec2(tang*0.006, yw*0.11));
      float seam = smoothstep(0.1, 0.0, abs(fract(yw*0.05) - 0.5) - 0.43) * steepM;
      #ifdef LITE
      float thin = 0.5, joint = 0.0;
      #else
      float thin = vnoise(vec2(tang*0.025, yw*0.5));
      float jn = vnoise(vec2(tang*0.07 + floor(yw*0.05)*3.7, vW.y*0.004));
      float joint = smoothstep(0.06, 0.0, abs(jn - 0.5)) * steepM;
      #endif
      rock *= (0.88 + 0.24*strata) * (0.97 + 0.06*thin);
      rock *= mix(1.1, 0.8, steepM) * (1.0 - seam*0.2 * (1.0 - mtnK*0.6) - joint*0.14);
      rock *= mix(1.0, 0.9 + 0.2*facet2, mtnK);
      // глубже — холоднее и темнее; высоко и вдали — серее (воздух и камень, а не охра)
      rock = mix(rock, vec3(lumOf(rock)) * vec3(0.78,0.86,1.02), deepK*0.85);
      rock = mix(rock, mix(vec3(lumOf(rock)), rock, 0.7) * vec3(0.94,0.96,1.0), mtnK*smoothstep(60.0, 220.0, camD)*0.6);
      // Мох: на верхах и пологих плечах глыб (где трава уже не держится) и рваными языками,
      // стекающими с краёв вниз по стенке. Только в шахте — наверху скалы остаются как были.
      {
        float mk = smoothstep(-60.0, -100.0, vW.y) * (1.0 - mineW);   // в шахтах мха нет
        if (mk > 0.0) {
          float mn = vnoise(vW.xz*0.55 + vW.y*0.3);
          #ifndef LITE
          mn = mn * 0.6 + vnoise(vW.xz*2.1 - vW.y*0.9) * 0.4;
          #endif
          float top = smoothstep(0.15, 0.6, ng.y + (mn - 0.5)*0.5);                  // плечи и верх
          // потёки по стене и пятна на боках — один шум, вытянутый по вертикали
          float sn = vnoise(vec2(dot(vW.xz, vec2(0.7, -0.7))*1.1, vW.y*0.1));
          float drip = smoothstep(0.5, 0.72, sn) * 0.8;
          float mpatch = 0.0;
          float moss = clamp(max(max(top, drip), mpatch) * smoothstep(0.3, 0.55, mn), 0.0, 1.0) * mk;
          vec3 mc = mix(vec3(0.16, 0.33, 0.17), vec3(0.30, 0.50, 0.22), mn);
          mc = mix(mc, mc * vec3(0.75, 1.0, 1.05), deepK);                          // в глубине — чуть бирюзовый
          rock = mix(rock, mc * (0.75 + 0.5*lumOf(rock)), moss * 0.85);
        }
      }
      // небольшой рельеф по яркости картинки: плиты чуть выпуклые и ловят свет
      #ifndef LITE
      float hh = lumOf(rock);
      vec3 r1 = cross(dpy, ng), r2 = cross(ng, dpx);
      float det = dot(dpx, r1);
      vec3 grad = sign(det) * (dFdx(hh)*r1 + dFdy(hh)*r2);
      // рельеф только на скале и сглаженный по яркости (на земле производные дают «пунктир»)
      float bumpK = smoothstep(0.15, 0.45, steepM) * smoothstep(60.0, 12.0, camD) * 0.12;
      nn = normalize(abs(det)*ng - bumpK*clamp(grad, vec3(-3.0), vec3(3.0)));
      #else
      nn = ng; // на телефоне без рельефа по картинке
      #endif
      // грани треугольников нужны только скалам; на траве и тропах свет считаем по гладкой нормали
      nn = normalize(mix(n, nn, smoothstep(0.12, 0.42, 1.0 - ng.y)));
      // снег — только на самых высоких вершинах и в их складках
      float snowLine = 168.0 + facet2*18.0 + (1.0 - ng.y)*30.0; // хребет стал выше — снег только на самых пиках
      snow = smoothstep(snowLine, snowLine + 10.0, vW.y) * smoothstep(0.45, 0.72, ng.y + (facet - 0.5)*0.25);

      }
      // ---- трава ----
      // Нарисованный газон в двух масштабах (8 и 32 м, второй повёрнут): рисунок не повторяется.
      // Цвет подтягиваем к цвету настоящих травинок (grassCol), чтобы стебли не торчали
      // из чужого по тону ковра; от рисунка берём пучки, тёмные низины и светлые пятна.
      vec4 hm = texture2D(uHmap, vW.xz/(2.0*uExt)+0.5);
      // Карта (тропы, вода) описывает землю под точкой. Острова, уступы и плиты спуска стоят высоко над ней —
      // для них тропы и мокрой гальки (озеро далеко внизу) нет, иначе их верх был серым и тёмным, без травы.
      float aboveG = step(hm.r + 1.5, vW.y);
      hm.b *= 1.0 - aboveG; hm.a = mix(hm.a, -2.0, aboveG);
      float gm = gm0;
      vec3 alb = rock; vec4 d2 = vec4(0.5); vec3 pA = vec3(0.55);
      // трава и тропа считаются только там, где они есть: на скалах и стенах (gm = 0) это 8 выборок текстур даром
      if (gm > 0.004) {
        vec3 gA = texture2D(uGrass, suv(vW.xz*0.12, 512.0)).rgb;
      #ifdef LITE
        vec3 gB = gA;
      #else
        vec3 gB = texture2D(uGrass, vec2(vW.z, -vW.x)*0.031 + 0.37).rgb;
      #endif
        d2 = texture2D(uDetail, vec2(vW.z, -vW.x)*0.027 + 0.37);
        vec3 grass = grassCol(vW);
        grass = mix(grass, vec3(0.40,0.47,0.24), smoothstep(20.0, 80.0, vW.y));
        float gl = lumOf(gA)*0.65 + lumOf(gB)*0.35;
        grass = mix(grass * (0.45 + 1.25*gl), mix(gA, gB, 0.35) * vec3(0.70,0.80,0.62), 0.4);
        grass *= 0.88 + 0.24*d2.b;
        // у скал на пологих полках трава переходит в каменистую землю (старая текстура земли)
        vec3 scree = texture2D(uGround, suv(vW.xz*0.22, 512.0)).rgb * vec3(0.9,0.88,0.85);
        alb = mix(rock, mix(scree, grass, smoothstep(0.35, 0.8, gm + (1.0 - mtnK))), smoothstep(0.0, 0.3, gm));

        // Граница трава ↔ камень: рваная (по пятнам), с тёмной каймой дёрна и мшистым ободком на камне —
        // трава не «обрезана» по линии, а вползает на камень языками и затеняет стык
        float ge = gm * (1.0 - gm) * 4.0;
        alb = mix(alb, alb * vec3(0.78, 0.9, 0.72), ge * 0.5);
        alb = mix(alb, vec3(0.20, 0.36, 0.16) * (0.8 + 0.5*d2.b), ge * 0.22 * (1.0 - mtnK));

        // ---- тропы и вытоптанные проплешины (канал B карты) ----
        // Край рваный — в него заходят языки травы. Грунт — нарисованная тропа в двух масштабах (10 и 38 м).
        pA = texture2D(uPath, suv(vW.xz*0.1, 512.0)).rgb;
      #ifdef LITE
        vec3 pB = pA;
      #else
        vec3 pB = texture2D(uPath, vec2(vW.z, -vW.x)*0.026 + 0.21).rgb;
      #endif
        float e = hm.b + (d2.b - 0.5)*0.5 + (lumOf(pA) - 0.55)*0.35*smoothstep(70.0, 18.0, camD);
        float dirtK = smoothstep(0.36, 0.5, e);
        float core = smoothstep(0.55, 0.9, e);
        vec3 soil = mix(pA, pB, 0.25);
        soil = mix(vec3(lumOf(soil)), soil, 0.85) * vec3(0.92,0.9,0.86); // чуть спокойнее: не оранжевая
        soil = mix(soil*0.84, soil*1.05, core);
        alb = mix(alb, soil, dirtK * gm);
      }
      // у воды: мокрая галька (та же скала, темнее и холоднее)
      float wd = hm.a;
      float wet = smoothstep(-0.45, 0.0, wd) * (1.0 - mtnK);
      vec3 pebble = rock * vec3(0.7,0.74,0.8) * (0.85 + 0.3*lumOf(pA)); // мокрая галька: та же скала, темнее и холоднее
      alb = mix(alb, pebble, wet);
      alb *= 1.0 - smoothstep(-0.1, 0.6, wd)*0.35;
      alb = mix(alb, vec3(0.90,0.92,0.97), snow);
      float upperMine = smoothstep(-277.0,-205.0,vW.y);
      alb *= mix(vec3(1.0),mix(vec3(1.14,.87,.76),vec3(.91,1.06,1.24),upperMine),mineW);
      alb += mineW*upperMine*smoothstep(.34,.90,n.y)*vec3(.08,.11,.14);   // в шахтах камень тёмный, тёплый (бурый)

      // на дне шахты темно, но не чёрно: мягкое голубое свечение от воды, кристаллов и грибов
      float deepGlow = smoothstep(-150.0, -230.0, vW.y) * (1.0 - smoothstep(52.0, 84.0, rr));
      alb = alb * (1.0 + deepGlow * 0.6);
      float ao = 1.0 - mtnK*0.1*(1.0-facet2);
      vec3 c = shade(alb, nn, shadowAt3(vW)) * ao;
      c += alb * vec3(0.10, 0.20, 0.25) * deepGlow;
      float warmFace = 0.5 + 0.5*dot(nn,vec3(-0.48,0.72,0.50));
      c += mineW * (0.17 + 0.24*warmFace) * (alb + vec3(0.31,0.33,0.37));
      // к концу первого туннеля камень темнеет и теплеет: впереди тёмная пещера (cave.js), без резкого перехода
      c = mix(c, c * vec3(0.3, 0.26, 0.24), mineW * smoothstep(84.0, 124.0, length(vW.xz)));
      gl_FragColor = vec4(applyFog(c, vW), 1.0);
    }`,
});

// Туннели: начало хода, уровень пола у входа и полоса стены шахты (клетки сетки), которую заменит стена с аркой
function setupTunnels() {
  for (const T of TUNNELS) {
    const rw = pitR(T.dx * W.PIT, T.dz * W.PIT);
    T.x = T.dx * (rw - 2); T.z = T.dz * (rw - 2);
    // стена шахты неровная: начало хода (t = 0) ставим к самому выступающему месту её подножия по ширине арки
    const F = heightAt(T.x - T.dx * 3, T.z - T.dz * 3);
    let tmin = 3;
    const HW0 = T.hw * (1 + GROT_W);
    for (let w = -HW0; w <= HW0 + 1e-6; w += 0.5) {
      for (let t = -8; t < tmin; t += 0.1) {
        if (heightAt(T.x + T.dx * t + T.nx * w, T.z + T.dz * t + T.nz * w) > F + 0.8) { tmin = t; break; }
      }
    }
    T.x += T.dx * (tmin - 0.3); T.z += T.dz * (tmin - 0.3);
    T.F0 = heightAt(T.x - T.dx * 1.5, T.z - T.dz * 1.5);   // уровень пола шахты прямо перед входом: порога нет
    T.ready = true;
    // полоса: по углу — ширина арки с запасом, по радиусу — вся стена (от пола перед ней до уступа над ней)
    const half = (T.hw * (1 + GROT_W) + 5) / rw, c0 = Math.floor(((T.th - half) / TAU) * COLS), c1 = Math.ceil(((T.th + half) / TAU) * COLS);
    let lo = 1e9, hi = -1e9;
    for (let c = c0; c <= c1; c++) { const a = (c / COLS) * TAU, pr = pitR(Math.cos(a) * W.PIT, Math.sin(a) * W.PIT); lo = Math.min(lo, pr); hi = Math.max(hi, pr); }
    let iA = 0; while (iA < ROWS - 1 && radii[iA + 1] <= lo - 4) iA++;
    let iB = iA; while (iB < ROWS - 1 && radii[iB] < hi + 3) iB++;
    T.band = { c0: ((c0 % COLS) + COLS) % COLS, n: c1 - c0, iA, iB, rA: radii[iA], rB: radii[iB], cols: COLS };
  }
}
function inTunnelBand(ri, c) {
  for (const T of TUNNELS) {
    const b = T.band;
    if (b && ri >= b.iA && ri < b.iB && ((c - b.c0 + COLS) % COLS) < b.n) return true;
  }
  return false;
}

export function buildTerrain(scene, prepareWater) {
  // место чаш: идём вдоль ручья от края внутрь до подножия стены
  for (const th of W.STREAMS) {
    const cx = Math.cos(th), cz = Math.sin(th);
    let r = W.R + 2;
    while (r > W.HOLE + 8 && rawHeight(cx * r, cz * r) > -11.5) r -= 0.25;
    const pr = r - 3.4;
    POOLS.push({ x: cx * pr, z: cz * pr, level: 0, dx: -cx, dz: -cz, rTop: r + 5.5, rad: 5.4, hit: 3 });
  }
  setupSources();
  for (let ri = 0; ri < ROWS; ri++) {
    const r = radii[ri];
    for (let c = 0; c < COLS; c++) {
      const th = (c / COLS) * TAU;
      HG[ri * COLS + c] = rawHeight(Math.cos(th) * r, Math.sin(th) * r);
    }
  }

  carveStreams();
  sinkUnderCrag();

  // уровень воды в чаше — чуть ниже самого низкого берега
  for (const p of POOLS) {
    if (p.src) {
      // пруд под истоком — расширение ручья: уровень тот же, что у русла на выходе из него,
      // поэтому между прудом и ручьём нет ни ступеньки, ни двух плоскостей воды
      const r = W.SRC_R + p.s.pc - SRC.POOL / 0.55 - 0.6;
      p.level = sampleGrid(WG, Math.cos(p.s.tw) * r, Math.sin(p.s.tw) * r);
      continue;
    }
    let lo = 1e9;
    for (let a = 0; a < 16; a++) {
      const x = p.x + Math.cos(a * 0.3927) * 5.3, z = p.z + Math.sin(a * 0.3927) * 5.3;
      if (streamAt(x, z) < 0.2 && Math.hypot(x, z) < Math.hypot(p.x, p.z) + 2) lo = Math.min(lo, heightAt(x, z));
    }
    p.level = lo - 0.12;
  }

  buildPatches();
  setupTunnels();
  prepareWater?.();

  const material = rockMat = terrainMat();
  // Обратная сторона скал — отдельным проходом после всех лицевых. Там, где поверхность скалы делает
  // складку (уступы, трещины), её изнанка смотрит на камеру, а односторонняя отрисовка её не рисовала:
  // в камне была щель, через которую видно насквозь. Изнанка за лицевой стеной отбрасывается тестом
  // глубины ещё до шейдера, поэтому почти ничего не стоит (в отличие от двусторонней отрисовки, +50%).
  const back = rockMat.clone();
  back.uniforms = rockMat.uniforms; back.side = THREE.BackSide;
  rockMat.userData.back = back;
  const SECT = 8, per = COLS / SECT;
  // расстояние от оси «Подъёмника» до ячейки сетки (по ближайшей точке ячейки)
  const r0 = (ri, col) => {
    const r = Math.hypot(LIFT.X, LIFT.Z), a = angDiff(Math.atan2(LIFT.Z, LIFT.X), (col / COLS) * TAU), da = TAU / COLS;
    return Math.hypot(Math.max(radii[ri] - r, r - radii[ri + 1], 0), Math.max(-a, a - da, 0) * r);
  };
  const n = new THREE.Vector3();
  for (let s = 0; s < SECT; s++) {
    const pos = new Float32Array(ROWS * (per + 1) * 3);
    const nor = new Float32Array(ROWS * (per + 1) * 3);
    const bb = new Float32Array(ROWS * (per + 1) * 2); // шов и оттенок глыбы
    const idx = [];
    let p = 0, q = 0;
    for (let ri = 0; ri < ROWS; ri++) {
      const r = radii[ri];
      for (let ci = 0; ci <= per; ci++) {
        const c = (s * per + ci) % COLS;
        const th = (c / COLS) * TAU;
        const x = Math.cos(th) * r, z = Math.sin(th) * r;
        pos[p] = x; pos[p + 1] = MG[ri * COLS + c]; pos[p + 2] = z;
        normalAt(x, z, n, r < W.R + 10 ? 0.45 : 1.5);
        nor[p] = n.x; nor[p + 1] = n.y; nor[p + 2] = n.z;
        if (r > W.MEADOW - 24) blockAttr(x, z, bb, q);
        p += 3; q += 2;
      }
    }
    for (let ri = 0; ri < ROWS - 1; ri++) {
      for (let ci = 0; ci < per; ci++) {
        const a = ri * (per + 1) + ci, b = a + 1, c = a + per + 1, d = c + 1;
        const col = s * per + ci;
        if (wallPatch && ri >= wallPatch.firstRow && ri < wallPatch.lastRow && col >= wallPatch.firstCol && col < wallPatch.lastCol) continue;
        if (r0(ri, col) < LIFT.RS) continue;   // ствол «Подъёмника»: землю вокруг рисует buildLiftApron
        if (inTunnelBand(ri, col)) continue;   // стену у входа в туннель рисует tunnels.js (с аркой)
        idx.push(a, b, c, b, d, c);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('aB', new THREE.BufferAttribute(bb, 2));
    g.setIndex(idx);
    const mesh = new THREE.Mesh(g, material);
    mesh.matrixAutoUpdate = false;
    scene.add(mesh);
  }
  if (wallPatch) buildWaterfallWall(scene, material);
  buildChannelStrips(scene, material);
  buildCragPatch(scene, material);
  buildLiftApron(scene, material);
  for (const P of PATCHES) buildPatchMesh(scene, material, P);
  bakeHeightTexture();
  reliefDone = true;
}

function buildWaterfallWall(scene, material) {
  const { firstRow, lastRow, firstCol, lastCol, bed } = wallPatch;
  const radialDetail = LITE ? 3 : 4, crossDetail = LITE ? 2 : 4;
  const columns = (lastCol-firstCol)*crossDetail+1, rows = (lastRow-firstRow)*radialDetail+1;
  const positions = [], indices = [], normals = [], normal = new THREE.Vector3();
  // Интерполируем координаты исходных рёбер. Граница плотной полосы совпадает с крупным мешем.
  for (let j=0;j<rows;j++) for (let i=0;i<columns;i++) {
    const ri=Math.min(lastRow-1,firstRow+Math.floor(j/radialDetail));
    const ci=Math.min(lastCol-1,firstCol+Math.floor(i/crossDetail));
    const dr=j/radialDetail+firstRow-ri, dc=i/crossDetail+firstCol-ci;
    const r=radii[ri]+(radii[ri+1]-radii[ri])*dr;
    const x=r*(COSC[ci]+(COSC[ci+1]-COSC[ci])*dc), z=r*(SINC[ci]+(SINC[ci+1]-SINC[ci])*dc);
    const edge=i===0||i===columns-1||j===0||j===rows-1;
    const base = sampleGrid(MG,x,z);
    const y = edge || bed(base,x,z) === base ? base : heightAt(x,z);
    positions.push(x,y,z);
    normalAt(x,z,normal,.24);
    normals.push(normal.x,normal.y,normal.z);
    if(i<columns-1&&j<rows-1) {
      const a=j*columns+i, b=a+1, c=a+columns;
      indices.push(a,b,c,b,c+1,c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  g.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));
  g.setAttribute('aB',new THREE.Float32BufferAttribute(new Float32Array(positions.length/3*2),2));
  g.setIndex(indices);
  const wallMat = material.clone();
  wallMat.uniforms = material.uniforms;
  wallMat.side = THREE.DoubleSide;
  const mesh = new THREE.Mesh(g, wallMat);
  mesh.userData.waterfallWall = true;
  scene.add(mesh);
}

// Убрать траву под постройкой: прямоугольник (hx×hz, повёрнут на rot) в текстуре высот
export function clearGrass(x, z, hx, hz, rot) {
  const tex = U.uHmap.value, d = tex.image.data, N = tex.image.width, cell = (2 * W.EXT) / N;
  const c = Math.cos(rot), s = Math.sin(rot), R = Math.hypot(hx, hz) + cell;
  for (let j = Math.floor((z - R + W.EXT) / cell); j <= Math.ceil((z + R + W.EXT) / cell); j++)
    for (let i = Math.floor((x - R + W.EXT) / cell); i <= Math.ceil((x + R + W.EXT) / cell); i++) {
      if (i < 0 || j < 0 || i >= N || j >= N) continue;
      const dx = (i + 0.5) * cell - W.EXT - x, dz = (j + 0.5) * cell - W.EXT - z;
      if (Math.abs(dx * c - dz * s) <= hx + cell && Math.abs(dx * s + dz * c) <= hz + cell) d[(j * N + i) * 4 + 1] = 0;
    }
  tex.needsUpdate = true;
}

export { bakeShadows };
// материал скал — им же покрыты островки-столпы
export let rockMat;
