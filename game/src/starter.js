import { CAMPS } from './valley-plan.js';
import { valleySite } from './valley-sites.js';
import { ZONES, ruinSpot } from './ruins-plan.js';
import { UW, uwInside } from './underworld.js';
import * as THREE from '../vendor/three.min.js';
import { propMaterial } from './flora.js';
import { groundAt, rockAt, climbRockAt, addCyl, addBox, removeSolid } from './solids.js';
import { TUNNELS, tunC, LAKE } from './terrain.js';
import { caveProgress } from './cave.js';
import { ITEMS, RETIRED } from './inventory.js';
import { FINDS, findBow } from './finds.js';
import { ST } from './player.js';
import { U, GLOW_N } from './shaders.js';
import { loadGLB } from './glb.js';
import { sfx } from './sound.js';
import { createGlowPebbleLight } from './glow-pebble-light.js';
const PACK_WAIT = 5 * 60000;

// СТАРТОВЫЕ НАХОДКИ (05.12, набор Андрюхи): семь вещей в рюкзаках у останков прошлых искателей
// у озера и в первых ходах после него. Рюкзак — у скелета из его модели «Last Camp» (глубже — мшистый).
// Иконки — assets/items/<id>.png; объёмные модели в руке и в мире — простые меши с общим атласом
// assets/starter-loot/basecolor.png (UV областей — atlas.json) и маской свечения emission-mask.png.
// В руке (сцена рук от первого лица) — обычный Lambert-материал с картой и маской свечения.
// В мире и в руке героя от третьего лица — те же меши, атлас запечён в цвета вершин: так их освещают
// огоньки пещеры и туман, как всё остальное.
// Всё, что игрок поставил (огоньки, верёвки, стрелки мелом, полки), и остаток в каждом рюкзаке — в bezdna.starter.

export const STARTER_IDS = ['glow_pebble', 'dried_berries', 'rope_coil', 'grip_resin', 'miners_chalk', 'shelf_spore', 'firefly_amber'];
// Эти семь вещей убраны из игры (26.12): в рюкзаках теперь обычные припасы. Код вещей оставлен для тех, у кого они уже есть.
const PACK = [[25, { log: 8 }], [25, { stone: 8 }], [20, { berry: 4 }], [15, { glub: 4 }], [10, { dust: 3 }], [5, { gear: 1 }]];
const SECOND = 0.35;                  // вторая находка в рюкзаке — с такой вероятностью
export const TUNE = {
  throwV: 11, glowMax: 4, glowFade: 1.2,
  pebI: 95, pebR: 14, pebHold: 25, pebFade: 5, pebGain: 1.0,   // свет брошенного камешка; pebGain — яркость в шейдере пещеры
  ropeLen: 4, ropeReach: 1.3, ropeMinDrop: 1.2,
  resinT: 8, resinMul: 0.7,
  chalkCharges: 3, chalkReach: 3.2,
  shelfW: 0.9, shelfD: 0.5, shelfGrow: 1,
  amberT: 45, amberCharge: 2.6,
};
const KEY = 'bezdna.starter';
const TAU = Math.PI * 2;

// ---------- атлас ----------
let ATLAS = null;
const REG = () => ATLAS.tiles || ATLAS.regions;   // atlas.json из архива: tiles, старый формат: regions
const atlasReady = fetch('./assets/starter-loot/atlas.json').then((r) => r.json()).then((j) => { ATLAS = j; return j; });
function pixels(url) {
  return new Promise((res) => {
    const im = new Image();
    im.onload = () => { const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0); res({ w: c.width, h: c.height, d: g.getImageData(0, 0, c.width, c.height).data }); };
    im.onerror = () => res(null);
    im.src = url;
  });
}

// UV по атласу: для каждой грани — проекция на плоскость, ближайшую к грани (кубическая развёртка),
// u = uMin + localU·(uMax − uMin), v = vMin + localV·(vMax − vMin). sub — часть области (доли), например «мёд» янтаря.
function atlasUV(geo, region, sub = [0, 0, 1, 1]) {
  geo = geo.index ? geo.toNonIndexed() : geo.clone();
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  const P = geo.attributes.position, n = P.count, uv = new Float32Array(n * 2), bb = geo.boundingBox;
  const lo = [bb.min.x, bb.min.y, bb.min.z], sz = [bb.max.x - bb.min.x || 1, bb.max.y - bb.min.y || 1, bb.max.z - bb.min.z || 1];
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), fn = new THREE.Vector3();
  for (let i = 0; i < n; i += 3) {
    a.fromBufferAttribute(P, i); b.fromBufferAttribute(P, i + 1); c.fromBufferAttribute(P, i + 2);
    fn.subVectors(c, b).cross(b.clone().sub(a));
    const ax = Math.abs(fn.x), ay = Math.abs(fn.y), az = Math.abs(fn.z);
    const [k1, k2] = ax >= ay && ax >= az ? [2, 1] : ay >= az ? [0, 2] : [0, 1];
    for (let j = 0; j < 3; j++) {
      const p = [P.getX(i + j), P.getY(i + j), P.getZ(i + j)];
      const lu = (p[k1] - lo[k1]) / sz[k1], lv = (p[k2] - lo[k2]) / sz[k2];
      setUV(uv, i + j, region, sub, lu, lv);
    }
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}
function setUV(uv, i, R, sub, lu, lv) {
  const su = sub[0] + Math.min(1, Math.max(0, lu)) * (sub[2] - sub[0]), sv = sub[1] + Math.min(1, Math.max(0, lv)) * (sub[3] - sub[1]);
  uv[i * 2] = R[0] + su * (R[2] - R[0]); uv[i * 2 + 1] = R[1] + sv * (R[3] - R[1]);
}
// UV из собственных uv геометрии (0..1), втиснутые в область атласа
function ownUV(geo, region, sub = [0, 0, 1, 1]) {
  geo = geo.index ? geo.toNonIndexed() : geo.clone();
  const src = geo.attributes.uv.array, uv = new Float32Array(src.length);
  for (let i = 0; i < src.length / 2; i++) setUV(uv, i, region, sub, src[i * 2], src[i * 2 + 1]);
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}
function joinGeos(list) {
  let n = 0;
  for (const g of list) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2);
  let o = 0;
  for (const g of list) {
    pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3); uv.set(g.attributes.uv.array, o * 2);
    o += g.attributes.position.count;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}
// детерминированные неровности: «сколы» камня и смолы
function chip(geo, amt, seed) {
  const P = geo.attributes.position, seen = new Map();
  for (let i = 0; i < P.count; i++) {
    const k = `${P.getX(i).toFixed(4)},${P.getY(i).toFixed(4)},${P.getZ(i).toFixed(4)}`;
    let f = seen.get(k);
    if (f === undefined) { const h = Math.sin(P.getX(i) * 127.1 + P.getY(i) * 311.7 + P.getZ(i) * 74.7 + seed) * 43758.5; f = 1 + ((h - Math.floor(h)) - 0.5) * amt; seen.set(k, f); }
    P.setXYZ(i, P.getX(i) * f, P.getY(i) * f, P.getZ(i) * f);
  }
  return geo;
}
const M4 = (x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));

// Модели предметов (метры, хват — в начале координат). Размер — под ладонь (кисть героя ~0.1 м).
function itemGeo(id) {
  const R = REG(), out = [];
  const add = (g, reg, m, sub) => { if (m) g.applyMatrix4(m); out.push(atlasUV(g, reg, sub)); };
  if (id === 'glow_pebble') out.push(pebbleGeo(R.glow_pebble));
  if (id === 'dried_berries') {
    add(new THREE.CylinderGeometry(0.0035, 0.005, 0.1, 5), R.bark, M4(0, 0.05, 0, 0, 0, 0.25));
    const tips = [[-0.02, 0.08, 0.01], [0.022, 0.075, -0.006], [0.0, 0.05, 0.022], [-0.026, 0.045, -0.012], [0.024, 0.035, 0.014]];
    for (const [x, y, z] of tips) {
      add(new THREE.CylinderGeometry(0.0018, 0.0022, 0.03, 4), R.bark, M4(x * 0.5, y + 0.01, z * 0.5, z * 8, 0, -x * 18));
      add(chip(new THREE.IcosahedronGeometry(1, 1), 0.18, x * 99), R.dried_berries, M4(x, y - 0.006, z, 0, 0, 0, 0.017, 0.016, 0.017));
    }
    add(new THREE.SphereGeometry(1, 6, 3), R.bark, M4(0.03, 0.105, 0, 0, 0.3, -0.7, 0.028, 0.004, 0.014)); // сухой листик
  }
  if (id === 'rope_coil') {
    for (let k = 0; k < 3; k++) add(new THREE.TorusGeometry(0.05 - k * 0.003, 0.012, 6, 20), R.rope_coil, M4(0.004 * k, 0.012 + k * 0.018, 0.003 * k, Math.PI / 2 + 0.08 * (k - 1), 0, 0.06 * k));
    add(new THREE.CylinderGeometry(0.011, 0.012, 0.05, 6), R.rope_coil, M4(0.052, 0.015, 0.03, 0.4, 0, 0.9)); // хвостик
  }
  if (id === 'grip_resin') {
    add(chip(new THREE.DodecahedronGeometry(1, 1), 0.3, 7), R.grip_resin, M4(0, 0.03, 0, 0.2, 0.4, 0, 0.045, 0.034, 0.04));
    add(chip(new THREE.BoxGeometry(1, 1, 1, 2, 2, 1), 0.2, 9), R.bark, M4(0.042, 0.03, 0, 0, 0.2, 0.15, 0.014, 0.05, 0.035));
  }
  if (id === 'miners_chalk') add(chip(new THREE.CylinderGeometry(0.011, 0.012, 0.08, 6, 2), 0.12, 2), R.miners_chalk, M4(0, 0.04, 0));
  if (id === 'shelf_spore') {
    add(chip(new THREE.BoxGeometry(1, 1, 1, 2, 1, 2), 0.2, 4), R.bark, M4(0, 0.01, 0, 0, 0, 0, 0.075, 0.022, 0.05));
    add(new THREE.CylinderGeometry(0.05, 0.046, 0.013, 14, 1, false, -Math.PI / 2, Math.PI), R.shelf_spore, M4(0, 0.03, -0.012));
    for (const [x, z] of [[-0.016, 0.018], [0.0, 0.024], [0.017, 0.017]]) add(new THREE.IcosahedronGeometry(0.008, 0), R.shelf_spore, M4(x, 0.016, z), [0.4, 0.45, 0.6, 0.55]);
  }
  if (id === 'firefly_amber') {
    // бока — медовые (уголок области без жука), лицевая грань — вся картинка с жуком
    add(chip(new THREE.DodecahedronGeometry(1, 0), 0.12, 5), R.firefly_amber, M4(0, 0.04, 0, 0, 0, 0, 0.046, 0.042, 0.026), [0.04, 0.04, 0.24, 0.24]);
    const f = new THREE.CircleGeometry(0.034, 8); f.applyMatrix4(M4(0, 0.04, 0.0262));
    out.push(ownUV(f, R.firefly_amber, [0.05, 0.05, 0.95, 0.95]));
  }
  return joinGeos(out);
}

// Плоский окатыш: бока развёрнуты по окружности один раз (u = угол), по высоте — через середину тайла,
// где идёт опаловая полоса; верх и низ берут серый край того же тайла.
function pebbleGeo(R) {
  const NA = 28, NR = 9, rx = 0.05, rz = 0.04, h = 0.016, pos = [], uv = [];
  const bump = (a) => 1 + 0.07 * Math.sin(a * 3 + 1.3) + 0.04 * Math.sin(a * 5 + 0.4);
  const P = (i, j) => {
    const a = (i / NA) * TAU, ph = -Math.PI / 2 + (j / NR) * Math.PI, k = Math.cos(ph) ** 0.55, b = bump(a);
    const y = Math.sin(ph) * h * (1 + 0.15 * Math.sin(a * 2 + 2.1));
    return [[Math.cos(a) * rx * k * b, y, Math.sin(a) * rz * k * b], [i / NA, 0.5 + (ph / Math.PI) * 0.9]];
  };
  for (let i = 0; i <= NA; i++) for (let j = 0; j <= NR; j++) { const [p, t] = P(i % NA, j); pos.push(...p); uv.push(R[0] + (i / NA) * (R[2] - R[0]), R[1] + t[1] * (R[3] - R[1])); }
  const idx = [];
  for (let i = 0; i < NA; i++) for (let j = 0; j < NR; j++) { const a = i * (NR + 1) + j, b = a + NR + 1; idx.push(a, b + 1, b, a, a + 1, b + 1); }
  let g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  g = g.toNonIndexed();
  g.translate(0, h, 0);
  return g;
}

// Запекание атласа в цвета вершин (формат propMaterial: color + aFx = [свечение, качание, камень])
function bake(geo, img, mask, glowK = 0, glowBase = 0, tint = null) {
  geo = geo.clone();
  const uv = geo.attributes.uv.array, n = geo.attributes.position.count, col = new Float32Array(n * 3), fx = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const px = Math.min(img.w - 1, Math.max(0, (uv[i * 2] * img.w) | 0)), py = Math.min(img.h - 1, Math.max(0, ((1 - uv[i * 2 + 1]) * img.h) | 0)), k = (py * img.w + px) * 4;
    let r = (img.d[k] / 255) ** 2.2, g = (img.d[k + 1] / 255) ** 2.2, b = (img.d[k + 2] / 255) ** 2.2;
    const e = mask ? mask.d[k] / 255 : 0;
    if (tint && e > 0.2) { r = tint[0]; g = tint[1]; b = tint[2]; }
    col[i * 3] = r; col[i * 3 + 1] = g; col[i * 3 + 2] = b;
    fx[i * 3] = Math.min(1, glowBase + e * glowK);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('aFx', new THREE.BufferAttribute(fx, 3));
  return geo;
}

// ---------- проверки пространства ----------
// твёрдо ли в точке (пол, стена породы, глыба)
const solid = (x, y, z) => groundAt(x, z, y) > y + 0.02 || !!climbRockAt(x, z, y);
// нормаль поверхности: в какую сторону вокруг точки пусто
const DIRS = [];
for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) if (i || j || k) DIRS.push(new THREE.Vector3(i, j, k).normalize());
function surfNormal(p, out, r = 0.3) {
  out.set(0, 0, 0);
  for (const d of DIRS) if (!solid(p.x + d.x * r, p.y + d.y * r, p.z + d.z * r)) out.add(d);
  if (out.lengthSq() < 1e-4) return out.set(0, 1, 0);
  return out.normalize();
}

// ---------- места останков ----------
// Спуск к озеру: первый рюкзак (гарантированные 2 камешка и порция ягод) — на берегу у входа в правый ход (B).
// Дальше — оба хода к большой пещере и её первые залы. t — метры вдоль хода от входа, w — поперёк.
const SPOTS = [
  { id: 'lake', at: 'lakeB', moss: false },
  { id: 'tunB1', tun: 1, t: 30, w: -3.5, moss: false },
  { id: 'tunA1', tun: 0, t: 24, w: 3.5, moss: false },
  { id: 'tunA2', tun: 0, t: 48, w: -3, moss: true },
  { id: 'caveB1', cave: [-146, -194, -10], moss: true },
  { id: 'caveA1', cave: [95, -196, -128], moss: true },
  { id: 'caveB2', cave: [-158, -199, -76], moss: true },
];
const tunPoint = (T, t, w) => { const ww = tunC(T, t) + w; return [T.x + T.dx * t + T.nx * ww, T.z + T.dz * t + T.nz * ww]; };

export class Starter {
  constructor({ scene, player, inv, store, deep, hands, toast, quality }) {
    Object.assign(this, { scene, player, inv, store, deep, hands, toast, quality });
    this.ready = false; this.remTarget = null; this.useIcon = ''; this.useHint = '';
    this.rems = []; this.proj = []; this.glows = []; this.ropes = []; this.arrows = []; this.shelves = [];
    // один переиспользуемый свет — у последнего брошенного камешка (95, 14 м, 25 с + 5 с затухание)
    this.pebL = createGlowPebbleLight(scene, { intensity: TUNE.pebI, distance: TUNE.pebR, hold: TUNE.pebHold, fade: TUNE.pebFade });
    this.resin = { pending: false, t: 0 }; this.amberOn = false;
    this.mat = propMaterial();
    let s = null;
    try { s = JSON.parse(store.get(KEY, 'null')); } catch (_) { /* новое сохранение */ }
    this.S = Object.assign({ rem: {}, glows: [], ropes: [], arrows: [], shelves: [], chalk: TUNE.chalkCharges, amber: 0, demo: false }, s || {});
    this.init().catch((e) => console.warn('стартовые находки не загрузились', e));
  }
  save() { this.store.set(KEY, JSON.stringify(this.S)); }

  async init() {
    await atlasReady;
    const [img, mask, camp, moss] = await Promise.all([pixels('./assets/starter-loot/basecolor.png'), pixels('./assets/starter-loot/emission-mask.png'),
      loadGLB('./assets/remains/last-camp.glb'), loadGLB('./assets/remains/last-camp-moss.glb')]);
    this.img = img; this.maskPx = mask;
    this.geo = {}; for (const id of STARTER_IDS) this.geo[id] = itemGeo(id);
    // в мире — запечённые; камешек и янтарь светятся по маске
    this.wgeo = {};
    for (const id of STARTER_IDS) this.wgeo[id] = bake(this.geo[id], img, mask, id === 'glow_pebble' ? 1 : id === 'firefly_amber' ? 0.9 : 0, 0, null);
    this.glowGeo = bake(this.geo.glow_pebble, img, mask, 1, 0.12);
    this.handItems();
    this.models = { camp, moss };
    // восстановить поставленное
    for (const g of this.S.glows) this.addGlow(g, false);
    for (const r of this.S.ropes) this.addRope(r, false);
    for (const a of this.S.arrows) this.addArrow(a, false);
    for (const sh of this.S.shelves) this.addShelf(sh, false);
    this.ready = true;
  }

  // ---------- предметы в руке ----------
  handItems() {
    const tex = new THREE.TextureLoader().load('./assets/starter-loot/basecolor.png');
    tex.colorSpace = THREE.SRGBColorSpace; tex.flipY = true; tex.anisotropy = 4;
    const em = new THREE.TextureLoader().load('./assets/starter-loot/emission-mask.png');
    em.colorSpace = THREE.NoColorSpace; em.flipY = true;
    // общие текстуры, разные материалы — разная сила свечения
    const base = new THREE.MeshLambertMaterial({ map: tex, fog: false });
    const stone = new THREE.MeshLambertMaterial({ map: tex, emissiveMap: em, emissive: 0x9fe0ff, emissiveIntensity: 0.7, fog: false });
    this.amberMat = new THREE.MeshLambertMaterial({ map: tex, emissiveMap: em, emissive: 0xffe46a, emissiveIntensity: 0.25, fog: false });
    for (const id of STARTER_IDS) {
      const m = new THREE.Mesh(this.geo[id], id === 'glow_pebble' ? stone : id === 'firefly_amber' ? this.amberMat : base);
      m.frustumCulled = false;
      m.scale.setScalar(1.4); if (id === 'miners_chalk') m.geometry = m.geometry.clone().rotateZ(1.2);
      if (this.hands && this.hands.addHeld) this.hands.addHeld(id, m);
      // у героя от третьего лица — запечённая модель, крупнее: герой маленький, а вещь должна читаться
      const w = new THREE.Mesh(this.wgeo[id], this.mat);
      w.scale.setScalar(1.7); w.position.set(0, -0.44, 0.06); w.rotation.set(0.3, 0, 0); w.visible = false;
      this.player.m.main.add(w); this.player.m.tools[id] = w;
    }
  }

  // ---------- останки ----------
  placeRemains() {
    if (!this.models) return;
    const { x, y, z } = this.player.pos;
    if (!this.valleyCamps && uwInside(x,z,y)) {
      this.valleyCamps = true;
      CAMPS.forEach((site, i) => {
        const spot = valleySite(site);
        if (spot) this.addRemains({ id: 'valley-' + i, moss: true },
          { ...spot, face: Math.atan2(UW.CX-spot.x, UW.CZ-spot.z) });
      });
      ZONES.forEach((_, i) => {
        const spot = ruinSpot(i, 'bones');
        if (spot) this.addRemains({ id: 'valley-ruin-' + i, moss: i % 2 === 0 }, spot);
      });
    }
    const caveOk = caveProgress() >= 1;
    for (const sp of SPOTS) {
      if (sp.placed || (sp.cave && !caveOk)) continue;
      if (sp.retryAt && performance.now() < sp.retryAt) continue;
      const p = this.spotPos(sp);
      // ход может достраиваться позже озера: нет пола — пробуем ещё раз через 3 с (до 40 раз)
      if (!p) { sp.tries = (sp.tries || 0) + 1; sp.retryAt = performance.now() + 3000; if (sp.tries >= 40) { sp.placed = true; console.warn('останки: нет места', sp.id); } continue; }
      sp.placed = true;
      this.addRemains(sp, p);
    }
  }
  spotPos(sp) {
    let x, z, y0, face;
    if (sp.at === 'lakeB') {
      const T = TUNNELS[1];
      // берег перед входом в ход B, чуть в стороне от прохода
      [x, z] = tunPoint(T, -7, 4.5); y0 = T.F0 + 3;
      face = Math.atan2(-x, -z);   // смотрит на озеро
    } else if (sp.tun !== undefined) {
      // в ходе: у стены, а если там гребень или камень — ближе к середине
      const T = TUNNELS[sp.tun], [cx, cz] = tunPoint(T, sp.t, 0);
      for (const k of [1, 0.7, 0.4, 0]) {
        [x, z] = tunPoint(T, sp.t, sp.w * k); face = k ? Math.atan2(cx - x, cz - z) : Math.atan2(T.dx, T.dz) + Math.PI / 2;
        const f = this.floorAt(x, z, T.F0 + 4);
        if (f !== null) return { x, y: f, z, face };
      }
      return null;
    } else {
      [x, y0, z] = sp.cave; y0 += 4; face = sp.face ?? 0;
    }
    const g = this.floorAt(x, z, y0);
    if (g === null) return null;
    if (sp.cave) { // в пещере — спиной к ближайшей стене
      let best = 1e9;
      for (let k = 0; k < 16; k++) { const a = (k / 16) * TAU; for (let d = 0.5; d < 6; d += 0.25) if (solid(x + Math.sin(a) * d, g + 0.8, z + Math.cos(a) * d)) { if (d < best) { best = d; face = a + Math.PI; } break; } }
    }
    return { x, y: g, z, face };
  }
  // пол: сверху вниз до первой опоры, над которой есть место для героя
  floorAt(x, z, y0) {
    for (let y = y0; y > y0 - 14; y -= 0.25) {
      const g = groundAt(x, z, y);
      if (g <= y && g > y - 0.3 && !solid(x, g + 0.6, z) && !solid(x, g + 1.4, z)) return g;
    }
    return null;
  }
  addRemains(sp, p) {
    const M = sp.moss ? this.models.moss : this.models.camp, root = new THREE.Group();
    let flap = null;
    for (const [name, nd] of Object.entries(M.nodes)) for (const g of nd.parts) {
      const m = new THREE.Mesh(g, this.mat); m.position.copy(nd.pos); m.frustumCulled = false; root.add(m);
      if (name === 'Pack_flap') (flap || (flap = [])).push(m);
    }
    root.position.set(p.x, p.y, p.z); root.rotation.y = p.face;
    this.scene.add(root); root.updateMatrixWorld();
    const anim = M.anims.find((a) => a.node === 'Pack_flap');
    const r = { id: sp.id, root, flap, anim, t: 0, opening: false, x: p.x, y: p.y, z: p.z };
    // рюкзак (справа от скелета) — точка, к которой подходим
    const bp = new THREE.Vector3(0.5, 0.25, 0.04).applyMatrix4(root.matrixWorld); r.bx = bp.x; r.by = bp.y + 0.2; r.bz = bp.z;
    const st = this.S.rem[sp.id];
    if (st?.opened) { r.opened = true; this.setFlap(r, 1); }
    // огонёк фонаря у скелета: тусклый тёплый свет
    const lp = new THREE.Vector3(-0.84, 0.3, 0.17).applyMatrix4(root.matrixWorld);
    const e = { x: lp.x, y: lp.y, z: lp.z, r: 4.5, k: 0.5, col: [1.0, 0.55, 0.22] }, gl = this.deep._gl;
    // список огоньков пещеры уже собран — дописываем в него, иначе — в очередь на сборку
    if (gl && gl.length) gl.push({ o: { x: e.x, z: e.z, state: 'idle' }, y: e.y, r: e.r, k: e.k, ph: e.x * 3.1, col: e.col });
    else this.deep.extraLights = [...(this.deep.extraLights || []), e];
    this.player.addCollider({ x: p.x, z: p.z, r: 0.45, y0: p.y - 0.3, y1: p.y + 1.3 });
    this.rems.push(r);
  }
  setFlap(r, k) {
    if (!r.flap || !r.anim) return;
    const a = r.anim, n = a.times.length, tt = a.times[0] + (a.times[n - 1] - a.times[0]) * k;
    let i = 0; while (i < n - 2 && a.times[i + 1] < tt) i++;
    const f = Math.min(1, Math.max(0, (tt - a.times[i]) / (a.times[i + 1] - a.times[i] || 1)));
    const q0 = new THREE.Quaternion().fromArray(a.values, i * 4), q1 = new THREE.Quaternion().fromArray(a.values, (i + 1) * 4);
    q0.slerp(q1, f);
    for (const m of r.flap) m.quaternion.copy(q0);
  }
  // что лежит в рюкзаке: записываем при первом открытии, до того как вещи попадут в инвентарь
  roll(id) {
    if (id === 'lake') return { potion: 1, ration: 1, berry: 4, metal: 3 };
    const pick = (list) => {
      let r = Math.random() * list.reduce((sum, [w]) => sum + w, 0);
      return list.find(([w]) => (r -= w) < 0) || list[0];
    };
    const a = pick(PACK), out = { ...a[1], metal: 2 + Math.floor(Math.random() * 4) }; // куски металла есть у каждых костей
    if (Math.random() < SECOND) Object.assign(out, pick(PACK.filter((x) => x !== a))[1]);
    if (id.startsWith('valley-')) out.glub = (out.glub || 0) + 2;
    if (Math.random() < FINDS.potion) out.potion = 1;
    return Object.assign(out, findBow(FINDS.bones));
  }
  refreshPack(r, now) {
    const st = this.S.rem[r.id];
    if (!st || Object.keys(st.left).length) return;
    if (!st.ready) { st.ready = now + PACK_WAIT; this.save(); } // старые сохранения
    if (now < st.ready) return;
    delete this.S.rem[r.id];
    r.opened = r.opening = false;
    this.setFlap(r, 0);
    this.save();
  }
  open() {
    const r = this.remTarget;
    if (!r) return;
    this.refreshPack(r, Date.now());
    let st = this.S.rem[r.id];
    if (st?.ready) return this.toast(this.remHint);
    if (!st) { st = this.S.rem[r.id] = { opened: true, left: this.roll(r.id) }; this.save(); }
    if (!r.opened) { r.opening = true; r.t = 0; r.opened = true; sfx('bag', 0.95); }
    // рюкзак открыли раньше, а вещь с тех пор убрали: заменяем припасами
    if (Object.keys(st.left).some((id) => RETIRED.has(id))) st.left = this.roll(r.id);
    const got = [], left = [];
    for (const id of Object.keys(st.left)) {
      const n = st.left[id], over = this.inv.add(id, n);
      if (n - over > 0) got.push(`${ITEMS[id].icon} ${ITEMS[id].name}${n - over > 1 ? ' ×' + (n - over) : ''}`);
      if (over > 0) { st.left[id] = over; left.push(ITEMS[id].name); } else delete st.left[id];
    }
    if (!left.length) st.ready = Date.now() + PACK_WAIT;
    this.save();
    if (got.length) this.toast(`+ В рюкзаке: ${got.join(', ')}${left.length ? ' · не влезло, осталось в рюкзаке' : ''}`);
    else if (left.length) this.toast('Инвентарь полон — вещи остались в рюкзаке');
    else this.toast('Рюкзак пуст. Кто-то был здесь до тебя…');
  }

  // ---------- огоньки (светящиеся камешки) ----------
  throwPebble(camera) {
    const pl = this.player, d = camera.getWorldDirection(new THREE.Vector3());
    const p = new THREE.Vector3(pl.pos.x, pl.pos.y + 1.0, pl.pos.z).addScaledVector(d, 0.35);
    const v = d.clone().multiplyScalar(TUNE.throwV); v.y += 2.2;
    const m = new THREE.Mesh(this.glowGeo, this.mat); m.frustumCulled = false; m.position.copy(p); this.scene.add(m);
    this.proj.push({ p, v, m, t: 0 });
    this.pebL.launch(m);
    this.inv.remove('glow_pebble', 1);
    sfx('swing', 0.5);
  }
  stepProj(dt) {
    for (let i = this.proj.length - 1; i >= 0; i--) {
      const q = this.proj[i];
      q.t += dt;
      let hit = null;
      for (let s = 0; s < 4 && !hit; s++) {
        const h = dt / 4, nx = q.p.x + q.v.x * h, ny = q.p.y + q.v.y * h, nz = q.p.z + q.v.z * h;
        q.v.y -= 18 * h;
        if (solid(nx, ny, nz)) { hit = true; break; }
        q.p.set(nx, ny, nz);
      }
      q.m.position.copy(q.p); q.m.rotation.x += dt * 9; q.m.rotation.z += dt * 6;
      if (!hit && (q.t > 4 || q.p.y < -420)) {   // улетел за пределы уровня: свет гаснет, камешек потерян
        this.scene.remove(q.m); this.proj.splice(i, 1); this.pebL.clear();
        continue;
      }
      if (hit) {
        // при первом касании останавливаемся: на полу — лёг сверху, на стене — прилип у грани
        const g = groundAt(q.p.x, q.p.z, q.p.y + 0.3), onFloor = g > q.p.y - 0.4 && g <= q.p.y + 0.31;
        const at = { x: q.p.x, y: onFloor ? g + 0.03 : q.p.y, z: q.p.z };
        const n = onFloor ? new THREE.Vector3(0, 1, 0) : surfNormal(new THREE.Vector3(at.x, at.y, at.z), new THREE.Vector3());
        q.m.position.set(at.x, at.y, at.z); q.m.updateMatrixWorld();
        this.pebL.land(q.m, new THREE.Vector3(at.x, at.y, at.z), n);
        this.scene.remove(q.m); this.proj.splice(i, 1);
        this.addGlow(at, true);
        sfx('pick', 0.35);   // тихий стук — один раз
      }
    }
  }
  addGlow(g, persist) {
    const m = new THREE.Mesh(this.glowGeo, this.mat); m.frustumCulled = false;
    m.position.set(g.x, g.y, g.z); m.rotation.set(0.08, g.x * 7 % TAU, 0.06); m.scale.setScalar(1.2);
    this.scene.add(m);
    const o = { ...g, m, fade: -1 };
    if (!g.demo) {
      this.glows.push(o);
      // не больше четырёх своих огоньков: старейший гаснет
      const mine = this.glows.filter((x) => x.fade < 0);
      if (mine.length > TUNE.glowMax) mine[0].fade = 0;
    } else this.demo = o;
    if (persist) { this.S.glows = this.glows.filter((x) => x.fade < 0).map(({ x, y, z }) => ({ x, y, z })); if (g.demo) this.S.demoAt = { x: g.x, y: g.y, z: g.z }; this.save(); }
  }

  // ---------- верёвка ----------
  // кромка уступа впереди в пределах вытянутой руки: где пол обрывается вниз хотя бы на ropeMinDrop
  ropeSpot() {
    const pl = this.player;
    if (!pl.grounded || pl.climbing || pl.swimming) return null;
    const ux = Math.sin(pl.facing), uz = Math.cos(pl.facing), y = pl.pos.y;
    let lx = pl.pos.x, lz = pl.pos.z;
    for (let d = 0.2; d <= TUNE.ropeReach + 0.5; d += 0.1) {
      const x = pl.pos.x + ux * d, z = pl.pos.z + uz * d, g = groundAt(x, z, y + 0.4);
      if (g > y + 0.4) return null;                    // впереди стена, а не обрыв
      if (g < y - TUNE.ropeMinDrop) {
        if (d - 0.1 > TUNE.ropeReach) return null;
        // верёвка свисает чуть дальше кромки, до пола (не длиннее 4 м)
        const hx = x + ux * 0.15, hz = z + uz * 0.15, floor = groundAt(hx, hz, y - 0.3);
        const len = Math.min(TUNE.ropeLen, y - floor - 0.05);
        if (solid(hx, y + 0.5, hz) || solid(hx, y - 0.6, hz)) return null;
        return { ax: lx, az: lz, x: hx, z: hz, y, len, face: pl.facing };
      }
      if (Math.abs(g - y) < 0.5) { lx = x; lz = z; }
    }
    return null;
  }
  ropeMesh(r, preview) {
    const pts = [];
    for (let i = 0; i <= 12; i++) { const k = i / 12; pts.push(new THREE.Vector3(r.x + Math.sin(k * 5 + r.x) * 0.015 * k, r.y + 0.08 - k * (r.len + 0.08), r.z + Math.cos(k * 4 + r.z) * 0.015 * k)); }
    pts.unshift(new THREE.Vector3(r.ax, r.y + 0.06, r.az));
    let g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.03, 6, false);
    g = ownUV(g, REG().rope_coil);
    g.computeVertexNormals();
    const parts = [bake(g, this.img, null, 0, preview ? 0.55 : 0)];
    // колышек у кромки
    let peg = atlasUV(new THREE.CylinderGeometry(0.03, 0.02, 0.22, 6), REG().bark); peg.translate(r.ax, r.y + 0.05, r.az);
    parts.push(bake(peg, this.img, null, 0, preview ? 0.8 : 0));
    const geo = new THREE.BufferGeometry(), all = parts;
    for (const k of ['position', 'normal', 'color', 'aFx']) {
      const arr = new Float32Array(all.reduce((s, p) => s + p.attributes[k].array.length, 0)); let o = 0;
      for (const p of all) { arr.set(p.attributes[k].array, o); o += p.attributes[k].array.length; }
      geo.setAttribute(k, new THREE.BufferAttribute(arr, 3));
    }
    const m = new THREE.Mesh(geo, this.mat); m.frustumCulled = false;
    return m;
  }
  addRope(r, persist) {
    const m = this.ropeMesh(r, false); this.scene.add(m);
    // по верёвке лезут как по скале (общее лазание): тонкий «столб» от кромки до низа верёвки
    addCyl(r.x, r.z, 0.14, r.y, r.y - r.len, true);
    this.ropes.push({ ...r, m });
    if (persist) { this.S.ropes.push({ ax: r.ax, az: r.az, x: r.x, z: r.z, y: r.y, len: r.len, face: r.face }); this.save(); }
  }

  // ---------- мел ----------
  // куда смотрим: точка поверхности не дальше chalkReach от героя, нормаль и направление стрелки вдоль поверхности
  chalkSpot(camera) {
    const pl = this.player, c = camera.position, d = camera.getWorldDirection(this._d || (this._d = new THREE.Vector3()));
    const head = new THREE.Vector3(pl.pos.x, pl.pos.y + 1.1, pl.pos.z);
    const s0 = Math.max(0, head.clone().sub(c).dot(d));           // начинаем у головы героя (камера может быть сзади)
    const p = new THREE.Vector3();
    let prev = c.clone().addScaledVector(d, s0);
    if (solid(prev.x, prev.y, prev.z)) return null;
    for (let s = s0; s < s0 + TUNE.chalkReach + 1; s += 0.05) {
      p.copy(c).addScaledVector(d, s);
      if (p.distanceTo(head) > TUNE.chalkReach) return null;
      if (solid(p.x, p.y, p.z)) {
        // уточнить точку на границе
        for (let k = 0; k < 6; k++) { const mid = prev.clone().add(p).multiplyScalar(0.5); if (solid(mid.x, mid.y, mid.z)) p.copy(mid); else prev.copy(mid); }
        const n = surfNormal(prev, new THREE.Vector3());
        // стрелка — вдоль поверхности, туда, куда смотрит камера; смотрим прямо в стену — вверх
        const t = d.clone().addScaledVector(n, -d.dot(n));
        if (t.lengthSq() < 0.04) t.set(0, 1, 0).addScaledVector(n, -n.y);
        if (t.lengthSq() < 1e-4) t.set(Math.sin(pl.facing), 0, Math.cos(pl.facing));
        t.normalize();
        return { x: prev.x, y: prev.y, z: prev.z, n: n.toArray(), t: t.toArray() };
      }
      prev.copy(p);
    }
    return null;
  }
  arrowGeo(preview) {
    const sh = new THREE.Shape();
    sh.moveTo(-0.05, -0.22); sh.lineTo(0.05, -0.22); sh.lineTo(0.05, 0.04); sh.lineTo(0.13, 0.04); sh.lineTo(0, 0.22); sh.lineTo(-0.13, 0.04); sh.lineTo(-0.05, 0.04); sh.closePath();
    let g = new THREE.ExtrudeGeometry(sh, { depth: 0.012, bevelEnabled: false });
    g = atlasUV(g, REG().miners_chalk);
    return bake(g, this.img, null, 0, preview ? 0.7 : 0.3);
  }
  orient(m, a) {
    const n = new THREE.Vector3().fromArray(a.n), t = new THREE.Vector3().fromArray(a.t), x = new THREE.Vector3().crossVectors(t, n);
    m.matrix.makeBasis(x, t, n).setPosition(a.x + n.x * 0.01, a.y + n.y * 0.01, a.z + n.z * 0.01);
    m.matrixAutoUpdate = false; m.matrixWorldNeedsUpdate = true;
  }
  addArrow(a, persist) {
    const m = new THREE.Mesh(this.arrowGeoW || (this.arrowGeoW = this.arrowGeo(false)), this.mat); m.frustumCulled = false;
    this.orient(m, a); this.scene.add(m);
    this.arrows.push({ ...a, m });
    if (persist) { this.S.arrows.push({ x: a.x, y: a.y, z: a.z, n: a.n, t: a.t }); if (this.S.arrows.length > 90) { this.S.arrows.shift(); const o = this.arrows.shift(); this.scene.remove(o.m); } this.save(); }
  }

  // ---------- полка из споры ----------
  // висим на стене — полка под ногами; стоим лицом к стене — на высоте, куда можно залезть
  shelfSpot() {
    const pl = this.player;
    if (pl.swimming) return { fail: 'В воде спора не прорастёт' };
    const ux = Math.sin(pl.facing), uz = Math.cos(pl.facing);
    const y = pl.climbing ? pl.pos.y - 0.12 : pl.pos.y + 1.25;
    let w = null;
    for (let d = 0.1; d <= 1.4; d += 0.05) { const x = pl.pos.x + ux * d, z = pl.pos.z + uz * d; if (solid(x, y + 0.1, z)) { w = new THREE.Vector3(x, y + 0.1, z); break; } }
    if (!w) return { fail: 'Нужна стена прямо перед тобой' };
    const n = surfNormal(w, new THREE.Vector3(), 0.35); n.y = 0;
    if (n.lengthSq() < 0.2) return { fail: 'Здесь не стена — спора растёт только на отвесной породе' };
    n.normalize();
    const tx = -n.z, tz = n.x, hd = TUNE.shelfD / 2, hw = TUNE.shelfW / 2;
    const cx = w.x + n.x * (hd + 0.02), cz = w.z + n.z * (hd + 0.02);
    // полка должна быть в воздухе, у стены по всей ширине, с местом над ней для героя
    for (const k of [-1, 0, 1]) {
      const px = cx + tx * hw * 0.8 * k, pz = cz + tz * hw * 0.8 * k;
      if (!solid(px - n.x * (hd + 0.15), y - 0.05, pz - n.z * (hd + 0.15))) return { fail: 'Стена здесь неровная — полке не за что держаться' };
      if (solid(px, y + 0.02, pz)) return { fail: 'Место занято камнем' };
      for (const h of [0.3, 0.9, 1.5]) if (solid(px, y + h, pz)) return { fail: 'Над полкой мало места для тебя' };
    }
    const below = groundAt(cx, cz, y);
    if (below > y - 0.5) return { fail: 'Тут и так есть опора' };
    return { x: cx, y, z: cz, rot: Math.atan2(-tz, tx), nx: n.x, nz: n.z };
  }
  shelfGeo(preview) {
    const parts = [];
    let cap = new THREE.CylinderGeometry(1, 0.92, 1, 18, 1, false, 0, Math.PI);
    cap.applyMatrix4(M4(0, -0.06, 0, 0, Math.PI / 2, 0, TUNE.shelfW / 2, 0.12, TUNE.shelfD));
    parts.push(bake(atlasUV(cap, REG().shelf_spore), this.img, null, 0, preview ? 0.6 : 0));
    for (const [x, z] of [[-0.2, 0.18], [0.05, 0.3], [0.25, 0.15]]) {
      const b = atlasUV(new THREE.IcosahedronGeometry(0.04, 0), REG().shelf_spore, [0.4, 0.45, 0.6, 0.55]); b.translate(x, 0.02, z);
      parts.push(bake(b, this.img, null, 0, preview ? 0.6 : 0));
    }
    const geo = new THREE.BufferGeometry();
    for (const k of ['position', 'normal', 'color', 'aFx']) {
      const arr = new Float32Array(parts.reduce((s, p) => s + p.attributes[k].array.length, 0)); let o = 0;
      for (const p of parts) { arr.set(p.attributes[k].array, o); o += p.attributes[k].array.length; }
      geo.setAttribute(k, new THREE.BufferAttribute(arr, 3));
    }
    return geo;
  }
  addShelf(s, grow) {
    const m = new THREE.Mesh(this.shelfGeoW || (this.shelfGeoW = this.shelfGeo(false)), this.mat); m.frustumCulled = false;
    // локальная +z полки — от стены
    m.position.set(s.x - s.nx * TUNE.shelfD / 2, s.y, s.z - s.nz * TUNE.shelfD / 2); m.rotation.y = Math.atan2(s.nx, s.nz);
    m.scale.setScalar(grow ? 0.05 : 1);
    this.scene.add(m);
    const o = { ...s, m, t: grow ? 0 : TUNE.shelfGrow, col: null };
    if (!grow) o.col = addBox(s.x, s.z, TUNE.shelfW / 2, TUNE.shelfD / 2, s.rot, s.y, s.y - 0.22);
    this.shelves.push(o);
    if (grow) { this.S.shelves.push({ x: s.x, y: s.y, z: s.z, rot: s.rot, nx: s.nx, nz: s.nz }); this.save(); }
  }

  // ---------- применение предмета в руке ----------
  aim(camera) {
    const h = this.inv.held, id = h && h.id, pl = this.player;
    this.useIcon = ''; this.useHint = ''; this.aimAt = null;
    if (!id || !STARTER_IDS.includes(id) || id === 'dried_berries' || pl.down) return;
    if (id === 'glow_pebble') { if (!pl.climbing && !pl.swimming) this.useIcon = '🔹'; return; }
    if (id === 'rope_coil') { const r = this.ropeSpot(); if (r) { this.aimAt = r; this.useIcon = '🪢'; } return; }
    if (id === 'grip_resin') { this.useIcon = '🍯'; return; }
    if (id === 'miners_chalk') { const a = this.chalkSpot(camera); if (a) { this.aimAt = a; this.useIcon = '🖍️'; } return; }
    if (id === 'shelf_spore') { const s = this.shelfSpot(); this.aimAt = s; this.useIcon = '🍂'; return; }
    if (id === 'firefly_amber') { if (this.nearShroom()) this.useIcon = '✨'; }
  }
  nearShroom() {
    const p = this.player.pos;
    for (const o of this.deep.byId.values()) {
      if ((o.kind !== 'big' && o.kind !== 'shroom') || o.purple || (o.state !== 'idle' && o.state !== 'shake')) continue;
      const r = o.kind === 'big' ? TUNE.amberCharge + 1.2 * o.s : TUNE.amberCharge * 0.6;
      if (Math.hypot(o.x - p.x, o.z - p.z) < r && Math.abs(o.y - p.y) < 3) return o;
    }
    return null;
  }
  use(camera) {
    const h = this.inv.held, id = h && h.id, inv = this.inv;
    if (!this.ready || !id) return;
    if (id === 'glow_pebble') this.throwPebble(camera);
    else if (id === 'rope_coil') {
      const r = this.ropeSpot();
      if (!r) { this.toast('Подойди к самой кромке уступа'); return; }
      this.addRope(r, true); inv.remove('rope_coil', 1); sfx('climb', 0.8);
      this.toast(`🪢 Верёвка закреплена: свисает на ${r.len.toFixed(1)} м`);
    } else if (id === 'grip_resin') {
      if (this.resin.pending || this.resin.t > 0) { this.toast('Смола уже на руках — второй раз не действует'); return; }
      inv.remove('grip_resin', 1); this.resin.pending = true;
      this.toast(`🍯 Ладони липкие: ${TUNE.resinT} с лазания тратят на 30% меньше сил`);
    } else if (id === 'miners_chalk') {
      const a = this.chalkSpot(camera);
      if (!a) { this.toast('Посмотри на пол или стену рядом'); return; }
      this.addArrow(a, true); sfx('climb', 0.5);
      this.S.chalk -= 1;
      if (this.S.chalk <= 0) { inv.remove('miners_chalk', 1); this.S.chalk = TUNE.chalkCharges; this.toast('🖍️ Кусок мела стёрся'); }
      this.save();
    } else if (id === 'shelf_spore') {
      const s = this.shelfSpot();
      if (!s || s.fail) { this.toast(s ? s.fail : 'Здесь полка не вырастет'); return; }
      this.addShelf(s, true); inv.remove('shelf_spore', 1); sfx('shroom', 0.7);
    } else if (id === 'firefly_amber') {
      if (!this.nearShroom()) { this.toast('Заряжается у светящихся грибов у озера'); return; }
      this.S.amber = TUNE.amberT; this.save(); sfx('crystal', 0.5);
      this.toast(`🔶 Светлячок проснулся: светит в руке ${TUNE.amberT} с`);
    }
  }

  // ---------- кадр ----------
  // Останки дальше ста метров не рисуем
  near(p) { for (const r of this.rems) r.root.visible = Math.hypot(p.x - r.x, p.y - r.y, p.z - r.z) < 100; }
  update(dt, camera, want) {
    if (!this.ready) return;
    this.placeRemains();
    const pl = this.player, p = pl.pos;
    // У деталей рюкзаков отключён frustumCulled. Отсекаем всю группу
    // за пределами видимости, особенно при переходе в боковой зал.
    const now = Date.now();
    this.near(p);
    for (const r of this.rems) {
      if (r.root.visible && r.opened) this.refreshPack(r, now);
    }
    // ближайший рюкзак
    let best = null, bd = 1.7;
    if (pl.grounded && !pl.climbing && !pl.swimming) for (const r of this.rems) {
      const d = Math.hypot(r.bx - p.x, r.bz - p.z);
      if (d < bd && Math.abs(r.y - p.y) < 1.5) { bd = d; best = r; }
    }
    this.remTarget = best;
    const ready = best && this.S.rem[best.id]?.ready;
    this.remHint = ready ? 'Пусто' : 'Обыскать рюкзак';
    for (const r of this.rems) if (r.opening) { r.t += dt; const k = Math.min(1, r.t / 0.8); this.setFlap(r, 1 - (1 - k) ** 3); if (k >= 1) r.opening = false; }
    this.aim(camera);
    this.stepProj(dt);
    // свет камешка: модуль двигает PointLight, а общий шейдер пещеры (без PointLight) берёт его позицию и силу
    this.pebL.update(dt);
    { const L = this.pebL.light, k = (L.intensity / TUNE.pebI) * TUNE.pebGain;
      U.uPebL.value.set(L.position.x, L.position.y, L.position.z, k > 0 ? L.distance : 0);
      U.uPebC.value.setRGB(L.color.r * k, L.color.g * k, L.color.b * k); }
    // гаснущие огоньки
    for (let i = this.glows.length - 1; i >= 0; i--) {
      const g = this.glows[i];
      if (g.fade < 0) continue;
      g.fade += dt; g.m.scale.setScalar(1.2 * Math.max(0, 1 - g.fade / TUNE.glowFade));
      if (g.fade >= TUNE.glowFade) { this.scene.remove(g.m); this.glows.splice(i, 1); this.S.glows = this.glows.filter((x) => x.fade < 0).map(({ x, y, z }) => ({ x, y, z })); this.save(); }
    }
    // полки растут за секунду
    for (const s of this.shelves) if (s.t < TUNE.shelfGrow) {
      s.t += dt; const k = Math.min(1, s.t / TUNE.shelfGrow); s.m.scale.setScalar(0.05 + 0.95 * (1 - (1 - k) ** 2));
      if (k >= 1 && !s.col) s.col = addBox(s.x, s.z, TUNE.shelfW / 2, TUNE.shelfD / 2, s.rot, s.y, s.y - 0.22);
    }
    this.previews(camera);
    // смола: время идёт с первого хвата за стену
    if (this.resin.pending && pl.climbing) { this.resin.pending = false; this.resin.t = TUNE.resinT; }
    if (this.resin.t > 0) { this.resin.t -= dt; if (this.resin.t <= 0) { this.resin.t = 0; this.toast('Смола на ладонях высохла'); } }
    pl.climbMul = this.resin.t > 0 ? TUNE.resinMul : 1;
    this.amber(dt);
    this.heldName();
  }
  previews(camera) {
    const id = this.inv.held && this.inv.held.id, a = this.aimAt;
    // верёвка: точка крепления и висящая верёвка — до применения
    if (id === 'rope_coil' && a) {
      const key = `${a.x.toFixed(2)},${a.z.toFixed(2)},${a.len.toFixed(2)}`;
      if (this._ropeKey !== key) { if (this.ropePrev) this.scene.remove(this.ropePrev); this.ropePrev = this.ropeMesh(a, true); this.scene.add(this.ropePrev); this._ropeKey = key; }
      this.ropePrev.visible = true;
    } else if (this.ropePrev) this.ropePrev.visible = false;
    // мел: стрелка-подсказка с поворотом
    if (id === 'miners_chalk' && a) {
      if (!this.arrowPrev) { this.arrowPrev = new THREE.Mesh(this.arrowGeo(true), this.mat); this.arrowPrev.frustumCulled = false; this.scene.add(this.arrowPrev); }
      this.orient(this.arrowPrev, a); this.arrowPrev.visible = (performance.now() / 300 | 0) % 3 !== 0;
    } else if (this.arrowPrev) this.arrowPrev.visible = false;
    // спора: где вырастет полка (только если место подходит)
    if (id === 'shelf_spore' && a && !a.fail) {
      if (!this.shelfPrev) { this.shelfPrev = new THREE.Mesh(this.shelfGeo(true), this.mat); this.shelfPrev.frustumCulled = false; this.scene.add(this.shelfPrev); }
      this.shelfPrev.position.set(a.x - a.nx * TUNE.shelfD / 2, a.y, a.z - a.nz * TUNE.shelfD / 2); this.shelfPrev.rotation.y = Math.atan2(a.nx, a.nz);
      this.shelfPrev.scale.setScalar(0.35 + 0.05 * Math.sin(performance.now() / 150)); this.shelfPrev.visible = true;
    } else if (this.shelfPrev) this.shelfPrev.visible = false;
  }
  // янтарь: светит, пока в руке и заряжен
  amber(dt) {
    const pl = this.player, held = this.inv.held && this.inv.held.id === 'firefly_amber';
    const on = held && this.S.amber > 0;
    if (on) { this.S.amber = Math.max(0, this.S.amber - dt); if ((this._amSave = (this._amSave || 0) + dt) > 3) { this._amSave = 0; this.save(); } if (this.S.amber === 0) { this.save(); this.toast('Светлячок в янтаре погас — заряди у светящихся грибов'); } }
    this.amberMat.emissiveIntensity = on ? 2.2 : 0.25;
    const L = this._amL || (this._amL = { o: { x: 0, z: 0, state: 'gone' }, y: 0, r: 9, k: 1.3, ph: 0, col: [1.0, 0.78, 0.4] });
    const hx = pl.pos.x + Math.sin(pl.facing) * 0.4, hz = pl.pos.z + Math.cos(pl.facing) * 0.4, hy = pl.pos.y + 1.1;
    L.o.x = hx; L.o.z = hz; L.y = hy; L.o.state = on ? 'idle' : 'gone';
    const gl = this.deep._gl;
    if (gl && gl.length && !gl.includes(L)) gl.push(L);
    // низкая графика: огоньков пещеры нет, остаётся один общий источник — свет янтаря
    if (this.quality.mode === 'low') {
      const P = U.uGlowP.value, C = U.uGlowC.value;
      if (on) { P[0].set(hx, hy, hz, L.r); C[0].setRGB(L.col[0] * L.k, L.col[1] * L.k, L.col[2] * L.k); for (let i = 1; i < GLOW_N; i++) { P[i].set(0, -1e4, 0, 1); C[i].setRGB(0, 0, 0); } U.uGlowB.value.set(hx, hy, hz, L.r); this._lowLit = true; }
      else if (this._lowLit) { for (let i = 0; i < GLOW_N; i++) { P[i].set(0, -1e4, 0, 1); C[i].setRGB(0, 0, 0); } U.uGlowB.value.set(0, -1e4, 0, 0); this._lowLit = false; }
    }
  }
  // подпись над слотом: заряды мела и света
  heldName() {
    const id = this.inv.held && this.inv.held.id, el = document.getElementById('held');
    if (!el) return;
    let t = '';
    if (id === 'miners_chalk') t = `Шахтёрский мел · стрелок: ${this.S.chalk} из ${TUNE.chalkCharges}`;
    else if (id === 'firefly_amber') t = this.S.amber > 0 ? `Светлячок в янтаре · свет ${Math.ceil(this.S.amber)} с` : 'Светлячок в янтаре · не заряжен';
    else if (id === 'grip_resin' && (this.resin.t > 0 || this.resin.pending)) t = this.resin.t > 0 ? `Липкая смола · действует ${Math.ceil(this.resin.t)} с` : 'Липкая смола · начнёт действовать при хвате';
    if (t && el.textContent !== t) el.textContent = t;
  }

  // временная отладочная выдача (только из консоли: __game.starter.give())
  give(n = 2) { for (const id of STARTER_IDS) this.inv.add(id, n); }
}
