// ЗАЛ И КОЛОДЕЦ НА СПАУНЕРАХ (30.11). Пункты 3, 4, 6 из разбора PEAK, своими руками + наши правила сверху.
// Зал (map=hall): прямоугольники бросают в пол и в стены, сфера — в свод; у каждого своя колода с точным числом видов.
// Колодец (map=well): вертикальная шахта, линия по оси бросает камни НАРУЖУ в стены — получаются полки по кругу.
// После бросков — бот (bot.js): если до верха/дна не дойти или подъём без отдыха длиннее нормы — РЕМОНТ:
// докидываем плиту-полку выше самой высокой достигнутой точки, пока не пройдётся (у PEAK такой проверки нет).
import { rng, n3 } from './fused.js';
import { makeWorld, runSpawner, PRE, POST } from './spawn.js';
import { makeRock } from './rocklib.js';
import { makeBot, audit } from './bot.js';

// ---- нормы (наши правила, см. сообщение 30.11) ----
export const RULES = {
  restEvery: 8,        // подъём без пятачка отдыха — не больше 8 м (жалоба: «негде перевести дух»)
  minRoutes: 2,        // минимум два пути наверх (жалоба: «один верный путь, остальное тупики»)
  traps: 0,            // ни одной ямы, откуда не вылезти (жалоба: «застрял между камнями»)
  catchEvery: 15,      // в колодце: полка-ловушка каждые ≤15 м высоты (жалоба: «упал — и всё сначала»)
};

// ======================= ЗАЛ =======================
const WALL_Z = -18;
function hallBase(x, y, z) {
  const floor = y - ((z < 6 ? (6 - z) * 0.4 : 0) + n3(x / 7, 0.5, z / 7, 31) * 1.3 + x * 0.06);   // склон к стене, чуть кривой
  const back = (z - WALL_Z + x * 0.12) + n3(x / 11, y / 11, 3.3, 7) * 2.2;                           // задняя стена, скошена (не параллельна)
  const left = (x + 25 - z * 0.15) + n3(y / 9, z / 9, 5.5, 4) * 2;                                     // левая и правая — разные
  const right = (21 + z * 0.1 - x) + n3(y / 13, z / 13, 6.5, 5) * 2.5;
  const roof = 50 + n3(x / 10, 1, z / 10, 9) * 4 - Math.hypot(x, z - 4) * 0.35 - y;                    // купол
  return Math.min(floor, back, left, right, roof);
}

export function buildHall(seed = 1, opt = {}) {
  const r = rng(seed * 977 + 13), W = makeWorld(hallBase), idRef = { id: seed * 100000 + 1 }, log = [];
  const start = [0, 0, 24];
  const route = [[[0, 1, 24], [0, 4, 8], 3]];     // коридор от входа до подножия — не заваливать
  const B = { x: [-27, 24], y: [-3, 52], z: [WALL_Z - 5, 30] };
  // 1) пол: сверху вниз, мелочь и средние, на пологом; колода точная
  runSpawner(W, r, { name: 'пол', shape: 'rect', s: { c: [0, 48, 6], u: [1, 0, 0], v: [0, 0, 1], su: 22, sv: 20, dir: [0, -1, 0], jit: 0.15 },
    cards: [{ kind: 'chunk', count: 35, r: [0.6, 1.3] }, { kind: 'wedge', count: 12, r: [1.2, 2.4] }, { kind: 'boulder', count: 16, r: [2.5, 4.5] }, { kind: 'slab', count: 8, r: [2.5, 4] }],
    pre: [PRE.slope(0, 40), PRE.keepOut(route), PRE.spacing(1.1)], post: [POST.supported()], children: { minR: 2.5, rubble: 3 } }, idRef, log);
  // 1б) подножие стен: гиганты 4–7 м, наваливаются на стену и друг на друга (крупные массы как у PEAK)
  runSpawner(W, r, { name: 'подножие', shape: 'rect', s: { c: [-2, 40, WALL_Z + 5], u: [1, 0, 0], v: [0, 0, 1], su: 20, sv: 4, dir: [0, -1, 0], jit: 0.1 },
    cards: [{ kind: 'boulder', count: 7, r: [4, 7] }, { kind: 'slab', count: 4, r: [4, 6] }, { kind: 'overhang', count: 3, r: [4.5, 6.5] }],
    pre: [PRE.spacing(0.9)], pen: [0.2, 0.4], children: { minR: 3, rubble: 4 } }, idRef, log);
  // 2) задняя стена: почти горизонтальные лучи; ПЛИТЫ лежат ровно (наклон 0.15) — это полки; навесы и столбы — вариативность
  const wall = (name, c, u, dir, su, cards) => runSpawner(W, r, { name, shape: 'rect', s: { c, u, v: [0, 1, 0], su, sv: 22, dir, jit: 0.25 }, cards,
    pre: [PRE.slope(55, 115), PRE.height(2, 46), PRE.spacing(1.3)], post: [POST.inBounds(B)], pen: [0.12, 0.3], children: { minR: 3.2, rubble: 2 } }, idRef, log);
  wall('задняя стена', [0, 24, WALL_Z + 14], [1, 0, 0], [0, -0.15, -1], 20, [
    { kind: 'slab', count: 26, r: [2.5, 4.5], tilt: 0.15 }, { kind: 'boulder', count: 14, r: [3, 6] }, { kind: 'overhang', count: 7, r: [4, 6.5] }, { kind: 'pillar', count: 5, r: [3, 5] }, { kind: 'wedge', count: 10, r: [1.5, 2.8] }]);
  wall('левая стена', [-8, 24, 0], [0, 0, 1], [-1, -0.15, 0], 16, [{ kind: 'slab', count: 14, r: [2.5, 4], tilt: 0.15 }, { kind: 'boulder', count: 8, r: [3, 5.5] }, { kind: 'overhang', count: 3, r: [4, 6] }]);
  wall('правая стена', [6, 24, 0], [0, 0, 1], [1, -0.15, 0], 16, [{ kind: 'slab', count: 10, r: [2.5, 4], tilt: 0.15 }, { kind: 'pillar', count: 6, r: [3, 4.5] }, { kind: 'wedge', count: 8, r: [1.5, 2.8] }]);
  // 3) свод: сфера из середины зала, только вверх — навесы и клинья висят с потолка
  runSpawner(W, r, { name: 'свод', shape: 'sphere', s: { c: [0, 26, 0], upOnly: true }, cards: [{ kind: 'overhang', count: 8, r: [3, 5] }, { kind: 'wedge', count: 14, r: [1.5, 3] }, { kind: 'chunk', count: 10, r: [1, 1.8] }],
    pre: [PRE.height(36, 60), PRE.spacing(1.2)], pen: [0.4, 0.6] }, idRef, log);
  const res = repair(W, r, idRef, log, { start, goalY: opt.goalY ?? 38, bounds: B, kind: 'up', noRepair: opt.noRepair });
  return { field: W.field, rocks: W.rocks, boulders: W.rocks, bounds: B, HY: 16, HX: 26, floorH: hFloor, groundH: hFloor, start, log, audit: res,
    lights: [[-12, 14, 12, 0xffc890, 90], [12, 12, 4, 0x9fd8ff, 70], [0, 20, -8, 0xffc890, 110], [-14, 34, -10, 0x9fd8ff, 70]] };
}
const hFloor = (x, z) => (z < 6 ? (6 - z) * 0.4 : 0) + n3(x / 7, 0.5, z / 7, 31) * 1.3 + x * 0.06;

// ======================= КОЛОДЕЦ =======================
const WR = 10, WTOP = 6, WBOT = -54;
function wellR(y, a) { return WR + n3(Math.cos(a) * 2, y / 9, Math.sin(a) * 2, 41) * 2.6 + Math.sin(y / 17) * 1.5; }
export function buildWell(seed = 1, opt = {}) {
  const r = rng(seed * 733 + 29), W = makeWorld(wellBaseClean), idRef = { id: seed * 100000 + 1 }, log = [];
  const B = { x: [-17, 17], y: [WBOT - 3, WTOP + 6], z: [-17, 17] };
  // линия по оси ствола: лучи наружу, слегка вниз; колода — полки и валуны, мелочь «детьми»
  runSpawner(W, r, { name: 'ствол', shape: 'line', s: { x: 0, z: 0, y0: WBOT + 3, y1: WTOP - 2, tilt: 0.5 },
    cards: [{ kind: 'slab', count: 46, r: [2.2, 3.6], tilt: 0.12 }, { kind: 'boulder', count: 22, r: [2.5, 4.2] }, { kind: 'overhang', count: 8, r: [3, 4.5] }, { kind: 'pillar', count: 6, r: [2.5, 3.5] }, { kind: 'wedge', count: 12, r: [1.5, 2.5] }],
    pre: [PRE.slope(50, 130), PRE.spacing(1.2)], post: [POST.inBounds(B)], pen: [0.35, 0.55], children: { minR: 3.2, rubble: 2 } }, idRef, log);
  // дно: осыпь сверху
  runSpawner(W, r, { name: 'дно', shape: 'rect', s: { c: [0, WBOT + 20, 0], u: [1, 0, 0], v: [0, 0, 1], su: 8, sv: 8, dir: [0, -1, 0], jit: 0.1 },
    cards: [{ kind: 'chunk', count: 20, r: [0.6, 1.4] }, { kind: 'boulder', count: 5, r: [2, 3] }], pre: [PRE.height(WBOT - 3, WBOT + 4)] }, idRef, log);
  const start = [WR + 4, WTOP, 0];
  const res = repair(W, r, idRef, log, { start, goalY: WBOT + 1, bounds: B, kind: 'down', noRepair: opt.noRepair });
  const lights = []; for (let y = WTOP - 4, i = 0; y > WBOT; y -= 9, i++) lights.push([Math.cos(i * 2.2) * 4, y, Math.sin(i * 2.2) * 4, i % 2 ? 0x9fd8ff : 0xffc890, 28]);
  lights.push([0, WBOT + 3, 0, 0xff5a14, 60]);
  return { lights, field: W.field, rocks: W.rocks, boulders: W.rocks, bounds: B, HY: 30, HX: 17, floorH: () => WTOP, groundH: () => WTOP, start, log, audit: res };
}
function wellBaseClean(x, y, z) {
  const a = Math.atan2(z, x), cx = Math.sin(y / 23) * 2.5, d = Math.hypot(x - cx, z);
  const shaft = d - wellR(y, a);                  // >0 — за стеной (порода), но SDF наоборот: порода = отрицательно
  const rockOut = -shaft;                          // отрицательно снаружи ствола
  const ground = y - WTOP - n3(x / 6, 0, z / 6, 2) * 0.6;   // над устьем воздух
  const bottom = y - (WBOT + n3(x / 5, 0, z / 5, 3) * 1.2);  // ниже дна порода
  return Math.min(Math.max(rockOut, ground), bottom);
}

// ======================= РЕМОНТ ПО БОТУ =======================
// up: пока вершина зала не достигнута или подъём без отдыха > нормы — кидаем плиту в ближайшую стену чуть выше
//     самой высокой достигнутой точки (в 1.2–1.8 м — перелаз), ближе к месту, где бот застрял.
// down: колодец — пока дно недостижимо «без вреда» (прыжки ≤6 м), кидаем полку на 3–5 м ниже самой глубокой точки.
function repair(W, r, idRef, log, o) {
  const bot = makeBot(W, { bounds: o.bounds });
  const sId = bot.at(o.start[0], o.start[2], o.kind === 'down');
  const fixes = [];
  const run = () => o.kind === 'down' ? auditDown(bot, sId) : audit(bot, sId, { drop: 6 });
  let A = run();
  for (let n = 0; n < (o.noRepair ? 0 : 60); n++) {
    const done = o.kind === 'down' ? A.bottom <= o.goalY + 1 && A.maxFall <= 6 : A.top >= o.goalY && A.maxNoRest <= RULES.restEvery && A.top2 >= o.goalY - 3 && A.traps <= RULES.traps;
    if (done) break;
    if (o.kind === 'up' && A.traps > RULES.traps) {   // яма-ловушка: засыпаем обломком, чтобы дно поднялось до перелаза
      const q = A.trapPts[Math.floor(r() * A.trapPts.length)], k = makeRock('chunk', idRef.id++, q[0], q[1] - 0.2, q[2], 1.3);
      W.add(k); bot.update(k); fixes.push([k.x, k.y, k.z]); A = run(); continue;
    }
    // где строить: у вершины (не дошли) или в середине самого длинного подъёма без отдыха
    const second = o.kind === 'up' && A.top >= o.goalY && A.maxNoRest <= RULES.restEvery;   // всё ок, кроме второго пути
    const ty = o.kind === 'down' ? A.lowPt[1] : second ? A.top2 : A.top < o.goalY ? A.top : A.gapAt + 0.5;
    const cand = (second ? A.alt : A.list).map(bot.pos).filter((q) => q[1] >= ty - 1.2 && q[1] <= ty + 0.6);
    const dy = o.kind === 'down' ? -(3 + r() * 2) : 1.2 + r() * 0.6;
    let placed = false;
    for (let t = 0; t < 60 && !placed && cand.length; t++) {
      const p = cand[Math.floor(r() * cand.length)];
      const a = r() * Math.PI * 2, d = [Math.cos(a), -0.08, Math.sin(a)], L = Math.hypot(...d);
      const hit = W.ray([p[0], p[1] + dy, p[2]], d.map((v) => v / L), 4.5); if (!hit || hit.t < 1.2) continue;
      const s = 1.8 + r() * 0.8, pen = s * 0.45;   // плита ложится так, чтобы её верх был на высоте перелаза
      const k = makeRock('slab', idRef.id++, hit.p[0] + d[0] * pen, p[1] + dy - s * 0.42, hit.p[2] + d[2] * pen, s, { tilt: 0.06 });
      W.add(k); bot.update(k); placed = true; fixes.push([k.x, k.y, k.z]);
    }
    if (!placed) break;
    A = run();
  }
  log.push({ name: 'ремонт ботом', placed: fixes.length });
  const { list, alt, ...rest } = A; return { ...rest, fixes };
}
// колодец: из устья вниз; maxFall — самый большой вынужденный прыжок вниз на лучшем пути
function auditDown(bot, sId) {
  const { bfs, pos } = bot;
  let best = null;
  for (const drop of [3, 4, 5, 6, 8, 10, 14, 20, 60]) {
    const R = bfs([sId], { drop }); let low = sId; for (const id of R.list) if (pos(id)[1] < pos(low)[1]) low = id;
    if (!best) best = { drop, low, R };
    if (pos(low)[1] < pos(best.low)[1] - 0.5) best = { drop, low, R };
    if (pos(low)[1] <= WBOT + 2) { best = { drop, low, R }; break; }
  }
  const safe = bfs([sId], { drop: 6 }); let low6 = sId; for (const id of safe.list) if (pos(id)[1] < pos(low6)[1]) low6 = id;
  // полки-ловушки: на каждом отрезке 15 м высоты есть место отдыха, на которое можно упасть
  const ys = safe.list.filter((id) => bot.isRest(id)).map((id) => pos(id)[1]).sort((a, b) => b - a);
  let gap = 0; for (let i = 1; i < ys.length; i++) gap = Math.max(gap, ys[i - 1] - ys[i]);
  return { list: safe.list, bottom: pos(low6)[1], lowPt: pos(low6), maxFall: pos(low6)[1] <= WBOT + 2 ? 6 : best.drop, reached: safe.list.length, restGap: gap, rests: ys.length, y0: pos(sId)[1] };
}
