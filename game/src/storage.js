// Вещи, которые стоят в общем мире: сундуки, спальники и рюкзаки погибших.
// Здесь только правила (их выполняет мир, world.js): кто что может поставить, взять и убрать.
//   игра → { type: 'camp', op: 'place' | 'put' | 'take' | 'move' | 'bed' | 'fire' | 'fold', … }
//   мир  → { type: 'camp', op, by, obj, gone?, got?, back?, why? }
// got и back кладёт к себе тот, кто просил (survival.js): рюкзак у каждого свой.
import { SPOTS } from './armor.js';
import { BAG, EXTRA, HOT, ITEMS, PICK_MAX, moveStack, moveCell } from './inventory.js';
import { cooks } from './meat.js';
import { privileged, heartAt } from './build/engine.js';

const WEAR = Object.keys(SPOTS).length;   // надетое тоже ложится в рюкзак на месте гибели
export const BOX = 'stash', BED = 'bedroll', PACK = 'lostpack', BENCH = 'bench', COAL = 'coal', ORE = 'iron_ore', METAL = 'metal', DROP = 'drop';
// Выброшенное лежит на земле, взять может любой. Через DROP_MS пропадает; у одного игрока лежит не больше MAX_DROPS
export const DROP_MS = 5 * 60000, MAX_DROPS = 40;
// Где горит дерево: за сколько мс сгорает одно бревно и что лежит в какой ячейке.
// fuel — дрова, raw — что плавится или жарится, done — готовое и уголь: сюда только падает, класть нельзя
export const FIRE = {
  furnace: { ms: 2000, smelt: true, fuel: [0, 1], raw: [2, 3], done: [4, 5] },
  campfire: { ms: 6000, cook: true, fuel: [0], raw: [1, 2], done: [3, 4, 5] },
};
const FIRE_CELLS = 6;
export const MAX_OWN = 60; // вещей лагеря на игрока
// Чужой спальник ломают любым инструментом: сколько прочности снимает удар (рука — 8)
export const BED_HP = 100, BED_HIT = { axe: 25, pickaxe: 25, spear: 20, hammer: 15 };
const KINDS = [BOX, BED, PACK, BENCH, ...Object.keys(FIRE)];
// что получится из вещи на этом огне
const product = (kind, id) => (FIRE[kind].smelt ? (id === ORE ? METAL : null) : cooks(id));
// ячейки, где этой вещи место, и какого вида ячейка i
const zoneOf = (kind, id) => (id === 'log' ? 'fuel' : product(kind, id) ? 'raw' : 'done');
export const zoneAt = (kind, i) => ['fuel', 'raw', 'done'].find((z) => FIRE[kind][z].includes(i));
// куда можно класть вещи и что именно: в печь — дерево и руду, в костёр — дерево, сырую рыбу и мясо
export const holds = (kind, id) => kind === BOX || (!!FIRE[kind] && zoneOf(kind, id) !== 'done');
// положить стопку в ячейки с номерами at; возвращает остаток или null
function pour(slots, at, item) {
  const cells = at.map((i) => slots[i]), box = [item];
  moveStack(box, 0, cells);
  at.forEach((i, k) => { slots[i] = cells[k]; });
  return box[0];
}
// Положить вещь туда, где ей место: в сундуке — куда поместится, в печи — в ячейки её вида. Возвращает остаток или null
export function fill(kind, slots, item) {
  return pour(slots, FIRE[kind] ? FIRE[kind][zoneOf(kind, item.id)] : slots.map((_, i) => i), item);
}
// До 30.12 ячейки были общие: вещи из старых сохранений раскладываем по местам. Что не влезло, лежит в свободных
function settle(kind, slots) {
  const wrong = (i) => slots[i] && zoneAt(kind, i) !== zoneOf(kind, slots[i].id);
  const out = slots.map((s, i) => (wrong(i) ? s : null)).filter(Boolean);
  if (!out.length) return;
  slots.forEach((_, i) => { if (wrong(i)) slots[i] = null; });
  const left = out.map((s) => fill(kind, slots, s)).filter(Boolean);
  for (const s of left) slots[slots.indexOf(null)] = s;
}
// ячейка, куда упадёт готовое, или -1
const doneCell = (kind, slots, id, not = -1) => {
  const at = FIRE[kind].done, i = at.find((q) => slots[q]?.id === id && slots[q].n < ITEMS[id].max);
  return i ?? at.find((q) => !slots[q] && q !== not) ?? -1;
};
// Есть что плавить или жарить, а положить готовое некуда: огонь гаснет, пока место не освободят
export function jammed({ kind, slots }) {
  const raw = slots.find((s) => s && product(kind, s.id));
  if (!raw) return false;
  const coal = doneCell(kind, slots, COAL);
  return coal >= 0 && doneCell(kind, slots, product(kind, raw.id), slots[coal] ? -1 : coal) < 0;
}
// Дерево в печи и костре сгорает в уголь. Считаем по часам мира, когда на огонь смотрят:
// поэтому он горит и пока игра закрыта. lit — с какого мига горит следующее бревно, 0 — не горит
// На каждом бревне в печи ещё и плавится одна руда, а на костре жарится одна рыба или кусок мяса.
export function burn(obj, now) {
  if (!FIRE[obj.kind] || !obj.slots) return;
  const { ms } = FIRE[obj.kind], { slots, kind } = obj;
  settle(kind, slots);
  if (!obj.lit) return;
  let left = Math.floor((now - obj.lit) / ms);
  for (;;) {
    const log = slots.reduce((a, s) => (s?.id === 'log' && (!a || s.n < a.n) ? s : a), null);
    if (!log) { obj.lit = 0; return; }
    if (left <= 0) return;
    const to = doneCell(kind, slots, COAL);
    if (to < 0) { obj.lit = 0; return; } // углю некуда падать — огонь гаснет
    // руда плавится, а рыба жарится, пока горит дерево; готовому нужна своя ячейка
    const ore = slots.find((s) => s && product(kind, s.id)), out = ore && product(kind, ore.id);
    const mt = ore ? doneCell(kind, slots, out, slots[to] ? -1 : to) : -1;
    if (ore && mt < 0) { obj.lit = 0; return; } // готовое некуда положить
    const k = Math.min(left, log.n, ore ? Math.min(ore.n, ITEMS[out].max - (slots[mt]?.n || 0)) : Infinity, ITEMS[COAL].max - (slots[to]?.n || 0));
    log.n -= k; left -= k; obj.lit += k * ms;
    if (!log.n) slots[slots.indexOf(log)] = null;
    if (slots[to]) slots[to].n += k; else slots[to] = { id: COAL, n: k };
    if (ore) {
      if (!(ore.n -= k)) slots[slots.indexOf(ore)] = null;
      if (slots[mt]) slots[mt].n += k; else slots[mt] = { id: out, n: k };
    }
  }
}

// Предмет из чужих рук: только известный и не больше стопки
export function cleanItem(s) {
  if (!s || !Object.hasOwn(ITEMS, s.id) || !(s.n >= 1)) return null;
  const item = { id: s.id, n: Math.min(Math.floor(s.n), ITEMS[s.id].max) };
  if (s.id === 'pickaxe' && Number.isInteger(s.hp)) item.hp = Math.max(0, Math.min(PICK_MAX, s.hp));
  return item;
}

// Положить предмет: сначала в ячейку to, остаток — куда поместится. Возвращает остаток или null
export function stow(slots, item, to = -1) {
  const box = [item], at = slots[to];
  if (to >= 0 && to < slots.length && (!at || (at.id === item.id && at.n < ITEMS[at.id].max))) moveCell(box, 0, slots, to);
  if (box[0]) moveStack(box, 0, slots);
  return box[0];
}

// Убрать предмет обратно в рюкзак: спальник — только хозяин,
// пустой сундук, печь, костёр и верстак — хозяин или тот, кто записан в Сердце, которое его накрывает
export function canFold(obj, me, pieces, now) {
  if (obj.kind === BED) return obj.by === me && !(obj.hp < BED_HP) && !((obj.until || 0) > now);
  if (obj.kind === PACK || !KINDS.includes(obj.kind) || obj.slots?.some(Boolean)) return false;
  return obj.by === me || !!heartAt(obj.x, obj.z, pieces)?.auth?.includes(me);
}

// Выбросить вещь: рядом с такой же ложится в одну кучку
function dropRule(camp, q, base, now) {
  const item = cleanItem(q.item), all = camp.objects;
  if (!item || ![q.x, q.y, q.z, q.yaw].every(Number.isFinite)) return null;
  const pile = all.find((o) => o.kind === DROP && o.until > now && o.slots[0]?.id === item.id && o.slots[0].n + item.n <= ITEMS[item.id].max
    && Math.hypot(o.x - q.x, o.y - q.y, o.z - q.z) < 1.3);
  if (pile) {
    pile.slots[0].n += item.n;
    pile.until = now + DROP_MS;
    return { ...base, obj: pile };
  }
  const own = all.filter((o) => o.kind === DROP && o.by === base.by);
  if (own.length >= MAX_DROPS) own.reduce((a, b) => (b.until < a.until ? b : a)).until = 0; // самое старое уйдёт
  const obj = { id: camp.next++, kind: DROP, x: q.x, y: q.y, z: q.z, yaw: q.yaw, by: base.by, slots: [item], until: now + DROP_MS };
  all.push(obj);
  return { ...base, obj };
}
// Пролежавшее своё пропадает. Возвращает то, что убрали
export function sweep(camp, now) {
  const old = camp.objects.filter((o) => o.kind === DROP && !(o.until > now));
  if (old.length) camp.objects = camp.objects.filter((o) => !old.includes(o));
  return old;
}

// Решение мира. camp — { next, objects }, ctx — { me, now, pieces, online: в игре ли хозяин }. Возвращает ответ или null
export function campRule(camp, ev, { me, now, pieces, online = () => true }) {
  const all = camp.objects, base = { type: 'camp', op: ev.op, by: me, ref: ev.ref };
  if (ev.op === 'place') {
    const q = ev.obj;
    if (q?.kind === DROP) return dropRule(camp, q, base, now);
    if (!q || !KINDS.includes(q.kind) || ![q.x, q.y, q.z, q.yaw].every(Number.isFinite)) return null;
    const obj = { id: 0, kind: q.kind, x: q.x, y: q.y, z: q.z, yaw: q.yaw, by: me };
    if (q.who) obj.who = String(q.who).slice(0, 16);
    if (q.kind === PACK) {
      if (!Array.isArray(q.slots)) return null;
      obj.slots = Array.from({ length: Math.min(HOT + BAG + EXTRA + WEAR, Math.max(HOT + BAG, q.slots.length)) }, (_, i) => cleanItem(q.slots[i]));
      if (!obj.slots.some(Boolean)) return null;
      obj.active = q.active | 0;
      obj.area = String(q.area || '').slice(0, 40);
    } else {
      const deny = (why) => ({ ...base, why, kind: q.kind });
      if (!privileged(me, q.x, q.z, pieces)) return deny('Это чужой лагерь');
      if (all.filter((o) => o.by === me && o.kind !== PACK && o.kind !== DROP).length >= MAX_OWN) return deny('Слишком много вещей в лагере');
      if (q.kind === BOX || FIRE[q.kind]) obj.slots = Array(FIRE[q.kind] ? FIRE_CELLS : BAG).fill(null);
      if (FIRE[q.kind]) obj.lit = 0;
    }
    obj.id = camp.next++;
    if (q.kind === BED) { obj.name = 'Спальник ' + obj.id; obj.until = 0; }
    all.push(obj);
    return { ...base, obj };
  }
  const obj = all.find((o) => o.id === ev.id);
  if (obj) burn(obj, now);
  if (ev.op === 'put') {
    const item = cleanItem(ev.item);
    if (!item) return null;
    // нет сундука или это рюкзак погибшего (из него можно только забирать) — вещь вернётся хозяину
    if (!obj || (obj.kind !== BOX && !FIRE[obj.kind])) return { ...base, back: item, why: 'Сундука уже нет' };
    if (!holds(obj.kind, item.id)) return { ...base, obj, back: item, why: FIRE[obj.kind].smelt ? 'Сюда кладут дерево и руду' : 'Сюда кладут дерево, сырую рыбу и мясо' };
    const to = Number.isInteger(ev.to) && ev.to >= 0 && ev.to < obj.slots.length ? ev.to : -1;
    const box = [item];
    // другой предмет в ячейке поменяется местами; в огне вещь сама ложится к своим
    if (to >= 0 && (!FIRE[obj.kind] || zoneAt(obj.kind, to) === zoneOf(obj.kind, item.id))) moveCell(box, 0, obj.slots, to);
    else box[0] = fill(obj.kind, obj.slots, item);
    return { ...base, obj, back: box[0] || undefined };
  }
  if (!obj) return { ...base, why: 'Здесь уже пусто' };
  if (ev.op === 'take') {
    const got = [];
    for (const t of Array.isArray(ev.list) ? ev.list : []) {
      const s = obj.slots?.[t.i], n = Math.min(Math.floor(t.n), s?.n || 0);
      if (!s || s.id !== t.item || !(n > 0)) continue; // пока шёл запрос, вещь забрал другой
      got.push({ i: t.i, to: t.to, item: { ...s, n } });
      s.n -= n;
      if (!s.n) obj.slots[t.i] = null;
    }
    if (!got.length) return { ...base, obj, why: 'Вещь уже забрали' };
    const gone = (obj.kind === PACK || obj.kind === DROP) && !obj.slots.some(Boolean);
    if (gone) all.splice(all.indexOf(obj), 1);
    return { ...base, obj, got, all: !!ev.all, gone };
  }
  if (ev.op === 'move') {
    if ((obj.kind !== BOX && !FIRE[obj.kind]) || !(ev.i in obj.slots) || !(ev.to in obj.slots) || (FIRE[obj.kind] && zoneAt(obj.kind, ev.i) !== zoneAt(obj.kind, ev.to)) || !moveCell(obj.slots, ev.i, obj.slots, ev.to)) return null;
    return { ...base, obj };
  }
  if (ev.op === 'fire') {
    if (!FIRE[obj.kind]) return null;
    if (!ev.on) obj.lit = 0;
    else if (!obj.lit) {
      if (!obj.slots.some((s) => s?.id === 'log')) return { ...base, obj, why: 'Сначала положи брёвна' };
      if (doneCell(obj.kind, obj.slots, COAL) < 0) return { ...base, obj, why: 'Нет места для угля' };
      if (jammed(obj)) return { ...base, obj, why: 'Готовому нет места: забери что-нибудь справа' };
      obj.lit = now;
    }
    return { ...base, obj };
  }
  if (ev.op === 'bed') {
    if (obj.kind !== BED || obj.by !== me) return null;
    const name = typeof ev.name === 'string' ? ev.name.trim().replace(/\s+/g, ' ').slice(0, 28) : '';
    if (name) obj.name = name;
    if (Number.isFinite(ev.until)) obj.until = ev.until;
    return { ...base, obj };
  }
  if (ev.op === 'hit') {
    if (obj.kind !== BED || obj.by === me) return null;
    if (!online(obj.by)) return { ...base, obj, why: 'Хозяина нет в игре, его вещи не тронуть' };
    obj.hp = (obj.hp ?? BED_HP) - (Object.hasOwn(BED_HIT, ev.tool || '') ? BED_HIT[ev.tool] : 8);
    if (obj.hp > 0) return { ...base, obj };
    all.splice(all.indexOf(obj), 1);
    return { ...base, obj, gone: true };
  }
  if (ev.op === 'fold') {
    if (!canFold(obj, me, pieces, now)) return { ...base, obj, why: 'Сейчас это не убрать' };
    all.splice(all.indexOf(obj), 1);
    return { ...base, obj, gone: true, got: [{ i: -1, to: -1, item: { id: obj.kind, n: 1 } }] };
  }
  return null;
}

// Гость: применить решение хозяина к своей копии мира. Объект меняем на месте — открытое окно смотрит на него
export function applyCamp(camp, out) {
  if (!out.obj) return;
  const i = camp.objects.findIndex((o) => o.id === out.obj.id);
  if (out.gone) { if (i >= 0) { Object.assign(camp.objects[i], out.obj); camp.objects.splice(i, 1); } }
  else if (i >= 0) out.obj = Object.assign(camp.objects[i], out.obj);
  else camp.objects.push(out.obj);
}
