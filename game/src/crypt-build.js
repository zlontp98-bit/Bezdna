// Сборка данжа у луча (в воркере): лепит комнаты и запекает свет. Одна модель комнаты стоит на многих местах.
import * as View from './crypt-view.js';
import * as P from './crypt-plan.js';
import { pack, boxes } from './station-build.js';
const { PI } = Math, FOG = { tall: [[0.40, 0.43, 0.52], [0.06, 0.09, 0.14], 0.010], room: [[0.30, 0.33, 0.41], [0.06, 0.09, 0.14], 0.012], out: [[0.46, 0.52, 0.50], [0.07, 0.11, 0.16], 0.008] };
const LEN = P.PITCH - 2 * P.RR;                                                    // ход между стенами комнат
const HUB = P.WELL.r - P.R - P.RR - P.HELIX.wall, NOOK = P.VAULT.r - P.R - P.RR - P.VAULT.rad;
const at = (x, z, a, y) => ({ x, y, z, a });
const rooms = (kind) => P.KINDS.flatMap((l, f) => l.flatMap((k, i) => (k === kind ? [{ ...at(...P.centre(i), -P.angle(i), P.FLOORS[f]), i, f }] : [])));
const halls = (odd) => P.FLOORS.flatMap((y, f) => Array.from({ length: P.N + 1 }, (_, n) => n - 1).filter((i) => (i + f + 9) % 2 === odd).map((i) => ({ ...at(...P.centre(i + 0.5, P.R * Math.cos(P.STEP / 2)), -P.angle(i + 0.5) + (i % 3 ? 0 : PI), y), i: i + 0.5, f })));
const out = (kind, len) => rooms(kind).map((q) => ({ ...q, ...at(...P.centre(q.i, P.R + P.RR + len / 2), -P.angle(q.i) + PI / 2, q.y), side: 1 }));
// Что строить: имя, лепка, места. i — у какой комнаты, f — ярус (−1 — видно с обоих)
export const LIST = [
  ...['gate', 'sleep', 'feast', 'store', 'shrine', 'hub', 'fall'].map((k) => ['room-' + k, () => View.room(k), rooms(k)]),
  ['room-vault', () => View.room('vault'), rooms('shrine').map((q) => ({ ...q, ...at(...P.centre(q.i, P.VAULT.r), -P.angle(q.i), q.y), side: 1 }))],
  ['hall0', () => View.corridor(LEN, 0), halls(0)], ['hall1', () => View.corridor(LEN, 1), halls(1)],
  ['hall-nook', () => View.corridor(NOOK, 0), out('shrine', NOOK)], ['hall-hub', () => View.corridor(HUB, 1), out('hub', HUB)],
  ['turret', () => View.turret(P.TURRETS[0]), P.TURRETS.slice(0, 2).map((H) => ({ ...at(H.x, H.z, -H.door, P.LOW), i: H.i, f: -1 })), 'tall'],
  ['well', () => View.turret(P.TURRETS[2]), [{ ...at(P.WELL.x, P.WELL.z, -P.TURRETS[2].door, P.LOW), i: P.WELL.i, f: -1, side: 1 }], 'tall'],
  ['basket', View.basket, []], ['cord', View.cord, []],
  ...P.MOUTHS.map((m) => ['mouth-' + m.id, () => View.mouth(m), [{ ...at(m.x, m.z, Math.atan2(m.fx, m.fz), m.y), i: m.i, f: 1, mouth: m.id }], 'out']),
];
export const STEPS = LIST.length + 6;
export function* build() {
  yield* boxes();
  for (const [id, make, places, look = 'room'] of LIST) { const d = make(), [amb, fog, dens] = FOG[look]; d.k.bake(d.lamps, () => amb); yield { id, places, look: { fog, dens, y0: P.LOW }, ...pack(d) }; }
}
