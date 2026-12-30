// Рейды ботов: задира или одиночка присматривает чужой дом, ищет самую дешёвую дорогу к сундуку (двери слабее стен,
// камень топором не взять), зовёт своих и ломает по тем же правилам, что и игрок. Хозяева сбегаются защищать, потом чинят.
import * as B from '../build/engine.js';
import { uwGround, uwInside } from '../underworld.js';
import { ITEMS } from '../inventory.js';
import { sight } from './fight.js';
import { RULES } from '../world.js';
import { radius } from '../build/fire.js';
import { SWING } from '../player.js';
import { STUDIES, WEB, opened, reachable } from '../workshop.js';

const MIN = 60000, TOOL = 'axe';
const HERO_FIRST = 10 * MIN, HERO_NEXT = 40 * MIN;   // дом игрока: не раньше чем через столько после входа и не чаще
const LONG = 7 * MIN;        // дольше рейд не тянут
const HARD = 420;            // столько ударов уже не по зубам
const POOR = 20;             // беднее — не стоит возни, вещей
const SACK = 5;              // сколько стопок уносит один
const PARTY = 3;
const BANG = 35;             // заряд «стоит» столько ударов: взрывчатку берегут, но дверь взорвать быстрее, чем рубить
const HIDE = 7.5;            // ближе к горящему заряду не стоят, м
const HOLD = 60000;          // пока дом ломают, хозяева не строят
const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const still = { mx: 0, my: 0, jump: false, grab: false, sprint: false, why: 'сторожит' };

// Сколько ударов топором, чтобы пройти сквозь стену между клетками (0 — открыто, Infinity — никак)
export function barrier(w, who) {
  if (!w) return 0;
  const blows = (part) => { const d = B.hitDamage(w, part, TOOL); return d ? Math.ceil(B.partHp(w, part) / d) : Infinity; };
  if (w.t === 'arch' && !w.door) return 0;
  if (w.t === 'doorway' || w.t === 'arch') return !w.door || w.door.open || B.canOpen(who, w) ? 0 : blows('door');
  return (w.bars ? blows('bars') : 0) + blows('body');
}
// Сколько зарядов нужно на то же самое
export function charges(w, who) {
  const cut = barrier(w, who);
  if (!cut) return 0;
  const n = (part) => Math.ceil(B.partHp(w, part) / RULES.bomb.main);
  return w.door ? n('door') : (w.bars ? 1 : 0) + n('body');
}
// Дорога к сундуку в доме из деталей all: { hits, out: где стоять снаружи, steps: [{ at: середина стены, from, to, boom: взрывать ли }] } или null.
// have — сколько зарядов у отряда: не хватает на всю дорогу — ищем ту, где справится топор.
// ground(x, z) — земля снаружи, null — туда не подойти
export function breach(all, box, who, ground, have = 0) {
  const cells = all.filter((p) => B.isFnd(p.t) && flat(p, box) < 30), walls = all.filter((p) => B.isWall(p.t));
  const inside = (c, p) => B.inCell(c, p.x, p.z) && Math.abs(p.y - c.y) < 0.6;
  const goal = cells.find((c) => inside(c, box));
  if (!goal) return null;
  // от сундука наружу: ближайшая клетка, пока не выйдем из дома
  const cost = new Map([[goal, 0]]), next = new Map(), done = new Set();
  let best = null;
  for (;;) {
    let c = null;
    for (const [q, v] of cost) if (!done.has(q) && v < Infinity && (!c || v < cost.get(c))) c = q;
    if (!c || (best && cost.get(c) >= best.hits)) break;
    done.add(c);
    const mess = all.some((p) => (p.t === 'heart' || B.isStairs(p.t)) && inside(c, p)) ? 80 : 0;   // мебель на дороге
    for (const e of B.edges(c)) {
      const far = { x: e.x * 2 - c.x, z: e.z * 2 - c.z }, w = walls.find((q) => Math.abs(q.y - c.y) < 0.3 && flat(q, e) < 0.3), cut = barrier(w, who), n0 = have && cut ? charges(w, who) : 0;
      const boom = n0 > 0 && n0 <= have && n0 * BANG < cut ? n0 : 0, v = cost.get(c) + mess + 1 + (boom ? boom * BANG : cut);
      const n = cells.find((q) => q !== c && Math.abs(q.y - c.y) < 0.4 && B.edgeOf(q, e.x, e.z)), at = [e.x, c.y, e.z];
      if (n) { if (v < (cost.get(n) ?? Infinity)) { cost.set(n, v); next.set(n, { at, to: c, boom }); } continue; }
      if (cells.some((q) => Math.hypot(q.x - far.x, q.z - far.z) < 1.6) || !(v < (best?.hits ?? Infinity))) continue;
      const x = e.x + (e.x - c.x) * 1.15, z = e.z + (e.z - c.z) * 1.15, y = ground(x, z);
      if (y === null || c.y - y > 2.3 || c.y - y < -1) continue;
      best = { hits: v, out: [x, y, z], first: { at, to: c, boom } };
    }
  }
  if (!best) return null;
  const steps = [];
  let from = best.out;
  for (let s = best.first; s; s = next.get(s.to)) { const to = [s.to.x, s.to.y, s.to.z]; steps.push({ at: s.at, from, to, boom: s.boom }); from = to; }
  if (steps.reduce((n, s) => n + s.boom, 0) > have) {
    // на такую дорогу зарядов мало: идём там, где справится топор, а заряды тратим на первые двери
    const P = breach(all, box, who, ground, 0);
    for (const q of P?.steps || []) {
      const w = walls.find((o) => Math.abs(o.y - q.at[1]) < 0.3 && Math.hypot(o.x - q.at[0], o.z - q.at[2]) < 0.3), n = charges(w, who);
      if (n === 1 && have > 0) { q.boom = 1; have--; P.hits -= barrier(w, who) - BANG; }
    }
    return P;
  }
  return { hits: best.hits, out: best.out, steps };
}

export const Raids = {
  // чей дом: { id, name, boxes } — соседа или игрока
  victims(b) {
    const list = this.bases.filter((H) => !this.friends(b, H.mates[0])).map((H) => ({ id: H.id, name: H.name, H }));
    if (this.world.now() > this.heroRaid && !this.hero.dead()) list.push({ id: this.world.me, name: 'твой дом', me: true });
    return list;
  },
  wealth(o) { return o.slots.reduce((n, s) => n + (s?.n || 0), 0); },
  // самый выгодный сундук и дорога к нему
  prize(b, id, have = b.inv.charge || 0) {
    const all = this.pieces().filter((p) => p.by === id), ground = (x, z) => this.land(null, x, z);
    let best = null;
    for (const o of this.world.auth.camp.objects) {
      if (o.kind !== 'stash' || o.by !== id || !uwInside(o.x, o.z, o.y + 1) || !this.wealth(o)) continue;
      let P = breach(all, o, b.home.id, ground, have);
      if (!P) { const y = ground(o.x + 1.2, o.z); if (all.some((p) => B.isFnd(p.t) && flat(p, o) < 2.2) || y === null || Math.abs(y - o.y) > 1) continue; P = { hits: 0, out: [o.x + 1.2, y, o.z], steps: [] }; }
      const gain = Math.min(300, this.wealth(o)) / (P.hits / 2 + 60);
      if (P.hits < HARD && (!best || gain > best.gain)) best = { ...P, box: o, gain, loot: this.wealth(o) };
    }
    return best;
  },
  banded() { return this.list.some((c) => c.band); },
  mayScout(b) { return this.raids && b.T.raid && this.world.now() > b.raidAt && b.hp > 80 && !b.war && !this.banded() && this.steady(b) && uwInside(b.av.pos.x, b.av.pos.z, b.av.pos.y + 1); },
  // Присмотреть дом: подойти, осмотреться, решить
  *scout(b) {
    const now = this.world.now();
    b.raidAt = now + (14 + this.rnd() * 10) * MIN / b.T.raid;
    let best = null, top = 0;
    for (const v of this.victims(b)) {
      const P = this.prize(b, v.id), angry = v.me ? b.grudge > now : b.foeId === v.id, s = P && P.loot >= POOR ? P.gain * (0.6 + this.rnd() * 0.8) * (angry ? 3 : 1) : 0;
      if (s > top) { top = s; best = { ...v, P }; }
    }
    if (!best) return;
    const { box } = best.P, p = b.av.pos, a = Math.atan2(p.z - box.z, p.x - box.x);
    b.busy = true; b.av.held = b.arms; b.doing = 'изучает чужой дом: ' + best.name;
    // в горах в семнадцати метрах от дома может быть обрыв: тогда смотрит от самого входа
    const [x, z] = [box.x + Math.cos(a) * 17, box.z + Math.sin(a) * 17], open = Math.abs(this.nav.height(this.nav.cell(x, z)) - box.y) < 6;
    if (!(yield* this.go(b, open ? x : best.P.out[0], open ? z : best.P.out[2], open ? 5 : 7))) return;
    this.face(b, box);
    yield* this.wait(5 + this.rnd() * 4, 'осматривается');
    if (b.hp <= 0 || this.banded()) return;
    const P = this.prize(b, best.id);
    if (!P || P.loot < POOR) { b.doing = 'дом не по зубам'; yield* this.wait(2, 'осматривается'); return; }
    this.muster(b, best);
  },
  // Позвать своих и начать
  muster(b, { id, name, me = false }) {
    const now = this.world.now(), R = { id, name, me, until: now + LONG, wait: 0, done: false, taken: 0 };
    b.band = R;
    const pals = this.list.filter((m) => m !== b && this.friends(m, b) && m.T.brave > 0 && m.hp > 70 && !m.war && !m.indoor && this.steady(m) && uwInside(m.av.pos.x, m.av.pos.z, m.av.pos.y + 1) && flat(m.av.pos, b.av.pos) < 160)
      .sort((p, q) => flat(p.av.pos, b.av.pos) - flat(q.av.pos, b.av.pos)).slice(0, (this.clan ? this.clan.party : PARTY) - 1);
    for (const m of pals) { m.band = R; this.quit(m, this.wait(0.1)); }
    if (me) { this.heroRaid = now + (this.clan?.next || HERO_NEXT); this.say(`💥 ${b.name}${pals.length ? ` и ещё ${pals.length}` : ''} идёт грабить твой дом!`); }
    return R;
  },
  party(R) { return this.list.filter((c) => c.band === R); },
  // Рейд одного из отряда. После драки жизнь бота возвращается сюда же, и дорога считается заново
  *raid(b) {
    const R = b.band, p = b.av.pos, over = () => R.done || this.world.now() > R.until || b.hp < 45;
    b.busy = true; b.av.held = TOOL;
    try {
      if (over()) return;
      const P = this.prize(b, R.id, this.party(R).reduce((n, m) => n + (m.inv.charge || 0), 0));
      if (!P) { R.done = true; return; }
      b.doing = 'идёт в рейд: ' + R.name;
      // уже внутри — продолжает с той комнаты, где стоит
      let k = P.steps.findLastIndex((s) => Math.hypot(s.to[0] - p.x, s.to[2] - p.z) < 1.6 && Math.abs(s.to[1] - p.y) < 0.8) + 1;
      if (!k) {
        if (!(yield* this.go(b, P.out[0], P.out[2], 1.6))) { this.diary.note('raid', b, p, 'не дошёл до дома: ' + R.name); return; }
        // ждёт отставших
        R.wait ||= this.world.now() + 25000;
        while (!over() && this.world.now() < R.wait && this.party(R).some((m) => flat(m.av.pos, p) > 14)) yield* this.wait(0.5, 'ждёт своих');
      }
      b.indoor = true;
      const n = this.party(R).indexOf(b);
      if (n > 1 && P.steps.length) yield* this.guard(b, R, P, over);
      else {
        let ok = true;
        for (; ok && k < P.steps.length; k++) ok = !over() && (yield* this.smash(b, R, P, k, n, over)) && (yield* this.trek(b, [P.steps[k].at, P.steps[k].to], true));
        if (ok && b.hp > 0) yield* this.rob(b, R, P.box);
        else if (!over() && b.hp > 0) this.diary.note('raid', b, p, 'не прошёл внутрь: ' + R.name);
      }
      if (b.hp <= 0) return;
      // обратно тем же путём
      const back = P.steps.filter((s) => Math.hypot(s.to[0] - P.out[0], s.to[2] - P.out[2]) < Math.hypot(p.x - P.out[0], p.z - P.out[2]) + 1).reverse().flatMap((s) => [s.to, s.at]);
      if (back.length && Math.abs(p.y - back[0][1]) < 0.8 && n < 2) yield* this.trek(b, [...back, P.out], true);
      b.doing = 'уносит добычу';
    } finally { b.indoor = false; b.band = null; }
    if (b.hp > 0 && uwInside(p.x, p.z, p.y + 1)) { const [x, , z] = this.porch(b); yield* this.go(b, x, z, 2.5); }
  },
  // Сломать то, что стоит на дороге (открытое — просто пройти)
  *smash(b, R, P, k, n, over) {
    const s = P.steps[k], { at, from } = s, l = Math.hypot(at[0] - from[0], at[2] - from[2]) || 1, dx = (at[0] - from[0]) / l, dz = (at[2] - from[2]) / l, side = n ? 0.75 : this.party(R).length > 1 ? -0.55 : 0;
    const find = () => this.pieces().find((w) => w.by === R.id && B.isWall(w.t) && Math.abs(w.y - at[1]) < 0.3 && Math.hypot(w.x - at[0], w.z - at[2]) < 0.3);
    let w = find(), tries = 0, told = false;
    while ((w = find()) && barrier(w, b.home.id)) {
      if (over() || b.hp <= 0) return false;
      if (this.fuse(b.av.pos)) { yield* this.hide(b, P, k); continue; }
      const lit = () => this.blaze({ x: at[0], y: from[1], z: at[2] }, 1);
      if (lit()) { yield* this.hide(b, P, k, () => !over() && lit(), true); continue; }
      const sapper = s.boom && this.party(R).find((m) => m.inv.charge);
      if (sapper && sapper !== b) { yield* this.hide(b, P, k, () => !over() && sapper.band === R && sapper.inv.charge && barrier(find(), b.home.id)); continue; }
      if (!sapper && barrier(w, b.home.id) === Infinity) return false;
      const x = at[0] - dx * 1.15 - dz * side, z = at[2] - dz * 1.15 + dx * side;
      if (Math.hypot(x - b.av.pos.x, z - b.av.pos.z) > 0.9) {
        const ok = yield* this.trek(b, [[x, from[1], z]], true);
        if (!ok && Math.hypot(at[0] - b.av.pos.x, at[2] - b.av.pos.z) > 2.6 && ++tries > 3) return false;
      }
      if (sapper) {
        b.doing = 'закладывает взрывчатку: ' + R.name; b.av.held = null; this.face(b, w);
        yield* this.wait(1.2, 'закладывает заряд');
        if (b.hp <= 0 || over()) return false;
        if (!this.act(b, { type: 'bomb', x: at[0] - dx * 0.5, y: b.av.pos.y, z: at[2] - dz * 0.5 })) return false;
        b.blasts = (b.blasts || 0) + 1;
        if (R.me) this.say(`💣 ${b.name} заложил взрывчатку у твоего дома! Отойди`);
        yield* this.hide(b, P, k);
        continue;
      }
      // дерево сперва поджигает: пока горит, ждёт в стороне, остальное дорубит
      if (b.inv.molotov > 0 && barrier(w, b.home.id) > 40) {
        if (R.me && !R.lit) { R.lit = true; this.say(`⚠️ ${b.name} поджигает твой дом!`); }
        yield* this.torch(b, w, from[1], dx, dz);
        told = false;
        continue;
      }
      const part = B.weakPart(w), id = w.id;
      b.doing = `ломает ${part === 'door' ? (B.isGate(w) ? 'ворота' : 'дверь') : part === 'bars' ? 'решётку' : 'стену'}: ${R.name}`;
      if (!told) { told = true; b.av.held = TOOL; }
      yield* this.swing(b, TOOL, w, 1, () => { if (b.hp > 0 && this.pieces().some((q) => q.id === id)) this.act(b, { type: 'bHit', id, tool: TOOL }); });
    }
    // незапертую дверь открывает рукой
    if (w?.door && !w.door.open) { this.act(b, { type: 'bDoor', id: w.id }); yield* this.wait(0.35); }
    return b.hp > 0;
  },
  // Горящий заряд рядом с точкой p
  fuse(p) { return this.world.auth.bombs.find((q) => Math.hypot(q.x - p.x, q.z - p.z) < HIDE - 0.5 && Math.abs(q.y - p.y) < 6); },
  // Огонь, в котором бот стоит или вот-вот окажется
  blaze(p, pad = 0.8) { const now = this.world.now(); return this.world.auth.fires.find((f) => f.until > now && Math.abs(f.y - p.y) < 2 && Math.hypot(f.x - p.x, f.z - p.z) < radius(f, now) + pad); },
  danger(p) { return this.fuse(p) || this.blaze(p); },
  // Отбежать от заряда на улицу тем же путём, переждать взрыв (и пока wait() велит) и вернуться
  *hide(b, P, k, wait = () => false, fire = false) {
    const [x, , z] = P.out, s = P.steps[0], l = Math.hypot(x - s.at[0], z - s.at[2]) || 1, p = b.av.pos;
    const what = fire ? 'ждёт, пока догорит' : 'ждёт взрыва';
    b.doing = fire ? 'отбегает от огня' : 'отбегает от взрывчатки'; b.av.held = b.arms;
    const back = P.steps.slice(0, k).reverse().flatMap((q) => [q.to, q.at]);
    if (back.length) yield* this.trek(b, [...back, P.out], true);
    b.indoor = false;
    if (b.hp > 0) yield* this.walk(b, x + (x - s.at[0]) / l * HIDE, z + (z - s.at[2]) / l * HIDE, 1.5);
    b.doing = what;
    const burning = () => this.world.auth.bombs.some((q) => Math.hypot(q.x - s.at[0], q.z - s.at[2]) < 14);
    for (let t = 0; b.hp > 0 && t < 40 && (burning() || wait()); t++) { this.face(b, { x: s.at[0], z: s.at[2] }); yield* this.wait(0.5, what); }
    if (b.hp <= 0) return;
    yield* this.wait(0.6, what);
    if (Math.hypot(P.out[0] - p.x, P.out[2] - p.z) > 1.6) yield* this.walk(b, P.out[0], P.out[2], 1.4);
    b.indoor = true;
    if (k && b.hp > 0) yield* this.trek(b, P.steps.slice(0, k).flatMap((q) => [q.at, q.to]), true);
  },
  // Увидел чужой горящий заряд — прочь от него
  *dodge(b, q, what = 'взрывчатки', rest = 1.5) {
    b.busy = true; b.doing = 'убегает от ' + what;
    for (let t = 0, bad = 0; t < 6 && b.hp > 0 && this.danger(b.av.pos); t += 1 / 30) if (!(yield* this.toward(b, q, true, true)) && ++bad > 20) return false;
    // к горящему заряду не возвращается, пока не рванёт
    for (let t = 0; t < 8 && b.hp > 0 && this.world.auth.bombs.some((o) => Math.hypot(o.x - b.av.pos.x, o.z - b.av.pos.z) < HIDE * 2); t += 1 / 30) yield* this.wait(1 / 30, 'ждёт взрыва');
    yield* this.wait(rest, 'осматривается');
    return true;
  },
  // Молотов: топливо из синих кристаллов и хлопок. false — пока не из чего
  *cook(b) {
    const { cotton, dust } = RULES.recipes.molotov.cost;
    if ((b.inv.molotov || 0) >= 2 || this.total(b, 'dust') < dust || b.away > this.world.now() || (b.archer && !b.inv.crossbow)) return false;
    if (!this.knows(b, 'molotov')) return yield* this.learn(b, 'molotov');
    if (this.total(b, 'cotton') < cotton) return this.rnd() < 0.5 && (yield* this.pluck(b));
    return yield* this.produce(b, 'molotov');
  },
  // Бросить молотов под стену w, у которой стоит. dx, dz — куда смотрит
  *torch(b, w, y, dx, dz) {
    b.doing = 'бросает молотов'; b.av.held = 'molotov'; this.face(b, w);
    yield* this.wait(0.5, 'бросает молотов');
    b.av.swingT = SWING;
    yield* this.wait(SWING * 0.42, 'бросает молотов');
    if (b.hp <= 0 || !b.inv.molotov) return;
    b.inv.molotov--; b.burns = (b.burns || 0) + 1;
    this.send(b, { type: 'fire', kind: 'molotov', x: w.x - dx * 0.4, y, z: w.z - dz * 0.4 });
  },
  // Сложные вещи изучают один раз всем домом, за те же Глуб и в том же порядке, что и игрок
  knows(b, id) { return opened(id, b.home.known); },
  // false — Глуб мало, пока занимается другим
  *learn(b, goal) {
    const H = b.home, id = reachable(goal, H.known) ? goal : WEB[goal].from[0], cost = STUDIES[id].cost, name = RULES.recipes[id].name.toLowerCase();
    const poor = () => Object.keys(cost).some((i) => (b.inv[i] || 0) < cost[i]);
    if (Object.keys(cost).some((i) => this.total(b, i) < cost[i])) return false;
    if (poor() && (b.away > this.world.now() || !(yield* this.fetch(b, cost)))) return false;
    if (poor() || b.hp <= 0) return true;
    b.busy = true; b.doing = 'изучает: ' + name;
    yield* this.wait(4, 'изучает: ' + name);
    if (poor() || b.hp <= 0 || this.knows(b, id)) return true;
    for (const i in cost) b.inv[i] -= cost[i];
    H.known.push(id);
    return true;
  },
  // Сделать заряд: пыль и Глубы копят в сундуке. false — пока не из чего
  *brew(b) {
    if ((b.inv.charge || 0) >= 2) return false;
    if (!this.knows(b, 'charge')) return yield* this.learn(b, 'charge');
    const cost = RULES.recipes.charge.cost, short = () => Object.keys(cost).some((id) => (b.inv[id] || 0) < cost[id]);
    const lack = Object.keys(cost).filter((id) => this.total(b, id) < cost[id]);
    if (lack.length) return lack[0] === 'metal' && (yield* this.ore(b, cost.metal));   // остальное уже есть — за рудой
    if (short() && (b.away > this.world.now() || !(yield* this.fetch(b, cost)))) return false;
    if (short() || b.hp <= 0) return true;
    b.busy = true; b.doing = 'делает взрывчатку'; b.av.held = 'hammer';
    yield* this.wait(4, 'делает взрывчатку');
    if (short() || b.hp <= 0) return true;
    for (const id in cost) b.inv[id] -= cost[id];
    b.inv.charge = (b.inv.charge || 0) + 1;
    return true;
  },
  // Обчистить сундук
  *rob(b, R, box) {
    b.doing = 'грабит сундук: ' + R.name;
    this.face(b, box);
    yield* this.wait(1, 'роется в сундуке');
    if (Math.hypot(box.x - b.av.pos.x, box.z - b.av.pos.z) > 3.2) { this.diary.note('raid', b, b.av.pos, 'не достал до сундука'); return; }
    for (let k = 0; k < SACK && b.hp > 0; k++) {
      const o = this.world.auth.camp.objects.find((q) => q.id === box.id), i = o ? o.slots.findIndex((s) => s && Object.hasOwn(ITEMS, s.id)) : -1;
      if (i < 0) break;
      const { id, n } = o.slots[i];
      this.camp(b, { op: 'take', id: o.id, list: [{ i, item: id, n, to: -1 }] });
      R.taken += n; b.stolen = (b.stolen || 0) + n;
      yield* this.wait(0.6, 'роется в сундуке');
    }
    if (R.me && R.taken && !R.told) { R.told = true; this.say(`🎒 ${b.name} уносит вещи из твоего сундука! Догони и отбери`); }
    // последний из тех, кто был внутри, снимает сторожа
    if (!this.party(R).some((m, i) => m !== b && i < 2 && m.indoor)) R.done = true;
  },
  // Третий сторожит снаружи
  *guard(b, R, P, over) {
    const [x, , z] = P.out, s = P.steps[0].at, l = Math.hypot(x - s[0], z - s[2]) || 1;
    b.indoor = false;
    yield* this.walk(b, x + (x - s[0]) / l * 2.5, z + (z - s[2]) / l * 2.5, 1.5);
    b.doing = 'сторожит рейд: ' + R.name; b.av.held = b.arms;
    for (let t = 0; !over() && b.hp > 0 && this.party(R).length > 1; t += 1 / 30) { if (t % 4 < 0.02) this.face(b, { x: b.av.pos.x + this.rnd() - 0.5, z: b.av.pos.z + this.rnd() - 0.5 }); yield still; }
  },
  // Дом H ломает или грабит foe (бот или this.hero): свои бегут защищать
  siege(H, foe) {
    const now = this.world.now(), p = foe.av.pos;
    if (this.clan?.down) return;
    H.pause = Math.max(H.pause, now + HOLD);
    if (H.siegeAt > now) return;
    H.siegeAt = now + 5000;
    for (const m of this.list) {
      if (m === foe || !this.friends(m, H.mates[0]) || (foe !== this.hero && this.friends(m, foe))) continue;
      if (this.clan && foe === this.hero && this.crowd() > this.clan.crowd) break;
      const own = m.home === H, d = flat(m.av.pos, p);
      if (own) { if (foe === this.hero) m.grudge = now + 5 * MIN; else m.foeId = foe.home.id; }
      if (m.war || m.band || m.hp < 45 || !(m.T.brave > 0) || !this.steady(m) || !uwInside(m.av.pos.x, m.av.pos.z, m.av.pos.y + 1) || d > (own ? 120 : 45)) continue;
      if (m.indoor && !(d < 4 && sight(m.av.pos, p))) continue;   // сидит за дверью: выйдет, когда доломают
      this.quit(m, this.defend(m, foe, H), { foe, run: false });
    }
  },
  *defend(b, foe, H) {
    b.busy = true; b.av.held = b.arms; b.doing = 'бежит защищать дом: ' + foe.name;
    const p = b.av.pos, q = foe.av.pos;
    for (let n = 0; n < 4 && flat(p, q) > 9 && !this.over(foe) && flat(q, H.spot) < 30; n++) if (!(yield* this.walk(b, q.x, q.z, 5))) break;
    if (!this.over(foe) && b.hp > 0 && flat(p, q) < 14) yield* this.fight(b, foe);
  },
  // Починить побитое. false — нечего или не на что
  *mend(b) {
    const H = b.home, now = this.world.now();
    if (b.mendAt > now || H.pause > now || H.builder) return false;
    const w = this.near(b).find((q) => q.by === H.id && q.hp && !B.calmLeft(q, now));
    if (!w) return false;
    const cost = B.repairCost(w), lack = Object.keys(cost).filter((id) => (b.inv[id] || 0) < cost[id]);
    b.mendAt = now + 45000;
    if (lack.some((id) => this.total(b, id) < cost[id])) return false;
    if (lack.length && !(yield* this.fetch(b, cost))) return false;
    H.crew.set(b, null);
    try {
      b.busy = true; b.doing = 'чинит дом'; b.av.held = 'hammer';
      const [x, , z] = this.porch(b);
      if (flat(b.av.pos, w) > 5.5) { const l = flat(w, b.spot) || 1, k = (l + 4) / l; if (!(yield* this.go(b, ...(l > 0.5 && (!b.home.yard || H.big) ? [b.spot.x + (w.x - b.spot.x) * k, b.spot.z + (w.z - b.spot.z) * k] : [x, z]), 1.6))) yield* this.go(b, x, z, 2); }
      if (b.hp <= 0) return true;
      yield* this.swing(b, 'hammer', w, 2);
      if (this.pieces().some((q) => q.id === w.id && q.hp) && this.act(b, { type: 'bRepair', id: w.id })) { b.mended = (b.mended || 0) + 1; b.mendAt = 0; }
    } finally { H.crew.delete(b); }
    return true;
  },
};
Raids.HERO_FIRST = HERO_FIRST;
