// Здоровье героя (01.12). Выносливость живёт в player.js (player.st), здесь — только её полоска на экране.
// Урон: падение (player.landHurt), укус медузы, красный туман. Раны заживают сами после паузы без урона, еда это
// ускоряет, а сразу здоровье дают только зелья.
// При нуле здоровья main.js оставляет рюкзак и предлагает точку возрождения.
import { ST } from './player.js';
import { sfx } from './sound.js';
import { withIcons } from './inventory.js';
import { FISH_FOOD, addFx, boost, stepFx, total } from './fish.js';
import { MEAT_FOOD } from './meat.js';
import { GUARDED } from './armor.js';

export const HP = {
  max: 100,
  regenDelay: 10, regen: 1.5,  // через 10 с без урона — по 1.5 в секунду
  sting: 10, fog: 25,          // укус медузы; красный туман — в секунду
};
// Что даёт одна штука. hp — здоровье сразу, это только у зелий; st — выносливость;
// fx — еда: [во сколько раз быстрее заживают раны, секунд], с минусом — яд
export const FOOD = {
  potion: { hp: 60, st: 0, drink: true },
  ration: { hp: 0, st: 60, fx: [2.5, 20] },
  berry: { hp: 0, st: 0, fx: [1.5, 10] },
  shroom: { hp: 0, st: 30, fx: [1.5, 12] },
  jelly: { hp: 0, st: 0, fx: [2, 15] },
  blue_egg: { hp: 0, st: 40, fx: [3, 20] },
  ...MEAT_FOOD,
  ...FISH_FOOD,   // рыба: сырая бывает ядовитой
  dried_berries: { hp: 0, st: ST.max * 0.2 },   // сушёные ягоды: только силы, +20% шкалы
};

export class Vitals {
  constructor(store, player) {
    this.store = store; this.player = player;
    this.hp = HP.max; this.calm = HP.regenDelay; this.flash = 0; this.ouchT = 0; this.saveT = 0;
//#личное
    this.god = false; // режим админа: ничто не ранит
//#конец
    this.fx = null;   // еда, которая ещё действует: { rate — ускорение заживления или яд, t — сколько секунд осталось }
    const v = parseFloat(store.get('bezdna.hp', ''));
    if (v > 0 && v <= HP.max) this.hp = v;
    this.ui();
  }
  guard() { return 0; } // какую долю удара снимает броня: main.js подставляет надетое
  get dead() { return this.hp <= 0; }

  // урон; why — откуда: по нему выбирают звук и решают, спасает ли броня (GUARDED в armor.js)
  hurt(n, why) {
    if (this.god || n <= 0 || this.hp <= 0) return;
    const from = this.player?.hitFrom;
    if (GUARDED.has(why)) { n *= 1 - this.guard(); if (this.player) this.player.hitFrom = null; this.player?.ouch?.(from?.x, from?.z); }
    this.hp = Math.max(0, this.hp - n); this.calm = 0;
    this.flash = Math.min(1, this.flash + (why === 'fog' || why === 'fire' ? n / 25 : 0.4 + n / 60));
    if (this.ouchT <= 0 && this.hp > 0) { sfx('ouch', Math.min(1, 0.5 + n / 40)); this.ouchT = why === 'fog' || why === 'fire' ? 0.6 : 0.15; }
  }
  heal(hp, st = 0) {
    this.hp = Math.min(HP.max, this.hp + hp);
    if (st) this.player.st = Math.min(ST.max, this.player.st + st);
  }
  // съесть одну штуку из инвентаря; false — это не еда или есть незачем
  eat(inv, id, toast, slot = inv.active) {
    const f = FOOD[id];
    if (!f || inv.slots[slot]?.id !== id) return false;
    if ((f.hp || f.fx ? this.hp >= HP.max : true) && (!f.st || this.player.st >= ST.max)) { toast && toast('Ты и так полон сил'); return false; }
    inv.discard(slot, 1);
    this.heal(f.hp, f.st);
    sfx('eat'); this.player.gesture?.(f.drink ? 'drink' : 'eat', id);
    if (f.fx) {
      const cured = f.fx[0] > 0 && this.fx?.rate < 0;
      this.fx = addFx(this.fx, f.fx);
      toast && toast(f.fx[0] < 0 ? `☠ Рыба ядовитая! ${total(f.fx)} ♥ за ${f.fx[1]} с. Жареная снимет яд` : `Ням! Заживает ×${f.fx[0]}, ${f.fx[1]} с${f.st ? ` · +${f.st} ⚡` : ''}${cured ? ' · яд прошёл' : ''}`);
      if (f.fx[0] < 0) sfx('ouch', 0.6);
      return true;
    }
    const cured = f.drink && this.fx?.rate < 0;
    if (cured) this.fx = null;
    toast && toast(`${f.drink ? 'Выпито!' : 'Ням!'} ${[f.hp ? `+${f.hp} ♥` : '', f.st ? `+${Math.round(f.st)} ⚡` : ''].filter(Boolean).join(' · ')}${cured ? ' · яд прошёл' : ''}`);
    return true;
  }
  revive() { this.hp = HP.max; this.fx = null; this.calm = HP.regenDelay; this.flash = 0; this.player.st = ST.max; this.save(); }
//#личное
  setGod(on) {
    this.god = on;
    if (on) { this.hp = HP.max; this.fx = null; this.flash = 0; }
  }
//#конец
  save() { this.store.set('bezdna.hp', String(Math.round(this.hp * 10) / 10)); }

  update(dt) {
    const pl = this.player;
    if (pl.landHurt > 0) { this.hurt(pl.landHurt * (pl.softLanding ? 0.7 : 1), 'fall'); pl.landHurt = 0; }
    this.ouchT -= dt;
    this.calm += dt;
    const mending = this.mending = this.hp > 0 && this.calm > HP.regenDelay;
    if (mending) this.hp = Math.min(HP.max, this.hp + HP.regen * boost(this.fx) * dt);
    if (this.god && this.fx?.rate < 0) this.fx = null;   // яд не берёт
    if (this.fx) {
      if (this.fx.rate < 0) this.calm = 0;   // пока действует яд, само не заживает
      // пока раны не начали заживать, сытость ждёт и зря не тратится
      if (this.hp > 0 && (this.fx.rate < 0 || mending)) this.hp = stepFx(this.fx, this.hp, dt);
      if (this.fx.t <= 0) this.fx = null;
    }
    this.flash = Math.max(0, this.flash - dt * 1.6);
    if ((this.saveT += dt) > 3) { this.saveT = 0; this.save(); }
    // ширина счётчика глубины меняется с цифрами («0 м» → «−352 м») — двигаем здоровье следом
    if ((this.layT = (this.layT || 0) + dt) > 0.5) { this.layT = 0; this.layout(); }
    this.draw();
  }

  // ---------- полоски на экране ----------
  ui() {
    const hud = document.getElementById('hud');
    const css = document.createElement('style');
    css.textContent = `
#hpBox{position:absolute;top:calc(env(safe-area-inset-top) + 14px);display:flex;align-items:center;gap:6px;padding:5px 9px;border-radius:9px;
 background:linear-gradient(145deg,#334653ee,#162b38ee);border:1px solid #8b978b;box-shadow:inset 0 1px #e8e3bb28,0 3px 0 #111f2d80;
 font:700 13px system-ui,sans-serif;color:#ffe0d8;pointer-events:none}
#hpBox .hb{width:110px;height:10px;border-radius:5px;background:#2a1418;overflow:hidden;position:relative}
#hpBox .hb i,#hpBox .hb s{position:absolute;left:0;top:0;bottom:0;display:block}
#hpBox .hb s{background:#ffd0d0aa;transition:width .6s .25s}
#hpBox .hb i{background:linear-gradient(#ff6b6b,#c62e3a)}
#hpBox.low .hb i{animation:vitBlink .5s infinite alternate}
#hpBox .hn{min-width:24px;text-align:right}
#hpBox.god{border-color:#ffdc89;color:#ffe7ab}
#hpBox.god .hb{display:none}
#hpBox .fx{color:#8dffa0;white-space:nowrap}
#hpBox .fx:empty{display:none}
#hpBox.regen .hb i{background:linear-gradient(#a6ff8f,#2fae54);animation:vitBlink .8s infinite alternate}
#hpBox.toxic .hb i{background:linear-gradient(#c8f04a,#5f8a12);animation:vitBlink .4s infinite alternate}
#hpBox.toxic .fx{color:#d4f75a}
#stBar{position:absolute;width:160px;height:10px;border-radius:5px;background:#10282bcc;border:1px solid #8b978b;
 overflow:hidden;pointer-events:none;opacity:0;transition:opacity .4s}
#stBar.show{opacity:1}
#stBar i,#stBar s{position:absolute;left:0;top:0;bottom:0;display:block}
#stBar s{background:#b8fff4;opacity:.5;transition:width .5s .2s}
#stBar i{background:linear-gradient(#5ff0dc,#1aa596)}
#stBar.low i{background:linear-gradient(#ff8a6a,#d23c2c);animation:vitBlink .35s infinite alternate}
@keyframes vitBlink{to{opacity:.45}}
#hurtFx{position:fixed;inset:0;pointer-events:none;opacity:0;background:radial-gradient(ellipse at center,#0000 45%,#c0101899 100%)}`;
    document.head.appendChild(css);
    // сразу за счётчиком глубины: рюкзак и окна открываются поверх полосок
    document.getElementById('depthBox').insertAdjacentHTML('afterend', '<div id="hpBox" aria-label="Здоровье"><img class="mi" src="./assets/ui/hp.svg" alt="" draggable="false"><div class="hb"><s></s><i></i></div><span class="hn"></span><span class="fx"></span></div><div id="stBar" aria-label="Выносливость"><s></s><i></i></div>');
    const fx = document.createElement('div'); fx.id = 'hurtFx';
    const fade = document.getElementById('fade');
    fade.parentNode.insertBefore(fx, fade);
    this.el = {
      box: document.getElementById('hpBox'), hpI: hud.querySelector('#hpBox i'), hpS: hud.querySelector('#hpBox s'), hpN: hud.querySelector('#hpBox .hn'), fxN: hud.querySelector('#hpBox .fx'),
      st: document.getElementById('stBar'), stI: hud.querySelector('#stBar i'), stS: hud.querySelector('#stBar s'), fx,
    };
    this.last = {};
    this.layout();
    addEventListener('resize', () => this.layout());
  }
  // здоровье — справа от счётчика глубины; выносливость (05.12) — справа сверху, бирюзовая, слева от кнопки меню
  layout() {
    const d = document.getElementById('depthBox').getBoundingClientRect(), g = document.getElementById('gear').getBoundingClientRect();
    if (!d.width) return; // интерфейс ещё скрыт
    const L = this.last, l = Math.round(d.right + 8) + 'px', t = Math.round(d.top + Math.max(0, (d.height - 30) / 2)) + 'px';
    const r = Math.round(innerWidth - (g.width ? g.left : innerWidth - 14) + 12) + 'px', st = Math.round((g.width ? g.top + g.height / 2 : d.top + d.height / 2) - 5) + 'px';
    if (L.l !== l) { L.l = l; this.el.box.style.left = l; }
    if (L.t !== t) { L.t = t; this.el.box.style.top = t; }
    if (L.r !== r) { L.r = r; this.el.st.style.right = r; }
    if (L.st !== st) { L.st = st; this.el.st.style.top = st; }
  }
  draw() {
    const L = this.last, e = this.el, pl = this.player;
    const set = (k, v, f) => { if (L[k] !== v) { L[k] = v; f(v); } };
    const hp = Math.ceil(this.hp), hw = (this.hp / HP.max * 100).toFixed(1) + '%';
    set('hpw', hw, (v) => { e.hpI.style.width = v; e.hpS.style.width = v; });
    set('god', this.god, (v) => e.box.classList.toggle('god', v));
    set('hpn', this.god ? '∞ Админ' : hp, (v) => { e.hpN.textContent = v; });
    // еда ускоряет заживление или травит яд: цвет полоски, сила и сколько осталось
    const F = this.fx, k = F ? (F.rate < 0 ? 'toxic' : this.mending && this.hp < HP.max ? 'regen' : '') : '';
    set('fxK', k, (v) => { e.box.classList.toggle('regen', v === 'regen'); e.box.classList.toggle('toxic', v === 'toxic'); });
    set('fxT', F ? `${F.rate > 0 ? '×' + F.rate : `☠ −${-F.rate}/с`} · ${Math.ceil(F.t)} с` : '', (v) => { e.fxN.innerHTML = withIcons(v); });
    set('hpLow', this.hp < 25, (v) => e.box.classList.toggle('low', v));
    const sw = (pl.st / ST.max * 100).toFixed(1) + '%';
    set('stw', sw, (v) => { e.stI.style.width = v; e.stS.style.width = v; });
    // шкала видна, пока тратится или ещё не набралась
    set('stShow', pl.st < ST.max - 0.5 || pl.climbing, (v) => e.st.classList.toggle('show', v));
    set('stLow', pl.st < ST.max * 0.25, (v) => e.st.classList.toggle('low', v));
    set('fx', this.flash.toFixed(2), (v) => { e.fx.style.opacity = v; });
  }
}
