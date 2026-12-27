// Охота у ботов: идут к зверю в долине и бьют его, добыча по тем же правилам, что у игрока (beasts.js).
// Мясо жарят и едят, когда ранены (fisher.js). На опасных ходят только смелые с копьём или арбалетом.
const REST_MS = 600000;    // столько отдыхает от охоты
const RANGE = 130;         // дальше от себя зверя не ищет, м
const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export const Hunters = {
  // по силам ли боту такой зверь
  canHunt(b, foe) {
    const bow = this.ranged(b);
    if (foe.kind === 'ushan') return true;
    if (foe.kind === 'dolgonog') return bow;   // пешком его не догнать
    return b.T.brave > 0 && b.hp >= 85 && (bow || b.arms === 'spear');
  },
  prey(b) {
    const p = b.av.pos;
    return this.animals().filter((f) => !this.taken.has(f.id) && this.canHunt(b, f) && flat(f.av.pos, p) < RANGE && flat(f.av.pos, this.player.pos) > 12)
      .sort((f, g) => flat(f.av.pos, p) - flat(g.av.pos, p))[0];
  },
  // Одна охота. false — не сейчас: пусть займётся другим делом
  *hunt(b) {
    const now = this.world.now();
    if (b.huntAt > now || b.hp < 70 || !this.animals().length) return false;
    if (b.huntAt === undefined) { b.huntAt = now + this.rnd() * REST_MS; return false; }   // чтобы не все разом
    const foe = this.prey(b);
    b.huntAt = now + (foe ? REST_MS * (0.8 + this.rnd()) : 60000);
    if (!foe) return false;
    this.taken.set(foe.id, b.id);
    try {
      b.busy = true; b.doing = 'охотится: ' + foe.name; b.av.held = b.arms;
      // зверь не стоит на месте: подходит в два захода
      for (let n = 0; n < 2 && !this.over(foe) && flat(foe.av.pos, b.av.pos) > 12; n++) {
        const q = foe.av.pos;
        if (!(yield* this.go(b, q.x, q.z, 8)) || b.hp <= 0) return true;
      }
      if (this.over(foe) || flat(foe.av.pos, b.av.pos) > 34) return true;
      yield* this.fight(b, foe);
      if (this.over(foe) && b.hp > 0) b.hunted = (b.hunted || 0) + 1;
    } finally { this.taken.delete(foe.id); }
    return true;
  },
};
