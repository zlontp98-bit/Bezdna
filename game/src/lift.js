import * as THREE from '../vendor/three.min.js';
import * as P from './lift-plan.js';
import * as View from './lift-view.js';
import { setLiftSpace } from './terrain.js';
import { addBox, addCyl } from './solids.js';
import { UW, uwGround } from './underworld.js';
import { Station } from './station.js';
import { LOOT, JARS } from './station-plan.js';
import { Crypt } from './crypt.js';
import * as CRYPT from './crypt-plan.js';
import { SWING } from './player.js';
import { ITEMS, BAG } from './inventory.js';
import { sfx } from './sound.js';

// «Подъёмник»: клеть между лугом, станцией и Долиной луча. Поездка стоит Глуб,
// позвать клеть можно бесплатно, лестницы нигде нет. Первый раз лебёдку чинят в долине.
// Залы станции, поезд и ворота — в station.js, здесь ещё сундуки и кувшины станции.
// Состояние лежит в записи экспедиции (state.lift) и стирается вместе с ней.
export const STOPS = [
  { id: 0, name: 'Луг у лагеря', go: 'Наверх, к лагерю' },
  { id: 1, name: 'Станция −240 м', go: 'Станция −240 м' },
  { id: 2, name: 'Долина луча', go: 'Вниз, в Долину луча' },
];
const { hypot, sin, cos, atan2, min, max, abs, PI } = Math;
const CRATE_MS = 15 * 60000, CASK_MS = 8 * 60000;
const EXTRA = [{ gear: 1 }, { ration: 2 }, { log: 20 }, { stone: 20 }, { dust: 4 }];
// Сундуков на станции много, поэтому в каждом поменьше; в кладовке (rich) — погуще
export function crateLoot(rnd = Math.random, rich = false) {
  return { glub: (rich ? 9 : 4) + Math.floor(rnd() * (rich ? 7 : 5)), metal: (rich ? 6 : 2) + Math.floor(rnd() * 4), ...EXTRA[Math.floor(rnd() * EXTRA.length)] };
}
export const caskLoot = (rnd = Math.random) => ({ glub: 2 + Math.floor(rnd() * 3), metal: 1 + Math.floor(rnd() * 2), ...(rnd() < 0.4 ? { berry: 3 } : {}) });
// Разгон, ровный ход и мягкая остановка точно на месте.
export function glide(pos, speed, goal, dt, top, acc) {
  const left = abs(goal - pos);
  speed = min(top, speed + acc * dt, Math.sqrt(2 * acc * left) + 0.05);
  const step = min(left, speed * dt);
  return [pos + Math.sign(goal - pos) * step, step >= left ? 0 : speed];
}

const CARGO = 'cargo';

export class Lift {
  constructor({ scene, player, inv, world, survival, campView, expedition, vitals, deep, toast }) {
    Object.assign(this, { scene, player, inv, world, survival, campView, expedition, toast });
    const s = (expedition.state.lift ??= {});
    s.fixed ??= false; s.stop ??= 2; s.loot ??= {};
    this.state = s;
    this.bot = P.BOT;
    this.y = this.stopY(s.stop);
    this.speed = 0; this.goal = -1; this.riding = false;
    this.cd = 0; this.t = 0; this.tick = 0;
    this.rescue();
    this.station = new Station({ scene, player, deep, state: s }); this.station.save = () => this.save();
    this.crypt = new Crypt({ scene, player, state: s }); this.crypt.save = () => this.save();
    setLiftSpace((x, z, y) => this.space(x, z, y));
    this.solids();

    this.top = View.buildTop(); this.cage = View.buildCage(); this.rope = View.rope();
    this.shaft = View.buildShaft(); this.grate = View.buildGrate(); this.grate.position.set(P.X, P.ST + 0.02, P.Z);
    for (const o of [this.cage, this.rope, this.shaft]) o.traverse((q) => { q.layers.enable(4); q.layers.enable(5); });
    scene.add(this.top.root, this.cage, this.rope, this.shaft, this.grate);
    this.boxes = [...LOOT, ...JARS, ...CRYPT.LOOT, ...CRYPT.JARS].map((q) => {
      const [x, y, z, a, k] = q.at, b = { ...q, x, y, z, a, k, hp: 3, shake: 0, root: new THREE.Group(), lid: new THREE.Group() }, r = (q.crate ? 0.6 : 0.42) * k;
      b.root.position.set(x, y, z); b.root.rotation.y = q.crate ? a : x * 3; b.root.scale.setScalar(k); b.root.add(b.lid); b.lid.position.set(0, 0.55, -0.45);
      b.col = { x, z, r, y0: y - 0.3, y1: y + (q.crate ? 0.95 : 1.05) * k }; player.addCollider(b.col); b.r = r;
      (b.crypt ? this.crypt : this.station).root.add(b.root); return b;
    });
    this.station.onPart = (id) => this.dress(id, this.station.parts.get(id));
    this.crypt.onPart = (id, g) => this.dress(id, g, 1);
    this.boxes.forEach((b) => this.showBox(b));
    // фонари ствола; огни станции добавляет station.js
    const warm = [1, 0.62, 0.3], lights = [];
    for (let y = -10.4; y > P.VAULT; y -= 24) lights.push([P.X, y, P.Z, 7, 0.8]);
    deep.extraLights.push(...lights.map(([x, y, z, r, k, col = warm]) => ({ x, y, z, r, k, col })));
    this.deep = deep;
  }
  // Прежний зал станции был длиннее: что игрок в нём оставил (спальник, сундук, рюкзак), переносим к подъёмнику
  rescue() {
    let n = 0;
    if (this.world.shared) return;   // в чужом мире вещи двигает хозяин
    for (const o of this.world.camp.objects) if (o.y < P.ST + 5 && o.y > P.ST - 3 && o.x > 155 && o.x < 172.5 && o.z > -66 && o.z < -7 && P.stationFloor(o.x, o.z, P.ST + 0.3) === undefined) {
      o.x = P.X - 4.6 + (n % 4) * 1.3; o.z = P.Z + 4.4 + ((n >> 2) % 2) * 1.2; o.y = P.ST; n++;
    }
    if (n) { this.survival.saveAll(); this.campView.sync(); }
  }
  save() { this.expedition.save(); }
  stopY(i) { return [P.TOP, P.ST, this.bot][i]; }
  get moving() { return this.goal >= 0; }
  get fixed() { return this.state.fixed; }

  // ---------- опоры ----------
  solids() {
    const { X, Z, TOP } = P;
    this.caps = [addCyl(X, Z, P.RP, TOP, TOP - 1.6)];
    addBox(X - 6.35, Z, 0.4, 1.7, 0, TOP - 0.31, TOP - 2); addBox(X - 6.97, Z, 0.4, 1.95, 0, TOP - 0.62, TOP - 2);
    for (const a of [-1, 1]) for (const b of [-1, 1]) this.player.addCollider({ x: X + a * 3.8, z: Z + b * 3.8, r: 0.62, y0: TOP - 1, y1: TOP + 9 });
    for (const s of [-1, 1]) this.player.addCollider({ x: X - 6.7, z: Z + s * 2.45, r: 0.36, y0: TOP - 2, y1: TOP + 3 });
    for (const z of [-1, 1]) this.player.addCollider({ x: X + 7.4, z: Z + z, r: 1.35, y0: TOP - 2, y1: TOP + 2 });
    this.player.addCollider({ x: X - 1.35, z: Z + 5.1, r: 0.8, y0: TOP - 1, y1: TOP + 1.4 });
    // бока клети: по два круга на каждую диагональ, вход с четырёх сторон
    this.bars = [];
    for (let i = 0; i < 8; i++) {
      const a = (Math.floor(i / 2) * 2 + 0.5 + 0.28 + (i % 2) * 0.44) * PI / 4;
      const c = { x: X + cos(a) * 2.3, z: Z + sin(a) * 2.3, r: 0.36, y0: 0, y1: 0 };
      this.player.addCollider(c); this.bars.push(c);
    }
    this.trunk = { x: X, z: Z + 1.75, r: 0.45, y0: 0, y1: 0 };
    this.player.addCollider(this.trunk);
  }
  // Долина строится позже остального мира. Башню ставим на её настоящий пол.
  prepareValley() {
    if (this.tower || !UW.ready) return;
    this.bot = (uwGround(P.X, P.Z) ?? P.BOT - 0.93) + 0.93;
    if (this.state.stop === 2 && !this.moving) this.y = this.bot;
    const { X, Z } = P, y = this.bot;
    this.tower = View.buildTower(y);
    this.scene.add(this.tower.root);
    this.caps.push(addCyl(X, Z, P.RB, y, y - 1.6), addCyl(X, Z, 9.1, y - 0.31, y - 1.9), addCyl(X, Z, 9.7, y - 0.62, y - 2.2));
    for (const a of [-1, 1]) for (const b of [-1, 1]) {
      this.player.addCollider({ x: X + a * 3.5, z: Z + b * 3.5, r: 0.7, y0: y - 1, y1: y + 160 });
      this.player.addCollider({ x: X + a * 7.1, z: Z + b * 7.1, r: 0.55, y0: y - 1, y1: y + 1.6 });
    }
    for (const z of [-1, 0, 1]) this.player.addCollider({ x: X + 6.4, z: Z + z, r: 1.0, y0: y - 1, y1: y + 2.4 });
    this.showFixed();
  }
  showFixed() {
    if (!this.tower) return;
    this.tower.fixed.visible = this.fixed; this.tower.broken.visible = !this.fixed;
  }
  // Пол под точкой (terrain.js). undefined — здесь обычный мир.
  space(x, z, y) {
    const r = hypot(x - P.X, z - P.Z);
    if (this.riding && y > this.bot - 1 && y < P.TOP + 9) {
      if (r < 2.4) return y >= this.y - 0.7 ? this.y : this.bot;
      // в пути камера остаётся внутри клети: стойки и крепь не мелькают перед глазами
      if (r < 14 && Math.abs(y - this.y) < 9) return 60;
    }
    if (y > P.TOP - 1.5 && y < 40 && r < P.RS) return P.TOP - 0.2;
    return y < -400 ? this.crypt.space(x, z, y) : this.station.space(x, z, y);
  }

  // ---------- движение: до шага героя ----------
  before(dt, inp) {
    const p = this.player.pos;
    this.prepareValley();
    if (this.moving) {
      const goalY = this.stopY(this.goal), was = this.y;
      [this.y, this.speed] = glide(this.y, this.speed, goalY, dt, this.riding ? 11 : 30, this.riding ? 2.4 : 9);
      if (this.riding) {
        p.y += this.y - was;
        if (p.y < this.y) p.y = this.y;
        const dx = p.x - P.X, dz = p.z - P.Z, r = hypot(dx, dz);
        if (r > 1.6) { p.x = P.X + dx / r * 1.6; p.z = P.Z + dz / r * 1.6; }
        this.player.fallTop = p.y;
        inp.grab = false; inp.sprint = false;
        if ((this.tick += abs(this.y - was)) > 6) { this.tick = 0; sfx('climb', 0.16); }
      }
      if (this.y === goalY) this.arrive();
    }
    this.station.before(dt, inp); this.crypt.before(dt, inp); this.carry();
  }
  // Место возврата после срыва не должно остаться посреди ствола.
  after() {
    if (this.riding) this.player.safe.set(P.X, this.stopY(this.goal), P.Z);
    this.station.keep(); this.crypt.keep();
  }
  send(goal, ride) {
    if (this.moving || goal === this.state.stop) return;
    if (ride && !this.inv.pay({ glub: P.FARE })) { this.toast('Не хватает Глуба. Он есть в бочках и ящиках'); return; }
    this.goal = goal; this.riding = !!ride; this.speed = 0; this.tick = 0;
    // Запоминаем место прибытия сразу: выход из игры в пути не вернёт клеть назад.
    this.state.stop = goal; this.save();
    if (ride) for (const c of this.caps) c.off = true;
    sfx('gate', ride ? 0.8 : 0.45);
  }
  arrive() {
    const ride = this.riding;
    this.goal = -1; this.speed = 0; this.riding = false;
    for (const c of this.caps) c.off = false;
    if (ride) { this.player.pos.y = this.y; this.player.fallTop = this.y; this.player.safe.set(P.X, this.y, P.Z); }
    sfx('doorOpen', ride ? 0.9 : 0.5);
    if (!ride) this.toast('Клеть здесь');
  }
  // Сундуки и кувшины грузового вагона едут вместе с ним
  carry() {
    const tr = this.station.train, c = tr.cars[1]; if (this.carS === tr.s) return; this.carS = tr.s;
    for (const b of this.boxes) if (b.car) { const q = tr.world(c, b.at[0], b.at[1], b.at[2]); b.x = b.col.x = q[0]; b.y = q[1]; b.z = b.col.z = q[2]; b.col.y0 = b.y - 0.3; b.col.y1 = b.y + 0.95 * b.k; b.root.position.set(...q); b.root.rotation.set(c.tilt, c.yaw + (b.crate ? b.a : 0), 0, 'YXZ'); }
  }
  // Модели сундука и кувшина приходят из воркера: одеваем в них все места сразу
  dress(id, g, crypt = 0) {
    const m = /^(chestBody|chestLid|jarOne)(\d)$/.exec(id); if (!m) return;
    g.removeFromParent(); g.visible = true;
    for (const b of this.boxes) if (!!b.crypt === !!crypt && b.tint === +m[2] && !!b.crate === (m[1] !== 'jarOne')) { const q = g.clone(); if (m[1] === 'chestLid') { q.position.set(0, -0.55, 0.45); b.lid.add(q); } else b.root.add(q); }
  }
  // Герой погиб или вернулся в лагерь по пути: клеть доезжает без него, поезд — до остановки.
  leave() {
    if (this.riding) { this.riding = false; for (const c of this.caps) c.off = false; }
    if (this.station.driving) this.station.leaveCab();
  }

  // ---------- что рядом ----------
  // Какая остановка под ногами: 0..2 или −1.
  here() {
    const p = this.player.pos, r = hypot(p.x - P.X, p.z - P.Z);
    for (let i = 0; i < 3; i++) if (abs(p.y - this.stopY(i)) < 1.2 && r < [6.2, 5.2, 9][i]) return i;
    return -1;
  }
  find() {
    const p = this.player.pos;
    this.at = -1;
    if (this.riding || !(this.player.grounded || this.station.driving)) return null;
    if (this.station.driving) return this.station.find();
    for (const b of this.boxes) {
      if (b.gone || abs(p.y - b.y) > 1.3 || hypot(b.x - p.x, b.z - p.z) > (b.crate ? 1.8 : 1.6)) continue;
      return { type: 'box', box: b, icon: b.crate || b.hp <= 0 ? '🎒' : '🪓', hint: b.crate ? 'Открыть сундук' : b.hp <= 0 ? 'Подобрать добычу' : `Кувшин · удерживай · ${b.hp}/3` };
    }
    const own = this.station.find() || this.crypt.find(); if (own) return own;
    const at = this.at = this.here();
    if (at >= 0) {
      if (!this.fixed) return { type: 'repair', icon: '⚙️', hint: at === 2 ? 'Починить лебёдку' : 'Подъёмник сломан' };
      if (this.moving) return null;
      if (this.state.stop !== at) return { type: 'call', icon: '🔔', hint: 'Позвать клеть' };
      const r = hypot(p.x - P.X, p.z - P.Z);
      if (r < 2.3 && hypot(p.x - this.trunk.x, p.z - this.trunk.z) > 1.25) return { type: 'ride', icon: '⚙️', hint: 'Поехать · 5 Глуб' };
    }
    return null;
  }
  // Действие кнопкой. Возвращает true, если нужно открыть окно выбора остановки.
  act() {
    const g = this.target;
    if (!g) return false;
    if (g.type === 'ride') return true;
    if (g.type === 'repair') {
      if (this.at === 2) return true;
      this.toast('Лебёдка сломана. Чинить её внизу, в Долине луча');
    } else if (g.type === 'call') this.send(this.at, false);
    else if (g.type === 'box' && (g.box.crate || g.box.hp <= 0)) this.take(g.box);
    else if (g.type !== 'box') {
      if (!this.crypt.act(g)) this.station.act(g);
      if (g.type === 'leaveCab' && this.station.train.goal !== null) this.toast('Поезд сам доедет до остановки');
    }
    return false;
  }
  dialog() {
    const have = this.inv.count('glub');
    if (!this.fixed) {
      const need = Object.entries(P.REPAIR);
      return { name: 'Лебёдка подъёмника',
        text: 'Клеть сорвалась и стоит внизу. Нужны ' + need.map(([id, n]) => `${ITEMS[id].name.toLowerCase()} ${min(n, this.inv.count(id))}/${n}`).join(', ') + '. После починки подъёмник возит за Глуб.',
        acts: [{ label: 'Починить · ' + need.map(([id, n]) => n + ' ' + ITEMS[id].icon).join(' '), can: this.inv.canPay(P.REPAIR), run: () => this.repair() }] };
    }
    return { name: 'Подъёмник', text: `Поездка стоит ${P.FARE} Глуб, у тебя ${have}.`,
      acts: STOPS.filter((s) => s.id !== this.state.stop).map((s) => ({ label: `${s.go} · ${P.FARE} 🌀`, can: this.inv.has('glub', P.FARE) && !this.moving, run: () => this.send(s.id, true) })) };
  }
  repair() {
    if (this.fixed || !this.inv.pay(P.REPAIR)) return;
    this.state.fixed = true; this.save();
    this.showFixed(); this.addCargo();
    sfx('craft'); sfx('gate', 0.7);
    this.toast('Подъёмник работает! Поездка — 5 Глуб');
  }
  // Ящик клети хранится вместе с сундуками лагеря и ездит вместе с клетью.
  addCargo() {
    let c = this.survival.objects.find((o) => o.kind === CARGO);
    if (!c && this.fixed) {
      c = { id: CARGO, kind: CARGO, x: P.X, y: this.y, z: P.Z + 1.75, yaw: PI, slots: Array(BAG).fill(null) };
      this.survival.state.objects.push(c); this.survival.save();
    }
    if (c) this.campView.sync();
    this.cargo = c;
  }

  // ---------- добыча ----------
  showBox(b) {
    const s = this.state.loot[b.key], now = this.world.now();
    const gone = s?.until > now;
    b.gone = gone && !s.left;
    if (b.crate) b.lid.rotation.x = b.gone ? -1.9 : 0;
    else { b.root.visible = !gone; b.col.r = gone ? -10 : b.r; b.hp = gone ? 0 : 3; }
  }
  take(b) {
    const s = this.state.loot[b.key], now = this.world.now(), old = s?.until > now ? s.left : null;
    const { got, left } = this.inv.collect(old || (b.crate ? crateLoot(Math.random, b.rich) : caskLoot()));
    const names = Object.entries(got).map(([id, n]) => '+' + n + ' ' + ITEMS[id].icon).join('  ');
    const rest = Object.keys(left).length ? left : null;
    this.state.loot[b.key] = { until: old ? s.until : now + (b.crate ? CRATE_MS : CASK_MS), ...(rest && { left: rest }) };
    this.save(); this.showBox(b);
    if (b.crate) sfx('chest');
    this.toast(names ? names + (rest ? ' · Остальное не влезло' : '') : 'Рюкзак полон');
  }
  // Бот обчистил ящик или бочку на станции: возвращает, что там было. Добыча игрока (остаток) не трогается
  raid(key) {
    const b = this.boxes.find((q) => q.key === key), now = this.world.now();
    if (!b || this.state.loot[key]?.until > now) return null;
    this.state.loot[key] = { until: now + (b.crate ? CRATE_MS : CASK_MS) };
    this.save(); this.showBox(b);
    const p = this.player.pos;
    if (hypot(p.x - b.x, p.y - b.y, p.z - b.z) < 30) sfx(b.crate ? 'chest' : 'barrelBreak', 0.7);
    return b.crate ? crateLoot(Math.random, b.rich) : caskLoot();
  }
  hitCask(b) {
    if (this.cd > 0) return;
    const pl = this.player;
    pl.facing = atan2(b.x - pl.pos.x, b.z - pl.pos.z); pl.swingT = this.cd = SWING;
    b.shake = 0.3; sfx('barrel', 0.83);
    if (--b.hp === 0) { sfx('barrelBreak'); this.take(b); }
  }

  // ---------- каждый кадр ----------
  update(dt, held, camera) {
    this.t += dt; this.cd -= dt;
    this.target = this.find();
    const g = this.target;
    if (held && g?.type === 'box' && !g.box.crate && g.box.hp > 0) this.hitCask(g.box);
    if ((this.check = (this.check || 0) - dt) < 0) {
      this.check = 2;
      const p = this.player.pos;   // пустое наполняется, только когда героя рядом нет
      for (const b of this.boxes) if (hypot(p.x - b.x, p.y - b.y, p.z - b.z) > 40 && this.state.loot[b.key] && this.state.loot[b.key].until <= this.world.now()) { delete this.state.loot[b.key]; this.showBox(b); }
    }
    this.draw(dt, camera.position);
  }
  draw(dt, c) {
    this.station.draw(dt, c); this.crypt.draw(dt, c);
    const dx = c.x - P.X, dz = c.z - P.Z, r = hypot(dx, dz), y = this.y;
    const deepCam = c.y < P.VAULT + 3 && c.y > UW.Y0 - 60;
    const inWell = r < P.RS + 1 && c.y < P.TOP + 3;
    this.top.root.visible = c.y > -70;
    this.shaft.visible = (inWell && c.y > P.VAULT - 25) || (abs(c.y - P.ST) < 12 && r < 9.5) || (deepCam && r < 40);
    if (this.tower) this.tower.root.visible = (deepCam && !this.crypt.inside) || (inWell && c.y < P.VAULT + 90);
    if (inWell && abs(c.y - P.ST) < 60) { const d = this.station.parts.get('depot'); if (d) d.visible = true; }
    const cars = this.station.cars[1]?.visible;
    for (const b of this.boxes) b.root.visible = (b.crate || b.hp > 0) && (b.crypt ? this.crypt.sees(b, c) : b.car ? !!cars : this.station.rooms && hypot(c.x - b.x, c.y - b.y, c.z - b.z) < 60);
    this.cage.position.y = y; this.cage.visible = abs(c.y - y) < 260;
    // решётки закрыты, пока клеть не на месте; под самой клетью их не видно
    const open = (at) => abs(y - at) < 4 || (this.riding && abs(c.y - at) < 14);
    this.top.grate.visible = !open(P.TOP); this.grate.visible = !open(P.ST) && ((this.station.rooms && r < 40) || inWell);
    const head = P.TOP + 13.4; this.rope.position.y = y + 5; this.rope.scale.y = max(0.1, head - y - 5);
    this.rope.visible = this.cage.visible || this.shaft.visible;
    if (this.moving) this.top.wheels.rotation.z += dt * this.speed * (this.goal ? 0.55 : -0.55);
    for (const q of [...this.bars, this.trunk]) { q.y0 = y - 0.3; q.y1 = y + 1.7; }
    for (const b of this.boxes) if (b.shake > 0) { b.shake -= dt; b.root.rotation.z = b.shake > 0 ? sin(b.shake * 50) * b.shake * 0.25 : 0; }
    if (this.fixed && !this.cargo) this.addCargo();
    if (this.cargo) {
      this.cargo.y = y;
      this.campView.meshes.get(this.cargo.id)?.position.set(this.cargo.x, y + 0.03, this.cargo.z);
    }
    // фонарь клети: одна запись в общем списке огней, едет вместе с ней
    if (!this.light && this.deep._gl?.length) this.deep._gl.push((this.light = { o: { x: P.X, z: P.Z, state: 'idle' }, y, r: 6, k: 0.6, ph: 1, col: [1, 0.68, 0.36] }));
    if (this.light) this.light.y = y + 2.4;
  }
}
