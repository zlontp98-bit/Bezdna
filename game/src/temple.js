import { sfx } from './audio-engine.js';
import { UW } from './underworld.js';
import { TEMPLE_FLOOR } from './valley-plan.js';
import { buildTemple } from './temple-view.js';

const seals = [
  [4, 0, 14],
  [0, 4, -15],
];
const resetTime = 600000;

export class Temple {
  constructor(expedition) {
    this.exp = expedition;
    this.state = expedition.state.temple ??= { bits: 0 };
    this.view = buildTemple(expedition.scene, seals);
    this.view.sync(this.state);
  }
  update(now = Date.now()) {
    const { player, valley } = this.exp,
      s = this.state;
    const x = player.pos.x - UW.CX,
      z = player.pos.z - UW.CZ,
      y = player.pos.y - UW.Y0 - TEMPLE_FLOOR;
    this.view.root.visible = valley;
    this.near = valley && Math.hypot(x, z) < 36 && Math.abs(y) < 17;
    this.target = null;
    if (!this.near) {
      // Дверь никогда не закроется на игроке, даже при загрузке сохранения в комнате.
      if (s.ready && now >= s.ready && Math.hypot(x, z) > 36) {
        s.bits = 0;
        delete s.ready;
        this.view.sync(s);
        this.exp.save();
      }
      return;
    }
    this.guide = s.ready
      ? now < s.ready
        ? 'Новый лут через ' + Math.ceil((s.ready - now) / 60000) + ' мин'
        : 'Выйди за пределы храма'
      : s.bits === 3
        ? 'Сокровищница открыта'
        : s.bits === 1
          ? '1/2 · Поднимись на галерею'
          : s.bits === 2
            ? '1/2 · Ищи печать во дворе'
            : '0/2 · Найди две печати';
    if (!player.grounded || player.down || player.ride) return;
    for (const [i, [a, b, c]] of seals.entries()) {
      if (!(s.bits & (1 << i)) && Math.abs(y - b) < 1.5 && Math.hypot(x - a, z - c) < 2.65)
        return (this.target = { bit: 1 << i, icon: '✦', hint: 'Зажечь печать' });
    }
    if (Math.abs(y) < 1.6) {
      if (s.bits !== 3 && Math.hypot(x + 10, z) < 3) return (this.target = { icon: '🔒', hint: this.guide });
      if (s.bits === 3 && !s.ready && Math.hypot(x + 15, z) < 2.6)
        return (this.target = { chest: true, icon: '🎁', hint: s.left ? 'Забрать остаток' : 'Открыть сундук' });
    }
  }
  act(now = Date.now()) {
    const t = this.update(now),
      s = this.state;
    if (!t) return;
    const { toast, inv } = this.exp;
    if (t.bit) {
      s.bits |= t.bit;
      sfx(s.bits === 3 ? 'gate' : 'seal', .84);
      toast(s.bits === 3 ? 'Врата сокровищницы открылись!' : 'Печать зажжена · 1/2');
    } else if (t.chest) {
      if (!s.left) sfx('chest');
      const { left } = inv.collect(s.left ?? { glub: 12, gear: 2, rope_coil: 1, grip_resin: 1 });
      if (Object.keys(left).length) {
        s.left = left;
        toast('Освободи место · Остаток в сундуке');
      } else {
        delete s.left;
        s.ready = now + resetTime;
        toast('Сокровища собраны · Храм обновится через 10 мин');
      }
    } else return toast(t.hint);
    this.view.sync(s);
    this.exp.save();
  }
}
