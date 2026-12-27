import { STUDIES, RECYCLE, WEB, opened, reachable, yieldFor, workshopLevel } from './workshop.js';
import { iconHtml, iconInline, ITEMS, RETIRED } from './inventory.js';
import { RULES } from './world.js';
import { sfx } from './sound.js';

const costLine = (cost, inv) => Object.entries(cost).map(([id,n]) =>
  `<span title="${ITEMS[id].name}" class="${inv && !inv.has(id, n) ? 'short' : ''}">${iconInline(id)} ${inv ? inv.count(id)+'/' : '+'}${n}</span>`).join('');

const nodeName = (id) => ITEMS[id].name;
const HUB = [50, 50];
// кольца паутины — только рисунок, порядок изучения задают ветки
const RINGS = [['spear', 'hammer', 'stash', 'furnace', 'bedroll', 'campfire', 'axe'], ['crossbow', 'hammer', 'bars', 'backpack', 'gear', 'bedroll', 'molotov', 'pickaxe']];
const thread = (a, b, cls) => {
  // нить чуть провисает к центру
  const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, k = cls === 'ring' ? 0.14 : 0;
  return `<path class="${cls}" d="M${a}Q${mx + (HUB[0] - mx) * k},${my + (HUB[1] - my) * k} ${b}"/>`;
};

export class Workshop {
  constructor(dialog, inv, world, player) {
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
      else if (b.dataset.tab) {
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
  open(station) {
    const {built} = this.world.snapshot();
    this.station = station;
    const house = workshopLevel(built, this.world.now(), RULES.build);
    this.level = station === 'bench' ? Math.max(1, house) : house;
    if (!this.level) return;
    this.tab = station === 'research' || station === 'bench' ? 'research' : 'recycle';
    this.dialog.querySelector('small').textContent = station === 'bench' ? 'Верстак' : this.level === 1 ? 'Дом у костра  ·  I' : 'Зал гильдии  ·  II';
    this.dialog.querySelector('nav').hidden = station !== 'workshop';
    this.dialog.querySelector('h2').textContent = { workshop:'Мастерская', recycle:'Переработчик', research:'Стол исследований', bench:'Изучение' }[station];
    this.picked = '';
    this.render();
    this.dialog.showModal();
    this.list.scrollTop = 0;
  }
  render(message) {
    const {inv, dialog, level, tab} = this;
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
    const lines = RINGS.flatMap((ring) => ring.map((q, i) => thread(at(q), at(ring[(i + 1) % ring.length]), 'ring')));
    for (const q of ids) {
      if (!WEB[q].from.length) lines.push(thread(HUB, at(q), 'open'));
      for (const p of WEB[q].from) lines.push(thread(at(p), at(q), opened(p, known) ? state(q) : 'shut'));
    }
    const node = (q) => `<button data-node="${q}" class="node ${state(q)}" aria-pressed="${q === id}" style="left:${at(q)[0]}%;top:${at(q)[1]}%"><i>${iconHtml(q)}</i><span>${nodeName(q)}</span></button>`;
    const done = opened(id, known), near = inv.free || reachable(id, known), poor = s && !inv.canPay(s.cost);
    const label = !s ? 'Открыто сразу' : done ? '✓ Изучено' : !near ? 'Сначала: ' + nodeName(WEB[id].from[0]).toLowerCase() : s.level > level ? 'Нужен зал гильдии' : poor ? 'Не хватает Глуба' : 'Изучить';
    this.list.innerHTML = `<div class="threads"><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${lines.join('')}</svg>
      <div class="hub">${iconHtml('bench')}</div>${ids.map(node).join('')}</div>
      <article><div class="seal">${iconHtml(id)}</div><div><b>${nodeName(id)}</b><p>${ITEMS[id].tip}</p>
      <div class="price">${s && !done ? (inv.free ? 'Бесплатно' : costLine(s.cost, inv)) : ''}</div></div>
      <button data-id="${id}" ${s && !done && near && s.level <= level && !poor ? '' : 'disabled'}>${label}</button></article>`;
    dialog.querySelector('footer').textContent = message || 'Сложные вещи сперва изучи, простые уже есть в крафте. Платишь один раз, Глубом.';
  }
}
