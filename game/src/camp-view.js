import * as T from '../vendor/three.min.js';
import { groundAt, solidAt, clearWay } from './solids.js';
import { residence } from './base.js';
import { rot, privileged } from './build/engine.js';
import { DEPLOY } from './survival.js';
import { ITEMS } from './inventory.js';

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

const radius = (obj) => (obj.kind === 'bedroll' ? 1.04 : 0.76);
export function overlapsPiece(obj, b) {
  if (obj.kind === 'lostpack' || b.y - b.hy > obj.y + 1.7 || b.y + b.hy <= obj.y + 0.025) return false;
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
    const hx = kind === 'bedroll' ? 0.46 : 0.64,
      hz = kind === 'bedroll' ? 0.95 : 0.42;
    for (const u of [-hx, 0, hx])
      for (const v of [-hz, 0, hz]) {
        const [dx, dz] = rot(u, v, yaw);
        if (residence(x + dx, z + dz, y)) return 'Выйди на жилую поляну';
        if (Math.abs(groundAt(x + dx, z + dz, y) - y) > 0.16 || solidAt(x + dx, y + 1.65, z + dz))
          return 'Мешает стена или перепад высоты';
      }
    for (const o of objects)
      if (Math.abs(o.y - y) < 1.8 && Math.hypot(o.x - x, o.z - z) < radius(spot) + radius(o)) return 'Место занято';
    return '';
  }
  spot.why = reason();
  return spot;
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
    this.models = new Map();
    this.meshes = new Map();
    this.sync();
    base.campBlocked = (b) => survival.objects.some((o) => overlapsPiece(o, b));
    base.world.on((ev) => {
      if (ev.type === 'camp') this.sync();
      if (ev.type !== 'bRemoved') return;
      // После сноса пола опускаем вещи на оставшуюся опору.
      for (const o of survival.objects) {
        if (o.kind === 'cargo' || (o.kind === 'lostpack' && o.y > -350)) continue;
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
        m = new T.Mesh(this.geometry(obj.kind), this.mat);
        this.meshes.set(obj.id, m);
        this.scene.add(m);
      }
      m.position.set(obj.x, obj.y + 0.03, obj.z);
      m.rotation.y = obj.yaw;
      ids.add(obj.id);
    }
    for (const [id, m] of this.meshes)
      if (!ids.has(id)) {
        this.scene.remove(m);
        this.meshes.delete(id);
      }
  }
  update(yaw, creative) {
    const p = this.player.pos,
      held = this.survival.inv.held?.id;
    let nearest = 2.45,
      bestPack = Infinity;
    this.target = this.spot = this.pack = null;
    this.ghost.visible = false;
    for (const o of this.survival.objects) {
      const dx = o.x - p.x,
        dz = o.z - p.z,
        dy = o.y - p.y;
      const d = Math.hypot(dx, dy, dz);
      this.meshes.get(o.id).visible = d < 72;
      if (o.kind === 'lostpack' && d < bestPack && this.survival.isMine(o)) {
        this.pack = o;
        bestPack = d;
      }
      if (d >= 2.45 || Math.abs(dy) > 1.65) continue;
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
    if (t === this.spot && t) return t.why || (t.kind === 'bedroll' ? 'Постелить' : 'Поставить сундук');
    if (t?.kind === 'lostpack') return this.survival.isMine(t) ? 'Забрать рюкзак' : 'Обыскать рюкзак' + (t.who ? ' · ' + t.who : '');
    if (t && !this.survival.isMine(t)) return (t.kind === 'bedroll' ? 'Чужой спальник' : 'Открыть чужой сундук') + (t.who ? ' · ' + t.who : '');
    if (t?.kind === 'cargo') return 'Грузовой ящик';
    return t?.name || ITEMS[t?.kind]?.name || '';
  }
}
