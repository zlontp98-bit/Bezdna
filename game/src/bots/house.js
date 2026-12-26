// Чертежи домов для ботов: из каких шагов складывается дом. Детали и правила те же, что у игрока (build/engine.js).
import * as B from '../build/engine.js';

// ground — клетки первого этажа [i, j] (по 3 м), upper — клетки второго (часть первых)
export const PLANS = {
  hut: { ground: [[0, 0], [1, 0]], upper: [] },
  cabin: { ground: [[0, 0], [1, 0], [0, 1], [1, 1]], upper: [] },
  corner: { ground: [[0, 0], [1, 0], [0, 1], [1, 1], [2, 1]], upper: [] },
  tower: { ground: [[0, 0], [1, 0], [0, 1], [1, 1]], upper: [[0, 0], [1, 0], [0, 1], [1, 1]] },
  long: { ground: [[0, 0], [1, 0], [2, 0], [0, 1], [1, 1], [2, 1]], upper: [[0, 0], [1, 0], [0, 1], [1, 1]] },
};
const has = (list, i, j) => list.some((c) => c[0] === i && c[1] === j);
const SIDES = [[0, 1, 0], [0, -1, 0], [1, 0, Math.PI / 2], [-1, 0, Math.PI / 2]];

// Шаги постройки: { p: деталь } — поставить, { on, what } — дверь, решётка или замок на деталь в этом месте,
// { on, g } — улучшить. at — середина дома { x, z, r }, y — верх фундаментов.
// tier: 0 — оставить прутья, 1 — дерево, 2 — камень (кроме крыши)
export function houseSteps(name, at, y, { tier = 1, lock = false, bars = false } = {}) {
  const { ground, upper } = PLANS[name] || PLANS.cabin;
  const mi = (Math.min(...ground.map((c) => c[0])) + Math.max(...ground.map((c) => c[0]))) / 2;
  const mj = (Math.min(...ground.map((c) => c[1])) + Math.max(...ground.map((c) => c[1]))) / 2;
  const put = (t, i, j, dy, dr = 0) => {
    const [dx, dz] = B.rot((i - mi) * B.S, (j - mj) * B.S, at.r);
    return { t, x: at.x + dx, y: y + dy, z: at.z + dz, r: at.r + dr };
  };
  const walls = (cells, dy, door) => {
    const out = [];
    for (const [i, j] of cells) for (const [a, b, r] of SIDES) if (!has(cells, i + a, j + b)) out.push([i + a / 2, j + b / 2, r]);
    return out.map(([i, j, r], n) => put(door && n === 0 ? 'doorway' : n % 3 === 1 ? 'window' : 'wall', i, j, dy, r));
  };
  const frame = ground.map(([i, j]) => put('fnd', i, j, 0));
  const low = walls(ground, 0, true), top = [];
  // двускатная крыша над парой клеток в глубину, над остальными — плоская
  const cover = (cells, dy) => cells.map(([i, j]) => has(cells, i, j + 1) && !has(cells, i, j - 1) && !has(cells, i, j + 2) ? put('roof', i, j, dy)
    : has(cells, i, j - 1) && !has(cells, i, j + 1) && !has(cells, i, j - 2) ? put('roof', i, j, dy, Math.PI) : put('floor', i, j, dy));
  if (upper.length) {
    const hole = upper.at(-1);   // клетка с лестницей: над ней пола нет
    top.push(put('stairs', hole[0], hole[1], 0));
    for (const [i, j] of ground) if (i !== hole[0] || j !== hole[1]) top.push(put('floor', i, j, B.H));
    top.push(...walls(upper, B.H, false), ...cover(upper, B.H * 2));
  } else top.push(...cover(ground, B.H));
  const heart = put('heart', ground[0][0], ground[0][1], 0), door = low[0];
  const parts = [...frame, ...low, ...top];
  const steps = [...frame, ...low].map((p) => ({ p }));
  steps.push({ on: door, what: 'door' }, { p: heart }, ...top.map((p) => ({ p })));
  if (tier > 0) for (const p of [...low, ...frame, ...top]) steps.push({ on: p, g: 1 });
  if (lock) steps.push({ on: door, what: 'lock' });
  if (bars) for (const p of parts) if (p.t === 'window') steps.push({ on: p, what: 'bars' });
  if (tier > 1) for (const p of parts) if (p.t === 'fnd' || B.isWall(p.t)) steps.push({ on: p, g: 2 });
  return steps;
}
export const stepCost = (s) => s.p ? B.cost(s.p.t, 0) : s.what ? B.ADDONS[s.what].cost : B.cost(s.on.t, s.g);
// та же деталь среди уже стоящих
export const findPiece = (all, p) => all.find((q) => q.t === p.t && Math.abs(q.y - p.y) < 0.3 && Math.hypot(q.x - p.x, q.z - p.z) < 0.3);
// сделан ли шаг (дом мог достроиться раньше или пострадать)
export function stepDone(all, s) {
  const q = findPiece(all, s.p || s.on);
  if (s.p) return !!q;
  if (!q) return false;
  return s.what === 'lock' ? !!q.door?.lock : s.what ? !!q[s.what] : q.g >= s.g;
}
