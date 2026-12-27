import * as B from './build/engine.js';
import { iconHtml, withIcons, onTap, ITEMS } from './inventory.js';
import { sfx } from './sound.js';

// Меню стройки, как в Rust: круг открыли, деталь выбрали — круг закрылся, и дальше строишь без него.
// Выбор помнит кнопка у «поставить»: на ней нарисована деталь и цена, касание снова открывает круг.
//
// Новая деталь: запись в PIECES (build/engine.js), значок в ICON и строка в SLOTS. Место в круге найдётся само.
//   ring: 0 — наружное кольцо (до 12); 1 — внутреннее: улучшение, лестницы, редкое (до 6)
// Сердца, двери, решётки и замка тут нет: их делают в крафте и ставят из сумки (base.js)
//   name — короткое имя, до 10 букв; turn — деталь можно повернуть кнопкой ↻
const svg = (body) => `<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round">${body}</svg>`;
export const ICON = {
  fnd: svg('<path d="M4 13l12-6 12 6-12 6z"/><path d="M4 13v6l12 6 12-6v-6M16 19v6"/>'),
  wall: svg('<rect x="6" y="5" width="20" height="22"/><path d="M6 12h20M6 19h20M13 5v7M19 12v7M13 19v8"/>'),
  doorway: svg('<path d="M5 27V5h22v22"/><path d="M12 27V12h8v15"/>'),
  window: svg('<rect x="5" y="5" width="22" height="22"/><rect x="11" y="11" width="10" height="8"/>'),
  floor: svg('<path d="M3 17l13-7 13 7-13 7z"/><path d="M9.5 13.5l13 7M16 10l13 7" opacity=".5"/>'),
  stairs: svg('<path d="M4 27h6v-6h6v-6h6V9h6"/><path d="M4 27h24V9"/>'),
  roof: svg('<path d="M3 17L16 6l13 11"/><path d="M7 14v12h18V14"/>'),
  tfnd: svg('<path d="M4 17L22 8l6 12z"/><path d="M4 17v5l24 4v-6"/>'),
  steps: svg('<path d="M3 9h8v5h7v5h7v5h4"/><path d="M3 9v15h22"/>'),
  arch: svg('<path d="M4 27V5h24v22h-4V13l-4-4h-8l-4 4v14z"/>'),
  half: svg('<rect x="5" y="16" width="22" height="11"/><path d="M5 21.5h22M13 16v5M19 21v6"/><path d="M5 5h22v11" stroke-dasharray="2 3.5" opacity=".5"/>'),
  low: svg('<path d="M4 13h24M4 25h24M6 11v16M26 11v16M11 13v12M16 13v12M21 13v12"/>'),
  tfloor: svg('<path d="M4 21L16 8l12 13z"/><path d="M10 14.5h12M7 18h18" opacity=".5"/>'),
  hatch: svg('<path d="M3 11l13-6 13 6-13 6z"/><path d="M12 10.5l5-2.2 4 2-5 2.2z"/><path d="M13 16v12M19 16v12M13 20h6M13 24h6"/>'),
  ustairs: svg('<path d="M4 28v-5h4v-4h4v-4h8v-4h4V7h4"/><path d="M12 15V5M20 11v17M4 28h24V7" opacity=".6"/>'),
  spiral: svg('<path d="M16 3v26"/><path d="M16 27c-7 0-10-2-10-4s4-4 10-4 10-2 10-4-4-4-10-4-8-2-8-4"/>'),
  troof: svg('<path d="M16 4L4 21l13 5 11-6z"/><path d="M16 4l1 22"/>'),
};
export const SLOTS = [
  { id: 'fnd', ring: 0, turn: true }, { id: 'wall', ring: 0 }, { id: 'doorway', name: 'Проём', ring: 0 }, { id: 'window', ring: 0 },
  { id: 'half', ring: 0 }, { id: 'low', ring: 0 }, { id: 'arch', ring: 0 }, { id: 'floor', ring: 0 }, { id: 'roof', ring: 0, turn: true },
  { id: 'tfloor', name: 'Пол △', ring: 0 }, { id: 'tfnd', name: 'Фундам. △', ring: 0, turn: true }, { id: 'steps', ring: 0 },
  { id: 'hammer', name: 'Улучшить', ring: 1 }, { id: 'stairs', ring: 1, turn: true }, { id: 'ustairs', name: 'Угловая', ring: 1, turn: true },
  { id: 'spiral', name: 'Винтовая', ring: 1, turn: true }, { id: 'hatch', name: 'Люк', ring: 1, turn: true }, { id: 'troof', ring: 1 },
];
export const slotName = (s) => s.name || B.PIECES[s.id].name;
export const slotCost = (s) => s.id === 'hammer' ? {} : B.cost(s.id);
const slotIcon = (s) => s.id === 'hammer' ? iconHtml('hammer') : ICON[s.id];
export const costHtml = (c) => Object.keys(c).map((id) => `${withIcons(ITEMS[id].icon)} ${c[id]}`).join(' ');

// ---------- круг ----------
const SIZE = 400, RINGS = [[122, 196], [48, 117]]; // внутренний и наружный радиус колец, в единицах рисунка
const GAP = 3;                                      // щель между секторами
// Сектора кольца: первый смотрит вверх, дальше по часовой стрелке. at — середина, d — контур
export function sectors(ring, n) {
  const [r0, r1] = RINGS[ring], c = SIZE / 2, step = Math.PI * 2 / n;
  const pt = (r, a) => `${(c + Math.sin(a) * r).toFixed(1)} ${(c - Math.cos(a) * r).toFixed(1)}`;
  return Array.from({ length: n }, (_, i) => {
    const mid = i * step, a = mid - step / 2, b = mid + step / 2, big = step > Math.PI ? 1 : 0, rm = (r0 + r1) / 2;
    const g1 = GAP / 2 / r1, g0 = GAP / 2 / r0;
    return {
      at: [c + Math.sin(mid) * rm, c - Math.cos(mid) * rm], width: Math.min(110, 2 * rm * Math.sin(Math.min(step, Math.PI) / 2)),
      d: `M${pt(r0, a + g0)}L${pt(r1, a + g1)}A${r1} ${r1} 0 ${big} 1 ${pt(r1, b - g1)}L${pt(r0, b - g0)}A${r0} ${r0} 0 ${big} 0 ${pt(r0, a + g0)}Z`,
    };
  });
}

const CSS = `
#bUi { display: none; } #bUi.on { display: block; }
#bUi.one { display: block; } #bUi.one #bPick { display: none; }
#bCross { position: absolute; left: 50%; top: 50%; width: 22px; height: 22px; margin: -11px 0 0 -11px; pointer-events: none; }
#bCross::before, #bCross::after { content: ''; position: absolute; background: rgba(255,255,255,.9); box-shadow: 0 0 3px rgba(0,0,0,.6); }
#bCross::before { left: 10px; top: 0; width: 2px; height: 22px; } #bCross::after { top: 10px; left: 0; height: 2px; width: 22px; }
/* причина отказа — над прицелом, без плашки: верх экрана свободен, компас виден */
#bInfo { position: absolute; left: 50%; bottom: calc(50% + 20px); transform: translateX(-50%); width: max-content; max-width: min(300px, 44vw);
  font-size: 13px; font-weight: 700; line-height: 1.25; text-align: center; color: #fff; text-shadow: 0 1px 2px #000, 0 0 5px rgba(0,0,0,.85); pointer-events: none; }
#bInfo .bad { color: #ffaaa0; }
#bInfo.soft { animation: bSoft .6s 3s forwards; } @keyframes bSoft { to { opacity: 0; } }
/* выбранная деталь: слева от «поставить» */
#bPick { position: absolute; right: max(202px, calc(env(safe-area-inset-right) + 180px)); bottom: max(102px, calc(env(safe-area-inset-bottom) + 88px)); width: 66px; height: 66px;
  border-radius: 18px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 1px; padding: 2px; color: #fff; font-size: 10px; font-weight: 700; line-height: 1.1; will-change: transform; }
#bPick:active { transform: scale(.94); }
#bPick > svg, #bPick > img { width: 28px; height: 28px; } #bPick .c { white-space: nowrap; } #bPick img.mi { width: 12px; height: 12px; vertical-align: -2px; }
#bPick .c.no { color: #ffaaa0; }
/* метка «тут круг выбора»: колечко из секторов */
#bPick::after { content: ''; position: absolute; right: -6px; top: -6px; width: 18px; height: 18px; border-radius: 50%; background: repeating-conic-gradient(var(--accent) 0 52deg, #3a2500 52deg 60deg);
  -webkit-mask: radial-gradient(circle, transparent 3px, #000 4px); mask: radial-gradient(circle, transparent 3px, #000 4px); }
#bRot { position: absolute; right: max(122px, calc(env(safe-area-inset-right) + 100px)); bottom: max(184px, calc(env(safe-area-inset-bottom) + 170px)); width: 54px; height: 54px; border-radius: 50%; display: none; place-items: center; font-size: 26px; color: #fff; }
#bRot.show { display: grid; }
#bMenu { position: absolute; left: max(78px, calc(env(safe-area-inset-left) + 70px)); top: max(84px, calc(env(safe-area-inset-top) + 70px)); display: none; flex-direction: column; gap: 7px; padding: 10px; border-radius: 14px; width: 220px; box-sizing: border-box; }
#bMenu.show { display: flex; } #bMenu .t { font-size: 12px; line-height: 1.3; text-align: center; } #bMenu .t b { color: var(--accent); font-size: 14px; }
#bMenu button { padding: 9px 12px; line-height: 1.25; border-radius: 22px; font-size: 15px; font-weight: 700; background: rgba(255,255,255,.12); color: #fff; }
#bMenu button.up { background: rgba(60,130,70,.85); } #bMenu button.del { background: rgba(140,60,50,.8); }
#bMenu button:disabled { opacity: .45; } #bMenu img.mi { width: 16px; height: 16px; vertical-align: -3px; }
#bWheel { position: absolute; inset: 0; z-index: 10; display: none; place-items: center; background: rgba(8,16,24,.38); touch-action: none; }
#bWheel.show { display: grid; }
#bDisc { position: relative; width: min(400px, calc(100vh - 14px), calc(100vw - 14px)); aspect-ratio: 1; container-type: inline-size; }
#bWheel.show #bDisc { animation: bOpen .13s ease-out; } @keyframes bOpen { from { transform: scale(.82); opacity: 0; } }
#bDisc > svg { position: absolute; inset: 0; width: 100%; height: 100%; }
#bDisc > svg :is(path, circle) { fill: rgba(20,44,54,.93); stroke: rgba(146,173,166,.55); stroke-width: 1.5; cursor: pointer; }
#bDisc > svg .r1 { fill: rgba(44,42,68,.95); }
#bDisc > svg path:active { fill: rgba(120,100,50,.95); }
#bDisc > svg .on { fill: rgba(112,84,28,.96); stroke: var(--accent); stroke-width: 3; }
#bDisc .lab { position: absolute; transform: translate(-50%, -50%); display: flex; flex-direction: column; align-items: center; gap: 1px; pointer-events: none; color: #fff; font-size: 3.2cqw; font-weight: 700; line-height: 1.1; text-align: center; }
#bDisc .lab > svg, #bDisc .lab > img { width: 7.6cqw; height: 7.6cqw; } #bDisc .lab.r1 > svg, #bDisc .lab.r1 > img { width: 6.2cqw; height: 6.2cqw; }
#bDisc .c { white-space: nowrap; opacity: .9; } #bDisc .c img.mi { width: 1.15em; height: 1.15em; vertical-align: -.2em; }
#bDisc .lab.no > svg, #bDisc .lab.no > img { opacity: .45; } #bDisc .lab.no .c { color: #ffaaa0; opacity: 1; }
#bDisc .x { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); font-size: 6cqw; color: #fff; pointer-events: none; }
#chop.bad { filter: grayscale(1) brightness(.75); }
`;

export class BuildMenu {
  // canPay(cost) — хватает ли на деталь; onPick(i) — выбрали другую; onTurn() — повернуть
  constructor({ hud, slot, canPay, onPick, onTurn }) {
    this.slot = slot; this.canPay = canPay; this.onPick = onPick; this.open = false;
    const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    const el = this.el = document.createElement('div'); el.id = 'bUi';
    el.innerHTML = `<div id="bCross"></div><div id="bInfo"></div><div id="bMenu" class="glass"></div>
      <button id="bRot" class="glass" aria-label="Повернуть">↻</button><button id="bPick" class="glass"></button>
      <div id="bWheel"><div id="bDisc" role="menu"><svg viewBox="0 0 ${SIZE} ${SIZE}"><circle cx="200" cy="200" r="41"/></svg><span class="x">✕</span></div></div>`;
    hud.appendChild(el);
    const $ = (id) => el.querySelector('#' + id);
    this.infoEl = $('bInfo'); this.menuEl = $('bMenu'); this.rotEl = $('bRot'); this.pickEl = $('bPick'); this.wheelEl = $('bWheel');
    const stop = (e) => e.stopPropagation();
    this.menuEl.addEventListener('pointerdown', stop); this.menuEl.addEventListener('touchstart', stop, { passive: true });
    onTap(this.rotEl, onTurn);
    onTap(this.pickEl, () => this.show(true));
    onTap(this.wheelEl, () => this.show(false)); // мимо круга или в середину — закрыть, ничего не меняя
    this.fill($('bDisc'));
    this.paint();
  }
  fill(disc) {
    const box = disc.querySelector('svg');
    this.cells = [];
    for (const ring of [0, 1]) {
      const list = SLOTS.map((s, i) => [s, i]).filter(([s]) => s.ring === ring);
      sectors(ring, list.length).forEach((q, k) => {
        const [s, i] = list[k];
        const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        path.setAttribute('d', q.d); path.setAttribute('role', 'menuitem'); path.setAttribute('aria-label', slotName(s));
        path.classList.add('r' + ring);
        onTap(path, () => this.pick(i));
        box.appendChild(path);
        const lab = document.createElement('div');
        lab.className = 'lab r' + ring;
        lab.style.cssText = `left:${q.at[0] / SIZE * 100}%;top:${q.at[1] / SIZE * 100}%;max-width:${q.width / SIZE * 100}%`;
        lab.innerHTML = `${slotIcon(s)}<span>${slotName(s)}</span>${s.id === 'hammer' ? '' : `<span class="c">${costHtml(slotCost(s))}</span>`}`;
        disc.appendChild(lab);
        this.cells[i] = { path, lab };
      });
    }
  }
  pick(i) {
    sfx('equip', .73);
    const other = i !== this.slot;
    this.slot = i;
    this.show(false); this.paint();
    if (other) this.onPick(i);
  }
  show(on) {
    if (on === this.open) return;
    this.open = on;
    if (on) {
      sfx('bag');
      SLOTS.forEach((s, i) => { this.cells[i].lab.classList.toggle('no', !this.canPay(slotCost(s))); this.cells[i].path.classList.toggle('on', i === this.slot); });
      if (document.pointerLockElement) document.exitPointerLock(); // на компьютере нужен курсор
    }
    this.wheelEl.classList.toggle('show', on);
  }
  // кнопка выбранной детали; цена краснеет, когда ресурсов не хватает
  paint() {
    const s = SLOTS[this.slot], ok = this.canPay(slotCost(s)), sig = this.slot + '|' + ok;
    if (sig === this.sig) return;
    this.sig = sig;
    this.pickEl.setAttribute('aria-label', `Выбрать деталь. Сейчас: ${slotName(s)}`);
    this.pickEl.innerHTML = `${slotIcon(s)}<span>${slotName(s)}</span>${s.id === 'hammer' ? '' : `<span class="c${ok ? '' : ' no'}">${costHtml(slotCost(s))}</span>`}`;
  }
  turn(on) { this.rotEl.classList.toggle('show', on); }
  // строка над прицелом; soft — подсказка сама гаснет через 3 секунды
  info(html, soft = false) {
    const sig = html + soft;
    if (sig === this._info) return;
    this._info = sig;
    this.infoEl.classList.remove('soft');
    this.infoEl.innerHTML = html;
    if (soft) { void this.infoEl.offsetWidth; this.infoEl.classList.add('soft'); }
  }
}
