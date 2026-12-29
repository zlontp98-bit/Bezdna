// Огонь: правила без three.js и DOM, как и движок стройки. Решает мир (world.js), рисует fire.js.
// Устроено как в Rust: огонь живёт отдельными пятнами, пятно недолго горит на месте и жжёт всё, что рядом.
// Несколько пятен жгут вместе. Дерево горит хорошо, камень почти нет, и на камне пятно быстро гаснет.
import { distTo, isFnd, isWall, weakPart, WOOD, isGate } from './engine.js';

// life — сколько горит, мс; grow — за сколько разгорается до радиуса r (м);
// burn — урон дереву в секунду; hurt — живым в секунду
export const FIRES = {
  bolt:    { life: 10000, grow: 2500, r: 1, burn: 2, hurt: 6 },    // за всё время 20: дверь (150) с восьми болтов
  molotov: { life: 20000, grow: 4000, r: 2.6, burn: 4, hurt: 12 },   // 80: дверь с двух, стена (250) с четырёх, как в Rust
  flame:   { life: 4000, grow: 300, r: 0.9, burn: 9, hurt: 6 },      // струя огнемёта подновляет одно и то же пятно
};
export const ON_STONE = 0.35;        // на камне пятно живёт треть срока
export const STONE_K = 0.04;         // и камень берёт в 25 раз слабее дерева
export const TICK = 1000, MAX_FIRES = 40, JOIN = 1.1;

export const lifeOf = (f) => f.until - f.at;
export function radius(f, now) {
  const F = FIRES[f.kind], k = Math.min(1, Math.max(0, (now - f.at) / F.grow));
  return F.r * (0.3 + 0.7 * k);
}
// Дверь и решётка деревянные и в каменной стене, железные ворота огонь не берёт
const material = (p) => isGate(p) ? 0 : (weakPart(p) !== 'body' || p.t === 'heart' || p.g === WOOD ? 1 : STONE_K);
// На чём горит: ближайшая деталь вплотную. Просто на земле — в полную силу
export function bedK(pieces, at) {
  let best = null, bd = 0.5;
  for (const p of pieces) { const d = distTo(p, at.x, at.y, at.z); if (d < bd) { bd = d; best = p; } }
  return best && material(best) < 1 ? ON_STONE : 1;
}
// Что обжигает пятно за секунду: [{ p, part, dmg }]. Фундамент и ступени в земле не горят
export function scorch(pieces, f, now) {
  const r = radius(f, now), out = [];
  for (const p of pieces) {
    if (isFnd(p.t) || p.t === 'steps' || isGate(p) || Math.abs(p.x - f.x) > 6 || Math.abs(p.z - f.z) > 6) continue;
    const d = distTo(p, f.x, f.y + 0.3, f.z);
    if (d < r) out.push({ p, part: weakPart(p), dmg: FIRES[f.kind].burn * material(p) * (d < 0.9 || !isWall(p.t) ? 1 : 0.5) });
  }
  return out;
}
// Урон живому за секунду в точке q; clear(q, f) — нет ли между ними стены
export function heat(fires, q, now, clear = () => true) {
  let top = 0, by = null;
  for (const f of fires) {
    if (now >= f.until || Math.abs(q.y - f.y) > 1.7 || Math.hypot(q.x - f.x, q.z - f.z) > radius(f, now) + 0.25) continue;
    const n = FIRES[f.kind].hurt;
    if (n > top && clear(q, f)) { top = n; by = f.by; }
  }
  return { n: top, by };
}
