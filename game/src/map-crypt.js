// Карта данжа у луча: комнаты полумесяцем, по ярусам. Рисуется по плану (crypt-plan.js). Выбранный ярус яркий, другой — тенью.
import * as P from './crypt-plan.js';
const { PI, cos, sin, max } = Math;
export const LAYERS = [{ name: 'Верхний ярус', sub: '−531 м', y: P.UP }, { name: 'Нижний ярус', sub: '−541 м', y: P.LOW }];
export const BOX = { x0: 300, z0: -310, span: 430, grid: 5 };
export const layerOf = (y) => (y > P.UP - 2 ? 0 : 1);
const COLOR = { gate: '#9fe0b8', sleep: '#c99ab8', feast: '#e0a070', store: '#c8b088', shrine: '#8fb8f0', hub: '#e8c878', fall: '#8fa0a8' };
export function drawCrypt(g, px, k, on) {
  const disc = (x, z, r, c, edge) => { const a = px(x, z); g.fillStyle = c; g.beginPath(); g.arc(a[0], a[1], r * k, 0, 2 * PI); g.fill(); if (edge) { g.strokeStyle = edge; g.lineWidth = 1.2; g.stroke(); } };
  const way = (pts, w, c) => { g.strokeStyle = c; g.lineWidth = max(1.5, w * k); g.beginPath(); pts.forEach((p, i) => { const a = px(p[0], p[1]); if (i) g.lineTo(a[0], a[1]); else g.moveTo(a[0], a[1]); }); g.stroke(); };
  g.save(); g.lineCap = g.lineJoin = 'round';
  for (const f of on ? [1, 0] : [0, 1]) {
    const lit = f === (on ? 0 : 1), all = Array.from({ length: P.N + 2 }, (_, i) => P.centre(i - 1)), dim = 'rgba(70,86,104,.55)';
    if (!lit && on) continue;                                                       // верхний ярус нижний не заслоняет
    way(all, 3.4, lit ? '#8a7c98' : dim);
    P.KINDS[f].forEach((kind, i) => {
      if (kind === 'shrine') { const v = P.centre(i, P.VAULT.r); way([P.centre(i), v], 3, lit ? '#8a7c98' : dim); disc(...v, P.VAULT.rad, lit ? '#ffd47c' : dim); }
      if (kind === 'hub') way([P.centre(i), [P.WELL.x, P.WELL.z]], 3.4, lit ? '#8a7c98' : dim);
      disc(...P.centre(i), P.RR, lit ? COLOR[kind] : dim, lit ? 'rgba(20,28,40,.8)' : '');
    });
    if (f) for (const m of P.MOUTHS) way([[m.x, m.z], m.top ? [P.WELL.x, P.WELL.z] : P.centre(m.i)], 3.6, lit ? '#9fe0b8' : dim);
  }
  // лестницы: спираль; у шахты ещё и клеть
  for (const H of P.TURRETS) {
    disc(H.x, H.z, P.RR, '#5c6f92', '#8ff0e4'); g.strokeStyle = '#d6fff8'; g.lineWidth = max(1, 0.6 * k); g.beginPath();
    for (let i = 0; i <= 40; i++) { const t = i / 40 * 4 * PI, a = px(H.x + cos(t) * (1.5 + i * 0.1), H.z + sin(t) * (1.5 + i * 0.1)); if (i) g.lineTo(a[0], a[1]); else g.moveTo(a[0], a[1]); } g.stroke();
    if (H.deck) disc(H.x, H.z, 1.9, '#ffe28a', '#5a3a10');
  }
  for (const m of P.MOUTHS) { const a = px(m.x, m.z); g.fillStyle = '#7fe0c0'; g.strokeStyle = '#10202a'; g.lineWidth = 1.5; g.beginPath(); g.arc(a[0], a[1], 5, 0, 2 * PI); g.fill(); g.stroke(); }
  g.restore();
}
const out = (i, r) => P.centre(i, r);
export const cryptNames = () => [...P.MOUTHS.map((m) => [...out(m.i + (m.off ? 0.3 : 0), m.top ? 268 : m.r0 - 14), m.top ? 'Вход сверху, лестница и клеть' : 'Вход']), ...P.TURRETS.slice(0, 2).map((H) => [...out(H.i, P.R + 15), 'Лестница между ярусами'])];
export const entrances = () => P.MOUTHS.map((m) => [m.x, m.z, 'Вход в данж']);
