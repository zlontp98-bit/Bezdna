// Дорога ботов от восточных ворот метро до зала и обратно: по тропе вдоль стены, через переезд, чтобы поезд не мешал.
// Запуск: node tools/station-route.mjs — перепишет две строки в game/src/bots/routes.js. Нужен, если поменялся путь или платформа.
import { readFileSync, writeFileSync } from 'node:fs';
import * as P from '../game/src/station-plan.js';
const FILE = new URL('../game/src/bots/routes.js', import.meta.url), DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
const MOUTH = [121, -202], END = [123, -20];
const at = (s, lx) => { const p = P.ringAt(s, lx); return [p[0], p[2]]; }, way = [MOUTH];
const G = P.GATES.find((g) => g.id === 'east'), A = P.ADITS.find((a) => a.id === 'east'), door = P.STOPS[1].door, T = P.RING[1], cross = T.s + T.len / 2 + P.CROSS.lz;
for (let u = 8; u > 0; u -= 1) way.push(P.gateOut(G, u, 0));
for (let s = 0.5; s < A.length; s += 0.5) { const p = P.aditAt(A, s).p; way.push([p[0], p[2]]); }
way.push(at(door, 8), at(door, 5.5));
for (let s = door; s > cross; s -= 0.5) way.push(at(s, 5.5));                     // по тропе вдоль внутренней стены
for (let w = 5.5; w > -5.5; w -= 0.5) way.push(at(cross, w));                     // переезд у зала
way.push(at(cross - 2, -5.8), at(T.s + 8, -7.6), at(T.s + 3, -9.1), at(T.s - 3, -10.6), [123, -60], END);
// ломаную — в клетки по метру, шаг в любую из восьми сторон
const cells = [MOUTH];
for (let i = 1; i < way.length; i++) {
  const [x0, z0] = way[i - 1], [x1, z1] = way[i], n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) * 4);
  for (let k = 1; k <= n; k++) {
    const c = [Math.round(x0 + (x1 - x0) * k / n), Math.round(z0 + (z1 - z0) * k / n)]; let l = cells.at(-1);
    while (c[0] !== l[0] || c[1] !== l[1]) { l = [l[0] + Math.sign(c[0] - l[0]), l[1] + Math.sign(c[1] - l[1])]; cells.push(l); }
  }
}
let y = -226.9;
const line = cells.map(([x, z], i) => { if (i === 1) y = -226.7;   // перед воротами — пол пещеры
  const f = P.stationFloor(x, z, y + 0.6); if (f !== undefined) y = f; return [x, y, z]; });
const pack = (l) => {
  const a = [l[0][0], +l[0][1].toFixed(1), l[0][2]]; let h = a[1], d = ''; const up = [];
  for (let i = 1; i < l.length; i++) { d += DIRS.findIndex((q) => q[0] === l[i][0] - l[i - 1][0] && q[1] === l[i][2] - l[i - 1][2]); const u = Math.round((l[i][1] - h) * 10); up.push(u || ''); h += u / 10; }
  return `{ a: [${a.join(', ')}], d: '${d}', y: '${up.join(',')}' },`;
};
let t = readFileSync(FILE, 'utf8');
for (const [k, l] of [['mouth>station', line], ['station>mouth', line.slice().reverse()]]) t = t.replace(new RegExp(`  '${k}': .*`), () => `  '${k}': ${pack(l)}`);
writeFileSync(FILE, t); console.log(line.length, 'м', line[0], line.at(-1));
