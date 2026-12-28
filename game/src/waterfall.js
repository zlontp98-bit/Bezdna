import * as THREE from '../vendor/three.min.js';
import { mulberry32, SEED } from './noise.js';
import { mat, U } from './shaders.js';
import { W, SRC, SOURCES, POOLS, LAKE, poolDist, heightAt, waterAt, setWaterfallWall } from './terrain.js';
// озеро на дне шахты рисуется той же гладью, что и чаши под водопадами
const lakePool = { x: LAKE.x, z: LAKE.z, level: LAKE.level, rad: LAKE.r + 1.2, src: false };
import { smoothstep } from './noise.js';
import { groundAt, solidAt, solidObjectAt } from './solids.js';

// Вода ручьёв: гладь, водопады и сток по дну шахты — одна лента на ручей; у подножия — брызги и водяная пыль.
const G = 9.8;

// ---- мокрые скалы: карта сверху 512×512 на весь мир (как карта теней), r — сила, g/b — полоса высот ----
const WN = 512;
let wetData = null;
function wetDisc(x, z, rad, y0, y1) {
  const ext = U.uExt.value, k = WN / (2 * ext);
  if (!wetData) { wetData = new Uint8Array(WN * WN * 4); for (let i = 0; i < WN * WN; i++) { wetData[i * 4 + 1] = 255; wetData[i * 4 + 2] = 0; } }
  const cx = (x + ext) * k, cz = (z + ext) * k, rr = rad * k;
  const enc = (y) => Math.max(0, Math.min(255, Math.round(((y + 220) / 320) * 255)));
  for (let j = Math.max(0, Math.floor(cz - rr)); j <= Math.min(WN - 1, Math.ceil(cz + rr)); j++)
    for (let i = Math.max(0, Math.floor(cx - rr)); i <= Math.min(WN - 1, Math.ceil(cx + rr)); i++) {
      const d = Math.hypot(i + 0.5 - cx, j + 0.5 - cz) / rr;
      if (d > 1) continue;
      const o = (j * WN + i) * 4, w = Math.round(255 * Math.min(1, (1 - d) * 1.6));
      wetData[o] = Math.max(wetData[o], w);
      wetData[o + 1] = Math.min(wetData[o + 1], enc(y0));
      wetData[o + 2] = Math.max(wetData[o + 2], enc(y1));
    }
}
// мокро ли тут (брызги водопада, лужи у подножия): по той же карте, что и блеск камня
export function wetAt(x, y, z) {
  if (!wetData) return false;
  const ext = U.uExt.value, k = WN / (2 * ext);
  const i = Math.floor((x + ext) * k), j = Math.floor((z + ext) * k);
  if (i < 0 || j < 0 || i >= WN || j >= WN) return false;
  const o = (j * WN + i) * 4, dec = (b) => (b / 255) * 320 - 220;
  return wetData[o] > 80 && y > dec(wetData[o + 1]) - 0.5 && y < dec(wetData[o + 2]) + 0.5;
}
function finishWet() {
  if (!wetData) return;
  const t = new THREE.DataTexture(wetData, WN, WN, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; // высоты нельзя смешивать с соседями
  t.needsUpdate = true;
  U.uWet.value = t;
}

// ---- течение под струёй: ряды всех водопадов в сетке 4 м ----
const FLOW = [], FGRID = new Map(), FC = 4;
function buildFlowGrid() {
  for (const r of FLOW) {
    const R = r.hw + 1;
    for (let gx = Math.floor((r.x - R) / FC); gx <= Math.floor((r.x + R) / FC); gx++)
      for (let gz = Math.floor((r.z - R) / FC); gz <= Math.floor((r.z + R) / FC); gz++) {
        const key = gx + ',' + gz;
        if (!FGRID.has(key)) FGRID.set(key, []);
        FGRID.get(key).push(r);
      }
  }
}
// Сила воды в точке (x, y, z) — у груди героя. out.x/out.z — куда сносит (м/с), out.down — давит вниз (0..1).
export function fallPush(x, y, z, out) {
  out.x = 0; out.z = 0; out.down = 0;
  const list = FGRID.get(Math.floor(x / FC) + ',' + Math.floor(z / FC));
  if (!list) return out;
  let best = 0;
  for (const r of list) {
    const dy = y - r.y;
    if (dy < -1.6 || dy > 1.6) continue;
    const ox = x - r.x, oz = z - r.z;
    const across = Math.abs(ox * r.sd[0] + oz * r.sd[1]);
    if (across > r.hw * 0.9) continue;
    const th = Math.hypot(r.tx, r.tz), hx = th > 1e-3 ? r.tx / th : 0, hz = th > 1e-3 ? r.tz / th : 0;
    if (Math.abs(ox * hx + oz * hz) > 1.3) continue;
    const k = (1 - across / (r.hw * 0.9)) * (1 - Math.abs(dy) / 1.6);
    if (k <= best) continue;
    best = k;
    const sp = r.air ? 1.6 : 2.6; // по камню вода тащит вдоль, в падении — больше давит вниз
    out.x = hx * sp * Math.min(1, k * 2); out.z = hz * sp * Math.min(1, k * 2);
    out.down = Math.min(1, k * 2) * (r.air ? 1 : 0.3);
  }
  return out;
}

// ================== ручей целиком: одна лента от родника до озера ==================
// Раньше гладь ручья, каждый водопад и сток по дну были отдельными сетками со своими шейдерами — на стыках
// были видны «куски». Теперь у каждого ручья одна непрерывная полоса: ряды идут по воде от родника,
// через кромку, вниз по стене и по дну шахты до озера. Координата q — метры пути воды: рисунок течёт
// с одной скоростью везде, а вид (гладь или завеса) плавно зависит от крутизны ряда.
const DROP = 0.6;  // падение воды на 0.5 м пути, с которого начинается перепад
const FALL = 2.0;  // перепад ниже этого — каскад, вода остаётся гладью
const COLS = 9;    // точек поперёк ленты
export const STREAMS = [];

// Путь всех ручьёв считается до расстановки растений: деревья и грибы не ставим туда, где течёт вода.
let wallWaterfall;

// Сечения скалы заданы одним профилем. Между уступами поверхность крутая,
// на полках она пологая. Русло и меш получают одну и ту же высоту породы.
export function prepareWallWaterfall() {
  const stream = planStream(SOURCES[0].tw, null, true);
  const lip = stream.falls.at(-1);
  if (!lip || lip.src) return;
  const { th, lipR, y0, off } = lip;
  const cx=Math.cos(th), cz=Math.sin(th), px=-cz, pz=cx;
  const bottom=LAKE.level-.42, endR=LAKE.r-2.7;
  // Ширина: на кромке — как у ручья над ней, а падая, струя сжимается до ~5 м и дальше такой и идёт
  // (раньше вся завеса была 8.3 м и на полке −16 лежала широким «подносом»).
  const width=3.4, narrow=2.5;
  const halfAt = r => (width+(narrow-width)*smoothstep(lipR-.5,lipR-6,r))*(1+.07*(lipR-r)/(lipR-endR));
  const profile = [
    [lipR,y0], [lipR-1.4,y0-1.0], [lipR-4.7,-14.8],
    [lipR-6.0,-15.5], [lipR-10.0,-16.1], [lipR-11.4,-17.0],
    [lipR-15.8,-45.8], [lipR-17.0,-47.5], [lipR-21.0,-48.3],
    [lipR-22.3,-49.7], [lipR-28.8,-107.0],
    [endR+2.7,-170.0],[endR,bottom]
  ];
  const segment = r => {
    let i=0;
    while(i<profile.length-2&&r<profile[i+1][0])i++;
    return i;
  };
  const at = (r,i=segment(r)) => {
    const [a,h]=profile[i], [b,k]=profile[i+1];
    return h+(k-h)*Math.min(1,Math.max(0,(a-r)/(a-b)));
  };
  const shelf = i => i===3||i===7;
  // Плавные боковые откосы соединяют профиль с существующей скалой.
  const bed = (h,x,z) => {
    const r=x*cx+z*cz, w=Math.abs(x*px+z*pz-off), hw=halfAt(r);
    if(r>lipR+.8||r<endR-4||w>hw+7.4)return h;
    const i=segment(r), y=at(r,i);
    // Подход к полке и сход с края без резкой ступеньки в русле.
    const blend = (i===2 || i===6) ? smoothstep(profile[i][0],profile[i+1][0],r)
      : (i===4 || i===8) ? smoothstep(profile[i+1][0],profile[i][0],r) : +shelf(i);
    const clearance = 1.4 - 1.18*blend;
    const banks=1-smoothstep(hw+2.6,hw+7.4,w);
    const connect=smoothstep(lipR+.8,lipR-.9,r)*smoothstep(endR-4,endR-1.5,r);
    return h+(y-clearance-h)*banks*connect;
  };
  setWaterfallWall({th,rMin:endR-5,rMax:lipR+2,half:width+9,bed});
  // Чаша на полке −16 была 10.8 м в поперечнике — шире струи вдвое, гладь лежала «подносом» через всю полку.
  // Оставляем небольшую заводь под струёй (в ней по-прежнему можно поплавать).
  for (const p of POOLS) if (!p.src && Math.abs(Math.atan2(p.z,p.x)-th)<.02) p.rad=Math.min(p.rad,narrow+.9);
  const first = stream.rows.length;
  const lead = Math.min(first, 12);
  for (let i=0;i<lead;i++) {
    const r=stream.rows[first-lead+i];
    r.half+=(width-r.half)*smoothstep(0,lead-1,i);
  }
  const impacts=[];
  let settling=0;
  let lastPhase, fallStart = y0;
  for (let i=0;i<profile.length-1;i++) {
    const [r0,h0]=profile[i], [r1,h1]=profile[i+1];
    const n=Math.ceil(Math.hypot(r0-r1,h0-h1)/.74);
    for(let k=i===0?0:1;k<=n;k++){
      const t=k/n, r=r0+(r1-r0)*t;
      const x=cx*r+px*off,z=cz*r+pz*off;
      const surface = shelf(i)||(i===2||i===6)&&t>.65;
      const kind = surface?'run':'fall';
      const y = surface ? Math.max(at(r,i),heightAt(x,z)+.12) : at(r,i);
      if(surface&&lastPhase==='fall') {
        impacts.push([x,y,z,halfAt(r),px,pz]);
        settling=3.8;
      }
      if (!surface && lastPhase === 'run') fallStart = stream.rows.at(-1).c[1];
      lastPhase=kind;
      const foam = surface ? .88*smoothstep(0,3.8,settling) : 0;
      settling=Math.max(0,settling-.74);
      const row={kind,wallWaterfall:true,shaft:!surface,c:[x,y,z],sd:[px,pz],half:halfAt(r),drop:surface?0:Math.max(0,fallStart-y),hb:99,foam};
      if(surface)row.transition=0;
      if(i===profile.length-2)row.hb=y-LAKE.level;
      stream.rows.push(row);
    }
  }
  const [x,,z]=stream.rows.at(-1).c;
  lip.open=true;lip.type='wallWaterfall';lip.i0=first;lip.i1=stream.rows.length-1;
  lip.half=narrow;lip.y1=LAKE.level;lip.land=[x,LAKE.level,z];lip.impacts=impacts;
  finishRows(stream.rows,cx,cz);
  wallWaterfall=stream;
}

export function planWater(shaftOptions) {
  if (STREAMS.length) return STREAMS;
  for (const s of SOURCES) STREAMS.push(wallWaterfall?.th === s.tw ? wallWaterfall : planStream(s.tw, shaftOptions));
  if (wallWaterfall) {
    const waterfall = wallWaterfall.falls.at(-1);
    shaftOptions?.clearWallStones?.(wallWaterfall.rows.slice(waterfall.i0, waterfall.i1 + 1));
  }
  // точки воды (падение и сток по дну) в сетке 4 м — для waterNear
  for (const st of STREAMS) for (const r of st.rows) {
    if (r.kind === 'flat') continue;
    for (let u = -1; u <= 1.001; u += 0.5) {
      const x = r.c[0] + r.sd[0] * u * r.half, z = r.c[2] + r.sd[1] * u * r.half;
      const key = Math.floor(x / 4) + ',' + Math.floor(z / 4);
      (NEAR.get(key) || NEAR.set(key, []).get(key)).push([x, r.c[1], z]);
    }
  }
  return STREAMS;
}
const NEAR = new Map();
// Течёт ли вода рядом с предметом (x, y, z), у которого ширина rad и высота h: кроны над водопадом не нужны.
export function waterNear(x, y, z, rad, h) {
  const R = rad + 0.8;
  for (let gx = Math.floor((x - R) / 4); gx <= Math.floor((x + R) / 4); gx++)
    for (let gz = Math.floor((z - R) / 4); gz <= Math.floor((z + R) / 4); gz++) {
      const l = NEAR.get(gx + ',' + gz);
      if (l) for (const p of l) if (p[1] > y - 1.5 && p[1] < y + h + 1 && Math.hypot(p[0] - x, p[2] - z) < R) return true;
    }
  return false;
}

function planStream(th, shaftOptions, findMainLip = false) {
  const cx = Math.cos(th), cz = Math.sin(th), px = -cz, pz = cx;
  const R = [];
  for (let r = W.SRC_R + SRC.GORGE; r > W.PIT - 6; r -= 0.5) R.push(r);
  const lvl = R.map((r) => { const w = waterAt(cx * r, cz * r); return w > -1e8 ? w : heightAt(cx * r, cz * r) + 0.2; });
  // Ширина воды — по самому руслу: в обе стороны от оси ищем берег (дно выше глади). Середину ленты
  // сдвигаем к середине русла. Сырые замеры скачут от ступенек сетки рельефа — сглаживаем их по пути
  // и ограничиваем, как быстро вода может сужаться и расширяться (не больше 0.2 м ширины на метр пути).
  const WL = [], WO = [];
  for (let k = 0; k < R.length; k++) {
    const r = R[k], y = lvl[k];
    const side = (sg) => { let l = 0; while (l < 12 && heightAt(cx * r + px * l * sg, cz * r + pz * l * sg) < y - 0.03) l += 0.25; return l; };
    const a = side(-1), b = side(1);
    WL.push(Math.max(1.5, (a + b) / 2)); WO.push(Math.max(-1.5, Math.min(1.5, (b - a) / 2)));
  }
  const halfW = new Float32Array(R.length), offW = new Float32Array(R.length);
  const smoothSeg = (A, a, b, out, lim) => {
    let v = A.slice(a, b + 1);
    const n = v.length;
    // сперва расширяем до самого широкого места рядом (±2 м): лента не открывает мокрое дно у берега
    // в узком ущелье у истока наоборот: стены там ступенчатые, и лента шире щели резалась бы о них зубцами —
    // берём самое узкое место рядом, вода идёт внутри стен и кончается мягким краем
    const gorge = false; // (проверено: в ущелье узкая лента не убирает зубцы — их дают сами стены; а водопад-исток становится уже щели в скале)
    if (lim) { const t = v.slice(); v = t.map((_, i) => { let m = gorge ? 1e9 : -1e9; for (let d = -4; d <= 4; d++) if (t[i + d] !== undefined) m = gorge ? Math.min(m, t[i + d]) : Math.max(m, t[i + d]); return m; }); }
    for (let pass = 0; pass < 4; pass++) {
      const t = v.slice();
      for (let i = 0; i < n; i++) { let s = 0, w = 0; for (let d = -4; d <= 4; d++) { const j = i + d; if (j < 0 || j >= n) continue; const k = 5 - Math.abs(d); s += t[j] * k; w += k; } v[i] = s / w; }
    }
    if (lim && !gorge) { for (let i = 1; i < n; i++) v[i] = Math.max(v[i], v[i - 1] - lim); for (let i = n - 2; i >= 0; i--) v[i] = Math.max(v[i], v[i + 1] - lim); }
    if (gorge) for (let i = 0; i < n; i++) v[i] -= 0.55; // край ленты — чуть не доходя до стены
    for (let i = 0; i < n; i++) out[a + i] = v[i];
  };
  const halfAt = (k) => halfW[k] + 0.45;
  // ровные участки и водопады
  const segs = [], falls = [], foamAt = new Float32Array(R.length);
  let start = 0, i = 0, open = false;
  while (i < R.length - 1) {
    if (lvl[i] - lvl[i + 1] < DROP) { i++; continue; }
    let j = i + 1;
    const calm = (k) => Math.abs(lvl[k] - lvl[k + 1]) < 0.15 && Math.abs(lvl[k + 1] - lvl[k + 2]) < 0.15 && Math.abs(lvl[k + 2] - lvl[k + 3]) < 0.15;
    while (j < R.length - 4 && !calm(j)) j++;
    open = j >= R.length - 4 || lvl[j] < -90; // в шахту: вода падает до самого озера
    if (!open && lvl[i] - lvl[j] < FALL) { i++; continue; } // каскад: гладь
    segs.push([start, i]);
    const f = { th, lipR: R[i], y0: lvl[i], y1: open ? LAKE.level : lvl[j], open, half: 0, src: R[i] > W.SRC_R, i, j };
    falls.push(f);
    if (open || (findMainLip && !f.src)) { open = true; break; }
    for (let k = j; k < R.length; k++) foamAt[k] = Math.max(foamAt[k], smoothstep(12, 0, R[j] - R[k]) * (f.src ? 1 : 0.75));
    start = j; i = j;
  }
  if (!open) segs.push([start, R.length - 1]);
  for (const [a, b] of segs) { smoothSeg(WL, a, b, halfW, 0.1); smoothSeg(WO, a, b, offW, 0); }
  // у кромки русло мелкое и чуть уже — но вода к кромке не сужается: ширину перед кромкой держим
  // как в 6 м выше по течению, а завеса не уже прорези в стене под водопад
  for (const f of falls) {
    const k0 = Math.max(0, f.i - 12), h0 = halfW[k0];
    for (let k = k0; k <= f.i; k++) halfW[k] = Math.max(halfW[k], h0);
    f.half = Math.max(halfAt(f.i), f.src ? 5.0 : 3.6); f.off = offW[f.i]; // исток: щель в скале ~10 м
  }
  // перед кромкой вода разгоняется и светлеет
  for (const f of falls) for (let k = 0; k < R.length; k++) {
    const d = R[k] - f.lipR;
    if (d >= 0 && d < 3) foamAt[k] = Math.max(foamAt[k], 0.35 * (1 - d / 3));
  }
  // ---- ряды: гладь, водопад, гладь, ... ----
  const rows = [];
  for (let si = 0; si < segs.length; si++) {
    const [a, b] = segs[si];
    // после водопада гладь продолжается ниже места удара (вода не течёт назад к стене)
    const after = si > 0 ? rows[rows.length - 1] : null;
    const rStop = after ? Math.hypot(after.c[0], after.c[2]) - 0.6 : 1e9;
    for (let k = a; k <= b; k++) {
      if (R[k] > rStop) continue;
      const slope = Math.abs(lvl[Math.max(a, k - 3)] - lvl[Math.min(b, k + 3)]) / (0.5 * (Math.min(b, k + 3) - Math.max(a, k - 3)) || 1); // по 3 м: ступеньки сетки не мигают
      // после удара о бережок пенные зубцы не обрываются ровной чертой, а тают дальше по ручью
      const hb = after?.slide ? 0.6 + 0.9 * (rStop + 0.6 - R[k]) : 99;
      rows.push({ kind: 'flat', c: [cx * R[k] + px * offW[k], lvl[k], cz * R[k] + pz * offW[k]], sd: [px, pz], half: halfAt(k), steep: 0.6 * smoothstep(0.25, 0.8, slope), foam: foamAt[k], hb: hb > 6 ? 99 : hb });
    }
    const f = falls[si];
    if (!f) continue;
    f.i0 = rows.length; // первый ряд водопада
    if (findMainLip && !f.src) return { th, rows, falls };
    const fr = f.open ? secondaryShaftRows(f, cx, cz, px, pz, shaftOptions) : dropRows(f, cx, cz, px, pz);
    for (const r of fr) rows.push(r);
    f.i1 = rows.length - 1;
  }
  finishRows(rows, cx, cz);
  return { th, rows, falls };
}

// Обычный водопад (в чашу или на уступ): парабола с кромки, пелена не уходит в скалу.
function dropRows(f, cx, cz, px, pz) {
  const H = f.y0 - f.y1, T = Math.sqrt((2 * H) / G), VH = f.src ? SRC.VH : 1.6;
  const P = (o, l) => [cx * (f.lipR - o) + px * (l + f.off), cz * (f.lipR - o) + pz * (l + f.off)];
  const halfAt = (d) => f.half + Math.min(1.0, H * 0.03) * d;
  const clear = (o, y, hw) => {
    for (let u = -1; u <= 1.001; u += 0.125) { const [x, z] = P(o, u * hw); if (heightAt(x, z) > y - 0.9) return false; } // гуще и с запасом: острые выступы стены не протыкают завесу
    return true;
  };
  const N = Math.min(56, Math.max(18, Math.round(H * 1.1)));
  const rows = [];
  let oPrev = 0;
  for (let i = 1; i < N; i++) {
    const tt = (i / (N - 1)) * T, y = f.y0 - 0.5 * G * tt * tt, d = (f.y0 - y) / H;
    let o = Math.max(VH * tt, oPrev);
    if (y > f.y1 + 2.5) for (let k = 0; k < 50 && !clear(o, y, halfAt(d)); k++) o += 0.2;
    oPrev = o;
    const [x, z] = P(o, 0);
    rows.push({ kind: 'fall', c: [x, y, z], sd: [px, pz], half: halfAt(d), hb: y - f.y1, drop: f.y0 - y, o });
  }
  // у подножия стены бывает бережок выше глади: завеса не уходит в него, а ложится на него
  // и стекает пенным языком вперёд до самой воды — одна лента, без щели на уступе
  const bankAt = (o, hw) => { let m = -1e9; for (const u of [-0.4, 0, 0.4]) { const [x, z] = P(o, u * hw); m = Math.max(m, heightAt(x, z)); } return m; };
  const lb = rows[rows.length - 1].c;
  const inPool = POOLS.some((p) => poolDist(p, lb[0], lb[2]) < 1); // в чаше вода уходит под гладь, как раньше
  const hit = inPool ? -1 : rows.findIndex((r) => { const bk = bankAt(r.o, r.half); return bk > f.y1 + 0.3 && r.c[1] < bk + 0.15; });
  if (hit >= 0) {
    rows.length = hit + 1;
    const e = rows[hit], yL = bankAt(e.o, e.half) + 0.15;
    e.c[1] = yL;
    for (const r of rows) r.hb = r.c[1] - yL;
    let o = e.o;
    for (let k = 0; k < 16; k++) {
      o += 0.5;
      const bk = bankAt(o, e.half), [x, z] = P(o, 0);
      const y = Math.max(f.y1, bk + 0.1);
      rows.push({ kind: 'fall', slide: 1, c: [x, y, z], sd: [px, pz], half: e.half, hb: 0.1 + 0.45 * k, drop: 0 }); // пена у удара и тает вперёд
      if (heightAt(x, z) < f.y1 - 0.05) break; // под серединой уже вода
    }
    f.land = [e.c[0], yL, e.c[2]]; // брызги и туман — там, где вода бьёт о бережок
    return rows;
  }
  // последний ряд уходит под гладь: линия входа в воду ровная, без щели
  const b = rows[rows.length - 1];
  rows.push({ ...b, c: [b.c[0], f.y1 - 0.4, b.c[2]], hb: -0.4 });
  f.land = [b.c[0], f.y1, b.c[2]];
  return rows;
}

// Завеса следует общему профилю стены, а у дна раскрывается в ручей.
function secondaryShaftRows(f, cx, cz, px, pz, shaftOptions) {
  const H = f.y0 - LAKE.level, VH = 1.6, GAP = 0.7;
  const halfAt = (d) => f.half + Math.min(1.2, H * 0.02) * d;
  const at = (r, l) => [cx * r + px * (l + f.off), cz * r + pz * (l + f.off)];
  // радиус стены на высоте y (ближайший к центру по всей ширине завесы)
  const wallR = (y, hw) => {
    let rw = 1e9;
    for (let u = -1; u <= 1.001; u += 0.5) {
      let r = Math.max(LAKE.r, f.lipR - 30);
      while (r < f.lipR + 2) { const [x, z] = at(r, u * hw); if (heightAt(x, z) > y) break; r += 0.25; }
      rw = Math.min(rw, r);
    }
    return rw;
  };
  const DY = 0.5, Y = [], RR = [], HW = [];
  for (let y = f.y0 - DY; y > LAKE.level - 0.3; y -= DY) {
    const d = (f.y0 - y) / H, hw = halfAt(d);
    const tt = Math.sqrt((2 * (f.y0 - y)) / G);
    const r = Math.min(f.lipR - VH * tt, wallR(Math.max(y, LAKE.level + 4), hw) - GAP);
    Y.push(y); RR.push(r); HW.push(hw);
  }
  const { waterDebris, clearShaftDebris } = shaftOptions || {};
  const support = waterDebris ? (solid) => !waterDebris(solid) : null;
  const blocked = (r, y, hw) => {
    for (let u = -1; u <= 1.01; u += 0.125) {
      const [x, z] = at(r, u * (hw + 0.5));
      if (solidObjectAt(x, y, z, 0.5, false, support)) return true;
    }
    return false;
  };
  // Один плавный обход крупных опор. Мелочь не влияет на форму завесы.
  const limit = RR.slice();
  for (let pass = 0; pass < 4; pass++) {
    let changed = false;
    for (let i = 1; i < limit.length; i++) {
      const r = Math.min(limit[i], limit[i - 1]);
      limit[i] = r;
      if (f.y0 - Y[i] < 2 || !blocked(r, Y[i], HW[i])) continue;
      for (let shift = 0.5; shift <= 15 && r - shift >= LAKE.r - 7; shift += 0.5) {
        if (blocked(r - shift, Y[i], HW[i])) continue;
        limit[i] = r - shift - 0.35;
        changed = true;
        break;
      }
    }
    for (let i = limit.length - 2; i >= 0; i--) limit[i] = Math.min(limit[i], limit[i + 1] + 0.30);
    for (let smooth = 0; smooth < 8; smooth++) {
      const radii = limit.slice();
      for (let i = 1; i < limit.length - 1; i++) limit[i] = (radii[i - 1] + 2 * radii[i] + radii[i + 1]) / 4;
    }
    if (!changed) break;
  }
  // Сохраняем стык с верхним руслом и учитываем уровень озера под завесой.
  let n = Y.length;
  for (let i = 0; i < n; i++) {
    const blend = smoothstep(0, 7, f.y0 - Y[i]);
    RR[i] += (limit[i] - RR[i]) * blend;
    const [x, z] = at(RR[i], 0);
    if (Y[i] <= Math.max(LAKE.level, heightAt(x, z)) + 0.12) { n = i + 1; break; }
  }
  const rows = [];
  for (let i = 1; i < n; i++) {
    if (i % 2 && i !== n - 1) continue; // ряд через метр
    const [x, z] = at(RR[i], 0);
    rows.push({ kind: 'fall', c: [x, Y[i], z], sd: [px, pz], half: HW[i], hb: 99, shaft: 1, drop: f.y0 - Y[i] });
  }
  if (!rows.length) return rows;
  clearShaftDebris?.(rows);
  // ---- по дну: вода растекается и бежит к озеру, огибая камни ----
  const last = rows[rows.length - 1];
  const [x0, , z0] = last.c;
  const hw0 = last.half;
  if (Math.hypot(x0 - LAKE.x, z0 - LAKE.z) <= LAKE.r - 1.4) {
    f.land = [x0, LAKE.level, z0];
    for (const r of rows) r.hb = r.c[1] - LAKE.level;
    last.c[1] = LAKE.level - 0.32;
    last.hb = -0.32;
    return rows;
  }
  const pts = floorPath(x0, z0);
  for (const p of pts) {
    const k = smoothstep(0, 4, p[3]);
    rows.push({ kind: 'run', c: [p[0], p[1] + 0.1, p[2]], half: hw0 * (1 - 0.3 * k), hb: 99, foam: 0.9 * smoothstep(13, 1, p[3]),
      fade: smoothstep(LAKE.r - 1.4, LAKE.r + 1.2, Math.hypot(p[0] - LAKE.x, p[2] - LAKE.z)) });
  }
  // Вода не течёт в гору: если завеса упала в яму на дне, ручей раньше «вылезал» из неё отвесной
  // ступенькой (а сама яма выглядела дырой). Теперь вода заполняет яму до края, через который
  // переливается дальше: уровень рядов по пути к озеру только опускается.
  const r0 = rows.length - pts.length;
  for (let i = rows.length - 2; i >= r0; i--) rows[i].c[1] = Math.max(rows[i].c[1], rows[i + 1].c[1]);
  const pondY = rows[r0].c[1];
  f.land = [x0, pondY, z0];
  for (let i = 0; i < r0; i++) rows[i].hb = rows[i].c[1] - pondY;
  // Скругляем переход со струи на дно в пределах первых метров ручья.
  const start = rows.findIndex((r, i) => i < r0 && r.c[1] <= pondY + 3);
  const finish = pts.findIndex((p) => p[3] >= 2.5);
  if (start > 0 && finish > 0) {
    const a = rows[start], b = rows[r0 + finish], join = [];
    for (let j = 1; j < 6; j++) {
      const t = j / 6, u = 1 - t;
      const c = a.c.map((v, i) => u * u * v + 2 * u * t * f.land[i] + t * t * b.c[i]);
      c[1] = Math.max(c[1], heightAt(c[0], c[2]) + 0.07);
      const fall = 1 - smoothstep(0.12, 0.9, t);
      join.push({ kind: 'run', c, half: hw0 * (1 + 0.1 * Math.sin(Math.PI * t)), hb: 99, foam: 0.85, transition: fall });
    }
    rows.splice(start + 1, r0 + finish - start - 1, ...join);
  } else if (start >= 0) {
    const under = rows.findIndex((r, i) => i < r0 && r.c[1] < pondY);
    if (under >= 0) rows.splice(under, r0 - under);
  }
  // Рябь начинается у берега, пока сама лента постепенно исчезает под гладью.
  const e = rows[rows.length - 1];
  const mouth = rows.find((r) => r.kind === 'run' && r.fade < 0.8) || e;
  rows.push({ ...e, c: [e.c[0], LAKE.level - 0.3, e.c[2]], fade: 0 });
  f.lake = [mouth.c[0], mouth.c[2], mouth.half];
  return rows;
}

// Путь по дну шахты от места удара до озера: кратчайший обход камней по сетке 0.5 м (Дейкстра).
// Подъём дорого стоит — вода выбирает низины. Возвращает точки [x, y, z, метры пути].
function floorPath(x0, z0) {
  const C = 0.5, ext = Math.hypot(x0 - LAKE.x, z0 - LAKE.z) + 6;
  const minX = Math.min(x0, LAKE.x) - ext * 0.5, minZ = Math.min(z0, LAKE.z) - ext * 0.5;
  const NX = Math.ceil((Math.max(x0, LAKE.x) + ext * 0.5 - minX) / C), NZ = Math.ceil((Math.max(z0, LAKE.z) + ext * 0.5 - minZ) / C);
  const N = NX * NZ, hh = new Float32Array(N), ok = new Uint8Array(N), dist = new Float32Array(N).fill(1e9), from = new Int32Array(N).fill(-1);
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
    const x = minX + (i + 0.5) * C, z = minZ + (j + 0.5) * C, h = heightAt(x, z), k = j * NX + i;
    hh[k] = h;
    ok[k] = h < -160 && !solidAt(x, h + 0.6, z, 0.5) ? 1 : 0;
  }
  const idx = (x, z) => Math.max(0, Math.min(NZ - 1, Math.floor((z - minZ) / C))) * NX + Math.max(0, Math.min(NX - 1, Math.floor((x - minX) / C)));
  const s0 = idx(x0, z0);
  const heap = [[0, s0]];
  dist[s0] = 0; ok[s0] = 1;
  const push = (e) => { heap.push(e); let i = heap.length - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const top = heap[0], e = heap.pop(); if (heap.length) { heap[0] = e; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
  let goal = -1;
  while (heap.length) {
    const [d, k] = pop();
    if (d > dist[k]) continue;
    const i = k % NX, j = (k / NX) | 0, x = minX + (i + 0.5) * C, z = minZ + (j + 0.5) * C;
    if (Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r - 1.5) { goal = k; break; }
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if (!di && !dj) continue;
      const ii = i + di, jj = j + dj;
      if (ii < 0 || jj < 0 || ii >= NX || jj >= NZ) continue;
      const kk = jj * NX + ii;
      // сквозь камень — только если иначе никак (место удара может быть за глыбой у стены)
      const nd = d + C * Math.hypot(di, dj) * (ok[kk] ? 1 : 12) + 4 * Math.max(0, hh[kk] - hh[k]);
      if (nd < dist[kk]) { dist[kk] = nd; from[kk] = k; push([nd, kk]); }
    }
  }
  const cells = [];
  if (goal < 0) { console.warn('waterfall: по дну не дойти до озера'); goal = idx(LAKE.x + (x0 - LAKE.x) * 0.5, LAKE.z + (z0 - LAKE.z) * 0.5); cells.push(goal); }
  else for (let k = goal; k >= 0; k = from[k]) cells.push(k);
  cells.reverse();
  // сгладить и разложить через ~1 м
  let P = cells.map((k) => [minX + ((k % NX) + 0.5) * C, minZ + (((k / NX) | 0) + 0.5) * C]);
  P.unshift([x0, z0]);
  for (let pass = 0; pass < 12; pass++) P = P.map((p, i) => (i === 0 || i === P.length - 1 ? p : [(P[i - 1][0] + 2 * p[0] + P[i + 1][0]) / 4, (P[i - 1][1] + 2 * p[1] + P[i + 1][1]) / 4]));
  const out = [];
  let run = 0, lx = x0, lz = z0;
  for (const [x, z] of P) {
    const d = Math.hypot(x - lx, z - lz);
    if (d < 0.9 && out.length) continue;
    run += d; lx = x; lz = z;
    // низкие плоские камни на дне вода переливает поверху (высокие она обходит — см. ok)
    const h = heightAt(x, z), g = groundAt(x, z, h + 0.7);
    out.push([x, Math.max(g - h < 0.7 ? g : h, LAKE.level), z, run]);
  }
  for (let pass = 0; pass < 2; pass++) for (let i = 1; i < out.length - 1; i++) out[i][1] = (out[i - 1][1] + 2 * out[i][1] + out[i + 1][1]) / 4;
  return out;
}

// Касательные, поперечные векторы, нормали, метры пути, крутизна и кромки — одинаково для всех рядов
function finishRows(rows, cx, cz) {
  let q = 0;
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i], a = rows[Math.max(0, i - 1)].c, b = rows[Math.min(rows.length - 1, i + 1)].c;
    if (i) q += Math.hypot(r.c[0] - rows[i - 1].c[0], r.c[1] - rows[i - 1].c[1], r.c[2] - rows[i - 1].c[2]);
    r.q = q;
    let tx = b[0] - a[0], ty = b[1] - a[1], tz = b[2] - a[2];
    const tl = Math.hypot(tx, ty, tz) || 1, th = Math.hypot(tx, tz);
    tx /= tl; ty /= tl; tz /= tl;
    r.t = [tx, ty, tz];
    // по дну поперёк — по горизонтали к ходу воды; у ручья и завесы — поперёк ручья
    if (r.kind === 'run') {
      let sd = th > 1e-3 ? [-(b[2] - a[2]) / th, (b[0] - a[0]) / th] : rows[i - 1].sd;
      const ps = rows[i - 1].sd;
      if (sd[0] * ps[0] + sd[1] * ps[1] < 0) sd = [-sd[0], -sd[1]]; // без перекрута ленты
      // у подножия поперечник поворачивается плавно: от завесы к ручейку
      let k = 0; while (k < 6 && rows[i - 1 - k]?.kind === 'run') k++;
      if (k < 6) { const t = (k + 1) / 7; sd = [ps[0] * (1 - t) + sd[0] * t, ps[1] * (1 - t) + sd[1] * t]; const l = Math.hypot(sd[0], sd[1]) || 1; sd = [sd[0] / l, sd[1] / l]; }
      r.sd = sd;
    }
    // нормаль: sd × t, смотрит вверх и от стены (к центру шахты)
    const sx = r.sd[0], sz = r.sd[1];
    let nx = -sz * ty, ny = sz * tx - sx * tz, nz = sx * ty;
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl; ny /= nl; nz /= nl;
    // сторона нормали — как у соседнего ряда (на нависающей завесе прежняя проверка «вверх или от стены»
    // переворачивала её на паре рядов: там завеса темнела синей полосой)
    const pn = i ? rows[i - 1].n : null;
    if (pn ? nx * pn[0] + ny * pn[1] + nz * pn[2] < 0 : ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
    r.n = [nx, ny, nz];
    r.fall = Math.max(r.steep || 0, smoothstep(0.35, 0.8, -ty), smoothstep(1.0, 3.0, r.drop || 0));
    if (r.kind === 'run') r.fall = r.transition ?? Math.min(r.fall, 0.25);
  }
  // ширину тоже: на стыке водопада и глади нет ступеньки
  for (let pass = 0; pass < 6; pass++) {
    const h = rows.map((r) => r.half);
    for (let i = 1; i < rows.length - 1; i++) rows[i].half = (h[i - 1] + 2 * h[i] + h[i + 1]) / 4;
  }
  // крутизну сглаживаем по пути: вид воды меняется плавно, а не рывком на одном ряду
  for (let pass = 0; pass < 2; pass++) {
    const f = rows.map((r) => r.fall);
    for (let i = 1; i < rows.length - 1; i++) rows[i].fall = (f[i - 1] + 2 * f[i] + f[i + 1]) / 4;
  }
}

export function buildWater(scene) {
  planWater();
  const waterMat = mat({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      attribute vec4 aUv; attribute vec4 aEx; attribute vec3 aN; attribute vec3 aX;
      varying vec3 vW; varying vec4 vUv; varying vec4 vEx; varying vec3 vN; varying vec3 vX;
      void main(){
        vW = position; vUv = aUv; vEx = aEx; vN = aN; vX = aX;
        gl_Position = projectionMatrix * (viewMatrix * vec4(position, 1.0));
      }`,
    // Одна вода: u — поперёк (-1..1), q — метры пути от родника, fall — крутизна (0 гладь, 1 завеса),
    // vX: полуширина ленты в метрах и «воздух в воде» (0 — гладкий язык у кромки, 1 — белая вспененная завеса).
    // Рисунок — шум, вытянутый вдоль течения; каждый слой сдвигается со своей постоянной скоростью
    // (скорость не зависит от места — иначе рисунок со временем размазывается).
    // Завеса — как у настоящего водопада: у кромки гладкий тёмный стеклянный язык, ниже вода набирает
    // воздух и белеет; в толще — медленный задний слой струй (объём), спереди — быстрые светлые струи;
    // к краям вода тоньше: светлее, прозрачнее и рвётся на отдельные струи.
    fragmentShader: /* glsl */ `
      varying vec3 vW; varying vec4 vUv; varying vec4 vEx; varying vec3 vN; varying vec3 vX;
      void main(){
        float u = vUv.x, q = vUv.y, fall = vUv.z, depth = vUv.w;
        float fade = vEx.x, foamA = vEx.y, hb = vEx.z, lip = vEx.w;
        float hw = max(vX.x, 0.5), aer = vX.y;
        float um = u * hw;                                // метры поперёк: рисунок не тянется на широкой воде
        float qt = q - uTime * 2.4;                      // передний слой: м/с вдоль пути — одинаково везде
        float qb = q - uTime * 1.55;                     // задний слой: медленнее, даёт глубину
        float s1 = vnoise(vec2(um * 1.0 + 1.7, qt * 0.07));
        float s2 = vnoise(vec2(um * 2.5 + 5.0, qt * 0.19));
        float s3 = vnoise(vec2(um * 6.0 + 2.0, qt * 0.5));
        float streak = s1 * 0.5 + s2 * 0.33 + s3 * 0.17;
        float back = vnoise(vec2(um * 2.2 + 9.3, qb * 0.16));   // один шум на задний слой — телефону дёшево
        float dk = smoothstep(0.1, 1.4, depth) * (1.0 - fall);
        vec3 shallow = vec3(0.28, 0.59, 0.62), deepC = vec3(0.05, 0.20, 0.25);
        vec3 white = vec3(0.93, 0.97, 1.0);
        vec3 c = mix(shallow, deepC, dk);
        // на глади — та же нарисованная вода, что в чашах и озере (течёт к центру со скоростью ленты)
        if (fall < 0.98) {
          vec3 wt = waterTex(vW.xz, 0.18);
          float wl = dot(wt, vec3(0.30, 0.59, 0.11));
          c = mix(c, c * (0.6 + 1.15 * wl) + (wt - c) * 0.2, 0.85 * (1.0 - fall));
        }
        // ---- завеса ----
        float thick = sqrt(max(0.0, 1.0 - u * u));      // толща воды поперёк: в середине толще
        vec3 glass = mix(vec3(0.22, 0.50, 0.57), vec3(0.36, 0.65, 0.71), back);   // гладкий язык
        vec3 body = mix(vec3(0.38, 0.63, 0.73), vec3(0.56, 0.79, 0.87), back);    // вспененная толща
        vec3 sheetC = mix(glass, body, aer);
        sheetC *= mix(1.0, 0.86, smoothstep(0.55, 0.2, back) * thick);            // тёмные просветы в толще
        // светлые струи: на языке редкие и узкие, ниже — широкие белые
        float st = mix(smoothstep(0.58, 0.85, streak) * 0.55, smoothstep(0.42, 0.78, streak) * 0.8, aer);
        sheetC = mix(sheetC, white, st);
        c = mix(c, sheetC, fall);
        // на глади — редкие тонкие пенные струйки
        c = mix(c, white, smoothstep(0.6, 0.82, streak) * 0.3 * (1.0 - fall));
        // пена: на каскадах и ниже водопадов (бежит вместе с водой), светлая кромка, зубцы у подножия
        float fo = foamA * smoothstep(0.25 + 0.5 * (1.0 - foamA), 0.9, s2 * 0.6 + s3 * 0.5);
        fo = max(fo, smoothstep(0.7, 1.0, foamA) * (0.45 + 0.3 * s3)); // вода бьёт о камень
        fo = max(fo, lip * (0.4 + 0.25 * s3));
        // у подножия — пенная шапка: граница мягкая, клубится и бежит вместе с водой, без острых зубьев
        float teeth = 0.5 + 1.6 * vnoise(vec2(um * 0.9 + 3.0, uTime * 0.35)) + 0.9 * vnoise(vec2(um * 2.3 + 7.0, qt * 0.22));
        float foamB = smoothstep(teeth + 1.6, teeth - 0.3, hb);
        fo = clamp(max(fo, foamB * (0.8 + 0.2 * s3)), 0.0, 1.0);
        c = mix(c, white, fo);
        float sh = shadowAt(vW.xz);
        c = shade(c, normalize(vN + vec3(0.0, 0.35 * fall, 0.0)), mix(0.6 + 0.4 * sh, 0.88 + 0.12 * sh, fall));
        // на глади — отражение неба и солнечные блики
        vec3 vd = normalize(cameraPosition - vW);
        float calm = (1.0 - fall) * (1.0 - fo);
        vec3 skyR = mix(mix(uFogCol, uZenith, 0.35) * 1.1, vec3(0.05, 0.16, 0.21), smoothstep(-40.0, -120.0, vW.y)); // в шахте неба нет
        c = mix(c, skyR, pow(1.0 - max(vd.y, 0.0), 3.0) * calm * 0.4);
        vec3 nw = normalize(vec3((s2 - 0.5) * 0.35, 1.0, (s3 - 0.5) * 0.35));
        c += uSunCol * pow(max(dot(reflect(-vd, nw), uSun), 0.0), 48.0) * calm * sh * 1.4;
        // на языке завесы — узкий блик неба: вода гладкая и блестит
        c += vec3(0.10, 0.13, 0.14) * fall * (1.0 - aer) * smoothstep(0.55, 0.9, s1) * thick;
        // ---- края: не ровный срез, а рваные струи; ширина края в метрах ----
        float sideK = u < 0.0 ? 3.0 : 11.0;
        float rag = (vnoise(vec2(qt * 0.3, sideK)) - 0.5) + (s3 - 0.5) * 0.45;
        float hang = vX.z * (1.0 - fall);                // край глади без берега под ним
        float ew = max(mix(0.45, 1.3, fall), 1.4 * hang) / hw;   // мягкий край: ~0.5 м на глади, ~1.3 м у завесы
        float edge = abs(u) + rag * max(mix(0.25, 0.9, fall), 0.8 * hang) / hw;
        float a = smoothstep(1.0, 1.0 - ew, edge);
        float rim = smoothstep(1.0 - ew - 1.2 / hw, 1.0, abs(u)) * fall;   // тонкая вода у края
        a *= mix(1.0, smoothstep(0.32, 0.7, s2 * 0.5 + s3 * 0.6), rim);
        c = mix(c, white, rim * 0.3 * aer);
        // плотность: гладь чуть просвечивает, завеса плотная (язык прозрачнее вспененной воды)
        a *= mix(mix(0.9, 1.0, max(dk, fo)), mix(0.86, 0.97, max(aer, st)), fall);
        a = max(a, foamB * smoothstep(1.0, 1.0 - ew, edge) * 0.95);
        a *= smoothstep(-0.35, 0.1, hb) * fade * smoothstep(0.0, 1.2, q);
        gl_FragColor = vec4(applyFog(c, vW), clamp(a, 0.0, 0.97));
      }`,
  });

  const mistMat = mat({
    transparent: true, depthWrite: false, defines: { NO_WET: 1 },
    uniforms: { uPx: { value: 1 } },
    vertexShader: /* glsl */ `
      uniform float uPx; attribute vec4 aS; attribute vec2 aDir;
      varying float vA; varying float vSeed;
      void main(){
        // клуб пыли: поднимается, расползается от струи и тает
        float t = fract(uTime * (0.07 + aS.w * 0.05) + aS.z);
        vec3 p = position + vec3(aDir.x, 0.0, aDir.y) * t * (2.5 + aS.w * 3.0);
        p.y += t * (2.0 + aS.w * 4.0) * aS.x * 0.15;
        vec4 mv = viewMatrix * vec4(p, 1.0);
        float dist = max(-mv.z, 0.5);
        float size = aS.x * (0.55 + t * 0.9);
        vA = sin(t * 3.1416) * aS.y * smoothstep(3.0, 12.0, dist); // вплотную клубы не рисуем: на телефоне это дорого
        vSeed = aS.z * 17.0;
        gl_PointSize = min(uPx * 583.0 * size / dist, 260.0);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      varying float vA; varying float vSeed;
      void main(){
        vec2 pc = gl_PointCoord - 0.5;
        float r = length(pc);
        float n = vnoise(pc * 3.0 + vSeed);
        float a = vA * smoothstep(0.5, 0.05, r + (n - 0.5) * 0.18);
        gl_FragColor = vec4(grade(mix(uFogCol, vec3(0.96, 0.98, 1.0), 0.65)), a);
      }`,
  });
  // капли: каждая летит по своей дуге от места удара и пропадает, потом всё сначала
  const sprayMat = mat({
    transparent: true, depthWrite: false, defines: { NO_WET: 1 },
    uniforms: { uPx: mistMat.uniforms.uPx },
    vertexShader: /* glsl */ `
      uniform float uPx; attribute vec4 aS;
      varying float vA;
      void main(){
        float t = fract(uTime * (0.8 + aS.x * 0.7) + aS.x * 7.13);
        float sp = 1.2 + aS.y * 2.6;
        vec3 p = position + vec3(cos(aS.w), 0.0, sin(aS.w)) * sp * t;
        p.y += (2.0 + aS.y * 3.5) * t - 4.9 * t * t;
        vec4 mv = viewMatrix * vec4(p, 1.0);
        float dist = max(-mv.z, 0.3);
        vA = (1.0 - t) * smoothstep(0.0, 0.08, t) * 0.85 * smoothstep(60.0, 20.0, dist);
        gl_PointSize = clamp(uPx * 583.0 * aS.z / dist, 1.0, 40.0);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      varying float vA;
      void main(){
        float r = length(gl_PointCoord - 0.5);
        gl_FragColor = vec4(grade(vec3(0.92, 0.97, 1.0)), vA * smoothstep(0.5, 0.2, r));
      }`,
  });

  const rnd = mulberry32(SEED + 131);
  const MP = [], MS = [], MD = [], SP = [], SS = [];
  const fog = (x, y, z, size, alpha, dx, dz) => { MP.push(x, y, z); MS.push(size, alpha, rnd(), rnd()); MD.push(dx, dz); };
  const spl = (x, y, z, hw, n, k) => {
    for (let i = 0; i < n; i++) { SP.push(x + (rnd() - 0.5) * hw, y + 0.1, z + (rnd() - 0.5) * hw); SS.push(rnd(), rnd() * k, 0.12 + rnd() * 0.16, rnd() * Math.PI * 2); }
  };
  for (const st of STREAMS) {
    const rows = st.rows;
    // светлая кромка: ±1.5 м пути вокруг каждой кромки
    const lipQ = st.falls.map((f) => rows[f.i0 - 1]?.q ?? rows[f.i0].q);
    const pos = [], uv = [], ex = [], nn = [], xx = [], idx = [], hitsAt = [];
    for (const r of rows) {
      const { c, sd, n, half, fall, q } = r;
      let lip = 0;
      for (const lq of lipQ) lip = Math.max(lip, Math.exp(-(((q - lq - 0.6) / 1.3) ** 2)));
      const bul = r.wallWaterfall ? 0 : r.kind === 'flat' || r.kind === 'run' || r.slide ? 0 : (r.shaft ? 0.5 : Math.min(0.5, half * 0.12)) * fall;
      for (let j = 0; j < COLS; j++) {
        const u = -1 + (2 * j) / (COLS - 1), oo = (1 - u * u) * bul;
        const x = c[0] + sd[0] * u * half + n[0] * oo, z = c[2] + sd[1] * u * half + n[2] * oo;
        let y = c[1] + n[1] * oo;
        // ручеёк по дну: бугорки и плоские камни под краями ленты вода покрывает, а не обтекает дырой
        if (r.wallWaterfall && r.kind === 'run') y = Math.max(y,heightAt(x,z)+.12);
        else if (r.kind === 'run' || r.slide) { const h = heightAt(x, z), g = groundAt(x, z, h + 0.7); const top = g - h < 0.7 ? g : h; if (top + 0.06 > y && top < y + 0.8) y = top + 0.06; }
        pos.push(x, y, z);
        // глубина (цвет глади) и пруды: в чаше ленты нет, там своя гладь — плавная смена у берега
        let depth = 1, fade = 1;
        if (r.kind === 'flat') {
          depth = Math.max(0, y - heightAt(x, z));
          let dn = 9;
          for (const p of POOLS) dn = Math.min(dn, poolDist(p, x, z));
          fade = smoothstep(0.8, 1.0, dn);
        } else if (r.kind === 'run') {
          depth = 0.7;
          fade = r.fade ?? 1;
        }
        // завеса за глыбой игрока: внутри камня тает, на верху камня — пена (вода бьёт о камень), под ним — светлее
        let fv = r.foam || 0;
        if (r.shaft) {
          if (solidAt(x, y, z, 0.15)) fv = 1; // внутри камня завесу и так не видно, а у его верха — пена
          else if (solidAt(x, y - 1.1, z, 0.1)) { fv = 1; if (j % 3 === 1 && rnd() < 0.5) hitsAt.push([x, y - 0.6, z]); }
          else if (solidAt(x, y + 1.1, z, 0.1)) fv = Math.max(fv, 0.5);
        }
        uv.push(u, q, fall, depth);
        ex.push(fade, fv, r.hb, lip);
        // край глади, под которым нет берега (висит над обрывом или низким дном): там край мягче и шире
        let ex2 = 0;
        if ((r.kind === 'flat' || r.kind === 'run') && Math.abs(u) > 0.7) ex2 = smoothstep(0.05, 0.6, y - heightAt(x, z));
        xx.push(half, r.slide ? 1 : r.kind === 'fall' ? smoothstep(0.3, 6, r.drop || 0) : 0, ex2);
        // свет на завесе — по горизонтали от стены: где завеса выгибается, она не темнеет и не светлеет полосой
        if (fall > 0.5) { const hl = Math.hypot(n[0], n[2]) || 1; nn.push(n[0] / hl, 0, n[2] / hl); } else nn.push(n[0], n[1], n[2]);
      }
    }
    for (let i = 0; i < rows.length - 1; i++)
      for (let j = 0; j < COLS - 1; j++) {
        const v = i * COLS + j;
        idx.push(v, v + COLS, v + 1, v + 1, v + COLS, v + COLS + 1);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aUv', new THREE.Float32BufferAttribute(uv, 4));
    g.setAttribute('aEx', new THREE.Float32BufferAttribute(ex, 4));
    g.setAttribute('aN', new THREE.Float32BufferAttribute(nn, 3));
    g.setAttribute('aX', new THREE.Float32BufferAttribute(xx, 3));
    g.setIndex(idx);
    const mesh = new THREE.Mesh(g, waterMat);
    mesh.frustumCulled = false;
    mesh.renderOrder = 4;
    mesh.userData.water = st;
    if(st.falls.some(f=>f.type==='wallWaterfall'))mesh.userData.waterfallType='wallWaterfall';
    scene.add(mesh);

    // брызги там, где завеса бьёт о верх камня
    for (const h of hitsAt) { spl(h[0], h[1], h[2], 1.5, 4, 0.5); if (rnd() < 0.3) fog(h[0], h[1] + 0.5, h[2], 2 + rnd() * 2, 0.06, 0, 0); }
    for (const f of st.falls) {
      const fr = rows.slice(f.i0, f.i1 + 1).filter((r) => r.kind === 'fall');
      if (!fr.length || !f.land) continue;
      const H = f.y0 - f.land[1], end = fr[fr.length - 1], hw = end.half;
      // куда бьёт струя: чаша под ней рисует кипящую пену и расходящиеся круги
      for (const p of [...POOLS, lakePool]) if (poolDist(p, f.land[0], f.land[2]) < 1) (p.splashes ||= []).push({ x: f.land[0], z: f.land[2], rad: hw * 0.6 + Math.min(1.5, H * 0.025) });
      if (f.lake) (lakePool.splashes ||= []).push({ x: f.lake[0], z: f.lake[1], rad: f.lake[2] * 0.7 });
      if(f.type==='wallWaterfall') wetDisc(f.land[0],f.land[2],hw+2,f.land[1]-2,f.land[1]+2);
      for(const [x,y,z,w,dx,dz] of f.impacts||[]){
        // Высота совпадает с сеткой потока, в том числе у краёв. Те же 12 брызг.
        for (const u of [-.625,0,.625]) {
          const X=x+dx*w*u, Z=z+dz*w*u;
          spl(X,Math.max(y,heightAt(X,Z)+.12),Z,w*.45,4,.62);
        }
        fog(x,y+.45,z,2.4,.12,0,0);
        const rock=heightAt(x,z);
        wetDisc(x,z,w+1.8,rock-1.7,rock+1.2);
      }
      // ---- водяная пыль у подножия: чем выше водопад, тем её больше ----
      const big = Math.min(1, H / 45), N = Math.round(10 + 22 * big);
      const eo = Math.hypot(end.n[0], end.n[2]) || 1, ex2 = end.n[0] / eo, ez2 = end.n[2] / eo;
      for (let i = 0; i < N; i++) {
        const a = (rnd() - 0.5) * 2.5, l = (rnd() - 0.5) * 2 * hw, sp = (rnd() - 0.5) * 1.6;
        fog(f.land[0] + ex2 * a + end.sd[0] * l, f.land[1] + 0.3 + rnd() * 1.5 * big, f.land[2] + ez2 * a + end.sd[1] * l,
          (2 + rnd() * 3) * (0.6 + 1.4 * big), 0.1 + rnd() * 0.14, ex2 * 0.8 - ez2 * sp, ez2 * 0.8 + ex2 * sp);
      }
      // лёгкая дымка вдоль струи: редкие большие клубы, почти прозрачные
      for (let i = 4; i < fr.length - 2; i += f.type === 'wallWaterfall' ? 16 : 7) {
        const r = fr[i], l = (rnd() - 0.5) * 2 * r.half;
        fog(r.c[0] + r.sd[0] * l + r.n[0] * 1.2, r.c[1] - 1, r.c[2] + r.sd[1] * l + r.n[2] * 1.2, 3 + rnd() * 3, 0.05 + rnd() * 0.04, r.n[0] * 0.3, r.n[2] * 0.3);
      }
      spl(f.land[0], f.land[1], f.land[2], hw, Math.round(14 + 20 * big), 1);
      // мокрые скалы вокруг струи; у кромки камень не темним
      for (const r of fr) if (r.c[1] < f.y0 - 2) wetDisc(r.c[0], r.c[2], r.half + 1.0, r.c[1] - 2.5, Math.min(r.c[1] + 1.5, f.y0 - 1.5));
    }
    // течение под водой (fallPush): в падении и по дну шахты
    for (const r of rows) if (r.kind !== 'flat') FLOW.push({ x: r.c[0], y: r.c[1], z: r.c[2], hw: r.half, sd: r.sd, tx: r.t[0], ty: r.t[1], tz: r.t[2], air: r.fall > 0.5 ? 1 : 0 });
  }
  // все клубы и все брызги — по одному вызову отрисовки
  {
    const mg = new THREE.BufferGeometry();
    mg.setAttribute('position', new THREE.Float32BufferAttribute(MP, 3));
    mg.setAttribute('aS', new THREE.Float32BufferAttribute(MS, 4));
    mg.setAttribute('aDir', new THREE.Float32BufferAttribute(MD, 2));
    const mist = new THREE.Points(mg, mistMat);
    mist.frustumCulled = false;
    mist.renderOrder = 9;
    scene.add(mist);
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.Float32BufferAttribute(SP, 3));
    sg.setAttribute('aS', new THREE.Float32BufferAttribute(SS, 4));
    const spray = new THREE.Points(sg, sprayMat);
    spray.frustumCulled = false;
    spray.renderOrder = 8;
    scene.add(spray);
  }
  finishWet();
  buildFlowGrid();
  buildPools(scene);
  return mistMat;
}

// ---- чаши под водопадами: отдельная водная гладь по форме бассейна ----
// Лента ручья внутри чаши гаснет (atmosphere.js), так что вода тут — одна поверхность:
// глубина по дну, пена и круги от места удара струи, тонкая кромка пены у берега.
function buildPools(scene) {
  const m = mat({
    transparent: true, depthWrite: false, defines: { NO_WET: 1 },
    vertexShader: /* glsl */ `
      attribute vec4 aP;
      varying vec3 vW; varying vec4 vP;
      void main(){
        vW = position; vP = aP;
        gl_Position = projectionMatrix * (viewMatrix * vec4(position, 1.0));
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uHits[4]; // места ударов струй: x, z, радиус пены (0 — нет)
      varying vec3 vW; varying vec4 vP;
      void main(){
        // ближайшее место удара струи; vP: z — глубина, w — прозрачность у берега
        float r = 1e4, F = 0.0; vec2 dv = vec2(1.0, 0.0);
        for (int i = 0; i < 4; i++) {
          if (uHits[i].z <= 0.0) continue;
          vec2 o = vW.xz - uHits[i].xy; float l = length(o);
          if (l / uHits[i].z < r / max(F, 0.01)) { r = l; F = uHits[i].z; dv = o; }
        }
        float depth = vP.z;
        vec2 dirv = dv / max(r, 0.01);
        float n1 = vnoise(vW.xz * 0.45 + vec2(uTime * 0.13, -uTime * 0.10));
        float n2 = vnoise(vW.xz * 1.5 - vec2(uTime * 0.22, uTime * 0.17) + 7.0);
        float dk = smoothstep(0.1, 1.6, depth);
        vec3 shallow = mix(vec3(0.20, 0.50, 0.54), vec3(0.36, 0.68, 0.70), n1);
        vec3 deepC = mix(vec3(0.04, 0.17, 0.22), vec3(0.07, 0.26, 0.30), n1);
        vec3 c = mix(shallow, deepC, dk);
        // нарисованная вода: переливы и солнечные блики, чуть дрейфуют; вдали усредняются сами
        vec3 wt = waterTex(vW.xz, 0.06);   // та же вода и то же течение, что у ручья: стык не виден
        float wl = dot(wt, vec3(0.30,0.59,0.11));
        c = mix(c, c * (0.6 + 1.15*wl) + (wt - c)*0.2, 0.85);
        // под струёй вода кипит, дальше пена расходится рваными кольцами
        float boil = smoothstep(F * 1.25, F * 0.45, r);
        float ring = vnoise(dirv * 3.0 + vec2(r * 0.8 - uTime * 1.5) + n1 * 1.5);
        float rings = smoothstep(0.52, 0.85, ring) * smoothstep(F * 3.2, F * 0.9, r);
        // круги от удара: расходящиеся кольца, рвутся шумом и тают с расстоянием
        float circ = sin(r * 1.5 - uTime * 2.4 + n1 * 1.2) * 0.5 + 0.5;
        rings += smoothstep(0.86, 0.97, circ) * smoothstep(F * 5.5, F * 1.1, r) * smoothstep(0.25, 0.6, n2) * 0.8;
        float shore = smoothstep(0.30, 0.04, depth) * smoothstep(0.35, 0.75, n2);
        float foam = step(0.01, F) * (boil * (0.65 + 0.5 * n2) + rings * 0.6) + shore * 0.55 + smoothstep(0.8, 0.93, n2) * 0.10 * (1.0 - dk * 0.7);
        foam = clamp(foam, 0.0, 1.0);
        c = mix(c, vec3(0.94, 0.98, 1.0), foam);
        vec3 vd = normalize(cameraPosition - vW);
        float calm = 1.0 - foam;
        float fres = pow(1.0 - max(vd.y, 0.0), 3.0) * calm;
        // в глубине шахты неба нет: вода отражает тёмный бирюзовый свод, а не светлое небо
        vec3 skyR = mix(mix(uFogCol, uZenith, 0.35) * 1.1, vec3(0.05, 0.16, 0.21), smoothstep(-40.0, -120.0, vW.y));
        c = mix(c, skyR, fres * 0.4);
        float sh = shadowAt(vW.xz);
        c = shade(c, vec3(0.0, 1.0, 0.0), 0.6 + 0.4 * sh);
        // рябь: круги от струи качают блик
        float wv = sin(r * 2.4 - uTime * 3.2) * smoothstep(F * 4.0, F, r) * step(0.01, F);
        vec3 nw = normalize(vec3((n1 - 0.5) * 0.35 + dirv.x * wv * 0.12, 1.0, (n2 - 0.5) * 0.35 + dirv.y * wv * 0.12));
        float spec = pow(max(dot(reflect(-vd, nw), uSun), 0.0), 48.0) * calm * sh;
        c += uSunCol * spec * 1.4;
        // отражения кристаллов и грибов: дрожащие голубые блики на воде
        vec3 rr = reflect(-vd, nw);
        for (int i = 0; i < GLOW_N; i++) {
          vec3 L = uGlowP[i].xyz - vW; float ld = length(L);
          float g = pow(max(dot(rr, L / ld), 0.0), 40.0) * smoothstep(uGlowP[i].w * 6.0, uGlowP[i].w, ld);
          c += uGlowC[i] * g * 2.2 * calm;
        }
        float a = mix(0.9, 1.0, max(dk, foam)) * vP.w;
        gl_FragColor = vec4(applyFog(c, vW), a);
      }`,
  });
  const NRG = 12, SEG = 48;
  for (const p of [...POOLS, lakePool]) {
    // точка чаши: t — доля радиуса, ph — угол; у истока чаша вытянута вниз по течению
    const pt = (t, ph) => {
      const c = Math.cos(ph), s = Math.sin(ph);
      if (!p.src) return [p.x + c * t * p.rad, p.z + s * t * p.rad];
      // оси чаши: dx,dz — вниз по течению
      const al = -c * t * SRC.POOL / (c > 0 ? 0.55 : 1.3), l = s * t * SRC.POOL;
      return [p.x - p.dx * al - p.dz * l, p.z - p.dz * al + p.dx * l];
    };
    const pos = [], aP = [], idx = [];
    for (let i = 0; i <= NRG; i++) {
      const t = (i / NRG) ** 0.8;
      for (let j = 0; j < SEG; j++) {
        const [x, z] = i === 0 ? [pt(0, 0)[0], pt(0, 0)[1]] : pt(t, (j / SEG) * Math.PI * 2);
        pos.push(x, p.level, z);
        aP.push(0, 0, Math.max(0, p.level - heightAt(x, z)), smoothstep(1.0, 0.8, poolDist(p, x, z)));
      }
    }
    for (let i = 0; i < NRG; i++)
      for (let j = 0; j < SEG; j++) {
        const a = i * SEG + j, b = i * SEG + (j + 1) % SEG, c = a + SEG, d = b + SEG;
        idx.push(a, c, b, b, c, d);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aP', new THREE.Float32BufferAttribute(aP, 4));
    g.setIndex(idx);
    const pm = m.clone();
    Object.assign(pm.uniforms, m.uniforms); // общие uTime, свет и туман — те же объекты
    const hs = (p.splashes || []).slice(0, 4);
    pm.uniforms.uHits = { value: [0, 1, 2, 3].map((i) => hs[i] ? new THREE.Vector3(hs[i].x, hs[i].z, hs[i].rad) : new THREE.Vector3()) };
    pm.side = THREE.DoubleSide;
    const mesh = new THREE.Mesh(g, pm);
    mesh.frustumCulled = false;
    mesh.renderOrder = 2;
    scene.add(mesh);
  }
}
