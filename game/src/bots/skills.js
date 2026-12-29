// Что боты знают о вещах игры. Новый рецепт обязательно записывают сюда (tests/bots-skills.test.mjs следит):
//   строка с именем функции — боты умеют, null — ботам не нужно, причина в комментарии рядом.
// Добавил в игру вещь, которой игрок дерётся, грабит, ходит или добывает, — научи ботов или запиши null.
export const SKILLS = {
  bedroll: 'nest', stash: 'putBox', furnace: 'smelt', charge: 'brew', spear: 'forge', crossbow: 'arm', bolt: 'arm', firebolt: 'arm', molotov: 'cook',
  zapper: 'gunsmith', slug: 'gunsmith',   // самый смелый делает автомат и бьёт очередями
  door: 'work', bars: 'work', lock: 'work', heart: 'work',
  gate: 'work',    // ставит клан во дворе своей базы (clan.js), взрывают все (raid.js)
  rod: 'fish',     // нитки берут с комков паутины у дороги и с убитых пауков
  glider: 'sew',   // шьют из добычи с охоты и слетают с гор и больших деревьев (pilot.js)
  hide_helmet: 'tailor', hide_jacket: 'tailor', hide_pants: 'tailor', hide_boots: 'tailor',   // шьют из добычи с охоты и носят (tailor.js)
  bench: null,     // сложные вещи изучают дома без верстака (learn)
  campfire: null,  // уголь ботам не нужен, рыбу жарят дома (fry)
  axe: null, pickaxe: null, hammer: null,   // инструменты у ботов есть всегда
  gear: null, ration: null,                 // лифт ботам открыт, едят жареное (dine), зелья пьют сами (sip)
  backpack: null,  // у ботов нет ячеек: несут домой, как только набралось (loaded)
  flamer: null,    // топливо берегут для молотовов и огненных болтов
  spyglass: null,  // видят на своё расстояние
  log: null,       // рубят деревья, ветки не собирают
};
