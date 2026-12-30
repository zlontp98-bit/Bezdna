import { STUDIES, RECYCLE, WEB, HUB, nextStudy, opened, reachable, yieldFor, workshopLevel } from './workshop.js';
import { iconHtml, iconInline, ITEMS, RETIRED } from './inventory.js';
import { RULES } from './world.js';
import { sfx } from './sound.js';

const costLine = (cost, inv) => Object.entries(cost).map(([id,n]) =>
  `<span title="${ITEMS[id].name}" class="${inv && !inv.has(id, n) ? 'short' : ''}">${iconInline(id)} ${inv ? inv.count(id)+'/' : '+'}${n}</span>`).join('');

const nodeName = (id) => ITEMS[id].name;
const LOCK = '<svg class="lock" viewBox="0 0 16 16"><path d="M3 7h10v8H3zM5 7V5a3 3 0 0 1 6 0v2"/></svg>';
const thread = (a, b, cls) => `<path class="${cls}" d="M${a}L${b}"/>`;

export class Workshop {
  // fold — убрать верстак в рюкзак: { can(obj), take(obj) }
  constructor(dialog, inv, world, player, fold) {
    this.fold = fold;
    this.dialog = dialog;
    this.inv = inv;
    this.world = world;
    // усиленный хват и мягкая посадка раньше изучались, теперь они есть у всех
    player.strongGrip = player.softLanding = true;
    const apply = known => {
      this.known = known;
    };
    apply(world.snapshot().known);
    world.on(ev => {
      if (ev.by !== world.me) return;
      if (ev.type === 'researched') {
        apply(ev.known);
        this.render('Рецепт добавлен в крафт · ' + nodeName(ev.what));
        sfx('study');
      }
      if (ev.type === 'recycled') {
        this.render('Получено  ' + Object.entries(ev.reward).map(([id,n]) => ITEMS[id].name + ' × ' + n).join('   ·   '));
        sfx('craft');
      }
    });
    this.list = dialog.querySelector('section');
    dialog.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b || b.disabled) return;
      if (b.classList.contains('dismiss')) dialog.close();
      else if (b.classList.contains('fold')) {
        if (this.fold.take(this.bench)) dialog.close();
        else this.render('Нужна свободная ячейка в рюкзаке');
      } else if (b.dataset.tab) {
        this.tab = b.dataset.tab;
        this.list.scrollTop = 0;
        this.render();
      } else if (b.dataset.node) {
        this.picked = b.dataset.node;
        this.render();
      } else if (b.dataset.id) {
        world.send({ type:'workshop', action:this.tab, what:b.dataset.id, bench:this.station === 'bench' });
      }
    });
  }
  open(station, bench = null) {
    this.bench = bench;
    const {built} = this.world.snapshot();
    this.station = station;
    const house = workshopLevel(built, this.world.now(), RULES.build);
    this.level = station === 'bench' ? Math.max(1, house) : house;
    if (!this.level) return;
    this.tab = station === 'research' || station === 'bench' ? 'research' : 'recycle';
    this.dialog.querySelector('small').textContent = station === 'bench' ? (bench?.who && !this.fold.can(bench) ? 'Чужой верстак · ' + bench.who : 'Верстак') : this.level === 1 ? 'Дом у костра  ·  I' : 'Зал гильдии  ·  II';
    this.dialog.querySelector('nav').hidden = station !== 'workshop';
    this.dialog.querySelector('h2').textContent = { workshop:'Мастерская', recycle:'Переработчик', research:'Стол исследований', bench:'Изучение' }[station];
    this.picked = '';
    this.render();
    this.dialog.showModal();
    this.list.scrollTop = 0;
  }
  render(message) {
    const {inv, dialog, level, tab} = this;
    dialog.querySelector('.fold').hidden = !this.bench || !this.fold.can(this.bench);
    dialog.querySelector('strong').innerHTML = iconInline('glub') + ' ' + inv.count('glub') + ' Глуб';
    for (const b of dialog.querySelectorAll('nav button')) b.setAttribute('aria-pressed', b.dataset.tab === tab);
    const web = tab === 'research';
    dialog.classList.toggle('web', web);
    if (web) return this.renderWeb(message);
    const rows = [];
    function row(id, icon, name, tip, need, label, disabled) {
      rows.push(`<article><div class="seal">${icon}</div>
        <div><b>${name}</b><p>${tip}</p><div class="price">${need}</div></div>
        <button data-id="${id}" ${disabled?'disabled':''}>${label}</button></article>`);
    }
    for (const id of Object.keys(RECYCLE)) {
      if (RETIRED.has(id) && !inv.count(id)) continue;
      const reward = yieldFor(id, level);
      const plan = inv.planExchange({[id]:1},reward);
      row(id, iconHtml(id), ITEMS[id].name + ' · ' + inv.count(id), {
        coil: 'Старая деталь, больше ни на что не нужна.',
        gear: 'Нужна для зала гильдии, подъёмника и огнемёта.'
      }[id], costLine(reward), plan.full ? 'Нет места' : 'Разобрать 1', !plan.slots);
    }
    message ||= level === 1 ? 'Ищи бочки с ромбом в храме и горах долины луча.' : 'Бонус зала · +1 Глуб за металлическую деталь';
    const y = this.list.scrollTop;
    this.list.innerHTML = rows.join('');
    this.list.scrollTop = y;
    dialog.querySelector('footer').textContent = message;
  }
  // Паутина: узлы — рецепты, нити — порядок. Рядом карточка выбранного узла с ценой и кнопкой
  renderWeb(message) {
    const { inv, known, level, dialog } = this, ids = Object.keys(WEB);
    const free = (id) => !opened(id, known) && (inv.free || reachable(id, known)) && STUDIES[id].level <= level;
    const state = (id) => (opened(id, known) ? 'open' : free(id) ? 'free' : 'shut');
    this.picked ||= ids.find(free) || Object.keys(STUDIES)[0];
    const id = this.picked, s = STUDIES[id], at = (q) => WEB[q].at;
    const lines = [];
    for (const q of ids) {
      if (!WEB[q].from.length) lines.push(thread(HUB, at(q), 'open'));
      for (const p of WEB[q].from) lines.push(thread(at(p), at(q), opened(p, known) ? state(q) : 'shut'));
    }
    const node = (q) => `<button data-node="${q}" class="node ${state(q)}" aria-pressed="${q === id}" style="left:${at(q)[0]}%;top:${at(q)[1]}%"><i>${iconHtml(q)}</i>${state(q) === 'shut' ? LOCK : ''}<span>${nodeName(q)}</span></button>`;
    const done = opened(id, known), near = inv.free || reachable(id, known), poor = !inv.canPay(s.cost);
    const label = done ? '✓ Изучено' : !near ? 'Сначала: ' + nodeName(nextStudy(id, known)).toLowerCase() : s.level > level ? 'Нужен зал гильдии' : poor ? 'Не хватает Глуба' : 'Изучить';
    this.list.innerHTML = `<div class="threads"><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${lines.join('')}</svg>
      <div class="branch" style="left:47%;right:-1%">Оружие</div>
      <div class="hub" style="left:${HUB[0]}%;top:${HUB[1]}%">${iconHtml('bench')}</div>${ids.map(node).join('')}</div>
      <article><div class="seal">${iconHtml(id)}</div><div><b>${nodeName(id)}</b><p>${ITEMS[id].tip}</p>
      <div class="price">${!done ? (inv.free ? 'Бесплатно' : costLine(s.cost, inv)) : ''}</div></div>
      <button data-id="${id}" ${!done && near && s.level <= level && !poor ? '' : 'disabled'}>${label}</button></article>`;
    dialog.querySelector('footer').textContent = message || 'Изучай по порядку от верстака. Платишь один раз, Глубом, потом вещь появится в крафте.';
  }
}
