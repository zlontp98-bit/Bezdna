import * as T from '../vendor/three.min.js';
import { groundAt, solidAt, clearWay } from './solids.js';
import { residence } from './base.js';
import { rot, privileged } from './build/engine.js';
import { DEPLOY } from './survival.js';
import { heldGeometry, TOOL_IDS } from './held-items.js';
import { propMaterial } from './flora.js';
import { ITEMS } from './inventory.js';

// половина ширины и глубины: по ним проверяем ровность места; r — чтобы вещи не стояли друг в друге
const SIZE = {
  bedroll: { hx: 0.46, hz: 0.95, r: 1.04 }, stash: { hx: 0.64, hz: 0.42, r: 0.76 }, bench: { hx: 0.8, hz: 0.42, r: 0.88 },
  furnace: { hx: 0.5, hz: 0.5, r: 0.7 }, campfire: { hx: 0.45, hz: 0.45, r: 0.62 },
};
const FLAME = { furnace: [0, 0.3, 0.42, 0.5], campfire: [0, 0.1, 0, 1] }; // x, y, z и размер пламени

// Одна геометрия на вид предмета, с освещением, запечённым в цвета вершин.
function equipment(kind) {
  const pos = [],
    colors = [],
    sun = new T.Vector3(-0.32, 0.84, 0.42).normalize();
  const cube = new T.BoxGeometry(),
    roll = new T.CylinderGeometry(0.5, 0.5, 1, 12);
  function part(shape, color, x, y, z, w, h, d, twist = 0) {
    const m = new T.Matrix4().compose(
      new T.Vector3(x, y, z),
      new T.Quaternion().setFromEuler(new T.Euler(0, 0, twist)),
      new T.Vector3(w, h, d)
    );
    const a = shape.attributes,
      c = new T.Color(color),
      v = new T.Vector3();
    for (const i of shape.index.array) {
      v.fromBufferAttribute(a.position, i).applyMatrix4(m);
      pos.push(v.x, v.y, v.z);
      const n = v.fromBufferAttribute(a.normal, i).transformDirection(m);
      const k = 0.57 + 0.4 * Math.max(0, n.dot(sun)) + 0.09 * n.y;
      colors.push(c.r * k, c.g * k, c.b * k);
    }
  }
  const box = (...args) => part(cube, ...args);
  const gold = 0xffc266,
    dark = 0x392532,
    strap = 0x934626,
    teal = 0x20898b,
    iron = 0x2a4e5e;
  if (kind === 'bedroll') {
    box(iron, 0, 0.045, 0, 0.9, 0.13, 1.88);
    for (let i = 0; i < 8; i++) {
      const z = 0.79 - i * 0.22;
      part(roll, i % 2 ? 0x278b94 : 0x279ca0, 0, 0.115, z, 0.22, 0.89, 0.24, Math.PI / 2);
    }
    part(roll, 0x63e2c3, 0, 0.27, -0.69, 0.34, 0.95, 0.34, Math.PI / 2);
    for (const x of [-0.32, 0.32]) {
      part(roll, strap, x, 0.27, -0.69, 0.35, 0.095, 0.35, Math.PI / 2);
      box(0xe4ab54, x, 0.21, 0.08, 0.025, 0.025, 1.47);
    }
    for (const z of [-0.34, 0.62]) {
      box(strap, 0, 0.146, z, 0.92, 0.19, 0.1);
      box(gold, 0, 0.24, z, 0.15, 0.035, 0.15);
      box(dark, 0, 0.26, z, 0.08, 0.02, 0.08);
    }
    const gem = new T.OctahedronGeometry(0.5);
    gem.setIndex(Array.from({ length: gem.attributes.position.count }, (_, i) => i));
    part(gem, gold, 0, 0.236, 0.13, 0.28, 0.05, 0.43);
    part(gem, iron, 0, 0.26, 0.13, 0.14, 0.04, 0.22);
  } else if (kind === 'cargo') {
    box(dark, 0, 0.34, 0, 1.3, 0.68, 0.62);
    for (let i = 0; i < 3; i++) box(i % 2 ? 0x1f6a70 : 0x23737a, 0, 0.12 + 0.22 * i, 0, 1.33, 0.2, 0.65);
    box(gold, 0, 0.7, 0, 1.36, 0.06, 0.68);
    for (const x of [-0.6, 0, 0.6]) box(0xd78142, x, 0.35, 0, 0.1, 0.72, 0.7);
    box(gold, 0, 0.48, 0.36, 0.24, 0.24, 0.05);
    box(0x55efcf, 0, 0.48, 0.39, 0.1, 0.1, 0.03, Math.PI / 4);
    part(roll, 0xe0c9a0, -0.32, 0.79, 0, 0.12, 0.62, 0.12, Math.PI / 2);
  } else if (kind === 'stash') {
    box(dark, 0, 0.36, 0, 1.21, 0.76, 0.72);
    for (let i = 0; i < 4; i++) box(i % 2 ? 0xb76830 : 0xd18843, 0, 0.095 + 0.18 * i, 0, 1.24, 0.163, 0.75);
    box(iron, 0, 0.558, 0, 1.27, 0.065, 0.79);
    for (const x of [-0.49, 0.49]) {
      box(iron, x, 0.39, 0, 0.115, 0.807, 0.8);
      for (const y of [0.11, 0.47, 0.68]) box(gold, x, y, 0, 0.045, 0.045, 0.82);
    }
    for (const s of [-1, 1]) {
      box(gold, 0, 0.51, s * 0.41, 0.245, 0.258, 0.06);
      box(dark, 0, 0.515, s * 0.445, 0.052, 0.115, 0.025);
      box(0x55efcf, 0, 0.565, s * 0.457, 0.095, 0.095, 0.022, Math.PI / 4);
    }
  } else if (kind === 'bench') {
    for (const x of [-0.72, 0.72]) for (const z of [-0.3, 0.3]) box(0x6b3f22, x, 0.41, z, 0.13, 0.82, 0.13);
    for (const z of [-0.3, 0.3]) box(0x7d4a28, 0, 0.2, z, 1.4, 0.1, 0.08);
    box(0x8a5530, 0, 0.27, 0, 1.36, 0.05, 0.6);
    for (let i = 0; i < 4; i++) box(i % 2 ? 0xc07a3e : 0xd18f4e, 0, 0.87, -0.3 + i * 0.2, 1.66, 0.1, 0.19);
    box(iron, 0, 0.8, 0.41, 1.66, 0.06, 0.03);
    box(iron, 0.56, 1.0, 0.1, 0.24, 0.16, 0.3); // тиски
    box(gold, 0.56, 1.1, 0.1, 0.26, 0.05, 0.1);
    part(roll, 0x8b99a0, 0.56, 1.0, 0.33, 0.05, 0.3, 0.05, Math.PI / 2);
    box(0x7d4a28, -0.25, 0.955, 0.12, 0.42, 0.06, 0.06); // молоток
    box(0x8b99a0, -0.05, 0.965, 0.12, 0.1, 0.1, 0.2);
    box(0x1d4c57, -0.5, 0.93, -0.12, 0.5, 0.02, 0.36); // чертёж
    box(0x7fe9d2, -0.5, 0.945, -0.12, 0.3, 0.01, 0.03);
    box(0x7fe9d2, -0.56, 0.945, -0.12, 0.03, 0.01, 0.22);
    part(roll, strap, 0.1, 0.36, 0, 0.13, 0.7, 0.13, Math.PI / 2);
  } else if (kind === 'furnace') {
    const rock = [0x8f8b84, 0xa29e95, 0x7c7871];
    for (let r = 0; r < 5; r++) {
      const w = 1 - r * 0.075, y = 0.12 + r * 0.22;
      for (let i = 0; i < 3; i++) {
        const u = (i - 1) * w * 0.33, c = rock[(r + i) % 3];
        box(c, u, y, -w * 0.4, w * 0.32, 0.205, 0.2);
        for (const s of [-1, 1]) box(rock[(r + i + 1) % 3], s * w * 0.4, y, u, 0.2, 0.205, w * 0.32);
        if (i !== 1 || r > 2) box(c, u, y, w * 0.4, w * 0.32, 0.205, 0.2);
      }
    }
    box(0x15100f, 0, 0.36, 0.2, 0.4, 0.7, 0.3); // топка
    box(0x5d5a54, 0, 0.06, 0.05, 0.98, 0.12, 1);
    box(iron, 0, 0.71, 0.52, 0.46, 0.07, 0.06);
    for (const x of [-0.12, 0, 0.12]) box(iron, x, 0.16, 0.5, 0.035, 0.1, 0.05);
    box(0x5d5a54, 0, 1.18, 0, 0.74, 0.08, 0.74);
    part(roll, 0x7c7871, 0, 1.4, 0, 0.36, 0.4, 0.36);
    part(roll, 0x15100f, 0, 1.605, 0, 0.24, 0.02, 0.24);
  } else if (kind === 'campfire') {
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      box([0x8f8b84, 0xa29e95, 0x7c7871][i % 3], Math.cos(a) * 0.4, 0.07, Math.sin(a) * 0.4, 0.21, 0.17, 0.2, i * 0.4);
    }
    part(roll, 0x241a17, 0, 0.02, 0, 0.72, 0.04, 0.72);
    for (let i = 0; i < 3; i++) part(roll, i % 2 ? 0x7d4a28 : 0x8f5a31, (i - 1) * 0.1, 0.13 + i * 0.05, (i - 1) * 0.09, 0.11, 0.62, 0.11, Math.PI / 2 + (i - 1) * 0.5);
  } else {
    box(0x854125, 0, 0.395, 0, 0.69, 0.78, 0.49);
    box(0xc67637, 0, 0.63, 0, 0.72, 0.26, 0.54);
    box(0xb8672a, 0, 0.25, 0.28, 0.52, 0.33, 0.15);
    for (const x of [-0.23, 0.23]) {
      box(dark, x, 0.61, 0, 0.08, 0.39, 0.57);
      box(gold, x, 0.48, 0.29, 0.12, 0.105, 0.05);
      part(roll, strap, x, 0.86, 0, 0.3, 0.085, 0.3, Math.PI / 2);
    }
    part(roll, teal, 0, 0.86, 0, 0.289, 0.84, 0.289, Math.PI / 2);
    box(0x5dffdf, 0, 0.623, 0.278, 0.14, 0.14, 0.04, Math.PI / 4);
    box(gold, 0, 0.26, 0.368, 0.12, 0.105, 0.04);
    box(iron, 0.41, 0.38, 0, 0.2, 0.39, 0.2);
    box(0xffdf83, 0.41, 0.4, 0, 0.22, 0.235, 0.22);
    box(gold, 0, 1.36, 0, 0.19, 0.19, 0.06, Math.PI / 4);
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  return g;
}

// Пламя: несколько язычков одной сеткой, внутри светлее
function flame() {
  const pos = [], colors = [];
  for (const [r, h, hex, lean] of [[0.26, 0.62, 0xff6a1f, 0], [0.17, 0.46, 0xffae33, 0.5], [0.09, 0.28, 0xfff0a8, 1]])
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * 6.2832 + lean, b = ((i + 1) / 6) * 6.2832 + lean, c = new T.Color(hex), up = i % 2 ? h : h * 0.72;
      pos.push(Math.cos(a) * r, 0, Math.sin(a) * r, Math.cos((a + b) / 2) * r * 0.25, up, Math.sin((a + b) / 2) * r * 0.25, Math.cos(b) * r, 0, Math.sin(b) * r);
      for (const k of [1, 0.8, 1]) colors.push(c.r, c.g * k, c.b * k, 0.92);
    }
  // отсвет на земле: круг, который гаснет к краю
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * 6.2832, b = ((i + 1) / 16) * 6.2832;
    pos.push(0, 0.02, 0, Math.cos(b) * 1.5, 0.02, Math.sin(b) * 1.5, Math.cos(a) * 1.5, 0.02, Math.sin(a) * 1.5);
    colors.push(1, 0.6, 0.2, 0.42, 1, 0.5, 0.1, 0, 1, 0.5, 0.1, 0);
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new T.Float32BufferAttribute(colors, 4)); // четвёртое число — прозрачность
  return g;
}

const radius = (obj) => (SIZE[obj.kind] || SIZE.stash).r;
export function overlapsPiece(obj, b) {
  if (obj.kind === 'lostpack' || obj.kind === 'drop' || b.y - b.hy > obj.y + 1.7 || b.y + b.hy <= obj.y + 0.025) return false;
  const [x, z] = rot(obj.x - b.x, obj.z - b.z, -b.r);
  return Math.hypot(Math.max(0, Math.abs(x) - b.hx), Math.max(0, Math.abs(z) - b.hz)) < radius(obj);
}

export function previewSpot(player, yaw, kind, objects, base) {
  const p = player.pos,
    dist = kind === 'bedroll' ? 1.65 : 1.42;
  const x = p.x - Math.sin(yaw) * dist,
    z = p.z - Math.cos(yaw) * dist;
  const spot = { x, y: p.y, z, yaw, kind };
  function reason() {
    if (!player.grounded || player.sliding || player.swimming) return 'Встань на твёрдую опору';
    const why = residence(x, z, p.y);
    if (why) return why;
    if (!privileged(base.world.me, x, z, [...base.pieces.values()])) return 'Это чужой лагерь';
    const y = groundAt(x, z, p.y);
    if (Math.abs(y - p.y) > 0.65) return 'Выбери ровное место';
    spot.y = y;
    const { hx, hz } = SIZE[kind];
    for (const u of [-hx, 0, hx])
      for (const v of [-hz, 0, hz]) {
        const [dx, dz] = rot(u, v, yaw);
        if (residence(x + dx, z + dz, y)) return 'Здесь ставить нельзя: отойди';
        if (Math.abs(groundAt(x + dx, z + dz, y) - y) > 0.16 || solidAt(x + dx, y + 1.65, z + dz))
          return 'Мешает стена или перепад высоты';
      }
    for (const o of objects)
      if (o.kind !== 'drop' && Math.abs(o.y - y) < 1.8 && Math.hypot(o.x - x, o.z - z) < radius(spot) + radius(o)) return 'Место занято';
    return '';
  }
  spot.why = reason();
  return spot;
}

// Выброшенная вещь: та же модель, что в руке, только крупнее. Инструмент лежит плашмя
function lying(id) {
  const g = heldGeometry(id), tool = TOOL_IDS.includes(id), m = new T.Mesh(g, propMaterial()), root = new T.Group();
  g.computeBoundingBox();
  const b = g.boundingBox, size = b.getSize(new T.Vector3());
  const k = tool ? 1.35 : 0.46 / Math.max(size.x, size.y, size.z);
  m.scale.setScalar(k);
  if (tool) { m.rotation.x = Math.PI / 2; m.position.y = b.max.z * k; } else m.position.y = -b.min.y * k;
  root.add(m);
  return root;
}

export class CampView {
  constructor(scene, survival, base, player) {
    Object.assign(this, { scene, survival, base, player });
    this.mat = new T.MeshBasicMaterial({ vertexColors: true });
    this.ghost = new T.Mesh(
      new T.BufferGeometry(),
      new T.MeshBasicMaterial({ transparent: true, opacity: 0.66, depthWrite: false })
    );
    this.ghost.visible = false;
    scene.add(this.ghost);
    this.fireMat = new T.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: T.DoubleSide });
    this.fires = new Map();
    this.models = new Map();
    this.meshes = new Map();
    this.sync();
    base.campBlocked = (b) => survival.objects.some((o) => overlapsPiece(o, b));
    base.world.on((ev) => {
      if (ev.type === 'camp') this.sync();
      if (ev.type !== 'bRemoved') return;
      // После сноса пола опускаем вещи на оставшуюся опору.
      for (const o of survival.objects) {
        if (o.kind === 'cargo' || ((o.kind === 'lostpack' || o.kind === 'drop') && o.y > -350)) continue;
        const y = groundAt(o.x, o.z, o.y);
        if (y < o.y - 0.05 && y > -560) o.y = y;
      }
      this.sync();
      survival.saveAll();
    });
  }
  geometry(kind) {
    if (!this.models.has(kind)) this.models.set(kind, equipment(kind));
    return this.models.get(kind);
  }
  sync() {
    const ids = new Set();
    for (const obj of this.survival.objects) {
      let m = this.meshes.get(obj.id);
      if (!m) {
        m = obj.kind === 'drop' ? lying(obj.slots[0]?.id) : new T.Mesh(this.geometry(obj.kind), this.mat);
        this.meshes.set(obj.id, m);
        this.scene.add(m);
        if (FLAME[obj.kind]) {
          const [x, y, z, s] = FLAME[obj.kind], f = new T.Mesh((this.flame ??= flame()), this.fireMat);
          f.position.set(x, y, z);
          f.scale.setScalar(s);
          m.add(f);
          this.fires.set(obj.id, f);
        }
      }
      m.position.set(obj.x, obj.y + 0.03, obj.z);
      m.rotation.y = obj.yaw;
      ids.add(obj.id);
    }
    for (const [id, m] of this.meshes)
      if (!ids.has(id)) {
        this.scene.remove(m);
        this.meshes.delete(id);
        this.fires.delete(id);
      }
  }
  update(yaw, creative) {
    const p = this.player.pos,
      held = this.survival.inv.held?.id;
    let nearest = 2.45,
      bestPack = Infinity;
    this.target = this.spot = this.pack = this.full = null;
    this.ghost.visible = false;
    for (const o of this.survival.objects) {
      const dx = o.x - p.x,
        dz = o.z - p.z,
        dy = o.y - p.y;
      const d = Math.hypot(dx, dy, dz);
      // последние 15 секунд выброшенное мигает
      const left = o.kind === 'drop' ? o.until - this.survival.world.now() : Infinity;
      this.meshes.get(o.id).visible = d < (o.kind === 'drop' ? 45 : 72) && left > 0 && (left > 15000 || left % 500 > 170);
      const fire = this.fires.get(o.id);
      if (fire && d < 72) {
        this.survival.burn(o);
        fire.visible = !!o.lit;
        const t = performance.now() / 1000 + o.id, s = FLAME[o.kind][3];
        fire.scale.set(s * (1 + 0.06 * Math.sin(t * 9)), s * (1 + 0.14 * Math.sin(t * 13) + 0.07 * Math.sin(t * 29)), s);
      }
      if (o.kind === 'lostpack' && d < bestPack && this.survival.isMine(o)) {
        this.pack = o;
        bestPack = d;
      }
      if (d >= (o.kind === 'drop' ? 2 : 2.45) || Math.abs(dy) > 1.65 || left <= 0) continue;
      if (o.kind === 'drop' && !this.survival.fits(o)) { this.full = o; continue; }
      // Рюкзак может оказаться прямо на спальнике. Сначала даём забрать вещи.
      const score = d + 0.4 * (dx * Math.sin(yaw) + dz * Math.cos(yaw)) - (o.kind === 'lostpack' ? 3 : 0);
      if (score < nearest && clearWay(p, o)) {
        this.target = o;
        nearest = score;
      }
    }
    if (creative || this.player.ride) {
      this.target = null;
      return;
    }
    if (DEPLOY.includes(held) && this.target?.kind !== 'lostpack') {
      const spot = (this.spot = previewSpot(this.player, yaw, held, this.survival.objects, this.base));
      this.ghost.geometry = this.geometry(held);
      this.ghost.position.set(spot.x, spot.y + 0.04, spot.z);
      this.ghost.rotation.y = yaw;
      this.ghost.material.color.setHex(spot.why ? 0xfd6854 : 0x7affbb);
      this.ghost.visible = true;
      if (!spot.why || !this.target) this.target = spot;
    }
  }
  get hint() {
    const t = this.target;
    if (t === this.spot && t) return t.why || (t.kind === 'bedroll' ? 'Постелить' : 'Поставить: ' + ITEMS[t.kind].name.toLowerCase());
    if (t?.kind === 'drop') { const s = t.slots[0]; return s ? 'Поднять: ' + ITEMS[s.id].name.toLowerCase() + (s.n > 1 ? ' ×' + s.n : '') : ''; }
    if (t?.kind === 'lostpack') return this.survival.isMine(t) ? 'Забрать рюкзак' : 'Обыскать рюкзак' + (t.who ? ' · ' + t.who : '');
    if (t && !this.survival.isMine(t)) return (t.kind === 'bedroll' ? (t.hp ? `Чужой спальник · ${Math.ceil(t.hp)}/100` : 'Сломать чужой спальник') : t.kind === 'stash' ? 'Открыть чужой сундук' : ITEMS[t.kind].name + ' соседа') + (t.who ? ' · ' + t.who : '');
    if (t?.kind === 'cargo') return 'Грузовой ящик';
    return t?.name || ITEMS[t?.kind]?.name || '';
  }
}
