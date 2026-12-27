import * as T from '../vendor/three.min.js';
import { groundAt, solidAt } from './solids.js';
import { waterAt } from './terrain.js';
import { heldGeometry } from './held-items.js';
import { SWING } from './player.js';
import { fly } from './crossbow.js';
import { sfx } from './sound.js';

// Огнемёт и молотов. Урон струи — WEAPONS.flame (bots/fight.js), сам огонь — build/fire.js, рецепты — RULES.recipes.
export const TORCH = {
  tank: 20, use: 2,      // бак: 20 пыли синих кристаллов, 2 в секунду
  reload: 3.5, tick: 0.4, range: 7, speed: 14,
};
export const THROW = { speed: 14, up: 3, g: 15, drop: 6 };
const HIT_AT = SWING * 0.42;
const blocked = (x, y, z) => solidAt(x, y, z, 0, true);

// Кого накрыла струя из точки o по направлению d длиной way: рядом узкая, дальше шире
export function scald(o, d, way, targets, solid) {
  return targets.filter((t) => {
    const y = Math.max(t.y + t.y0, Math.min(t.y + t.y1, o.y)), v = { x: t.x - o.x, y: y - o.y, z: t.z - o.z };
    const s = v.x * d.x + v.y * d.y + v.z * d.z;
    if (s < -0.2 || s > way + t.r) return false;
    if (Math.hypot(v.x - d.x * s, v.y - d.y * s, v.z - d.z * s) > t.r + 0.1 + 0.1 * s) return false;
    return !fly({ x: o.x, y: o.y, z: o.z }, { ...v }, 1, solid, []);
  });
}
// Куда упала бутылка: на землю под точкой удара. null — в воду, огня не будет
export function landing(o, ground = groundAt, water = waterAt) {
  const y = ground(o.x, o.z, o.y + 0.4), at = { x: o.x, y: o.y - y < THROW.drop ? y : o.y, z: o.z };
  return water(at.x, at.z) > at.y + 0.1 ? null : at;
}

export class FireArms {
  // targets() — кого можно задеть (Crossbow.list), aim(camera, from) — точка под прицелом, send(o, v, что) — показать друзьям
  constructor({ scene, player, inv, world, toast, fires, targets, aim, mark, send }) {
    Object.assign(this, { scene, player, inv, world, toast, fires, targets, aim, mark, send, tank: TORCH.tank, wait: 0, tick: 0, owe: 0, on: false, aimT: 0, cast: null, live: [] });
  }
  get id() { const pl = this.player; return pl.drawn === pl.held && pl.drawK > 0.9 && (pl.held === 'flamer' || pl.held === 'molotov') ? pl.held : ''; }
  get up() { return !!this.id; }
  get fuel() { return this.inv.free ? Infinity : this.inv.count('dust'); }
  get ready() { return this.id === 'molotov' || (this.id === 'flamer' && this.fuel > 0); }
  get loaded() { return this.id === 'molotov' ? !this.cast : this.wait <= 0 && this.fuel > 0; }
  get hint() { return this.id === 'molotov' ? `Бросить молотов · ${this.inv.count('molotov')}` : !this.fuel ? 'Нет топлива: добудь синие кристаллы' : this.wait > 0 ? 'Заправляю…' : `Топливо · ${this.inv.free ? '∞' : this.fuel}`; }
  get charge() { return this.id !== 'flamer' ? 1 : this.wait > 0 ? 1 - this.wait / TORCH.reload : this.fuel ? this.tank / TORCH.tank : 0; }

  // кнопку держат каждый кадр; tap — только что нажали
  press(camera, first, tap) {
    if (this.id === 'molotov') { if (tap && !this.cast) this.swing(camera, first); return; }
    if (this.id !== 'flamer') return;
    if (!this.fuel) { if (tap) { this.toast('Нет топлива. Его дают синие кристаллы'); sfx('click'); } return; }
    if (this.wait <= 0) { this.on = true; this.view = { camera, first }; }
  }
  // откуда и куда: от раструба к точке под прицелом
  line(camera, first, near) {
    const p = this.player.pos, d = camera.getWorldDirection(new T.Vector3());
    const eye = first ? camera.position.clone() : new T.Vector3(p.x, p.y + 1.05, p.z), at = this.aim(camera, first ? 0.3 : camera.position.distanceTo(eye));
    const o = eye.clone();
    if (first) { const side = new T.Vector3(-d.z, 0, d.x).normalize(); o.addScaledVector(side, 0.17); o.y -= 0.17; }
    const v = at.clone().sub(o);
    if (v.length() < 1.4) v.copy(d);
    v.normalize();
    // раструб вынесен вперёд, но не сквозь стену
    fly(o, v.clone().multiplyScalar(near), 1, blocked, []);
    return { o, d: v };
  }
  swing(camera, first) {
    const pl = this.player;
    pl.swingT = SWING; this.aimT = 0.6; sfx('swing', 0.7);
    this.cast = { t: HIT_AT, camera, first };
  }
  toss({ camera, first }) {
    if (!this.inv.count('molotov')) return;
    const { o, d } = this.line(camera, first, 0.5), v = d.multiplyScalar(THROW.speed);
    v.y += THROW.up;
    this.inv.remove('molotov', 1);
    this.lob(o, v, true);
    this.send(o, v, 'molotov');
  }
  lob(o, v, mine) {
    const m = new T.Mesh(heldGeometry('molotov'), this.player.m.tools.molotov.material);
    m.frustumCulled = false; this.scene.add(m);
    this.live.push({ m, o: new T.Vector3().copy(o), v: new T.Vector3().copy(v), mine, t: 0 });
  }
  spray() {
    const { camera, first } = this.view, { o, d } = this.line(camera, first, 0.55), end = o.clone();
    const wall = !!fly(end, d.clone().multiplyScalar(TORCH.range), 1, blocked, []), way = Math.max(0.3, end.distanceTo(o));
    this.jet = { o, d, way };
    if (this.tick > 0) return;
    this.tick = TORCH.tick;
    this.owe += TORCH.use * TORCH.tick; this.tank -= TORCH.use * TORCH.tick;
    for (; this.owe >= 1; this.owe--) if (!this.inv.free) this.inv.remove('dust', 1);
    let hit = false;
    for (const t of scald(o, d, way, this.targets(), blocked)) { t.hit(false, 'flame'); hit = true; }
    if (hit) this.mark(false);
    if (wall) this.world.send({ type: 'fire', kind: 'flame', x: end.x, y: end.y, z: end.z });
    this.send(o, d.clone().multiplyScalar(way), 'flame');
    if (this.tank <= 0.01) { this.tank = TORCH.tank; this.wait = TORCH.reload; sfx('click'); }
  }
  update(dt) {
    const pl = this.player;
    this.aimT -= dt; this.tick -= dt;
    if (this.wait > 0 && this.id === 'flamer' && (this.wait -= dt) <= 0) sfx('click', 1);
    pl.torchK = this.wait > 0 ? this.charge : 1;
    pl.torchOn = this.on;
    if (this.on && this.id === 'flamer' && this.fuel) {
      this.aimT = 0.4;
      this.spray();
      this.fires.stream(this.jet.o, this.jet.d, this.jet.way, dt, TORCH.speed);
    }
    this.on = false;
    if (this.cast && (this.cast.t -= dt) <= 0) { const c = this.cast; this.cast = null; if (this.id === 'molotov') this.toss(c); }
    const list = this.live.some((b) => b.mine) ? this.targets() : [];
    this.live = this.live.filter((b) => {
      b.t += dt;
      const hit = fly(b.o, b.v, dt, blocked, b.mine ? list : [], THROW.g);
      b.m.position.copy(b.o); b.m.rotation.set(b.t * 9, 0, b.t * 5);
      this.fires.flare(b.o);
      if (!hit && b.t < 6) return true;
      this.scene.remove(b.m);
      if (!hit) return false;
      const at = landing(b.o), far = b.o.distanceTo(pl.pos);
      if (far < 60) sfx(at ? 'barrelBreak' : 'splash', Math.max(0.15, 0.9 - far / 70));
      if (at && b.mine) this.world.send({ type: 'fire', kind: 'molotov', ...at });
      return false;
    });
  }
}
