// Толчки у ботов: сталкивают со стены чужого, который лезет рядом, и сами срываются от толчков (правила — shove.js).
import { SHOVE, canShove, shoved, strongEnough } from '../shove.js';
import { sfx } from '../sound.js';

const DT = 1 / 30;
const WIND = 0.35;            // замах бота дольше, чем у игрока: успеваешь отползти, с
const BLAME = 15000;          // разбился за столько мс после толчка — победил тот, кто столкнул
const TRUCE = 8 * 60000;      // чужих ботов без ссоры толкают не чаще

export const Shovers = {
  // достаёт ли b до foe на стене; вдали от игрока боты скользят без физики и не лезут — там не толкаются
  reaches(b, foe) { return !foe.spider && !foe.beast && b.near && !b.av.down && (foe === this.hero || foe.near) && !this.over(foe) && canShove(b.av, foe.av) && strongEnough(b.av); },
  // замахнуться; толчок дойдёт в shoving. false — рука ещё занята
  heave(b, foe) {
    if (b.push) return false;
    b.push = { foe, t: WIND };
    return true;
  },
  shoving(b) {
    const s = b.push, a = b.av;
    if (!s) return;
    const was = s.t;
    s.t -= DT;
    if (was > SHOVE.at && s.t <= SHOVE.at) { a.shoveAt(s.foe.av.pos); if (this.heard(a.pos)) sfx('swing', 0.4); }
    if (s.t > 0) return;
    b.push = null;
    if (b.hp <= 0 || !this.reaches(b, s.foe)) return;
    if (a.climbing) a.spend(SHOVE.cost);
    if (this.rnd() > 0.1 + b.T.clumsy * 0.15) this.shove(s.foe, b);
  },
  // t на стене толкнул by (бот или this.hero — игрок)
  shove(t, by) {
    const mine = t === this.hero, fell = shoved(t.av, by.av, this.rnd);
    if (this.heard(t.av.pos)) sfx(fell ? 'bonk' : 'barrel', mine || by === this.hero ? 0.8 : 0.4);
    if (mine) { this.say(fell ? `${by.name} столкнул тебя! Жми «Хват»` : `${by.name} толкает тебя!`); return fell; }
    const now = this.world.now();
    t.shover = { by, until: now + BLAME }; t.rest = 0;
    if (by === this.hero) { t.grudge = now + 300000; this.say(fell ? `${t.name} сорвался!` : `${t.name} удержался`); }
    // ловкий успеет схватиться, неуклюжий — реже; сил и высоты может всё равно не хватить
    if (fell) { t.deft = this.rnd() > 0.35 + t.T.clumsy * 0.35; t.push = null; }
    return fell;
  },
  // Столкнули: летит и тянется обратно к стене
  clutch(b) {
    const a = b.av, { nx, nz } = a.loose;
    return { mx: 0, my: b.deft ? 1 : 0, jump: false, grab: !!b.deft && a.climbCd <= 0, sprint: false, yaw: Math.atan2(nx, nz), why: 'падает' };
  },
  // После толчка: разбился — победа за тем, кто столкнул; встал на ноги — даёт сдачи
  landed(b) {
    const s = b.shover;
    if (!s) return;
    if (b.hp <= 0) {
      b.shover = null;
      if (s.until > this.world.now() && !b.slain) { b.slain = s.by.name; b.killer = s.by; if (s.by !== this.hero) s.by.wins = (s.by.wins || 0) + 1; }
    } else if (s.until < this.world.now()) b.shover = null;
    else if (b.av.grounded && !b.av.down && this.steady(b)) { b.shover = null; if (!this.over(s.by)) this.react(b, s.by); }
  },
  // Раз в секунду: не лезет ли рядом чужой. Толкает обидчика, задира — кого угодно, но редко. true — толкнул
  jostle(b) {
    if (!b.near || b.push || b.hp < 50 || !(b.T.brave > 0) || b.indoor || b.av.swimming || (b.war && b.war.run)) return false;
    const now = this.world.now(), H = this.hero, war = b.war?.foe;
    const angry = war === H || b.grudge > now || b.band?.me || (b.T.nosy && now > b.pickAt && H.hp() > 40);
    if (angry && this.reaches(b, H)) {
      if (war !== H && !(b.grudge > now)) b.pickAt = now + (5 + this.rnd() * 4) * 60000;
      return this.heave(b, H);
    }
    const foe = this.list.find((c) => c !== b && !this.friends(b, c) && c.hp > 0 && c.av.climbing && (war === c || (b.T.nosy && !(b.truce > now) && !(c.truce > now))) && this.reaches(b, c));
    if (!foe) return false;
    if (war !== foe) b.truce = foe.truce = now + TRUCE;
    return this.heave(b, foe);
  },
};
