// Карта метро: рисуется линиями по плану (station-plan.js), по слоям. Выбранный слой яркий, остальные — тенью.
import * as P from './station-plan.js';
const { PI, hypot } = Math;
export const LAYERS = [
  { name: 'Жилой ярус', sub: '−230 м', y: P.YUP },
  { name: 'Галереи и мосты', sub: '−233 м', y: P.Y0 + P.HALL.up },
  { name: 'Пути и платформа', sub: '−240 м', y: P.Y0 },
];
// Слой, на котором стоит герой
export const layerOf = (x, y, z) => { const hall = hypot(x - P.HALL.x, 0) < 16 && Math.abs(z - P.HALL.z) < 42; return hall ? (y > P.Y0 + 5.5 ? 1 : 2) : x > 128 && x < 156 && z > -62 && z < -4 && y > P.YUP - 2 ? 0 : 2; };
const line = (g, px, pts) => { g.beginPath(); pts.forEach((p, i) => { const [x, y] = px(p[0], p[p.length - 1]); if (i) g.lineTo(x, y); else g.moveTo(x, y); }); };
const ring = (lx) => { const o = []; for (let s = 0; s <= P.RING.total; s += 5) o.push(P.ringAt(s, typeof lx === 'function' ? lx(s) : lx)); o.push(o[0]); return o; };
let R;
// px(x, z) → точка холста; k — пикселей в метре; on — выбранный слой
export function drawMetro(g, px, k, on, train) {
  R ||= { mid: ring(0), a: Array.from({ length: Math.ceil(P.RING.total / 4) + 1 }, (_, i) => P.railAt(i * 4 % P.RING.total).p), b: ring(-P.INNER) };
  const base = on === 2, lit = (v, c, dim = '#3b4657') => (v ? c : dim), box = (x0, z0, x1, z1, c) => { const a = px(x0, z0), b = px(x1, z1); g.fillStyle = c; g.beginPath(); g.roundRect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]), Math.min(6, 2 * k)); g.fill(); }, disc = (x, z, r, c) => { const a = px(x, z); g.fillStyle = c; g.beginPath(); g.arc(a[0], a[1], r * k, 0, 2 * PI); g.fill(); };
  g.save(); g.lineJoin = g.lineCap = 'round';
  // туннель, ходы к воротам
  g.strokeStyle = lit(base, '#5b4a78'); g.lineWidth = Math.max(5, 14 * k); line(g, px, R.mid); g.stroke();
  g.lineWidth = Math.max(3, 8 * k); for (const A of P.ADITS) { g.strokeStyle = lit(base, '#4d6a60'); line(g, px, A.pts); g.stroke(); }
  const H = P.HALL, rooms = lit(base, '#8a6a96');
  box(H.x - 15, H.z - H.half, H.x + 15, H.z + H.half, lit(base, '#6d5688')); box(P.LIVE2.x - 3, P.LIVE2.z - 15, P.LIVE2.x + 3, P.LIVE2.z + 19, rooms);
  for (const p of P.PASSAGES) if (p.id !== 'live') box(...(p.ax === 'x' ? [p.a, p.c - 1.8, p.b, p.c + 1.8] : [p.c - 1.8, p.a, p.c + 1.8, p.b]), rooms);
  disc(P.SHAFT.x, P.SHAFT.z, 8.5, rooms); disc(P.LIFT_ROOM.x, P.LIFT_ROOM.z, 8.5, rooms); disc(P.NOOK.x, P.NOOK.z, 3, rooms);
  box(H.x - H.edge, H.z - H.ends, H.x + H.edge, H.z + H.ends, lit(base, '#d9c08a', '#4a5568'));
  g.lineWidth = Math.max(0.8, 0.5 * k); g.strokeStyle = lit(base, '#cbb7e0', '#56617a'); line(g, px, R.b); g.stroke();
  g.lineWidth = Math.max(1.6, 0.9 * k); g.strokeStyle = lit(base, '#ffc857', '#6b6a5a'); line(g, px, R.a); g.stroke();
  // галереи и мосты
  if (on === 1) { for (const s of [-1, 1]) box(H.x + s * 10, H.z - H.half, H.x + s * 14.6, H.z + H.half, '#e0935e'); for (const b of P.BRIDGES) box(H.x - 10.2, H.z - b - 1.5, H.x + 10.2, H.z - b + 1.5, '#f0b070'); }
  // жилой ярус
  if (on === 0) { g.lineWidth = 3 * k; g.strokeStyle = '#e89a7a'; const c = px(P.SHAFT.x, P.SHAFT.z); g.beginPath(); g.arc(c[0], c[1], 6.9 * k, 0, 2 * PI); g.stroke(); box(P.SHAFT.x - 1.6, -28, P.SHAFT.x + 1.6, -22, '#e89a7a'); box(P.LIVE.x - 3, P.LIVE.z - 15.5, P.LIVE.x + 3, P.LIVE.z + 15.5, '#f0ac88'); }
  // лестницы: виден и нижний, и верхний ярус
  if (on < 2) { g.strokeStyle = '#8ff0e4'; g.lineWidth = Math.max(1, 0.5 * k); for (const q of P.SPIRAL) { const c = px(H.x, H.z - q.z); g.beginPath(); g.arc(c[0], c[1], 2.4 * k, 0, 2 * PI); g.stroke(); } for (const s of [-1, 1]) line(g, px, [[H.x + s * 13, H.z - P.FLIGHT.z0], [H.x + s * 13, H.z - P.FLIGHT.z1]]), g.stroke(); }
  // поезд
  if (train) { g.lineWidth = Math.max(4, 3.4 * k); g.strokeStyle = '#8a5cff'; line(g, px, [P.railAt(train.s + 10).p, P.railAt(train.s - 8).p, P.railAt(train.s - 26).p, P.railAt(train.s - 44).p]); g.stroke(); const a = px(...[0, 2].map((i) => P.railAt(train.s + 8).p[i])); g.fillStyle = '#ffe28a'; g.beginPath(); g.arc(a[0], a[1], Math.max(2.5, 1.5 * k), 0, 2 * PI); g.fill(); }
  // ворота и остановки
  for (const q of P.GATES) { const a = px(q.x, q.z); g.fillStyle = '#7fe0c0'; g.strokeStyle = '#10202a'; g.lineWidth = 1.5; g.beginPath(); g.arc(a[0], a[1], 5, 0, 2 * PI); g.fill(); g.stroke(); }
  for (const q of P.STOPS) { const p = P.ringAt(q.door, q.i ? 4 : 0), a = px(p[0], p[2]); g.fillStyle = '#fff3cf'; g.strokeStyle = '#5a3a10'; g.lineWidth = 2; g.beginPath(); g.arc(a[0], a[1], 4.5, 0, 2 * PI); g.fill(); g.stroke(); }
  g.restore();
}
// Подписи: остановки — внутрь кольца, у ворот — на какой они глубине
export const metroNames = () => [...P.STOPS.map((q) => { const p = P.ringAt(q.door, q.i ? 4 : 30); return [p[0], p[2], q.name, q.i && q.id !== 'depot' ? 16 : -14]; }), ...P.GATES.map((g) => [g.x, g.z, `вход ${Math.round(g.y)} м`.replace('-', '−'), -13])];
