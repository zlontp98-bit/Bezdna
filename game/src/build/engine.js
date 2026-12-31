// Движок стройки «как в Rust»: детали, крепления, прочность, обрушение.
// Без three.js и без DOM — чистые правила. Тот же файл потом возьмёт сервер на Node,
// чтобы проверять стройку тем же кодом, что и телефон (обмануть нельзя).
//
// Идеи (не код) — из открытого rust-base-builder (MIT): крепления вместо общей сетки,
// прочность «от фундамента» ×1 / ×0.9 / ×0.5, ниже 10% ставить нельзя, снос опоры обрушает всё, что на ней держалось.
//
// Деталь: { id, t, g, x, y, z, r, by, at, door?, bars?, lock? }
//   t — вид, список в PIECES (фундаменты, стены, полы, лестницы, крыши, heart)
//   g — уровень: 1 дерево (так деталь ставится), 2 камень, 3 железо
//   x, z — середина (у стен — середина ребра клетки), y — см. ниже, r — поворот вокруг вертикали (рад)
//   фундамент и пол: y — верх; стены, лестница, крыша, сердце: y — низ
//   door: { open } у проёма с дверью и у люка (крышка); bars: 1 у окна с решёткой; lock: { auth: [...] } у двери с замком
// Поворот как у three.js (rotation.y): локальный (lx, lz) → мир (lx·cos r + lz·sin r, −lx·sin r + lz·cos r).

export const S = 3;      // клетка, м
export const H = 3;      // этаж (высота стены), м
export const FH = 1;     // видимая толщина фундамента над землёй (ниже — сваи до земли)
export const FL = 0.15;  // толщина пола
export const WT = 0.24;  // толщина стены
export const RH = 1.5;   // подъём ската крыши: ровно полстены, поэтому полстены закрывают бок под следующим скатом
export const TH = 1.1;   // высота треугольного шатра
export const TR = S / (2 * Math.sqrt(3)); // у треугольника со стороной S — от середины до ребра
export const DOOR_W = 1.2, DOOR_H = 2.2;          // проём
export const ARCH_W = 2.3, ARCH_H = 2.5;          // арка: широкий проход
export const WIN_W = 1.0, WIN_Y0 = 1.0, WIN_Y1 = 2.1; // окно
export const REACH = 7;  // как далеко от героя можно строить
export const HEART_R = 25; // круг Сердца лагеря
export const MIN_STAB = 0.1;

export const WOOD = 1, STONE = 2, METAL = 3;
export const TIERS = {
  [WOOD]: { id: 'wood', name: 'Дерево', hp: 250 },
  [STONE]: { id: 'stone', name: 'Камень', hp: 500 },
  [METAL]: { id: 'metal', name: 'Железо', hp: 1000 },   // четыре заряда, как листовой металл в Rust
};
// цена детали каждого уровня; фундамент вдвое дороже
const TIER_COST = { [WOOD]: { log: 3 }, [STONE]: { stone: 6 }, [METAL]: { metal: 5 } };
export const PIECES = {
  fnd:     { name: 'Фундамент', icon: '⬛', k: 2 },
  tfnd:    { name: 'Треугольный фундамент', icon: '🔺', k: 1 },
  steps:   { name: 'Ступени', icon: '🪜', k: 1 },
  wall:    { name: 'Стена', icon: '▮', k: 1 },
  doorway: { name: 'Дверной проём', icon: '🚪', k: 1 },
  window:  { name: 'Окно', icon: '🪟', k: 1 },
  arch:    { name: 'Арка', icon: '∩', k: 1 },
  half:    { name: 'Полстены', icon: '▬', k: 1 },
  low:     { name: 'Перила', icon: '╫', k: 1 },
  floor:   { name: 'Пол', icon: '▭', k: 1 },
  tfloor:  { name: 'Треугольный пол', icon: '△', k: 1 },
  hatch:   { name: 'Люк с лестницей', icon: '🪜', k: 2 },
  stairs:  { name: 'Лестница', icon: '🪜', k: 1 },
  ustairs: { name: 'Угловая лестница', icon: '🪜', k: 1 },
  spiral:  { name: 'Винтовая лестница', icon: '🌀', k: 1 },
  roof:    { name: 'Крыша', icon: '⌂', k: 1 },
  troof:   { name: 'Шатёр', icon: '⛺', k: 1 },
  heart:   { name: 'Сердце лагеря', icon: '❤️', cost: { log: 5, stone: 5 } },
};
// не детали, а то, что ставится на деталь
export const ADDONS = {
  door: { name: 'Дверь', icon: '🚪', on: ['doorway', 'hatch'], cost: { log: 4 } },
  gate: { name: 'Ворота', icon: '🚧', on: ['arch'], cost: { metal: 12, gear: 2 } },   // лежат в p.door, как дверь: замок и открывание те же
  bars: { name: 'Решётка', icon: '▦', on: ['window'], cost: { metal: 4 } },
  lock: { name: 'Замок', icon: '🔒', cost: { metal: 2 } },
};
export const addonFits = (id, p) => (id === 'lock' ? !!p.door && !p.door.lock : ADDONS[id].on.includes(p.t) && !(id === 'gate' ? p.door : p[id]));
export const isGate = (p) => p.t === 'arch' && !!p.door;                          // железные ворота: поднимаются вверх
export const addonOf = (p, part) => ADDONS[part === 'door' && isGate(p) ? 'gate' : part];
export const WALLS = new Set(['wall', 'doorway', 'window', 'arch', 'half', 'low']);
export const isWall = (t) => WALLS.has(t);
export const isFnd = (t) => t === 'fnd' || t === 'tfnd';
export const isFloor = (t) => t === 'floor' || t === 'tfloor' || t === 'hatch';
export const isRoof = (t) => t === 'roof' || t === 'troof';
export const isStairs = (t) => t === 'stairs' || t === 'ustairs' || t === 'spiral';
export const isTri = (t) => t === 'tfnd' || t === 'tfloor' || t === 'troof';
export const isCell = (t) => isFnd(t) || isFloor(t);
export const heightOf = (t) => (t === 'half' ? H / 2 : t === 'low' ? 1.1 : H);   // у стен
const bears = (t) => isWall(t) && t !== 'low';                                   // на что можно ставить выше

export function cost(t, g = WOOD) {
  const P = PIECES[t];
  if (P.cost) return { ...P.cost };
  const c = TIER_COST[g], out = {};
  for (const id in c) out[id] = c[id] * P.k;
  return out;
}
// ---------- прочность ----------
// Что ломают: саму деталь, а если на ней дверь или решётка — сначала их (они слабее стены)
export const PART_HP = { door: 150, gate: 750, bars: 100, heart: 150 };
export const CALM_MS = 30000; // после удара деталь полминуты нельзя чинить и улучшать
// урон за один удар: дерево берёт только топор, камень и железо — ничто из ручного
const HIT = { wood: { axe: 1.5 }, stone: {}, metal: {} };
export const weakPart = (p) => (p.door ? 'door' : p.bars ? 'bars' : 'body');
export const partMax = (p, part) => part === 'door' && isGate(p) ? PART_HP.gate : part !== 'body' ? PART_HP[part] : p.t === 'heart' ? PART_HP.heart : TIERS[p.g].hp;
// p.hp — остаток прочности частей; нет записи — часть целая
export const partHp = (p, part) => p.hp?.[part] ?? partMax(p, part);
export function hitDamage(p, part, tool) {
  const kind = part === 'door' && isGate(p) ? 'metal' : part !== 'body' || p.t === 'heart' ? 'wood' : TIERS[p.g].id;
  return Object.hasOwn(HIT[kind], tool) ? HIT[kind][tool] : 0;
}
// насколько видны трещины: 0 — целая, 3 — вот-вот сломается
export function cracks(p, part) {
  const k = partHp(p, part) / partMax(p, part);
  return k >= 1 ? 0 : k > 0.66 ? 1 : k > 0.33 ? 2 : 3;
}
// Высота верха пола, люка или крыши в точке (x, z); null — точка мимо детали
export function topAt(p, x, z) {
  if (!isFloor(p.t) && !isRoof(p.t)) return null;
  const e = 0.1, [lx, lz] = rot(x - p.x, z - p.z, -p.r);
  if (isTri(p.t)) {
    const k = Math.min(lz + TR, TR - lz / 2 - Math.abs(lx) * Math.sqrt(3) / 2);   // до ближайшего края
    return k < -e ? null : p.t === 'tfloor' ? p.y : p.y + 0.12 + TH * Math.max(0, k) / TR;
  }
  if (Math.abs(lx) > S / 2 + e || Math.abs(lz) > S / 2 + e) return null;
  return p.t === 'roof' ? p.y + 0.1 + RH * (lz / S + 0.5) : p.y;
}
// На чём лежит заряд, если под ним пол или крыша, а не фундамент и не земля
function under(pieces, at) {
  let best = null, bd = 0.45;
  for (const p of pieces) { const y = topAt(p, at.x, at.z), d = y === null ? 9 : Math.abs(at.y - y); if (d < bd) { bd = d; best = p; } }
  return best;
}
// Взрыв в точке at: [{ p, part, dmg }]. На земле и фундаменте главный удар — в ближайшую стену, дверь или Сердце.
// На крыше и полу этажа — в то, на чём заряд лежит, если он не приставлен вплотную к стене на том же этаже.
// Остальному рядом достаётся понемногу
export function blast(pieces, at, { main, near, r }) {
  const list = pieces.map((p) => ({ p, d: distTo(p, at.x, at.y + 0.3, at.z) })).filter((q) => q.d < r).sort((a, b) => a.d - b.d);
  const bed = under(pieces, at), wall = (q) => (isWall(q.p.t) || q.p.t === 'heart') && (bed ? q.d < 0.7 && q.p.y + (q.p.t === 'heart' ? 1.6 : heightOf(q.p.t)) > at.y + 0.5 : q.d < 1.6);
  const top = list.find(wall) || list.find((q) => (bed ? q.p === bed : q.d < 1.6));
  return list.map((q) => ({ p: q.p, part: weakPart(q.p), dmg: q === top ? main : near * (1 - q.d / r) }));
}
// Чинить — половина цены за потерянную долю прочности, не меньше одной штуки
export function repairCost(p) {
  const out = {};
  for (const part in p.hp || {}) {
    const price = part === 'body' ? cost(p.t, p.g) : addonOf(p, part).cost, lost = 1 - partHp(p, part) / partMax(p, part);
    for (const id in price) out[id] = (out[id] || 0) + Math.max(1, Math.ceil(price[id] * 0.5 * lost));
  }
  return out;
}
export const calmLeft = (p, now) => (p.hp && p.hitAt ? Math.max(0, p.hitAt + CALM_MS - now) : 0);
// Своё не ломают, а сносят молотком: ты поставил деталь сам или записан в Сердце над ней
export function isOwn(me, p, all) {
  return p.by === me || !!(p.auth || []).includes(me) || all.some((q) => q.t === 'heart' && (q.auth || []).includes(me) && Math.hypot(q.x - p.x, q.z - p.z) < HEART_R);
}

// Снёс сам: половина материала, а готовые вещи (Сердце, дверь, решётка, замок) — обратно в сумку целиком.
// Крышка люка — часть люка, отдельно не возвращается
export function refund(p) {
  if (p.t === 'heart') return { heart: 1 };
  const c = cost(p.t, p.g), out = {};
  for (const id in c) { const n = Math.floor(c[id] / 2); if (n > 0) out[id] = n; }
  if (p.door && p.t === 'doorway') out.door = 1;
  if (isGate(p)) out.gate = 1;
  if (p.door?.lock) out.lock = 1;
  if (p.bars) out.bars = 1;
  return out;
}

// ---------- геометрия ----------
export const rot = (lx, lz, r) => [lx * Math.cos(r) + lz * Math.sin(r), -lx * Math.sin(r) + lz * Math.cos(r)];
const near = (a, b, e = 0.15) => Math.abs(a - b) < e;
const samePos = (ax, az, bx, bz, e = 0.2) => (ax - bx) ** 2 + (az - bz) ** 2 < e * e;
// Рёбра клетки: середина, поворот стены на ребре и наружу (nx, nz). Треугольник: ребро 0 — со стороны −z, вершина — +z
const Q = Math.PI / 2;
const RING4 = [[0, S / 2, 0], [0, -S / 2, 0], [S / 2, 0, Q], [-S / 2, 0, Q]];
const RING3 = [[0, -TR, 0], [S / 4, TR / 2, Math.PI / 3], [-S / 4, TR / 2, -Math.PI / 3]];
const edgeMemo = new WeakMap();   // деталь не двигается, а рёбра нужны на каждой проверке опоры
export function edges(p) {
  let out = edgeMemo.get(p);
  if (out && out.x === p.x && out.z === p.z && out.r === p.r) return out;
  out = (isTri(p.t) ? RING3 : RING4).map(([lx, lz, dr]) => {
    const [dx, dz] = rot(lx, lz, p.r), l = Math.hypot(dx, dz);
    return { x: p.x + dx, z: p.z + dz, r: p.r + dr, nx: dx / l, nz: dz / l };
  });
  out.x = p.x; out.z = p.z; out.r = p.r;
  edgeMemo.set(p, out);
  return out;
}
// углы детали на плане; pad — насколько подвинуть внутрь
export function corners(p, pad = 0) {
  const k = 1 - pad / (isTri(p.t) ? TR : S / 2), h = S / 2;
  return (isTri(p.t) ? [[-h, -TR], [h, -TR], [0, 2 * TR]] : [[-h, -h], [h, -h], [h, h], [-h, h]]).map(([x, z]) => { const [dx, dz] = rot(x * k, z * k, p.r); return [p.x + dx, p.z + dz]; });
}
// клетка за ребром e; r — поворот, если у квадрата он должен быть как у соседа
const beyond = (e, tri, r = Math.atan2(e.nx, e.nz)) => { const d = tri ? TR : S / 2; return { x: e.x + e.nx * d, z: e.z + e.nz * d, r: tri ? Math.atan2(e.nx, e.nz) : r }; };
// по обе стороны стены
const sidesOf = (w) => [1, -1].map((s) => { const [nx, nz] = rot(0, s, w.r); return { x: w.x, z: w.z, nx, nz, s }; });
export const edgeOf = (cell, x, z) => edges(cell).some((e) => samePos(e.x, e.z, x, z));
const touch = (a, b) => edges(a).some((e) => edgeOf(b, e.x, e.z));   // общее ребро
// налезают ли две детали друг на друга на плане (касаться можно)
function overlap(a, b) {
  if (Math.abs(a.x - b.x) > S * 1.5 || Math.abs(a.z - b.z) > S * 1.5) return false;
  const A = corners(a, 0.08), C = corners(b, 0.08);
  for (const P of [A, C]) for (let i = 0; i < P.length; i++) {
    const [x0, z0] = P[i], [x1, z1] = P[(i + 1) % P.length], nx = z1 - z0, nz = x0 - x1;
    const f = (list) => { const v = list.map(([x, z]) => x * nx + z * nz); return [Math.min(...v), Math.max(...v)]; };
    const [a0, a1] = f(A), [c0, c1] = f(C);
    if (a1 <= c0 || c1 <= a0) return false;
  }
  return true;
}

// Коробка детали для луча и пересечений: середина, полуразмеры (по локальным осям) и поворот
export function bounds(p) {
  const y = isWall(p.t) ? heightOf(p.t) / 2 : 0, box = (dy, hy, hx = S / 2, hz = S / 2) => ({ x: p.x, y: p.y + dy, z: p.z, hx, hy, hz, r: p.r });
  if (isTri(p.t)) {   // треугольник — в прямоугольнике, его середина смещена к вершине
    const [dx, dz] = rot(0, TR / 2, p.r), [dy, hy] = p.t === 'tfnd' ? [-FH / 2, FH / 2] : p.t === 'tfloor' ? [-FL / 2, FL / 2] : [TH / 2, TH / 2 + 0.1];
    return { ...box(dy, hy, S / 2, TR * 1.5), x: p.x + dx, z: p.z + dz };
  }
  switch (p.t) {
    case 'fnd': return box(-FH / 2, FH / 2);
    case 'steps': return box(-FH / 2, FH / 2, S / 2 - 0.2);
    case 'floor': case 'hatch': return box(-FL / 2, FL / 2);
    case 'stairs': case 'ustairs': case 'spiral': return box(H / 2, H / 2, S / 2 - 0.1, S / 2 - 0.1);
    case 'roof': return box(RH / 2, RH / 2 + 0.1);
    case 'heart': return box(0.8, 0.8, 0.45, 0.45);
    default: return box(y, y, S / 2, WT / 2 + 0.03);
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
  if (isFnd(p.t)) { if (p.hang) for (const q of all) if (props(q, p)) out.push([q, 0.9]); return out; }
  for (const q of all) {
    if (q === p || q.id === p.id || Math.abs(q.x - p.x) > S * 1.2 || Math.abs(q.z - p.z) > S * 1.2) continue;
    const onWall = bears(q.t) && near(q.y + heightOf(q.t), p.y);
    if (isWall(p.t)) {
      // стена на фундаменте ×1, на полу ×1, на стене ниже ×0.9
      if (isCell(q.t) && near(q.y, p.y) && edgeOf(q, p.x, p.z)) out.push([q, 1]);
      else if (onWall && samePos(q.x, q.z, p.x, p.z)) out.push([q, 0.9]);
    } else if (isFloor(p.t) || isRoof(p.t)) {
      // пол и крыша на стене ×0.9, на соседнем полу (крыше) того же уровня ×0.5, скат на верхнем крае ската ниже ×0.5
      if (onWall && edgeOf(p, q.x, q.z)) out.push([q, 0.9]);
      else if (near(q.y, p.y) && (isFloor(p.t) ? isFloor(q.t) : isRoof(q.t)) && touch(p, q)) out.push([q, 0.5]);
      else if (p.t === 'roof' && q.t === 'roof' && near(q.y + RH, p.y) && onRidge(q, p)) out.push([q, 0.5]);
    } else if (p.t === 'steps') {
      const [dx, dz] = rot(0, -S / 2, p.r);
      if (isFnd(q.t) && near(q.y, p.y) && edgeOf(q, p.x + dx, p.z + dz)) out.push([q, 1]);
    } else if (isCell(q.t) && near(q.y, p.y) && inCell(q, p.x, p.z) && !(isStairs(p.t) && isTri(q.t))) out.push([q, 1]);
  }
  return out;
}
// скат p продолжает скат q вверх
const onRidge = (q, p) => { const [dx, dz] = rot(0, S, q.r); return samePos(q.x + dx, q.z + dz, p.x, p.z); };
export function inCell(c, x, z) {
  return edges(c).every((e) => (x - e.x) * e.nx + (z - e.z) * e.nz <= 1e-6);
}
const stands = (p) => isFnd(p.t) && !p.hang;   // у свисающего фундамента своей опоры нет
// Прочность всех деталей: фундамент 100%, остальное — лучший путь к фундаменту
export function stability(all) {
  const st = new Map(), sup = new Map();
  for (const p of all) { st.set(p.id, stands(p) ? 1 : 0); if (!stands(p)) sup.set(p.id, supports(p, all)); }
  for (let it = 0; it < 64; it++) {
    let ch = false;
    for (const p of all) {
      if (stands(p)) continue;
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
  if (isFnd(p.t)) return 1;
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
  if (isWall(p.t) && isWall(q.t)) return samePos(p.x, p.z, q.x, q.z) && p.y < q.y + heightOf(q.t) - 0.3 && q.y < p.y + heightOf(p.t) - 0.3;
  if (isWall(p.t) || isWall(q.t)) return false;
  if (p.t === 'heart' || q.t === 'heart') {
    const h = p.t === 'heart' ? p : q, o = h === p ? q : p;
    if (o.t === 'heart') return samePos(p.x, p.z, q.x, q.z, 1) && near(p.y, q.y, 1);
    if (isStairs(o.t)) return near(o.y, h.y) && inCell(o, h.x, h.z);
    return o.t === 'hatch' && near(o.y - H, h.y, 0.5) && inCell(o, h.x, h.z);   // под люком спускается лестница
  }
  if (isStairs(p.t) && isStairs(q.t)) return samePos(p.x, p.z, q.x, q.z, 0.5) && near(p.y, q.y, 0.5);
  if (!overlap(p, q)) return false;
  if (isStairs(p.t) || isStairs(q.t)) {
    // лестница занимает клетку от y до y + H, над ней должно быть открыто
    const st = isStairs(p.t) ? p : q, o = st === p ? q : p;
    return o.y > st.y + 0.1 && o.y < st.y + H + 0.5;
  }
  // свободный фундамент не должен залезать на соседний, поворот любой
  const low = (t) => isFnd(t) || t === 'steps';
  if (low(p.t) && low(q.t)) return Math.abs(p.y - q.y) < 3;
  if (p.t === 'hatch' || q.t === 'hatch') {
    const h = p.t === 'hatch' ? p : q, o = h === p ? q : p;
    if (o.y > h.y - H + 0.3 && o.y < h.y) return true;
  }
  return near(p.y, q.y, 0.5);
}
export function occupied(p, all) { return all.find((q) => clash(p, q)) || null; }

// ---------- куда встанет деталь ----------
// Все возможные места для детали вида t от стоящих рядом деталей. rotK — сколько раз нажали «повернуть».
export function sockets(t, all, rotK = 0) {
  const out = [], spin = (rotK % 4) * Q, tri = isTri(t), add = (q, c, y, r = c.r) => out.push({ t, x: c.x, y, z: c.z, r, on: q });
  for (const q of all) {
    // квадрат к квадрату ставим с тем же поворотом, что у соседа
    const next = () => edges(q).map((e) => beyond(e, tri, isTri(q.t) ? undefined : q.r));
    const top = bears(q.t) ? q.y + heightOf(q.t) : 0;
    if (isFnd(t) && isFnd(q.t)) for (const c of next()) add(q, c, q.y);
    if (t === 'steps' && isFnd(q.t)) for (const e of edges(q)) add(q, beyond(e, false), q.y);
    if (isWall(t)) {
      if (isCell(q.t)) for (const e of edges(q)) add(q, e, q.y);
      if (bears(q.t)) add(q, q, top);
    }
    if (isFloor(t)) {
      const turn = t === 'hatch' ? spin : 0;
      if (bears(q.t)) for (const e of sidesOf(q)) { const c = beyond(e, tri, q.r); add(q, c, top, c.r + turn); }
      if (isFloor(q.t)) for (const c of next()) add(q, c, q.y, c.r + turn);
    }
    if (isRoof(t)) {
      // скат поднимается от стены внутрь клетки; «повернуть» — на 90°. Шатёр одинаков со всех сторон
      if (bears(q.t)) for (const e of sidesOf(q)) { const c = beyond(e, tri); add(q, c, top, c.r + (tri ? 0 : spin)); }
      if (isRoof(q.t)) for (const c of next()) add(q, c, q.y, c.r + (tri ? 0 : spin));
      if (t === 'roof' && q.t === 'roof') { const [dx, dz] = rot(0, S, q.r); add(q, { x: q.x + dx, z: q.z + dz, r: q.r }, q.y + RH, q.r + spin); }
    }
    if ((isStairs(t) && isCell(q.t) && !isTri(q.t)) || (t === 'heart' && isCell(q.t))) add(q, q, q.y, q.r + spin);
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
  if (isFnd(p.t)) {
    const g = groundRange(p, env.ground);
    if (p.y < g.max - 0.6) return 'Фундамент уходит в землю';
    if (leans(p, env.ground) && !all.some((q) => props(q, p))) return 'Нет опоры: нужна земля, скала, ветка или соседний фундамент';
  }
  if (!isFnd(p.t) && stabilityOf(p, all, st) < MIN_STAB) return 'Нет опоры';
  const b = env.blocked ? env.blocked(p) : '';
  if (b) return b;
  return '';
}
// Земля под фундаментом: середина и углы (чуть внутрь). ground(x, z, y) — опора у высоты y (земля, скала или ветка).
// Сваи достают на POST вниз. Где не достают (край скалы, бок ветки), клетка висит: hang; near — сколько точек из девяти
// стоит на опоре не ниже 2 м от верха
export const POST = 5;
const HOLD = 4;
export function groundRange(p, ground) {
  let min = 1e9, max = -1e9, low = 1e9, near = 0;
  for (const [lx, lz] of isTri(p.t) ? [[0, 0], [1.25, -0.7], [-1.25, -0.7], [0, 1.45], [0, -0.7], [0.62, 0.36], [-0.62, 0.36]]
    : [[0, 0], [1.35, 1.35], [-1.35, 1.35], [1.35, -1.35], [-1.35, -1.35], [1.35, 0], [-1.35, 0], [0, 1.35], [0, -1.35]]) {
    const [dx, dz] = rot(lx, lz, p.r), h = ground(p.x + dx, p.z + dz, p.y);
    min = Math.min(min, h); max = Math.max(max, h);
    if (h > p.y - 2) { near++; low = Math.min(low, h); }
  }
  return min >= p.y - POST ? { min, max, near } : { min: near ? low : p.y - 0.6, max, near, hang: true };
}
// фундамент без своей опоры: держится за соседний
export function leans(p, ground) { const g = groundRange(p, ground); return !!g.hang && g.near < HOLD; }
const props = (q, p) => isFnd(q.t) && !q.hang && q.id !== p.id && near(q.y, p.y, 0.05) && Math.abs(q.x - p.x) < S * 1.2 && Math.abs(q.z - p.z) < S * 1.2 && touch(p, q);
// Свободный фундамент (не у соседнего): верх чуть выше самой высокой земли под ним. y — высота, у которой ищем опору
export function freeFoundation(x, z, r, ground, t = 'fnd', y = 0) {
  const p = { t, x, y, z, r };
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
  if (p.hang) o.hang = 1;
  if (p.auth) o.auth = p.auth.slice();
  if (p.hp) { o.hp = { ...p.hp }; o.hitAt = p.hitAt; }
  if (p.rot) o.rot = p.rot;                      // сколько прочности съело время (upkeep.js)
  if (p.stock) o.stock = { ...p.stock };         // запас Сердца
  if (p.pre) o.pre = { ...p.pre };
  return o;
}
