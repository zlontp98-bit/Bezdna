// Арбалет у ботов: самые смелые сами добывают руду и хлопок, плавят металл в печи дома, делают арбалет с болтами
// и стреляют издалека. Рецепты и полёт болта те же, что у игрока (world.js, crossbow.js).
import { RULES } from '../world.js';
import { burn, METAL, ORE } from '../storage.js';
import { groundAt, solidAt } from '../solids.js';
import { BOW, MAN, fly } from '../crossbow.js';
import { ZAP, scatter } from '../zapper.js';
import { sfx } from '../sound.js';
import { weapon, BOT_DMG } from './fight.js';
import { bedSpots } from './bed.js';

const DT = 1 / 30, QUIVER = 6, BATCH = 4, HOT = 3, MAG = 24;   // меньше QUIVER болтов — делает ещё BATCH раз по рецепту
const BACK = 10;                            // ближе отходит, пока заряжает, м
export const ARCHERS = 2;                   // столько стрелков на сервере
export const SHOT = { near: 5, far: 48, high: 30, see: 30 };   // ближе near берётся за копьё; докуда стреляет, на сколько выше или ниже, откуда замечает игрока
const REST = { mx: 0, my: 0, jump: false, grab: false, sprint: false, why: 'целится' };
const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const blocked = (x, y, z) => solidAt(x, y, z, 0, true);
const count = (o, id) => (o?.slots || []).reduce((n, s) => n + (s?.id === id ? s.n : 0), 0);

// видна ли точка q из p: мешают и стены, и скалы
export function clear(p, q, h = 0.9) {
  const n = Math.ceil(Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z) / 0.25);
  for (let i = 1; i < n; i++) if (blocked(p.x + (q.x - p.x) * i / n, p.y + 1.15 + (q.y + h - p.y - 1.15) * i / n, p.z + (q.z - p.z) * i / n)) return false;
  return true;
}

export const Archers = {
  // автомат в руках: он есть и патроны не кончились
  auto(b) { return b.inv.zapper > 0 && b.inv.slug > 0; },
  ranged(b) { return this.auto(b) || (b.inv.crossbow > 0 && b.inv.bolt > 0); },
  // ---------- добыть и сделать ----------
  oven(b) {
    const o = this.world.auth.camp.objects.find((q) => q.kind === 'furnace' && q.by === b.home.id);
    if (o) burn(o, this.world.now());
    return o;
  },
  // место под печь: у стены, где не лягут спальники
  hearth(b) { const H = b.home, all = bedSpots(H.house, H.spot, this.floorOf(H), H.mirror); return all[H.big ? all.length - 1 : H.mates.length]; },
  // Одно дело ради арбалета. false — сейчас делать нечего, пусть займётся другим
  *arm(b) {
    if (!b.archer || !this.indoors(b).ok || b.away > this.world.now()) return false;
    const o = this.oven(b);
    if (o && !o.lit && count(o, METAL)) return yield* this.collect(b, o);
    if (b.inv.crossbow) {
      if ((b.inv.bolt || 0) < QUIVER) return yield* this.produce(b, 'bolt', BATCH);
      // нашлась пыль синих кристаллов — часть болтов делает огненными
      if (b.inv.bolt < QUIVER + 3 || (b.inv.firebolt || 0) >= HOT || this.total(b, 'dust') < RULES.recipes.firebolt.cost.dust) return false;
      return this.knows(b, 'firebolt') ? yield* this.produce(b, 'firebolt') : yield* this.learn(b, 'firebolt');
    }
    if (!this.knows(b, 'crossbow') && (yield* this.learn(b, 'crossbow'))) return true;
    const cost = RULES.recipes.crossbow.cost, short = Object.keys(cost).filter((id) => this.total(b, id) < cost[id]);
    if (!short.length) return this.knows(b, 'crossbow') && (yield* this.produce(b, 'crossbow'));
    if (this.rnd() < 0.5) return false;   // дом тоже надо строить
    if (short.includes('metal') && (yield* this.ore(b, cost.metal))) return true;
    return short.includes('cotton') && (yield* this.pluck(b));
  },
  // Кристальный автомат: делает только стрелок с пометкой gunner, и только когда арбалет уже есть, а дом закрыт
  *gunsmith(b) {
    if (!b.gunner || !b.inv.crossbow && !b.inv.zapper || !this.indoors(b).ok || b.away > this.world.now()) return false;
    const R = RULES.recipes, lack = (id) => Object.keys(R[id].cost).filter((i) => this.total(b, i) < R[id].cost[i]);
    if (b.inv.zapper) return (b.inv.slug || 0) < MAG && !lack('slug').length && (yield* this.produce(b, 'slug'));
    if (this.total(b, 'pdust') < R.zapper.cost.pdust) return false;   // пыль приносит из походов в пещеру
    if (!this.knows(b, 'zapper')) return yield* this.learn(b, 'zapper');
    const short = lack('zapper');
    if (!short.length) return yield* this.produce(b, 'zapper');
    if (this.rnd() < 0.6) return false;   // дом тоже надо строить
    if (short.includes('gear') && !lack('gear').length) return yield* this.produce(b, 'gear');
    return yield* this.ore(b, R.zapper.cost.metal);
  },
  // Накопить n металла: руда долины, печь дома, потом забрать готовое. false — сейчас ждать, пока плавится
  *ore(b, n) {
    const o = this.oven(b);
    if (o && !o.lit && count(o, METAL)) return yield* this.collect(b, o);
    const need = n - this.total(b, 'metal') - count(o, METAL) - count(o, ORE);
    if (need > this.total(b, ORE)) return yield* this.gather(b, 'iron');
    return need > 0 && !o?.lit && (yield* this.smelt(b, o, need));
  },
  // Сделать вещь по рецепту игрока k раз; чего нет при себе, берёт из сундука
  *produce(b, id, k = 1) {
    const R = RULES.recipes[id], cost = Object.fromEntries(Object.entries(R.cost).map(([i, n]) => [i, n * k])), name = R.name.toLowerCase();
    const short = () => Object.keys(cost).some((i) => (b.inv[i] || 0) < cost[i]);
    if (Object.keys(cost).some((i) => this.total(b, i) < cost[i]) || (short() && !(yield* this.fetch(b, cost)))) return false;
    if (short() || b.hp <= 0) return true;
    b.busy = true; b.doing = 'делает ' + name; b.av.held = 'hammer';
    yield* this.wait(3, 'делает ' + name);
    if (short() || b.hp <= 0) return true;
    for (const i in cost) b.inv[i] -= cost[i];
    b.inv[id] = (b.inv[id] || 0) + (R.n || 1) * k;
    b.av.held = b.inv.zapper ? 'zapper' : b.inv.crossbow ? 'crossbow' : b.arms;
    yield* this.wait(1, 'делает ' + name);
    return true;
  },
  // Печь ставит дома сам: положил руду и дрова, поджёг и ушёл по делам
  *smelt(b, o, need) {
    const cost = o ? {} : RULES.recipes.furnace.cost, at = o ? [o.x, o.y, o.z] : this.hearth(b);
    const want = { [ORE]: need, log: need + (cost.log || 0), stone: cost.stone || 0 };
    if (!at || Object.keys(want).some((id) => this.total(b, id) < want[id])) return false;
    const short = () => Object.keys(want).some((id) => (b.inv[id] || 0) < want[id]);
    if (short() && !(yield* this.fetch(b, want))) return false;
    if (short()) return true;
    b.busy = true; b.goal = 'идёт плавить руду';
    return yield* this.chamber(b, at, function* () {
      b.doing = 'плавит железо'; this.face(b, { x: at[0], z: at[2] });
      yield* this.wait(1.5, 'плавит железо');
      if (b.hp <= 0 || short()) return;
      o ||= this.camp(b, { op: 'place', obj: { kind: 'furnace', x: at[0], y: at[1], z: at[2], yaw: at[3], who: b.name } })?.obj;
      if (!o) return;
      for (const id in cost) b.inv[id] -= cost[id];
      for (const id of [ORE, 'log']) { b.inv[id] -= need; this.camp(b, { op: 'put', id: o.id, item: { id, n: need }, to: -1 }); yield* this.wait(0.5, 'плавит железо'); }
      this.camp(b, { op: 'fire', id: o.id, on: true });
    }.bind(this));
  },
  *collect(b, o) {
    b.busy = true; b.goal = 'идёт за металлом';
    return yield* this.chamber(b, [o.x, o.y, o.z], function* () {
      b.doing = 'достаёт металл из печи'; this.face(b, o);
      yield* this.wait(1.2, 'достаёт металл');
      if (b.hp > 0) this.camp(b, { op: 'take', id: o.id, list: o.slots.map((s, i) => s && { i, item: s.id, n: s.n, to: -1 }).filter(Boolean) });
    }.bind(this));
  },
  // Игра была закрыта: стрелок успел сделать арбалет сам
  armed(b, bag) {
    const { crossbow: { cost }, bolt } = RULES.recipes;
    if (!b.archer || b.inv.crossbow || bag.log < cost.log + BATCH || bag.stone < BATCH) return;
    bag.log -= cost.log + BATCH; bag.stone -= BATCH;
    if (!this.knows(b, 'crossbow')) b.home.known.push('crossbow');
    b.inv.crossbow = 1; b.inv.bolt = (b.inv.bolt || 0) + bolt.n * BATCH;
  },

  // ---------- стрелять ----------
  // Один ход стрелка в драке: прицелился и выстрелил или заряжает на ходу. false — цель не видно, надо подойти
  // Откуда стреляет: дозорный на стене перегибается через перила, иначе они закрывают всё внизу
  muzzle(b, q) {
    const p = b.av.pos, l = flat(p, q) || 1;
    return b.onWall && l > 3 ? { x: p.x + (q.x - p.x) / l * 2, y: p.y + 0.2, z: p.z + (q.z - p.z) / l * 2 } : p;
  },
  *snipe(b, foe) {
    const p = b.av.pos, q = foe.av.pos, now = this.world.now();
    if (!clear(this.muzzle(b, q), q)) return false;
    const auto = this.auto(b);
    b.av.held = auto ? 'zapper' : 'crossbow';
    if (now < Math.max(b.bowAt || 0, this.clan && foe === this.hero ? this.clan.volley : 0)) {   // клан стреляет в игрока по очереди
      this.face(b, q);
      const d = flat(p, q);
      if (!b.near || b.onWall) { yield { ...REST }; return true; }   // на стене не пляшет: упадёт
      if (b.frozen > 0.3 || this.rnd() < 0.02) { b.side = -(b.side || 1); b.frozen = 0; }   // упёрся — в другую сторону
      const a = Math.atan2(-(q.x - p.x), -(q.z - p.z)) + (b.side || 1) * (d < BACK ? 2.5 : 1.57);
      const safe = groundAt(p.x - Math.sin(a) * 1.4, p.z - Math.cos(a) * 1.4, p.y + 1) > p.y - 3;
      yield safe ? { mx: 0, my: 0.7, jump: false, grab: false, sprint: false, yaw: a } : { ...REST };
      return true;
    }
    if (foe === this.hero && now > (this.warnAt || 0)) { this.warnAt = now + 15000; this.say(`🏹 ${b.name} целится в тебя из ${auto ? 'автомата' : 'арбалета'}!`); }
    b.doing = 'целится: ' + foe.name;
    for (let t = 0, end = 0.9 + this.rnd() * 0.7; t < end && b.hp > 0 && !this.over(foe); t += DT) { this.face(b, q); yield { ...REST }; }
    if (auto) {
      while (foe === this.hero && this.world.now() < (this.clan?.volley || 0) && b.hp > 0 && !this.over(foe)) { this.face(b, q); yield { ...REST }; }   // клан не бьёт все разом
      return yield* this.burst(b, foe);
    }
    if (b.hp > 0 && !this.over(foe) && this.ranged(b) && clear(this.muzzle(b, q), q)) this.loose(b, foe);
    return true;
  },
  // Очередь из 4–6 пуль: прицел ведёт за врагом, но с опозданием, поэтому бегущего вбок задевает реже
  *burst(b, foe) {
    const q = foe.av.pos, at = { x: q.x, y: q.y, z: q.z };
    if (this.clan && foe === this.hero) this.clan.volley = this.world.now() + 2000;
    for (let n = 4 + Math.floor(this.rnd() * 3), t = 0; n > 0 && b.hp > 0 && !this.over(foe) && this.auto(b); t -= DT) {
      for (const k in at) at[k] += (q[k] - at[k]) * 0.22;
      if (t <= 0) {
        const m = this.muzzle(b, q);
        if (!clear(m, q)) break;
        const hero = foe === this.hero, o = { x: m.x, y: m.y + 1.15, z: m.z };
        const v = { x: at.x - o.x, y: at.y + (foe.beast?.K.aim ?? (hero && this.player.sneaking ? 0.5 : 0.75)) - o.y, z: at.z - o.z }, l = Math.hypot(v.x, v.y, v.z) || 1;
        for (const k in v) v[k] /= l;
        scatter(v, 0.03 + 0.035 * b.T.clumsy, this.rnd);
        for (const k in v) v[k] *= ZAP.speed;
        b.inv.slug--; b.shots = (b.shots || 0) + 1; b.av.shotT = 0.5;
        this.bolts.push({ b, o, v, t: 0, slug: true, view: this.slug?.({ ...o }, { ...v }) });
        n--; t += 1 / ZAP.rate;
      }
      this.face(b, q); yield { ...REST };
    }
    b.bowAt = this.world.now() + 1400 + this.rnd() * 1400;
    return true;
  },
  loose(b, foe) {
    const p = b.av.pos, q = foe.av.pos, hero = foe === this.hero, m = this.muzzle(b, q), o = { x: m.x, y: m.y + 1.15, z: m.z };
    const T = Math.hypot(q.x - o.x, q.y - o.y, q.z - o.z) / BOW.speed, u = hero ? this.player.vel : foe.av.vel, lead = T * this.rnd();   // упреждение берёт на глаз
    const v = { x: q.x + (u?.x || 0) * lead - o.x, y: q.y + (foe.beast?.K.aim ?? (hero && this.player.sneaking ? 0.55 : 0.8)) + BOW.g * T * T / 2 - o.y, z: q.z + (u?.z || 0) * lead - o.z };
    const l = Math.hypot(v.x, v.y, v.z) || 1, miss = l * (0.008 + 0.014 * b.T.clumsy), off = () => (this.rnd() + this.rnd() - 1) * 2 * miss;
    v.x += off(); v.y += off() * 0.6; v.z += off();
    for (const k in v) v[k] *= BOW.speed / l;
    const hot = b.inv.firebolt > 0;
    b.inv[hot ? 'firebolt' : 'bolt']--; b.shots = (b.shots || 0) + 1;
    b.bowAt = this.world.now() + BOW.reload * 1000 + this.rnd() * 1500;
    b.shotAt = this.world.now(); b.av.shotT = 1;
    if (this.clan && hero) this.clan.volley = this.world.now() + 1800;
    if (this.heard(p)) { sfx('swing', 0.8); sfx('doorClose', 0.3); }
    this.bolts.push({ b, o, v, t: 0, hot, view: this.arrow(o, v, hot) });
  },
  // Болты ботов в полёте: своих не задевают
  flight() {
    if (!this.bolts.length) return;
    this.bolts = this.bolts.filter((s) => {
      const { b } = s, list = [], add = (c, y1 = MAN.y1) => list.push({ ...MAN, y1, x: c.av.pos.x, y: c.av.pos.y, z: c.av.pos.z, c });
      for (const c of this.list) if (c !== b && c.hp > 0 && !c.gone && !c.hidden && !this.friends(b, c)) add(c);
      if (!this.hero.dead()) add(this.hero, this.player.sneaking ? 1 : MAN.y1);
      const web = b.war?.foe;   // паук ниже человека, целятся чуть выше спины
      if (web?.spider && web.hp > 0) list.push({ x: web.av.pos.x, y: web.av.pos.y, z: web.av.pos.z, y0: -0.4, y1: 0.95, r: 0.65, head: 9, c: web });
      if (web?.beast && web.hp > 0) list.push(...web.marks().map((m) => ({ ...m, c: web })));
      const hit = fly(s.o, s.v, DT, blocked, list, s.slug ? ZAP.g : BOW.g);
      if (!hit) return (s.t += DT) < (s.slug ? ZAP.far / ZAP.speed : BOW.far / BOW.speed);
      if (hit.stop) return false;
      if (s.view) s.view.cut = true;
      const { c } = hit.t, W = weapon((s.slug ? 'slug' : s.hot ? 'firebolt' : 'bolt') + (hit.head ? 'Head' : '')), dmg = Math.round(W.dmg * BOT_DMG), push = W.push ?? 1;
      b.hits = (b.hits || 0) + 1;
      // поджигает только под тем, в кого попал: мимо цели чужие дома не палит
      if (s.hot) this.send(b, { type: 'fire', kind: 'bolt', x: c.av.pos.x, y: c.av.pos.y, z: c.av.pos.z });
      if (c !== this.hero) { this.wound(c, dmg, b, false, push); return false; }
      const l = Math.hypot(s.v.x, s.v.z) || 1;
      c.av.hitFrom = { x: b.av.pos.x, z: b.av.pos.z }; c.hurt(dmg); this.player.vel.x += s.v.x / l * 2 * push; this.player.vel.z += s.v.z / l * 2 * push;
      return false;
    });
  },
};
