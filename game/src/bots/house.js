// Чертежи домов для ботов: из каких шагов складывается дом. Детали и правила те же, что у игрока (build/engine.js).
// Приёмы — из гайдов Rust: тамбур из двух дверей, Сердце в самой дальней комнате за своей дверью, сундуки отдельно
// от Сердца, соты (пояс пустых клеток) вокруг ядра. Сперва дешёвое укрытие, потом укрепление от ядра наружу.
import * as B from '../build/engine.js';

// map — первый этаж сверху вниз, клетки по 3 м; вход всегда снизу, в клетку A.
//   A — тамбур, B — сундуки, T — Сердце, L — кладовая, S — спальня, W — мастерская
// inner — что стоит между комнатами: «D» — проём с дверью, «#» — стена; не указано — открыто.
// upper — буквы комнат, над которыми есть второй этаж; в кладовой L лестница (hatch — люк). ring — соты вокруг и ещё одна дверь снаружи,
// star — соты из треугольников у наружных стен, gable — крыша поднята на полстены: просторный чердак
const quad = { map: ['BT', 'AL'], inner: { AB: 'D', BT: 'D', LT: 'D', AL: '#' } };
const nook = { map: ['BT', 'A.'], inner: { AB: 'D', BT: 'D' } };
const hall = { map: ['LT', 'BS', 'AW'], inner: { AB: 'D', ST: 'D', LT: 'D', SW: 'D', BL: '#', AW: '#' } };
export const PLANS = {
  den: { map: ['T', 'B', 'A'], inner: { AB: 'D', BT: 'D' } },
  nook, quad, hall,
  post: { ...quad, upper: 'BTAL' },
  manor: { ...hall, upper: 'LTBS' },
  bunker: { ...nook, ring: true },
  fort: { ...quad, ring: true },
  keep: { ...quad, upper: 'BTAL', ring: true },
  cottage: { ...quad, gable: true },
  villa: { ...hall, upper: 'LTBS', hatch: true, gable: true },
  star: { ...quad, star: true },
  // База клана (clan.js): вход в середине, от него три двери — к сундукам с Сердцем и в два крыла, где спят.
  // tall — соты в два этажа и сверху этаж для стрелков, yard — на столько клеток от середины стоит стена двора
  citadel: { map: ['LTS', 'RBW', 'CAD'], inner: { AB: 'D', BT: 'D', AC: 'D', AD: 'D', LT: '#', ST: '#', BR: '#', BW: '#' }, upper: 'LTSRBWCAD', ring: true, tall: true, yard: 5 },
};
// Порядок стройки. Между этапами хозяин копит (bots.js)
export const STAGES = ['строит укрытие', 'меняет стены на камень', 'строит второй этаж', 'строит соты вокруг дома', 'украшает дом', 'обшивает дом железом', 'строит этаж для стрелков', 'строит двор с вышками'];

const has = (list, i, j) => list.some((c) => c[0] === i && c[1] === j);
const SIDES = [[0, 1, 0], [0, -1, 0], [1, 0, Math.PI / 2], [-1, 0, Math.PI / 2]];

// Клетки чертежа: { cells: [[i, j, буква]], size }. mirror — зеркально
export function layout(name, mirror = false) {
  const P = PLANS[name] || PLANS.quad, w = P.map[0].length, d = P.map.length, cells = [];
  P.map.forEach((row, j) => [...row].forEach((c, i) => { if (c !== '.') cells.push([mirror ? w - 1 - i : i, j, c]); }));
  return { P, cells, room: (c) => cells.find((q) => q[2] === c), mi: (w - 1) / 2, mj: (d - 1) / 2, half: [w, d].map((n) => P.yard || (n - 1) / 2 + (P.ring || P.star ? 1 : 0)) };
}
const placer = ({ mi, mj }, at, y) => (t, i, j, dy, dr = 0) => {
  const [dx, dz] = B.rot((i - mi) * B.S, (j - mj) * B.S, at.r);
  return { t, x: at.x + dx, y: y + dy, z: at.z + dz, r: at.r + dr };
};
const edge = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, a[0] === b[0] ? 0 : Math.PI / 2];

// Дорога к сундукам: двери по порядку снаружи внутрь; at — середина проёма, to — где встать за ней.
// out — куда смотрит вход, box — углы комнаты под сундуки, yaw — как они повёрнуты
export function entry(name, at, y, mirror) {
  const L = layout(name, mirror), put = placer(L, at, y), A = L.room('A'), R = L.room('B'), T = L.room('T');
  const pt = (i, j) => { const p = put('', i, j, 0); return [p.x, y, p.z]; };
  const way = [];
  if (L.P.ring) way.push({ gate: true, door: put('doorway', A[0], A[1] + 1.5, 0), to: pt(A[0], A[1] + 1) });
  way.push({ door: put('doorway', A[0], A[1] + 0.5, 0), to: pt(A[0], A[1]) });
  way.push({ door: put('doorway', ...edge(A, R).slice(0, 2), 0, edge(A, R)[2]), to: pt(R[0], R[1] + 0.12) });
  const side = T[0] === R[0] ? 1 : R[0] - T[0];   // у стены напротив двери к Сердцу
  const box = [pt(R[0] + side * 0.27, R[1] - 0.26), pt(R[0] + side * 0.27, R[1] + 0.26)];
  if (L.P.yard) box.push(pt(R[0] - 0.3, R[1] - 0.26), pt(R[0] - 0.3, R[1] + 0.26));   // запасов много: сундуки у обеих стен
  return { way, heart: put('heart', T[0], T[1], 0), out: B.rot(0, 1, at.r), box, yaw: at.r - side * Math.PI / 2, ...(L.P.yard && { court: court(L, at, y) }) };
}
// Двор: gate — ворота (середина проёма, точка внутри и снаружи), up — дорога от ворот на стену, beat — где по ней ходят дозорные
const STAIR = 3;   // клетка стены с лестницей
function court({ P: { yard: n }, mi, mj }, at, y) {
  const pt = (i, j, dy = 0) => { const [x, z] = B.rot(i * B.S, j * B.S, at.r); return [+(at.x + x).toFixed(3), y + dy, +(at.z + z).toFixed(3)]; };
  const top = B.H, m = n - 1, beat = [], side = [n, m, 2, 0, -2, -m];   // круг по стене: через угловые вышки, не дальше девяти метров между точками
  for (let k = 0; k < 4; k++) for (const j of side) { const [i2, j2] = [[n, j], [j, -n], [-n, -j], [-j, n]][k]; beat.push(pt(i2, j2, top)); }
  beat.unshift(pt(m, n, top)); beat.length -= 2;   // последние две точки уже над лестницей
  return {
    half: (n + 0.5) * B.S, gate: { at: pt(0, n + 0.5), mid: pt(0, n), inn: pt(0, n - 1.35), out: pt(0, n + 1.35) },
    up: [pt(0, n), pt(STAIR - 1, n), pt(STAIR - 0.5, n), pt(STAIR + 0.5, n, top), pt(m, n, top)],
beat,
  };
}

// Шаги постройки: { p: деталь } — поставить, { on, what } — дверь, решётка или замок на деталь в этом месте,
// { on, g } — улучшить. at — середина дома { x, z, r }, y — верх фундаментов, stage — номер этапа из STAGES.
// tier: 1 — оставить доски, 2 — камень (кроме крыши), 3 — ещё и железо на комнаты с Сердцем и сундуками. flaw — ошибка хозяина: номер стены, которую
// он забыл укрепить камнем (слабое место дома)
export function houseSteps(name, at, y, { tier = 1, lock = false, bars = false, flaw = -1, mirror = false } = {}) {
  const L = layout(name, mirror), { P, cells, room } = L, put = placer(L, at, y), steps = [];
  const add = (stage, ...list) => { for (const s of list) steps.push({ ...s, stage }); };
  const A = room('A'), T = room('T'), stair = P.upper && room('L');
  // стены комнаты c: наружные и к соседям; каждая попадает в список один раз, начиная от Сердца
  const order = 'TBLSAWRCD', rooms = [...cells].sort((p, q) => order.indexOf(p[2]) - order.indexOf(q[2]));
  const low = [], core = [], rim = [], seen = new Set();   // core — стены Сердца и сундуков, rim — наружные: [клетка, сторона, стена]
  for (const c of rooms) for (const [a, b] of SIDES) {
    const n = cells.find((q) => q[0] === c[0] + a && q[1] === c[1] + b), e = edge(c, n || [c[0] + a, c[1] + b]), k = e.join();
    if (seen.has(k)) continue;
    seen.add(k);
    const what = n ? P.inner[[c[2], n[2]].sort().join('')] : c === A && b === 1 ? 'D' : '#';
    if (!what) continue;
    const w = put(what === 'D' ? 'doorway' : 'wall', e[0], e[1], 0, e[2]);
    low.push(w);
    if ('TB'.includes(c[2]) || (n && 'TB'.includes(n[2]))) core.push(w);
    if (!n) rim.push([c, [a, b], w]);
  }
  const frame = rooms.map(([i, j]) => put('fnd', i, j, 0)), doors = low.filter((p) => p.t === 'doorway');
  // двускатная крыша над парой клеток в глубину, над остальными — плоская
  const cover = (list, dy) => list.map(([i, j]) => has(list, i, j + 1) && !has(list, i, j - 1) && !has(list, i, j + 2) ? put('roof', i, j, dy)
    : has(list, i, j - 1) && !has(list, i, j + 1) && !has(list, i, j - 2) ? put('roof', i, j, dy, Math.PI) : put('floor', i, j, dy));
  // полстены под поднятой крышей: по краю клеток list на высоте dy
  const raise = (list, dy) => list.flatMap(([i, j]) => SIDES.filter(([a, b]) => !has(list, i + a, j + b)).map(([a, b, r]) => put('half', i + a / 2, j + b / 2, dy, r)));
  const roof = (list, dy) => (P.gable ? [...raise(list, dy), ...cover(list, dy + B.H / 2)] : cover(list, dy));
  const lid = P.upper || P.ring ? rooms.filter((c) => c !== stair).map(([i, j]) => put('floor', i, j, B.H)) : roof(rooms, B.H);
  // вход последним из дверей в списке, а ставим его первым
  const front = entry(name, at, y, mirror).way.at(-2).door, first = findPiece(doors, front);
  add(0, ...[...frame, ...low].map((p) => ({ p })), { on: first, what: 'door' }, { p: put('heart', T[0], T[1], 0) });
  add(0, ...lid.map((p) => ({ p })), ...doors.filter((p) => p !== first).map((on) => ({ on, what: 'door' })));
  if (lock) add(1, ...doors.map((on) => ({ on, what: 'lock' })));   // замки железные: на них металл копят уже под крышей
  const stone = (stage, list) => {
    const w = list.filter((p) => p.t === 'wall'), weak = flaw >= 0 && w.length ? w[flaw % w.length] : null;
    if (tier > 1) add(stage, ...list.filter((p) => p !== weak && (B.isCell(p.t) || B.isWall(p.t))).map((on) => ({ on, g: 2 })));
  };
  stone(1, [...low, ...frame, ...lid]);
  const rails = [];
  if (P.upper) {
    const up = rooms.filter((c) => P.upper.includes(c[2])), walls = [];
    for (const [i, j] of up) for (const [a, b, r] of SIDES) if (!has(up, i + a, j + b)) walls.push(put(walls.length % 3 === 1 ? 'window' : 'wall', i + a / 2, j + b / 2, B.H, r));
    const top = roof(P.tall ? up.filter((c) => c[2] !== 'S') : up, B.H * 2), all = [P.hatch ? put('hatch', stair[0], stair[1], B.H) : P.tall ? put('ustairs', stair[0], stair[1], 0, Math.PI) : put('stairs', stair[0], stair[1], 0), ...walls, ...top];
    add(2, ...all.map((p) => ({ p })));
    if (bars) add(2, ...walls.filter((p) => p.t === 'window').map((on) => ({ on, what: 'bars' })));
    stone(2, [...walls, ...top]);
    // терраса — клетки без второго этажа: по краю перила
    if (!P.ring) rails.push(...cells.filter((c) => !up.includes(c)).flatMap(([i, j]) => SIDES.filter(([a, b]) => !has(cells, i + a, j + b)).map(([a, b, r]) => put('low', i + a / 2, j + b / 2, B.H, r))));
  }
  if (P.ring) {
    const belt = [], outer = [], inner = [], done = new Set();
    for (const [i, j] of cells) for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++)
      if (!has(cells, i + a, j + b) && !has(belt, i + a, j + b)) belt.push([i + a, j + b]);
    for (const [i, j] of belt) for (const [a, b, r] of SIDES) {
      const k = (i + a / 2) + ',' + (j + b / 2);
      if (has(cells, i + a, j + b) || done.has(k)) continue;   // эта стена уже стоит — стена дома
      done.add(k);
      // второй тамбур — клетка перед входом
      const gate = i === A[0] && j === A[1] + 1 && b === 1;
      (has(belt, i + a, j + b) ? inner : outer).push(put(gate ? 'doorway' : 'wall', i + a / 2, j + b / 2, 0, r));
    }
    const base = belt.map(([i, j]) => put('fnd', i, j, 0)), top = belt.map(([i, j]) => put('floor', i, j, B.H)), gate = outer.find((p) => p.t === 'doorway');
    add(3, ...[...base, ...outer].map((p) => ({ p })), { on: gate, what: 'door' }, ...[...inner, ...top].map((p) => ({ p })));
    if (lock) add(3, { on: gate, what: 'lock' });
    stone(3, [...outer, ...base]);
    if (!P.tall) rails.push(...outer.map((p) => ({ ...p, t: 'low', y: p.y + B.H })));   // стрелковая площадка на крыше сот
    else {
      // соты в два этажа, на их крыше площадка с перилами, а посередине деревянный этаж с окнами на все стороны
      const wall = outer.map((p, i) => ({ ...p, t: i % 2 ? 'window' : 'wall', y: y + B.H })), deck = belt.map(([i, j]) => put('floor', i, j, B.H * 2)), S = room('S'), nest = [];
      for (const [i, j] of cells) for (const [a, b, r] of SIDES) if (!has(cells, i + a, j + b)) nest.push(put(b === 1 && i === A[0] ? 'doorway' : 'window', i + a / 2, j + b / 2, B.H * 2, r));
      const mid = cells.filter((c) => c[1] === A[1] - 1), side = mid.filter((c) => c[0] !== A[0]).map(([i, j]) => put('half', i + (i > A[0] ? 0.5 : -0.5), j, B.H * 3, Math.PI / 2));
      const cap = cells.map(([i, j]) => (j === A[1] - 1 ? put('floor', i, j, B.H * 3.5) : put('roof', i, j, B.H * 3, j < A[1] - 1 ? 0 : Math.PI)));
      add(6, ...[...wall, ...deck, put('ustairs', S[0], S[1], B.H, Math.PI), ...nest, ...cap.filter((p) => p.t === 'roof'), ...side, ...cap.filter((p) => p.t === 'floor')].map((p) => ({ p })));
      if (bars) add(6, ...wall.filter((p) => p.t === 'window').map((on) => ({ on, what: 'bars' })));
      stone(6, [...wall, ...deck]);
      rails.push(...outer.map((p) => ({ ...p, t: 'low', y: y + B.H * 2 })));
    }
  }
  if (P.yard) {
    const n = P.yard, rim = [], out = [], arches = [], tower = [], fence = [], corner = (i, j) => Math.abs(i) === n && Math.abs(j) === n, at2 = (t, i, j, dy, r = 0) => put(t, i + L.mi, j + L.mj, dy, r);
    for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) if (Math.max(Math.abs(i), Math.abs(j)) === n) rim.push([i, j]);
    for (const [i, j] of rim) for (const [a, b, r] of SIDES) {
      const far = Math.max(Math.abs(i + a), Math.abs(j + b)), gate = i === 0 && j === n && b === 1;
      if (far > n) { out.push(at2(gate ? 'arch' : 'wall', i + a / 2, j + b / 2, 0, r)); if (!corner(i, j)) fence.push(at2('low', i + a / 2, j + b / 2, B.H, r)); }
      if (far < n && (i + j) % 2 === 0) arches.push(at2('arch', i + a / 2, j + b / 2, 0, r));
      if (corner(i, j)) { tower.push(at2(far > n ? 'window' : 'arch', i + a / 2, j + b / 2, B.H, r)); fence.push(at2('low', i + a / 2, j + b / 2, B.H * 2, r)); }
    }
    const base = rim.map(([i, j]) => at2('fnd', i, j, 0)), walk = rim.filter(([i, j]) => !(i === STAIR && j === n)).map(([i, j]) => at2('floor', i, j, B.H)), gate = out.find((p) => p.t === 'arch');
    add(7, ...base.map((p) => ({ p, rim: true })), { p: at2('steps', 0, n + 1, 0) }, { p: at2('steps', 0, n - 1, 0, Math.PI) }, ...out.map((p) => ({ p })),
      { on: gate, what: 'gate', late: true }, ...(lock ? [{ on: gate, what: 'lock', late: true }] : []));   // железные ворота: ждут изучения и шестерёнок, стройку не держат
    add(7, ...[...arches, ...walk, at2('stairs', STAIR, n, 0, Math.PI / 2), ...tower, ...rim.filter((c) => corner(...c)).map(([i, j]) => at2('floor', i, j, B.H * 2)), ...fence].map((p) => ({ p, walk: true })));
    stone(7, [...out, ...arches, ...walk, ...base]);
  }
  if (P.star) {
    const base = [], walls = [], top = [];
    for (const [c, [a, b], w] of rim) {
      if (c === A && b === 1) continue;   // вход не загораживаем
      const [nx, nz] = B.rot(a, b, at.r), t = { t: 'tfnd', x: w.x + nx * B.TR, y, z: w.z + nz * B.TR, r: Math.atan2(nx, nz) };
      if (B.occupied(t, [...frame, ...base])) continue;
      base.push(t); top.push({ ...t, t: 'tfloor', y: y + B.H });
      for (const e of B.edges(t)) if (!B.edgeOf({ ...w, t: 'fnd', x: w.x - nx * B.S / 2, z: w.z - nz * B.S / 2, r: at.r }, e.x, e.z)) walls.push({ t: 'wall', x: e.x, y, z: e.z, r: e.r });
    }
    add(3, ...[...base, ...walls, ...top].map((p) => ({ p })));
    stone(3, [...walls, ...base]);
  }
  // ступени ко входу: у домов с поясом сот вход дальше, места на поляне может не хватить
  add(4, ...(P.ring ? [] : [put('steps', A[0], A[1] + 1, 0)]).concat(rails).map((p) => ({ p })));
  if (tier > 2) add(5, ...core.map((on) => ({ on, g: B.METAL })));
  return steps;
}
export const stepCost = (s) => s.p ? B.cost(s.p.t) : s.what ? B.ADDONS[s.what].cost : B.cost(s.on.t, s.g);
// та же деталь среди уже стоящих
export const findPiece = (all, p) => all.find((q) => q.t === p.t && Math.abs(q.y - p.y) < 0.3 && Math.hypot(q.x - p.x, q.z - p.z) < 0.3);
// сделан ли шаг (дом мог достроиться раньше или пострадать)
export function stepDone(all, s) {
  const q = findPiece(all, s.p || s.on);
  if (s.p) return !!q;
  if (!q) return false;
  return s.what === 'lock' ? !!q.door?.lock : s.what === 'gate' ? !!q.door : s.what ? !!q[s.what] : q.g >= s.g;
}
