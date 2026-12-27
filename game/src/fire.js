import * as T from '../vendor/three.min.js';
import * as B from './build/engine.js';
import { FIRES, heat, radius } from './build/fire.js';
import { groundAt, solidAt } from './solids.js';
import { sight } from './bots/fight.js';
import { LITE } from './shaders.js';
import { fireSound } from './audio-engine.js';

// Огонь на экране: языки пламени, струя огнемёта, свечение и ожоги. Где горит и что сгорит, решает мир (build/fire.js).
// Для телефона всё пламя — одна сетка с копиями (один вызов отрисовки) и ещё одна для свечения, без источников света.
const MAX = LITE ? 170 : 300, HALOS = 16, FAR = 95, HURT = 0.5;
const lin = (hex) => new T.Color(hex).convertSRGBToLinear();
const RAMP = [0xfff0a0, 0xffd04a, 0xff9a24, 0xf4601a, 0xc63a18, 0x5a4844].map(lin);
// топливо из синих кристаллов: у самого раструба пламя голубое
const JET = [0xd8f6ff, 0x5cc4ff, 0xffe27a, 0xffa42c, 0xf4601a, 0xb53a1c].map(lin);
const frac = (x) => x - Math.floor(x);
const rand = (n) => frac(Math.sin(n * 91.7 + 3.1) * 43758.5);
const _m = new T.Matrix4(), _p = new T.Vector3(), _q = new T.Quaternion(), _s = new T.Vector3(), _c = new T.Color(), _y = new T.Vector3(0, 1, 0);

// капля остриём вверх, гранёная, как всё пламя в игре
function drop() {
  const g = new T.IcosahedronGeometry(0.5, 1), P = g.attributes.position;
  for (let i = 0; i < P.count; i++) {
    const y = P.getY(i), up = Math.max(0, y * 2), k = 1 - 0.75 * up ** 1.3;
    P.setXYZ(i, P.getX(i) * k, y * (1 + 0.9 * up) + 0.2, P.getZ(i) * k);
  }
  return g;
}
function haloTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.4, 'rgba(255,255,255,.35)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  return new T.CanvasTexture(c);
}

// Где стоят языки пятна f: по земле кругом и по деревянным стенам, до которых оно достаёт
export function tongues(f, pieces, ground = groundAt, solid = solidAt) {
  const F = FIRES[f.kind], out = [], add = (x, y, z, s) => out.push({ x, y, z, s, d: Math.hypot(x - f.x, z - f.z), ph: rand(out.length + f.id * 7), sp: 1.1 + 0.6 * rand(out.length * 3 + f.id) });
  if (f.kind === 'molotov') {
    const n = LITE ? 14 : 20;
    for (let i = 0; i < n; i++) {
      const r = F.r * 0.92 * Math.sqrt(i / n), a = i * 2.4 + f.id, x = f.x + Math.cos(a) * r, z = f.z + Math.sin(a) * r, y = ground(x, z, f.y + 0.7);
      // за стену и с обрыва не растекается
      if (Math.abs(y - f.y) > 1.1 || solid((x + f.x) / 2, f.y + 0.5, (z + f.z) / 2, 0, true) || solid(x, y + 0.5, z, 0, true)) continue;
      add(x, y, z, 1.25 - 0.6 * r / F.r + 0.3 * rand(i + 5));
    }
  } else for (let i = 0; i < 2; i++) add(f.x + (rand(i + f.id) - 0.5) * 0.25, f.y - 0.05, f.z + (rand(i + 9 + f.id) - 0.5) * 0.25, 0.75);
  for (const p of pieces) {
    if (!B.isWall(p.t) || p.g !== B.WOOD && !p.door || Math.abs(p.x - f.x) > 6 || Math.abs(p.z - f.z) > 6 || B.distTo(p, f.x, f.y + 0.3, f.z) > F.r) continue;
    const [lx, lz] = B.rot(f.x - p.x, f.z - p.z, -p.r), side = lz < 0 ? -1 : 1, n = f.kind === 'molotov' ? 5 : 6;
    for (let i = 0; i < n; i++) {
      const u = Math.max(-1.4, Math.min(1.4, lx + (rand(i * 5 + f.id) - 0.5) * 2 * F.r)), h = Math.max(0.05, Math.min(B.H - 0.4, f.y - p.y - 0.2 + rand(i * 3 + f.id) * 1.3));
      if (p.t === 'doorway' && Math.abs(u) < B.DOOR_W / 2 ? h < B.DOOR_H && (!p.door || p.door.open) : p.g !== B.WOOD) continue;
      if (p.t === 'window' && Math.abs(u) < B.WIN_W / 2 && h > B.WIN_Y0 && h < B.WIN_Y1) continue;
      const [dx, dz] = B.rot(u, side * (B.WT / 2 + 0.07), p.r);
      add(p.x + dx, p.y + h, p.z + dz, 0.7 + 0.35 * rand(i + f.id * 2));
    }
  }
  return out;
}

export class Fires {
  // hurt(урон, чей огонь) — снять здоровье герою; bots() — боты, их ведёт хозяин мира
  constructor({ scene, camera, player, world, base, bots, spiders, beasts, hurt }) {
    Object.assign(this, { scene, camera, player, world, base, bots, spiders, beasts, hurt, live: new Map(), puffs: [], jets: [], time: 0, hurtT: 0, nPuff: 0 });
    const basic = (o) => new T.MeshBasicMaterial({ color: 0xffffff, ...o });
    this.mesh = new T.InstancedMesh(drop(), basic({}), MAX);
    this.halo = new T.InstancedMesh(new T.PlaneGeometry(1, 1), basic({ map: haloTexture(), transparent: true, depthWrite: false, blending: T.AdditiveBlending }), HALOS);
    for (const m of [this.mesh, this.halo]) { m.setColorAt(0, _c.setRGB(1, 1, 1)); m.frustumCulled = false; m.count = 0; m.visible = false; scene.add(m); }
    world.on((ev) => this.onEvent(ev));
  }
  onEvent(ev) {
    if (ev.type !== 'fireSet' || !Object.hasOwn(FIRES, ev.kind)) return;
    const f = this.live.get(ev.id);
    if (f) { f.until = ev.until; return; }
    this.live.set(ev.id, { ...ev, tongues: tongues(ev, this.base.pieces.values()) });
  }
  // клуб струи: from — откуда, dir — куда (единичный), way — сколько метров до преграды
  // n клубов за кадр — по времени, чтобы на слабом телефоне струя была такой же густой
  stream(from, dir, way, dt, speed) { for (this.flow = Math.min(5, (this.flow || 0) + dt * (LITE ? 60 : 90)); this.flow >= 1; this.flow--) this.puff(from, dir, way, speed); }
  puff(from, dir, way, speed = 14, size = 1) {
    if (this.puffs.length > MAX / 2) return;
    const n = ++this.nPuff, k = 0.11 * speed, v = new T.Vector3().copy(dir).multiplyScalar(speed);
    v.x += (rand(n) - 0.5) * k; v.y += (rand(n + 0.3) - 0.4) * k; v.z += (rand(n + 0.6) - 0.5) * k;
    this.puffs.push({ p: new T.Vector3().copy(from), v, t: 0, life: Math.max(0.08, Math.min(0.55, way / speed)), size, ph: rand(n + 0.9) });
  }
  // струя чужого огнемёта: сообщение приходит раз в 0.4 с, между ними она льётся дальше
  jet(o, d, way) { this.jets.push({ o, d, way, t: 0.42 }); }
  flare(o) { this.puff(o, _y, 0.22, 1.2, 0.32); }

  update(dt) {
    this.world.tickFires();
    const now = this.world.now(), me = this.player.pos;
    this.time += dt;
    for (const [id, f] of this.live) if (now >= f.until) this.live.delete(id);
    this.jets = this.jets.filter((j) => { this.stream(j.o, j.d, j.way, dt); return (j.t -= dt) > 0; });
    this.puffs = this.puffs.filter((q) => { q.t += dt; q.p.addScaledVector(q.v, dt); q.v.y += 2.5 * dt; return q.t < q.life; });
    if ((this.hurtT += dt) >= HURT) { this.hurtT = Math.min(HURT, this.hurtT - HURT); this.harm(now); }
    let n = 0, h = 0, near = 1e9;
    const eye = this.camera.position;
    const put = (x, y, z, s, tall, turn, color) => {
      if (n >= MAX) return;
      _m.compose(_p.set(x, y, z), _q.setFromAxisAngle(_y, turn), _s.set(s, s * tall, s));
      this.mesh.setMatrixAt(n, _m); this.mesh.setColorAt(n++, color);
    };
    const glow = (x, y, z, s, k) => {
      if (h >= HALOS) return;
      _m.compose(_p.set(x, y, z), this.camera.quaternion, _s.set(s, s, s));
      this.halo.setMatrixAt(h, _m); this.halo.setColorAt(h++, _c.setRGB(0.55 * k, 0.17 * k, 0.03 * k));
    };
    for (const q of this.puffs) {
      // цвет и размер — от пройденного пути: голубое только у раструба, даже если стена вплотную
      const k = q.t / q.life, way = Math.min(1, q.size < 1 ? k : q.t / 0.55);
      put(q.p.x, q.p.y, q.p.z, q.size * (0.12 + 0.95 * way) * Math.min(1, (1 - k) * 4 + 0.25), 0.8, q.ph * 6, JET[q.size < 1 ? 3 + (k > 0.5) : way < 0.05 ? 0 : way < 0.11 ? 1 : Math.min(5, 2 + Math.floor((way + q.ph * 0.2) * 3.2))]);
    }
    for (const f of this.live.values()) {
      const far = Math.hypot(f.x - me.x, f.y - me.y, f.z - me.z), r = radius(f, now);
      near = Math.min(near, far);
      if (far > FAR) continue;
      const fade = Math.min(1, (f.until - now) / 1500, 0.3 + (now - f.at) / 400);
      for (const q of f.tongues) {
        if (q.d > r + 0.35) continue;
        // у самых глаз язык мал: стоя в огне, видно, куда бежать
        const room = Math.min(1, Math.max(0.12, (Math.hypot(q.x - eye.x, q.z - eye.z) - 0.5) / 1.6));
        // два языка на место, со сдвигом: пока один гаснет, другой растёт
        for (let j = 0; j < 2; j++) {
          const k = frac(this.time * q.sp + q.ph + j * 0.5), s = q.s * fade * room * Math.sin(Math.PI * k ** 0.6);
          if (s > 0.03) put(q.x + 0.09 * Math.sin(this.time * 5 + q.ph * 20), q.y + 0.1 + k * 0.85 * q.s * (0.4 + 0.6 * fade), q.z + 0.09 * Math.cos(this.time * 4 + q.ph * 30), s, 1.25, q.ph * 6, RAMP[Math.min(5, Math.floor((k + q.ph * 0.1) * 5.4))]);
        }
      }
      if (this.time) glow(f.x, f.y + 0.5, f.z, (1.6 + r * 1.7) * (1 + 0.06 * Math.sin(this.time * 11 + f.id)), fade);
    }
    for (const [m, c] of [[this.mesh, n], [this.halo, h]]) {
      m.count = c; m.visible = c > 0;
      if (c) { m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; }
    }
    fireSound(near < 30 ? 0.5 * (1 - near / 30) ** 1.5 : this.puffs.length > 8 ? 0.4 : 0);
  }
  harm(now) {
    if (!this.live.size) return;
    const list = [...this.live.values()], clear = (q, f) => sight(q, f, 0.5), me = this.world.me;
    const h = heat(list, this.player.pos, now, clear);
    if (h.n) this.hurt(h.n * HURT, h.by);
    const Q = this.bots();
    if (Q) for (const b of [...Q.list]) {
      if (b.hp <= 0 || b.gone || b.hidden) continue;
      const { n, by } = heat(list.filter((f) => f.by !== b.id), b.av.pos, now, clear), foe = n && (by === me ? Q.hero : Q.list.find((c) => c.id === by));
      if (foe) Q.wound(b, n * HURT, foe, true);
    }
    const mine = list.filter((f) => f.by === me);
    if (mine.length) for (const m of [this.spiders, this.beasts]) m?.blast((q) => heat(mine, q, now, clear).n * HURT);
  }
}
