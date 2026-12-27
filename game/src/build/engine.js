// Движок стройки «как в Rust»: детали, крепления, прочность, обрушение.
// Без three.js и без DOM — чистые правила. Тот же файл потом возьмёт сервер на Node,
// чтобы проверять стройку тем же кодом, что и телефон (обмануть нельзя).
//
// Идеи (не код) — из открытого rust-base-builder (MIT): крепления вместо общей сетки,
// прочность «от фундамента» ×1 / ×0.9 / ×0.5, ниже 10% ставить нельзя, снос опоры обрушает всё, что на ней держалось.
//
// Деталь: { id, t, g, x, y, z, r, by, at, door?, bars?, lock? }
//   t — вид (fnd, wall, doorway, window, floor, stairs, roof, heart)
//   g — уровень: 1 дерево (так деталь ставится), 2 камень
//   x, z — середина (у стен — середина ребра клетки), y — см. ниже, r — поворот вокруг вертикали (рад)
//   фундамент и пол: y — верх; стены, лестница, крыша, сердце: y — низ
//   door: { open } у проёма с дверью; bars: 1 у окна с решёткой; lock: { auth: [...] } у двери с замком
// Поворот как у three.js (rotation.y): локальный (lx, lz) → мир (lx·cos r + lz·sin r, −lx·sin r + lz·cos r).

export const S = 3;      // клетка, м
export const H = 3;      // этаж (высота стены), м
export const FH = 1;     // видимая толщина фундамента над землёй (ниже — сваи до земли)
export const FL = 0.15;  // толщина пола
export const WT = 0.24;  // толщина стены
export const RH = 1.5;   // подъём ската крыши
export const DOOR_W = 1.2, DOOR_H = 2.2;          // проём
export const WIN_W = 1.0, WIN_Y0 = 1.0, WIN_Y1 = 2.1; // окно
export const REACH = 7;  // как далеко от героя можно строить
export const HEART_R = 25; // круг Сердца лагеря
export const MIN_STAB = 0.1;

export const WOOD = 1, STONE = 2;
export const TIERS = {
  [WOOD]: { id: 'wood', name: 'Дерево', hp: 250 },
  [STONE]: { id: 'stone', name: 'Камень', hp: 500 },
};
// цена детали каждого уровня; фундамент вдвое дороже
const TIER_COST = { [WOOD]: { log: 3 }, [STONE]: { stone: 6 } };
export const PIECES = {
  fnd:     { name: 'Фундамент', icon: '⬛', k: 2 },
  wall:    { name: 'Стена', icon: '▮', k: 1 },
  doorway: { name: 'Дверной проём', icon: '🚪', k: 1 },
  window:  { name: 'Окно', icon: '🪟', k: 1 },
  floor:   { name: 'Пол', icon: '▭', k: 1 },
  stairs:  { name: 'Лестница', icon: '🪜', k: 1 },
  roof:    { name: 'Крыша', icon: '⌂', k: 1 },
  heart:   { name: 'Сердце лагеря', icon: '❤️', cost: { log: 5, stone: 5 } },
};
// не детали, а то, что ставится на деталь
export const ADDONS = {
  door: { name: 'Дверь', icon: '🚪', on: 'doorway', cost: { log: 4 } },
  bars: { name: 'Решётка', icon: '▦', on: 'window', cost: { metal: 4 } },
  lock: { name: 'Замок', icon: '🔒', on: 'door', cost: { metal: 2 } },
};
export const WALLS = new Set(['wall', 'doorway', 'window']);
export const isWall = (t) => WALLS.has(t);

export function cost(t, g = WOOD) {
  const P = PIECES[t];
  if (P.cost) return { ...P.cost };
  const c = TIER_COST[g], out = {};
  for (const id in c) out[id] = c[id] * P.k;
  return out;
}
// ---------- прочность ----------
// Что ломают: саму деталь, а если на ней дверь или решётка — сначала их (они слабее стены)
export const PART_HP = { door: 150, bars: 100, heart: 150 };
export const CALM_MS = 30000; // после удара деталь полминуты нельзя чинить и улучшать
// урон за один удар: дерево берёт только топор, камень — ничто из ручного
const HIT = { wood: { axe: 1.5 }, stone: {} };
export const weakPart = (p) => (p.door ? 'door' : p.bars ? 'bars' : 'body');
export const partMax = (p, part) => part !== 'body' ? PART_HP[part] : p.t === 'heart' ? PART_HP.heart : TIERS[p.g].hp;
// p.hp — остаток прочности частей; нет записи — часть целая
export const partHp = (p, part) => p.hp?.[part] ?? partMax(p, part);
export function hitDamage(p, part, tool) {
  const kind = part !== 'body' || p.t === 'heart' ? 'wood' : TIERS[p.g].id;
  return Object.hasOwn(HIT[kind], tool) ? HIT[kind][tool] : 0;
}
// насколько видны трещины: 0 — целая, 3 — вот-вот сломается
export function cracks(p, part) {
  const k = partHp(p, part) / partMax(p, part);
  return k >= 1 ? 0 : k > 0.66 ? 1 : k > 0.33 ? 2 : 3;
}
// Взрыв в точке at: [{ p, part, dmg }]. Главный удар — в ближайшую стену, дверь или Сердце (под ними пол,
// но дом взрывают не через пол), остальному рядом достаётся понемногу
export function blast(pieces, at, { main, near, r }) {
  const list = pieces.map((p) => ({ p, d: distTo(p, at.x, at.y + 0.3, at.z) })).filter((q) => q.d < r).sort((a, b) => a.d - b.d);
  const top = list.find((q) => q.d < 1.6 && (isWall(q.p.t) || q.p.t === 'heart')) || list.find((q) => q.d < 1.6);
  return list.map((q) => ({ p: q.p, part: weakPart(q.p), dmg: q === top ? main : near * (1 - q.d / r) }));
}
// Чинить — половина цены за потерянную долю прочности, не меньше одной штуки
export function repairCost(p) {
  const out = {};
  for (const part in p.hp || {}) {
    const price = part === 'body' ? cost(p.t, p.g) : ADDONS[part].cost, lost = 1 - partHp(p, part) / partMax(p, part);
    for (const id in price) out[id] = (out[id] || 0) + Math.max(1, Math.ceil(price[id] * 0.5 * lost));
  }
  return out;
}
export const calmLeft = (p, now) => (p.hp && p.hitAt ? Math.max(0, p.hitAt + CALM_MS - now) : 0);
// Своё не ломают, а сносят молотком: ты поставил деталь сам или записан в Сердце над ней
export function isOwn(me, p, all) {
  return p.by === me || !!(p.auth || []).includes(me) || all.some((q) => q.t === 'heart' && (q.auth || []).includes(me) && Math.hypot(q.x - p.x, q.z - p.z) < HEART_R);
}

// при сносе возвращается половина (вниз), у сердца — тоже
export function refund(p) {
  const c = cost(p.t, p.g), out = {};
  for (const id in c) { const n = Math.floor(c[id] / 2); if (n > 0) out[id] = n; }
  if (p.door) for (const id in ADDONS.door.cost) out[id] = (out[id] || 0) + Math.floor(ADDONS.door.cost[id] / 2);
  return out;
}

// ---------- геометрия ----------
export const rot = (lx, lz, r) => [lx * Math.cos(r) + lz * Math.sin(r), -lx * Math.sin(r) + lz * Math.cos(r)];
const near = (a, b, e = 0.15) => Math.abs(a - b) < e;
const samePos = (ax, az, bx, bz, e = 0.2) => (ax - bx) ** 2 + (az - bz) ** 2 < e * e;
const isCell = (t) => t === 'fnd' || t === 'floor';
// уровень, на котором стоит то, что на детали: верх фундамента и пола
const topOf = (p) => (isCell(p.t) ? p.y : p.y + H);
// середины четырёх рёбер клетки и поворот стены на каждом
export function edges(p) {
  const out = [];
  for (const [lx, lz, dr] of [[0, S / 2, 0], [0, -S / 2, 0], [S / 2, 0, Math.PI / 2], [-S / 2, 0, Math.PI / 2]]) {
    const [dx, dz] = rot(lx, lz, p.r);
    out.push({ x: p.x + dx, z: p.z + dz, r: p.r + dr });
  }
  return out;
}
// две клетки по обе стороны стены
function wallSides(w) {
  const [dx, dz] = rot(0, S / 2, w.r);
  return [{ x: w.x + dx, z: w.z + dz, s: 1 }, { x: w.x - dx, z: w.z - dz, s: -1 }];
}
function cellNeighbors(p) {
  const out = [];
  for (const [lx, lz] of [[S, 0], [-S, 0], [0, S], [0, -S]]) { const [dx, dz] = rot(lx, lz, p.r); out.push({ x: p.x + dx, z: p.z + dz }); }
  return out;
}
const edgeOf = (cell, x, z) => edges(cell).some((e) => samePos(e.x, e.z, x, z));

// Коробка детали для луча и пересечений: середина, полуразмеры (по локальным осям) и поворот
export function bounds(p) {
  switch (p.t) {
    case 'fnd': return { x: p.x, y: p.y - FH / 2, z: p.z, hx: S / 2, hy: FH / 2, hz: S / 2, r: p.r };
    case 'floor': return { x: p.x, y: p.y - FL / 2, z: p.z, hx: S / 2, hy: FL / 2, hz: S / 2, r: p.r };
    case 'stairs': return { x: p.x, y: p.y + H / 2, z: p.z, hx: S / 2 - 0.1, hy: H / 2, hz: S / 2 - 0.1, r: p.r };
    case 'roof': return { x: p.x, y: p.y + RH / 2, z: p.z, hx: S / 2, hy: RH / 2 + 0.1, hz: S / 2, r: p.r };
    case 'heart': return { x: p.x, y: p.y + 0.8, z: p.z, hx: 0.45, hy: 0.8, hz: 0.45, r: p.r };
    default: return { x: p.x, y: p.y + H / 2, z: p.z, hx: S / 2, hy: H / 2, hz: WT / 2 + 0.03, r: p.r };
  }
}
// расстояние от точки до детали
export function distTo(p, x, y, z) {
  const b = bounds(p), [lx, lz] = rot(x - b.x, z - b.z, -b.r);
  return Math.hypot(Math.max(0, Math.abs(lx) - b.hx), Math.max(0, Math.abs(y - b.y) - b.hy), Math.max(0, Math.abs(lz) - b.hz));
}
// луч (o + d·t) и повёрнутая коробка: t входа или −1
export function rayBox(o, d, b) {
  const [ox, oz] = rot(o.x - b.x, o.z - b.z, -b.r), [dx, dz] = rot(d.x, d.z, -b.r);
  const O = [ox, o.y - b.y, oz], D = [dx, d.y, dz], E = [b.hx, b.hy, b.hz];
  let t0 = -1e9, t1 = 1e9;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(D[i]) < 1e-9) { if (Math.abs(O[i]) > E[i]) return -1; continue; }
    let a = (-E[i] - O[i]) / D[i], c = (E[i] - O[i]) / D[i];
    if (a > c) [a, c] = [c, a];
    t0 = Math.max(t0, a); t1 = Math.min(t1, c);
    if (t0 > t1) return -1;
  }
  return t1 < 0 ? -1 : Math.max(0, t0);
}

// ---------- прочность ----------
// Кто держит деталь и с каким множителем
function supports(p, all) {
  const out = [];
  if (p.t === 'fnd') return out;
  for (const q of all) {
    if (q === p || q.id === p.id) continue;
    if (isWall(p.t)) {
      // стена на фундаменте ×1, на полу ×1, на стене ниже ×0.9
      if (isCell(q.t) && near(q.y, p.y) && edgeOf(q, p.x, p.z)) out.push([q, 1]);
      else if (isWall(q.t) && near(q.y + H, p.y) && samePos(q.x, q.z, p.x, p.z)) out.push([q, 0.9]);
    } else if (p.t === 'floor' || p.t === 'roof') {
      // пол и крыша на стене ×0.9, на соседнем полу (крыше) того же уровня ×0.5
      if (isWall(q.t) && near(q.y + H, p.y) && edgeOf(p, q.x, q.z)) out.push([q, 0.9]);
      else if (q.t === p.t && near(q.y, p.y) && cellNeighbors(p).some((c) => samePos(c.x, c.z, q.x, q.z))) out.push([q, 0.5]);
    } else if (p.t === 'stairs' || p.t === 'heart') {
      if (isCell(q.t) && near(q.y, p.y) && inCell(q, p.x, p.z)) out.push([q, 1]);
    }
  }
  return out;
}
function inCell(c, x, z, pad = 0) {
  const [lx, lz] = rot(x - c.x, z - c.z, -c.r);
  return Math.abs(lx) <= S / 2 - pad && Math.abs(lz) <= S / 2 - pad;
}
// Прочность всех деталей: фундамент 100%, остальное — лучший путь к фундаменту
export function stability(all) {
  const st = new Map(), sup = new Map();
  for (const p of all) { st.set(p.id, p.t === 'fnd' ? 1 : 0); if (p.t !== 'fnd') sup.set(p.id, supports(p, all)); }
  for (let it = 0; it < 64; it++) {
    let ch = false;
    for (const p of all) {
      if (p.t === 'fnd') continue;
      let best = 0;
      for (const [q, k] of sup.get(p.id)) best = Math.max(best, st.get(q.id) * k);
      if (best > st.get(p.id) + 1e-9) { st.set(p.id, best); ch = true; }
    }
    if (!ch) break;
  }
  return st;
}
// прочность новой детали, если её поставить (по уже посчитанной прочности остальных)
export function stabilityOf(p, all, st) {
  if (p.t === 'fnd') return 1;
  let best = 0;
  for (const [q, k] of supports(p, all)) best = Math.max(best, (st.get(q.id) || 0) * k);
  return best;
}
// Что рухнет, если убрать детали ids: список деталей с прочностью ниже 10% (без самих ids)
export function collapseAfter(all, ids) {
  const rest = all.filter((p) => !ids.includes(p.id));
  const st = stability(rest);
  return rest.filter((p) => st.get(p.id) < MIN_STAB);
}

// ---------- занятость ----------
// Конфликт новой детали p с уже стоящей q
function clash(p, q) {
  if (isWall(p.t) && isWall(q.t)) return near(p.y, q.y, 0.5) && samePos(p.x, p.z, q.x, q.z);
  if (isWall(p.t) || isWall(q.t)) return false;
  if (p.t === 'heart' || q.t === 'heart') {
    const h = p.t === 'heart' ? p : q, o = h === p ? q : p;
    if (o.t === 'heart') return samePos(p.x, p.z, q.x, q.z, 1) && near(p.y, q.y, 1);
    if (o.t === 'stairs') return near(o.y, h.y) && inCell(o, h.x, h.z);
    return false;
  }
  // клетки: фундамент, пол, крыша — поверхность на высоте y; лестница занимает клетку от y до y + H
  if (p.t === 'fnd' && q.t === 'fnd') {
    // свободный фундамент не должен залезать на соседний (поворот любой): по расстоянию между серединами
    return Math.hypot(p.x - q.x, p.z - q.z) < S * 0.95 && Math.abs(p.y - q.y) < 3;
  }
  if (!samePos(p.x, p.z, q.x, q.z, 0.5)) return false;
  if (p.t === 'stairs' && q.t === 'stairs') return near(p.y, q.y, 0.5);
  if (p.t === 'stairs' || q.t === 'stairs') {
    const st = p.t === 'stairs' ? p : q, o = st === p ? q : p;
    return o.y > st.y + 0.1 && o.y < st.y + H + 0.5;
  }
  return near(p.y, q.y, 0.5);
}
export function occupied(p, all) { return all.find((q) => clash(p, q)) || null; }

// ---------- куда встанет деталь ----------
// Все возможные места для детали вида t от стоящих рядом деталей. rotK — сколько раз нажали «повернуть».
export function sockets(t, all, rotK = 0) {
  const out = [], spin = (rotK % 4) * Math.PI / 2;
  for (const q of all) {
    if (t === 'fnd' && q.t === 'fnd')
      for (const c of cellNeighbors(q)) out.push({ t, x: c.x, y: q.y, z: c.z, r: q.r, on: q });
    if (isWall(t)) {
      if (isCell(q.t)) for (const e of edges(q)) out.push({ t, x: e.x, y: q.y, z: e.z, r: e.r, on: q });
      if (isWall(q.t)) out.push({ t, x: q.x, y: q.y + H, z: q.z, r: q.r, on: q });
    }
    if (t === 'floor') {
      if (isWall(q.t)) for (const c of wallSides(q)) out.push({ t, x: c.x, y: q.y + H, z: c.z, r: q.r, on: q });
      if (q.t === 'floor') for (const c of cellNeighbors(q)) out.push({ t, x: c.x, y: q.y, z: c.z, r: q.r, on: q });
    }
    if (t === 'roof' && isWall(q.t))
      // скат поднимается от стены внутрь клетки; «повернуть» — на 90°
      for (const c of wallSides(q)) out.push({ t, x: c.x, y: q.y + H, z: c.z, r: q.r + (c.s > 0 ? 0 : Math.PI) + spin, on: q });
    if (t === 'roof' && q.t === 'roof')
      for (const c of cellNeighbors(q)) out.push({ t, x: c.x, y: q.y, z: c.z, r: q.r + spin, on: q });
    if ((t === 'stairs' || t === 'heart') && isCell(q.t))
      out.push({ t, x: q.x, y: q.y, z: q.z, r: q.r + spin, on: q });
  }
  return out;
}

// Проверка места. env — то, чего движок сам не знает:
//   ground(x, z) → высота земли; blocked(piece) → строка-причина (дерево, камень, герой) или '';
//   zone(x, z, y) → строка-причина, если тут строить нельзя; me — кто строит.
// Возвращает '' (можно) или причину простыми словами.
export function check(p, all, st, env) {
  if (env.zone) {
    const b = bounds(p);
    for (const u of [-b.hx,0,b.hx]) for (const v of [-b.hz,0,b.hz]) {
      const [dx,dz] = rot(u,v,p.r), why = env.zone(p.x+dx,p.z+dz,p.y);
      if (why) return why;
    }
  }
  if (!privileged(env.me, p.x, p.z, all)) return 'Рядом чужое Сердце лагеря';
  if (p.t === 'heart' && all.some((q) => q.t === 'heart' && Math.hypot(q.x - p.x, q.z - p.z) < HEART_R * 2 && !(q.auth || []).includes(env.me)))
    return 'Слишком близко к чужому Сердцу';
  if (p.t === 'heart' && all.some((q) => q.t === 'heart' && Math.hypot(q.x - p.x, q.z - p.z) < HEART_R))
    return 'Одно Сердце на лагерь: другое уже рядом';
  if (occupied(p, all)) return 'Место занято';
  if (p.t === 'fnd') {
    const g = groundRange(p, env.ground);
    if (p.y < g.max - 0.6) return 'Фундамент уходит в землю';
    if (p.y > g.min + FH + 2.2) return 'Слишком высоко над землёй';
  }
  if (p.t !== 'fnd' && stabilityOf(p, all, st) < MIN_STAB) return 'Нет опоры';
  const b = env.blocked ? env.blocked(p) : '';
  if (b) return b;
  return '';
}
// земля под фундаментом: середина и углы (чуть внутрь)
export function groundRange(p, ground) {
  let min = 1e9, max = -1e9;
  for (const [lx, lz] of [[0, 0], [1.35, 1.35], [-1.35, 1.35], [1.35, -1.35], [-1.35, -1.35], [1.35, 0], [-1.35, 0], [0, 1.35], [0, -1.35]]) {
    const [dx, dz] = rot(lx, lz, p.r), h = ground(p.x + dx, p.z + dz, p.y);
    min = Math.min(min, h); max = Math.max(max, h);
  }
  return { min, max };
}
// Свободный фундамент (не у соседнего): верх чуть выше самой высокой земли под ним
export function freeFoundation(x, z, r, ground) {
  const p = { t: 'fnd', x, y: 0, z, r };
  p.y = groundRange(p, ground).max + 0.45;
  return p;
}

// Можно ли строить в точке: внутри круга чужого Сердца — нельзя. Пустой список ничего не запрещает
export function privileged(me, x, z, all) {
  for (const q of all) if (q.t === 'heart' && q.auth?.length && Math.hypot(q.x - x, q.z - z) < HEART_R && !q.auth.includes(me)) return false;
  return true;
}
// Сердце бота (его номер начинается с «bot:») чужим не открыть
export function canJoinHeart(me, p) { return p.by === me || !String(p.by).startsWith('bot:'); }
export function heartAt(x, z, all) {
  let best = null, bd = HEART_R;
  for (const q of all) if (q.t === 'heart') { const d = Math.hypot(q.x - x, q.z - z); if (d < bd) { bd = d; best = q; } }
  return best;
}
// Открыть дверь: без замка — любой, с замком — только записанные в замок
export function canOpen(me, p) { return !p.door || !p.door.lock || p.door.lock.auth.includes(me); }

// Сохранение одной детали — компактно, как у сервера
export function pack(p) {
  const o = { id: p.id, t: p.t, g: p.g, x: +p.x.toFixed(3), y: +p.y.toFixed(3), z: +p.z.toFixed(3), r: +p.r.toFixed(4), by: p.by, at: p.at };
  if (p.door) o.door = { open: !!p.door.open, ...(p.door.lock ? { lock: { auth: p.door.lock.auth.slice() } } : {}) };
  if (p.bars) o.bars = 1;
  if (p.auth) o.auth = p.auth.slice();
  if (p.hp) { o.hp = { ...p.hp }; o.hitAt = p.hitAt; }
  return o;
}
