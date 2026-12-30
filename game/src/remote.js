// Другие игроки в игре вместе: их герои и имена над головой.
// Позу (руки, ноги, наклон) присылает сам игрок — здесь её только плавно догоняем.
import * as THREE from '../vendor/three.min.js';
import { buildModel, spread, stow, carry } from './player.js';
import { Acts, poseActs, relax, showHeld } from './act-pose.js';
import { heldGeometry } from './held-items.js';
import { inSight } from './solids.js';
import { wearModel } from './armor-view.js';

const _v = new THREE.Vector3(), _head = new THREE.Vector3();
const NAME_FAR = 15;    // имя видно только вблизи, м от нашего героя; последние метры плавно гаснет
const LOOK_EVERY = 0.15; // как часто проверяем, не заслоняет ли героя стена, с

function lerpAngle(a, b, k) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * k;
}

const _m = new THREE.Matrix4(), _i = new THREE.Matrix4(), _f = new THREE.Frustum(), _s = new THREE.Sphere(new THREE.Vector3(), 4);
export class RemotePlayers {
  // fx — следы ударов и вспышки попаданий (strike-fx.js)
  constructor(scene, labelsEl, fx = null) {
    this.fx = fx; this.scene = scene; this.labelsEl = labelsEl;
    this.clk = 0;
    this.list = new Map(); // id → { m, color, label, pose }
  }

  ensure(p) {
    let r = this.list.get(p.id);
    if (r && r.color !== p.color) { this.drop(p.id); r = null; }
    if (!r) {
      const m = buildModel({ color: p.color || 0xff7a52 });
      m.root.visible = false;
      this.scene.add(m.root);
      const label = document.createElement('div');
      label.className = 'peerName'; label.style.display = 'none';
      const dot = document.createElement('i');
      dot.style.background = '#' + (p.color || 0xff7a52).toString(16).padStart(6, '0');
      label.append(dot, document.createTextNode(p.name));
      this.labelsEl.appendChild(label);
      r = { m, color: p.color, label, cur: null, shown: false, name: p.name, acts: new Acts(), drawn: null, drawK: 0, run: 0 };
      this.list.set(p.id, r);
    }
    if (r.name !== p.name) { r.name = p.name; r.label.lastChild.textContent = p.name; }
    return r;
  }

  drop(id) {
    const r = this.list.get(id);
    if (!r) return;
    this.scene.remove(r.m.root);
    r.m.root.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    r.label.remove();
    this.list.delete(id);
  }

  // peers — Coop.peers; me — где наш герой; inside — мы сами в экспедиции (там отдельное место)
  // Кто за спиной или сбоку от кадра, того не рисуем: модель из десятка сеток с вещью в руке — самое тяжёлое в толпе.
  // Зовётся прямо перед рисованием, когда камера уже встала на место. Радиус с запасом на планер и копьё
  cull(camera) {
    _m.multiplyMatrices(camera.projectionMatrix, _i.copy(camera.matrixWorld).invert()); _f.setFromProjectionMatrix(_m);
    for (const r of this.list.values()) if (r.cur && r.m.root.visible) { const c = r.cur; _s.center.set(c[0], c[1] + 1, c[2]); if (!_f.intersectsSphere(_s)) r.m.root.visible = false; }
  }
  update(dt, peers, camera, me, inside) {
    for (const id of [...this.list.keys()]) if (!peers.has(id)) this.drop(id);
    const k = Math.min(1, dt * 12), W = innerWidth, H = innerHeight;
    for (const p of peers.values()) {
      const r = this.ensure(p), P = p.pose, m = r.m;
      const here = !!P && P[17] !== 0 && !!p.e === !!inside;
      m.root.visible = here;
      if (!here) { if (r.shown) { r.label.style.display = 'none'; r.shown = false; } continue; }
      // далеко прыгнул (телепорт, возрождение) — сразу на место
      if (!r.cur || Math.hypot(r.cur[0] - P[0], r.cur[1] - P[1], r.cur[2] - P[2]) > 12) r.cur = P.slice();
      const c = r.cur, x0 = c[0], z0 = c[2];
      relax(m);
      for (let i = 0; i < 17; i++) c[i] = (i >= 3 && i <= 5) ? lerpAngle(c[i], P[i], k) : c[i] + (P[i] - c[i]) * k;
      m.root.position.set(c[0], c[1], c[2]);
      m.root.rotation.set(c[3], c[4], c[5]);
      m.rig.rotation.x = c[6]; m.rig.rotation.z = c[7]; m.rig.position.y = c[8];
      m.armL.rotation.x = c[9]; m.armL.rotation.z = c[10];
      m.armR.rotation.x = c[11]; m.armR.rotation.z = c[12];
      m.legL.rotation.x = c[13]; m.legR.rotation.x = c[14];
      m.head.rotation.x = c[15]; m.head.rotation.z = c[16];
      wearModel(m, p.wear & ~1); m.sack.visible = !!(p.wear & 1);   // броня и рюкзак
      r.wing = Math.max(0, Math.min(1, (r.wing || 0) + (P[19] ? dt / 0.35 : -dt / 0.25)));   // планер раскрыт
      spread(m.wing, r.wing);
      m.rig.position.z = -0.22 * r.wing;   // руки попадают на стойки, как у самого летящего (player.js)
      // удары, перезарядка и жесты играют здесь сами: по сети приходит только «начал» (act-pose.js)
      const A = r.acts, free = !A.tied && !P[19];
      this.clk += dt / peers.size;
      if (p.a !== r.a) A.take(r.a = p.a);
      A.tick(dt); A.ease(dt);
      stow(r, free ? p.held || null : null, A.act?.kind === 'strike', dt);
      const sp = dt > 0 ? Math.hypot(c[0] - x0, c[2] - z0) / dt : 0;
      r.run += (Math.min(1, sp / 8) - r.run) * Math.min(1, dt * 6);
      carry(m, r.drawn, r.drawK, free);
      poseActs(m, A, { held: r.drawn, drawK: r.drawK, run: r.run, free }, dt, this.clk + (r.off ??= Math.random() * 9));
      showHeld(m, r.drawK > 0.35 ? r.drawn : null, A, heldGeometry);
      this.fx?.follow(m, A, dt, camera.position);
      if (A.hurt && A.hurt !== r.hurt) {   // попали: вспышка с той стороны, откуда ударили
        const a = (A.hurt.a ?? 0) + c[4], big = !!A.tied;
        this.fx?.pop(c[0] + Math.sin(a) * 0.36, c[1] + 0.95, c[2] + Math.cos(a) * 0.36, big);
      }
      r.hurt = A.hurt;
      for (const t in m.back) m.back[t].visible = p.held === t && !(r.drawn === t && r.drawK > 0.35);

      // имя над головой: аккуратная плашка, только рядом с нами и не сквозь стены
      _v.set(c[0], c[1] + 1.75, c[2]);
      const dist = Math.hypot(c[0] - me.x, c[1] - me.y, c[2] - me.z);
      _v.project(camera);
      let vis = dist < NAME_FAR && _v.z < 1 && Math.abs(_v.x) < 1.1 && Math.abs(_v.y) < 1.1;
      if (!vis) r.lookT = 0;
      else {
        if ((r.lookT = (r.lookT || 0) - dt) <= 0) { r.lookT = LOOK_EVERY; r.clear = inSight(camera.position, _head.set(c[0], c[1] + 1.3, c[2])); }
        vis = r.clear;
      }
      if (vis !== r.shown) { r.label.style.display = vis ? '' : 'none'; r.shown = vis; }
      // полоска здоровья: у ботов, пока идёт драка
      if (r.hp !== p.hp) {
        r.hp = p.hp;
        r.label.classList.toggle('hurt', p.hp !== undefined);
        if (p.hp !== undefined) r.label.style.setProperty('--hp', Math.max(0, Math.round(p.hp)) + '%');
      }
      if (vis) {
        const x = (_v.x * 0.5 + 0.5) * W, y = (-_v.y * 0.5 + 0.5) * H;
        r.label.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
        r.label.style.opacity = dist > NAME_FAR * 0.7 ? String(Math.max(0, (NAME_FAR - dist) / (NAME_FAR * 0.3))) : '';
      }
    }
  }
}
