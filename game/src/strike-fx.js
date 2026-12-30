// Бой со стороны: светлый след за лезвием и короткая вспышка там, куда попали.
// Всё лежит в одной сетке с общим запасом мест — сколько бы ботов ни дралось, это один вызов отрисовки.
import * as THREE from '../vendor/three.min.js';
import { smear } from './act-pose.js';

const RIBBONS = 10, SEG = 9, POPS = 8, RAYS = 7;
const LIFE = 0.19;       // за сколько тает кусочек следа, с
const FAR = 45;          // дальше следов не рисуем, м
const QUADS = RIBBONS * (SEG - 1) + POPS * RAYS;
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _d = new THREE.Vector3(), _r = new THREE.Vector3(), _u = new THREE.Vector3(), _p = new THREE.Vector3();

export class StrikeFx {
  constructor(scene) {
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(QUADS * 12); this.col = new Float32Array(QUADS * 16);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    const ix = new Uint16Array(QUADS * 6);
    for (let i = 0; i < QUADS; i++) ix.set([0, 1, 2, 2, 1, 3].map((k) => i * 4 + k), i * 6);
    g.setIndex(new THREE.BufferAttribute(ix, 1));
    this.mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.renderOrder = 3;
    scene.add(this.mesh);
    this.ribbons = []; this.pops = []; this.n = 0;
  }
  // каждый кадр для каждого, кого видно: m — модель, A — Acts
  follow(m, A, dt, eye) {
    let r = m.ribbon;
    if (!A.act || A.act.kind !== 'strike' || m.root.position.distanceToSquared(eye) > FAR * FAR || !smear(m, A, _a, _b)) { if (r) { m.ribbon = null; r.free = true; } return; }
    if (r && r.act !== A.act) { r.free = true; r = m.ribbon = null; }
    if (!r) {
      if (this.ribbons.length >= RIBBONS) return;
      this.ribbons.push(r = m.ribbon = { act: A.act, pts: [], free: false });
    }
    const last = r.pts[0];
    if (last && last.a.distanceToSquared(_a) < 0.0004) return;
    r.pts.unshift({ a: _a.clone(), b: _b.clone(), t: 0 });
    if (r.pts.length > SEG) r.pts.pop();
  }
  // удар дошёл: звёздочка из лучиков; at — точка в мире, big — в голову или последний удар
  pop(x, y, z, big = false) {
    if (this.pops.length >= POPS) this.pops.shift();
    this.pops.push({ x, y, z, t: 0, k: big ? 1.5 : 1, turn: Math.random() * 6.28 });
  }
  quad(a, b, c, d, ca, cb) {   // a, b — один край, c, d — другой; ca, cb — прозрачность краёв
    if (this.n >= QUADS) return;
    const i = this.n++, P = this.pos, C = this.col;
    a.toArray(P, i * 12); b.toArray(P, i * 12 + 3); c.toArray(P, i * 12 + 6); d.toArray(P, i * 12 + 9);
    const f = (j, o) => { C[i * 16 + j * 4] = 1; C[i * 16 + j * 4 + 1] = this.warm; C[i * 16 + j * 4 + 2] = this.warm * this.warm; C[i * 16 + j * 4 + 3] = o; };
    f(0, ca); f(1, ca * 0.15); f(2, cb); f(3, cb * 0.15);
  }
  update(dt, camera) {
    this.n = 0;
    if (!this.ribbons.length && !this.pops.length) { this.mesh.visible = false; return; }
    this.warm = 0.98;
    this.ribbons = this.ribbons.filter((r) => {
      for (const p of r.pts) p.t += dt;
      while (r.pts.length && r.pts.at(-1).t > LIFE) r.pts.pop();
      for (let i = 0; i + 1 < r.pts.length; i++) {
        const p = r.pts[i], q = r.pts[i + 1], o = (x) => 0.85 * Math.max(0, 1 - x.t / LIFE);
        this.quad(p.a, p.b, q.a, q.b, o(p), o(q));
      }
      return !r.free || r.pts.length > 0;
    });
    _r.setFromMatrixColumn(camera.matrixWorld, 0); _u.setFromMatrixColumn(camera.matrixWorld, 1);
    this.warm = 0.86;
    this.pops = this.pops.filter((s) => {
      s.t += dt;
      const f = s.t / 0.16;
      if (f >= 1) return false;
      const r0 = (0.06 + 0.2 * f) * s.k, r1 = (0.16 + 0.34 * Math.sqrt(f)) * s.k, w = 0.045 * (1 - f) * s.k;
      for (let i = 0; i < RAYS; i++) {
        const a = s.turn + i / RAYS * 6.283, c = Math.cos(a), n = Math.sin(a);
        _d.set(0, 0, 0).addScaledVector(_r, c).addScaledVector(_u, n); _p.set(s.x, s.y, s.z);
        const side = (k, out, wide) => out.copy(_p).addScaledVector(_d, k).addScaledVector(_r, -n * wide).addScaledVector(_u, c * wide);
        const j = this.n; if (j >= QUADS) break;
        this.quad(side(r0, this.q0 ||= new THREE.Vector3(), w), side(r0, this.q1 ||= new THREE.Vector3(), -w), side(r1, this.q2 ||= new THREE.Vector3(), 0.004), side(r1, this.q3 ||= new THREE.Vector3(), -0.004), 0.95, 0.95);
        for (let v = 0; v < 4; v++) this.col[j * 16 + v * 4 + 3] = 0.95 * (1 - f * f);
      }
      return true;
    });
    const g = this.mesh.geometry;
    g.setDrawRange(0, this.n * 6); g.attributes.position.needsUpdate = g.attributes.color.needsUpdate = true;
    this.mesh.visible = this.n > 0;
  }
}
