import * as T from '../vendor/three.min.js';
import { groundAt, solidAt } from './solids.js';
import { sight } from './bots/fight.js';
import { RULES } from './world.js';
import { sfx } from './sound.js';

// Взрывчатка: положить под стену, отбежать, взрыв. Что сломается, решает мир (world.js, blowUp),
// тут — куда положить, вид заряда, вспышка и урон герою и ботам.
const R = RULES.bomb, WARN = 25;   // дальше WARN м взрыв слышно тихо
const cube = new T.BoxGeometry(), ball = new T.IcosahedronGeometry(1, 1);
const flat = (hex) => new T.MeshBasicMaterial({ color: new T.Color(hex).convertSRGBToLinear() });
const FIRE = ['hot', 'fire', 'red'];

export class Bombs {
  constructor({ scene, player, inv, world, toast, hurt, bots, spiders, beasts }) {
    Object.assign(this, { scene, player, inv, world, toast, hurt, bots, spiders, beasts, spot: null, wait: 0, live: new Map(), booms: [] });
    this.mats = { bag: flat(0x9a5d34), strap: flat(0x493037), gem: flat(0xb46bff), dust: flat(0x6b625c), hot: flat(0xffe27a), fire: flat(0xff9326), red: flat(0xe8481c), smoke: flat(0x4d4544) };
    world.on((ev) => this.onEvent(ev));
  }
  onEvent(ev) {
    if (ev.type === 'bombSet') {
      const g = new T.Group();
      for (const [m, w, h, d, y] of [['bag', 0.46, 0.34, 0.34, 0.17], ['strap', 0.48, 0.09, 0.36, 0.17]]) {
        const b = new T.Mesh(cube, this.mats[m]);
        b.scale.set(w, h, d); b.position.y = y; g.add(b);
      }
      const gem = new T.Mesh(ball, this.mats.gem);
      gem.scale.set(0.09, 0.12, 0.2); gem.position.y = 0.18; g.add(gem);
      const lamp = new T.Mesh(ball, flat(0xffffff));
      lamp.scale.setScalar(0.09); lamp.position.y = 0.4; g.add(lamp);
      g.position.set(ev.x, ev.y, ev.z);
      this.scene.add(g);
      this.live.set(ev.id, { g, lamp, at: ev.at, beep: 0 });
      if (ev.by === this.world.me) { this.wait = 0; this.inv.remove('charge', 1); sfx('build'); this.toast(`💣 Отойди! Взрыв через ${R.fuseMs / 1000} секунд`); }
    }
    if (ev.type === 'bDenied' && ev.by === this.world.me) this.wait = 0;
    if (ev.type === 'bombBoom') {
      const b = this.live.get(ev.id);
      if (b) { this.drop(b); this.live.delete(ev.id); }
      this.boom(ev);
    }
  }
  drop(b) { this.scene.remove(b.g); b.lamp.material.dispose(); }
  // урон живому в точке q: рядом сильно, к краю слабее, за стеной — четверть
  harm(ev, q) {
    const d = Math.hypot(q.x - ev.x, q.y - ev.y, q.z - ev.z);
    return d >= R.hurtR ? 0 : R.hurt * (1 - d / R.hurtR) * (sight(q, ev) ? 1 : 0.25);
  }
  boom(ev) {
    const p = this.player.pos, far = Math.hypot(p.x - ev.x, p.y - ev.y, p.z - ev.z);
    if (far < 90) { const v = far < WARN ? 1 : 0.45; sfx('rockBreak', v); sfx('barrelBreak', v); sfx('land', v); }
    const n = this.harm(ev, p);
    if (n > 0 && this.hurt(n, ev.by)) {
      const d = Math.hypot(p.x - ev.x, p.z - ev.z) || 1;
      this.player.vel.x += (p.x - ev.x) / d * 6; this.player.vel.z += (p.z - ev.z) / d * 6;
    }
    // ботов ведёт хозяин мира
    const B = this.bots();
    if (B) {
      const by = ev.by === this.world.me ? B.hero : B.list.find((b) => b.id === ev.by);
      for (const b of by ? [...B.list] : []) if (b !== by) { const dmg = this.harm(ev, b.av.pos); if (dmg > 0) B.wound(b, dmg, by); }
    }
    if (ev.by === this.world.me) for (const m of [this.spiders, this.beasts]) m?.blast((q) => this.harm(ev, q));
    if (far > 140) return;
    // непрозрачные клубы: раздулись и сжались. Огонь гаснет быстро, дым поднимается дольше
    const g = new T.Group(), puffs = [], bits = [];
    g.position.set(ev.x, ev.y + 0.6, ev.z);
    for (let i = 0; i < 16; i++) {
      const a = i * 2.4, r = i < 1 ? 0 : 0.45 + (i % 4) * 0.3, smoke = i > 9, m = new T.Mesh(ball, this.mats[smoke ? 'smoke' : FIRE[i % 3]]);
      m.position.set(Math.cos(a) * r, (i % 3) * 0.35, Math.sin(a) * r); m.rotation.set(a, i, 0);
      g.add(m);
      puffs.push({ m, big: i < 1 ? 1.5 : 0.6 + (i % 5) * 0.13, life: smoke ? 1.3 : 0.5 + (i % 3) * 0.08, wait: smoke ? 0.18 : 0, up: smoke ? 1.7 : 0.6 });
    }
    for (let i = 0; i < 18; i++) {
      const m = new T.Mesh(cube, i % 3 ? this.mats.dust : this.mats.bag), a = i * 2.4, s = 0.08 + (i % 4) * 0.05;
      m.scale.setScalar(s); g.add(m);
      bits.push({ m, v: new T.Vector3(Math.cos(a) * (3 + i % 5), 4 + i % 6, Math.sin(a) * (3 + i % 5)) });
    }
    this.scene.add(g);
    this.booms.push({ g, puffs, bits, t: 0 });
  }
  // куда ляжет заряд: перед героем, а если там стена — вплотную к ней
  find(yaw) {
    this.spot = null;
    const pl = this.player, p = pl.pos;
    if (this.inv.held?.id !== 'charge' || !pl.grounded || pl.climbing || pl.swimming || pl.ride || pl.down) return;
    const dx = -Math.sin(yaw), dz = -Math.cos(yaw);
    let s = 0;
    const low = (k) => Math.abs(groundAt(p.x + dx * k, p.z + dz * k, p.y + 0.5) - p.y) >= 1.2;
    // впереди край крыши или обрыв — кладём у самого края, а не отказываем
    while (s < 1.9 && !solidAt(p.x + dx * (s + 0.3), p.y + 0.6, p.z + dz * (s + 0.3))) { if (low(s + 0.3)) break; s += 0.1; }
    const x = p.x + dx * s, z = p.z + dz * s, y = groundAt(x, z, p.y + 0.5);
    if (Math.abs(y - p.y) < 1.2) this.spot = { x, y, z };
  }
  place() {
    if (!this.spot || this.wait > 0) return;
    this.wait = 2;   // ответ хозяина игры может идти долго: второй раз сразу не просим
    this.world.send({ type: 'bomb', ...this.spot });
  }
  update(dt, yaw) {
    this.wait -= dt;
    this.world.tickBombs();
    this.find(yaw);
    const now = this.world.now();
    for (const [id, b] of this.live) {
      const left = (b.at + R.fuseMs - now) / 1000;
      if (left < -5) { this.drop(b); this.live.delete(id); continue; }   // связь пропала
      b.beep -= dt;
      const on = b.beep > 0;
      b.lamp.material.color.setHex(on ? 0xff1208 : 0x1c0303);
      if (b.beep < -Math.max(0.08, left * 0.12)) { b.beep = 0.1; if (b.g.position.distanceTo(this.player.pos) < WARN) sfx('click'); }
    }
    this.booms = this.booms.filter((e) => {
      e.t += dt;
      for (const q of e.puffs) {
        const k = Math.max(0, Math.min(1, (e.t - q.wait) / q.life));
        q.m.scale.setScalar(Math.max(0.001, q.big * Math.sin(Math.PI * Math.sqrt(k)))); q.m.position.y += q.up * dt;
      }
      for (const b of e.bits) { b.v.y -= 14 * dt; b.m.position.addScaledVector(b.v, dt); b.m.rotation.x += dt * 9; }
      if (e.t < 1.5) return true;
      this.scene.remove(e.g);
      return false;
    });
  }
}
