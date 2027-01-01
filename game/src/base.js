import * as THREE from '../vendor/three.min.js';
import * as B from './build/engine.js';
import * as U from './build/upkeep.js';
import { part, merge, propMaterial } from './flora.js';
import { pieceParts, wallRects, SPIRAL, STEPS, HATCH, hatchFloor, gateParts, liftGate } from './build/look.js';
export { pieceParts, wallRects };
import { addBox, addMeshTop, removeSolid, clearWay } from './solids.js';
import { heightAt } from './terrain.js';
import { UW } from './underworld.js';
import { canBuildAt, footAt } from './build/zones.js';
import { withIcons, ITEMS } from './inventory.js';
import { BuildMenu, SLOTS, costHtml } from './build-menu.js';
import { sfx } from './sound.js';
import { SWING } from './player.js';

// Стройка как в Rust: молоток в руке → деталь выбирают в круге (build-menu.js), по центру прицел, перед тобой «призрак» детали
// (зелёный — можно, красный — нельзя, причина подписана). Всё ставится сразу из досок, потом молотком
// улучшается до камня. Сердце лагеря — центр базы: в круге 25 м строят только записанные в него.
// Правила — в build/engine.js (их же потом возьмёт сервер), решает мир (world.js), тут — картинка, касания, опора.

// ---------- где строить нельзя ----------
// Передаём слой каждой детали отдельно. Старые дома на поверхности
// остаются на своём месте, их можно открыть или разобрать.
function buildGround(x,z,y) {
  return y < -300 ? footAt(x,y,z) : heightAt(x,z);
}
export const residence = (x, z, y) => canBuildAt(x, y, z);

// ---------- опора для героя ----------
export function pieceSolids(p, ground) {
  const out = [], s = B.S;
  const box = (lx, lz, hx, hz, top, bottom, r = p.r) => { const [dx, dz] = B.rot(lx, lz, p.r); out.push(addBox(p.x + dx, p.z + dz, hx, hz, r, top, bottom)); };
  const slab = (local, under) => out.push(addMeshTop(local.flatMap(([x, y, z]) => { const [dx, dz] = B.rot(x, z, p.r); return [p.x + dx, p.y + y, p.z + dz]; }), 0.1, { under }));
  const tri = [[-s / 2, 0, -B.TR], [s / 2, 0, -B.TR], [0, 0, 2 * B.TR]];
  // свисающий с ветки или скалы фундамент снизу открыт: под ним можно пройти
  const base = () => { const g = B.groundRange(p, ground); return g.hang ? Math.min(g.min, p.y - 0.6) : g.min - 2; };
  if (p.t === 'fnd') box(0, 0, s / 2, s / 2, p.y, base());
  else if (p.t === 'tfnd') slab(tri, base());
  else if (p.t === 'floor') box(0, 0, s / 2, s / 2, p.y, p.y - B.FL);
  else if (p.t === 'tfloor') slab(tri, p.y - B.FL);
  else if (p.t === 'troof') slab(tri.flatMap((a, i) => { const b = tri[(i + 1) % 3]; return [[a[0], 0.12, a[2]], [b[0], 0.12, b[2]], [0, B.TH + 0.12, 0]]; }), p.y - 0.02);
  else if (p.t === 'hatch') {
    for (const [x0, x1, z0, z1] of hatchFloor()) box((x0 + x1) / 2, (z0 + z1) / 2, (x1 - x0) / 2, (z1 - z0) / 2, p.y, p.y - B.FL);
    const mx = (HATCH.x0 + HATCH.x1) / 2, w = (HATCH.x1 - HATCH.x0) / 2;
    for (const [y, z] of HATCH.steps) box(mx, z, w, 0.13, p.y + y, p.y + y - 0.35);
    if (p.door && !p.door.open) box(mx, 0, w, HATCH.z, p.y + 0.07, p.y - 1.2);   // ниже крышки места для головы уже нет
  } else if (p.t === 'steps') { const low = B.groundRange(p, ground).min - 1; for (const [y, z] of STEPS) box(0, z, 1.1, 0.16, p.y + y, Math.min(low, p.y + y - 0.3)); }
  else if (B.isWall(p.t)) {
    for (const [x0, x1, y0, y1] of wallRects(p.t)) box((x0 + x1) / 2, 0, (x1 - x0) / 2, B.WT / 2, p.y + y1, p.y + y0);
    if (p.door && !p.door.open) { const [w, h] = B.isGate(p) ? [B.ARCH_W, B.ARCH_H] : [B.DOOR_W, B.DOOR_H]; box(0, 0, w / 2, 0.06, p.y + h, p.y); }
    if (p.bars) box(0, 0, B.WIN_W / 2, 0.05, p.y + B.WIN_Y1, p.y + B.WIN_Y0);
  } else if (p.t === 'stairs') {
    for (let i = 0; i < 10; i++) box(0, -s / 2 + 0.15 + i * 0.3, 0.7, 0.16, p.y + (i + 1) * 0.3, p.y - 0.3);
  } else if (p.t === 'ustairs') {
    for (let i = 0; i < 5; i++) { box(-0.68, -1.3 + i * 0.4, 0.63, 0.21, p.y + (i + 1) * 0.3, p.y - 0.3); box(0.68, 0.3 - i * 0.4, 0.63, 0.21, p.y + 1.5 + (i + 1) * 0.3, p.y + 1.2 + i * 0.3); }
    box(0, 0.94, 1.33, 0.44, p.y + 1.5, p.y + 1.2);
  } else if (p.t === 'spiral') {
    for (const [a, y] of SPIRAL) box(Math.sin(a) * 0.74, Math.cos(a) * 0.74, 0.36, 0.62, p.y + y, p.y + y - 0.28, p.r + a);
    box(0, 0, 0.23, 0.23, p.y + B.H, p.y);
  } else if (p.t === 'roof') {
    const c = [[-s / 2, 0.1, -s / 2], [s / 2, 0.1, -s / 2], [s / 2, B.RH + 0.1, s / 2], [-s / 2, B.RH + 0.1, s / 2]].map(([x, y, z]) => { const [dx, dz] = B.rot(x, z, p.r); return [p.x + dx, p.y + y, p.z + dz]; });
    out.push(addMeshTop([...c[0], ...c[1], ...c[2], ...c[0], ...c[2], ...c[3]], 0.25, { under: p.y - 0.02 }));
  } else if (p.t === 'heart') box(0, 0, 0.4, 0.4, p.y + 1.1, p.y);
  // снаружи на дом можно залезть: по фундаменту, стенам, закрытой двери, перекрытию и крыше (не по лестнице и решётке)
  const climb = !B.isStairs(p.t) && !['heart', 'steps', 'hatch'].includes(p.t);
  for (const solid of out) { solid.surface = p.g === B.WOOD ? 'wood' : 'stone'; solid.climb = climb && !(p.bars && solid === out[out.length - 1]); }
  return out;
}

const costText = (c) => Object.keys(c).map((id) => `${ITEMS[id].icon} ${c[id]}`).join(' ');

const GATE_S = 1.3; // за сколько секунд поднимаются ворота
const CHUNK = 9, CLAN_ID = 'bot:clan';
// две сетки детали выглядят одинаково
const sameArr = (a, b) => { if (a === b) return true; if (!a || !b || a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; };
const sameParts = (a, b) => a.length === b.length && a.every((g, i) => ['position', 'normal', 'color', 'aFx', 'uv'].every((k) => sameArr(g.attributes[k]?.array, b[i].attributes[k]?.array)));
const HIT_AT = SWING * 0.42; // удар приходится на середину взмаха
export class Base {
  constructor({ scene, world, player, inv, toast, store, hud }) {
    this.scene = scene; this.world = world; this.player = player; this.inv = inv; this.toast = toast; this.store = store;
    this.pieces = new Map(); this.solids = new Map(); this.geo = new Map(); this.gates = new Map(); this.doors = new Map();
    this.dirty = true; this.dirtyOf = new Set(); this.stOld = true;
    this.zone = residence;
    this.loadedValley = UW.ready;
    this.env = { ground: buildGround, zone: this.zone, blocked: (p) => this.blocked(p) };
    world.auth.buildEnv = this.env; // пока мир решает в телефоне, он берёт землю и запреты отсюда
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), propMaterial());
    this.mesh.frustumCulled = false; this.mesh.visible = false;
    scene.add(this.mesh);
    this.meshes = new Map([['', this.mesh]]);
    this.ghostMat = { ok: ghostMat(0x5dff7a), bad: ghostMat(0xff4a4a), sel: ghostMat(0xffd060, 0.3) };
    this.ghost = new THREE.Mesh(new THREE.BufferGeometry(), this.ghostMat.ok);
    this.ghost.visible = false; this.ghost.frustumCulled = false; this.ghost.renderOrder = 5;
    scene.add(this.ghost);
    this.slot = Math.max(0, SLOTS.findIndex((q) => q.id === store.get('bezdna.bpick', 'fnd')));
    this.rotK = 0; this.cand = null; this.why = ''; this.target = null; this.act = ''; this.on = false;
    this.raid = null; this.blow = null; this.cd = 0; this.more = false; this.alarmAt = -1e9;
    for (const p of world.snapshot().base || []) this.pieces.set(p.id, p);
    for (const p of this.pieces.values()) if (p.y > -300 || UW.ready) this.addSolids(p);
    world.on((ev) => this.onEvent(ev));
    this.ui(hud);
  }

  // ---------- мир → картинка ----------
  onEvent(ev) {
    const mine = ev.by === this.world.me;
    if (ev.type === 'bDenied') { if (mine) this.toast('⛔ ' + ev.why); return; }
    if (ev.type === 'bHurt') {
      const p = this.pieces.get(ev.id);
      if (!p) return;
      const was = B.cracks(p, ev.part);
      p.hp = { ...p.hp, [ev.part]: ev.hp }; p.hitAt = ev.hitAt;
      if (B.cracks(p, ev.part) !== was) this.stain(p); // сетку дома пересобираем, только когда трещин прибавилось
      if (this.close(p)) sfx('chop', mine ? 1 : 0.6);
      this.alarm(p, mine);
      return;
    }
    // минута без запаса или починка временем: сетку дома пересобираем, только когда трещин стало больше или меньше
    if (ev.type === 'bRot') {
      for (const [id, hp, rot] of ev.hp) {
        const p = this.pieces.get(id);
        if (!p) continue;
        const was = B.cracks(p, 'body');
        U.setHp(p, hp);
        if (rot) p.rot = rot; else delete p.rot;
        if (B.cracks(p, 'body') !== was) { this.stain(p); this.geo.delete(id); }
      }
      for (const [id, stock, pre] of ev.stock) { const p = this.pieces.get(id); if (p) { p.stock = stock; p.pre = pre; } }
      return;
    }
    if (ev.type === 'bPlaced' || ev.type === 'bChanged') {
      const old = this.pieces.get(ev.piece.id);
      if (old) this.dropSolids(old.id);
      this.pieces.set(ev.piece.id, ev.piece);
      this.addSolids(ev.piece);
      // ворота едут сами: остальной дом от этого не меняется
      const swung = old && B.isGate(old) && B.isGate(ev.piece) && old.door.open !== ev.piece.door.open;
      // дверь открыли или закрыли: соседние детали от этого не меняются
      const door = old?.door && ev.piece.door && !old.door.lock === !ev.piece.door.lock && old.g === ev.piece.g && !ev.broke && !ev.repaired && old.door.open !== ev.piece.door.open;
      if (!swung && door && this.geo.has(ev.piece.id)) this.look(ev.piece, [...this.pieces.values()]);   // только створка, сетка дома та же
      else if (!swung) this.stain(ev.piece);
      else if (this.close(ev.piece)) sfx('gate', mine ? 0.8 : 0.4);
      if (ev.broke) {
        if (this.close(ev.piece)) sfx('barrelBreak');
        if (mine) this.toast(ev.broke === 'bars' ? '💥 Решётка сломана' : old && B.isGate(old) ? '💥 Ворота сломаны' : '💥 Дверь сломана');
        this.alarm(ev.piece, mine);
      }
      if (mine && ev.repaired) { sfx('build', 0.8); this.toast('🔨 Починено'); }
      if (mine && ev.cost && !this.inv.free) for (const id in ev.cost) this.inv.remove(id, ev.cost[id]);
      if (mine && ev.stocked) { sfx('pick', 0.8); this.toast(`❤️ В Сердце: ${costText(ev.cost)}. ${this.stockText(ev.piece)}`); }
      if (mine && ev.give) {
        const { got, left } = this.inv.collect(ev.give);
        if (Object.keys(left).length) this.world.send({ type: 'bStock', id: ev.piece.id, put: left, back: true });   // не влезло в рюкзак
        this.toast(Object.keys(got).length ? `Забрано: ${costText(got)}` : '⛔ Рюкзак полон');
      }
      if (mine && ev.type === 'bPlaced') sfx('build', 0.8);
      if (mine && ev.type === 'bChanged' && ev.cost && old && ev.piece.g > old.g) { sfx(ev.piece.g > 1 ? 'mine' : 'chop'); this.toast(`↑ ${B.TIERS[ev.piece.g].name}: ${B.PIECES[ev.piece.t].name.toLowerCase()}`); }
      if (mine && !swung && ev.type === 'bChanged' && old && old.door && ev.piece.door && old.door.open !== ev.piece.door.open) sfx(ev.piece.door.open ? 'doorOpen' : 'doorClose', .76);
    }
    if (ev.type === 'bRemoved') {
      let heard = mine, fell = 0;
      const was = ev.rot ? [...this.pieces.values()] : null;
      for (const id of ev.ids) {
        const p = this.pieces.get(id);
        if (p) { this.stain(p); heard ||= this.close(p); if (ev.broke && !ev.rot) this.alarm(p, mine); if (ev.rot && B.isOwn(this.world.me, p, was)) fell++; }
        this.dropSolids(id); this.pieces.delete(id); this.geo.delete(id);
      }
      if (heard) sfx('land', 1);
      if (fell) this.toast(`🏚️ Дом рушится без запаса: деталей ${fell}. Положи ресурсы в Сердце лагеря`);
      if (mine) {
        for (const id in ev.refund || {}) this.inv.add(id, ev.refund[id]);
        const r = costText(ev.refund || {});
        if (ev.broke) this.toast(`💥 Сломано${ev.fell ? ` · обрушилось ещё ${ev.fell}` : ''}`);
        else this.toast(`🔨 Снесено${r ? ' · +' + r : ''}${ev.fell ? ` · обрушилось ещё ${ev.fell}` : ''}`);
      }
    }
  }
  close(p) { const me = this.player.pos; return Math.hypot(p.x - me.x, p.y - me.y, p.z - me.z) < 40; }
  // кто-то ломает мой дом: предупреждаем, но не чаще раза в 20 секунд
  alarm(p, mine) {
    if (mine || !B.isOwn(this.world.me, p, [...this.pieces.values()]) || performance.now() - this.alarmAt < 20000) return;
    this.alarmAt = performance.now();
    this.toast('⚠️ Твой дом ломают!');
  }
  // ---------- содержание дома (build/upkeep.js) ----------
  hoursText(h) { const m = Math.max(0, Math.round(h * 60)); return m >= 60 ? `${Math.floor(m / 60)} ч${m % 60 && m < 600 ? ` ${m % 60} мин` : ''}` : `${m} мин`; }
  stockText(h) {
    const s = U.status(h, [...this.pieces.values()]);
    return !Object.keys(s.per).length ? 'Рядом пока нет деталей' : s.hours > 0 ? `Хватит на ${this.hoursText(s.hours)} игры` : `Не хватает: ${s.lack.map((id) => ITEMS[id].icon).join(' ')}`;
  }
  // Раз в десять минут игры напоминаем, что запас кончается или у дома нет Сердца
  remind(dt) {
    if ((this.warnT = (this.warnT ?? 25) - dt) > 0) return;
    this.warnT = 600;
    const all = [...this.pieces.values()], me = this.world.me, grace = this.world.grace / 3600000;
    const own = all.filter((p) => p.t === 'heart' && (p.by === me || (p.auth || []).includes(me)));
    const low = own.map((h) => U.status(h, all)).filter((s) => Object.keys(s.per).length && s.hours < 1).sort((a, b) => a.hours - b.hours)[0];
    const bare = U.wards(all).lost.some((p) => p.by === me);
    if (!low && !bare) return;
    const till = grace > 0 ? ` Ещё ${this.hoursText(grace)} игры дом постоит и так` : '';
    this.toast(low ? low.hours > 0 && !grace ? `❤️ Запаса в Сердце на ${this.hoursText(low.hours)}: положи ещё, иначе дом начнёт рушиться` : `❤️ Дому нужен запас: положи ресурсы в Сердце лагеря, иначе он рушится.${till}`
      : `❤️ У твоего дома нет Сердца лагеря: без него и запаса он рушится.${till}`);
  }
  // Чужая деталь, до которой достаёт инструмент: под прицелом или прямо перед героем
  findRaid(hit) {
    const pl = this.player, tool = this.inv.held?.id, x = pl.pos.x, y = pl.pos.y + 1, z = pl.pos.z;
    if (!['axe', 'pickaxe', 'spear'].includes(tool) || !pl.grounded || pl.climbing || pl.swimming) return null;
    let best = hit && B.distTo(hit, x, y, z) < 2.8 ? hit : null;
    if (!best) {
      const fx = x + Math.sin(pl.facing) * 1.2, fz = z + Math.cos(pl.facing) * 1.2;
      let bd = 0.9;
      for (const p of this.pieces.values()) {
        if (Math.abs(p.x - x) > 4 || Math.abs(p.z - z) > 4 || Math.abs(p.y - y) > 5 || B.isFnd(p.t)) continue;
        const d = B.distTo(p, fx, y, fz);
        if (d < bd) { bd = d; best = p; }
      }
    }
    if (!best || B.isOwn(this.world.me, best, [...this.pieces.values()])) return null;
    const part = B.weakPart(best);
    return { p: best, part, tool, dmg: B.hitDamage(best, part, tool) };
  }
  get raidHint() {
    const { p, part, dmg } = this.raid, name = part === 'body' ? B.PIECES[p.t].name : B.addonOf(p, part).name;
    if (!dmg) return `${name} · ${part === 'door' && B.isGate(p) ? 'железо рукой не сломать, нужна взрывчатка' : p.g > 1 && part === 'body' ? `${p.g === 2 ? 'камень' : 'железо'} рукой не сломать` : 'нужен топор'}`;
    return `Чужое: ${name.toLowerCase()} · ${Math.ceil(B.partHp(p, part))}/${B.partMax(p, part)}`;
  }
  // Удары по чужому дому: кнопку держат или нажимают. Удар засчитывается на середине взмаха
  strike(dt, want, tap) {
    this.cd -= dt;
    if (this.blow && (this.blow.t -= dt) <= 0) {
      const { id, tool } = this.blow;
      this.blow = null;
      if (this.pieces.has(id) && this.inv.held?.id === tool) this.world.send({ type: 'bHit', id, tool });
    }
    // нажали ещё раз, пока идёт взмах, — следующий удар будет сразу за ним
    if (!this.raid) this.more = false; else if (tap && want && this.cd > 0) this.more = true;
    if (!(want || this.more) || !this.raid || this.cd > 0) return;
    this.more = false;
    if (!this.raid.dmg) { if (tap) this.toast('⛔ ' + this.raidHint); return; }
    const pl = this.player, { p, tool } = this.raid;
    pl.facing = Math.atan2(p.x - pl.pos.x, p.z - pl.pos.z);
    pl.swingT = this.cd = SWING;
    this.blow = { id: p.id, tool, t: HIT_AT };
  }
  // прежние преграды детали сначала убираем: забытая копия осталась бы невидимой стеной после взрыва
  addSolids(p) { this.dropSolids(p.id); const l = pieceSolids(p, this.env.ground); for (const s of l) s.base = true; this.solids.set(p.id, l); }
  dropSolids(id) { for (const s of this.solids.get(id) || []) removeSolid(s); this.solids.delete(id); }

  // стоит ли над этим местом дом: дереву и камню тут уже не вырасти
  covers(o) {
    for (const p of this.pieces.values()) if (Math.abs(p.x - o.x) < 2.6 && Math.abs(p.z - o.z) < 2.6 && p.y > o.y - 1 && p.y < o.y + 7) return true;
    return false;
  }
  // Встали большие деревья: дома на ветках узнают свою опору
  reground() {
    // долина достраивается в фоне, когда герой уже играет: дома пересобираем по куску, а прежний вид пока остаётся
    const built = !this.dirty;
    for (const p of this.pieces.values()) if (p.y < -300) { this.addSolids(p); this.geo.delete(p.id); if (built) this.dirtyOf.add(this.owner(p)); }
    if (built) this.stOld = true;
  }
  // Вид одной детали. Считаем заново, только если изменилась она сама или соседи, от которых зависит её вид
  look(p, all) {
    // стене важны соседние стены (общий столб), фундаменту — фундаменты, крыше — крыши и стены
    const side = B.isWall(p.t) ? (q) => B.isWall(q.t) : B.isFnd(p.t) ? (q) => B.isFnd(q.t) : B.isRoof(p.t) ? (q) => B.isRoof(q.t) || B.isWall(q.t) : null;
    // от удара к удару вид тот же: важны только трещины
    const key = JSON.stringify({ ...B.pack(p), ...(B.isGate(p) ? { door: 1 } : {}), hp: 0, hitAt: 0, cr: p.hp && Object.keys(p.hp).map((part) => part + B.cracks(p, part)),
      by: side ? all.filter((q) => q !== p && Math.abs(q.x - p.x) < 4.5 && Math.abs(q.z - p.z) < 4.5 && Math.abs(q.y - p.y) < 3.2 && side(q)).map((q) => q.id + q.g) : 0 });
    let c = this.geo.get(p.id);
    if (!c || c.key !== key) {
      const parts = pieceParts(p, this.env.ground, all, false);
      const was = c, keep = (k, list) => (was && sameParts(was[k], list) ? was[k] : list);   // сосед сменился, а вид прежний
      c = { key, walls: keep('walls', parts.filter((g) => !g.leaf)), leaf: keep('leaf', parts.filter((g) => g.leaf)) }; this.geo.set(p.id, c);
      if (c.leaf.length) this.hang(p.id, c.leaf); else this.unhang(p.id);
    }
    return c;
  }
  // У каждого хозяина своя сетка: сосед ставит стену — пересобирается только его дом
  rebuild() { for (const _ of this.steps()) ; }
  // То же по частям: ms миллисекунд за кадр. Первая сборка всего идёт целиком, она прячется за экраном загрузки
  work(ms) {
    if (this.dirty) { this.job = null; this.rebuild(); return true; }
    const t = performance.now();
    this.job ||= this.steps();
    do if (this.job.next().done) { this.job = null; return true; } while (performance.now() - t < ms);
    return false;
  }
  *steps() {
    // за раз — один кусок, свой дом первым: несколько больших сеток, отданных видеокарте разом, давали рывок
    const owners = this.dirty ? null : new Set([this.dirtyOf.has('') ? '' : this.dirtyOf.values().next().value]);
    if (owners) for (const by of owners) this.dirtyOf.delete(by); else { this.dirty = false; this.dirtyOf.clear(); this.stOld = true; }
    const mine = (p) => !owners || owners.has(this.owner(p));
    // вид деталей считаем понемногу, а сетку собираем в конце разом: за это время дом мог измениться
    const start = [...this.pieces.values()];
    for (const p of start) if (mine(p) && this.pieces.get(p.id) === p) { this.look(p, [...this.pieces.values()]); yield; }
    const groups = new Map(owners ? [...owners].map((by) => [by, []]) : [...this.meshes.keys()].map((by) => [by, []]));
    for (const p of this.pieces.values()) {
      if (!mine(p)) continue;
      const c = this.geo.get(p.id) || this.look(p, [...this.pieces.values()]), by = this.owner(p);
      if (c.walls.length) (groups.get(by) || groups.set(by, []).get(by)).push(...c.walls);
    }
    for (const id of this.doors.keys()) if (!this.pieces.has(id)) this.unhang(id);
    for (const [by, parts] of groups) {
      let m = this.meshes.get(by);
      if (!m) {
        if (!parts.length) continue;
        m = new THREE.Mesh(new THREE.BufferGeometry(), this.mesh.material);
        m.layers.mask = this.mesh.layers.mask;
        this.scene.add(m); this.meshes.set(by, m);
      }
      if (m.parts && m.parts.length === parts.length && m.parts.every((g, i) => g === parts[i])) continue;   // кусок не изменился
      m.parts = parts;
      m.geometry.dispose();
      m.geometry = parts.length ? merge(parts, true) : new THREE.BufferGeometry();
      if (parts.length && m !== this.mesh) m.geometry.computeBoundingSphere();   // чужой дом за спиной не рисуем
      m.visible = parts.length > 0;
      if (parts.length) this.onMesh?.(m.geometry.attributes.position.count);
    }
  }
  // Полотно двери или крышка люка — своя сетка. Открытое и закрытое положение запоминаем: двери у ботов хлопают
  // каждые пару секунд, и видеокарта получает каждое положение один раз, а не при каждом хлопке
  hang(id, leaf) {
    let D = this.doors.get(id);
    if (!D) { D = { mesh: new THREE.Mesh(new THREE.BufferGeometry(), this.mesh.material), looks: [] }; D.mesh.layers.mask = this.mesh.layers.mask; this.scene.add(D.mesh); this.doors.set(id, D); }
    let L = D.looks.find((q) => sameParts(q.leaf, leaf));
    if (!L) {
      L = { leaf, geo: merge(leaf, true) }; L.geo.computeBoundingSphere(); D.looks.push(L);
      if (D.looks.length > 3) D.looks.splice(D.looks.findIndex((q) => q !== L && q.geo !== D.mesh.geometry), 1)[0].geo.dispose();
    }
    D.mesh.geometry = L.geo;
  }
  unhang(id) {
    const D = this.doors.get(id);
    if (!D) return;
    this.scene.remove(D.mesh); for (const L of D.looks) L.geo.dispose(); this.doors.delete(id);
  }
  // Полотна железных ворот: у каждых своя сетка, она ездит вверх и вниз, а дом не пересобирается
  moveGates(dt) {
    if (this.gatesOld) {
      this.gatesOld = false;
      for (const [id, G] of this.gates) if (!B.isGate(this.pieces.get(id) || {})) { this.scene.remove(G.mesh); G.mesh.geometry.dispose(); this.gates.delete(id); }
      for (const p of this.pieces.values()) {
        if (!B.isGate(p)) continue;
        const key = JSON.stringify([p.x, p.y, p.z, p.r, !!p.door.lock, B.cracks(p, 'door')]);
        let G = this.gates.get(p.id);
        if (G?.key === key) continue;
        if (!G) { G = { k: p.door.open ? 1 : 0, mesh: new THREE.Mesh(new THREE.BufferGeometry(), this.mesh.material) }; G.mesh.layers.mask = this.mesh.layers.mask; this.scene.add(G.mesh); this.gates.set(p.id, G); }
        G.key = key; G.at = -1;
        G.mesh.geometry.dispose();
        G.mesh.geometry = merge(gateParts(p), true);
        G.mesh.geometry.computeBoundingSphere();
        G.rest = G.mesh.geometry.attributes.position.array.slice();
      }
    }
    for (const [id, G] of this.gates) {
      const p = this.pieces.get(id), to = p?.door?.open ? 1 : 0;
      G.k = to > G.k ? Math.min(to, G.k + dt / GATE_S) : Math.max(to, G.k - dt / GATE_S);
      if (G.k === G.at || !p) continue;
      G.at = G.k;
      const a = G.mesh.geometry.attributes.position;
      liftGate(a.array, G.rest, p.y, G.k * G.k * (3 - 2 * G.k));
      a.needsUpdate = true;
    }
  }
  // База клана в разы больше обычного дома: её сетка разрезана на куски по CHUNK метров, иначе каждая новая деталь давала бы рывок
  owner(p, dx = 0, dy = 0, dz = 0) { return p.by === this.world.me || p.by === undefined ? '' : p.by.startsWith(CLAN_ID) ? `${p.by}#${[p.x + dx, p.y + dy, p.z + dz].map((v) => Math.floor(v / CHUNK))}` : p.by; }
  // Деталь изменилась: пересобрать её сетку, а у клана и соседние куски — вид деталей зависит от соседей
  // Первым — кусок с самой деталью: он пересоберётся в этом же кадре
  stain(p) { this.stOld = true; this.dirtyOf.add(this.owner(p)); for (const dx of [-4.5, 0, 4.5]) for (const dy of [-3.2, 0, 3.2]) for (const dz of [-4.5, 0, 4.5]) this.dirtyOf.add(this.owner(p, dx, dy, dz)); }
  // опора всех деталей нужна только с молотком в руке
  get st() { if (this.stOld) { this.stOld = false; this._st = B.stability([...this.pieces.values()]); } return this._st; }

  // ---------- что мешает поставить ----------
  blocked(p) {
    const b = B.bounds(p), pl = this.player.pos;
    if (this.campBlocked?.(b)) return 'Мешает вещь лагеря: спальник, сундук или печь';
    // герой внутри детали
    const [lx, lz] = B.rot(pl.x - b.x, pl.z - b.z, -b.r);
    if (Math.abs(lx) < b.hx + 0.25 && Math.abs(lz) < b.hz + 0.25 && pl.y + 1.7 > b.y - b.hy && pl.y < b.y + b.hy - 0.05) return 'Ты стоишь на этом месте';
    // деревья, кусты руды, бочки — круги из player.cells (то, обо что герой и сам ударяется). Пень не мешает
    for (let i = ((b.x - 2.5) / 8) | 0; i <= (((b.x + 2.5) / 8) | 0); i++) for (let j = ((b.z - 2.5) / 8) | 0; j <= (((b.z + 2.5) / 8) | 0); j++) for (const c of this.player.cells.get(i + ',' + j) || []) {
      if (c.off || c.y0 === undefined || c.y1 < b.y - b.hy || c.y0 > b.y + b.hy) continue;
      const [cx, cz] = B.rot(c.x - b.x, c.z - b.z, -b.r);
      const qx = Math.max(-b.hx, Math.min(b.hx, cx)), qz = Math.max(-b.hz, Math.min(b.hz, cz));
      if ((cx - qx) ** 2 + (cz - qz) ** 2 < (c.r * 0.8) ** 2) return 'Мешает дерево или камень: сначала сруби или разбей';
    }
    return '';
  }
  canPay(c) { return this.inv.canPay(c); }
  missing(c) { const m = {}; for (const id in c) { const n = c[id] - this.inv.count(id); if (n > 0) m[id] = n; } return m; }

  // ---------- каждый кадр ----------
  update(dt, camera, yaw) {
    if (!this.loadedValley && UW.ready) {
      this.loadedValley = true;
      this.reground();
    }
    if ((this.dirty || this.job || this.dirtyOf.size) && this.work(this.dirtyOf.has('') ? 6 : 4)) this.gatesOld = true;
    this.moveGates(dt);
    this.remind(dt);
    const held = this.inv.held && this.inv.held.id === 'hammer';
    if (held !== this.on) { this.on = held; this.el.classList.toggle('on', held); if (!held) this.menu.show(false); }
    this.act = ''; this.cand = null; this.target = null; this.raid = null;
    const o = camera.position, d = camera.getWorldDirection(new THREE.Vector3()), pl = this.player.pos;
    this.exit = this.facedDoor(pl, o, d);
    // что под прицелом (или прямо перед героем)
    const hit = this.rayPiece(o, d);
    // Сердце, дверь, решётка и замок — вещи из сумки: взял в руку и ставишь, молоток не нужен
    const thing = this.inv.held?.id, ready = !held && (B.ADDONS[thing] || thing === 'heart') ? thing : '';
    // у самой двери с Сердцем в руке дверь важнее
    const spot = ready === 'heart' && !(hit?.door && Math.hypot(hit.x - pl.x, hit.z - pl.z) < 3.2) ? this.pickSocket('heart', [...this.pieces.values()], o, d, yaw, 1.5) : null;
    const fits = ready === 'heart' ? !!spot : ready && hit && B.addonFits(ready, hit);
    this.el.classList.toggle('one', !!ready);
    if (ready && !fits) this.menu.info(this.addonHint(ready), true);
    if (!held && !fits) {
      this.ghost.visible = false; this.showMenu(null); this.menu.turn(false);
      // дверь — открыть/закрыть, Сердце — поговорить
      // прицел может упираться в стену за Сердцем или дверью: тогда берём то, что рядом
      const aimed = hit && (hit.door || (hit.t === 'heart' && clearWay(pl, hit, 0.6))) && Math.hypot(hit.x - pl.x, hit.z - pl.z) < 3.2;
      const near = this.exit || (aimed ? hit : this.nearest(pl, 2.2));
      this.raid = this.findRaid(hit);
      // чужая запертая дверь: с топором в руке её ломают
      if (near && near.door && !(this.raid?.p === near && this.raid.dmg && !B.canOpen(this.world.me, near))) { this.act = 'door'; this.actPiece = near; }
      else if (near && near.t === 'heart' && !(this.raid?.p === near && !B.canJoinHeart(this.world.me, near))) { this.act = 'heart'; this.actPiece = near; }
      return;
    }
    const S = this.S = fits ? { id: ready, addon: ready !== 'heart', item: true, turn: ready === 'heart' } : SLOTS[this.slot];
    this.menu.turn(!!S.turn);
    if (held) this.menu.paint();
    if (S.id === 'hammer') {
      this.target = hit;
      this.showGhost(hit, 'sel');
      this.showMenu(hit);
      this.menu.info(hit ? '' : 'Наведи прицел на деталь, чтобы улучшить или снести', true);
      if (hit && (hit.door || hit.t === 'heart')) { this.act = hit.door ? 'door' : 'heart'; this.actPiece = hit; }
      else if (this.exit) { this.act = 'door'; this.actPiece = this.exit; }
      return;
    }
    this.showMenu(null);
    // стоит вплотную к закрытой двери и смотрит на неё: открываем, а не строим, иначе с молотком из дома не выйти
    if (held && this.exit && !this.exit.door.open && Math.hypot(this.exit.x - pl.x, this.exit.z - pl.z) < 1.8) {
      this.ghost.visible = false; this.menu.info(''); this.act = 'door'; this.actPiece = this.exit;
      return;
    }
    const all = [...this.pieces.values()];
    let cand = null, why = '', cost;
    if (pl.y > -350 || pl.y < UW.Y0-3) {
      why = 'Дома строят внизу, в Долине луча';
      cost = S.item ? { [S.id]: 1 } : B.cost(S.id);
    } else if (S.addon) {
      cost = { [S.id]: 1 };
      if (hit && B.addonFits(S.id, hit)) {
        cand = { ...hit, ...(S.id === 'bars' ? { bars: 1 } : { door: { open: false } }) };
        if (S.id === 'lock') cand.door = { ...hit.door, open: false, lock: { auth: [] } };
        if (!B.privileged(this.world.me, hit.x, hit.z, all)) why = 'Это чужой лагерь';
      } else why = this.addonHint(S.id);
    } else {
      cost = S.item ? { [S.id]: 1 } : B.cost(S.id);
      cand = spot || this.pickSocket(S.id, all, o, d, yaw);
      if (!cand) why = B.isFnd(S.id) ? 'Посмотри на землю перед собой' : S.id === 'steps' ? 'Наведи на край фундамента' : B.isStairs(S.id) ? 'Наведи на фундамент или пол' : B.isFloor(S.id) || B.isRoof(S.id) ? 'Наведи на верх стены' : 'Наведи на край фундамента или пола';
      else why = B.check(cand, all, this.st, { ...this.env, me: this.world.me });
    }
    if (cand && !why && !this.canPay(cost)) why = 'Не хватает: ' + costText(this.missing(cost));
    this.cand = cand; this.why = why; this.cost = cost;
    this.showGhost(cand, why ? 'bad' : 'ok');
    this.menu.info(why ? `<span class="bad">${withIcons(why)}</span>` : '', !cand);
    this.act = 'build';
  }
  addonHint(id) { return id === 'heart' ? 'Наведи на фундамент или пол' : id === 'door' ? 'Наведи на пустой дверной проём' : id === 'gate' ? 'Поставь арку и наведи на неё' : id === 'bars' ? 'Наведи на окно без решётки' : 'Наведи на дверь без замка'; }

  // деталь под прицелом: ближайшая, в которую упирается луч, и не дальше REACH от героя
  rayPiece(o, d) {
    let best = null, bt = 1e9;
    const pl = this.player.pos;
    for (const p of this.pieces.values()) {
      const b = B.bounds(p);
      if (Math.hypot(b.x - pl.x, b.z - pl.z) > B.REACH + 2) continue;
      const t = B.rayBox(o, d, b);
      if (t >= 0 && t < bt) { bt = t; best = p; }
    }
    return best;
  }
  nearest(pl, r) {
    let best = null, bd = r;
    for (const p of this.pieces.values()) {
      if (!p.door && p.t !== 'heart') continue;
      const dd = Math.hypot(p.x - pl.x, p.z - pl.z), up = p.y - pl.y;   // люк открывают и снизу, с лестницы
      if (dd < bd && (p.t === 'hatch' ? up > -1.5 && up < B.H + 0.4 : Math.abs(up) < 2) && (p.t !== 'heart' || clearWay(pl, p, 0.6))) { bd = dd; best = p; }
    }
    return best;
  }
  // дверь, на которую смотрит герой: взгляд проходит через её проём (высоту прицела не считаем)
  facedDoor(pl, o, d) {
    let best = null, bd = 2.4;
    for (const p of this.pieces.values()) {
      if (!p.door || !B.isWall(p.t) || Math.abs(p.y - pl.y) > 1) continue;
      const dd = Math.hypot(p.x - pl.x, p.z - pl.z);
      if (dd >= bd) continue;
      const [ox, oz] = B.rot(o.x - p.x, o.z - p.z, -p.r), [dx, dz] = B.rot(d.x, d.z, -p.r), [, pz] = B.rot(pl.x - p.x, pl.z - p.z, -p.r);
      if (Math.abs(dz) < 0.2 || pz * dz > 0) continue;   // смотрит вдоль стены или от двери
      if (Math.abs(ox - dx * oz / dz) < (B.isGate(p) ? B.ARCH_W : B.DOOR_W) / 2 + 0.25) { bd = dd; best = p; }
    }
    return best;
  }
  // куда встанет деталь: гнездо ближе всего к лучу прицела; фундамент — ещё и просто на землю
  pickSocket(t, all, o, d, yaw, reach = 2.6) {
    const pl = this.player.pos, nearAll = all.filter((p) => Math.abs(p.y - pl.y)<B.REACH+6 && Math.hypot(p.x - pl.x, p.z - pl.z) < B.REACH + 6);
    let best = null, bs = reach;
    for (const s of B.sockets(t, nearAll, this.rotK)) {
      const b = B.bounds(s);
      if (Math.hypot(b.x - pl.x, b.z - pl.z) > B.REACH || B.occupied(s, nearAll)) continue;
      const vx = b.x - o.x, vy = b.y - o.y, vz = b.z - o.z, tt = vx * d.x + vy * d.y + vz * d.z;
      if (tt < 0) continue;
      const perp = Math.hypot(vx - d.x * tt, vy - d.y * tt, vz - d.z * tt);
      if (perp < bs) { bs = perp; best = s; }
    }
    if (best) { delete best.on; return best; }
    if (!B.isFnd(t)) return null;
    // свободный фундамент: где луч встретил землю (в пределах досягаемости), иначе — в 3.5 м перед героем
    let gx = pl.x - Math.sin(yaw) * 3.5, gz = pl.z - Math.cos(yaw) * 3.5;
    let gy = pl.y;
    for (let tt = 0.5; tt < 30; tt += 0.25) {
      const x = o.x + d.x * tt, y = o.y + d.y * tt, z = o.z + d.z * tt;
      if (y <= buildGround(x, z, y)) { if (Math.hypot(x - pl.x, z - pl.z) < B.REACH) { gx = x; gz = z; gy = y; } break; }
    }
    if (Math.hypot(gx - pl.x, gz - pl.z) < 2.4) { const a = Math.atan2(gx - pl.x, gz - pl.z); gx = pl.x + Math.sin(a) * 2.4; gz = pl.z + Math.cos(a) * 2.4; }
    return B.freeFoundation(gx, gz, yaw + this.rotK * Math.PI / 4, buildGround, t, gy);
  }
  showGhost(p, kind) {
    if (!p) { this.ghost.visible = false; return; }
    const key = kind + JSON.stringify([p.t, p.g, p.x, p.y, p.z, p.r, !!p.door, !!(p.door && p.door.lock), !!p.bars]);
    if (key !== this.ghostKey) {
      this.ghostKey = key;
      this.ghost.geometry.dispose();
      const gp = kind === 'sel' ? pieceParts(p, this.env.ground, [...this.pieces.values()]) : pieceParts({ ...p, id: 'ghost', g: p.g || B.WOOD, ...(p.t === 'hatch' ? { door: { open: true } } : {}) }, this.env.ground, [...this.pieces.values()]);
      this.ghost.geometry = merge(gp);
    }
    this.ghost.material = this.ghostMat[kind];
    this.ghost.visible = true;
  }

  // ---------- действия ----------
  place() {
    const S = this.S;
    if (!S || S.id === 'hammer') return;
    if (!this.cand || this.why) { this.toast('⛔ ' + (this.why || 'Некуда поставить')); return; }
    const c = this.cand;
    if (S.addon) this.world.send({ type: 'bAddon', id: c.id, what: S.id, item: S.item });
    else this.world.send({ type: 'bPlace', item: S.item, p: { t: c.t, x: c.x, y: c.y, z: c.z, r: c.r } });
  }
  toggleDoor() { if (this.actPiece) this.world.send({ type: 'bDoor', id: this.actPiece.id }); }
  // окно Сердца лагеря (в том же окне, что и разговор с жителями)
  heartDialog() {
    const h = this.pieces.get(this.actPiece?.id), me = this.world.me;
    if (!h) return { name: 'Сердце лагеря', text: 'Его уже нет.', acts: [] };
    const auth = h.auth || [], inList = auth.includes(me);
    const all = [...this.pieces.values()], st = U.status(h, all), ids = Object.keys(st.per), can = inList || h.by === me, grace = this.world.grace / 3600000;
    // сколько доложить до hours часов; чего не хватает в рюкзаке — кладём, что есть
    const fill = (hours) => { const c = U.need(h, all, hours), out = {}; for (const id in c) { const k = this.inv.free ? c[id] : Math.min(c[id], this.inv.count(id)); if (k > 0) out[id] = k; } return out; };
    const put = (hours, name) => { const c = fill(hours), any = Object.keys(c).length > 0; return { label: any ? `${name} · ${costText(c)}` : name, can: can && any, run: () => this.world.send({ type: 'bStock', id: h.id, put: fill(hours) }) }; };
    const have = Object.fromEntries(U.STOCK.filter((id) => h.stock?.[id] > 0).map((id) => [id, h.stock[id]]));
    const lack = st.lack.map((id) => ITEMS[id].icon).join(' '), rate = ids.map((id) => `${ITEMS[id].icon} ${+st.per[id].toFixed(1)}`).join(' ');
    const now = st.hours > 0 ? `Запаса хватит на ${this.hoursText(st.hours)} игры.` : grace > 0 ? `Запаса нет, но ещё ${this.hoursText(grace)} игры дом постоит и так.` : `Дом рушится: не хватает ${lack}.`;
    const stock = !ids.length ? 'Поставь рядом дом, и Сердце будет его держать.' : `${now}\nЛежит: ${costText(have) || 'пусто'}. За час игры уходит: ${rate}. Пока игра закрыта, запас не тратится.`;
    return {
      name: '❤️ Сердце лагеря',
      prog: ids.length ? Math.min(1, st.hours / U.FILL_H) : undefined,
      text: `${stock}\nРядом (${B.HEART_R} м) строят только записанные: ${auth.length ? (inList ? 'ты' + (auth.length > 1 ? ` и ещё ${auth.length - 1}` : '') : auth.length + ' чужих') : 'пока никто'}. Записаться может любой, кто дошёл: ставь на дверь замок.`,
      acts: [
        put(4, 'Запас на 4 часа'), put(U.FILL_H, `Запас на ${U.FILL_H} часа`),
        { label: 'Забрать запас', can: can && Object.keys(have).length > 0, run: () => this.world.send({ type: 'bStock', id: h.id, take: true }) },
        ...['door', 'bars', 'lock'].map((id) => ({
          label: `${B.ADDONS[id].name} · ${costText(B.ADDONS[id].cost)}${this.inv.count(id) ? ` (есть ${this.inv.count(id)})` : ''}`,
          can: !!this.craft?.canMake(id), run: () => this.craft.make(id),
        })),
        { label: inList ? 'Ты записан ✓' : 'Записаться', can: !inList && B.canJoinHeart(me, h), run: () => this.world.send({ type: 'bAuth', id: h.id, op: 'add' }) },
        { label: 'Очистить список', can: inList, run: () => this.world.send({ type: 'bAuth', id: h.id, op: 'clear' }) },
      ],
    };
  }

  // ---------- интерфейс ----------
  ui(hud) {
    this.menu = new BuildMenu({
      hud, slot: this.slot, canPay: (c) => this.canPay(c),
      onPick: (i) => { this.slot = i; this.store.set('bezdna.bpick', SLOTS[i].id); this.rotK = 0; },
      onTurn: () => { this.rotK = (this.rotK + 1) % 8; },
    });
    this.el = this.menu.el; this.menuEl = this.menu.menuEl;
  }
  showMenu(p) {
    const me = this.world.me;
    if (!p) { if (this.menuSig !== '') { this.menuSig = ''; this.menuEl.classList.remove('show'); } return; }
    const priv = B.privileged(me, p.x, p.z, [...this.pieces.values()]);
    const rows = [];
    if (p.hp) {
      const c = B.repairCost(p), wait = Math.ceil(B.calmLeft(p, this.world.now()) / 1000);
      rows.push({ cls: 'up', html: wait ? `Починить через ${wait} с` : `Починить · ${costHtml(c)}`, can: priv && !wait && this.canPay(c), run: () => this.world.send({ type: 'bRepair', id: p.id }) });
    }
    if (!this.zone(p.x,p.z,p.y) && p.t !== 'heart') for (const g of [B.STONE, B.METAL]) if (p.g < g) { const c = B.cost(p.t, g); rows.push({ cls: 'up', html: `${g === B.STONE ? 'В камень' : 'В железо'} · ${costHtml(c)}`, can: priv && this.canPay(c), run: () => this.world.send({ type: 'bUpgrade', id: p.id, g }) }); }
    const rf = B.refund(p), fall = B.collapseAfter([...this.pieces.values()], [p.id]).length;
    rows.push({ cls: 'del', html: `Снести${Object.keys(rf).length ? ' · вернётся ' + costHtml(rf) : ''}${fall ? ` · рухнет ещё ${fall}` : ''}`, can: priv, run: () => this.world.send({ type: 'bDemolish', id: p.id }) });
    const about = `<b>${B.PIECES[p.t].name}</b><br>${p.t === 'heart' ? 'центр лагеря' : B.TIERS[p.g].name} · прочность ${Math.ceil(B.partHp(p, 'body'))}/${B.partMax(p, 'body')}${p.rot ? `<br>${withIcons('🏚️')} рушится от времени` : ''}${p.door ? `<br>${B.isGate(p) ? 'ворота' : 'дверь'} ${Math.ceil(B.partHp(p, 'door'))}/${B.partMax(p, 'door')}` : ''} · опора ${Math.round((this.st.get(p.id) || 0) * 100)}%`;
    const sig = p.id + about + JSON.stringify(B.pack(p)) + rows.map((r) => r.html + r.can).join('|');
    if (sig === this.menuSig) return;
    this.menuSig = sig;
    this.menuEl.innerHTML = `<div class="t">${about}${priv ? '' : `<br>${withIcons('🔒')} Чужой лагерь: ты не записан в Сердце`}</div>`;
    for (const r of rows) {
      const b = document.createElement('button'); b.className = r.cls; b.innerHTML = r.html; b.disabled = !r.can;
      b.addEventListener('click', () => { r.run(); this.menuSig = 'x'; });
      this.menuEl.appendChild(b);
    }
    this.menuEl.classList.add('show');
  }
}
function ghostMat(color, op = 0.42) {
  return new THREE.MeshBasicMaterial({ color, transparent: true, opacity: op, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
}
