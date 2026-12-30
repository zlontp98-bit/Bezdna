// Спальники, сундуки и рюкзаки с места гибели стоят в общем мире (world.js, storage.js):
// их видят и могут открыть все игроки. Здесь — действия своего героя: просим мир, а вещи
// убираем и кладём в свой рюкзак. Только ящик подъёмника хранится вместе с инвентарём.
import { EXTRA, ITEMS, moveStack, moveCell } from './inventory.js';
import { DROP, FIRE, stow, canFold, holds, burn, fill, zoneAt } from './storage.js';
import { spotOf } from './armor.js';

export const BED_CD = 60_000;
export const DEPLOY = ['bedroll', 'stash', 'bench', 'furnace', 'campfire'];
const WAIT_MS = 4000; // столько гость ждёт ответа хозяина, прежде чем просить снова
const sameId = (a, b) => !a || (a.id === b.id && a.n < ITEMS[a.id].max);
export function remaining(bed, now = Date.now()) {
  return Math.max(0, Math.ceil(((bed.until || 0) - now) / 1000));
}
export class Survival {
  constructor(inv, world) {
    this.inv = inv;
    this.world = world;
    this.state = inv.camp ??= { next: 1, objects: [], death: null };
    this.asked = 0;
    this.moveOld();
    world.on((ev) => ev.type === 'camp' && ev.by === world.me && this.answer(ev));
  }
  // Раньше сундуки и рюкзаки лежали в сохранении игрока. Переносим их в его мир один раз
  moveOld() {
    const camp = this.world.auth.camp, old = this.state.objects;
    if (!old.some((o) => o.kind !== 'cargo' || o.id !== 'cargo')) return;
    for (const o of old) {
      if (o.kind === 'cargo') { o.id = 'cargo'; continue; }
      if (camp.objects.some((q) => q.id === o.id)) o.id = camp.next;
      camp.next = Math.max(camp.next, o.id + 1);
      camp.objects.push({ ...o, by: this.world.me });
    }
    this.state.objects = old.filter((o) => o.kind === 'cargo');
    this.world.auth.save();
    this.save();
  }
  get objects() {
    return [...this.state.objects, ...this.world.camp.objects];
  }
  isMine(o) {
    return !o.by || o.by === this.world.me;
  }
  get mine() {
    return this.world.camp.objects.filter((o) => this.isMine(o));
  }
  get beds() {
    return this.mine.filter((o) => o.kind === 'bedroll');
  }
  has(obj) {
    return this.local(obj) || this.world.camp.objects.includes(obj);
  }
  local(obj) {
    return this.state.objects.includes(obj);
  }
  get who() {
    return this.inv.store.get('bezdna.nick', '') || '';
  }
  save() {
    this.inv.pick = -1;
    this.inv.changed();
    this.inv.store.flush?.();
  }
  saveAll() {
    if (!this.world.shared) this.world.auth.save();
    this.save();
  }
  // Просьба к миру. Свой мир отвечает сразу, хозяин игры — чуть позже
  get waiting() {
    return Date.now() - this.asked < WAIT_MS;
  }
  ask(ev) {
    this.asked = Date.now();
    this.reply = null;
    this.world.send({ type: 'camp', ...ev });
    const out = this.reply;
    this.reply = null;
    return out;
  }
  // Ответ мира на нашу просьбу: взятое и возвращённое кладём к себе
  answer(out) {
    this.asked = 0;
    this.reply = out;
    const inv = this.inv, rest = [];
    if (out.op === 'place' && out.obj && out.obj.kind !== 'lostpack' && out.obj.kind !== DROP) {
      const i = inv.held?.id === out.obj.kind ? inv.active : inv.slots.findIndex((s) => s?.id === out.obj.kind);
      if (i >= 0 && !--inv.slots[i].n) inv.slots[i] = null;
    }
    const keep = (item, to) => { const left = stow(inv.slots, { ...item }, to); if (left) rest.push(left); };
    for (const g of out.got || []) {
      if (inv.wants(g.item.id) && inv.wear(g.item.id)) continue; // рюкзак и броню сразу на себя, вещи лягут уже в новые ячейки
      keep(g.item, g.to);
      if (out.obj.kind === 'lostpack' && this.isMine(out.obj) && g.i === out.obj.active && inv.slots[g.i]) inv.active = g.i;
    }
    if (out.back) keep(out.back, out.ref);
    if (out.obj) this.near = out.obj;
    this.save();
    // пока шёл ответ, рюкзак заполнился: остаток кладём рядом, он не пропадёт
    if (rest.length && this.near) this.drop(rest, this.near, 0, this.near.area || 'Долина луча', this.near.yaw);
    this.onAnswer?.(out);
  }
  drop(slots, { x, y, z }, active, area, yaw) {
    return this.ask({ op: 'place', obj: { kind: 'lostpack', x, y, z, yaw, area, slots, active, who: this.who } });
  }
  // выбросить на землю: у хозяина мира ляжет сразу, у гостя — после ответа
  toss(item, { x, y, z }, yaw) {
    this.ask({ op: 'place', obj: { kind: DROP, x, y, z, yaw, item } });
  }
  fits(obj) {
    const id = obj.slots[0]?.id;
    return !!id && (this.inv.wants(id) || !!this.inv.planExchange({}, { [id]: 1 }).slots);
  }
  place({ x, y, z, yaw }, kind) {
    if (!DEPLOY.includes(kind) || this.inv.held?.id !== kind || this.state.death || this.waiting) return;
    return this.ask({ op: 'place', obj: { kind, x, y, z, yaw, who: this.who } })?.obj;
  }
  rename(bed, value) {
    const name = value.trim().replace(/\s+/g, ' ').slice(0, 28);
    if (!name || !this.beds.includes(bed)) return false;
    this.ask({ op: 'bed', id: bed.id, name });
    return true;
  }
  canFold(obj) {
    return this.has(obj) && canFold(obj, this.world.me, this.pieces, Date.now());
  }
  get pieces() {
    return this.world.shared ? this.world.shared.base : this.world.auth.base.pieces;
  }
  // сгоревшее с прошлого взгляда: печь работает по часам мира
  burn(obj) {
    burn(obj, this.world.now());
  }
  fire(obj, on) {
    if (!this.waiting) this.ask({ op: 'fire', id: obj.id, on });
  }
  packUp(obj) {
    if (this.waiting || !this.canFold(obj) || !this.inv.planExchange({}, { [obj.kind]: 1 }).slots) return false;
    const out = this.ask({ op: 'fold', id: obj.id });
    return !out || !!out.gone;
  }
  die(at, area, yaw) {
    if (this.state.death) return;
    const inv = this.inv, slots = inv.empty(), had = slots.some(Boolean);
    this.state.death = { pack: had, area, y: at.y };
    this.save();
    return had ? this.drop(slots, at, inv.active, area, yaw)?.obj : null;
  }
  // Никакой общей блокировки. Повторный клик не запустит таймер другой кровати.
  revive(id, now = Date.now()) {
    if (!this.state.death) return false;
    if (id !== 'beam' && id !== 'camp') {
      const bed = this.beds.find((b) => b.id === id);
      if (!bed || remaining(bed, now)) return false;
      this.ask({ op: 'bed', id, until: now + BED_CD });
    }
    this.state.death = null;
    this.save();
    return true;
  }
  transfer(obj, index, deposit = false) {
    if (!this.has(obj) || !obj.slots || this.state.death || this.waiting) return false;
    this.burn(obj);
    const pack = obj.kind === 'lostpack', inv = this.inv;
    if (deposit && pack) return false;
    if (deposit) {
      const item = inv.slots[index];
      if (!item) return false;
      if (!this.local(obj) && !holds(obj.kind, item.id)) return false;
      if (this.local(obj)) return this.done(moveStack(inv.slots, index, obj.slots));
      if (fill(obj.kind, obj.slots.map((s) => s && { ...s }), { ...item })?.n === item.n) return false;
      return this.put(obj, index, -1);
    }
    // считаем, что поместится, на копии рюкзака
    const slots = inv.slots.map((s) => s && { ...s }), list = [];
    // рюкзак и броня надеваются первыми (по одной вещи на место), остальное ложится уже с ними
    const put = {};
    if (!this.local(obj)) obj.slots.forEach((s, i) => {
      const k = s && (index === 'all' || i === index) && inv.wants(s.id) && spotOf(s.id);
      if (!k || k in put) return;
      put[k] = i;
      list.push({ i, item: s.id, n: 1, to: -1 });
      if (k === 'back') slots.push(...Array(EXTRA).fill(null));
    });
    const donned = Object.values(put);
    obj.slots.forEach((s, i) => {
      if (!s || donned.includes(i) || (index !== 'all' && i !== index)) return;
      const to = pack ? i : -1, n = s.n - (stow(slots, { ...s }, to)?.n || 0);
      if (n > 0) list.push({ i, item: s.id, n, to });
    });
    if (!list.length) return false;
    if (this.local(obj)) {
      for (const { i } of list) moveStack(obj.slots, i, inv.slots);
      return this.done(true);
    }
    const out = this.ask({ op: 'take', id: obj.id, list, all: index === 'all' });
    return !out || !!out.got;
  }
  done(ok) {
    if (ok) this.save();
    return ok;
  }
  put(obj, from, to) {
    const item = this.inv.slots[from];
    this.inv.slots[from] = null;
    this.near = obj;
    this.save();
    const out = this.ask({ op: 'put', id: obj.id, item, to, ref: from });
    return !out || !out.why;
  }
  // Перетащили между ячейками сундука и рюкзака. В рюкзак с места гибели класть нельзя, из него — только забирать.
  canDrag(obj, from, to) {
    if (!this.has(obj) || !obj.slots || this.state.death || this.waiting) return false;
    this.burn(obj);
    if (FIRE[obj.kind]) {   // у печи и костра своя ячейка для каждого дела
      if (from.bag && to.bag) return true;
      if (from.bag) return holds(obj.kind, this.inv.slots[from.i]?.id);
      const s = obj.slots[from.i];
      if (!s) return false;   // пока тащили, сгорело или забрал другой
      return to.bag ? sameId(this.inv.slots[to.i], s) : zoneAt(obj.kind, from.i) === zoneAt(obj.kind, to.i);
    }
    if (obj.kind !== 'lostpack') {
      const into = from.bag === to.bag ? null : this.inv.slots[from.bag ? from.i : to.i];
      return !into || this.local(obj) || holds(obj.kind, into.id) || (!from.bag && into.id === obj.slots[from.i]?.id);
    }
    const a = obj.slots[from.i], b = this.inv.slots[to.i];
    return !from.bag && to.bag && !!a && sameId(b, a);
  }
  drag(obj, from, to) {
    if (!this.canDrag(obj, from, to)) return false;
    const side = (c) => (c.bag ? this.inv.slots : obj.slots), a = side(from)[from.i], b = side(to)[to.i];
    if (!a || (from.bag === to.bag && from.i === to.i)) return false;
    if (this.local(obj) || (from.bag && to.bag)) return this.done(moveCell(side(from), from.i, side(to), to.i));
    if (from.bag) return this.put(obj, from.i, to.i);
    if (!to.bag) {
      this.ask({ op: 'move', id: obj.id, i: from.i, to: to.i });
      return true;
    }
    if (!sameId(b, a)) return this.put(obj, to.i, from.i); // разные предметы меняются местами
    const n = Math.min(a.n, ITEMS[a.id].max - (b?.n || 0));
    const out = this.ask({ op: 'take', id: obj.id, list: [{ i: from.i, item: a.id, n, to: to.i }] });
    return !out || !!out.got;
  }
}
