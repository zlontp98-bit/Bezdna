import * as THREE from '../vendor/three.min.js';
import { part, merge, T, propMaterial } from './flora.js';
import { heightAt, clearGrass } from './terrain.js';
import { addBox, removeSolid } from './solids.js';
import { buildLodge, buildGuild, SPOT, LOT } from './guild.js';
import { buildModel, SKIN_COLORS } from './player.js';
import { restFist } from './act-pose.js';
import { CONTRACT, openedSites } from './workshop.js';
import { RULES } from './world.js';

// Лагерь оживает: у палатки стоит бородатый строитель. За брёвна он ставит на месте палатки
// дом, в который можно зайти; внутри — доска заданий (сами задания появятся позже).
// Стройка — событие мира (world.send 'build'), время идёт по общим часам: дом достроится,
// даже если игру закрыть, а с сервером его увидят все.
// Нагрузка: четыре небольшие модели без анимации вершин; житель шевелится, только когда герой рядом.

const HW = 2.7, HD = 2.3, WALL = 2.6, TH = 0.28, DOOR = 0.85; // полуразмеры дома, стены, полпроёма

export class Settlement {
  constructor(scene, camp, player, inv, world, toast) {
    this.player = player; this.inv = inv; this.world = world; this.toast = toast; this.camp = camp;
    this.near = false; this.nearBoard = false; this.state = 'none'; this.at = 0;

    // ---- место дома: на месте палатки, дверью к костру ----
    const a = camp.site.a, fx = Math.sin(a), fz = Math.cos(a); // куда смотрит дверь
    this.a = a; this.fx = fx; this.fz = fz;
    this.hx = camp.site.x - fx * 1.3; this.hz = camp.site.z - fz * 1.3;
    // из координат дома (lx — вправо от двери, lz — к двери) в мир
    const W = (lx, lz) => [this.hx + lx * Math.cos(a) + lz * fx, this.hz - lx * Math.sin(a) + lz * fz];
    this.W = W;
    let top = -1e9;
    for (const [lx, lz] of [[-HW, -HD], [HW, -HD], [-HW, HD], [HW, HD], [0, 0], [0, HD + 0.9]]) top = Math.max(top, heightAt(...W(lx, lz)));
    this.floorY = top + 0.12;
    this.buildHouse(scene);
    this.buildHall(scene);
    this.hall = 'none'; this.hallAt = 0; // улучшение: none | building | built

    // ---- строитель: такой же глубинник, но с бородой и другого цвета ----
    const mine = player.look.color;
    const color = [0x58d3ae, 0xffc93a, 0xb48bff].find((c) => c !== mine) || SKIN_COLORS[3];
    this.m = buildModel({ color, armor: false, beard: true });
    const nx = camp.site.x + fx * 2.6 + Math.cos(a) * 2.6, nz = camp.site.z + fz * 2.6 - Math.sin(a) * 2.6;
    this.npc = { x: nx, z: nz, y: heightAt(nx, nz), facing: Math.atan2(camp.fire.x - nx, camp.fire.z - nz), t: Math.random() * 9, blink: 2 };
    this.m.root.position.set(nx, this.npc.y, nz);
    this.m.root.rotation.y = this.npc.facing;
    this.m.armL.rotation.z = -0.3; this.m.armR.rotation.z = 0.3;
    scene.add(this.m.root);
    this.npcCol = { x: nx, z: nz, r: 0.42, y0: this.npc.y - 0.5, y1: this.npc.y + 1.9 };
    player.addCollider(this.npcCol);

    // ---- состояние из мира ----
    const snap = world.snapshot();
    this.salvage = snap.salvage;
    if (snap.built && snap.built.house !== undefined) this.begin(snap.built.house);
    if (snap.built && snap.built.hall !== undefined) this.beginHall(snap.built.hall);
    this.wallet = snap.wallet || 0;
    this.treasury = snap.treasury || { logs: 0 };
    this.project = snap.project || {};
    world.on((ev) => {
      if (ev.type === 'salvaged') this.salvage.sites[ev.site] = ev.state;
      if (ev.type === 'contractPaid') { this.salvage.paid = true; this.toast(`+${CONTRACT.log} 🪵   +${CONTRACT.stone} 🪨`); }
      if (ev.type === 'built' && ev.what === 'house') this.begin(ev.at);
      if (ev.type === 'built' && ev.what === 'hall') this.beginHall(ev.at);
      // ответы на продажу и взнос: брёвна снимаем ровно столько, сколько принято
      if (ev.type === 'deposited') this.treasury = ev.treasury;
      if (ev.type === 'contributed') {
        this.project = ev.project;
        if (ev.by === world.me && !this.inv.free) { this.inv.remove(ev.item, ev.n); this.toast(`−${ev.n} ${{ log: '🪵', stone: '🪨', gear: '⚙️' }[ev.item]} в задание`); }
      }
      if (ev.type === 'boughtBlueprint' && ev.by === world.me) this.wallet = ev.wallet;
      if ((ev.type === 'paid' || ev.type === 'deposited') && ev.by === world.me) {
        const item = ev.item || 'log';
        this.inv.remove(item, ev.n);
        this.wallet = ev.wallet;
        this.toast(ev.done ? `🎉 Казна собрана! +${ev.coins} ✨` : `−${ev.n} ${item === 'berry' ? '🫐' : '🪵'}  +${ev.coins} ✨`);
      }
    });
  }

  buildHouse(scene) {
    const M = propMaterial(), box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
    const logC = 0x9a6a44, dark = 0x6b432b, plank = 0xc09462, paper = 0xf4ecd8;
    const mk = (parts, visible) => {
      const mesh = new THREE.Mesh(merge(parts), M);
      mesh.position.set(this.hx, this.floorY, this.hz);
      mesh.rotation.y = this.a;
      mesh.visible = visible; mesh.frustumCulled = false;
      scene.add(mesh);
      return mesh;
    };
    const detail = buildLodge({ HW, HD, WALL, TH, DOOR });
    this.base = mk(detail.base, false);
    this.walls = mk(detail.walls, false);
    this.roof = mk(detail.roof, false);
    // обстановка: доска заданий у дальней стены, кровать, стол с фонарём
    const bz = -HD + 0.75;
    this.inside = mk([
      ...detail.inside,
      part(box(0.1, 2.0, 0.1), dark, { m: T(-0.8, 1.0, bz) }), part(box(0.1, 2.0, 0.1), dark, { m: T(0.8, 1.0, bz) }),
      part(box(1.8, 1.15, 0.08), plank, { m: T(0, 1.45, bz) }),
      part(box(1.3, 0.14, 0.04), 0xffc247, { glow: 0.45, m: T(0, 1.93, bz + 0.05) }),
      part(box(0.34, 0.42, 0.02), paper, { m: T(-0.55, 1.5, bz + 0.05, 1, 1, 1, 0, 0.06) }),
      part(box(0.3, 0.36, 0.02), paper, { m: T(-0.1, 1.42, bz + 0.05, 1, 1, 1, 0, -0.05) }),
      part(box(0.34, 0.44, 0.02), 0xe9dcc0, { m: T(0.38, 1.5, bz + 0.05, 1, 1, 1, 0, 0.03) }),
      part(box(0.22, 0.26, 0.02), paper, { m: T(0.68, 1.3, bz + 0.05, 1, 1, 1, 0, -0.1) }),
      // кровать
      part(box(1.0, 0.36, 2.0), logC, { m: T(-HW + 0.85, 0.18, 0.5) }),
      part(box(1.02, 0.12, 1.35), 0xb0483c, { m: T(-HW + 0.85, 0.42, 0.75) }),
      part(box(0.8, 0.14, 0.4), paper, { m: T(-HW + 0.85, 0.44, -0.25) }),
      // стол и фонарь
      part(box(1.1, 0.08, 0.7), plank, { m: T(HW - 0.95, 0.78, 0.9) }),
      part(box(0.1, 0.76, 0.1), dark, { m: T(HW - 1.4, 0.38, 0.65) }), part(box(0.1, 0.76, 0.1), dark, { m: T(HW - 0.5, 0.38, 0.65) }),
      part(box(0.1, 0.76, 0.1), dark, { m: T(HW - 1.4, 0.38, 1.15) }), part(box(0.1, 0.76, 0.1), dark, { m: T(HW - 0.5, 0.38, 1.15) }),
      part(box(0.18, 0.26, 0.18), 0xffe9a0, { glow: 1, m: T(HW - 0.95, 0.95, 0.9) }),
    ], false);
    // леса и штабель брёвен — видны, пока идёт стройка
    const sc = [];
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) sc.push(part(box(0.12, 3.5, 0.12), dark, { m: T(sx * (HW + 0.4), 1.75, sz * (HD + 0.4)) }));
    for (const sz of [-1, 1]) sc.push(part(box(HW * 2 + 0.95, 0.1, 0.1), dark, { m: T(0, 3.3, sz * (HD + 0.4)) }), part(box(HW * 2 + 0.95, 0.1, 0.1), dark, { m: T(0, 1.7, sz * (HD + 0.4)) }));
    for (let i = 0; i < 3; i++) sc.push(part(new THREE.CylinderGeometry(0.17, 0.17, 2.2, 6), logC, { m: T(HW + 1.3, -0.1 + (i === 2 ? 0.3 : 0), HD - 0.6 + (i === 2 ? 0.2 : i * 0.4), 1, 1, 1, 0.2, Math.PI / 2) }));
    this.scaffold = mk(sc, false);
  }

  // ---- уровень 2: зал гильдии (guild.js) ----
  // Дом уступает место большому залу в два этажа на том же месте. Три модели: зал (растёт во время
  // стройки), крыша с улицей (появляется готовой), леса.
  buildHall(scene) {
    const M = propMaterial();
    // пол зала — по самому высокому месту под ним, ниже уходит каменный цоколь
    let top = -1e9;
    for (let lx = -8; lx <= 8; lx += 2) for (let lz = -12; lz <= 2.6; lz += 2) top = Math.max(top, heightAt(...this.W(lx, lz)));
    this.gf = Math.min(top, this.floorY + 0.6) + 0.12;
    const g = buildGuild();
    const mk = (parts) => {
      const mesh = new THREE.Mesh(merge(parts), M);
      mesh.position.set(this.hx, this.gf, this.hz);
      mesh.rotation.y = this.a; mesh.visible = false; mesh.frustumCulled = false;
      scene.add(mesh); return mesh;
    };
    this.hallBase = mk(g.base); this.hallTop = mk(g.top); this.hallScaf = mk(g.scaf);
    this.hallSolids = g.solids;
  }

  // улучшение началось в момент at
  beginHall(at) {
    if (this.hall !== 'none' || this.state === 'none') { if (this.state === 'none') this.pendingHall = at; return; }
    this.hall = 'building'; this.hallAt = at;
    const { W, a, gf } = this;
    // дом разбирают: его модели и стены уходят, на их месте растёт зал
    this.state = 'built';
    this.base.visible = this.walls.visible = this.roof.visible = this.inside.visible = this.scaffold.visible = false;
    for (const s of this.houseSolids || []) removeSolid(s);
    this.houseSolids = [];
    for (const [lx, lz, hx, hz, top, bottom] of this.hallSolids) { const [x, z] = W(lx, lz); addBox(x, z, hx, hz, a, gf + top, bottom === undefined ? -1e9 : gf + bottom); }
    this.hallBase.visible = this.hallScaf.visible = true;
    const cx = (LOT.x0 + LOT.x1) / 2, cz = (LOT.z0 + LOT.z1) / 2, [wx, wz] = W(cx, cz);
    clearGrass(wx, wz, (LOT.x1 - LOT.x0) / 2, (LOT.z1 - LOT.z0) / 2, a);
    this.refreshHall(true);
  }
  refreshHall(force) {
    if (this.hall !== 'building') return;
    const k = Math.min(1, (this.world.now() - this.hallAt) / RULES.build.hall.ms);
    this.hallBase.scale.y = 0.05 + 0.95 * k;
    if (k >= 1) {
      this.hall = 'built'; this.hallBase.scale.y = 1;
      this.hallScaf.visible = false; this.hallTop.visible = true;
      this.toCounter();
      if (!force) this.toast('🏛️ Зал гильдии готов!');
    }
  }
  // Борода встаёт за стойку, лицом к входу
  toCounter() {
    const n = this.npc, [x, z] = this.W(...SPOT.npc);
    n.x = x; n.z = z; n.y = this.gf + 0.3; n.facing = this.a;
    this.m.root.position.set(x, n.y, z); this.m.root.rotation.y = n.facing;
    Object.assign(this.npcCol, { x, z, y0: n.y - 0.5, y1: n.y + 1.9 });
    this.player.moveCollider(this.npcCol);
  }
  hallLeft() { return Math.max(0, Math.ceil((RULES.build.hall.ms - (this.world.now() - this.hallAt)) / 1000)); }

  // стройка началась в момент at (общие часы мира)
  begin(at) {
    if (this.state !== 'none') return;
    this.at = at; this.state = 'building';
    const { camp, W, a, floorY } = this;
    camp.tent.visible = false;
    camp.tentCol.r = -10;
    clearGrass(this.hx + this.fx * 0.45, this.hz + this.fz * 0.45, HW + 0.2, HD + 0.65, a);
    // дом твёрдый сразу: пол, стены, притолока (под ней проходим), крыльцо, мебель
    this.houseSolids = [];
    const solid = (lx, lz, hx, hz, top, bottom) => { const [x, z] = W(lx, lz); this.houseSolids.push(addBox(x, z, hx, hz, a, floorY + top, bottom === undefined ? -1e9 : floorY + bottom)); };
    const fw = HW - DOOR;
    solid(0, 0, HW, HD, 0);
    solid(0, HD + 0.45, 1.05, 0.45, -0.15);
    solid(0, -HD + TH / 2, HW, TH / 2, WALL);
    solid(-HW + TH / 2, 0, TH / 2, HD, WALL); solid(HW - TH / 2, 0, TH / 2, HD, WALL);
    solid(-DOOR - fw / 2, HD - TH / 2, fw / 2, TH / 2, WALL); solid(DOOR + fw / 2, HD - TH / 2, fw / 2, TH / 2, WALL);
    solid(0, HD - TH / 2, DOOR, TH / 2, WALL, 2.05);
    solid(0, -HD + 0.75, 0.9, 0.1, 2.0);            // доска заданий
    solid(-HW + 0.85, 0.5, 0.5, 1.0, 0.48);         // кровать
    solid(HW - 0.95, 0.9, 0.55, 0.35, 0.82);        // стол
    this.base.visible = this.walls.visible = this.scaffold.visible = true;
    this.npc.facing = Math.atan2(this.hx - this.npc.x, this.hz - this.npc.z);
    this.refresh(true);
    if (this.pendingHall !== undefined) { const h = this.pendingHall; this.pendingHall = undefined; this.beginHall(h); }
  }

  // привести вид дома к состоянию: стены по ходу стройки, в конце — крыша и обстановка
  refresh(force) {
    if (this.state !== 'building' || this.hall !== 'none') return;
    const k = Math.min(1, (this.world.now() - this.at) / RULES.build.house.ms);
    this.walls.scale.y = 0.06 + 0.94 * k;
    if (k >= 1) {
      this.state = 'built';
      this.walls.scale.y = 1;
      this.scaffold.visible = false;
      this.roof.visible = this.inside.visible = true;
      if (!force) this.toast('🏠 Дом готов — заходи!');
    }
  }

  left() { return Math.max(0, Math.ceil((RULES.build.house.ms - (this.world.now() - this.at)) / 1000)); }

  // что говорит строитель и что предлагает: { name, text, acts: [{ label, can, run }] }
  dialog() {
    const cost = RULES.build.house.cost.log, have = this.inv.count('log');
    const name = 'Борода, строитель', acts = [];
    let text;
    if (this.state === 'none') {
      text = `За ${cost} брёвен я построю дом с мастерской. Бочки с ромбом ищи у троп. Внутри найдёшь Глуб для исследований.`;
      acts.push({ label: `Построить дом: ${cost} 🪵 (${this.inv.free ? 'бесплатно' : 'есть ' + have})`, can: this.inv.has('log', cost), run: () => this.accept() });
    } else if (this.state === 'building') text = `Строю, не отвлекай! Осталось ${this.left()} с.`;
    else if (this.hall === 'building') text = `Зал гильдии строим! Осталось ${this.hallLeft()} с. Леса не трогай.`;
    else if (this.hall === 'built') text = 'В зале слева от входа переработчик, справа стол исследований. Теперь за разбор деталей получишь больше Глуба.';
    else text = 'В доме подойди к столу справа. Там можно разбирать находки и изучать сложные вещи. На дальней стене задание на постройку зала гильдии.';
    if (!this.salvage.paid) {
      const n = Math.min(3, openedSites(this.salvage));
      const full = n === 3 && !this.inv.planExchange({}, CONTRACT).slots;
      const label = n < 3 ? `Разбей бочки в долине луча · ${n}/3` : full ? 'Освободи место под награду' : 'Забрать награду';
      acts.push({ label: `${label}  ·  ${CONTRACT.log} 🪵  ${CONTRACT.stone} 🪨`, can: n === 3 && !full,
        run: () => this.world.send({ type: 'contract' }) });
    }
    if (!this.inv.count('axe')) acts.push({
      label: 'Получить запасной топор', can: true,
      run: () => {
        if (this.inv.count('axe')) return;
        this.toast(this.inv.add('axe') ? 'Освободи одну ячейку' : 'Строитель дал тебе топор');
      },
    });
    return { name, text, acts };
  }
  // доска заданий в доме: улучшение до мастерской — принести брёвна, камень и шестерёнку
  boardDialog() {
    const H = RULES.build.hall.cost, P = this.project, name = 'Доска заданий';
    if (this.hall !== 'none') return { name, text: this.hall === 'building' ? `Зал гильдии строится: осталось ${this.hallLeft()} с.` : 'Зал гильдии готов! Разбирай детали слева от входа. На столе справа доступно новое исследование «Мягкая посадка».', prog: 1, acts: [] };
    const icon = { log: '🪵', stone: '🪨', gear: '⚙️' };
    const lines = Object.keys(H).map((id) => `${icon[id]} ${P[id] || 0}/${H[id]}`).join('   ');
    const give = Object.keys(H).map((id) => [id, Math.min(this.inv.free ? Infinity : this.inv.count(id), H[id] - (P[id] || 0))]).filter(([, n]) => n > 0);
    const total = Object.keys(H).reduce((a, id) => a + Math.min(1, (P[id] || 0) / H[id]), 0) / Object.keys(H).length;
    return {
      name,
      text: `Задание: перестроить дом в зал гильдии. Принести: ${lines}. Шестерёнку можно найти на островах или сделать в крафте из Глуба и камня.`,
      prog: total,
      acts: [{ label: give.length ? 'Внести: ' + give.map(([id, n]) => `${n} ${icon[id]}`).join(' · ') : 'Внести — у тебя нет нужного', can: give.length > 0,
        run: () => { for (const [id, n] of give) this.world.send({ type: 'contribute', item: id, n }); } }],
    };
  }
  // игрок согласился: платим брёвнами и просим мир начать стройку
  accept() {
    const cost = RULES.build.house.cost.log;
    if (this.state !== 'none' || !this.inv.pay({ log: cost })) return;
    this.world.send({ type: 'build', what: 'house' });
    this.toast(`${this.inv.free ? '' : `−${cost} 🪵 `}Стройка началась`);
  }

  update(dt) {
    const p = this.player.pos, n = this.npc, m = this.m;
    this.refresh(false); this.refreshHall(false);
    const dx = p.x - n.x, dz = p.z - n.z, d = Math.hypot(dx, dz);
    this.near = d < 2.6 && Math.abs(p.y - n.y) < 2;
    // в координатах дома: внутри ли герой и стоит ли у доски
    const ex = p.x - this.hx, ez = p.z - this.hz, ca = Math.cos(this.a), sa = Math.sin(this.a);
    const lx = ex * ca - ez * sa, lz = ex * sa + ez * ca;
    const indoors = this.state !== 'none' && Math.abs(lx) < HW && Math.abs(lz) < HD && Math.abs(p.y - this.floorY) < 2.4;
    this.station = '';
    if (this.hall === 'none') {
      if (this.state === 'built' && indoors && Math.abs(p.y - this.floorY) < 1.2 &&
          Math.hypot(lx - (HW - 0.95), lz - 0.9) < 1.95) this.station = 'workshop';
      this.nearBoard = this.state === 'built' && indoors && Math.abs(lx) < 1.6 && lz < -HD + 2.3;
      if (this.state === 'built') this.roof.visible = !indoors;
    } else {
      const at = ([x, z]) => Math.hypot(lx - x, lz - z) < 2.2;
      const ready = this.hall === 'built' && Math.abs(p.y - this.gf) < 1.2;
      this.nearBoard = ready && at(SPOT.board);
      if (ready) this.station = at(SPOT.recycle) ? 'recycle' : at(SPOT.research) ? 'research' : '';
    }
    if (d > 45) return; // далеко — житель стоит как стоял
    n.t += dt;
    const work = this.state === 'building' || this.hall === 'building';
    // смотрит на героя, когда тот рядом; на стройке — на дом
    const want = work ? Math.atan2(this.hx - n.x, this.hz - n.z) : d < 7 ? Math.atan2(dx, dz) : n.facing;
    let df = want - m.root.rotation.y;
    while (df > Math.PI) df -= Math.PI * 2;
    while (df < -Math.PI) df += Math.PI * 2;
    m.root.rotation.y += df * Math.min(1, dt * 5);
    const t = n.t;
    m.rig.position.y = Math.sin(t * 2.2) * 0.012;
    m.head.rotation.z = Math.sin(t * 0.7) * 0.04;
    if (work) {
      // стучит молотком
      m.axe.visible = true;
      m.main.rotation.x = -1.5 + Math.sin(t * 10) * 0.75;
      m.off.rotation.x = -0.5;
      restFist(m);
      m.rig.rotation.x = 0.12;
    } else {
      m.axe.visible = false;
      m.armR.rotation.x = Math.sin(t * 1.3) * 0.08;
      m.armL.rotation.x = -Math.sin(t * 1.3) * 0.08;
      m.rig.rotation.x = 0;
    }
    if ((n.blink -= dt) < -0.13) n.blink = 1.5 + Math.random() * 3.5;
    m.eyes.scale.set(1, n.blink < 0 ? 0.12 : 1, 1);
  }
}
