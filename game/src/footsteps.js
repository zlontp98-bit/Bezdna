// Шаги противников, как в Rust: если бот или другой игрок идёт или бежит рядом, слышно его шаги (слева/справа, тише издалека),
// а на компасе сверху появляется значок шагов с той стороны, где он идёт. Сквозь стены тоже слышно — как в Rust.
import { sfx, groundSound } from './sound.js';

export const HEAR = 28;       // дальше этого шагов не слышно, м
const MOVE = 1.1;             // быстрее этого (м/с) — человек идёт, медленнее — стоит/топчется
const STRIDE = 1.5;           // шаг, м: столько надо пройти до следующего звука шага
const HOLD = 1.5;             // столько секунд значок ещё виден после того, как сосед остановился или ушёл дальше
const AVG = 0.35;             // скорость считаем за ~0.35 с: боты двигаются 30 раз в секунду, игроки по сети — рывками

export class Footsteps {
  constructor() {
    this.last = new Map();    // id → { x, y, z, acc, foot, seen }
    this.heard = [];          // для компаса: [{ id, a (угол на мир, как у меток), k (0..1 громкость) }]
  }

  // who: [{ id, x, y, z, quiet, ally }] — живые соседи; quiet — крадётся, шагов нет; ally — слышно, но без значка; me — позиция героя; cam — камера (для лево/право)
  update(dt, who, me, cam, quiet = false) {
    const now = (this.t = (this.t || 0) + dt), seen = new Set();
    for (const o of who) {
      seen.add(o.id);
      let s = this.last.get(o.id);
      if (!s) { this.last.set(o.id, { x: o.x, y: o.y, z: o.z, acc: 0, foot: 0, at: -9, v: 0 }); continue; }
      const step = Math.hypot(o.x - s.x, o.z - s.z);
      s.x = o.x; s.y = o.y; s.z = o.z; s.ally = o.ally;
      if (step > 6 || dt <= 0) continue;                        // телепорт/рывок — не шаги
      // кадр без сдвига (бот ещё не сделал свой шаг физики) не значит «встал»: смотрим среднюю скорость
      s.v += (step / dt - s.v) * Math.min(1, dt / AVG);
      const d = Math.hypot(o.x - me.x, o.z - me.z, (o.y - me.y) * 0.6);
      if (o.quiet || s.v < MOVE || d > HEAR) { s.acc = 0; continue; }
      s.at = now;                                               // идёт рядом — значок горит всё время, сквозь стены тоже
      s.acc += step;
      if (s.acc < STRIDE) continue;
      s.acc -= STRIDE; s.foot ^= 1;
      if (quiet) continue;
      const k = 1 - d / HEAR, vol = 0.08 + 0.62 * k * k;
      sfx('step_' + groundSound(o, o.y < -380), vol, pan(cam, o.x, o.z));
    }
    for (const id of this.last.keys()) if (!seen.has(id)) this.last.delete(id);
    this.heard.length = 0;
    for (const [id, s] of this.last) {
      if (s.ally || now - s.at > HOLD) continue;
      const d = Math.hypot(s.x - me.x, s.z - me.z);
      this.heard.push({ id, a: Math.atan2(-(s.x - me.x), -(s.z - me.z)), k: Math.max(0.6, 1 - d / HEAR) * (1 - (now - s.at) / HOLD * 0.6) });
    }
  }
}

// −1 слева … 1 справа относительно взгляда камеры (как в sound.js)
function pan(cam, x, z) {
  const dx = x - cam.position.x, dz = z - cam.position.z, l = Math.hypot(dx, dz);
  if (l < 1) return 0;
  const e = cam.matrixWorld.elements;
  return Math.max(-0.85, Math.min(0.85, (dx * e[0] + dz * e[2]) / l));
}
