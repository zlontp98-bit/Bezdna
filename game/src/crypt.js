// Данж у луча: заброшенные комнаты полумесяцем в два этажа. План — crypt-plan.js, модели — crypt-view.js, добыча — в lift.js.
import * as THREE from '../vendor/three.min.js';
import * as P from './crypt-plan.js';
import { STEPS } from './crypt-build.js';
import { make, piece, paint } from './station-mesh.js';
import { addBox, addCyl } from './solids.js';
import { UW, VALLEY_LAYER, uwGround } from './underworld.js';
import { sfx } from './sound.js';

const { sin, cos, abs, min, max, hypot, atan2, sqrt, round, PI } = Math;
const W = P.WELL, LV = P.TURRETS[2].levels, NAMES = ['Нижний ярус', 'Верхний ярус', 'К лучу'];

export class Crypt {
  constructor({ scene, player, state }) {
    Object.assign(this, { scene, player, state });
    this.cage = { at: [0, 1, 2].includes(state.cryptCage) ? state.cryptCage : 2, y: 0, goal: null, v: 0 }; this.cage.y = LV[this.cage.at];
    this.root = new THREE.Group(); this.root.userData.part = 'данж у луча'; scene.add(this.root);
    this.parts = new Map(); this.items = []; this.got = 0; this.done = false; this.seen = new Set(); this.inside = false; this.near = false;
  }
  start() { if (!this.begun) { this.begun = true; this.solids(); make((p) => this.add(p), () => { this.done = true; }, 'crypt'); } }
  get progress() { return min(0.99, this.got / STEPS); }
  get here() { const p = this.player.pos; return p.y < P.TOP + 5 && P.inCrypt(p.x, p.z, p.y + 0.3) && !(P.atMouth(p.x, p.z)?.u < 6); }
  layers(g) { g.traverse((o) => { o.layers.enable(4); o.layers.enable(VALLEY_LAYER); }); return g; }
  add(part) {
    this.got++;
    if (!part.places) { const g = this.layers(piece(part)); this.parts.set(part.id, g); return this.onPart?.(part.id, g); }   // сундуки и кувшины
    if (!part.places.length) { const g = this.layers(piece(part)); g.visible = false; g.position.set(W.x, 0, W.z); g.rotation.y = -P.TURRETS[2].door; this.parts.set(part.id, g); this.root.add(g); return; }
    const model = piece({ ...part, lamps: [] });
    for (const q of part.places) {
      const g = new THREE.Group(), c = cos(q.a), s = sin(q.a), spec = part.lamps.filter((l) => l.k > 1).slice(0, 6).map((l) => ({ ...l, p: [q.x + l.p[0] * c + l.p[2] * s, q.y + l.p[1], q.z + l.p[2] * c - l.p[0] * s] }));
      const mat = paint({ ...part.look, y0: q.y, spec });
      for (const m of model.children) { const o = m.clone(); if (m.material === model.paint) o.material = mat; g.add(o); }
      g.position.set(q.x, q.y, q.z); g.rotation.y = q.a; g.visible = false; this.root.add(this.layers(g)); this.items.push({ g, ...q, id: part.id });
    }
  }
  // ---------- опоры ----------
  solids() {
    for (let f = 0; f < 2; f++) P.KINDS[f].forEach((kind, i) => { const y = P.FLOORS[f]; for (const [t, lx, lz, a, b, h] of P.SOLID[kind]) { const [x, z] = P.spot(i, lx, lz); if (t === 'c') addCyl(x, z, a, y + b, y - 0.5); else addBox(x, z, a, b, -P.angle(i), y + h, y - 0.5); } });
    for (const H of P.TURRETS.slice(0, 2)) addCyl(H.x, H.z, 1.5, P.LOW + 0.55, P.LOW - 0.5);
    for (const m of P.MOUTHS) for (const s of [-1, 1]) {
      const at = (u, w) => [m.x + m.fx * u - m.fz * w, m.z + m.fz * u + m.fx * w], [x, z] = at(3.4, s * 2.35); addBox(x, z, 0.5, 2.6, atan2(m.fx, m.fz), m.y + 4.4, m.y - 1);
      for (const [u, w, r, h] of [[-0.3, 3.5, 0.5, s < 0 ? 3.2 : 1.9], [1.8, 3.3, 0.8, 1.1]]) { const [a, b] = at(u, s * w); addCyl(a, b, r, m.y + h, m.y - 1.5); }
    }
  }
  // Пол под точкой: undefined — обычная долина
  space(x, z, y) {
    const ring = (x - P.C.x) ** 2 + (z - P.C.z) ** 2; if (ring < 178 * 178 || ring > 290 * 290) return undefined;   // землю долины щупают тысячи раз за кадр
    let f = P.cryptFloor(x, z, y);
    const r = hypot(x - W.x, z - W.z);
    if (r < 1.9 && f !== undefined) {
      const h = this.cage.y, a = abs(atan2(sin(atan2(z - W.z, x - W.x) - P.TURRETS[2].door), cos(atan2(z - W.z, x - W.x) - P.TURRETS[2].door)));
      if (r < 1.5) { if (y > h - 0.7) f = max(f, h); } else if (a > 0.66 && y > h - 0.6 && y < h + 2.5) return 60;
      else if (r < 1.62 && y > h - 0.7 && y < h + 2) f = max(f, h);
    }
    // над проёмом входа стоит каменная арка
    if (f === undefined) { const q = P.atMouth(x, z); if (q && q.u > 0.6 && q.u < 8 && abs(q.w) < 3 && y > q.m.y + 2 && y < q.m.y + 9) { const g = uwGround(x, z); return max(g ?? 0, P.mouthTop(q.m, q.u) + 1.7 + 3 * sqrt(max(0, 1 - (q.w / 3.05) ** 2))); } }
    return f;
  }
  // ---------- герой не выходит за своды ----------
  free(x, y, z) {
    if (y < P.TOP + 6) for (const h of [0.3, 0.05, 0.7]) if (P.cryptFloor(x, z, y + h) !== undefined) return 2;
    const g = uwGround(x, z);
    if (this.was && !P.atMouth(x, z)) return 0;                                       // из комнат наружу — только через входы
    return g === null ? 1 : y > g - 1.2 ? 1 : 0;
  }
  keep() {
    const pl = this.player, p = pl.pos;
    if (p.y > P.TOP + 8 || p.y < P.LOW - 8 || !UW.ready || hypot(p.x - P.C.x, p.z - P.C.z) < 180) { this.was = null; return; }
    const was = this.was, f = this.free(p.x, p.y, p.z);
    if (f || !was || hypot(p.x - was.x, p.z - was.z) > 3) { this.was = f === 2 ? (was || new THREE.Vector3()).copy(p) : null; if (f || !P.spotAt(p.x, p.z)) return; }
    if (was && hypot(p.x - was.x, p.z - was.z) <= 3) {
      if (this.free(p.x, was.y, p.z)) p.y = was.y;
      else if (this.free(was.x, p.y, was.z)) { p.x = was.x; p.z = was.z; }
      else p.copy(was);
      pl.vel.y = min(0, pl.vel.y); was.copy(p); this.was = was;
      if (pl.mantle) { pl.mantle = null; pl.mantleCd = 0.5; }
      return;
    }
    // вернулся в игру внутри стены: ставим в ближайшую комнату
    const { k, r } = P.spotAt(p.x, p.z); if (p.y > P.UP + 8 || k < -1.5 || k > P.N + 0.5 || r < P.R - 12 || r > P.R + 22) return;
    const i = max(0, min(P.N - 1, round(k))), fl = p.y > P.UP - 2 ? 1 : 0, [x, z] = P.spot(i, -2.4, 0.9); p.set(x, P.FLOORS[fl] + 0.1, z);
    pl.vel.set(0, 0, 0); pl.climbing = false; pl.face = pl.mantle = null; pl.fallTop = p.y; pl.viewPos.copy(p); pl.safe.copy(p); pl.free.copy(p);
  }
  // ---------- клеть ----------
  onCage(up = 0.5) { const p = this.player.pos; return hypot(p.x - W.x, p.z - W.z) < 1.6 && abs(p.y - this.cage.y) < up; }
  before(dt, inp) {
    const H = this.cage; if (H.goal === null) return;
    const on = this.onCage(0.6), p = this.player.pos, goal = LV[H.goal], left = goal - H.y;
    H.v = min(3.6, H.v + 3 * dt, sqrt(6 * abs(left)) + 0.05); const d = Math.sign(left) * min(abs(left), H.v * dt); H.y += d;
    if (on) { p.y = max(p.y + d, H.y); this.player.fallTop = p.y; const dx = p.x - W.x, dz = p.z - W.z, r = hypot(dx, dz); if (r > 1.1) { p.x = W.x + dx / r * 1.1; p.z = W.z + dz / r * 1.1; } inp.grab = false; }
    if (abs(goal - H.y) < 1e-4) { H.y = goal; H.at = H.goal; H.goal = null; H.v = 0; sfx('doorOpen', 0.6); }
  }
  send(i) { this.cage.goal = i; this.cage.v = 0; this.state.cryptCage = i; this.save?.(); sfx('gate', 0.5); }
  find() {
    const p = this.player.pos, H = this.cage, dx = p.x - W.x, dz = p.z - W.z, r = hypot(dx, dz); if (r > 7 || H.goal !== null || p.y > P.TOP + 3) return null;
    if (r < 1.5 && this.onCage()) { const up = H.at === 2 ? 1 : H.at === 0 ? 1 : (this.way ?? 1) > 0 ? 2 : 0; return { type: 'cage', to: up, icon: '⚙️', hint: `${LV[up] > LV[H.at] ? 'Вверх' : 'Вниз'} · ${NAMES[up]}` }; }
    const i = LV.findIndex((y) => abs(p.y - y) < 0.9); if (i < 0 || i === H.at) return null;
    const a = atan2(dz, dx) - P.TURRETS[2].door; return r < 6.4 && abs(sin(a) * r) < 1.5 && cos(a) > 0 ? { type: 'cage', to: i, icon: '🔔', hint: 'Позвать клеть' } : null;
  }
  act(g) { if (g.type !== 'cage') return false; this.way = g.to > this.cage.at ? 1 : -1; if (g.to === 0) this.way = 1; if (g.to === 2) this.way = -1; this.send(g.to); return true; }
  // ---------- каждый кадр ----------
  draw(dt, c) {
    const deep = c.y < P.TOP + 60 && c.y > P.LOW - 12, d = hypot(c.x - P.C.x, c.z - P.C.z);
    this.near = deep && d < 330; if (!this.near) { this.inside = false; if (this.shown) { this.shown = false; for (const q of this.items) q.g.visible = false; this.parts.get('basket') && (this.parts.get('basket').visible = this.parts.get('cord').visible = false); } return; }
    if (!this.begun && UW.ready) this.start();
    this.shown = true;
    const { k, r } = P.spotAt(c.x, c.z), q = P.atMouth(c.x, c.z), inWell = hypot(c.x - W.x, c.z - W.z) < 7.2 && c.y < P.TOP + 7, end = P.TURRETS.slice(0, 2).some((H) => hypot(c.x - H.x, c.z - H.z) < 7.2) && c.y < P.UP + 6.5;
    const mouth = q && q.u > 0.5 && abs(q.w) < 2.4 && c.y > P.stairY(q.m, q.u) - 0.3 && c.y < P.mouthTop(q.m, q.u) + 4 ? q.m : null, rooms = !mouth && !inWell && c.y < P.UP + 6.6 && r > P.R - 7.5 && r < W.r, under = rooms || inWell || end || !!mouth, f = c.y > P.UP - 0.6 ? 1 : 0, two = end || inWell;
    // долину прячем там, откуда её не увидеть
    this.inside = under && !mouth && !(inWell && c.y > P.TOP - 9) && !(rooms && f && r < P.R - 4 && P.MOUTHS.some((m) => !m.top && abs(m.i - k) < 0.75));
    for (const o of this.items) {
      let v;
      if (o.mouth) { const m = P.MOUTHS.find((n) => n.id === o.mouth); v = under ? mouth === m || (m.top ? inWell && c.y > P.TOP - 9 : f && abs(m.i - k) < 1.1) : hypot(c.x - m.x, c.y - m.y, c.z - m.z) < 200; }
      else if (!under || mouth) { const m = mouth || P.MOUTHS.find((n) => hypot(c.x - n.x, c.z - n.z) < 42 && c.y < n.y + 20); v = !!m && abs(o.i - m.i) < 0.6 && (m.top ? o.id === 'well' : o.f === 1 && !o.side); }
      else { const near = abs(o.i - k); v = (o.f < 0 || two || o.f === f) && near < (o.side ? 0.75 : inWell ? (o.f === f ? 1.1 : 0.6) : end && o.f !== f ? 1.4 : 2.15); if (o.id === 'well') v = inWell || (near < 0.6 && rooms); if (inWell && c.y > P.UP + 9 && o.id !== 'well' && o.id !== 'hall-hub') v = false; }
      o.g.visible = v;
    }
    const well = this.items.find((o) => o.id === 'well')?.g.visible || false, b = this.parts.get('basket'), cord = this.parts.get('cord'), top = P.LOW + P.TURRETS[2].h - 1.2;
    if (b) { b.visible = well; b.position.y = this.cage.y; } if (cord) { cord.visible = well; cord.position.y = this.cage.y + 3.5; cord.scale.y = max(0.1, top - this.cage.y - 3.5); }
    this.under = under; this.f = f; this.two = two;
  }
  // Видна ли вещь: сундук или кувшин
  sees(b, c) { return this.near && this.under && hypot(c.x - b.x, c.z - b.z) < 52 && (this.two || abs(b.y - P.FLOORS[this.f]) < 2); }
}
