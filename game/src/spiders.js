import * as THREE from '../vendor/three.min.js';
import { mulberry32, SEED } from './noise.js';
import { caveSample, inDeadlyFog } from './cave.js';
import { SWING } from './player.js';
import { ITEMS } from './inventory.js';
import { objId, idRand, RULES } from './world.js';
import { weapon } from './bots/fight.js';
import { spiderMesh, threadMesh, cocoonGeo, cocoonMaterial, webMaterial, clumpGeo, WebBuf, LEGS, FEMUR, TIBIA } from './spider-view.js';
import { Pickups } from './pickups.js';
import { sfx } from './sound.js';

// Кристальные пауки: бродят по пещере после озера, живут толпой в трёх гнёздах (minegen/nest-rooms.js)
// и подстерегают на потолке. Ползают по нулю поля пещеры: пол, стена и свод для них одно и то же.
// Засада: паук бросает нить, подтягивает героя к себе и мотает в кокон. Частые нажатия рвут кокон.
const { hypot, sin, cos, atan2, min, max, PI, exp, abs, sqrt } = Math;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const SPIDER = {
  hp: 55, bite: 20, see: 11, seeSneak: 5, lose: 24, walk: 1.1, run: 4.7, reach: 1.75, windup: 0.5, rest: 1.5,
  crowd: 2,                          // столько кусают сразу, остальные кружат рядом
  cast: 0.75, under: 1.7, dodge: 1.25,   // нить летит столько секунд; в этом круге под пауком он её бросает; сдвинулся дальше dodge — промах
  pull: 2.6, lift: 6,                // скорость подъёма и на сколько метров поднимает (падение до 8 м безвредно)
  taps: 8, wrap: 5, hold: 10, tick: 3, every: 1.7,   // нажатий до свободы; кокон готов за wrap с; через hold рвётся сам; урон раз в every с
};
// Гнездо: сколько пауков и сколько комков паутины. Первый паук в гнезде самый крупный
const NEST = { n1: [6, 9], n2: [7, 10], n3: [8, 11] };
// Одиночки вне гнёзд: «потолок» — засада, «пол» — бродят. Точки у осей ходов, место уточняется по полю
export const LONERS = [
  ['up', 98, -196, -137], ['up', 43, -204, -213], ['up', -133, -205, -122], ['up', 113, -227, -219], ['up', 40, -229, -262], ['up', -170, -199, -129], ['up', -90, -232, -242],
  ['down', 84, -200, -194], ['down', -152, -197, -100], ['down', 30, -230, -262], ['down', -20, -231, -250], ['down', -104, -208, -150], ['down', 55, -204, -209],
];

// ---------- поверхность ----------
const _g = V(), _t = V(), _h = V(), _x = V(), _w = V(), _m = new THREE.Matrix4(), _sc = V();
function gradient(p, out, e = 0.7) {
  out.set(caveSample(p.x + e, p.y, p.z) - caveSample(p.x - e, p.y, p.z), caveSample(p.x, p.y + e, p.z) - caveSample(p.x, p.y - e, p.z), caveSample(p.x, p.y, p.z + e) - caveSample(p.x, p.y, p.z - e));
  const l = out.length();
  if (l > 1e-4) out.divideScalar(l);
  return l / (2 * e);
}
// посадить точку на камень; false — камня рядом нет
function stick(p, n, times = 2) {
  for (let k = 0; k < times; k++) {
    const d = caveSample(p.x, p.y, p.z), l = gradient(p, n);
    if (l < 0.03 || d > 1.6) return false;
    p.addScaledVector(n, max(-0.5, min(0.5, -d / l)));
  }
  return true;
}
// шагом 0.3 м по направлению до камня; null — дальше lim пусто
function ray(o, d, lim) {
  if (caveSample(o.x, o.y, o.z) <= 0) return null;
  for (let s = 0.3; s <= lim; s += 0.3) if (caveSample(o.x + d.x * s, o.y + d.y * s, o.z + d.z * s) <= 0) {
    let lo = s - 0.3, hi = s;
    for (let k = 0; k < 6; k++) { const q = (lo + hi) / 2; if (caveSample(o.x + d.x * q, o.y + d.y * q, o.z + d.z * q) > 0) lo = q; else hi = q; }
    return lo;
  }
  return null;
}
const DOWN = V(0, -1, 0), UP = V(0, 1, 0);
const at = (o, d, s) => V(o.x + d.x * s, o.y + d.y * s, o.z + d.z * s);

export class Spiders {
  constructor({ scene, player, inv, world, toast, vitals, nests, deep, bots = () => null }) {
    Object.assign(this, { scene, player, inv, world, toast, vitals, nests, deep, bots });
    this.list = []; this.webs = []; this.prey = []; this.near = []; this.cd = 0; this.blow = null; this.target = null; this.hold = null; this.ready = false; this.bits = [];
    this.fx = document.createElement('div'); this.fx.id = 'webFx';
    const css = document.createElement('style');
    css.textContent = `#webFx{position:fixed;inset:0;pointer-events:none;opacity:0;background:radial-gradient(ellipse 62% 66% at center,#0000 40%,#cfdcf0b0 100%)}#webFx svg{position:absolute;inset:0;width:100%;height:100%}`;
    document.head.appendChild(css);
    const rnd = mulberry32(77); let d = '';
    for (let i = 0; i < 46; i++) { const a = rnd() * 6.28, b = a + 0.5 + rnd() * 1.5, r = 38 + rnd() * 34, q = 30 + rnd() * 16; d += `M${50 + cos(a) * r} ${50 + sin(a) * r}Q${50 + cos((a + b) / 2) * q} ${50 + sin((a + b) / 2) * q} ${50 + cos(b) * r} ${50 + sin(b) * r}`; }
    this.fx.innerHTML = `<svg viewBox="0 0 100 100" preserveAspectRatio="none"><path d="${d}" fill="none" stroke="#eef4ff" stroke-opacity=".75" stroke-width=".45" vector-effect="non-scaling-stroke" style="stroke-width:2.2px"/></svg>`;
    const fade = document.getElementById('fade'); fade.parentNode.insertBefore(this.fx, fade);
  }

  // ---------- расстановка: один раз, когда поле пещеры готово ----------
  // порциями: целиком — рывок на десятую долю секунды посреди игры (пещера достраивается, когда игрок уже в мире)
  build(ms = Infinity) {
    this.job ||= this.assemble();
    for (const end = performance.now() + ms; ;) {
      if (this.job.next().done) { this.job = null; this.ready = true; return true; }
      if (performance.now() >= end) return false;
    }
  }
  *assemble() {
    this.thread = threadMesh(); this.thread2 = threadMesh();
    this.cocoon = new THREE.Mesh(cocoonGeo(), cocoonMaterial());
    this.cocoon.visible = false; this.cocoon.layers.set(1); this.cocoon.renderOrder = 2;
    this.gem = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1, 0), new THREE.MeshBasicMaterial({ color: 0x8fa4ff }), 40);
    this.gem.frustumCulled = false; this.gem.visible = false; this.gem.layers.set(1);
    this.scene.add(this.thread, this.thread2, this.cocoon, this.gem);
    const clumps = [], lights = [];
    for (const q of this.nests) yield* this.nest(q, clumps, lights);
    for (let i = 0; i < LONERS.length; i++) { const [kind, x, y, z] = LONERS[i]; this.loner(kind, V(x, y, z), i, clumps); yield; }
    this.deep.extraLights = (this.deep.extraLights || []).concat(lights);
    this.clumps = new Pickups(this.scene, 'web', clumps, clumpGeo(), this.player, this.inv, this.world, this.toast);
    this.clumps.mesh.layers.set(1); this.clumps.mesh.renderOrder = 1;
    const killed = this.world.snapshot().killed || {};
    for (const s of this.list) if (killed[s.id]) { s.state = 'gone'; s.at = killed[s.id]; s.mesh.visible = false; }
    this.world.on((ev) => {
      if (ev.type !== 'hunted' || ev.kind !== 'spider') return;
      const s = this.list.find((q) => q.id === ev.id);
      if (!s) return;
      this.die(s, ev.at);
      if (ev.by !== this.world.me || ev.bot || !ev.reward) return;   // убил бот — добыча у него
      const { got } = this.inv.collect(ev.reward);
      this.toast(Object.entries(got).map(([id, n]) => `+${n} ${ITEMS[id].icon} ${ITEMS[id].name}`).join('  ') || 'Рюкзак полон');
    });
  }
  add(id, p, up, size, extra) {
    const mesh = spiderMesh(idRand(id) < 0.5); this.scene.add(mesh);
    const u = mesh.material.uniforms, s = {
      id, mesh, u, p: p.clone(), home: p.clone(), up, n: up ? V(0, -1, 0) : V(0, 1, 0), h: V(1, 0, 0), size, max: SPIDER.hp * size * size, state: up ? 'lurk' : 'walk', t: idRand(id) * 5, speed: 0,
      goal: p.clone(), goalT: 0, wait: 0, hit: 0, k: 1, rear: 0, vy: 0, cool: 0, rnd: mulberry32(Math.floor(idRand(id) * 1e9)), feet: LEGS.map(() => ({ p: V(), from: V(), to: V(), k: 1 })), nest: null, prey: null, ...extra,
    };
    // каким паука видят боты (bots/fight.js): дерутся с ним и убегают, как от любого врага
    s.foe = { name: 'кристальный паук', av: { pos: s.p }, get hp() { return s.state === 'hold' ? 0 : s.hp; }, get gone() { return s.state === 'gone' || s.state === 'lurk'; }, get lunging() { return s.state === 'strike' && !s.landed; }, hidden: false, spider: (dmg, bot) => this.strike(s, dmg, bot) };
    s.hp = s.max;
    stick(s.p, s.n, 6); s.home.copy(s.p);
    this.face(s, V(s.rnd() - 0.5, 0, s.rnd() - 0.5), 1); this.plant(s);
    this.list.push(s);
    return s;
  }
  webMesh(B, c) {
    const m = new THREE.Mesh(B.geo(), webMaterial());
    m.geometry.computeBoundingSphere(); m.layers.set(1); m.matrixAutoUpdate = false; m.renderOrder = 1; m.visible = false;
    this.scene.add(m); this.webs.push({ m, c, r: m.geometry.boundingSphere.radius });
  }
  // сеть поперёк угла: из точки o в плоскости с нормалью n лучи до камня
  net(B, o, n, rnd, lim = 3.6, need = 5) {
    const x = V(-n.z, 0, n.x); if (x.lengthSq() < 0.01) x.set(1, 0, 0); x.normalize();
    const y = n.clone().cross(x), K = 9, a0 = rnd() * PI, ends = [];
    for (let k = 0; k < K; k++) {
      const a = a0 + (k + (rnd() - 0.5) * 0.5) / K * PI * 2, d = x.clone().multiplyScalar(cos(a)).addScaledVector(y, sin(a)), s = ray(o, d, lim);
      if (s !== null && s > 0.4) ends.push(at(o, d, s + 0.12));
    }
    if (ends.length < need) return false;
    B.sheet(o, ends, n);
    return true;
  }
  *nest(q, clumps, lights) {
    const rnd = mulberry32(SEED ^ (q.c[0] * 131 | 0)), c = V(...q.c), B = new WebBuf(), [count, nWeb] = NEST[q.id];
    const hug = (p) => { const n = V(); stick(p, n, 3); return n; };
    const spot = (k = 1) => { const a = rnd() * PI * 2, r = q.r * sqrt(rnd()) * k; return V(c.x + cos(a) * r, c.y + 1.6, c.z + sin(a) * r); };
    const drop = (o) => { const s = ray(o, DOWN, 6); return s === null ? null : at(o, DOWN, s); };
    let made = 0;
    for (let k = 0; k < 90 && made < 13; k++) {
      const o = spot(0.95); o.y = c.y + 1 + rnd() * q.h * 0.75;
      const a = rnd() * PI * 2;
      if (this.net(B, o, V(cos(a), (rnd() - 0.5) * 1.1, sin(a)).normalize(), rnd, 3.4, 5)) made++;
      yield;
    }
    // лаз: рваная сеть под сводом, чтобы снизу можно было пройти
    const lane = (t, h) => V(q.a[0] + q.ux * q.L * t - q.uz * 1.3 * sin(t * PI * 2), q.a[1] + h, q.a[2] + q.uz * q.L * t + q.ux * 1.3 * sin(t * PI * 2));
    for (let k = 0, n = 0; k < 40 && n < 4; k++) {
      const o = lane(0.16 + rnd() * 0.32, 1.4), s = ray(o, UP, 8);
      if (s !== null && s > 1.7) { o.y += s - 0.55 - rnd() * 0.4; if (this.net(B, o, V(q.ux + (rnd() - 0.5) * 0.7, 0.4 * (rnd() - 0.3), q.uz).normalize(), rnd, 3.2, 4)) n++; }
      yield;
    }
    // у входа паутина на стенах и полу: гнездо видно ещё из хода
    for (let k = 0; k < 9; k++) {
      const o = lane(0.1 + rnd() * 0.3, 1.2), a = rnd() * PI * 2, d = k < 3 ? DOWN : V(-q.uz * cos(a), abs(sin(a)), q.ux * cos(a)), s = ray(o, d, 7);
      if (s !== null) { const p = at(o, d, s), n = hug(p); B.patch(p, n, 0.9 + rnd() * 0.9, hug, rnd); }
      yield;
    }
    { const p = lane(0.2, 2.2); lights.push({ x: p.x, y: p.y, z: p.z, r: 5, k: 0.35, col: [0.5, 0.42, 1] }); }
    for (let k = 0; k < 7; k++) { const p = drop(spot(0.8)); if (p) { const n = hug(p); B.patch(p, n, 1.3 + rnd() * 1.2, hug, rnd); } yield; }
    for (let k = 0; k < 8; k++) {
      const o = V(c.x, c.y + 1 + rnd() * 3, c.z), a = rnd() * PI * 2, d = V(cos(a), rnd() * 0.5, sin(a)).normalize(), s = ray(o, d, 14);
      if (s !== null) { const p = at(o, d, s), n = hug(p); B.patch(p, n, 1 + rnd() * 1.2, hug, rnd); }
      yield;
    }
    // добыча пауков: коконы на нитях под сводом
    for (let k = 0, n = 0; k < 14 && n < 3; k++) {
      const o = spot(0.7), s = ray(o, UP, 10);
      if (s === null || s < 1.6) continue;
      const top = at(o, UP, s + 0.1), y = c.y + 1.9 + rnd() * 0.8, sc = 0.62 + rnd() * 0.3;
      if (top.y - y < sc * 1.8 + 0.3) continue;
      B.add(cocoonGeo(), new THREE.Matrix4().compose(V(o.x, y, o.z), new THREE.Quaternion().setFromAxisAngle(UP, rnd() * 6), V(sc, sc, sc)));
      B.strand(V(o.x, y + sc * 1.75, o.z), top, 0.02); n++;
    }
    this.webMesh(B, c);
    yield;
    for (let k = 0, n = 0; k < 120 && n < nWeb; k++) {
      const o = spot(1.05), g = drop(o); if (!g) continue;
      let p = g;
      if (rnd() < 0.55) { const a = rnd() * PI * 2, d = V(cos(a), 0, sin(a)), w = V(g.x, g.y + 0.5 + rnd() * 0.7, g.z), s = ray(w, d, 5); if (s !== null) p = at(w, d, s); }
      if (this.clump(clumps, p, g.y, rnd)) n++;
      if (k % 8 === 0) yield;
    }
    lights.push({ x: c.x, y: c.y + q.h * 0.55, z: c.z, r: q.r * 1.25, k: 0.85, col: [0.42, 0.42, 1] });
    for (let i = 0, k = 0; i < count && k < 200; k++) {
      const o = spot(0.9); if (caveSample(o.x, o.y, o.z) < 0.4) continue;
      const up = i % 3 === 1, a = rnd() * PI * 2, d = up ? UP : i % 3 === 2 ? V(cos(a), 0.15, sin(a)) : DOWN, s = ray(o, d, 14);
      if (s === null) continue;
      const p = at(o, d, s);
      if (this.list.some((e) => e.p.distanceTo(p) < 2)) continue;
      this.add(`spider:${q.id}:${i}`, p, up, i ? 0.78 + rnd() * 0.24 : 1.3, { nest: q, wake: 0 }); i++;
      yield;
    }
  }
  clump(out, p, floor, rnd) {
    const n = V(); if (!stick(p, n, 3)) return false;
    if (p.y > floor + 1.3 || n.y < -0.1 || out.some((q) => hypot(q.x - p.x, q.y - p.y, q.z - p.z) < 1.5)) return false;
    const s = 0.8 + rnd() * 0.45, turn = new THREE.Quaternion().setFromAxisAngle(UP, rnd() * PI * 2);
    out.push({ x: p.x, y: min(p.y, floor + 1), z: p.z, s, rot: 0, m: new THREE.Matrix4().compose(p.clone().addScaledVector(n, 0.02), new THREE.Quaternion().setFromUnitVectors(UP, n).multiply(turn), V(s, s, s)) });
    return true;
  }
  loner(kind, o, i, clumps) {
    const rnd = mulberry32(SEED ^ (i * 7919 + 5));
    let best = null;
    for (let k = 0; k < 90; k++) {
      const p = V(o.x + (rnd() - 0.5) * k * 0.2, o.y, o.z + (rnd() - 0.5) * k * 0.2);
      for (let j = 0; j < 30 && caveSample(p.x, p.y, p.z) < 0.5; j++) p.y += 0.3;
      const f = ray(p, DOWN, 12), t = ray(p, UP, 14);
      if (f === null || t === null || inDeadlyFog(p)) continue;
      const floor = at(p, DOWN, f), roof = at(p, UP, t), H = roof.y - floor.y;
      if (kind === 'down') { if (H < 3) continue; this.add('spider:l:' + (i + 1), floor, false, 0.95 + rnd() * 0.2, {}); return; }
      // место для засады: свод пониже, под ним ровный пол
      const flat = [0, 1, 2, 3].every((q) => { const e = V(floor.x + cos(q * PI / 2) * 1.2, floor.y + 1.4, floor.z + sin(q * PI / 2) * 1.2), s = ray(e, DOWN, 3); return s !== null && abs(s - 1.4) < 0.9; });
      if (H < 5.2 || H > 13.5 || !flat || (best && best.H <= H)) continue;
      best = { H, floor, roof };
    }
    if (best) {
      const { floor, roof } = best;
      this.add('spider:l:' + (i + 1), roof, true, 1.05 + rnd() * 0.15, {});
      // приметы засады: сеть под сводом и комок паутины у стены
      const B = new WebBuf();
      for (let j = 0, n = 0; j < 40 && n < 3; j++) { const a = rnd() * PI * 2, r = 1 + rnd() * 5, c = V(roof.x + cos(a) * r, roof.y - 0.6 - rnd() * 2.6, roof.z + sin(a) * r); if (this.net(B, c, V(cos(a), 0.6 * (rnd() - 0.3), sin(a)).normalize(), rnd, 4, 4)) n++; }
      if (B.i.length) this.webMesh(B, roof);
      for (let j = 0; j < 12; j++) { const a = rnd() * PI * 2, w = V(floor.x, floor.y + 0.7, floor.z), s = ray(w, V(cos(a), 0, sin(a)), 9); if (s !== null && s > 2) { const c = at(w, V(cos(a), 0, sin(a)), s), g = ray(at(w, V(cos(a), 0, sin(a)), s - 0.4), DOWN, 3); if (g !== null && this.clump(clumps, c, c.y - g, rnd)) break; } }
    }
  }

  // ---------- движение ----------
  face(s, dir, k) {
    _t.copy(dir).addScaledVector(s.n, -dir.dot(s.n));
    if (_t.lengthSq() < 1e-4) return false;
    _t.normalize();
    if (s.h.dot(_t) < -0.95) _t.addScaledVector(_x.crossVectors(s.n, s.h), 0.5).normalize();
    s.h.lerp(_t, k); s.h.addScaledVector(s.n, -s.h.dot(s.n));
    if (s.h.lengthSq() < 1e-5) s.h.copy(_t);
    s.h.normalize();
    return true;
  }
  crawl(s, goal, speed, dt) {
    s.speed += (speed - s.speed) * min(1, dt * 7);
    _w.subVectors(goal, s.p);
    if (speed > 0) this.face(s, _w, min(1, dt * 6));
    if (s.speed > 0.03) {
      s.p.addScaledVector(s.h, s.speed * dt);
      // не лезем друг на друга
      for (const o of this.near) if (o !== s && o.hp > 0) { const d = s.p.distanceTo(o.p), m = 0.75 * (s.size + o.size); if (d < m && d > 0.01) s.p.addScaledVector(_x.subVectors(s.p, o.p), (m - d) / d * min(1, dt * 6)); }
    }
    _g.copy(s.n);
    if (!stick(s.p, _g, 1)) { s.air ||= 'fall'; s.vy = 0; return; }
    s.n.lerp(_g, min(1, dt * 9)).normalize(); this.face(s, s.h, 1);
  }
  // в воздухе: падает сам или спускается на нити
  fall(s, dt) {
    if (s.air === 'thread') s.vy = -5.5; else s.vy = max(-14, s.vy - 18 * dt);
    s.n.lerp(UP, min(1, dt * 6)).normalize(); this.face(s, s.h, 1);
    s.p.y += s.vy * dt;
    if (caveSample(s.p.x, s.p.y - 0.1, s.p.z) <= 0) { s.air = null; s.vy = 0; s.speed = 0; _g.copy(UP); stick(s.p, _g, 4); this.noise(s, 'land', 0.4); } else if (s.p.y < s.home.y - 60) { s.air = null; s.p.copy(s.home); stick(s.p, s.n, 3); }
  }
  noise(s, name, v = 1) { sfx(name, v * max(0, 1 - s.p.distanceTo(this.player.pos) / 22)); }

  // ступни стоят на камне и переступают по очереди, через одну
  plant(s) {
    LEGS.forEach((L, i) => { const f = s.feet[i]; this.rest(s, L, f.p); f.k = 1; });
  }
  rest(s, L, out) {
    _x.crossVectors(s.n, s.h);
    out.copy(s.p).addScaledVector(_x, L.foot.x * s.size).addScaledVector(s.h, L.foot.z * s.size);
    const n = V(); if (!stick(out, n, 2) || out.distanceTo(s.p) > 2.4 * s.size) out.copy(s.p).addScaledVector(_x, L.foot.x * s.size * 0.9).addScaledVector(s.h, L.foot.z * s.size * 0.9);
  }
  legs(s, dt) {
    const lift = [0, 0];
    s.feet.forEach((f, i) => { if (f.k < 1) lift[(i + (i > 3 ? 1 : 0)) % 2]++; });
    const free = s.air || s.state === 'die' || s === this.hold?.s;
    for (let i = 0; i < 8; i++) {
      const f = s.feet[i], L = LEGS[i], g = (i + (i > 3 ? 1 : 0)) % 2;
      if (free || (s.rear > 0.05 && i % 4 === 0)) {
        // висит на нити, лежит на спине или замахнулся передними ногами
        _x.crossVectors(s.n, s.h);
        const w = free ? 0.62 : 0.75, wave = sin(this.time * (s === this.hold?.s ? 11 : 5) + i * 2.1) * 0.12, y = free ? (i % 4 === 0 ? 0.55 : 0.1) + wave : 0.7 + s.rear * 0.9;
        _t.copy(s.p).addScaledVector(_x, L.foot.x * w * s.size).addScaledVector(s.h, (free ? L.foot.z * 0.6 : 1.35) * s.size).addScaledVector(s.n, y * s.size);
        f.p.lerp(_t, min(1, dt * 14)); f.k = 1; f.loose = true;
        continue;
      }
      if (f.k < 1) {
        f.k = min(1, f.k + dt / (s.speed > 2 ? 0.1 : 0.2));
        f.p.lerpVectors(f.from, f.to, f.k).addScaledVector(s.n, sin(f.k * PI) * 0.24 * s.size);
        continue;
      }
      this.rest(s, L, _h); _h.addScaledVector(s.h, min(0.45, s.speed * 0.1));
      const d = _h.distanceTo(f.p);
      if (d > 3) { f.p.copy(_h); continue; }
      if ((d > 0.5 * s.size || f.loose) && !lift[1 - g]) { f.from.copy(f.p); f.to.copy(_h); f.k = 0; f.loose = false; lift[g]++; }
    }
  }
  pose(s, dt) {
    this.legs(s, dt);
    const u = s.u, bob = s.air ? 0 : sin(this.time * 2 + s.t) * 0.02 + sin(this.time * 17) * 0.02 * min(1, s.speed / 3), high = (0.5 + bob + s.rear * 0.2) * s.size * (s.state === 'die' ? 0.35 : 1);
    _w.copy(s.p).addScaledVector(s.n, high);
    // замах: грудь вверх
    _h.copy(s.h).addScaledVector(s.n, s.rear * 0.55).normalize(); _t.copy(s.n).addScaledVector(s.h, -s.rear * 0.55).normalize();
    _x.crossVectors(_t, _h);
    _m.makeBasis(_x, _t, _h).scale(_sc.setScalar(s.size)).setPosition(_w);
    s.mesh.matrix.copy(_m); s.mesh.matrixWorldNeedsUpdate = true;
    for (let i = 0; i < 8; i++) {
      const hip = u.uHp.value[i].copy(LEGS[i].hip).applyMatrix4(_m).sub(_w), ft = u.uFt.value[i].subVectors(s.feet[i].p, _w);
      const a = FEMUR * s.size, b = TIBIA * s.size, d = _g.subVectors(ft, hip), l = max(0.05, d.length()); d.divideScalar(l);
      if (l > (a + b) * 0.98) ft.copy(hip).addScaledVector(d, (a + b) * 0.98);
      const L = min(l, (a + b) * 0.98), x = (a * a - b * b + L * L) / (2 * L), y = sqrt(max(0, a * a - x * x));
      const bend = _sc.copy(s.n).addScaledVector(d, -s.n.dot(d)); if (bend.lengthSq() < 1e-3) bend.copy(s.h); bend.normalize();
      u.uKn.value[i].copy(hip).addScaledVector(d, max(-a, min(a, x))).addScaledVector(bend, y);
    }
    u.uUp.value.copy(s.n); u.uSize.value = s.size; u.uHit.value = s.hit; u.uK.value = s.k;
    u.uRage.value += ((s.state === 'chase' || s.state === 'strike' || s.state === 'cast' ? 1 : 0) - u.uRage.value) * min(1, dt * 5);
    u.uBack.value = -0.12 + s.rear * 0.4 + sin(this.time * 3 + s.t) * 0.03;
  }

  // ---------- ум ----------
  wake(s) {
    if (s.hp <= 0 || s.state === 'chase' || s.state === 'strike' || s === this.hold?.s) return;
    if (s.n.y < -0.4 && !s.air) { s.air = 'thread'; s.from = s.p.clone(); }
    s.state = 'chase'; s.t = 0; s.cool = 0.4 + s.rnd() * 0.6;
    if (s.prey?.bot && s.prey.av.pos.distanceTo(s.p) < 12) this.bots().react(s.prey.bot, s.foe);
    this.noise(s, 'crystal', 0.8);
  }
  // кого паук видит ближе всех: героя или бота, который идёт рядом
  choose(s) {
    let best = null, near = 1e9;
    for (const q of this.prey) { const d = q.av.pos.distanceTo(s.p) - (q === s.prey ? 2 : 0); if (d < near) { near = d; best = q; } }
    return best;
  }
  think(s, dt, prey, rank) {
    const active = !!prey, av = prey ? prey.av : this.player, bot = prey?.bot, p = av.pos, dx = p.x - s.p.x, dz = p.z - s.p.z, flat = hypot(dx, dz), d = hypot(dx, p.y + 0.4 - s.p.y, dz);
    s.t += dt; s.cool = max(0, s.cool - dt);
    if (s.air) { this.fall(s, dt); return; }
    const see = av.sneaking ? SPIDER.seeSneak : SPIDER.see;
    const clear = () => { const n = Math.ceil(d / 0.6); for (let i = 1; i < n; i++) { const k = i / n; if (caveSample(s.p.x + s.n.x * 0.5 + (dx - s.n.x * 0.5) * k, s.p.y + s.n.y * 0.5 + (p.y + 1 - s.p.y - s.n.y * 0.5) * k, s.p.z + s.n.z * 0.5 + (dz - s.n.z * 0.5) * k) < 0) return false; } return true; };
    if (s.state === 'lurk') {
      s.speed = 0; this.crawl(s, s.p, 0, dt);
      if (!active || this.hold || s.cool) return;
      const pl = av, drop = s.p.y - p.y;
      if (flat < SPIDER.under && drop > 3.4 && drop < 16 && pl.grounded && !pl.ride && !pl.down && this.list.every((o) => o.state !== 'cast') && clear()) { s.state = 'cast'; s.t = 0; s.aim = V(p.x, p.y + 1.1, p.z); this.noise(s, 'brush', 1.4); }
      return;
    }
    if (s.state === 'cast') {
      this.crawl(s, s.p, 0, dt);
      // нить чуть ведёт за героем: уйти можно, если не стоять
      s.aim.x += (p.x - s.aim.x) * min(1, dt * 1.3); s.aim.z += (p.z - s.aim.z) * min(1, dt * 1.3); s.aim.y = p.y + 1.1;
      if (s.t < SPIDER.cast) return;
      if (active && !this.hold && !av.ride && hypot(s.aim.x - p.x, s.aim.z - p.z) < SPIDER.dodge) this.grab(s, prey);
      else { s.state = 'lurk'; s.cool = 0.8; if (active && flat < 6) this.wake(s); }
      return;
    }
    if (s.state === 'walk') {
      if (active && d < see && (d < 4 || clear())) { this.wake(s); return; }
      // спокойный паук: прошёл немного, постоял
      if (s.goalT > 0) { s.goalT -= dt; this.crawl(s, s.goal, s.p.distanceTo(s.goal) < 0.6 ? 0 : SPIDER.walk, dt); if (s.goalT <= 0) s.wait = 1 + s.rnd() * 4; } else {
        s.wait -= dt; this.crawl(s, s.p, 0, dt);
        if (s.wait <= 0) { s.goal.set(s.home.x + (s.rnd() - 0.5) * 9, s.home.y + (s.rnd() - 0.5) * 3, s.home.z + (s.rnd() - 0.5) * 9); s.goalT = 3 + s.rnd() * 4; }
      }
      return;
    }
    if (s.state === 'back') {
      if (active && d < see * 0.7) { this.wake(s); return; }
      if (s.up && flat > 14) {   // к своду — по нити
        s.p.y += 3 * dt; s.n.lerp(UP, 1); s.climb = true;
        if (caveSample(s.p.x, s.p.y + 0.4, s.p.z) <= 0) { s.p.y += 0.3; s.n.set(0, -1, 0); stick(s.p, s.n, 4); s.home.copy(s.p); s.state = 'lurk'; s.climb = false; s.cool = 3; this.face(s, V(1, 0, 0.3), 1); this.plant(s); }
        return;
      }
      s.climb = false;
      this.crawl(s, s.home, SPIDER.walk * 2, dt);
      if (!s.up && (s.p.distanceTo(s.home) < 2 || s.t > 25)) { s.state = 'walk'; s.goalT = 0; s.wait = 1; }
      return;
    }
    // погоня и укус
    if (!active || d > SPIDER.lose || s.p.distanceTo(s.home) > (s.nest ? 26 : 34)) { s.state = 'back'; s.t = 0; s.rear = 0; return; }
    if (s.state === 'strike') {
      this.crawl(s, p, 0, dt); this.face(s, _w.set(dx, p.y - s.p.y, dz), min(1, dt * 8));
      s.rear = s.t < SPIDER.windup ? min(1, s.t / SPIDER.windup) : max(0, 1 - (s.t - SPIDER.windup) / 0.14);
      if (!s.landed && s.t >= SPIDER.windup) {
        s.landed = true; this.noise(s, 'swing', 0.8);
        if (d < SPIDER.reach + 0.55 * s.size && !av.web && clear()) {
          const n = SPIDER.bite;
          this.noise(s, 'sting', 0.7);
          if (bot) this.bots().wound(bot, n, s.foe); else this.vitals.hurt(n, 'spider');
          if (!bot && !av.climbing) { av.vel.x += dx / (flat || 1) * 3.5; av.vel.z += dz / (flat || 1) * 3.5; }
        }
      }
      if (s.t > SPIDER.windup + 0.3) { s.state = 'chase'; s.t = 0; s.landed = false; s.rear = 0; s.cool = SPIDER.rest * (0.8 + s.rnd() * 0.5); }
      return;
    }
    if (s.n.y < -0.2 && flat < 3) { s.air = 'thread'; s.from = s.p.clone(); return; }   // прямо над героем — вниз
    const mine = rank < SPIDER.crowd && this.hold?.av !== av;
    if (mine && d < SPIDER.reach + 0.2 * s.size) {
      if (!s.cool && !s.hit) { s.state = 'strike'; s.t = 0; s.landed = false; } else { this.crawl(s, p, 0, dt); this.face(s, _w.set(dx, p.y - s.p.y, dz), min(1, dt * 8)); }
    } else if (!mine && d < 4.2) {   // кружат, ждут очереди
      const side = idRand(s.id) < 0.5 ? 1 : -1;
      _w.set(s.p.x - dz * side - dx * (4 - d), s.p.y, s.p.z + dx * side - dz * (4 - d)); this.crawl(s, _h.copy(_w), 1.8, dt);
    } else this.crawl(s, _h.set(p.x, p.y + 0.2, p.z), s.hit ? 0 : SPIDER.run * (1.08 - 0.12 * s.size), dt);
  }

  // ---------- засада: нить, подъём, кокон ----------
  grab(s, prey) {
    const pl = prey.av, H = this.hold = { s, av: pl, bot: prey.bot, t: 0, wrap: 0, power: 0, jolt: 0, tick: SPIDER.every, y0: pl.pos.y, x: pl.pos.x, z: pl.pos.z, turn: pl.facing, step: (_, dt) => this.pullHero(dt) };
    s.state = 'hold';
    Object.assign(pl, { web: H, climbing: false, face: null, mantle: null, sliding: false, grounded: false, jumpBuffer: 0 });
    pl.vel.set(0, 0, 0);
    this.noise(s, 'brush', 1.4); if (!H.bot) sfx('hurt', 0.4);
  }
  // вызывает player.update вместо обычного шага
  pullHero(dt) {
    const H = this.hold;
    if (!H) return;
    const pl = H.av, p = pl.pos;
    H.t += dt;
    const top = min(H.y0 + SPIDER.lift, H.s.p.y - 3), speed = SPIDER.pull * min(1, H.t * 2);
    if (p.y < top && caveSample(p.x, p.y + 2, p.z) > 0.1) p.y = min(top, p.y + speed * dt);
    const w = 0.22 * min(1, H.t) * (1 - min(1, H.t / SPIDER.hold) * 0.5), k = min(1, dt * 1.5);
    H.x += (H.s.p.x - H.x) * k; H.z += (H.s.p.z - H.z) * k;
    const nx = H.x + sin(H.t * 1.9) * w + sin(H.t * 34) * H.jolt * 0.1, nz = H.z + cos(H.t * 1.5) * w;
    if (caveSample(nx, p.y + 0.8, nz) > 0.35) { p.x = nx; p.z = nz; }
    pl.facing = H.turn += dt * (H.wrap < 1 ? 2.4 : 0.5);   // паук вертит добычу, пока мотает
    pl.vel.set(0, 0, 0); pl.fallTop = p.y; pl.airT = 1;
  }
  tear(broke) {
    const H = this.hold; if (!H) return;
    const pl = H.av;
    this.hold = null;
    if (pl.web === H) { pl.web = null; pl.airT = 1; pl.climbCd = 0.5; pl.fallTop = pl.pos.y; pl.vel.set(0, 0, 0); }
    if (H.s.hp > 0) { H.s.state = 'chase'; H.s.air = 'thread'; H.s.from = H.s.p.clone(); H.s.cool = 1.6; H.s.t = 0; }
    if (H.bot && H.bot.hp > 0 && H.s.hp > 0) this.bots().react(H.bot, H.s.foe);
    if (broke) { this.noise(H.s, 'brush', 1.4); this.noise(H.s, 'crystalBreak', 0.5); }
  }
  // до player.update: частые нажатия рвут кокон
  before(dt, inp) {
    const tap = inp.jump || (inp.chop && !this.chop); this.chop = inp.chop;
    const H = this.hold;
    if (H && (H.av.web !== H || (H.bot && (H.bot.hp <= 0 || !H.bot.near)))) { this.tear(false); return; }   // возродился, улетел, бот остался далеко
    if (!H) return;
    if (H.bot) {   // бот рвётся сам, рывками: свободен секунды через четыре
      H.jolt = max(0, H.jolt - dt * 4); H.power += dt * 0.24; if (sin(H.t * 9) > 0.97) H.jolt = 1;
      if (H.power >= 1) this.tear(true);
      return;
    }
    H.lull = max(0, (H.lull || 0) - dt); H.jolt = max(0, H.jolt - dt * 4); H.power = max(0, H.power - dt * 0.05);
    if (tap && !H.lull && H.t > 0.25) { H.lull = 0.1; H.jolt = 1; H.power += 1 / SPIDER.taps; sfx('brush', 0.6); }
    inp.mx = inp.my = 0; inp.jump = inp.grab = inp.sprint = false;
    if (H.power >= 0.999 || H.t > SPIDER.hold) this.tear(true);
  }
  get hint() { return this.player.web ? `Вырывайся! Жми быстро · ${Math.round(min(1, this.hold.power) * 100)}%` : this.target ? 'Кристальный паук' : ''; }

  // ---------- удары героя ----------
  body(s) { return _w.copy(s.p).addScaledVector(s.n, 0.45 * s.size); }
  find() {
    const pl = this.player, p = pl.pos, W = weapon(pl.held);
    if (pl.climbing || pl.swimming || pl.ride || pl.down || pl.web) return null;
    let best = null, near = W.reach + 0.1;
    for (const s of this.near) {
      if (s.hp <= 0) continue;
      const b = this.body(s), d = hypot(b.x - p.x, max(0, abs(b.y - p.y - 0.8) - 0.5), b.z - p.z) - 0.4 * s.size;
      if (d < near) { near = d; best = s; }
    }
    return best;
  }
  strike(s, dmg, bot = null) {
    if (s.hp <= 0 || s.state === 'gone') return;
    s.hp -= dmg; s.hit = 1; this.noise(s, 'crystal', 1.1); this.sparks(s, 4);
    const p = (bot ? bot.av : this.player).pos;
    if (!s.air && s.n.y > 0.3) { _x.set(s.p.x - p.x, 0, s.p.z - p.z).normalize(); _t.copy(s.p).addScaledVector(_x, 0.4); if (caveSample(_t.x, _t.y + 0.5, _t.z) > 0) s.p.copy(_t); }
    if (s.hp <= 0) { s.hp = 0; if (this.hold?.s === s) this.tear(true); const ev = { type: 'hunt', id: s.id, kind: 'spider', bot: !!bot }; if (bot?.inv) this.bots().act(bot, ev); else this.world.send(ev); return; }
    if (this.hold?.s === s) { if (s.hp < s.max * 0.5) this.tear(true); return; }
    s.prey = this.prey.find((q) => (bot ? q.bot === bot : !q.bot)) || s.prey;   // отвечает тому, кто ударил
    if (s.state !== 'strike') this.wake(s);
    this.alarm(s.nest);
  }
  alarm(nest) { if (nest) for (const o of this.list) if (o.nest === nest && !o.wake && o.hp > 0) o.wake = 0.2 + o.rnd() * 2.4; }
  die(s, when) {
    if (this.hold?.s === s) this.tear(true);
    s.hp = 0; s.at = when; s.t = 0; s.state = 'die'; s.rear = 0; if (s.n.y < 0.3) { s.air = 'fall'; s.vy = 0; }
    this.noise(s, 'crystalBreak', 1.1); this.sparks(s, 14);
  }
  sparks(s, n) {
    const b = this.body(s);
    for (let i = 0; i < n && this.bits.length < 40; i++) this.bits.push({ p: b.clone(), v: V(Math.random() - 0.5, Math.random() * 0.9 + 0.2, Math.random() - 0.5).multiplyScalar(5), t: 0.5 + Math.random() * 0.5, s: 0.03 + Math.random() * 0.06 });
  }
  // урон взрывом: harm(точка) считает bomb.js
  blast(harm) { for (const s of this.near || []) if (s.hp > 0) { const n = harm({ x: s.p.x, y: s.p.y, z: s.p.z }); if (n > 0) this.strike(s, n); } }
  // цели арбалета
  marks() {
    return this.near.filter((s) => s.hp > 0).map((s) => { const b = this.body(s); return { x: b.x, y: b.y, z: b.z, y0: -0.3 * s.size, y1: 0.35 * s.size, r: 0.62 * s.size, head: 9, hit: (head, id = 'bolt') => this.strike(s, weapon(id).dmg) }; });
  }

  // ---------- каждый кадр ----------
  update(dt, want, active, pick, cam) {
    const pl = this.player, p = pl.pos;
    if (!this.ready) { if (p.y > -150) return; if (!this.build(2.5)) return; }
    this.time = performance.now() / 1000;
    const below = p.y < -150, now = this.world.now();
    this.prey = [];
    if (active && !pl.web) this.prey.push(this.me ||= { av: pl });
    for (const b of this.bots()?.list || []) if (b.near && b.hp > 0 && !b.gone && !b.hidden && b.av.pos.y < -150 && !b.av.web) this.prey.push(b.prey ||= { av: b.av, bot: b });
    this.near = below ? this.list.filter((s) => s.state !== 'gone' && s.p.distanceTo(p) < 48) : [];
    // общая тревога: вошёл в гнездо
    if (active) for (const q of this.nests) if (hypot(p.x - q.c[0], p.z - q.c[2]) < q.r * (pl.sneaking ? 0.45 : 0.85) && p.y > q.c[1] - 3 && p.y < q.c[1] + q.h * 1.2) this.alarm(q);
    this.cd -= dt;
    if (this.blow && (this.blow.at -= dt) <= 0) {
      const { s, held } = this.blow; this.blow = null;
      const b = this.body(s); if (hypot(b.x - p.x, b.z - p.z) < weapon(held).reach + 1.2) this.strike(s, weapon(held).dmg);
    }
    this.target = this.find();
    if (want && this.target && this.cd <= 0) {
      const s = this.target; pl.facing = atan2(s.p.x - p.x, s.p.z - p.z); pl.swingT = SWING; this.cd = SWING + 0.12; this.blow = { s, held: pl.held, at: SWING * 0.42 };
    }
    const order = this.near.filter((s) => s.state === 'chase' || s.state === 'strike').sort((a, b) => a.p.distanceTo((a.prey?.av || pl).pos) - b.p.distanceTo((b.prey?.av || pl).pos));
    for (const s of this.list) {
      if (s.state === 'gone') {   // новый приходит, когда героя рядом нет
        if (now - s.at > RULES.mob.spider.respawnMs(s.id) && s.home.distanceTo(p) > 40) { s.hp = s.max; s.k = 1; s.p.copy(s.home); s.n.set(0, s.up ? -1 : 1, 0); s.air = null; s.wake = 0; stick(s.p, s.n, 4); this.plant(s); s.state = s.up ? 'lurk' : 'walk'; }
        continue;
      }
      const near = below && this.near.includes(s), seen = near && s.p.distanceTo(cam) < 46;
      if (s.mesh.visible !== seen) { s.mesh.visible = seen; if (seen) this.plant(s); }
      if (!near) { if (s.state !== 'lurk' && s.state !== 'walk' && s.state !== 'die') { s.state = s.up ? 'lurk' : 'walk'; s.p.copy(s.home); s.air = null; s.climb = false; s.n.set(0, s.up ? -1 : 1, 0); stick(s.p, s.n, 4); s.hp = s.max; s.wake = 0; s.rear = 0; } if (s.state === 'die') { s.state = 'gone'; } continue; }
      s.hit = max(0, s.hit - dt * 4);
      if (s.wake > 0 && (s.wake -= dt) <= 0) { s.wake = 0; if (active) this.wake(s); }
      if (s.state === 'die') {
        if (s.air) this.fall(s, dt);
        s.t += dt; s.k = 1 - max(0, s.t - 0.8) / 1.1;
        if (s.k <= 0) { s.state = 'gone'; s.mesh.visible = false; continue; }
      } else if (s.state !== 'hold') { s.prey = this.choose(s); this.think(s, dt, s.prey, order.filter((o) => o.prey === s.prey).indexOf(s)); }
      if (seen) this.pose(s, dt);
    }
    if (below) this.clumps.update(pick); else this.clumps.target = null;
    this.clumps.mesh.visible = below;
    for (const w of this.webs) w.m.visible = below && w.c.distanceTo(cam) < 42 + w.r;
    this.threads(dt); this.bitsStep(dt);
  }
  line(m, a, b, w) {
    const l = a.distanceTo(b); m.visible = l > 0.05; if (!m.visible) return;
    _m.compose(a, new THREE.Quaternion().setFromUnitVectors(DOWN, _t.subVectors(b, a).divideScalar(l)), _sc.set(w, l, w));
    m.matrix.copy(_m); m.matrixWorldNeedsUpdate = true;
  }
  threads(dt) {
    const H = this.hold, pl = H ? H.av : this.player, p = pl.pos, own = H && !H.bot && this.player.firstPerson, cast = this.near.find((s) => s.state === 'cast');
    this.thread.visible = this.thread2.visible = false;
    if (cast) { const a = this.body(cast).clone(), k = min(1, cast.t / (SPIDER.cast * 0.85)); this.line(this.thread, a, a.clone().lerp(cast.aim, k * k), 0.016); }
    if (H) {
      const g = H.s; this.line(this.thread, this.body(g).clone(), V(p.x, p.y + 1.55, p.z), 0.016);
      H.wrap = min(1, H.t / SPIDER.wrap) * (1 - H.power * 0.55);
      this.cocoon.position.set(p.x, p.y - 0.12, p.z); this.cocoon.rotation.set(0, pl.facing, sin(H.t * 34) * H.jolt * 0.12); this.cocoon.scale.set(0.95 + H.jolt * 0.1, 0.92, 0.95 + H.jolt * 0.1);
      this.cocoon.material.uniforms.uWrap.value = 0.1 + H.wrap * 1.3;
      H.tick -= dt;
      if (H.tick <= 0 && H.t > 1.2) { H.tick = SPIDER.every; if (!H.bot) this.vitals.hurt(SPIDER.tick, 'spider'); else H.bot.hp = max(1, H.bot.hp - SPIDER.tick); }
    }
    this.cocoon.visible = !!H && !own;
    const o = own ? (0.25 + 0.75 * H.wrap).toFixed(2) : '0'; if (this.fxO !== o) this.fx.style.opacity = this.fxO = o;
    if (own) this.fx.style.transform = `scale(${(1.25 - 0.22 * H.wrap + H.jolt * 0.06).toFixed(3)})`;
    // паук спускается или поднимается на своей нити
    const r = this.near.find((s) => s.air === 'thread' || s.climb);
    if (r) { const a = this.body(r).clone(); a.addScaledVector(UP, 0.2); const s = r.from && r.air ? r.from : (ray(a, UP, 18) !== null ? at(a, UP, ray(a, UP, 18)) : null); if (s) this.line(this.thread2, V(a.x, s.y, a.z), a, 0.013); }
  }
  bitsStep(dt) {
    if (!this.bits.length) { this.gem.visible = false; return; }
    this.gem.visible = true;
    this.bits = this.bits.filter((b) => (b.t -= dt) > 0);
    this.bits.forEach((b, i) => { b.v.y -= 14 * dt; b.p.addScaledVector(b.v, dt); this.gem.setMatrixAt(i, _m.makeScale(b.s, b.s * 2, b.s).setPosition(b.p)); });
    this.gem.count = this.bits.length; this.gem.instanceMatrix.needsUpdate = true;
  }
}
