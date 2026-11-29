// ПЕЩЕРА ПОСЛЕ ОЗЕРА: слитный рельеф из minegen (cave.js + fused.js), одинаковый у всех игроков.
// Вход — конец первого туннеля из шахты: верхняя линия пещеры начинается прямо там, где он кончается.
// Дальше — 2–3 линии на разной высоте, щели вниз, окна наверх, завалы с лазом и яма с красным облаком
// (упал в облако — смерть, просыпаешься на последнем уступе). Ни лестниц, ни рельсов, ни обстановки — только камень.
//
// Пещера строится в своих координатах (линии идут вдоль +x) и поворачивается так, чтобы её +x смотрел
// туда же, куда туннель. Поле считается один раз на сетке 1,2 м: из неё — сетка поверхности (куски по 30 м,
// чтобы камера отсекала невидимое) и пол под ногами (terrainAt → setMineSpace).
import * as THREE from '../vendor/three.min.js';
import { TUNNELS, tunLocal, tunC, tunHW, tunH, tunFloor, setMineSpace } from './terrain.js';
import { chunkMesh } from './chunks.js';
import { buildCave } from './minegen/cave.js';
import { meshFused } from './minegen/fused.js';
import { U, mat, LITE } from './shaders.js';

// Пещера одна на всех: seed и попытка выбраны заранее, проверены ботом (все узлы проходятся пешком)
export const CAVE_SEED = 2, CAVE_TRY = 0, CELL = 1.2, CHUNK = 30;
export const MINE_LIGHTS = [];
const TUN = 0;            // из какого туннеля вход
export const PIT = { x: 0, z: 0, rx: 1, rz: 1, ca: 1, sa: 0, cloud: -1e9 };
let F = null;             // кадр: начало, оси, сдвиг по высоте, сетка поля

// мир ↔ пещера
function toLocal(x, z) {
  const a = x - F.ex, b = z - F.ez;
  return [F.lx + a * F.ux + b * F.uz, F.lz + a * F.vx + b * F.vz];
}
function toWorld(lx, lz) {
  const a = lx - F.lx, b = lz - F.lz;
  return [F.ex + a * F.ux + b * F.vx, F.ez + a * F.uz + b * F.vz];
}

// ---- пол под ногами: поле с сетки (трилинейно), ищем пол под точкой ----
function sample(fi, fj, fk) {
  const { val, nx, ny } = F.grid;
  const i = Math.floor(fi), j = Math.floor(fj), k = Math.floor(fk), x = fi - i, y = fj - j, z = fk - k;
  const o = (k * ny + j) * nx + i, sy = nx, sz = nx * ny;
  const c00 = val[o] + (val[o + 1] - val[o]) * x, c10 = val[o + sy] + (val[o + sy + 1] - val[o + sy]) * x;
  const c01 = val[o + sz] + (val[o + sz + 1] - val[o + sz]) * x, c11 = val[o + sz + sy] + (val[o + sz + sy + 1] - val[o + sz + sy]) * x;
  const c0 = c00 + (c10 - c00) * y, c1 = c01 + (c11 - c01) * y;
  return c0 + (c1 - c0) * z;
}
function caveSpace(x, z, y) {
  if (!F) return null;
  const [lx, lz] = toLocal(x, z), { nx, ny, nz, cell, b } = F.grid;
  const fi = (lx - b.x[0]) / cell, fk = (lz - b.z[0]) / cell;
  if (fi < 0 || fk < 0 || fi >= nx - 1 || fk >= nz - 1) return null;
  const ly = y - F.dy, fj = (ly - b.y[0]) / cell;
  if (fj >= ny - 1) return null;
  if (fj < 0) return F.dy + b.y[0] - 60;               // ниже сетки — яма без дна (облако)
  const s0 = sample(fi, fj, fk);
  if (s0 < 0) {                                         // ноги в камне: если чуть выше воздух — это ступенька
    const fu = Math.min(ny - 1.001, fj + 0.6 / cell), s1 = sample(fi, fu, fk);
    if (s1 < 0) return null;
    return F.dy + b.y[0] + (fj + (fu - fj) * s0 / (s0 - s1)) * cell;
  }
  // в воздухе: вниз по узлам сетки до камня
  let jp = fj, sp = s0;
  for (let j = Math.floor(fj); j >= 0; j--) {
    if (j === jp) continue;
    const s = sample(fi, j, fk);
    if (s < 0) return F.dy + b.y[0] + (j + (jp - j) * s / (s - sp)) * cell;
    jp = j; sp = s;
  }
  return F.dy + b.y[0] - 60;                            // пола нет — падаешь в облако
}


// ---- вид: тёмная пещера (как в макете fused.html, look=mine) ----
// стены — влажный камень, пол — крошка, верх глыб — корка; в щелях темнее (AO по полю);
// пятнами светятся прожилки (маска cave-veins). Свет — слабый общий, фонарь героя и красное зарево ямы (applyFog).
function caveMaterial() {
  const ld = new THREE.TextureLoader(), tx = (f) => { const t = ld.load('./assets/minegen/' + f); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; };
  const m = mat({
    defines: LITE ? { LITE: 1 } : {},
    uniforms: { tF: { value: tx('cave-floor.jpg') }, tC: { value: tx('cave-crust.jpg') }, tV: { value: tx('cave-veins.jpg') }, tR: { value: tx('cave-rock.jpg') } },
    vertexShader: /* glsl */ `
      attribute vec2 aB; varying vec2 vB; varying vec3 vW; varying vec3 vN;
      void main(){ vW = position; vN = normal; vB = aB; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D tF, tC, tV, tR;
      varying vec2 vB; varying vec3 vW; varying vec3 vN;
      float tri(sampler2D t, vec3 p, vec3 w, float s){ return texture2D(t, p.zy*s).r*w.x + texture2D(t, p.xz*s).r*w.y + texture2D(t, p.xy*s).r*w.z; }
      void main(){
        vec3 n = normalize(vN);
        if (!gl_FrontFacing) n = -n;
        vec3 w = pow(abs(n), vec3(4.0)); w /= w.x + w.y + w.z;
        // средние яркости текстур: 0.344 камень, 0.343 пол, 0.51 корка (codex LOOK.textures)
        float rk = tri(tR, vW, w, 0.2) / 0.344;
        #ifndef LITE
        rk = rk*0.6 + tri(tR, vW, w, 0.526) / 0.344 * 0.4;
        #endif
        float up = smoothstep(0.55, 0.8, n.y), isB = step(0.25, vB.y), cr = 1.0, t = rk;
        if (up > 0.01) {
          float fl = texture2D(tF, vW.xz / 3.0).r / 0.343;
          cr = texture2D(tC, vW.xz / 3.5).r / 0.51;
          t = mix(rk, mix(fl, cr, isB), up);
        }
        float ao = 1.0 - vB.x, h = vB.y > 0.25 ? (vB.y - 0.5) * 2.0 : 0.5;
        float k = (0.35 + 0.65*pow(ao, 1.3)) * (0.72 + 0.56*h);
        vec3 alb = vec3(0.16*(1.0 + 0.08*(h - 0.5)), 0.162, 0.18*(1.0 - 0.08*(h - 0.5))) * k * max(0.0, 1.0 + 1.5*(t - 1.0));
        alb = mix(alb, vec3(0.3, 0.28, 0.25) * cr * (0.5 + alb.g*2.0), up * isB * 0.6);
        alb *= 0.9 + 0.2*smoothstep(-1.0, 1.0, sin(vW.y*1.3 + sin(vW.x*0.2)*2.0));
        // слабый общий свет: сверху холоднее, снизу тёплый отсвет
        vec3 c = alb * mix(vec3(0.10, 0.07, 0.063), vec3(0.48, 0.525, 0.66), n.y*0.5 + 0.5) * 1.9;
        // прожилки: только пятнами и почти не на полу
        float zone = smoothstep(0.66, 0.8, vnoise(vW.xz/13.0 + vec2(vW.y*0.071, -vW.y*0.049))) * (1.0 - 0.85*up);
        if (zone > 0.0) {
          float line = tri(tV, vW, w, 1.0/4.5);
          vec3 vc = mix(vec3(1.0, 0.45, 0.12), vec3(0.2, 0.85, 0.9), step(0.7, vnoise(vW.xz/23.0 + 5.0 + vW.y*0.03)));
          c += vc * (line * 1.6 + 0.03) * zone;
        }
        gl_FragColor = vec4(applyFog(c, vW), 1.0);
      }`,
  });
  return m;
}
// красное облако вместо дна ямы: плоскость под облаком; цвет даёт красная мгла (mineFog)
function pitFloor(scene) {
  const g = new THREE.CircleGeometry(1, 48); g.rotateX(-Math.PI / 2);
  g.scale(PIT.rx * 2.2, 1, PIT.rz * 2.2);
  const m = new THREE.Mesh(g, mat({
    vertexShader: /* glsl */ `varying vec3 vW; void main(){ vW = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0); }`,
    fragmentShader: /* glsl */ `varying vec3 vW; void main(){ gl_FragColor = vec4(applyFog(vec3(0.55, 0.08, 0.03), vW), 1.0); }`,
  }));
  m.position.set(PIT.x, PIT.cloud - 7, PIT.z);
  m.rotation.y = -Math.atan2(PIT.sa, PIT.ca);
  m.userData.mine = true;
  scene.add(m);
  return m;
}

// ---- сборка ----
export function buildMines(scene) {
  const t0 = performance.now();
  const T = TUNNELS[TUN];
  const c = tunC(T, T.L), end = [T.x + T.dx * T.L + T.nx * c, T.z + T.dz * T.L + T.nz * c, tunFloor(T, T.L, c)];
  // направление конца хода (с изгибом)
  const c2 = tunC(T, T.L - 4), ax = T.dx * 4 + T.nx * (c - c2), az = T.dz * 4 + T.nz * (c - c2), al = Math.hypot(ax, az);
  const ux = ax / al, uz = az / al;
  // план пещеры — без поля, чтобы узнать точку входа (верхняя линия, первая точка)
  let W = buildCave(CAVE_SEED, CAVE_TRY);
  const ent = W.plan.entry;
  F = { ex: end[0], ez: end[1], lx: ent[0], lz: ent[2], ux, uz, vx: -uz, vz: ux, dy: end[2] - ent[1] };
  // воздух хода туннеля в последних метрах — чтобы стена пещеры не закрыла его конец
  const tunAir = (lx, ly, lz) => {
    if (lx > ent[0] + 4) return -9;
    const [wx, wz] = toWorld(lx, lz), [t, w] = tunLocal(T, wx, wz);
    if (t < T.L - 18) return -9;
    const y = ly + F.dy, cc = tunC(T, Math.min(t, T.L)), tt = Math.min(t, T.L), fl = tunFloor(T, tt, w);
    const side = tunHW(T, tt) - Math.abs(w - cc), up = fl + tunH(T, tt) - y;
    return Math.min(side, y - fl + 0.4, up, T.L + 2 - t);
  };
  W = buildCave(CAVE_SEED, CAVE_TRY, { air: tunAir });
  const M = meshFused(W, CELL);
  F.grid = M.grid;
  setMineSpace(caveSpace);
  const P = W.plan.pit;
  const [px, pz] = toWorld(P.c[0], P.c[2]);
  Object.assign(PIT, { x: px, z: pz, rx: P.r[0], rz: P.r[2], ca: ux, sa: uz, cloud: P.cloud + F.dy });
  if (U.uPit) { U.uPit.value.set(PIT.x, PIT.z, ux, uz); U.uPitR.value.set(PIT.rx, PIT.rz, PIT.cloud, 0); }

  // в последних метрах туннеля стены рисует tunnels.js — тут их не дублируем
  const skipAt = (wx, wy, wz) => {
    const [t, w] = tunLocal(T, wx, wz);
    return t < T.L - 2.5 && t > T.L - 20 && Math.abs(w - tunC(T, t)) < tunHW(T, t) + 4 && wy < end[2] + T.H * 2.2;
  };
  // вершины в мир; треугольники — по кускам 30 м (по центру треугольника)
  const pos = M.pos, nor = M.nor, N = pos.length / 3, wp = new Float32Array(N * 3), wn = new Float32Array(N * 3);
  for (let v = 0; v < N; v++) {
    const [x, z] = toWorld(pos[v * 3], pos[v * 3 + 2]);
    wp[v * 3] = x; wp[v * 3 + 1] = pos[v * 3 + 1] + F.dy; wp[v * 3 + 2] = z;
    const nx = nor[v * 3], nz = nor[v * 3 + 2];
    wn[v * 3] = nx * ux - nz * uz; wn[v * 3 + 1] = nor[v * 3 + 1]; wn[v * 3 + 2] = nx * uz + nz * ux;
  }
  const buckets = new Map(), idx = M.idx, b = M.grid.b;
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t], b1 = idx[t + 1], c1 = idx[t + 2];
    const cx = (pos[a * 3] + pos[b1 * 3] + pos[c1 * 3]) / 3, cy = (pos[a * 3 + 1] + pos[b1 * 3 + 1] + pos[c1 * 3 + 1]) / 3, cz = (pos[a * 3 + 2] + pos[b1 * 3 + 2] + pos[c1 * 3 + 2]) / 3;
    if (cx < ent[0] + 6) {
      const qx = (wp[a * 3] + wp[b1 * 3] + wp[c1 * 3]) / 3, qy = cy + F.dy, qz = (wp[a * 3 + 2] + wp[b1 * 3 + 2] + wp[c1 * 3 + 2]) / 3;
      if (skipAt(qx, qy, qz)) continue;
    }
    const key = Math.floor((cx - b.x[0]) / CHUNK) + ',' + Math.floor((cy - b.y[0]) / CHUNK) + ',' + Math.floor((cz - b.z[0]) / CHUNK);
    let l = buckets.get(key); if (!l) buckets.set(key, l = []);
    l.push(a, b1, c1);
  }
  const inside = (x, y, z) => caveSolid(x, y, z), material = caveMaterial();
  let tris = 0;
  const meshes = [];
  for (const list of buckets.values()) {
    const n = list.length, p = new Float32Array(n * 3), q = new Float32Array(n * 3), ab = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      const v = list[i];
      p[i * 3] = wp[v * 3]; p[i * 3 + 1] = wp[v * 3 + 1]; p[i * 3 + 2] = wp[v * 3 + 2];
      q[i * 3] = wn[v * 3]; q[i * 3 + 1] = wn[v * 3 + 1]; q[i * 3 + 2] = wn[v * 3 + 2];
      ab[i * 2] = 1 - M.ao[v];                          // aB.x — затенение щелей (AO по полю)
      const who = M.who[v]; ab[i * 2 + 1] = who < 0 ? 0 : 0.5 + 0.5 * (((who * 2654435761) >>> 0) / 4294967296);   // aB.y — глыба (оттенок) или 0 — земля
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(q, 3));
    g.setAttribute('aB', new THREE.BufferAttribute(ab, 2));
    const m = chunkMesh(g, material, inside);
    m.userData.mine = true;
    scene.add(m); meshes.push(m);
    tris += n / 3;
  }
  pitFloor(scene);
  buildMines.stats = { seed: CAVE_SEED, attempt: CAVE_TRY, lines: W.plan.lines.length, cracks: W.plan.cracks.length, windows: W.plan.windows.length, chokes: W.plan.chokes.length, pillars: W.plan.pillars.length, chunks: meshes.length, tris, ms: Math.round(performance.now() - t0) };
  buildMines.world = W; buildMines.frame = F; buildMines.mesh = M;
  return buildMines.stats;
}

// камень ли в точке мира (по сетке поля)
function caveSolid(x, y, z) {
  if (!F) return false;
  const [lx, lz] = toLocal(x, z), { nx, ny, nz, cell, b } = F.grid;
  const fi = (lx - b.x[0]) / cell, fj = (y - F.dy - b.y[0]) / cell, fk = (lz - b.z[0]) / cell;
  if (fi < 0 || fj < 0 || fk < 0 || fi >= nx - 1 || fj >= ny - 1 || fk >= nz - 1) return false;
  return sample(fi, fj, fk) < 0;
}
// смерть: упал в красное облако ямы
export function inDeadlyFog(p) {
  if (!F || p.y > PIT.cloud + 0.5) return false;
  const [lx, lz] = toLocal(p.x, p.z), b = F.grid.b;
  return lx > b.x[0] && lx < b.x[1] + 20 && lz > b.z[0] - 20 && lz < b.z[1] + 20;
}
// точки пещеры в мире (для ботов и проверок)
export function caveToWorld(p) { const [x, z] = toWorld(p[0], p[2]); return [x, p[1] + F.dy, z]; }
export const mineFloor = (x, z, y) => caveSpace(x, z, y);
