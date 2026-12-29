// Дом не на поляне: в горах и на ветке большого дерева (места ищет sites.js). Добавляется к классу Bots (bots.js).
// На дерево бот поднимается по коре (bark.js), дальше идёт по ветке ко входу; вниз — так же.
import * as B from '../build/engine.js';
import { uwGround } from '../underworld.js';
import { solidObjectAt } from '../solids.js';
import { footAt } from '../build/zones.js';
import { hillSite, treeSite, rests, lane } from './sites.js';
import { layout } from './house.js';

const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const run = (g) => { for (;;) { const r = g.next(); if (r.done) return r.value; } };

export const Perches = {
  // Место для группы: где — 'hill', 'tree' или '' (поляна). null — не нашлось
  findSite(where, houses, busy) {
    if (where === 'tree') return treeSite(this.giants, houses, busy, this.rnd);
    if (where !== 'hill') return null;
    // тропа от дороги до порога: пологая, без стенок выше человека, и площадка у входа ровная
    const N = this.nav, path = (a, b) => {
      const r = run(N.path(a[0], a[1], b[0], b[1], 1, null, 3000));
      return !!r && r.every((k, i) => !i || Math.abs(N.height(k) - N.height(r[i - 1])) < 1.9) && [-1.5, 0, 1.5].every((x) => [-1.5, 0, 1.5].every((z) => Math.abs(N.height(N.cell(b[0] + x, b[1] + z)) - N.height(N.cell(...b))) < 1.6 || Math.hypot(x, z) > 2));
    };
    return hillSite(houses, busy, path, this.rnd);
  },
  // Где у дома стоят и ждут: точки у входа [x, y, z] (на поляне хватает porch)
  yardOf(H) {
    const { spot, entry: E } = H, [ox, oz] = E.out, { door } = E.way[0];
    H.lane = H.yard = null;
    if (H.big) {   // двор клана: перед домом, между ним и стеной
      H.yard = Array.from({ length: 14 }, (_, k) => { const [dx, dz] = B.rot((k % 7 - 3) * 2.6 + 1.2, 9.8 + (k > 6 ? 1.7 : 0), spot.r), x = spot.x + dx, z = spot.z + dz; return [x, uwGround(x, z), z]; });
      return;
    }
    if (spot.tree !== undefined) {
      const edge = (layout(H.house).half[1] + 0.5) * B.S + 1.4;
      H.lane = lane(rests(this.giants[spot.tree])[spot.arm], spot.k).filter((q) => Math.hypot(q[0] - spot.x, q[2] - spot.z) > edge);
      H.yard = H.lane.slice(-3).reverse();
    } else {
      const y0 = uwGround(door.x + ox * 2, door.z + oz * 2) ?? door.y, home = uwGround(spot.x, spot.z);
      if (home < this.meadowTop) return;
      const out = [];
      for (const d of [3.6, 5, 6.4, 2.2]) for (const w of [1, -0.4, -1.8, 2.4]) {
        const x = door.x + ox * d - oz * w, z = door.z + oz * d + ox * w, y = this.nav.height(this.nav.cell(x, z));
        if (out.length < 3 && Math.abs(y - y0) < 1.8 && !out.some((q) => Math.hypot(q[0] - x, q[2] - z) < 1.2)) out.push([x, uwGround(x, z), z]);
      }
      if (out.length) H.yard = out;
    }
  },
  // Высота, на которой можно стоять снаружи у дома H, или null
  land(H, x, z) {
    if (H?.lane) { const y = footAt(x, H.spot.y, z); return y > H.spot.y - 2.5 ? y : null; }
    const y = uwGround(x, z);
    if (y === null) return null;
    const N = this.nav, free = (i, j) => Math.abs(N.height(N.cell(x + i, z + j)) - y) < 1.6;
    if (N.height(N.cell(x, z)) < 1e8) return y;
    // метровая клетка задевает фундамент, а в самой точке пусто и рядом можно стоять
    return !solidObjectAt(x, y + 0.5, z, 0, true) && !solidObjectAt(x, y + 1.2, z, 0, true) && [[1, 0], [-1, 0], [0, 1], [0, -1]].some((q) => free(...q)) ? y : null;
  },
  // Стоит на своей ветке: у дома, в нём или на дорожке к нему
  aloft(b, p = b.av.pos) {
    const { lane: L, spot } = b.home;
    return !!L && Math.abs(p.y - spot.y) < 6 && (flat(p, spot) < 11 || L.some((q) => Math.hypot(q[0] - p.x, q[2] - p.z) < 4));
  },
  // Место (x, z) — у своего дома на дереве, а не на земле под ним
  upstairs(b, x, z, y) { const { lane: L, spot } = b.home; return !!L && Math.hypot(x - spot.x, z - spot.z) < 11 && !(y < spot.y - 6); },
  // Залезть к своему дому
  *mount(b) {
    const { spot, lane: L } = b.home, t = this.giants[spot.tree], p = b.av.pos, doing = b.doing;
    b.doing = 'лезет домой на дерево';
    if (!(yield* this.scale(b, t, spot.arm + 1))) {
      // сорвался или не нашёл дороги: если никто не видит, поднимается без показа
      if (b.hp <= 0) return false;
      this.diary.note('tree', b, p, `не залез домой, высота ${Math.round(p.y - t.y)}`);
      yield* this.unseen(b, 20);
      if (b.hp <= 0) return false;
      this.place(b, ...L[0]);
    }
    if (!(yield* this.trek(b, L, true)) && b.hp > 0 && !this.aloft(b)) return false;
    b.doing = doing;
    return b.hp > 0;
  },
  // Со своей ветки на землю
  *dismount(b) {
    const { spot, lane: L } = b.home, p = b.av.pos, doing = b.doing;
    yield* this.exit(b);
    if (b.hp <= 0) return;
    b.doing = 'слезает с дерева';
    const near = L.reduce((m, q, k) => (Math.hypot(q[0] - p.x, q[2] - p.z) < Math.hypot(L[m][0] - p.x, L[m][2] - p.z) ? k : m), 0);
    b.av.held = null;
    for (let k = 0; k < 3 && b.hp > 0 && !(yield* this.trek(b, L.slice(0, near + 1).reverse(), true)); k++) yield* this.wait(0.5);
    if (b.hp > 0) yield* this.shinDown(b, this.giants[spot.tree], true);
    b.doing = doing;
  },
};
