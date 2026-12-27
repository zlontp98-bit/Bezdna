// Где боту поставить дом в горах и на ветке большого дерева. Правила места те же, что у игрока (build/zones.js):
// чертёж примеряем целиком, поэтому стройка потом не упрётся в скалу, дорогу или лиану.
// Место: { x, z, r } — как на поляне; y — высота (есть только у дома на дереве), tree и arm — номера дерева и ветки,
// bare — ступени у входа не встают, без них.
import * as B from '../build/engine.js';
import { UW } from '../underworld.js';
import { canBuildAt, footAt } from '../build/zones.js';
import { ROADS } from '../valley-alps.js';
import { limbPoint } from '../mother-tree.js';
import { groundAt } from '../solids.js';
import { layout, entry, houseSteps } from './house.js';

export const env = { ground: (x, z, y) => footAt(x, y, z), zone: (x, z, y) => canBuildAt(x, y, z), me: '' };
const HILL = [24, 60];                 // на такой высоте над поляной живут в горах, м
const STEP = [-0.5, 1.7];              // насколько пол у входа ниже и выше земли: на порог ещё запрыгнуть
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

// верх фундаментов дома house в месте at: по самой высокой опоре под ним
export function floorAt(house, at, mirror, near) {
  const { cells, mi, mj, half: [w, d], P } = layout(house, mirror), spots = [];
  if (P.ring || P.star) for (let i = -w; i <= w; i++) for (let j = -d; j <= d; j++) spots.push([i, j]);
  else for (const [i, j] of cells) spots.push([i - mi, j - mj]);
  return Math.max(...spots.map(([i, j]) => { const [dx, dz] = B.rot(i * B.S, j * B.S, at.r); return B.freeFoundation(at.x + dx, at.z + dz, at.r, env.ground, 'fnd', near).y; }));
}
// Сначала фундаменты, которым есть на чём стоять, потом те, что висят на соседних
export function firmFirst(steps) {
  const n = steps.findIndex((s) => s.p?.t !== 'fnd'), head = steps.slice(0, n), loose = (s) => (B.leans(s.p, env.ground) ? 1 : 0);
  return [...head.sort((p, q) => loose(p) - loose(q)), ...steps.slice(n)];
}
// Встанет ли весь дом: возвращает место или null
function fits(house, at, mirror, near) {
  const y = floorAt(house, at, mirror, near), all = [], ok = (p) => !B.check(p, all, B.stability(all), env);
  const D = entry(house, at, y, mirror), door = D.way[0].door, walk = env.ground(door.x + D.out[0] * 1.9, door.z + D.out[1] * 1.9, y);
  if (y - walk < STEP[0] || y - walk > STEP[1]) return null;
  let bare = false;
  for (const { p } of firmFirst(houseSteps(house, at, y, { mirror }))) {
    if (!p) continue;
    if (!ok(p)) { if (p.t !== 'steps') return null; bare = true; continue; }
    all.push({ ...p, id: all.length + 1, g: 1, by: '', ...(p.t === 'heart' && { auth: [''] }), ...(B.isFnd(p.t) && B.leans(p, env.ground) && { hang: 1 }) });
  }
  return { y, bare };
}
// Место в горах для одного из домов houses. Ищем у дорог в гору: оттуда до дома точно дойти. reach(точка дороги, точка у входа) — есть ли тропа
export function hillSite(houses, busy, reach, rnd, tries = 900) {
  const pts = ROADS.filter((r) => r.hill).flatMap((r) => r.line.filter((q) => q[1] > HILL[0] && q[1] < HILL[1]));
  for (let n = 0; n < tries && pts.length; n++) {
    const q = pts[(rnd() * pts.length) | 0], a = rnd() * Math.PI * 2, d = 11 + rnd() * 16;
    const at = { x: +(UW.CX + q[0] + d * Math.cos(a)).toFixed(2), z: +(UW.CZ + q[2] + d * Math.sin(a)).toFixed(2), r: 0 }, y = env.ground(at.x, at.z, UW.Y0 + q[1] + 3);
    if (Math.abs(y - UW.Y0 - q[1]) > 8 || busy.some((o) => dist(o, at) < B.HEART_R * 2 + 3) || canBuildAt(at.x, y + 0.5, at.z)) continue;
    // лучше входом к дороге
    const face = Math.atan2(q[0] + UW.CX - at.x, q[2] + UW.CZ - at.z);
    for (const turn of [0, 0.5, -0.5, 1.1, -1.1]) {
      at.r = +(face + turn).toFixed(3);
      for (const house of houses) for (const mirror of [false, true]) {
        const got = fits(house, at, mirror, y + 0.5);
        if (!got) continue;
        const D = entry(house, at, got.y, mirror), [door] = D.way, front = [door.door.x + D.out[0] * 2.7, door.door.z + D.out[1] * 2.7];
        if (reach([UW.CX + q[0], UW.CZ + q[2]], front)) return { spot: { ...at, ...(got.bare && { bare: true }) }, house, mirror };
      }
    }
  }
  return null;
}
// Ветки, на которые бот умеет залезать, снизу вверх
export const rests = (t) => t.arms.filter((q) => q.rest).sort((p, q) => p.y - q.y);
// Дорожка по ветке от ствола; начало ветки спрятано в стволе, оттуда не идём
export function lane(arm, k1, k0 = 0.08) {
  const out = [];
  for (let k = k0; k <= k1 + 1e-6; k += 0.03) { const [x, y, z] = limbPoint(arm, k), g = groundAt(x, z, y + 1); if (Math.abs(g - y) < 1.5) out.push([x, g, z]); }
  return out;
}
// Место на ветке: дом стоит вдоль неё, входом к стволу
export function treeSite(giants, houses, busy, rnd) {
  const list = giants.map((t, tree) => [rnd(), t, tree]).sort((p, q) => p[0] - q[0]);
  for (const [, t, tree] of list) for (const [arm, b] of rests(t).slice(0, 2).entries()) {
    if (b.y - t.y > 32) continue;   // выше без отдыха не залезть, а лезть домой каждый день
    for (const house of houses) for (let k = 0.3; k < 0.62; k += 0.04) for (const mirror of [false, true]) {
      const [x, y, z] = limbPoint(b, k), [u, , v] = limbPoint(b, k - 0.05), at = { x: +x.toFixed(2), z: +z.toFixed(2), r: +Math.atan2(u - x, v - z).toFixed(3) };
      if (busy.some((o) => dist(o, at) < B.HEART_R * 2 + 3)) continue;
      // от ствола до входа должно остаться место: там бот слезает и ждёт
      const edge = (layout(house).half[1] + 0.5) * B.S + 1.4;
      if (lane(b, k).filter((q) => Math.hypot(q[0] - at.x, q[2] - at.z) > edge).length < 2) continue;
      const got = fits(house, at, mirror, y + 0.5);
      if (got) return { spot: { ...at, y: +got.y.toFixed(2), tree, arm, k: +k.toFixed(2), bare: true }, house, mirror };
    }
  }
  return null;
}
