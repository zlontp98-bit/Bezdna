// Инвентарь: 4 активных слота (на экране) + рюкзак на 12 ячеек.
// Предметы складываются стопками. Перенос — перетащить пальцем на другую ячейку (drag.js), выбросить — вытащить за рюкзак.
// Касание в открытом рюкзаке выбирает предмет: вместо заголовка появятся его название и кнопки «−1» и «Выбросить».

// значки лежат в assets/items/<id>.png; emoji — запасной вариант для текстовых строк
import { sfx } from './audio-engine.js';
import { bindDrag } from './drag.js';
import { FISH_ITEMS, boostTip } from './fish.js';
import { MEAT_ITEMS } from './meat.js';
import { ARMOR_ITEMS, PACK_ID, SPOTS, guardOf, spotOf } from './armor.js';
export const ITEMS = {
  bedroll: { name:'Спальник', icon:'🛏️', max:5, tool:true, art:'svg', tip:'Разложи на жилой поляне у луча или на полу дома. У каждого спальника своё имя и минута отдыха после возрождения.' },
  stash: { name:'Сундук', icon:'📦', max:5, tool:true, art:'svg', tip:'Установи на поляне у луча или в доме. В 12 ячейках можно оставить припасы перед вылазкой.' },
  bench: { name:'Верстак', icon:'🪚', max:1, tool:true, art:'svg', tip:'Поставь дома или на поляне у луча. За верстаком изучают сложные вещи, не поднимаясь в лагерь.' },
  furnace: { name:'Печь', icon:'🧱', max:1, tool:true, art:'svg', tip:'Поставь дома, положи брёвна и подожги. Дерево пережигается в уголь, а железная руда вместе с ним плавится в металл.' },
  campfire: { name:'Костёр', icon:'🔥', max:5, tool:true, art:'svg', tip:'Светит в темноте, и на нём жарят рыбу и мясо. Жжёт брёвна медленно, по одному за 6 секунд, от них остаётся уголь.' },
  coal: { name:'Уголь', icon:'⚫', max:1000, art:'svg', tip:'Остаётся, когда в печи или костре сгорает дерево.' },
  iron_ore: { name:'Железная руда', icon:'🟤', max:1000, art:'svg', tip:'Глыбы с рыжими жилами: много в пещерах, изредка в горах. Разбей киркой, потом переплавь в печи вместе с брёвнами.' },
  metal: { name:'Куски металла', icon:'🔩', max:1000, art:'svg', tip:'Выплавляются в печи из железной руды. Ещё лежат в ящиках, бочках и рюкзаках у костей. Молотком обшивают ими дом: железо прочнее камня вдвое.' },
  cotton: { name:'Хлопок', icon:'☁️', max:1000, art:'svg', tip:'Кусты с белыми коробочками растут на лугу и в Долине луча. Из хлопка делают спальник.' },
  door: { name:'Дверь', icon:'🚪', max:5, tool:true, art:'svg', tip:'Возьми в руку и наведи на пустой дверной проём.' },
  gate: { name:'Железные ворота', icon:'🚧', max:5, tool:true, art:'svg', tip:'Поставь молотком арку, возьми ворота в руку и наведи на неё. Поднимаются вверх, топор их не берёт. Замок ставится отдельно.' },
  bars: { name:'Решётка на окно', icon:'🪟', max:5, tool:true, art:'svg', tip:'Возьми в руку и наведи на окно без решётки.' },
  lock: { name:'Замок', icon:'🔒', max:5, tool:true, art:'svg', tip:'Возьми в руку и наведи на дверь или крышку люка. Запертую открываешь только ты.' },
  heart: { name:'Сердце лагеря', icon:'❤️', max:1, tool:true, art:'svg', tip:'Возьми в руку и наведи на фундамент или пол. В круге 25 м от него строишь только ты и те, кого оно запомнило.' },
  glub: { name: 'Глуб', icon: '🌀', max: 1000, art: 'svg', tip: 'Металл древних экспедиций. Разбивай бочки в долине луча. Нужен для крафта и изучения' },
  temple_key: { name: 'Ключ храма', icon: '🗝️', max: 5, art: 'svg', tip: 'Иногда попадается в бочках. Открывает одну тайную комнату в заброшенном храме у луча. Ищи в кладке замочную скважину' },
  coil: { name: 'Катушка', icon: '🧵', max: 20, art: 'svg', tip: 'Из бочек. Пригодится для исследований и шестерёнок. Лишние можно разобрать на Глуб' },
  potion: { name: 'Зелье лечения', icon: '🧪', max: 5, art: 'svg', tip: 'Сразу возвращает 60 здоровья, даже в драке, и снимает яд. Попадается в рюкзаках у останков' },
  ration: { name: 'Походный паёк', icon: '🍱', max: 10, art: 'svg', tip: `Съесть: +60 выносливости, ${boostTip([2.5, 20])}` },
  axe:    { name: 'Топор',   icon: '🪓', max: 1, tool: true, tip: 'Рубит деревья: возьми в руку и подойди к стволу' },
  berry:  { name: 'Ягоды',   icon: '🫐', max: 20, tip: `Растут на некоторых кустах. Строитель покупает их. Съесть: ${boostTip([1.5, 10])}` },
  gear:   { name: 'Шестерёнка', icon: '⚙️', max: 5, tip: 'Нужна для зала гильдии. Ищи на островках или сделай из Глуба и металла' },
  log:    { name: 'Бревно',  icon: '🪵', max: 1000, tip: 'Древесина. С одного дерева — три бревна' },
  amber_shell: { name:'Смола · Пластина панциря', icon:'🛡️', max:10, art:'svg', tip:'Внутри сохранилась часть панциря бронеспина. Рассмотри её в журнале экспедиции.' },
  amber_wing: { name:'Смола · Крыло светопряда', icon:'🪽', max:10, art:'svg', tip:'Переливчатое крыло древнего светопряда. Рассмотри его в журнале экспедиции.' },
  amber_beetle: { name:'Смола · Янтарный рогач', icon:'🪲', max:10, art:'svg', tip:'Целый древний жук из кроны золотолиста. Его можно рассмотреть в журнале.' },
  twig:   { name: 'Веточка', icon: '🌱', max: 1000, art: 'svg', tip: 'Побеги на ветвях великанов в долине луча отрастают за 2 минуты. Из трёх веточек можно сделать бревно' },
  bellfruit: { name: 'Звоногруша', icon: '🍐', max: 5, tool: true, art: 'svg', tip: 'Выбери плод и нажми кнопку действия. Хват не расходует выносливость 8 секунд' },
  pickaxe:{ name: 'Кирка',   icon: '⛏️', max: 1, tool: true, tip: 'Добывает камень из больших валунов: возьми в руку и подойди' },
  charge: { name: 'Взрывчатка', icon: '💣', max: 5, tool: true, art: 'svg', tip: 'Положи под стену, дверь или сверху на крышу и отбеги на 6 метров: взрыв через 6 секунд. Дерево ломает один заряд, камень — два, железо — четыре' },
  backpack: { name: 'Рюкзак', icon: '🎒', max: 1, art: 'svg', tip: 'Надевается на спину и даёт ещё 12 ячеек. Если погибнешь, останется вместе с вещами' },
  ...ARMOR_ITEMS,  // кожаная броня
  hammer: { name: 'Молоток', icon: '🔨', max: 1, tool: true, tip: 'Строй дом на полянах в 80–145 м от луча. Возьми в руку и выбери деталь' },
  fiber: { name:'Лунное волокно', icon:'🌿', max: 1000, art:'svg', tip:'Собирай зелёные пучки на тропах. Из волокна плетут верёвки и паруса' },
  pollen: { name:'Звёздная пыльца', icon:'🌸', max:20, art:'svg', tip:'Цветы в Перевёрнутом лесу и долине луча' },
  spring: { name:'Прыгучий гриб', icon:'🪷', max:5, art:'svg', tip:'Используй, затем прыгни в течение 15 с. Можно взять уступ в 5 м' },
  sail: { name:'Пузырь-парус', icon:'🫧', max:5, art:'svg', tip:'Раскрой перед падением или в воздухе. Замедляет спуск на 7 с' },
  echo: { name:'Эхо-семя', icon:'🐚', max:5, art:'svg', tip:'На 20 с подсвечивает находки поблизости даже сквозь камень' },
  spear:  { name: 'Копьё',   icon: '🗡️', max: 1, tool: true, tip: 'Сделано своими руками. Пригодится, когда в бездне появятся жители' },
  crossbow: { name: 'Арбалет', icon: '🏹', max: 1, tool: true, art: 'svg', tip: 'Стреляет болтами туда, куда смотрит прицел. После выстрела заряжается 3 секунды. В голову больнее' },
  bolt: { name: 'Болт', icon: '📌', max: 64, art: 'svg', tip: 'Для арбалета. Уцелевший болт можно подобрать: подойди к месту, куда он попал' },
  firebolt: { name: 'Огненный болт', icon: '☄️', max: 64, art: 'svg', tip: 'Для арбалета. Поджигает то, куда попал: дерево горит хорошо, камень почти нет. Сгорает, подобрать нельзя' },
  molotov: { name: 'Молотов', icon: '🍾', max: 5, tool: true, art: 'svg', tip: 'Брось кнопкой действия: разобьётся и 20 секунд горит на земле. Дверь сгорает с двух, деревянная стена с четырёх. Сам в огонь не заходи' },
  flamer: { name: 'Огнемёт', icon: '🎇', max: 1, tool: true, art: 'svg', tip: 'Держи кнопку действия: бьёт огнём на 7 метров. Топливо — энергетическая пыль из синих кристаллов, 2 в секунду' },
  zapper: { name: 'Кристальный автомат', icon: '🔫', max: 1, tool: true, art: 'svg', tip: 'Держи кнопку действия: стреляет очередью. В обойме 24 патрона, чем дольше очередь, тем шире разброс. Дома не ломает' },
  slug: { name: 'Кристальный патрон', icon: '🔹', max: 200, art: 'svg', tip: 'Для кристального автомата. Делается из синей пыли, металла и угля' },
  spyglass: { name: 'Подзорная труба', icon: '🔭', max: 1, tool: true, art: 'svg', tip: 'Приближает в 4 и в 8 раз. Возьми в руку и жми кнопку действия: ещё ближе, потом убрать' },
  glider: { name: 'Планер', icon: '🪁', max: 1, tool: true, art: 'svg', tip: 'Держи его в рюкзаке. Прыгни с высоты и нажми прыжок ещё раз: раскроется и понесёт, куда ведёт джойстик. Бег — быстрее и круче вниз, прыжок — сложить' },
  rod: { name: 'Удочка', icon: '🎣', max: 1, tool: true, tip: 'Возьми в руку, встань у воды и закинь. Когда поплавок нырнёт, жми ещё раз' },
  ...FISH_ITEMS,
  ...MEAT_ITEMS,   // добыча с животных
  stone:  { name: 'Камень',  icon: '🪨', max: 1000, tip: 'Материал для построек' },
  shroom: { name: 'Гриб',    icon: '🍄', max: 20, tip: `Светится в темноте. Растёт на глыбах глубже −75 м, бирюзовые — у храма и в горах. Съесть: +30 выносливости, ${boostTip([1.5, 12])}` },
  crystal:{ name: 'Синий кристалл', icon: '💎', max: 20, tip: 'Светится в темноте' },
  dust:   { name: 'Энергетическая пыль', icon: '💠', max: 1000, tip: 'Топливо. Выпадает из синих кристаллов, когда разбиваешь их киркой, большой даёт больше. Заправляет огнемёт, нужна для огненных болтов и молотова' },
  pdust:  { name: 'Фиолетовая пыль', icon: '🔮', max: 1000, tip: 'Выпадает из фиолетовых кристаллов. Они растут только в пещерах' },
  gold:   { name: 'Золотой осколок', icon: '🌟', max: 20, tip: 'Редкий. Жёлтые кристаллы растут только в пещерах, в труднодоступных местах: на потолке и на верхушках высоких глыб' },
  web:    { name: 'Нитки', icon: '🧶', max: 1000, art: 'svg', tip: 'Крепкие нитки из паутины. Собирай её комки в пещерах и паучьих гнёздах или бей кристальных пауков. Из ниток делают удочку' },
  jelly:  { name: 'Желе медузы', icon: '🪼', max: 20, tip: `Светящееся желе. Выпадает из медуз в озере на дне бездны. Съесть: ${boostTip([2, 15])}` },
  blue_egg: { name: 'Синее яйцо', icon: '🥚', max: 10, art: 'svg', tip: `Огромное, в крапинку. Лежит в гнёздах на верхушках гигантских деревьев в долине луча. Съесть: +40 выносливости, ${boostTip([3, 20])}` },
  // стартовые находки из рюкзаков у останков (starter.js); у каждой свой значок-эмодзи для подписей (withIcons)
  glow_pebble:   { name: 'Светящийся камешек', icon: '🔹', max: 10, tip: 'Брось кнопкой действия туда, куда смотришь: где упадёт, там останется слабый бирюзовый огонёк. Своих огоньков не больше 4 — старый гаснет' },
  dried_berries: { name: 'Сушёные ягоды', icon: '🍒', max: 10, tip: 'Одна порция — +20% выносливости (не больше полной шкалы)' },
  rope_coil:     { name: 'Моток верёвки', icon: '🪢', max: 3, tip: 'Встань у кромки уступа лицом к обрыву: верёвка повиснет вниз до 4 м, по ней можно вернуться наверх' },
  grip_resin:    { name: 'Липкая смола', icon: '🍯', max: 5, tip: 'Намажь ладони: 8 с лазания с первого хвата тратят на 30% меньше сил. Второй раз подряд не действует' },
  miners_chalk:  { name: 'Шахтёрский мел', icon: '🖍️', max: 5, tip: 'Один кусок — 3 стрелки. Посмотри на пол или стену рядом: стрелка ляжет туда, куда смотришь' },
  shelf_spore:   { name: 'Спора полочного гриба', icon: '🍂', max: 3, tip: 'На отвесной стене за секунду вырастает полка шириной ~0,9 м: на ней можно стоять и отдыхать. Висишь на стене — полка под ногами' },
  firefly_amber: { name: 'Светлячок в янтаре', icon: '🔶', max: 1, tip: 'Заряжается у светящихся грибов у озера. Заряженный светит в руке 45 с' },
};
// Убраны из игры (26.12, по просьбе Андрюхи): нигде не попадаются, не создаются и не изучаются.
// Описания оставлены, чтобы старые сохранения, где эти вещи уже лежат, открывались как раньше.
export const RETIRED = new Set(['spring', 'sail', 'echo', 'bellfruit', 'fiber', 'pollen', 'coil', 'amber_shell', 'amber_wing', 'amber_beetle',
  'glow_pebble', 'dried_berries', 'rope_coil', 'grip_resin', 'miners_chalk', 'shelf_spore', 'firefly_amber']);
export const HOT = 4, BAG = 12, EXTRA = 12; // EXTRA — ячейки надетого рюкзака
const OLD_HOT = 3; // раньше активных слотов было три: старые сохранения переносим
// Значки действий в мире не занимают ячейки инвентаря.
const ICONS = { ...ITEMS, lostpack:{icon:'🎒', art:'svg'}, vine: { icon: '🍃', art: 'svg' } };
// Рисунки действий и подписей (assets/ui/<имя>.svg). Системных эмодзи игрок видеть не должен: пишешь в подписи новый
// эмодзи — добавь сюда рисунок и выводи строку через withIcons. Это проверяет tests/icons.test.mjs
const UI_ART = {
  map: '🗺️', craft: '🛠️', hand: '✋', fist: '👊', bell: '🔔', cart: '🛤️', flower: '🌺', seal: '✦', talk: '💬', scroll: '📜', book: '📖',
  boom: '💥', no: '⛔', ok: '✔️', swords: '⚔️', web: '🕸️', warn: '⚠️', skull: '☠', hp: '♥', energy: '⚡', coin: '✨', party: '🎉',
  house: '🏠', hall: '🏛️', camp: '🏕️', star: '⭐', alert: '❗', peace: '🕊️', people: '👥', wreck: '🏚️', list: '📋',
  eyes: '👀', steps: '👣', cup: '🏆', shield: '🛡️',
};
const ALIAS = { '💀': 'skull', '👋': 'hand' };   // другой эмодзи, тот же рисунок
const imgSrc = (id) => `./assets/items/${id}.${ICONS[id].art || 'png'}`;
const inline = (src) => `<img class="mi" src="${src}" alt="" draggable="false">`;
// значок предмета для ячейки
export function iconHtml(id) { return `<img src="${imgSrc(id)}" alt="" draggable="false">`; }
// маленький значок внутри строки текста (стоимость рецепта и т.п.)
export function iconInline(id) { return inline(imgSrc(id)); }

// Подписи вроде «+1 🪨 Камень»: эмодзи предметов заменяем теми же рисунками, что в инвентаре.
// Остальной текст экранируем — результат безопасно вставлять через innerHTML.
const SRC = new Map(), addIcon = (emo, src) => { const k = emo.replace(/\uFE0F/g, ''); if (!SRC.has(k)) SRC.set(k, src); };
for (const id in UI_ART) addIcon(UI_ART[id], `./assets/ui/${id}.svg`);
for (const id in ICONS) addIcon(ICONS[id].icon, imgSrc(id));
for (const e in ALIAS) addIcon(e, `./assets/ui/${ALIAS[e]}.svg`);
// длинные раньше коротких: у рыб общий значок и невидимый номер после него
const EMO = new RegExp('(' + [...SRC.keys()].sort((a, b) => b.length - a.length).join('|') + ')\\uFE0F?', 'g');
// файл рисунка для эмодзи — картам, которые рисуют на холсте
export const iconSrc = (emo) => SRC.get(emo.replace(/\uFE0F/g, ''));
export function withIcons(text) {
  const t = String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return t.replace(EMO, (_, e) => inline(SRC.get(e)));
}

// Один и тот же порядок заполнения для обычной добычи и проверки крафта.
function put(slots, id, n) {
  const max = ITEMS[id].max;
  for (const s of slots) if (s && s.id === id && s.n < max && n > 0) {
    const k = Math.min(n, max - s.n); s.n += k; n -= k;
  }
  for (let i = 0; i < slots.length && n > 0; i++) if (!slots[i]) {
    const k = Math.min(n, max); slots[i] = { id, n: k }; n -= k;
  }
  return n;
}
function take(slots, id, n) {
  for (let i = slots.length - 1; i >= 0 && n > 0; i--) {
    const s = slots[i];
    if (!s || s.id !== id) continue;
    const k = Math.min(n, s.n); s.n -= k; n -= k;
    if (!s.n) slots[i] = null;
  }
  return n;
}

export const PICK_MAX = 60;
export const REPAIR = { log:1, stone:1 };
export function durability(slot) { return slot.hp ?? PICK_MAX; }

// При возврате пытаемся восстановить тот же слот. Остаток не пропадает.
export function moveStack(src, i, dst, preferred = -1) {
  const item = src[i];
  if (!item) return false;
  const empty = preferred >= 0 && !dst[preferred] ? preferred : dst.indexOf(null);
  if (empty >= 0 && (preferred === empty || ITEMS[item.id].max === 1)) {
    dst[empty] = item;
    src[i] = null;
    return true;
  }
  const left = put(dst, item.id, item.n);
  if (left === item.n) return false;
  if (left) item.n = left;
  else src[i] = null;
  return true;
}

// Перетащили ячейку i на ячейку j: одинаковое складывается, пустая принимает, разное меняется местами.
export function moveCell(src, i, dst, j) {
  const a = src[i], b = dst[j];
  if (!a || (src === dst && i === j)) return false;
  const k = b && b.id === a.id ? Math.min(a.n, ITEMS[a.id].max - b.n) : 0;
  if (k > 0) {
    b.n += k; a.n -= k;
    if (!a.n) src[i] = null;
  } else { dst[j] = a; src[i] = b; }
  return true;
}

export class Inventory {
  constructor(store) {
    this.store = store;
    this.slots = new Array(HOT + BAG).fill(null); // { id, n } | null
    this.worn = {};  // броня на герое: место → id (рюкзак виден по числу ячеек, см. pack)
    this.off = {};   // места, откуда игрок снял вещь сам: пока она лежит в ячейке, не надеваем обратно
    this.active = 0;
    this.pick = -1; // выбранная ячейка или место на теле ('head', 'back'…)
    this.open = false;
    this.onChange = null;
//#личное
    this.free = false; // режим админа: материалы, Глуб и ключи не нужны и не тратятся
//#конец
    this.load();
  }

  load() {
    try {
      const d = JSON.parse(this.store.get('bezdna.inv', 'null'));
      let sv = d && Array.isArray(d.slots) ? d.slots : null;
      // сохранение с тремя активными слотами: четвёртый слот вставляем после них, рюкзак едет следом
      if (sv && sv.length === OLD_HOT + BAG) sv = [...sv.slice(0, OLD_HOT), null, ...sv.slice(OLD_HOT)];
      if (sv && sv.length === HOT + BAG + EXTRA) this.slots.push(...Array(EXTRA).fill(null)); // был надет рюкзак
      if (sv && sv.length === this.slots.length) {
        // предметов, которых больше нет в игре (факел, верёвка, ягоды), в старых сохранениях не будет
        this.slots = sv.map(s => {
          if (!s || !ITEMS[s.id] || !(s.n > 0)) return null;
          const slot = { id:s.id, n:s.n };
          if (s.id === 'pickaxe' && Number.isInteger(s.hp)) slot.hp = Math.min(PICK_MAX, Math.max(0,s.hp));
          return slot;
        });
        for (const k in SPOTS) {
          if (k !== 'back' && spotOf(d.worn?.[k]) === k) this.worn[k] = d.worn[k];
          if (d.off?.[k]) this.off[k] = true;
        }
        this.camp = d.camp;
        this.active = Math.min(HOT - 1, Math.max(0, d.active | 0));
        // топор появился позже: тем, кто уже играл, выдаём его один раз
        if (!this.store.get('bezdna.axe', '')) { this.store.set('bezdna.axe', '1'); if (!this.count('axe')) this.add('axe'); }
        return;
      }
    } catch (_) { /* начнём заново */ }
    // стартовый набор — только топор
    this.slots[0] = { id: 'axe', n: 1 };
    this.store.set('bezdna.axe', '1');
  }
  save() { this.store.set('bezdna.inv', JSON.stringify({ slots: this.slots, worn: this.worn, off: this.off, active: this.active, camp: this.camp })); }
  // Рюкзак за спиной: ячеек больше, сам он ячейку не занимает
  get pack() { return this.slots.length > HOT + BAG; }
  // Что надето на место k: id или null
  wornAt(k) { return k === 'back' ? (this.pack ? PACK_ID : null) : this.worn[k] || null; }
  get wearing() { return Object.keys(SPOTS).map((k) => this.wornAt(k)).filter(Boolean); }
  get guard() { return guardOf(this.wearing); }
  owns(id) { return this.count(id) > 0 || this.wearing.includes(id); }
  // Наденется ли вещь сразу, как попадёт в руки: место свободно, и игрок не раздевался нарочно
  wants(id) { const k = spotOf(id); return !!k && !this.wornAt(k) && !this.off[k]; }
  wear(id = PACK_ID) {
    const k = spotOf(id);
    if (!k || this.wornAt(k)) return false;
    if (k === 'back') this.slots.push(...Array(EXTRA).fill(null));
    else this.worn[k] = id;
    delete this.off[k];
    return true;
  }
  // рюкзак или броня попали в ячейку, а место свободно — надеваем
  dress() {
    for (const k in SPOTS) {
      if (this.wornAt(k)) continue;
      const i = this.slots.findIndex((s) => s && spotOf(s.id) === k);
      if (i < 0) delete this.off[k];
      else if (!this.off[k]) { const { id } = this.slots[i]; this.slots[i] = null; this.wear(id); }
    }
  }
  // Надеть вещь из ячейки i. Место занято — вещи меняются
  equip(i) {
    const s = this.slots[i], k = s && spotOf(s.id), old = k && this.wornAt(k);
    if (!k || old === PACK_ID) return false;
    this.slots[i] = null;
    if (old) { this.worn[k] = null; this.slots[i] = { id: old, n: 1 }; }
    this.wear(s.id);
    this.pick = -1;
    this.changed();
    return true;
  }
  // Ячейки без рюкзака: его вещи и сам он (keep) переезжают в карманы. null — не помещаются
  packless(keep, to = -1) {
    const slots = this.slots.slice(0, HOT + BAG).map((s) => s && { ...s });
    const rest = this.slots.slice(HOT + BAG).filter(Boolean).map((s) => ({ ...s }));
    if (keep && !moveStack([{ id: PACK_ID, n: 1 }], 0, slots, to < slots.length ? to : -1)) return null;
    for (let i = 0; i < rest.length; i++) {
      moveStack(rest, i, slots);
      if (rest[i]) return null;
    }
    return slots;
  }
  // Снять вещь с места k: keep — в сумку (в ячейку to, если она пуста), иначе её забирает вызвавший
  takeOff(k, to = -1, keep = true) {
    const id = this.wornAt(k);
    if (!id) return false;
    if (k === 'back') {
      const slots = this.packless(keep, to);
      if (!slots) return false;
      this.slots = slots;
    } else {
      const at = to >= 0 && !this.slots[to] ? to : this.slots.indexOf(null);
      if (keep && at < 0) return false;
      if (keep) this.slots[at] = { id, n: 1 };
      this.worn[k] = null;
    }
    if (keep) this.off[k] = true;
    this.pick = -1;
    this.changed();
    return true;
  }
  // Погиб: всё с тела и из ячеек. Рюкзак и броня идут после обычных ячеек
  empty() {
    const all = [...this.slots, ...this.wearing.map((id) => ({ id, n: 1 }))];
    this.slots = Array(HOT + BAG).fill(null);
    this.worn = {}; this.off = {};
    return all;
  }
  changed() { this.dress(); this.save(); if (this.onChange) this.onChange(); if (this.onCraft) this.onCraft(); }

  // Положить n предметов; возвращает, сколько не поместилось
  add(id, n = 1) {
    const left = put(this.slots, id, n);
    if (left < n) this.changed();
    return left;
  }
  count(id) { return this.slots.reduce((a, s) => a + (s && s.id === id ? s.n : 0), 0); }
  remove(id, n = 1) {
    if (take(this.slots, id, n) < n) this.changed();
  }
  // Хватает ли на цену и её оплата. В режиме админа всё бесплатно
  price(cost) { return this.free ? {} : cost; }
  has(id, n = 1) { return this.free || this.count(id) >= n; }
  canPay(cost) { return Object.keys(cost).every((id) => this.has(id, cost[id])); }
  pay(cost) { return this.exchange(this.price(cost), {}); }
  // Расход может освободить место для результата даже в полном рюкзаке.
  planCraft(id, cost, n = 1) {
    if (ITEMS[id].max === 1 && this.owns(id)) return { have: true };
    return this.planExchange(this.price(cost), { [id]: n });
  }
  planExchange(cost, reward) {
    const slots = this.slots.map(s => s && { ...s });
    for (const key in cost) if (take(slots, key, cost[key])) return {};
    for (const key in reward) if (put(slots, key, reward[key])) return { full: true };
    return { slots };
  }
  exchange(cost, reward) {
    return this.applyPlan(this.planExchange(cost, reward));
  }
  craft(id, cost, n = 1) {
    return this.applyPlan(this.planCraft(id, cost, n));
  }
  applyPlan({ slots }) {
    if (!slots) return false;
    this.slots = slots;
    this.pick = -1;
    this.changed();
    return true;
  }
  // Содержимое одного ящика сохраняем вместе, включая частично взятые стопки.
  collect(loot) {
    const got = {}, left = {};
    for (const [id, n] of Object.entries(loot)) {
      if (RETIRED.has(id)) continue; // добыча, записанная в сохранении до того, как предмет убрали
      if (ITEMS[id].max === 1 && this.count(id)) continue;
      const rest = put(this.slots, id, n);
      if (rest) left[id] = rest;
      if (rest < n) got[id] = n - rest;
    }
    if (Object.keys(got).length) this.changed();
    return { got, left };
  }
  strikePick(tool, toast) {
    if (!tool || this.held !== tool || tool.id !== 'pickaxe' || !durability(tool)) return false;
    if (this.free) return true;
    tool.hp = durability(tool) - 1;
    this.changed();
    if (!tool.hp) toast('Кирка сломалась · открой крафт для ремонта');
    return true;
  }
  get wornPick() {
    const worn = slot => slot?.id === 'pickaxe' && durability(slot) < PICK_MAX;
    return worn(this.held) ? this.active : this.slots.findIndex(worn);
  }
  repair(index) {
    const tool = this.slots[index];
    if (tool?.id !== 'pickaxe' || durability(tool) >= PICK_MAX) return false;
    const plan = this.planExchange(this.price(REPAIR), {});
    if (!plan.slots) return false;
    plan.slots[index].hp = PICK_MAX;
    return this.applyPlan(plan);
  }
  get held() { return this.slots[this.active]; }

  // Выбросить из ячейки i: n штук (по умолчанию всю стопку). Что с ним дальше, решает вызвавший
  discard(i, n = Infinity) {
    const s = this.slots[i];
    if (!s) return;
    s.n -= Math.min(n, s.n);
    if (s.n <= 0) { this.slots[i] = null; if (this.pick === i) this.pick = -1; }
    this.changed();
  }

  move(from, to) {
    if (!moveCell(this.slots, from, this.slots, to)) return false;
    this.pick = -1;
    this.changed();
    return true;
  }
  // Касание ячейки выбирает предмет. Переносят его перетаскиванием.
  tap(i) {
    if (SPOTS[i]) {   // место на теле
      this.pick = this.wornAt(i) && i !== this.pick ? i : -1;
      this.changed();
      return;
    }
    // рюкзак закрыт: касание слота только выбирает его (раньше оно ещё и «брало» предмет
    // для переноса, и следующее касание меняло слоты местами вместо выбора)
    if (!this.open) {
      if (i < HOT) this.active = i;
      this.pick = -1;
      this.changed();
      return;
    }
    // инструмент в рюкзаке — сразу в руку (в выбранный слот)
    if (i >= HOT && this.slots[i] && ITEMS[this.slots[i].id].tool) {
      const a = this.active;
      [this.slots[a], this.slots[i]] = [this.slots[i], this.slots[a]];
      this.pick = -1;
      this.changed();
      return;
    }
    if (i < HOT) this.active = i;
    this.pick = this.slots[i] && i !== this.pick ? i : -1;
    this.changed();
  }
}

// ---------- отрисовка ----------
// Касание кнопки, которое работает и вторым пальцем. Браузер присылает «click» только
// для первого пальца на экране: пока один палец держит джойстик (бег), касание ячейки
// вторым пальцем терялось и предмет не переключался. Ловим само касание: палец поднят
// над той же кнопкой — значит нажата. «click» оставляем для клавиатуры и мыши.
// После касания первым пальцем браузер шлёт ещё и «click» в ту же точку. Если кнопка от касания
// исчезла (крестик карты), он попадал в то, что под ней (☰), и открывались настройки. Такой click гасим.
const CAP = { capture: true };
function eatClick(el, x, y) {
  const off = () => { clearTimeout(timer); document.removeEventListener('click', eat, CAP); document.removeEventListener('pointerdown', off, CAP); };
  const eat = (e) => {
    if (Math.hypot(e.clientX - x, e.clientY - y) > 30) return;
    off();
    if (!el.contains(e.target)) { e.preventDefault(); e.stopPropagation(); }
  };
  const timer = setTimeout(off, 1000);
  document.addEventListener('click', eat, CAP);
  document.addEventListener('pointerdown', off, CAP); // новое касание: старого click уже не будет
}
export function onTap(el, fn) {
  let id = null, done = 0;
  el.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); id = e.pointerId; });
  el.addEventListener('pointerup', (e) => {
    if (e.pointerId !== id) return;
    id = null;
    const r = el.getBoundingClientRect(), pad = 12;
    if (e.clientX < r.left - pad || e.clientX > r.right + pad || e.clientY < r.top - pad || e.clientY > r.bottom + pad) return;
    done = performance.now();
    eatClick(el, e.clientX, e.clientY);
    fn();
  });
  el.addEventListener('pointercancel', (e) => { if (e.pointerId === id) id = null; });
  // мышь и первый палец пришлют ещё и click — его пропускаем, чтобы не нажать дважды
  el.addEventListener('click', () => { if (performance.now() - done > 600) fn(); });
}

export function bindInventoryUI(inv, ui) {
  const { hotEl, bagEl, wearEl, bagBtn, bagPanel, nameEl } = ui;
  const cells = [], body = [];   // ячейки сумки и места на теле
  const mk = (i, parent) => {
    const b = document.createElement('button');
    b.className = 'cell';
    b.innerHTML = '<span class="ic"></span><span class="n"></span>';
    b._ic = b.querySelector('.ic'); b._nn = b.querySelector('.n');
    onTap(b, () => { sfx('equip', .73); inv.tap(i); });
    parent.appendChild(b);
    cells[i] = b;
  };
  for (let i = 0; i < HOT; i++) mk(i, hotEl);
  for (let i = HOT; i < HOT + BAG + EXTRA; i++) mk(i, bagEl);
  // «На тебе»: броня и рюкзак. В пустом месте — бледный рисунок того, что сюда надевают
  const GHOST = { head: 'hide_helmet', back: PACK_ID, body: 'hide_jacket', legs: 'hide_pants', feet: 'hide_boots' };
  for (const k of ['head', 'back', 'body', 'legs', 'feet']) {
    mk(k, wearEl);
    const c = cells[k];
    c._k = k; c.classList.add('spot'); c.dataset.spot = k;
    body.push(c);
  }
  const guardEl = document.createElement('div');
  guardEl.className = 'guard';
  guardEl.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l7.5 2.6v5.6c0 4.6-3 7.9-7.5 9.8-4.5-1.9-7.5-5.2-7.5-9.8V5.6z"/></svg><b></b>';
  guardEl.title = 'Защита';
  wearEl.insertBefore(guardEl, cells.legs);
  const guardN = guardEl.querySelector('b');

  // панель выбранного предмета: что это и как его выбросить
  const actEl = document.createElement('div');
  actEl.id = 'bagAct';
  actEl.innerHTML = '<div class="sel"><b></b><span></span></div><div class="btns">'
    + '<button type="button" class="eatOne">Съесть</button>'
    + '<button type="button" class="wearIt"></button>'
    + '<button type="button" class="dropOne">−1</button>'
    + '<button type="button" class="dropAll"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M10 7V4.5h4V7M7 7l1 13h8l1-13M10 11v6M14 11v6"/></svg><span>Выбросить</span></button>'
    + '</div>';
  // панель встаёт на место заголовка «Инвентарь»: рюкзак не растёт и ячейки не прыгают
  bagPanel.insertBefore(actEl, bagPanel.querySelector('h3').nextSibling);
  const selName = actEl.querySelector('.sel b'), selTip = actEl.querySelector('.sel span');
  const dropOne = actEl.querySelector('.dropOne'), dropAll = actEl.querySelector('.dropAll'), dropTxt = dropAll.querySelector('span');
  const eatOne = actEl.querySelector('.eatOne');
  onTap(eatOne, () => { const p = inv.pick >= 0 ? inv.slots[inv.pick] : null; if (p && ui.eat) ui.eat(p.id, inv.pick); });

  // надеть и снять
  const tight = () => ui.say?.('Освободи место в сумке');
  const takeOff = (k, to) => { if (inv.takeOff(k, to)) sfx('bag'); else tight(); };
  const equip = (i) => { if (inv.equip(i)) sfx('equip', .73); };
  const wearIt = actEl.querySelector('.wearIt');
  onTap(wearIt, () => { const p = inv.pick; if (SPOTS[p]) takeOff(p); else if (p >= 0) equip(p); });

  // выбросить на землю: ui.drop кладёт вещь рядом с героем и отвечает, вышло ли
  const throwOut = (i, n = Infinity) => {
    if (SPOTS[i]) {   // прямо с тела; рюкзак — только если вещи поместятся без него
      const id = inv.wornAt(i);
      if (!id) return;
      if (i === 'back' && !inv.packless(false)) { tight(); return; }
      if (ui.drop && !ui.drop({ id, n: 1 })) return;
      sfx('bag');
      inv.takeOff(i, -1, false);
      return;
    }
    const s = inv.slots[i];
    if (!s || (ui.drop && !ui.drop({ ...s, n: Math.min(n, s.n) }))) return;
    sfx('bag');
    inv.discard(i, n);
  };
  onTap(dropOne, () => throwOut(inv.pick, 1));
  onTap(dropAll, () => throwOut(inv.pick));

  const cellNo = (c) => c._k || cells.indexOf(c);
  bindDrag({
    areas: [hotEl, bagEl, wearEl], host: bagPanel.parentNode,
    cells: () => [...cells, ...body],
    item: (c) => (!inv.open ? null : !c._k ? inv.slots[cellNo(c)] : inv.wornAt(c._k) && { id: inv.wornAt(c._k), n: 1 }),
    can: (a, b) => !b._k || (!a._k && spotOf(inv.slots[cellNo(a)]?.id) === b._k && inv.wornAt(b._k) !== PACK_ID),
    drop: (a, b) => {
      if (b._k) equip(cellNo(a));
      else if (a._k) takeOff(a._k, cellNo(b));
      else { sfx('equip', .73); inv.move(cellNo(a), cellNo(b)); }
    },
    zones: () => [bagPanel, hotEl.closest('#hotbar') || hotEl],
    toss: (c) => throwOut(cellNo(c)),
  });

  const render = () => {
    bagPanel.classList.toggle('big', inv.pack);
    for (let i = HOT + BAG; i < cells.length; i++) if (cells[i].hidden === inv.pack) cells[i].hidden = !inv.pack;
    // меняем в ячейке только то, что поменялось: иначе каждое бревно заново разбирало
    // все картинки и заставляло телефон перерисовывать весь интерфейс
    inv.slots.forEach((s, i) => {
      const c = cells[i], id = s ? s.id : '', n = s && s.n > 1 ? String(s.n) : '';
      if (c._id !== id) { c._id = id; c._ic.innerHTML = s ? iconHtml(id) : ''; c.title = s ? ITEMS[id].name : ''; }
      if (c._n !== n) { c._n = n; c._nn.textContent = n; }
      const act = i === inv.active, pk = i === inv.pick;
      if (c._a !== act) { c._a = act; c.classList.toggle('active', act); }
      if (c._p !== pk) { c._p = pk; c.classList.toggle('pick', pk); }
    });
    for (const c of body) {
      const id = inv.wornAt(c._k), look = id || '-' + GHOST[c._k], pk = c._k === inv.pick;
      if (c._id !== look) {
        c._id = look; c._ic.innerHTML = iconHtml(id || GHOST[c._k]);
        c.classList.toggle('bare', !id); c.title = SPOTS[c._k] + (id ? ': ' + ITEMS[id].name : '');
      }
      if (c._p !== pk) { c._p = pk; c.classList.toggle('pick', pk); }
    }
    { const t = Math.round(inv.guard * 100) + '%'; if (guardN.textContent !== t) guardN.textContent = t; }
    const h = inv.held;
    nameEl.textContent = h?.id === 'pickaxe' ? (durability(h) ? 'Кирка · '+durability(h)+'/'+PICK_MAX : 'Сломана · ремонт в крафте') : h ? ITEMS[h.id].name : '';
    bagPanel.classList.toggle('show', inv.open);
    bagBtn.classList.toggle('on', inv.open);

    const worn = SPOTS[inv.pick] && inv.wornAt(inv.pick), p = worn ? { id: worn, n: 1 } : inv.pick >= 0 ? inv.slots[inv.pick] : null;
    actEl.classList.toggle('show', !!p);
    bagPanel.classList.toggle('picked', !!p);
    if (p) {
      const it = ITEMS[p.id];
      selName.textContent = p.n > 1 ? `${it.name} ×${p.n}` : it.name;
      selTip.textContent = p.id === 'pickaxe' ? 'Прочность '+durability(p)+'/'+PICK_MAX+' · ремонт в крафте' : it.tip || '';
      dropOne.hidden = p.n < 2;
      wearIt.hidden = !spotOf(p.id);
      if (!wearIt.hidden) wearIt.textContent = worn ? 'Снять' : 'Надеть';
      eatOne.hidden = !(ui.food && ui.food[p.id]); // что даёт еда — написано в подсказке
      { const bad = ui.food?.[p.id]?.fx?.[0] < 0, t = bad ? 'Съесть' : ui.food?.[p.id]?.drink ? 'Выпить' : 'Съесть'; if (eatOne.textContent !== t) eatOne.textContent = t; eatOne.classList.toggle('bad', bad); }   // сырая ядовитая рыба
      dropTxt.textContent = p.n > 1 ? 'Всё' : 'Выбросить'; // коротко: рядом с названием в заголовке мало места
    }
  };
  inv.onChange = render;
  onTap(bagBtn, () => { sfx('bag'); inv.open = !inv.open; inv.pick = -1; render(); });
  render();
  return render;
}
