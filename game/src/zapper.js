import * as T from '../vendor/three.min.js';
import { solidAt } from './solids.js';
import { fly } from './crossbow.js';
import { sfx } from './sound.js';
import { zapSound } from './audio-engine.js';

// Кристальный автомат: держишь кнопку — стреляет очередью. Урон и дальность — WEAPONS.slug и slugHead (bots/fight.js),
// рецепты — RULES.recipes. Пули летят сами, как болты: стены и постройки их останавливают и не ломаются.
export const ZAP = {
  rate: 6, clip: 24,        // выстрелов в секунду и патронов в обойме
  reload: 2.2,
  speed: 90, g: 3, far: 80, // дальше far пуля гаснет, м
  spread: 0.004, grow: 0.0035, wide: 0.024,   // разброс первой пули, прибавка за выстрел и предел, радиан
  calm: 0.05,               // как быстро разброс проходит, радиан в секунду
};
const MAX = 60, UP = new T.Vector3(0, 1, 0);
const blocked = (x, y, z) => solidAt(x, y, z, 0, true);
const _m = new T.Matrix4(), _q = new T.Quaternion(), _p = new T.Vector3(), _s = new T.Vector3(), _d = new T.Vector3();

// Отклонить направление v (единичное) в пределах угла a
export function scatter(v, a, rnd = Math.random) {
  const r = a * Math.sqrt(rnd()), t = rnd() * Math.PI * 2, h = Math.hypot(v.x, v.z) || 1, rx = -v.z / h, rz = v.x / h;
  const u = Math.cos(t) * r, w = Math.sin(t) * r;
  v.x += rx * u - v.x * v.y / h * w; v.y += h * w; v.z += rz * u - v.z * v.y / h * w;
  const l = Math.hypot(v.x, v.y, v.z);
  v.x /= l; v.y /= l; v.z /= l;
  return v;
}
// след пули: белая середина в фиолетовом свечении, все пули — один вызов отрисовки
function streaks() {
  const parts = [[0.06, 0x4a10b0, 0.35], [0.036, 0xa040ff, 0.6], [0.016, 0xfbf0ff, 1]].map(([r, c, o]) => {
    const g = new T.CylinderGeometry(r, r * 0.2, 1, 6, 1, true).translate(0, -0.5, 0).toNonIndexed(), k = new T.Color(c), P = g.attributes.position, a = new Float32Array(P.count * 4);
    for (let i = 0; i < P.count; i++) { k.toArray(a, i * 4); a[i * 4 + 3] = P.getY(i) > -0.5 ? o : 0; }   // к хвосту тает
    g.setAttribute('color', new T.BufferAttribute(a, 4));
    return g;
  });
  const g = new T.BufferGeometry();
  for (const n of ['position', 'color']) {
    const a = new Float32Array(parts.reduce((s, q) => s + q.attributes[n].array.length, 0));
    let at = 0;
    for (const q of parts) { a.set(q.attributes[n].array, at); at += q.attributes[n].array.length; }
    g.setAttribute(n, new T.BufferAttribute(a, n === 'color' ? 4 : 3));
  }
  const m = new T.InstancedMesh(g, new T.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false }), MAX);
  m.count = 0; m.visible = false; m.frustumCulled = false; m.renderOrder = 2;
  return m;
}

export class Zapper {
  // targets, aim, mark — от арбалета (Crossbow.list, aim, mark), fires — искры (fire.js), send(o, v) — показать друзьям
  constructor({ scene, player, inv, toast, fires, targets, aim, mark, send }) {
    Object.assign(this, { scene, player, inv, toast, fires, targets, aim, mark, send, clip: ZAP.clip, wait: 0, next: 0, heat: 0, aimT: 0, live: [] });
    scene.add(this.mesh = streaks());
  }
  get up() { const pl = this.player; return pl.held === 'zapper' && pl.drawn === 'zapper' && pl.drawK > 0.9; }
  get rounds() { return this.inv.count('slug'); }
  get ready() { return this.up && this.rounds > 0; }
  get loaded() { return this.wait <= 0 && this.rounds > 0; }
  get hint() { return !this.rounds ? 'Нет патронов' : this.wait > 0 ? 'Меняю кристалл…' : `Патроны · ${Math.min(this.clip, this.rounds)} из ${this.rounds}`; }
  get charge() { return !this.rounds ? 0 : this.wait > 0 ? 1 - this.wait / ZAP.reload : Math.min(this.clip, this.rounds) / ZAP.clip; }
  reload() { if (!this.up || this.wait > 0 || this.clip >= Math.min(ZAP.clip, this.rounds)) return; this.wait = ZAP.reload; sfx('click'); }

  // кнопку держат каждый кадр; tap — только что нажали
  press(camera, first, tap) {
    if (!this.up) return;
    if (!this.rounds) { if (tap) { this.toast('Нет патронов. Сделай их в крафте: синяя пыль, металл и уголь'); sfx('click'); } return; }
    if (this.wait > 0 || this.next > 0) return;
    this.next = Math.max(0, this.next + 1 / ZAP.rate);
    const pl = this.player, p = pl.pos, o = first ? camera.position.clone() : new T.Vector3(p.x, p.y + 1.15, p.z);
    const v = this.aim(camera, first ? 0.3 : camera.position.distanceTo(o)).clone().sub(o);
    if (v.length() < 1.2) camera.getWorldDirection(v);
    scatter(v.normalize(), ZAP.spread + this.heat);
    this.heat = Math.min(ZAP.wide, this.heat + ZAP.grow);
    v.multiplyScalar(ZAP.speed);
    this.inv.remove('slug', 1);
    this.clip--; this.aimT = 0.5; pl.shotT = 0.55;
    this.launch(o, v, true, first ? camera : null);
    this.send(o, v);
    if (this.clip <= 0 && this.rounds) { this.wait = ZAP.reload; sfx('click'); }
  }
  // mine — наша пуля, она ранит. Чужая только видна: cut — уже в кого-то попала
  launch(o, v, mine, camera = null) {
    const from = new T.Vector3().copy(o), d = _d.copy(v).normalize();
    // у дула: от первого лица модель сбоку и ниже глаз, со стороны — перед грудью
    if (camera) from.addScaledVector(d, 0.92).addScaledVector(_p.set(-d.z, 0, d.x).normalize(), 0.13).y -= 0.14;
    else { from.addScaledVector(d, 0.75).addScaledVector(_p.set(-d.z, 0, d.x).normalize(), 0.16).y -= 0.2; }
    const b = { o: new T.Vector3().copy(o), v: new T.Vector3().copy(v), from, off: from.clone().sub(o), way: 0, mine };
    if (this.live.length < MAX) this.live.push(b);
    this.fires.spark(from, d, 3, 0.34);
    const far = b.o.distanceTo(this.player.pos);
    if (far < 90) zapSound(mine ? 0.5 : 0.45 * (1 - far / 90) ** 1.5);
    return b;
  }
  update(dt) {
    const pl = this.player;
    this.aimT -= dt; this.next -= dt;
    if (this.next < -0.05) this.next = 0;
    if (this.aimT < 0.3) this.heat = Math.max(0, this.heat - ZAP.calm * dt);
    if (pl.held === 'zapper') {
      if (this.wait > 0 && this.up && (this.wait -= dt) <= 0) { this.clip = ZAP.clip; sfx('click', 1); }
      pl.zapK = this.wait > 0 ? 1 - this.wait / ZAP.reload : 1;
    }
    const list = this.live.some((b) => b.mine) ? this.targets() : [];
    let n = 0;
    this.live = this.live.filter((b) => {
      if (b.cut) return false;
      const x = b.o.x, y = b.o.y, z = b.o.z, hit = fly(b.o, b.v, dt, blocked, b.mine ? list : [], ZAP.g);
      b.way += Math.hypot(b.o.x - x, b.o.y - y, b.o.z - z);
      if (hit?.t) { hit.t.hit(hit.head, 'slug'); this.mark(hit.head); }
      if (hit) { this.fires.spark(b.o, _d.copy(b.v).normalize().negate(), 4, 0.3); return false; }
      if (b.way > ZAP.far) return false;
      // рисуем от дула: пуля быстро выходит на линию выстрела
      const L = Math.min(3.2, b.way), k = Math.max(0, 1 - b.way / 14);
      _p.copy(b.o).addScaledVector(b.off, k);
      if (L > 0.3) { this.mesh.setMatrixAt(n++, _m.compose(_p, _q.setFromUnitVectors(UP, _d.copy(b.v).normalize()), _s.set(1, L, 1))); }
      return true;
    });
    this.mesh.count = n; this.mesh.visible = n > 0;
    if (n) this.mesh.instanceMatrix.needsUpdate = true;
  }
}
