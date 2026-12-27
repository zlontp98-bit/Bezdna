import * as P from './lift-plan.js';
import * as View from './lift-view.js';
import { setLiftSpace } from './terrain.js';
import { addBox, addCyl } from './solids.js';
import { UW, uwGround } from './underworld.js';
import { caveBounds, caveSolid } from './cave.js';
import { SWING } from './player.js';
import { ITEMS, BAG } from './inventory.js';
import { sfx } from './sound.js';
import { Miners } from './lift-miners.js';

// «Подъёмник»: клеть между лугом, станцией и Долиной луча. Поездка стоит Глуб,
// позвать клеть можно бесплатно, лестницы нигде нет. Первый раз лебёдку чинят в долине.
// Состояние лежит в записи экспедиции (state.lift) и стирается вместе с ней.
export const STOPS = [
  { id: 0, name: 'Луг у лагеря', go: 'Наверх, к лагерю' },
  { id: 1, name: 'Станция −240 м', go: 'Станция −240 м' },
  { id: 2, name: 'Долина луча', go: 'Вниз, в Долину луча' },
];
const { hypot, sin, cos, atan2, min, max, abs, PI } = Math;
const CRATE_MS = 15 * 60000, CASK_MS = 8 * 60000;
const EXTRA = [{ gear: 1 }, { ration: 2 }, { log: 20 }, { stone: 20 }, { dust: 4 }];
export function crateLoot(rnd = Math.random) {
  return { glub: 8 + Math.floor(rnd() * 7), metal: 5 + Math.floor(rnd() * 5), ...EXTRA[Math.floor(rnd() * EXTRA.length)] };
}
export const caskLoot = (rnd = Math.random) => ({ glub: 4 + Math.floor(rnd() * 4), metal: 2 + Math.floor(rnd() * 2), ...(rnd() < 0.5 ? { berry: 3 } : {}) });
// Разгон, ровный ход и мягкая остановка точно на месте.
export function glide(pos, speed, goal, dt, top, acc) {
  const left = abs(goal - pos);
  speed = min(top, speed + acc * dt, Math.sqrt(2 * acc * left) + 0.05);
  const step = min(left, speed * dt);
  return [pos + Math.sign(goal - pos) * step, step >= left ? 0 : speed];
}

const CARGO = 'cargo';
const CART_STOPS = [24, P.RAIL.length - 4.2]; // станция и пещера, метры пути

export class Lift {
  constructor({ scene, player, inv, world, survival, campView, expedition, vitals, deep, toast }) {
    Object.assign(this, { scene, player, inv, world, survival, campView, expedition, toast });
    const s = (expedition.state.lift ??= {});
    s.fixed ??= false; s.stop ??= 2; s.cart ??= 0; s.loot ??= {};
    this.state = s;
    this.bot = P.BOT;
    this.y = this.stopY(s.stop);
    this.speed = 0; this.goal = -1; this.riding = false;
    this.cartS = CART_STOPS[s.cart]; this.cartGoal = -1; this.cartV = 0; this.inCart = false;
    this.cd = 0; this.t = 0; this.tick = 0;
    setLiftSpace((x, z, y) => this.space(x, z, y));
    this.solids();

    this.top = View.buildTop(); this.cage = View.buildCage(); this.rope = View.rope();
    this.shaft = View.buildShaft(); this.station = View.buildStation(); this.cart = View.buildCart();
    for (const o of [this.cage, this.rope, this.shaft]) o.traverse((q) => { q.layers.enable(4); q.layers.enable(5); });
    scene.add(this.top.root, this.cage, this.rope, this.shaft, this.station.root, this.cart);
    this.boxes = View.CRATES.map(([x, z, a], i) => {
      const m = View.lootBox(); m.root.position.set(x, P.ST, z); m.root.rotation.y = a + (x < P.X ? PI / 2 : -PI / 2);
      scene.add(m.root); this.wall(x, z, 0.62, P.ST);
      return { key: 'c' + i, x, z, crate: true, ...m };
    });
    View.CASKS.forEach(([x, z], i) => {
      const root = View.cask(); root.position.set(x, P.ST, z); scene.add(root);
      this.boxes.push({ key: 'b' + i, x, z, root, hp: 3, shake: 0, col: this.wall(x, z, 0.46, P.ST) });
    });
    for (const [x, z, r] of View.BLOCKS) this.wall(x, z, r, P.ST);
    this.miners = new Miners({ scene, player, inv, toast, vitals });
    this.boxes.forEach((b) => this.showBox(b));
    // свет станции и штольни; фонарь клети едет вместе с ней
    const warm = [1, 0.62, 0.3];
    const lights = [...View.LAMPS.map((p) => [...p, 11, 1.2]), ...View.TUNNEL_LAMPS.map((p) => [...p, 7.5, 1.15]),
      [P.X, P.ST + 6, P.Z, 9, 0.6], [171, P.ST, -24, 5, 0.6, [0.25, 0.85, 0.85]], [171, P.ST, -47, 5, 0.6, [0.25, 0.85, 0.85]]];
    for (let y = -10.4; y > P.VAULT; y -= 24) lights.push([P.X, y, P.Z, 7, 0.8]);
    deep.extraLights.push(...lights.map(([x, y, z, r, k, col = warm]) => ({ x, y, z, r, k, col })));
    this.deep = deep;
  }
  save() { this.expedition.save(); }
  stopY(i) { return [P.TOP, P.ST, this.bot][i]; }
  get moving() { return this.goal >= 0; }
  get fixed() { return this.state.fixed; }

  // ---------- опоры ----------
  wall(x, z, r, y) { const c = { x, z, r, y0: y - 0.3, y1: y + 1.4 }; this.player.addCollider(c); return c; }
  solids() {
    const { X, Z, TOP, ST } = P, H = P.HALL;
    this.caps = [addCyl(X, Z, P.RP, TOP, TOP - 1.6)];
    addBox(X - 6.35, Z, 0.4, 1.7, 0, TOP - 0.31, TOP - 2); addBox(X - 6.97, Z, 0.4, 1.95, 0, TOP - 0.62, TOP - 2);
    // платформа станции — плита над ложем пути, у концов по две ступени
    addBox((H.x0 + H.edge) / 2, (H.z0 + H.z1) / 2, (H.edge - H.x0) / 2, (H.z1 - H.z0) / 2, 0, ST, ST - 1.3);
    for (const z of [-10.2, -64.6]) for (let i = 0; i < 2; i++) addBox(H.edge + 0.28 + i * 0.55, z, 0.28, 0.75, 0, ST - 0.3 - i * 0.35, ST - 1.3);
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
    if (this.inCart) {
      const { p } = this.cartAt;
      if (hypot(x - p[0], z - p[2]) < 0.8 && abs(y - p[1]) < 2) return p[1] + 0.5;
    }
    if (y > P.TOP - 1.5 && y < 40 && r < P.RS) return P.TOP - 0.2;
    return P.stationFloor(x, z, y);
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
    if (this.cartGoal >= 0) {
      [this.cartS, this.cartV] = glide(this.cartS, this.cartV, CART_STOPS[this.cartGoal], dt, this.inCart ? 12 : 26, this.inCart ? 3 : 8);
      const at = this.cartAt = P.railAt(this.cartS);
      if (this.inCart) {
        const f = this.cartGoal ? 1 : -1;
        p.set(at.p[0], at.p[1] + 0.5, at.p[2]);
        this.player.vel.set(0, 0, 0); this.player.fallTop = p.y;
        this.player.facing = atan2(at.d[0] * f, at.d[2] * f);
        inp.mx = inp.my = 0; inp.jump = inp.grab = inp.chop = false;
        if ((this.tick += this.cartV * dt) > 4.5) { this.tick = 0; sfx('barrel', 0.13); }
      }
      if (this.cartS === CART_STOPS[this.cartGoal]) this.cartArrive();
    } else this.cartAt ||= P.railAt(this.cartS);
  }
  // Место возврата после срыва не должно остаться посреди ствола.
  after() {
    if (this.riding) this.player.safe.set(P.X, this.stopY(this.goal), P.Z);
    else if (this.inCart) this.player.safe.copy(this.cartExit(this.cartGoal));
  }
  send(goal, ride) {
    if (this.moving || goal === this.state.stop) return;
    if (ride && !this.inv.exchange({ glub: P.FARE }, {})) { this.toast('Не хватает Глуба. Он есть в бочках и ящиках'); return; }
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
  cartExit(end) {
    const at = P.railAt(CART_STOPS[end]);
    return end ? this.player.safe.clone().set(at.p[0] + at.d[0] * 2, at.p[1] + 0.1, at.p[2] + at.d[2] * 2)
      : this.player.safe.clone().set(P.HALL.edge - 1, P.ST, at.p[2]);
  }
  cartArrive() {
    const end = this.cartGoal;
    if (this.inCart) {
      const q = this.cartExit(end);
      this.inCart = false; this.player.pos.copy(q); this.player.safe.copy(q); this.player.fallTop = q.y;
    } else this.toast('Вагонетка здесь');
    this.cartGoal = -1; this.cartV = 0; this.state.cart = end; this.save();
    sfx('doorClose', 0.8);
  }
  // Герой погиб или вернулся в лагерь по пути: клеть и вагонетка доезжают без него.
  leave() {
    if (this.riding) { this.riding = false; for (const c of this.caps) c.off = false; }
    this.inCart = false;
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
    if (this.riding || this.inCart || !this.player.grounded) return null;
    const foe = this.miners.find();
    if (foe) return { type: 'foe', foe, icon: this.player.held === 'spear' ? '🗡️' : '👊', hint: '' };
    if (abs(p.y - P.ST) < 1.6) for (const b of this.boxes) {
      if (b.gone || hypot(b.x - p.x, b.z - p.z) > (b.crate ? 1.75 : 1.6)) continue;
      return { type: 'box', box: b, icon: b.crate || b.hp <= 0 ? '🎒' : '🪓', hint: b.crate ? 'Открыть ящик' : b.hp <= 0 ? 'Подобрать добычу' : `Бочка · удерживай · ${b.hp}/3` };
    }
    const at = this.at = this.here();
    if (at >= 0) {
      if (!this.fixed) return { type: 'repair', icon: '⚙️', hint: at === 2 ? 'Починить лебёдку' : 'Подъёмник сломан' };
      if (this.moving) return null;
      if (this.state.stop !== at) return { type: 'call', icon: '🔔', hint: 'Позвать клеть' };
      const r = hypot(p.x - P.X, p.z - P.Z);
      if (r < 2.3 && hypot(p.x - this.trunk.x, p.z - this.trunk.z) > 1.25) return { type: 'ride', icon: '⚙️', hint: 'Поехать · 5 Глуб' };
    }
    if (this.cartGoal < 0) for (const end of [0, 1]) {
      const q = P.railAt(CART_STOPS[end]).p;
      if (hypot(q[0] - p.x, q[2] - p.z) > (end ? 4.5 : 3.6) || abs(q[1] - p.y) > 2) continue;
      return this.state.cart === end ? { type: 'cart', icon: '🛤️', hint: end ? 'Ехать на станцию' : 'Ехать к пещерам' } : { type: 'callCart', icon: '🔔', hint: 'Позвать вагонетку' };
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
    else if (g.type === 'callCart') { this.cartGoal = 1 - this.state.cart; sfx('barrel', 0.4); }
    else if (g.type === 'cart') { this.cartGoal = 1 - this.state.cart; this.inCart = true; this.tick = 0; sfx('doorClose', 0.8); }
    else if (g.type === 'box' && (g.box.crate || g.box.hp <= 0)) this.take(g.box);
    return false;
  }
  dialog() {
    const have = this.inv.count('glub');
    if (!this.fixed) {
      const need = Object.entries(P.REPAIR);
      return { name: 'Лебёдка подъёмника',
        text: 'Клеть сорвалась и стоит внизу. Нужны ' + need.map(([id, n]) => `${ITEMS[id].name.toLowerCase()} ${min(n, this.inv.count(id))}/${n}`).join(', ') + '. После починки подъёмник возит за Глуб.',
        acts: [{ label: 'Починить · ' + need.map(([id, n]) => n + ' ' + ITEMS[id].icon).join(' '), can: need.every(([id, n]) => this.inv.count(id) >= n), run: () => this.repair() }] };
    }
    return { name: 'Подъёмник', text: `Поездка стоит ${P.FARE} Глуб, у тебя ${have}.`,
      acts: STOPS.filter((s) => s.id !== this.state.stop).map((s) => ({ label: `${s.go} · ${P.FARE} 🌀`, can: have >= P.FARE && !this.moving, run: () => this.send(s.id, true) })) };
  }
  repair() {
    if (this.fixed || !this.inv.exchange(P.REPAIR, {})) return;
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
    else { b.root.visible = !gone; b.col.r = gone ? -10 : 0.46; b.hp = gone ? 0 : 3; }
  }
  take(b) {
    const s = this.state.loot[b.key], now = this.world.now(), old = s?.until > now ? s.left : null;
    const { got, left } = this.inv.collect(old || (b.crate ? crateLoot() : caskLoot()));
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
    if (hypot(p.x - b.x, p.y - P.ST, p.z - b.z) < 30) sfx(b.crate ? 'chest' : 'barrelBreak', 0.7);
    return b.crate ? crateLoot() : caskLoot();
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
    if (held && g?.type === 'foe') this.miners.swing(g.foe);
    if (held && g?.type === 'box' && !g.box.crate && g.box.hp > 0) this.hitCask(g.box);
    if ((this.check = (this.check || 0) - dt) < 0) {
      this.check = 2;
      const far = hypot(this.player.pos.x - 163, this.player.pos.z + 36) > 40 || abs(this.player.pos.y - P.ST) > 12;
      for (const b of this.boxes) if (far && this.state.loot[b.key] && this.state.loot[b.key].until <= this.world.now()) { delete this.state.loot[b.key]; this.showBox(b); }
    }
    this.draw(dt, camera.position);
  }
  draw(dt, c) {
    if (!this.mouth && caveBounds()) this.station.root.add(this.mouth = View.buildMouth(caveSolid));
    const dx = c.x - P.X, dz = c.z - P.Z, r = hypot(dx, dz), y = this.y;
    const deepCam = c.y < P.VAULT + 3 && c.y > UW.Y0 - 60;
    const inHall = P.stationFloor(c.x, c.z, c.y) !== undefined;
    const e = P.RAIL.pts.at(-1), byMouth = hypot(c.x - e[0], c.y - e[1], c.z - e[2]) < 70;
    const inWell = r < P.RS + 1 && c.y < P.TOP + 3;
    this.top.root.visible = c.y > -70;
    this.shaft.visible = (inWell && c.y > P.VAULT - 25) || (inHall && r < 45) || (deepCam && r < 40);
    this.station.root.visible = inHall || (byMouth && !deepCam) || (inWell && abs(c.y - P.ST) < 90);
    if (this.tower) this.tower.root.visible = deepCam || (inWell && c.y < P.VAULT + 90);
    const st = this.station.root.visible;
    this.cart.visible = st; for (const b of this.boxes) if (b.crate || b.hp > 0) b.root.visible = st;
    this.cage.position.y = y; this.cage.visible = abs(c.y - y) < 260;
    // решётки закрыты, пока клеть не на месте; под самой клетью их не видно
    const open = (at) => abs(y - at) < 4 || (this.riding && abs(c.y - at) < 14);
    this.top.grate.visible = !open(P.TOP); this.station.grate.visible = !open(P.ST);
    const head = P.TOP + 13.4; this.rope.position.y = y + 5; this.rope.scale.y = max(0.1, head - y - 5);
    this.rope.visible = this.cage.visible || this.shaft.visible;
    if (this.moving) this.top.wheels.rotation.z += dt * this.speed * (this.goal ? 0.55 : -0.55);
    for (const q of [...this.bars, this.trunk]) { q.y0 = y - 0.3; q.y1 = y + 1.7; }
    if (this.cartAt) {
      const { p, d } = this.cartAt;
      this.cart.position.set(p[0], p[1] + 0.12 + (this.cartV ? sin(this.t * 31) * 0.012 : 0), p[2]);
      this.cart.rotation.set(0, atan2(d[0], d[2]), 0);
    }
    for (const b of this.boxes) if (b.shake > 0) { b.shake -= dt; b.root.rotation.z = b.shake > 0 ? sin(b.shake * 50) * b.shake * 0.25 : 0; }
    if (this.fixed && !this.cargo) this.addCargo();
    if (this.cargo) {
      this.cargo.y = y;
      this.campView.meshes.get(this.cargo.id)?.position.set(this.cargo.x, y + 0.03, this.cargo.z);
    }
    // фонарь клети: одна запись в общем списке огней, едет вместе с ней
    if (!this.light && this.deep._gl?.length) this.deep._gl.push((this.light = { o: { x: P.X, z: P.Z, state: 'idle' }, y, r: 6, k: 0.6, ph: 1, col: [1, 0.68, 0.36] }));
    if (this.light) this.light.y = y + 2.4;
    this.miners.update(dt, st);
  }
}
