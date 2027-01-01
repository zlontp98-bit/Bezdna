// Станция на −240 м: залы, поезд, клеть между ярусами и двое ворот. Главный подъёмник и добыча — в lift.js.
import * as THREE from '../vendor/three.min.js';
import * as P from './station-plan.js';
import { Train } from './train.js';
import { TUBES, STEPS } from './station-build.js';
import { make, piece, samples, textures, cone, BEAM } from './station-mesh.js';
import { addBox, addCyl } from './solids.js';
import { mineFloor, caveBounds } from './cave.js';
import { sfx } from './sound.js';

const { sin, cos, abs, min, max, hypot, atan2, sqrt, PI } = Math;
const hallAt = (lx, lz) => [P.HALL.x - lx, P.HALL.z - lz];
// колокольчики, которыми зовут поезд: платформа и двое ворот
export const BELLS = [
  { id: 'hall', p: [...hallAt(-2.2, P.HALL.door + 3.2)], y: P.Y0, s: P.TRAIN.stop },
  ...P.GATES.map((g, i) => { const q = P.railAt(i ? g.s - 7.2 : g.s + 7.2), side = i ? 2.55 : -2.55; return { id: 'gate' + i, p: [q.p[0] - q.d[2] * side, q.p[2] + q.d[0] * side], y: q.p[1] - 0.3, s: i ? P.TRAIN.max : P.TRAIN.min }; }),
];
const DRIVE = [0.12, 1.46, -7.05];   // где стоит машинист: в осях локомотива

export class Station {
  constructor({ scene, player, deep, state }) {
    Object.assign(this, { scene, player, deep, state });
    this.train = new Train(state.train ?? P.TRAIN.stop);
    this.hoist = { y: state.hoist ? P.CAGE.y1 : P.CAGE.y0, goal: null, v: 0 };
    this.root = new THREE.Group(); this.root.userData.part = 'станция'; scene.add(this.root);
    this.root.add(this.samples = samples()); textures();
    this.beam = cone(15, 3.6, [1, 0.75, 0.4], 0.26); this.root.add(this.beam); this.beam.visible = false;
    this.parts = new Map(); this.cars = []; this.t = 0; this.done = false; this.turn = 0; this.tick = 0;
    this.solids();
  }
  get driving() { return this.train.driving; }
  // Пока пещеры не готовы, второй тяжёлый счёт не начинаем; но если герой уже здесь, ждать нельзя
  start() { if (!this.begun) { this.begun = true; make((p) => this.add(p), () => { this.done = true; }); } }
  get progress() { return min(0.99, this.parts.size / STEPS); }
  get here() { const p = this.player.pos; return P.inStation(p.x, p.z, p.y + 0.3); }
  add(part) {
    const g = piece(part), id = part.id; g.visible = false; this.parts.set(id, g); this.root.add(g);
    const car = this.train.cars.findIndex((c) => c.id === id);
    if (car >= 0) this.cars[car] = g;
    // подножки к дверям вагонов и колокольчики для вызова — по одной модели на все места
    else if (id === 'steps') this.stepsPart = g;
    else if (id === 'bellPost') { this.root.remove(g); g.visible = true; this.bells = BELLS.map((b) => { const m = g.clone(); m.position.set(b.p[0], b.y, b.p[1]); this.root.add(m); return m; }); }
    // фонари освещают и героя: тот же список огоньков, что у пещер
    else if (this.deep._gl?.length || this.deep.extraLights) {
      const list = part.lamps.filter((q) => q.k > (id.startsWith('tube') ? 1.45 : 1)).map((q) => ({ x: q.p[0], y: q.p[1], z: q.p[2], r: min(12, q.r), k: min(0.55, q.k * 0.27), col: q.c }));
      if (this.deep._gl?.length) for (const e of list) this.deep._gl.push({ o: { x: e.x, z: e.z, state: 'idle' }, y: e.y, r: e.r, k: e.k, ph: e.x, col: e.col }); else this.deep.extraLights = [...this.deep.extraLights || [], ...list];
    }
    if (car >= 0 && this.stepsPart) for (const z of this.train.cars[car].doors) for (const a of [0, PI]) { const m = this.stepsPart.clone(); m.visible = true; m.position.z = z; m.rotation.y = a; g.add(m); (g.userData.steps ||= []).push(m); }
    this.onPart?.(id);
  }
  mesh(id) { return this.parts.get(id)?.clone(); }

  // ---------- опоры ----------
  solids() {
    const y0 = P.Y0, cyl = (x, z, r, h, y = y0) => addCyl(x, z, r, y + h, y - 0.5);
    for (const lz of [P.HALL.door - 4, P.HALL.door + 4]) cyl(...hallAt(-9.6, lz), 0.7, 3.3);
    for (const [lx, lz, r] of [[-9.6, -12.6, 1.35], [-9.1, 13.5, 1.5], [-9.9, 31, 1], [10.4, -7, 1.2], [10.6, 22, 1.4]]) cyl(...hallAt(lx, lz), r, 9);
    for (let z = -36; z <= 36; z += 9) cyl(...hallAt(-10.6, z), 0.45, 5);
    for (let i = 0; i < 3; i++) for (const [a, y, h] of [[i / 3 * 2 * PI + 1.1, 0, 3.4], [i / 3 * 2 * PI + 1.85, P.UP - 0.4, 3]]) cyl(P.SHAFT.x + cos(a) * 2.85, P.SHAFT.z + sin(a) * 2.85, 0.5, h, y0 + y);
    cyl(P.LIVE.x - 0.55, P.LIVE.z - 14.2, 1.3, 2.2, P.YUP);
    for (const g of P.GATES) {   // створки: наружу −x; петли по краям проёма
      for (const [s, op] of [[-1, 1.0], [1, 0.78]]) { const a = s * op, hx = s * 3, c = [hx - s * cos(a) * 1.47, 0.7 + s * sin(a) * 1.47]; addBox(g.x - c[1] * g.k, g.z + c[0] * g.k, 1.4, 0.13, a - PI / 2, g.y + 6, g.y - 1); }
      for (const s of [-1, 1]) for (const [x, z, r, h] of [[4.7, 3.7, 0.5, 4.6], [3.9, 5.5, 0.35, 1.2]]) addCyl(g.x - z * g.k, g.z + s * x * g.k, r, g.y + h, g.y - 2);
    }
    for (const b of BELLS) cyl(b.p[0], b.p[1], 0.16, 1.7, b.y);
  }
  // Пол под точкой: вагон, клеть, залы, проём ворот. undefined — обычный мир
  space(x, z, y) {
    if (y > -216 || y < -257) return undefined;
    const t = this.train.floor(x, z, y); if (t === 60) return 60;
    let f = P.stationFloor(x, z, y);
    const dx = x - P.SHAFT.x, dz = z - P.SHAFT.z, r = hypot(dx, dz);
    if (r < 1.9 && f !== undefined) {
      const h = this.hoist.y, open = abs(atan2(dx, -dz)) < 0.72;
      if (r < 1.5) { if (y > h - 0.7) f = max(f, h); } else if (!open && y > h - 0.6 && y < h + 2.5) return 60;
      else if (r < 1.62 && y > h - 0.7 && y < h + 2) f = max(f, h);
    }
    for (const g of P.GATES) {
      const u = (g.x - x) / g.k, w = abs(z - g.z) / g.k, h = (y - g.y) / g.k;
      if (u < -4 || u > 5.2 || w > 6.3 || h > 12 || h < -2) continue;
      const m = mineFloor(x, z, y), own = g.y + 0.02 - 0.3 * max(0, u - 2.4);
      if (w < 2.95) {
        if (h > 6.2) return u < 2.4 ? g.y + 10 * g.k : undefined;
        if (u < 0) { if (f === undefined && t === null && h > -1.5) return own; }
        // порог полого переходит в пол пещеры: вперёд и к краям
        else return m === null || m === undefined || m < own - 3 || m > own + 3 ? own : P.mix(own, m, max(P.ss(3.2, 5.2, u), P.ss(2.1, 2.95, w) * P.ss(1.6, 2.6, u)));
      }
      else if (u < 2.3 && w < 5.6 + 0.2 * u) return g.y + (6.6 + 3.6 * sqrt(max(0, 1 - (w / 6.4) ** 2))) * g.k;   // череп над воротами
    }
    return t === null ? f : f === undefined ? t : max(f, t);
  }

  // ---------- герой не выходит за своды ----------
  // Можно ли ногам быть в этой точке: 2 — станция, 1 — пещера или ствол, 0 — порода. Выше свода рельеф отвечает
  // землёй над шахтой, и по стене или с крыши вагона герой вылезал наружу туннеля.
  free(x, y, z) {
    if (hypot(x - P.LIFT_ROOM.x, z - P.LIFT_ROOM.z) < 3) return 1;
    if (y > -216 || y < -257) return this.was ? 0 : 1;                              // из станции туда одним шагом не попасть
    for (const h of [0.3, 0.05, 0.7]) if (P.roomAt(x, z, y + h)) return 2;
    const n = P.nearLine(x, z);
    if (n && abs(n.w) < P.TW + 0.1 && y < P.tunnelRoof(n.w, n.y) - P.HEAD && P.lineFloor(x, z, max(y + 0.3, n.y - 1.5)) !== undefined) return 2;   // крыши вагонов в туннель не проходят
    for (const g of P.GATES) { const u = (g.x - x) / g.k, h = (y - g.y) / g.k; if (u > -4.5 && u < 5.5 && abs(z - g.z) / g.k < 6.3 && h > -2 && h < 4.5) return 2; }
    const m = mineFloor(x, z, y + 0.3); return m === null || m === undefined ? 0 : 1;
  }
  // После шага героя
  keep() {
    const pl = this.player, p = pl.pos, was = this.was, f = this.free(p.x, p.y, p.z);
    if (f || (was && hypot(p.x - was.x, p.z - was.z) > 3)) { this.was = f === 2 ? (was || new THREE.Vector3()).copy(p) : null; if (f) return; }
    const last = this.was;
    if (last) {
      if (this.free(p.x, last.y, p.z)) p.y = last.y;
      else if (this.free(last.x, p.y, last.z)) { p.x = last.x; p.z = last.z; }
      else p.copy(last);
      pl.vel.y = min(0, pl.vel.y); last.copy(p);
      if (pl.mantle) { pl.mantle = null; pl.mantleCd = 0.5; }
      return;
    }
    // вошёл в игру или вернулся уже снаружи: ставим на пути под собой
    const n = P.nearLine(p.x, p.z); if (!n || p.y < n.y - 3 || p.y > n.y + 14) return;
    const q = P.railAt(P.clamp(n.s, P.GATE_W.s + 6, P.GATE_E.s - 6)), w = P.clamp(n.w, -3, 3);
    p.set(q.p[0] - q.d[2] * w, q.p[1] + 0.1, q.p[2] + q.d[0] * w);
    pl.vel.set(0, 0, 0); pl.climbing = false; pl.face = pl.mantle = null; pl.fallTop = p.y; pl.viewPos.copy(p); pl.safe.copy(p); pl.free.copy(p);
  }

  // ---------- до шага героя ----------
  before(dt, inp) {
    const p = this.player.pos, tr = this.train, hold = this.player.climbing;
    this.turn = 0;
    // клеть между ярусами
    const H = this.hoist, on = this.onHoist(0.55);
    if (H.goal !== null) {
      const left = H.goal - H.y; H.v = min(3.4, H.v + 3 * dt, sqrt(2 * 3 * abs(left)) + 0.05);
      const d = Math.sign(left) * min(abs(left), H.v * dt); H.y += d;
      if (on) { p.y = max(p.y + d, H.y); this.player.fallTop = p.y; const dx = p.x - P.SHAFT.x, dz = p.z - P.SHAFT.z, r = hypot(dx, dz); if (r > 1.15) { p.x = P.SHAFT.x + dx / r * 1.15; p.z = P.SHAFT.z + dz / r * 1.15; } inp.grab = false; }
      if (H.y === H.goal || abs(H.goal - H.y) < 1e-4) { H.y = H.goal; H.goal = null; H.v = 0; sfx('doorOpen', 0.6); }
    }
    // поезд: сначала запоминаем, где герой в вагоне, потом едем и переносим его вместе с вагоном
    const rode = tr.driving || !this.player.swimming ? tr.on(p, hold && !this.player.grounded, this.player.grounded || hold ? null : tr.aboard) : null, yaw = rode?.c.yaw ?? 0;
    const far = this.trainFar(); tr.quiet = far > 90;
    const moved = tr.step(dt, tr.driving ? inp.my : 0, !!rode);
    tr.aboard = rode?.c || null;
    if (rode) {
      const c = rode.c, at = tr.driving && c.id === 'loco' ? DRIVE : [rode.x, rode.h, rode.z];
      if (moved || tr.driving) {
        const q = tr.world(c, at[0], at[1], at[2]), pl = this.player, ox = q[0] - p.x, oy = q[1] - p.y, oz = q[2] - p.z;
        let d = c.yaw - yaw; if (d > PI) d -= 2 * PI; if (d < -PI) d += 2 * PI;
        p.set(q[0], q[1], q[2]); pl.viewPos.x += ox; pl.viewPos.y += oy; pl.viewPos.z += oz; pl.fallTop += oy; pl.facing += d; this.turn = d;
        for (const v of [pl.safe, pl.free]) if (abs(v.x - p.x + ox) < 60) { v.x += ox; v.y += oy; v.z += oz; }
      }
      if (tr.driving) {
        this.player.facing = c.yaw + PI; this.player.vel.set(0, 0, 0); this.player.fallTop = p.y;
        inp.mx = inp.my = 0; inp.jump = inp.grab = false;
      }
    } else if (tr.driving) this.leaveCab();
    if (moved) {
      if (!rode && tr.shove(p)) this.player.vel.x = this.player.vel.z = 0;
      if ((this.tick += abs(moved)) > 5.2) { this.tick = 0; const k = max(0, 1 - far / 45) * min(1, 0.35 + abs(tr.v) / 14); if (k > 0.03) sfx('barrel', 0.2 * k); }
      for (const b of this.crowd?.() || []) if (!tr.on(b.pos, false)) tr.shove(b.pos);   // боты на рельсах тоже отходят к стене
      this.moving = true;
    } else if (this.moving) { this.moving = false; if (far < 50) sfx('doorOpen', 0.5); this.saveTrain(); }
  }
  saveTrain() { if (this.state.train !== this.train.s) { this.state.train = +this.train.s.toFixed(2); this.save?.(); } }
  trainFar() { const p = this.player.pos; return min(...this.train.cars.map((c) => max(0, hypot(c.x - p.x, c.y - p.y, c.z - p.z) - c.half))); }
  onHoist(up = 0.4) { const p = this.player.pos; return hypot(p.x - P.SHAFT.x, p.z - P.SHAFT.z) < 1.6 && abs(p.y - this.hoist.y) < up; }
  sendHoist(up) { this.hoist.goal = up ? P.CAGE.y1 : P.CAGE.y0; this.hoist.v = 0; this.state.hoist = !!up; sfx('gate', 0.5); }
  // Герой ушёл от пульта или его унесло: поезд сам дотягивает до ближайшей остановки
  leaveCab() { const tr = this.train; tr.driving = false; if (abs(tr.v) > 0.4) tr.call(tr.next(Math.sign(tr.v))); else tr.v = 0; }

  // ---------- что рядом ----------
  find() {
    const p = this.player.pos, tr = this.train, H = this.hoist;
    if (tr.driving) return { type: 'leaveCab', icon: '✋', hint: 'Стик — вперёд и назад · кнопка — отойти' };
    if (tr.aboard?.id === 'loco') { const [x, z] = tr.local(tr.cars[0], p.x, p.z); if (z < -6.5 && abs(x) < 1.4) return { type: 'drive', icon: '⚙️', hint: 'Вести поезд' }; }
    if (tr.aboard) return null;
    if (H.goal === null) {
      const up = H.y > P.Y0 + 4, r = hypot(p.x - P.SHAFT.x, p.z - P.SHAFT.z);
      if (this.onHoist() && r < 1.5) return { type: 'hoist', up: !up, icon: '⚙️', hint: up ? 'Спуститься' : 'Подняться' };
      const top = p.y > P.YUP - 0.6 && p.y < P.YUP + 1, low = abs(p.y - P.Y0) < 0.8;
      if ((top && !up && r < 5.3 && r > 1.4 && abs(p.x - P.SHAFT.x) < 1.2 && p.z < P.SHAFT.z) || (low && up && r < 2.7)) return { type: 'hoist', up: top, icon: '🔔', hint: 'Позвать клеть' };
    }
    for (const b of BELLS) if (hypot(b.p[0] - p.x, b.p[1] - p.z) < 1.7 && abs(b.y - p.y) < 1.5) {
      if (tr.goal !== null || abs(tr.s - b.s) < 1) return null;
      return { type: 'bell', s: b.s, icon: '🔔', hint: 'Позвать поезд' };
    }
    return null;
  }
  act(g) {
    if (g.type === 'drive') { this.train.driving = true; sfx('gate', 0.6); }
    else if (g.type === 'leaveCab') { this.leaveCab(); sfx('doorClose', 0.5); }
    else if (g.type === 'hoist') this.sendHoist(g.up);
    else if (g.type === 'bell') { this.train.call(g.s); sfx('chest', 0.8); }
    else return false;
    return true;
  }

  // ---------- каждый кадр ----------
  // Видно только то, что можно увидеть с этого места
  draw(dt, c) {
    this.t += dt;
    if (!this.begun && (caveBounds() || this.here)) this.start();
    const deep = c.y < -205 && c.y > -262, line = deep && P.nearLine(c.x, c.z), inRooms = deep && c.x > P.HALL.x - 13.8 && c.x < 174 && c.z > -80 && c.z < 3, onLine = line && !inRooms && abs(line.w) < 5 && abs(line.y + 3 - c.y) < 6;
    const show = (id, v) => { const g = this.parts.get(id); if (g) g.visible = v; };
    const hall = inRooms && c.x < P.HALL.x + 13.6, sx = c.x - P.SHAFT.x, up = c.y > P.YUP - 0.5;
    const s = onLine ? line.s : hall ? (c.z > P.HALL.z ? P.HALL_S.a + 1 : P.HALL_S.b - 1) : null;
    const gate = P.GATES.map((g) => deep && hypot(c.x - g.x, c.y - g.y, c.z - g.z) < 75);
    const near = (a, b, r) => s !== null && b > s - r && a < s + r, hallNear = hall || near(P.HALL_S.a, P.HALL_S.b, 95);
    const axis = abs(c.z - P.SHAFT.z) < 6 || (sx < 9 && sx > -9);
    show('hall', hallNear || (inRooms && !up && c.x < 156 && axis)); show('shaft', inRooms && (!hall || c.z > -45)); show('depot', inRooms && !up && (sx > 0 || abs(c.z - P.SHAFT.z) < 4));
    show('living', inRooms && !hall && sx < 9 && c.y > P.YUP - 3); show('nook', inRooms && !hall && sx < 9 && c.y < P.YUP); show('hoist', inRooms && sx < 24); show('hoistRope', inRooms && !hall);
    for (const t of TUBES) show(t.id, near(t.a, t.b, 120) || (gate[0] && t.a < 60) || (gate[1] && t.b > P.LINE.length - 60));
    show('gate0', gate[0] || near(P.GATE_W.s, P.GATE_W.s, 110)); show('gate1', gate[1] || near(P.GATE_E.s, P.GATE_E.s, 110));
    if (this.bells) this.bells.forEach((m, i) => { m.visible = this.parts.get(i ? 'gate' + (i - 1) : 'hall')?.visible || false; });
    this.rooms = inRooms || onLine; this.seen = this.rooms || gate[0] || gate[1]; this.byGate = P.GATES.some((g) => hypot(c.x - g.x, c.y - g.y, c.z - g.z) < 90);
    // поезд
    const tr = this.train, sway = abs(tr.v) > 0.3 ? min(1, abs(tr.v) / 9) : 0;
    let any = false;
    tr.cars.forEach((q, i) => {
      const g = this.cars[i]; if (!g) return;
      const d = hypot(c.x - q.x, c.y - q.y, c.z - q.z); g.visible = this.seen && d < 135 && !(inRooms && !hall && (up || !axis)); if (!g.visible) return; any = true;
      g.position.set(q.x, q.y + sway * 0.014 * sin(this.t * 23 + i * 2), q.z); g.rotation.set(q.tilt, q.yaw, sway * 0.006 * sin(this.t * 9 + i * 1.7), 'YXZ');
      for (const st of g.userData.steps || []) st.visible = !tr.atHall && abs(tr.v) < 2;
    });
    const L = tr.cars[0], fx = -L.k, fz = -L.c, nose = tr.world(L, 0, 4.35, -12.55), lit = any && this.cars[0]?.visible;
    this.beam.visible = !!lit; BEAM.uBeam.value.set(nose[0], nose[1], nose[2], this.seen ? 1.5 : 0); BEAM.uBeamD.value.set(fx, -0.1, fz).normalize();
    if (lit) { this.beam.position.set(...nose); this.beam.rotation.set(-(L.tilt - 0.1), L.yaw + PI, 0, 'YXZ'); }
    // клеть
    const h = this.parts.get('hoist'), rope = this.parts.get('hoistRope');
    if (h) { h.position.set(P.SHAFT.x, this.hoist.y, P.SHAFT.z); rope?.position.set(P.SHAFT.x, this.hoist.y + 4.3, P.SHAFT.z); rope && (rope.scale.y = max(0.1, P.Y0 + 19 - this.hoist.y - 4.3)); }
    // огоньки, что едут вместе с поездом и клетью
    if (!this.lamps && this.deep._gl?.length) { this.lamps = [[1, 0.74, 0.46], [1, 0.62, 0.3], [1, 0.62, 0.3], [1, 0.62, 0.3], [1, 0.62, 0.3]].map((col, i) => ({ o: { x: 0, z: 0, state: 'idle' }, y: -1e4, r: i ? 6 : 11, k: i ? 0.4 : 0.55, ph: i, col })); this.deep._gl.push(...this.lamps); }
    if (this.lamps) [nose, tr.world(L, 0, 4, -6), tr.world(tr.cars[1], 0, 3.6, 0), tr.world(tr.cars[2], 0, 3.6, -1), [P.SHAFT.x, this.hoist.y + 2.6, P.SHAFT.z]].forEach((q, i) => { const l = this.lamps[i]; l.o.x = q[0]; l.y = q[1]; l.o.z = q[2]; });
  }
}
