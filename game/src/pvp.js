// Драка игроков в игре вместе. Другие игроки выглядят для Duel (bots/fight.js) так же, как боты:
// список с именем, здоровьем и местом. Удар уходит хозяину игры, он проверяет и передаёт тому, в кого попали;
// урон каждый снимает себе сам. Включает драки хозяин (окно «Вместе»).
import { sfx } from './sound.js';
import { weapon } from './bots/fight.js';
import { shoved } from './shove.js';

const BLAME = 15; // разбился за столько секунд после толчка — победил тот, кто столкнул
const SAFE = 5;   // столько секунд после возрождения игрока не ранить

export class Rivals {
  // inside — мы сами в экспедиции (там отдельное место); can — можно ли нас ранить; hurt(n) — снять здоровье
  // say(текст) — подсказка на экран
  constructor({ coop, player, vitals, can, inside, say = () => {} }) {
    Object.assign(this, { coop, player, vitals, can, inside, say, hero: null, safe: 0, was: false, pushed: null });
    coop.onPush = (p) => this.pushedBy(p);
    coop.weapon = weapon;
    coop.hp = () => vitals.hp;
    coop.onHit = (p, W) => this.hit(p, W);
  }
  get list() {
    const c = this.coop, out = [];
    if (!c.pvp) return out;
    for (const p of c.peers.values()) {
      const P = p.pose;
      if (P && P[17] && !!p.e === !!this.inside()) out.push({ id: p.id, name: p.name, hp: p.hp ?? 100, av: { pos: { x: P[0], y: P[1], z: P[2] }, climbing: P[18] === 2 } });
    }
    return out;
  }
  // наш удар или болт дошёл до цели (вызывают Duel и Crossbow); урон считает тот, в кого попали
  wound(b, dmg, by, tool = this.player.held || '') { sfx('barrel', 0.8); this.coop.strike(b.id, tool); }
  // толкаем того, кто лезет: удержится ли, решит его телефон
  shove(b) { sfx('barrel', 0.6); this.coop.push(b.id); }
  // нас толкнул игрок p
  pushedBy(p) {
    const P = p.pose, me = this.player;
    if (!P || !me.climbing || !this.can() || this.safe > 0 || !this.foe(p.id)) return;
    const fell = shoved(me, { pos: { x: P[0], y: P[1], z: P[2] }, climbing: P[18] === 2 });
    sfx(fell ? 'bonk' : 'barrel', 0.8);
    this.say(fell ? `${p.name} столкнул тебя! Жми «Хват»` : `${p.name} толкает тебя!`);
    if (fell) this.pushed = { by: p.id, t: BLAME };
  }
  // можно ли этому игроку ранить нас, хоть ударом, хоть взрывом
  foe(id) { return !this.coop.peers.has(id) || this.coop.pvp; }
  hit(p, W) {
    const me = this.player.pos, P = p.pose;
    if (P) this.player.hitFrom = { x: P[0], z: P[2] };   // в какую сторону отшатнуться
    if (!this.harm(W.dmg, p.id) || !P) return;
    const dx = me.x - P[0], dz = me.z - P[2], d = Math.hypot(dx, dz) || 1;
    const k = 3 * (W.push ?? 1);
    this.player.vel.x += dx / d * k; this.player.vel.z += dz / d * k;
  }
  // снять здоровье; true — рана прошла
  harm(n, by, why = 'pvp') {
    if (!this.can() || this.safe > 0 || !this.foe(by)) return false;
    this.vitals.hurt(n, why);
    if (this.vitals.dead) { this.pushed = null; if (this.coop.peers.has(by)) this.coop.slain(by); }
    return true;
  }
  update(dt) {
    this.safe -= dt;
    const dead = this.vitals.dead;
    if (this.pushed) {
      if (dead) { if (!this.was && this.coop.peers.has(this.pushed.by)) this.coop.slain(this.pushed.by); this.pushed = null; }
      else if ((this.pushed.t -= dt) <= 0 || this.player.climbing) this.pushed = null;   // удержался сам
    }
    if (this.was && !dead) this.safe = SAFE;
    this.was = dead;
  }
}
