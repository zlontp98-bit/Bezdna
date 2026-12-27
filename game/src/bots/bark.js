// Дорога бота по стволу дерева-великана: сетка по коре — K клеток вокруг ствола, метр в высоту.
// Клетка свободна, если там помещается всё тело лезущего героя: ветки и корни бот обходит, а не упирается в них.
import { groundAt, lastSolid, solidObjectAt } from '../solids.js';
import { section, radiusAt } from '../mother-tree.js';
import { uwGround } from '../underworld.js';

const K = 64, TAU = Math.PI * 2, PAD = 0.45;   // настолько герой отстоит от коры
const FREE = 1, LEDGE = 2;                      // LEDGE — под ногами есть на что встать
const DIRS = [[0, 1], [0, -1], [1, 0], [-1, 0], [1, 1], [-1, 1], [1, -1], [-1, -1]];
export const turn = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export class Bark {
  constructor(tree) {
    this.t = tree;
    this.H = Math.floor(tree.height - 2);
    this.kind = new Int8Array(K * (this.H + 1)).fill(-1);
    this.on = new Map();   // клетка → ветка, на которой в ней стоят (null — земля)
  }
  // место героя у коры: угол и высота от корней
  at(angle, h) {
    const c = section(this.t, h + 0.7), r = radiusAt(c, angle) + PAD;
    return [c.x + r * Math.cos(angle), this.t.y + h, c.z + r * Math.sin(angle)];
  }
  point(n) { return this.at((n % K) / K * TAU, (n / K) | 0); }
  angle(p) { const c = section(this.t, p.y - this.t.y + 0.7); return Math.atan2(p.z - c.z, p.x - c.x); }
  node(p) {
    const h = Math.max(0, Math.min(this.H, Math.round(p.y - this.t.y))), k = Math.round(this.angle(p) / TAU * K);
    return h * K + ((k % K) + K) % K;
  }
  look(n) {
    if (this.kind[n] >= 0) return this.kind[n];
    const [x, y, z] = this.point(n), g = uwGround(x, z);
    let v = 0;
    if (g !== null && g < y + 0.9 && ![0.5, 0.9, 1.3].some((q) => solidObjectAt(x, y + q, z, 0, true))) {
      v = FREE;
      const f = groundAt(x, z, y + 0.6);
      if (f > y - 1.7 && f < y + 0.7) { v = LEDGE; this.on.set(n, lastSolid?.limb || null); }
    }
    return (this.kind[n] = v);
  }
  // Путь по коре: список клеток или null. from — где бот, goal(клетка) — куда
  *path(from, goal) {
    const G = new Map(), back = new Map(), done = new Set(), open = [];
    // начинаем со свободной клетки поблизости
    for (let j = -2; j <= 2; j++) for (let i = -4; i <= 4; i++) {
      const h = ((from / K) | 0) + j, n = h * K + (((from % K) + i) % K + K) % K;
      if (h >= 0 && h <= this.H && this.look(n)) { const g = Math.abs(i) * 0.7 + Math.abs(j); G.set(n, g); open.push([g, n]); }
    }
    for (let count = 0; open.length;) {
      let b = 0;
      for (let i = 1; i < open.length; i++) if (open[i][0] < open[b][0]) b = i;
      const [g, n] = open[b];
      open[b] = open.at(-1); open.pop();
      if (done.has(n)) continue;
      done.add(n);
      if (goal(n)) { const out = [n]; for (let q = n; back.has(q);) out.push(q = back.get(q)); return out.reverse(); }
      if (++count % 16 === 0) yield;
      const h = (n / K) | 0, k = n % K, side = section(this.t, h).r * TAU / K;
      for (const [a, c] of DIRS) {
        if (h + c < 0 || h + c > this.H) continue;
        const wrap = (i) => (k + i + K) % K, q = (h + c) * K + wrap(a);
        if (done.has(q) || !this.look(q)) continue;
        if (a && c && !(this.look(h * K + wrap(a)) && this.look((h + c) * K + k))) continue;
        // впритирку к ветке — дороже
        const tight = this.look((h + c) * K + wrap(a + 1)) && this.look((h + c) * K + wrap(a - 1)) ? 0 : 2;
        const w = g + Math.hypot(a * side, c) + tight;
        if (w < (G.get(q) ?? Infinity)) { G.set(q, w); back.set(q, n); open.push([w, q]); }
      }
    }
    return null;
  }
  // клетка над веткой arm, где на неё можно встать
  over(arm) { return (n) => this.look(n) === LEDGE && this.on.get(n) === arm; }
  // клетка у самой земли
  foot() { return (n) => n < K * 3 && this.look(n) === LEDGE && !this.on.get(n); }
}
