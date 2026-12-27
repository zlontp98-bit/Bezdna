import * as T from '../vendor/three.min.js';
import { waterAt } from './terrain.js';
import { groundAt, solidAt } from './solids.js';
import { heldGeometry, ROD_TIP } from './held-items.js';
import { DEEP_Y, FISH, fishable, pickFish, rawId } from './fish.js';
import { ITEMS } from './inventory.js';
import { SWING } from './swing.js';
import { propMaterial } from './flora.js';
import { sfx } from './sound.js';

// Рыбалка: закинул — ждёшь — поплавок нырнул — подсёк. Кто водится и что даёт — fish.js.
//   '' → fly (поплавок летит) → wait (ждём, бывают ложные поклёвки) → bite (жми!) → pull (рыба летит в руки) → ''
export const ROD = {
  near: 2.5, far: 10,      // куда добивает, м
  leash: 14,               // отошёл дальше — леска сматывается
  wait: [4, 11],           // через сколько секунд клюнет
  bite: 1.3, sharp: 0.45,  // сколько ждёт рыба; подсёк быстрее sharp — чётко, редкие попадаются вдвое чаще
  fly: 0.6, pull: 0.75,
};
const _a = new T.Vector3(), _b = new T.Vector3(), _c = new T.Vector3(), _d = new T.Vector3(), _e = new T.Vector3();
export const TIP = new T.Vector3(0.05, ROD_TIP, 0);
const lerp = (a, b, k) => a + (b - a) * k;

// Поплавок с леской: у игрока и у ботов один и тот же
const N = 14;
class Tackle {
  constructor(scene, mats) {
    this.scene = scene;
    this.bob = new T.Mesh(heldGeometry('float'), mats.model);
    const g = new T.BufferGeometry(), index = [];
    g.setAttribute('position', new T.BufferAttribute(new Float32Array((N + 1) * 6), 3));
    for (let i = 0; i < N; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    g.setIndex(index);
    this.line = new T.Mesh(g, mats.line);
    this.bob.frustumCulled = this.line.frustumCulled = false;
    this.line.renderOrder = 3;
    this.show(false);
    scene.add(this.bob, this.line);
  }
  show(on) { this.bob.visible = this.line.visible = on; }
  // леска — узкая лента лицом к камере: обычная линия на телефоне почти не видна. sag — насколько провисла, м
  draw(tip, end, camera, sag) {
    const P = this.line.geometry.attributes.position, eye = camera.position;
    _d.subVectors(end, tip);
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      _a.copy(tip).addScaledVector(_d, t); _a.y -= sag * 4 * t * (1 - t);
      _b.subVectors(eye, _a);
      const w = 0.0016 + 0.0011 * _b.length();
      _c.crossVectors(_d, _b).normalize().multiplyScalar(w);
      P.setXYZ(i * 2, _a.x + _c.x, _a.y + _c.y, _a.z + _c.z); P.setXYZ(i * 2 + 1, _a.x - _c.x, _a.y - _c.y, _a.z - _c.z);
    }
    P.needsUpdate = true;
  }
  remove() { this.scene.remove(this.bob, this.line); this.line.geometry.dispose(); }
}

export class Fishing {
  // toss — положить рыбу на землю, если рюкзак полон
  constructor({ scene, player, inv, toast, toss, rnd = Math.random }) {
    Object.assign(this, { scene, player, inv, toast, toss, rnd, state: '', t: 0, spot: null, at: new T.Vector3(), dip: 0, others: new Map(), rings: [], drops: [], caught: 0 });
    this.mats = { model: player.m.tools.rod.material, line: new T.MeshBasicMaterial({ color: 0xf4f1e6, transparent: true, opacity: 0.8, depthWrite: false, side: T.DoubleSide }) };
    this.my = new Tackle(scene, this.mats);
    this.fish = new T.Mesh(heldGeometry('float'), propMaterial());   // свет как у вещей на земле: у героя он ярче и выбеливал рыбу
    this.fish.visible = false; this.fish.frustumCulled = false;
    scene.add(this.fish);
    this.ringGeo = new T.RingGeometry(0.86, 1, 28).rotateX(-Math.PI / 2);
    this.dropGeo = new T.SphereGeometry(0.024, 6, 4);
    this.dropMat = new T.MeshBasicMaterial({ color: 0xcfeff2 });
  }
  get up() { const p = this.player; return p.held === 'rod' && p.drawn === 'rod' && p.drawK > 0.9; }
  get can() { return !!this.state || (this.up && !!this.spot); }
  get hint() {
    return { '': 'Закинуть удочку', fly: '', wait: 'Жди, пока нырнёт', bite: 'ТЯНИ!', pull: '' }[this.state];
  }
  // место для поплавка по направлению взгляда: куда смотрим, а если там берег — дальше или ближе
  look(yaw, pitch) {
    this.spot = null;
    const p = this.player.pos;
    if (!this.up || !this.player.grounded) return;
    const dx = -Math.sin(yaw), dz = -Math.cos(yaw), want = Math.max(ROD.near, Math.min(ROD.far, 1.6 / Math.max(0.12, Math.tan(Math.max(0.05, pitch)))));
    for (const d of [want, 6, 8, 10, 4.5, 3, ROD.near]) {
      const x = p.x + dx * d, z = p.z + dz * d, lv = fishable(x, z, p.y, waterAt, groundAt);
      if (lv === null || lv > p.y + 1 || lv < p.y - 9) continue;
      // поплавок должно быть видно: между глазами и водой нет ни стены, ни камня
      let wall = false;
      for (let k = 0.1; k < 0.97 && !wall; k += 0.06) wall = solidAt(p.x + dx * d * k, lerp(p.y + 1.5, lv + 0.2, k), p.z + dz * d * k, 0, true);
      if (!wall) { this.spot = { x, y: lv, z }; return; }
    }
  }
  // кнопка: закинуть, подсечь или смотать
  press() {
    if (!this.state) {
      if (!this.spot || !this.up) return;
      this.to('fly'); Object.assign(this.at, this.spot);
      this.player.swingT = SWING; this.player.rodPull = false;
      sfx('swing', 0.8);
    } else if (this.state === 'bite') this.hook();
    else if (this.state === 'wait') { this.jerk(); this.toast(this.dip > 0.2 ? 'Рано! Рыба только пробовала' : 'Смотал леску'); this.stop(); }
  }
  to(s) { this.state = s; this.t = 0; }
  jerk() { this.player.swingT = SWING; this.player.rodPull = true; }
  stop() { this.to(''); this.dip = 0; this.player.rodBite = 0; this.my.show(false); this.fish.visible = false; }
  settle() { this.to('wait'); this.wait = lerp(...ROD.wait, this.rnd()); this.nibble = this.rnd() < 0.55 ? this.wait * (0.35 + 0.35 * this.rnd()) : -1; }
  hook() {
    const sharp = this.t < ROD.sharp;
    this.kind = pickFish(this.rnd(), this.at.y < DEEP_Y, sharp); this.sharp = sharp;
    this.jerk(); this.to('pull');
    this.fish.geometry = heldGeometry(rawId(this.kind));
    this.splash(this.at, 1); sfx('splash', 0.7);
  }
  land() {
    const id = rawId(this.kind), F = FISH[this.kind];
    if (this.inv.add(id, 1)) this.toss({ id, n: 1 });
    this.caught++;
    this.toast(`+1 ${ITEMS[id].icon} ${F.name}${F.rare ? ' · редкая!' : ''}${F.toxic ? ' · ☠ сырой не ешь' : ''}${this.sharp ? ' · чёткая подсечка' : ''}`);
    this.stop();
  }
  splash(at, k) {
    this.ring(at, 0.9 * k);
    for (let i = 0; i < 9; i++) {
      const m = new T.Mesh(this.dropGeo, this.dropMat), a = i * 2.4;
      m.position.copy(at); this.scene.add(m);
      this.drops.push({ m, v: new T.Vector3(Math.cos(a) * (0.6 + (i % 3) * 0.5) * k, (2 + (i % 4) * 0.7) * k, Math.sin(a) * (0.6 + (i % 3) * 0.5) * k), y: at.y });
    }
  }
  ring(at, size) {
    const m = new T.Mesh(this.ringGeo, new T.MeshBasicMaterial({ color: 0xe8fbff, transparent: true, depthWrite: false }));
    m.position.set(at.x, at.y + 0.05, at.z); m.renderOrder = 3; m.scale.setScalar(0.05);
    this.scene.add(m); this.rings.push({ m, t: 0, size });
  }
  update(dt, yaw, pitch, on) {
    const pl = this.player;
    this.time = (this.time || 0) + dt;
    pl.rodBite = this.state === 'bite' ? 1 : this.dip * 0.4;
    pl.angling = !!this.state && this.state !== 'pull';
    if (!this.state) { if (on) this.look(yaw, pitch); else this.spot = null; }
    else if (!on || !this.up || Math.hypot(this.at.x - pl.pos.x, this.at.z - pl.pos.z) > ROD.leash) this.stop();
    else {
      this.t += dt;
      if (this.state === 'fly' && this.t > SWING * 0.42 + ROD.fly) { this.settle(); this.splash(this.at, 0.6); sfx('splash', 0.35); }
      else if (this.state === 'wait') {
        const n = this.nibble < 0 ? 9 : this.t - this.nibble, was = this.dip;
        this.dip = n > 0 && n < 0.7 ? 0.35 * Math.abs(Math.sin(n * 9)) : 0;
        if (!was && this.dip) { sfx('drip', 0.6); this.ring(this.at, 0.4); }
        if (this.t > this.wait) { this.to('bite'); this.splash(this.at, 0.7); sfx('splash', 0.55); }
      } else if (this.state === 'bite') {
        this.dip = 1;
        if (this.t > ROD.bite) { this.dip = 0; this.toast('Сорвалась! Жди следующую'); this.settle(); }
      } else if (this.state === 'pull' && this.t > ROD.pull) this.land();
      // стоит лицом к поплавку
      if (this.state && pl.speed < 0.3) pl.facing = Math.atan2(this.at.x - pl.pos.x, this.at.z - pl.pos.z);
    }
    this.rings = this.rings.filter((r) => {
      r.t += dt; r.m.scale.setScalar(0.05 + r.size * Math.sqrt(r.t)); r.m.material.opacity = 0.7 * (1 - r.t);
      if (r.t < 1) return true;
      this.scene.remove(r.m); r.m.material.dispose(); return false;
    });
    this.drops = this.drops.filter((q) => {
      q.v.y -= 9 * dt; q.m.position.addScaledVector(q.v, dt);
      if (q.m.position.y > q.y - 0.05) return true;
      this.scene.remove(q.m); return false;
    });
  }
  // Рисуем после рук и камеры: леска не отстаёт от кончика удочки. tip — кончик от первого лица или null
  draw(camera, tip) {
    if (!this.state) return;
    const pl = this.player, end = _e, t = this.t, A = this.at, wob = Math.sin(this.time * 2.1) * 0.02;
    if (!tip) { pl.m.root.updateMatrixWorld(); tip = pl.m.tools.rod.localToWorld(_c.copy(TIP)); }
    tip = this.tip = (this.tip || new T.Vector3()).copy(tip);
    let sag = 0.25;
    this.my.show(true); this.fish.visible = false;
    if (this.state === 'fly') {
      const k = Math.max(0, Math.min(1, (t - SWING * 0.42) / ROD.fly));
      end.lerpVectors(tip, A, k); end.y += 1.3 * 4 * k * (1 - k) * 0.6; sag = 0.05 + 0.4 * k;
    } else if (this.state === 'pull') {
      const k = Math.min(1, t / ROD.pull), e = k * k * (3 - 2 * k);
      end.set(lerp(A.x, pl.pos.x, e * 0.86), lerp(A.y, pl.pos.y + 1, e) + 0.55 * Math.sin(Math.PI * k), lerp(A.z, pl.pos.z, e * 0.86)); sag = 0;
      this.my.bob.visible = false; this.fish.visible = true;
      this.fish.position.copy(end); this.fish.scale.setScalar(4.2 - 1.6 * e);
      // висит на крючке носом вверх и бьётся
      this.fish.rotation.set(0.5 * Math.sin(t * 31), Math.atan2(pl.pos.z - A.z, A.x - pl.pos.x) + Math.PI / 2, 1.1 + 0.35 * Math.sin(t * 24));
    } else {
      end.set(A.x, A.y + wob - 0.42 * this.dip, A.z);
      if (this.state === 'bite') { end.x += 0.07 * Math.sin(t * 23); end.z += 0.07 * Math.cos(t * 19); sag = 0.02; }
    }
    this.my.bob.position.copy(end);
    this.my.bob.rotation.set(0.15 * Math.sin(this.time * 1.7), 0, 0.12 * Math.sin(this.time * 2.3) + 0.5 * this.dip);
    if (this.my.bob.visible) end.y += 0.2;
    this.my.draw(tip, end, camera, sag);
  }
  // Поплавки ботов: list — [{ id, at: { x, y, z }, dip, m }], m — модель бота с удочкой в руке
  drawOthers(list, camera) {
    for (const [id, k] of this.others) if (!list.some((q) => q.id === id)) { k.remove(); this.others.delete(id); }
    for (const { id, at, dip, m } of list) {
      if (!this.others.has(id)) this.others.set(id, new Tackle(this.scene, this.mats));
      const k = this.others.get(id);
      k.show(true); m.root.updateMatrixWorld();
      const tip = m.tools.rod.localToWorld(_e.copy(TIP));
      k.bob.position.set(at.x, at.y + 0.02 * Math.sin(this.time * 2) - 0.42 * dip, at.z);
      k.draw(tip, _d2.copy(k.bob.position).setY(k.bob.position.y + 0.2), camera, 0.25);
    }
  }
}
const _d2 = new T.Vector3();
