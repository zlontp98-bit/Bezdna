// Руки и вещи со стороны: у своего героя, у других игроков и у ботов — одно и то же.
// Обычная поза (шаг, бег, плавание…) приходит готовой, а здесь поверх неё ложатся удар, перезарядка,
// стойка в драке, «сорвал», «съел» и вздрагивание от раны. Что происходит, описывает состояние S (см. Acts),
// по сети идёт не сама поза, а «начал колоть полсекунды назад»: движение у каждого играет целиком и гладко.
//
// Герой смотрит в +z, поэтому его ПРАВАЯ рука — на −x (m.main), левая — на +x (m.off).
// Точки поз — в метрах от ступней героя: x вправо от зрителя сзади — минус, y вверх, z вперёд.
import * as THREE from '../vendor/three.min.js';
import { SWING, PLUCK, PLUCK_AT, SHOVE_T } from './swing.js';

const V3 = THREE.Vector3, Q4 = THREE.Quaternion;
export const ARM_LEN = 0.41;
const SHOULDER = 0.29, SHOULDER_Y = 0.82, STRETCH = 1.5;   // руки-макаронины: чуть тянутся
// что держат двумя руками перед собой, как ружьё
export const LONG = new Set(['crossbow', 'flamer', 'zapper']);
export const KINDS = ['strike', 'shove', 'pluck', 'grab', 'use', 'eat', 'drink', 'place', 'shot'];
const LASTS = { shove: SHOVE_T, pluck: PLUCK, grab: 0.55, use: 0.55, eat: 0.95, drink: 1.05, place: 0.6, shot: 0.28 };
export const strikeLasts = (tool) => ({ spear: 0.62, pickaxe: 0.62, axe: 0.58, molotov: 0.6, rod: 0.7 }[tool] ?? 0.52);
export const lasts = (kind, tool) => (kind === 'strike' ? strikeLasts(tool) : LASTS[kind] ?? 0.5);
const HIT = SWING * 0.42;   // в этот миг удар достаёт до цели

// ---------- поза ----------
// 0 кисть, 3 куда смотрит головка вещи, 6 куда лезвие, 9 левая кисть, 12 сила правой, 13 сила левой,
// 14 разворот плеч (плюс — правое вперёд), 15 наклон, 16 шаг вперёд, 17 присел, 18 крен, 19 кивок головы
const N = 20, DEF = { tw: 14, ln: 15, dz: 16, dy: 17, rl: 18, hx: 19 };
const key = (t, H, U, B, O, rest = {}) => {
  const a = new Float32Array(N);
  a.set(H, 0); a.set(U || [0, 0, 1], 3); a.set(B || [0, -1, 0], 6);
  a.set(O || [0.3, 0.6, 0.2], 9); a[12] = rest.mk ?? 1; a[13] = O ? rest.ok ?? 1 : 0;
  for (const k in DEF) a[DEF[k]] = rest[k] || 0;
  return { t, a };
};
// копьё: оттянул к боку — выпад всем телом, левая рука отлетает назад — вернул
const SPEAR = [[
  key(0.1, [-0.4, 0.7, -0.2], [0.17, 0.05, 1], [0, 1, 0], [0.02, 0.76, 0.42], { tw: -0.6, ln: -0.05, dz: -0.08, dy: -0.05 }),
  key(HIT, [-0.15, 0.82, 0.62], [0.05, 0.02, 1], [0, 1, 0], [0.42, 0.62, -0.32], { tw: 0.6, ln: 0.24, dz: 0.24, dy: -0.07, hx: -0.12 }),
  key(0.27, [-0.15, 0.81, 0.6], [0.05, 0.01, 1], [0, 1, 0], [0.42, 0.6, -0.3], { tw: 0.56, ln: 0.23, dz: 0.24, dy: -0.07, hx: -0.12 }),
], [
  // второй укол — снизу вверх
  key(0.1, [-0.42, 0.56, -0.16], [0.18, 0.2, 0.96], [0, 1, 0], [0.02, 0.68, 0.42], { tw: -0.55, ln: 0.08, dz: -0.06, dy: -0.12 }),
  key(HIT, [-0.12, 0.86, 0.6], [0.04, 0.2, 0.98], [0, 1, 0], [0.42, 0.55, -0.32], { tw: 0.6, ln: 0.12, dz: 0.24, dy: 0, hx: -0.05 }),
  key(0.27, [-0.12, 0.86, 0.58], [0.04, 0.2, 0.98], [0, 1, 0], [0.42, 0.54, -0.3], { tw: 0.55, ln: 0.12, dz: 0.24, dy: 0, hx: -0.05 }),
]];
// топор: справа сверху наискось, потом обратным махом слева
const AXE = [[
  key(0.1, [-0.56, 1.14, -0.1], [-0.25, 0.8, -0.55], [0.3, 0.55, 0.78], [0.2, 0.86, 0.42], { tw: -0.6, ln: -0.1, dz: -0.04, rl: -0.06 }),
  key(HIT, [-0.1, 0.8, 0.56], [0.25, 0.16, 0.95], [0.7, -0.7, 0], [0.45, 0.6, -0.1], { tw: 0.35, ln: 0.24, dz: 0.15, dy: -0.04, hx: -0.1 }),
  key(0.27, [0.2, 0.52, 0.42], [0.88, -0.35, 0.3], [0, -0.7, -0.7], [0.5, 0.62, -0.18], { tw: 0.62, ln: 0.27, dz: 0.15, dy: -0.06, hx: -0.12, rl: 0.05 }),
], [
  key(0.1, [0.14, 0.94, 0.42], [0.85, 0.5, -0.1], [0.3, -0.3, 0.9], [0.5, 0.7, -0.1], { tw: 0.6, ln: 0.02, dz: -0.02, rl: 0.05 }),
  key(HIT, [-0.16, 0.8, 0.58], [0.05, 0.12, 1], [-1, -0.25, 0], [0.45, 0.62, 0], { tw: 0.05, ln: 0.2, dz: 0.15, dy: -0.03, hx: -0.08 }),
  key(0.27, [-0.6, 0.66, 0.22], [-0.95, -0.1, 0.3], [-0.3, -0.2, -0.9], [0.4, 0.66, 0.15], { tw: -0.5, ln: 0.16, dz: 0.13, dy: -0.04, hx: -0.06, rl: -0.05 }),
]];
// кирка: из-за головы двумя руками вниз
const PICK = [[
  key(0.1, [-0.42, 1.24, 0.04], [0.2, 0.6, -0.77], [0.1, 0.77, 0.62], [0.12, 1.06, 0.42], { tw: -0.4, ln: -0.18, dz: -0.04 }),
  key(HIT, [-0.12, 0.7, 0.52], [0.08, 0.14, 0.98], [0, -1, 0.14], [0.02, 0.66, 0.42], { tw: 0.12, ln: 0.4, dz: 0.13, dy: -0.09, hx: -0.22 }),
  key(0.27, [-0.12, 0.66, 0.5], [0.08, 0.04, 1], [0, -1, 0.04], [0.02, 0.62, 0.4], { tw: 0.12, ln: 0.43, dz: 0.13, dy: -0.1, hx: -0.24 }),
]];
// молоток: короткий удар от локтя
const HAMMER = [[
  key(0.1, [-0.44, 1.1, 0.1], [-0.05, 0.85, -0.5], [0, 0.5, 0.86], [0.2, 0.72, 0.4], { tw: -0.35, ln: -0.04 }),
  key(HIT, [-0.18, 0.76, 0.54], [0.08, 0.2, 0.97], [0, -1, 0.2], [0.24, 0.68, 0.36], { tw: 0.25, ln: 0.2, dz: 0.08, dy: -0.03, hx: -0.1 }),
  key(0.25, [-0.18, 0.8, 0.52], [0.08, 0.34, 0.94], [0, -0.94, 0.34], [0.24, 0.68, 0.36], { tw: 0.2, ln: 0.17, dz: 0.08, dy: -0.03, hx: -0.08 }),
]];
// кулаки: правой, левой
const FIST = [[
  key(0.09, [-0.4, 0.78, -0.08], null, null, [0.14, 0.86, 0.4], { tw: -0.5, ln: 0.02, dz: -0.04 }),
  key(HIT, [-0.04, 0.9, 0.7], null, null, [0.26, 0.82, 0.24], { tw: 0.65, ln: 0.18, dz: 0.18, hx: -0.08 }),
  key(0.25, [-0.05, 0.89, 0.66], null, null, [0.26, 0.82, 0.24], { tw: 0.6, ln: 0.17, dz: 0.17, hx: -0.08 }),
], [
  key(0.09, [-0.14, 0.86, 0.4], null, null, [0.4, 0.78, -0.08], { tw: 0.5, ln: 0.02, dz: -0.04 }),
  key(HIT, [-0.26, 0.82, 0.24], null, null, [0.04, 0.9, 0.7], { tw: -0.65, ln: 0.18, dz: 0.18, hx: -0.08 }),
  key(0.25, [-0.26, 0.82, 0.24], null, null, [0.05, 0.89, 0.66], { tw: -0.6, ln: 0.17, dz: 0.17, hx: -0.08 }),
]];
// бутылка: замах за голову и бросок
const THROW = [[
  key(0.1, [-0.5, 1.2, -0.24], [-0.1, 0.9, -0.4], [0, 0.4, 0.9], [0.14, 0.98, 0.44], { tw: -0.75, ln: -0.18, dz: -0.08 }),
  key(HIT, [-0.18, 1.16, 0.48], [0, 0.6, 0.8], [0, -0.8, 0.6], [0.46, 0.7, -0.05], { tw: 0.4, ln: 0.18, dz: 0.15, hx: -0.05 }),
  key(0.34, [0.1, 0.62, 0.46], [0.3, 0.2, 0.9], [0, -0.9, 0.2], [0.46, 0.62, -0.2], { tw: 0.65, ln: 0.3, dz: 0.16, dy: -0.05, hx: -0.12 }),
]];
// удочка: закинуть из-за плеча, подсечь рывком на себя
const CAST = [[
  key(0.11, [-0.42, 1.12, -0.02], [0.05, 0.55, -0.83], [0, 0.83, 0.55], [0.2, 0.72, 0.36], { tw: -0.4, ln: -0.12 }),
  key(HIT, [-0.18, 0.86, 0.5], [0.02, 0.22, 0.97], [0, 0.97, -0.22], [0.3, 0.7, 0.2], { tw: 0.2, ln: 0.16, dz: 0.08 }),
  key(0.4, [-0.2, 0.74, 0.44], [0.02, 0.34, 0.94], [0, 0.94, -0.34], [0.3, 0.66, 0.2], { tw: 0.1, ln: 0.1, dz: 0.05 }),
]];
const YANK = [[
  key(0.13, [-0.24, 0.92, 0.3], [0.02, 0.95, 0.3], [0, 0.3, -0.95], [-0.02, 0.74, 0.4], { tw: -0.1, ln: -0.26, dz: -0.05 }),
  key(0.34, [-0.24, 0.94, 0.28], [0.02, 0.98, 0.2], [0, 0.2, -0.98], [-0.02, 0.76, 0.4], { tw: -0.1, ln: -0.28, dz: -0.06 }),
]];
// ружьё без болтов — толчок дугой
const BUTT = [[
  key(0.1, [-0.14, 0.76, 0.2], [0, 1, 0], [0, 0, 1], [0.02, 0.84, 0.34], { tw: -0.2, ln: -0.04, dz: -0.06 }),
  key(HIT, [-0.12, 0.84, 0.56], [0, 1, 0], [0, 0, 1], [0.04, 0.9, 0.68], { tw: 0.05, ln: 0.22, dz: 0.2, hx: -0.1 }),
  key(0.27, [-0.12, 0.83, 0.53], [0, 1, 0], [0, 0, 1], [0.04, 0.89, 0.65], { tw: 0.05, ln: 0.2, dz: 0.19, hx: -0.1 }),
]];
const STRIKES = { spear: SPEAR, axe: AXE, pickaxe: PICK, molotov: THROW, rod: CAST, rodPull: YANK, crossbow: BUTT, flamer: BUTT, zapper: BUTT, none: FIST };
const strikeKeys = (tool, v) => { const s = tool ? STRIKES[tool] || HAMMER : FIST; return s[v % s.length]; };

// дела без оружия: правая рука, если в ней вещь, остаётся при ней (mk: 0), работает левая
const GEST = {
  shove: [
    key(0.11, [-0.17, 0.84, 0.3], null, null, [0.17, 0.84, 0.3], { mk: 1, ln: -0.08, dz: -0.05 }),
    key(0.18, [-0.14, 0.9, 0.64], null, null, [0.14, 0.9, 0.64], { mk: 1, ln: 0.3, dz: 0.18, hx: -0.12 }),
    key(0.28, [-0.14, 0.89, 0.62], null, null, [0.14, 0.89, 0.62], { mk: 1, ln: 0.28, dz: 0.17, hx: -0.12 }),
  ],
  // куст: раскрытая рука к коробочке, сжал, рывок на себя, в сумку на поясе
  pluck: [
    key(PLUCK * 0.3, [0, 0, 0], null, null, [0.06, 0.72, 0.6], { mk: 0, tw: -0.35, ln: 0.3, dz: 0.05, dy: -0.05, hx: 0.05 }),
    key(PLUCK * PLUCK_AT, [0, 0, 0], null, null, [0.05, 0.7, 0.62], { mk: 0, tw: -0.4, ln: 0.33, dz: 0.06, dy: -0.06, hx: 0.05 }),
    key(PLUCK * 0.56, [0, 0, 0], null, null, [0.14, 0.86, 0.38], { mk: 0, tw: -0.1, ln: 0.02, hx: 0 }),
    key(PLUCK * 0.84, [0, 0, 0], null, null, [0.34, 0.48, 0.16], { mk: 0, tw: 0.12, ln: 0.05 }),
  ],
  // поднять с земли: присел, потянулся, убрал
  grab: [
    key(0.17, [0, 0, 0], null, null, [0.12, 0.28, 0.5], { mk: 0, tw: -0.3, ln: 0.62, dy: -0.12, hx: -0.3 }),
    key(0.25, [0, 0, 0], null, null, [0.12, 0.26, 0.5], { mk: 0, tw: -0.3, ln: 0.64, dy: -0.13, hx: -0.3 }),
    key(0.42, [0, 0, 0], null, null, [0.34, 0.52, 0.18], { mk: 0, tw: 0.08, ln: 0.12, hx: 0 }),
  ],
  // дверь, крышка, рычаг: рука вперёд и толчок
  use: [
    key(0.14, [0, 0, 0], null, null, [0.08, 0.86, 0.5], { mk: 0, tw: -0.3, ln: 0.12 }),
    key(0.26, [0, 0, 0], null, null, [0, 0.84, 0.62], { mk: 0, tw: -0.45, ln: 0.2, dz: 0.06 }),
  ],
  // поставить: обеими руками вперёд и вниз
  place: [
    key(0.14, [-0.2, 0.86, 0.44], [0, 1, 0.2], [0, -0.2, 1], [0.2, 0.86, 0.44], { ln: -0.02 }),
    key(0.28, [-0.18, 0.5, 0.56], [0, 1, 0.2], [0, -0.2, 1], [0.18, 0.5, 0.56], { ln: 0.42, dy: -0.1, hx: -0.15 }),
    key(0.38, [-0.18, 0.5, 0.56], [0, 1, 0.2], [0, -0.2, 1], [0.18, 0.5, 0.56], { ln: 0.42, dy: -0.1, hx: -0.15 }),
  ],
  // еда: ко рту и два раза откусил
  eat: [
    key(0.18, [-0.08, 0.98, 0.5], [0.1, 1, -0.2], [0, 0.2, 1], null, { hx: -0.05 }),
    key(0.3, [-0.04, 1.02, 0.44], [0.1, 1, -0.35], [0, 0.35, 1], null, { hx: 0.16 }),
    key(0.44, [-0.08, 0.97, 0.5], [0.1, 1, -0.2], [0, 0.2, 1], null, { hx: -0.06 }),
    key(0.56, [-0.04, 1.02, 0.44], [0.1, 1, -0.35], [0, 0.35, 1], null, { hx: 0.16 }),
    key(0.7, [-0.08, 0.96, 0.48], [0.1, 1, -0.2], [0, 0.2, 1], null, { hx: 0 }),
  ],
  // зелье: запрокинул голову и выпил
  drink: [
    key(0.18, [-0.1, 0.98, 0.5], [0.05, 1, 0], [0, 0, 1], null, {}),
    key(0.36, [-0.04, 1.14, 0.52], [0.05, 0.25, -0.97], [0, 0.97, 0.25], null, { hx: -0.42, ln: -0.14 }),
    key(0.72, [-0.04, 1.18, 0.5], [0.05, -0.05, -1], [0, 1, -0.05], null, { hx: -0.5, ln: -0.17 }),
    key(0.86, [-0.2, 0.84, 0.42], [-0.2, 1, 0.2], [0, 0, 1], null, { hx: 0.05 }),
  ],
};

// ---------- перезарядка арбалета ----------
// k — доля перезарядки. Нос вниз, левая тянет тетиву до щелчка, достаёт болт с пояса, кладёт в жёлоб, поднял
export const LOAD = { down: 0.1, take: 0.17, cocked: 0.46, hip: 0.6, lay: 0.76, seat: 0.84, up: 0.96 };
const ease = (k) => k * k * (3 - 2 * k);
const span = (k, a, b) => ease(Math.max(0, Math.min(1, (k - a) / (b - a))));
// тетива тугая: сначала идёт легко, под конец медленнее и с двумя перехватами
export function bowPull(k) {
  const f = Math.max(0, Math.min(1, (k - LOAD.take) / (LOAD.cocked - LOAD.take)));
  return Math.max(0, Math.min(1, 1 - (1 - f) ** 1.6 + 0.03 * Math.sin(f * Math.PI * 4) * (1 - f)));
}
export const PULLS = 7;   // промежуточных моделей: дуга гнётся, тетива едет к замку
export function bowModel(k, loaded) {
  if (loaded === false && !(k > 0)) return 'crossbow_empty';
  if (k >= LOAD.seat) return loaded === false ? 'crossbow_' + PULLS : 'crossbow';
  const n = Math.round(bowPull(k) * PULLS);
  return n ? 'crossbow_' + n : 'crossbow_empty';
}
export const boltInHand = (k) => k > LOAD.hip && k < LOAD.seat - 0.02;
// где левая рука, в долях: на тетиве, на поясе, у жёлоба
export function loadHand(k) {
  return {
    low: span(k, 0.01, LOAD.down) * (1 - span(k, LOAD.seat, LOAD.up)),
    string: span(k, LOAD.down * 0.7, LOAD.take) * (1 - span(k, LOAD.cocked, LOAD.cocked + 0.05)),
    hip: span(k, LOAD.cocked + 0.02, LOAD.hip - 0.03) * (1 - span(k, LOAD.hip + 0.01, LOAD.lay - 0.02)),
    lay: span(k, LOAD.hip + 0.01, LOAD.lay - 0.02) * (1 - span(k, LOAD.seat, LOAD.up)),
    push: span(k, LOAD.lay, LOAD.seat),
    pull: bowPull(k),
  };
}

// Автомат: наклонил, вынул пустой кристалл, достал с пояса новый, вставил и дослал ладонью
export const zapModel = (k) => (k > 0.24 && k < 0.7 ? 'zapper_open' : 'zapper');
export const clipInHand = (k) => (k > 0.24 && k < 0.38) || (k > 0.47 && k < 0.7);
export function zapHand(k) {
  return { low: span(k, 0.01, 0.12) * (1 - span(k, 0.84, 0.98)), mag: Math.max(span(k, 0.08, 0.2) * (1 - span(k, 0.26, 0.4)), span(k, 0.48, 0.64) * (1 - span(k, 0.84, 0.95))),
    hip: span(k, 0.26, 0.4) * (1 - span(k, 0.48, 0.64)), drop: 1 - span(k, 0.6, 0.7) + 0.9 * span(k, 0.7, 0.76) * (1 - span(k, 0.76, 0.82)) };
}

// ---------- состояние ----------
// Что герой сейчас делает. Один объект на героя; для сети сворачивается в короткий массив (pack / unpack)
export class Acts {
  constructor() {
    this.seq = 0; this.act = null; this.hseq = 0; this.hurt = null;
    this.guard = 0; this.flip = 0;
    this.k = 1; this.loaded = true; this.flags = 0; this.busy = 0; this.shot = 0;
    this._sw = 0; this._sh = 0; this._push = 0; this._pl = null;
  }
  start(kind, tool = null, t = 0) {
    this.seq = (this.seq + 1) % 1000; this.flip++;
    this.act = { kind, tool, t, v: this.flip % 2, fresh: true };
    if (kind === 'strike' || kind === 'shot' || kind === 'shove') this.guard = 2.6;
    return this.act;
  }
  // нас ранили: from — откуда прилетело (курс от героя к врагу), null — непонятно откуда
  ouch(a = null) { this.hseq = (this.hseq + 1) % 1000; this.hurt = { t: 0, a }; this.guard = Math.max(this.guard, 2.6); }
  tick(dt) {
    this.guard = Math.max(0, this.guard - dt);
    if (this.act && (this.act.fresh ? (this.act.fresh = false) : true) && (this.act.t += dt) > lasts(this.act.kind, this.act.tool)) this.act = null;
    if (this.hurt && (this.hurt.t += dt) > 0.55) this.hurt = null;
  }
  // свой герой или близкий бот: сами замечаем, что начался удар, толчок, выстрел
  watch(pl, dt) {
    this.tick(dt);
    const tool = pl.drawn || null;
    if (pl.swingT > this._sw + 0.01) this.start('strike', pl.held === 'rod' && pl.rodPull ? 'rodPull' : pl.held || null, Math.max(0, SWING - pl.swingT));
    if (pl.shoveT > this._push + 0.01 && !pl.climbing) this.start('shove', tool);
    if ((pl.shotT || 0) > this._sh + 0.3) this.start('shot', tool);
    if (pl.pluck && pl.pluck !== this._pl) this.start('pluck', tool, pl.pluck.t * PLUCK);
    this._sw = pl.swingT; this._push = pl.shoveT; this._sh = pl.shotT || 0; this._pl = pl.pluck;
    this.k = pl.held === 'zapper' ? pl.zapK ?? 1 : pl.bowK ?? 1; this.loaded = pl.bowLoaded !== false;
    this.flags = (pl.looking ? 1 : 0) | (pl.angling ? 2 : 0) | (pl.rodBite ? 4 : 0) | (pl.torchOn ? 8 : 0) | (pl.rummage ? 16 : 0);
  }
  pack() {
    const A = this.act, h = this.hurt, r = (x) => Math.round(x * 100) / 100;
    return [this.seq, A ? KINDS.indexOf(A.kind) : -1, A ? r(A.t) : 0, A ? A.v : 0, (A && A.tool) || 0,
      this.hseq, h && h.a !== null ? r(h.a) : 9, this.flags, this.loaded ? r(this.k) : -r(this.k) - 0.001, r(this.guard)];
  }
  get tied() { return !!(this.flags & 32); }   // руки заняты: лезет, плывёт, летит, лежит
  // чужой герой: a — массив от pack
  take(a) {
    if (!Array.isArray(a) || a.length < 10) return;
    if (a[0] !== this.seq || this.first !== true) {
      this.seq = a[0];
      const kind = KINDS[a[1]];
      this.act = kind && a[2] < 0.3 ? { kind, tool: typeof a[4] === 'string' ? a[4] : null, t: +a[2] || 0, v: a[3] | 0, fresh: true } : null;
    }
    if (a[5] !== this.hseq) { if (this.first === true) this.hurt = { t: 0, a: a[6] === 9 ? null : +a[6] || 0 }; this.hseq = a[5]; }
    this.first = true;
    this.flags = a[7] | 0;
    const k = Math.abs(+a[8] || 0); this.loaded = a[8] >= 0;
    this.want = Math.min(1, k); if (this.want < this.k - 0.2 || this.want === 1) this.k = this.want;
    this.guard = +a[9] || 0;
  }
  // между посылками доля перезарядки плавно догоняет
  ease(dt) { if (this.want !== undefined) this.k += (this.want - this.k) * Math.min(1, dt * 9); }
}

// ---------- наложение ----------
const _h = new V3(), _u = new V3(), _b = new V3(), _z = new V3(), _s = new V3(), _d = new V3(), _q = new Q4(), _qi = new Q4(), _qa = new Q4(), _m = new THREE.Matrix4(), _e = new THREE.Euler();
const DOWN = new V3(0, -1, 0);
// рукоять в кулаке, когда рука просто висит или машет в шаге: вперёд от руки, лезвием вниз
const GRIP = new Q4().setFromAxisAngle(new V3(1, 0, 0), Math.PI / 2).premultiply(new Q4().setFromAxisAngle(new V3(0, 0, 1), -Math.PI / 2));

const GUARD = {
  spear: key(0, [-0.36, 0.64, 0.02], [0.2, 0.14, 0.97], [0, 1, 0], [-0.02, 0.76, 0.42], { tw: -0.42, ln: 0.06, dy: -0.05 }),
  tool: key(0, [-0.38, 0.84, 0.3], [-0.02, 0.86, 0.32], [0.1, -0.3, 0.9], [0.24, 0.78, 0.34], { tw: -0.22, ln: 0.06, dy: -0.04 }),
  none: key(0, [-0.2, 0.86, 0.38], null, null, [0.18, 0.9, 0.42], { tw: -0.2, ln: 0.06, dy: -0.04 }),
};
const HOLD = {
  up: key(0, [-0.12, 0.8, 0.36], [0, 1, 0], [0, 0, 1], [-0.02, 0.8, 0.56], { tw: -0.3 }),
  run: key(0, [-0.16, 0.66, 0.3], [-0.35, 0.8, -0.3], [0.72, 0.5, 0.46], [0.1, 0.84, 0.36], {}),
  tilt: key(0, [-0.16, 0.88, 0.34], [-0.4, 0.88, -0.25], [0.1, 0.3, 0.95], [0.02, 0.8, 0.5], { ln: 0.08, hx: 0.1 }),
  low: key(0, [-0.18, 0.86, 0.3], [0, 0.42, 0.9], [0.06, -0.9, 0.42], [0.05, 0.6, 0.5], { ln: 0.16, hx: 0.12, dy: -0.03 }),
};
const LOOK = key(0, [-0.17, 1.2, 0.42], [0, 0, 1], [0, -1, 0], [0.02, 1.12, 0.62], { tw: 0.1 });
const ANGLE = key(0, [-0.2, 0.72, 0.42], [0.02, 0.36, 0.93], [0, 0.93, -0.36], [0.02, 0.62, 0.4], { tw: 0.06 });
const SEARCH = key(0, [-0.14, 0.6, 0.56], null, null, [0.14, 0.6, 0.56], { ln: 0.42, dy: -0.12, hx: -0.12 });
const NONE = new Float32Array(N); NONE.set([-0.4, 0.45, 0.1, 0, 0, 1, 0, -1, 0, 0.4, 0.45, 0.1]);
const T = new Float32Array(N);
const mix = (out, a, b, k) => { for (let i = 0; i < N; i++) out[i] = a[i] + (b[i] - a[i]) * k; };

// куда руки хотят прийти, когда ничего не бьют
function idle(S, A, clk) {
  const id = S.held, out = S.drawK ?? 1, L = LONG.has(id);
  T.set(NONE);
  if (S.free === false) return T;
  if (L && out > 0.9) {
    const run = Math.max(0, Math.min(1, (S.run || 0) * 1.6 - 0.5)) * (A.guard > 0 ? 0 : 1);
    mix(T, HOLD.up.a, HOLD.run.a, run);
    if (id === 'zapper' && A.k > 0 && A.k < 1) {
      const h = zapHand(A.k);
      mix(T, T, HOLD.tilt.a, h.low);
      const s = 0.14, n = -0.02 - 0.07 * (A.k > 0.4 ? h.drop : 0);
      for (let i = 0; i < 3; i++) { T[9 + i] += (T[i] + T[6 + i] * s + T[3 + i] * n - T[9 + i]) * h.mag; }
      T[9] += (0.36 - T[9]) * h.hip; T[10] += (0.46 - T[10]) * h.hip; T[11] += (0.08 - T[11]) * h.hip; T[14] += 0.18 * h.hip;
    }
    if (id === 'crossbow') {
      const h = loadHand(A.k), k = A.k;
      if (k > 0 && k < 1 && h.low > 0) {
        mix(T, T, HOLD.low.a, h.low);
        // точки на ложе: s вдоль, n вверх от рукояти
        const at = (s, n) => [T[0] + T[6] * s + T[3] * n, T[1] + T[7] * s + T[4] * n, T[2] + T[8] * s + T[5] * n];
        const go = (p, w) => { for (let i = 0; i < 3; i++) T[9 + i] += (p[i] - T[9 + i]) * w; };
        if (h.string) go(at(0.2 - 0.23 * h.pull, 0.13), h.string);
        if (h.hip) go([0.36, 0.46, 0.08], h.hip);
        if (h.lay) go(at(0.12 - 0.05 * h.push, 0.16), h.lay);
        T[15] += 0.06 * Math.sin(h.pull * Math.PI) * h.string; T[14] += 0.18 * h.hip;
      }
    }
    if (A.flags & 8) { T[2] += 0.008 * Math.sin(clk * 60); T[15] -= 0.05; }
  } else if (id === 'spyglass' && A.flags & 1 && out > 0.9) T.set(LOOK.a);
  else if (id === 'rod' && A.flags & 2 && out > 0.9) { T.set(ANGLE.a); if (A.flags & 4) { T[4] -= 0.12 + 0.05 * Math.sin(clk * 40); T[1] += 0.012 * Math.sin(clk * 37); } }
  else if (A.guard > 0 && out > 0.9) {
    const g = GUARD[!id ? 'none' : id === 'spear' ? 'spear' : 'tool'], w = Math.min(1, A.guard / 0.5) * (1 - 0.75 * Math.max(0, Math.min(1, (S.run || 0) * 2 - 0.9)));
    mix(T, NONE, g.a, 1); for (let i = 12; i < N; i++) T[i] *= w;
    // в стойке дышит и пружинит
    T[17] += 0.012 * Math.sin(clk * 5.2) * w; T[1] += 0.012 * Math.sin(clk * 5.2 + 0.6);
  }
  if (A.flags & 16) {   // роется в ящике или рюкзаке
    T.set(SEARCH.a); const a = Math.sin(clk * 11), b = Math.sin(clk * 11 + 2.2);
    T[1] += 0.06 * a; T[2] += 0.05 * b; T[10] += 0.06 * b; T[11] += 0.05 * a; T[14] = 0.16 * a;
    if (id) T[12] = 0;
  }
  return T;
}

// m — модель, A — Acts, S — { held, drawK, run, free }. Вызывать после того, как поставлена обычная поза.
export function poseActs(m, A, S, dt, clk) {
  const P = (m.pose ||= { c: Float32Array.from(NONE), from: new Float32Array(N), act: null });
  const c = P.c, act = S.free === false ? null : A.act;
  if (act) {
    if (P.act !== act) { P.act = act; P.from.set(c); }
    const tool = act.tool;
    let ks = act.kind === 'strike' ? strikeKeys(tool, act.v) : GEST[act.kind], base = null;
    if (act.kind === 'shot') { base = idle(S, A, clk); const q = act.t < 0.04 ? act.t / 0.04 : Math.exp(-(act.t - 0.04) * 12), p = tool === 'zapper' ? 0.35 : 1; c.set(base); c[2] -= 0.11 * q * p; c[1] += 0.05 * q * p; c[11] -= 0.09 * q * p; c[10] += 0.07 * q * p; c[7] += 0.3 * q * p; c[15] -= 0.13 * q * p; c[16] -= 0.05 * q * p; }
    else {
      let from = P.from, t0 = 0, n = 0;
      while (n < ks.length && act.t > ks[n].t) { from = ks[n].a; t0 = ks[n].t; n++; }
      if (n === ks.length) {
        // возврат в стойку
        const w = Math.min(1, (act.t - t0) / Math.max(0.05, lasts(act.kind, tool) - t0));
        mix(c, from, idle(S, A, clk), ease(w));
      } else {
        const w = Math.min(1, (act.t - t0) / (ks[n].t - t0)), hit = act.kind === 'strike' && n === 1;
        // рука ещё не поднята — не тянем её через полкадра от прошлой точки
        if (n === 0 && P.from[12] < 0.05) for (let i = 0; i < 9; i++) P.from[i] = ks[0].a[i];
        if (n === 0 && P.from[13] < 0.05) for (let i = 9; i < 12; i++) P.from[i] = ks[0].a[i];
        mix(c, from, ks[n].a, hit ? w * w : 1 - (1 - w) ** 2);
      }
      // вещь в правой руке, а работает левая: правую не трогаем, кроме толчка двумя руками
      if (act.kind === 'shove' && S.held && !LONG.has(S.held)) c[12] = 0;
      if (act.kind !== 'strike' && LONG.has(S.held) && act.kind !== 'eat' && act.kind !== 'drink' && act.kind !== 'place') { const b = idle(S, A, clk); for (let i = 0; i < 9; i++) c[i] = b[i]; c[12] = b[12]; }
    }
  } else {
    P.act = null;
    const want = idle(S, A, clk), k = 1 - Math.exp(-dt * (LONG.has(S.held) && A.k < 1 ? 22 : 13));
    // рука только пошла в дело — точка сразу на месте, растёт лишь сила
    if (c[12] < 0.03 && want[12] > 0) for (let i = 0; i < 9; i++) c[i] = want[i];
    if (c[13] < 0.03 && want[13] > 0) for (let i = 9; i < 12; i++) c[i] = want[i];
    for (let i = 0; i < N; i++) if (i > 11 || (i < 9 ? want[12] : want[13]) > 0) c[i] += (want[i] - c[i]) * k;
    if (c[12] < 0.002) c[12] = 0; if (c[13] < 0.002) c[13] = 0;
  }
  apply(m, c, A, S);
}

function apply(m, c, A, S) {
  const rig = m.rig, main = m.main, off = m.off;
  // тело: плечи, наклон, шаг
  let tw = c[14], ln = c[15], rl = c[18];
  const h = A.hurt;
  if (h && S.free !== false) {
    // отшатнулся от удара: голова и плечи в сторону от того, кто ударил
    const q = h.t < 0.07 ? h.t / 0.07 : Math.exp(-(h.t - 0.07) * 7) * Math.cos((h.t - 0.07) * 9), a = h.a ?? 0;
    ln -= 0.42 * q * Math.cos(a); rl += 0.36 * q * Math.sin(a); tw += 0.4 * q * (Math.sin(a) >= 0 ? 1 : -1);
    m.head.rotation.x -= 0.3 * q; m.head.rotation.z += 0.24 * q * Math.sin(a);
  }
  const body = tw || ln || rl;
  if (body) { rig.rotation.x += ln; rig.rotation.y += tw; rig.rotation.z += rl; m.head.rotation.y = -tw * 0.85; }
  if (c[16] || c[17]) {
    rig.position.z += c[16]; rig.position.y += c[17] * 0.6;
    // выпад: ступни остаются на земле, ноги врозь
    m.legL.rotation.x -= c[16] * 2.6; m.legR.rotation.x += c[16] * 2.6;
  }
  m.head.rotation.x += c[19];
  _qi.setFromEuler(_e.set(ln, tw, rl)).invert();   // точки поз — в системе ног, руки висят на повёрнутом теле
  const mk = c[12], ok = c[13], f = m.fist;
  // правая рука
  main.updateMatrix();
  _h.set(0, -ARM_LEN, 0.02).applyMatrix4(main.matrix);
  f.position.copy(_h); f.quaternion.copy(main.quaternion).multiply(GRIP);
  if (mk > 0) {
    _d.set(c[0], c[1], c[2] - c[16]).applyQuaternion(_qi);
    _h.lerp(_d, mk);
    _u.set(c[3], c[4], c[5]).normalize(); _b.set(c[6], c[7], c[8]); _b.addScaledVector(_u, -_b.dot(_u)).normalize(); _z.crossVectors(_b, _u);
    _q.setFromRotationMatrix(_m.makeBasis(_b, _u, _z)).premultiply(_qi);
    f.quaternion.slerp(_q, mk);
    reach(main, -1, _h); f.position.copy(_h);
  }
  if (ok > 0) {
    off.updateMatrix();
    _h.set(0, -ARM_LEN, 0.02).applyMatrix4(off.matrix);
    _d.set(c[9], c[10], c[11] - c[16]).applyQuaternion(_qi);
    reach(off, 1, _h.lerp(_d, ok));
  }
}
// рука от плеча к точке; дальше полутора длин не тянется
function reach(arm, side, p) {
  _s.set(side * SHOULDER, SHOULDER_Y, 0);
  _d.copy(p).sub(_s);
  let l = _d.length();
  if (l > ARM_LEN * STRETCH) { _d.multiplyScalar(ARM_LEN * STRETCH / l); l = ARM_LEN * STRETCH; p.copy(_s).add(_d); }
  _d.divideScalar(l || 1);
  arm.quaternion.copy(_qa.setFromUnitVectors(DOWN, _d));
  const k = l / ARM_LEN;
  arm.scale.set(1 / Math.sqrt(Math.max(0.8, k)), Math.max(0.55, k), 1 / Math.sqrt(Math.max(0.8, k)));
}
// перед обычной позой: убрать всё, что наложили в прошлом кадре и чего она сама не ставит
export function relax(m) {
  m.armL.rotation.y = m.armR.rotation.y = m.rig.rotation.y = m.head.rotation.y = 0;
  m.armL.scale.set(1, 1, 1); m.armR.scale.set(1, 1, 1);
}
// где кулак без всяких дел: для жителей лагеря, у них дел из этого файла нет
export function restFist(m) {
  m.main.updateMatrix();
  m.fist.position.set(0, -ARM_LEN, 0.02).applyMatrix4(m.main.matrix);
  m.fist.quaternion.copy(m.main.quaternion).multiply(GRIP);
}

// Обычная поза в числах — её и шлют по сети, без ударов и жестов: раскачка, руки, ноги, голова
export function basePose(m, out = []) {
  const r = m.rig, L = m.armL.rotation, R = m.armR.rotation, h = m.head.rotation;
  out[0] = r.rotation.x; out[1] = r.rotation.z; out[2] = r.position.y; out[3] = L.x; out[4] = L.z; out[5] = R.x; out[6] = R.z;
  out[7] = m.legL.rotation.x; out[8] = m.legR.rotation.x; out[9] = h.x; out[10] = h.z;
  return out;
}

// Концы следа от удара в мире: a — кончик, b — ближе к руке. false — сейчас не мах
const SMEAR = { axe: [0.42, 0.16], pickaxe: [0.4, 0.14], hammer: [0.36, 0.14], spear: [0.62, 0.36], glider: [0.4, 0.1] };
export function smear(m, A, a, b) {
  const act = A.act, L = act && act.kind === 'strike' && act.tool && SMEAR[act.tool];
  if (!L || act.t < 0.09 || act.t > 0.25) return false;
  m.root.updateMatrixWorld(true);
  m.fist.localToWorld(a.set(0, L[0], 0)); m.fist.localToWorld(b.set(0, L[1], 0));
  return true;
}

// Какая вещь видна в кулаке, на арбалете ли болт, болт и коробочка в левой руке
export function showHeld(m, id, A, geometry) {
  const act = A.act, food = act && (act.kind === 'eat' || act.kind === 'drink') ? act.tool : null;
  const gone = act && act.kind === 'strike' && act.tool === 'molotov' && act.t > 0.176;   // бутылка уже летит
  const own = food || (gone && id === 'molotov') ? null : m.tools[id];
  for (const k in m.tools) m.tools[k].visible = m.tools[k] === own;
  // остальные вещи — тоже в руке: ягоды, зелье, бревно
  const thing = food || (own || gone || !id ? null : id);
  m.thing.visible = !!thing && !(food && act.t > lasts(act.kind) * 0.86);
  if (m.thing.visible) m.thing.rotation.z = (1 - (m.pose ? m.pose.c[12] : 0)) * Math.PI / 2;   // в опущенной руке вещь стоит на ладони, а не лежит
  if (m.thing.visible && m.thing.userData.id !== thing) { m.thing.userData.id = thing; m.thing.geometry = geometry(thing); }
  if (own && id === 'molotov') own.rotation.z = (1 - (m.pose ? m.pose.c[12] : 0)) * Math.PI / 2;   // бутылку носят горлышком вверх
  if (id === 'crossbow') { const g = geometry(bowModel(A.k, A.loaded)); if (m.tools.crossbow.geometry !== g) m.tools.crossbow.geometry = g; }
  if (id === 'zapper') { const g = geometry(zapModel(A.k)); if (m.tools.zapper.geometry !== g) m.tools.zapper.geometry = g; }
  m.bolt.visible = !!own && (id === 'crossbow' ? boltInHand(A.k) : id === 'zapper' && clipInHand(A.k));
  if (m.bolt.visible) { const g = geometry(id === 'zapper' ? 'zap_clip' : 'bolt_one'); if (m.bolt.geometry !== g) m.bolt.geometry = g; }
  m.boll.visible = !!act && act.kind === 'pluck' && act.t > PLUCK * PLUCK_AT && act.t < PLUCK * 0.9;
}
