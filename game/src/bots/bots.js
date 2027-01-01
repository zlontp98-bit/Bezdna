// Боты-соседи на серверах: добывают, строят дома и ходят по долине по тем же правилам, что и игрок.
// Рядом с игроком бот — настоящий герой (player.js: бежит, лезет, срывается), вдали — точка, которая
// скользит по найденной дороге: так восемь ботов почти ничего не стоят телефону.
import * as THREE from '../../vendor/three.min.js';
import { Fishers, KEEP_FISH } from './fisher.js';
import { Hunters } from './hunter.js';
import { Pilots } from './pilot.js';
import { Tailors } from './tailor.js';
import { ARMOR } from '../armor.js';
import { Shovers } from './shover.js';
import { Perches } from './perch.js';
import { floorAt, firmFirst, rests, lane } from './sites.js';
import { boost, stepFx } from '../fish.js';
import { FINDS, findBow } from '../finds.js';
import { FOOD } from '../vitals.js';
import { basePose } from '../act-pose.js';
import { Player, U_LURE, FALL_SAFE, FALL_HP } from '../player.js';
import * as B from '../build/engine.js';
import * as U from '../build/upkeep.js';
import { RULES, rockRule } from '../world.js';
import { UW, uwGround, uwInside, meadow, uwCanBuild, nearLake } from '../underworld.js';
import { caveBounds } from '../cave.js';
import { groundAt, wallBetween } from '../solids.js';
import { limbPoint } from '../mother-tree.js';
import { SITES } from '../workshop.js';
import { sfx } from '../sound.js';
import { valleySite } from '../valley-sites.js';
import { ROADS } from '../valley-alps.js';
import { TEMPLE_FLOOR } from '../valley-plan.js';
import { HALF } from '../temple-plan.js';
import { Nav } from './nav.js';
import { Bark, turn } from './bark.js';
import { ITEMS, HOT, BAG } from '../inventory.js';
import { Fights, sight } from './fight.js';
import { Raids } from './raid.js';
import { Beds, ANEW } from './bed.js';
import { Archers, ARCHERS } from './archer.js';
import { Clans } from './clan.js';
import { Diary } from './diary.js';
import { deepPath, deepKey } from './deepnav.js';
import * as LIFT from '../lift-plan.js';
import { ROUTES } from './routes.js';
import { MOUTHS, inCrypt, UP as UPPER } from '../crypt-plan.js';
import { PLANS, STAGES, layout, entry, houseSteps, stepCost, stepDone, findPiece } from './house.js';

const DT = 1 / 30;
const NEAR = 55, SEEN = 150;     // ближе — настоящая физика; дальше SEEN героя не рисуем
const POLITE = 14;               // деревья и камни ближе к игроку боты не трогают
const SEARCH = 1.2;              // мс на кадр на поиск дорог для всех ботов вместе
const WALK = 5.4, CLIMB = 2;     // скорость вдали от игрока, м/с
const SAVE_EVERY = 10;
const SWING = 0.42;
const still = { mx: 0, my: 0, jump: false, grab: false, sprint: false };
const CALM = new Set(['сидит дома', 'прячется']);   // так и задумано, это не ошибка
const stands = {}, stand = (why) => (stands[why] ||= { ...still, why });   // стоит на месте, и понятно почему
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
// Заброшенный храм у луча: этажей несколько, долинная сетка его не знает. Вход — по лестнице со стороны +X
const GATE = [UW.CX + HALF + 12, UW.CZ];
const inTemple = (p) => Math.max(Math.abs(p.x - UW.CX), Math.abs(p.z - UW.CZ)) < HALF + 1 && p.y > UW.Y0 + TEMPLE_FLOOR - 0.5;

// Характеры. houses — какие дома умеет, tier — до чего улучшает, carry — сколько брёвен копит за ходку,
// roam — как часто гуляет, trip — как часто уходит на другие уровни (доля дел), stock — запас, после которого отдыхает,
// clumsy — как часто ошибается: срывается, хватает не тот инструмент, ставит не ту стену. nosy — чужих не сторонится и сам нападает,
// where — где селится, если живёт сам или главный в команде: 'hill' — в горах, 'tree' — на ветке большого дерева, иначе на поляне,
// brave — смелость: 0 — всегда убегает, 1 — дерётся до конца. raid — водит ли в рейды и как часто, spear — делает себе копьё (остальные дерутся топором)
export const TRAITS = {
  builder: { name: 'строитель', houses: ['hall', 'manor', 'keep', 'villa'], tier: 3, bars: true, lock: true, carry: 18, roam: 0.12, trip: 0.01, stock: 300, clumsy: 0.4, brave: 0.55 },
  gatherer: { name: 'собиратель', houses: ['quad', 'hall', 'post', 'cottage'], tier: 2, lock: true, carry: 24, roam: 0.14, trip: 0.035, stock: 500, clumsy: 0.6, brave: 0.45 },
  raider: { name: 'задира', houses: ['fort', 'quad', 'star'], tier: 2, lock: true, carry: 15, roam: 0.25, trip: 0.03, stock: 300, clumsy: 1, nosy: true, brave: 1, raid: 1, spear: true, bow: true },
  loner: { name: 'одиночка', where: 'hill', houses: ['bunker', 'nook', 'den', 'star'], tier: 2, bars: true, lock: true, carry: 12, roam: 0.16, trip: 0.035, stock: 300, clumsy: 0.5, brave: 0.7, raid: 0.5, spear: true, bow: true },
  coward: { name: 'трусишка', where: 'hill', houses: ['bunker', 'fort', 'star'], tier: 2, bars: true, lock: true, carry: 9, roam: 0.08, trip: 0.01, stock: 250, clumsy: 0.9, brave: 0 },
  climber: { name: 'скалолаз', where: 'tree', houses: ['den', 'nook', 'post', 'cottage'], tier: 1, lock: true, carry: 12, roam: 0.4, trip: 0.07, stock: 200, clumsy: 0.4, brave: 0.5, spear: true },
  // клан (clan.js): живут на одной базе, у каждого своё дело
  mason: { name: 'строитель клана', houses: ['citadel'], tier: 3, bars: true, lock: true, carry: 24, roam: 0.01, trip: 0, stock: 300, clumsy: 0.3, brave: 0.5 },
  farmer: { name: 'сборщик', houses: ['post'], tier: 2, lock: true, carry: 30, roam: 0.02, trip: 0.03, stock: 300, clumsy: 0.5, brave: 0.4 },
  guard: { name: 'дозорный', houses: ['post'], tier: 2, bars: true, lock: true, carry: 18, roam: 0.03, trip: 0, stock: 300, clumsy: 0.5, brave: 0.9, spear: true, bow: true },
  thug: { name: 'налётчик', houses: ['post'], tier: 2, lock: true, carry: 15, roam: 0.05, trip: 0.03, stock: 300, clumsy: 0.8, nosy: true, brave: 1, raid: 1, spear: true },
  tower: { name: 'башенник', where: 'hill', houses: ['post', 'keep'], tier: 3, bars: true, lock: true, carry: 18, roam: 0.18, trip: 0.02, stock: 300, clumsy: 0.7, brave: 0.6, raid: 0.4, spear: true },
};
const TEAM_HOUSES = { 2: ['hall', 'post', 'fort', 'villa'], 3: ['manor', 'keep', 'fort', 'villa'] };
// Копят, а не спускают всё на дом: сколько брёвен и камня должно оставаться в запасе на каждом этапе (на одного жильца)
// и сколько ещё надо отложить, прежде чем этап начать
const FEED_LOW = 3, FEED_H = 8;   // запас в Сердце: меньше трёх часов игры — пора нести, кладут на восемь
const RESERVE = [0, 20, 40, 60, 60, 60], PORTION = 90;
const KEEP = new Set(['spear', 'charge', 'crossbow', 'bolt', 'firebolt', 'zapper', 'slug', 'molotov', 'rod', 'potion', 'glider', ...Object.keys(ARMOR)]);   // носят с собой
const DRESSED = Object.fromEntries(Object.keys(ARMOR).map((id) => [id, 1]));   // броня всегда на себе
const CREW = 4;       // столько строителей сразу работает на базе клана
const CAUTION = 14;   // ближе к чужому боту осторожные не подходят, м

// Поляны под дома: ровно, внутри зоны стройки, рядом лес, поодаль от места прибытия и друг от друга
export function pickSpots(n, nav, trees, busy = [], rnd = Math.random) {
  const all = [];
  for (let a = 0; a < Math.PI * 2; a += 0.07) for (const r of [97, 108, 120, 130]) {
    const x = UW.CX + r * Math.cos(a), z = UW.CZ + r * Math.sin(a);
    if (Math.hypot(x - UW.CX - 100, z - UW.CZ) < 40) continue;
    let lo = 1e9, hi = -1e9, ok = true;
    for (let i = -8; ok && i <= 8; i += 2) for (let j = -8; j <= 8; j += 2) {
      const y = uwGround(x + i, z + j);
      if (y === null || !meadow(x + i, z + j) || !uwCanBuild(x + i, y + 0.5, z + j) || nav.height(nav.cell(x + i, z + j)) > 1e8) { ok = false; break; }
      lo = Math.min(lo, y); hi = Math.max(hi, y);
    }
    if (!ok || hi - lo > 1.5) continue;
    const wood = trees.map((t) => dist(t, { x, z })).sort((p, q) => p - q).slice(0, 6).reduce((s, d) => s + d, 0) / 6;
    all.push({ x: +x.toFixed(2), z: +z.toFixed(2), score: wood + rnd() * 25 });
  }
  all.sort((p, q) => p.score - q.score);
  // как можно дальше друг от друга; тесно — ближе, но не ближе двух кругов Сердца
  let out = [];
  for (let gap = 125; gap >= B.HEART_R * 2 + 3 && out.length < n; gap -= 9) {
    const now = [];
    for (const s of all) if (now.length < n && ![...busy, ...now].some((q) => dist(q, s) < gap)) now.push(s);
    if (now.length > out.length) out = now;
  }
  return out.map((s) => ({ x: s.x, z: s.z, r: +(rnd() * Math.PI).toFixed(3) }));
}

const FACES = ['wall', 'doorway', 'window'];   // стены, которые бот может перепутать
export class Bots {
  // cast — [{ id, name, color, trait, team? }]: у команды один дом на всех; trees и rocks — списки { id, x, y, z, s } (chop.js, mine.js)
  // giants — деревья у луча (grove.js), up — лес и камни на лугу у лагеря { log, stone }, lift — подъёмник (ящики станции),
  // raids — ходят ли боты в рейды; hero — { hurt, dead, hp } игрока для драк, say(текст) — подсказка на экран; seen(точка) — видит ли её игрок; shoots() — золотые побеги на ветках больших деревьев, cutShoot(побег, x, z) — срубить; finds() — кристаллы и грибы пещер, cotton() — кусты хлопка в долине, iron — железная руда долины, arrow(точка, скорость) — показать болт, slug — пулю автомата, crack(номер) — бочка дрожит от удара
  constructor({ world, store, player, trees, rocks, cast, giants = [], up = { log: [], stone: [] }, lift = null, shoots = () => [], cutShoot = () => 0, finds = () => [], cotton = () => [], animals = () => [], iron = [], arrow = () => null, slug = () => null, crack = () => {}, shake = () => {}, seen = null, hero = {}, say = () => {}, raids = true, clan = null, rnd = Math.random }) {
    Object.assign(this, { world, store, player, trees, rocks, giants, up, lift, shoots, cutShoot, finds, cotton, animals, iron, arrow, slug, bolts: [], crack, shake, raids, rnd });
    // игрок глазами ботов: hurt(урон), dead(), hp()
    this.hero = { name: 'ты', av: player, hurt: () => {}, dead: () => false, hp: () => 100, ...hero }; this.say = say;
    this.seen = seen || ((p) => dist(p, player.pos) < 35);
    // мини-данжи (последнее число в записи) боты не обирают: они для игрока
    this.barrels = SITES.map((q, i) => ({ ...valleySite(q), i })).filter((q) => q.x !== undefined && SITES[q.i][4] === undefined && !(q.y > UW.Y0 + TEMPLE_FLOOR + 12));   // на третий этаж храма боту не подняться
    this.nav = new Nav(player.cells);
    this.diary = new Diary(store, () => world.now());
    this.sore = new Map();        // клетка → надбавка: тут уже застревали, обходим
    for (const e of this.diary.list.values()) if (e.kind === 'stuck' && uwInside(e.at[0], e.at[2], e.at[1] + 1)) this.shun(e.at[0], e.at[2], e.n);
    this.blind = new Map();       // вещь или место → до какого времени туда не ходить: дороги нет
    this.taken = new Map();       // дерево или камень → бот, который к нему идёт
    this.peers = new Map();       // для RemotePlayers: рисует их так же, как друзей по Wi-Fi
    this.pace = SEARCH; this.order = [];
    this.meadowTop = UW.Y0 + 12;   // выше — уже горы
    this.acc = 0; this.saveT = 0; this.budget = 0;
    this.stage = new THREE.Group();   // собственные модели физики в сцену не попадают
    let old = {};
    try { old = JSON.parse(store.get('bezdna.bots', '{}')) || {}; } catch (_) { /* начнут заново */ }
    this.off = world.on((ev) => this.onEvent(ev));
    this.where = new Map(world.auth.base.pieces.map((p) => [p.id, p]));   // где стояла деталь: в ответе о сносе есть только номер
    if (clan) cast = this.found(clan, old, cast);
    const kept = old.list || {}, bases = old.bases || {}, groups = [];
    for (const c of cast) {
      const g = c.team && groups.find((q) => q[0].team === c.team);
      if (g) g.push(c); else groups.push([c]);
    }
    this.list = []; this.bases = [];
    // арбалет делают только самые смелые
    const brave = (c) => TRAITS[c.trait]?.brave || 0;
    this.archers = new Set(cast.filter((c) => TRAITS[c.trait]?.bow).sort((p, q) => brave(q) - brave(p)).slice(0, clan ? clan.archers : ARCHERS).map((c) => c.id));
    // дома первой версии сносим: соседи переезжают в новые, по гайдам, и сразу строят на столько же.
    // До третьей версии все жили на полянах: кому положено, один раз перебираются в горы и на дерево. Чья поляна ушла под озеро — тоже переезжает.
    // В четвёртой версии скалы у луча новые: горные дома ставим заново, иначе они висели бы в воздухе или сидели в камне
    const moved = new Map(), wet = (g) => { const s = bases[g[0].id]?.spot; return !!s && nearLake(s.x, s.z, 9); }, where = (g) => TRAITS[g[0].trait]?.where || '';
    for (const g of groups) if (!(old.v >= 2) || wet(g) || (old.v === 2 && where(g)) || (old.v === 3 && where(g) === 'hill')) {
      for (const c of g) moved.set(c.id, this.moveOut(c.id, kept[c.id]));
      if ((wet(g) || where(g)) && bases[g[0].id]) delete bases[g[0].id].spot;
    }
    const busy = [...groups.map((g) => bases[g[0].id]?.spot).filter(Boolean), ...world.auth.base.pieces.filter((p) => p.t === 'heart')];
    const sites = new Map(), take = (g, q) => { if (q) { sites.set(g, q); busy.push(q.spot); } };
    for (const g of groups) if (where(g) && !bases[g[0].id]?.spot) take(g, this.findSite(where(g), this.styles(g), busy));
    if (clan) this.lands(groups.filter((g) => !bases[g[0].id]?.spot), groups, bases).forEach(([g, spot]) => sites.set(g, { spot }));
    const rest = groups.filter((g) => !bases[g[0].id]?.spot && !sites.has(g)), spots = pickSpots(rest.length, this.nav, trees, busy, rnd);
    for (const g of groups) {
      const site = sites.get(g), spot = bases[g[0].id]?.spot || site?.spot || spots.shift();
      if (!spot) continue;   // места не хватило — этих ботов не будет
      const H = this.settleIn(g, spot, { ...bases[g[0].id], ...(site?.house && { house: site.house, mirror: site.mirror }) });
      for (const c of g) this.list.push(this.make(c, H, moved.has(c.id) ? { ...kept[c.id], pos: null } : kept[c.id]));
      const work = g.reduce((n, c) => n + (moved.get(c.id) || 0), 0);
      if (work) this.grow(H, work);
    }
    this.heroRaid = Math.max(old.heroRaid || 0, world.now() + this.HERO_FIRST);   // раньше дом игрока не трогают
    if (clan) this.truce();
    const idle = old.at ? (world.now() - old.at) / 60000 : 0;
    if (idle > 1 && !this.clan?.down) this.catchUp(Math.min(idle, clan ? clan.away : 480));
    this.save();
  }

  // Дом и всё, что у жильцов общее. Стройка, двери и сундуки идут от имени первого из них
  styles(group) { return this.clan ? TRAITS[group[0].trait].houses : TEAM_HOUSES[Math.min(3, group.length)] || (TRAITS[group[0].trait] || TRAITS.gatherer).houses; }
  settleIn(group, spot, s = {}) {
    const [c] = group, T = TRAITS[c.trait] || TRAITS.gatherer, list = this.styles(group);
    const H = {
      id: c.id, name: c.team || c.name, T, spot, mates: [], house: PLANS[s.house] ? s.house : list[(this.rnd() * list.length) | 0], mirror: s.mirror ?? this.rnd() < 0.5,
      flaw: s.flaw ?? (this.rnd() < T.clumsy * 0.7 ? (this.rnd() * 12) | 0 : -1), open: s.open || 0, known: s.known || (s.study ? ['charge'] : []), denials: 0, pause: 0, full: false, guest: null,
      crew: new Map(), get builder() { return this.crew.size >= (this.big ? CREW : 1); },   // кто сейчас строит: бот → шаг
    };
    if (c.big) { H.big = true; Object.defineProperty(H, 'guest', { get: () => null, set() {} }); }   // на базе клана в дверь ходят все сразу
    if (c.post) H.post = true;
    this.plan(H);
    this.bases.push(H);
    return H;
  }
  make(c, H, s = {}) {
    const lure = U_LURE.value.clone(), av = new Player(this.stage, new THREE.Vector3(H.spot.x, 0, H.spot.z), []);
    U_LURE.value.copy(lure);
    av.cells = this.player.cells; av.noHouse = av.ghost = true;   // боты по домам не лазают
    const b = {
      ...c, T: TRAITS[c.trait] || TRAITS.gatherer, archer: this.archers.has(c.id), gunner: !this.clan && c.id === [...this.archers][0], home: H, av, inv: { log: 0, stone: 0, ...s.inv }, hp: s.hp ?? 100,
      get spot() { return H.spot; }, get steps() { return H.steps; }, get house() { return H.house; },
      deaths: s.deaths || 0, doing: '', near: false, rest: 0, look: 0, lookCd: 0, phase: 0, mile: 0, oops: 0, shyAt: 0,
      clan: c.clan || c.team, get arms() { return this.inv.spear ? 'spear' : 'axe'; }, war: null, truce: 0, band: null, raidAt: this.world.now() + (6 + this.rnd() * 8) * 60000, pickAt: this.world.now() + (3 + this.rnd() * 4) * 60000,
    };
    H.mates.push(b);
    // ушёл в пещеры, а игру закрыли — начнёт от дома
    this.place(b, ...(s.pos && uwInside(s.pos[0], s.pos[2], s.pos[1] + 1) ? s.pos : this.porch(b)));
    b.mind = this.life(b);
    return b;
  }
  plan(H) {
    const y = this.floorOf(H);
    H.steps = firmFirst(houseSteps(H.house, H.spot, y, { ...H.T, flaw: H.flaw, mirror: H.mirror })).filter((s) => !(H.spot.bare && s.p?.t === 'steps'));
    H.entry = entry(H.house, H.spot, y, H.mirror);
    if (H.big) { this.regate(H); this.ledger(H); }
    this.yardOf(H);
  }
  // верх фундаментов: как у стоящих, а у нового дома — по самой высокой земле под ним
  floorOf(H) {
    const { x, y, z } = H.spot, old = this.world.auth.base.pieces.find((p) => B.isFnd(p.t) && p.by === H.id && dist(p, H.spot) < 14);
    return old ? old.y : y ?? floorAt(H.house, H.spot, H.mirror, uwGround(x, z) + 0.5);
  }
  // Съезжает из старого дома: детали и сундук убирает, запас уносит. Возвращает, сколько дел было вложено в дом
  moveOut(id, s) {
    const ids = [];
    const stock = {};   // и запас из Сердца
    let work = 0;
    for (const p of this.pieces()) if (p.by === id) { ids.push(p.id); work += 1 + p.g; for (const k in p.stock || {}) stock[k] = (stock[k] || 0) + p.stock[k]; }
    const b = { id, inv: { log: 0, stone: 0, ...s?.inv }, home: { id } };
    this.list.push(b);
    for (const o of this.boxes(b)) this.takeAll(b, o);
    for (const o of this.world.auth.camp.objects.filter((q) => q.by === id && ['bedroll', 'furnace'].includes(q.kind))) { this.takeAll(b, o); delete b.inv[o.kind]; }
    this.list.pop();
    for (const k in stock) b.inv[k] = (b.inv[k] || 0) + stock[k];
    if (s) s.inv = b.inv;
    if (ids.length) {
      this.world.auth.base.pieces = this.pieces().filter((p) => p.by !== id);
      this.world.emit({ type: 'bRemoved', ids, by: id, at: this.world.now(), fell: 0 });
      this.world.unsaved = true;
    }
    return work;
  }
  takeAll(b, o) {
    const list = (o.slots || []).map((q, i) => q && { i, item: q.id, n: q.n, to: -1 }).filter(Boolean);
    if (list.length) this.camp(b, { op: 'take', id: o.id, list });
    this.camp(b, { op: 'fold', id: o.id });
    delete b.inv.stash;
  }
  porch(b) {
    const Y = b.home.yard;
    if (Y) return [...Y[Math.max(0, b.home.mates.indexOf(b)) % Y.length]];
    const [dx, dz] = B.rot(1 - 1.4 * Math.max(0, b.home.mates.indexOf(b)), 8.5, b.spot.r), x = b.spot.x + dx, z = b.spot.z + dz;
    return [x, uwGround(x, z), z];
  }
  place(b, x, y, z) {
    const a = b.av;
    a.pos.set(x, y, z); a.vel.set(0, 0, 0); a.safe.copy(a.pos); a.viewPos.copy(a.pos); a.fallTop = y;
    a.grounded = true; a.climbing = false; a.face = a.mantle = a.down = a.loose = a.jolt = null; a.sliding = false; a.fell = false; a.landHurt = 0;
  }

  // ---------- мир ----------
  onEvent(ev) {
    const q = ev.piece;
    // чей-то дом ломают: q — деталь, по которой попали
    if (this.list && (ev.type === 'bHurt' || ev.broke)) {
      const w = q || this.where.get(ev.id ?? ev.ids[0]), H = w && this.bases.find((c) => c.id === w.by), foe = this.actor || (ev.by === this.world.me ? this.hero : this.list.find((c) => c.id === ev.by));
      if (H && foe && foe.home !== H) this.siege(H, foe);
    }
    if (this.clan && this.bases) this.tally(ev);
    if (q && ev.type === 'bPlaced') { this.nav.forget(q.x, q.z); this.where.set(q.id, q); }
    if (ev.type === 'bRemoved') for (const id of ev.ids) {
      const w = this.where.get(id);
      if (w) { this.nav.forget(w.x, w.z); this.where.delete(id); }
    }
    // спальник сломали: хозяин стелет новый не сразу, а дом защищают
    if (this.list && ev.type === 'camp' && ev.op === 'hit' && ev.obj?.kind === 'bedroll') {
      const H = this.bases.find((c) => c.id === ev.obj.by), foe = this.actor || (ev.by === this.world.me ? this.hero : null);
      const own = ev.gone && H?.mates.find((m) => m.name === ev.obj.who);
      if (own) own.bedAt = this.world.now() + ANEW;
      if (H && foe && foe.home !== H) this.siege(H, foe);
    }
    // решение по дому приходит на имя дома, а платит и получает тот, кто делал
    const b = this.actor || this.list?.find((c) => c.id === ev.by);
    if (!b) return;
    if (ev.type === 'camp') {   // сундук: взятое и не поместившееся — боту
      b.reply = ev;
      for (const s of [...(ev.got || []).map((g) => g.item), ev.back]) if (s) b.inv[s.id] = (b.inv[s.id] || 0) + s.n;
      return;
    }
    if (ev.type === 'bDenied') b.denied = ev.why;
    for (const got of [ev.reward, ev.got, ev.refund]) for (const id in got || {}) b.inv[id] = (b.inv[id] || 0) + got[id];
    for (const id in ev.cost || {}) b.inv[id] = (b.inv[id] || 0) - ev.cost[id];
  }
  send(b, ev, id = b.id) { const was = this.actor; this.actor = b; try { this.world.fromBot(id, ev); } finally { this.actor = was; } }
  // стройка, двери и замки — от имени дома
  act(b, ev) { b.denied = ''; this.send(b, ev, /^b[A-Z]/.test(ev.type) ? b.home.id : b.id); return !b.denied; }
  pieces() { return this.world.auth.base.pieces; }
  // Сделан ли шаг и какой следующий. У базы клана сотни деталей, поэтому сделанное отмечено заранее (clan.js, tally)
  done(b, s) { return b.home.big ? !!s.ok : stepDone(this.near(b), s); }
  nextStep(b) {
    const H = b.home;
    if (!H.big) { const all = this.near(b); return H.steps.find((s) => !stepDone(all, s)); }
    const busy = new Set(H.crew.values());
    return H.steps.find((s) => !s.ok && !busy.has(s) && (!s.late || this.handy(b, s)));
  }
  near(b) { const all = this.pieces(); return all.filter((p) => dist(p, b.spot) < 30); }
  ready(kind, t) {
    const at = this.world.auth[kind === 'log' ? 'cut' : 'mined'][t.id];
    return at === undefined || this.world.now() - at > (kind === 'log' ? RULES.tree.regrowMs(t.id) : rockRule(t.id).respawnMs(t.id)) + 3000;
  }

  // ---------- движения (генераторы: каждый yield — ввод на один шаг в 1/30 с) ----------
  *wait(s, why = 'ждёт') { for (let t = 0; t < s; t += DT) yield stand(why); }
  shun(x, z, n = 1) { const k = this.nav.cell(x, z); this.sore.set(k, Math.min(24, (this.sore.get(k) || 0) + 8 * n)); }
  // Поиск дороги. Рядом с игроком не ждёт ответа столбом, а идёт в нужную сторону, пока там ровно.
  // Чем ближе цель, тем раньше сдаётся: иначе недоступное место рядом обыскивает полдолины
  *search(b, x, z, reach, bad) {
    const p = b.av.pos, d = dist(p, { x, z }), limit = d > 200 ? 300000 : Math.min(60000, 5000 + d * d * 6), N = this.nav;
    const g = N.path(p.x, p.z, x, z, reach, bad, limit, this.sore), a = Math.atan2(x - p.x, z - p.z);
    for (;;) {
      while (this.budget > 0) {
        const t0 = performance.now(), r = g.next();
        this.budget -= performance.now() - t0;
        if (r.done) {
          if (!r.value) {
            this.diary.note('noway', b, p, `цель ${Math.round(x)}, ${Math.round(z)}`);
            const i = b.isle;   // сколько раз отсюда не нашлось дороги: может, стоит там, откуда не слезть
            b.isle = i && Math.hypot(p.x - i.x, p.z - i.z) < 25 ? { ...i, n: i.n + 1 } : { x: p.x, z: p.z, n: 1 };
          }
          return r.value;
        }
      }
      b.waits = true;
      const flat = b.near && b.av.grounded && b.av.st > 45 && dist(p, { x, z }) > 6 && [1, 2].every((k) => Math.abs(N.height(N.cell(p.x + Math.sin(a) * k, p.z + Math.cos(a) * k)) - p.y) < 0.6);
      yield flat ? { mx: 0, my: 0.8, jump: false, grab: false, sprint: false, yaw: a + Math.PI } : stand('ищет дорогу');
    }
  }
  *think(b, g) {
    for (;;) {
      while (this.budget > 0) {
        const t0 = performance.now(), r = g.next();
        this.budget -= performance.now() - t0;
        if (r.done) return r.value;
      }
      b.waits = true;
      yield stand('ищет дорогу');
    }
  }
  // Топчется на месте: шаг в сторону, осмотрелся, ещё шаг. К обрыву не подходит
  *fidget(b, s) {
    const p = b.av.pos;
    for (let t = 0; t < s && b.hp > 0;) {
      const a = this.rnd() * Math.PI * 2, y = groundAt(p.x + Math.sin(a) * 1.6, p.z + Math.cos(a) * 1.6, p.y + 0.9), go = b.near && b.av.grounded && Math.abs(y - p.y) < 1;
      for (let k = 0.4 + this.rnd() * 0.5; k > 0; k -= DT, t += DT) yield go ? { mx: 0, my: 0.6, jump: false, grab: false, sprint: false, yaw: a + Math.PI } : stand('осматривается');
      for (let k = 0.3 + this.rnd() * 0.8; k > 0; k -= DT, t += DT) yield stand('осматривается');
    }
  }
  // Ждёт, пока игрок отвернётся, но не больше s секунд
  *unseen(b, s) { for (let t = 0; t < s && b.near && this.seen(b.av.pos) && sight(this.player.pos, b.av.pos); t += 1.5) yield* this.fidget(b, 1.5); }
  // Дойти до точки. Возвращает true, если дошёл
  *go(b, x, z, reach = 0.9, y) {
    const ok = yield* this.walk(b, x, z, reach, y);
    b.lost = ok ? 0 : (b.lost || 0) + 1;
    return ok;
  }
  // Свалился туда, откуда нет дороги домой: выбирается, пока игрок не смотрит
  *rescue(b) {
    b.lost = 0; b.isle = null;
    const [x, y, z] = this.porch(b);
    if (yield* this.walk(b, x, z, 3)) return;
    yield* this.unseen(b, 40);
    if (b.hp > 0) this.place(b, x, y, z);
  }
  // Вдали от игрока: скользит к следующей точке. true — дошёл до неё
  glide(b, q) {
    const a = b.av, p = a.pos, dx = q[0] - p.x, dy = q[1] - p.y, dz = q[2] - p.z, h = Math.hypot(dx, dz);
    const move = Math.min(1, DT / Math.max(1e-4, h / WALK + (dy > 0.8 ? dy / CLIMB : 0)));
    const x = p.x + dx * move, y = p.y + dy * move, z = p.z + dz * move;
    if (h > 0.01) a.facing = Math.atan2(dx, dz);
    // стены домов держат и того, кто идёт без физики: b.wall — сколько секунд он в неё упирается
    // (через перила и низкие стенки перелезает, Сердце и печка ему не помеха)
    const w = wallBetween(p.x, p.y, p.z, x, y, z);
    if (w?.base && Math.min(w.hx, w.hz) < 0.2 && w.top > p.y + 1.3) { b.wall = (b.wall || 0) + DT; b.wallAt = w; return false; }
    b.wall = 0;
    p.set(x, y, z);
    b.mile += h * move;
    const done = move >= 0.999 || h < 0.05;
    if (done && !b.near && Math.abs(dy) > 2.2 && this.rnd() < 0.04 * b.T.clumsy) b.slip = true;
    return done;
  }
  // Упёрся в стену b.wallAt. Закрытую дверь открывает, а запертую в чужом доме рубит, чтобы выйти. true — путь свободен
  *unblock(b) {
    const w = b.wallAt, find = () => this.pieces().find((q) => q.door && !q.door.open && dist(q, w) < 0.3 && Math.abs(q.y - w.bottom) < 0.5), q = find();
    b.wall = 0;
    if (!q) { this.diary.note('stuck', b, b.av.pos, 'стена'); yield* this.pry(b); return false; }
    if (B.canOpen(b.home.id, q)) { this.act(b, { type: 'bDoor', id: q.id }); yield* this.wait(0.35); return !find(); }
    if (!this.roof(b) || this.within(b)) return false;
    const held = b.av.held;
    for (let n = 0; n < 60 && b.hp > 0 && find(); n++) yield* this.swing(b, 'axe', q, 1, () => { if (b.hp > 0 && find()) this.act(b, { type: 'bHit', id: q.id, tool: 'axe' }); });
    b.av.held = held;
    return b.hp > 0 && !find();
  }
  // Второй раз подряд упёрся в стену на том же месте: дверей там нет (дом недостроен или стена между ним и дорогой).
  // Выбирается к порогу этого дома, пока на него не смотрят
  *pry(b) {
    const p = b.av.pos, j = b.jam;
    if (!j || Math.hypot(p.x - j.x, p.z - j.z) > 3 || this.world.now() - j.at > 300000) { b.jam = { x: p.x, z: p.z, at: this.world.now() }; return; }
    b.jam = null;
    const H = this.bases.reduce((m, q) => (dist(q.spot, p) < dist(m.spot, p) ? q : m), b.home);
    if (dist(H.spot, p) > (H.big ? 26 : 16)) return;
    yield* this.unseen(b, 20);
    if (b.hp > 0) this.place(b, ...this.porch(H.mates[0]));
  }
  // Сорвался, пока игрок не видел: ушибся, иногда насмерть
  *tumble(b) {
    b.slip = false; b.slips = (b.slips || 0) + 1;
    b.hp -= Math.max(0, 5 + this.rnd() ** 2 * 18 - FALL_SAFE) * FALL_HP; b.rest = 0;
    if (b.hp > 0) yield* this.wait(3);
  }
  // Ввод настоящему герою: к точке q; f2 и f3 — точки дальше по дороге
  steer(b, q, f2, f3, idle) {
    const a = b.av, p = a.pos, up = q[1] - p.y, gr = a.grounded, tired = gr && a.st < 45, steep = f3 && f3[1] < p.y - 1.5;
    let dx = q[0] - p.x, dz = q[2] - p.z;
    // на ровном месте смотрим чуть вперёд, чтобы не бежать по клеточкам
    if (gr && f2 && Math.abs(f2[1] - p.y) < 0.6) { dx = f2[0] - p.x; dz = f2[2] - p.z; }
    const yaw = Math.atan2(-dx, -dz);
    // ошибки: у края не притормозил и прыгнул, на стене разжал руки
    b.oops -= DT;
    if (b.oops < -20 && b.hp > 45) {
      if (gr && steep && this.rnd() < 0.012 * b.T.clumsy) b.oops = 0.7;
      else if (a.climbing && this.rnd() < 0.001 * b.T.clumsy) { b.oops = -5; b.slips = (b.slips || 0) + 1; return { mx: 0, my: 0, jump: false, grab: true, sprint: false, yaw }; }
    }
    // повис на скале, а дорога внизу: у земли спрыгивает, выше — слезает, а не лезет дальше вверх
    if (a.climbing && up < -1.5 && !(f3 && f3[1] > p.y - 1)) {
      if (this.groundUnder(p) > p.y - 5) { a.letGo(); return stand(); }
      return { mx: 0, my: -1, jump: false, grab: false, sprint: false, yaw: a.face ? Math.atan2(a.face.nx ?? a.n.x, a.face.nz ?? a.n.z) : yaw };
    }
    if (b.oops > 0) return { mx: 0, my: 1, jump: gr && b.oops < 0.35, grab: false, sprint: true, yaw };
    return {
      mx: 0, my: tired ? 0 : steep ? 0.6 : 1, grab: gr && !tired && !a.climbing && up > (b.indoor ? 2 : 1.2) && a.canGrab,
      jump: gr && !tired && ((up > 1 && up < 2.2 && idle > (b.indoor ? 0.1 : 0.5)) || idle > 1.6),
      sprint: up < 0.5 && !steep && b.hurry !== false, yaw,
    };
  }
  // Пройти по готовой дороге из точек (пещеры, шахта, станция). false — погиб по пути
  *trek(b, line, soft = false) {
    const a = b.av, p = a.pos, bad = new Map();
    let r = line, i = 0, idle = 0, best = -1e9, again = 0, ghost = 0, shy = 0, walls = 0;
    while (i < r.length) {
      if (b.hp <= 0) return false;
      let q = r[i];
      if (!b.near || ghost > 0) {
        ghost -= DT;
        if (this.glide(b, q)) i++;
        idle = 0; best = -1e9;
        yield null;
        if (b.slip) yield* this.tumble(b);
        if (b.wall > 1 && !(yield* this.unblock(b))) {   // на пути стена: обходит её или бросает затею
          if (b.hp <= 0) return false;
          const k = deepKey(q[0], q[2], q[1]), to = Math.min(r.length - 1, i + 6);
          bad.set(k, (bad.get(k) || 0) + 30);
          const way = ++walls > 3 ? null : yield* this.think(b, deepPath(a.cells, [p.x, p.y, p.z], r[to], { limit: 5000, bad }));
          if (!way) return false;
          r = [...way, ...r.slice(to + 1)]; i = 0;
        }
        continue;
      }
      for (let k = Math.min(r.length - 1, i + 4); k > i; k--) {
        const f = r[k];
        if (Math.hypot(f[0] - p.x, f[2] - p.z) < 0.9 && Math.abs(f[1] - p.y) < 1.5) { i = k; q = f; break; }
      }
      if (Math.hypot(q[0] - p.x, q[2] - p.z) < 0.9 && Math.abs(q[1] - p.y) < 1.6) { i++; continue; }
      const tired = a.grounded && a.st < 45;
      yield this.steer(b, q, r[i + 2], r[i + 3], idle);
      if (a.down) continue;
      const far = Math.hypot(q[0] - p.x, q[1] - p.y, q[2] - p.z), m = i * 10 - far;
      if (m > best + 0.15) { best = m; idle = 0; } else idle += tired ? DT * 0.3 : DT;
      if (idle < 4 && far < 9) continue;
      // застрял или сорвался: короткий обход до точки чуть дальше по дороге
      again++; idle = 0; best = -1e9;
      this.diary.note('stuck', b);
      const k = deepKey(q[0], q[2], q[1]);
      bad.set(k, (bad.get(k) || 0) + 30);
      const to = Math.min(r.length - 1, i + 6), way = again > (soft ? 1 : 8) ? null : yield* this.think(b, deepPath(a.cells, [p.x, p.y, p.z], r[to], { limit: 5000, bad }));
      if (way) { r = [...way, ...r.slice(to + 1)]; i = 0; continue; }
      // обхода нет: ждёт, пока игрок отойдёт, и выбирается без него
      if (soft) return false;
      yield* this.unseen(b, 20);
      again = 0;
      if (!b.near || !this.seen(p) || !sight(this.player.pos, p) || ++shy > 3) ghost = 4;   // на глазах сквозь стену не идёт: пробует ещё
    }
    return b.hp > 0;
  }
  // Подойти к месту там, где нет долинной сетки
  *deepGo(b, to, reach = 1.6) {
    const p = b.av.pos, way = yield* this.think(b, deepPath(b.av.cells, [p.x, p.y, p.z], to, { limit: 4000, reach }));
    return way ? yield* this.trek(b, way) : false;
  }
  // Чей дом, в котором бот стоит (или висит на стене внутри): id хозяина или undefined
  roof(b) {
    const p = b.av.pos;
    return this.pieces().find((q) => {
      if (q.t !== 'fnd' || Math.abs(q.x - p.x) > B.S || Math.abs(q.z - p.z) > B.S || p.y < q.y - 1.5 || p.y > q.y + 2.6) return false;
      const [x, z] = B.rot(p.x - q.x, p.z - q.z, -q.r);
      return Math.abs(x) < B.S / 2 && Math.abs(z) < B.S / 2;
    })?.by;
  }
  within(b) { return this.roof(b) === b.home.id; }
  // Стоит там, где по долинной сетке не пройти: из своего дома выходит через двери, из храма — к его лестнице
  *exit(b) {
    if (this.within(b)) {
      if (b.av.climbing) b.av.letGo();
      yield* this.leave(b);
      if (b.hp > 0 && this.within(b)) {   // двери не нашёл: выберется, когда на него не смотрят
        yield* this.unseen(b, 20);
        if (b.hp > 0) this.place(b, ...this.porch(b));
      }
    } else if (this.bases.some((H) => H.id === this.roof(b))) {   // оказался в чужом доме, а двери чужие
      const H = this.bases.find((q) => q.id === this.roof(b));
      yield* this.unseen(b, 20);
      if (b.hp > 0) this.place(b, ...this.porch(H.mates[0]));
    } else if (this.roof(b) && !this.within(b)) {   // остался в доме игрока, а выход потерял
      const q = this.outside(b.av.pos);
      yield* this.unseen(b, 20);
      if (q && b.hp > 0 && this.roof(b)) this.place(b, ...q);
    } else if (inCrypt(b.av.pos.x, b.av.pos.z, b.av.pos.y + 0.3)) {   // под землёй: к ближнему выходу, а если не дошёл — когда не видят
      const m = this.cryptDoor(b.av.pos), to = this.byDoor(m);
      if (!(yield* this.deepGo(b, to, 1.6)) && b.hp > 0) { yield* this.unseen(b, 20); if (b.hp > 0) this.place(b, ...to); }
    } else if (inTemple(b.av.pos)) yield* this.halls(b, [GATE[0], uwGround(...GATE), GATE[1]]);
  }
  // Ближайшая земля рядом с домом, где стоит точка p
  outside(p) {
    const base = this.pieces().filter((q) => B.isFnd(q.t) && Math.hypot(q.x - p.x, q.z - p.z) < 25);
    for (let r = 3; r < 24; r += 1.5) for (let a = 0; a < 6.28; a += 0.5) {
      const x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r, y = uwGround(x, z);
      if (y !== null && Math.abs(y - p.y) < 6 && this.nav.height(this.nav.cell(x, z)) < 1e8 && !base.some((q) => Math.hypot(q.x - x, q.z - z) < B.S)) return [x, y, z];
    }
    return null;
  }
  // По залам и лестницам храма, на стены не лезет
  *halls(b, to, reach = 1.6) {
    const p = b.av.pos, way = yield* this.think(b, deepPath(b.av.cells, [p.x, p.y, p.z], to, { up: 2, down: 3, limit: 20000, reach }));
    return way ? yield* this.trek(b, way) : false;
  }
  // y — высота цели: без неё считаем, что она на земле
  *walk(b, x, z, reach, y) {
    const a = b.av, p = a.pos;
    if (this.upstairs(b, x, z, y)) {   // домой на дерево
      if (this.aloft(b)) yield* this.exit(b); else if (!(yield* this.mount(b))) return false;
      if (b.hp <= 0) return false;
      if (Math.hypot(x - p.x, z - p.z) < reach) return true;
      return yield* this.trek(b, [[x, this.land(b.home, x, z) ?? b.spot.y, z]], true);
    }
    if (this.aloft(b)) { yield* this.dismount(b); if (b.hp <= 0) return false; }
    if (this.clan && !(yield* this.gateway(b, x, z))) return false;   // во двор клана и из двора — через ворота
    if (y !== undefined && inTemple({ x, y, z })) {
      if (!inTemple(p) && !(yield* this.walk(b, ...GATE, 2))) return false;
      return yield* this.halls(b, [x, y, z], Math.max(1.2, reach));
    }
    yield* this.exit(b);
    if (b.hp <= 0) return false;
    const bad = new Map(), N = this.nav;
    // пока думал, мог пройти вперёд: начинаем с ближайшей точки дороги
    const join = () => { let i = 1, bd = 1e9; for (let k = 1; r && k < Math.min(r.length, 30); k++) { const q = N.point(r[k]), d = Math.hypot(q[0] - p.x, q[2] - p.z) + Math.abs(q[1] - p.y); if (d < bd) { bd = d; i = k; } } return i; };
    let r = yield* this.search(b, x, z, reach, bad), i = join(), idle = 0, best = -1e9, again = 0, ghost = 0;
    while (r) {
      if (i >= r.length) return Math.hypot(x - p.x, z - p.z) < reach + 1.2;
      let q = N.point(r[i]);
      if (q[1] > 1e8) { r = yield* this.search(b, x, z, reach, bad); i = join(); if (++again > 6) return false; continue; }   // на дороге что-то построили
      if (!b.near || ghost > 0) {
        ghost -= DT;
        if (this.glide(b, q)) i++;
        idle = 0; best = -1e9;
        yield null;
        if (b.slip) yield* this.tumble(b);
        if (b.hp <= 0) return false;
        if (b.wall > 1 && !(yield* this.unblock(b))) {   // упёрся в стену дома: ищет дорогу вокруг
          if (b.hp <= 0 || ++again > 6) return false;
          for (let k = Math.max(0, i - 1); k <= i + 1 && k < r.length; k++) bad.set(r[k], (bad.get(r[k]) || 0) + 30);
          r = yield* this.search(b, x, z, reach, bad); i = join();
        }
        continue;
      }
      for (let k = Math.min(r.length - 1, i + 4); k > i; k--) {
        const f = N.point(r[k]);
        if (Math.hypot(f[0] - p.x, f[2] - p.z) < 0.9 && Math.abs(f[1] - p.y) < 1.5) { i = k; q = f; break; }
      }
      const up = q[1] - p.y;
      if (Math.hypot(q[0] - p.x, q[2] - p.z) < 0.8 && Math.abs(up) < 1.6) { i++; continue; }
      const tired = a.grounded && a.st < 45;
      yield this.steer(b, q, i + 2 < r.length && N.point(r[i + 2]), i + 3 < r.length && N.point(r[i + 3]), idle);
      if (b.hp <= 0) return false;
      if (a.down) continue;
      const far = Math.hypot(q[0] - p.x, q[2] - p.z), m = i * 10 - Math.hypot(far, up);
      if (m > best + 0.15) { best = m; idle = 0; } else idle += tired ? DT * 0.3 : DT;   // отдыхает — ждём дольше, но не вечно
      if (idle < 4 && far < 7) continue;
      // застрял или снесло в сторону: это место обходим и ищем дорогу заново
      this.diary.note('stuck', b); this.shun(p.x, p.z);
      if (++again > 12) return false;
      if (again > 2 && !this.seen(p)) ghost = 2.5;
      for (let k = Math.max(0, i - 1); k <= i + 1 && k < r.length; k++) bad.set(r[k], (bad.get(r[k]) || 0) + 30);
      r = yield* this.search(b, x, z, reach, bad); i = join(); idle = 0; best = -1e9;
    }
    return false;
  }
  *swing(b, tool, t, n, land) {
    b.av.held = tool;
    for (let k = 0; k < n; k++) {
      this.face(b, t); b.av.swingT = SWING;
      yield* this.wait(SWING * 0.42);
      land?.();
      yield* this.wait(SWING * 0.58 + 0.08 + this.rnd() * 0.25);
    }
  }
  face(b, t) { b.av.facing = Math.atan2(t.x - b.av.pos.x, t.z - b.av.pos.z); }

  // ---------- сундук и рюкзак ----------
  boxes(b) { return this.world.auth.camp.objects.filter((o) => o.kind === 'stash' && o.by === b.home.id); }
  // сколько всего: в рюкзаке и в сундуках. Сундук общий: игрок обчистил — придётся копить заново
  total(b, id) { return (b.inv[id] || 0) + this.boxes(b).reduce((n, o) => n + o.slots.reduce((m, s) => m + (s?.id === id ? s.n : 0), 0), 0); }
  camp(b, ev) { b.reply = null; this.send(b, { type: 'camp', ...ev }, ['stash', 'bedroll', 'furnace'].includes(ev.obj?.kind) || ev.op === 'fold' ? b.home.id : b.id); return b.reply; }
  // Как войти: двери по порядку снаружи внутрь (соты могли ещё не вырасти) и готов ли дом
  indoors(b) {
    const E = b.home.entry, all = this.near(b), way = E.way.filter((w) => !w.gate || findPiece(all, w.door));
    // на месте ворот пока глухая стена — внутрь не попасть
    return { ...E, way, ok: !!findPiece(all, E.heart) && E.way.every((w) => (w.gate ? !this.wrong(all, w.door) : findPiece(all, w.door)?.door)) };
  }
  // Не та деталь на месте детали p: стена вместо двери или окна
  wrong(all, p) { return FACES.includes(p.t) && all.find((q) => q.t !== p.t && FACES.includes(q.t) && Math.abs(q.y - p.y) < 0.3 && dist(q, p) < 0.3); }
  *door(b, at, open) {
    const q = findPiece(this.near(b), at);
    if (!q?.door || !!q.door.open === open) return;
    // следом идёт свой: он и закроет, а то получит дверью по лбу
    if (!open && b.home.mates.some((m) => m !== b && m.near && m.indoor && m.hp > 0 && dist(m.av.pos, q) < 2.2 && Math.abs(m.av.pos.y - q.y) < 1.5)) return;
    this.act(b, { type: 'bDoor', id: q.id });
    yield* this.wait(0.35);
  }
  // Домой к сундуку: через двери внутрь, дело what, и обратно. Двери за собой закрывает
  *inside(b, what) {
    const H = b.home;
    for (let n = 0; H.guest && H.guest !== b; n++) { if (n > 8) return false; b.doing = 'ждёт своего у двери'; yield* this.fidget(b, 1.5); }
    H.guest = b; b.indoor = true;   // на порог запрыгивает, а не лезет руками
    try { return yield* this.visit(b, what); } finally { if (H.guest === b) H.guest = null; b.indoor = false; b.goal = ''; }
  }
  *visit(b, what) {
    const H = b.home, { way, out: n, ok, box } = this.indoors(b);
    if (!ok) return false;
    const mid = (w) => [w.door.x, w.door.y, w.door.z], held = b.av.held, [d0] = way;
    // место перед дверью: если там камень или куст, чуть в стороне
    let out = null;
    for (const [k, w] of [[1.9, 0], [2.7, 0], [1.9, 1], [1.9, -1], [2.7, 1.2], [2.7, -1.2]]) {
      const q = [d0.door.x + n[0] * k - n[1] * w, 0, d0.door.z + n[1] * k + n[0] * w];
      out ||= q;
      if (this.land(H, q[0], q[2]) !== null) { out = q; break; }
    }
    out[1] = this.land(H, out[0], out[2]) ?? uwGround(out[0], out[2]);
    b.doing = b.goal || 'идёт к сундуку'; b.goal = '';
    if (!(yield* this.go(b, out[0], out[2], 1.2))) { b.away = this.world.now() + 300000; return false; }
    b.av.held = null;
    // две двери сразу не открывает: прошёл — закрыл за собой
    const stops = [out, ...way.map((w) => w.to)];
    const pass = function* (k, from, to) {
      yield* this.door(b, way[k].door, true);
      if (!(yield* this.trek(b, [from, mid(way[k]), to]))) return false;
      yield* this.door(b, way[k].door, false);
      return true;
    }.bind(this);
    for (let k = 0; k < way.length; k++) if (!(yield* pass(k, stops[k], stops[k + 1]))) return false;
    this.face(b, { x: (box[0][0] + box[1][0]) / 2, z: (box[0][2] + box[1][2]) / 2 });
    yield* what.call(this);
    if (b.hp <= 0) return false;
    for (let k = way.length - 1; k >= 0; k--) if (!(yield* pass(k, stops[k + 1], stops[k]))) return false;
    b.av.held = held;
    return true;
  }
  // Поставить сундук в свой угол комнаты
  putBox(b) {
    const { box, yaw } = this.indoors(b), have = this.boxes(b), cost = RULES.recipes.stash.cost, at = box.find((q) => !have.some((o) => dist(o, { x: q[0], z: q[2] }) < 0.5));
    if (!at || Object.keys(cost).some((id) => (b.inv[id] || 0) < cost[id])) return;
    const out = this.camp(b, { op: 'place', obj: { kind: 'stash', x: at[0], y: at[1], z: at[2], yaw, who: b.home.name } });
    if (out?.obj) for (const id in cost) b.inv[id] -= cost[id];
  }
  // Положить n вещей id; возвращает, сколько не поместилось
  put(b, id, n) {
    for (const o of this.boxes(b)) {
      if (!n) break;
      b.inv[id] -= n;
      const was = b.inv[id];
      this.camp(b, { op: 'put', id: o.id, item: { id, n }, to: -1 });
      n = b.inv[id] - was;   // не поместилось — вернулось
    }
    return n;
  }
  // Сложить лишнее; keep — сколько оставить при себе
  *stash(b, keep = {}) {
    keep = { spear: 1, charge: 2, crossbow: 1, bolt: 64, firebolt: 64, zapper: 1, slug: 200, molotov: 2, glider: 1, ...DRESSED, ...KEEP_FISH, ...keep };   // оружие и заряды всегда при себе
    return yield* this.inside(b, function* () {
      const H = b.home;
      if (this.boxes(b).length < 2 && (!this.boxes(b).length || H.full || this.total(b, 'log') > 60)) { H.full = false; this.putBox(b); yield* this.wait(0.8); }
      b.doing = 'складывает в сундук';
      for (const id of Object.keys(b.inv)) for (let guard = 0; guard < 30 && Object.hasOwn(ITEMS, id) && b.inv[id] > (keep[id] || 0); guard++) {
        const n = Math.min(ITEMS[id].max, b.inv[id] - (keep[id] || 0));
        const left = this.put(b, id, n);
        yield* this.wait(0.25);
        if (left) { H.full = true; break; }
      }
      b.stored = (b.stored || 0) + 1;
    }.bind(this));
  }
  // Взять со склада: want — { вещь: сколько нужно иметь при себе }
  *fetch(b, want) {
    return yield* this.inside(b, function* () {
      b.doing = 'берёт из сундука';
      yield* this.wait(0.6);
      for (const id in want) for (const o of this.boxes(b)) {
        const list = [];
        let need = want[id] - (b.inv[id] || 0);
        o.slots.forEach((s, i) => { if (s?.id === id && need > 0) { const n = Math.min(need, s.n); list.push({ i, item: id, n, to: -1 }); need -= n; } });
        if (list.length) { this.camp(b, { op: 'take', id: o.id, list }); yield* this.wait(0.4); }
      }
      b.fetched = (b.fetched || 0) + 1;
    }.bind(this));
  }
  // Пора ли нести добычу домой
  loaded(b, build) {
    if (b.away > this.world.now() || b.home.pause > this.world.now() || !this.indoors(b).ok || b.home.guest) return false;   // внутри кто-то свой — зайдёт потом
    if (!this.boxes(b).length) return b.inv.log >= RULES.recipes.stash.cost.log + 2;
    if (b.home.full && this.boxes(b).length > 1) return false;
    let loot = 0;
    for (const id in b.inv) if (id !== 'log' && id !== 'stone' && !KEEP.has(id)) loot += b.inv[id];
    return loot > 12 || b.inv.log + b.inv.stone > (build ? 60 : 24);
  }
  pack(b) { return this.world.auth.camp.objects.find((o) => o.kind === 'lostpack' && o.by === b.id); }
  // забрать всё из своего рюкзака (пустой исчезает сам)
  empty(b, keep = true) {
    const o = this.pack(b);
    if (!o) return;
    const inv = { ...b.inv };
    this.camp(b, { op: 'take', id: o.id, list: o.slots.map((s, i) => s && { i, item: s.id, n: s.n, to: -1 }).filter(Boolean), all: true });
    if (!keep) b.inv = inv;
  }
  // Погиб: всё, что нёс, остаётся в рюкзаке на месте, как у игрока. Рюкзак у бота один, прошлый пропадает
  drop(b) {
    this.empty(b, false);
    const p = b.av.pos, slots = [];
    // оружие и броня ложатся первыми: ячеек всего 16
    for (const id of Object.keys(b.inv).sort((x, y) => KEEP.has(y) - KEEP.has(x))) for (let n = b.inv[id]; n > 0 && Object.hasOwn(ITEMS, id) && slots.length < HOT + BAG; n -= ITEMS[id].max) slots.push({ id, n: Math.min(n, ITEMS[id].max) });
    const y = this.groundUnder(p);
    b.inv = { log: 0, stone: 0 };
    if (!slots.length || !(y > UW.Y0 - 30)) return;
    this.camp(b, { op: 'place', obj: { kind: 'lostpack', x: p.x, y, z: p.z, yaw: b.av.facing, slots, active: 0, who: b.name, area: uwInside(p.x, p.z, p.y + 1) ? 'Долина луча' : 'Глубины' } });
    b.packAt = this.world.now();
  }
  // Сбегать за своим рюкзаком, если он в долине и его ещё не обчистили
  *recover(b) {
    const o = this.pack(b);
    if (!o || !uwInside(o.x, o.z, o.y + 1)) return;
    b.doing = 'бежит за своим рюкзаком';
    if (this.roof({ av: { pos: o } }) === b.home.id) {   // упал дома: рюкзак за дверью
      yield* this.chamber(b, [o.x, o.y, o.z], function* () { yield* this.wait(0.8); if (b.hp > 0 && this.pack(b) === o) this.empty(b); }.bind(this));
      return;
    }
    if ((yield* this.go(b, o.x, o.z, 1.6, o.y)) && Math.abs(b.av.pos.y - o.y) < 3 && this.pack(b) === o) { yield* this.wait(0.8); this.empty(b); }
  }

  // ---------- дела ----------
  *life(b) {
    yield* this.wait(this.rnd() * 4);
    for (;;) {
      if (b.hp <= 0) { yield* this.fallen(b); continue; }
      if (b.band) { yield* this.raid(b); continue; }
      if (b.lost > 3 || b.isle?.n > 3) yield* this.rescue(b);
      if (this.clan && (yield* this.duty(b))) continue;
      const now = this.world.now(), H = b.home, foe = !b.T.nosy && b.shyAt < now && this.stranger(b, b.av.pos, CAUTION);
      if (foe) { b.shyAt = now + 90000; yield* this.avoid(b, foe); continue; }
      if (b.invite > now) { b.invite = 0; yield* this.homey(b); continue; }
      if (this.mayScout(b)) { yield* this.scout(b); continue; }
      if (yield* this.feed(b)) continue;
      if (yield* this.mend(b)) continue;
      if (this.wantsBed(b) && (yield* this.nest(b))) continue;
      if (b.T.spear && !b.inv.spear && this.indoors(b).ok && (yield* this.forge(b))) continue;
      if (yield* this.arm(b)) continue;
      if (yield* this.gunsmith(b)) continue;
      if (yield* this.fish(b)) continue;
      if (yield* this.hunt(b)) continue;
      if (yield* this.tailor(b)) continue;
      if (yield* this.sew(b)) continue;
      if (b.T.raid && this.raids && this.indoors(b).ok && (yield* this.brew(b))) continue;
      if (b.T.raid && this.raids && this.indoors(b).ok && (yield* this.cook(b))) continue;
      const next = H.pause > now || this.early(H) ? null : this.nextStep(b);
      const lack = next && this.saving(b, next), build = next && !lack && !H.builder;
      // на изучение нужны Глуб — чаще ходит к бочкам
      const want = (b.archer && !this.knows(b, 'crossbow')) || (b.T.raid && this.raids && !this.knows(b, 'charge')) ? 0.24 : 0.12;
      // пока нет укрытия, в дальние походы не ходит, пока копит — редко: они длинные, а дерева и камня приносят мало
      const free = build ? 0.35 : 1;
      const k = this.rnd(), roam = b.T.roam, trip = b.T.trip * (next?.stage === 0 ? 0 : next && !build ? 0.35 : 1), what = k < trip * free ? 'journey' : k < (trip + roam) * free ? 'roam' : k < (trip + roam + want) * free ? 'scavenge' : '';
      b.busy = !!what;
      if (!build && this.rnd() < 0.05 && !H.guest) { yield* this.homey(b); continue; }
      if (what) { yield* this[what](b); continue; }
      if (this.loaded(b, build)) {
        if (yield* this.stash(b, build && this.boxes(b).length ? { log: 6, stone: 6 } : {})) continue;
        if (b.hp <= 0) continue;
        b.away = this.world.now() + 300000;   // не вышло войти — попробует позже
        b.failed = (b.failed || 0) + 1;
        this.diary.note('home', b);
      }
      b.aim = lack ? 'копит ресурсы' : build ? STAGES[next.stage] : next ? 'помогает своим' : 'копит запас';
      if (build) { yield* this.work(b, next); continue; }
      if (lack === 'metal') { if (!(yield* this.ore(b, this.total(b, 'metal') + 20))) yield* this.gather(b, this.total(b, 'stone') < this.total(b, 'log') ? 'stone' : 'log'); continue; }
      const kind = lack || (this.total(b, 'log') <= this.total(b, 'stone') ? 'log' : 'stone');
      if (lack || (this.total(b, kind) < b.T.stock * H.mates.length && this.rnd() < 0.8)) yield* this.gather(b, kind);
      else yield* this[this.rnd() < 0.5 ? 'homey' : 'idle'](b);
    }
  }
  // Сердце своего дома
  heart(b) { return this.pieces().find((p) => p.t === 'heart' && p.by === b.home.id); }
  // Положить в Сердце из рук столько, чтобы хватило на hours часов игры; чего мало — сколько есть
  feedHeart(b, hours) {
    const h = this.heart(b), put = {};
    if (!h) return false;
    const c = U.need(h, this.pieces(), hours);
    for (const id in c) { const n = Math.min(c[id], Math.floor(b.inv[id] || 0)); if (n > 0) put[id] = n; }
    return Object.keys(put).length > 0 && this.act(b, { type: 'bStock', id: h.id, put });
  }
  // Запас в Сердце кончается: несёт со склада, а чего нет — добывает. false — пока хватает или занят другой из команды
  *feed(b) {
    const H = b.home, now = this.world.now(), h = b.feedAt > now || H.feeder ? null : this.heart(b);
    if (!h || H.pause > now || !this.indoors(b).ok) return false;
    b.feedAt = now + 60000;
    // пока нет сундука, держит совсем немного: сначала обживается
    const all = this.pieces(), s = U.status(h, all), [low, full] = H.big ? [1, FEED_LOW] : this.boxes(b).length ? [FEED_LOW, FEED_H] : [1, FEED_LOW];
    if (!Object.keys(s.per).length || s.hours >= low) return false;
    H.feeder = b; b.busy = true;
    try {
      const want = U.need(h, all, full), least = U.need(h, all, low);
      b.aim = 'копит запас для Сердца';
      for (const id in least) for (let n = 0; n < 6 && b.hp > 0 && this.total(b, id) < least[id]; n++) {
        if (id === 'metal' ? !(yield* this.ore(b, least[id])) : (yield* this.gather(b, id)) === undefined) break;
      }
      if (b.hp <= 0) return true;
      const take = Object.fromEntries(Object.entries(want).map(([id, n]) => [id, Math.min(n, this.total(b, id))]).filter(([, n]) => n > 0));
      if (!Object.keys(take).length) return false;
      if (Object.keys(take).some((id) => (b.inv[id] || 0) < take[id])) yield* this.fetch(b, take);
      if (b.hp <= 0) return true;
      const ok = yield* this.inside(b, function* () {
        b.doing = 'кладёт запас в Сердце';
        yield* this.wait(0.6);
        if (this.feedHeart(b, full)) b.fed = (b.fed || 0) + 1;
        yield* this.wait(0.4);
      }.bind(this));
      return ok !== false;
    } finally { H.feeder = null; }
  }
  // Дом подождёт: чего не хватает, чтобы строить дальше и не остаться без запаса ('' — можно строить).
  // Этап начинают, когда отложено и на него, и на чёрный день; дошли до запаса — снова копят
  saving(b, next) {
    const H = b.home, st = next.stage, keep = H.big ? 40 : (RESERVE[st] || 60) * H.mates.length, need = { log: 0, stone: 0 }, floor = (id) => (id in need && (id === 'log' || id === 'stone') ? keep : 0);
    if (!st) return '';
    if (H.open === st) Object.assign(need, stepCost(next));
    else for (const s of H.steps) if (s.stage === st && !s.late && !this.done(b, s)) { const c = stepCost(s); for (const id in c) need[id] = Math.min(PORTION, (need[id] || 0) + c[id]); }
    const lack = Object.keys(need).filter((id) => (H.open !== st || need[id]) && this.total(b, id) < floor(id) + need[id]).sort((p, q) => this.total(b, p) - this.total(b, q))[0];
    H.open = lack ? 0 : st;
    return lack || '';
  }
  // Чужой бот ближе r к точке p
  stranger(b, p, r) { return this.list.find((c) => !this.friends(b, c) && c.hp > 0 && !c.gone && !c.hidden && Math.abs(c.av.pos.y - p.y) < 12 && dist(c.av.pos, p) < r); }
  // Сторонится чужого: отходит в другую сторону, но с жилой поляны не убегает
  *avoid(b, foe) {
    const p = b.av.pos, a = Math.atan2(p.z - foe.av.pos.z, p.x - foe.av.pos.x);
    if (!uwInside(p.x, p.z, p.y + 1)) return;
    b.busy = true; b.doing = 'держится подальше: ' + foe.name;
    for (const turn of [0, 0.7, -0.7, 1.4, -1.4]) {
      const x = p.x + Math.cos(a + turn) * 24, z = p.z + Math.sin(a + turn) * 24, y = uwGround(x, z);
      if (y === null || !meadow(x, z) || this.nav.height(this.nav.cell(x, z)) > 1e8 || this.stranger(b, { x, y, z }, CAUTION)) continue;
      yield* this.walk(b, x, z, 2);
      return;
    }
  }
  *gather(b, kind) {
    const list = kind === 'log' ? this.trees : kind === 'iron' ? this.iron : this.rocks, now = this.world.now(), p = b.av.pos, me = this.player.pos;
    const hearts = this.pieces().filter((q) => q.t === 'heart' && q.by === this.world.me);
    let best = null, bd = 1e9;
    for (const t of list) {
      if (this.taken.has(t.id) || this.blind.get(t.id) > now || !this.ready(kind, t)) continue;
      if (dist(t, me) < POLITE || hearts.some((h) => dist(h, t) < 20)) continue;
      let d = dist(t, p) + Math.abs(t.y - p.y) * 3 + this.rnd() * 8;
      if (d > bd + 15) continue;
      // к чужим домам и чужим ботам не лезет, своих держится
      if (this.bases.some((H) => !this.friends(b, H.mates[0]) && dist(H.spot, t) < 35)) d += 50;
      if (!b.T.nosy && this.stranger(b, t, CAUTION + 6)) d += 40;
      if (this.list.some((m) => m !== b && this.friends(b, m) && dist(m.av.pos, t) < 16)) d -= 15;
      if (d < bd) { bd = d; best = t; }
    }
    if (!best && kind === 'iron') return false;
    if (!best) { b.doing = 'ждёт, пока вырастет лес'; if (this.giants.length && this.rnd() < 0.5) { yield* this.climbTree(b); return; } yield* this.idle(b); return; }
    const t = best, r = kind === 'log' ? 1.15 + 0.42 * t.s : t.s * 1.05 + 0.9;
    this.taken.set(t.id, b.id);
    b.doing = kind === 'log' ? 'идёт за деревом' : kind === 'iron' ? 'идёт за рудой' : 'идёт за камнем';
    const tool = b.av.held = kind === 'log' ? 'axe' : 'pickaxe';
    try {
      const ok = yield* this.go(b, t.x, t.z, r, t.y);
      if (!ok || Math.abs(b.av.pos.y - t.y) > 3.5) { this.blind.set(t.id, now + 600000); return; }
      if (!this.ready(kind, t)) return;   // игрок успел раньше
      b.doing = kind === 'log' ? 'рубит дерево' : kind === 'iron' ? 'добывает руду' : 'бьёт камень';
      if (this.rnd() < 0.08 * b.T.clumsy) {   // схватил не то: постучал, задумался, сменил
        yield* this.swing(b, kind === 'log' ? 'pickaxe' : 'hammer', t, 2);
        yield* this.wait(1.2);
      }
      yield* this.swing(b, tool, t, kind === 'log' ? 4 : rockRule(t.id).hits(t.s), () => { if (this.ready(kind, t)) this.shake(kind, t, b); });
      if (b.hp > 0 && this.ready(kind, t)) {
        const was = { ...b.inv };
        this.act(b, kind === 'log' ? { type: 'chop', id: t.id } : { type: 'mine', id: t.id, s: t.s });
        if (this.clan) for (const id of ['log', 'stone', 'metal']) if (b.inv[id] > (was[id] || 0)) b.inv[id] += Math.round((b.inv[id] - (was[id] || 0)) * (this.clan.gain - 1));
      }
      yield* this.wait(0.8);
    } finally { this.taken.delete(t.id); }
    return true;
  }
  // Копьё делает сам, по той же цене, что и игрок; погибнет — оно останется в рюкзаке. false — пока не из чего
  *forge(b) {
    const cost = RULES.recipes.spear.cost, afford = () => Object.keys(cost).every((id) => (b.inv[id] || 0) >= cost[id]);
    if (!afford()) return false;
    b.busy = true; b.doing = 'делает копьё'; b.av.held = 'hammer';
    yield* this.wait(3, 'делает копьё');
    if (b.hp <= 0 || !afford()) return true;
    for (const id in cost) b.inv[id] -= cost[id];
    b.inv.spear = 1; b.av.held = 'spear';
    yield* this.wait(1, 'делает копьё');
    return true;
  }
  // Один шаг постройки: сначала ресурсы, потом подойти и поставить
  *work(b, s) {
    const cost = stepCost(s);
    if (s.late && Object.keys(cost).some((id) => (b.inv[id] || 0) < cost[id]) && !(yield* this.fetch(b, cost))) return;
    for (const kind in cost) if ((b.inv[kind] || 0) < cost[kind]) {
      // копит сразу на несколько деталей, чтобы не бегать за каждым бревном
      const want = Math.max(cost[kind], kind === 'log' ? b.T.carry : 12);
      if (kind === 'metal' && this.total(b, kind) < cost[kind]) { if (!(yield* this.ore(b, this.total(b, 'metal') + 20))) yield* this.gather(b, this.total(b, 'stone') < this.total(b, 'log') ? 'stone' : 'log'); return; }
      // сперва — со склада
      if (this.total(b, kind) >= cost[kind] && !(b.away > this.world.now())) { yield* this.fetch(b, { [kind]: Math.max(want, 24) }); if (b.hp <= 0) return; }
      for (let n = 0; n < 12 && (b.inv[kind] || 0) < want && kind !== 'metal' && b.hp > 0; n++) yield* this.gather(b, kind);
      if ((b.inv[kind] || 0) < cost[kind]) return;
    }
    // пока собирал, свои могли опередить
    const H = b.home;
    if (H.builder || this.done(b, s) || [...H.crew.values()].includes(s)) return;
    H.crew.set(b, s);
    try { yield* this.craft(b, s); } finally { H.crew.delete(b); }
  }
  *craft(b, s) {
    const t = s.p || s.on, p = b.av.pos;
    b.doing = s.g ? 'укрепляет дом' : 'строит дом';
    b.av.held = 'hammer';
    if (dist(p, t) > 5.5) {
      const l = dist(t, b.spot) || 1, k = (l + 4) / l;
      let [x, z] = [b.spot.x + (t.x - b.spot.x) * k, b.spot.z + (t.z - b.spot.z) * k];
      if (l < 0.5 || b.home.lane || (b.home.yard && !(Math.abs(this.land(b.home, x, z) - b.home.yard[0][1]) < 3))) [x, , z] = this.porch(b);   // на склоне и на ветке дом не обойти кругом
      if (!(yield* this.go(b, x, z, 1.4))) { yield* this.go(b, ...this.porch(b).filter((_, i) => i !== 1), 2); if (dist(p, b.spot) > 16) return; }
    }
    if (s.stage && this.saving(b, s)) return;   // пока шёл, запас могли украсть или потратить
    yield* this.swing(b, 'hammer', t, s.g || s.what ? 2 : 1);
    const odd = s.p && this.wrong(this.near(b), s.p);   // осталась от прошлой ошибки
    if (odd?.by === b.home.id) this.act(b, { type: 'bDemolish', id: odd.id });
    if (s.p && FACES.includes(s.p.t) && this.rnd() < 0.07 * b.T.clumsy && b.inv.log >= stepCost(s).log * 2) yield* this.blunder(b, s);
    if (!this.apply(b, s)) { if (++b.home.denials > 4) this.settle(b); yield* this.wait(3); } else b.home.denials = 0;
  }
  // Поставил не ту деталь: посмотрел, сломал, поставит как надо
  *blunder(b, s) {
    const p = { ...s.p, t: s.p.t === 'wall' ? 'window' : 'wall' };
    if (!this.act(b, { type: 'bPlace', p })) return;
    b.blunders = (b.blunders || 0) + 1;
    b.doing = 'ой, не то поставил';
    try {
      yield* this.wait(2 + this.rnd() * 2);
      yield* this.swing(b, 'hammer', p, 2);
    } finally {   // отвлекли дракой — лишнюю деталь всё равно убирает
      const q = findPiece(this.near(b), p);
      if (q) this.act(b, { type: 'bDemolish', id: q.id });
    }
    yield* this.wait(0.8);
  }
  // Стройку не пускают (на поляне поселился игрок): дома ещё нет — ищем другую поляну, есть — займёмся другим
  settle(b) {
    const H = b.home;
    H.denials = 0; H.pause = this.world.now() + (H.big ? 60000 : 600000);
    if (this.clan) return;
    if (this.near(b).some((p) => p.by === H.id)) return;
    const hearts = this.pieces().filter((p) => p.t === 'heart');
    const busy = [...this.bases.filter((q) => q !== H).map((q) => q.spot), ...hearts], site = this.findSite(H.T.where, this.styles(H.mates), busy);
    const spot = site?.spot || pickSpots(1, this.nav, this.trees, busy, this.rnd)[0];
    if (!spot) return;
    if (site) { H.house = site.house; H.mirror = site.mirror; }
    H.spot = spot; H.pause = 0;
    this.plan(H);
  }
  apply(b, s) {
    if (s.p) return this.act(b, { type: 'bPlace', p: s.p });
    const q = findPiece(this.near(b), s.on);
    return !!q && this.act(b, s.what ? { type: 'bAddon', id: q.id, what: s.what } : { type: 'bUpgrade', id: q.id, g: s.g });
  }
  *idle(b) {
    b.doing = 'отдыхает у дома'; b.av.held = null;
    if (dist(b.av.pos, b.spot) > 14) { const [x, , z] = this.porch(b); yield* this.go(b, x, z, 2); }
    yield* this.fidget(b, 6 + this.rnd() * 6);
  }
  *roam(b) {
    const k = this.rnd(), others = this.bases.filter((H) => !H.lane && !this.friends(b, H.mates[0]));
    b.av.held = this.rnd() < 0.5 ? b.arms : null;
    if (this.giants.length && this.rnd() < (b.trait === 'climber' ? 0.75 : 0.55)) yield* this.climbTree(b);
    else if (b.trait === 'climber' ? k < 0.7 : k < 0.25) yield* this.hike(b);
    else if (k < 0.75 && others.length && b.T.nosy) {   // задиры ходят смотреть на чужие дома, остальные к чужим не суются
      const H = others[(this.rnd() * others.length) | 0], a = Math.atan2(b.av.pos.z - H.spot.z, b.av.pos.x - H.spot.x);
      b.doing = 'разглядывает чужой дом: ' + H.name;
      const [x, z] = H.yard ? [H.yard[0][0], H.yard[0][2]] : [H.spot.x + Math.cos(a) * 16, H.spot.z + Math.sin(a) * 16];
      if (yield* this.go(b, x, z, 4)) { this.face(b, H.spot); yield* this.wait(4 + this.rnd() * 6); }
    } else {
      b.doing = 'гуляет у храма';
      const a = this.rnd() * Math.PI * 2, r = 62 + this.rnd() * 14;
      if (yield* this.go(b, UW.CX + r * Math.cos(a), UW.CZ + r * Math.sin(a), 3)) { this.face(b, { x: UW.CX, z: UW.CZ }); yield* this.wait(4 + this.rnd() * 6); }
    }
  }
  // ---------- бочки, ящики, уровни ----------
  barrelReady(i) { const s = this.world.auth.salvage.sites[i]; return !s || !!s.left || this.world.now() >= (s.ready || 0); }
  *scavenge(b) {
    if (this.lift && this.rnd() < 0.3) return yield* this.crypt(b);
    const p = b.av.pos, me = this.player.pos, now = this.world.now();
    let best = null, bd = 1e9;
    for (const t of this.barrels) {
      const id = 'barrel' + t.i;
      if (this.taken.has(id) || this.blind.get(id) > now || !this.barrelReady(t.i) || dist(t, me) < POLITE) continue;
      const d = dist(t, p) + this.rnd() * 160;
      if (d < bd) { bd = d; best = t; }
    }
    if (!best) return;
    const id = 'barrel' + best.i, site = best.i;
    this.taken.set(id, b.id);
    b.doing = 'идёт к бочке';
    try {
      if (!(yield* this.go(b, best.x, best.z, 1.5, best.y)) || Math.abs(p.y - best.y) > 2.5) { if (b.hp > 0) this.blind.set(id, now + 1800000); return; }
      b.doing = 'ломает бочку';
      if (!this.world.auth.salvage.sites[site]?.left) {
        yield* this.swing(b, 'axe', best, 3, () => this.crack(site));
        if (b.hp <= 0 || !this.barrelReady(site)) return;
        if (!this.world.auth.salvage.sites[site]?.left) this.act(b, { type: 'salvage', action: 'break', site });
      }
      yield* this.wait(1.2);
      this.act(b, { type: 'salvage', action: 'take', site });
      b.looted = (b.looted || 0) + 1;
      yield* this.wait(0.8);
    } finally { this.taken.delete(id); }
  }
  // Данж у луча: три нижних входа. До порога — по долине, внутри — по комнатам верхнего яруса у самого входа
  cryptDoor(p) { return MOUTHS.filter((m) => !m.top).sort((a, b) => dist(a, p) - dist(b, p))[0]; }
  byDoor(m) { const x = m.x - m.fx * 3, z = m.z - m.fz * 3; return [x, uwGround(x, z) ?? m.y, z]; }
  *crypt(b) {
    const m = this.cryptDoor(b.av.pos), door = this.byDoor(m);
    b.doing = 'идёт в данж у луча';
    if (!(yield* this.go(b, door[0], door[2], 2, door[1])) || b.hp <= 0) return;
    const all = this.lift.boxes.filter((t) => t.crypt && Math.abs(t.y - UPPER) < 1 && dist(t, { x: m.x, z: m.z }) < 75).sort((p, q) => dist(p, m) - dist(q, m)).slice(0, 7);
    yield* this.lootBoxes(b, all.map((t) => [this.rnd(), t]).sort((p, q) => p[0] - q[0]).slice(0, 3).map((q) => q[1]));
    if (b.hp <= 0) return;
    b.doing = 'выходит из данжа';
    if (inCrypt(b.av.pos.x, b.av.pos.z, b.av.pos.y + 0.3)) yield* this.exit(b);
  }
  // Поход на другие уровни: пешком через пещеры до колодца, станции или озера и обратно.
  // На луг у лагеря — со станции по тросу подъёмника, вниз — по камням шахты к озеру
  *journey(b, goal = '') {
    const k = this.rnd(), end = goal || (k < 0.15 ? 'well' : k < 0.5 ? 'station' : k < 0.65 ? 'lake' : 'top');
    const cave = ['bal', 'J', 'well', 'mouth'], way = end === 'silk' ? cave : end === 'well' ? cave.slice(0, 3) : [...cave, end === 'lake' ? 'lake' : 'station'];
    b.doing = { well: 'идёт в пещеры', station: 'идёт на станцию', lake: 'идёт к озеру', top: 'поднимается на луг', silk: 'идёт за нитками' }[end];
    b.av.held = 'pickaxe';
    // с дальней горы сперва к лучу: одним куском такую дорогу искать долго
    const p = b.av.pos, far = dist(p, { x: 72, z: -193 }) > 420 && Math.hypot(p.x - UW.CX, p.z - UW.CZ) / 74;
    if (far > 1 && !(yield* this.go(b, UW.CX + (p.x - UW.CX) / far, UW.CZ + (p.z - UW.CZ) / far, 4))) return;
    if (!(yield* this.go(b, 72, -193, 2))) return;
    b.trips = (b.trips || 0) + 1;
    for (let i = 1; i < way.length; i++) if (!(yield* this.leg(b, way[i - 1], way[i]))) return;
    let at = end;
    if (end === 'top') {
      at = (yield* this.rope(b)) ? 'top' : 'station';
      if (at === 'top') { yield* this.surface(b); way.splice(-1, 1, 'lake', 'top'); }
    }
    b.far = at;
    if (at === 'station') yield* this.lootStation(b);
    else if (at === 'lake' && b.inv.rod) yield* this.lakeside(b);
    else if (at !== 'top') yield* this.wait(5 + this.rnd() * 8);
    if (b.hp <= 0) return;
    this.rummage(b);
    b.doing = 'возвращается домой';
    for (let i = way.length - 1; i > 0; i--) if (!(yield* this.leg(b, way[i], way[i - 1]))) return;
    const [x, , z] = this.porch(b);
    yield* this.go(b, x, z, 2);
  }
  // Дорога шла мимо останков: в рюкзаке бывает то же, что находит игрок. Его останки при этом не трогает
  rummage(b) {
    const got = findBow(FINDS.bones, this.rnd);
    if (this.rnd() < FINDS.potion && !(b.inv.potion >= 2)) got.potion = 1;
    for (const id in got) b.inv[id] = (b.inv[id] || 0) + got[id];
  }
  // Совсем плох — выпил зелье, хоть посреди драки
  sip(b) {
    b.inv.potion--; b.sips = (b.sips || 0) + 1;
    b.av.gesture('drink', 'potion');
    b.hp = Math.min(100, b.hp + FOOD.potion.hp); b.sipT = 10; b.barT = 6;
    if (b.fx?.rate < 0) b.fx = null;
    if (b.near && this.heard(b.av.pos)) sfx('eat', 0.6);
  }
  // Отрезок дороги; по пути добывает пару кристаллов или грибов у самой тропы
  *leg(b, from, to) {
    const line = ROUTES[from + '>' + to], now = this.world.now(), stops = [];
    if (b.hp < 60) yield* this.wait(12);
    for (const o of this.finds()) {
      const rule = RULES.deep[o.kind], at = this.world.auth.dug[o.id];
      if (!rule || o.hang || (at !== undefined && now - at < rule.respawnMs(o.id) + 3000) || dist(o, this.player.pos) < POLITE) continue;
      const i = line.findIndex((q) => Math.abs(q[1] - o.y) < 1.5 && Math.hypot(q[0] - o.x, q[2] - o.z) < 3.5);
      if (i > 0) stops.push([i, o]);
    }
    // кто ходит в рейды, сперва берёт фиолетовые кристаллы: из их пыли делают взрывчатку
    const purple = ((b.T.raid && this.raids) || (b.gunner && !b.inv.zapper)) && this.total(b, 'pdust') < 40 ? 1 : 0;
    const pick = stops.map((q) => [this.rnd() - (/^p/.test(q[1].kind) ? purple : 0), q]).sort((p, q) => p[0] - q[0]).slice(0, 2 + purple * 2).map((q) => q[1]).sort((p, q) => p[0] - q[0]);
    const silk = new Set();
    if (this.wantsSilk(b)) for (const o of this.silk()) {
      const k = line.findIndex((q) => Math.abs(q[1] - o.y) < 1.5 && Math.hypot(q[0] - o.x, q[2] - o.z) < 2.5);
      if (k > 0) { silk.add(o); pick.push([k, o]); }
    }
    pick.sort((p, q) => p[0] - q[0]);
    let i = 0;
    for (const [k, o] of pick) {
      if (!(yield* this.trek(b, line.slice(i, k + 1)))) return false;
      i = k;
      if (!(yield* this.deepGo(b, [o.x, o.y, o.z], 1.8))) { if (b.hp <= 0) return false; continue; }
      if (silk.has(o)) { yield* this.unwind(b, o); b.av.held = 'pickaxe'; continue; }
      const rule = RULES.deep[o.kind];
      yield* this.swing(b, rule.tool || 'axe', o, rule.hits);
      if (b.hp > 0) this.act(b, { type: 'harvest', id: o.id, kind: o.kind });
      b.av.held = 'pickaxe';
    }
    return yield* this.trek(b, line.slice(i));
  }
  // По тросу подъёмника со станции на луг. На глазах у игрока не лезет: клеть его, и она может ехать
  *rope(b) {
    const p = b.av.pos, me = this.player.pos, watched = () => dist(me, { x: LIFT.X, z: LIFT.Z }) < 40;
    if (!(yield* this.deepGo(b, [LIFT.X - 4, LIFT.ST, LIFT.Z - 3], 1.5))) return false;
    for (let n = 0; n < 15 && watched(); n++) yield* this.wait(4);
    if (watched() || b.hp <= 0) return false;
    b.doing = 'лезет по тросу наверх';
    b.hidden = true;
    for (let y = LIFT.ST; y < LIFT.TOP; y += CLIMB * 1.5 * DT) { p.set(LIFT.X, y, LIFT.Z - 1); yield null; }
    b.hidden = false;
    this.place(b, LIFT.X - 5, LIFT.TOP, LIFT.Z);
    const home = ROUTES['top>lake'][0];
    b.doing = 'гуляет по лугу';
    return yield* this.deepGo(b, home, 3);
  }
  // Станция: ящики и бочки
  *lootStation(b) {
    // за один заход — до пяти мест в залах у подъёмника: остальное достанется игроку и другим. Вагон не трогает: он может уехать
    const all = (this.lift?.boxes || []).filter((t) => !t.car && Math.hypot(t.x - LIFT.X, t.z - LIFT.Z) < 85).map((t) => [this.rnd(), t]).sort((p, q) => p[0] - q[0]).slice(0, 5).map((q) => q[1]);
    yield* this.lootBoxes(b, all.sort((p, q) => p.y - q.y));
    yield* this.deepGo(b, ROUTES['station>mouth'][0], 2);
  }
  // Обойти сундуки и кувшины по списку
  *lootBoxes(b, all) {
    const now = this.world.now();
    for (const t of all) {
      if (b.hp <= 0) return;
      const spot = { x: t.x, y: t.y, z: t.z };
      if (this.lift.state.loot[t.key]?.until > now || this.taken.has(t.key) || (dist(t, this.player.pos) < POLITE && Math.abs(this.player.pos.y - t.y) < 6)) continue;
      this.taken.set(t.key, b.id);
      try {
        b.doing = t.crate ? 'открывает сундук' : 'разбивает кувшин';
        const f = t.crate ? 1.3 : 0;   // к сундуку подходит спереди
        if (!(yield* this.deepGo(b, [t.x + Math.sin(t.a) * f, t.y, t.z + Math.cos(t.a) * f], t.crate ? 1.2 : 1.9))) continue;
        if (t.crate) { this.face(b, spot); yield* this.wait(1.5); } else yield* this.swing(b, 'axe', spot, 3);
        const got = this.lift.raid(t.key);
        for (const id in got || {}) b.inv[id] = (b.inv[id] || 0) + got[id];
        if (got) b.looted = (b.looted || 0) + 1;
      } finally { this.taken.delete(t.key); }
    }
  }
  // Луг у лагеря: нарубить дров, разбить камень, осмотреться
  *surface(b) {
    const home = ROUTES['top>lake'][0];
    for (const kind of ['log', 'log', 'stone']) {
      const p = b.av.pos, t = this.up[kind].filter((q) => !this.taken.has(q.id) && this.ready(kind, q) && dist(q, this.player.pos) > POLITE && Math.hypot(q.x - home[0], q.z - home[2]) < 45)
        .sort((q, w) => dist(q, p) - dist(w, p))[(this.rnd() * 3) | 0];
      if (!t) continue;
      this.taken.set(t.id, b.id);
      b.doing = kind === 'log' ? 'рубит дерево на лугу' : 'бьёт камень на лугу';
      try {
        if (!(yield* this.deepGo(b, [t.x, t.y, t.z], kind === 'log' ? 1.7 : t.s * 1.05 + 1.2))) { if (b.hp <= 0) return; continue; }
        yield* this.swing(b, kind === 'log' ? 'axe' : 'pickaxe', t, kind === 'log' ? 4 : RULES.boulder.hits(t.s), () => { if (this.ready(kind, t)) this.shake(kind, t, b); });
        if (this.ready(kind, t)) this.act(b, kind === 'log' ? { type: 'chop', id: t.id } : { type: 'mine', id: t.id, s: t.s });
        yield* this.wait(1);
      } finally { this.taken.delete(t.id); }
    }
    yield* this.deepGo(b, home, 2);
  }
  // Большое дерево: лезет по стволу от развилки к развилке, отдыхает, гуляет по ветке и спускается
  *climbTree(b) {
    const near = this.giants.filter((t) => !this.taken.has(t)).map((t) => [dist(t, b.av.pos) + this.rnd() * 60, t]).sort((p, q) => p[0] - q[0]), t = near[0]?.[1];
    if (!t) return;
    this.taken.set(t, b.id);   // по одному на дерево
    try { yield* this.climb(b, t); } finally { this.taken.delete(t); }
  }
  bark(t) { return (this.barks ||= new Map()).get(t) || this.barks.set(t, new Bark(t)).get(t); }
  // Подойти к дереву и залезть на развилку номер top, отдыхая на каждой. Возвращает, сколько развилок прошёл
  *scale(b, t, top) {
    const a = b.av, p = a.pos, W = this.bark(t), forks = rests(t);
    // от первой развилки вниз: у какого места ствола браться за кору; к нему можно подойти по земле
    const [ax, , az] = limbPoint(forks[0], 0.03), foot = W.foot(), out = (n, r) => { const [x, , z] = W.point(n), d = W.angle({ x, y: t.y, z }); return [x + Math.cos(d) * r, z + Math.sin(d) * r]; };
    const way = yield* this.think(b, W.path(W.node({ x: ax, y: forks[0].y + 0.5, z: az }), (n) => foot(n) && [0.6, 1.4].some((r) => this.nav.height(this.nav.cell(...out(n, r))) < 1e8)));
    const doing = b.doing;
    b.doing = 'идёт к большому дереву';
    if (!way || !(yield* this.go(b, ...out(way.at(-1), 0.8), 1.2, t.y))) return 0;
    b.doing = doing; a.held = null;
    let n = 0;
    for (; n < top; n++) {
      if (!(yield* this.crawl(b, t, n ? null : way.reverse(), W.over(forks[n])))) { if (b.hp > 0) this.diary.note('tree', b, p, `дерево ${this.giants.indexOf(t)}, высота ${Math.round(p.y - t.y)}`); break; }
      yield* this.wait(1 + this.rnd() * 2);
      b.trees = Math.max(b.trees || 0, p.y - t.y);
    }
    return n;
  }
  *climb(b, t) {
    const a = b.av, p = a.pos, forks = rests(t);
    if (!forks.length) return;
    b.doing = 'лезет на дерево';
    const top = 1 + ((this.rnd() * forks.length) | 0), n = yield* this.scale(b, t, top);
    if (!n && p.y - t.y < 3) return;
    if (b.hp <= 0) return;
    if (n === top && this.rnd() < 0.7) {
      b.doing = 'гуляет по ветке';
      let line = lane(forks[n - 1], 0.44);
      // на ветке чей-то дом: до него и назад
      const wall = line.findIndex((q) => this.pieces().some((w) => B.isFnd(w.t) && Math.abs(w.y - q[1]) < 5 && Math.hypot(w.x - q[0], w.z - q[2]) < 3.6));
      if (wall >= 0) line = line.slice(0, wall);
      if (!line.length) { b.doing = 'слезает с дерева'; yield* this.shinDown(b, t); return; }
      // золотые побеги у самой ветки — это брёвна
      const stops = [];
      for (const n of this.shoots()) {
        const i = line.findIndex((q) => Math.hypot(q[0] - n.pos[0], q[2] - n.pos[2]) < 1.8 && Math.abs(q[1] - n.pos[1]) < 1.2);
        if (i > 0) stops.push([i, n]);
      }
      let i = 0, ok = true;
      for (const [k, n] of stops.sort((q, w) => q[0] - w[0])) {
        if (!(yield* this.trek(b, line.slice(i, k + 1), true))) { ok = false; break; }
        i = k; b.doing = 'рубит золотой побег';
        yield* this.swing(b, 'axe', { x: n.pos[0], z: n.pos[2] }, 3);
        const got = b.hp > 0 ? this.cutShoot(n, p.x, p.z) : 0;
        b.inv.log += got; b.golden = (b.golden || 0) + got;
      }
      a.held = null; b.doing = 'гуляет по ветке';
      if (ok && (yield* this.trek(b, line.slice(i), true))) { yield* this.wait(2 + this.rnd() * 3); if (yield* this.soar(b, b.spot.x, b.spot.z)) return; }
      // назад к стволу, где бы ни остановился: с края ветки вниз не лезут
      const near = line.reduce((m, q, k) => (Math.hypot(q[0] - p.x, q[2] - p.z) < Math.hypot(line[m][0] - p.x, line[m][2] - p.z) ? k : m), 0);
      for (let k = 0; k < 3 && b.hp > 0 && !(yield* this.trek(b, line.slice(0, near + 1).reverse(), true)); k++) yield* this.wait(0.5);
      if (b.hp <= 0) return;
    }
    b.doing = 'слезает с дерева';
    yield* this.shinDown(b, t);
  }
  // Пролезть по коре дорогой way (или найти её самому) до клетки goal и встать там на ноги. false — сорвался или не вышло
  *crawl(b, t, way, goal) {
    const a = b.av, p = a.pos, W = this.bark(t), start = p.y;
    for (let tries = 0; tries < 4 && b.hp > 0; tries++) {
      way ||= yield* this.think(b, W.path(W.node(p), goal));
      if (!way) return false;
      let i = 0, best = -1e9, idle = 0, land = false;
      while (b.hp > 0) {
        const last = i === way.length - 1, q = W.point(way[i]);
        if (!b.near) {   // вдали — той же дорогой, только без физики
          if (this.glide(b, q)) i++;
          if (b.wall > 1) { b.wall = 0; W.kind[way[i]] = 0; break; }
          a.facing = Math.atan2(t.x - p.x, t.z - p.z);
          if (i < way.length) { yield null; continue; }
          for (const y = groundAt(p.x, p.z, p.y + 0.6); p.y > y; yield null) p.y = Math.max(y, p.y - CLIMB * 2 * DT);
          return true;
        }
        const wall = Math.atan2(-(t.x - p.x), -(t.z - p.z)), ground = groundAt(p.x, p.z, p.y + 0.5), up = q[1] - p.y;
        const side = turn((way[i] % 64) / 64 * Math.PI * 2 - W.angle(p)) * Math.hypot(p.x - t.x, p.z - t.z), far = Math.hypot(side, up);
        if (!last && far < 0.8) { i++; idle = 0; best = -1e9; continue; }
        if (last && Math.abs(side) < 1 && a.grounded && Math.abs(up) < 2) return true;
        if (-far > best + 0.1) { best = -far; idle = 0; } else if (!a.grounded || a.st >= 80) idle += DT;
        if (idle > 4) W.kind[way[i]] = 0;   // сюда не пролезть: больше не пробует
        if (idle > 4 || far > (i ? 6 : 10)) break;   // снесло или мешает кора — ищет дорогу заново
        const stay = { mx: 0, my: 0, jump: false, grab: false, sprint: false, yaw: wall };
        if (a.climbing) {
          // над целью: спускается, пока не встанет
          land ||= last && Math.abs(side) < 0.8 && up < 0.5;
          if (up > 2.2) land = false;
          const m = Math.max(0.3, far);
          yield land ? { ...stay, my: -0.7 } : { ...stay, mx: Math.max(-1, Math.min(1, -side / m)), my: Math.max(-1, Math.min(1, up / m)) };
          continue;
        }
        // стоит на ветке, а дорога идёт вбок: пока под ногами ветка, просто идёт вдоль ствола
        if (a.grounded && !last && Math.abs(up) < 1.2 && Math.abs(side) > 0.5) {
          const c = W.angle(p), dx = -Math.sin(c) * Math.sign(side), dz = Math.cos(c) * Math.sign(side);
          if (Math.abs(groundAt(p.x + dx * 0.7, p.z + dz * 0.7, p.y + 0.6) - p.y) < 0.5 && idle < 1.5) { yield { ...stay, my: 0.7, yaw: Math.atan2(-dx, -dz) }; continue; }
        }
        if (!a.grounded || p.y - ground > 1.2) yield { ...stay, my: 1, grab: this.beat(b) };   // повис у коры — хватается
        else if (a.st < 80) yield { ...stay, why: 'отдыхает' };
        else yield { ...stay, my: 1, grab: this.beat(b), jump: idle > 2 && this.beat(b) };
      }
      way = null;
      if (b.near && a.grounded && start - p.y > 8) return false;   // сорвался
    }
    return false;
  }
  // раз в 0.3 с: хватаются нажатием, а не удержанием
  beat(b) { return (b.tick = ((b.tick || 0) + 1) % 9) === 0; }
  // Вниз по коре до земли
  *shinDown(b, t, own = false) {   // own — слезает от своего дома, porch которого наверху
    const p = b.av.pos, W = this.bark(t), forks = rests(t);
    // сил хватает метров на сорок: высоко спускается от развилки к развилке и на каждой отдыхает
    for (let n = 0; n < 9 && b.hp > 0 && p.y - t.y > 30; n++) {
      const next = forks.filter((q) => q.y < p.y - 5 && q.y > p.y - 27).sort((q, w) => q.y - w.y)[0];
      if (!next || !(yield* this.crawl(b, t, null, W.over(next)))) break;
    }
    if (yield* this.crawl(b, t, null, W.foot())) return;
    if (b.hp > 0 && p.y > (uwGround(p.x, p.z) ?? p.y) + 3) {   // не слез сам: ждёт, пока отойдёт игрок
      this.diary.note('tree', b, p, `не слез: дерево ${this.giants.indexOf(t)}, высота ${Math.round(p.y - t.y)}`);
      yield* this.unseen(b, 30);
      if (b.hp <= 0) return;
      if (!own && !b.home.lane) { this.place(b, ...this.porch(b)); return; }
      const [x, z] = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => [t.x + 14 * Math.cos(k * 0.785), t.z + 14 * Math.sin(k * 0.785)]).find((q) => this.nav.height(this.nav.cell(...q)) < 1e8) || [t.x + 14, t.z];
      this.place(b, x, uwGround(x, z), z);
    }
  }
  // Прогулка в горы: по одной из дорог до случайной высоты и обратно тем же путём
  *hike(b) {
    const roads = ROADS.filter((r) => r.hill), road = roads[(this.rnd() * roads.length) | 0];
    const pts = road.line.filter((q, i) => i % 10 === 0 && this.nav.height(this.nav.cell(UW.CX + q[0], UW.CZ + q[2])) < 1e8), top = Math.ceil(pts.length * (0.3 + this.rnd() * 0.7));
    b.doing = 'лезет в горы';
    let i = 0;
    const leg = function* (q) { return yield* this.go(b, UW.CX + q[0], UW.CZ + q[2], 3); }.bind(this);
    for (; i < top; i++) if (b.hp < 60 || !(yield* leg(pts[i]))) break;
    if (b.hp <= 0) return;
    yield* this.wait(4 + this.rnd() * 5);
    b.doing = 'спускается с гор';
    for (i--; i >= 0; i--) if ((yield* this.soar(b, b.spot.x, b.spot.z)) || !(yield* leg(pts[i]))) return;   // дальше разберётся сам: пойдёт по делам или домой
  }
  // Погиб: полежал, рюкзак остался на месте, очнулся на спальнике (или где придётся) и бежит за рюкзаком
  *fallen(b) {
    const { slain, killer } = b;
    if (!slain) this.diary.note('dead', b);
    b.doing = slain ? 'убит: ' + slain : 'разбился'; b.deaths++; b.av.held = b.fx = b.float = null; b.war = b.slain = b.killer = b.band = null;
    yield* this.wait(1, 'лежит');
    this.drop(b);   // рюкзак виден сразу: его может забрать победитель
    yield* this.wait(2.5, 'лежит');
    b.gone = true;
    yield* this.wait(this.clan ? this.penance(b) : slain ? 20 : 8, 'лежит');
    const home = yield* this.rise(b);
    b.hp = 100; b.gone = b.hidden = false;
    yield* this.wait(1);
    if (home) yield* this.leave(b);
    // у рюкзака стоит победитель — трусливый за ним не пойдёт
    const o = this.pack(b);
    if (!killer || b.T.brave > 0.5 || !o || dist(killer.av.pos, o) > 18) yield* this.recover(b);
  }

  // ---------- время ----------
  // Игра была закрыта: дома за это время подросли. Игрока в это время никто не трогает
  catchUp(min) {
    for (const H of [...this.bases].sort((p, q) => !!q.big - !!p.big)) { this.grow(H, Math.floor(min * H.mates.length * (0.6 + this.rnd() * 0.5))); for (const b of H.mates) this.place(b, ...this.porch(b)); }
  }
  // n дел за кадром: ходка за брёвнами или камнем; что можно по правилам запаса — сразу в дом, остальное в сундук
  grow(H, n) {
    const [b] = H.mates;
    if (n) for (const p of this.pieces()) if (p.by === H.id && p.hp) { delete p.hp; delete p.hitAt; delete p.rot; }   // починили
    for (const o of this.boxes(b)) this.takeAll(b, o);
    for (const m of H.mates) if (m !== b) for (const id in m.inv) if (!KEEP.has(id)) { b.inv[id] = (b.inv[id] || 0) + m.inv[id]; m.inv[id] = 0; }
    for (let k = 0; k < n; k++) {
      const next = this.early(H) ? null : this.nextStep(b), cost = next ? stepCost(next) : {};
      const lack = next && (this.saving(b, next) || Object.keys(cost).find((id) => (b.inv[id] || 0) < cost[id]));
      if (next && !lack) { if (!this.apply(b, next)) break; k -= 0.7; continue; }
      const kind = lack || (b.inv.log <= b.inv.stone ? 'log' : 'stone');
      if (next || b.inv[kind] < b.T.stock * H.mates.length) b.inv[kind] = (b.inv[kind] || 0) + (kind === 'metal' ? 1 : 4);
    }
    if (!this.indoors(b).ok) return;
    this.putBox(b); if (b.inv.log > 60) for (let k = H.big ? 3 : 1; k--;) this.putBox(b);
    this.feedHeart(b, FEED_H);
    if (n) for (const m of H.mates) if (!this.bed(m)) {   // и спальники постелили; хлопок за это время собрали сами
      const cost = RULES.recipes.bedroll.cost, own = m.inv;
      if (cost.log > b.inv.log) break;
      m.inv = { ...cost }; const done = this.makeBed(m); m.inv = own;
      if (done && cost.log) b.inv.log -= cost.log;
    }
    if (n >= 60) for (const m of H.mates) this.armed(m, b.inv);
    for (const id of Object.keys(b.inv)) if (!KEEP.has(id)) for (let left = 0; !left && Object.hasOwn(ITEMS, id) && b.inv[id] > 0 && this.boxes(b).length;) left = this.put(b, id, Math.min(ITEMS[id].max, b.inv[id]));
  }
  step(b) {
    if (this.clan?.down) { b.near = false; return; }   // клан разбит, его ботов нет
    const me = this.player.pos, a = b.av, d = Math.hypot(a.pos.x - me.x, a.pos.y - me.y, a.pos.z - me.z), was = b.near;
    // в пещере настоящая физика нужна только с готовой породой, иначе пола под ногами ещё нет
    b.near = !b.hidden && d < (was ? NEAR + 8 : NEAR) && (uwInside(a.pos.x, a.pos.z, a.pos.y + 1) || a.pos.y > -150 || !!caveBounds());
    if (b.near && !was) this.place(b, a.pos.x, Math.max(a.pos.y, this.groundUnder(a.pos)), a.pos.z);
    if ((b.eyeT = (b.eyeT || this.rnd()) - DT) <= 0) { b.eyeT = 1; this.notice(b); }
    b.barT = Math.max(0, (b.barT || 0) - DT); b.flinch = Math.max(0, (b.flinch || 0) - DT);
    // заметил игрока рядом: остановился и посмотрел
    b.lookCd -= DT; b.look -= DT;
    if (d < 6 && b.lookCd <= 0 && b.hp > 0 && !b.war && a.grounded && (!this.player.sneaking || this.spots(b) < 6)) { b.look = 1.4; b.lookCd = 45; }
    if (b.look > 0 && a.grounded && b.near) { this.face(b, me); a.update(DT, still, 0); return; }
    if (a.web) {   // паук мотает в кокон (spiders.js): дела подождут, бот вырывается
      b.doing = 'вырывается из паутины'; b.rest = b.frozen = b.esc = 0;
      if (b.near) { a.update(DT, still, 0); return; }
      a.web = null;
    }
    a.hasGlider = b.inv.glider > 0;
    a.bowLoaded = (b.inv.bolt || 0) + (b.inv.firebolt || 0) > 0;
    a.bowK = !a.bowLoaded ? 0 : b.bowAt > b.shotAt ? Math.min(1, (this.world.now() - b.shotAt) / (b.bowAt - b.shotAt)) : 1;   // видно, как заряжает
    if (a.shotT > 0) a.shotT = Math.max(0, a.shotT - DT * 4);
    this.shoving(b);
    let inp = a.loose && b.near && !a.grounded && !a.climbing ? this.clutch(b) : b.esc > 0 ? this.escape(b) : b.mind.next().value;
    b.why = inp?.why || (a.down ? 'лежит' : inp && !inp.my && !inp.mx ? 'устал' : '');
    if (b.near && inp) {
      const x = a.pos.x, y = a.pos.y, z = a.pos.z;
      a.update(DT, inp, inp.yaw ?? 0);
      const slow = Math.hypot(a.pos.x - x, a.pos.y - y, a.pos.z - z) < 0.006 && !a.down;
      this.watch(b, slow, inp);
      b.mile += Math.hypot(a.pos.x - x, a.pos.z - z);
      if (a.landHurt > 0) { if (a.landHurt > 8) this.diary.note('fall', b, a.pos, `−${Math.round(a.landHurt)} здоровья`); b.hp -= a.landHurt; b.rest = 0; a.landHurt = 0; }
      this.landed(b);
      if (a.fell || a.pos.y < UW.Y0 - 30) { b.hp = 0; a.fell = false; }
    } else { b.frozen = b.esc = 0; this.pose(b, !inp); }
    if (!b.near && b.doing !== 'летит на планере') a.gliding = null;
    // убитый падает на спину, раненый вздрагивает
    b.lie = b.hp > 0 ? 0 : Math.min(1, (b.lie || 0) + DT * 3);
    b.sipT = Math.max(0, (b.sipT || 0) - DT);
    if (b.hp > 0 && b.hp < 35 && b.inv.potion > 0 && !b.sipT) this.sip(b);
    // раны заживают сами, а после жареного быстрее; пока не начали, сытость ждёт, как у игрока
    if (b.hp > 0 && (b.rest += DT) > 10) {
      b.hp = Math.min(100, b.hp + 2 * boost(b.fx) * DT);
      if (b.fx) { b.hp = stepFx(b.fx, b.hp, DT); if (b.fx.t <= 0) b.fx = null; }
    }
  }
  // Рядом с игроком: сколько стоит и почему. Хочет идти, а не сдвинулся — через секунду вырывается рывком в сторону
  watch(b, slow, inp) {
    if (b.gone) return;   // убитого уже не видно
    const push = !!(inp.mx || inp.my), busy = b.av.swingT > 0;
    this.diary.tick(DT, slow && !busy ? (push ? 'упёрся' : b.why || 'ждёт') : '');
    b.idle = slow && !busy && !CALM.has(b.why) ? (b.idle || 0) + DT : 0;
    if (b.idle > 12 && !b.told && !b.float) { b.told = true; this.diary.note('still', b, b.av.pos, push ? 'упёрся' : b.why); }
    if (!b.idle) b.told = false;
    b.frozen = slow && push && !(b.esc > 0) ? (b.frozen || 0) + DT : 0;
    if (b.frozen < 1) return;
    b.frozen = 0; b.esc = 0.8;
    if (b.escAt && b.av.pos.distanceTo(b.escAt) < 2.5) b.tries++; else { b.tries = 0; (b.escAt ||= new THREE.Vector3()).copy(b.av.pos); this.diary.note('stuck', b, b.av.pos, b.av.climbing ? 'на стене' : 'упёрся'); }
    b.escYaw = inp.yaw ?? b.av.facing + Math.PI;
  }
  escape(b) {
    const a = b.av, p = a.pos, n = b.tries % 6;
    b.esc -= DT;
    if (a.climbing) return { mx: [1, -1, 1, -1, 0, 0][n], my: [0, 0, -1, -1, -1, 0][n], jump: false, grab: n === 5 && p.y - this.groundUnder(p) < 6, sprint: false, yaw: b.escYaw };
    let yaw = b.escYaw;
    for (let k = 0; k < 6; k++) {   // не в пропасть
      yaw = b.escYaw + [1.6, -1.6, 0.8, -0.8, 3.1, 2.3][(n + k) % 6];
      if (groundAt(p.x - Math.sin(yaw) * 1.5, p.z - Math.cos(yaw) * 1.5, p.y + 1) > p.y - 5) break;
    }
    return { mx: 0, my: 1, jump: a.grounded && b.esc > 0.6, grab: false, sprint: false, yaw };
  }
  groundUnder(p) { const h = uwInside(p.x, p.z, p.y + 1) && p.y < UW.Y0 + 60 ? this.nav.height(this.nav.cell(p.x, p.z)) : 1e9, g = Math.abs(h - p.y) < 2 ? h : groundAt(p.x, p.z, p.y + 0.9); return Math.abs(g - p.y) < 2 ? g : p.y; }
  // Простая походка вдали: ноги и руки качаются в такт шагам
  pose(b, moving) {
    const m = b.av.m, k = moving ? 1 : 0;
    b.phase += moving ? DT * 9 : 0;
    m.root.position.copy(b.av.pos); m.root.rotation.set(0, b.av.facing, 0);
    m.rig.rotation.set(moving ? 0.12 : 0, 0, 0); m.rig.position.y = Math.abs(Math.sin(b.phase)) * 0.05 * k;
    m.legL.rotation.x = Math.sin(b.phase) * 0.8 * k; m.legR.rotation.x = -m.legL.rotation.x;
    m.armL.rotation.x = -m.legL.rotation.x * 0.8;
    m.armR.rotation.x = m.legL.rotation.x * 0.8;
    b.av.acts.watch(b.av, DT); b.av.swingT = Math.max(0, b.av.swingT - DT);
    m.armL.rotation.z = -0.15; m.armR.rotation.z = 0.15; m.head.rotation.x = m.head.rotation.z = 0;
    if (b.av.gliding) { m.armL.rotation.set(-2.98, 0, -0.92); m.armR.rotation.set(-2.98, 0, 0.92); m.legL.rotation.x = 0.5; m.legR.rotation.x = 0.62; m.rig.rotation.x = 0.5; m.rig.position.y = 0.17; m.head.rotation.x = -0.42; b.av.acts.flags |= 32; }
    b.av.base = basePose(m, b.av.base);
  }
  update(dt) {
    // рядом с игроком бот думает быстрее: он на глазах
    this.budget = this.list.some((b) => b.near && b.waits) ? this.pace * 2.5 : this.pace;
    this.order = [...this.list].sort((p, q) => q.near - p.near);
    for (const b of this.list) b.waits = false;
    if (this.clan) this.reign();
    this.acc = Math.min(0.1, this.acc + dt);
    if (this.acc >= DT) {
      const lure = this._lure ||= U_LURE.value.clone();
      lure.copy(U_LURE.value);   // лампочка на экране — игрока, а не бота
      while (this.acc >= DT) {
        this.acc -= DT;
        for (const b of this.order) this.step(b);
        this.flight();
      }
      U_LURE.value.copy(lure);
      this.show();
    }
    if ((this.saveT += dt) > SAVE_EVERY) this.save();
  }
  show() {
    const me = this.player.pos;
    for (const b of this.list) {
      const m = b.av.m, R = m.root, d = b.av.pos.distanceTo(me);
      let p = this.peers.get(b.id);
      if (!p) this.peers.set(b.id, p = { id: b.id, name: (b.clan ? `[${b.clan}] ` : '') + b.name + ' · бот', color: b.color, e: 0, pose: [] });
      const q = [...(b.av.base || basePose(m))], A = b.av.acts;
      if (b.lie) {   // убит: падает на спину, руки раскидывает, под конец отскакивает от земли
        const k = b.lie * b.lie, up = 0.06 * Math.sin(Math.max(0, b.lie - 0.75) * 4 * Math.PI);
        q[0] -= k * 1.5 - up; q[2] += k * 0.2; q[3] += (-1.7 - q[3]) * k; q[5] += (-1.2 - q[5]) * k; q[4] += (-1.1 - q[4]) * k; q[6] += (1.25 - q[6]) * k;
        A.flags |= 32;
      }
      p.a = A.pack();
      p.hp = b.barT > 0 ? b.hp : undefined;
      p.held = b.av.climbing ? null : b.av.held;
      p.wear = this.wears(b);
      p.pose = [R.position.x, R.position.y, R.position.z, R.rotation.x, R.rotation.y, R.rotation.z,
...q, d < (this.clan ? SEEN * 0.6 : SEEN) && !b.gone && !b.hidden ? 1 : 0, 0, b.av.gliding ? 1 : 0];
    }
  }
  // Чем занят бот и что накопил — для списка серверов
  status(id) {
    const b = this.list.find((q) => q.id === id);
    return b && { name: (b.clan ? `[${b.clan}] ` : '') + b.name, doing: this.clan?.down ? 'клан разбит' : b.busy ? b.doing : b.aim || b.doing, log: this.total(b, 'log'), stone: this.total(b, 'stone') };
  }
  save() {
    this.saveT = 0;
    this.diary.save();
    // забытый рюкзак бота через четверть часа пропадает, если рядом нет игрока
    for (const b of this.list) {
      const o = this.pack(b);
      if (o && this.world.now() - (b.packAt ??= this.world.now()) > 900000 && Math.hypot(o.x - this.player.pos.x, o.y - this.player.pos.y, o.z - this.player.pos.z) > 40) this.empty(b, false);
    }
    const list = {};
    for (const b of this.list) {
      const p = b.av.pos;
      list[b.id] = { inv: b.inv, hp: Math.round(Math.max(1, b.hp)), deaths: b.deaths, pos: b.hp > 0 ? [p.x, p.y, p.z].map((v) => +v.toFixed(2)) : undefined };
    }
    const bases = {};
    for (const H of this.bases) bases[H.id] = { spot: H.spot, house: H.house, mirror: H.mirror, flaw: H.flaw, open: H.open, known: H.known };
    this.store.set('bezdna.bots', JSON.stringify({ v: 4, at: this.world.now(), heroRaid: this.heroRaid, list, bases, ...(this.clan && { clan: this.oath() }) }));
    this.world.saveNow();
  }
}
Object.assign(Bots.prototype, Fights, Raids, Beds, Archers, Fishers, Hunters, Perches, Pilots, Tailors, Shovers, Clans);
