import * as THREE from '../vendor/three.min.js';
import * as B from './build/engine.js';
import { part, merge, propMaterial } from './flora.js';
import { addBox, addMeshTop, removeSolid, blockedByStone, clearWay } from './solids.js';
import { heightAt } from './terrain.js';
import { UW, uwGround, uwCanBuild } from './underworld.js';
import { iconHtml, withIcons, ITEMS } from './inventory.js';
import { sfx } from './sound.js';
import { SWING } from './player.js';

// Стройка как в Rust: молоток в руке → внизу полоса деталей, по центру прицел, перед тобой «призрак» детали
// (зелёный — можно, красный — нельзя, причина подписана). Всё ставится сразу из досок, потом молотком
// улучшается до камня. Сердце лагеря — центр базы: в круге 25 м строят только записанные в него.
// Правила — в build/engine.js (их же потом возьмёт сервер), решает мир (world.js), тут — картинка, касания, опора.

// ---------- где строить нельзя ----------
// Передаём слой каждой детали отдельно. Старые дома на поверхности
// остаются на своём месте, их можно открыть или разобрать.
function buildGround(x,z,y) {
  return y < -300 ? uwGround(x,z) ?? y-.45 : heightAt(x,z);
}
export function residence(x,z,y) {
  if (y > -350 || !UW.ready) return 'Дома строят на полянах Долины луча';
  if (Math.hypot(x-UW.CX-100,z-UW.CZ)<6) return 'Место прибытия. Отойди на 8 м к лучу';
  return uwCanBuild(x,y,z) ? '' : 'Выбери поляну в 80–145 м от луча, в стороне от дорог';
}

// ---------- как выглядят детали ----------
const WOOD = [0x9b6b3f, 0x8c5e36, 0xa77748, 0x93633a, 0x87592f];
const STONE = [0xa29e95, 0x8f8b84, 0xaeaaa1, 0x98948c, 0x8a867e];
const MORTAR = 0x5d5a54, WOOD_D = 0x5b3b20, IRON = 0x3b3b40, BODY = [0x8a6a44, 0x6e4a2c, 0x7f7b74];
const hash = (s, i) => { let h = 2166136261; for (let k = 0; k < s.length; k++) h = Math.imul(h ^ s.charCodeAt(k), 16777619); h = Math.imul(h ^ i, 2654435761); return ((h >>> 0) % 1000) / 1000; };
const pick = (arr, s, i) => arr[Math.floor(hash(s, i) * arr.length)];
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _one = new THREE.Vector3(1, 1, 1);
const boxG = new THREE.BoxGeometry(1, 1, 1), cylG = new THREE.CylinderGeometry(0.5, 0.5, 1, 8), octG = new THREE.OctahedronGeometry(0.5);
// Обшивка — только лицевые грани коробки: боков у доски или камня нет, шов между ними показывает тёмную серединку.
// С боками свет падал в шов сбоку, и на тёмной стене горели яркие полоски
const facesOf = (from) => { const g = boxG.toNonIndexed(), o = new THREE.BufferGeometry(); for (const k of ['position', 'normal', 'uv']) { const a = g.attributes[k]; o.setAttribute(k, new THREE.BufferAttribute(a.array.slice(from * a.itemSize, (from + 12) * a.itemSize), a.itemSize)); } return o; };
const lidG = facesOf(12), faceG = facesOf(24);   // верх и низ; перед и зад

// Сборщик деталей в собственных координатах детали: x — вдоль, y — вверх, z — поперёк
class Kit {
  constructor(P) { this.P = P; this.out = []; this.seed = String(P.id || 'g'); this.n = 0; }
  // коробка w×h×d с серединой в (x, y, z); rx — наклон вокруг x
  box(w, h, d, color, x, y, z, o = {}) {
    _e.set(o.rx || 0, o.ry || 0, 0); _q.setFromEuler(_e);
    const L = new THREE.Matrix4().compose(_v.set(x, y, z), _q, new THREE.Vector3(w, h, d));
    if (o.pre) L.premultiply(o.pre);
    this.out.push(part(o.geo || boxG, color, { m: this.P.clone().multiply(L), stone: o.stone || 0, glow: o.glow || 0 }));
  }
  c(arr) { return pick(arr, this.seed, this.n++); }
}
const pieceM = (p) => new THREE.Matrix4().compose(_v.set(p.x, p.y, p.z), _q.setFromEuler(_e.set(0, p.r, 0)), _one);

// заполнить прямоугольник стены (x0..x1, y0..y1) кладкой уровня g; толщина th, середина толщины z = 0
// Грани разных деталей не должны лежать в одной плоскости: телефон не знает, какую рисовать, и доски мигают
// (tests/flicker.test.mjs). Поэтому серединка стены ниже пола над ней, а у стен поперёк (odd) доски чуть ниже.
function fillRect(k, g, x0, x1, y0, y1, th, odd = 0) {
  const w = x1 - x0, h = y1 - y0;
  if (w <= 0.02 || h <= 0.02) return;
  // серединка чуть тоньше обшивки и ниже пола, который ляжет на стену
  k.box(w, h - 0.03 - odd * 0.01, th - 0.024, g === 1 ? WOOD_D : MORTAR, (x0 + x1) / 2, (y0 + y1) / 2 - 0.015 - odd * 0.005, 0, { stone: g === 2 ? 1 : 0 });
  if (g === 1) {
    for (let y = y0; y < y1 - 0.02; y += 0.3) { const hh = Math.min(0.3, y1 - y); k.box(w, hh - 0.025, th, k.c(WOOD), (x0 + x1) / 2, y + hh / 2, 0, { geo: faceG }); }
  } else if (g === 2) {
    let r = 0;
    for (let y = y0; y < y1 - 0.02; y += 0.5, r++) {
      const hh = Math.min(0.5, y1 - y), off = (r % 2) * 0.375;
      for (let bx = x0 - off; bx < x1; bx += 0.75) {
        const a = Math.max(bx, x0), b = Math.min(bx + 0.75, x1);
        if (b - a < 0.08) continue;
        k.box(b - a - 0.045, hh - 0.045, th + 0.01 * hash(k.seed, k.n), k.c(STONE), (a + b) / 2, y + hh / 2, 0, { stone: 1, geo: faceG });
      }
    }
  }
}
// прямоугольники стены: сплошная, с проёмом, с окном
export function wallRects(t) {
  const s = B.S / 2, dw = B.DOOR_W / 2, ww = B.WIN_W / 2;
  if (t === 'doorway') return [[-s, -dw, 0, B.H], [dw, s, 0, B.H], [-dw, dw, B.DOOR_H, B.H]];
  if (t === 'window') return [[-s, -ww, 0, B.H], [ww, s, 0, B.H], [-ww, ww, 0, B.WIN_Y0], [-ww, ww, B.WIN_Y1, B.H]];
  return [[-s, s, 0, B.H]];
}
// верх клетки (фундамент, пол): доски или плиты; y — верх
function deck(k, g, th) {
  const s = B.S;
  k.box(s, th - 0.024, s, g === 1 ? WOOD_D : MORTAR, 0, -th / 2, 0, { stone: g === 2 ? 1 : 0 });
  if (g === 1) for (let i = 0; i < 10; i++) k.box(0.28, th, s, k.c(WOOD), -s / 2 + 0.15 + i * 0.3, -th / 2, 0, { geo: lidG });
  else if (g === 2) for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) k.box(0.71, th, 0.71, k.c(STONE), -1.125 + i * 0.75, -th / 2, -1.125 + j * 0.75, { stone: 1, geo: lidG });
}

// Все части одной детали (уже в мире)
export function pieceParts(p, ground) {
  const k = new Kit(pieceM(p)), g = p.g, s = B.S;
  if (p.t === 'fnd') {
    const depth = p.y - (ground ? B.groundRange(p, ground).min : p.y - 2) + 0.4;
    k.box(s - 0.06, depth, s - 0.06, BODY[g], 0, -depth / 2 - 0.05, 0, { stone: g === 2 ? 1 : 0 });
    if (g === 1) for (const [x, z] of [[-1.42, -1.42], [1.42, -1.42], [-1.42, 1.42], [1.42, 1.42]]) k.box(0.24, depth, 0.24, WOOD_D, x, -depth / 2 - 0.03, z);
    deck(k, g, 0.12);
  } else if (p.t === 'floor') {
    deck(k, g, B.FL);
  } else if (B.isWall(p.t)) {
    const odd = Math.abs(Math.round(p.r / (Math.PI / 2))) % 2;
    for (const [x0, x1, y0, y1] of wallRects(p.t)) fillRect(k, g, x0, x1, y0, y1, B.WT, odd);
    if (p.t === 'doorway') { // наличник
      for (const x of [-B.DOOR_W / 2 - 0.05, B.DOOR_W / 2 + 0.05]) k.box(0.13, B.DOOR_H, B.WT + 0.06, g === 1 ? WOOD_D : MORTAR, x, B.DOOR_H / 2, 0);
      k.box(B.DOOR_W + 0.2, 0.12, B.WT + 0.06, g === 1 ? WOOD_D : MORTAR, 0, B.DOOR_H + 0.04, 0);
    }
    if (p.door) doorParts(k, p);
    const body = B.cracks(p, 'body');
    if (body) for (const [x0, x1, y0, y1] of wallRects(p.t)) if (y1 - y0 > 1.5) crackParts(k, body, x1 - x0, y0, y1 - y0, B.WT + 0.03, (x0 + x1) / 2);
    if (p.door && !p.door.open && B.cracks(p, 'door')) crackParts(k, B.cracks(p, 'door'), B.DOOR_W, 0, B.DOOR_H, 0.13);
    if (p.bars) for (let i = 0; i < 5; i++) k.box(0.06, B.WIN_Y1 - B.WIN_Y0, 0.06, WOOD_D, -0.4 + i * 0.2, (B.WIN_Y0 + B.WIN_Y1) / 2, 0);
    if (p.bars) k.box(B.WIN_W, 0.06, 0.06, WOOD_D, 0, (B.WIN_Y0 + B.WIN_Y1) / 2, 0);
  } else if (p.t === 'stairs') {
    for (let i = 0; i < 10; i++) {
      const h = (i + 1) * 0.3, z = -s / 2 + 0.15 + i * 0.3;
      k.box(1.4, h - 0.01, 0.3, g === 1 ? k.c(WOOD) : k.c(STONE), 0, h / 2 + 0.005, z, { stone: g === 2 ? 1 : 0 });
    }
  } else if (p.t === 'roof') {
    // Доски внахлёст снизу вверх, как черепица: каждая чуть приподнята нижним краем. Раньше они лежали друг на друге
    // в одной плоскости и мигали; ширина — ровно клетка, чтобы не наползать на соседний скат
    const L = Math.hypot(s, B.RH), a = Math.atan2(B.RH, s), n = 6, col = () => g === 1 ? k.c(WOOD) : k.c(STONE), stone = g === 2 ? 1 : 0;
    const on = (f, up) => [B.RH / 2 + f * B.RH + up * Math.cos(a), f * s - up * Math.sin(a)];   // точка на скате: доля длины и высота над ним
    k.box(s - 0.04, 0.06, L, g === 1 ? WOOD_D : MORTAR, 0, ...on(0, 0.03), { rx: -a, stone });
    for (let i = 0; i < n; i++) k.box(s, 0.05, L / n + 0.05, col(), 0, ...on((i + 0.5) / n - 0.5, 0.085), { rx: -a + 0.07, stone });
    // фронтон — треугольник по бокам (с обеих сторон), чтобы под скатом дом не светился насквозь
    for (const x of [-s / 2 + 0.02, s / 2 - 0.02]) for (const v of [[0, 0, -s / 2, 0, 0, s / 2, 0, B.RH, s / 2], [0, 0, -s / 2, 0, B.RH, s / 2, 0, 0, s / 2]]) {
      const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
      k.out.push(part(tri, g === 1 ? WOOD[0] : STONE[1], { m: k.P.clone().multiply(new THREE.Matrix4().makeTranslation(x, 0, 0)), stone: g === 2 ? 1 : 0 }));
    }
  } else if (p.t === 'heart') {
    k.box(0.9, 0.25, 0.9, STONE[1], 0, 0.125, 0, { stone: 1 });
    k.box(0.6, 0.7, 0.6, STONE[0], 0, 0.6, 0, { stone: 1, geo: cylG });
    k.box(0.8, 0.12, 0.8, STONE[3], 0, 0.98, 0, { stone: 1, geo: cylG });
    k.box(0.42, 0.7, 0.42, 0xff7a5a, 0, 1.45, 0, { geo: octG, glow: 1 });
    for (let i = 0; i < 3; i++) { const a = i * 2.094; k.box(0.14, 0.32, 0.14, 0xff9a70, Math.cos(a) * 0.3, 1.18, Math.sin(a) * 0.3, { geo: octG, glow: 0.8 }); }
  }
  return k.out;
}
function doorParts(k, p) {
  const d = p.door, w = B.DOOR_W - 0.04, h = B.DOOR_H - 0.03;
  // открытая дверь повёрнута на петле у левого края проёма
  const hinge = new THREE.Matrix4().compose(_v.set(-B.DOOR_W / 2, 0, 0), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, d.open ? -Math.PI / 2 : 0, 0)), _one);
  const add = (bw, bh, bd, col, x, y, z) => { const L = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion(), new THREE.Vector3(bw, bh, bd)); k.out.push(part(boxG, col, { m: k.P.clone().multiply(hinge).multiply(L) })); };
  for (let i = 0; i < 4; i++) add(w / 4 - 0.02, h, 0.07, k.c(WOOD), w / 8 + i * w / 4 + 0.02, h / 2, 0);
  for (const y of [0.4, h - 0.4]) add(w - 0.06, 0.14, 0.1, WOOD_D, w / 2 + 0.02, y, 0);
  add(0.06, 0.06, 0.16, IRON, w - 0.12, 1.05, 0);
  if (d.lock) { add(0.13, 0.18, 0.16, IRON, w - 0.12, 1.25, 0); add(0.05, 0.05, 0.18, 0xd9b44a, w - 0.12, 1.25, 0); }
}

// ---------- опора для героя ----------
export function pieceSolids(p, ground) {
  const out = [], s = B.S;
  const box = (lx, lz, hx, hz, top, bottom, r = p.r) => { const [dx, dz] = B.rot(lx, lz, p.r); out.push(addBox(p.x + dx, p.z + dz, hx, hz, r, top, bottom)); };
  if (p.t === 'fnd') box(0, 0, s / 2, s / 2, p.y, B.groundRange(p, ground).min - 2);
  else if (p.t === 'floor') box(0, 0, s / 2, s / 2, p.y, p.y - B.FL);
  else if (B.isWall(p.t)) {
    for (const [x0, x1, y0, y1] of wallRects(p.t)) box((x0 + x1) / 2, 0, (x1 - x0) / 2, B.WT / 2, p.y + y1, p.y + y0);
    if (p.door && !p.door.open) box(0, 0, B.DOOR_W / 2, 0.06, p.y + B.DOOR_H, p.y);
    if (p.bars) box(0, 0, B.WIN_W / 2, 0.05, p.y + B.WIN_Y1, p.y + B.WIN_Y0);
  } else if (p.t === 'stairs') {
    for (let i = 0; i < 10; i++) box(0, -s / 2 + 0.15 + i * 0.3, 0.7, 0.16, p.y + (i + 1) * 0.3, p.y - 0.3);
  } else if (p.t === 'roof') {
    const c = [[-s / 2, 0.1, -s / 2], [s / 2, 0.1, -s / 2], [s / 2, B.RH + 0.1, s / 2], [-s / 2, B.RH + 0.1, s / 2]].map(([x, y, z]) => { const [dx, dz] = B.rot(x, z, p.r); return [p.x + dx, p.y + y, p.z + dz]; });
    out.push(addMeshTop([...c[0], ...c[1], ...c[2], ...c[0], ...c[2], ...c[3]], 0.25, { under: p.y - 0.02 }));
  } else if (p.t === 'heart') box(0, 0, 0.4, 0.4, p.y + 1.1, p.y);
  // снаружи на дом можно залезть: по фундаменту, стенам, закрытой двери, перекрытию и крыше (не по лестнице и решётке)
  const climb = p.t !== 'stairs' && p.t !== 'heart';
  for (const solid of out) { solid.surface = p.g === 2 ? 'stone' : 'wood'; solid.climb = climb && !(p.bars && solid === out[out.length - 1]); }
  return out;
}

// ---------- значки для полосы деталей ----------
const svg = (body) => `<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round">${body}</svg>`;
const ICON = {
  fnd: svg('<path d="M4 13l12-6 12 6-12 6z"/><path d="M4 13v6l12 6 12-6v-6M16 19v6"/>'),
  wall: svg('<rect x="6" y="5" width="20" height="22"/><path d="M6 12h20M6 19h20M13 5v7M19 12v7M13 19v8"/>'),
  doorway: svg('<path d="M5 27V5h22v22"/><path d="M12 27V12h8v15"/>'),
  window: svg('<rect x="5" y="5" width="22" height="22"/><rect x="11" y="11" width="10" height="8"/>'),
  floor: svg('<path d="M3 17l13-7 13 7-13 7z"/><path d="M9.5 13.5l13 7M16 10l13 7" opacity=".5"/>'),
  stairs: svg('<path d="M4 27h6v-6h6v-6h6V9h6"/><path d="M4 27h24V9"/>'),
  roof: svg('<path d="M3 17L16 6l13 11"/><path d="M7 14v12h18V14"/>'),
  door: svg('<rect x="9" y="4" width="14" height="24" rx="1"/><circle cx="19" cy="16" r="1.4" fill="currentColor"/>'),
  bars: svg('<rect x="6" y="6" width="20" height="20"/><path d="M11 6v20M16 6v20M21 6v20M6 16h20"/>'),
  lock: svg('<rect x="8" y="14" width="16" height="13" rx="2"/><path d="M11 14v-4a5 5 0 0110 0v4"/><circle cx="16" cy="20" r="1.5" fill="currentColor"/>'),
  heart: svg('<path d="M16 4l6 9-6 15-6-15z" fill="#ff8a66" stroke="#ffd2c2"/><path d="M8 28h16"/>'),
};
const SLOTS = [
  { id: 'hammer', name: 'Улучшить' },
  { id: 'fnd' }, { id: 'wall' }, { id: 'doorway', name: 'Проём' }, { id: 'window' }, { id: 'floor' }, { id: 'stairs' }, { id: 'roof' },
  { id: 'door', addon: true }, { id: 'bars', addon: true }, { id: 'lock', addon: true }, { id: 'heart', name: 'Сердце' },
];
const costHtml = (c) => Object.keys(c).map((id) => `${withIcons(ITEMS[id].icon)} ${c[id]}`).join(' ');
const costText = (c) => Object.keys(c).map((id) => `${ITEMS[id].icon} ${c[id]}`).join(' ');
const CSS = `
#bUi { display: none; } #bUi.on { display: block; }
#bCross { position: absolute; left: 50%; top: 50%; width: 22px; height: 22px; margin: -11px 0 0 -11px; pointer-events: none; }
#bCross::before, #bCross::after { content: ''; position: absolute; background: rgba(255,255,255,.9); box-shadow: 0 0 3px rgba(0,0,0,.6); }
#bCross::before { left: 10px; top: 0; width: 2px; height: 22px; } #bCross::after { top: 10px; left: 0; height: 2px; width: 22px; }
#bInfo { position: absolute; left: 50%; top: max(12px, env(safe-area-inset-top)); transform: translateX(-50%); padding: 6px 14px; border-radius: 12px; font-size: 14px; text-align: center; max-width: 70vw; pointer-events: none; }
#bInfo b { color: var(--accent); } #bInfo .bad { color: #ff8f8f; } #bInfo .ok { color: #9be59b; }
#bUi.one { display: block; } #bUi.one #bBar, #bUi.one #bRot { display: none; }
#bBar { position: absolute; left: 50%; transform: translateX(-50%); bottom: max(96px, calc(env(safe-area-inset-bottom) + 90px)); display: flex; gap: 4px; padding: 5px; border-radius: 14px; max-width: calc(100vw - 430px); overflow-x: auto; scrollbar-width: none; touch-action: pan-x; }
#bBar::-webkit-scrollbar { display: none; }
#bBar button { flex: 0 0 auto; width: 58px; height: 64px; border-radius: 10px; background: rgba(255,255,255,.07); border: 2px solid transparent; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 1px; font-size: 10px; line-height: 1.1; padding: 2px; color: #fff; }
#bBar button.on { border-color: var(--accent); background: rgba(255,194,71,.18); }
#bBar button svg, #bBar button img { width: 26px; height: 26px; } #bBar .c { opacity: .85; white-space: nowrap; } #bBar .c img.mi { width: 12px; height: 12px; vertical-align: -2px; }
#bRot { position: absolute; right: max(122px, calc(env(safe-area-inset-right) + 100px)); bottom: max(184px, calc(env(safe-area-inset-bottom) + 170px)); width: 54px; height: 54px; border-radius: 50%; display: none; place-items: center; font-size: 26px; color: #fff; }
#bRot.show { display: grid; }
#bMenu { position: absolute; left: max(78px, calc(env(safe-area-inset-left) + 70px)); top: max(84px, calc(env(safe-area-inset-top) + 70px)); display: none; flex-direction: column; gap: 7px; padding: 10px; border-radius: 14px; width: 230px; }
#bMenu.show { display: flex; } #bMenu .t { font-size: 13px; opacity: .9; text-align: center; }
#bMenu button { padding: 9px 12px; line-height: 1.25; border-radius: 22px; font-size: 15px; font-weight: 700; background: rgba(255,255,255,.12); color: #fff; }
#bMenu button.up { background: rgba(60,130,70,.85); } #bMenu button.del { background: rgba(140,60,50,.8); }
#bMenu button:disabled { opacity: .45; } #bMenu img.mi { width: 16px; height: 16px; vertical-align: -3px; }
#chop.bad { filter: grayscale(1) brightness(.75); }
`;

// Трещины на стене и двери: ломаные тёмные полосы с обеих сторон, чем слабее деталь, тем их больше
const CRACK = [[[-0.5, 0.95], [-0.15, 0.7], [-0.3, 0.5], [0.1, 0.3]], [[0.6, 0.85], [0.3, 0.6], [0.55, 0.4], [0.3, 0.1]], [[-0.8, 0.45], [-0.45, 0.35], [-0.6, 0.15], [-0.2, 0.02]]];
function crackParts(k, n, w, y0, h, th, x = 0) {
  for (let c = 0; c < n; c++) for (let i = 1; i < CRACK[c].length; i++) {
    const [ax, ay] = CRACK[c][i - 1], [bx, by] = CRACK[c][i], dx = (bx - ax) * w / 2, dy = (by - ay) * h;
    const L = new THREE.Matrix4().compose(new THREE.Vector3(x + (ax + bx) * w / 4, y0 + (ay + by) * h / 2, 0),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, Math.atan2(dy, dx))), new THREE.Vector3(Math.hypot(dx, dy) + 0.04, 0.035 + 0.015 * n, th));
    k.out.push(part(boxG, 0x1d1513, { m: k.P.clone().multiply(L) }));
  }
}

const HIT_AT = SWING * 0.42; // удар приходится на середину взмаха
export class Base {
  constructor({ scene, world, player, inv, toast, store, hud }) {
    this.scene = scene; this.world = world; this.player = player; this.inv = inv; this.toast = toast; this.store = store;
    this.pieces = new Map(); this.solids = new Map(); this.geo = new Map();
    this.dirty = true; this.dirtyOf = new Set(); this.stOld = true;
    this.zone = residence;
    this.loadedValley = UW.ready;
    this.env = { ground: buildGround, zone: this.zone, blocked: (p) => this.blocked(p) };
    world.auth.buildEnv = this.env; // пока мир решает в телефоне, он берёт землю и запреты отсюда
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), propMaterial());
    this.mesh.frustumCulled = false; this.mesh.visible = false;
    scene.add(this.mesh);
    this.meshes = new Map([['', this.mesh]]);
    this.ghostMat = { ok: ghostMat(0x5dff7a), bad: ghostMat(0xff4a4a), sel: ghostMat(0xffd060, 0.3) };
    this.ghost = new THREE.Mesh(new THREE.BufferGeometry(), this.ghostMat.ok);
    this.ghost.visible = false; this.ghost.frustumCulled = false; this.ghost.renderOrder = 5;
    scene.add(this.ghost);
    this.slot = Math.max(0, Math.min(SLOTS.length - 1, +store.get('bezdna.bslot', 1) || 0));
    this.rotK = 0; this.cand = null; this.why = ''; this.target = null; this.act = ''; this.on = false;
    this.raid = null; this.blow = null; this.cd = 0; this.more = false; this.alarmAt = -1e9;
    for (const p of world.snapshot().base || []) this.pieces.set(p.id, p);
    for (const p of this.pieces.values()) if (p.y > -300 || UW.ready) this.addSolids(p);
    world.on((ev) => this.onEvent(ev));
    this.ui(hud);
  }

  // ---------- мир → картинка ----------
  onEvent(ev) {
    const mine = ev.by === this.world.me;
    if (ev.type === 'bDenied') { if (mine) this.toast('⛔ ' + ev.why); return; }
    if (ev.type === 'bHurt') {
      const p = this.pieces.get(ev.id);
      if (!p) return;
      const was = B.cracks(p, ev.part);
      p.hp = { ...p.hp, [ev.part]: ev.hp }; p.hitAt = ev.hitAt;
      if (B.cracks(p, ev.part) !== was) this.dirtyOf.add(this.owner(p)); // сетку дома пересобираем, только когда трещин прибавилось
      if (this.close(p)) sfx('chop', mine ? 1 : 0.6);
      this.alarm(p, mine);
      return;
    }
    if (ev.type === 'bPlaced' || ev.type === 'bChanged') {
      const old = this.pieces.get(ev.piece.id);
      if (old) this.dropSolids(old.id);
      this.pieces.set(ev.piece.id, ev.piece);
      this.addSolids(ev.piece);
      this.dirtyOf.add(this.owner(ev.piece));
      if (ev.broke) {
        if (this.close(ev.piece)) sfx('barrelBreak');
        if (mine) this.toast(ev.broke === 'door' ? '💥 Дверь сломана' : '💥 Решётка сломана');
        this.alarm(ev.piece, mine);
      }
      if (mine && ev.repaired) { sfx('build', 0.8); this.toast('🔨 Починено'); }
      if (mine && ev.cost) for (const id in ev.cost) this.inv.remove(id, ev.cost[id]);
      if (mine && ev.type === 'bPlaced') { sfx('build', 0.8); this.toast(`${B.PIECES[ev.piece.t].name} ✓`); }
      if (mine && ev.type === 'bChanged' && ev.cost && old && ev.piece.g > old.g) { sfx(ev.piece.g === 2 ? 'mine' : 'chop'); this.toast(`⬆ ${B.TIERS[ev.piece.g].name}: ${B.PIECES[ev.piece.t].name.toLowerCase()}`); }
      if (mine && ev.type === 'bChanged' && old && old.door && ev.piece.door && old.door.open !== ev.piece.door.open) sfx(ev.piece.door.open ? 'doorOpen' : 'doorClose', .76);
    }
    if (ev.type === 'bRemoved') {
      let heard = mine;
      for (const id of ev.ids) {
        const p = this.pieces.get(id);
        if (p) { this.dirtyOf.add(this.owner(p)); heard ||= this.close(p); if (ev.broke) this.alarm(p, mine); }
        this.dropSolids(id); this.pieces.delete(id); this.geo.delete(id);
      }
      if (heard) sfx('land', 1);
      if (mine) {
        for (const id in ev.refund || {}) this.inv.add(id, ev.refund[id]);
        const r = costText(ev.refund || {});
        if (ev.broke) this.toast(`💥 Сломано${ev.fell ? ` · обрушилось ещё ${ev.fell}` : ''}`);
        else this.toast(`🔨 Снесено${r ? ' · +' + r : ''}${ev.fell ? ` · обрушилось ещё ${ev.fell}` : ''}`);
      }
    }
  }
  close(p) { const me = this.player.pos; return Math.hypot(p.x - me.x, p.y - me.y, p.z - me.z) < 40; }
  // кто-то ломает мой дом: предупреждаем, но не чаще раза в 20 секунд
  alarm(p, mine) {
    if (mine || !B.isOwn(this.world.me, p, [...this.pieces.values()]) || performance.now() - this.alarmAt < 20000) return;
    this.alarmAt = performance.now();
    this.toast('⚠️ Твой дом ломают!');
  }
  // Чужая деталь, до которой достаёт инструмент: под прицелом или прямо перед героем
  findRaid(hit) {
    const pl = this.player, tool = this.inv.held?.id, x = pl.pos.x, y = pl.pos.y + 1, z = pl.pos.z;
    if (!['axe', 'pickaxe', 'spear'].includes(tool) || !pl.grounded || pl.climbing || pl.swimming) return null;
    let best = hit && B.distTo(hit, x, y, z) < 2.8 ? hit : null;
    if (!best) {
      const fx = x + Math.sin(pl.facing) * 1.2, fz = z + Math.cos(pl.facing) * 1.2;
      let bd = 0.9;
      for (const p of this.pieces.values()) {
        if (Math.abs(p.x - x) > 4 || Math.abs(p.z - z) > 4 || Math.abs(p.y - y) > 5 || p.t === 'fnd') continue;
        const d = B.distTo(p, fx, y, fz);
        if (d < bd) { bd = d; best = p; }
      }
    }
    if (!best || B.isOwn(this.world.me, best, [...this.pieces.values()])) return null;
    const part = B.weakPart(best);
    return { p: best, part, tool, dmg: B.hitDamage(best, part, tool) };
  }
  get raidHint() {
    const { p, part, dmg } = this.raid, name = part === 'body' ? B.PIECES[p.t].name : B.ADDONS[part].name;
    if (!dmg) return `${name} · ${p.g === 2 && part === 'body' ? 'камень рукой не сломать' : 'нужен топор'}`;
    return `Чужое: ${name.toLowerCase()} · ${Math.ceil(B.partHp(p, part))}/${B.partMax(p, part)}`;
  }
  // Удары по чужому дому: кнопку держат или нажимают. Удар засчитывается на середине взмаха
  strike(dt, want, tap) {
    this.cd -= dt;
    if (this.blow && (this.blow.t -= dt) <= 0) {
      const { id, tool } = this.blow;
      this.blow = null;
      if (this.pieces.has(id) && this.inv.held?.id === tool) this.world.send({ type: 'bHit', id, tool });
    }
    // нажали ещё раз, пока идёт взмах, — следующий удар будет сразу за ним
    if (!this.raid) this.more = false; else if (tap && want && this.cd > 0) this.more = true;
    if (!(want || this.more) || !this.raid || this.cd > 0) return;
    this.more = false;
    if (!this.raid.dmg) { if (tap) this.toast('⛔ ' + this.raidHint); return; }
    const pl = this.player, { p, tool } = this.raid;
    pl.facing = Math.atan2(p.x - pl.pos.x, p.z - pl.pos.z);
    pl.swingT = this.cd = SWING;
    this.blow = { id: p.id, tool, t: HIT_AT };
  }
  addSolids(p) { const l = pieceSolids(p, this.env.ground); for (const s of l) s.base = true; this.solids.set(p.id, l); }
  dropSolids(id) { for (const s of this.solids.get(id) || []) removeSolid(s); this.solids.delete(id); }

  // У каждого хозяина своя сетка: сосед ставит стену — пересобирается только его дом
  rebuild() {
    const owners = this.dirty ? null : this.dirtyOf;
    this.dirty = false; this.dirtyOf = new Set(); this.stOld = true;
    const groups = new Map(owners ? [...owners].map((by) => [by, []]) : [...this.meshes.keys()].map((by) => [by, []]));
    for (const p of this.pieces.values()) {
      const by = this.owner(p);
      if (owners && !owners.has(by)) continue;
      // от удара к удару вид тот же: важны только трещины
      const key = JSON.stringify({ ...B.pack(p), hp: 0, hitAt: 0, cr: p.hp && Object.keys(p.hp).map((part) => part + B.cracks(p, part)) });
      let c = this.geo.get(p.id);
      if (!c || c.key !== key) { c = { key, parts: pieceParts(p, this.env.ground) }; this.geo.set(p.id, c); }
      (groups.get(by) || groups.set(by, []).get(by)).push(...c.parts);
    }
    for (const [by, parts] of groups) {
      let m = this.meshes.get(by);
      if (!m) {
        m = new THREE.Mesh(new THREE.BufferGeometry(), this.mesh.material);
        m.layers.mask = this.mesh.layers.mask;
        this.scene.add(m); this.meshes.set(by, m);
      }
      m.geometry.dispose();
      m.geometry = parts.length ? merge(parts) : new THREE.BufferGeometry();
      if (parts.length && m !== this.mesh) m.geometry.computeBoundingSphere();   // чужой дом за спиной не рисуем
      m.visible = parts.length > 0;
    }
  }
  owner(p) { return p.by === this.world.me || p.by === undefined ? '' : p.by; }
  // опора всех деталей нужна только с молотком в руке
  get st() { if (this.stOld) { this.stOld = false; this._st = B.stability([...this.pieces.values()]); } return this._st; }

  // ---------- что мешает поставить ----------
  blocked(p) {
    const b = B.bounds(p), pl = this.player.pos;
    if (this.campBlocked?.(b)) return 'Мешает вещь лагеря: спальник, сундук или печь';
    // герой внутри детали
    const [lx, lz] = B.rot(pl.x - b.x, pl.z - b.z, -b.r);
    if (Math.abs(lx) < b.hx + 0.25 && Math.abs(lz) < b.hz + 0.25 && pl.y + 1.7 > b.y - b.hy && pl.y < b.y + b.hy - 0.05) return 'Ты стоишь на этом месте';
    // деревья, валуны, палатка — круги из player.cells (то, обо что герой и сам ударяется)
    if (p.y > -300 && b.y - b.hy < heightAt(b.x, b.z) + 9) {
      const kx = (b.x / 8) | 0, kz = (b.z / 8) | 0;
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
        for (const c of this.player.cells.get((kx + i) + ',' + (kz + j)) || []) {
          if (c.off) continue;
          const [cx, cz] = B.rot(c.x - b.x, c.z - b.z, -b.r);
          const qx = Math.max(-b.hx, Math.min(b.hx, cx)), qz = Math.max(-b.hz, Math.min(b.hz, cz));
          if ((cx - qx) ** 2 + (cz - qz) ** 2 < (c.r * 0.8) ** 2) return 'Мешает дерево или камень';
        }
      }
      if (blockedByStone(b.x, b.z, Math.min(b.hx, b.hz))) return 'Мешают камни руин';
    }
    return '';
  }
  canPay(c) { for (const id in c) if (this.inv.count(id) < c[id]) return false; return true; }
  missing(c) { const m = {}; for (const id in c) { const n = c[id] - this.inv.count(id); if (n > 0) m[id] = n; } return m; }

  // ---------- каждый кадр ----------
  update(dt, camera, yaw) {
    if (!this.loadedValley && UW.ready) {
      this.loadedValley = true;
      for (const p of this.pieces.values()) if (p.y < -300) {
        this.addSolids(p); this.geo.delete(p.id); this.dirty = true;
      }
    }
    if (this.dirty || this.dirtyOf.size) this.rebuild();
    const held = this.inv.held && this.inv.held.id === 'hammer';
    if (held !== this.on) { this.on = held; this.el.classList.toggle('on', held); this.slotSig = ''; }
    this.act = ''; this.cand = null; this.target = null; this.raid = null;
    const o = camera.position, d = camera.getWorldDirection(new THREE.Vector3()), pl = this.player.pos;
    // что под прицелом (или прямо перед героем)
    const hit = this.rayPiece(o, d);
    // готовая дверь или решётка в руке ставится и без молотка
    const ready = !held && B.ADDONS[this.inv.held?.id] ? this.inv.held.id : '';
    const fits = ready && hit && this.addonFits(ready, hit);
    this.el.classList.toggle('one', !!ready);
    if (ready && !fits) this.info(`<b>${B.ADDONS[ready].name}</b><br>${this.addonHint(ready)}`);
    if (!held && !fits) {
      this.ghost.visible = false; this.showMenu(null);
      // дверь — открыть/закрыть, Сердце — поговорить
      // прицел может упираться в стену за Сердцем или дверью: тогда берём то, что рядом
      const aimed = hit && (hit.door || (hit.t === 'heart' && clearWay(pl, hit, 0.6))) && Math.hypot(hit.x - pl.x, hit.z - pl.z) < 3.2;
      const near = aimed ? hit : this.nearest(pl, 2.2);
      this.raid = this.findRaid(hit);
      // чужая запертая дверь: с топором в руке её ломают
      if (near && near.door && !(this.raid?.p === near && this.raid.dmg && !B.canOpen(this.world.me, near))) { this.act = 'door'; this.actPiece = near; }
      else if (near && near.t === 'heart' && !(this.raid?.p === near && !B.canJoinHeart(this.world.me, near))) { this.act = 'heart'; this.actPiece = near; }
      return;
    }
    const S = this.S = fits ? { id: ready, addon: true, item: true } : SLOTS[this.slot];
    this.rotEl.classList.toggle('show', S.id === 'stairs' || S.id === 'roof' || S.id === 'fnd' || S.id === 'heart');
    if (S.id === 'hammer') {
      this.target = hit;
      this.showGhost(hit, 'sel');
      this.showMenu(hit);
      this.info(hit ? `<b>${B.PIECES[hit.t].name}</b> · ${hit.t === 'heart' ? 'центр лагеря' : B.TIERS[hit.g].name} · прочность ${Math.ceil(B.partHp(hit, 'body'))}/${B.partMax(hit, 'body')}${hit.door ? ` · дверь ${Math.ceil(B.partHp(hit, 'door'))}/${B.partMax(hit, 'door')}` : ''} · опора ${Math.round((this.st.get(hit.id) || 0) * 100)}%` : 'Наведи прицел на деталь, чтобы улучшить или снести');
      if (hit && (hit.door || hit.t === 'heart')) { this.act = hit.door ? 'door' : 'heart'; this.actPiece = hit; }
      return;
    }
    this.showMenu(null);
    const all = [...this.pieces.values()];
    let cand = null, why = '', cost;
    if (pl.y > -350 || pl.y < UW.Y0-3) {
      why = 'Дома строят на полянах Долины луча';
      cost = S.addon ? B.ADDONS[S.id].cost : B.cost(S.id,0);
    } else if (S.addon) {
      const A = B.ADDONS[S.id];
      cost = S.item ? { [S.id]: 1 } : A.cost;
      if (hit && this.addonFits(S.id, hit)) {
        cand = { ...hit, [S.id === 'door' ? 'door' : S.id === 'bars' ? 'bars' : 'lock']: S.id === 'bars' ? 1 : { open: false } };
        if (S.id === 'lock') cand.door = { ...hit.door, open: false, lock: { auth: [] } };
        if (!B.privileged(this.world.me, hit.x, hit.z, all)) why = 'Это чужой лагерь';
      } else why = this.addonHint(S.id);
    } else {
      cost = B.cost(S.id);
      cand = this.pickSocket(S.id, all, o, d, yaw);
      if (!cand) why = S.id === 'fnd' ? 'Посмотри на землю перед собой' : S.id === 'heart' || S.id === 'stairs' ? 'Наведи на фундамент или пол' : S.id === 'floor' || S.id === 'roof' ? 'Наведи на верх стены' : 'Наведи на край фундамента или пола';
      else why = B.check(cand, all, this.st, { ...this.env, me: this.world.me });
    }
    if (cand && !why && !this.canPay(cost)) why = 'Не хватает: ' + costText(this.missing(cost));
    this.cand = cand; this.why = why; this.cost = cost;
    this.showGhost(cand, why ? 'bad' : 'ok');
    const name = S.addon ? B.ADDONS[S.id].name : B.PIECES[S.id].name;
    this.info(`<b>${name}</b> · ${withIcons(costText(cost))}${S.addon || S.id === 'heart' ? '' : ' · доски'}<br>${why ? `<span class="bad">${withIcons(why)}</span>` : '<span class="ok">Можно ставить — жми ✔</span>'}`);
    this.act = 'build';
  }
  addonFits(id, p) { return id === 'lock' ? !!p.door && !p.door.lock : p.t === B.ADDONS[id].on && !(id === 'door' ? p.door : p.bars); }
  addonHint(id) { return id === 'door' ? 'Наведи на пустой дверной проём' : id === 'bars' ? 'Наведи на окно без решётки' : 'Наведи на дверь без замка'; }
  info(html) { if (html !== this._info) { this._info = html; this.infoEl.innerHTML = html; } }

  // деталь под прицелом: ближайшая, в которую упирается луч, и не дальше REACH от героя
  rayPiece(o, d) {
    let best = null, bt = 1e9;
    const pl = this.player.pos;
    for (const p of this.pieces.values()) {
      const b = B.bounds(p);
      if (Math.hypot(b.x - pl.x, b.z - pl.z) > B.REACH + 2) continue;
      const t = B.rayBox(o, d, b);
      if (t >= 0 && t < bt) { bt = t; best = p; }
    }
    return best;
  }
  nearest(pl, r) {
    let best = null, bd = r;
    for (const p of this.pieces.values()) {
      if (!p.door && p.t !== 'heart') continue;
      const dd = Math.hypot(p.x - pl.x, p.z - pl.z);
      if (dd < bd && Math.abs(p.y - pl.y) < 2 && (p.t !== 'heart' || clearWay(pl, p, 0.6))) { bd = dd; best = p; }
    }
    return best;
  }
  // куда встанет деталь: гнездо ближе всего к лучу прицела; фундамент — ещё и просто на землю
  pickSocket(t, all, o, d, yaw) {
    const pl = this.player.pos, nearAll = all.filter((p) => Math.abs(p.y - pl.y)<B.REACH+6 && Math.hypot(p.x - pl.x, p.z - pl.z) < B.REACH + 6);
    let best = null, bs = 2.6;
    for (const s of B.sockets(t, nearAll, this.rotK)) {
      const b = B.bounds(s);
      if (Math.hypot(b.x - pl.x, b.z - pl.z) > B.REACH || B.occupied(s, nearAll)) continue;
      const vx = b.x - o.x, vy = b.y - o.y, vz = b.z - o.z, tt = vx * d.x + vy * d.y + vz * d.z;
      if (tt < 0) continue;
      const perp = Math.hypot(vx - d.x * tt, vy - d.y * tt, vz - d.z * tt);
      if (perp < bs) { bs = perp; best = s; }
    }
    if (best) { delete best.on; return best; }
    if (t !== 'fnd') return null;
    // свободный фундамент: где луч встретил землю (в пределах досягаемости), иначе — в 3.5 м перед героем
    let gx = pl.x - Math.sin(yaw) * 3.5, gz = pl.z - Math.cos(yaw) * 3.5;
    const ground = (x,z) => buildGround(x,z,pl.y);
    for (let tt = 0.5; tt < 30; tt += 0.25) {
      const x = o.x + d.x * tt, y = o.y + d.y * tt, z = o.z + d.z * tt;
      if (y <= ground(x, z)) { if (Math.hypot(x - pl.x, z - pl.z) < B.REACH) { gx = x; gz = z; } break; }
    }
    if (Math.hypot(gx - pl.x, gz - pl.z) < 2.4) { const a = Math.atan2(gx - pl.x, gz - pl.z); gx = pl.x + Math.sin(a) * 2.4; gz = pl.z + Math.cos(a) * 2.4; }
    return B.freeFoundation(gx, gz, yaw + this.rotK * Math.PI / 4, ground);
  }
  showGhost(p, kind) {
    if (!p) { this.ghost.visible = false; return; }
    const key = kind + JSON.stringify([p.t, p.g, p.x, p.y, p.z, p.r, !!p.door, !!(p.door && p.door.lock), !!p.bars]);
    if (key !== this.ghostKey) {
      this.ghostKey = key;
      this.ghost.geometry.dispose();
      const gp = kind === 'sel' ? pieceParts(p, this.env.ground) : pieceParts({ ...p, id: 'ghost', g: p.g || B.WOOD }, this.env.ground);
      this.ghost.geometry = merge(gp);
    }
    this.ghost.material = this.ghostMat[kind];
    this.ghost.visible = true;
  }

  // ---------- действия ----------
  place() {
    const S = this.S;
    if (!S || S.id === 'hammer') return;
    if (!this.cand || this.why) { this.toast('⛔ ' + (this.why || 'Некуда поставить')); return; }
    const c = this.cand;
    if (S.addon) this.world.send({ type: 'bAddon', id: c.id, what: S.id, item: S.item });
    else this.world.send({ type: 'bPlace', p: { t: c.t, x: c.x, y: c.y, z: c.z, r: c.r } });
  }
  toggleDoor() { if (this.actPiece) this.world.send({ type: 'bDoor', id: this.actPiece.id }); }
  // окно Сердца лагеря (в том же окне, что и разговор с жителями)
  heartDialog() {
    const h = this.actPiece, me = this.world.me;
    if (!h || !this.pieces.has(h.id)) return { name: 'Сердце лагеря', text: 'Его уже нет.', acts: [] };
    const auth = h.auth || [], inList = auth.includes(me);
    const n = [...this.pieces.values()].filter((p) => p.t !== 'heart' && Math.hypot(p.x - h.x, p.z - h.z) < B.HEART_R).length;
    return {
      name: '❤️ Сердце лагеря',
      text: `В круге ${B.HEART_R} м строят только записанные. Записаться может любой, кто дошёл до Сердца, поэтому ставь на дверь замок.\nЗаписано: ${auth.length ? (inList ? 'ты' + (auth.length > 1 ? ` и ещё ${auth.length - 1}` : '') : auth.length + ' чужих') : 'никого — строить может любой'}. Деталей рядом: ${n}.\nГотовую дверь или решётку возьми в руку и наведи на проём или окно.`,
      acts: [
        ...['door', 'bars'].map((id) => ({
          label: `${B.ADDONS[id].name} · ${costText(B.ADDONS[id].cost)}${this.inv.count(id) ? ` (есть ${this.inv.count(id)})` : ''}`,
          can: !!this.craft?.canMake(id), run: () => this.craft.make(id),
        })),
        { label: inList ? 'Ты записан ✓' : 'Записаться', can: !inList && B.canJoinHeart(me, h), run: () => this.world.send({ type: 'bAuth', id: h.id, op: 'add' }) },
        { label: 'Очистить список', can: inList, run: () => this.world.send({ type: 'bAuth', id: h.id, op: 'clear' }) },
      ],
    };
  }

  // ---------- интерфейс ----------
  ui(hud) {
    const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    const el = this.el = document.createElement('div'); el.id = 'bUi';
    el.innerHTML = '<div id="bCross"></div><div id="bInfo" class="glass"></div><div id="bMenu" class="glass"></div><div id="bBar" class="glass"></div><button id="bRot" class="glass" aria-label="Повернуть">↻</button>';
    hud.appendChild(el);
    this.infoEl = el.querySelector('#bInfo'); this.menuEl = el.querySelector('#bMenu'); this.barEl = el.querySelector('#bBar'); this.rotEl = el.querySelector('#bRot');
    const stop = (e) => e.stopPropagation();
    for (const x of [this.menuEl, this.barEl, this.rotEl]) { x.addEventListener('pointerdown', stop); x.addEventListener('touchstart', stop, { passive: true }); }
    this.rotEl.addEventListener('click', () => { this.rotK = (this.rotK + 1) % 8; });
    SLOTS.forEach((s, i) => {
      const b = document.createElement('button');
      const name = s.name || (s.addon ? B.ADDONS[s.id].name : B.PIECES[s.id].name);
      const c = s.id === 'hammer' ? '' : costHtml(s.addon ? B.ADDONS[s.id].cost : B.cost(s.id));
      b.innerHTML = `${s.id === 'hammer' ? iconHtml('hammer') : ICON[s.id]}<span>${name}</span><span class="c">${c}</span>`;
      b.addEventListener('click', () => { this.slot = i; this.store.set('bezdna.bslot', String(i)); this.rotK = 0; this.paintBar(); });
      this.barEl.appendChild(b);
    });
    this.paintBar();
  }
  paintBar() { [...this.barEl.children].forEach((b, i) => b.classList.toggle('on', i === this.slot)); }
  showMenu(p) {
    const me = this.world.me;
    if (!p) { if (this.menuSig !== '') { this.menuSig = ''; this.menuEl.classList.remove('show'); } return; }
    const priv = B.privileged(me, p.x, p.z, [...this.pieces.values()]);
    const rows = [];
    if (p.hp) {
      const c = B.repairCost(p), wait = Math.ceil(B.calmLeft(p, this.world.now()) / 1000);
      rows.push({ cls: 'up', html: wait ? `Починить через ${wait} с` : `Починить · ${costHtml(c)}`, can: priv && !wait && this.canPay(c), run: () => this.world.send({ type: 'bRepair', id: p.id }) });
    }
    if (!this.zone(p.x,p.z,p.y) && p.t !== 'heart' && p.g < B.STONE) { const c = B.cost(p.t, B.STONE); rows.push({ cls: 'up', html: `В камень · ${costHtml(c)}`, can: priv && this.canPay(c), run: () => this.world.send({ type: 'bUpgrade', id: p.id, g: B.STONE }) }); }
    const rf = B.refund(p), fall = B.collapseAfter([...this.pieces.values()], [p.id]).length;
    rows.push({ cls: 'del', html: `Снести${Object.keys(rf).length ? ' · вернётся ' + costHtml(rf) : ''}${fall ? ` · рухнет ещё ${fall}` : ''}`, can: priv, run: () => this.world.send({ type: 'bDemolish', id: p.id }) });
    const sig = p.id + JSON.stringify(B.pack(p)) + rows.map((r) => r.html + r.can).join('|');
    if (sig === this.menuSig) return;
    this.menuSig = sig;
    this.menuEl.innerHTML = `<div class="t">${priv ? '' : '🔒 Чужой лагерь: ты не записан в Сердце'}</div>`;
    for (const r of rows) {
      const b = document.createElement('button'); b.className = r.cls; b.innerHTML = r.html; b.disabled = !r.can;
      b.addEventListener('click', () => { r.run(); this.menuSig = 'x'; });
      this.menuEl.appendChild(b);
    }
    this.menuEl.classList.add('show');
  }
}
function ghostMat(color, op = 0.42) {
  return new THREE.MeshBasicMaterial({ color, transparent: true, opacity: op, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
}
