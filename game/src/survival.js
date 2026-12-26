// Лагерь хранится в той же записи, что и инвентарь. Перенос предмета между
// рюкзаком и сундуком всегда сохраняется одним снимком, включая состояние кирки.
import { BAG, HOT, ITEMS, moveStack, moveCell } from './inventory.js';

export const BED_CD = 60_000;
export const DEPLOY = ['bedroll', 'stash'];
export function remaining(bed, now = Date.now()) {
  return Math.max(0, Math.ceil(((bed.until || 0) - now) / 1000));
}
export class Survival {
  constructor(inv) {
    this.inv = inv;
    this.state = inv.camp ??= { next: 1, objects: [], death: null };
  }
  get objects() {
    return this.state.objects;
  }
  get beds() {
    return this.objects.filter((o) => o.kind === 'bedroll');
  }
  save() {
    this.inv.pick = -1;
    this.inv.changed();
    this.inv.store.flush?.();
  }
  place({ x, y, z, yaw }, kind) {
    const inv = this.inv;
    if (!DEPLOY.includes(kind) || inv.held?.id !== kind || this.state.death) return;
    const id = this.state.next++;
    const obj = { id, kind, x, y, z, yaw };
    if (kind === 'bedroll') {
      obj.name = 'Спальник ' + id;
      obj.until = 0;
    } else obj.slots = Array(BAG).fill(null);
    this.objects.push(obj);
    if (!--inv.held.n) inv.slots[inv.active] = null;
    this.save();
    return obj;
  }
  rename(bed, value) {
    const name = value.trim().replace(/\s+/g, ' ').slice(0, 28);
    if (!name || !this.beds.includes(bed)) return false;
    bed.name = name;
    this.save();
    return true;
  }
  packUp(obj) {
    if (!this.objects.includes(obj) || !DEPLOY.includes(obj.kind) || remaining(obj) || obj.slots?.some(Boolean))
      return false;
    if (!moveStack([{ id: obj.kind, n: 1 }], 0, this.inv.slots)) return false;
    this.objects.splice(this.objects.indexOf(obj), 1);
    this.save();
    return true;
  }
  die({ x, y, z }, area, yaw) {
    if (this.state.death) return;
    const inv = this.inv;
    let pack = null;
    if (inv.slots.some(Boolean)) {
      pack = { id: this.state.next++, kind: 'lostpack', x, y, z, yaw, area, slots: inv.slots, active: inv.active };
      this.objects.push(pack);
      inv.slots = Array(HOT + BAG).fill(null);
    }
    this.state.death = { pack: pack?.id, area, y };
    this.save();
    return pack;
  }
  // Никакой общей блокировки. Повторный клик не запустит таймер другой кровати.
  revive(id, now = Date.now()) {
    if (!this.state.death) return false;
    if (id !== 'beam' && id !== 'camp') {
      const bed = this.beds.find((b) => b.id === id);
      if (!bed || remaining(bed, now)) return false;
      bed.until = now + BED_CD;
    }
    this.state.death = null;
    this.save();
    return true;
  }
  transfer(obj, index, deposit = false) {
    if (!this.objects.includes(obj) || !obj.slots || this.state.death) return false;
    const pack = obj.kind === 'lostpack';
    if (deposit && pack) return false;
    const inv = this.inv;
    const src = deposit ? inv.slots : obj.slots,
      dst = deposit ? obj.slots : inv.slots;
    let moved = false;
    for (let i = 0; i < src.length; i++) {
      if (index !== 'all' && i !== index) continue;
      if (moveStack(src, i, dst, pack ? i : -1)) {
        if (pack && i === obj.active && inv.slots[i]) inv.active = i;
        moved = true;
      }
    }
    if (!moved) return false;
    if (pack && !obj.slots.some(Boolean)) this.objects.splice(this.objects.indexOf(obj), 1);
    this.save();
    return true;
  }
  // Перетащили между ячейками сундука и рюкзака. В рюкзак с места гибели класть нельзя, из него — только забирать.
  canDrag(obj, from, to) {
    if (!this.objects.includes(obj) || !obj.slots || this.state.death) return false;
    if (obj.kind !== 'lostpack') return true;
    const a = obj.slots[from.i], b = this.inv.slots[to.i];
    return !from.bag && to.bag && !!a && (!b || (b.id === a.id && b.n < ITEMS[a.id].max));
  }
  drag(obj, from, to) {
    if (!this.canDrag(obj, from, to)) return false;
    const side = (c) => (c.bag ? this.inv.slots : obj.slots);
    if (!moveCell(side(from), from.i, side(to), to.i)) return false;
    if (obj.kind === 'lostpack' && !obj.slots.some(Boolean)) this.objects.splice(this.objects.indexOf(obj), 1);
    this.save();
    return true;
  }
}
