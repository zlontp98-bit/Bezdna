// Спальники ботов: каждый жилец стелет свой у стены дома и возрождается на нём. Сломали — появится где-то в долине у луча.
import * as B from '../build/engine.js';
import { RULES } from '../world.js';
import { UW, uwGround, uwInside, meadow } from '../underworld.js';
import { layout } from './house.js';
import { BED_CD } from '../survival.js';
import { breach } from './raid.js';

const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const SIDE = 0.92;           // от середины комнаты до спальника у стены, м
export const ANEW = 4 * 60000;   // спальник сломали — новый стелет не сразу
const LOST = [40, 135];      // без спальника: на таком расстоянии от луча

// Места под спальники в доме: [x, y, z, yaw], лучшие первыми. Сердце — посреди комнаты T, в комнате с лестницей места нет
export function bedSpots(name, at, y, mirror) {
  const { P, cells, room, mi, mj } = layout(name, mirror), out = [], spare = [];
  const put = (i, j, dx, dz, dr) => { const [x, z] = B.rot((i - mi) * B.S + dx, (j - mj) * B.S + dz, at.r); return [at.x + x, y, at.z + z, at.r + dr]; };
  for (const c of P.yard ? 'SWDRC' : 'SWLTA') {
    const r = room(c);
    if (!r || (c === 'L' && P.upper)) continue;
    // глухие стены: наружные и без проёма
    const walls = [[1, 0], [-1, 0], [0, -1], [0, 1]].filter(([a, b]) => {
      const n = cells.find((q) => q[0] === r[0] + a && q[1] === r[1] + b);
      return n ? P.inner[[c, n[2]].sort().join('')] === '#' : !(c === 'A' && b === 1);
    });
    if (!walls.length) continue;
    const [a, b] = walls[0], lie = ([p, q], sx = 0, sz = 0) => put(r[0], r[1], p * SIDE + sx, q * SIDE + sz, p ? 0 : Math.PI / 2);
    out.push(lie([a, b]));
    const face = walls.find(([p, q]) => p === -a && q === -b), turn = walls[1];
    if (face) spare.push(lie(face)); else if (turn) spare.push(lie(turn, -a * 0.46, -b * 0.46));   // у соседней стены: отодвинут, чтобы не лечь на первый
  }
  return [...out, ...spare];
}

export const Beds = {
  own(b) { return this.world.auth.camp.objects.find((o) => o.kind === 'bedroll' && o.by === b.home.id && o.who === b.name); },
  // на базе клана спальников меньше, чем ботов: чужой спальник своего клана тоже годится, самый отдохнувший
  bed(b) { return this.own(b) || (b.home.big ? this.world.auth.camp.objects.filter((o) => o.kind === 'bedroll' && o.by === b.home.id).sort((p, q) => (p.until || 0) - (q.until || 0))[0] : undefined); },
  // свободное место дома
  berth(b) {
    const H = b.home, mine = this.world.auth.camp.objects.filter((o) => o.kind === 'bedroll' && o.by === H.id);
    return bedSpots(H.house, H.spot, this.floorOf(H), H.mirror).slice(0, H.big ? -1 : undefined).find(([x, , z]) => !mine.some((o) => Math.hypot(o.x - x, o.z - z) < 0.4));
  },
  wantsBed(b) { return !this.own(b) && !(b.bedAt > this.world.now()) && this.indoors(b).ok && !!this.berth(b); },
  // Расплатиться и постелить
  makeBed(b) {
    const cost = RULES.recipes.bedroll.cost, at = this.berth(b);
    if (!at || Object.keys(cost).some((id) => (b.inv[id] || 0) < cost[id])) return false;
    const out = this.camp(b, { op: 'place', obj: { kind: 'bedroll', x: at[0], y: at[1], z: at[2], yaw: at[3], who: b.name } });
    if (!out?.obj) return false;
    for (const id in cost) b.inv[id] -= cost[id];
    return true;
  },
  // Хочет возрождаться дома: собирает на спальник, заходит и стелет. false — сейчас не вышло
  *nest(b) {
    const cost = RULES.recipes.bedroll.cost;
    const lack = Object.keys(cost).find((id) => this.total(b, id) < cost[id]);
    if (lack) return lack === 'cotton' ? yield* this.pluck(b) : false;
    if (Object.keys(cost).some((id) => (b.inv[id] || 0) < cost[id]) && !(yield* this.fetch(b, cost))) { b.bedAt = this.world.now() + 60000; return false; }
    const at = this.berth(b);
    if (!at) return false;
    b.busy = true; b.goal = 'несёт домой спальник';
    const ok = yield* this.chamber(b, at, function* () {
      b.doing = 'стелет спальник';
      this.face(b, { x: at[0], z: at[2] });
      yield* this.wait(1.5, 'стелет спальник');
      if (b.hp > 0) this.makeBed(b);
      yield* this.wait(0.6, 'стелет спальник');
    }.bind(this));
    if (!ok) b.bedAt = this.world.now() + 120000;
    return true;
  },
  // Хлопок с куста: рвут рукой, как ягоды
  *pluck(b) {
    const now = this.world.now(), p = b.av.pos;
    let best = null, bd = 1e9;
    for (const t of this.cotton()) {
      const at = this.world.auth.picked[t.id];
      if (this.taken.has(t.id) || this.blind.get(t.id) > now || (at !== undefined && now - at < RULES.cotton.respawnMs(t.id) + 3000) || flat(t, this.player.pos) < 8) continue;
      const d = flat(t, p) + (this.bases.some((H) => !this.friends(b, H.mates[0]) && flat(H.spot, t) < 25) ? 50 : 0);
      if (d < bd) { bd = d; best = t; }
    }
    if (!best) return false;
    this.taken.set(best.id, b.id);
    b.busy = true; b.doing = 'идёт за хлопком'; b.av.held = null;
    try {
      if (!(yield* this.go(b, best.x, best.z, 1.2))) { this.blind.set(best.id, now + 600000); return true; }
      b.doing = 'собирает хлопок';
      yield* this.wait(0.8, 'собирает хлопок');
      if (b.hp > 0) this.act(b, { type: 'pick', id: best.id });
    } finally { this.taken.delete(best.id); }
    return true;
  },
  // Дорога по своему дому от входа до места at: двери свои, поэтому открыты
  hall(b, at) {
    const ground = (x, z) => this.land(b.home, x, z);
    const P = breach(this.near(b).filter((p) => p.by === b.home.id), { x: at[0], y: at[1], z: at[2] }, b.home.id, ground);
    if (!P || P.hits > 90) return null;
    for (const s of P.steps) { const l = Math.hypot(s.to[0] - s.at[0], s.to[2] - s.at[2]) || 1; s.in = s.at.map((v, i) => (i === 1 ? v : v + (s.to[i] - v) / l * 0.75)); }
    return P;
  },
  // Пройти в дверь s внутрь или наружу (back — точка по ту сторону)
  *pass(b, s, to) {
    const w = this.near(b).find((q) => q.t === 'doorway' && Math.abs(q.y - s.at[1]) < 0.3 && Math.hypot(q.x - s.at[0], q.z - s.at[2]) < 0.3);
    if (w) yield* this.door(b, w, true);
    let ok = yield* this.trek(b, [s.at, to], true);
    if (!ok && w && b.hp > 0) { yield* this.door(b, w, true); ok = yield* this.trek(b, [s.at, to], true); }   // свой закрыл дверь перед носом
    if (w) yield* this.door(b, w, false);
    return ok;
  },
  // Зайти в комнату с местом at, сделать what и выйти
  *chamber(b, at, what) {
    const H = b.home;
    if (H.guest && H.guest !== b) return false;
    const P = this.hall(b, at);
    if (!P) return false;
    H.guest = b; b.indoor = true;
    try {
      b.doing = b.goal || 'идёт домой'; b.goal = '';
      if (!(yield* this.go(b, P.out[0], P.out[2], 1.3))) return false;
      b.av.held = null;
      for (const s of P.steps) if (!(yield* this.pass(b, s, s === P.steps.at(-1) ? s.in : s.to))) { yield* this.leave(b); return false; }
      yield* what();
    } finally { if (H.guest === b) H.guest = null; b.indoor = false; b.goal = ''; }
    if (b.hp > 0) yield* this.leave(b);
    return true;
  },
  // Стоит внутри своего дома — выходит, открывая и закрывая двери. Сердце посреди комнаты обходит
  *leave(b) {
    const p = b.av.pos, P = this.hall(b, [p.x, p.y, p.z]);
    if (!P) return;
    const was = b.indoor;
    b.indoor = true;
    try {
      const h = this.near(b).find((q) => q.t === 'heart' && flat(q, p) < 2.1 && Math.abs(q.y - p.y) < 0.8), last = P.steps.at(-1);
      if (h) {
        const dx = last.in[0] - p.x, dz = last.in[2] - p.z, l = Math.hypot(dx, dz) || 1, off = ((h.x - p.x) * dz - (h.z - p.z) * dx) / l;
        if (l > 1 && Math.abs(off) < 0.85) { const k = off > 0 ? -1 : 1; yield* this.trek(b, [[h.x + dz / l * k * 1.05, p.y, h.z - dx / l * k * 1.05]], true); }
      }
      for (let k = P.steps.length - 1; k >= 0; k--) {
        const s = P.steps[k];
        if (k === P.steps.length - 1) yield* this.trek(b, [s.in], true);
        if (!(yield* this.pass(b, s, k ? P.steps[k - 1].to : P.out))) break;
      }
    } finally { b.indoor = was; }
  },
  // Возродиться: на своём спальнике, а без него — где придётся
  *rise(b) {
    const o = this.bed(b), now = this.world.now();
    if (o) {
      if (o.until > now) yield* this.wait((o.until - now) / 1000, 'лежит');   // спальник отдыхает минуту, как у игрока
      if (this.bed(b) === o) {
        this.send(b, { type: 'camp', op: 'bed', id: o.id, until: this.world.now() + BED_CD }, b.home.id);
        this.place(b, o.x, o.y, o.z);
        b.woke = 'дома';
        return true;
      }
    }
    this.place(b, ...this.wild(b));
    b.woke = 'у луча';
    return false;
  },
  // Случайная ровная точка долины, не у игрока под носом и не у чужого порога
  wild(b) {
    const hearts = this.pieces().filter((p) => p.t === 'heart');
    for (let n = 0; n < 200; n++) {
      const a = this.rnd() * Math.PI * 2, r = LOST[0] + this.rnd() * (LOST[1] - LOST[0]), x = UW.CX + r * Math.cos(a), z = UW.CZ + r * Math.sin(a), y = uwGround(x, z);
      if (y === null || !meadow(x, z) || !uwInside(x, z, y + 1) || flat(this.player.pos, { x, z }) < 25 || hearts.some((h) => flat(h, { x, z }) < 20)) continue;
      const h = this.nav.height(this.nav.cell(x, z));
      if (Math.abs(h - y) < 0.6) return [x, y, z];
    }
    return this.porch(b);
  },
};
