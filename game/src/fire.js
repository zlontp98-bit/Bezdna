import * as T from '../vendor/three.min.js';
import * as B from './build/engine.js';
import { FIRES, heat, radius } from './build/fire.js';
import { groundAt, solidAt } from './solids.js';
import { sight } from './bots/fight.js';
import { LITE } from './shaders.js';
import { audible, fireSound } from './audio-engine.js';

// Огонь на экране: языки пламени, струя огнемёта, свечение и ожоги. Где горит и что сгорит, решает мир (build/fire.js).
// Топливо — пыль синих кристаллов, поэтому огонь синий и рассыпается светящимися пылинками.
// Для телефона всё пламя — одна сетка с копиями (один вызов отрисовки) и ещё одна для свечения, без источников света и картинок.
const MAX = LITE ? 420 : 900, HALOS = 16, FAR = 95, HURT = 0.5, GRAINS = LITE ? 3 : 5;
const TONGUE = 0, GRAIN = 1, CLOUD = 2, SMOKE = 3;
const frac = (x) => x - Math.floor(x);
const rand = (n) => frac(Math.sin(n * 91.7 + 3.1) * 43758.5);
const _m = new T.Matrix4(), _p = new T.Vector3(), _s = new T.Vector3(), _c = new T.Color(), _y = new T.Vector3(0, 1, 0);

// Плоские листки лицом к камере. a: место и размер; b: возраст 0..1, густота, свой номер 0..1, вид (+4 — фиолетовый)
function dust() {
  const g = new T.InstancedBufferGeometry(), q = new T.PlaneGeometry(2, 2);
  g.index = q.index; g.setAttribute('position', q.attributes.position);
  for (const n of ['a', 'b']) g.setAttribute(n, new T.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(T.DynamicDrawUsage));
  g.instanceCount = 0;
  return new T.Mesh(g, new T.ShaderMaterial({
    uniforms: { time: { value: 0 } }, transparent: true, depthWrite: false, side: T.DoubleSide,
    // цвет складывается со светом фона только отчасти: пламя видно и на ярком лугу, и в темноте
    blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor,
    vertexShader: `attribute vec4 a, b; varying vec2 q; varying vec4 v; varying float vio;
      void main() {
        q = position.xy; v = b; vio = step(3.5, b.w); v.w -= 4. * vio;
        vec4 e = viewMatrix * vec4(a.xyz, 1.);
        float s = a.w;
        // язык стоит вверх по миру, остальное смотрит на камеру; пылинка вдали не мельче точки экрана
        if (v.w < .5) e.xyz += vec3(q.x * s * .62, 0., 0.) + (viewMatrix * vec4(0., (q.y + 1.) * s, 0., 0.)).xyz;
        else { if (v.w < 1.5) s = clamp(s, -e.z * .0055, -e.z * .022); e.xy += q * s; }
        gl_Position = projectionMatrix * e;
      }`,
    fragmentShader: `uniform float time; varying vec2 q; varying vec4 v; varying float vio;
      float hash(vec2 p) { p = fract(p * vec2(.1031, .1130)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.); }
      vec3 ramp(float h) {
        vec3 c = mix(vec3(.90, .99, 1.), vec3(.36, .84, 1.), smoothstep(0., .28, h));
        c = mix(c, vec3(.11, .49, 1.), smoothstep(.22, .6, h));
        return mix(c, vec3(.20, .20, .86), smoothstep(.6, 1.05, h));
      }
      // пылинки внутри пламени: в каждой клетке своя, мерцает
      float grains(vec2 p) {
        vec2 c = floor(p), f = fract(p) - .5; float h = hash(c + floor(v.z * 60.));
        f += (vec2(h, fract(h * 17.)) - .5) * .5;
        return smoothstep(.26, .05, length(f)) * step(.45, h) * (.55 + .45 * sin(time * 9. + h * 40.));
      }
      void main() {
        float k = v.x, al, cover; vec3 c;
        if (v.w < .5) {
          float y = q.y * .5 + .5, x = q.x + y * (.24 * sin(y * 4.5 - time * 6. + v.z * 40.) + .1 * sin(y * 11. - time * 10. + v.z * 90.));
          float d = abs(x) / max(.02, .8 * pow(1. - y, .8) * smoothstep(-.12, .22, y));
          float body = smoothstep(1., .15, d) * smoothstep(0., .1, y) * (1. - .55 * y);
          float g = grains(vec2(x * 4.5, y * 9. - time * 2.2));
          c = ramp(y * .75 + d * .38 + k * .3 - .12) + g * vec3(.45, .4, .2);
          al = body * (.72 + .6 * g); cover = .62;
        } else if (v.w < 1.5) {
          float d = length(q);
          c = ramp(k * .75); al = smoothstep(.42, .12, d) + .3 * (1. - smoothstep(.1, 1., d)); cover = .4;
        } else {
          float d = length(q + .14 * vec2(sin(q.y * 4. + v.z * 30.), cos(q.x * 4. + v.z * 50.)));
          float g = grains(q * 4. + v.z * 9.), soft = 1. - smoothstep(.1, .95, d);
          if (v.w < 2.5) { c = ramp(k + d * .35 - .08) + g * vec3(.4, .4, .2); al = soft * (.62 + .6 * g); cover = .55; }
          else { c = vec3(.21, .30, .52) + g * vec3(.3, .6, .9); al = soft * (.55 + .5 * g); cover = .9; }
        }
        c = mix(c, vec3(c.g * 1.05 + .08, c.r, c.b), vio);
        al = min(1., al * v.y);
        if (al < .008) discard;
        gl_FragColor = vec4(min(c, 1.25) * al, al * cover);
      }`,
  }));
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
      if (p.t === 'arch' && Math.abs(u) < B.ARCH_W / 2 && h < B.ARCH_H) continue;   // проход или железные ворота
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
    this.mesh = dust();
    this.halo = new T.InstancedMesh(new T.PlaneGeometry(1, 1), basic({ map: haloTexture(), transparent: true, depthWrite: false, blending: T.AdditiveBlending }), HALOS);
    this.halo.setColorAt(0, _c.setRGB(1, 1, 1)); this.halo.count = 0; this.halo.renderOrder = 1; this.mesh.renderOrder = 2;
    for (const m of [this.mesh, this.halo]) { m.frustumCulled = false; m.visible = false; scene.add(m); }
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
    if (this.puffs.length > MAX / 5) this.puffs.shift();
    const n = ++this.nPuff, k = 0.11 * speed, v = new T.Vector3().copy(dir).multiplyScalar(speed);
    v.x += (rand(n) - 0.5) * k; v.y += (rand(n + 0.3) - 0.4) * k; v.z += (rand(n + 0.6) - 0.5) * k;
    this.puffs.push({ p: new T.Vector3().copy(from), v, t: 0, life: Math.max(0.08, Math.min(0.55, way / speed)), size, ph: rand(n + 0.9) });
  }
  // струя чужого огнемёта: сообщение приходит раз в 0.4 с, между ними она льётся дальше
  jet(o, d, way) { this.jets.push({ o, d, way, t: 0.42 }); }
  // фиолетовые искры кристального автомата: вспышка у дула и попадание
  spark(o, dir, n, size) { for (; n > 0; n--) { this.puff(o, dir, 0.5, 4, size); const q = this.puffs.at(-1); if (q) q.vio = 4; } }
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
    const { a: A, b: B4 } = this.mesh.geometry.attributes;
    this.mesh.material.uniforms.time.value = this.time % 600;
    const put = (x, y, z, s, k, thick, seed, kind) => {
      if (n >= MAX || thick < 0.02) return;
      A.setXYZW(n, x, y, z, s); B4.setXYZW(n++, k, thick, seed, kind);
    };
    const glow = (x, y, z, s, k) => {
      if (h >= HALOS) return;
      _m.compose(_p.set(x, y, z), this.camera.quaternion, _s.set(s, s, s));
      this.halo.setMatrixAt(h, _m); this.halo.setColorAt(h++, _c.setRGB(0.03 * k, 0.2 * k, 0.6 * k));
    };
    for (const q of this.puffs) {
      // размер и цвет — от пройденного пути: белое только у раструба, даже если стена вплотную
      const k = q.t / q.life, way = Math.min(1, q.size < 1 ? k : q.t / 0.55), s = q.size * (q.vio ? 0.75 - 0.3 * k : 0.1 + 0.62 * way), out = Math.min(1, (1 - k) * 4);
      put(q.p.x, q.p.y, q.p.z, s, way * 0.8, out * (0.95 - 0.35 * way), q.ph, CLOUD + (q.vio || 0));
      for (let j = 0; j < 2; j++) {
        const a = (q.ph + j * 0.37) * 40, w = s * (0.7 + 0.6 * rand(q.ph + j));
        put(q.p.x + Math.cos(a) * w, q.p.y + Math.sin(a * 1.7) * w, q.p.z + Math.sin(a) * w, 0.03 + 0.03 * rand(q.ph * 3 + j), way * 0.6, out, q.ph, GRAIN + (q.vio || 0));
      }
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
          const k = frac(this.time * q.sp * 0.7 + q.ph + j * 0.5), up = Math.sin(Math.PI * k ** 0.7), s = q.s * fade * room;
          put(q.x + (j - 0.5) * 0.2 * q.s, q.y - 0.08 + k * 0.25 * s, q.z + (0.5 - j) * 0.16 * q.s, s * (f.kind === 'molotov' ? 0.62 : 0.5) * (1 + up), k, up * (0.35 + 0.65 * room), frac(q.ph + j * 0.31), TONGUE);
        }
        // пылинки взлетают, кружась, и гаснут
        for (let j = far > 35 ? GRAINS - 1 : 0; j < GRAINS; j++) {
          const z = q.ph * 9 + j * 3.7, k = frac(this.time * (0.35 + 0.3 * rand(z)) + rand(z + 1)), a = z * 5 + this.time * 1.6 + k * 3, w = 0.12 + 0.4 * k;
          put(q.x + Math.cos(a) * w, q.y + 0.1 + k * (1.2 + rand(z + 2)) * q.s * 1.3, q.z + Math.sin(a) * w, 0.032 + 0.045 * rand(z + 3), k, fade * room * Math.min(1, k * 8) * (1 - k) * 1.5, rand(z), GRAIN);
        }
      }
      // дым: редкая синеватая пыль над пятном
      if (far < 50) for (let j = 0; j < (f.kind === 'molotov' ? 4 : f.kind === 'bolt' ? 1 : 0); j++) {
        const k = frac(this.time * 0.22 + j * 0.27 + rand(f.id)), a = j * 2.1 + f.id;
        put(f.x + Math.cos(a) * r * 0.4 + 0.4 * k, f.y + 0.9 + k * 2.2, f.z + Math.sin(a) * r * 0.4, (0.35 + 0.6 * k) * (0.6 + 0.2 * r), k, fade * 0.42 * Math.sin(Math.PI * k) * Math.min(1, far / 4), rand(f.id + j), SMOKE);
      }
      if (this.time) glow(f.x, f.y + 0.5, f.z, (1.6 + r * 1.7) * (1 + 0.06 * Math.sin(this.time * 11 + f.id)), fade * Math.min(1, Math.max(0.1, (far - 1) / 4)));
    }
    this.mesh.geometry.instanceCount = n; this.mesh.visible = n > 0;
    if (n) for (const x of [A, B4]) { x.clearUpdateRanges(); x.addUpdateRange(0, n * 4); x.needsUpdate = true; }
    this.halo.count = h; this.halo.visible = h > 0;
    if (h) { this.halo.instanceMatrix.needsUpdate = true; this.halo.instanceColor.needsUpdate = true; }
    if (audible()) fireSound(near < 30 ? 0.5 * (1 - near / 30) ** 1.5 : this.puffs.length > 8 && !this.puffs[0].vio ? 0.4 : 0);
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
