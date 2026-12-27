// Боты-рыбаки: изучают и делают удочку, ловят рыбу, жарят её дома и едят, когда ранены: раны заживают быстрее. Рыба и шансы те же, что у игрока (fish.js).
// Сырую рыбу боты не едят, поэтому не травятся. Ловят в озере Долины луча, если оно есть, и в озере шахты, когда туда дошли.
import { waterAt, LAKE } from '../terrain.js';
import { groundAt } from '../solids.js';
import { UW, uwGround } from '../underworld.js';
import { FISH, FISH_FOOD, DEEP_Y, addFx, fishable, friedId, pickFish, rawId } from '../fish.js';
import { FRIED_MEAT, MEAT, MEAT_FOOD, cooks } from '../meat.js';
import { RULES } from '../world.js';
import { SWING } from '../swing.js';
import { FIRE } from '../storage.js';
import { ROUTES } from './routes.js';

const ANGLERS = new Set(['gatherer', 'coward', 'climber', 'builder']);   // кто любит рыбачить
const HUNGRY = 70, BREAK = 480000;   // ниже этого здоровья ест; столько отдыхает от рыбалки, мс
const DAYS = 260;                    // докуда от луча ищем берег, м
// Комки паутины у самых дорог по пещере: в гнёзда боты не ходят. Места и номера ставит spiders.js, здесь копия для похода вдали от игрока
export const SILK = [{ id: 'web:430:-2572', x: 42.97, y: -230.65, z: -257.2 }, { id: 'web:995:-1404', x: 99.45, y: -200.84, z: -140.4 }];
const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
// мясо с охоты (hunter.js) жарят и едят так же
const RAW = [...Object.keys(FISH).map(rawId), MEAT], FRIED = [...Object.keys(FISH).map(friedId), FRIED_MEAT], MEALS = { ...FISH_FOOD, ...MEAT_FOOD };
export const KEEP_FISH = { rod: 1, ...Object.fromEntries(FRIED.map((id) => [id, 2])) };   // не складывает в сундук

export const Fishers = {
  // Берега в долине: { x, z — где встать, at — куда закинуть }. Ищем один раз; воды нет — список пуст
  shores() {
    if (this._shores) return this._shores;
    const out = [], wet = [];
    for (let i = -DAYS; i <= DAYS; i += 6) for (let j = -DAYS; j <= DAYS; j += 6) {
      const x = UW.CX + i, z = UW.CZ + j, y = uwGround(x, z);
      if (y !== null && fishable(x, z, y + 1, waterAt, groundAt) !== null) wet.push([x, z]);
    }
    for (const [wx, wz] of wet) for (let k = 0; k < 8; k++) for (const d of [5, 8]) {
      const x = wx + Math.cos(k * Math.PI / 4) * d, z = wz + Math.sin(k * Math.PI / 4) * d, h = this.nav.height(this.nav.cell(x, z));
      const lv = waterAt(wx, wz, h);
      if (h > 1e8 || waterAt(x, z, h) > -1e8 || h - lv > 3 || h < lv - 0.2 || out.some((q) => flat(q, { x, z }) < 5)) continue;
      out.push({ x, z, at: { x: wx, y: lv, z: wz } });
    }
    return (this._shores = out);
  },
  // Одно дело рыбака. false — сейчас делать нечего
  *fish(b) {
    if (b.hp < HUNGRY && !b.fx && (yield* this.dine(b))) return true;
    if (b.away > this.world.now() || !this.indoors(b).ok) return false;
    if (yield* this.fry(b)) return true;
    if (!ANGLERS.has(b.trait)) return false;
    const cost = RULES.recipes.rod.cost;
    if (!b.inv.rod) {
      if (this.total(b, 'web') >= cost.web) return yield* (this.knows(b, 'rod') ? this.produce(b, 'rod') : this.learn(b, 'rod'));
      if (b.silkAt > this.world.now() || b.hp < 90 || this.rnd() > 0.05 || !this.silk().length) return false;
      b.silkAt = this.world.now() + BREAK * (1 + this.rnd());
      b.busy = true;
      yield* this.journey(b, 'silk');
      return true;
    }
    const now = this.world.now(), list = this.shores();
    if (!list.length || b.fishAt > now) return false;
    const p = b.av.pos, spot = list.filter((q) => flat(q, this.player.pos) > 4 && !this.list.some((c) => c !== b && c.float && flat(c.av.pos, q) < 5)).sort((q, r) => flat(q, p) - flat(r, p))[Math.floor(this.rnd() * 4)];
    b.fishAt = now + BREAK * (0.6 + this.rnd());
    if (!spot) return false;
    b.busy = true; b.doing = 'идёт рыбачить'; b.av.held = 'rod';
    if (yield* this.go(b, spot.x, spot.z, 1)) yield* this.angle(b, spot.at);
    return true;
  },
  // какие комки паутины сейчас можно собрать
  silk() { return SILK.filter((q) => { const at = this.world.auth.picked[q.id]; return !this.taken.has(q.id) && flat(q, this.player.pos) > 8 && (at === undefined || this.world.now() - at > RULES.web.respawnMs(q.id) + 3000); }); },
  // нужны ли боту нитки
  wantsSilk(b) { return ANGLERS.has(b.trait) && !b.inv.rod && this.total(b, 'web') < RULES.recipes.rod.cost.web; },
  // Дошёл до комка: снял с него нитки
  *unwind(b, o) {
    this.taken.set(o.id, b.id);
    try {
      this.face(b, o); b.doing = 'собирает нитки'; b.av.held = null;
      yield* this.wait(0.8, 'собирает нитки');
      if (b.hp > 0) this.act(b, { type: 'pick', id: o.id });
    } finally { this.taken.delete(o.id); }
  },
  // Стоит у воды и ловит несколько рыб
  *angle(b, at) {
    b.busy = true; b.doing = 'рыбачит';
    try {
      for (let n = 2 + Math.floor(this.rnd() * 4); n > 0 && b.hp > 0 && b.inv.rod; n--) {
        b.av.held = 'rod'; this.face(b, at); b.av.swingT = SWING;
        yield* this.wait(1, 'рыбачит');
        b.float = { at, dip: 0 };
        yield* this.wait(4 + this.rnd() * 8, 'рыбачит');
        if (b.hp <= 0) return;
        b.float.dip = 1;
        yield* this.wait(0.7, 'рыбачит');
        b.av.swingT = SWING; b.float = null;
        if (this.rnd() < 0.75) { const id = rawId(pickFish(this.rnd(), at.y < DEEP_Y)); b.inv[id] = (b.inv[id] || 0) + 1; b.fished = (b.fished || 0) + 1; }
        yield* this.wait(1.2, 'рыбачит');
      }
    } finally { b.float = null; b.av.held = null; }
  },
  // Дошёл до озера в шахте: спускается к самому берегу, ловит и возвращается на дорогу
  *lakeside(b) {
    const all = ROUTES['top>lake'], i = all.findLastIndex((q) => Math.hypot(q[0] - LAKE.x, q[2] - LAKE.z) < LAKE.r + 1.5 && q[1] > LAKE.level);
    if (i < 0) return;
    const line = all.slice(i), [qx, qy, qz] = line[0], to = Math.atan2(LAKE.z - qz, LAKE.x - qx);
    let at = null;   // куда закинуть: ближе к середине озера, где глубоко
    for (const turn of [0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2]) for (const d of [6, 8, 10, 4.5]) {
      const x = qx + Math.cos(to + turn) * d, z = qz + Math.sin(to + turn) * d;
      if (!at && fishable(x, z, qy, waterAt, groundAt) !== null) at = { x, y: LAKE.level, z };
    }
    if (!at || !(yield* this.trek(b, [...line].reverse()))) return;
    yield* this.angle(b, at);
    if (b.hp > 0) yield* this.trek(b, line);
  },
  // Пожарить дома всё, что поймал и добыл: бревно на штуку, как на костре
  *fry(b) {
    const raw = () => RAW.filter((id) => b.inv[id] > 0), n = raw().reduce((a, id) => a + b.inv[id], 0);
    if (n < 2 || b.inv.log < n || b.home.pause > this.world.now()) return false;
    const ok = yield* this.inside(b, function* () {
      b.doing = 'жарит еду';
      for (const id of raw()) while (b.inv[id] > 0 && b.inv.log > 0 && b.hp > 0) {
        yield* this.wait(FIRE.campfire.ms / 1000, 'жарит еду');
        if (b.hp <= 0) return;
        const out = cooks(id);
        b.inv[id]--; b.inv.log--; b.inv[out] = (b.inv[out] || 0) + 1;
      }
    }.bind(this));
    if (!ok) b.away = this.world.now() + 120000;
    return true;
  },
  // Ранен и есть жареное: съел, дальше раны заживают быстрее
  *dine(b) {
    const id = FRIED.find((q) => b.inv[q] > 0);
    if (!id) return false;
    b.doing = 'ест'; b.av.held = id;
    yield* this.wait(1.6, 'ест');
    b.av.held = null;
    if (b.hp > 0 && b.inv[id] > 0) { b.inv[id]--; b.ate = (b.ate || 0) + 1; b.fx = addFx(b.fx, MEALS[id].fx); }
    return true;
  },
  // Для рисования: поплавки ботов рядом с камерой. models — RemotePlayers.list
  floats(models, eye) {
    return this.list.filter((b) => b.float && b.near && flat(b.av.pos, eye) < 60 && models.get(b.id)?.m.root.visible).map((b) => ({ id: b.id, ...b.float, m: models.get(b.id).m }));
  },
};
