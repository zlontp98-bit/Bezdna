// Толчок: столкнуть со стены того, кто по ней лезет. Правила одни для игрока, ботов и друзей по игре вместе.
// Удержался или нет, решает случай: чем меньше у цели сил и чем чаще её толкают, тем вернее она сорвётся.
// Сорванный первые метры летит кубарем и схватиться не может (CATCH.loose в player.js), потом у него есть короткое окно.
import { ST, CATCH } from './player.js';
import { inSight } from './solids.js';
import { sfx } from './sound.js';

export const SHOVE = {
  reach: 2, high: 2.4,       // докуда достаёт вбок и по высоте, м
  base: 0.3, weak: 0.4,      // шанс столкнуть свежего; прибавка, если сил совсем нет
  combo: 0.25, memory: 4,    // прибавка за каждый толчок до этого, с — сколько он помнится
  hang: 0.1,                 // толкает, сам вися на стене: замах слабее
  jolt: 12,                  // сил теряет тот, кто удержался
  cost: 12, spare: 20,       // сил тратит толкающий на стене; если их меньше spare — не толкается
  cd: 1.2, at: 0.16,         // передышка между толчками; через сколько после замаха толчок доходит, с
  out: 3.6, side: 1.2,       // с какой скоростью отлетает от стены и вбок от толкнувшего, м/с
};
const from = { x: 0, y: 0, z: 0 }, to = { x: 0, y: 0, z: 0 };

// Достаёт ли a до b, который лезет по стене. a и b — герой, бот или друг: { pos, climbing }
export function canShove(a, b, slack = 0) {
  if (!b.climbing) return false;
  const p = a.pos, q = b.pos;
  if (Math.hypot(p.x - q.x, p.z - q.z) > SHOVE.reach + slack || Math.abs(p.y - q.y) > SHOVE.high + slack) return false;
  // с края вниз достают до рук, снизу — до ног
  from.x = p.x; from.y = p.y + 1.1; from.z = p.z;
  to.x = q.x; to.y = q.y + (q.y < p.y - 0.5 ? 1.6 : q.y > p.y + 0.5 ? 0.3 : 1.1); to.z = q.z;
  return inSight(from, to);
}
export const strongEnough = (a) => !a.climbing || a.st > SHOVE.spare;

const combo = (v) => (v.jolt && v._clk - v.jolt.at < SHOVE.memory ? v.jolt.n : 0);
// Шанс, что v сорвётся от следующего толчка
export function chance(v, hanging = false) {
  return Math.max(0.1, Math.min(0.95, SHOVE.base + SHOVE.weak * (1 - v.st / ST.max) + SHOVE.combo * combo(v) - (hanging ? SHOVE.hang : 0)));
}
// Героя v толкнул by. true — сорвался
export function shoved(v, by, rnd = Math.random) {
  if (rnd() >= chance(v, by.climbing)) {
    v.jolt = { n: combo(v) + 1, at: v._clk || 0 };
    v.spend(SHOVE.jolt);
    return false;
  }
  const f = v.face || v.n, fx = f.nx ?? f.x, fz = f.nz ?? f.z, l = Math.hypot(fx, fz) || 1, nx = fx / l, nz = fz / l;
  const dx = v.pos.x - by.pos.x, dz = v.pos.z - by.pos.z, d = Math.hypot(dx, dz) || 1;
  v.letGo();
  v.vel.set(nx * SHOVE.out + dx / d * SHOVE.side, 1, nz * SHOVE.out + dz / d * SHOVE.side);
  v.jolt = null;
  v.loose = { y: v.pos.y - CATCH.loose, nx, nz };
  return true;
}

// Толчки игрока. foes — Bots или Rivals: list и shove(цель)
export class Shover {
  constructor({ player, foes }) { Object.assign(this, { player, foes, cd: 0, blow: null, target: null }); }
  find(yaw) {
    const pl = this.player, p = pl.pos;
    this.target = null;
    if (pl.swimming || pl.ride || pl.down || pl.web || pl.mantle || (!pl.climbing && !pl.grounded) || !strongEnough(pl)) return;
    let bd = 1e9;
    for (const b of this.foes.list) {
      if (b.hp <= 0 || b.gone || b.hidden || !b.av.climbing) continue;
      const q = b.av.pos, d = Math.hypot(q.x - p.x, q.z - p.z), far = d + Math.abs(q.y - p.y);
      if (far >= bd) continue;
      if (!pl.climbing && d > 1 && (-(q.x - p.x) * Math.sin(yaw) - (q.z - p.z) * Math.cos(yaw)) / d < 0.3) continue;   // не перед героем
      if (canShove(pl, b.av)) { bd = far; this.target = b; }
    }
  }
  get hint() { return `Столкнуть: ${this.target.name}`; }
  update(dt, want, yaw) {
    this.find(yaw);
    this.cd -= dt;
    const pl = this.player;
    if (this.blow && (this.blow.at -= dt) <= 0) {
      const { b } = this.blow;
      this.blow = null;
      if (b.hp > 0 && canShove(pl, b.av, 0.4)) this.foes.shove(b, this.foes.hero);
    }
    if (!want || !this.target || this.cd > 0) return;
    const q = this.target.av.pos;
    if (pl.climbing) pl.spend(SHOVE.cost); else pl.facing = Math.atan2(q.x - pl.pos.x, q.z - pl.pos.z);
    pl.shoveAt(q); this.cd = SHOVE.cd;
    sfx('swing', 0.5);
    this.blow = { b: this.target, at: SHOVE.at };
  }
}
