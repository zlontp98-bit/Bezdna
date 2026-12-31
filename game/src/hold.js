// Открывание с кружком, как в PEAK: пока держишь кнопку, он заполняется, полный — открылось.
// Отпустил, отошёл или сменилась цель — всё сначала. Что и сколько открывать, решает openable().
export class Hold {
  constructor() { this.k = 0; this.id = this.box = null; }
  cancel() { this.k = 0; this.id = this.box = null; }
  // press — кнопка нажата, fresh — нажали только что. true один раз, когда кружок полон
  update(dt, press, fresh, box) {
    if (!press || !box || (this.id !== null && this.id !== box.id)) { this.cancel(); return false; }
    if (this.id === null) {
      if (!fresh) return false;        // кнопку уже держали с другим делом
      this.id = box.id; this.box = box;
    }
    this.k = Math.min(1, this.k + Math.min(dt, 0.1) / box.s);
    if (this.k < 1) return false;
    this.cancel();
    return true;
  }
}

export const OPEN_S = { own: 0.5, pack: 1, box: 1.2, secret: 1.6 };

// Что сейчас открывается кружком: { id, x, y, z, s } или null, y — верх вещи (его может не быть). Двери, верстак и мешки из разбитых бочек — сразу
export function openable(act, { chest, starter, campView, survival, lift, expedition }) {
  if (act === 'chest' && chest.target) return { id: 'chest' + chest.target.id, x: chest.p.x, y: chest.p.y + 0.6, z: chest.p.z, s: OPEN_S.box };
  if (act === 'remains') {
    const r = starter.remTarget;
    return r && !starter.S.rem[r.id]?.ready ? { id: 'rem' + r.id, x: r.bx, y: r.by, z: r.bz, s: OPEN_S.pack } : null;
  }
  if (act === 'camp') {
    const o = campView.target;
    if (!o || o === campView.spot || !['stash', 'lostpack', 'cargo'].includes(o.kind)) return null;
    return { id: 'camp' + o.id, x: o.x, y: o.y + 0.7, z: o.z, s: o.kind === 'lostpack' ? OPEN_S.pack : survival.isMine(o) ? OPEN_S.own : OPEN_S.box };
  }
  if (act === 'lift') {
    const b = lift.target?.box;
    return b?.crate ? { id: 'lift' + b.key, x: b.x, y: b.y + 1, z: b.z, s: OPEN_S.box } : null;
  }
  if (act === 'expedition' && !expedition.vine) {
    const t = expedition.temple?.target;
    return t?.at && (t.chest || t.key) ? { id: 'temple' + (t.room ?? '') + !!t.chest, x: t.at[0], z: t.at[1], s: OPEN_S.secret } : null;
  }
  return null;
}

export const RING_R = 30;   // радиус кружка на экране, px: он всегда одного размера
// Где рисовать кружок. at — точка вещи на экране, hero — прямоугольник героя { x, top, bottom, w } или null, side — с какой
// стороны обходить героя (±1, выбирают один раз за открытие). Кружок держится вещи и не заходит на героя
export function ringPlace(at, hero, side, width, height) {
  let { x, y } = at;
  if (hero && y > hero.top - RING_R && y < hero.bottom + RING_R) {
    const edge = hero.x + side * (hero.w + RING_R + 6);
    x = side > 0 ? Math.max(x, edge) : Math.min(x, edge);
  }
  const keep = (v, max) => Math.max(RING_R + 8, Math.min(max - RING_R - 8, v));
  return [keep(x, width), keep(y, height)];
}

// Смотрит ли герой p на вещь: взгляд (сверху, без высоты) проходит через неё. yaw — поворот камеры
export function facing(p, yaw, o) {
  const dx = o.x - p.x, dz = o.z - p.z, fx = -Math.sin(yaw), fz = -Math.cos(yaw);
  return dx * fx + dz * fz > 0 && Math.abs(dx * fz - dz * fx) < 0.55;
}
// Герой с топором смотрит на чужую дверь (raid — base.raid), а печь или сундук t сбоку или за спиной: кнопка ломает дверь
export const raidFirst = (raid, t, spot, p, yaw) => !!raid?.dmg && !!t && t !== spot && t.kind !== 'lostpack' && t.kind !== 'drop' && !facing(p, yaw, t);
