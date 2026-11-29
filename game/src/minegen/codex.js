// КОДЕКС ГЕНЕРАЦИИ ШАХТ BEZDNA — единственный источник чисел и правил.
// Генератор (shaft.js и будущие камеры) берёт параметры ТОЛЬКО отсюда.
// Документ docs/peak-research/15-kodeks.md собирается из этого файла командой
//   node docs/peak-research/experiments/codex.mjs doc
// и руками не правится.
//
// Как устроена запись числа: { v: значение или [мин, макс], src: [...], conf }
//   src  — откуда число: ключи из SOURCES ниже (+ имя скриншота или файла после двоеточия)
//   conf — насколько ему верить: fact (прямой источник), measured (наше измерение),
//          derived (вывод из измерений), tune (стартовое значение, подбирать на телефоне)
// Все размеры — в H (рост героя), если не сказано иное. 1 H = 1,6 м.

export const SOURCES = {
  'glb.alpine': 'Замеры геометрии PEAK Alpine 114, 1795 камней (03-izmereniya.md §1)',
  'glb.mesa': 'Замеры геометрии PEAK Mesa 116, 929 основных масс (03-izmereniya.md §2)',
  'render': 'Рендеры qWojtpl, 40 островов, 320 снимков (03-izmereniya.md §3)',
  'study': 'Bezdna_PEAK_terrain_study.md из Cave Kit (03-izmereniya.md §4)',
  'peak.code': 'Устройство генератора PEAK по коду (13-tretiy-zahod.md §2)',
  'peak.phys': 'Физика PEAK по коду (13-tretiy-zahod.md §3)',
  'dev': 'Слова разработчиков PEAK (02-kak-ustroen-peak.md, 12-vtoroy-zahod.md)',
  'scr': 'Скриншоты PEAK (14-skrinshoty.md, папка skrinshoty/)',
  'exp': 'Наши эксперименты (10-eksperimenty.md)',
  'bezdna': 'Код и решения Bezdna (player.js, решения Андрюхи)',
  'tex': 'Текстуры, сделанные Андрюхой в ChatGPT по нашим промтам 29.11.2026 (game/assets/minegen/; cave-* — второй набор для пещеры)',
};

// ---------------------------------------------------------------------------
// 1. Герой: пределы движения. Проверка проходимости использует только их.
export const HERO = {
  H: { v: 1.6, unit: 'м', src: ['bezdna:player.js'], conf: 'derived' },
  step: { v: 0.5, unit: 'м', src: ['bezdna:player.js STEP'], conf: 'fact' },
  mantle: { v: [0.45, 1.9], unit: 'м', src: ['bezdna:player.js MANTLE'], conf: 'fact' },
  jumpHeight: { v: 1.64, unit: 'м', src: ['bezdna:player.js JUMP 9.4, GRAV 27'], conf: 'derived' },
  walkSlope: { v: 42, unit: '°', src: ['bezdna:player.js MAX_SLOPE'], conf: 'fact' },
  jumpGap: { v: 2.5, unit: 'м', src: ['bezdna:player.js WALK 5.2, JUMP 9.4, GRAV 27 → 0,7 с в воздухе'], conf: 'derived', note: 'щель, которую перепрыгивают с шага; с бегом до 6 м' },
  dropComfort: { v: 2.5, unit: 'м', src: ['bezdna'], conf: 'tune', note: 'спуск больше — дороже в поиске пути' },
  dropMax: { v: 6, unit: 'м', src: ['bezdna'], conf: 'tune', note: 'урона от падения нет, но больше 6 м — уже не путь' },
  headroom: { v: 1.4, src: ['bezdna'], conf: 'tune', note: 'свободно над клеткой, чтобы встать' },
  climbWalls: { v: false, src: ['bezdna:решение 15.11'], conf: 'fact', note: 'по стенам не лезем; в PEAK лезут всё круче 50°' },
  peakStandMax: { v: 50, unit: '°', src: ['peak.phys'], conf: 'fact', note: 'для сравнения: в PEAK стоять можно до 50°, хвататься от 50° до 170°' },
};

// ---------------------------------------------------------------------------
// 2. Законы: общие правила для любой камеры. У каждого есть проверка (check),
//    которую считает генератор и пишет в отчёт.
export const LAWS = [
  { id: 'embed', text: 'Каждая масса врастает в стену или в соседа', v: [0.35, 0.55], unit: 'доля длины в корне',
    target: 'центр внутри соседа у 70–82 % крупных масс', src: ['glb.alpine', 'glb.mesa', 'dev', 'peak.code:PSM_RayDirectionOffset'], conf: 'measured', check: 'embeddedShare' },
  { id: 'noFloat', text: 'Нет камня без опоры', v: 0.12, unit: 'мин. доля объёма в породе', src: ['exp', 'scr'], conf: 'tune', check: 'floating' },
  { id: 'sizeSpread', text: 'Размеры разные: p90/p10 длины всех масс, включая валуны в швах', v: [4, 7], src: ['glb.alpine', 'glb.mesa'], conf: 'measured', check: 'sizeSpread' },
  { id: 'neighbour', text: 'Сосед того же порядка размера', v: [0.5, 2.0], unit: 'отношение размеров', src: ['glb.alpine', 'glb.mesa'], conf: 'measured' },
  { id: 'lieStand', text: 'Плашмя / на ребре / наклонно (без посадочных плит: они плоские по замыслу)', v: { flat: [0.30, 0.47], edge: [0.37, 0.42], steep: [0.09, 0.16] }, src: ['glb.alpine', 'glb.mesa'], conf: 'measured', check: 'orientationMix' },
  { id: 'stick', text: 'Налипание: следующий бросок может попасть в прошлую массу', v: true, src: ['peak.code:syncTransforms', 'exp'], conf: 'fact' },
  { id: 'route', text: 'Сначала маршрут, потом камни; капсула маршрута пустая', v: true, src: ['exp'], conf: 'measured', note: 'без маршрута 0 из 8 сидов, с маршрутом 6–10 из 10' },
  { id: 'topColor', text: 'Верх, где можно стоять, другого цвета (мох, снег, песок)', v: true, src: ['peak.code:_TopColor', 'scr:tropiki-05', 'scr:alpy-sneg-01'], conf: 'fact' },
  { id: 'seams', text: 'Мелочь — в швах и у корней, почти не пересекается', v: 1, unit: 'пересечений на камень', src: ['glb.mesa'], conf: 'measured' },
  { id: 'noStair', text: 'Нет лестницы из одинаковых полок', v: 3, unit: 'макс. подряд похожих', src: ['study', 'render'], conf: 'derived' },
  { id: 'unique', text: 'Каждая масса со своей формой: число граней, скол, сужение, наклон верха', v: true, src: ['scr', 'glb.mesa'], conf: 'derived' },
  { id: 'frame', text: 'Каркас камеры постоянный, раскладка масс по сиду', v: [0.83, 0.97], unit: 'совпадение силуэта', src: ['render'], conf: 'measured' },
  { id: 'streams', text: 'Свой поток случайных чисел у каждого этапа', v: true, src: ['peak.code', 'bezdna'], conf: 'fact', note: 'в PEAK поток общий, мы делаем лучше' },
];

// ---------------------------------------------------------------------------
// 3. Формации. shape — какой построитель формы, place — как ставится (тип «пушки»).
//    size: [мин, макс] длины в H; dist — как распределена (logn = логнормально).
//    orient — доли положений: flat плашмя, edge на ребре, steep наклонно 25–60° (закон lieStand).
export const FORMATIONS = {
  shelf: {
    name: 'Плита-полка', role: 'площадка отдыха и посадки; под ней ниша',
    shape: 'slab', sides: [5, 9], aspect: { WL: [0.5, 0.9], TL: [0.3, 0.6] }, top: 'flat', taper: [0.7, 1.0], chip: [0.15, 0.4],
    size: { v: [3.5, 8], dist: 'logn', src: ['study', 'glb.mesa'], conf: 'tune' },
    tilt: { v: [0, 14], unit: '°', src: ['study'], conf: 'derived' },
    orient: { flat: 0.85, steep: 0.15 },
    place: 'wallRay', embed: [0.35, 0.55], walkTop: true,
    src: ['glb.alpine:32 % плоских', 'scr:tropiki-05', 'scr:alpy-sneg-07', 'render:kiln'],
  },
  rib: {
    name: 'Ребро на торце', role: 'закрывает обзор, заставляет обходить',
    shape: 'slab', sides: [5, 8], aspect: { WL: [0.4, 0.7], TL: [0.25, 0.45] }, top: 'edge', taper: [0.6, 0.95], chip: [0.15, 0.4],
    size: { v: [4, 9], dist: 'logn', src: ['study'], conf: 'tune' },
    tilt: { v: [0, 38], unit: '°', src: ['study:Kiln 0° или 38°'], conf: 'measured' },
    orient: { edge: 0.85, steep: 0.15 },
    place: 'wallRay', embed: [0.35, 0.55],
    src: ['glb.alpine:42 % на ребре', 'glb.mesa:37 % на ребре', 'scr:alpy-glyby-06'],
  },
  kilnRib: {
    name: 'Большое ребро Kiln', role: 'скелет ствола: широкая плита из стены за ось, сверху площадка, с конца — прыжок вниз',
    shape: 'slab', sides: [5, 7], aspect: { WL: [0.3, 0.5], TL: [0.11, 0.18] }, top: 'flat', taper: [0.65, 0.9], chip: [0.15, 0.3],
    size: { v: [11, 17], dist: 'uniform', src: ['study:Kiln 96×18×58 ≈ 56×11×34 H, ужато под ствол 40 H'], conf: 'tune' },
    tilt: { v: [0, 38], unit: '°', src: ['study:Kiln наклон 0° или ≈38°'], conf: 'measured' },
    tiltSet: { flat: 0.7, steep38: 0.3 }, reach: { v: [0.75, 1.15], unit: 'доля диаметра', src: ['render:kiln-krupno'], conf: 'derived' },
    step: { v: [5, 8], unit: 'H по высоте', src: ['study:шаг 14–38 H, ужато'], conf: 'tune' }, alternate: true,
    place: 'wallCantilever', embed: [0.15, 0.25], walkTop: true, perChamber: [4, 6],
    src: ['render:kiln-krupno', 'scr:kiln-02', 'study:5 крупных рёбер на вариант'],
  },
  bridge: {
    name: 'Перемычка через пустоту', role: 'развилка верх / низ, вид на следующий ярус',
    shape: 'beam', sides: [6, 8], aspect: { WL: [0.08, 0.16], TL: [0.06, 0.12] }, top: 'flat', taper: [0.55, 0.8], chip: [0.1, 0.25],
    size: { v: [10, 22], dist: 'uniform', src: ['study:Kiln рёбра'], conf: 'tune' },
    tilt: { v: [0, 20], unit: '°', src: ['study'], conf: 'tune' },
    place: 'span', embed: [0.15, 0.25], walkTop: true, perChamber: [1, 2],
    src: ['render:kiln-krupno', 'study:5 крупных рёбер на Kiln'],
  },
  pillar: {
    name: 'Столб с головой', role: 'щель «за ребром», ориентир',
    shape: 'stack', parts: [2, 4], size: { v: [4, 10], dist: 'uniform', src: ['study'], conf: 'tune' },
    thick: [1, 2], head: [2, 3.5], gapToWall: [0.6, 1.0],
    place: 'floorUp', embed: [0.2, 0.35], walkTop: true, perChamber: [1, 3],
    src: ['scr:tropiki-den-06', 'scr:mesa-perehod-01'],
  },
  cluster: {
    name: 'Группа «камень в камне»', role: 'объём стены из нескольких вбитых масс',
    shape: 'cluster', parts: [2, 4], orient: { flat: 0.3, edge: 0.55, steep: 0.15 }, partScale: [0.5, 1.0], partOffset: [0.2, 0.4],
    size: { v: [3, 8], dist: 'logn', src: ['glb.alpine', 'glb.mesa'], conf: 'tune' },
    place: 'wallRay', embed: [0.4, 0.6],
    src: ['glb.alpine:центр внутри соседа 70 %', 'glb.mesa:82 %', 'scr:alpy-glyby-01', 'scr:alpy-sneg-09'],
  },
  boulder: {
    name: 'Валун на стыке', role: 'мелкий объём в швах, ступенька',
    shape: 'blob', sides: [7, 11], aspect: { WL: [0.7, 1.0], TL: [0.6, 0.9] }, top: 'round', taper: [0.8, 1.0], chip: [0.05, 0.2],
    size: { v: [1.2, 3.2], dist: 'logn', src: ['study:горячие камни Kiln'], conf: 'tune' }, glow: 'hot', orient: { flat: 0.4, edge: 0.35, steep: 0.25 },
    place: 'seam', embed: [0.25, 0.45],
    src: ['render:kiln-krupno', 'scr:kaldera-01'],
  },
  scale: {
    name: 'Блок стены-чешуи', role: 'обязательный подъём с паузами',
    shape: 'slab', sides: [5, 7], aspect: { WL: [0.6, 1.0], TL: [0.55, 0.9] }, top: 'flat', taper: [0.75, 1.0], chip: [0.15, 0.35],
    size: { v: [4, 9], dist: 'logn', src: ['render:mesa-stena-krupno'], conf: 'tune' },
    orient: { edge: 0.6, flat: 0.25, steep: 0.15 }, overlap: [0.5, 2], place: 'wallRay', embed: [0.4, 0.6], walkTop: true,
    src: ['render:mesa-stena-krupno', 'scr:mesa-perehod-02'],
  },
  arch: {
    name: 'Арка', role: 'гребень-путь и окно', shape: 'chain', parts: [8, 15], span: [8, 20], thick: [1, 2],
    place: 'span', perChamber: [0, 1], src: ['render:mesa-alpine-sboku'], conf: 'tune', size: { v: [8, 20], dist: 'uniform', src: ['render'], conf: 'tune' },
  },
  overhang: {
    name: 'Навес', role: 'тесно под, просторно над', shape: 'slab', sides: [5, 8], aspect: { WL: [0.5, 0.9], TL: [0.25, 0.45] }, top: 'flat',
    size: { v: [5, 10], dist: 'logn', src: ['scr:tropiki-09', 'scr:tropiki-14'], conf: 'tune' }, under: [2, 4], orient: { flat: 0.7, steep: 0.3 }, place: 'wallRay', embed: [0.4, 0.5],
    src: ['scr:tropiki-09', 'scr:alpy-glyby-05'],
  },
  block: {
    name: 'Альпийская глыба', role: 'груда огромных глыб; путь — по верхам и по щелям-«каминам» между ними',
    shape: 'slab', sides: [5, 7], aspect: { WL: [0.6, 0.95], TL: [0.5, 0.85] }, top: 'flat', taper: [0.72, 0.95], chip: [0.2, 0.4],
    size: { v: [6, 11], dist: 'logn', src: ['scr:alpy-glyby-01', 'scr:alpy-sneg-01:10–20 H, ужато под ствол'], conf: 'tune' },
    orient: { flat: 0.35, edge: 0.45, steep: 0.2 }, chimney: { v: [1, 2], unit: 'H щель между соседями', src: ['scr:alpy-glyby-06'], conf: 'derived' },
    place: 'wallRay', embed: [0.3, 0.45], walkTop: true,
    src: ['glb.alpine:32 % плашмя, 42 % на ребре', 'scr:alpy-glyby-01', 'scr:alpy-glyby-06', 'scr:alpy-sneg-07'],
  },
  column: {
    name: 'Стоячая глыба Тропиков', role: 'вытянутая глыба торчком у стены; между ними узкие проходы вниз',
    shape: 'slab', sides: [5, 7], aspect: { WL: [0.55, 0.85], TL: [0.6, 0.85] }, top: 'flat', taper: [0.7, 0.92], chip: [0.2, 0.4],
    size: { v: [5, 10], dist: 'logn', src: ['study:Tropics L/T 1,22'], conf: 'tune' },
    tilt: { v: [74, 88], unit: '°', src: ['study:вытянутые наклонены ≈82°'], conf: 'measured' },
    place: 'wallStand', embed: [0.15, 0.3], walkTop: true,
    src: ['study:Tropics', 'scr:tropiki-01', 'scr:tropiki-05', 'render:tropics-roots-sboku'],
  },
  island: {
    name: 'Остров в лаве', role: 'мостовая Кальдеры: плоский верх, щели между островами на прыжок',
    shape: 'slab', sides: [6, 9], aspect: { WL: [0.75, 1.0], TL: [0.5, 1.0] }, top: 'flat', taper: [0.85, 1.0], chip: [0.1, 0.25],
    size: { v: [3, 5.5], dist: 'uniform', src: ['render:caldera-krupno:острова 15–23 H, разброс малый; ужато под ствол'], conf: 'tune' },
    tint: [0.42, 0.38, 0.4], gap: { v: [0.3, 1.1], unit: 'H', src: ['scr:kaldera-01:«на прыжок или чуть больше»'], conf: 'derived' },
    place: 'lavaPave', walkTop: true, src: ['scr:kaldera-01', 'render:caldera-krupno', 'render:kiln-krupno'],
  },
  talus: {
    name: 'Осыпь', role: 'мягкий переход, мелкие ступени', shape: 'blob', sides: [5, 8], aspect: { WL: [0.4, 0.9], TL: [0.25, 0.6] },
    size: { v: [0.3, 1.5], dist: 'logn', src: ['glb.mesa:материал 1, L/T 3,7'], conf: 'measured' }, place: 'seam', embed: [0.1, 0.3],
    src: ['glb.mesa'],
  },
};

// ---------------------------------------------------------------------------
// 4. Вид: палитры ярусов и что светится.
export const LOOK = {
  palettes: {
    frost: { rock: [0.17, 0.19, 0.23], top: [0.16, 0.34, 0.33], glow: [0.37, 0.91, 1.0], hot: [1.0, 0.45, 0.12] },
    iron: { rock: [0.36, 0.24, 0.17], top: [0.42, 0.36, 0.2], glow: [1.0, 0.86, 0.6], hot: [1.0, 0.42, 0.1] },
    alpine: { rock: [0.16, 0.29, 0.31], top: [0.86, 0.9, 0.93], glow: [0.5, 0.95, 0.9], hot: [0.6, 1.0, 0.95] },
    mesa: { rock: [0.66, 0.44, 0.33], top: [0.74, 0.55, 0.38], glow: [1.0, 0.75, 0.45], hot: [1.0, 0.5, 0.2], strata: 0.18 },
    tropic: { rock: [0.33, 0.32, 0.3], top: [0.3, 0.56, 0.18], glow: [0.6, 1.0, 0.4], hot: [0.9, 1.0, 0.3] },
    kiln: { rock: [0.42, 0.27, 0.18], top: [0.5, 0.36, 0.22], glow: [1.0, 0.8, 0.5], hot: [1.0, 0.4, 0.08] },
    acid: { rock: [0.15, 0.17, 0.13], top: [0.20, 0.32, 0.12], glow: [0.55, 1.0, 0.3], hot: [0.8, 1.0, 0.2] },
  },
  glow: { text: 'Светящиеся прожилки и кристаллы — ориентир пути в темноте', src: ['scr:kiln-01', 'scr:tropiki-temno-03'], conf: 'derived' },
  cracks: { text: 'Светящиеся трещины по граням масс: рисуют контур камня в темноте', cell: { v: 3.2, unit: 'м', src: ['scr:kiln-01'], conf: 'tune' },
    width: { v: 0.032, src: ['scr:kiln-01', 'scr:kiln-02'], conf: 'tune' }, hot: { v: 2.4, note: 'у раскалённых валунов ярче', src: ['scr:kiln-03'], conf: 'tune' }, src: ['scr:kiln-01', 'scr:kiln-03'], conf: 'derived' },
  // Текстуры: серые, перекрашиваются палитрой; накладываются трипланарно (по мировым координатам, без UV).
  // mean — средняя яркость файла: текстура делится на неё, чтобы средний цвет оставался цветом палитры.
  textures: {
    files: { side: { f: 'rock-side.jpg', mean: 0.485 }, wall: { f: 'rock-wall.jpg', mean: 0.425 }, moss: { f: 'moss.jpg', mean: 0.493 },
      snow: { f: 'snow.jpg', mean: 0.804 }, sandstone: { f: 'sandstone.jpg', mean: 0.509 }, lava: { f: 'lava.jpg', mean: 0.265 },
      caveFloor: { f: 'cave-floor.jpg', mean: 0.343 }, caveCrust: { f: 'cave-crust.jpg', mean: 0.51 }, caveVeins: { f: 'cave-veins.jpg', mean: 0.026 }, caveRock: { f: 'cave-rock.jpg', mean: 0.344 } },
    byPalette: { frost: { side: 'side', top: 'moss', wall: 'wall' }, kiln: { side: 'side', top: 'side', wall: 'wall' }, iron: { side: 'side', top: 'side', wall: 'wall' },
      alpine: { side: 'side', top: 'snow', wall: 'wall' }, mesa: { side: 'sandstone', top: 'sandstone', wall: 'sandstone' }, tropic: { side: 'side', top: 'moss', wall: 'wall' },
      acid: { side: 'side', top: 'moss', wall: 'wall' } },
    tile: { v: { side: 3.5, top: 2.5, wall: 6, lava: 7 }, unit: 'м на повтор', src: ['tex'], conf: 'tune' },
    contrast: { v: 1.8, src: ['tex'], conf: 'tune', note: 'усиление: текстуры от ChatGPT мягкие' },
    src: ['tex'], conf: 'fact',
  },
  crystalsPerMass: { v: [0.25, 0.55], src: ['bezdna'], conf: 'tune', note: 'больше у посадочных плит' },
};

// ---------------------------------------------------------------------------
// 5. Рецепты камер: порядок этапов. Каждый этап — что ставим, сколько, какой «пушкой».
//    deck — точное число (как колода у PEAK), mix — доли для заполнения бросками.
export const CHAMBERS = {
  shaft: {
    name: 'Ствол (по мотивам The Kiln)', palette: 'kiln', defaultVariant: 'kiln', maxThick: 4.5,
    frame: { height: { v: 40, src: ['bezdna'], conf: 'tune' }, radius: { v: 8.5, src: ['study:12–25 H ширина'], conf: 'tune' },
      openCore: { v: 0.42, unit: 'доля радиуса', src: ['bezdna:Made in Abyss — видно вниз'], conf: 'tune' }, axisWander: 1.9 },
    route: { kind: 'spiral', stepDown: [0.75, 2.4], stepArc: [2.2, 3.8], upChance: 0.12, turnChance: 0.25, inset: [1.4, 2.4], src: ['exp', 'render:kiln'], conf: 'tune' },
    stages: [
      { id: 'ribs', what: 'kilnRib', how: 'alternate', count: [4, 6], note: 'скелет Kiln: большие рёбра через ярус, сторона меняется, верх ребра = узел маршрута' },
      { id: 'landings', what: 'shelf', how: 'underRoute', note: 'посадочная плита под узлом маршрута, если узел не лежит на ребре' },
      { id: 'pillars', what: 'pillar', how: 'deck', count: [1, 2] },
      { id: 'masses', what: 'mix', how: 'axisLine', throws: 110, mix: { shelf: 0.26, rib: 0.14, cluster: 0.16, scale: 0.22, overhang: 0.1, boulder: 0.12 },
        note: 'линия по оси ствола, лучи наружу (линейный спаунер PEAK)' },
      { id: 'seams', what: 'boulder', how: 'seam', throws: 40, note: 'раскалённые валуны на стыках масс (горячие камни Kiln)' },
      { id: 'details', what: 'crystals', how: 'sides' },
      { id: 'validate', what: 'path', how: 'voxel', voxel: 0.5, retries: 6 },
    ],
    src: ['render:kiln-krupno', 'scr:kiln-01', 'scr:kiln-02', 'peak.code:PropSpawner_Line'],
  },
  wall: { name: 'Стена-чешуя (Mesa)', palette: 'iron', status: 'план', stages: ['route', 'scale deck', 'arch 1', 'pillars', 'details', 'validate'], src: ['render:mesa-stena-krupno'] },
  rubble: { name: 'Мостовая над опасным дном (Caldera)', palette: 'iron', status: 'план', openFromAbove: { v: [0.02, 0.06], src: ['render'], conf: 'measured' }, src: ['scr:kaldera-01'] },
  hall: { name: 'Зал с островами (Gloom)', palette: 'acid', status: 'план', openFromAbove: { v: [0.52, 0.69], src: ['render'], conf: 'measured' } },
  gallery: { name: 'Галерея с выносом (Tropics)', palette: 'acid', status: 'план', src: ['scr:tropiki-09'] },
};

// ---------------------------------------------------------------------------
// 6. Проверка: что считаем «хорошей» камерой.
export const VALIDATE = {
  reachBottom: { v: true, src: ['bezdna'], conf: 'fact' },
  maxDropOnPath: { v: 6, unit: 'м', src: ['bezdna'], conf: 'tune' },
  minReachShare: { v: 0.6, unit: 'доля площадок', src: ['exp'], conf: 'tune' },
  embeddedShare: { v: [0.6, 0.9], src: ['glb.alpine', 'glb.mesa'], conf: 'measured', note: 'доля масс, у которых заметная часть внутри соседа или стены' },
  sizeSpread: { v: [3.5, 8], src: ['glb.alpine', 'glb.mesa'], conf: 'measured' },
};

// ---------------------------------------------------------------------------
// 7. Варианты постройки: сохранённые наборы настроек поверх рецепта камеры.
//    Вариант меняет только то, что в нём указано: этапы (stages), палитру, предел толщины,
//    свечение трещин и отдельные поля формаций (formations: { id: { поле: значение } }).
//    result — что получилось на 10 сидах, когда вариант сохраняли. Выбор: generateShaft(seed, { variant: 'kiln' }),
//    в просмотрщике minegen.html#variant=kiln.
export const VARIANTS = {
  kaldera: {
    chamber: 'shaft', name: 'Кальдера: ствол из озера лавы', status: 'проба', date: '2026-11-29',
    decision: 'Андрюха: «А вот тот лавовый биом», выбрал «Дно ствола — лава»',
    idea: 'Верх как Kiln (рёбра, толстые глыбы, трещины). Внизу озеро лавы и мостовая из плоских островов со щелями на прыжок; лава не опора.',
    palette: 'kiln', cracks: true, maxThick: 4.5,
    lava: { level: { v: 1.0, unit: 'H над полом', src: ['bezdna'], conf: 'tune' }, islandTop: [0.4, 1.8], zone: { v: 3.5, unit: 'H над лавой: выше — обычный ствол', src: ['bezdna'], conf: 'tune' } },
    stages: [
      { id: 'ribs', what: 'kilnRib', how: 'alternate', count: [3, 5] },
      { id: 'landings', what: 'shelf', how: 'underRoute' },
      { id: 'lava', what: 'island', how: 'lavaPave', tries: 900 },
      { id: 'masses', what: 'mix', how: 'axisLine', throws: 90, mix: { shelf: 0.26, rib: 0.14, cluster: 0.16, scale: 0.22, overhang: 0.1, boulder: 0.12 } },
      { id: 'seams', what: 'boulder', how: 'seam', throws: 30 },
      { id: 'details', what: 'crystals', how: 'sides' },
      { id: 'validate', what: 'path', how: 'voxel', voxel: 0.5, retries: 6 },
    ],
    formations: {},
    result: { masses: '90–115', medianLength: '—', over10H: '—', LT: '—', bigRibs: '2–4', reachBottom: '10 из 10 (островов 9–16, обойдено прыжками 57–100 %)', ms: '280–880' },
    differs: ['лавы видно больше, чем в Caldera (там 2–6 %): острова реже', 'острова 3–5,5 H, в Caldera 15–23 H', 'нет огня и столбов-шпилей над лавой'],
    pics: ['img/variant-kaldera.jpg'], src: ['scr:kaldera-01', 'render:caldera-krupno', 'render:kiln-krupno'],
  },
  alpy: {
    chamber: 'shaft', name: 'Альпы: груда глыб с «каминами»', status: 'проба', date: '2026-11-29',
    decision: 'Андрюха выбрал «Альпы, Mesa, Тропики» после сравнения с Kiln',
    idea: 'Ствол забит огромными глыбами, вбитыми друг в друга; у каждой второй глыбы сосед через щель 1–2 H. Снег только на плоских верхах.',
    palette: 'alpine', cracks: false, maxThick: 6,
    stages: [
      { id: 'landings', what: 'shelf', how: 'underRoute' },
      { id: 'blocks', what: 'block', how: 'wallRay+pair', throws: 80, pairChance: 0.6 },
      { id: 'masses', what: 'mix', how: 'axisLine', throws: 30, mix: { shelf: 0.4, rib: 0.3, boulder: 0.3 } },
      { id: 'seams', what: 'boulder', how: 'seam', throws: 40 },
      { id: 'details', what: 'crystals', how: 'sides' },
      { id: 'validate', what: 'path', how: 'voxel', voxel: 0.5, retries: 6 },
    ],
    formations: { boulder: { glow: null } },
    result: { masses: '80–93', medianLength: '4,2–4,9 H', over10H: '0–7', LT: '1,6–1,9 (один сид 2,8)', bigRibs: '—', reachBottom: '9 из 10', ms: '380–2750' },
    differs: ['глыбы 6–11 H, а в Альпах 10–20 H: ствол тесный', 'снег только цветом верха, без сугробов', 'один сид из 10 не проходится до дна за 6 попыток'],
    pics: ['img/variant-alpy.jpg'], src: ['glb.alpine', 'scr:alpy-glyby-01', 'scr:alpy-glyby-06', 'scr:alpy-sneg-01'],
  },
  mesa: {
    chamber: 'shaft', name: 'Mesa: стена-чешуя со слоями', status: 'проба', date: '2026-11-29',
    decision: 'Андрюха выбрал «Альпы, Mesa, Тропики» после сравнения с Kiln',
    idea: 'Стена ствола целиком покрыта блоками внахлёст (сетка рядов по высоте), блоки торчат на 1–2,5 H; слоистый персиковый камень; столбы с головой.',
    palette: 'mesa', cracks: false, strata: true, maxThick: 4.5,
    stages: [
      { id: 'landings', what: 'shelf', how: 'underRoute' },
      { id: 'scales', what: 'scale', how: 'wallGrid', rowStep: [2.4, 3.6], colStep: [3.5, 5.5], stickOut: [1, 2.5] },
      { id: 'pillars', what: 'pillar', how: 'deck', count: [2, 3] },
      { id: 'masses', what: 'mix', how: 'axisLine', throws: 25, mix: { shelf: 0.6, scale: 0.4 } },
      { id: 'seams', what: 'boulder', how: 'seam', throws: 25 },
      { id: 'details', what: 'crystals', how: 'sides' },
      { id: 'validate', what: 'path', how: 'voxel', voxel: 0.5, retries: 6 },
    ],
    formations: { boulder: { glow: null }, scale: { orient: { flat: 0.7, steep: 0.3 }, tilt: { v: [0, 8], src: ['render:mesa-stena-krupno'], conf: 'tune' } } },
    result: { masses: '186–206', medianLength: '4,9–5,3 H', over10H: '12–25', LT: '1,6–1,7', bigRibs: '—', reachBottom: '10 из 10', ms: '930–3720' },
    differs: ['блоки мельче стены Mesa (≈ 40 H): ствол 40 H', 'плашмя 65–73 %, на ребре почти нет', 'самый медленный вариант, до 3,7 с'],
    pics: ['img/variant-mesa.jpg'], src: ['glb.mesa', 'render:mesa-stena-krupno', 'scr:mesa-perehod-01', 'scr:mesa-perehod-02'],
  },
  tropiki: {
    chamber: 'shaft', name: 'Тропики: стоячие глыбы под навесом', status: 'проба', date: '2026-11-29',
    decision: 'Андрюха выбрал «Альпы, Mesa, Тропики» после сравнения с Kiln',
    idea: 'Наверху 1–2 огромных навеса, ниже стоячие глыбы торчком (≈82°) у стены и плотная мелочь между ними; верх в траве.',
    palette: 'tropic', cracks: false, maxThick: 6,
    stages: [
      { id: 'canopy', what: 'overhang', how: 'wallRay', count: [1, 2], size: [10, 14] },
      { id: 'landings', what: 'shelf', how: 'underRoute' },
      { id: 'columns', what: 'column', how: 'wallStand', throws: 70 },
      { id: 'masses', what: 'mix', how: 'axisLine', throws: 70, mix: { boulder: 0.55, shelf: 0.3, scale: 0.15 } },
      { id: 'seams', what: 'boulder', how: 'seam', throws: 50 },
      { id: 'details', what: 'crystals', how: 'sides' },
      { id: 'validate', what: 'path', how: 'voxel', voxel: 0.5, retries: 6 },
    ],
    formations: { boulder: { glow: null, size: { v: [1, 2.6], dist: 'logn' } }, shelf: { size: { v: [2.5, 5], dist: 'logn' } } },
    result: { masses: '96–119', medianLength: '4,6–5,1 H', over10H: '4–13', LT: '1,5–1,6', bigRibs: '—', reachBottom: '10 из 10', ms: '575–2750' },
    differs: ['нет лиан-мостов и деревьев на верхах', 'навес один-два и не всегда над путём', 'стоячих глыб больше, чем в Тропиках: 66–88 % на ребре'],
    pics: ['img/variant-tropiki.jpg'], src: ['study:Tropics', 'scr:tropiki-01', 'scr:tropiki-05', 'scr:tropiki-09', 'render:tropics-roots-sboku'],
  },
  kiln: {
    chamber: 'shaft', name: 'Ствол как The Kiln', status: 'выбран', date: '2026-11-29',
    decision: 'Андрюха: «Да хотелось бы как на скриншоте в пик», затем «сохрани как один из вариантов»',
    idea: 'Скелет из 2–5 больших рёбер, верх ребра — площадка пути; глыбы толстые и их немного; светящиеся трещины и раскалённые валуны.',
    palette: 'kiln', cracks: true, maxThick: 4.5, stages: null, formations: {},
    result: { masses: '102–131', medianLength: '3,8–4,5 H', over10H: '4–14', LT: '2,2–2,7', bigRibs: '2–5', reachBottom: '10 из 10', ms: '280–1100' },
    differs: ['рёбра короче, ствол 40 H', 'ребро под 38° встаёт редко', 'нет столба-сердцевины: середина пустая, чтобы видно вниз'],
    pics: ['img/kiln-bylo-stalo.jpg', 'img/kiln-stvol-razrez.jpg'], src: ['render:kiln-krupno', 'scr:kiln-01', 'scr:kiln-02', 'study:Kiln 5 рёбер'],
  },
  rossyp: {
    chamber: 'shaft', name: 'Россыпь плит (первый кодекс)', status: 'запасной', date: '2026-11-29',
    decision: 'первая сборка по кодексу; после сравнения с PEAK заменена вариантом kiln',
    idea: 'Много средних тонких плит, без больших рёбер; ступени плотно, ствол читается как россыпь.',
    palette: 'frost', cracks: false, maxThick: 2.2,
    stages: [
      { id: 'landings', what: 'shelf', how: 'underRoute' },
      { id: 'pillars', what: 'pillar', how: 'deck', count: [1, 2] },
      { id: 'masses', what: 'mix', how: 'axisLine', throws: 240, mix: { shelf: 0.34, rib: 0.22, cluster: 0.18, scale: 0.12, overhang: 0.06, boulder: 0.08 } },
      { id: 'seams', what: 'boulder', how: 'seam', throws: 60 },
      { id: 'details', what: 'crystals', how: 'sides' },
      { id: 'validate', what: 'path', how: 'voxel', voxel: 0.5, retries: 6 },
    ],
    formations: {
      shelf: { aspect: { WL: [0.45, 0.85], TL: [0.14, 0.4] }, chip: [0.1, 0.35], size: { v: [3, 7], dist: 'logn' } },
      rib: { aspect: { WL: [0.3, 0.6], TL: [0.12, 0.3] } },
      scale: { sides: [4, 6], aspect: { WL: [0.6, 1.0], TL: [0.4, 0.8] }, taper: [0.85, 1.0], chip: [0.05, 0.2], size: { v: [3, 8], dist: 'logn' } },
      overhang: { aspect: { WL: [0.5, 0.9], TL: [0.15, 0.3] }, size: { v: [4, 8], dist: 'logn' } },
      boulder: { size: { v: [1, 3], dist: 'logn' }, glow: null },
      cluster: { parts: [2, 4] },
    },
    result: { masses: '260–320', medianLength: '3,4–4,0 H', over10H: '0–4', LT: '3,1–3,6', bigRibs: '0–1', reachBottom: '10 из 10', ms: '330–930' },
    differs: ['масс в 4–5 раз больше, чем в Kiln, и они вдвое мельче', 'камни тонкие, читаются как плиты', 'нет скелета из больших рёбер'],
    pics: ['img/sravnenie-kiln-sboku.jpg'], src: ['exp', 'glb.alpine', 'glb.mesa'],
  },
};

// формации с поправками варианта (поля варианта заменяют поля формации)
// ---------------------------------------------------------------------------
// 9. Слитный рельеф (fused.js): земля, стены и глыбы — одно поле, без швов.
// Андрюха 29.11: «в пик глыбы вырастают прямо из геометрии земли… глыбы на глыбе, с проходами между».
// Размеры здесь в метрах.
export const FUSED = {
  cave: {
    half: { v: [36, 17, 21], unit: 'м', src: ['bezdna'], conf: 'tune', note: 'полуразмеры куска пещеры X, Y, Z' },
    wallAmp: { v: 6, unit: 'м', src: ['scr'], conf: 'tune', note: 'стены и свод выпирают и уходят — нет ровной стены' },
    wallLen: { v: 14, unit: 'м', src: ['scr'], conf: 'tune' },
  },
  floor: {
    base: { v: 1.5, unit: 'м', src: ['bezdna'], conf: 'tune' },
    amp: { v: 3.5, unit: 'м', src: ['scr:alpy'], conf: 'tune', note: 'крупные бугры пола: земля не плоская' },
    len: { v: 20, unit: 'м', src: ['scr'], conf: 'tune' },
  },
  warp: { amp: { v: 1.0, unit: 'м', src: ['bezdna'], conf: 'tune', note: 'общий изгиб пространства, убирает прямые линии' }, len: { v: 16, unit: 'м', src: ['bezdna'], conf: 'tune' } },
  blend: {
    floor: { v: 2.6, unit: 'м', src: ['scr'], conf: 'tune', note: 'ширина мягкого шва глыба—земля: глыба «вырастает»' },
    rock: { v: 1.3, unit: 'м', src: ['scr'], conf: 'tune', note: 'шов глыба—глыба' },
  },
  boulder: {
    aspectX: { v: [0.85, 1.25], src: ['glb.alpine'], conf: 'derived' },
    aspectZ: { v: [0.7, 1.05], src: ['glb.alpine'], conf: 'derived' },
    aspectY: { v: [0.6, 0.95], src: ['glb.alpine'], conf: 'derived', note: 'глыбы ниже, чем шире' },
    topCut: { v: [0.7, 0.95], src: ['scr'], conf: 'tune', note: 'срезанный верх: площадка, на которой стоят' },
    tilt: { v: 14, unit: '°', src: ['scr'], conf: 'tune' },
    cuts: { v: [3, 6], src: ['scr'], conf: 'tune', note: 'сколы — широкие плоские грани' },
    cutDepth: { v: [0.68, 0.86], src: ['scr'], conf: 'tune', note: 'доля радиуса, где срезает скол' },
    lump: { v: 0.15, src: ['scr'], conf: 'tune', note: 'комковатость: доля меньшего радиуса' },
  },
  giant: {
    count: { v: [36, 46], src: ['bezdna'], conf: 'tune', note: 'плотно: глыбы и есть земля, пол виден только в проходах' },
    size: { v: [5, 11.5], unit: 'м', src: ['scr:alpy'], conf: 'tune', note: 'радиус: глыбы 12–26 м в поперечнике' },
    cluster: { v: 0.8, src: ['glb.alpine'], conf: 'tune', note: 'доля глыб, что ставятся вплотную к соседке' },
    fuseShare: { v: 0.55, src: ['glb.alpine:70–82 % внутри соседа'], conf: 'derived', note: 'из них срастаются; остальные оставляют проход' },
    sink: { v: [0.1, 0.3], src: ['glb.alpine'], conf: 'tune', note: 'доля высоты в земле' },
  },
  wallBoulder: { count: { v: [9, 13], src: ['bezdna'], conf: 'tune' }, size: { v: [5, 10], unit: 'м', src: ['scr'], conf: 'tune' }, out: { v: [0.2, 0.5], src: ['scr'], conf: 'tune', note: 'насколько выходит из стены' } },
  stack: {
    chance: { v: 0.85, src: ['glb.alpine:70–82 % внутри соседа'], conf: 'derived', note: '«глыба на глыбе»' },
    count: { v: [1, 3], src: ['scr'], conf: 'tune' },
    size: { v: [0.4, 0.75], src: ['scr'], conf: 'tune', note: 'доля размера родителя' },
    sink: { v: [0.2, 0.4], src: ['glb.alpine'], conf: 'tune' },
  },
  rubble: { count: { v: [30, 45], src: ['bezdna'], conf: 'tune' }, size: { v: [1, 2.6], unit: 'м', src: ['scr'], conf: 'tune' }, sink: { v: [0.35, 0.6], src: ['scr'], conf: 'tune' } },
  passage: {
    min: { v: 2.8, unit: 'м', src: ['study'], conf: 'derived', note: 'между соседями либо проход не уже этого, либо они срастаются' },
    fuseDepth: { v: 1.5, unit: 'м', src: ['bezdna'], conf: 'tune', note: 'насколько глыбы заходят друг в друга, чтобы считаться сросшимися' },
    fuseMax: { v: 0.45, src: ['glb.alpine'], conf: 'tune', note: 'но не глубже этой доли меньшего радиуса — иначе две глыбы сливаются в одну каплю' },
  },
  // Формы слитного рельефа по скриншотам PEAK 29.11 (второй набор, skrinshoty/). Все — части одного поля, сливаются с землёй.
  shapes: {
    mushroom: { name: 'Столб-гриб', text: 'Узкая талия, широкая шапка; стоят в лаве и над пустотой. По шапке ходят, под ней прячутся.',
      height: { v: [7, 14], unit: 'м', src: ['scr:kiln-stolby-griby-01', 'scr:kiln-stolby-griby-02'], conf: 'tune' },
      stem: { v: [1.8, 3.2], unit: 'м', src: ['scr:kiln-stolby-griby-01'], conf: 'tune', note: 'радиус ножки' },
      waist: { v: [0.55, 0.75], src: ['scr:kiln-stolby-griby-02'], conf: 'tune', note: 'талия — доля радиуса ножки' },
      cap: { v: [1.8, 2.6], src: ['scr:kiln-stolby-griby-01'], conf: 'tune', note: 'шапка шире ножки во столько раз' } },
    spire: { name: 'Шпиль', text: 'Высокий острый столб из нескольких глыб, сужается вверх; ориентир издалека.',
      height: { v: [16, 26], unit: 'м', src: ['scr:kiln-stolby-griby-01', 'scr:kaldera-stena-sverhu'], conf: 'tune' },
      base: { v: [3.5, 5.5], unit: 'м', src: ['scr:kiln-stolby-griby-01'], conf: 'tune' }, chunks: { v: [3, 5], src: ['scr'], conf: 'tune' } },
    cornice: { name: 'Карниз', text: 'Глыба торчит из стены вбок с плоским низом; сверху — площадка, снизу — укрытие.',
      reach: { v: [6, 10], unit: 'м', src: ['scr:alpy-karniz-snizu', 'scr:alpy-navisanie-granyami', 'scr:alpy-vystup-nad-propastyu'], conf: 'tune', note: 'насколько выходит из стены' },
      height: { v: [4, 9], unit: 'м', src: ['scr:alpy-karniz-snizu'], conf: 'tune', note: 'низ карниза над землёй' } },
    arch: { name: 'Арка', text: 'Две опоры и перемычка, слиты в одно; под ней проход.',
      span: { v: [5, 9], unit: 'м', src: ['scr:alpy-peshchera-pod-glyboy', 'scr:alpy-ledyanaya-peshchera'], conf: 'tune' },
      clear: { v: [3, 6], unit: 'м', src: ['scr:alpy-peshchera-pod-glyboy'], conf: 'tune', note: 'высота прохода' } },
    canyon: { name: 'Каньон с нависанием', text: 'Узкая щель между слоистыми стенами; стены наклонены внутрь, наверху почти смыкаются.',
      width: { v: [3, 5], unit: 'м', src: ['scr:mesa-kanyon-schel'], conf: 'tune', note: 'внизу' },
      lean: { v: [0.12, 0.22], src: ['scr:mesa-kanyon-schel'], conf: 'tune', note: 'наклон стены внутрь, м на м высоты' },
      layer: { v: [1.2, 2.4], unit: 'м', src: ['scr:mesa-kanyon-schel'], conf: 'tune', note: 'толщина слоя-плиты' } },
    heap: { name: 'Округлая груда', text: 'Куча гладких глыб, меньшие сверху; между ними щели и лазы.',
      count: { v: [6, 10], src: ['scr:alpy-gruda-sneg', 'scr:alpy-glyba-i-el'], conf: 'tune' }, size: { v: [2.5, 6], unit: 'м', src: ['scr:alpy-gruda-sneg'], conf: 'tune' } },
    faceted: { name: 'Гранёная глыба', text: 'Крупные плоские грани и резкие рёбра, как обтёсанный камень.',
      cuts: { v: [7, 10], src: ['scr:alpy-granenaya-glyba', 'scr:alpy-navisanie-granyami'], conf: 'tune' },
      cutDepth: { v: [0.5, 0.75], src: ['scr:alpy-granenaya-glyba'], conf: 'tune' }, edge: { v: 0.03, src: ['scr:alpy-granenaya-glyba'], conf: 'tune', note: 'скругление ребра, доля радиуса' } },
  },
  mesh: { cell: { v: 0.6, unit: 'м', src: ['bezdna'], conf: 'tune', note: 'шаг сетки макета; в игре 1–1,5 м (mines.js CS)' } },
};

// ---------------------------------------------------------------------------
// 10. План пещеры (cave.js): линии на разной высоте и узлы-задачи. Андрюха 29.11: завалы, лазы, щели вниз,
// окна наверху в другую линию, яма с красным облаком без дна; без лестниц и подпорок — только камень.
export const CAVE = {
  area: { x: { v: [-70, 40], unit: 'м', src: ['bezdna'], conf: 'tune', note: 'от входа до края ямы' } },
  lines: {
    count: { v: [2, 3], src: ['bezdna:решение 29.11'], conf: 'tune', note: '2–3 линии пещеры' },
    top: { v: 12, unit: 'м', src: ['bezdna'], conf: 'tune' },
    drop: { v: [13, 17], unit: 'м', src: ['bezdna'], conf: 'tune', note: 'насколько следующая линия ниже' },
    gap: { v: [24, 30], unit: 'м', src: ['bezdna'], conf: 'tune', note: 'между осями линий в плане' },
    wander: { v: 6, unit: 'м', src: ['bezdna'], conf: 'tune', note: 'изгиб линии в стороны' },
    hw: { v: [5.5, 7.5], unit: 'м', src: ['study'], conf: 'tune', note: 'полуширина хода' },
    hh: { v: [5.5, 7], unit: 'м', src: ['study'], conf: 'tune' },
  },
  links: { spacing: { v: 16, unit: 'м', src: ['bezdna'], conf: 'tune', note: 'между узлами вдоль x' }, extra: { v: 0.5, src: ['bezdna'], conf: 'tune', note: 'шанс третьей связи между парой линий' } },
  crack: { hw: { v: [1.6, 2.2], unit: 'м', src: ['scr:mesa-kanyon-schel'], conf: 'tune', note: 'щель шириной 3,2–4,4 м' }, step: { v: [1.3, 1.7], unit: 'м', src: ['bezdna:player.js MANTLE'], conf: 'derived', note: 'уступ — не выше подтягивания 1,9 м' } },
  window: { height: { v: [5, 7], unit: 'м', src: ['bezdna:решение 29.11'], conf: 'tune', note: 'окно над полом нижней линии; под ним ступени-глыбы по 1,6 м' } },
  choke: { count: { v: [1, 2], src: ['bezdna:решение 29.11'], conf: 'tune' }, gap: { v: [2.5, 3], unit: 'м', src: ['bezdna:player.js'], conf: 'tune', note: 'лаз под глыбой; присяда нет, поэтому с запасом над ростом 1,6 м' } },
  pit: {
    x: { v: [54, 62], unit: 'м', src: ['bezdna'], conf: 'tune' }, rx: { v: [16, 20], unit: 'м', src: ['bezdna'], conf: 'tune' }, rz: { v: [24, 30], unit: 'м', src: ['bezdna'], conf: 'tune' },
    cloudBelow: { v: 14, unit: 'м', src: ['bezdna:решение 29.11'], conf: 'tune', note: 'облако ниже пола нижней линии; дна нет' },
    farWindows: { v: [3, 5], src: ['bezdna:решение 29.11'], conf: 'tune', note: 'окна на дальней стене, туда не попасть' },
    pillars: { v: [2, 4], src: ['scr:kiln-stolby-griby-01', 'scr:kiln-stolby-griby-02'], conf: 'tune', note: 'грибы и шпили растут из облака' },
  },
  fill: {
    step: { v: [5, 9], unit: 'м', src: ['bezdna'], conf: 'tune', note: 'шаг глыб вдоль хода' },
    size: { v: [2.8, 6.2], unit: 'м', src: ['bezdna'], conf: 'tune' },
    arch: { v: 0.08, src: ['scr:alpy-peshchera-pod-glyboy'], conf: 'tune', note: 'доля мест, где поперёк хода — перемычка-арка' },
    cornice: { v: 0.12, src: ['scr:alpy-karniz-snizu'], conf: 'tune', note: 'доля карнизов из стены' },
    faceted: { v: 0.25, src: ['scr:alpy-granenaya-glyba'], conf: 'tune', note: 'доля гранёных глыб' },
  },
  wall: { amp: { v: 2.6, unit: 'м', src: ['bezdna'], conf: 'tune' }, len: { v: 9, unit: 'м', src: ['bezdna'], conf: 'tune' } },
};

export function formationsFor(variant) {
  const over = (variant && variant.formations) || {}, out = {};
  for (const [id, F] of Object.entries(FORMATIONS)) out[id] = over[id] ? { ...F, ...over[id] } : F;
  return out;
}

export const CODEX = { SOURCES, HERO, LAWS, FORMATIONS, LOOK, CHAMBERS, VALIDATE, VARIANTS, FUSED, CAVE };
