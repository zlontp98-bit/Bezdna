import { sfx } from './audio-engine.js';
import { UW, inBeam } from './underworld.js';
import { TEMPLE_FLOOR } from './valley-plan.js';
import { HALF, SEALS, SECRETS, VAULT, secretLoot } from './temple-plan.js';
import { buildTemple } from './temple-view.js';

export const VAULT_MS = 600000,
  SECRET_MS = 1200000;
const spot = ([x, , z]) => [UW.CX + x, UW.CZ + z];
const outside = (x, z) => Math.max(Math.abs(x), Math.abs(z)) > HALF + 12;

export class Temple {
  constructor(expedition) {
    this.exp = expedition;
    this.state = expedition.state.temple ??= { bits: 0 };
    this.state.rooms ??= {};
    this.view = buildTemple(expedition.scene, SEALS);
    this.view.sync(this.state);
  }
  // Двери закрываются, только когда игрок ушёл из храма, даже если игру загрузили в комнате.
  restock(now) {
    const s = this.state;
    let changed = false;
    if (s.ready && now >= s.ready) {
      s.bits = 0;
      delete s.ready;
      changed = true;
    }
    for (const [id, r] of Object.entries(s.rooms))
      if (r.ready && now >= r.ready) {
        delete s.rooms[id];
        changed = true;
      }
    if (!changed) return;
    this.view.sync(s);
    this.exp.save();
  }
  update(now = Date.now()) {
    const { player, valley } = this.exp,
      s = this.state;
    const x = player.pos.x - UW.CX,
      z = player.pos.z - UW.CZ,
      y = player.pos.y - UW.Y0 - TEMPLE_FLOOR;
    this.view.root.visible = valley;
    this.near = valley && Math.max(Math.abs(x), Math.abs(z)) < HALF + 10 && y > -5 && y < 40;
    this.target = null;
    if (!this.near) {
      if (outside(x, z)) this.restock(now);
      return;
    }
    this.guide = inBeam(player.pos, 4)
      ? 'Осторожно: луч сжигает!'
      : s.ready
        ? 'Ищи тайные комнаты'
        : s.bits === 3
          ? 'Сокровищница открыта на 1 этаже'
          : s.bits === 1
            ? '1/2 · Печать на 3 этаже'
            : s.bits === 2
              ? '1/2 · Печать на 2 этаже'
              : '0/2 · Печати на 2 и 3 этаже';
    if (!player.grounded || player.down || player.ride) return;
    const by = ([a, b, c], reach) => Math.abs(y - b) < 1.5 && Math.hypot(x - a, z - c) < reach;
    for (const [i, seal] of SEALS.entries())
      if (!(s.bits & (1 << i)) && by(seal, 2.65)) return (this.target = { bit: 1 << i, icon: '✦', hint: 'Зажечь печать' });
    if (s.bits !== 3 && by(VAULT.door, 3)) return (this.target = { icon: '🔒', hint: this.guide });
    if (s.bits === 3 && !s.ready && by(VAULT.chest, 2.6))
      return (this.target = { chest: true, at: spot(VAULT.chest), icon: '📦', hint: s.left ? 'Забрать остаток' : 'Открыть сундук' });
    for (const { id, door, chest } of SECRETS) {
      const r = s.rooms[id];
      if (!r && by(door, 2.4)) {
        const key = !!this.exp.inv?.has('temple_key');
        return (this.target = { room: id, key, at: spot(door), icon: key ? '🗝️' : '🔒', hint: this.exp.inv?.free ? 'Открыть' : key ? 'Открыть ключом' : 'Нужен ключ храма · Ищи в бочках' });
      }
      if (r && !r.ready && by(chest, 2.6)) return (this.target = { room: id, chest: true, at: spot(chest), icon: '📦', hint: 'Открыть тайный сундук' });
    }
  }
  // Забрать содержимое. Что не влезло, остаётся в сундуке.
  take(box, ms, now) {
    sfx('chest');
    const { left } = this.exp.inv.collect(box.left);
    if (Object.keys(left).length) {
      box.left = left;
      this.exp.toast('Освободи место · Остаток в сундуке');
      return;
    }
    delete box.left;
    box.ready = now + ms;
    this.exp.toast('Сокровища собраны');
  }
  act(now = Date.now()) {
    const t = this.update(now),
      s = this.state;
    if (!t) return;
    const { toast, inv } = this.exp;
    if (t.bit) {
      s.bits |= t.bit;
      sfx(s.bits === 3 ? 'gate' : 'seal', 0.84);
      toast(s.bits === 3 ? 'Врата сокровищницы открылись!' : 'Печать зажжена · 1/2');
    } else if (t.room && t.chest) this.take(s.rooms[t.room], SECRET_MS, now);
    else if (t.key && inv.pay({ temple_key: 1 })) {
      s.rooms[t.room] = { left: secretLoot() };
      sfx('gate', 0.84);
      toast('Тайная комната открыта!');
    } else if (t.chest) {
      s.left ??= { glub: 16, gear: 2, ration: 2 };
      this.take(s, VAULT_MS, now);
    } else return toast(t.hint);
    this.view.sync(s);
    this.exp.save();
  }
}
