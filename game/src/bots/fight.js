// Драки: игрок с ботами и боты между собой. Удар проходит на середине взмаха, свои (один клан) друг друга не бьют.
// Смелые дают сдачи и зовут своих, трусливые и раненые бегут домой и запираются.
import { SWING } from '../player.js';
import { groundAt, solidObjectAt } from '../solids.js';
import { uwGround, uwInside } from '../underworld.js';
import { sfx } from '../sound.js';
import { ROUTES } from './routes.js';
import { SHOT } from './archer.js';

const DT = 1 / 30, HIT_AT = SWING * 0.42;
// чем бьют: урон игрока по боту и докуда достаёт, м
export const WEAPONS = { spear: { dmg: 22, reach: 2.9 }, axe: { dmg: 16, reach: 2.3 }, pickaxe: { dmg: 14, reach: 2.3 }, hammer: { dmg: 10, reach: 2.1 },
  // болт арбалета (crossbow.js): range — докуда хозяин игры вместе засчитывает попадание
  bolt: { dmg: 60, reach: 0, range: 150 }, boltHead: { dmg: 90, reach: 0, range: 150 },
  // горящий болт бьёт слабее, но поджигает; flame — струя огнемёта за 0.4 с (fire-arms.js)
  firebolt: { dmg: 50, reach: 0, range: 150 }, fireboltHead: { dmg: 75, reach: 0, range: 150 }, flame: { dmg: 20, reach: 0, range: 9 },
  // пуля кристального автомата (zapper.js): gap — как часто хозяин засчитывает попадания, мс; push — слабее отбрасывает
  slug: { dmg: 10, reach: 0, range: 90, gap: 110, push: 0.25 }, slugHead: { dmg: 15, reach: 0, range: 90, gap: 110, push: 0.25 } };
export const FIST = { dmg: 7, reach: 1.9 };
export const weapon = (id) => (Object.hasOwn(WEAPONS, id || '') ? WEAPONS[id] : FIST);
export const BOT_DMG = 0.65;         // бот бьёт слабее игрока тем же оружием
const PAUSE = 0.22;           // передышка игрока между взмахами, с
const CLOSE = 7;              // чужие боты ближе этого сцепятся, м
const TRUCE = 8 * 60000;      // после драки боты столько не лезут в новую
// Крадущегося героя бот не слышит, только видит: перед собой (по 60° в стороны) и вблизи
const SEE = 14, SEE_LOW = 7, SEE_CONE = 0.5, LOW = 0.6;
// дорога домой из пещеры: какой отрезок за каким
const NEXT = { 'lake>mouth': 'mouth>well', 'station>mouth': 'mouth>well', 'mouth>well': 'well>J', 'well>J': 'J>bal', 'J>bal': null };
const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
// нет ли между ними стены или закрытой двери; h — на какой высоте смотрим на b
export function sight(a, b, h = 1.1) {
  const n = Math.ceil(flat(a, b) / 0.2);
  for (let i = 1; i < n; i++) if (solidObjectAt(a.x + (b.x - a.x) * i / n, a.y + 1.1 + (b.y + h - a.y - 1.1) * i / n, a.z + (b.z - a.z) * i / n, 0, true)) return false;
  return true;
}

// Удары игрока. close — бот, до которого достаёт оружие, target — бот поблизости (кнопка уже видна)
export class Duel {
  constructor({ player, bots }) { Object.assign(this, { player, bots, cd: 0, blow: null, target: null, close: null }); }
  find(yaw) {
    const pl = this.player, p = pl.pos, dx = -Math.sin(yaw), dz = -Math.cos(yaw), R = weapon(pl.held).reach;
    this.target = this.close = null;
    if (pl.climbing || pl.swimming || pl.ride || pl.down) return;
    let bd = 6.5;
    for (const b of this.bots.list) {
      const q = b.av.pos, d = flat(p, q);
      if (b.hp <= 0 || b.gone || b.hidden || d >= bd || Math.abs(q.y - p.y) > 1.8) continue;
      if (d > 1 && ((q.x - p.x) * dx + (q.z - p.z) * dz) / d < 0.55) continue;   // не перед героем
      if (!sight(p, q)) continue;
      bd = d; this.target = b;
    }
    if (this.target && bd < R) this.close = this.target;
  }
  get hint() { const b = this.target; return `${b.name} · ${Math.max(1, Math.ceil(b.hp))}/100`; }
  update(dt, want, yaw) {
    this.find(yaw);
    this.cd -= dt;
    const pl = this.player;
    if (this.blow && (this.blow.at -= dt) <= 0) {
      const { b, W } = this.blow;
      this.blow = null;
      const d = flat(pl.pos, b.av.pos);
      if (b.hp > 0 && d < W.reach + 0.4 && Math.abs(b.av.pos.y - pl.pos.y) < 2 && sight(pl.pos, b.av.pos)) this.bots.wound(b, W.dmg, this.bots.hero);
    }
    if (!want || !this.target || this.cd > 0) return;
    const q = this.target.av.pos;
    pl.facing = Math.atan2(q.x - pl.pos.x, q.z - pl.pos.z);
    pl.swingT = SWING; this.cd = SWING + PAUSE;
    this.blow = { b: this.target, W: weapon(pl.held), at: HIT_AT };
  }
}

// Поведение ботов в драке. Добавляется к классу Bots (bots.js); каждый yield — ввод на шаг в 1/30 с
export const Fights = {
  friends(a, b) { return a.home === b.home || (!!a.clan && a.clan === b.clan); },
  // на дереве, скале или в прыжке не дерутся
  steady(b) { const p = b.av.pos, g = this.aloft(b) ? this.land(b.home, p.x, p.z) ?? p.y : uwInside(p.x, p.z, p.y + 1) ? uwGround(p.x, p.z) : null; return !b.av.climbing && !b.hidden && !b.gone && (g === null || p.y - g < 3.5); },
  // бросить текущее дело: прежний генератор закрывается сам и отпускает занятые деревья и двери
  quit(b, next, war = null) {
    b.mind.return();
    b.war = war; b.esc = 0; b.av.held = b.arms;
    b.mind = (function* () { try { yield* next; } finally { b.war = null; } yield* this.life(b); }).call(this);
  },
  // с пауками дерутся и робкие: в пещере от них не спрятаться. От зверя тоже не убежать, пока он рядом
  brave(b, foe) { return foe?.spider ? b.hp > 25 : foe?.beast ? b.hp > 35 : b.T.brave > 0 && b.hp > 60 * (1 - b.T.brave); },
  // t получил удар от by (другой бот или this.hero — игрок)
  // soft — жжёт огонь: не отбрасывает и не звенит
  wound(t, dmg, by, soft = false, push = 1) {
    if (t.spider) { t.spider(dmg, by); return; }   // кристальный паук (spiders.js)
    if (t.beast) { t.hurt(dmg, by); return; }      // животное (beasts.js)
    if (t.hp <= 0 || t.gone || t.hidden) return;
    const p = t.av.pos, q = by.av.pos, d = flat(p, q) || 1;
    if (!soft) dmg *= 1 - this.armorOf(t);   // броня; от огня не спасает
    t.hp -= dmg; t.rest = 0; t.flinch = 0.25; if (!soft) t.av.ouch?.(q.x, q.z); t.look = 0; t.barT = 6;
    if (!soft && t.near && this.steady(t)) { t.av.vel.x += (p.x - q.x) / d * 4 * push; t.av.vel.z += (p.z - q.z) / d * 4 * push; }
    if ((!soft || t.hp <= 0) && this.heard(p)) sfx(t.hp > 0 ? 'barrel' : 'bonk', by === this.hero ? 0.8 : 0.45);
    t.truce = this.world.now() + TRUCE;
    if (by === this.hero) t.grudge = this.world.now() + 300000;   // пять минут помнит обиду
    if (t.hp <= 0) {
      t.hp = 0; t.slain = by.name; t.killer = by;
      if (t.av.climbing) t.av.letGo();
      if (by !== this.hero) by.wins = (by.wins || 0) + 1;
      this.quit(t, this.fallen(t));
      return;
    }
    if (by !== this.hero && this.friends(t, by)) return;   // своего задело взрывом: не ссорятся
    this.react(t, by);
    // свои рядом видят и бегут на помощь
    for (const m of this.list) if (m !== t && m !== by && !(this.clan && by === this.hero && this.crowd() >= this.clan.crowd) && m.hp > 40 && !m.war && m.T.brave > 0 && this.friends(m, t) && !(by !== this.hero && this.friends(m, by)) && flat(m.av.pos, p) < 32 && (this.ranged(m) || flat(m.av.pos, q) < 34) && this.steady(m)) this.quit(m, this.fight(m, by), { foe: by, run: false });
  },
  heard(p) { return p.distanceTo(this.player.pos) < 40; },
  react(b, foe) {
    if (!this.steady(b)) return;
    const run = !this.brave(b, foe) || (!this.ranged(b) && flat(b.av.pos, foe.av.pos) > 20);   // стреляют издалека, а ответить нечем — в укрытие
    if (b.war && b.war.foe === foe && b.war.run === run) return;
    this.quit(b, run ? this.flee(b, foe) : this.fight(b, foe), { foe, run });
  },
  // Замечает ли бот героя: идущего — слышит и видит вокруг, крадущегося — только перед собой. Вернёт расстояние или 1e9
  spots(b) {
    const p = b.av.pos, pl = this.player, me = pl.pos, d = flat(p, me), low = pl.sneaking, bow = this.ranged(b);
    if (this.hero.dead() || Math.abs(me.y - p.y) >= (bow ? 12 : 3) || d >= (low ? SEE_LOW : bow ? SHOT.see : SEE)) return 1e9;
    if (low && (Math.sin(b.av.facing) * (me.x - p.x) + Math.cos(b.av.facing) * (me.z - p.z)) < d * SEE_CONE) return 1e9;
    return sight(p, me, low ? LOW : 1.1) ? d : 1e9;
  },
  // раз в секунду: не подошёл ли кто чужой вплотную
  notice(b) {
    if (this.jostle(b)) return;
    const now = this.world.now(), free = !b.band && !b.war && !b.indoor && this.steady(b), bomb = free && this.danger(b.av.pos);
    if (bomb) { this.quit(b, this.dodge(b, { x: bomb.x, y: b.av.pos.y, z: bomb.z }, bomb.until ? 'огня' : 'взрывчатки')); return; }
    if (b.war || b.hp < 50 || !(b.T.brave > 0) || !this.steady(b) || !uwInside(b.av.pos.x, b.av.pos.z, b.av.pos.y + 1) || b.indoor) return;
    const p = b.av.pos, H = this.hero, near = this.spots(b);
    if (this.clan) { this.prowl(b, near); return; }
    // задиры сами нападают на игрока, но редко и не на раненого; обиженные узнают обидчика
    // грабят дом игрока, а он рядом
    if (near < (this.ranged(b) ? 25 : 9) && b.near && b.band?.me && now > (b.again || 0) && H.hp() > 25) { b.again = now + 15000; this.quit(b, this.fight(b, H), { foe: H, run: false }); return; }
    if (near < 1e9 && b.near && (b.grudge > now ? now > (b.again || 0) : b.T.nosy && now > b.pickAt)) {
      b.again = now + 60000; b.pickAt = now + (5 + this.rnd() * 4) * 60000;
      if (H.hp() > 40 && this.rnd() < (b.grudge > now ? b.T.brave : 0.5)) { this.say(`${b.name} нападает на тебя!`); this.quit(b, this.fight(b, H), { foe: H, run: false }); return; }
    }
    if (b.truce > now) return;
    const foe = this.list.find((c) => c !== b && !this.friends(b, c) && c.hp > 0 && !(c.truce > now) && Math.abs(c.av.pos.y - p.y) < 2 && flat(c.av.pos, p) < CLOSE && this.steady(c) && !c.indoor && sight(p, c.av.pos));
    if (!foe) return;
    b.truce = now + TRUCE;
    this.quit(b, this.fight(b, foe), { foe: foe, run: false });
    if (!foe.war) this.react(foe, b);
  },
  over(foe) { return foe === this.hero ? foe.dead() : foe.hp <= 0 || foe.gone || foe.hidden; },
  // Шаг к точке напрямик; вдали от игрока — скольжением. false — напрямик не пройти
  *toward(b, q, sprint, back = false) {
    const p = b.av.pos, d = flat(p, q) || 1, s = back ? -1 : 1, dx = (q.x - p.x) / d * s, dz = (q.z - p.z) / d * s;
    const inside = uwInside(p.x, p.z, p.y + 1), y = !b.near && inside && !this.aloft(b) ? this.nav.height(this.nav.cell(p.x + dx, p.z + dz)) : groundAt(p.x + dx * 1.2, p.z + dz * 1.2, p.y + 1.2);
    if (y < p.y - 4 || y > p.y + 3) { yield { mx: 0, my: 0, jump: false, grab: false, sprint: false, yaw: 0, why: 'дерётся' }; return false; }
    if (!b.near) { p.set(p.x + dx * 5.4 * DT, Math.abs(y - p.y) < 1.5 ? p.y + (y - p.y) * 0.2 : y, p.z + dz * 5.4 * DT); b.av.facing = Math.atan2(dx, dz); yield null; return true; }
    yield { mx: 0, my: 1, jump: b.av.grounded && y > p.y + 0.7, grab: false, sprint, yaw: Math.atan2(-dx, -dz) };
    return true;
  },
  *fight(b, foe) {
    const W = weapon(b.arms), p = b.av.pos, hero = foe === this.hero;
    b.war = { foe, run: false }; b.busy = true; b.av.held = b.arms;
    b.doing = 'дерётся: ' + foe.name;
    const calm = () => { if (!hero || !this.hero.god?.()) bored = 0; };   // бессмертного бьёт 20 секунд и бросает
    let cd = 0.1 + this.rnd() * 0.3, bored = 0, side = this.rnd() < 0.5 ? 1 : -1, stuck = 0, dodge = null;
    while (b.hp > 0 && !this.over(foe)) {
      if (!this.brave(b, foe)) { yield* this.flee(b, foe); return; }
      const hot = this.blaze(p, 0.3);
      if (hot && (yield* this.dodge(b, { x: hot.x, y: p.y, z: hot.z }, 'огня', 0.1))) b.doing = 'дерётся: ' + foe.name;
      const q = foe.av.pos;
      if ((b.roomAt || 0) < this.world.now()) {   // враг за стеной своего дома: выходит к нему через дверь
        b.roomAt = this.world.now() + 700;
        if (this.within(b) && !sight(p, q)) { yield* this.exit(b); if (b.hp <= 0) return; }
      }
      const d = flat(p, q), dy = Math.abs(p.y - q.y);
      cd -= DT; bored += DT;
      if (bored <= 20 && this.reaches(b, foe)) {   // враг лезет на стену рядом: сталкивает
        stuck = 0; this.face(b, q);
        if (cd <= 0 && this.heave(b, foe)) { cd = 1.3 + this.rnd() * (0.5 + b.T.clumsy * 0.6); calm(); }
        yield { ...REST };
        continue;
      }
      // паук или зверь замахнулся: ловкий бот успевает отскочить от укуса, неуклюжий чаще терпит
      if (foe.lunging) {
        if (dodge === null) dodge = this.rnd() > 0.2 + b.T.clumsy * 0.3;
        if (dodge && d < 3.2) { yield* this.toward(b, q, true, true); continue; }
      } else dodge = null;
      const bow = this.ranged(b);
      if (d > (bow ? SHOT.far : 34) || bored > 20 || dy > (bow ? SHOT.high : 9)) break;   // убежал или не достать
      if (bow && d > SHOT.near) {
        const hits = b.hits;
        if (yield* this.snipe(b, foe)) { stuck = 0; if (b.hits !== hits) calm(); continue; }
      } else b.av.held = b.arms;
      // втроём на одного не бьют: третий ждёт в стороне
      const queue = this.list.filter((c) => c.war?.foe === foe && !c.war.run).indexOf(b) > 1;
      if (d < W.reach * 0.85 && dy < 1.8 && !queue) {
        stuck = 0;
        if (cd <= 0) { cd = 0.6 + this.rnd() * (0.4 + b.T.clumsy * 0.5); if (yield* this.lunge(b, foe, W)) calm(); continue; }
        // между ударами ходит боком и чуть отступает
        if (b.frozen > 0.3 || this.rnd() < 0.02) { side = -side; b.frozen = 0; }
        yield* this.circle(b, q, d, side);
        continue;
      }
      if (queue && d < 5) { yield* this.circle(b, q, d, b.side || 1); continue; }
      const was = d;
      const ok = yield* this.toward(b, q, d > 3);
      stuck = !ok || flat(p, q) > was - 0.01 ? stuck + DT : Math.max(0, stuck - DT);
      if (stuck > 0.8) {   // напрямик не выходит — ищет дорогу
        stuck = 0;
        const den = this.roof(foe);   // заперся в доме: дороги к нему нет, драка окончена
        if (den && den !== this.roof(b)) break;
        if (!uwInside(p.x, p.z, p.y + 1) || !(yield* this.walk(b, q.x, q.z, 2.5, q.y))) break;
      }
    }
    if (b.hp <= 0) return;
    b.doing = this.over(foe) ? (hero ? 'победил тебя' : 'победил: ' + foe.name) : 'остыл после драки';
    yield* this.wait(1.5);
    // чужой рюкзак победитель забирает; рюкзак игрока не трогает
    if (!hero && this.over(foe)) yield* this.spoils(b, foe);
    yield* this.after(b);
  },
  // Ходит боком вокруг врага
  *circle(b, q, d, side) {
    const p = b.av.pos;
    if (!b.near) { this.face(b, q); yield { ...REST }; return; }
    if (b.frozen > 0.3) { b.side = -(b.side || 1); b.frozen = 0; }
    const a = Math.atan2(-(q.x - p.x), -(q.z - p.z)) + side * 1.57, safe = groundAt(p.x - Math.sin(a) * 1.4, p.z - Math.cos(a) * 1.4, p.y + 1) > p.y - 3;
    yield safe ? { mx: 0, my: 0.7, jump: false, grab: false, sprint: false, yaw: a + (d < 1.3 ? side * 0.7 : 0) } : { ...REST };
  },
  // Замах и удар. true — попал
  *lunge(b, foe, W) {
    this.face(b, foe.av.pos); b.av.swingT = SWING;
    if (this.heard(b.av.pos)) sfx('swing', 0.4);
    for (let t = 0; t < HIT_AT + 0.08; t += DT) { this.face(b, foe.av.pos); yield { ...REST }; }
    const p = b.av.pos, q = foe.av.pos, d = flat(p, q), hit = b.hp > 0 && !this.over(foe) && d < W.reach && Math.abs(p.y - q.y) < 1.8 && sight(p, q) && this.rnd() > 0.12 + b.T.clumsy * 0.18;
    if (hit) {
      const dmg = Math.round(W.dmg * BOT_DMG);
      if (foe === this.hero) { foe.av.hitFrom = { x: p.x, z: p.z }; foe.hurt(dmg); this.player.vel.x += (q.x - p.x) / (d || 1) * 3; this.player.vel.z += (q.z - p.z) / (d || 1) * 3; } else this.wound(foe, dmg, b);
    }
    for (let t = 0; t < 0.2; t += DT) yield { ...REST };
    return hit;
  },
  // Бежит домой и запирается; дом далеко или враг на дороге — просто прочь
  *flee(b, foe) {
    const p = b.av.pos, q = foe.av.pos;
    b.war = { foe, run: true }; b.busy = true;
    b.doing = 'убегает: ' + foe.name;
    if (foe.spider && (yield* this.homeward(b, 'убегает: ' + foe.name))) { b.war = null; return; }
    if (this.within(b) && !sight(p, q)) { b.doing = 'прячется дома'; yield* this.cower(b); return; }
    const [hx, , hz] = this.porch(b), home = Math.hypot(hx - p.x, hz - p.z), ahead = ((hx - p.x) * (q.x - p.x) + (hz - p.z) * (q.z - p.z)) / ((home || 1) * (flat(p, q) || 1));
    if (uwInside(p.x, p.z, p.y + 1) && home < 90 && (!b.home.guest || b.home.guest === b) && (ahead < 0.5 || home < flat(p, q))) {
      b.goal = 'убегает домой';
      const hid = yield* this.inside(b, function* () { b.doing = 'прячется дома'; yield* this.cower(b); }.bind(this));
      if (hid || b.hp <= 0) { b.doing = 'отдыхает у дома'; return; }
    }
    b.doing = 'убегает: ' + foe.name;
    for (let t = 0, bad = 0; t < 9 && b.hp > 0 && !this.over(foe) && flat(p, q) < 28; t += DT) {
      if (!(yield* this.toward(b, q, true, true)) && ++bad > 20) break;
    }
    yield* this.after(b);
  },
  *cower(b) { for (let t = 0; t < 25 && b.hp > 0 && (t < 8 || b.hp < 60); t++) yield* this.wait(1, 'прячется'); },
  // Забрать рюкзак побеждённого бота
  *spoils(b, foe) {
    const o = this.pack(foe);
    if (!o || flat(o, b.av.pos) > 12 || !uwInside(o.x, o.z, o.y + 1)) return;
    b.doing = 'забирает рюкзак: ' + foe.name;
    if (!(yield* this.walk(b, o.x, o.z, 1.5, o.y)) || this.pack(foe) !== o) return;
    yield* this.wait(0.8);
    this.camp(b, { op: 'take', id: o.id, list: o.slots.map((s, i) => s && { i, item: s.id, n: s.n, to: -1 }).filter(Boolean), all: true });
  },
  // Дрался в пещере: возвращается на ближайшую дорогу и по ней пешком домой. false — дороги рядом нет
  *homeward(b, doing = 'возвращается домой') {
    const p = b.av.pos;
    let best = null, bd = 40;
    if (p.y < -150) for (const k in NEXT) ROUTES[k].forEach((q, i) => { const d = Math.hypot(q[0] - p.x, (q[1] - p.y) * 1.5, q[2] - p.z); if (d < bd) { bd = d; best = [k, i]; } });
    if (!best) return false;
    b.doing = doing; b.busy = true;
    let [k, i] = best;
    if (bd > 2 && !(yield* this.deepGo(b, ROUTES[k][i]))) return false;
    for (; k; k = NEXT[k], i = 0) if (!(yield* this.trek(b, ROUTES[k].slice(i)))) return false;
    const [x, , z] = this.porch(b);
    return yield* this.walk(b, x, z, 3);
  },
  // Драка сбила с дороги: из дома выйти через двери, из пещеры выбраться домой
  *after(b) {
    b.war = null;
    if (b.hp <= 0) return;
    if (!uwInside(b.av.pos.x, b.av.pos.z, b.av.pos.y + 1)) { if (!(yield* this.homeward(b)) && b.hp > 0) yield* this.rescue(b); }
    else yield* this.leave(b);
  },
  // Посидеть дома; зовёт своих, и тогда дома сразу двое
  *homey(b) {
    const H = b.home;
    if ((H.sit || 0) > 1 || !this.indoors(b).ok) { yield* this.idle(b); return; }
    if (!H.sit) for (const m of H.mates) if (m !== b && !m.war && !m.indoor) { m.invite = this.world.now() + 90000; break; }
    b.busy = true;
    b.goal = 'идёт домой';
    const ok = yield* this.inside(b, function* () {
      const { way, heart } = this.indoors(b), to = way.at(-1).to, l = Math.hypot(heart.x - to[0], heart.z - to[2]) || 1;
      const nth = H.sit || 0, k = nth ? -0.55 : 0.55, spot = [to[0] + (heart.z - to[2]) / l * k, to[1], to[2] - (heart.x - to[0]) / l * k];
      H.sit = nth + 1; H.guest = null;   // дверь свободна для своих
      try {
        yield* this.trek(b, [spot], true);
        for (let t = 0, end = 18 + this.rnd() * 14, busy = 2; t < end && b.hp > 0; t++) {
          const m = H.mates.find((c) => c !== b && c.indoor && flat(c.av.pos, b.av.pos) < 2.6);
          b.doing = m ? 'сидит дома вместе с ботом ' + m.name : 'сидит дома';
          if (m) this.face(b, m.av.pos);
          if (t >= busy) {   // не сидит столбом: что-нибудь подправит молотком
            busy = t + 4 + this.rnd() * 4;
            b.doing = 'мастерит дома';
            yield* this.swing(b, 'hammer', heart, 2 + (this.rnd() * 3 | 0));
            b.av.held = null;
          }
          yield* this.wait(1, 'сидит дома');
        }
      } finally { H.sit--; }
      for (let t = 0; H.guest && H.guest !== b && t < 30; t++) yield* this.wait(1, 'сидит дома');
      H.guest = b;
      yield* this.trek(b, [to], true);
    }.bind(this));
    if (!ok && b.hp > 0) yield* this.leave(b);
  },
};
const REST = { mx: 0, my: 0, jump: false, grab: false, sprint: false, why: 'дерётся' };
