import { sfx } from './audio-engine.js';
import { iconHtml, iconInline, BAG, HOT, ITEMS, durability, PICK_MAX, REPAIR } from './inventory.js';
import { bindDrag } from './drag.js';
import { CATS } from './craft.js';
import { RULES } from './world.js';
import { DEPLOY, remaining } from './survival.js';
import { SWING } from './player.js';
import { FIRE, holds, jammed } from './storage.js';
import { UW } from './underworld.js';

const label = { lostpack: 'Твой рюкзак', stash: 'Сундук', bedroll: 'Спальник', cargo: 'Грузовой ящик', bench: 'Верстак', furnace: 'Печь', campfire: 'Костёр' };
const PLACED = { stash: 'Сундук установлен · ' + BAG + ' ячеек', bench: 'Верстак стоит · подойди, чтобы изучать', furnace: 'Печь стоит · положи брёвна и подожги', campfire: 'Костёр сложен · положи брёвна и подожги' };
// огонь и стрелка в окне печи: нижний слой тёмный, верхний открывается по --k
const FLAME = '<svg viewBox="0 0 24 24"><path d="M13 1c1 5 7 7 7 14a8 8 0 0 1-16 0c0-4 2-6 4-8 0 2 1 3 2 4 2-3 3-6 3-10z"/></svg>';
const ARROW = '<svg viewBox="0 0 48 24"><path d="M1 8h28V1l18 11-18 11v-7H1z"/></svg>';
const count = (slots) => slots.filter(Boolean).length;
const depth = (y) => Math.round(y) + ' м';

export class CampUI {
  constructor({ survival, view, craft, respawn, toast, research }) {
    Object.assign(this, { survival, view, craft, respawn, toast, research });
    this.inv = survival.inv;
    this.selected = 'bedroll';
    this.cat = ''; // раздел крафта, '' — все
    const d = (this.dialog = document.getElementById('campPanel'));
    d.addEventListener('cancel', (e) => {
      if (survival.state.death) e.preventDefault();
    });
    d.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.code === 'KeyC' && this.page === 'craft' && !e.repeat) d.close();
    });
    d.addEventListener('close', () => {
      if (d.open) return;
      clearInterval(this.interval);
      this.page = '';
    });
    // Кнопка крафта срабатывает на pointerup. Её последующий click уже
    // попадает в подложку нового окна и не должен сразу закрыть его.
    let outside = false;
    d.addEventListener('pointerdown', (e) => {
      outside = e.target === d;
    });
    d.addEventListener('click', (e) => {
      if (((outside && e.target === d) || e.target.closest('.exit')) && !survival.state.death) d.close();
      outside = false;
    });
    survival.onAnswer = (out) => this.changed(out);
    survival.world.on((ev) => {
      if (ev.type === 'camp' && ev.by !== survival.world.me) this.changed(ev);
      if (ev.type !== 'camp' || ev.op !== 'hit' || !ev.obj) return;
      const p = view.player.pos, mine = ev.by === survival.world.me;
      if (Math.hypot(ev.obj.x - p.x, ev.obj.y - p.y, ev.obj.z - p.z) < 25 && !ev.why) sfx(ev.gone ? 'barrelBreak' : 'chop', mine ? 0.8 : 0.4);
      if (mine) { if (ev.gone || ev.why) toast(ev.why ? '⛔ ' + ev.why : '💥 Спальник сломан' + (ev.obj.who ? ': ' + ev.obj.who + ' больше не возродится дома' : '')); }
      else if (ev.gone && survival.isMine(ev.obj)) toast('⚠️ Твой спальник сломали!');
    });
    const cell = (b) => ({ bag: b.dataset.put === 'true', i: +b.dataset.i });
    bindDrag({
      areas: [d],
      host: d,
      cells: () => (this.page === 'storage' ? [...d.querySelectorAll('.slots [data-i]')] : []),
      item: (b) => {
        if (!b.isConnected || b.disabled) return null;
        const c = cell(b);
        return (c.bag ? this.inv.slots : this.box.slots)[c.i];
      },
      can: (a, b) => survival.canDrag(this.box, cell(a), cell(b)),
      drop: (a, b) => {
        if (survival.drag(this.box, cell(a), cell(b))) {
          sfx('equip', 0.73);
          this.moved(this.box);
        }
      },
    });
  }
  // Ящик подъёмника меняется сразу. Про вещи общего мира окно узнаёт из ответа мира (changed)
  moved(obj) {
    if (this.survival.local(obj)) this.contents(obj);
  }
  // Кто-то (мы или другой игрок) изменил сундук, рюкзак или спальник
  changed(out) {
    const { survival, box } = this, me = out.by === survival.world.me, obj = out.obj;
    if (me && out.why) this.toast(out.why);
    if (me && out.op === 'take' && obj?.kind === 'drop' && out.got) {
      const { id, n } = out.got[0].item;
      sfx('bag', 0.7);
      this.toast(`+${n} ${ITEMS[id].icon} ${ITEMS[id].name}`);
    }
    if (me && out.op === 'place' && obj && obj.kind !== 'lostpack' && obj.kind !== 'drop') {
      sfx('build', 0.73);
      if (obj.kind === 'bedroll') this.rename(obj);
      else this.toast(PLACED[obj.kind]);
    }
    if (me && out.op === 'fire' && !out.why) sfx(obj.lit ? 'build' : 'bag', 0.6);
    if (me && out.op === 'fold' && out.gone) {
      this.dialog.close();
      this.toast('Предмет возвращён в рюкзак');
      return;
    }
    if (this.page !== 'storage' || !box || survival.local(box)) return;
    if (!survival.has(box)) {
      this.dialog.close();
      this.toast(!me ? 'Здесь больше ничего нет' : survival.isMine(box) ? 'Снаряжение возвращено' : 'Рюкзак пуст');
    } else if (obj === box || (me && out.op !== 'place'))
      this.contents(box, out.why || (me && out.all && count(box.slots) ? 'Остаток на месте · рюкзак заполнен' : ''));
  }
  get open() {
    return this.dialog.open;
  }
  show(page, small, title, icon, body) {
    const d = this.dialog;
    clearInterval(this.interval);
    this.page = page;
    d.dataset.page = page;
    d.innerHTML =
      '<section><header>' +
      icon +
      '<div><small></small><h2 id="campTitle"></h2></div>' +
      (page === 'death' ? '' : '<button type="button" class="exit" aria-label="Закрыть">×</button>') +
      '</header>' +
      body +
      '</section>';
    d.querySelector('small').textContent = small;
    d.querySelector('h2').textContent = title;
    if (!d.open) {
      if (document.pointerLockElement) document.exitPointerLock();
      d.showModal();
    }
  }
  recipes(selected) {
    const d = this.dialog;
    const top = this.open ? d.querySelector('.cards')?.scrollTop || 0 : 0;
    const repair = this.inv.wornPick;
    const pinned = ['bedroll', 'stash', 'bench', 'furnace', 'campfire', 'pickaxe', 'hammer', 'axe'];
    const rank = ({ what }) => (pinned.includes(what) ? pinned.indexOf(what) : pinned.length);
    const all = this.craft.list().sort((a, b) => rank(a) - rank(b));
    if (repair >= 0)
      all.unshift({
        what: 'repair',
        cat: 'tool',
        name: 'Ремонт',
        icon: iconHtml('pickaxe'),
        can: this.inv.canPay(REPAIR),
      });
    const cats = Object.keys(CATS).filter((c) => all.some((r) => r.cat === c));
    if (!cats.includes(this.cat)) this.cat = '';
    const rows = this.cat ? all.filter((r) => r.cat === this.cat) : all;
    const row = rows.find((r) => r.what === (selected || this.selected)) || rows[0];
    const id = (this.selected = row.what),
      fixing = id === 'repair';
    const cost = fixing ? REPAIR : RULES.recipes[id].cost,
      item = fixing ? 'pickaxe' : id;
    const hp = fixing ? durability(this.inv.slots[repair]) : 0;
    const status = row.have
      ? 'Уже есть'
      : row.full
        ? 'Нет места'
        : !row.can
          ? 'Мало материалов'
          : fixing
            ? 'Починить'
            : 'Создать';
    this.show(
      'craft',
      'Снаряжение',
      'Базовый крафт',
      '',
      `
      <nav class="cats">${['', ...cats].map((c) => `<button data-cat="${c}" aria-pressed="${c === this.cat}">${CATS[c] || 'Всё'}</button>`).join('')}</nav>
      <div class="bench">
        <div class="cards">${rows.map((r) => `<button data-id="${r.what}" aria-pressed="${row === r}" class="${r.can ? 'ready' : ''}">${r.icon}<span>${r.name}</span></button>`).join('')}</div>
        <div class="detail">
          <div class="product">${row.icon}<div><h3>${fixing ? 'Ремонт кирки' : row.name}</h3>
            <span>${fixing ? 'Прочность ' + hp + ' / ' + PICK_MAX : this.inv.wearing.includes(id) ? 'Уже на тебе' : 'С собой · ' + this.inv.count(id)}</span></div></div>
          <p>${fixing ? 'Верни кирке полную прочность. Каждый удар по камню или кристаллу тратит одно деление.' : ITEMS[item].tip}</p>
          <div class="sub">Материалы <span>${this.inv.free ? 'Бесплатно' : 'Есть / нужно'}</span></div>
          ${Object.entries(this.inv.price(cost))
            .map(
              ([k, n]) =>
                `<div class="material">${iconInline(k)} ${ITEMS[k].name}<b class="${this.inv.count(k) < n ? 'low' : ''}">${this.inv.count(k)} / ${n}</b></div>`
            )
            .join('')}
          <button class="gold make" ${row.can ? '' : 'disabled'}>${status}</button>
        </div>
      </div>`
    );
    const grid = d.querySelector('.cards');
    grid.scrollTop = top;
    const active = grid.querySelector('[aria-pressed=true]');
    if (!selected || (!top && active.offsetTop > grid.offsetHeight)) active.scrollIntoView({ block: 'nearest' });
    for (const b of d.querySelectorAll('.cats button'))
      b.onclick = () => {
        this.cat = b.dataset.cat;
        grid.scrollTop = 0;
        this.recipes();
      };
    for (const b of grid.children) b.onclick = () => this.recipes(b.dataset.id);
    d.querySelector('.make').onclick = () => {
      if (fixing) {
        if (!this.inv.repair(repair)) return;
        sfx('craft');
        this.toast('Кирка починена · ' + PICK_MAX + '/' + PICK_MAX);
        d.close();
        return;
      }
      if (!this.craft.canMake(id)) return;
      this.craft.make(id);
      if (DEPLOY.includes(id)) {
        const i = this.inv.slots.findIndex((s) => s?.id === id);
        if (i < 0) return;
        if (i < HOT) this.inv.active = i;
        else {
          const a = this.inv.active;
          [this.inv.slots[i], this.inv.slots[a]] = [this.inv.slots[a], this.inv.slots[i]];
        }
        this.inv.changed();
        d.close();
        this.toast('Найди ровное место на жилой поляне у луча');
      } else {
        this.recipes(id);
        d.querySelector('.detail .product span').textContent = 'Готово ✓  ·  С собой ' + this.inv.count(id);
      }
    };
  }
  openCraft() {
    sfx('page');
    this.recipes(this.inv.wornPick >= 0 ? 'repair' : this.selected);
  }
  // Чужой спальник ломают: кнопку держат или нажимают
  strike(dt, want) {
    const t = this.view.target, pl = this.view.player;
    this.cd = (this.cd || 0) - dt;
    if (!want || this.cd > 0 || t?.kind !== 'bedroll' || t === this.view.spot || this.survival.isMine(t) || this.survival.waiting) return;
    this.cd = SWING + 0.1; pl.swingT = SWING;
    pl.facing = Math.atan2(t.x - pl.pos.x, t.z - pl.pos.z);
    this.survival.ask({ op: 'hit', id: t.id, tool: this.inv.held?.id });
  }
  interact() {
    const t = this.view.target;
    if (!t) return;
    if (t === this.view.spot) {
      if (t.why) return this.toast(t.why);
      this.survival.place(t, t.kind);
    } else if (t.kind === 'bedroll') {
      if (this.survival.isMine(t)) this.rename(t);
    }
    else if (t.kind === 'drop') this.survival.transfer(t, 'all');
    else if (t.kind === 'bench') { sfx('page'); this.research(t); }
    else { sfx(t.kind === 'lostpack' ? 'bag' : 'doorOpen', .65); this.contents(t); }
  }
  remove(obj) {
    if (!this.survival.packUp(obj)) this.dialog.querySelector('.note').textContent = 'Нужна свободная ячейка в рюкзаке';
  }
  rename(obj) {
    this.show(
      'bed',
      'Долина луча',
      'Точка возрождения',
      iconHtml('bedroll'),
      `
      <form><label>Название спальника<input name="bedname" required maxlength="28" autocomplete="off"></label>
      <p>После возрождения этот спальник отдыхает минуту. Остальные можно выбрать сразу.</p>
      <div class="note" role="status"></div>
      <footer><button type="button" class="fold">Свернуть</button><button class="gold">Сохранить</button></footer></form>`
    );
    const form = this.dialog.querySelector('form'),
      input = form.elements.bedname;
    input.value = obj.name;
    input.onfocus = () => input.select();
    const update = () => {
      const cd = remaining(obj);
      form.querySelector('.fold').disabled = !!cd;
      form.querySelector('.note').textContent = cd ? 'Отдых · ' + cd + ' с' : 'Можно возродиться';
      if (!cd) clearInterval(this.interval);
    };
    this.interval = setInterval(update, 500);
    update();
    form.onsubmit = (e) => {
      e.preventDefault();
      if (!this.survival.rename(obj, input.value)) {
        form.querySelector('.note').textContent = 'Введи название';
        return;
      }
      this.toast('Точка возрождения · ' + obj.name);
      this.dialog.close();
    };
    form.querySelector('.fold').onclick = () => this.remove(obj);
  }
  contents(obj, message = '') {
    this.box = obj;
    const fire = FIRE[obj.kind];
    this.survival.burn(obj);
    const pack = obj.kind === 'lostpack',
      d = this.dialog;
    const cells = (slots, deposit) =>
      `<div class="slots ${deposit ? 'carry' : 'box'}${slots.length > HOT + BAG ? ' many' : ''}">${slots
        .map(
          (
            s,
            i
          ) => !deposit && !s && slots.length > HOT + BAG ? '' : `<button data-i="${i}" data-put="${deposit}" ${s ? 'aria-label="' + ITEMS[s.id].name + '"' : 'disabled'}>
        ${s ? iconHtml(s.id) + '<b>' + (s.id === 'pickaxe' ? durability(s) : s.n > 1 ? s.n : '') + '</b>' : ''}
      </button>`
        )
        .join('')}</div>`;
    this.show(
      'storage',
      pack ? obj.area + ' · ' + depth(obj.y) : obj.kind === 'cargo' ? 'Подъёмник' : 'Дом у луча',
      this.survival.isMine(obj) ? label[obj.kind] : (pack ? 'Рюкзак' : obj.kind === 'stash' ? 'Чужой сундук' : label[obj.kind] + ' соседа') + (obj.who ? ' · ' + obj.who : ''),
      iconHtml(obj.kind === 'cargo' ? 'stash' : obj.kind),
      `
      <div class="sub">${pack ? 'На месте гибели' : fire ? '<b class="burning"></b>' : 'На хранении'} <span>${count(obj.slots)} / ${obj.slots.length}</span></div>
      ${fire ? this.oven(obj, fire) : cells(obj.slots, false)}
      <div class="sub">С собой <span>${count(this.inv.slots)} / ${this.inv.slots.length}</span></div>
      ${cells(this.inv.slots, true)}
      <p class="note" role="status"></p><footer>
        ${this.survival.canFold(obj) ? '<button class="fold">Убрать</button>' : ''}
        ${fire ? `<button class="light">${obj.lit ? 'Погасить' : 'Поджечь'}</button>` : ''}
        <button class="gold take" ${count(obj.slots) ? '' : 'disabled'}>Забрать всё</button>
      </footer>`
    );
    d.querySelector('.note').textContent =
      message || (fire ? (!obj.lit && jammed(obj) ? 'Огонь не горит: готовому нет места. Забери что-нибудь справа.' : fire.smelt ? 'Бревно плавит одну руду и даёт уголь. Готовое — справа.' : 'На бревно — одна рыба или кусок мяса, 6 с. Готовое — справа.') : pack ? 'Перетащи вещь к себе или забери всё сразу.' : 'Перетащи предмет или коснись его, чтобы переложить.');
    const transfer = (i, put) => {
      if (!this.survival.transfer(obj, i, put)) {
        d.querySelector('.note').textContent = put ? (fire && !holds(obj.kind, this.inv.slots[i]?.id) ? (fire.smelt ? 'Сюда кладут дерево и руду' : 'Сюда кладут дерево, сырую рыбу и мясо') : 'Здесь нет места') : 'Освободи место в рюкзаке';
      } else this.moved(obj);
    };
    for (const b of d.querySelectorAll('[data-i]')) {
      const put = b.dataset.put === 'true';
      if (pack && put) b.disabled = true;
      else b.onclick = () => transfer(+b.dataset.i, put);
    }
    d.querySelector('.take').onclick = () => transfer('all', false);
    const fold = d.querySelector('.fold');
    if (fold) fold.onclick = () => this.remove(obj);
    if (!fire) return;
    d.querySelector('.light').onclick = () => this.survival.fire(obj, !obj.lit);
    // пока окно открыто, числа меняются на глазах; ячейки пересобираем, только если сменились предметы
    const look = () => obj.slots.map((s) => s?.id).join() + !!obj.lit, seen = look();
    const tick = () => {
      this.survival.burn(obj);
      if (look() !== seen) {
        if (!d.querySelector('.dragItem')) this.contents(obj);
        return;
      }
      // огонь убывает вместе с бревном, стрелка заполняется, пока что-то плавится или жарится
      const part = obj.lit ? Math.min(1, Math.max(0, (this.survival.world.now() - obj.lit) / fire.ms)) : 0, busy = obj.lit && fire.raw.some((i) => obj.slots[i]);
      d.querySelector('.flame').style.setProperty('--k', obj.lit ? 1 - part : 0);
      d.querySelector('.toDone').style.setProperty('--k', busy ? part : 0);
      const logs = obj.slots.reduce((n, s) => n + (s?.id === 'log' ? s.n : 0), 0), sec = Math.ceil((logs * fire.ms) / 1000);
      d.querySelector('.burning').textContent = !obj.lit ? 'Не горит' : 'Горит · ещё ' + (sec < 60 ? sec + ' с' : Math.ceil(sec / 60) + ' мин');
      obj.slots.forEach((s, i) => s && (d.querySelector(`.oven [data-i="${i}"] b`).textContent = s.n > 1 ? s.n : ''));
    };
    tick();
    this.interval = setInterval(tick, 100);
  }
  // Печь и костёр: сверху то, что плавится или жарится, под ним огонь и дрова, справа готовое
  oven(obj, fire) {
    const slot = (i, kind) => {
      const s = obj.slots[i];
      return `<button data-i="${i}" data-put="false" ${s ? 'aria-label="' + ITEMS[s.id].name + '"' : 'disabled'}>${s ? iconHtml(s.id) + '<b>' + (s.n > 1 ? s.n : '') + '</b>' : '<i>' + iconHtml(kind) + '</i>'}</button>`;
    };
    const zone = (name, title, hints) => `<div class="${name}"><small>${title}</small><div class="slots">${fire[name].map((i, k) => slot(i, hints[k] || hints[0])).join('')}</div></div>`;
    return `<div class="oven${obj.lit ? ' lit' : ''}">
      ${zone('raw', fire.smelt ? 'Руда' : 'Сырое', fire.smelt ? ['iron_ore'] : ['fish_karas', 'meat'])}
      <div class="flame" aria-hidden="true">${FLAME}${FLAME}</div>
      ${zone('fuel', 'Дрова', ['log'])}
      <div class="toDone" aria-hidden="true">${ARROW}${ARROW}</div>
      ${zone('done', 'Готово', fire.smelt ? ['metal', 'coal'] : ['fried_karas', 'fried_meat', 'coal'])}
    </div>`;
  }
  death() {
    const { area, y, pack } = this.survival.state.death;
    const d = this.dialog,
      beds = this.survival.beds;
    this.show(
      'death',
      area + ' · ' + depth(y),
      'Где возродиться?',
      iconHtml('lostpack'),
      `
      <p>${pack ? 'Рюкзак и вещи из четырёх активных слотов остались на месте.' : 'При себе ничего не было.'} Вещи из сундуков остаются на месте.</p>
      <div class="sub">Спальники <span>${beds.length}</span></div>
      <div class="beds">${beds.length ? '' : '<p>Поставь спальник на жилой поляне у луча, чтобы возвращаться домой.</p>'}</div>
      <footer><button data-dest="camp">Верхний лагерь</button><button class="gold" data-dest="beam">У луча</button></footer>`
    );
    const list = d.querySelector('.beds');
    const buttons = beds.map((bed) => {
      const b = document.createElement('button');
      b.innerHTML = iconInline('bedroll') + '<span></span><b></b>';
      b.querySelector('span').textContent = bed.name;
      b.dataset.dest = bed.id;
      b.onclick = () => this.respawn(bed.id);
      list.append(b);
      return b;
    });
    const beam = d.querySelector('[data-dest=beam]');
    beam.onclick = () => this.respawn('beam');
    d.querySelector('[data-dest=camp]').onclick = () => this.respawn('camp');
    const update = () => {
      beam.disabled = !UW.ready;
      beam.textContent = UW.ready ? 'У луча' : 'Загрузка долины…';
      buttons.forEach((b, i) => {
        const sec = remaining(beds[i]);
        b.disabled = !UW.ready || sec > 0;
        b.querySelector('b').textContent = sec ? sec + ' с' : UW.ready ? 'Готово ›' : 'Загрузка…';
      });
    };
    update();
    this.interval = setInterval(update, 500);
  }
}
