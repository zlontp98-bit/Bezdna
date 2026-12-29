// Сервер «Один против клана»: двадцать ботов одного клана растят большую базу и воюют с игроком.
// Уклад: главный дом (big) — чертёж citadel с двором, и дальние посты (post), их начинают, когда готова крепость.
// Сначала мир, потом лазутчик, предупреждение и рейд; дозорные стоят на стене, налётчики ищут игрока по долине.
// Сломано главное Сердце — клан разбит; через время в другом месте с нуля начинает новый.
// Всё время здесь игровое: пока игра закрыта, ни мир, ни ожидание нового клана не идут.
import * as B from '../build/engine.js';
import { UW, uwGround, uwInside, nearLake } from '../underworld.js';
import { canBuildAt } from '../build/zones.js';
import { STAGES, stepCost, stepDone } from './house.js';
import { clear } from './archer.js';

const MIN = 60000;
export const CLAN = {
  archers: 6, party: 4, crowd: 3,      // стрелков; сколько идёт в рейд; сколько сразу дерётся с игроком
  peace: 15 * MIN, again: 10 * MIN,    // мир в начале и после прихода нового клана
  next: 30 * MIN, patrol: 12 * MIN,    // между рейдами и между патрулями
  rest: 20 * MIN,                      // новый клан приходит через столько после победы
  gain: 3,                             // клан с каждого дерева и камня берёт втрое: база большая, иначе она росла бы неделю
  away: 20,                            // игра была закрыта: база растёт не больше чем за двадцать минут
};
const CLANS = ['Орда', 'Пепел', 'Вороны', 'Клыки', 'Буря', 'Туман', 'Кость'];
const NAMES = ['Кремень', 'Мох', 'Уголёк', 'Рысь', 'Шишка', 'Гром', 'Искра', 'Барсук', 'Щепка', 'Туман', 'Клык', 'Ворон', 'Репей', 'Булат', 'Пепел', 'Сова', 'Жук', 'Лис', 'Гвоздь', 'Вьюн',
  'Коготь', 'Зола', 'Филин', 'Кабан', 'Хвощ', 'Тень', 'Град', 'Шип', 'Дуб', 'Норка', 'Крот', 'Песок', 'Обух', 'Ёрш', 'Сыч', 'Камыш', 'Бурый', 'Осока', 'Волк', 'Смола'];
const COLORS = [0x4aa3ff, 0x7ed957, 0xffb03a, 0xff7a9c, 0xb58bff, 0x58d8d0, 0xffe05a, 0xb9a58c, 0xf08a5a, 0xa9c4d8];
const nameOf = (k, n) => NAMES[(k + (n % 2) * 20) % NAMES.length];
export const clanName = (n) => CLANS[n % CLANS.length];
const CREWS = [['mason', 3], ['farmer', 5], ['guard', 3], ['thug', 3]], POST = ['guard', 'farmer', 'thug'];
export function clanCast() {
  const main = CREWS.flatMap(([t, n]) => Array(n).fill(t)), all = [...main.map((trait) => ({ trait, big: true, team: 'база' })), ...[1, 2].flatMap((k) => POST.map((trait) => ({ trait, post: true, team: 'пост ' + k })))];
  return all.map((c, i) => ({ ...c, id: 'bot:clan' + i, name: nameOf(i, 0), color: COLORS[i % COLORS.length], clan: clanName(0) }));
}

const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const LOT = 17.5, LOT_POST = 6;                    // пол-участка под базу и под пост, м
const POST_AT = [B.HEART_R * 2 + 5, 84];           // посты от базы, м
const WATCH = { n: 3, far: 42, low: 15 };          // дозорных на стене сразу; докуда видят и докуда — крадущегося

export const Clans = {
  // ---------- начало и память ----------
  found(cfg, old, cast) {
    const now = this.world.now(), s = old.clan, off = s && old.at ? now - old.at : 0, shift = (t) => (t > (old.at || 0) ? t + off : t || 0);
    this.clan = { ...cfg, n: s?.n || 0, down: s?.down ? s.down + off : 0, peace: s ? shift(s.peace) : now + cfg.peace, spied: !!s?.spied, calm: 0, patrolAt: 0, tickAt: 0, volley: 0, warned: 0 };
    return cast.map((c, i) => ({ ...c, name: nameOf(i, this.clan.n), clan: clanName(this.clan.n) }));
  },
  truce() {
    const c = this.clan, now = this.world.now();
    c.spyAt = Math.max(c.peace, now + 3 * MIN);
    c.patrolAt = Math.max(c.peace, now) + 5 * MIN;
    this.heroRaid = c.spied ? now + 5 * MIN : 1e18;
    if (c.down) for (const b of this.list) this.vanish(b);
  },
  oath() { const { n, down, peace, spied } = this.clan; return { n, down, peace, spied }; },
  fort() { return this.bases.find((H) => H.big); },
  // строка для списка серверов
  clanLine() {
    const c = this.clan, H = this.fort(), left = Math.ceil((c.down + c.rest - this.world.now()) / MIN), next = H?.steps.find((s) => !s.ok);
    const wins = c.n + (c.down ? 1 : 0), won = wins ? ` Разбито кланов: ${wins}.` : '';
    if (c.down) return `Клан «${clanName(c.n)}» разбит. Новый придёт ${left > 0 ? `через ${left} мин игры` : 'вот-вот, отойди от старой базы'}.${won}`;
    const calm = Math.ceil((c.peace - this.world.now()) / MIN);
    return `Клан «${clanName(c.n)}» ${next ? STAGES[next.stage] : 'всё построил'}.${calm > 0 ? ` Первые ${calm} мин он тебя не трогает.` : ''}${won}`;
  },

  // ---------- места ----------
  // Ровный пустой участок: середина (x, z), half — половина стороны. Возвращает перепад высот или Infinity
  lot(x, z, half) {
    let lo = 1e9, hi = -1e9;
    if (this.stuff.some((o) => Math.abs(o.x - x) < half + 1 && Math.abs(o.z - z) < half + 1)) return Infinity;
    for (const step of [half, 3]) for (let i = -half; i <= half; i += step) for (let j = -half; j <= half; j += step) {
      const y = uwGround(x + i, z + j);
      if (y === null || nearLake(x + i, z + j, 2)) return Infinity;
      lo = Math.min(lo, y); hi = Math.max(hi, y);
      if (hi - lo > 1.5 || canBuildAt(x + i, y + 0.5, z + j)) return Infinity;
    }
    return hi - lo;
  },
  // Кому нужно место: группы need; all — все группы, bases — где кто уже живёт. → [[группа, место]]
  lands(need, all, bases) {
    if (!need.length) return [];
    const out = [], hearts = this.pieces().filter((p) => p.t === 'heart'), main = all.find((g) => g[0].big);
    this.stuff = [...this.trees, ...this.rocks, ...this.iron];
    const pick = (half, near) => {
      const list = [];
      const C = near || { x: UW.CX, z: UW.CZ }, R = near ? POST_AT[1] : 230, step = near ? 4 : 8, busy = [...hearts, ...out.map((q) => q[1])];
      for (let i = -R; i <= R; i += step) for (let j = -R; j <= R; j += step) {
        const x = C.x + i, z = C.z + j, d = Math.hypot(i, j);
        if (d > R || (near && d < POST_AT[0]) || flat({ x, z }, { x: UW.CX + 100, z: UW.CZ }) < (near ? 25 : 60)) continue;
        if (busy.some((o) => flat(o, { x, z }) < (near ? POST_AT[0] : B.HEART_R * 2 + 20))) continue;
        const v = this.lot(x, z, half);
        if (v < 1e9) list.push({ x, z, v });
      }
      list.sort((p, q) => p.v - q.v);
      const q = list[(this.rnd() * Math.min(list.length, 30)) | 0];
      return q && { x: q.x, z: q.z, r: +(((this.rnd() * 4) | 0) * Math.PI / 2).toFixed(4) };
    };
    let home = bases[main[0].id]?.spot;
    if (need.includes(main)) for (let n = 0; n < 6; n++) {   // рядом должно хватить места и постам
      home = pick(LOT);
      if (!home) break;
      if (n === 5 || pick(LOT_POST, home)) { out.push([main, home]); break; }
    }
    if (home) for (const g of need) if (g !== main) { const q = pick(LOT_POST, home); if (q) out.push([g, q]); }
    return out;
  },

  // ---------- что построено ----------
  ledger(H) {
    for (const s of H.steps) s.ok = false;
    for (const q of this.pieces()) if (q.by === H.id) this.mark(H, q);
    H.rim = H.steps.filter((s) => s.rim); H.deck = H.steps.filter((s) => s.walk);
  },
  mark(H, q, gone = false) {
    for (const s of H.steps) {
      const t = s.p || s.on;
      if (t.t === q.t && Math.abs(q.y - t.y) < 0.3 && Math.hypot(q.x - t.x, q.z - t.z) < 0.3) s.ok = !gone && stepDone([q], s);
    }
  },
  tally(ev) {
    const H = this.fort();
    if (!H?.steps) return;
    if (ev.piece?.by === H.id) this.mark(H, ev.piece);
    if (ev.type !== 'bRemoved') return;
    for (const id of ev.ids) {
      const w = this.where.get(id);
      if (!w || w.by !== H.id) continue;
      this.mark(H, w, true);
      if (w.t === 'heart' && !this.moving && !this.clan.down) this.downfall();
    }
  },
  // Железные ворота двора: изучены, и на них всё накоплено; замок — когда ворота уже стоят
  handy(b, s) { const c = stepCost(s); return Object.keys(c).every((id) => this.total(b, id) >= c[id]) && (s.what === 'gate' ? this.knows(b, 'gate') : !!this.gate(b.home)); },
  // Раньше во дворе ставили обычную дверь: её место освобождают под арку с воротами
  regate(H) {
    const [x, y, z] = H.entry.court.gate.at, q = this.pieces().find((p) => p.by === H.id && p.t === 'doorway' && Math.abs(p.y - y) < 0.5 && Math.hypot(p.x - x, p.z - z) < 0.4);
    if (!q) return;
    this.world.auth.base.pieces = this.pieces().filter((p) => p !== q);
    this.world.emit({ type: 'bRemoved', ids: [q.id], by: H.id, at: this.world.now(), fell: 0 });
  },
  // Двор уже перегораживает дорогу: по долинной сетке не пройти и в узкий просвет, поэтому ходят через место ворот
  fenced(H) { return !!H?.big && H.rim.filter((s) => s.ok).length > H.rim.length / 2; },
  // Посты ждут, пока у базы не готова крепость
  early(H) { return !!H.post && !!this.fort()?.steps.some((s) => s.stage === 3 && !s.ok); },

  // ---------- ворота двора ----------
  inYard(H, x, z) { const [a, c] = B.rot(x - H.spot.x, z - H.spot.z, -H.spot.r), h = H.entry.court.half; return Math.abs(a) < h && Math.abs(c) < h; },
  gate(H) { const [x, y, z] = H.entry.court.gate.at; return this.pieces().find((q) => q.door && Math.abs(q.y - y) < 0.5 && Math.hypot(q.x - x, q.z - z) < 0.4); },
  // Идёт к (x, z): если это по другую сторону стены, сперва проходит ворота. false — не вышло
  *gateway(b, x, z) {
    const H = this.fort(), p = b.av.pos;
    if (!this.fenced(H)) return true;
    const here = this.inYard(H, p.x, p.z), there = this.inYard(H, x, z);
    if (here && !b.onWall && this.lofty(H, p)) { yield* this.descend(b, H); if (b.hp <= 0) return false; }
    if (here === there) return true;
    const { inn, out, mid, at } = H.entry.court.gate, land = ([a, , c]) => [a, uwGround(a, c), c], [from, to] = (here ? [inn, out] : [out, inn]).map(land);
    if (b.home !== H) { if (here) { yield* this.unseen(b, 20); if (b.hp > 0) this.place(b, ...to); } return here && b.hp > 0; }   // ворота заперты, ключи только у своих с базы
    yield* this.exit(b);
    for (let n = 0; n < 3 && b.hp > 0; n++) {
      if (!(yield* this.walk(b, from[0], from[2], 1.3))) break;
      const was = b.indoor;
      b.indoor = true;
      try {
        const g = this.gate(H);
        if (g && !g.door.open) { this.act(b, { type: 'bDoor', id: g.id }); yield* this.wait(0.35); }
        if (yield* this.trek(b, here ? [mid, at, to] : [at, mid, to], true)) return true;
      } finally { b.indoor = was; }
    }
    if (b.hp <= 0) return false;
    yield* this.unseen(b, 20);
    if (b.hp > 0) this.place(b, ...to);
    return b.hp > 0;
  },

  // ---------- дозор на стене ----------
  lofty(H, p) { return p.y > H.entry.heart.y + 2.2 && p.y < H.entry.heart.y + 5 && !this.roofed(H, p); },
  roofed(H, p) { const [a, c] = B.rot(p.x - H.spot.x, p.z - H.spot.z, -H.spot.r); return Math.max(Math.abs(a), Math.abs(c)) < H.entry.court.half - B.S - 0.5; },
  *descend(b, H) {
    const { up, beat, gate } = H.entry.court, p = b.av.pos, d = (q) => Math.hypot(q[0] - p.x, q[2] - p.z), was = b.indoor;
    const k = beat.reduce((m, q, i) => (d(q) < d(beat[m]) ? i : m), 0);
    b.indoor = true;
    try {
      if (!(yield* this.tread(b, [...beat.slice(0, k + 1).reverse(), ...[...up].reverse()])) || this.lofty(H, p)) { yield* this.unseen(b, 20); if (b.hp > 0) this.place(b, ...gate.mid); }
      if (b.hp > 0) yield* this.trek(b, [gate.mid, gate.inn], true);
    } finally { b.indoor = was; }
  },
  // По стене — точка за точкой: дорогу целиком он срезает на углах и падает
  *tread(b, line) { for (const q of line) if (!(yield* this.trek(b, [q], true))) return false; return true; },
  *sentinel(b, H) {
    const { up, beat, gate } = H.entry.court, p = b.av.pos, end = this.world.now() + (4 + this.rnd() * 2) * MIN;
    b.dutyAt = end + 3 * MIN;
    b.busy = true; b.onWall = true; b.doing = 'идёт на стену';
    try {
      if (!(yield* this.go(b, gate.inn[0], gate.inn[2], 1.5))) return;
      b.indoor = true; b.av.held = null;
      if (!(yield* this.tread(b, [gate.mid, ...up])) || !this.lofty(H, p)) { if (b.hp <= 0) return; yield* this.unseen(b, 20); if (b.hp <= 0) return; this.place(b, ...beat[0]); }
      let k = 0, way = 1;
      while (b.hp > 45 && this.world.now() < end && this.lofty(H, p) && !this.clan.down) {
        b.doing = 'сторожит на стене'; b.av.held = this.auto(b) ? 'zapper' : this.ranged(b) ? 'crossbow' : b.arms;
        const mid = H.spot;
        for (let t = 0, rest = 3 + this.rnd() * 5; t < rest && b.hp > 0 && this.world.now() < end; t += 0.5) {
          if (this.sees(b)) {
            if (!this.ranged(b)) { if (flat(p, this.player.pos) < 24 && this.crowd() < this.clan.crowd) return; } else { rest = t + 3; yield* this.snipe(b, this.hero); continue; }
          }
          this.face(b, { x: p.x * 2 - mid.x + Math.sin(t) * 6, z: p.z * 2 - mid.z + Math.cos(t) * 6 });
          yield* this.wait(0.5, 'сторожит');
        }
        if (k + way * 3 < 0 || k + way * 3 >= beat.length) way = -way;
        const line = [1, 2, 3].map((n) => beat[k + way * n]);
        k += way * 3;
        if (b.hp > 0 && !(yield* this.tread(b, line))) break;
      }
    } finally { b.onWall = false; b.indoor = false; }
  },
  // Видит ли дозорный игрока, и враги ли они сейчас
  sees(b) {
    const p = b.av.pos, q = this.player.pos, d = flat(p, q);
    if (this.hero.dead() || d > (this.player.sneaking ? WATCH.low : WATCH.far) || Math.abs(q.y - p.y) > 25) return false;
    if (!this.hostile(b)) { this.warn(d); return false; }
    return clear(this.muzzle(b, q), q);
  },
  warn(d) {
    const now = this.world.now(), c = this.clan;
    if (d > 28 || c.warned > now || c.down || now > c.peace) return;
    c.warned = now + 3 * MIN;
    this.say(`🛡️ Это земля клана «${clanName(c.n)}». Пока мир, тебя не тронут`);
  },

  // ---------- война с игроком ----------
  hostile(b) { const c = this.clan, now = this.world.now(); return !c.down && now > c.calm && (now > c.peace || b.grudge > now); },
  crowd() { return this.list.filter((m) => m.war?.foe === this.hero && !m.war.run && m.hp > 0).length; },
  // раз в секунду: заметил игрока рядом
  prowl(b, near) {
    const now = this.world.now();
    if (near > 1e8 || !b.near || now < (b.again || 0)) return;
    if (!this.hostile(b)) { this.warn(near); return; }
    if (this.crowd() >= this.clan.crowd) return;
    b.again = now + 15000;
    this.quit(b, this.fight(b, this.hero), { foe: this.hero, run: false });
  },
  reachable(q) { return !this.hero.dead() && uwInside(q.x, q.z, q.y + 1) && q.y - uwGround(q.x, q.z) < 3 && q.y < this.meadowTop + 20; },
  // Дела клана поважнее обычных. true — занимался ими
  *duty(b) {
    const c = this.clan, now = this.world.now(), H = this.fort();
    if (b.T === undefined || !this.steady(b) || !uwInside(b.av.pos.x, b.av.pos.z, b.av.pos.y + 1) || b.hp < 60) return false;
    if (b.trait === 'guard' && b.home === H && !((b.dutyAt || 0) > now) && this.fenced(H) && H.deck.every((s) => s.ok) && this.list.filter((m) => m.onWall).length < WATCH.n) { yield* this.sentinel(b, H); return true; }
    if (b.trait === 'mason' && this.fenced(H) && !this.knows(b, 'gate') && (yield* this.learn(b, 'gate'))) return true;
    if (b.trait === 'mason' && this.fenced(H) && this.knows(b, 'gate') && !this.gate(H) && this.total(b, 'gear') < 2 && (yield* this.produce(b, 'gear'))) return true;   // шестерёнки на ворота
    if (!this.raids || b.trait !== 'thug' || now < c.peace || now < c.calm) return false;
    if (!c.spied && now > c.spyAt) return yield* this.spy(b);
    if (now > c.patrolAt && !this.banded() && this.reachable(this.player.pos)) { yield* this.patrol(b); return true; }
    return false;
  },
  // Дом игрока в долине: Сердце, а без него любой фундамент
  lair() { const all = this.pieces().filter((p) => p.by === this.world.me && uwInside(p.x, p.z, p.y + 1)); return all.find((p) => p.t === 'heart') || all.find((p) => B.isFnd(p.t)); },
  *spy(b) {
    const c = this.clan, q = this.lair();
    c.spyAt = this.world.now() + 4 * MIN;
    if (!q) return false;
    const p = b.av.pos, a = Math.atan2(p.z - q.z, p.x - q.x), x = q.x + Math.cos(a) * 16, z = q.z + Math.sin(a) * 16;
    b.busy = true; b.av.held = b.arms; b.doing = 'ищет твой дом';
    if (!(yield* this.go(b, x, z, 6)) || flat(p, q) > 40) return true;
    this.face(b, q);
    yield* this.wait(5, 'осматривается');
    if (b.hp <= 0 || c.spied) return true;
    c.spied = true;
    this.heroRaid = this.world.now() + 5 * MIN;
    for (const m of this.list) if (m.T.raid) m.raidAt = this.heroRaid + this.rnd() * 2 * MIN;
    this.say(`👀 Разведчик клана «${clanName(c.n)}» нашёл твой дом. Минут через пять придут грабить`);
    return true;
  },
  *patrol(b) {
    const c = this.clan;
    c.patrolAt = this.world.now() + c.patrol * (0.8 + this.rnd() * 0.5);
    const pals = this.list.filter((m) => m !== b && ['thug', 'guard'].includes(m.trait) && m.hp > 70 && !m.war && !m.band && !m.indoor && !m.onWall && this.steady(m)).sort((p, q) => flat(p.av.pos, b.av.pos) - flat(q.av.pos, b.av.pos)).slice(0, 1);
    this.say(`👣 Патруль клана «${clanName(c.n)}» ищет тебя`);
    for (const m of pals) this.quit(m, this.track(m));
    yield* this.track(b);
  },
  *track(b) {
    const p = b.av.pos, q = this.player.pos, end = this.world.now() + 3 * MIN;
    b.busy = true; b.av.held = b.arms; b.doing = 'ищет тебя';
    for (let bad = 0; b.hp > 50 && bad < 2 && this.world.now() < end && this.reachable(q) && this.hostile(b);) {
      if (flat(p, q) > 9) { if (!(yield* this.walk(b, q.x + this.rnd() * 6 - 3, q.z + this.rnd() * 6 - 3, 6))) bad++; } else yield* this.wait(0.5, 'осматривается');
    }
  },
  // сколько секунд убитый не возвращается: спальники сломаны — вернётся нескоро
  penance(b) { return this.bed(b) ? 40 : 120; },

  // ---------- победа и новый клан ----------
  vanish(b) { b.hp = 0; b.gone = true; b.war = b.band = b.slain = b.killer = null; b.onWall = b.indoor = false; },
  downfall() {
    const c = this.clan, name = clanName(c.n);
    c.down = this.world.now(); c.spied = false; this.heroRaid = 1e18;
    this.bolts.length = 0; this.taken.clear();
    for (const b of this.list) this.vanish(b);
    for (const H of this.bases) H.crew.clear();
    // клан сбежал: замки сняты, двери настежь
    const ids = new Set(this.bases.map((H) => H.id));
    this.say(`🏆 Клан «${name}» разбит! Двери открыты, забирай запасы. Новый клан придёт минут через ${Math.round(c.rest / MIN)}`);
    this.ajar = this.pieces().filter((p) => p.door && ids.has(p.by));
  },
  // раз в секунду
  reign() {
    const c = this.clan, now = this.world.now();
    if (this.ajar) {   // не внутри события о сносе: детали ещё меняются
      for (const p of this.ajar) if (this.pieces().includes(p)) { p.door = { open: true }; this.world.emit({ type: 'bChanged', piece: B.pack(p), by: p.by, at: now }); }
      this.ajar = null; this.world.unsaved = true; this.save();
    }
    if (now < c.tickAt) return;
    c.tickAt = now + 1000;
    const H = this.fort();
    if (c.down) { if (H && now > c.down + c.rest && flat(this.player.pos, H.spot) > 60) this.renew(); return; }
    if (this.hero.dead()) c.calm = now + 3 * MIN;
    if (!H) return;
    const strong = H.steps.every((s) => s.stage !== 3 || s.ok);   // крепость готова — дозорным делают автоматы (archer.js)
    for (const b of H.mates) if (b.trait === 'guard') b.gunner ||= strong;
    if (!this.fenced(H)) return;
    const g = this.gate(H);   // ворота за собой закрывают, когда рядом никого из своих
    if (g?.door.open && !this.list.some((m) => m.hp > 0 && flat(m.av.pos, g) < (m.indoor ? 9 : 4))) this.world.fromBot(H.id, { type: 'bDoor', id: g.id });
  },
  renew() {
    const c = this.clan, now = this.world.now(), groups = this.bases.map((H) => H.mates);
    this.moving = true;
    for (const b of this.list) this.empty(b, false);
    for (const H of this.bases) this.moveOut(H.id, null);
    this.moving = false;
    c.n++; c.down = 0; c.peace = now + c.again; c.spied = false;
    const spots = new Map(this.lands(groups, groups, {}));
    this.list.forEach((b, i) => { b.name = nameOf(i, c.n); b.clan = clanName(c.n); const p = this.peers.get(b.id); if (p) p.name = `[${b.clan}] ${b.name} · бот`; });
    for (const H of this.bases) {
      Object.assign(H, { spot: spots.get(H.mates) || H.spot, open: 0, known: [], denials: 0, pause: 0, full: false, feeder: null, siegeAt: 0, sit: 0 });
      H.flaw = (this.rnd() * 12) | 0;
      this.plan(H);
      for (const b of H.mates) { Object.assign(b, { inv: { log: 0, stone: 0 }, hp: 100, gone: false, hidden: false, gunner: false, grudge: 0, lost: 0, isle: null, away: 0, dutyAt: 0, bedAt: 0, feedAt: 0 }); this.place(b, ...this.porch(b)); b.mind = this.life(b); }
    }
    this.truce();
    this.grow(this.fort(), Math.min(c.n, 4) * 120);   // каждый следующий клан приходит чуть богаче
    this.say(`⚔️ В долину пришёл новый клан «${clanName(c.n)}». Минут десять он обживается`);
    this.save();
  },
};
