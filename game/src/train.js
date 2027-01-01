// Поезд «Глубинник»: сам ходит по кольцу от остановки к остановке, внутри можно стоять, ходить и вести его с пульта.
import * as P from './station-plan.js';
const { sin, cos, abs, min, max, hypot, atan2, asin, sqrt, sign, tan } = Math;
export const RUN = { top: 14, back: 7, acc: 1.9, brake: 4.2, stop: 3, call: 24, auto: 12, wait: 14 };
const near = (v, list, r) => list.some((q) => abs(v - q) < r);
const RIBS = Array.from({ length: 9 }, (_, i) => -7.3 + i * 1.825), SEATS = Array.from({ length: 5 }, (_, i) => -4.7 + i * 2.35);
const STEP = [[2.2, 1.0], [2.5, 0.55], [2.85, 0.12]];

// Высота пола вагона c в его осях; null — мимо вагона, 60 — стенка. h — высота точки над рельсом
export function carFloor(c, x, z, h) {
  const w = abs(x), i = c.id;
  if (abs(z) > c.half - 0.12) {
    if (i === 'loco' && z < 0 && z > -11.6 && w < 1.5 && h < 3.4) return 60;       // челюсть-отбойник
    return null;
  }
  const gap = near(z, c.doors, 0.62);
  if (gap && w > 1.8 && w < 2.85 && h < 2) { for (const [e, y] of STEP) if (w < e) return h > y - 0.62 ? y : null; }
  if (w > 1.85) return null;
  const roof = i === 'loco' ? 4.35 + 0.85 * Math.exp(-(((z + 5.6) / 4.2) ** 2)) : 4.55;
  if (h > roof - 0.65) return roof;
  if (h < c.floor - 1.05) return 60;                                                // под вагоном не пройти
  if (w > 1.4) return gap || (i === 'cargo' && !near(z, RIBS, 0.24)) ? c.floor : 60;
  if (i === 'loco') return z < -7.5 || z > -3.95 ? 60 : hypot(x, z + 6.2) < 0.4 ? 2.1 : c.floor;
  if (i === 'cabin') return z < -7 || z > 6.4 ? 60 : w > 0.66 && near(z, SEATS, 0.75) ? 2.02 : c.floor;
  return abs(z) > 7.7 ? 60 : c.floor;
}

export class Train {
  constructor(s = P.STOPS[0].s) {
    // goal — номер остановки, куда едет сам; left — сколько метров до неё (минус — назад); wait — сколько ещё стоять
    this.s = P.wrap(s); this.v = 0; this.goal = null; this.left = 0; this.wait = RUN.wait; this.driving = false; this.aboard = null;
    this.cars = P.CARS.map((c) => ({ ...c, x: 0, y: 0, z: 0, yaw: 0, tilt: 0, c: 1, k: 0, t: 0 }));
    this.pose();
  }
  pose() {
    for (const c of this.cars) {
      const m = this.s - c.back, a = P.railAt(m + c.half * P.TRAIN.bogie).p, b = P.railAt(m - c.half * P.TRAIN.bogie).p;
      const dx = a[0] - b[0], dy = a[1] - b[1], dz = a[2] - b[2], l = hypot(dx, dz);
      c.x = (a[0] + b[0]) / 2; c.y = (a[1] + b[1]) / 2; c.z = (a[2] + b[2]) / 2; c.yaw = atan2(-dx, -dz); c.tilt = atan2(dy, l); c.t = dy / l; c.c = cos(c.yaw); c.k = sin(c.yaw);
    }
  }
  local(c, x, z) { const dx = x - c.x, dz = z - c.z; return [dx * c.c - dz * c.k, dx * c.k + dz * c.c]; }
  world(c, x, h, z) { return [c.x + x * c.c + z * c.k, c.y + h - z * c.t, c.z - x * c.k + z * c.c]; }
  // Пол поезда в точке мира или null. 60 — стенка вагона
  floor(x, z, y) {
    if (abs(y - this.cars[1].y) > 14) return null;
    for (const c of this.cars) {
      const dx = x - c.x, dz = z - c.z; if (dx * dx + dz * dz > 150) continue;
      const lx = dx * c.c - dz * c.k, lz = dx * c.k + dz * c.c; if (abs(lx) > 2.9 || abs(lz) > c.half + 1.7) continue;
      const base = c.y - lz * c.t, h = y - base; if (h < -1.6 || h > 9) continue;
      const f = carFloor(c, lx, lz, h); if (f !== null) return f === 60 ? 60 : base + f;
    }
    return null;
  }
  // На каком вагоне стоит (или висит) герой: вернёт вагон и место в его осях
  // keep — вагон, в котором герой только что подпрыгнул: в воздухе он летит вместе с вагоном
  on(p, hang, keep) {
    for (const c of this.cars) {
      const [x, z] = this.local(c, p.x, p.z); if (abs(x) > (hang ? 2.7 : 1.95) || abs(z) > c.half + 0.3) continue;
      const h = p.y - (c.y - z * c.t), f = carFloor(c, x, z, h + 0.3);
      if (hang || c === keep ? h > -0.6 && h < 6 : f !== null && f < 60 && f > 1.05 && abs(h - f) < 0.5) return { c, x, z, h };
    }
    return null;
  }
  get atHall() { return P.wrap(this.s + 11) < P.HALL.half * 2 + 56; }
  // Ближайшая остановка в сторону dir, до которой успеет затормозить: [номер, метры]
  next(dir) {
    const near = this.v * this.v / (2 * RUN.stop) + 1;
    return P.STOPS.map((q) => { const d = dir > 0 ? P.ahead(this.s, q.s) : P.ahead(q.s, this.s); return [q.i, (d < near ? d + P.RING.total : d) * dir]; }).sort((a, b) => abs(a[1]) - abs(b[1]))[0];
  }
  // Ехать к остановке: по кругу вперёд (или назад, если его так оставили)
  call(stop, dir = 1) {
    const q = P.STOPS[stop], near = this.v * this.v / (2 * RUN.stop); let d = dir > 0 ? P.ahead(this.s, q.s) : P.ahead(q.s, this.s);
    if (d > P.RING.total - 0.05) d = 0; if (d < near) d += P.RING.total;
    this.goal = stop; this.left = d * dir;
  }
  // stick — стик у пульта: вперёд и назад, −1…1
  step(dt, stick) {
    let go = 0;
    if (this.driving) {
      this.goal = null; this.wait = RUN.wait / 2;
      if (stick > 0.2) this.v += (this.v < 0 ? RUN.brake : RUN.acc) * stick * dt;
      else if (stick < -0.2) this.v += (this.v > 0 ? RUN.brake : RUN.acc) * stick * dt;
      if (abs(this.v) < 0.25 && abs(stick) < 0.2) this.v = 0;
      this.v = P.clamp(this.v, -RUN.back, RUN.top); go = this.v * dt;
    } else if (this.goal !== null) {
      const d = sign(this.left), top = this.quiet ? RUN.call : d < 0 ? RUN.back : RUN.auto;
      this.v = d * min(max(0, this.v * d) + (this.quiet ? 6 : RUN.acc) * dt, max(top, this.v * d - RUN.stop * dt), sqrt(2 * RUN.stop * abs(this.left)) + 0.05);
      if (abs(this.left) < max(0.02, abs(this.v) * dt)) { go = this.left; this.v = 0; this.goal = null; this.wait = this.called ? RUN.wait * 1.6 : RUN.wait; this.called = false; } else { go = this.v * dt; this.left -= go; }
    } else if (this.v) { this.v = abs(this.v) < RUN.stop * dt ? 0 : this.v - sign(this.v) * RUN.stop * dt; go = this.v * dt; }
    else if ((this.wait -= dt) <= 0) this.call(this.next(1)[0]);                   // постоял — и дальше по кругу
    if (go) { this.s = P.wrap(this.s + go); this.pose(); }
    return go;
  }
  // Кто стоит на дороге — отодвигаем вбок, к стене. Возвращает true, если пришлось
  shove(p, r = 0.35) {
    for (const c of this.cars) {
      const dx = p.x - c.x, dz = p.z - c.z; if (dx * dx + dz * dz > 170) continue;
      const [x, z] = this.local(c, p.x, p.z), h = p.y - (c.y - z * c.t), side = 1.9 + r;
      if (abs(x) > side || abs(z) > c.half + (c.id === 'loco' && z < 0 ? 1.9 : 0.3) || h > 1.0 || h < -2) continue;
      const q = this.world(c, (this.atHall && abs(c.z - P.HALL.z) < P.HALL.half + 8 ? -1 : sign(x) || 1) * (side + 0.02), h, z); p.x = q[0]; p.z = q[2]; return true;
    }
    return false;
  }
}
