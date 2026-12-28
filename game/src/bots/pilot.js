// Планер у ботов: шьют из шкур и костей с охоты, а с гор и больших деревьев слетают, а не слезают.
// Полёт тот же, что у игрока (glider.js); вдали от игрока бот скользит по той же прямой без физики.
import { RULES } from '../world.js';
import { GLIDE, turnTo } from '../glider.js';
import { groundAt, solidAt } from '../solids.js';
import { UW, uwInside, nearLake, inBeam } from '../underworld.js';

const DT = 1 / 30, HIGH = 14;                       // с меньшей высоты не летает, м
const FLAT = GLIDE.sink / GLIDE.speed * 1.12, STEEP = GLIDE.dive / GLIDE.fast * 0.9;   // самый пологий и самый крутой спуск (с запасом)
const RUNUP = 8, BLOCK = 0.5;                        // сколько пробежит до края, м
const TURNS = [0, 0.25, -0.25, 0.55, -0.55, 0.9, -0.9, 1.3, -1.3];
const hit = (x, y, z) => solidAt(x, y, z, 0, true);

export const Pilots = {
  // Сшить планер, когда накопились шкуры и кости. false — пока не из чего
  *sew(b) {
    if (b.inv.glider || !this.indoors(b).ok || b.away > this.world.now()) return false;
    const cost = RULES.recipes.glider.cost;
    if (Object.keys(cost).some((id) => this.total(b, id) < cost[id])) return false;
    return this.knows(b, 'glider') ? yield* this.produce(b, 'glider') : yield* this.learn(b, 'glider');
  },
  // Откуда прыгнуть и куда сесть, чтобы долететь поближе к (x, z). null — лететь некуда или мешают скалы.
  // Считает без случайных чисел: край в нескольких шагах, под ним обрыв, а дальше прямая без препятствий
  airway(b, x, z) {
    const p = b.av.pos, N = this.nav, to = Math.atan2(x - p.x, z - p.z), far = Math.hypot(x - p.x, z - p.z);
    let best = null;
    for (const turn of TURNS) {
      const a = to + turn, dx = Math.sin(a), dz = Math.cos(a);
      // до края идёт по ровному
      let d = 0, y = p.y, edge = -1;
      for (; d < RUNUP; d += BLOCK) {
        const h = groundAt(p.x + dx * (d + BLOCK), p.z + dz * (d + BLOCK), y + 0.6);
        if (h < y - 1.2) { if (groundAt(p.x + dx * (d + 3), p.z + dz * (d + 3), y + 0.6) < y - GLIDE.open - 2) edge = d; break; }
        if (h > y + 0.5 || hit(p.x + dx * (d + BLOCK), h + 1, p.z + dz * (d + BLOCK))) break;
        y = h;
      }
      if (edge < 0) continue;
      const ex = p.x + dx * edge, ez = p.z + dz * edge, goal = Math.max(20, far * Math.cos(turn) - edge);
      for (const tan of [FLAT, 0.24, STEEP]) {
        const land = this.descent(ex, y, ez, dx, dz, tan);
        // сел бы на самый гребень: soar держится до 2.8 м выше этой прямой, и унесёт дальше, чем проверено
        const over = land && this.descent(ex, y, ez, dx, dz, tan, 2.8);
        if (!over || Math.hypot(over.x - land.x, over.z - land.z) > 25) continue;
        const miss = Math.hypot(land.x - x, land.z - z);
        if (N.height(N.cell(land.x, land.z)) > 1e8 || nearLake(land.x, land.z) || miss > far - 25) continue;
        if (!best || miss < best.miss) best = { ...land, ex, ey: y, ez, a, tan, miss, goal };
      }
      if (best && best.miss < 40) break;
    }
    return best;
  },
  // Прямая вниз от края: где коснётся земли. null — задевает камень, дерево или дом, или улетает за край долины. lift — насколько выше обычного летит
  descent(ex, ey, ez, dx, dz, tan, lift = 0) {
    for (let d = 1; d < 420; d += 0.7) {
      const x = ex + dx * d, z = ez + dz * d, y = ey + 0.4 + lift - Math.max(0, d - 2) * tan - Math.min(2.6, d * 0.5);
      if (!uwInside(x, z, y + 2) || inBeam({ x, y, z })) return null;
      const g = groundAt(x, z, y + 0.3);
      if (g >= y - 0.1) return g < y + 1 && ey - g > HIGH && !hit(x, g + 1.2, z) ? { x, y: g, z } : null;
      for (const w of [0, 1.7, -1.7]) for (const h of [0.2, 1.3, 2.5]) if (hit(x + dz * w, y + h, z - dx * w)) return null;
    }
    return null;
  },
  // Слететь к (x, z). true — приземлился (или упал по дороге), false — отсюда не полететь, спускается пешком
  *soar(b, x, z) {
    if (!b.inv.glider || b.hp <= 0 || b.war || b.av.climbing || b.av.pos.y - UW.Y0 < HIGH) return false;
    const w = this.airway(b, x, z);
    if (!w) return false;
    const a = b.av, p = a.pos, yaw = w.a + Math.PI, was = b.doing;
    const flown = () => Math.hypot(p.x - w.ex, p.z - w.ez), line = () => w.ey - flown() * w.tan;
    const go = { mx: 0, my: 1, jump: false, grab: false, sprint: false, yaw, why: 'летит' };
    b.doing = 'летит на планере'; b.busy = true;
    let air = false, t = 0;
    try {
      for (; t < 60 && b.hp > 0; t += DT) {
        if (!b.near) {
          // вдали: до края пешком, дальше по прямой к месту посадки
          a.gliding ||= { a: w.a, turn: 0, t: 0 };
          const q = [w.x, w.y, w.z], h = Math.hypot(q[0] - p.x, q[2] - p.z), k = Math.min(1, (GLIDE.speed * DT) / Math.max(1e-4, h));
          a.facing = Math.atan2(q[0] - p.x, q[2] - p.z);
          p.set(p.x + (q[0] - p.x) * k, p.y + (q[1] - p.y) * k, p.z + (q[2] - p.z) * k);
          air = true; b.mile += h * k;
          yield null;
          if (k >= 1) { b.flights = (b.flights || 0) + 1; return true; }
          continue;
        }
        a.hasGlider = true;
        if (a.grounded && air) { b.flights = (b.flights || 0) + 1; return true; }
        if (a.climbing || a.swimming) return true;   // зацепился: дальше разберётся сам
        if (!a.grounded) {
          // подошёл игрок, а бот уже в воздухе: крыло раскрыто сразу
          if (air && !a.gliding && a.airT < 0.2 && p.y - groundAt(p.x, p.z, p.y) > 2) a.openGlider();
          air ||= !!a.gliding;
          // стик не до упора: иначе на лету хватается за каждую скалу рядом
          const off = turnTo(Math.atan2(w.x - p.x, w.z - p.z) - w.a), aim = Math.hypot(w.x - p.x, w.z - p.z) > 12 && Math.abs(off) < 1.2 ? yaw + off : yaw;
          yield { ...go, my: a.gliding ? 0.45 : 1, yaw: aim, jump: !a.gliding && a.canGlide(), sprint: !!a.gliding && p.y > line() + 1 };
        } else {
          if (t > 6) return false;   // не вышло разбежаться
          yield { ...go, jump: flown() < 0.9 || flown() > RUNUP + 4 };
        }
      }
      return true;
    } finally { if (!b.near) a.gliding = null; b.doing = was; }
  },
};
