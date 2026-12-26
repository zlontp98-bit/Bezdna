import * as P from './lift-plan.js';
import { miner, BLOCKS, CRATES, CASKS } from './lift-view.js';
import { SWING } from './player.js';
import { ITEMS } from './inventory.js';
import { sfx } from './sound.js';

// «Фонарщики» — потерянные рудокопы, что стерегут станцию. Ходят по платформе с красными
// фонарями, замечают героя, гонятся и бьют киркой. На пути, в клеть и в штольню не заходят.
const { hypot, sin, cos, atan2, min, max, PI } = Math;
export const FOE = { hp: 4, hurt: 12, see: 12, lose: 19, walk: 1.15, run: 4.1, reach: 1.7, windup: 0.55, rest: 1.35, respawn: 300 };
const AREA = { x0: P.HALL.x0 + 1, x1: P.HALL.edge - 0.8, z0: P.HALL.z0 + 1.2, z1: -22 };
const POSTS = [[161.5, -31, 164.6, -40], [159, -48, 164.5, -46], [160.5, -60, 163.8, -56]];
const WALLS = [...BLOCKS, ...CRATES.map(([x, z]) => [x, z, 0.75]), ...CASKS.map(([x, z]) => [x, z, 0.55])];
const within = (x, z) => x > AREA.x0 - 1 && x < AREA.x1 + 1 && z > AREA.z0 - 1 && z < AREA.z1 + 1.5;
export const foeLoot = (rnd = Math.random) => ({ glub: 3 + Math.floor(rnd() * 5), ...(rnd() < 0.3 ? { glow_pebble: 1 } : rnd() < 0.3 ? { ration: 1 } : {}) });

export class Miners {
  constructor({ scene, player, inv, toast, vitals }) {
    Object.assign(this, { player, inv, toast, vitals });
    this.cd = 0; this.blow = null;
    this.list = POSTS.map(([ax, az, bx, bz], i) => {
      const m = miner(); scene.add(m.root);
      return { ...m, i, a: [ax, az], b: [bx, bz], x: ax, z: az, to: 1, yaw: 0, hp: FOE.hp, state: 'walk', t: i * 1.7, step: 0, speed: 0, flinch: 0, gone: 0 };
    });
  }
  find() {
    const p = this.player.pos, reach = this.player.held === 'spear' ? 2.7 : 2.05;
    if (Math.abs(p.y - P.ST) > 1.7) return null;
    let best = null, near = reach;
    for (const f of this.list) {
      const d = hypot(f.x - p.x, f.z - p.z);
      if (f.hp > 0 && d < near) { near = d; best = f; }
    }
    return best;
  }
  swing(f) {
    if (this.cd > 0) return;
    const pl = this.player;
    pl.facing = atan2(f.x - pl.pos.x, f.z - pl.pos.z);
    pl.swingT = this.cd = SWING;
    this.blow = { f, at: SWING * 0.42 };
  }
  hit(f) {
    if (f.hp <= 0) return;
    const p = this.player.pos, d = hypot(f.x - p.x, f.z - p.z) || 1;
    f.hp -= this.player.held === 'spear' ? 2 : 1;
    f.flinch = 0.32; f.state = 'chase'; sfx('barrel', 0.5);
    this.move(f, (f.x - p.x) / d * 0.35, (f.z - p.z) / d * 0.35);
    if (f.hp > 0) return;
    f.state = 'dead'; f.t = 0; f.gone = FOE.respawn; sfx('bonk', 0.9);
    const { got } = this.inv.collect(foeLoot());
    const names = Object.entries(got).map(([id, n]) => '+' + n + ' ' + ITEMS[id].icon).join('  ');
    this.toast(names || 'Рюкзак полон');
  }
  move(f, dx, dz) {
    let x = f.x + dx, z = f.z + dz;
    for (const [cx, cz, r] of WALLS) {
      const ex = x - cx, ez = z - cz, d = hypot(ex, ez) || 1, m = r + 0.42;
      if (d < m) { x = cx + ex / d * m; z = cz + ez / d * m; }
    }
    for (const o of this.list) if (o !== f && o.hp > 0) {
      const ex = x - o.x, ez = z - o.z, d = hypot(ex, ez) || 1;
      if (d < 0.95) { x = o.x + ex / d * 0.95; z = o.z + ez / d * 0.95; }
    }
    f.x = max(AREA.x0, min(AREA.x1, x)); f.z = max(AREA.z0, min(AREA.z1, z));
  }
  update(dt, shown) {
    this.cd -= dt;
    if (this.blow && (this.blow.at -= dt) <= 0) { const { f } = this.blow; this.blow = null; this.hit(f); }
    const p = this.player.pos, near = Math.abs(p.y - P.ST) < 2.5 && within(p.x, p.z);
    for (const f of this.list) {
      f.root.visible = shown && (f.hp > 0 || f.t < 2.2);
      if (f.hp <= 0) {
        f.t += dt; f.gone -= dt;
        // новый приходит, только когда героя на станции нет
        if (f.gone <= 0 && (Math.abs(p.y - P.ST) > 15 || hypot(p.x - f.a[0], p.z - f.a[1]) > 45)) {
          Object.assign(f, { hp: FOE.hp, state: 'walk', t: 0, x: f.a[0], z: f.a[1], to: 1 });
        }
      } else if (shown) this.think(f, dt, near, p);
      if (f.root.visible) this.pose(f);
    }
  }
  think(f, dt, near, p) {
    const dx = p.x - f.x, dz = p.z - f.z, d = hypot(dx, dz);
    f.flinch = max(0, f.flinch - dt); f.t += dt;
    if (f.state === 'walk' && near && d < FOE.see && this.vitals.hp > 0) { f.state = 'chase'; sfx('ouch', 0.25); }
    if (f.state === 'chase' && (!near || d > FOE.lose)) { f.state = 'walk'; f.t = 0; }
    let want = 0, gx = 0, gz = 0;
    if (f.state === 'strike') {
      f.yaw = atan2(dx, dz);
      if (!f.landed && f.t >= FOE.windup) {
        f.landed = true; sfx('swing', 0.8);
        if (d < FOE.reach + 0.45 && Math.abs(p.y - P.ST) < 1) {
          this.vitals.hurt(FOE.hurt, 'miner');
          this.player.vel.x += dx / (d || 1) * 5; this.player.vel.z += dz / (d || 1) * 5;
        }
      }
      if (f.t > FOE.windup + 0.35) { f.state = 'chase'; f.wait = FOE.rest - 0.35; f.landed = false; }
    } else if (f.state === 'chase') {
      f.wait = max(0, (f.wait || 0) - dt);
      if (d < FOE.reach && !f.wait && !f.flinch) { f.state = 'strike'; f.t = 0; f.landed = false; } else if (d > FOE.reach * 0.8) { want = FOE.run; gx = dx; gz = dz; } else f.yaw = atan2(dx, dz);
    } else {
      const [tx, tz] = f.to ? f.b : f.a; gx = tx - f.x; gz = tz - f.z;
      if (hypot(gx, gz) < 0.4) { if (f.t > 3) { f.to = 1 - f.to; f.t = 0; } } else { want = FOE.walk; f.t = 0; }
    }
    if (f.flinch) want = 0;
    f.speed += (want - f.speed) * min(1, dt * 8);
    const l = hypot(gx, gz);
    if (l > 0.01 && f.speed > 0.05) {
      const goal = atan2(gx, gz), turn = atan2(sin(goal - f.yaw), cos(goal - f.yaw));
      f.yaw += turn * min(1, dt * 7);
      this.move(f, gx / l * f.speed * dt, gz / l * f.speed * dt);
    }
    f.step += f.speed * dt * 2.3;
  }
  pose(f) {
    const dead = f.hp <= 0 ? min(1, f.t / 0.55) : 0, k = min(1, f.speed / 3), a = sin(f.step) * (0.35 + 0.4 * k) * min(1, f.speed);
    f.root.position.set(f.x, P.ST + (f.hp <= 0 ? -max(0, f.t - 1.4) * 0.9 : Math.abs(cos(f.step)) * 0.05 * k), f.z);
    f.root.rotation.set(-dead * dead * PI / 2 - f.flinch * 0.7, f.yaw, 0, 'YXZ');
    f.legs[0].rotation.x = a; f.legs[1].rotation.x = -a;
    f.lamp.rotation.x = -0.5 - k * 0.25 + sin(f.step * 0.5) * 0.12;
    const s = f.state === 'strike' ? (f.t < FOE.windup ? -2.6 * min(1, f.t / FOE.windup) : -2.6 + 3.1 * min(1, (f.t - FOE.windup) / 0.13)) : -0.35 - a * 0.5;
    f.pick.rotation.x = s; f.body.rotation.x = 0.1 + k * 0.12;
  }
}
