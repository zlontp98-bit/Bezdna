import { STUDIES, RECYCLE, yieldFor, workshopLevel } from './workshop.js';
import { iconHtml, iconInline, ITEMS } from './inventory.js';
import { RULES } from './world.js';
import { sfx } from './sound.js';

const costLine = (cost, inv) => Object.entries(cost).map(([id,n]) =>
  `<span title="${ITEMS[id].name}" class="${inv && inv.count(id)<n ? 'short' : ''}">${iconInline(id)} ${inv ? inv.count(id)+'/' : '+'}${n}</span>`).join('');

export class Workshop {
  constructor(dialog, inv, world, player) {
    this.dialog = dialog;
    this.inv = inv;
    this.world = world;
    const apply = known => {
      this.known = known;
      player.strongGrip = known.includes('grip');
      player.softLanding = known.includes('landing');
    };
    apply(world.snapshot().known);
    world.on(ev => {
      if (ev.by !== world.me) return;
      if (ev.type === 'researched') {
        apply(ev.known);
        const study = STUDIES[ev.what];
        this.render(study.recipe ? 'Рецепт добавлен в крафт · ' + study.name : 'Улучшение действует · ' + study.name);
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
      } else if (b.dataset.id) {
        world.send({ type:'workshop', action:this.tab, what:b.dataset.id });
      }
    });
  }
  open(station) {
    const {built} = this.world.snapshot();
    this.level = workshopLevel(built, this.world.now(), RULES.build);
    if (!this.level) return;
    this.tab = station === 'research' ? 'research' : 'recycle';
    this.dialog.querySelector('small').textContent = this.level === 1 ? 'Дом у костра  ·  I' : 'Зал гильдии  ·  II';
    this.dialog.querySelector('nav').hidden = station !== 'workshop';
    this.dialog.querySelector('h2').textContent = { workshop:'Мастерская', recycle:'Переработчик', research:'Стол исследований' }[station];
    this.render();
    this.dialog.showModal();
    this.list.scrollTop = 0;
  }
  render(message) {
    const {inv, dialog, level, tab} = this;
    dialog.querySelector('strong').innerHTML = iconInline('glub') + ' ' + inv.count('glub') + ' Глуб';
    for (const b of dialog.querySelectorAll('nav button')) b.setAttribute('aria-pressed', b.dataset.tab === tab);
    const rows = [];
    function row(id, icon, name, tip, need, label, disabled) {
      rows.push(`<article><div class="seal">${icon}</div>
        <div><b>${name}</b><p>${tip}</p><div class="price">${need}</div></div>
        <button data-id="${id}" ${disabled?'disabled':''}>${label}</button></article>`);
    }
    if (tab === 'recycle') {
      for (const id of Object.keys(RECYCLE)) {
        const reward = yieldFor(id, level);
        const plan = inv.planExchange({[id]:1},reward);
        row(id, iconHtml(id), ITEMS[id].name + ' · ' + inv.count(id), {
          coil: 'Оставь две катушки для изучения и сборки шестерёнки.',
          gear: 'Одна нужна для строительства зала гильдии.',
          rope_coil: 'Распусти лишнюю верёвку на волокна.'
        }[id], costLine(reward), plan.full ? 'Нет места' : 'Разобрать 1', !plan.slots);
      }
      message ||= level === 1 ? 'Ищи бочки с ромбом в храме и горах долины луча.' : 'Бонус зала · +1 Глуб за металлическую деталь';
    } else {
      for (const [id,s] of Object.entries(STUDIES)) {
        const done = this.known.includes(id), locked = s.level > level;
        const icon = s.recipe ? iconHtml(id) : id === 'grip' ? iconHtml('grip_resin') : iconHtml('sail');
        row(id,icon,s.name,s.tip,done ? '' : costLine(s.cost,inv),
          done ? '✓ Изучено' : locked ? 'Нужен зал' : 'Изучить', done || locked || !inv.planExchange(s.cost,{}).slots);
      }
      message ||= 'Платишь один раз. Изученное сохранится после экспедиции.';
    }
    const y = this.list.scrollTop;
    this.list.innerHTML = rows.join('');
    this.list.scrollTop = y;
    dialog.querySelector('footer').textContent = message;
  }
}
