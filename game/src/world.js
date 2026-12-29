// Общий мир: всё, что игроки в нём меняют.
//
// Рельеф, деревья, камни строятся у всех одинаково из зерна мира — их передавать не нужно.
// По сети (а пока — в память телефона) идут только ИЗМЕНЕНИЯ, и только событиями:
//   игра  → world.send({ type: 'chop', id })          «хочу срубить дерево id»
//   мир   → слушатели: { type: 'chopped', id, at, by, reward }   «срублено, вот что выпало»
// Решает «мир» (authority). Сейчас это LocalAuthority прямо в игре; потом его место займёт
// сервер, а код игры не изменится: он и сейчас ничего не меняет сам, только просит и слушает.

import { CONTRACT, RESPAWN_MS, SITES, STUDIES, openedSites, reachable, salvageLoot, workshopLevel, yieldFor } from './workshop.js';
import { SEED } from './noise.js';
import * as B from './build/engine.js';
import * as F from './build/fire.js';
import * as U from './build/upkeep.js';
import { ITEMS } from './inventory.js';
import { BENCH, DROP, campRule, applyCamp, sweep } from './storage.js';

// Версия мира: растёт, когда меняется генерация так, что старые сохранения к ней не подходят.
// Сервер по ней отличит клиент со старой картой.
export const WORLD_VERSION = 1;

// Постоянный номер объекта — по виду и месту в мире (с точностью 10 см), а не по порядку
// генерации. Поэтому правка расстановки камней или новых деревьев не сдвигает номера
// остальных объектов, и «дерево срублено» указывает на то же дерево после обновления игры.
export function objId(kind, x, z) {
  return kind + ':' + Math.round(x * 10) + ':' + Math.round(z * 10);
}

// Детерминированное «случайное» число 0..1 по номеру объекта: у всех игроков одинаковое
export function idRand(id) {
  let h = SEED | 0;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 2654435761);
  h ^= h >>> 15; h = Math.imul(h, 2246822519); h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}

// Правила, одинаковые для игры и (потом) сервера
export const RULES = {
  tree: { logs: 3, regrowMs: (id) => 100000 + idRand(id) * 50000 },
  // большие валуны: кирка разбивает их на камни, через 3–4 минуты валун на месте
  // камни по размеру s (0.6…2.8 м): маленький — 2 камня за 3 удара, самый большой — 6 за 6
  boulder: {
    size: (s) => Math.min(1, Math.max(0, (s - 0.6) / 2.2)),
    hits: (s) => 3 + Math.round(3 * RULES.boulder.size(s)),
    reward: (s) => ({ stone: 2 + Math.round(4 * RULES.boulder.size(s)) }),
    respawnMs: (id) => 180000 + idRand(id) * 60000,
  },
  // железная руда (iron.js): 3–6 кусков за 4–6 ударов, новая глыба через 5–7 минут
  iron: {
    size: (s) => Math.min(1, Math.max(0, (s - 0.8) / 0.75)),
    hits: (s) => 4 + Math.round(2 * RULES.iron.size(s)),
    reward: (s) => ({ iron_ore: 3 + Math.round(3 * RULES.iron.size(s)) }),
    respawnMs: (id) => 300000 + idRand(id) * 120000,
  },
  // камушки на лугу: подобрал — через пару минут на том же месте лежит новый
  pebble: { stones: 1, respawnMs: (id) => 120000 + idRand(id) * 60000 },
  // чертежи у строителя (цена в искрах) и рецепты: что нужно, чтобы сделать вещь
  blueprints: { pickaxe: { item: 'bpPick', price: 30 }, spear: { item: 'bpSpear', price: 20 } },
  // первые инструменты — только из дерева и камня, иначе до металла не добраться; сложные вещи (study) сперва изучают
  recipes: {
    bedroll: { name:'Спальник', cat:'camp', cost:{ cotton:30 } },
    stash: { name:'Сундук', cat:'camp', cost:{ log:6 } },
    bench: { name:'Верстак', cat:'camp', cost:{ log:20, metal:5, glub:10 } },
    furnace: { name:'Печь', cat:'camp', cost:{ stone:30, log:5 } },
    campfire: { name:'Костёр', cat:'camp', cost:{ log:5, stone:3 } },
    door: { name:'Дверь', cat:'build', cost: B.ADDONS.door.cost },
    gate: { name:'Железные ворота', cat:'build', cost: B.ADDONS.gate.cost, study: true },
    bars: { name:'Решётка на окно', cat:'build', cost: B.ADDONS.bars.cost },
    lock: { name:'Замок', cat:'build', cost: B.ADDONS.lock.cost },
    heart: { name:'Сердце лагеря', cat:'build', cost: B.cost('heart') },
    axe: { name:'Топор', cat:'tool', cost:{ stone:3 } },
    gear:    { name: 'Шестерёнка', cat: 'parts', cost: { glub: 6, metal: 3 } },
    ration:  { name: 'Походный паёк', cat: 'food', cost: { berry: 2, shroom: 1 } },
    pickaxe: { name: 'Кирка', cat: 'tool', icon: '⛏️', cost: { log: 3, stone: 3 } },
    charge:  { name: 'Взрывчатка', cat: 'weapon', cost: { pdust: 10, glub: 10, metal: 5 }, study: true },
    spear:   { name: 'Копьё', cat: 'weapon', icon: '🗡️', cost: { log: 3, stone: 2 } },
    // арбалет: дерево, металл и хлопок на тетиву; n — сколько штук выходит за раз
    crossbow: { name: 'Арбалет', cat: 'weapon', cost: { log: 4, metal: 25, cotton: 20 }, study: true },
    bolt:    { name: 'Болты', cat: 'weapon', cost: { log: 1, stone: 1 }, n: 3 },
    // огонь: топливо — пыль синих кристаллов
    firebolt: { name: 'Огненные болты', cat: 'weapon', cost: { bolt: 3, cotton: 2, dust: 3 }, n: 3, study: true },
    molotov: { name: 'Молотов', cat: 'weapon', cost: { cotton: 10, dust: 10 }, study: true },
    flamer:  { name: 'Огнемёт', cat: 'weapon', cost: { metal: 40, gear: 2, dust: 20 }, study: true },
    // кристальный автомат: корпус из фиолетовых кристаллов, патроны на синей пыли
    zapper:  { name: 'Кристальный автомат', cat: 'weapon', cost: { metal: 40, gear: 3, pdust: 20 }, study: true },
    slug:    { name: 'Кристальные патроны', cat: 'weapon', cost: { dust: 5, metal: 2, coal: 2 }, n: 20 },
    backpack: { name: 'Рюкзак', cat: 'tool', cost: { cotton: 40, metal: 10 }, study: true },
    // кожаная броня: добыча с охоты и хлопок на подкладку. Простая, изучать не нужно
    hide_helmet: { name: 'Кожаный шлем', cat: 'armor', cost: { hide: 3, bone: 4 } },
    hide_jacket: { name: 'Кожаная куртка', cat: 'armor', cost: { hide: 6, cotton: 10 } },
    hide_pants: { name: 'Кожаные штаны', cat: 'armor', cost: { hide: 4, cotton: 10 } },
    hide_boots: { name: 'Кожаные ботинки', cat: 'armor', cost: { hide: 3, bone: 2 } },
    spyglass: { name: 'Подзорная труба', cat: 'tool', cost: { log: 2, metal: 10, dust: 5 }, study: true },
    rod:     { name: 'Удочка', cat: 'tool', cost: { log: 2, web: 4 }, study: true },
    // планер: рама из дерева и костей, крыло из шкур
    glider:  { name: 'Планер', cat: 'tool', cost: { log: 4, hide: 6, bone: 4 }, study: true },
    hammer:  { name: 'Молоток', cat: 'tool', icon: '🔨', cost: { log: 2, stone: 1 } },
    log:     { name: 'Бревно', cat: 'parts', cost: { twig: 3 } },
  },
  // постройки: цена и время стройки
  // дом (уровень 1) и его улучшение до мастерской (уровень 2): ресурсы снимает игра, мир проверяет порядок
  build: { house: { cost: { log: 40 }, ms: 30000 }, hall: { cost: { log: 100, stone: 150, gear: 1 }, ms: 60000, needs: 'house' } },
  // местная валюта — искры ✨. Строитель покупает брёвна; казна лагеря платит за них больше,
  // но принимает только до цели следующего улучшения
  trade: { logPrice: 1, price: { log: 1, berry: 1 } },
  // старый ящик на островках: стоит на случайном острове, внутри — кирка;
  // открыли — через 3–5 минут появляется новый, на другом острове
  chest: { loot: { gear: 1, pickaxe: 1, metal: 6 }, islands: 7, respawnMs: () => 180000 + Math.random() * 120000 },
  // ягодные кусты: собрал — через 2.5–4 минуты ягоды снова висят; ягоды не на каждом кусте
  bush: { berries: 3, share: 0.4, respawnMs: (id) => 150000 + idRand(id) * 90000 },
  // хлопок: один куст — 10, как конопля в Rust; через 4–6 минут вырастает снова
  cotton: { n: 10, respawnMs: (id) => 240000 + idRand(id) * 120000 },
  // комок паутины в пещере: 4 нитки (web), через 6–9 минут пауки сплетут новый
  web: { n: 4, respawnMs: (id) => 360000 + idRand(id) * 180000 },
  // глубина (deep.js): синие кристаллы (маленькие и большие) — киркой, большие грибы — топором, маленькие — рукой
  deep: {
    crystal: { tool: 'pickaxe', hits: 3, reward: (id) => ({ dust: 2 + (idRand(id) < 0.4 ? 1 : 0) }), respawnMs: (id) => 300000 + idRand(id) * 120000 },
    bigcrystal: { tool: 'pickaxe', hits: 5, reward: (id) => ({ dust: 6 + Math.floor(idRand(id) * 3) }), respawnMs: (id) => 420000 + idRand(id) * 180000 },
    // фиолетовые — как синие, но дают фиолетовую пыль; жёлтые — редкие: 4 удара, 1–2 золотых осколка, вырастают через 15–20 мин
    pcrystal: { tool: 'pickaxe', hits: 3, reward: (id) => ({ pdust: 2 + (idRand(id) < 0.4 ? 1 : 0) }), respawnMs: (id) => 300000 + idRand(id) * 120000 },
    pbigcrystal: { tool: 'pickaxe', hits: 5, reward: (id) => ({ pdust: 6 + Math.floor(idRand(id) * 3) }), respawnMs: (id) => 420000 + idRand(id) * 180000 },
    gcrystal: { tool: 'pickaxe', hits: 4, reward: (id) => ({ gold: 1 + (idRand(id) < 0.5 ? 1 : 0) }), respawnMs: (id) => 900000 + idRand(id) * 300000 },
    shroom:  { tool: null,      hits: 1, reward: (id) => ({ shroom: 1 + (idRand(id) < 0.3 ? 1 : 0) }), respawnMs: (id) => 150000 + idRand(id) * 90000 },
    big:     { tool: 'axe',     hits: 4, reward: () => ({ shroom: 5 }), respawnMs: (id) => 300000 + idRand(id) * 120000 },
  },
  // мобы: медуза в озере — 4 удара рукой или инструментом, копьём 2; даёт 1–2 желе, через 3–4 минуты в озере новая
  mob: {
    jelly: { hp: 4, dmg: (held) => (held === 'spear' ? 2 : 1), reward: () => ({ jelly: 1 + (Math.random() < 0.5 ? 1 : 0) }), respawnMs: (id) => 180000 + idRand(id) * 60000 },
    // животные (beasts.js): мясо жарят на костре, кожа и кости копятся
    ushan: { reward: () => ({ meat: 1, hide: 1 }), respawnMs: (id) => 240000 + idRand(id) * 120000 },
    dolgonog: { reward: () => ({ meat: 3, hide: 2, bone: 5 }), respawnMs: (id) => 360000 + idRand(id) * 180000 },
    valunnik: { reward: () => ({ meat: 6, hide: 3, bone: 3 }), respawnMs: (id) => 480000 + idRand(id) * 240000 },
    cherepolov: { reward: () => ({ meat: 2, hide: 2, bone: 4 }), respawnMs: (id) => 480000 + idRand(id) * 240000 },
    // кристальный паук: здоровье и урон — SPIDER в spiders.js; самый крупный в гнезде (номер 0) даёт больше ниток
    spider: { reward: (id) => ({ web: 2 + Math.floor(Math.random() * 3) + (id.endsWith(':0') ? 3 : 0), dust: 1 + (Math.random() < 0.5 ? 1 : 0) }), respawnMs: (id) => 420000 + idRand(id) * 180000 },
  },
  treasury: { goal: 100, perLog: 2, bonus: 25, next: 'Кузница' },
  // стройка как в Rust (build/engine.js): цены деталей, улучшение до дерева и камня, снос с возвратом 50%
  base: { maxPieces: 600 },   // на каждого хозяина
  // взрывчатка: main — урон ближайшей стене или двери (дерево 250 с одного заряда, камень 500 с двух),
  // near — остальному в круге r м; hurt — живым в круге hurtR м
  bomb: { fuseMs: 6000, main: 275, near: 40, r: 3, hurt: 90, hurtR: 5.5, max: 30 },
};

// что за глыба, видно по её номеру: у железной он начинается с iron
export const rockRule = (id) => (String(id).startsWith('iron:') ? RULES.iron : RULES.boulder);
// что подбирают рукой — тоже по началу номера
const pickRule = (id) => (id.startsWith('bush:') ? RULES.bush : id.startsWith('cotton:') ? RULES.cotton : id.startsWith('web:') ? RULES.web : RULES.pebble);

const BUILD_EV = new Set(['bPlace', 'bUpgrade', 'bDemolish', 'bAddon', 'bDoor', 'bAuth', 'bHit', 'bRepair', 'bStock']);

// Пока сервера нет: решает сама игра и хранит состояние в памяти телефона
class LocalAuthority {
  constructor(store, me, inv) {
    this.inv = inv;
    this.store = store; this.me = me;
    this.cut = {}; // id дерева → когда срублено (мс, общие часы)
    this.built = {}; // постройка → когда начали строить
    this.wallets = {}; // игрок → искры
    this.known = {}; // игрок → изученные рецепты
    this.picked = {}; // камушек → когда подобран
    this.mined = {}; // валун → когда разбит
    this.killed = {}; // моб → когда убит
    this.dug = {}; // кристалл, гриб, руда в глубине → когда добыт
    this.chest = null; // { id, island, seed, opened, respawn } — где сейчас старый ящик
    this.treasury = { logs: 0 }; // (устарело) казна лагеря
    this.project = {}; // задание на доске: сколько чего внесено в улучшение дома
    this.base = { next: 1, pieces: [], play: 0, free: 0 }; // постройки игроков (стройка как в Rust)
    this.camp = { next: 1, objects: [] }; // сундуки, спальники и рюкзаки погибших (storage.js)
    this.campNow = () => this.camp; // у гостя верстак стоит в мире хозяина (World)
    this.salvage = { sites: {}, paid: false };
    this.bombs = []; this.bombNext = 1; // горящие заряды; живут секунды, в память не пишем
    this.fires = []; this.fireNext = 1; // огонь тоже живёт секунды (build/fire.js)
    this.isOnline = (id) => id === me || String(id).startsWith('bot:'); // чей дом можно ломать: хозяин сейчас в игре
    this.buildEnv = null; // земля, запретные места и препятствия — даёт игра (у сервера будет своя копия мира)
    try {
      const d = JSON.parse(store.get('bezdna.world', 'null'));
      if (d?.salvage?.sites) this.salvage = d.salvage;
      if (d && d.cut) this.cut = d.cut;
      if (d && d.built) this.built = d.built;
      if (d && d.wallets) this.wallets = d.wallets;
      if (d && d.known) this.known = d.known;
      if (d && d.picked) this.picked = d.picked;
      if (d && d.mined) this.mined = d.mined;
      if (d && d.dug) this.dug = d.dug;
      if (d && d.killed) this.killed = d.killed;
      if (d && d.chest) this.chest = d.chest;
      if (d && d.treasury) this.treasury = d.treasury;
      if (d && d.project) this.project = d.project;
      if (d && d.base && Array.isArray(d.base.pieces)) this.base = d.base;
      // play — сколько наиграли в этом мире; до free дома стоят без запаса: их построили, когда правила ещё не было
      if (!Number.isFinite(this.base.play)) { this.base.play = 0; this.base.free = this.base.pieces.length ? U.FREE_MS : 0; }
      for (const p of this.base.pieces) p.g ||= B.WOOD; // каркасы из прутьев старых сохранений стали дощатыми
      if (d && d.camp && Array.isArray(d.camp.objects)) this.camp = d.camp;
    } catch (_) { /* пустой мир */ }
  }
  save() { this.store.set('bezdna.world', JSON.stringify({ v: WORLD_VERSION, salvage: this.salvage, cut: this.cut, built: this.built, wallets: this.wallets, treasury: this.treasury, project: this.project, known: this.known, picked: this.picked, mined: this.mined, dug: this.dug, killed: this.killed, chest: this.chest, camp: this.camp, base: { next: this.base.next, play: Math.round(this.base.play), free: this.base.free, pieces: this.base.pieces.map(B.pack) } })); }
  snapshot(now) {
    // выросшие деревья из списка убираем — список не растёт бесконечно
    for (const id in this.cut) if (now - this.cut[id] > RULES.tree.regrowMs(id) + 60000) delete this.cut[id];
    for (const id in this.mined) if (now - this.mined[id] > rockRule(id).respawnMs(id) + 60000) delete this.mined[id];
    for (const id in this.picked) if (now - this.picked[id] > pickRule(id).respawnMs(id) + 60000) delete this.picked[id];
    for (const id in this.dug) { const r = RULES.deep[id.split(':')[0] === 'bigshroom' ? 'big' : id.split(':')[0]]; if (!r || now - this.dug[id] > r.respawnMs(id) + 60000) delete this.dug[id]; }
    for (const id in this.killed) if (now - this.killed[id] > (RULES.mob[id.split(':')[0]] || RULES.mob.jelly).respawnMs(id) + 60000) delete this.killed[id];
    this.ensureChest(now);
    this.save();
    return { salvage: JSON.parse(JSON.stringify(this.salvage)), cut: { ...this.cut }, built: { ...this.built }, wallet: this.wallets[this.me] || 0, treasury: { ...this.treasury }, project: { ...this.project }, known: (this.known[this.me] || []).slice(), picked: { ...this.picked }, mined: { ...this.mined }, dug: { ...this.dug }, killed: { ...this.killed }, chest: { ...this.chest }, camp: JSON.parse(JSON.stringify(this.camp)), base: this.base.pieces.map(B.pack), grace: this.grace };
  }
  // Ящика нет или открытый простоял своё — ставим новый на другой остров.
  // Мир выбирает только остров и «зерно»; точное место на острове игра выводит из них сама,
  // одинаково у всех (см. chest.js). Возвращает true, если поставили новый.
  ensureChest(now) {
    const c = this.chest;
    if (c && !(c.opened && now - c.opened > c.respawn)) return false;
    let island;
    do island = Math.floor(Math.random() * RULES.chest.islands); while (c && island === c.island);
    this.chest = { id: 'chest:' + now, island, seed: (Math.random() * 1e9) | 0, opened: 0, respawn: 0 };
    this.save();
    return true;
  }
  get grace() { return Math.max(0, this.base.free - this.base.play); }
  // ключ выпадает по-настоящему случайно, у каждого мира свой
  luck() { return Math.random(); }
  handle(ev, now, emit) {
    if (ev.type === 'camp') {
      const out = campRule(this.camp, ev, { me: this.me, now, pieces: this.base.pieces, online: (id) => this.isOnline(id) });
      if (!out) return;
      this.save();
      emit(out);
      return;
    }
    if (ev.type === 'salvage') {
      const i = ev.site;
      if (!Number.isInteger(i) || !SITES[i]) return;
      const sites = this.salvage.sites, old = sites[i];
      let got = {};
      if (ev.action === 'break') {
        if (old && (old.left || now < old.ready)) return;
        const cycle = (old?.cycle || 0) + 1;
        sites[i] = { cycle, left: salvageLoot(i, idRand('barrel:' + i + ':' + cycle), this.luck()) };
        if (this.bot && (!old || old.bot)) sites[i].bot = 1;   // открыта только ботами: в задание Бороды не идёт
      } else if (ev.action === 'take' && old?.left) {
        const res = this.inv.collect(old.left);
        got = res.got;
        if (Object.keys(res.left).length) old.left = res.left;
        else { delete old.left; old.ready = now + RESPAWN_MS; }
      } else return;
      this.save();
      emit({ type: 'salvaged', site: i, action: ev.action, state: { ...sites[i] }, got, by: this.me });
      return;
    }
    if (ev.type === 'contract') {
      const s = this.salvage;
      if (s.paid || openedSites(s) < 3 || !this.inv.exchange({}, CONTRACT)) return;
      s.paid = true;
      this.save();
      emit({ type: 'contractPaid', by: this.me });
      return;
    }
    if (ev.type === 'workshop') {
      // за верстаком дома доступно всё первого уровня; зал гильдии открывает остальное
      const bench = ev.bench && ev.action === 'research' && this.campNow().objects.some((o) => o.kind === BENCH);
      const level = Math.max(workshopLevel(this.built, now, RULES.build), bench ? 1 : 0);
      if (!level) return;
      const what = ev.what;
      if (ev.action === 'recycle') {
        const reward = yieldFor(what, level);
        if (!reward || !this.inv.exchange({ [what]: 1 }, reward)) return;
        emit({ type: 'recycled', what, reward, by: this.me });
      } else if (ev.action === 'research') {
        const study = STUDIES[what], known = this.known[this.me] || [];
        if (!Object.hasOwn(STUDIES, what) || study.level > level || known.includes(what) || !(this.inv.free || reachable(what, known))) return;
        if (!this.inv.pay(study.cost)) return;
        this.known[this.me] = [...known, what];
        this.save();
        emit({ type: 'researched', what, by: this.me, known: this.known[this.me].slice() });
      }
      return;
    }
    if (ev.type === 'chop') {
      const at = this.cut[ev.id];
      if (at !== undefined && now - at < RULES.tree.regrowMs(ev.id)) return; // уже срублено
      this.cut[ev.id] = now;
      this.save();
      emit({ type: 'chopped', id: ev.id, at: now, by: this.me, reward: { log: RULES.tree.logs } });
    }
    // стройка: плату пока снимает сама игра (инвентарь у неё); сервер будет проверять её сам
    if (ev.type === 'build' && RULES.build[ev.what] && this.built[ev.what] === undefined
        && (!RULES.build[ev.what].needs || this.built[RULES.build[ev.what].needs] !== undefined)) {
      this.built[ev.what] = now;
      this.save();
      emit({ type: 'built', what: ev.what, at: now, by: this.me });
    }
    if (BUILD_EV.has(ev.type)) this.handleBuild(ev, now, emit);
    if (ev.type === 'bomb') {
      const at = { x: +ev.x, y: +ev.y, z: +ev.z };
      if (!Object.values(at).every(Number.isFinite) || this.bombs.length >= RULES.bomb.max) return emit({ type: 'bDenied', why: 'Сюда не положить', by: this.me });
      const b = { id: this.bombNext++, by: this.me, at: now, ...at };
      this.bombs.push(b);
      emit({ type: 'bombSet', ...b, cost: { charge: 1 } });
    }
    if (ev.type === 'fire') this.ignite(ev, now, emit);
    // время от времени игра спрашивает «что нового»: тут мир, например, ставит новый ящик
    if (ev.type === 'tick') {
      const old = sweep(this.camp, now);
      if (old.length) this.save();
      for (const obj of old) emit({ type: 'camp', op: 'gone', obj, gone: true });
    }
    if (ev.type === 'tick') this.upkeep(now, emit);
    if (ev.type === 'tick' && this.ensureChest(now)) emit({ type: 'chestSpawned', chest: { ...this.chest } });
    if (ev.type === 'openChest' && this.chest && this.chest.id === ev.id && !this.chest.opened) {
      const { got, left } = this.inv.collect(this.chest.left || RULES.chest.loot);
      this.chest.left = left;
      const empty = !Object.keys(left).length;
      if (empty) {
        this.chest.opened = now; this.chest.respawn = RULES.chest.respawnMs();
      }
      this.save();
      emit({ type: 'chestOpened', id: ev.id, at: now, by: this.me, loot: got, left, empty });
    }
    if (ev.type === 'mine') {
      const at = this.mined[ev.id];
      if (at !== undefined && now - at < rockRule(ev.id).respawnMs(ev.id)) return; // уже разбит
      this.mined[ev.id] = now;
      this.save();
      emit({ type: 'mined', id: ev.id, at: now, by: this.me, reward: rockRule(ev.id).reward(ev.s) }); // размер сервер возьмёт из своей копии мира
    }
    if (ev.type === 'harvest' && RULES.deep[ev.kind]) {
      const rule = RULES.deep[ev.kind], at = this.dug[ev.id];
      if (at !== undefined && now - at < rule.respawnMs(ev.id)) return; // уже добыто
      this.dug[ev.id] = now;
      this.save();
      emit({ type: 'harvested', id: ev.id, kind: ev.kind, at: now, by: this.me, reward: ev.squash ? null : rule.reward(ev.id), squash: !!ev.squash }); // раздавленный гриб — без добычи
    }
    if (ev.type === 'hunt' && RULES.mob[ev.kind]) {
      const rule = RULES.mob[ev.kind], at = this.killed[ev.id];
      if (at !== undefined && now - at < rule.respawnMs(ev.id)) return; // уже убита
      this.killed[ev.id] = now;
      this.save();
      emit({ type: 'hunted', id: ev.id, kind: ev.kind, at: now, by: this.me, bot: !!ev.bot, reward: rule.reward(ev.id) });
    }
    // подобрать с земли или с куста: камень, ягоды, хлопок
    if (ev.type === 'pick') {
      const rule = pickRule(ev.id);
      const at = this.picked[ev.id];
      if (at !== undefined && now - at < rule.respawnMs(ev.id)) return; // уже собрано
      this.picked[ev.id] = now;
      this.save();
      emit({ type: 'picked', id: ev.id, at: now, by: this.me, reward: rule === RULES.bush ? { berry: rule.berries } : rule === RULES.cotton ? { cotton: rule.n } : rule === RULES.web ? { web: rule.n } : { stone: rule.stones } });
    }
    // Чертежи, изучение, крафт. Игра сама проверяет инвентарь; сервер потом будет проверять его у себя
    if (ev.type === 'buyBlueprint' && RULES.blueprints[ev.what]) {
      const bp = RULES.blueprints[ev.what], w = this.wallets[this.me] || 0;
      if (w < bp.price || (this.known[this.me] || []).includes(ev.what)) return;
      this.wallets[this.me] = w - bp.price; this.save();
      emit({ type: 'boughtBlueprint', what: ev.what, item: bp.item, by: this.me, price: bp.price, wallet: this.wallets[this.me] });
    }
    if (ev.type === 'learn' && RULES.blueprints[ev.what] && RULES.recipes[ev.what]) {
      const k = this.known[this.me] || (this.known[this.me] = []);
      if (k.includes(ev.what)) return;
      k.push(ev.what); this.save();
      emit({ type: 'learned', what: ev.what, by: this.me, known: k.slice() });
    }
    // Взрывчатка и рюкзак закрыты до исследования.
    if (ev.type === 'craft' && RULES.recipes[ev.what]) {
      if (RULES.recipes[ev.what].study && !this.known[this.me]?.includes(ev.what)) return;
      emit({ type: 'crafted', what: ev.what, by: this.me, cost: { ...RULES.recipes[ev.what].cost } });
    }
    // Задание на доске: принести ресурсы на улучшение дома. Взносы общие; когда набрано всё —
    // мастерская начинает строиться сама (событие 'built'), без отдельной кнопки.
    if (ev.type === 'contribute' && this.built.house !== undefined && this.built.hall === undefined) {
      const need = RULES.build.hall.cost, cap = need[ev.item];
      if (!cap || !(ev.n > 0)) return;
      const have = this.project[ev.item] || 0, n = Math.min(Math.floor(ev.n), cap - have);
      if (n <= 0) return;
      this.project[ev.item] = have + n;
      const done = Object.keys(need).every((id) => (this.project[id] || 0) >= need[id]);
      if (done) this.built.hall = now;
      this.save();
      emit({ type: 'contributed', by: this.me, item: ev.item, n, project: { ...this.project }, done });
      if (done) emit({ type: 'built', what: 'hall', at: now, by: this.me });
    }
    // Продажа и казна. Брёвна игра снимает, только получив ответ, и ровно столько, сколько принято.
    const pay = (coins) => (this.wallets[this.me] = (this.wallets[this.me] || 0) + coins);
    if (ev.type === 'sell' && ev.n > 0) {
      const item = ev.item || 'log', coins = ev.n * (RULES.trade.price[item] || 0);
      pay(coins); this.save();
      emit({ type: 'paid', by: this.me, item, n: ev.n, coins, wallet: this.wallets[this.me] });
    }
    if (ev.type === 'deposit' && ev.n > 0) {
      const T = RULES.treasury, n = Math.min(ev.n, T.goal - this.treasury.logs);
      if (n <= 0) return;
      this.treasury.logs += n;
      const done = this.treasury.logs >= T.goal, coins = n * T.perLog + (done ? T.bonus : 0);
      pay(coins); this.save();
      emit({ type: 'deposited', by: this.me, n, coins, wallet: this.wallets[this.me], treasury: { ...this.treasury }, done });
    }
  }
  // Стройка. Ресурсы снимает игра, получив ответ (как у крафта); мир проверяет место, опору, Сердце лагеря.
  handleBuild(ev, now, emit) {
    const all = this.base.pieces, me = this.me, env = { ...(this.buildEnv || { ground: () => 0 }), me };
    const find = (id) => all.find((p) => p.id === id);
    const done = (out) => { this.save(); emit({ ...out, by: me, at: now }); };
    const deny = (why) => emit({ type: 'bDenied', why, by: me });
    if (ev.type === 'bPlace') {
      const q = ev.p;
      if (!q || !B.PIECES[q.t] || all.filter((c) => c.by === me).length >= RULES.base.maxPieces) return deny('Слишком много деталей');
      const p = { t: q.t, g: B.WOOD, x: +q.x, y: +q.y, z: +q.z, r: +q.r || 0 };
      // опора и чужие Сердца — дело ближайшего круга: на сервере с ботами домов много
      const by = all.filter((q) => Math.hypot(q.x - p.x, q.z - p.z) < B.HEART_R * 2 + 2);
      // прочность держится на соседях: дальше двенадцати метров смотреть незачем, а у клана деталей сотни
      const why = B.check(p, by, B.stability(by.filter((q) => Math.hypot(q.x - p.x, q.z - p.z) < 12)), env);
      if (why) return deny(why);
      p.id = 'b' + this.base.next++; p.by = me; p.at = now;
      if (p.t === 'heart') p.auth = [me];
      if (p.t === 'hatch') p.door = { open: true };   // крышка люка
      if (B.isFnd(p.t) && B.leans(p, env.ground)) p.hang = 1;   // уберут соседа — упадёт
      all.push(p);
      return done({ type: 'bPlaced', piece: B.pack(p), cost: ev.item && RULES.recipes[p.t] ? { [p.t]: 1 } : B.cost(p.t) });
    }
    const p = find(ev.id);
    if (!p) return deny('Детали уже нет');
    if (ev.type === 'bDoor') {
      if (!p.door) return;
      if (!B.canOpen(me, p)) return deny('🔒 Заперто');
      p.door.open = !p.door.open;
      return done({ type: 'bChanged', piece: B.pack(p) });
    }
    // Записаться может любой, кто дошёл до Сердца (как в Rust), очистить список — только записанный.
    // Сердца соседей-ботов пока не захватить: рейдов ещё нет.
    if (ev.type === 'bAuth' && p.t === 'heart') {
      if (!B.canJoinHeart(me, p)) return deny('Это Сердце соседа');
      if (ev.op === 'clear' && !(p.auth || []).includes(me)) return deny('Сначала запишись в Сердце');
      p.auth = ev.op === 'clear' ? [] : [...new Set([...(p.auth || []), me])];
      return done({ type: 'bChanged', piece: B.pack(p) });
    }
    // Запас Сердца: put — { вещь: сколько } положить, take — забрать всё. back — вернуть то, что не влезло в рюкзак
    if (ev.type === 'bStock' && p.t === 'heart') {
      if (p.by !== me && !(p.auth || []).includes(me)) return deny('Сначала запишись в Сердце');
      if (ev.take) {
        const give = Object.fromEntries(Object.entries(p.stock || {}).filter(([, n]) => n > 0));
        if (!Object.keys(give).length) return deny('В Сердце пусто');
        delete p.stock;
        return done({ type: 'bChanged', piece: B.pack(p), give });
      }
      const room = ev.back ? null : U.need(p, all, U.FILL_H), put = {};
      for (const id of U.STOCK) { const n = Math.min(Math.floor(+ev.put?.[id]) || 0, room ? room[id] || 0 : Infinity); if (n > 0) put[id] = n; }
      if (!Object.keys(put).length) return deny(`Запаса хватит на ${U.FILL_H} ч, больше не влезет`);
      p.stock = { ...p.stock };
      for (const id in put) p.stock[id] = (p.stock[id] || 0) + put[id];
      return done({ type: 'bChanged', piece: B.pack(p), ...(ev.back ? {} : { cost: put, stocked: true }) });
    }
    // Удар по чужому дому: ev.tool — чем бьют. Сначала страдает дверь или решётка, потом сама деталь
    if (ev.type === 'bHit') {
      const part = B.weakPart(p), dmg = B.hitDamage(p, part, ev.tool);
      if (B.isOwn(me, p, all)) return;
      if (!this.isOnline(p.by)) return deny('Хозяина нет в игре, его дом не тронуть');
      if (!dmg) return deny('Этим не сломать');
      return this.damage(p, part, dmg, now, done);
    }
    if (!B.privileged(me, p.x, p.z, all)) return deny('Это чужой лагерь: ты не записан в его Сердце');
    if (ev.type === 'bUpgrade' || ev.type === 'bAddon') {
      const why = env.zone?.(p.x,p.z,p.y);
      if (why) return deny(why);
    }
    if (ev.type === 'bRepair' || ev.type === 'bUpgrade') {
      const left = B.calmLeft(p, now);
      if (left) return deny(`Дом ломают: подожди ${Math.ceil(left / 1000)} с`);
    }
    if (ev.type === 'bRepair') {
      if (!p.hp) return;
      const cost = B.repairCost(p);
      delete p.hp; delete p.hitAt; delete p.rot;
      return done({ type: 'bChanged', piece: B.pack(p), cost, repaired: true });
    }
    if (ev.type === 'bUpgrade') {
      const g = ev.g | 0;
      if (p.t === 'heart' || g <= p.g || !B.TIERS[g]) return;
      p.g = g;
      if (p.hp) delete p.hp.body; // новая ступень — новая стена
      delete p.rot;
      if (p.hp && !Object.keys(p.hp).length) delete p.hp;
      return done({ type: 'bChanged', piece: B.pack(p), cost: B.cost(p.t, g) });
    }
    if (ev.type === 'bAddon' && B.ADDONS[ev.what]) {
      const A = B.ADDONS[ev.what];
      if (!B.addonFits(ev.what, p)) return deny({ door: 'Сюда дверь не встанет', gate: 'Ворота ставятся в арку', bars: 'Сюда решётка не встанет', lock: 'Замок ставится на дверь' }[ev.what]);
      if (ev.what === 'door' || ev.what === 'gate') p.door = { open: false };
      if (ev.what === 'bars') p.bars = 1;
      if (ev.what === 'lock') { p.door.lock = { auth: [me] }; p.door.open = false; }
      return done({ type: 'bChanged', piece: B.pack(p), cost: ev.item && RULES.recipes[ev.what] ? { [ev.what]: 1 } : { ...A.cost } }); // готовая вещь из рюкзака или сразу из дерева
    }
    if (ev.type === 'bDemolish') {
      const fall = B.collapseAfter(all, [p.id]);
      const gone = new Set([p.id, ...fall.map((q) => q.id)]);
      this.base.pieces = all.filter((q) => !gone.has(q.id));
      const refund = B.refund(p);
      for (const id in p.stock || {}) if (p.stock[id] > 0) refund[id] = (refund[id] || 0) + p.stock[id];   // запас снесённого Сердца — в сумку
      this.spill(fall, now, done);
      return done({ type: 'bRemoved', ids: [...gone], refund, fell: fall.length });
    }
  }
  // Сердце сломали или оно рухнуло: запас высыпается на землю, взять может любой
  spill(gone, now, done) {
    for (const h of gone) for (const id in h.stock || {}) for (let n = h.stock[id]; n > 0; n -= ITEMS[id].max) {
      const out = campRule(this.camp, { op: 'place', obj: { kind: DROP, item: { id, n }, x: h.x, y: h.y, z: h.z, yaw: 0 } }, { me: this.me, now, pieces: this.base.pieces });
      if (out) done(out);
    }
  }
  // Содержание домов (build/upkeep.js). Время идёт, только пока играют: длинный перерыв между «tick» не считаем
  upkeep(now, emit) {
    const D = this.base, gap = now - (this.tickAt ?? now);
    this.tickAt = now;
    if (!(gap > 0 && gap < 10000)) return;
    const minutes = Math.floor((D.play + gap) / U.STEP_MS) - Math.floor(D.play / U.STEP_MS);
    D.play += gap;
    if (!minutes || D.play <= D.free) return;
    const out = U.wear(D.pieces, { now, minutes, online: (id) => this.isOnline(id), rnd: idRand }), done = (o) => emit({ ...o, by: '', at: now, rot: true });
    if (out.hp.length || out.stock.length) emit({ type: 'bRot', hp: out.hp, stock: out.stock, by: '', at: now });
    if (out.dead.length) {
      const fall = B.collapseAfter(D.pieces, out.dead), gone = new Set([...out.dead, ...fall.map((q) => q.id)]), was = D.pieces.filter((q) => gone.has(q.id));
      D.pieces = D.pieces.filter((q) => !gone.has(q.id));
      this.spill(was, now, done);
      done({ type: 'bRemoved', ids: [...gone], broke: 'body', fell: fall.length });
    }
    this.save();
  }
  // Заряды, у которых догорел фитиль. Взрыв ломает любой дом рядом, и свой тоже, кроме дома того, кого нет в игре
  blowUp(now, emit) {
    const boom = this.bombs.filter((b) => now - b.at >= RULES.bomb.fuseMs);
    if (!boom.length) return;
    this.bombs = this.bombs.filter((b) => !boom.includes(b));
    for (const b of boom) {
      emit({ type: 'bombBoom', id: b.id, by: b.by, at: now, x: b.x, y: b.y, z: b.z });
      const done = (out) => emit({ ...out, by: b.by, at: now });
      for (const { p, part, dmg } of B.blast(this.base.pieces.filter((q) => this.isOnline(q.by)), b, RULES.bomb))
        if (this.base.pieces.includes(p)) this.damage(p, part, dmg, now, done);
      // спальники рядом взрыв рвёт в клочья
      for (const o of this.camp.objects.filter((q) => q.kind === 'bedroll' && this.isOnline(q.by) && Math.hypot(q.x - b.x, q.y - b.y, q.z - b.z) < RULES.bomb.r)) {
        this.camp.objects.splice(this.camp.objects.indexOf(o), 1);
        done({ type: 'camp', op: 'hit', obj: o, gone: true });
      }
    }
    this.save();
  }
  // Новое пятно огня. Струя огнемёта в то же место не плодит пятна, а подновляет прежнее
  ignite(ev, now, emit) {
    const at = { x: +ev.x, y: +ev.y, z: +ev.z };
    if (!Object.hasOwn(F.FIRES, ev.kind) || !Object.values(at).every(Number.isFinite)) return;
    const until = now + F.FIRES[ev.kind].life * F.bedK(this.base.pieces, at);
    let f = ev.kind === 'flame' && this.fires.find((q) => q.kind === 'flame' && q.by === this.me && q.until > now && Math.hypot(q.x - at.x, q.y - at.y, q.z - at.z) < F.JOIN);
    if (f) f.until = until;
    else {
      f = { id: this.fireNext++, kind: ev.kind, by: this.me, at: now, until, ...at };
      this.fires.push(f);
      if (this.fires.length > F.MAX_FIRES) this.fires.shift();
    }
    emit({ type: 'fireSet', ...f });
  }
  // Раз в секунду каждое пятно обжигает дома рядом: любой, и свой тоже, кроме дома того, кого нет в игре
  burn(now, emit) {
    let hot = false;
    for (const f of this.fires) {
      const n = Math.floor((Math.min(now, f.until) - (f.tick ?? f.at)) / F.TICK);
      if (n < 1) continue;
      f.tick = (f.tick ?? f.at) + n * F.TICK;
      const done = (out) => emit({ ...out, by: f.by, at: now });
      for (const { p, part, dmg } of F.scorch(this.base.pieces.filter((q) => this.isOnline(q.by)), f, f.tick))
        if (this.base.pieces.includes(p)) { this.damage(p, part, dmg * n, now, done); hot = true; }
      if (f.kind !== 'bolt') for (const o of this.camp.objects.filter((q) => q.kind === 'bedroll' && this.isOnline(q.by) && Math.abs(q.y - f.y) < 1.5 && Math.hypot(q.x - f.x, q.z - f.z) < F.radius(f, f.tick))) {
        this.camp.objects.splice(this.camp.objects.indexOf(o), 1);
        done({ type: 'camp', op: 'hit', obj: o, gone: true }); hot = true;
      }
    }
    const left = this.fires.filter((f) => f.until > now);
    this.scorched ||= hot;
    // дом пишем в память, когда догорело, а не каждую секунду
    if (left.length < this.fires.length && this.scorched) { this.scorched = false; this.save(); }
    this.fires = left;
  }
  // Деталь теряет прочность. Без прочности ломается, и рушится всё, что на ней держалось
  damage(p, part, dmg, now, done) {
    const left = B.partHp(p, part) - dmg;
    if (left > 0) {
      p.hp = { ...p.hp, [part]: left }; p.hitAt = now;
      return done({ type: 'bHurt', id: p.id, part, hp: left, hitAt: now });
    }
    if (part !== 'body') {
      delete p[part];
      if (p.hp) { delete p.hp[part]; if (!Object.keys(p.hp).length) { delete p.hp; delete p.hitAt; } }
      return done({ type: 'bChanged', piece: B.pack(p), broke: part });
    }
    const all = this.base.pieces, fall = B.collapseAfter(all, [p.id]), gone = new Set([p.id, ...fall.map((q) => q.id)]);
    this.base.pieces = all.filter((q) => !gone.has(q.id));
    this.spill([p, ...fall], now, done);
    return done({ type: 'bRemoved', ids: [...gone], broke: 'body', fell: fall.length });
  }
}

// Свои дела игрока: чертежи, изучение, крафт, продажа. В игре вместе их решает его же телефон
// (кошелёк и изученное — его, он уносит их к себе), а всё остальное — хозяин игры.
export const PERSONAL = new Set(['workshop', 'craft', 'learn', 'buyBlueprint', 'sell', 'deposit']);

// Хозяин отвечает за событие гостя, но рюкзак гостя — у гостя: «кладём» всё, а гость
// сам положит добычу к себе, получив ответ (World.fromHost)
const GUEST_INV = { collect: (loot) => ({ got: { ...loot }, left: {} }), exchange: () => true };

export class World {
  constructor(store, inv) {
    // кто я: постоянный номер игрока на этом устройстве (сервер потом выдаст свой)
    let me = store.get('bezdna.me', '');
    if (!me) { me = 'p' + Math.random().toString(36).slice(2, 10); store.set('bezdna.me', me); }
    this.me = me;
    this.inv = inv;
    this.offset = 0; // поправка к часам телефона; сервер пришлёт свою
    this.listeners = [];
    this.auth = new LocalAuthority(store, me, inv);
    this.auth.campNow = () => this.camp;
    this.link = null;   // игра вместе, мы гость: куда слать общие события (хозяину)
    this.shared = null; // мы гость: общий мир хозяина (то, что он прислал, и все изменения после)
    this.onOut = null;  // игра вместе, мы хозяин: каждое решение мира — ещё и гостям
  }
  // сундуки, спальники и рюкзаки: у гостя — из мира хозяина
  get camp() { return this.shared ? (this.shared.camp ??= { next: 1, objects: [] }) : this.auth.camp; }
  // сколько мс игры дома ещё стоят без запаса (только миры, где дома были до этого правила)
  get grace() { return this.shared ? this.shared.grace || 0 : this.auth.grace; }
  // общие часы мира (мс)
  now() { return Date.now() + this.offset; }
  // состояние мира на момент входа
  snapshot() {
    const own = this.auth.snapshot(this.now());
    if (!this.shared) return own;
    return { ...JSON.parse(JSON.stringify(this.shared)), wallet: own.wallet, known: own.known };
  }
  on(fn) { this.listeners.push(fn); }
  emit(out) { this.listeners.forEach((fn) => fn(out)); }
  send(ev) {
    if (this.link && !PERSONAL.has(ev.type)) { this.link(ev); return; }
    const a = this.auth, own = a.built;
    // мастерская гостя работает по уровню дома хозяина
    if (this.shared && ev.type === 'workshop') a.built = this.shared.built || {};
    try { a.handle(ev, this.now(), (out) => { this.emit(out); this.onOut?.(out); }); } finally { a.built = own; }
    if (this.shared && ev.type === 'workshop') a.save();
  }

  // каждый кадр: не пора ли взорваться. В чужом мире это делает хозяин
  tickBombs() {
    if (!this.link && this.auth.bombs.length) this.auth.blowUp(this.now(), (out) => { this.emit(out); this.onOut?.(out); });
  }

  tickFires() {
    if (!this.link && this.auth.fires.length) this.auth.burn(this.now(), (out) => { this.emit(out); this.onOut?.(out); });
  }

  // ---- игра вместе ----
  // Хозяин: событие от гостя. Мир решает его так же, как своё, только «кто» — гость
  fromGuest(by, ev) {
    if (!ev || typeof ev.type !== 'string' || PERSONAL.has(ev.type)) return;
    const a = this.auth, me = a.me, inv = a.inv;
    a.me = by; a.inv = GUEST_INV;
    try { a.handle(ev, this.now(), (out) => { this.emit(out); this.onOut?.(out); }); } finally { a.me = me; a.inv = inv; }
  }
  // Бот на сервере: тот же путь, что у гостя. Мир при этом не пишется в память на каждый удар топора —
  // раз в несколько секунд это делает saveNow (bots.js)
  fromBot(by, ev) {
    const a = this.auth, save = a.save;
    a.save = () => { this.unsaved = true; }; a.bot = true;
    try { this.fromGuest(by, ev); } finally { a.save = save; a.bot = false; }
  }
  saveNow() { if (this.unsaved) { this.unsaved = false; this.auth.save(); } }
  // Гость: входим в мир хозяина. snap — его мир, now — его часы
  joinShared(snap, hostNow, link) {
    this.shared = JSON.parse(JSON.stringify(snap));
    this.offset = hostNow - Date.now();
    this.link = link;
  }
  // Гость: решение мира пришло от хозяина
  fromHost(out) {
    const S = this.shared;
    if (!S || !out) return;
    const at = out.at;
    switch (out.type) {
      case 'chopped': S.cut[out.id] = at; break;
      case 'mined': S.mined[out.id] = at; break;
      case 'picked': S.picked[out.id] = at; break;
      case 'harvested': S.dug[out.id] = at; break;
      case 'hunted': S.killed[out.id] = at; break;
      case 'built': S.built[out.what] = at; break;
      case 'chestSpawned': S.chest = { ...out.chest }; break;
      case 'chestOpened': if (S.chest && S.chest.id === out.id) { S.chest.left = out.left; if (out.empty) S.chest.opened = at; } break;
      case 'salvaged': S.salvage.sites[out.site] = { ...out.state }; break;
      case 'contractPaid': S.salvage.paid = true; break;
      case 'contributed': S.project = { ...out.project }; break;
      case 'camp': applyCamp(this.camp, out); break;
      case 'bPlaced': S.base.push(out.piece); break;
      case 'bChanged': S.base = S.base.map((p) => (p.id === out.piece.id ? out.piece : p)); break;
      case 'bHurt': { const p = S.base.find((q) => q.id === out.id); if (p) { p.hp = { ...p.hp, [out.part]: out.hp }; p.hitAt = out.hitAt; } break; }
      case 'bRot': {
        const by = new Map(S.base.map((p) => [p.id, p]));
        for (const [id, hp, rot] of out.hp) { const p = by.get(id); if (p) { U.setHp(p, hp); if (rot) p.rot = rot; else delete p.rot; } }
        for (const [id, stock, pre] of out.stock) { const p = by.get(id); if (p) { p.stock = stock; p.pre = pre; } }
        S.grace = 0;
        break;
      }
      case 'bRemoved': S.base = S.base.filter((p) => !out.ids.includes(p.id)); break;
    }
    // добыча гостя: хозяин её только разрешил, в рюкзак кладём сами
    if (out.by === this.me && this.inv) {
      if (out.type === 'chestOpened' && out.loot) { const r = this.inv.collect(out.loot); out.loot = r.got; out.left = { ...out.left, ...r.left }; }
      if (out.type === 'salvaged' && out.got) { const r = this.inv.collect(out.got); out.got = r.got; }
      if (out.type === 'contractPaid') this.inv.exchange({}, CONTRACT);
    }
    this.emit(out);
  }
}
