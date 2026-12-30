import * as THREE from '../vendor/three.min.js';
import { mulberry32, SEED } from './noise.js';
import { W, heightAt, normalAt, streamAt, waterAt } from './terrain.js';
import { blockedByStone, groundAt, solidObjectAt } from './solids.js';
import { UW, meadow, nearLake, onRamp, uwGround } from './underworld.js';
import { SWING } from './swing.js';
import { ITEMS } from './inventory.js';
import { idRand, RULES } from './world.js';
import { Nav } from './bots/nav.js';
import { WEAPONS, sight, weapon } from './bots/fight.js';
import { mat } from './shaders.js';
import { Puppet, sculpt, SHAPES } from './beast-view.js';
import { moveBeast } from './beast-moves.js';
import { cry, sfx } from './sound.js';

// Животные луга и Долины луча: ушан и долгоног удирают, валунник в ответ на удар таранит, череполов нападает сам.
// Каждый живёт у своего места и далеко от него не уходит. Убитый возвращается через несколько минут, когда рядом никого.
// Смерть общая для всех игроков, а где зверь стоит и сколько у него здоровья, каждый телефон считает сам.
const { hypot, sin, cos, atan2, min, max, PI, abs, exp, sqrt } = Math, TAU = PI * 2;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const flat = (a, b) => hypot(a.x - b.x, a.z - b.z);
const wrap = (a) => a - TAU * Math.round(a / TAU);

// see — замечает на столько метров, крадущегося втрое позже; leash — дальше от дома не уходит; r — толщина, long — половина длины, h — рост;
// body — во что попадают болты: [вперёд от середины, низ, верх, радиус, голова ли]
export const BEASTS = {
  ushan: { name: 'Ушан', room: 1, hp: 20, see: 9, walk: 1.5, run: 8, turn: 9, r: 0.3, long: 0.1, h: 1.1, aim: 0.45, roam: 9, leash: 45, wind: 3.2, pant: 2, body: [[0, 0.12, 0.72, 0.33]] },
  valunnik: { name: 'Валунник', room: 2, hp: 160, see: 0, walk: 0.9, run: 10.5, turn: 2.4, r: 0.85, long: 0.9, h: 1.9, roam: 12, leash: 38, dmg: 26, rage: 20, body: [[-0.6, 0.5, 1.6, 0.75], [0.35, 0.5, 1.6, 0.75], [1.45, 0.55, 0.95, 0.42, true]] },
  dolgonog: { name: 'Долгоног', room: 1.5, hp: 60, see: 18, walk: 1.3, run: 10, turn: 4, r: 0.4, long: 0.45, h: 3.3, aim: 2.1, roam: 16, leash: 60, wind: 8, body: [[0, 0.2, 1.9, 0.32], [0, 1.95, 2.3, 0.5], [0.7, 2.4, 3, 0.22], [0.9, 3.15, 3.45, 0.28, true]] },
  cherepolov: { name: 'Череполов', room: 1.5, hp: 110, see: 14, walk: 1.2, run: 7.4, turn: 5, r: 0.4, long: 0.75, h: 1.5, roam: 14, leash: 45, dmg: 18, body: [[0.35, 0.4, 1.15, 0.42], [-0.6, 0.45, 1, 0.38], [1.15, 0.9, 1.15, 0.3, true]] },
};
// Где и сколько: [вид, штук, от, до метров от середины луга или от луча]
const PLACES = {
  top: [['ushan', 6, 112, 196]],
  valley: [['ushan', 9, 150, 285], ['valunnik', 4, 152, 262], ['dolgonog', 5, 152, 288], ['cherepolov', 4, 198, 288]],
};
const CAMP = { x: 115, z: 3, r: 34 };   // верхний лагерь: туда звери не заходят
const NEAR = 85, SHOW = 100, FAR = 1e8; // ближе NEAR метров зверь живёт, дальше SHOW не рисуется
const AIM = 0.95, RAM = 1.35, CROUCH = 0.45, LEAP = 0.42, DIE = 3.4;

const STEEP = 0.75;                      // круче этого (на метр пути) зверь не ходит
const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]];

const _n = V(), _q = new THREE.Quaternion(), _t = new THREE.Quaternion(), UP = V(0, 1, 0);

export class Beasts {
  // toss(вещь) — положить на землю то, что не влезло в рюкзак
  constructor({ scene, player, inv, world, toast, vitals, toss, bots = () => null, layer = 0 }) {
    Object.assign(this, { scene, player, inv, world, toast, vitals, toss, bots, layer, list: [], near: [], prey: [], owed: [], cd: 0, blow: null, target: null, time: 0, memo: new Map(), fit: new Map() });
    this.nav = null;
    this.blob = new THREE.CircleGeometry(1, 18).rotateX(-PI / 2);
    this.shade = mat({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      vertexShader: 'varying vec2 vP; void main(){ vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying vec2 vP; void main(){ gl_FragColor = vec4(0.05, 0.08, 0.15, 0.4 * smoothstep(1.0, 0.25, length(vP))); }' });
    // дома и их детали мешают проходу: где что стоит, помним, чтобы знать место сломанного
    const where = new Map((world.snapshot().base || []).map((p) => [p.id, p]));
    world.on((ev) => {
      if (ev.type === 'bPlaced') { where.set(ev.piece.id, ev.piece); this.changed(ev.piece.x, ev.piece.z); }
      if (ev.type === 'bRemoved') for (const id of ev.ids) { const p = where.get(id); if (p) { where.delete(id); this.changed(p.x, p.z); } }
      if (ev.type !== 'hunted' || !Object.hasOwn(BEASTS, ev.kind)) return;
      const s = this.list.find((q) => q.id === ev.id);
      if (s) this.die(s, ev.at);
      if (ev.by !== world.me || ev.bot || !ev.reward) return;   // убил бот — добыча у него
      const { got, left } = inv.collect(ev.reward);
      toast(Object.entries(got).map(([id, n]) => `+${n} ${ITEMS[id].icon} ${ITEMS[id].name}`).join('  ') || 'Рюкзак полон');
      for (const id in left || {}) if (left[id] > 0) this.toss?.({ id, n: left[id] });
    });
  }

  // ---------- где можно ходить ----------
  // Высота земли на клетке или FAR, если туда нельзя: вода, стволы, постройки, обрыв
  floor(zone, x, z) {
    if (zone === 'valley') return nearLake(x, z, 1.5) ? FAR : this.nav.height(this.nav.cell(x, z));
    const i = Math.round(x), j = Math.round(z), k = i * 4096 + j;
    if (!this.memo.has(k)) this.memo.set(k, this.measure(i, j));
    return this.memo.get(k);
  }
  measure(x, z) {
    const r = hypot(x, z);
    if (r < W.R - 1 || r > W.OUTER - 4 || flat(CAMP, { x, z }) < CAMP.r || streamAt(x, z) > 0.01 || waterAt(x, z) > -1e8 || blockedByStone(x, z, 0.6)) return FAR;
    const y = heightAt(x, z);
    if (normalAt(x, z, _n, 0.8).y < 0.8) return FAR;
    const kx = (x / 8) | 0, kz = (z / 8) | 0;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const c of this.player.cells.get(kx + i + ',' + (kz + j)) || [])
      if (!c.off && y < (c.y1 ?? FAR) && y + 1.6 > (c.y0 ?? -FAR) && hypot(c.x - x, c.z - z) < max(0.5, c.r) + 0.5) return FAR;
    return y;
  }
  // Поместится ли зверь на клетке целиком: рядом ни скал, ни обрыва, ни крутого склона, над головой пусто
  fits(s, i, j) {
    const { zone, kind, K } = s, memo = this.fit.get(zone + kind) || this.fit.set(zone + kind, new Map()).get(zone + kind), k = i * 4096 + j;
    let v = memo.get(k);
    if (v === undefined) {
      const y = this.floor(zone, i, j);
      v = y < FAR;
      for (let a = -2; v && a <= 2; a++) for (let b = -2; v && b <= 2; b++) {
        const d = hypot(a, b);
        if (d && d <= K.room) v = abs(this.floor(zone, i + a, j + b) - y) < 0.2 + d * STEEP;
      }
      if (v && K.h > 1.6) v = !solidObjectAt(i, y + K.h * 0.65, j, 0, true) && !solidObjectAt(i, y + K.h, j, 0, true);
      memo.set(k, v);
    }
    return v;
  }
  free(s, x, z) {
    const i = Math.round(x), j = Math.round(z);
    if (s.map?.done ? !this.steps(s, i, j) : !this.fits(s, i, j)) return false;
    const h = this.floor(s.zone, x, z);
    return abs(h - s.p.y) < 0.6 + flat(s.p, { x, z }) * 1.1 && !solidObjectAt(x, h + 0.9, z, 0, true);
  }
  // Карта владений: сколько шагов от каждой клетки до дома (0 — оттуда домой не дойти). По ней зверь выходит из любого тупика
  steps(s, i, j) { const m = s.map, a = i - m.i, b = j - m.j; return abs(a) > m.R || abs(b) > m.R ? 0 : m.at[(b + m.R) * m.w + a + m.R]; }
  *survey(s) {
    const R = Math.ceil(s.K.leash * 1.15), w = R * 2 + 1, m = { i: Math.round(s.home.x), j: Math.round(s.home.z), R, w, at: new Int16Array(w * w), done: false }, line = [R * w + R];
    s.map = m; m.at[line[0]] = 1;
    for (let n = 0; n < line.length; n++) {
      if (n % 2 === 0) yield;
      const k = line[n], a = k % w - R, b = (k / w | 0) - R;
      for (const [x, z] of SIDES) {
        const q = k + z * w + x;
        if (abs(a + x) > R || abs(b + z) > R || hypot(a + x, b + z) > R || m.at[q] || !this.fits(s, m.i + a + x, m.j + b + z)) continue;
        m.at[q] = m.at[k] + 1; line.push(q);
      }
    }
    m.done = true;
  }
  // Куда идти домой с этого места: к соседней клетке, до которой меньше шагов
  homeward(s) {
    const far = atan2(s.home.x - s.p.x, s.home.z - s.p.z);
    if (!s.map?.done) return far;
    const i = Math.round(s.p.x), j = Math.round(s.p.z);
    let best = null, low = this.steps(s, i, j) || 1e9;
    for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) { const n = this.steps(s, i + a, j + b); if (n && n < low && this.open(s, i + a, j + b)) { low = n; best = [i + a, j + b]; } }
    return best ? atan2(best[0] - s.p.x, best[1] - s.p.z) : far;
  }
  // Можно ли пройти к точке по прямой
  open(s, x, z) {
    const d = hypot(x - s.p.x, z - s.p.z), n = Math.ceil(d / 0.5);
    for (let k = 1; k <= n; k++) if (!this.steps(s, Math.round(s.p.x + (x - s.p.x) * k / n), Math.round(s.p.z + (z - s.p.z) * k / n))) return false;
    return true;
  }
  // Построили или сломали дом: карту вокруг составят заново
  changed(x, z) {
    if (this.nav) this.nav.forget(x, z);
    for (const m of [this.memo, ...this.fit.values()]) for (let a = -7; a <= 7; a++) for (let b = -7; b <= 7; b++) m.delete((Math.round(x) + a) * 4096 + Math.round(z) + b);
    for (const s of this.list) if (flat(s.home, { x, z }) < s.K.leash * 1.15 + 6) s.map = s.plan = null;
  }
  // Ровное место, где зверю есть куда шагнуть
  roomy(zone, x, z, r) {
    const y = this.floor(zone, x, z);
    if (y >= FAR || solidObjectAt(x, y + 0.9, z, 0, true, (s) => !s.base)) return null;   // дома не считаем: иначе от них сдвинулись бы все звери
    for (let a = 0; a < 8; a++) for (const d of [r, r * 2]) { const h = this.floor(zone, x + cos(a * TAU / 8) * d, z + sin(a * TAU / 8) * d); if (h >= FAR || abs(h - y) > 0.4 + d * 0.3) return null; }
    return y;
  }
  // Расставить зверей: один раз, когда место готово. У всех игроков одинаково
  settle(zone) {
    if (this.list.some((s) => s.zone === zone)) return;
    if (zone === 'valley') this.nav = new Nav(this.player.cells);
    const rnd = mulberry32(SEED ^ (zone === 'top' ? 0xbea57 : 0x5afa1)), cx = zone === 'top' ? 0 : UW.CX, cz = zone === 'top' ? 0 : UW.CZ, killed = this.world.snapshot().killed || {};
    for (const [kind, count, r0, r1] of PLACES[zone]) for (let n = 0, k = 0; n < count && k < 900; k++) {
      const a = ((n + rnd()) / count) * TAU, r = sqrt(r0 * r0 + rnd() * (r1 * r1 - r0 * r0)), x = cx + cos(a) * r, z = cz + sin(a) * r;
      if (zone === 'valley' && (uwGround(x, z) === null || meadow(x, z) || onRamp(x, z, 5) || nearLake(x, z, 8))) continue;
      if (this.list.some((s) => s.zone === zone && flat(s.home, { x, z }) < (k < 500 ? 26 : 12))) continue;
      const y = this.roomy(zone, x, z, kind === 'valunnik' ? 2.6 : 2);
      if (y === null) continue;
      this.add(zone === 'top' ? `${kind}:top${n}` : `${kind}:${n}`, kind, zone, V(x, y, z), rnd, killed); n++;
    }
  }
  add(id, kind, zone, p, rnd, killed) {
    const K = BEASTS[kind], s = {
      id, kind, zone, K, p, home: p.clone(), yaw: rnd() * TAU, v: 0, vel: V(), n: V(0, 1, 0), hp: K.hp, state: 'idle', t: rnd() * 5, wait: rnd() * 6, low: 0, ph: rnd() * 9, seed: rnd() * 40, rnd: mulberry32(Math.floor(idRand(id) * 1e9)),
      cool: 0, hit: 0, look: 0, eye: 0, tilt: 0, breath: 0, anger: 0, lost: 0, foe: null, prey: null, puppet: null, dir: 0, dirT: 0, detour: 0, stuck: 0, jam: 0, jamP: null, hop: 0, map: null, plan: null, hurtAt: -1e9, k: 1,
    };
    // каким зверя видят боты (bots/fight.js, bots/hunter.js)
    s.foe = { name: K.name, id, kind, beast: s, hidden: false, av: { pos: s.p, vel: s.vel }, get hp() { return s.hp; }, get gone() { return s.state === 'gone' || s.state === 'die'; }, get lunging() { return s.state === 'crouch' || s.state === 'leap' || s.state === 'ram'; }, hurt: (dmg, bot) => this.strike(s, dmg, bot), marks: () => this.shape(s) };
    if (killed[id] || this.covered?.(p)) { s.state = 'gone'; s.at = killed[id] || 0; s.hp = 0; }   // на логове стоит дом: зверь ушёл
    this.list.push(s);
    return s;
  }
  // добыча для ботов: половину каждого вида оставляют, чтобы игроку тоже было на кого охотиться
  game() {
    const all = this.list.filter((s) => s.zone === 'valley'), alive = all.filter((s) => s.hp > 0 && s.state !== 'gone'), many = (list, k) => list.filter((s) => s.kind === k).length;
    return alive.filter((s) => many(alive, s.kind) > many(all, s.kind) / 2).map((s) => s.foe);
  }

  // ---------- движение ----------
  // Повернуть к yaw и идти со скоростью v; впереди помеха — обходит. false — идти некуда
  go(s, yaw, v, dt) {
    const K = s.K;
    if (v > 0 && (s.dirT -= dt) <= 0) {
      s.dirT = 0.12; s.blocked = true;
      // смотрит вперёд: на бегу выбирает, где дальше видно свободный путь, а не ближайший тупик
      const reach = K.r + 0.5 + v * 0.1, far = max(reach, min(6, v * 0.7));
      let best = -1e9;
      for (const off of [0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2, 1.7, -1.7, 2.4, -2.4, PI]) {
        const a = yaw + off * (s.side || 1);
        let d = 0;
        while (d < far && this.free(s, s.p.x + sin(a) * (d + 0.5), s.p.z + cos(a) * (d + 0.5))) d += 0.5;
        const score = d - abs(off) * far * 0.3;
        if (d >= min(reach, 1) && score > best) { best = score; s.dir = a; s.blocked = false; s.turned = off < 0; }
      }
      if (!s.blocked && s.turned) s.side = -(s.side || 1);
    }
    const want = v > 0 && !s.blocked ? s.dir : yaw, turn = wrap(want - s.yaw);
    s.yaw += max(-K.turn * dt, min(K.turn * dt, turn));
    const speed = s.blocked && v > 0 ? 0 : v * max(0.15, cos(turn));
    s.v += (speed - s.v) * min(1, dt * 5);
    return this.slide(s, dt);
  }
  // Сдвинуть вперёд по земле на скорость s.v
  slide(s, dt) {
    if (s.v < 0.02) return true;
    let x = s.p.x + sin(s.yaw) * s.v * dt, z = s.p.z + cos(s.yaw) * s.v * dt;
    if ((s.state === 'ram' || s.state === 'leap') && (this.nosed(s, x, z) || !this.free(s, x, z))) { s.v = 0; return false; }
    // если тесно уже там, где стоит, выйти можно туда, где в полушаге свободно
    if (!this.free(s, x, z) && (this.free(s, s.p.x, s.p.z) || !this.free(s, s.p.x + sin(s.yaw) * 0.6, s.p.z + cos(s.yaw) * 0.6))) {
      // задел угол: скользит вдоль него, а если и так нельзя, отходит к середине свободного места
      if (this.free(s, x, s.p.z) && abs(x - s.p.x) > s.v * dt * 0.3) z = s.p.z;
      else if (this.free(s, s.p.x, z) && abs(z - s.p.z) > s.v * dt * 0.3) x = s.p.x;
      else {
        const i = Math.round(s.p.x), j = Math.round(s.p.z), d = hypot(i - s.p.x, j - s.p.z);
        if (d < 0.08) { s.v = 0; return false; }
        const k = min(1, s.v * dt / d);
        x = s.p.x + (i - s.p.x) * k; z = s.p.z + (j - s.p.z) * k;
      }
    }
    s.p.x = x; s.p.z = z;
    return true;
  }
  ground(s, dt) {
    const y = groundAt(s.p.x, s.p.z, s.p.y + 1);
    if (abs(y - s.p.y) < 2.5) s.p.y += (y - s.p.y) * min(1, dt * 14);
    if ((s.tilt -= dt) <= 0) {
      s.tilt = 0.12;
      const d = max(0.5, s.K.long), g = (a, b) => { const h = groundAt(s.p.x + a, s.p.z + b, s.p.y + 1); return abs(h - s.p.y) < 1.6 ? h : s.p.y; };
      s.up = _n.set(g(-d, 0) - g(d, 0), d * 2, g(0, -d) - g(0, d)).normalize().clone();
    }
    s.n.lerp(s.up, min(1, dt * 7)).normalize();
  }
  noise(s, name, v = 1) { sfx(name, v * max(0, 1 - s.p.distanceTo(this.player.pos) / 34)); }
  voice(s, mood) { cry(s.kind, mood, max(0, 1 - s.p.distanceTo(this.player.pos) / 45)); }

  // ---------- ум ----------
  become(s, state) { s.state = state; s.t = 0; }
  // Кого зверь сейчас боится или видит: ближайший, кто подошёл на see. Крадущегося замечает втрое позже
  sense(s) {
    let best = null, near = 1e9;
    for (const q of this.prey) {
      const p = q.av.pos, d = flat(p, s.p);
      if (d < near && abs(p.y - s.p.y) < 7 && d < s.K.see * (q.av.sneaking ? 0.35 : 1) && (s.kind !== 'cherepolov' || sight(s.p, p))) { near = d; best = q; }
    }
    return best;
  }
  scare(s, q) {
    if (s.state !== 'flee') this.voice(s, 'fear');
    s.prey = q; this.become(s, 'flee'); s.breath = s.K.wind; s.low = 0;
  }
  rouse(s, q) {   // злится: валунник после удара, череполов, когда увидел добычу
    s.prey = q; s.anger = s.K.rage || 14; s.lost = 0;
    if (['chase', 'aim', 'ram', 'crouch', 'leap', 'rest'].includes(s.state)) return;
    this.voice(s, 'rage'); this.become(s, s.kind === 'valunnik' ? 'aim' : 'chase'); s.cool = 0.3;
  }
  think(s, dt) {
    const K = s.K;
    s.t += dt; s.cool = max(0, s.cool - dt);
    if ((s.eye -= dt) <= 0) {
      s.eye = 0.2 + s.rnd() * 0.1;
      const q = this.sense(s);
      s.look = q ? 1 : 0; if (q) s.seen = q;
      const calm = s.state === 'idle' || s.state === 'walk' || s.state === 'back';
      if (q && calm && s.kind === 'cherepolov' && (s.state !== 'back' || s.t > 4)) this.rouse(s, q);
      else if (q && calm && !s.K.dmg) this.scare(s, q);
    }
    const far = flat(s.p, s.home), homeward = this.homeward(s);
    this.unstick(s, dt);
    if (s.state === 'idle') {
      this.go(s, s.yaw, 0, dt);
      s.low += ((s.nap ? 1 : 0) - s.low) * min(1, dt * 1.6);   // валунник ложится и становится похож на камень
      if ((s.wait -= dt) > 0) return;
      if (s.nap) { s.nap = false; s.wait = 1.5; return; }
      for (let i = 0; i < 6; i++) {
        const a = s.rnd() * TAU, d = K.roam * sqrt(s.rnd()), x = s.home.x + cos(a) * d, z = s.home.z + sin(a) * d;
        if (s.map?.done ? this.steps(s, Math.round(x), Math.round(z)) : this.fits(s, Math.round(x), Math.round(z))) { s.goal = { x, z }; this.become(s, 'walk'); return; }
      }
      s.wait = 3;
    } else if (s.state === 'walk') {
      s.low = 0;
      const d = flat(s.p, s.goal);
      this.go(s, atan2(s.goal.x - s.p.x, s.goal.z - s.p.z), K.walk, dt);
      if (d < 0.8 || s.t > 16 || s.stuck > 2.5) { this.become(s, 'idle'); s.nap = s.kind === 'valunnik' && s.rnd() < 0.6; s.wait = s.nap ? 18 + s.rnd() * 25 : 2 + s.rnd() * 6; s.graze = s.rnd() < 0.7; }
    } else if (s.state === 'back') {
      this.go(s, homeward, K.walk * 2.2, dt);
      if (far < 3 || s.t > 40) { this.become(s, 'idle'); s.wait = 2; }
    } else if (s.state === 'flee') {
      const q = s.prey.av.pos, d = flat(q, s.p), off = atan2(s.p.x - q.x, s.p.z - q.z);
      // далеко от дома заворачивает по дуге назад, а не бежит на край света
      const pull = max(0, min(1, (far - K.leash * 0.6) / (K.leash * 0.4))), side = wrap(homeward - off);
      s.breath -= dt;
      const v = s.breath > 0 ? K.run : K.run * (K.pant ? 0.3 : 0.74);
      if ((s.detour -= dt) > 0) { this.go(s, homeward, K.run, dt); return; }   // из тупика — мимо того, кто пугает
      if (s.stuck > 0.6) { s.detour = 1.5 + s.rnd(); s.stuck = 0; }
      this.go(s, off + side * pull * 0.7 + sin(this.time * 2.3 + s.seed) * (s.kind === 'ushan' ? 0.5 : 0.15), v, dt);
      if (K.pant && s.breath < -K.pant) s.breath = K.wind * 0.8;
      if (s.t > 1.5 && d > max(K.see * 1.7, 13)) { this.become(s, 'idle'); s.wait = 2 + s.rnd() * 3; s.graze = false; }
    } else this.fight(s, dt, far);
  }
  // Морда упёрлась в камень, стену или склон
  nosed(s, x, z) {
    const d = s.K.long + (s.kind === 'ushan' ? 0.2 : 0.7), a = x + sin(s.yaw) * d, b = z + cos(s.yaw) * d, y = s.p.y + s.K.h * 0.6;
    return this.floor(s.zone, a, b) > y || !!solidObjectAt(a, y, b, 0, true);
  }
  // Стоит на месте, хотя идёт: сколько секунд. Если зажало совсем, а игрок не смотрит, возвращается домой
  unstick(s, dt) {
    const go = s.state === 'walk' || s.state === 'flee' || s.state === 'back' || s.state === 'chase';
    s.stuck = go && s.v < 0.3 ? (s.stuck || 0) + dt : 0;
    // полторы секунды ни шагу: сам переступает на соседнее свободное место, что ближе к дому
    if (!go || !s.jamP || flat(s.p, s.jamP) > 0.25) { (s.jamP ||= V()).copy(s.p); s.jam = 0; } else s.jam += dt;
    if (s.jam > 1.5 && s.map?.done) { s.jam = 0; s.hop = 0.7; }
    if ((s.hop -= dt) > 0) {
      const i = Math.round(s.p.x), j = Math.round(s.p.z), now = this.steps(s, i, j) || 1e9, to = SIDES.find(([a, b]) => { const n = this.steps(s, i + a, j + b); return n && n < now; });
      if (to) { const x = i + to[0] - s.p.x, z = j + to[1] - s.p.z, d = hypot(x, z) || 1; s.p.x += x / d * dt * 2; s.p.z += z / d * dt * 2; }
    }
    if (s.v < 0.5 && s.state !== 'ram' && s.state !== 'leap' && this.nosed(s, s.p.x, s.p.z)) {   // отступает от камня, пока есть куда
      const x = s.p.x - sin(s.yaw) * dt * 1.5, z = s.p.z - cos(s.yaw) * dt * 1.5;
      if (this.free(s, x, z)) { s.p.x = x; s.p.z = z; }
    }
    if (s.map?.done && !this.steps(s, Math.round(s.p.x), Math.round(s.p.z))) {   // сюда не пройти: выбирается на ближайшее свободное место
      for (let r = 1; r < 6; r++) for (let a = 0; a < 8; a++) {
        const x = Math.round(s.p.x + cos(a * TAU / 8) * r), z = Math.round(s.p.z + sin(a * TAU / 8) * r);
        if (!this.steps(s, x, z)) continue;
        const d = hypot(x - s.p.x, z - s.p.z) || 1, k = min(1, dt * 3 / d);
        s.p.x += (x - s.p.x) * k; s.p.z += (z - s.p.z) * k;
        return;
      }
      if (flat(s.p, this.player.pos) > 12) this.back(s);
    }
  }
  // Валунник: целится, таранит по прямой, переводит дух. Череполов: догоняет, приседает, прыгает и кусает
  fight(s, dt, far) {
    const K = s.K, av = s.prey.av, p = av.pos, dx = p.x - s.p.x, dz = p.z - s.p.z, d = hypot(dx, dz), to = atan2(dx, dz), up = p.y - s.p.y;
    const over = s.prey.bot ? s.prey.bot.hp <= 0 || s.prey.bot.gone || s.prey.bot.hidden || s.prey.bot.indoor : !this.active;
    s.low = 0; s.anger -= dt;
    s.lost = abs(up) > 3 || d > 30 || !sight(s.p, p) ? s.lost + dt : 0;
    if (over || s.lost > 3 || far > K.leash || (s.anger <= 0 && s.kind === 'valunnik')) {
      if (s.state !== 'ram' && s.state !== 'leap') { this.become(s, 'back'); s.prey = null; return; }
    }
    if (s.state === 'aim') {
      this.go(s, to, 0, dt);
      if (s.t > AIM && abs(wrap(to - s.yaw)) < 0.35) { this.become(s, 'ram'); s.landed = false; this.voice(s, 'rage'); }
    } else if (s.state === 'ram') {
      s.v += (K.run - s.v) * min(1, dt * 5);   // не сворачивает: можно отскочить вбок
      const ok = this.slide(s, dt);
      if (!s.landed && d < 1.75 && abs(up) < 1.6) { s.landed = true; this.bite(s, dx, dz, d, 9); this.noise(s, 'bonk', 1.2); }
      if (!ok) this.noise(s, 'land', 1);
      if (!ok || s.t > RAM || s.landed) { this.become(s, 'rest'); s.cool = ok ? 1.3 : 2.4; }
    } else if (s.state === 'rest') {
      this.go(s, to, 0, dt);
      if (!s.cool) this.become(s, s.kind === 'valunnik' ? 'aim' : 'chase');
    } else if (s.state === 'chase') {
      if (d < 3.4 && !s.cool && abs(up) < 2 && abs(wrap(to - s.yaw)) < 0.5) { this.become(s, 'crouch'); this.voice(s, 'bite'); return; }
      this.go(s, d < 3.2 ? to : to + sin(this.time * 1.7 + s.seed) * 0.25, d < 2.4 ? 0 : K.run, dt);
    } else if (s.state === 'crouch') {
      this.go(s, to, 0, dt);
      if (s.t > CROUCH) { this.become(s, 'leap'); s.landed = false; s.v = 9.5; }
    } else if (s.state === 'leap') {
      this.slide(s, dt);
      if (!s.landed && d < 2.1 && abs(up) < 1.7) { s.landed = true; this.bite(s, dx, dz, d, 4.5); this.noise(s, 'sting', 0.9); s.v = 0; }
      if (s.t > LEAP) { this.become(s, 'rest'); s.cool = 1 + s.rnd() * 0.6; }
    }
  }
  bite(s, dx, dz, d, push) {
    const { av, bot } = s.prey;
    if (!sight(s.p, av.pos)) return;   // между ними стена
    if (bot) this.bots()?.wound(bot, s.K.dmg, s.foe); else this.vitals.hurt(s.K.dmg, 'beast');
    if (av.climbing || av.ride || av.swimming) return;
    av.vel.x += dx / (d || 1) * push; av.vel.z += dz / (d || 1) * push;
    if (s.kind === 'valunnik' && !bot && av.grounded && !av.down) { av.vel.y = max(av.vel.y, 4); av.knock?.('butt'); }
  }

  // ---------- удары по зверям ----------
  find() {
    const pl = this.player, p = pl.pos, R = weapon(pl.held).reach;
    if (pl.climbing || pl.swimming || pl.ride || pl.down || pl.web) return null;
    let best = null, near = R;
    for (const s of this.near) {
      if (s.hp <= 0 || p.y > s.p.y + s.K.h || p.y < s.p.y - 1.6) continue;
      // до ближайшей точки туловища
      const ux = sin(s.yaw), uz = cos(s.yaw), a = max(-s.K.long, min(s.K.long * 1.5, (p.x - s.p.x) * ux + (p.z - s.p.z) * uz)), d = hypot(s.p.x + ux * a - p.x, s.p.z + uz * a - p.z) - s.K.r;
      if (d < near) { near = d; best = s; }
    }
    return best && sight(p, best.p, 0.6) ? best : null;
  }
  get hint() { const s = this.target; return s ? `${s.K.name} · ${Math.max(1, Math.ceil(s.hp))}/${s.K.hp}` : ''; }
  strike(s, dmg, bot = null) {
    if (s.hp <= 0 || s.state === 'gone') return;
    s.hp -= dmg; s.hit = 1; s.hurtAt = this.world.now(); s.nap = false;
    this.noise(s, 'barrel', 0.8);
    if (s.hp <= 0) {
      s.hp = 0;
      const ev = { type: 'hunt', id: s.id, kind: s.kind, bot: !!bot };
      if (bot?.inv) this.bots()?.act(bot, ev); else this.world.send(ev);
      this.die(s, this.world.now());   // в игре вместе ответ хозяина придёт позже
      return;
    }
    const q = bot ? (bot.prey ||= { av: bot.av, bot }) : (this.me ||= { av: this.player });
    // вдали от игрока зверь не ходит: сдачи даёт на глаз, со следующего кадра
    if (bot && !this.near.includes(s)) { if (s.K.dmg && s.rnd() < 0.3) this.owed.push([bot, s]); return; }
    if (s.K.dmg) this.rouse(s, q); else { this.scare(s, q); }
  }
  // столбики, в которые попадают болты и огонь
  shape(s) {
    return s.K.body.map(([f, y0, y1, r, head]) => ({ x: s.p.x + sin(s.yaw) * f, y: s.p.y, z: s.p.z + cos(s.yaw) * f, y0: y0 - s.low * 0.4, y1: y1 - s.low * 0.4, r, head: head ? -9 : 99 }));
  }
  marks() {
    return this.near.filter((s) => s.hp > 0).flatMap((s) => this.shape(s).map((m) => ({ ...m, hit: (head, id = 'bolt') => {
      if (id === 'flame') { if (this.time - (s.burnt || -1) < 0.1) return; s.burnt = this.time; }   // струя задевает сразу несколько столбиков, а жжёт один раз
      this.strike(s, weapon(head && WEAPONS[id + 'Head'] ? id + 'Head' : id).dmg);
    } })));
  }
  // урон взрывом и огнём: harm(точка) считают bomb.js и fire.js
  blast(harm) { for (const s of this.near) if (s.hp > 0) { const n = harm({ x: s.p.x, y: s.p.y, z: s.p.z }); if (n > 0) this.strike(s, n); } }
  die(s, when) {
    if (s.state === 'gone' || s.state === 'die') return;
    s.hp = 0; s.at = when; s.prey = null; this.become(s, this.near.includes(s) ? 'die' : 'gone'); s.v = 0;
    if (s.state === 'die') { this.voice(s, 'death'); this.noise(s, 'land', 1); }
  }
  back(s) { s.p.copy(s.home); s.hp = s.K.hp; s.k = 1; s.v = 0; s.hit = 0; s.nap = false; s.low = 0; s.prey = null; s.foe.av.vel.set(0, 0, 0); this.become(s, 'idle'); s.wait = 2 + s.rnd() * 5; }

  // ---------- каждый кадр ----------
  // want — жмут кнопку удара; active — героя можно ранить; here — герой в этом мире, а не в отдельном месте вроде Разлома
  update(dt, want, active, cam, here = true) {
    const pl = this.player, p = pl.pos, now = this.world.now(), zone = !here ? '' : p.y > -30 ? 'top' : p.y < -400 ? 'valley' : '';
    this.time += dt; this.active = active;
    if (zone === 'top') this.settle('top');
    this.prey = active ? [this.me ||= { av: pl }] : [];
    for (const b of this.bots()?.list || []) if (b.near && b.hp > 0 && !b.gone && !b.hidden && !b.indoor && !b.av.climbing) this.prey.push(b.prey ||= { av: b.av, bot: b });
    this.near = this.list.filter((s) => s.zone === zone && s.state !== 'gone' && flat(s.p, p) < NEAR);
    for (const [b, s] of this.owed.splice(0)) this.bots()?.wound(b, s.K.dmg, s.foe);
    this.cd -= dt;
    if (this.blow && (this.blow.at -= dt) <= 0) {
      const { s, held } = this.blow; this.blow = null;
      if (flat(s.p, p) < weapon(held).reach + s.K.r + s.K.long + 0.9) this.strike(s, weapon(held).dmg);
    }
    this.target = this.find();
    if (want && this.target && this.cd <= 0) {
      const s = this.target; pl.facing = atan2(s.p.x - p.x, s.p.z - p.z); pl.swingT = SWING; this.cd = SWING + 0.12; this.blow = { s, held: pl.held, at: SWING * 0.42 };
    }
    let spare = 0.8;   // мс на карты владений за кадр
    let clay = 3;   // мс на лепку новых фигур за кадр
    for (const s of this.list) {
      if (s.state === 'gone') {
        if (s.puppet) this.hide(s);
        if (now - s.at > RULES.mob[s.kind].respawnMs(s.id) && (s.zone !== zone || flat(s.home, p) > 45) && !this.covered?.(s.home)) this.back(s);
        continue;
      }
      if (!this.near.includes(s)) {
        if (s.puppet) this.hide(s);
        if (s.state === 'die') this.become(s, 'gone');
        else if ((s.hp < s.K.hp || s.state !== 'idle') && now - s.hurtAt > 15000) this.back(s);
        continue;
      }
      s.hit = max(0, s.hit - dt * 5);
      if (!s.map?.done && spare > 0) {
        const t = performance.now(); s.plan ||= this.survey(s);
        while (performance.now() - t < spare && !s.plan.next().done);
        spare -= performance.now() - t;
      }
      const x = s.p.x, z = s.p.z;
      if (s.state === 'die') { s.t += dt; s.k = min(1, (DIE - s.t) / 0.9); if (s.t > DIE) { this.become(s, 'gone'); continue; } } else this.think(s, dt);
      this.ground(s, dt);
      if (s.K.dmg && s.state !== 'die') this.shove(s, dt);
      if (dt > 0) s.vel.set((s.p.x - x) / dt, 0, (s.p.z - z) / dt);
      if (s.p.distanceTo(cam) > SHOW) { if (s.puppet) s.puppet.mesh.visible = s.puppet.shadow.visible = false; continue; }
      if (!s.puppet) { if (clay <= 0) continue; const t = performance.now(), ok = sculpt(s.kind, clay); clay -= performance.now() - t; if (!ok) continue; this.show(s); }
      this.pose(s, dt);
    }
  }
  // сквозь крупного зверя не пройти: мягко выталкивает героя
  shove(s, dt) {
    const pl = this.player, p = pl.pos, ux = sin(s.yaw), uz = cos(s.yaw), a = max(-s.K.long, min(s.K.long * 1.45, (p.x - s.p.x) * ux + (p.z - s.p.z) * uz)), dx = p.x - s.p.x - ux * a, dz = p.z - s.p.z - uz * a, d = hypot(dx, dz) || 1, deep = s.K.r + 0.35 - d;
    if (deep <= 0 || p.y > s.p.y + s.K.h * 0.8 || p.y < s.p.y - 1.5 || pl.climbing || pl.ride) return;
    pl.vel.x += dx / d * deep * 90 * dt; pl.vel.z += dz / d * deep * 90 * dt;
  }
  show(s) {
    const P = s.puppet = new Puppet(s.kind);
    P.shadow = new THREE.Mesh(this.blob, this.shade); P.shadow.renderOrder = 1;
    for (const m of [P.mesh, P.shadow]) { m.layers.set(s.zone === 'valley' ? this.layer : 0); this.scene.add(m); }
  }
  // Под экраном загрузки: слепить фигуру и отдать её видеокарте. Первый зверь каждого вида остаётся спрятанным,
  // чтобы видеокарта не забыла его шейдер
  get kinds() { return SHAPES; }
  warm(kind) {
    const all = this.ready ||= new Map();
    let m = all.get(kind);
    if (!m) { m = new Puppet(kind).mesh; m.frustumCulled = false; m.position.set(0, -3000, 0); all.set(kind, m); this.scene.add(m); }
    if (!all.has('тень')) { const q = new THREE.Mesh(this.blob, this.shade); q.position.set(0, -3000, 0); all.set('тень', q); this.scene.add(q); }
    m.visible = all.get('тень').visible = true;
  }
  warmed() { for (const m of this.ready?.values() || []) m.visible = false; }
  hide(s) { this.scene.remove(s.puppet.mesh, s.puppet.shadow); s.puppet.mesh.material.dispose(); s.puppet = null; }
  pose(s, dt) {
    const P = s.puppet, m = P.mesh, K = s.K;
    m.visible = P.shadow.visible = true;
    P.reset(); moveBeast(s, P, dt, this.time, this.gaze(s)); P.apply();
    _q.setFromAxisAngle(UP, s.yaw);
    // на склоне тело наклоняется, но не целиком: так естественнее
    _t.setFromUnitVectors(UP, _n.copy(UP).lerp(s.n, s.kind === 'dolgonog' ? 0.35 : 0.85).normalize());
    m.position.copy(s.p); m.quaternion.multiplyQuaternions(_t, _q);
    P.u.uHit.value = s.hit; P.u.uK.value = s.k;
    const w = K.r + 0.25;
    P.shadow.position.set(s.p.x, s.p.y + 0.05, s.p.z); P.shadow.quaternion.multiplyQuaternions(_t.setFromUnitVectors(UP, s.n), _q); P.shadow.scale.set(w * s.k, 1, (w + K.long * 0.9) * s.k);
  }
  // куда повёрнута голова: к тому, кого зверь заметил
  gaze(s) {
    const q = s.prey || (s.look && s.seen);
    return q ? max(-1.1, min(1.1, wrap(atan2(q.av.pos.x - s.p.x, q.av.pos.z - s.p.z) - s.yaw))) : 0;
  }
}
