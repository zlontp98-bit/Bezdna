// Вещи, которые стоят в общем мире: сундуки, спальники и рюкзаки погибших.
// Здесь только правила (их выполняет мир, world.js): кто что может поставить, взять и убрать.
//   игра → { type: 'camp', op: 'place' | 'put' | 'take' | 'move' | 'bed' | 'fold', … }
//   мир  → { type: 'camp', op, by, obj, gone?, got?, back?, why? }
// got и back кладёт к себе тот, кто просил (survival.js): рюкзак у каждого свой.
import { BAG, HOT, ITEMS, PICK_MAX, moveStack, moveCell } from './inventory.js';
import { privileged, heartAt } from './build/engine.js';

export const BOX = 'stash', BED = 'bedroll', PACK = 'lostpack';
export const MAX_OWN = 60; // сундуков и спальников на игрока
const KINDS = [BOX, BED, PACK];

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
// пустой сундук — хозяин или тот, кто записан в Сердце, которое его накрывает
export function canFold(obj, me, pieces, now) {
  if (obj.kind === BED) return obj.by === me && !((obj.until || 0) > now);
  if (obj.kind !== BOX || obj.slots.some(Boolean)) return false;
  return obj.by === me || !!heartAt(obj.x, obj.z, pieces)?.auth?.includes(me);
}

// Решение мира. camp — { next, objects }, ctx — { me, now, pieces }. Возвращает ответ или null
export function campRule(camp, ev, { me, now, pieces }) {
  const all = camp.objects, base = { type: 'camp', op: ev.op, by: me, ref: ev.ref };
  if (ev.op === 'place') {
    const q = ev.obj;
    if (!q || !KINDS.includes(q.kind) || ![q.x, q.y, q.z, q.yaw].every(Number.isFinite)) return null;
    const obj = { id: 0, kind: q.kind, x: q.x, y: q.y, z: q.z, yaw: q.yaw, by: me };
    if (q.who) obj.who = String(q.who).slice(0, 16);
    if (q.kind === PACK) {
      if (!Array.isArray(q.slots)) return null;
      obj.slots = Array.from({ length: HOT + BAG }, (_, i) => cleanItem(q.slots[i]));
      if (!obj.slots.some(Boolean)) return null;
      obj.active = q.active | 0;
      obj.area = String(q.area || '').slice(0, 40);
    } else {
      const deny = (why) => ({ ...base, why, kind: q.kind });
      if (!privileged(me, q.x, q.z, pieces)) return deny('Это чужой лагерь');
      if (all.filter((o) => o.by === me && o.kind !== PACK).length >= MAX_OWN) return deny('Слишком много сундуков и спальников');
      if (q.kind === BOX) obj.slots = Array(BAG).fill(null);
    }
    obj.id = camp.next++;
    if (q.kind === BED) { obj.name = 'Спальник ' + obj.id; obj.until = 0; }
    all.push(obj);
    return { ...base, obj };
  }
  const obj = all.find((o) => o.id === ev.id);
  if (ev.op === 'put') {
    const item = cleanItem(ev.item);
    if (!item) return null;
    // нет сундука или это рюкзак погибшего (из него можно только забирать) — вещь вернётся хозяину
    if (obj?.kind !== BOX) return { ...base, back: item, why: 'Сундука уже нет' };
    const to = Number.isInteger(ev.to) && ev.to >= 0 && ev.to < obj.slots.length ? ev.to : -1;
    const box = [item];
    if (to >= 0) moveCell(box, 0, obj.slots, to); // другой предмет в ячейке поменяется местами
    else moveStack(box, 0, obj.slots);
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
    const gone = obj.kind === PACK && !obj.slots.some(Boolean);
    if (gone) all.splice(all.indexOf(obj), 1);
    return { ...base, obj, got, all: !!ev.all, gone };
  }
  if (ev.op === 'move') {
    if (obj.kind !== BOX || !(ev.i in obj.slots) || !(ev.to in obj.slots) || !moveCell(obj.slots, ev.i, obj.slots, ev.to)) return null;
    return { ...base, obj };
  }
  if (ev.op === 'bed') {
    if (obj.kind !== BED || obj.by !== me) return null;
    const name = typeof ev.name === 'string' ? ev.name.trim().replace(/\s+/g, ' ').slice(0, 28) : '';
    if (name) obj.name = name;
    if (Number.isFinite(ev.until)) obj.until = ev.until;
    return { ...base, obj };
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
