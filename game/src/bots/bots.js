// Боты-соседи на серверах: добывают, строят дома и ходят по долине по тем же правилам, что и игрок.
// Рядом с игроком бот — настоящий герой (player.js: бежит, лезет, срывается), вдали — точка, которая
// скользит по найденной дороге: так восемь ботов почти ничего не стоят телефону.
import * as THREE from '../../vendor/three.min.js';
import { Player, U_LURE } from '../player.js';
import * as B from '../build/engine.js';
import { RULES } from '../world.js';
import { UW, uwGround, meadow, uwCanBuild } from '../underworld.js';
import { ROADS } from '../valley-alps.js';
import { Nav } from './nav.js';
import { houseSteps, stepCost, stepDone, findPiece } from './house.js';

const DT = 1 / 30;
const NEAR = 55, SEEN = 150;     // ближе — настоящая физика; дальше SEEN героя не рисуем
const POLITE = 14;               // деревья и камни ближе к игроку боты не трогают
const SEARCH = 1.2;              // мс на кадр на поиск дорог для всех ботов вместе
const WALK = 5.4, CLIMB = 2;     // скорость вдали от игрока, м/с
const SAVE_EVERY = 10;
const SWING = 0.42;
const still = { mx: 0, my: 0, jump: false, grab: false, sprint: false };
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

// Характеры. house — чертёж, tier — до чего улучшает, carry — сколько брёвен копит за ходку,
// roam — как часто гуляет (доля дел), stock — запас, после которого отдыхает
export const TRAITS = {
  builder: { name: 'строитель', house: 'long', tier: 2, bars: true, lock: true, carry: 18, roam: 0.08, stock: 60 },
  gatherer: { name: 'собиратель', house: 'cabin', tier: 1, lock: true, carry: 24, roam: 0.1, stock: 200 },
  raider: { name: 'задира', house: 'corner', tier: 1, lock: true, carry: 15, roam: 0.3, stock: 120 },
  loner: { name: 'одиночка', house: 'hut', tier: 2, bars: true, lock: true, carry: 12, roam: 0.15, stock: 80 },
  coward: { name: 'трусишка', house: 'hut', tier: 2, bars: true, lock: true, carry: 9, roam: 0.05, stock: 60 },
  climber: { name: 'скалолаз', house: 'cabin', tier: 1, carry: 12, roam: 0.5, stock: 60 },
  tower: { name: 'башенник', house: 'tower', tier: 1, lock: true, carry: 18, roam: 0.12, stock: 100 },
};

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
  constructor({ world, store, player, trees, rocks, cast, shake = () => {}, rnd = Math.random }) {
    Object.assign(this, { world, store, player, trees, rocks, shake, rnd });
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
    const b = {
      ...c, T: TRAITS[c.trait] || TRAITS.gatherer, spot, av, inv: { log: 0, stone: 0, ...s.inv }, hp: s.hp ?? 100,
      deaths: s.deaths || 0, denials: 0, pause: 0, skip: new Map(), doing: '', near: false, rest: 0, look: 0, lookCd: 0, phase: 0, mile: 0,
    };
    const y = this.floorOf(spot);
    b.steps = houseSteps(b.T.house, spot, y, b.T);
    this.place(b, ...(s.pos || this.porch(b)));
    b.mind = this.life(b);
    return b;
  }
  // верх фундаментов: по самой высокой земле под домом
  floorOf({ x, z, r }) {
    let y = -1e9;
    for (let i = -1.5; i <= 1.5; i += 1.5) for (let j = -1; j <= 1; j++) {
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
    if (ev.type === 'bDenied') b.denied = ev.why;
    for (const id in ev.reward || {}) b.inv[id] = (b.inv[id] || 0) + ev.reward[id];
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
  *search(b, x, z, reach, bad) {
    const g = this.nav.path(b.av.pos.x, b.av.pos.z, x, z, reach, bad);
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
  *walk(b, x, z, reach) {
    const a = b.av, p = a.pos, bad = new Map(), N = this.nav;
    let r = yield* this.search(b, x, z, reach, bad), i = 1, idle = 0, best = -1e9, again = 0, ghost = 0;
    while (r) {
      if (i >= r.length) return Math.hypot(x - p.x, z - p.z) < reach + 1.2;
      let q = N.point(r[i]);
      if (q[1] > 1e8) { r = yield* this.search(b, x, z, reach, bad); i = 1; if (++again > 6) return false; continue; }   // на дороге что-то построили
      if (!b.near || ghost > 0) {
        // вдали от игрока: скользим по дороге
        ghost -= DT;
        const dx = q[0] - p.x, dy = q[1] - p.y, dz = q[2] - p.z, h = Math.hypot(dx, dz);
        const move = Math.min(1, DT / Math.max(1e-4, h / WALK + (dy > 0.8 ? dy / CLIMB : 0)));
        p.set(p.x + dx * move, p.y + dy * move, p.z + dz * move);
        if (h > 0.01) a.facing = Math.atan2(dx, dz);
        b.mile += h * move;
        if (move >= 0.999 || h < 0.05) i++;
        idle = 0; best = -1e9;
        yield null;
        continue;
      }
      for (let k = Math.min(r.length - 1, i + 4); k > i; k--) {
        const f = N.point(r[k]);
        if (Math.hypot(f[0] - p.x, f[2] - p.z) < 0.9 && Math.abs(f[1] - p.y) < 1.5) { i = k; q = f; break; }
      }
      let dx = q[0] - p.x, dz = q[2] - p.z;
      const up = q[1] - p.y;
      if (Math.hypot(dx, dz) < 0.8 && Math.abs(up) < 1.6) { i++; continue; }
      // на ровном месте смотрим чуть вперёд, чтобы не бежать по клеточкам
      if (a.grounded && i + 2 < r.length) { const f = N.point(r[i + 2]); if (Math.abs(f[1] - p.y) < 0.6) { dx = f[0] - p.x; dz = f[2] - p.z; } }
      const gr = a.grounded, tired = gr && a.st < 45, steep = i + 3 < r.length && N.point(r[i + 3])[1] < p.y - 1.5;
      yield {
        mx: 0, my: tired ? 0 : steep ? 0.6 : 1, grab: gr && !tired && !a.climbing && up > 1.2 && a.canGrab,
        jump: gr && !tired && ((up > 1 && up < 2.2 && idle > 0.5) || idle > 1.6),
        sprint: up < 0.5 && !steep && b.hurry !== false, yaw: Math.atan2(-dx, -dz),
      };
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

  // ---------- дела ----------
  *life(b) {
    yield* this.wait(this.rnd() * 4);
    for (;;) {
      if (b.hp <= 0) { yield* this.fallen(b); continue; }
      if (b.lost > 3) yield* this.rescue(b);
      const all = this.near(b), next = b.pause > this.world.now() ? null : b.steps.find((s) => !stepDone(all, s));
      if (this.rnd() < b.T.roam * (next ? 0.35 : 1)) { yield* this.roam(b); continue; }
      if (next) { yield* this.work(b, next); continue; }
      const kind = b.inv.log <= b.inv.stone ? 'log' : 'stone';
      if ((b.inv[kind] || 0) < b.T.stock && this.rnd() < 0.7) yield* this.gather(b, kind);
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
    if (!this.apply(b, s)) { if (++b.denials > 4) this.settle(b); yield* this.wait(3); } else b.denials = 0;
  }
  // Стройку не пускают (на поляне поселился игрок): дома ещё нет — ищем другую поляну, есть — займёмся другим
  settle(b) {
    b.denials = 0; b.pause = this.world.now() + 600000;
    if (this.near(b).some((p) => p.by === b.id)) return;
    const hearts = this.pieces().filter((p) => p.t === 'heart');
    const [spot] = pickSpots(1, this.nav, this.trees, [...this.list.filter((c) => c !== b).map((c) => c.spot), ...hearts], this.rnd);
    if (!spot) return;
    b.spot = spot; b.pause = 0;
    b.steps = houseSteps(b.T.house, spot, this.floorOf(spot), b.T);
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
    if (b.trait === 'climber' ? k < 0.7 : k < 0.25) yield* this.hike(b);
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
  // Сорвался насмерть: полежал и очнулся дома, половина добычи пропала
  *fallen(b) {
    b.doing = 'разбился'; b.deaths++; b.av.held = null;
    yield* this.wait(3);
    b.gone = true;
    yield* this.wait(8);
    for (const id in b.inv) b.inv[id] = Math.ceil(b.inv[id] / 2);
    this.place(b, ...this.porch(b));
    b.hp = 100; b.gone = false;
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
    b.near = d < (was ? NEAR + 8 : NEAR);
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
  groundUnder(p) { const h = this.nav.height(this.nav.cell(p.x, p.z)); return Math.abs(h - p.y) < 2 ? h : p.y; }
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
        m.legL.rotation.x, m.legR.rotation.x, m.head.rotation.x, m.head.rotation.z, d < SEEN && !b.gone ? 1 : 0];
    }
  }
  save() {
    this.saveT = 0;
    const list = {};
    for (const b of this.list) {
      const p = b.av.pos;
      list[b.id] = { spot: b.spot, inv: b.inv, hp: Math.round(Math.max(1, b.hp)), deaths: b.deaths, pos: b.hp > 0 ? [p.x, p.y, p.z].map((v) => +v.toFixed(2)) : undefined };
    }
    this.store.set('bezdna.bots', JSON.stringify({ at: this.world.now(), list }));
    this.world.saveNow();
  }
}
