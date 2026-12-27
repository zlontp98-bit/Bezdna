// Драка игроков в игре вместе. Другие игроки выглядят для Duel (bots/fight.js) так же, как боты:
// список с именем, здоровьем и местом. Удар уходит хозяину игры, он проверяет и передаёт тому, в кого попали;
// урон каждый снимает себе сам. Включает драки хозяин (окно «Вместе»).
import { sfx } from './sound.js';
import { weapon } from './bots/fight.js';

const SAFE = 5;   // столько секунд после возрождения игрока не ранить

export class Rivals {
  // inside — мы сами в экспедиции (там отдельное место); can — можно ли нас ранить; hurt(n) — снять здоровье
  constructor({ coop, player, vitals, can, inside }) {
    Object.assign(this, { coop, player, vitals, can, inside, hero: null, safe: 0, was: false });
    coop.weapon = weapon;
    coop.hp = () => vitals.hp;
    coop.onHit = (p, W) => this.hit(p, W);
  }
  get list() {
    const c = this.coop, out = [];
    if (!c.pvp) return out;
    for (const p of c.peers.values()) {
      const P = p.pose;
      if (P && P[17] && !!p.e === !!this.inside()) out.push({ id: p.id, name: p.name, hp: p.hp ?? 100, av: { pos: { x: P[0], y: P[1], z: P[2] } } });
    }
    return out;
  }
  // наш удар или болт дошёл до цели (вызывают Duel и Crossbow); урон считает тот, в кого попали
  wound(b, dmg, by, tool = this.player.held || '') { sfx('barrel', 0.8); this.coop.strike(b.id, tool); }
  // можно ли этому игроку ранить нас, хоть ударом, хоть взрывом
  foe(id) { return !this.coop.peers.has(id) || this.coop.pvp; }
  hit(p, W) {
    const me = this.player.pos, P = p.pose;
    if (!this.harm(W.dmg, p.id) || !P) return;
    const dx = me.x - P[0], dz = me.z - P[2], d = Math.hypot(dx, dz) || 1;
    this.player.vel.x += dx / d * 3; this.player.vel.z += dz / d * 3;
  }
  // снять здоровье; true — рана прошла
  harm(n, by, why = 'pvp') {
    if (!this.can() || this.safe > 0 || !this.foe(by)) return false;
    this.vitals.hurt(n, why);
    if (this.vitals.dead && this.coop.peers.has(by)) this.coop.slain(by);
    return true;
  }
  update(dt) {
    this.safe -= dt;
    const dead = this.vitals.dead;
    if (this.was && !dead) this.safe = SAFE;
    this.was = dead;
  }
}
