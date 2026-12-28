import { sfx } from './audio-engine.js';
import { ITEMS, iconHtml, iconInline } from './inventory.js';
import { RULES } from './world.js';

// Разделы окна крафта. Раздел без рецептов не показываем.
export const CATS = { weapon: 'Оружие', armor: 'Броня', tool: 'Инструменты', camp: 'Лагерь', build: 'Дом', food: 'Еда', parts: 'Материалы' };

// Простые рецепты открыты всем, сложные (study) сперва изучают.
export class Crafting {
  constructor(inv, world, toast) {
    this.inv = inv; this.world = world; this.toast = toast;
    const update = (known) => {
      this.known = Object.keys(RULES.recipes).filter(id => !RULES.recipes[id].study || known.includes(id));
    };
    update(world.snapshot().known);
    world.on((ev) => {
      if (ev.by !== world.me) return;
      if (ev.type === 'boughtBlueprint') { inv.add(ev.item, 1); toast(`−${ev.price} ✨  📜 ${RULES.recipes[ev.what].name}: чертёж получен`); }
      if (ev.type === 'researched') {
        update(ev.known);
        if (this.onChange) this.onChange();
      }
      if (ev.type === 'learned') {
        update(ev.known);
        inv.remove(RULES.blueprints[ev.what].item, 1);
        toast(`📖 Изучено: ${RULES.recipes[ev.what].name}. Открой крафт`);
        if (this.onChange) this.onChange();
      }
      if (ev.type === 'crafted') {
        if (!inv.craft(ev.what, ev.cost, RULES.recipes[ev.what].n)) { toast('Не удалось создать предмет. Проверь ресурсы и свободное место'); return; }
        sfx('craft');
        toast(`${RULES.recipes[ev.what].name} — готово!${ITEMS[ev.what].tool ? ' Коснись слота, чтобы взять в руку' : inv.wearing.includes(ev.what) ? ' Уже на тебе' : ''}`);
        if (this.onChange) this.onChange();
      }
    });
  }
  // какой рецепт откроет свёрток в руке (или null)
  heldBlueprint() { return null; } // чертежей нет
  learn() { const w = this.heldBlueprint(); if (w) this.world.send({ type: 'learn', what: w }); }
  canMake(what) {
    return this.known.includes(what) && !!this.inv.planCraft(what, RULES.recipes[what].cost, RULES.recipes[what].n).slots;
  }
  make(what) { if (this.known.includes(what) && this.canMake(what)) this.world.send({ type: 'craft', what }); }
  // строки для окна крафта
  list() {
    return this.known.map((what) => {
      const r = RULES.recipes[what];
      const need = Object.keys(r.cost).map((id) => `${iconInline(id)} ${this.inv.count(id)}/${r.cost[id]}`).join('  ');
      const { slots, have, full } = this.inv.planCraft(what, r.cost, r.n);
      return { what, cat: r.cat, name: r.n > 1 ? `${r.name} ×${r.n}` : r.name, icon: iconHtml(what), need, can: !!slots, have, full };
    });
  }
}
