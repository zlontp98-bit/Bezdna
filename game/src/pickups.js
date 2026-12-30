import * as THREE from '../vendor/three.min.js';
import { propMaterial } from './flora.js';
import { objId, RULES } from './world.js';
import { sfx } from './sound.js';
import { weld } from './weld.js';
import { webMaterial } from './spider-view.js';

// То, что можно подобрать: камушки на земле, ягоды и хлопок на кустах, комки паутины в пещере.
// Подошёл — кнопка «подобрать», добыча летит в инвентарь. Собранное пропадает у всех
// и через пару минут появляется снова (событие мира, общие часы).
// Все предметы одного вида — одна сетка-экземпляр; собранный просто сжат в точку.
const CELL = 8;
const KINDS = {
  pebble: { rule: () => RULES.pebble, reach: () => 1.6, toast: (n) => `+${n} 🪨 Камень`, item: 'stone' },
  bush: { rule: () => RULES.bush, reach: (p) => p.s * 0.95 + 1.0, toast: (n) => `+${n} 🫐 Ягоды`, item: 'berry' },
  cotton: { rule: () => RULES.cotton, reach: () => 1.7, toast: (n) => `+${n} ☁️ Хлопок`, item: 'cotton', tall: true, pluck: true },
  web: { rule: () => RULES.web, reach: () => 1.9, toast: (n) => `+${n} 🧶 Нитки`, item: 'web', mat: webMaterial },
};

export class Pickups {
  constructor(scene, kind, items, geo, player, inv, world, toast) {
    this.K = KINDS[kind]; this.player = player; this.inv = inv; this.world = world;
    this.items = items; this.target = null; this.falling = []; this.cells = new Map(); this.byId = new Map();
    const col = new THREE.Color();
    this.mesh = new THREE.InstancedMesh(weld(geo.clone()), this.K.mat ? this.K.mat() : propMaterial(), items.length);
    items.forEach((p, i) => {
      p.i = i; p.id = objId(kind, p.x, p.z); p.gone = undefined;
      if (!p.m) p.m = new THREE.Matrix4().compose(new THREE.Vector3(p.x, p.y - 0.03, p.z), new THREE.Quaternion().setFromAxisAngle(UP, p.rot), this.K.tall ? new THREE.Vector3(p.s, p.s, p.s) : new THREE.Vector3(p.s, p.s * 0.7, p.s * 1.15));
      this.byId.set(p.id, p);
      const k = Math.floor(p.x / CELL) + ',' + Math.floor(p.z / CELL);
      (this.cells.get(k) || this.cells.set(k, []).get(k)).push(p);
      const g = kind === 'pebble' ? 0.5 + ((i * 7) % 5) * 0.03 : 1;
      this.mesh.setColorAt(i, kind === 'pebble' ? col.setRGB(g * 1.02, g * 0.96, g * 0.88) : col.setRGB(1, 1, 1));
      this.show(p, true);
    });
    this.mesh.frustumCulled = false; this.mesh.matrixAutoUpdate = false;
    scene.add(this.mesh);
    const snap = world.snapshot();
    for (const id in snap.picked) { const p = this.byId.get(id); if (p) { p.gone = snap.picked[id]; this.show(p, false); } }
    world.on((ev) => {
      if (ev.type !== 'picked') return;
      const p = this.byId.get(ev.id);
      if (!p) return;
      p.gone = ev.at;
      if (this.K.pluck && ev.by === world.me) this.falling.push({ p, at: performance.now() }); else this.show(p, false);
      if (ev.by === world.me) sfx('pick');
      if (ev.by === world.me) {
        const n = ev.reward[this.K.item] || 0, left = inv.add(this.K.item, n);
        toast(left ? 'Инвентарь полон' : this.K.toast(n));
      }
    });
  }
  show(p, on) {
    this.mesh.setMatrixAt(p.i, on ? p.m : ZERO);
    this.mesh.instanceMatrix.needsUpdate = true;
  }
  // Обобранный куст не исчезает вмиг, а быстро приседает к земле
  sink() {
    this.falling = this.falling.filter(({ p, at }) => {
      const k = 1 - (performance.now() - at) / 220;
      if (p.gone === undefined) return false;
      this.show(p, false);
      if (k <= 0) return false;
      this.mesh.setMatrixAt(p.i, _m.copy(p.m).scale(_s.set(0.6 + 0.4 * k, k, 0.6 + 0.4 * k)));
      return true;
    });
  }
  update(want) {
    if (this.falling.length) this.sink();
    const pl = this.player, pp = pl.pos, cx = Math.floor(pp.x / CELL), cz = Math.floor(pp.z / CELL);
    let best = null, bd = 1e9;
    const now = this.world.now(), rule = this.K.rule();
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const list = this.cells.get((cx + a) + ',' + (cz + b));
      if (!list) continue;
      for (const p of list) {
        // вернулось на место — снова лежит / висит
        if (p.gone !== undefined && now - p.gone > rule.respawnMs(p.id)) { p.gone = undefined; this.show(p, true); }
        if (p.gone !== undefined) continue;
        const d = Math.hypot(p.x - pp.x, p.z - pp.z);
        if (d < this.K.reach(p) && d < bd && Math.abs(p.y - pp.y) < 1.5) { bd = d; best = p; }
      }
    }
    this.target = pl.grounded && !pl.climbing && !pl.swimming ? best : null;
    if (!want || !this.target) return;
    const p = this.target, pick = () => { if (p.gone === undefined) this.world.send({ type: 'pick', id: p.id }); };
    // хлопок рвут рукой: собран в тот миг, когда пальцы сорвали коробочку (player.pluckStep)
    if (!this.K.pluck) pick();
    else if (!pl.pluck) pl.pluck = { t: 0, x: p.x, y: p.y + 0.95 * p.s, z: p.z, pick };
  }
}
const UP = new THREE.Vector3(0, 1, 0), _m = new THREE.Matrix4(), _s = new THREE.Vector3(), ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
