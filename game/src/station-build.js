// Сборка станции: лепит залы, туннель, ворота и поезд, запекает свет и ставит всё на места в мире.
// Работает в воркере (station-worker.js): на телефоне это несколько секунд счёта, игра их не ждёт.
import * as View from './station-view.js';
import { bigHall, ringPiece, collar, spread } from './metro-view.js';
import * as P from './station-plan.js';
const { sin, cos, min, max, hypot, round, floor, PI } = Math;

// Куда ставить: k — масштаб, ry — поворот, p — место
const put = (p, ry = 0, k = 1) => (o, n) => { const c = cos(ry), s = sin(ry), x = o[0], z = o[2]; return n ? [x * c + z * s, o[1], z * c - x * s] : [p[0] + (x * c + z * s) * k, p[1] + o[1] * k, p[2] + (z * c - x * s) * k]; };
// Согнуть прямой кусок хода по пути A: его z — вдоль пути, x — вбок
const bend = (A, s0, s1, half) => (o, n) => {
  const s = s0 + ((n || o)[2] + half) / (2 * half) * (s1 - s0), { p, d } = P.aditAt(A, s), l = hypot(d[0], d[2]), fx = d[0] / l, fz = d[2] / l;
  return n ? [fz * o[0] + fx * o[2], o[1], fz * o[2] - fx * o[0]] : [p[0] + fz * o[0], p[1] + o[1], p[2] - fx * o[0]];
};
// Кусок кольца в своих осях: дуга (t = ±1 — внутрь или наружу) и раструб перед залом
const arc = (t) => (o, n) => { const r = P.RC * t, a = (n || o)[2] / r, c = cos(a), s = sin(a); return n ? [o[0] * c + o[2] * s, o[1], o[2] * c - o[0] * s] : [r - (r - o[0]) * c, o[1], (r - o[0]) * s]; };
const widen = (o, n) => (n ? o : [spread(o[0], o[2]), o[1], o[2]]);
const Q8 = (v) => max(0, min(255, round(v * 255)));
// Готовые массивы: сетка режется на куски по key(x, y, z), чтобы лишнее не рисовалось
export function pack(den, place, key) {
  const k = den.k, n = k.pos.length / 3, sh = den.shift || 0, P3 = new Float32Array(n * 3), N = new Int8Array(n * 4), part = new Map();
  for (let i = 0; i < n; i++) {
    const o = [k.pos[i * 3], k.pos[i * 3 + 1], k.pos[i * 3 + 2] + sh], w = place ? place(o) : o, m = place ? place([k.nor[i * 3], k.nor[i * 3 + 1], k.nor[i * 3 + 2]], o) : [k.nor[i * 3], k.nor[i * 3 + 1], k.nor[i * 3 + 2]];
    P3.set(w, i * 3); for (let j = 0; j < 3; j++) N[i * 4 + j] = round(max(-1, min(1, m[j])) * 127);
  }
  for (let t = 0; t < k.idx.length; t += 3) {
    const a = k.idx[t], b = k.idx[t + 1], c = k.idx[t + 2], id = key ? key((P3[a * 3] + P3[b * 3] + P3[c * 3]) / 3, (P3[a * 3 + 1] + P3[b * 3 + 1] + P3[c * 3 + 1]) / 3, (P3[a * 3 + 2] + P3[b * 3 + 2] + P3[c * 3 + 2]) / 3) : 0;
    let l = part.get(id); if (!l) part.set(id, l = []); l.push(a, b, c);
  }
  const meshes = [...part.values()].map((l) => {
    const at = new Map(), idx = new (n > 65535 ? Uint32Array : Uint16Array)(l.length);
    l.forEach((v, i) => { let q = at.get(v); if (q === undefined) at.set(v, q = at.size); idx[i] = q; });
    const m = at.size, g = { index: m < 65536 ? new Uint16Array(idx) : idx, position: new Float32Array(m * 3), normal: new Int8Array(m * 4), uv: new Float32Array(m * 2), aCol: new Uint8Array(m * 4), aLit: new Uint16Array(m * 4), aFx: new Uint8Array(m * 4) };
    for (const [v, q] of at) {
      for (let j = 0; j < 3; j++) { g.position[q * 3 + j] = P3[v * 3 + j]; g.normal[q * 4 + j] = N[v * 4 + j]; g.aCol[q * 4 + j] = Q8(k.col[v * 3 + j]); g.aLit[q * 4 + j] = min(65535, round(k.light[v * 3 + j] * 8192)); }
      g.uv[q * 2] = k.uv[v * 2]; g.uv[q * 2 + 1] = k.uv[v * 2 + 1]; g.aFx[q * 4] = k.fx[v * 3]; g.aFx[q * 4 + 1] = Q8(k.fx[v * 3 + 1]); g.aFx[q * 4 + 2] = Q8(k.fx[v * 3 + 2]);
    }
    return g;
  });
  const go = (p) => { const o = [p[0], p[1], p[2] + sh]; return place ? place(o) : o; };
  return { meshes, lamps: den.lamps.map((q) => ({ ...q, p: go(q.p) })), glows: new Float32Array(den.glows.flatMap((g) => [...go(g.p), g.s, ...g.c.map((v) => v * (g.k ?? 1))])) };
}
const LOOK = {   // окружающий свет, туман, его густота
  hall: [[0.30, 0.29, 0.40], [0.07, 0.075, 0.16], 0.011], shaft: [[0.30, 0.28, 0.38], [0.08, 0.07, 0.15], 0.011], living: [[0.34, 0.28, 0.36], [0.16, 0.09, 0.12], 0.011], depot: [[0.31, 0.29, 0.39], [0.08, 0.07, 0.15], 0.011],
  nook: [[0.34, 0.27, 0.36], [0.16, 0.09, 0.12], 0.011], tunnel: [[0.28, 0.23, 0.34], [0.10, 0.05, 0.14], 0.013], gate: [[0.36, 0.35, 0.42], [0.06, 0.06, 0.10], 0.010], train: [[0.38, 0.36, 0.44], [0.07, 0.075, 0.16], 0.011],
};
const chop = (axis, step) => (x, y, z) => floor((axis === 'x' ? x : z) / step);
// Ходы к воротам — кусками по 25 м, две модели по очереди
export const TUBES = P.ADITS.flatMap((A, k) => { const n = round((A.length - 5.9) / 25), a = 5.9, l = (A.length - a) / n; return Array.from({ length: n }, (_, i) => ({ id: 'tube' + k + i, A, k, a: a + l * i, b: a + l * (i + 1), kind: (k + i) % 2 })); });
// Модели кольца: каждую лепим один раз, а ставим много раз (units — номера кусков)
export const RINGS = [['line', 1], ['line', 3], ['arc', 2], ['arc', 5], ['back', 4], ['stop', 7], ['throat', 8]].map(([kind, seed], m) => ({ id: 'ring' + m, kind, seed, units: P.RING.filter((u) => (kind === 'line' ? u.type === 'line' && u.i % 2 === m : kind === 'arc' ? u.turn > 0 && u.i % 2 === m % 2 : kind === 'back' ? u.turn < 0 : kind === 'stop' ? u.type === 'stop' : u.type.startsWith('throat'))).map((u) => u.i) }));
// Сундуки двух расцветок и кувшин — общие для метро и данжа у луча
export function* boxes(out = (id, look, den) => ({ id, look: { fog: LOOK[look][1], dens: LOOK[look][2] }, ...pack(den) })) {
  for (const t of [0, 1]) for (const n of ['chestBody', 'chestLid', 'jarOne']) { const d = View[n]([0x3a9a98, 0xa8567e][t] * (n === 'jarOne' ? t : 1)); d.lamps.push({ p: [0.6, 2.2, 2.2], c: View.LAMP, k: 1.5, r: 7 }); d.k.bake(d.lamps, () => [0.42, 0.38, 0.46]); d.lamps = []; yield out(n + t, 'hall', d); }
}
// Что строить: по одному делу за шаг. Порядок — от зала подъёмника к воротам
export function* build() {
  const bake = (d, look) => { const amb = LOOK[look][0]; d.k.bake(d.lamps, () => amb); return d; }, make = (name, look, ...a) => bake(View[name](...a), look);
  const out = (id, look, den, place, key, more) => ({ id, look: { fog: LOOK[look][1], dens: LOOK[look][2] }, ...pack(den, place, key), ...more });
  yield* boxes(out);
  yield out('steps', 'train', make('steps', 'train')); yield out('bellPost', 'hall', make('bellPost', 'hall'));
  yield out('depot', 'depot', make('depot', 'depot'), put([P.LIFT_ROOM.x, P.Y0, P.LIFT_ROOM.z]));
  yield out('hoist', 'shaft', make('hoist', 'shaft')); yield out('hoistRope', 'shaft', make('hoistRope', 'shaft'));
  yield out('shaft', 'shaft', make('shaft', 'shaft'), put([P.SHAFT.x, P.Y0, P.SHAFT.z]));
  yield out('hall', 'hall', bake(bigHall(), 'hall'), put([P.HALL.x, P.Y0, P.HALL.z], PI), chop('z', 20));
  for (const n of ['loco', 'cargo', 'cabin']) yield out(n, 'train', make(n, 'train'));
  yield out('living', 'living', make('living', 'living'), put([P.LIVE.x, P.YUP, P.LIVE.z]), chop('z', 11));
  yield out('nook', 'nook', make('nook', 'nook'), put([P.NOOK.x, P.Y0, P.NOOK.z]));
  for (const q of RINGS) yield out(q.id, 'tunnel', bake(ringPiece(q.kind === 'back' ? 'arc' : q.kind, q.seed), 'tunnel'), q.kind === 'arc' ? arc(1) : q.kind === 'back' ? arc(-1) : q.kind === 'throat' ? widen : null, null, { units: q.units });
  const g = make('gate', 'gate');
  for (let i = 0; i < P.GATES.length; i++) { const q = P.GATES[i]; yield out('gate' + i, 'gate', g, put([q.x, q.y, q.z], Math.atan2(q.ox, q.oz), q.k)); }
  const kinds = [];
  for (const t of TUBES) { const d = (kinds[t.kind] ||= make('tunnel', 'tunnel', t.kind + 9)); yield out(t.id, 'tunnel', d, bend(t.A, t.a, t.b, 12.5)); }
  for (const q of P.STOPS) if (q.i) yield out('collar' + q.i, 'tunnel', bake(collar(q.id === 'depot'), 'tunnel'), put([q.hole[0], P.RAIL_Y + 0.62, q.hole[2]], Math.atan2(q.hole[0] - q.wall[0], q.hole[2] - q.wall[2])));
  yield out('living2', 'living', make('living', 'living'), put([P.LIVE2.x, P.LIVE2.y, P.LIVE2.z]), chop('z', 11));
}
export const STEPS = 6 + 2 + 1 + 2 + 1 + 1 + 3 + 2 + RINGS.length + P.GATES.length + TUBES.length + P.STOPS.length - 1 + 1;
