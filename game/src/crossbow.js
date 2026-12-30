import * as T from '../vendor/three.min.js';
import { groundAt, solidAt } from './solids.js';
import { heldGeometry } from './held-items.js';
import { weapon } from './bots/fight.js';
import * as P from './lift-plan.js';
import { sfx } from './sound.js';
import { LOAD } from './act-pose.js';

// Арбалет: прицел, перезарядка, полёт болта. Урон и дальность — WEAPONS.bolt и boltHead (bots/fight.js),
// рецепты — RULES.recipes. Болт летит сам и проверяет путь мелкими шагами: стена дома всего 0.24 м.
export const BOW = {
  reload: 3, speed: 75, g: 8, step: 0.12,
  keep: 0.8,            // шанс, что болт уцелел и его можно подобрать
  lie: 120, max: 24,    // сколько секунд лежит и сколько лежит всего
  far: 140,             // дальше не летит, м
};
// Кого можно ранить: столбик от y0 до y1 радиуса r, выше head — голова
export const MAN = { y0: 0.1, y1: 1.45, r: 0.4, head: 0.98 };

// Один отрезок пути. o — точка (меняется), v — скорость. Возвращает null, { stop:true } или { t, head }
export function fly(o, v, dt, solid, targets, g = BOW.g) {
  const L = Math.hypot(v.x, v.y, v.z) * dt, n = Math.max(1, Math.ceil(L / BOW.step));
  const sx = v.x * dt / n, sy = v.y * dt / n, sz = v.z * dt / n;
  for (let i = 0; i < n; i++) {
    const x = o.x + sx, y = o.y + sy, z = o.z + sz;
    for (const t of targets) {
      const c = Math.max(t.y + t.y0, Math.min(t.y + t.y1, y));
      if (Math.hypot(x - t.x, y - c, z - t.z) < t.r) { o.x = x; o.y = y; o.z = z; return { t, head: y > t.y + t.head }; }
    }
    if (solid(x, y, z)) return { stop: true };
    o.x = x; o.y = y; o.z = z;
  }
  v.y -= g * dt;
  return null;
}

const blocked = (x, y, z) => solidAt(x, y, z, 0, true);
const UP = new T.Vector3(0, 1, 0), _d = new T.Vector3(), _a = new T.Vector3();
const TRAIL = 3.5;

export class Crossbow {
  // targets — { bots(), rivals(), jelly, miners, spiders, beasts }, send(o, v, hot) — показать выстрел друзьям,
  // flare(точка) — огонёк на летящем горящем болте, ignite(точка) — поджечь, куда он попал
  constructor({ scene, player, inv, toast, mark, targets, send, flare, ignite }) {
    Object.assign(this, { scene, player, inv, toast, mark, targets, send, flare, ignite, pick: 'bolt', wait: 0, aimT: 0, live: [], lying: [] });
    this.trailMat = new T.MeshBasicMaterial({ color: 0xfff3d0, transparent: true, opacity: 0.45, depthWrite: false });
    this.hotMat = new T.MeshBasicMaterial({ color: 0x3f9cff, transparent: true, opacity: 0.6, depthWrite: false });
    this.trailGeo = new T.CylinderGeometry(0.012, 0.002, 1, 5).translate(0, -0.5, 0);
  }
  // арбалет поднят, прицел на экране
  get up() {
    const pl = this.player;
    return pl.held === 'crossbow' && pl.drawn === 'crossbow' && pl.drawK > 0.9;
  }
  // чем заряжен: что выбрано, а если таких нет — теми, что есть
  get ammo() { const other = this.pick === 'bolt' ? 'firebolt' : 'bolt'; return !this.inv.count(this.pick) && this.inv.count(other) ? other : this.pick; }
  get both() { return this.inv.count('bolt') > 0 && this.inv.count('firebolt') > 0; }
  swap() { this.pick = this.ammo === 'bolt' ? 'firebolt' : 'bolt'; sfx('click', 1); this.toast(this.ammo === 'bolt' ? '📌 Обычные болты' : '☄️ Огненные болты'); }
  get bolts() { return this.inv.count(this.ammo); }
  get ready() { return this.up && this.bolts > 0; }
  get hint() { return !this.bolts ? 'Нет болтов' : this.wait > 0 ? 'Заряжаю…' : `${this.ammo === 'bolt' ? 'Болты' : 'Огненные болты'} · ${this.bolts}`; }
  get loaded() { return this.wait <= 0 && this.bolts > 0; }
  // доля перезарядки 0..1
  get charge() { return this.bolts ? 1 - Math.max(0, this.wait) / BOW.reload : 0; }

  list() {
    const out = [], man = (x, y, z, hit) => out.push({ x, y, z, ...MAN, hit });
    const { bots, rivals, jelly, miners, spiders, beasts } = this.targets, B = bots(), R = rivals();
    if (B) for (const b of B.list) if (b.hp > 0 && !b.gone && !b.hidden) {
      const p = b.av.pos;
      man(p.x, p.y, p.z, (head, id = 'bolt') => { const W = weapon(id + (head ? 'Head' : '')); B.wound(b, W.dmg, B.hero, id === 'flame', W.push); });
    }
    if (R) for (const b of R.list) { const p = b.av.pos; man(p.x, p.y, p.z, (head, id = 'bolt') => R.wound(b, 0, null, id + (head ? 'Head' : ''))); }
    for (const j of jelly.list) if (j.state === 'alive') out.push({ x: j.x, y: j.y, z: j.z, y0: -0.3, y1: 0.2, r: 0.6, head: 9, hit: (head, id) => jelly.strike(j, id === 'flame' || id === 'slug' ? 1 : 4) });
    if (Math.abs(this.player.pos.y - P.ST) < 12) for (const f of miners.list) if (f.hp > 0) man(f.x, P.ST, f.z, (head, id) => miners.hit(f, id === 'flame' || id === 'slug' ? 1 : head ? 4 : 3));
    if (spiders) out.push(...spiders.marks());
    if (beasts) out.push(...beasts.marks());
    return out;
  }
  // Куда смотрит прицел: первое, во что упирается взгляд. from — отступ, чтобы не попасть в самого героя
  aim(camera, from) {
    const d = camera.getWorldDirection(_d), o = { x: camera.position.x + d.x * from, y: camera.position.y + d.y * from, z: camera.position.z + d.z * from };
    fly(o, { x: d.x * BOW.far, y: d.y * BOW.far, z: d.z * BOW.far }, 1, blocked, this.list());
    return _a.set(o.x, o.y, o.z);
  }
  shoot(camera, first) {
    if (!this.up) return false;
    if (!this.bolts) { this.toast('Нет болтов. Сделай их в крафте: бревно и камень'); sfx('click'); return false; }
    if (this.wait > 0) return false;
    const hot = this.ammo === 'firebolt';
    const pl = this.player, p = pl.pos, o = first ? camera.position.clone() : new T.Vector3(p.x, p.y + 1.15, p.z);
    const from = first ? 0.3 : camera.position.distanceTo(o), at = this.aim(camera, from), v = at.clone().sub(o);
    // цель вплотную: прямо по взгляду
    if (v.length() < 1.2) camera.getWorldDirection(v);
    v.normalize().multiplyScalar(BOW.speed);
    this.inv.remove(this.ammo, 1);
    this.wait = BOW.reload; this.aimT = 0.6; pl.shotT = 1;
    sfx('swing', 1); sfx('doorClose', 0.35);
    this.launch(o, v, true, hot);
    this.send(o, v, hot);
    return true;
  }
  // mine — наш болт: ранит и потом лежит. Чужой только виден: cut — уже в кого-то попал, keep — его тоже можно подобрать.
  launch(o, v, mine, hot = false) {
    const m = new T.Mesh(heldGeometry(hot ? 'firebolt_fly' : 'bolt_fly'), this.player.m.tools.crossbow.material), trail = new T.Mesh(this.trailGeo, hot ? this.hotMat : this.trailMat);
    m.frustumCulled = trail.frustumCulled = false;
    const g = new T.Group(); g.add(m, trail); this.scene.add(g);
    const right = new T.Vector3(-v.z, 0, v.x).normalize().multiplyScalar(0.16);
    right.y = -0.17;
    this.live.push({ g, m, trail, o: new T.Vector3().copy(o), v: new T.Vector3().copy(v), mine, hot, t: 0, way: 0, off: right, spent: false });
    this.place(this.live.at(-1));
    return this.live.at(-1);
  }
  // пока болт у самого арбалета, рисуем его сбоку, у ложи, а дальше — на линии выстрела
  place(b) {
    b.g.position.copy(b.o).addScaledVector(b.off, Math.max(0, 1 - b.way / 9));
    if (b.v.lengthSq() > 0.01) b.g.quaternion.setFromUnitVectors(UP, _d.copy(b.v).normalize());
    b.trail.visible = !b.spent && b.way > 0.5;
    b.trail.scale.y = Math.min(TRAIL, b.way);
  }
  rest(b) {
    b.trail.visible = false;
    if (b.hot || !(b.mine || b.keep) || Math.random() > BOW.keep) { this.scene.remove(b.g); return; }
    b.t = 0;
    this.lying.push(b);
    if (this.lying.length > BOW.max) this.scene.remove(this.lying.shift().g);
  }
  update(dt) {
    const pl = this.player, up = this.up;
    this.aimT -= dt;
    pl.shotT = Math.max(0, (pl.shotT || 0) - dt * 4);
    // тетиву натягивают, только пока арбалет в руках и есть чем заряжать
    if (this.wait > 0 && up && this.bolts) {
      const was = this.wait;
      this.wait -= dt;
      const at = (k) => was > BOW.reload * (1 - k) && this.wait <= BOW.reload * (1 - k);
      if (at(LOAD.take)) sfx('climb', 0.45);              // тянет тетиву
      if (at(LOAD.cocked) || at(LOAD.seat)) sfx('click', 1);   // тетива встала на замок, болт лёг
    }
    pl.bowK = this.charge;
    pl.bowLoaded = this.bolts > 0 && this.charge > 0.72;
    const list = this.live.length ? this.list() : [];
    this.live = this.live.filter((b) => {
      if (b.cut) { this.scene.remove(b.g); return false; }
      b.t += dt;
      const x = b.o.x, y = b.o.y, z = b.o.z, hit = fly(b.o, b.v, dt, blocked, b.mine && !b.spent ? list : []);
      b.way += Math.hypot(b.o.x - x, b.o.y - y, b.o.z - z);
      this.place(b);
      if (b.hot && !b.spent) this.flare?.(b.g.position);
      if (hit?.t) {
        hit.t.hit(hit.head, b.hot ? 'firebolt' : 'bolt');
        if (b.hot) this.ignite?.({ x: b.o.x, y: Math.max(groundAt(b.o.x, b.o.z, b.o.y + 0.3), b.o.y - 2), z: b.o.z });
        this.mark(hit.head);
        // дальше болт просто падает рядом
        b.v.multiplyScalar(-0.02); b.v.y = 1; b.spent = true;
        return true;
      }
      if (hit) {
        const far = b.o.distanceTo(pl.pos);
        if (!b.spent && far < 60) sfx('chop', Math.max(0.12, 0.6 - far / 100));
        if (b.hot && b.mine && !b.spent) this.ignite?.({ x: b.o.x, y: b.o.y, z: b.o.z });
        this.rest(b);
        return false;
      }
      if (b.way < BOW.far * 1.5 && b.t < 5) return true;
      this.scene.remove(b.g);
      return false;
    });
    this.lying = this.lying.filter((b) => {
      b.t += dt;
      const p = pl.pos, o = b.o;
      if (b.t > 0.7 && Math.hypot(o.x - p.x, o.z - p.z) < 1.3 && o.y > p.y - 0.8 && o.y < p.y + 2.2) {
        if (!this.inv.add('bolt', 1)) { sfx('pick'); this.toast('+1 📌 Болт'); this.scene.remove(b.g); return false; }
      }
      if (b.t < BOW.lie) return true;
      this.scene.remove(b.g);
      return false;
    });
  }
}
