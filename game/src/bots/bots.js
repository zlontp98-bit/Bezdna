// Боты-соседи на серверах: добывают, строят дома и ходят по долине по тем же правилам, что и игрок.
// Рядом с игроком бот — настоящий герой (player.js: бежит, лезет, срывается), вдали — точка, которая
// скользит по найденной дороге: так восемь ботов почти ничего не стоят телефону.
import * as THREE from '../../vendor/three.min.js';
import { Player, U_LURE, FALL_SAFE, FALL_HP } from '../player.js';
import * as B from '../build/engine.js';
import { RULES } from '../world.js';
import { UW, uwGround, uwInside, meadow, uwCanBuild } from '../underworld.js';
import { caveBounds } from '../cave.js';
import { groundAt } from '../solids.js';
import { section, limbPoint } from '../mother-tree.js';
import { SITES } from '../workshop.js';
import { valleySite } from '../valley-sites.js';
import { ROADS } from '../valley-alps.js';
import { Nav } from './nav.js';
import { ITEMS, HOT, BAG } from '../inventory.js';
import { deepPath, deepKey } from './deepnav.js';
import * as LIFT from '../lift-plan.js';
import { ROUTES } from './routes.js';
import { PLANS, houseSteps, stepCost, stepDone, findPiece } from './house.js';

const DT = 1 / 30;
const NEAR = 55, SEEN = 150;     // ближе — настоящая физика; дальше SEEN героя не рисуем
const POLITE = 14;               // деревья и камни ближе к игроку боты не трогают
const SEARCH = 1.2;              // мс на кадр на поиск дорог для всех ботов вместе
const WALK = 5.4, CLIMB = 2;     // скорость вдали от игрока, м/с
const SAVE_EVERY = 10;
const SWING = 0.42;
const still = { mx: 0, my: 0, jump: false, grab: false, sprint: false };
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

// Характеры. houses — какие дома умеет, tier — до чего улучшает, carry — сколько брёвен копит за ходку,
// roam — как часто гуляет, trip — как часто уходит на другие уровни (доля дел), stock — запас, после которого отдыхает,
// clumsy — как часто ошибается: срывается, хватает не тот инструмент, ставит не ту стену
export const TRAITS = {
  builder: { name: 'строитель', houses: ['long', 'keep', 'perch'], tier: 2, bars: true, lock: true, carry: 18, roam: 0.08, trip: 0.01, stock: 90, clumsy: 0.4 },
  gatherer: { name: 'собиратель', houses: ['cabin', 'yard', 'perch', 'row'], tier: 1, lock: true, carry: 24, roam: 0.1, trip: 0.035, stock: 250, clumsy: 0.6 },
  raider: { name: 'задира', houses: ['corner', 'fort'], tier: 1, lock: true, carry: 15, roam: 0.25, trip: 0.03, stock: 160, clumsy: 1 },
  loner: { name: 'одиночка', houses: ['bunker', 'hut'], tier: 2, bars: true, lock: true, carry: 12, roam: 0.12, trip: 0.035, stock: 120, clumsy: 0.5 },
  coward: { name: 'трусишка', houses: ['fort', 'bunker', 'keep'], tier: 2, bars: true, lock: true, carry: 9, roam: 0.05, trip: 0.01, stock: 90, clumsy: 0.9 },
  climber: { name: 'скалолаз', houses: ['cabin', 'tower', 'row'], tier: 1, carry: 12, roam: 0.35, trip: 0.07, stock: 80, clumsy: 0.4 },
  tower: { name: 'башенник', houses: ['tower', 'keep'], tier: 1, lock: true, carry: 18, roam: 0.12, trip: 0.02, stock: 120, clumsy: 0.7 },
};
// Дома первой версии: у кого такой уже стоит, тот его и достраивает (у осторожных он дорастёт до крепости)
const FIRST = { builder: 'long', gatherer: 'cabin', raider: 'corner', loner: 'bunker', coward: 'bunker', climber: 'cabin', tower: 'keep' };
// деревья у луча, где подъём проверен: у остальных мешают корни
const TREES = new Set([0, 1, 2, 4, 7, 10, 11, 12, 14]);
const SAVE_UP = { log: 90, stone: 60 };   // сколько копит, прежде чем строить пояс крепости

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
  const out = [], taken = [...busy];
  for (const s of all) {
    if (out.length >= n) break;
    if (taken.some((q) => dist(q, s) < B.HEART_R * 2 + 3)) continue;
    out.push({ x: s.x, z: s.z, r: +(rnd() * Math.PI).toFixed(3) }); taken.push(s);
  }
  return out;
}

export class Bots {
  // cast — [{ id, name, color, trait }]; trees и rocks — списки { id, x, y, z, s } (chop.js, mine.js)
  // giants — деревья у луча (grove.js), up — лес и камни на лугу у лагеря { log, stone }, lift — подъёмник (ящики станции),
  // finds() — кристаллы и грибы пещер, crack(номер) — бочка дрожит от удара
  constructor({ world, store, player, trees, rocks, cast, giants = [], up = { log: [], stone: [] }, lift = null, finds = () => [], crack = () => {}, shake = () => {}, rnd = Math.random }) {
    Object.assign(this, { world, store, player, trees, rocks, giants, up, lift, finds, crack, shake, rnd });
    this.barrels = SITES.map((q, i) => ({ ...valleySite(q), i })).filter((q) => q.x !== undefined);
    this.nav = new Nav(player.cells);
    this.taken = new Map();       // дерево или камень → бот, который к нему идёт
    this.peers = new Map();       // для RemotePlayers: рисует их так же, как друзей по Wi-Fi
    this.acc = 0; this.saveT = 0; this.budget = 0;
    this.stage = new THREE.Group();   // собственные модели физики в сцену не попадают
    let old = {};
    try { old = JSON.parse(store.get('bezdna.bots', '{}')) || {}; } catch (_) { /* начнут заново */ }
    this.off = world.on((ev) => this.onEvent(ev));
    this.where = new Map(world.auth.base.pieces.map((p) => [p.id, p]));   // где стояла деталь: в ответе о сносе есть только номер
    const kept = old.list || {};
    const homes = cast.map((c) => kept[c.id]?.spot).filter(Boolean);
    const hearts = world.auth.base.pieces.filter((p) => p.t === 'heart');
    const spots = pickSpots(cast.length - homes.length, this.nav, trees, [...homes, ...hearts], rnd);
    this.list = [];
    for (const c of cast) {
      const spot = kept[c.id]?.spot || spots.shift();
      if (spot) this.list.push(this.make(c, spot, kept[c.id]));   // места не хватило — бота не будет
    }
    const idle = old.at ? (world.now() - old.at) / 60000 : 0;
    if (idle > 1) this.catchUp(Math.min(idle, 480));
    this.save();
  }

  make(c, spot, s = {}) {
    const lure = U_LURE.value.clone(), av = new Player(this.stage, new THREE.Vector3(spot.x, 0, spot.z), []);
    U_LURE.value.copy(lure);
    av.cells = this.player.cells;
    const T = TRAITS[c.trait] || TRAITS.gatherer, mine = this.world.auth.base.pieces.filter((p) => p.by === c.id && dist(p, spot) < 30);
    const house = PLANS[s.house] ? s.house : mine.length ? FIRST[c.trait] || 'cabin' : T.houses[(this.rnd() * T.houses.length) | 0];
    const b = {
      ...c, T, spot, av, house, flaw: s.flaw ?? (this.rnd() < T.clumsy * 0.7 ? (this.rnd() * 12) | 0 : -1), saved: !!s.saved,
      inv: { log: 0, stone: 0, ...s.inv }, hp: s.hp ?? 100,
      deaths: s.deaths || 0, denials: 0, pause: 0, skip: new Map(), doing: '', near: false, rest: 0, look: 0, lookCd: 0, phase: 0, mile: 0, oops: 0,
    };
    this.plan(b);
    // ушёл в пещеры, а игру закрыли — начнёт от дома
    this.place(b, ...(s.pos && uwInside(s.pos[0], s.pos[2], s.pos[1] + 1) ? s.pos : this.porch(b)));
    b.mind = this.life(b);
    return b;
  }
  plan(b) { b.steps = houseSteps(b.house, b.spot, this.floorOf(b), { ...b.T, flaw: b.flaw }); }
  // верх фундаментов: как у стоящих, а у нового дома — по самой высокой земле под ним
  floorOf(b) {
    const { x, z, r } = b.spot, old = this.world.auth.base.pieces.find((p) => p.t === 'fnd' && p.by === b.id && dist(p, b.spot) < 14);
    if (old) return old.y;
    let y = -1e9;
    const w = PLANS[b.house].ring ? 2 : 1.5, d = PLANS[b.house].ring ? 2 : 1;
    for (let i = -w; i <= w; i += w / 2) for (let j = -d; j <= d; j += d / 2) {
      const [dx, dz] = B.rot(i * B.S, j * B.S, r);
      y = Math.max(y, B.freeFoundation(x + dx, z + dz, r, uwGround).y);
    }
    return y;
  }
  porch(b) { const [dx, dz] = B.rot(1, 8, b.spot.r), x = b.spot.x + dx, z = b.spot.z + dz; return [x, uwGround(x, z), z]; }
  place(b, x, y, z) {
    const a = b.av;
    a.pos.set(x, y, z); a.vel.set(0, 0, 0); a.safe.copy(a.pos); a.viewPos.copy(a.pos); a.fallTop = y;
    a.grounded = true; a.climbing = false; a.face = a.mantle = a.down = null; a.sliding = false; a.fell = false; a.landHurt = 0;
  }

  // ---------- мир ----------
  onEvent(ev) {
    const q = ev.piece;
    if (q && ev.type === 'bPlaced') { this.nav.forget(q.x, q.z); this.where.set(q.id, q); }
    if (ev.type === 'bRemoved') for (const id of ev.ids) {
      const w = this.where.get(id);
      if (w) { this.nav.forget(w.x, w.z); this.where.delete(id); }
    }
    const b = this.list?.find((c) => c.id === ev.by);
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
  act(b, ev) { b.denied = ''; this.world.fromBot(b.id, ev); return !b.denied; }
  pieces() { return this.world.auth.base.pieces; }
  near(b) { const all = this.pieces(); return all.filter((p) => dist(p, b.spot) < 30); }
  ready(kind, t) {
    const at = this.world.auth[kind === 'log' ? 'cut' : 'mined'][t.id];
    return at === undefined || this.world.now() - at > (kind === 'log' ? RULES.tree.regrowMs(t.id) : RULES.boulder.respawnMs(t.id)) + 3000;
  }

  // ---------- движения (генераторы: каждый yield — ввод на один шаг в 1/30 с) ----------
  *wait(s) { for (let t = 0; t < s; t += DT) yield still; }
  search(b, x, z, reach, bad) { return this.think(this.nav.path(b.av.pos.x, b.av.pos.z, x, z, reach, bad, dist(b.av.pos, { x, z }) > 200 ? 300000 : 60000)); }
  *think(g) {
    for (;;) {
      while (this.budget > 0) {
        const t0 = performance.now(), r = g.next();
        this.budget -= performance.now() - t0;
        if (r.done) return r.value;
      }
      yield still;   // остановился и думает, куда идти
    }
  }
  // Дойти до точки. Возвращает true, если дошёл
  *go(b, x, z, reach = 0.9) {
    const ok = yield* this.walk(b, x, z, reach);
    b.lost = ok ? 0 : (b.lost || 0) + 1;
    return ok;
  }
  // Свалился туда, откуда нет дороги домой: выбирается, пока игрок не смотрит
  *rescue(b) {
    b.lost = 0;
    const [x, y, z] = this.porch(b);
    if (yield* this.walk(b, x, z, 3)) return;
    for (let n = 0; n < 20 && dist(b.av.pos, this.player.pos) < 35; n++) yield* this.wait(3);
    if (b.hp > 0) this.place(b, x, y, z);
  }
  // Вдали от игрока: скользит к следующей точке. true — дошёл до неё
  glide(b, q) {
    const a = b.av, p = a.pos, dx = q[0] - p.x, dy = q[1] - p.y, dz = q[2] - p.z, h = Math.hypot(dx, dz);
    const move = Math.min(1, DT / Math.max(1e-4, h / WALK + (dy > 0.8 ? dy / CLIMB : 0)));
    p.set(p.x + dx * move, p.y + dy * move, p.z + dz * move);
    if (h > 0.01) a.facing = Math.atan2(dx, dz);
    b.mile += h * move;
    const done = move >= 0.999 || h < 0.05;
    if (done && !b.near && Math.abs(dy) > 2.2 && this.rnd() < 0.04 * b.T.clumsy) b.slip = true;
    return done;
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
    if (b.oops > 0) return { mx: 0, my: 1, jump: gr && b.oops < 0.35, grab: false, sprint: true, yaw };
    return {
      mx: 0, my: tired ? 0 : steep ? 0.6 : 1, grab: gr && !tired && !a.climbing && up > (b.indoor ? 2 : 1.2) && a.canGrab,
      jump: gr && !tired && ((up > 1 && up < 2.2 && idle > (b.indoor ? 0.1 : 0.5)) || idle > 1.6),
      sprint: up < 0.5 && !steep && b.hurry !== false, yaw,
    };
  }
  // Пройти по готовой дороге из точек (пещеры, шахта, станция). false — погиб по пути
  *trek(b, line) {
    const a = b.av, p = a.pos, bad = new Map();
    let r = line, i = 0, idle = 0, best = -1e9, again = 0, ghost = 0;
    while (i < r.length) {
      if (b.hp <= 0) return false;
      let q = r[i];
      if (!b.near || ghost > 0) {
        ghost -= DT;
        if (this.glide(b, q)) i++;
        idle = 0; best = -1e9;
        yield null;
        if (b.slip) yield* this.tumble(b);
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
      const k = deepKey(q[0], q[2], q[1]);
      bad.set(k, (bad.get(k) || 0) + 30);
      const to = Math.min(r.length - 1, i + 6), way = again > 8 ? null : yield* this.think(deepPath(a.cells, [p.x, p.y, p.z], r[to], { limit: 5000, bad }));
      if (way) { r = [...way, ...r.slice(to + 1)]; i = 0; continue; }
      // обхода нет: ждёт, пока игрок отойдёт, и выбирается без него
      for (let n = 0; n < 15 && b.near && p.distanceTo(this.player.pos) < 30; n++) yield* this.wait(3);
      ghost = 4; again = 0;
    }
    return b.hp > 0;
  }
  // Подойти к месту там, где нет долинной сетки
  *deepGo(b, to, reach = 1.6) {
    const p = b.av.pos, way = yield* this.think(deepPath(b.av.cells, [p.x, p.y, p.z], to, { limit: 4000, reach }));
    return way ? yield* this.trek(b, way) : false;
  }
  *walk(b, x, z, reach) {
    const a = b.av, p = a.pos, bad = new Map(), N = this.nav;
    let r = yield* this.search(b, x, z, reach, bad), i = 1, idle = 0, best = -1e9, again = 0, ghost = 0;
    while (r) {
      if (i >= r.length) return Math.hypot(x - p.x, z - p.z) < reach + 1.2;
      let q = N.point(r[i]);
      if (q[1] > 1e8) { r = yield* this.search(b, x, z, reach, bad); i = 1; if (++again > 6) return false; continue; }   // на дороге что-то построили
      if (!b.near || ghost > 0) {
        ghost -= DT;
        if (this.glide(b, q)) i++;
        idle = 0; best = -1e9;
        yield null;
        if (b.slip) yield* this.tumble(b);
        if (b.hp <= 0) return false;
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
      if (++again > 12) return false;
      if (again > 3 && dist(p, this.player.pos) > 30) { ghost = 2.5; }
      for (let k = Math.max(0, i - 1); k <= i + 1 && k < r.length; k++) bad.set(r[k], (bad.get(r[k]) || 0) + 30);
      r = yield* this.search(b, x, z, reach, bad); i = 1; idle = 0; best = -1e9;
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
  boxes(b) { return this.world.auth.camp.objects.filter((o) => o.kind === 'stash' && o.by === b.id); }
  // сколько всего: в рюкзаке и в сундуках. Сундук общий: игрок обчистил — придётся копить заново
  total(b, id) { return (b.inv[id] || 0) + this.boxes(b).reduce((n, o) => n + o.slots.reduce((m, s) => m + (s?.id === id ? s.n : 0), 0), 0); }
  camp(b, ev) { b.reply = null; this.world.fromBot(b.id, { type: 'camp', ...ev }); return b.reply; }
  doors(b) { return b.steps.filter((s) => s.what === 'door').map((s) => s.on); }
  // Где дверь, Сердце и куда смотрит вход: n — от Сердца наружу, t — вдоль стены
  indoors(b) {
    const heart = b.steps.find((s) => s.p?.t === 'heart').p, all = this.near(b), ds = this.doors(b), d = ds[0];
    const l = dist(d, heart) || 1, n = [(d.x - heart.x) / l, (d.z - heart.z) / l];
    const gate = ds[1] && findPiece(all, ds[1]) ? ds[1] : null;
    return { heart, d, gate, n, t: [-n[1], n[0]], ok: !!findPiece(all, d)?.door && !!findPiece(all, heart) };
  }
  *door(b, at, open) {
    const q = findPiece(this.near(b), at);
    if (!q?.door || !!q.door.open === open) return;
    this.act(b, { type: 'bDoor', id: q.id });
    yield* this.wait(0.35);
  }
  // Домой к сундуку: через двери внутрь, дело what, и обратно. Двери за собой закрывает
  *inside(b, what) {
    b.indoor = true;   // на порог запрыгивает, а не лезет руками
    try { return yield* this.visit(b, what); } finally { b.indoor = false; }
  }
  *visit(b, what) {
    const { heart, d, gate, n, t, ok } = this.indoors(b);
    if (!ok) return false;
    const y = heart.y, at = (k) => [d.x + n[0] * k, y, d.z + n[1] * k], far = (gate ? 3 : 0) + 1.9;
    // место перед дверью: если там камень или куст, чуть в стороне
    let out = at(far);
    for (const [k, w] of [[far, 0], [far + 0.8, 0], [far, 1], [far, -1], [far + 0.8, 1.2], [far + 0.8, -1.2]]) {
      const q = at(k); q[0] += t[0] * w; q[2] += t[1] * w;
      if (this.nav.height(this.nav.cell(q[0], q[2])) < 1e8) { out = q; break; }
    }
    out[1] = uwGround(out[0], out[2]);
    const held = b.av.held;
    b.doing = 'идёт к сундуку';
    if (!(yield* this.go(b, out[0], out[2], 1.2))) { b.away = this.world.now() + 300000; return false; }
    b.av.held = null;
    if (gate) { yield* this.door(b, gate, true); if (!(yield* this.trek(b, [out, at(3), at(1.9)]))) return false; yield* this.door(b, gate, false); }
    yield* this.door(b, d, true);
    if (!(yield* this.trek(b, [...(gate ? [] : [out]), at(0), at(-0.6)]))) return false;
    this.face(b, heart);
    yield* what.call(this);
    if (b.hp <= 0) return false;
    if (!(yield* this.trek(b, [at(0), gate ? at(1.6) : out]))) return false;
    yield* this.door(b, d, false);
    if (gate) { yield* this.door(b, gate, true); if (!(yield* this.trek(b, [at(3), out]))) return false; yield* this.door(b, gate, false); }
    b.av.held = held;
    return true;
  }
  // Поставить сундук: у Сердца, второй — с другой стороны
  putBox(b) {
    const { heart, n, t } = this.indoors(b), k = this.boxes(b).length ? -1 : 1, cost = RULES.recipes.stash.cost;
    if (Object.keys(cost).some((id) => (b.inv[id] || 0) < cost[id])) return;
    const out = this.camp(b, { op: 'place', obj: { kind: 'stash', x: heart.x + t[0] * k, y: heart.y, z: heart.z + t[1] * k, yaw: Math.atan2(n[0], n[1]), who: b.name } });
    if (out?.obj) for (const id in cost) b.inv[id] -= cost[id];
  }
  // Сложить лишнее; keep — сколько оставить при себе
  *stash(b, keep = {}) {
    return yield* this.inside(b, function* () {
      if (!this.boxes(b).length || b.full) { b.full = false; if (this.boxes(b).length < 2) this.putBox(b); yield* this.wait(0.8); }
      b.doing = 'складывает в сундук';
      for (const id of Object.keys(b.inv)) for (let guard = 0; guard < 30 && Object.hasOwn(ITEMS, id) && b.inv[id] > (keep[id] || 0); guard++) {
        const n = Math.min(ITEMS[id].max, b.inv[id] - (keep[id] || 0));
        let left = n;
        for (const o of this.boxes(b)) {
          b.inv[id] -= left;
          const was = b.inv[id];
          this.camp(b, { op: 'put', id: o.id, item: { id, n: left }, to: -1 });
          left = b.inv[id] - was;   // не поместилось — вернулось
          if (!left) break;
        }
        yield* this.wait(0.25);
        if (left) { b.full = true; break; }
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
  loaded(b, next) {
    if (b.away > this.world.now() || b.pause > this.world.now() || !this.indoors(b).ok) return false;
    if (!this.boxes(b).length) return b.inv.log >= RULES.recipes.stash.cost.log + 2;
    if (b.full && this.boxes(b).length > 1) return false;
    let loot = 0;
    for (const id in b.inv) if (id !== 'log' && id !== 'stone') loot += b.inv[id];
    return loot > 12 || b.inv.log + b.inv.stone > (next && !(next.ring && !b.saved) ? 80 : 45);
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
    for (const id in b.inv) for (let n = b.inv[id]; n > 0 && Object.hasOwn(ITEMS, id) && slots.length < HOT + BAG; n -= ITEMS[id].max) slots.push({ id, n: Math.min(n, ITEMS[id].max) });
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
    if ((yield* this.go(b, o.x, o.z, 1.6)) && Math.abs(b.av.pos.y - o.y) < 3 && this.pack(b) === o) { yield* this.wait(0.8); this.empty(b); }
  }

  // ---------- дела ----------
  *life(b) {
    yield* this.wait(this.rnd() * 4);
    for (;;) {
      if (b.hp <= 0) { yield* this.fallen(b); continue; }
      if (b.lost > 3) yield* this.rescue(b);
      const all = this.near(b), next = b.pause > this.world.now() ? null : b.steps.find((s) => !stepDone(all, s));
      const free = next ? 0.35 : 1;
      const k = this.rnd(), { trip, roam } = b.T, what = k < trip * free ? 'journey' : k < (trip + roam) * free ? 'roam' : k < (trip + roam + 0.12) * free ? 'scavenge' : '';
      b.busy = !!what;
      if (what) { yield* this[what](b); continue; }
      if (this.loaded(b, next)) {
        if (yield* this.stash(b, next && this.boxes(b).length ? { log: 6, stone: 6 } : {})) continue;
        if (b.hp <= 0) continue;
        b.away = this.world.now() + 300000;   // не вышло войти — попробует позже
        b.failed = (b.failed || 0) + 1;
      }
      if (next?.ring && !b.saved) {   // на крепость сперва копит
        const kind = Object.keys(SAVE_UP).find((id) => this.total(b, id) < SAVE_UP[id]);
        b.aim = 'копит на крепость';
        if (kind) { yield* this.gather(b, kind); continue; }
        b.saved = true;
      }
      b.aim = next ? next.ring ? 'строит крепость' : 'строит дом' : 'копит запас';
      if (next) { yield* this.work(b, next); continue; }
      const kind = this.total(b, 'log') <= this.total(b, 'stone') ? 'log' : 'stone';
      if (this.total(b, kind) < b.T.stock && this.rnd() < 0.7) yield* this.gather(b, kind);
      else yield* this.idle(b);
    }
  }
  *gather(b, kind) {
    const list = kind === 'log' ? this.trees : this.rocks, now = this.world.now(), p = b.av.pos, me = this.player.pos;
    const hearts = this.pieces().filter((q) => q.t === 'heart' && q.by === this.world.me);
    let best = null, bd = 1e9;
    for (const t of list) {
      if (this.taken.has(t.id) || b.skip.get(t.id) > now || !this.ready(kind, t)) continue;
      if (dist(t, me) < POLITE || hearts.some((h) => dist(h, t) < 20)) continue;
      const d = dist(t, p) + Math.abs(t.y - p.y) * 3 + this.rnd() * 8;
      if (d < bd) { bd = d; best = t; }
    }
    if (!best) { b.doing = 'ждёт, пока вырастет лес'; yield* this.idle(b); return; }
    const t = best, r = kind === 'log' ? 1.2 : t.s * 1.05 + 0.9;
    this.taken.set(t.id, b.id);
    b.doing = kind === 'log' ? 'идёт за деревом' : 'идёт за камнем';
    const tool = b.av.held = kind === 'log' ? 'axe' : 'pickaxe';
    try {
      const ok = yield* this.go(b, t.x, t.z, r);
      if (!ok || Math.abs(b.av.pos.y - t.y) > 3.5) { b.skip.set(t.id, now + 600000); return; }
      if (!this.ready(kind, t)) return;   // игрок успел раньше
      b.doing = kind === 'log' ? 'рубит дерево' : 'бьёт камень';
      if (this.rnd() < 0.08 * b.T.clumsy) {   // схватил не то: постучал, задумался, сменил
        yield* this.swing(b, kind === 'log' ? 'pickaxe' : 'hammer', t, 2);
        yield* this.wait(1.2);
      }
      yield* this.swing(b, tool, t, kind === 'log' ? 4 : RULES.boulder.hits(t.s), () => { if (this.ready(kind, t)) this.shake(kind, t, b); });
      if (b.hp > 0 && this.ready(kind, t)) this.act(b, kind === 'log' ? { type: 'chop', id: t.id } : { type: 'mine', id: t.id, s: t.s });
      yield* this.wait(0.8);
    } finally { this.taken.delete(t.id); }
  }
  // Один шаг постройки: сначала ресурсы, потом подойти и поставить
  *work(b, s) {
    const cost = stepCost(s);
    for (const kind in cost) if ((b.inv[kind] || 0) < cost[kind]) {
      // копит сразу на несколько деталей, чтобы не бегать за каждым бревном
      const want = Math.max(cost[kind], kind === 'log' ? b.T.carry : 12);
      // сперва — со склада
      if (this.total(b, kind) >= cost[kind] && !(b.away > this.world.now())) { yield* this.fetch(b, { [kind]: Math.max(want, 24) }); if (b.hp <= 0) return; }
      for (let n = 0; n < 12 && (b.inv[kind] || 0) < want && b.hp > 0; n++) yield* this.gather(b, kind);
      if ((b.inv[kind] || 0) < cost[kind]) return;
    }
    const t = s.p || s.on, p = b.av.pos;
    b.doing = s.g ? 'укрепляет дом' : 'строит дом';
    b.av.held = 'hammer';
    if (dist(p, t) > 5.5) {
      const l = dist(t, b.spot) || 1, k = (l + 4) / l;
      const [x, z] = l > 0.5 ? [b.spot.x + (t.x - b.spot.x) * k, b.spot.z + (t.z - b.spot.z) * k] : this.porch(b).filter((_, i) => i !== 1);
      if (!(yield* this.go(b, x, z, 1.4))) { yield* this.go(b, ...this.porch(b).filter((_, i) => i !== 1), 2); if (dist(p, b.spot) > 16) return; }
    }
    yield* this.swing(b, 'hammer', t, s.g || s.what ? 2 : 1);
    if (s.p && B.isWall(s.p.t) && this.rnd() < 0.07 * b.T.clumsy && b.inv.log > 2) yield* this.blunder(b, s);
    if (!this.apply(b, s)) { if (++b.denials > 4) this.settle(b); yield* this.wait(3); } else b.denials = 0;
  }
  // Поставил не ту деталь: посмотрел, сломал, поставит как надо
  *blunder(b, s) {
    const p = { ...s.p, t: s.p.t === 'wall' ? 'window' : 'wall' };
    if (!this.act(b, { type: 'bPlace', p })) return;
    b.blunders = (b.blunders || 0) + 1;
    b.doing = 'ой, не то поставил';
    yield* this.wait(2 + this.rnd() * 2);
    yield* this.swing(b, 'hammer', p, 2);
    const q = findPiece(this.near(b), p);
    if (q) this.act(b, { type: 'bDemolish', id: q.id });
    yield* this.wait(0.8);
  }
  // Стройку не пускают (на поляне поселился игрок): дома ещё нет — ищем другую поляну, есть — займёмся другим
  settle(b) {
    b.denials = 0; b.pause = this.world.now() + 600000;
    if (this.near(b).some((p) => p.by === b.id)) return;
    const hearts = this.pieces().filter((p) => p.t === 'heart');
    const [spot] = pickSpots(1, this.nav, this.trees, [...this.list.filter((c) => c !== b).map((c) => c.spot), ...hearts], this.rnd);
    if (!spot) return;
    b.spot = spot; b.pause = 0;
    this.plan(b);
  }
  apply(b, s) {
    if (s.p) return this.act(b, { type: 'bPlace', p: s.p });
    const q = findPiece(this.near(b), s.on);
    return !!q && this.act(b, s.what ? { type: 'bAddon', id: q.id, what: s.what } : { type: 'bUpgrade', id: q.id, g: s.g });
  }
  *idle(b) {
    b.doing = 'отдыхает у дома'; b.av.held = null;
    if (dist(b.av.pos, b.spot) > 14) { const [x, , z] = this.porch(b); yield* this.go(b, x, z, 2); }
    for (let n = 0; n < 3; n++) { b.av.facing += (this.rnd() - 0.5) * 2; yield* this.wait(2 + this.rnd() * 5); }
  }
  *roam(b) {
    const k = this.rnd(), others = this.list.filter((c) => c !== b);
    b.av.held = this.rnd() < 0.5 ? 'spear' : null;
    if (this.giants.length && this.rnd() < (b.trait === 'climber' ? 0.5 : 0.3)) yield* this.climbTree(b);
    else if (b.trait === 'climber' ? k < 0.7 : k < 0.25) yield* this.hike(b);
    else if (k < 0.75 && others.length) {
      const o = others[(this.rnd() * others.length) | 0];
      b.doing = 'идёт в гости: ' + o.name;
      const [x, , z] = this.porch(o);
      if (yield* this.go(b, x, z, 2.5)) { this.face(b, o.spot); yield* this.wait(4 + this.rnd() * 6); }
    } else {
      b.doing = 'гуляет у храма';
      const a = this.rnd() * Math.PI * 2, r = 44 + this.rnd() * 16;
      if (yield* this.go(b, UW.CX + r * Math.cos(a), UW.CZ + r * Math.sin(a), 3)) { this.face(b, { x: UW.CX, z: UW.CZ }); yield* this.wait(4 + this.rnd() * 6); }
    }
  }
  // ---------- бочки, ящики, уровни ----------
  barrelReady(i) { const s = this.world.auth.salvage.sites[i]; return !s || !!s.left || this.world.now() >= (s.ready || 0); }
  *scavenge(b) {
    const p = b.av.pos, me = this.player.pos, now = this.world.now();
    let best = null, bd = 1e9;
    for (const t of this.barrels) {
      const id = 'barrel' + t.i;
      if (this.taken.has(id) || b.skip.get(id) > now || !this.barrelReady(t.i) || dist(t, me) < POLITE) continue;
      const d = dist(t, p) + this.rnd() * 160;
      if (d < bd) { bd = d; best = t; }
    }
    if (!best) return;
    const id = 'barrel' + best.i, site = best.i;
    this.taken.set(id, b.id);
    b.doing = 'идёт к бочке';
    try {
      if (!(yield* this.go(b, best.x, best.z, 1.5)) || Math.abs(p.y - best.y) > 2.5) { b.skip.set(id, now + 1800000); return; }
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
  // Поход на другие уровни: пешком через пещеры до колодца, станции или озера и обратно.
  // На луг у лагеря — со станции по тросу подъёмника, вниз — по камням шахты к озеру
  *journey(b) {
    const k = this.rnd(), end = k < 0.15 ? 'well' : k < 0.5 ? 'station' : k < 0.65 ? 'lake' : 'top';
    const cave = ['bal', 'J', 'well', 'mouth'], way = end === 'well' ? cave.slice(0, 3) : [...cave, end === 'lake' ? 'lake' : 'station'];
    b.doing = { well: 'идёт в пещеры', station: 'идёт на станцию', lake: 'идёт к озеру', top: 'поднимается на луг' }[end];
    b.av.held = 'pickaxe';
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
    else if (at !== 'top') yield* this.wait(5 + this.rnd() * 8);
    if (b.hp <= 0) return;
    b.doing = 'возвращается домой';
    for (let i = way.length - 1; i > 0; i--) if (!(yield* this.leg(b, way[i], way[i - 1]))) return;
    const [x, , z] = this.porch(b);
    yield* this.go(b, x, z, 2);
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
    const pick = stops.sort(() => this.rnd() - 0.5).slice(0, 2).sort((p, q) => p[0] - q[0]);
    let i = 0;
    for (const [k, o] of pick) {
      if (!(yield* this.trek(b, line.slice(i, k + 1)))) return false;
      i = k;
      if (!(yield* this.deepGo(b, [o.x, o.y, o.z], 1.8))) { if (b.hp <= 0) return false; continue; }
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
    const now = this.world.now();
    for (const t of this.lift?.boxes || []) {
      if (b.hp <= 0) return;
      const spot = { x: t.x, y: -240, z: t.z };
      if (this.lift.state.loot[t.key]?.until > now || this.taken.has(t.key) || (dist(t, this.player.pos) < POLITE && Math.abs(this.player.pos.y + 240) < 6)) continue;
      this.taken.set(t.key, b.id);
      try {
        b.doing = t.crate ? 'открывает ящик' : 'ломает бочку';
        if (!(yield* this.deepGo(b, [t.x + (t.x < 161 ? 1.3 : -1.3), -240, t.z], 1.2))) continue;
        if (t.crate) { this.face(b, spot); yield* this.wait(1.5); } else yield* this.swing(b, 'axe', spot, 3);
        const got = this.lift.raid(t.key);
        for (const id in got || {}) b.inv[id] = (b.inv[id] || 0) + got[id];
        if (got) b.looted = (b.looted || 0) + 1;
      } finally { this.taken.delete(t.key); }
    }
    yield* this.deepGo(b, ROUTES['station>mouth'][0], 2);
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
    const near = this.giants.filter((_, i) => this.giants.length < 18 || TREES.has(i)).map((t) => [dist(t, b.av.pos) + this.rnd() * 60, t]).sort((p, q) => p[0] - q[0]), t = near[0][1];
    const a = b.av, p = a.pos, rests = t.arms.filter((q) => q.rest).sort((q, w) => q.y - w.y);
    if (!rests.length) return;
    const at = (angle, y, pad) => { const c = section(t, y - t.y); return [c.x + (c.r + pad) * Math.cos(angle), c.z + (c.r + pad) * Math.sin(angle)]; };
    b.doing = 'идёт к большому дереву';
    const foot = at(rests[0].angle, t.y + 1, 1.6);
    if (!(yield* this.go(b, foot[0], foot[1], 2))) return;
    b.doing = 'лезет на дерево'; a.held = null;
    const top = 1 + ((this.rnd() * rests.length) | 0);
    let n = 0;
    for (; n < top; n++) {
      if (!(yield* this.shin(b, t, rests[n], at))) break;
      yield* this.wait(2 + this.rnd() * 4);
      b.trees = Math.max(b.trees || 0, p.y - t.y);
    }
    if (b.hp <= 0) return;
    if (n === top && this.rnd() < 0.7) {
      b.doing = 'гуляет по ветке';
      const arm = rests[n - 1], out = [];
      for (let k = 0.08; k < 0.45; k += 0.03) out.push(limbPoint(arm, k));
      if (!(yield* this.trek(b, out.map((q) => [q[0], groundAt(q[0], q[2], q[1] + 1), q[2]])))) return;
      yield* this.wait(3 + this.rnd() * 5);
      if (!(yield* this.trek(b, out.reverse().map((q) => [q[0], groundAt(q[0], q[2], q[1] + 1), q[2]])))) return;
    }
    b.doing = 'слезает с дерева';
    yield* this.shinDown(b, t, at);
  }
  // Один подъём по коре до развилки arm. false — сорвался или не вышло
  *shin(b, t, arm, at) {
    const a = b.av, p = a.pos, y0 = p.y;
    let high = p.y, stuck = 0;
    for (let s = 0, low = 0; s < 60; s += DT) {
      if (b.hp <= 0) return false;
      if (p.y > arm.y - 0.6 && (a.grounded || !b.near)) return true;
      if (!b.near) {
        const y = Math.min(arm.y + 0.1, p.y + CLIMB * DT), [x, z] = y > arm.y - 0.2 ? limbPoint(arm, 0.06).filter((_, i) => i !== 1) : at(arm.angle, y, 0.45);
        p.set(x, y, z); a.facing = Math.atan2(t.x - x, t.z - z);
        if (p.y >= arm.y) { p.y = groundAt(p.x, p.z, arm.y + 1); return true; }
        yield null;
        continue;
      }
      if (a.grounded && s > 1 && p.y < y0 + 1 && (low += DT) > 9) return false;
      const yaw = Math.atan2(-(t.x - p.x), -(t.z - p.z));
      // упёрся в корень или сук — обходит его вбок
      if (a.climbing) { if (p.y > high + 0.2) { high = p.y; stuck = 0; } else stuck += DT; } else high = p.y;
      let side = stuck > 1 ? (Math.floor(stuck / 3) % 2 ? -1 : 1) : 0, my = side ? 0.4 : 1;
      // держится стороны, где растёт ветка; проскочил мимо неё — вбок и вниз, на неё
      const off = Math.atan2(Math.sin(arm.angle - Math.atan2(p.z - t.z, p.x - t.x)), Math.cos(arm.angle - Math.atan2(p.z - t.z, p.x - t.x)));
      if (a.climbing && p.y > arm.y + 0.7) { side = Math.abs(off) > 0.08 ? -Math.sign(off) : 0; my = side ? 0 : -0.6; }
      else if (a.climbing && !side && p.y < arm.y - 5 && Math.abs(off) > 0.15) side = -Math.sign(off) * 0.6;
      yield { mx: side, my: a.grounded && a.st < 80 ? 0 : my, jump: false, grab: a.grounded && a.st >= 80 && !a.climbing && a.canGrab, sprint: false, yaw };
    }
    return false;
  }
  // Вниз по коре; если далеко от игрока — просто сползает
  *shinDown(b, t, at) {
    const a = b.av, p = a.pos, ground = () => uwGround(p.x, p.z);
    for (let s = 0; s < 120 && b.hp > 0 && p.y > ground() + 1.5; s += DT) {
      const ang = Math.atan2(p.z - t.z, p.x - t.x);
      if (!b.near) { const y = p.y - CLIMB * 1.5 * DT, [x, z] = at(ang, y, 0.45); p.set(x, Math.max(y, ground()), z); a.facing = Math.atan2(t.x - x, t.z - z); yield null; continue; }
      const yaw = Math.atan2(-(t.x - p.x), -(t.z - p.z));
      // на развилке обходит её край и снова берётся за ствол
      if (a.climbing) yield { mx: 0, my: -1, jump: false, grab: false, sprint: false, yaw };
      else if (a.grounded && p.y < ground() + 7) yield { mx: 0, my: 1, jump: false, grab: false, sprint: false, yaw: yaw + Math.PI };   // дальше можно спрыгнуть
      else if (a.grounded && a.st < 80) yield still;
      else yield { mx: 0, my: 0.7, jump: false, grab: a.canGrab, sprint: false, yaw: yaw + Math.sin(s * 0.8) * 1.4 };
    }
    if (b.hp > 0 && p.y > ground() + 3) {   // не слез сам: ждёт, пока отойдёт игрок
      for (let n = 0; n < 20 && b.near && dist(p, this.player.pos) < 35; n++) yield* this.wait(3);
      const [x, z] = at(Math.atan2(p.z - t.z, p.x - t.x), t.y + 1, 2);
      this.place(b, x, uwGround(x, z), z);
    }
  }
  // Прогулка в горы: по одной из дорог до случайной высоты и обратно тем же путём
  *hike(b) {
    const roads = ROADS.filter((r) => r.hill), road = roads[(this.rnd() * roads.length) | 0];
    const pts = road.line.filter((_, i) => i % 10 === 0), top = Math.ceil(pts.length * (0.3 + this.rnd() * 0.7));
    b.doing = 'лезет в горы';
    let i = 0;
    const leg = function* (q) { return yield* this.go(b, UW.CX + q[0], UW.CZ + q[2], 3); }.bind(this);
    for (; i < top; i++) if (b.hp < 60 || !(yield* leg(pts[i]))) break;
    if (b.hp <= 0) return;
    yield* this.wait(4 + this.rnd() * 5);
    b.doing = 'спускается с гор';
    for (i--; i >= 0; i--) if (!(yield* leg(pts[i])) && b.hp <= 0) return;
  }
  // Погиб: полежал, рюкзак остался на месте, очнулся дома и бежит за рюкзаком
  *fallen(b) {
    b.doing = 'разбился'; b.deaths++; b.av.held = null;
    yield* this.wait(3);
    b.gone = true;
    yield* this.wait(8);
    this.drop(b);
    this.place(b, ...this.porch(b));
    b.hp = 100; b.gone = b.hidden = false;
    yield* this.wait(1);
    yield* this.recover(b);
  }

  // ---------- время ----------
  // Игра была закрыта: дома за это время подросли. Игрока в это время никто не трогает
  catchUp(min) {
    for (const b of this.list) {
      const n = Math.floor(min * (0.6 + this.rnd() * 0.5));
      for (let k = 0; k < n; k++) {
        const s = b.steps.find((q) => !stepDone(this.near(b), q));
        if (!s) { b.inv.log = Math.min(b.T.stock, b.inv.log + (n - k)); break; }
        const cost = stepCost(s);
        for (const id in cost) b.inv[id] = (b.inv[id] || 0) + cost[id];   // добыл за кадром
        if (!this.apply(b, s)) { for (const id in cost) b.inv[id] -= cost[id]; break; }
      }
      this.place(b, ...this.porch(b));
    }
  }
  step(b) {
    const me = this.player.pos, a = b.av, d = Math.hypot(a.pos.x - me.x, a.pos.y - me.y, a.pos.z - me.z), was = b.near;
    // в пещере настоящая физика нужна только с готовой породой, иначе пола под ногами ещё нет
    b.near = !b.hidden && d < (was ? NEAR + 8 : NEAR) && (uwInside(a.pos.x, a.pos.z, a.pos.y + 1) || a.pos.y > -150 || !!caveBounds());
    if (b.near && !was) this.place(b, a.pos.x, Math.max(a.pos.y, this.groundUnder(a.pos)), a.pos.z);
    // заметил игрока рядом: остановился и посмотрел
    b.lookCd -= DT; b.look -= DT;
    if (d < 6 && b.lookCd <= 0 && b.hp > 0 && a.grounded) { b.look = 1.4; b.lookCd = 45; }
    if (b.look > 0 && a.grounded && b.near) { this.face(b, me); a.update(DT, still, 0); return; }
    const inp = b.mind.next().value;
    if (b.near && inp) {
      const x = a.pos.x, z = a.pos.z;
      a.update(DT, inp, inp.yaw ?? 0);
      b.mile += Math.hypot(a.pos.x - x, a.pos.z - z);
      if (a.landHurt > 0) { b.hp -= a.landHurt; b.rest = 0; a.landHurt = 0; }
      if (a.fell || a.pos.y < UW.Y0 - 30) { b.hp = 0; a.fell = false; }
    } else this.pose(b, !inp);
    if (b.hp > 0 && (b.rest += DT) > 10) b.hp = Math.min(100, b.hp + 2 * DT);
  }
  groundUnder(p) { const h = uwInside(p.x, p.z, p.y + 1) && p.y < UW.Y0 + 60 ? this.nav.height(this.nav.cell(p.x, p.z)) : groundAt(p.x, p.z, p.y + 0.9); return Math.abs(h - p.y) < 2 ? h : p.y; }
  // Простая походка вдали: ноги и руки качаются в такт шагам
  pose(b, moving) {
    const m = b.av.m, k = moving ? 1 : 0;
    b.phase += moving ? DT * 9 : 0;
    m.root.position.copy(b.av.pos); m.root.rotation.set(0, b.av.facing, 0);
    m.rig.rotation.set(moving ? 0.12 : 0, 0, 0); m.rig.position.y = Math.abs(Math.sin(b.phase)) * 0.05 * k;
    m.legL.rotation.x = Math.sin(b.phase) * 0.8 * k; m.legR.rotation.x = -m.legL.rotation.x;
    m.armL.rotation.x = -m.legL.rotation.x * 0.8;
    b.av.swingT = Math.max(0, b.av.swingT - DT);
    m.armR.rotation.x = b.av.swingT > 0 ? -2.6 * Math.sin((b.av.swingT / SWING) * Math.PI) : m.legL.rotation.x * 0.8;
    m.armL.rotation.z = -0.15; m.armR.rotation.z = 0.15; m.head.rotation.x = m.head.rotation.z = 0;
  }
  update(dt) {
    this.budget = SEARCH;
    this.acc = Math.min(0.1, this.acc + dt);
    if (this.acc >= DT) {
      const lure = this._lure ||= U_LURE.value.clone();
      lure.copy(U_LURE.value);   // лампочка на экране — игрока, а не бота
      while (this.acc >= DT) {
        this.acc -= DT;
        for (const b of this.list) this.step(b);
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
      if (!p) this.peers.set(b.id, p = { id: b.id, name: b.name + ' · бот', color: b.color, e: 0, pose: [] });
      p.held = b.av.climbing ? null : b.av.held;
      p.pose = [R.position.x, R.position.y, R.position.z, R.rotation.x, R.rotation.y, R.rotation.z,
        m.rig.rotation.x, m.rig.rotation.z, m.rig.position.y, m.armL.rotation.x, m.armL.rotation.z, m.armR.rotation.x, m.armR.rotation.z,
        m.legL.rotation.x, m.legR.rotation.x, m.head.rotation.x, m.head.rotation.z, d < SEEN && !b.gone && !b.hidden ? 1 : 0];
    }
  }
  // Чем занят бот и что накопил — для списка серверов
  status(id) {
    const b = this.list.find((q) => q.id === id);
    return b && { doing: b.busy ? b.doing : b.aim || b.doing, log: this.total(b, 'log'), stone: this.total(b, 'stone') };
  }
  save() {
    this.saveT = 0;
    // забытый рюкзак бота через четверть часа пропадает, если рядом нет игрока
    for (const b of this.list) {
      const o = this.pack(b);
      if (o && this.world.now() - (b.packAt ??= this.world.now()) > 900000 && Math.hypot(o.x - this.player.pos.x, o.y - this.player.pos.y, o.z - this.player.pos.z) > 40) this.empty(b, false);
    }
    const list = {};
    for (const b of this.list) {
      const p = b.av.pos;
      list[b.id] = { spot: b.spot, house: b.house, flaw: b.flaw, saved: b.saved, inv: b.inv, hp: Math.round(Math.max(1, b.hp)), deaths: b.deaths, pos: b.hp > 0 ? [p.x, p.y, p.z].map((v) => +v.toFixed(2)) : undefined };
    }
    this.store.set('bezdna.bots', JSON.stringify({ at: this.world.now(), list }));
    this.world.saveNow();
  }
}
