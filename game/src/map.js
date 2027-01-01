// Карта как в Rust: три вкладки по уровням, метки игрока (до 5) и полоска-компас сверху экрана.
// Поверхность видна вся сразу (рисуется по карте высот). Пещеры и Долина луча сначала тёмные:
// клетки открываются там, где герой прошёл (туман), и запоминаются в сохранении.
import * as LIFT from './lift-plan.js';
import { W, heightAt, streamAt, SOURCES } from './terrain.js';
import { mineFloor, caveBounds } from './cave.js';
import { inStation, GATES, YMAX, YMIN } from './station-plan.js';
import { LAYERS, layerOf, drawMetro, metroNames } from './map-metro.js';
import * as CRYPT from './map-crypt.js';
import { inCrypt, atMouth } from './crypt-plan.js';
import { UW, JX, uwGround, uwInside, lakeLevel } from './underworld.js';
import { LAKE } from './valley-plan.js';
import { onTap, withIcons, iconSrc } from './inventory.js';
import { fbm } from './noise.js';

const KEY = 'bezdna.map';
export const MAX_MARKS = 5;
export const COLORS = ['#e5483a', '#3a8be5', '#ffc247', '#5fd67a', '#b07cff'];
export const ICONS = ['🏠', '⛏️', '⭐', '❗', '💀', '🎒'];
// рисунок значка на холсте карты; пока он грузится, карта перерисуется сама
const pics = new Map();
function pic(g, emo, x, y, s) {
  let im = pics.get(emo);
  if (!im) { im = new Image(); im.src = iconSrc(emo); pics.set(emo, im); }
  if (im.complete && im.naturalWidth) g.drawImage(im, x - s / 2, y - s / 2, s, s);
}
const CAMP = { x: W.R + 15.5, z: 3 };                    // палатки лагеря у края провала (как в terrain.js)
const LETTERS = 'ABCDEFGHIJKL';
const PAD = 18;                                          // поля карты: буквы сверху, цифры слева

// Границы уровней. Карты квадратные: так клетки сетки тоже квадратные.
const CB = { x: [-262, 198], z: [-332, 40] };            // пещеры и кольцо метро вокруг них
const VR = 470;                                          // радиус Долины луча
export const LEVELS = {
  surf: { name: 'Поверхность', sub: 'луг, лагерь, шахта', x0: -250, z0: -250, span: 500, grid: 6 },
  cave: { name: 'Пещеры', sub: '−150 … −380 м', cell: 3, reveal: 12, y0: -380, y1: -150 },
  metro: { name: 'Метро', sub: '−240 м, по ярусам', y: -240 },
  vall: { name: 'Долина луча', sub: '−526 м', cell: 5, reveal: 24, y0: -540, y1: -330 },
  crypt: { name: 'Данж у луча', sub: 'комнаты, по ярусам', ...CRYPT.BOX },
};
{
  const c = LEVELS.cave, sx = CB.x[1] - CB.x[0], sz = CB.z[1] - CB.z[0], s = Math.max(sx, sz) + 16;
  c.x0 = (CB.x[0] + CB.x[1]) / 2 - s / 2; c.z0 = (CB.z[0] + CB.z[1]) / 2 - s / 2; c.span = s; c.grid = 5;
  Object.assign(LEVELS.metro, { x0: c.x0, z0: c.z0, span: s, grid: 5 });
}
function valleyBox() {
  const v = LEVELS.vall, s = UW.CX + VR - JX + 10;
  v.x0 = JX - 5; v.z0 = UW.CZ - s / 2; v.span = s; v.grid = 8;
}
valleyBox();
for (const L of Object.values(LEVELS)) if (L.cell) L.n = Math.ceil(L.span / L.cell);

const LAYER_SETS = { metro: LAYERS, crypt: CRYPT.LAYERS };   // у этих мест своя карта по ярусам
// на каком уровне точка (по высоте и месту)
export function levelOf(x, y, z) {
  if (y < -505 && inCrypt(x, z, y + 0.3) && !(atMouth(x, z)?.u < 5)) return 'crypt';
  if (y < -380 || (y < -300 && uwInside(x, z, y))) return 'vall';
  if (y < YMAX + 1 && y > YMIN && (inStation(x, z, y + 0.3) || inStation(x, z, y - 0.6))) return 'metro';
  if (y < -185 || (y < -150 && Math.hypot(x, z) > 64)) return 'cave';
  return 'surf';
}

// ---- сохранение тумана: сжимаем повторы (почти вся сетка — нули) ----
function rle(a) {
  const out = [];
  for (let i = 0; i < a.length;) {
    let j = i; while (j < a.length && a[j] === a[i] && j - i < 255) j++;
    out.push(j - i, a[i]); i = j;
  }
  let s = ''; for (const b of out) s += String.fromCharCode(b);
  return btoa(s);
}
function unrle(str, n) {
  const a = new Uint8Array(n);
  try {
    const s = atob(str); let k = 0;
    for (let i = 0; i + 1 < s.length && k < n; i += 2) { const r = s.charCodeAt(i), v = s.charCodeAt(i + 1); a.fill(v, k, Math.min(n, k + r)); k += r; }
  } catch (_) { /* битое сохранение — туман заново */ }
  return a;
}

const mix = (a, b, t) => a + (b - a) * t;
const clamp01 = (t) => Math.max(0, Math.min(1, t));

// До станции с поездом карта пещер была меньше: 143 × 143 клетки, на 8 строк ниже. Открытое игроком переносим
export function moveFog(old, n) {
  const a = new Uint8Array(n * n);
  for (let j = 0; j < 143; j++) a.set(old.subarray(j * 143, j * 143 + 143), (j + 8) * n);
  return a;
}

export class GameMap {
  constructor({ store, player, base, survival, hud, toast, expedition }) {
    Object.assign(this, { store, player, base, survival, toast, expedition });
    let d = {};
    try { d = JSON.parse(store.get(KEY, '{}')) || {}; } catch (_) { d = {}; }
    this.marks = Array.isArray(d.marks) ? d.marks.slice(0, MAX_MARKS) : [];
    this.next = d.next || 1;
    this.fog = {};
    for (const k of ['cave', 'vall']) this.fog[k] = d.fog && d.fog[k] ? unrle(d.fog[k], LEVELS[k].n * LEVELS[k].n) : new Uint8Array(LEVELS[k].n * LEVELS[k].n);
    if (d.v === 1 && d.fog?.cave) this.fog.cave = moveFog(unrle(d.fog.cave, 143 * 143), LEVELS.cave.n);
    this.dirty = false; this.saveT = 0; this.revT = 0;
    this.open = false; this.tab = 'surf'; this.zoom = 1; this.cx = 0.5; this.cy = 0.5; // центр вида (доля карты)
    this.sel = null;          // { mark? , x, z, y, lvl, c, ic, name }
    this.imgs = {};           // готовые картинки уровней
    this.maps = {}; this.jobs = {};   // подробные карты поверхности и долины и те, что ещё рисуются
    this.imgDirty = { cave: true, vall: true };
    this.buildDom(hud);
  }

  save() {
    const fog = {}; for (const k in this.fog) if (k !== 'vall') fog[k] = rle(this.fog[k]); // долина открыта сразу — её не храним
    this.store.set(KEY, JSON.stringify({ v: 2, next: this.next, marks: this.marks, fog }));
    this.dirty = false;
  }

  // ---- DOM ----
  buildDom(hud) {
    const $ = (h) => { const t = document.createElement('template'); t.innerHTML = h.trim(); return t.content.firstChild; };
    this.btn = $(`<button id="mapBtn" class="glass" aria-label="Карта">${withIcons('🗺️')}</button>`);
    this.comp = $('<div id="compass"><div class="cIn cScale"></div><div class="cIn"></div><i class="cMid"></i></div>');
    this.view = $(`<section id="mapView" hidden>
      <div class="mapTabs"></div>
      <div class="mapFrame"><canvas></canvas>
        <div class="mapZoom"><button data-z="1" aria-label="Приблизить">+</button><button data-z="-1" aria-label="Отдалить">−</button></div>
        <div class="mapNote" hidden></div></div>
      <div class="mapSide"></div>
      <button class="mapClose" aria-label="Закрыть карту">✕</button></section>`);
    hud.append(this.btn, this.comp, this.view);
    [this.cScale, this.cIn] = this.comp.querySelectorAll('.cIn');
    this.cv = this.view.querySelector('canvas');
    this.frame = this.view.querySelector('.mapFrame');
    this.side = this.view.querySelector('.mapSide');
    this.note = this.view.querySelector('.mapNote');
    const tabs = this.view.querySelector('.mapTabs');
    this.tabEls = {};
    for (const [k, L] of Object.entries(LEVELS)) {
      const b = $(`<button class="mapTab"><b>${L.name}</b><small>${L.sub}</small></button>`);
      b.addEventListener('click', () => { this.tab = k; if (k === 'metro') this.layer = 2; else if (k === 'crypt') this.layer = 0; this.zoom = 1; this.cx = this.cy = 0.5; this.sel = null; this.refresh(); });
      tabs.append(b); this.tabEls[k] = b;
    }
    const stop = (e) => e.stopPropagation();
    for (const ev of ['pointerdown', 'pointerup', 'pointermove', 'touchstart', 'wheel']) this.view.addEventListener(ev, stop);
    // onTap — срабатывает и вторым пальцем, пока первый бежит
    onTap(this.btn, () => this.toggle());
    onTap(this.view.querySelector('.mapClose'), () => this.toggle(false));
    for (const z of this.view.querySelectorAll('.mapZoom button')) z.addEventListener('click', () => this.zoomBy(+z.dataset.z > 0 ? 2 : 0.5));
    this.bindPointer();
  }

  bindPointer() {
    const cv = this.cv, pts = new Map();
    let moved = 0, pinch = 0;
    cv.addEventListener('pointerdown', (e) => { cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); moved = 0; if (pts.size === 2) pinch = this.pinchD(pts); });
    cv.addEventListener('pointermove', (e) => {
      const p = pts.get(e.pointerId); if (!p) return;
      if (pts.size === 2) {
        p[0] = e.clientX; p[1] = e.clientY;
        const d = this.pinchD(pts); if (pinch > 0 && d > 0) { this.zoomBy(d / pinch, true); pinch = d; } moved = 99; return;
      }
      const dx = e.clientX - p[0], dy = e.clientY - p[1]; p[0] = e.clientX; p[1] = e.clientY;
      moved += Math.abs(dx) + Math.abs(dy);
      if (this.zoom > 1 && moved > 6) { const s = this.inner() * this.zoom; this.cx -= dx / s; this.cy -= dy / s; this.clampView(); this.draw(); }
    });
    const up = (e) => {
      if (!pts.has(e.pointerId)) return;
      const single = pts.size === 1; pts.delete(e.pointerId);
      if (single && moved < 8) this.tapAt(e.clientX, e.clientY);
    };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', (e) => pts.delete(e.pointerId));
    cv.addEventListener('wheel', (e) => { e.preventDefault(); this.zoomBy(e.deltaY < 0 ? 1.25 : 0.8, true); }, { passive: false });
  }
  pinchD(pts) { const [a, b] = [...pts.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); }
  zoomBy(k, free) {
    let z = this.zoom * k; z = Math.max(1, Math.min(6, free ? z : Math.round(z)));
    this.zoom = z; this.clampView(); this.draw();
  }
  clampView() { const h = 0.5 / this.zoom; this.cx = Math.max(h, Math.min(1 - h, this.cx)); this.cy = Math.max(h, Math.min(1 - h, this.cy)); }

  toggle(on = !this.open) {
    this.open = on; this.view.hidden = !on; this.btn.classList.toggle('on', on);
    if (on) {
      const p = this.player.pos;
      this.tab = this.expedition?.inside ? this.tab : levelOf(p.x, p.y, p.z);
      this.sel = null; this.zoom = 1; this.cx = this.cy = 0.5; this.layer = this.tab === 'crypt' ? CRYPT.layerOf(p.y) : layerOf(p.x, p.y, p.z);
      if (this.tab === 'metro' && p.x > 96 && p.z > -82 && p.z < 4) { this.zoom = 3.5; [this.cx, this.cy] = this.toU(p.x, p.z); this.clampView(); }   // в залах сразу крупно
      this.refresh();
    } else if (this.dirty) this.save();
  }

  // ---- координаты ----
  L() { return LEVELS[this.tab]; }
  // мир → доля карты 0..1
  toU(x, z, L = this.L()) { return [(x - L.x0) / L.span, (z - L.z0) / L.span]; }
  // доля карты → пиксели холста
  inner() { return this.size - 2 * PAD; }
  toPx(u, v) { const n = this.inner(), s = n * this.zoom; return [PAD + n / 2 + (u - this.cx) * s, PAD + n / 2 + (v - this.cy) * s]; }
  cellName(x, z, L = this.L()) {
    const [u, v] = this.toU(x, z, L), n = L.grid;
    return LETTERS[Math.max(0, Math.min(n - 1, Math.floor(u * n)))] + (Math.max(0, Math.min(n - 1, Math.floor(v * n))) + 1);
  }
  groundY(lvl, x, z) {
    if (lvl === 'surf') return heightAt(x, z);
    if (lvl === 'vall') { const g = uwGround(x, z); return g ?? UW.Y0; }
    if (lvl === 'metro') return LAYERS[this.layer ?? 2].y;
    if (lvl === 'crypt') return CRYPT.LAYERS[this.layer ?? 0].y;
    const L = LEVELS.cave, i = Math.floor((x - L.x0) / L.cell), j = Math.floor((z - L.z0) / L.cell);
    const f = this.fog.cave[j * L.n + i];
    return f >= 3 ? L.y0 + (f - 3) / 252 * (L.y1 - L.y0) : this.player.pos.y;
  }

  tapAt(cx, cy) {
    const r = this.cv.getBoundingClientRect(), px = cx - r.left, py = cy - r.top;
    const L = this.L(), s = this.inner() * this.zoom;
    // своя метка рядом — выбрать её
    let best = null, bd = 26;
    for (const m of this.marks) {
      if (m.lvl !== this.tab) continue;
      const [mx, my] = this.toPx(...this.toU(m.x, m.z));
      const d = Math.hypot(mx - px, my - py + 14); if (d < bd) { bd = d; best = m; }
    }
    if (best) { this.sel = { mark: best, ...best }; this.refresh(); return; }
    const u = this.cx + (px - PAD - this.inner() / 2) / s, v = this.cy + (py - PAD - this.inner() / 2) / s;
    if (u < 0 || u > 1 || v < 0 || v > 1) return;
    const x = L.x0 + u * L.span, z = L.z0 + v * L.span;
    if (this.marks.length >= MAX_MARKS) { this.sel = { full: true }; this.refresh(); return; }
    const used = new Set(this.marks.map((m) => m.c));
    const c = [0, 1, 2, 3, 4].find((i) => !used.has(i)) ?? 0;
    this.sel = { x, z, lvl: this.tab, c, ic: 2, name: '' };
    this.refresh();
  }

  // ---- боковая панель ----
  refresh() {
    for (const k in this.tabEls) this.tabEls[k].classList.toggle('on', k === this.tab);
    this.sizeCanvas();
    const S = this.sel, side = this.side;
    const count = `Меток ${this.marks.length} из ${MAX_MARKS}.`;
    const inRift = this.expedition?.inside;
    this.note.hidden = !inRift; this.note.textContent = inRift ? 'Ты в Каменном разломе — его на карте нет.' : '';
    if (!S || S.full) {
      side.innerHTML = `<h3>Карта</h3>
        ${S?.full ? `<p class="bad">Уже ${MAX_MARKS} меток. Нажми на старую метку и убери её.</p>` : ''}
        <p>Нажми на карту — поставить метку. Нажми на свою метку — переименовать или убрать.</p>
        <p class="dim">${count} Метки видны в игре на полоске сверху: куда идти и сколько метров.</p>
        ${!LAYER_SETS[this.tab] ? '' : `<div class="mapList mapLayers">${LAYER_SETS[this.tab].map((l, i) => `<button data-layer="${i}" class="${i === this.layer ? 'on' : ''}">${l.name}<small>${l.sub}</small></button>`).join('')}</div>`}
        ${this.tab !== 'cave' ? '' : '<p class="dim">Тёмные места открываются, когда ты там пройдёшь.</p>'}
        <div class="mapList">${this.marks.map((m) => `<button data-id="${m.id}"><i style="background:${COLORS[m.c]}">${withIcons(ICONS[m.ic])}</i>${esc(m.name || 'Метка')}<small>${LEVELS[m.lvl].name}</small></button>`).join('')}</div>`;
      for (const b of side.querySelectorAll('.mapLayers button')) b.addEventListener('click', () => { this.layer = +b.dataset.layer; this.refresh(); });
      for (const b of side.querySelectorAll('.mapList button[data-id]')) b.addEventListener('click', () => {
        const m = this.marks.find((q) => q.id === +b.dataset.id); if (!m) return;
        this.tab = m.lvl; this.zoom = 1; this.cx = this.cy = 0.5; this.sel = { mark: m, ...m }; this.refresh();
      });
    } else {
      const L = LEVELS[S.lvl];
      side.innerHTML = `<h3>${S.mark ? 'Метка' : 'Новая метка'} · клетка ${this.cellName(S.x, S.z, L)}</h3>
        <div class="mRow">${COLORS.map((c, i) => `<button class="mDot${i === S.c ? ' on' : ''}" data-c="${i}" style="background:${c}" aria-label="Цвет ${i + 1}"></button>`).join('')}</div>
        <div class="mRow">${ICONS.map((ic, i) => `<button class="mIc${i === S.ic ? ' on' : ''}" data-i="${i}">${withIcons(ic)}</button>`).join('')}</div>
        <input class="mName" maxlength="24" placeholder="Подпись (можно пустую)" value="${esc(S.name || '')}">
        <div class="mBtns">${S.mark ? '<button class="mDel">Убрать</button>' : '<button class="mNo">Отмена</button>'}<button class="mOk">${S.mark ? 'Сохранить' : 'Поставить'}</button></div>
        <p class="dim">${count}</p>`;
      for (const b of side.querySelectorAll('.mDot')) b.addEventListener('click', () => { S.c = +b.dataset.c; this.refresh(); });
      for (const b of side.querySelectorAll('.mIc')) b.addEventListener('click', () => { S.ic = +b.dataset.i; this.refresh(); });
      const inp = side.querySelector('.mName');
      inp.addEventListener('input', () => { S.name = inp.value; });
      inp.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') { inp.blur(); this.commit(); } });
      inp.addEventListener('keyup', (e) => e.stopPropagation());
      side.querySelector('.mOk').addEventListener('click', () => this.commit());
      side.querySelector('.mNo')?.addEventListener('click', () => { this.sel = null; this.refresh(); });
      side.querySelector('.mDel')?.addEventListener('click', () => {
        this.marks = this.marks.filter((m) => m !== S.mark); this.sel = null; this.save(); this.refresh();
      });
    }
    this.draw();
  }
  commit() {
    const S = this.sel; if (!S) return;
    const name = (S.name || '').trim().replace(/\s+/g, ' ').slice(0, 24);
    if (S.mark) Object.assign(S.mark, { c: S.c, ic: S.ic, name });
    else if (this.marks.length < MAX_MARKS) this.marks.push({ id: this.next++, lvl: S.lvl, x: +S.x.toFixed(1), z: +S.z.toFixed(1), y: Math.round(this.groundY(S.lvl, S.x, S.z)), c: S.c, ic: S.ic, name });
    this.sel = null; this.save(); this.refresh();
  }

  // ---- картинки уровней ----
  // Рельеф с тенью от склонов (свет слева сверху) — как нарисованная карта
  surfImage() {
    return this.maps.surf || (this.jobs.surf ||= this.surfJob()).c;
  }
  surfJob() {
    const L = LEVELS.surf;
    const hAt = (x, z) => { const r = Math.hypot(x, z); return r > 206 ? 22 + (r - 206) * 0.7 + fbm(x * 0.018, z * 0.018, 4) * 16 : heightAt(x, z); };
    return relief(L, 400, hAt, (x, z, h, t) => {
      const r = Math.hypot(x, z);
      if (r > 206) { const k = clamp01((h - 30) / 60); return [mix(150, 200, k), mix(140, 190, k), mix(118, 168, k)]; }
      if (r < 33 && h < -170) return [72, 132, 172, 1];
      if (streamAt(x, z) > 0.5) return [92, 156, 196, 1];
      if (h < -45) { const k = clamp01((-h - 45) / 130); return [mix(84, 34, k), mix(92, 42, k), mix(96, 54, k)]; }
      if (h < -3) return [156, 146, 118];
      const n = fbm(x * 0.02 + 7, z * 0.02 - 3, 3);
      if (h < 14) return [mix(110, 134, t) + n * 14, mix(156, 172, t) + n * 10, mix(82, 92, t)];
      return [164, 158, 122];
    }, 10);
  }
  valleyImage() {
    if (this.maps.vall) return this.maps.vall;
    if (UW.ready) this.jobs.vall ||= this.valleyJob();
    return this.fogImage('vall');   // пока подробная карта рисуется — простая
  }
  valleyJob() {
    const L = LEVELS.vall;
    const hAt = (x, z) => uwGround(x, z) ?? UW.Y0 + 230 + fbm(x * 0.02, z * 0.02, 4) * 40;
    return relief(L, 400, hAt, (x, z, h) => {
      const ly = h - UW.Y0, d = Math.hypot(x - UW.CX, z - UW.CZ);
      if (d < 16) return [236, 226, 176, 1];
      if (h < lakeLevel(x, z)) return [72, 132, 172, 1];
      if (uwGround(x, z) == null) { const k = clamp01((ly - 200) / 90); return [mix(108, 150, k), mix(100, 142, k), mix(92, 128, k)]; }
      if (ly < 10) { const n = fbm(x * 0.02, z * 0.02 + 5, 3); return [104 + n * 14, 156 + n * 12, 92]; }
      if (ly < 45) { const k = (ly - 10) / 35; return [mix(126, 168, k), mix(156, 160, k), mix(100, 128, k)]; }
      const k = clamp01((ly - 45) / 150); return [mix(172, 214, k), mix(166, 208, k), mix(146, 192, k)];
    }, 0);
  }
  // Подробная карта рисуется понемногу и заранее, пока герой на этом уровне: вся сразу она стоила рывка в полсекунды.
  // Открыли раньше, чем готова, — дорисовываем на глазах, отдавая ей больше времени в кадре
  prepare(ms) {
    const p = this.player.pos, lvl = this.open ? this.tab : this.expedition?.inside ? '' : levelOf(p.x, p.y, p.z);
    if (this.maps[lvl] || (lvl !== 'surf' && (lvl !== 'vall' || !UW.ready))) return;
    const job = this.jobs[lvl] ||= lvl === 'surf' ? this.surfJob() : this.valleyJob();
    const till = performance.now() + ms;
    do {
      if (!job.next().done) continue;
      this.maps[lvl] = job.c; delete this.jobs[lvl];
      this.drawT = 0;
      return;
    } while (performance.now() < till);
  }
  // Долина луча видна вся сразу: заполняем сетку по настоящей высоте пола, как только долина построена
  fillValley() {
    if (this.vallFull || !UW.ready) return;
    const L = LEVELS.vall, F = this.fog.vall, n = L.n;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const f = uwGround(L.x0 + (i + 0.5) * L.cell, L.z0 + (j + 0.5) * L.cell);
      F[j * n + i] = f == null ? 1 : 3 + Math.round(clamp01((f - L.y0) / (L.y1 - L.y0)) * 252);
    }
    this.vallFull = true; this.imgDirty.vall = true;
  }
  fogImage(k) {
    if (k === 'vall') this.fillValley();
    const L = LEVELS[k], N = L.n;
    let c = this.imgs[k];
    if (c && !this.imgDirty[k]) return c;
    if (!c) { c = this.imgs[k] = document.createElement('canvas'); c.width = c.height = N; }
    const g = c.getContext('2d'), im = g.createImageData(N, N), F = this.fog[k];
    for (let i = 0; i < N * N; i++) {
      const f = F[i]; let col;
      if (f === 0) col = [26, 34, 42];
      else if (f === 1) col = [74, 66, 60];
      else if (f === 2) col = [12, 13, 18];
      else {
        const t = (f - 3) / 252;
        col = k === 'vall' ? [mix(96, 196, t), mix(140, 196, t), mix(104, 150, t)] : [mix(104, 196, t), mix(96, 180, t), mix(88, 152, t)];
        // перепад к соседу — тёмная черта, как горизонталь
        const r = F[i + 1], d = F[i + N];
        if ((r >= 3 && Math.abs(r - f) > 6) || (d >= 3 && Math.abs(d - f) > 6)) col = col.map((v) => v * 0.88);
      }
      im.data[i * 4] = col[0]; im.data[i * 4 + 1] = col[1]; im.data[i * 4 + 2] = col[2]; im.data[i * 4 + 3] = 255;
    }
    g.putImageData(im, 0, 0);
    this.imgDirty[k] = false;
    return c;
  }

  sizeCanvas() {
    const r = this.frame.getBoundingClientRect(), s = Math.max(120, Math.floor(Math.min(r.width, r.height)));
    const dpr = Math.min(2, devicePixelRatio || 1);
    if (this.size !== s || this.dpr !== dpr) {
      this.size = s; this.dpr = dpr;
      this.cv.width = this.cv.height = Math.round(s * dpr);
      this.cv.style.width = this.cv.style.height = s + 'px';
    }
  }

  // все значки на уровне: свои метки + сами поставленные места
  autoMarks(lvl) {
    const out = [];
    const add = (x, y, z, ic, name) => { if (levelOf(x, y, z) === lvl) out.push({ x, z, ic, name }); };
    add(CAMP.x, 1, CAMP.z, '🏕️', 'Лагерь');
    add(LIFT.X, LIFT.TOP, LIFT.Z, '⚙️', 'Подъёмник'); add(LIFT.X, LIFT.ST, LIFT.Z, '⚙️', 'Клеть');
    if (this.expedition?.state.visited) add(LIFT.X, LIFT.BOT, LIFT.Z, '⚙️', 'Подъёмник');
    // только своё Сердце лагеря (поставил сам или вписан в него); чужие, в том числе ботов, на карте не видны
    const me = this.base?.world?.me;
    for (const p of this.base?.pieces?.values?.() || []) if (p.t === 'heart' && me && (p.by === me || (p.auth || []).includes(me))) add(p.x, p.y, p.z, '❤️', 'Моё Сердце');
    const objs = this.survival?.mine || [];
    for (const o of objs) if (o.kind === 'bedroll') add(o.x, o.y, o.z, '🛏️', o.name || 'Спальник');
    // рюкзаки после смерти: на карте только три последних; подобранный рюкзак пропадает сам
    for (const o of objs.filter((q) => q.kind === 'lostpack').sort((a, b) => b.id - a.id).slice(0, 3)) add(o.x, o.y, o.z, '🎒', 'Твой рюкзак');
    return out;
  }
  places(lvl) {
    if (lvl === 'surf') return [[0, 0, 'Шахта · озеро'], [W.CRAG.x, W.CRAG.z + 10, 'Утёс'], ...SOURCES.map((s) => [s.x, s.z, 'Исток ручья'])];
    if (lvl === 'vall') return [[UW.CX, UW.CZ + 26, 'Луч'], [UW.CX + LAKE.x, UW.CZ + LAKE.z, 'Озеро'], ...CRYPT.entrances()];
    // ворота метро подписываем, когда игрок сам их нашёл
    if (lvl === 'cave') {
      const L = LEVELS.cave, seen = (x, z) => this.fog.cave[Math.floor((z - L.z0) / L.cell) * L.n + Math.floor((x - L.x0) / L.cell)] > 2;
      return [...GATES.map((g) => [g.x + g.ox * 9, g.z + g.oz * 9, 'Вход в метро'])].filter(([x, z]) => seen(x, z));
    }
    return [];
  }

  draw() {
    if (!this.open || !this.size) return;
    const g = this.cv.getContext('2d'), s = this.size, L = this.L(), Z = this.zoom, n0 = this.inner();
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    g.clearRect(0, 0, s, s);
    const metro = this.tab === 'metro', crypt = this.tab === 'crypt', img = metro || crypt ? null : this.tab === 'surf' ? this.surfImage() : this.tab === 'vall' ? this.valleyImage() : this.fogImage(this.tab);
    const [ox, oy] = this.toPx(0, 0), full = n0 * Z;
    // сама карта — в скруглённой рамке
    g.save();
    g.beginPath(); g.roundRect(PAD, PAD, n0, n0, 10); g.clip();
    g.fillStyle = '#1a2630'; g.fillRect(PAD, PAD, n0, n0);
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
    if (metro) { g.globalAlpha = 0.4; g.drawImage(this.fogImage('cave'), ox, oy, full, full); g.globalAlpha = 1; }   // пройденные пещеры — тенью под кольцом
    if (crypt) {   // под комнатами — тенью сама долина
      const V = LEVELS.vall, a = this.toPx(...this.toU(V.x0, V.z0)), w = V.span * full / L.span;
      g.globalAlpha = 0.38; g.drawImage(this.valleyImage(), a[0], a[1], w, w); g.globalAlpha = 1;
      CRYPT.drawCrypt(g, (x, z) => this.toPx(...this.toU(x, z)), full / L.span, this.layer ?? 0);
    } else if (metro) drawMetro(g, (x, z) => this.toPx(...this.toU(x, z)), full / L.span, this.layer ?? 2, this.train); else g.drawImage(img, ox, oy, full, full);
    // сетка: тонкие светлые линии
    const n = L.grid, cs = full / n;
    g.strokeStyle = 'rgba(255,255,255,.16)'; g.lineWidth = 1;
    g.beginPath();
    for (let i = 1; i < n; i++) { const x = Math.round(ox + i * cs) + 0.5, y = Math.round(oy + i * cs) + 0.5; g.moveTo(x, oy); g.lineTo(x, oy + full); g.moveTo(ox, y); g.lineTo(ox + full, y); }
    g.stroke();
    // мягкое затемнение к краям
    const vg = g.createRadialGradient(s / 2, s / 2, n0 * 0.35, s / 2, s / 2, n0 * 0.75);
    vg.addColorStop(0, 'rgba(10,16,24,0)'); vg.addColorStop(1, 'rgba(10,16,24,.38)');
    g.fillStyle = vg; g.fillRect(PAD, PAD, n0, n0);
    g.restore();
    g.strokeStyle = 'rgba(232,214,166,.55)'; g.lineWidth = 1.5;
    g.beginPath(); g.roundRect(PAD - 0.75, PAD - 0.75, n0 + 1.5, n0 + 1.5, 10.5); g.stroke();
    // буквы сверху и цифры слева — на полях, по середине клеток
    g.font = '700 10px system-ui, sans-serif'; g.fillStyle = 'rgba(232,214,166,.85)'; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let i = 0; i < n; i++) {
      const c = ox + (i + 0.5) * cs; if (c > PAD - 2 && c < s - PAD + 2) g.fillText(LETTERS[i], c, PAD / 2 + 1);
      const r = oy + (i + 0.5) * cs; if (r > PAD - 2 && r < s - PAD + 2) g.fillText(String(i + 1), PAD / 2, r);
    }
    g.save();
    g.beginPath(); g.rect(PAD, PAD, n0, n0); g.clip();
    const text = (t, x, y, col = '#fff') => {
      g.save(); g.shadowColor = 'rgba(0,0,0,.85)'; g.shadowBlur = 3; g.shadowOffsetY = 1; g.fillStyle = col; g.fillText(t, x, y); g.restore();
    };
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = 'italic 600 11px Georgia, serif';
    for (const [x, z, t] of this.places(this.tab)) { const [px, py] = this.toPx(...this.toU(x, z)); text(t, px, py, '#fff6dc'); }
    if (metro) { g.font = '700 10px system-ui, sans-serif'; for (const [x, z, t, dy] of metroNames()) { const [px, py] = this.toPx(...this.toU(x, z)); text(t, px, py + dy, dy === -13 ? '#a8f0dc' : '#fff3cf'); } }
    if (crypt) { g.font = '700 10px system-ui, sans-serif'; for (const [x, z, t] of CRYPT.cryptNames()) { const [px, py] = this.toPx(...this.toU(x, z)); text(t, px, py, '#a8f0dc'); } }
    // сами поставленные значки: маленькие круглые фишки
    for (const m of this.autoMarks(this.tab)) {
      const [px, py] = this.toPx(...this.toU(m.x, m.z));
      g.save(); g.shadowColor = 'rgba(0,0,0,.5)'; g.shadowBlur = 4;
      g.fillStyle = 'rgba(20,34,46,.9)'; g.beginPath(); g.arc(px, py, 10, 0, Math.PI * 2); g.fill(); g.restore();
      g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 1.2; g.beginPath(); g.arc(px, py, 10, 0, Math.PI * 2); g.stroke();
      pic(g, m.ic, px, py, 15); g.fillStyle = '#fff';
      g.font = '600 10px system-ui, sans-serif'; text(m.name, px, py + 18);
    }
    // метки игрока (булавки) и выбранная/новая
    const pin = (m, ghost) => {
      const [px, py] = this.toPx(...this.toU(m.x, m.z));
      g.save(); g.globalAlpha = ghost ? 0.85 : 1;
      g.shadowColor = 'rgba(0,0,0,.45)'; g.shadowBlur = 5; g.shadowOffsetY = 2;
      g.fillStyle = COLORS[m.c];
      g.beginPath(); g.moveTo(px, py); g.arc(px, py - 16, 10, Math.PI * 0.72, Math.PI * 2.28); g.closePath(); g.fill();
      g.shadowColor = 'transparent'; g.strokeStyle = '#fff'; g.lineWidth = 1.8; g.stroke();
      pic(g, ICONS[m.ic], px, py - 16, 15); g.fillStyle = '#fff';
      g.font = '700 10px system-ui, sans-serif';
      if (m.name || ghost) text(m.name || 'Новая метка…', px, py + 8);
      g.restore();
    };
    for (const m of this.marks) if (m.lvl === this.tab && (!this.sel || this.sel.mark !== m)) pin(m);
    if (this.sel && !this.sel.full && this.sel.lvl === this.tab) pin(this.sel, !this.sel.mark);
    // герой: светлый круг и стрелка туда, куда смотрит камера
    const p = this.player.pos;
    if (!this.expedition?.inside && levelOf(p.x, p.y, p.z) === this.tab) {
      const [px, py] = this.toPx(...this.toU(p.x, p.z)), a = -(this.yaw || 0);
      g.save(); g.translate(px, py);
      g.fillStyle = 'rgba(255,214,107,.25)'; g.beginPath(); g.arc(0, 0, 13, 0, Math.PI * 2); g.fill();
      g.rotate(a);
      g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 4;
      g.fillStyle = '#ffd36b'; g.strokeStyle = '#3a2a00'; g.lineWidth = 1.5;
      g.beginPath(); g.moveTo(0, -10); g.lineTo(7, 7); g.lineTo(0, 3.5); g.lineTo(-7, 7); g.closePath(); g.fill(); g.stroke();
      g.restore();
    }
    g.restore();
  }

  // ---- каждый кадр ----
  update(dt, yaw, show) {
    this.yaw = yaw;
    const p = this.player.pos, lvl = levelOf(p.x, p.y, p.z);
    // туман: открываем клетки вокруг героя
    this.revT -= dt;
    if (this.revT <= 0 && !this.expedition?.inside && lvl === 'cave') { this.revT = 0.35; this.reveal(lvl, p); }
    this.saveT -= dt;
    if (this.dirty && this.saveT <= 0) { this.saveT = 10; this.save(); }
    this.prepare(this.open ? 8 : 1.5);
    if (this.open) { this.drawT = (this.drawT || 0) - dt; if (this.drawT <= 0) { this.drawT = 0.2; this.draw(); } }
    this.compass(yaw, show && !this.open);
  }
  reveal(lvl, p) {
    const L = LEVELS[lvl], F = this.fog[lvl], R = L.reveal, n = L.n;
    const i0 = Math.floor((p.x - R - L.x0) / L.cell), i1 = Math.floor((p.x + R - L.x0) / L.cell);
    const j0 = Math.floor((p.z - R - L.z0) / L.cell), j1 = Math.floor((p.z + R - L.z0) / L.cell);
    let changed = false;
    for (let j = Math.max(0, j0); j <= Math.min(n - 1, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(n - 1, i1); i++) {
      const k = j * n + i, x = L.x0 + (i + 0.5) * L.cell, z = L.z0 + (j + 0.5) * L.cell;
      if (F[k] > 0) continue;
      if (Math.hypot(x - p.x, z - p.z) > R) continue;
      let f;
      if (lvl === 'cave') {
        if (!caveBounds()) return;
        f = mineFloor(x, z, p.y + 1);
        if (f == null) f = null; else if (f < p.y - 14) f = -1e9;
      } else {
        if (!UW.ready) return;
        f = uwGround(x, z);
      }
      F[k] = f == null ? 1 : f < -1e8 ? 2 : 3 + Math.round(clamp01((f - L.y0) / (L.y1 - L.y0)) * 252);
      changed = true;
    }
    if (changed) { this.dirty = true; this.imgDirty[lvl] = true; }
  }

  // компас сверху: тонкая шкала (метка «С» — север) и круглые значки только своих меток, под значком — метры;
  // ↓/↑ — метка ниже/выше героя. Названий нет: подписи меток видно на карте.
  compass(yaw, show) {
    if (this.comp.hidden === show) this.comp.hidden = !show;
    if (!show) return;
    const p = this.player.pos, FOV = Math.PI * 0.7;
    // ширину спрашиваем у страницы один раз (и после поворота экрана): в каждом кадре это лишний пересчёт разметки
    if (this.cW !== innerWidth) { this.cW = innerWidth; this.cw = this.comp.clientWidth || 300; this.buildScale(this.cw / FOV); }
    const w = this.cw;
    // риски и цифры лежат на одной ленте — двигаем её целиком, а не каждую отдельно
    const turn = `translateX(${(w / 2 + Math.atan2(Math.sin(yaw), Math.cos(yaw)) * w / FOV).toFixed(1)}px)`;
    if (turn !== this.cTurn) this.cScale.style.transform = this.cTurn = turn;
    const items = [];
    const near = (x, y, z, icon, key, col) => {
      const dx = x - p.x, dz = z - p.z, dist = Math.round(Math.hypot(dx, dz)), dy = y - p.y;
      if (dist < 3 && Math.abs(dy) < 3) return;
      const arrow = dy < -8 ? '↓' : dy > 8 ? '↑' : '';
      items.push({ a: Math.atan2(-dx, -dz), dist, arrow, key, col, icon });
    };
    for (const m of this.marks) near(m.x, m.y ?? this.groundY(m.lvl, m.x, m.z), m.z, ICONS[m.ic], 'm' + m.id + m.c + m.ic, COLORS[m.c]);
    // шаги противников рядом (footsteps.js): значок с той стороны, где идут; ярче — ближе
    for (const h of this.heard || []) items.push({ a: h.a, key: 's' + h.id, step: true, k: h.k });
    let sig = '';
    for (const it of items) {
      let b = it.a - yaw; b = Math.atan2(Math.sin(b), Math.cos(b));
      const x = -b / (FOV / 2);
      it.off = Math.abs(x) > 0.78;   // метка за краем — маленький значок у края полоски
      it.x = (0.5 + Math.max(-0.78, Math.min(0.78, x)) * 0.5) * w;
      sig += it.key + (it.off ? '>' : '') + '|';
    }
    if (sig !== this.cSig) {
      this.cSig = sig;
      this.cIn.innerHTML = items.map((it) => it.step ? STEP : `<span class="cMark${it.off ? ' cEdge' : ''}"><i style="background:${it.col}">${withIcons(it.icon)}</i>${it.off ? '' : '<small></small>'}</span>`).join('');
      this.cKids = [...this.cIn.children].map((el) => ({ el, small: el.querySelector('small') }));
    }
    items.forEach((it, i) => {
      const kid = this.cKids[i], tr = `translateX(${it.x.toFixed(1)}px) translateX(-50%)`;
      if (tr !== kid.tr) kid.el.style.transform = kid.tr = tr;
      if (it.step) { const o = it.k.toFixed(2); if (o !== kid.o) kid.el.style.opacity = kid.o = o; }
      else if (kid.small) {
        const d = (it.dist >= 1000 ? (it.dist / 1000).toFixed(1) + ' км' : it.dist + ' м') + (it.arrow && ' ' + it.arrow);
        if (d !== kid.d) kid.small.textContent = kid.d = d;
      }
    });
  }
  // риски каждые 15°, над ними цифры (градусы по часовой от севера, как в Rust); на севере — жёлтая «С».
  // Лента длиннее круга на видимую часть, чтобы за севером и югом шкала продолжалась.
  buildScale(px) {
    let html = '';
    for (let k = -18; k <= 18; k++) {
      const deg = (720 - k * 15) % 360, at = `style="transform:translateX(${(-k * Math.PI / 12 * px).toFixed(1)}px) translateX(-50%)"`;
      html += `<span class="cT${k % 3 ? '' : ' big'}" ${at}></span>` + (deg ? `<span class="cDeg${k % 6 ? '' : ' big'}" ${at}>${deg}</span>` : `<span class="cN" ${at}>С</span>`);
    }
    this.cScale.innerHTML = html;
  }
}

// значок шагов: два следа босых ног
const STEP_ICON = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><g fill="#fff"><ellipse cx="8" cy="9" rx="3" ry="4.6" transform="rotate(-12 8 9)"/><circle cx="6.2" cy="3.1" r="1"/><circle cx="8.6" cy="2.6" r="1"/><circle cx="10.6" cy="3.6" r=".9"/><ellipse cx="16" cy="16" rx="3" ry="4.6" transform="rotate(12 16 16)"/><circle cx="13.6" cy="10.4" r=".9"/><circle cx="15.6" cy="9.6" r="1"/><circle cx="18" cy="10.2" r="1"/></g></svg>';
const STEP = `<span class="cStep">${STEP_ICON}</span>`;

// Картинка уровня: высота → цвет (paint) и тень склонов. paint может вернуть [r,g,b,1] — тогда без тени (вода, свет).
// contour — шаг горизонталей в метрах (0 — без них).
// Считается по строкам: next() — ещё одна строка, c — холст, на котором они появляются полосами. N кратно 40
function relief(L, N, hAt, paint, contour) {
  const c = document.createElement('canvas'); c.width = c.height = N;
  return Object.assign(reliefRows(c, L, N, hAt, paint, contour), { c });
}
function* reliefRows(c, L, N, hAt, paint, contour) {
  const g = c.getContext('2d'), im = g.createImageData(N, N), H = new Float32Array(N * N), st = L.span / N;
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) H[j * N + i] = hAt(L.x0 + (i + 0.5) * st, L.z0 + (j + 0.5) * st);
    yield;
  }
  const lx = -0.55, ly = -0.6, lz = 0.58;                // свет слева сверху
  let lo = Infinity, hi = -Infinity; for (const h of H) { if (h < lo) lo = h; if (h > hi) hi = h; }
  for (let j = 0; j < N; j++) { for (let i = 0; i < N; i++) {
    const k = j * N + i, h = H[k], x = L.x0 + (i + 0.5) * st, z = L.z0 + (j + 0.5) * st;
    const hx = (H[j * N + Math.min(N - 1, i + 1)] - H[j * N + Math.max(0, i - 1)]) / (2 * st);
    const hz = (H[Math.min(N - 1, j + 1) * N + i] - H[Math.max(0, j - 1) * N + i]) / (2 * st);
    const nl = Math.hypot(hx, hz, 1), dot = (-hx * lx - hz * ly + lz) / nl;
    const col = paint(x, z, h, clamp01((h - lo) / (hi - lo || 1)));
    let sh = col[3] ? 1 : Math.max(0.55, Math.min(1.25, 0.35 + dot * 1.05));
    if (contour && !col[3] && Math.hypot(x, z) < 206 && h > -45) {
      const a = Math.floor(h / contour);
      if (a !== Math.floor(H[j * N + Math.min(N - 1, i + 1)] / contour) || a !== Math.floor(H[Math.min(N - 1, j + 1) * N + i] / contour)) sh *= 0.9;
    }
    im.data[k * 4] = Math.min(255, col[0] * sh); im.data[k * 4 + 1] = Math.min(255, col[1] * sh); im.data[k * 4 + 2] = Math.min(255, col[2] * sh); im.data[k * 4 + 3] = 255;
  }
    if (j % 40 === 39) g.putImageData(im, 0, 0, 0, j - 39, N, 40);   // полосами: каждый перенос на холст стоит времени
    yield;
  }
}

function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]); }
