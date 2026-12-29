// Обновление поменяло скалы у луча, а дом игрока в горах остался на старой высоте: висит в воздухе или сидит в камне.
// Находим такие дома и переносим каждый целиком на ближайшее ровное место. Поляны и ветки деревьев не менялись.
import { UW, uwGround } from '../underworld.js';
import { limbTop } from '../solids.js';
import { canBuildAt } from './zones.js';
import * as B from './engine.js';

export const ROCKS = 2;   // номер раскладки скал: меняется вместе с формой гор
const top = (x, z) => uwGround(x, z) ?? 1e9;
// Насколько дом не сходится с землёй: up — на сколько поднять, spread — перепад под полом
function seat(floor, dx, dz) {
  let up = -1e9, lo = 1e9, hi = -1e9;
  for (const p of floor) {
    const g = B.groundRange({ ...p, x: p.x + dx, z: p.z + dz }, top);
    up = Math.max(up, g.max + 0.45 - p.y);
    lo = Math.min(lo, g.min - p.y); hi = Math.max(hi, g.max - p.y);
  }
  return { up, spread: hi - lo };
}
// Дома в горах: детали, стоящие вплотную, — один дом
export function hillHouses(pieces) {
  const left = new Set(pieces.filter((p) => p.y < -300 && Math.hypot(p.x - UW.CX, p.z - UW.CZ) > 150)), out = [];
  for (const first of left) {
    const house = [first]; left.delete(first);
    for (const p of house) for (const q of left) if (Math.abs(q.x - p.x) < 4.6 && Math.abs(q.z - p.z) < 4.6 && Math.abs(q.y - p.y) < 4.6) { house.push(q); left.delete(q); }
    out.push(house);
  }
  return out;
}
const LOST = 40;   // дом без Сердца рушится (upkeep.js): уехать из его круга дороже любой ямы под полом
const inRing = (h, p, dx = 0, dz = 0) => Math.hypot(h.x + dx - p.x, h.z + dz - p.z) < B.HEART_R - 1;
// Возвращает переезды: [{ house, by: [dx, dy, dz] }]. Сами детали не трогает.
export function resettle(pieces) {
  const moves = [], went = new Map(), list = [], heartOf = (house) => house.filter((p) => p.t === 'heart');
  for (const house of hillHouses(pieces)) {
    const floor = house.filter((p) => B.isFnd(p.t));
    if (!floor.length || floor.some((p) => limbTop(p.x, p.z, p.y + 1.2, 7.2) !== null)) continue;
    const now = seat(floor, 0, 0);
    if (now.up < 0.5 && now.up > -1.2) continue;   // стоит как надо
    list.push({ house, floor, now });
  }
  // Сначала дома с Сердцем, за ними постройки, которые оно держит
  list.sort((a, b) => heartOf(b.house).length - heartOf(a.house).length);
  const moving = new Set(list.flatMap((m) => m.house)), hearts = pieces.filter((p) => p.t === 'heart');
  for (const { house, floor, now } of list) {
    const own = heartOf(house), stay = pieces.filter((p) => p.t !== 'heart' && !moving.has(p) && own.some((h) => inRing(h, p)));
    const keeper = own.length ? null : hearts.find((h) => floor.some((p) => inRing(h, p))), [hx, hz] = went.get(keeper) || [0, 0];
    const lost = (dx, dz) => stay.some((p) => !own.some((h) => inRing(h, p, dx, dz))) || (keeper && floor.some((p) => !inRing(keeper, { x: p.x + dx, z: p.z + dz }, hx, hz)));
    let best = null;
    for (let r = 0; r <= 48 && !(best && best.cost < r * 0.4); r += 3) for (let a = 0, n = r ? Math.ceil(r * 1.6) : 1; a < n; a++) {
      const dx = r * Math.cos(a / n * 2 * Math.PI), dz = r * Math.sin(a / n * 2 * Math.PI), s = seat(floor, dx, dz);
      if (!(Math.abs(s.up) < 200)) continue;
      const cost = r * 0.4 + Math.max(0, s.spread - 1.5) * 3 + Math.abs(s.up) * 0.25 + (lost(dx, dz) ? LOST : 0);
      if (best && cost >= best.cost) continue;
      if (floor.some((p) => canBuildAt(p.x + dx, p.y + s.up, p.z + dz))) continue;
      best = { cost, by: [dx, s.up, dz] };
    }
    const by = best ? best.by : [0, now.up, 0];
    for (const h of own) went.set(h, [by[0], by[2]]);
    moves.push({ house, by });
  }
  return moves;
}
// Один раз после обновления: переносит дома вместе с вещами внутри. Возвращает, сколько домов переехало.
export function settleOnce(world, store) {
  if (world.shared || +store.get('bezdna.rocks', 0) >= ROCKS) return 0;   // у гостя домами ведает хозяин мира
  store.set('bezdna.rocks', ROCKS);
  const moves = resettle(world.auth.base.pieces);
  let place = null;
  try { place = JSON.parse(store.get('bezdna.place', 'null')); } catch (_) { /* нет места */ }
  for (const { house, by: [dx, dy, dz] } of moves) {
    const inside = (x, y, z) => house.some((p) => Math.abs(p.x - x) < 3 && Math.abs(p.z - z) < 3 && y > p.y - 1.5 && y < p.y + 4);
    for (const o of world.camp.objects) if (inside(o.x, o.y, o.z)) { o.x += dx; o.y += dy; o.z += dz; }
    if (Array.isArray(place) && inside(...place)) store.set('bezdna.place', JSON.stringify([place[0] + dx, place[1] + dy + 0.1, place[2] + dz, place[3]]));
    for (const p of house) { p.x += dx; p.y += dy; p.z += dz; delete p.hang; }
  }
  if (!moves.length) return 0;
  world.auth.save();
  for (const { house } of moves) for (const p of house) world.emit({ type: 'bChanged', piece: B.pack(p) });
  world.emit({ type: 'camp', op: 'moved' });
  return moves.length;
}
