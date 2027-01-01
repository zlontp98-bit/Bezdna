import { BARRELS, CAMPS } from './valley-plan.js';
import { valleyFlora } from './valley-flora.js';
import { valleyNests } from './nests.js';
import { Temple } from './temple.js';
import { Ruins } from './ruins-view.js';
import { ruinPoint, ruinSites } from './ruins-plan.js';
import { HALF } from './temple-plan.js';
import { groveLayout, registerGrove, beginRide, vineCatch, vineY, REGROW, RESINS } from './grove.js';
import { thornLayout, hangLayout, registerThorns } from './thorn-vines.js';
import { BLOOMS } from './mother-tree.js';
import { buildGroveView } from './grove-view.js';
import { sfx } from './sound.js';
import { SWING } from './player.js';
import * as T from '../vendor/three.min.js';
import { ITEMS } from './inventory.js';
import { UW, uwGround, uwInside, uwSpace, meadow, nearLake } from './underworld.js';
import { setSideCave } from './terrain.js';
import { RX, makeRift, inRift, riftFloor, riftWater } from './minegen/rift.js';
import { buildRiftView, makeSail } from './rift-view.js';
import { groundAt } from './solids.js';
import * as LIFT from './lift-plan.js';
import { isFnd } from './build/engine.js';

const key = 'bezdna.expedition';
// храм и дорожка к его лестнице
const atTemple = (x, z) => {
  const u = x - UW.CX, v = z - UW.CZ;
  return Math.max(Math.abs(u), Math.abs(v)) < HALF + 5 || (u > 0 && u < 80 && Math.abs(v) < 10);
};
const tools = ['sail', 'spring', 'echo', 'bellfruit'];
const hues = {
  twig: 0xb5ed66,
  dust: 0x76ecff,
  shroom: 0xff9268,
  blue_egg: 0x4da3ff,
  jelly: 0x99a5ff,
  log: 0xffc15e,
  stone: 0xc2dcff,
};
const rewards = [
  { log: 14, stone: 8 },
  { jelly: 3, dust: 4 },
  { gear: 1, log: 20, stone: 14 },
  { gold: 1, dust: 6 },
];
const quests = [
  ['Первый сбор', 'Собери два гриба. Они растут у начала троп.'],
  ['Звёздный сад', 'За каменным разломом, в Перевёрнутом лесу, собери две порции кристальной пыли.'],
  ['Затонувшая арка', 'Дойди до последней арки святилища за лесом и вернись к лучу.'],
  [
    'Свой угол',
    'Пройди 8–12 м от места прибытия к лучу. Возьми молоток в рюкзаке или сделай его из двух брёвен. Поставь фундамент на поляне.',
  ],
];

export class Expedition {
  constructor({ scene, player, inv, world, store, toast, base, travel, wood }) {
    Object.assign(this, { scene, player, inv, world, store, toast, base, travel, wood });
    let saved;
    try {
      saved = JSON.parse(store.get(key, '{}'));
    } catch {
      saved = {};
    }
    this.state = { step: 0, picked: {}, pending: {}, visited: false, arch: false, ...saved };
    this.nodes = [];
    this.scan = 0;
    this.valley = false;
    this.spawn = player.home.clone();
    this.ledger = document.getElementById('journal');
    this.badge = document.getElementById('trail');
    this.badge.onclick = () => this.open();
    document.getElementById('closeLog').onclick = () => this.close();
    this.ledger.addEventListener('click', (e) => {
      if (e.target === this.ledger) this.close();
    });
    this.ledger.addEventListener('close', () => document.body.classList.remove('reading'));
  }
  save() {
    this.store.set(key, JSON.stringify(this.state));
  }
  atValley() {
    const { x, y, z } = this.player.pos;
    return uwInside(x, z, y) && Math.hypot(x - UW.CX, z - UW.CZ) < 444;
  }
  prepare() {
    if (this.model) return;
    setSideCave(riftFloor, riftWater);
    this.model = makeRift();
    this.view = buildRiftView(this.scene, this.model);
    const paths = this.model.paths;
    this.node([RX + 1.9, this.model.entry[1], -7.5], 'stone', 2);
    this.node([RX - 2.2, this.model.entry[1], -8.3], 'shroom', 2);
    for (const [i, path] of paths.entries()) {
      const loot = [
        ['stone', 'shroom', 'shroom', 'jelly'],
        ['dust', 'stone', 'dust', 'shroom'],
        ['jelly', 'dust', 'stone', 'jelly'],
        ['dust', 'dust', 'dust', 'dust'],
      ][i];
      for (let j = 0; j < loot.length; j++) {
        const [x, y, z] = path[1 + 2 * j];
        this.node([x + (j % 2 ? 1.9 : -1.9), y, z], loot[j], i === 3 ? 1 : 2);
      }
    }
    this.view.visible = false;
  }
  prepareValley() { for (const _ of this.valleySteps()); }
  // То же по частям: на телефоне всё вместе — секунды, поэтому в игре это идёт под экраном загрузки (main.js, openValley)
  *valleySteps() {
    if (this.stock || !UW.ready) return;
    this.stock = true;
    const grove = (this.grove = groveLayout(UW.CX, UW.CZ, uwGround));
    registerGrove(grove); yield;
    this.temple = new Temple(this); yield;
    this.ruins = new Ruins(this.scene); yield;
    this.plants = valleyFlora(this); yield;
    this.thorns = this.plantThorns(grove); yield;
    this.canopy = buildGroveView(this.scene, grove, this.thorns); yield;
    grove.nodes.forEach((source, index) => {
      this.node(source.pos, source.id, source.count);
      const n = this.nodes.at(-1);
      n.groveIndex = index;
      if (source.kind) {
        n.key = 'shoot:' + source.serial;
        n.shoot = source;
      }
    });
    this.nests = valleyNests(this, grove); yield;
    this.onValley?.(grove);
  }
  // Шипастые арки ставим последними: они обходят храм, деревья, лианы и добычу.
  plantThorns(grove) {
    const keep = this.nodes.filter((n) => !n.side).map((n) => n.pos);
    for (const [x, z] of [...BARRELS, ...CAMPS]) keep.push([UW.CX + x, 0, UW.CZ + z]);
    for (const s of ruinSites()) for (const u of [-5, 0, 5, 10]) for (const v of [-5, 0, 5]) { const p = ruinPoint(s, [u, 0, v]); keep.push([p.x, p.y, p.z]); }
    for (let i = 0; i < 9; i++) keep.push([LIFT.X + (i % 3 - 1) * 7, 0, LIFT.Z + (Math.floor(i / 3) - 1) * 7]);
    const spans = grove.vines.flatMap((v) => Array.from({ length: 13 }, (_, i) => {
      const t = i / 12;
      return [v.a[0] + (v.b[0] - v.a[0]) * t, vineY(v, t) - 1, v.a[2] + (v.b[2] - v.a[2]) * t];
    }));
    const list = thornLayout(UW.CX, UW.CZ, uwGround,
      (x, z) => meadow(x, z) || nearLake(x, z, 5) || atTemple(x, z) || uwSpace(x, z, uwGround(x, z) + 3) == null || keep.some((p) => Math.hypot(p[0] - x, p[2] - z) < 4), spans).concat(hangLayout(UW.CX, UW.Y0, UW.CZ, UW.hangs));
    registerThorns(list);
    return list;
  }
  node(pos, id, count) {
    // Учитываем поперечный уклон под самой находкой, а не только в центре пути.
    if (pos[0] > RX - 80) pos[1] = groundAt(pos[0], pos[2], pos[1]);
    this.nodes.push({
      pos,
      id,
      count,
      key: id + ':' + pos[0].toFixed(2) + ':' + pos[2].toFixed(2),
      side: pos[0] > RX - 80,
    });
  }
  setupPickups() {
    const shape = new T.OctahedronGeometry(1);
    const make = (scan) => {
      const mat = scan
        ? new T.MeshBasicMaterial({ transparent: true, opacity: 0.45, depthTest: false, depthWrite: false })
        : new T.ShaderMaterial({
            vertexShader: `varying vec3 c; void main(){
            vec3 n=normalize(mat3(instanceMatrix)*normal);
            c=instanceColor*(.6+.3*dot(n,normalize(vec3(.6,.9,.42)))+.28*position.y)+vec3(.04,.06,.09);
            gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
          }`,
            fragmentShader: 'varying vec3 c;void main(){ gl_FragColor=vec4(c,1.); }',
          });
      const m = new T.InstancedMesh(shape, mat, 256);
      m.frustumCulled = false;
      m.renderOrder = scan ? 10 : 1;
      this.scene.add(m);
      return m;
    };
    this.finds = make(false);
    this.echoes = make(true);
    this.dummy = new T.Object3D();
  }
  chop(n) {
    const now = Date.now();
    if (this.state.picked[n.key]?.until > now || !this.player.grounded) return;
    if (this.inv.held?.id !== 'axe') return this.toast('Возьми топор в руку');
    if (this.chopDelay > 0) return;
    // Как у деревьев наверху: взмах, удар на его середине, на последнем побег падает.
    const p = this.player.pos,
      dx = n.pos[0] - p.x,
      dz = n.pos[2] - p.z,
      d = Math.hypot(dx, dz) || 1;
    this.player.facing = Math.atan2(dx, dz);
    this.chopDelay = this.player.swingT = SWING;
    this.blow = { n, at: SWING * 0.42, dx: dx / d, dz: dz / d };
  }
  // Топор дошёл до ствола.
  strike({ n, dx, dz }) {
    sfx('chop');
    this.canopy.shake(n.groveIndex, dx, dz);
    if ((n.hits || 0) < 2) {
      n.hits = (n.hits || 0) + 1;
      return;
    }
    if (!this.inv.exchange({}, { log: n.count })) return this.toast('Освободи место в рюкзаке');
    // Добыча уже в рюкзаке и сохранена, падение и летящие брёвна — только картинка.
    this.state.picked[n.key] = { until: Date.now() + REGROW.log, left: 0 };
    this.save();
    if (n.shoot.solid) n.shoot.solid.off = true;
    this.canopy.setNode(n.groveIndex, false);
    n.hidden = true;
    n.hits = 0;
    sfx('treeFall');
    this.canopy.fell(n.groveIndex, dx, dz, (at) => {
      this.wood.burst(at, dx, dz, n.count);
      this.toast('+' + n.count + ' 🪵 · Золотолист');
    });
  }
  // Побеги, которые может срубить бот
  freeShoots() {
    return this.nodes.filter((n) => n.shoot && !n.hidden && !(this.state.picked[n.key]?.until > Date.now()));
  }
  // Срубил бот, стоящий в (x, z): побег падает у всех на глазах, брёвна — боту. Возвращает их число
  cutShoot(n, x, z) {
    if (n.hidden || this.state.picked[n.key]?.until > Date.now()) return 0;
    const dx = n.pos[0] - x, dz = n.pos[2] - z, d = Math.hypot(dx, dz) || 1;
    this.state.picked[n.key] = { until: Date.now() + REGROW.log, left: 0 };
    if (n.shoot.solid) n.shoot.solid.off = true;
    this.canopy.setNode(n.groveIndex, false);
    n.hidden = true; n.hits = 0;
    this.canopy.fell(n.groveIndex, dx / d, dz / d, (at) => this.wood.burst(at, dx / d, dz / d, n.count));
    return n.count;
  }
  gather(n) {
    if (n.shoot) return this.chop(n);
    const prev = this.state.picked[n.key],
      count = prev?.until > Date.now() ? prev.left : n.count;
    const got = count - this.inv.add(n.id, count);
    if (!got) {
      this.toast('Освободи место в рюкзаке');
      return;
    }
    this.state.picked[n.key] = { until: Date.now() + (REGROW[n.id] || 150000), left: count - got };
    this.save();
    if (n.groveIndex != null) {
      this.canopy.setNode(n.groveIndex, got < count);
      if (n.id === 'twig') this.player.swingT = 0.35;
      sfx(n.id === 'twig' ? 'chop' : 'bellfruit');
    }
    if (n.patch) sfx(n.id === 'stone' ? 'pebble' : n.id === 'shroom' ? 'shroom' : 'pick');
    this.toast(`+${got} ${ITEMS[n.id].icon} ${ITEMS[n.id].name}`);
  }
  tool() {
    const id = this.inv.held?.id;
    return tools.includes(id) ? id : null;
  }
  findVine() {
    const p = this.player;
    if (!this.valley || !this.grove || p.down || p.mantle || p.ride || p.climbing || p.swimming) return null;
    for (const vine of this.grove.vines) {
      const hit = vineCatch(p, vine);
      if (hit) return hit;
    }
    return null;
  }
  // Короткое нажатие в полёте запоминаем на долю секунды. Если
  // хват за стену сработал первым, очередь сбрасывается.
  tryVineGrab(dt, pressed) {
    const p = this.player;
    if (p.ride || p.climbing || p.down || p.mantle || p.swimming || !this.valley) {
      this.catchTime = 0;
      return false;
    }
    if (p.grounded || p.climbCd > 0) this.catchTime = 0;
    else if (pressed) this.catchTime = .16;
    if (!pressed && !this.catchTime) return false;
    if (this.grabVine()) {
      this.catchTime = 0;
      return true;
    }
    this.catchTime = Math.max(0, (this.catchTime || 0) - dt);
    return false;
  }
  grabVine() {
    const edge = this.findVine();
    if (!edge) return false;
    if (!beginRide(this.player, edge.vine, edge.reverse)) this.toast('Передохни на ветке');
    return true;
  }
  // Цветок открывается по явному действию. Маска хранит отдельные находки,
  // остаток награды использует тот же журнал, что и обычные поручения.
  findBloom() {
    if (!this.valley || !this.grove || !this.player.grounded || this.player.ride || this.player.down) return -1;
    const p = this.player.pos;
    return this.grove.blooms.findIndex(
      ([x, y, z], i) =>
        !(this.state.flowers & (1 << i)) && Math.abs(y - p.y) < 0.9 && Math.hypot(x - p.x, z - p.z) < 2.25
    );
  }
  remember(i) {
    if (i < 0 || this.findBloom() !== i) return;
    this.state.flowers |= 1 << i;
    sfx('bellfruit');
    this.flower = -1;
    if (this.state.flowers === 7) {
      const pending = this.state.pending;
      pending.glub = (pending.glub || 0) + 12;
      pending.gear = (pending.gear || 0) + 1;
      this.take();
    } else {
      this.save();
      this.toast('Цветок памяти · ' + this.flowerCount() + '/3');
    }
  }
  flowerCount() {
    const bits = this.state.flowers;
    return (bits & 1) + ((bits >> 1) & 1) + ((bits >> 2) & 1);
  }
  act() {
    if (this.temple?.target) return this.temple.act();
    const { player: p } = this;
    if (p.ride) {
      p.ride.release = true;
      return;
    }
    if (this.vine && this.grabVine()) return;
    if (this.flower >= 0) return this.remember(this.flower);
    if (this.near && p.pos.distanceToSquared(this.near.point) < 7.3) {
      this.gather(this.near);
      this.near = null;
      return;
    }
    const id = this.tool();
    if (!id) return;
    if (id === 'echo' && !(this.valley || this.inside)) return this.toast('Ищи находки в разломе и у луча');
    if ((id === 'sail' && p.sail) || (id === 'spring' && p.spring) || (id === 'echo' && this.scan))
      return this.toast('Эффект ещё действует');
    if (id === 'bellfruit') {
      if (p.bellGrip) return this.toast('Звоногруша ещё действует');
      p.bellGrip = 8;
      sfx('bellfruit');
      this.toast('Звоногруша · 8 с без затрат сил на хват');
    }
    if (id === 'sail') {
      p.sail = 7;
      this.toast('Парус раскрыт на 7 с');
    }
    if (id === 'spring') {
      p.spring = 15;
      this.toast('Прыгай! Следующий прыжок усилен');
    }
    if (id === 'echo') {
      this.scan = 20;
      this.toast('Эхо показывает находки на 20 с');
    }
    this.inv.discard(this.inv.active, 1);
  }
  updateNodes(time) {
    if (!this.finds) this.setupPickups();
    const p = this.player.pos,
      now = Date.now(),
      obj = this.dummy;
    let k = 0,
      b = 0,
      nearest = 2.65;
    for (const n of this.nodes) {
      if (n.side !== this.inside) continue;
      const held = this.state.picked[n.key];
      const hidden = held?.until > now && !held.left;
      const sprouting = hidden && n.shoot?.tree === 0 && held.until - now <= REGROW.log / 2;
      if (n.groveIndex != null && (n.hidden !== hidden || n.sprouting !== sprouting)) {
        if (n.shoot?.solid) n.shoot.solid.off = !!hidden;
        this.canopy.setNode(n.groveIndex, !hidden, false, sprouting);
        n.sprouting = sprouting;
        n.hidden = hidden;
      }
      if (hidden) continue;
      const x = n.pos[0], y = n.pos[1], z = n.pos[2];
      if (
        n.groveIndex != null &&
        !this.scan &&
        (Math.abs(x - p.x) > 3 || Math.abs(z - p.z) > 3 || Math.abs(y - p.y) > 3)
      )
        continue;
      const distance = Math.hypot(p.x - x, p.y - y, p.z - z);
      if (distance > 58) continue;
      if (
        distance < nearest &&
        (n.groveIndex == null
          ? Math.abs(y - p.y) < 1.9 && (!n.egg || (this.player.grounded && !n.egg.away))
          : this.player.grounded && distance < 1.85 && Math.abs(y - p.y) < 0.65)
      ) {
        this.near = n;
        nearest = distance;
        n.point ??= new T.Vector3(x, y, z);
      }
      const col = (n.color ??= new T.Color(hues[n.id]));
      const size = distance < 2.65 ? 1.12 : 1;
      if (n.groveIndex == null && !n.patch)
        for (let j = -2; j <= 2; j++) {
          const a = j * 2.39 + z;
          const h = 0.44;
          obj.position.set(x + Math.cos(a) * 0.24, y + h + 0.09 * Math.sin(time * 2 + a), z + Math.sin(a) * 0.24);
          const spread = 0.52;
          obj.rotation.set(spread * Math.sin(a), 0, -spread * Math.cos(a));
          if (n.id === 'log') {
            obj.rotation.set(0, 0.35 * j, 1.52);
            obj.scale.set(0.28, 0.92, 0.3);
          } else obj.scale.set(0.21, h * size, 0.19);
          obj.updateMatrix();
          this.finds.setColorAt(k, col);
          this.finds.setMatrixAt(k++, obj.matrix);
        }
      if (this.scan > 0 && b < 256 && !n.shoot) {
        obj.position.set(x, y + 1.6, z);
        obj.scale.setScalar(0.68 + 0.18 * Math.sin(time * 4));
        obj.updateMatrix();
        this.echoes.setColorAt(b, col);
        this.echoes.setMatrixAt(b++, obj.matrix);
      }
    }
    for (const [m, count] of [
      [this.finds, k],
      [this.echoes, b],
    ]) {
      m.count = count;
      m.visible = !!count;
      if (count) {
        m.instanceMatrix.needsUpdate = true;
        m.instanceColor.needsUpdate = true;
      }
    }
  }
  enter() {
    this.prepare();
    this.travel(this.model.entry, 0, 0.5);
  }
  toGrove() {
    if (!UW.ready) return this.toast('Долина ещё загружается');
    if (!this.stock && this.open?.(() => this.toGrove())) return;
    this.prepareValley();
    const t = this.grove.trees[0],
      a = t.arms[0].angle - 0.5;
    const x = t.x + 18 * Math.cos(a),
      z = t.z + 18 * Math.sin(a);
    this.travel([x, uwGround(x, z), z], Math.PI / 2 - a, -0.31);
    this.toast('Иди к стволу и нажми ладонь, чтобы лезть вверх');
  }
  home() {
    if (!UW.ready) return this.toast('Долина ещё загружается');
    const x = UW.CX + 100,
      z = UW.CZ;
    this.travel([x, uwGround(x, z), z], Math.PI / 2, 0.16);
  }
  progress() {
    switch (this.state.step) {
      case 0:
        return Math.min(2, this.inv.count('shroom')) / 2;
      case 1:
        return Math.min(2, this.inv.count('dust')) / 2;
      case 2:
        return +(this.state.arch && this.atValley());
      case 3:
        return +[...this.base.pieces.values()].some((p) => isFnd(p.t) && p.by === this.world.me && p.y < -350);
      default:
        return 1;
    }
  }
  claim() {
    const s = this.state;
    if (s.step >= quests.length || this.progress() < 1) return;
    if (s.step < 2) this.inv.remove(s.step ? 'dust' : 'shroom', 2);
    for (const [id, n] of Object.entries(rewards[s.step])) s.pending[id] = (s.pending[id] || 0) + n;
    s.step++;
    this.take();
  }
  take() {
    this.state.pending = this.inv.collect(this.state.pending).left;
    this.save();
    this.toast(Object.keys(this.state.pending).length ? 'Часть награды ждёт в журнале' : 'Награда в рюкзаке');
  }
  update(dt) {
    const p = this.player.pos;
    this.chopDelay = Math.max(0, (this.chopDelay || 0) - dt);
    if (this.blow && (this.blow.at -= dt) <= 0) {
      const { blow } = this;
      this.blow = null;
      this.strike(blow);
    }
    this.inside = inRift(p);
    // первый приход: пока долина собирается под экраном загрузки, нас в ней ещё нет
    this.valley = this.atValley() && (this.stock || !this.open?.());
    if (this.view) this.view.visible = this.inside;
    if (this.player.sail && !this.bubble) this.bubble = makeSail(this.scene);
    if (this.bubble) {
      this.bubble.visible = !!this.player.sail && !this.player.swimming;
      this.bubble.position.copy(this.player.viewPos);
      this.bubble.position.y += 1.03;
      this.bubble.scale.setScalar(Math.min(1, this.player.sail * 3, (7.05 - this.player.sail) * 4));
    }
    this.scan = Math.max(0, this.scan - dt);
    this.near = null;
    if (this.valley) {
      this.prepareValley();
      if (!this.state.visited) {
        this.state.visited = true;
        this.save();
      }
    }
    if (
      this.inside &&
      -p.z > 233 &&
      Math.abs(p.x - RX) < 10 &&
      p.y < -631 &&
      this.player.grounded &&
      !this.state.arch
    ) {
      this.state.arch = true;
      this.save();
      this.toast('Святилище найдено! Пора к лучу');
    }
    if (this.canopy) {
      this.canopy.root.visible = this.valley;
      if (this.valley) this.canopy.updateRange(p);
      this.canopy.animate(dt);
      if (this.player.ride) this.canopy.setRide(this.player.ride);
      else this.canopy.hideRide(dt);
    }
    this.vine = this.findVine();
    this.flower = this.findBloom();
    if (this.inside || this.valley) this.updateNodes(performance.now() / 1000);
    else if (this.finds) this.finds.visible = this.echoes.visible = false;
    const show = this.inside || this.valley || this.state.visited;
    if (this.badge.hidden === show) this.badge.hidden = !show;
    const id = this.near?.id || this.tool();
    this.icon = this.player.ride ? '✋' : this.vine ? '🍃' : this.near?.shoot ? '🪓' : id ? ITEMS[id].icon : '';
    this.actionHint = this.player.ride
      ? 'Отпустить'
      : this.vine
        ? 'На лиану'
        : this.near?.shoot
          ? this.inv.held?.id === 'axe'
            ? 'Рубить · ' + (3 - (this.near.hits || 0)) + '/3'
            : 'Нужен топор'
          : this.near?.id === 'twig'
            ? 'Срезать побег'
            : !this.near && id === 'bellfruit'
              ? 'Съесть'
              : '';
    if (this.near?.patch) this.actionHint = 'Собрать · ' + ITEMS[this.near.id].name;
    if (this.flower >= 0) {
      this.icon = '🌺';
      this.actionHint = 'Коснуться цветка';
    }
    this.plants?.(p, this.valley, Date.now());
    this.nests?.(p, this.valley, Date.now());
    this.ruins?.update(this.player.pos, this.valley);
    const target = this.temple?.update();
    if (target) {
      this.icon = target.icon;
      this.actionHint = target.hint;
    }
    if (!show) return;
    const inGrove = this.valley && this.grove?.trees.some((t) => Math.hypot(p.x - t.x, p.z - t.z) < 44);
    const mother = this.grove?.trees[0];
    const byMother =
      this.valley && mother && Math.hypot(p.x - mother.x, p.z - mother.z) < (p.y > mother.y + 85 ? 60 : 44);
    const rise = byMother ? Math.max(0, Math.round(p.y - mother.y)) : 0;
    const title = this.temple?.near ? 'Заброшенный храм' : byMother
      ? 'Материнское дерево · ' + rise + ' м'
      : inGrove
        ? 'Роща великанов'
        : this.inside
          ? -p.z > 197
            ? 'Затопленные руины'
            : -p.z > 129
              ? 'Перевёрнутый лес'
              : 'Каменный разлом'
          : this.valley
            ? meadow(p.x, p.z)
              ? 'Жилая поляна'
              : 'Долина луча'
            : 'Журнал';
    const hint = this.temple?.near ? this.temple.guide :
      this.flower >= 0
        ? 'Цветок памяти · ' + this.flowerCount() + '/3'
        : this.player.ride
          ? 'Лиана · ' + Math.round(Math.abs(this.player.ride.speed)) + ' м/с · раскачка'
          : this.vine
            ? 'Хват за лиану'
            : this.near?.shoot
              ? this.near.shoot.kind === 'down'
                ? 'Золотолист · Под веткой'
                : 'Золотолист · Удерживай топор'
              : this.player.bellGrip
                ? 'Звоногруша · ' + Math.ceil(this.player.bellGrip) + ' с'
                : byMother && rise > 3 && !this.near
                  ? this.state.flowers === 7
                    ? 'Все цветы найдены'
                    : 'Цветы памяти · ' + this.flowerCount() + '/3'
                  : inGrove && !this.near
                    ? 'По коре к развилке · Хват ладонью'
                    : this.near
                      ? 'Собрать · ' + ITEMS[id].name
                      : this.player.sail
                        ? 'Парус · ' + Math.ceil(this.player.sail) + ' с'
                        : this.player.spring
                          ? 'Прыжок · ' + Math.ceil(this.player.spring) + ' с'
                          : this.scan
                            ? 'Эхо · ' + Math.ceil(this.scan) + ' с'
                            : this.state.step < quests.length
                              ? this.progress() === 1
                                ? 'Забрать награду'
                                : quests[this.state.step][0]
                              : 'Открыть журнал';
    if (this.label !== title + hint) {
      this.label = title + hint;
      this.badge.querySelector('b').textContent = title;
      this.badge.querySelector('small').textContent = hint + '  ›';
    }
  }
  close() {
    this.ledger.close();
  }
  open() {
    sfx('page');
    const log = this.ledger,
      s = this.state,
      step = s.step;
    const rows = log.querySelector('article');
    rows.replaceChildren();
    log.scrollTop = 0;
    const line = (tag, text) => {
      const el = document.createElement(tag);
      el.textContent = text;
      rows.append(el);
      return el;
    };
    const action = (label, fn) => {
      line('button', label).onclick = () => {
        this.close();
        fn();
      };
    };
    const loot = (list) =>
      Object.entries(list)
        .map(([id, n]) => ITEMS[id].name + ' ×' + n)
        .join(' · ');
    line('small', 'ДНЕВНИК ИССЛЕДОВАТЕЛЯ');
    if (step < quests.length) {
      line('h2', quests[step][0]);
      const bar = line('progress', '');
      bar.max = 1;
      bar.value = this.progress();
      line('p', quests[step][1]);
      line('em', 'Награда · ' + loot(rewards[step]));
      if (this.progress() === 1) action(step < 2 ? 'Сдать находки' : 'Получить награду', () => this.claim());
    } else {
      line('h2', 'Путь открыт');
      line('p', 'Все четыре поручения выполнены. Можно искать новые пути и обустраивать дом.');
    }
    if (Object.keys(s.pending).length) action('Забрать остаток награды', () => this.take());
    if (this.inside) {
      line('p', 'Слева пологая тропа во мху, по центру хребет, справа узкий карниз. За ними лес и арки над водой.');
      line(
        'p',
        'Для подъёма направь стик в стену и нажми ладонь. Для спуска остановись у края и нажми ладонь. На клавиатуре хват — E, действие — F.'
      );
    } else if (this.valley) {
      line('p', 'В заброшенном храме три этажа. Зажги печати на втором и третьем, и на первом откроется сокровищница. В бочках иногда попадается ключ храма: он открывает одну из тайных комнат. В луч не входи, он сжигает насмерть. Бочки ищи в храме и на трёх горных гребнях. Пустые рюкзаки у скелетов пополняются за 5 минут.');
      action('К воротам храма', () => {
        const x = UW.CX + 45;
        this.travel([x, uwGround(x, UW.CZ), UW.CZ], Math.PI / 2, -0.07);
      });
      line(
        'p',
        'Дома можно ставить в 80–145 м от луча. Выбери в крафте спальник или сундук и поставь на ровное место. Вход в разлом — с поляны.'
      );
      line(
        'p',
        'Лезь по коре рядом с ветвью. У развилки сместись к её краю. Нажми ладонь на конце ветки или поймай лиану в прыжке. Вперёд — разгон, назад — тормоз и возврат. Качайся вбок. Прыжок — оттолкнуться, ладонь — отпустить.'
      );
      line(
        'p',
        'Удерживай топор у основания золотолиста, даже если он растёт вниз. Три удара дают 6 брёвен. На Материнском дереве через минуту покажется росток. Через две минуты побег снова можно рубить.'
      );
      line(
        'p',
        'На крутой ветви нажми ладонь и веди стик вверх до пологого участка. Без хвата соскользнёшь. У парных ветвей прыгай с края на соседнюю ближе к концу.'
      );
      action('К Материнскому дереву', () => this.toGrove());
      line('small', 'МАТЕРИНСКОЕ ДЕРЕВО · ' + this.flowerCount() + '/3');
      line(
        'p',
        'Ищи золотые ростки на коре. На концах трёх ветвей коснись цветов памяти. Награда — 12 Глубов и шестерёнка.'
      );
      line('em', BLOOMS.map((h, i) => (s.flowers & (1 << i) ? '✓ ' : '○ ') + h + ' м').join('   ·   '));
      action('Войти в разлом', () => this.enter());
    }
    // Смола больше не попадается: альбом остаётся только у тех, кто успел что-то найти.
    const album = s.resins || {},
      count = RESINS.filter((id) => album[id]).length;
    if (count) {
      line('small', 'ДРЕВНЯЯ СМОЛА');
      line('button', 'Рассмотреть находки · ' + count + '/3').onclick = async () => {
        const { showResin } = await import('./resin.js');
        if (log.open) showResin(rows, album, () => this.open());
      };
    }
    // Когда «Подъёмник» починен, бесплатных переносов наверх и вниз нет.
    const lift = this.state.lift?.fixed;
    if (!this.valley && (!lift || this.inside)) action('Вернуться к лучу', () => this.home());
    if (!this.inside && !lift) action('В верхний лагерь', () => this.travel(this.spawn.toArray(), Math.PI / 2, 0.2));
    if (!log.open) {
      document.body.classList.add('reading');
      log.showModal();
    }
  }
}
