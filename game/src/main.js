import { SWING } from './swing.js';
import { createTitleStage } from './title-stage.js';
import * as THREE from '../vendor/three.min.js';
import { U, setStyle, loadTerrainTextures, LITE, GLOW_N } from './shaders.js';
setStyle('day');
import { buildCamp } from './camp.js';
import { W, SOURCES, buildTerrain, bakeShadows, heightAt, waterAt, terrainAt, rockMat, TUNNELS, tunLocal, GROT_W, GROT_H, setUwSpace } from './terrain.js';
import { buildFlora, buildGrass, updateFloraDist, propMaterial } from './flora.js';
import { buildSky, buildClouds, buildMist, buildMotes, buildShafts } from './atmosphere.js';
import { buildRuins } from './ruins.js';
import { buildStacks, STACKS } from './stacks.js';
import { buildWater, planWater, prepareWallWaterfall } from './waterfall.js';
import { Player, SKIN_COLORS, CATCH } from './player.js';
import { buildHands } from './fphands.js';
import { firstDraw } from './first-draw.js';
import { Input } from './input.js';
import { Inventory, bindInventoryUI, HOT, durability, withIcons, ITEMS, onTap } from './inventory.js';
import { clearWay, groundAt, solidAt } from './solids.js';
import { DROP_MS } from './storage.js';
import { Woodcutter } from './chop.js';
import { Bombs } from './bomb.js';
import { Rivals } from './pvp.js';
import { World, RULES } from './world.js';
import { Settlement } from './npc.js';
import { Pickups } from './pickups.js';
import { Workshop } from './workshop-ui.js';
import { Salvage } from './salvage.js';
import { raidFirst, Hold, openable, ringPlace } from './hold.js';
import { cottonGeo } from './cotton.js';
import { buildIron, ironGeo, planIronHills } from './iron.js';
import { Survival } from './survival.js';
import { CampView } from './camp-view.js';
import { CampUI } from './camp-ui.js';
import { Crafting } from './craft.js';
import { Miner } from './mine.js';
import { Chests } from './chest.js';
import { planDeep, Deep, deepRocks } from './deep.js';
import { Jellies } from './jelly.js';
import { Spiders } from './spiders.js';
import { Beasts } from './beasts.js';
import { Vitals, FOOD, HP } from './vitals.js';
import { buildDescent, waterDebris, clearShaftDebris, clearWallStones } from './descent.js';
import { buildTunnels, TUN_LIGHTS } from './tunnels.js';
import { buildMines, MINE_LIGHTS, inDeadlyFog, caveTick, caveCull, caveSlick, caveProgress } from './cave.js';
import { startDepths } from './depths.js';
import { Expedition } from './expedition.js';
import { plantValley } from './valley-trees.js';
import { BARRELS, CAMPS, TEMPLE_FLOOR } from './valley-plan.js';
import { ruinSites } from './ruins-plan.js';
import { inRift } from './minegen/rift.js';
import { Lift } from './lift.js';
import * as LIFT from './lift-plan.js';
import * as CRYPT from './crypt-plan.js';
import { UW, BEAM_R, inBeam, uwSpace, uwGround, lakeLevel, uwTick, uwInside, UW_FALL_Y, VALLEY_LAYER, valleyGrassMap } from './underworld.js';
import { buildVines } from './vines.js';
import { buildBridges } from './scale.js';
import { buildSpores, buildMoths } from './life.js';
//#личное
import { initCreative } from './editor.js';
//#конец
import { initOuter, updateOuter, outerStats } from './outer.js';
import { Starter } from './starter.js';
import { Base } from './base.js';
import { Coop } from './net.js';
import { RemotePlayers } from './remote.js';
import { StrikeFx } from './strike-fx.js';
import { wearCode } from './armor.js';
import { GameMap, levelOf, LEVELS } from './map.js';
import { Footsteps } from './footsteps.js';
import { settleOnce, outOfRock } from './build/resettle.js';
import { ServerList, copyText, worldStorage, currentServer, openServer, wipeServer, takeEnter } from './servers.js';
import { bindAbout } from './about.js';
import { NAMES, PLAY } from './edition.js';
import { UpdateNotice } from './updated.js';
import { LagLog, DRAW } from './lag-log.js';
import { GpuWatch, probe, probeText } from './gpu-probe.js';
import { FrameWeight } from './frame-weight.js';
import { PerfPanel } from './perf-panel.js';
import { Bench, BenchBook, compare, line } from './bench.js';
import { FRAME_MAX } from './limits.js';
import { InstanceCull } from './instance-cull.js';
import { Bots, TRAITS } from './bots/bots.js';
import { Duel } from './bots/fight.js';
import { Shover } from './shove.js';
import { Crossbow } from './crossbow.js';
import { Fires } from './fire.js';
import { Zapper } from './zapper.js';
import { FireArms } from './fire-arms.js';
import { Spyglass } from './spyglass.js';
import { Fishing, TIP } from './fishing.js';
import { initSound, setVolume, setTitleMusic, updateSound, setSoundOn, soundOn, sfx, soundState } from './sound.js';

const $ = (id) => document.getElementById(id);
const canvas = $('game');
const isMobile = matchMedia('(pointer: coarse)').matches;
const pending = new Map(), written = new Map();
let bombs, bow, fires, arms, zapper, rivals = null, expedition, salvage, workshop, survival, campView, campUI, gameMap;
const footsteps = new Footsteps();
// Подвижные объекты путешествуют вместе с героем между слоями.
const travelers = new THREE.Group(), L_TRAVELERS = 4;
let saveT = 0, lag = null, gpuWatch = null;
function flushStore() {
  clearTimeout(saveT); saveT = 0;
  const t0 = performance.now();
  // то же самое второй раз на диск не пишем (здоровье и место сохраняются каждые несколько секунд)
  for (const [k, v] of pending) { if (written.get(k) === v) continue; try { LS.setItem(k, v); written.set(k, v); } catch (_) { /* без сохранения */ } }
  pending.clear();
  lag?.add('запись сохранения', performance.now() - t0);
}
addEventListener('visibilitychange', () => { if (document.hidden) flushStore(); });
addEventListener('pagehide', flushStore);
// ?as=имя — отдельное сохранение в этой вкладке (проверка игры вместе в двух вкладках одного браузера)
// до первых записей в память: так видно, играли ли здесь раньше
const notice = window.BezdnaApp ? new UpdateNotice(localStorage, window.BezdnaApp.version()) : null;
const NS = new URLSearchParams(location.search).get('as');
// сервер с ботами — тоже отдельное сохранение (servers.js); в гостях у друга свой сервер не открываем
const JOIN_KEY = 'bezdna.join'; // адрес хозяина: гость перезапускает игру уже в его мире
const server = sessionStorage.getItem(JOIN_KEY) ? null : currentServer(localStorage, NS);
let wiped = !!server && openServer(localStorage, NS, server);
const LS = worldStorage(localStorage, NS, server?.id);
let strikes = null;   // следы от ударов и вспышки попаданий
let bots = null, botsView = null, duel = null, shover = null;
const store = {
  get(k, d) { if (pending.has(k)) return pending.get(k); try { return LS.getItem(k) ?? d; } catch (_) { return d; } },
  // Запись откладываем и объединяем: на Android запись в память — синхронная запись на диск,
  // и делать её на каждое бревно значило ловить рывки посреди игры. Пишем раз в ~1.5 с
  // и сразу — когда приложение сворачивают.
  set(k, v) { pending.set(k, v); if (!saveT) saveT = setTimeout(flushStore, 1500); },
  flush: () => flushStore(),
  del(k) { pending.delete(k); written.delete(k); try { LS.removeItem(k); } catch (_) { /* нечего стирать */ } },
};

// игра вместе по Wi-Fi (net.js): хозяин, гости и их герои
const coop = new Coop(store);
let remote = null, guestWelcome = null;
function myId() {
  let me = store.get('bezdna.me', '');
  if (!me) { me = 'p' + Math.random().toString(36).slice(2, 10); store.set('bezdna.me', me); }
  return me;
}

const extras = []; // украшения, которые в режиме «Низкое» выключаем (лианы, частицы, мотыльки)
let caveBg = 0, sky;
let fishing;
const _rodTip = new THREE.Vector3();
let base, vitals, vines, spores, deep, jelly, spiders, beasts, lift, deepPlan, hands, renderer, scene, camera, player, input, grass, motes, clouds, inv, falls, wood, world, town, picks, berries, cotton, craft, mine, chest, starter;
const scope = new Spyglass();
let baseFov = 62, scopeBack = false;
let yaw = Math.PI / 2, pitch = 0.2, camZoom = 6.5, camCur = 6.5, firstPerson = false;
let running = false, fade = 0, falling = false, creative = { on: false, toggle() {} };
const camPos = new THREE.Vector3(), target = new THREE.Vector3(), camSm = new THREE.Vector3(), _cs = new THREE.Vector3();
// Сглаживаем положение камеры относительно героя, а не в мире. В мире фильтр отставал на скорость падения
// (на 40+ м/с — больше 2 м), срабатывал «прыжок к цели», и камеру дёргало туда-сюда каждый кадр.
const camRel = new THREE.Vector3();
let camSmDt = -1, camHold = 6.5, camHoldT = 0, camLift = 0, camLiftGoal = 0, camLiftT = 0;

// ---- качество: держим плавность, а не разрешение ----
const Q = {
  mode: store.get('bezdna.q', 'auto'), // auto | low | high
  maxPR: 1, scale: 1, t: 0, n: 0, density: 1,
  ceil: 1, good: 0, upT: -1e9, clock: 0,
};
function applyRes() {
  // Холст пересоздаём одним разом и только если размер правда другой: каждый раз видеокарта заново выделяет память
  const pr = Q.maxPR * Q.scale, size = innerWidth + 'x' + innerHeight + '@' + pr;
  if (size !== Q.size) { Q.size = size; renderer.setDrawingBufferSize(innerWidth, innerHeight, pr); lag?.note('сменилась чёткость картинки'); }
  if (spores) spores.uniforms.uPx.value = renderer.getPixelRatio() * innerHeight / 700;
  if (motes) motes.uniforms.uPx.value = falls.uniforms.uPx.value = player.halo.uniforms.uPx.value = renderer.getPixelRatio() * innerHeight / 700;
}
function setQuality(mode) {
  Q.mode = mode; store.set('bezdna.q', mode);
  const dpr = Math.min(devicePixelRatio || 1, 3);
  Q.maxPR = mode === 'low' ? Math.min(dpr, 1) : mode === 'high' ? Math.min(dpr, 2) : Math.min(dpr, 1.5);
  Q.scale = 1; Q.ceil = 1; Q.dceil = 1; Q.good = 0;
  Q.density = mode === 'low' ? 0.45 : 1;
  if (grass) grass.setDensity(Q.density);
  // «Низкое»: без лиан, спор, мотыльков и подсветки от кристаллов — самый лёгкий кадр
  for (const o of extras) o.visible = mode !== 'low';
  if (mode === 'low') { U.uGlowB.value.set(0, -1e4, 0, 0); for (const c of U.uGlowC.value) c.setRGB(0, 0, 0); }
  applyRes();
  document.querySelectorAll('[data-q]').forEach((b) => b.classList.toggle('on', b.dataset.q === mode));
}
// Цель — ровные 60 кадров. Судим по среднему за секунду, а не по отдельным кадрам:
// одна заминка (сборка мусора, подгрузка) не должна срезать качество.
// Не тянем стабильно — снижаем густоту травы, потом разрешение. Поднимаем осторожно:
// только после 6 с запаса, а уровень, который уже «не потянул», запоминаем и больше не трогаем.
function lower(min) {
  Q.ceil = Math.max(0.55, Math.min(Q.ceil, Q.scale - 0.05));
  Q.scale = Math.max(min, Q.scale - 0.1); applyRes();
}
// Игру свернули, сняли экран, повернули телефон: первые секунды после этого рваные не из-за сцены.
// По ним качество не судим, а то, что «не потянули» раньше, пробуем заново.
function calmQuality() {
  Q.rest = 4000; Q.t = Q.n = Q.good = 0; Q.bad = false; Q.ceil = Q.dceil = 1;
  if (Q.fr) Q.fr.length = 0;
}
addEventListener('visibilitychange', () => { if (!document.hidden) calmQuality(); });
function adaptQuality(dtMs) {
  if (Q.rest > 0) { Q.rest -= dtMs; return; }
  Q.t += dtMs; Q.n++; Q.clock += dtMs;
  (Q.fr || (Q.fr = [])).push(dtMs);
  if (Q.t < 1000) return;
  // медиана, а не среднее: одиночная заминка (сохранение, сборка мусора) не должна снижать
  // качество — смена разрешения сама по себе даёт рывок
  const f = Q.fr.sort((a, b) => a - b), avg = f[f.length >> 1];
  Q.t = 0; Q.n = 0; Q.fr.length = 0;
  if (Q.mode === 'low') return;
  // «Чёткая»: траву не трогаем, но если кадр стабильно не успевает — чуть снижаем разрешение,
  // не ниже, чем у «Авто» (×0.75 от двойного = полуторное). Раньше «Чёткая» не подстраивалась вовсе,
  // и в тяжёлых местах FPS падал до 30 и ниже.
  const high = Q.mode === 'high';
  if (avg > 19) {
    // снижаем, только если тяжело две секунды подряд
    if (!Q.bad) { Q.bad = true; return; }
    Q.bad = false; Q.good = 0;
    if (high) { if (Q.scale > 0.76) lower(0.75); return; }
    // сначала трава (её вершины — главная нагрузка на телефоне, и меньшее разрешение тут не спасает),
    // потом разрешение, и уже в конце — ещё немного травы
    const thin = (min, step) => { Q.dceil = Math.min(Q.dceil ?? 1, Q.density - 0.1); Q.density = Math.max(min, Q.density - step); grass.setDensity(Q.density); };
    if (Q.density > 0.6) thin(0.6, 0.2);
    else if (Q.scale > 0.66) { lower(0.65); }
    else if (Q.density > 0.35) thin(0.35, 0.15);
    else if (Q.scale > 0.56) { lower(0.55); }
  } else if (avg < 17.4) {
    Q.bad = false;
    Q.good += 1000;
    if (Q.good < 6000) return;
    Q.good = 0;
    if (Q.density < (Q.dceil ?? 1) - 0.01) { Q.density = Math.min(Q.dceil ?? 1, Q.density + 0.15); grass.setDensity(Q.density); }
    else if (Q.scale < Q.ceil - 0.01) { Q.scale = Math.min(Q.ceil, Q.scale + 0.05); Q.upT = Q.clock; applyRes(); }
  } else { Q.good = 0; Q.bad = false; }
}

// экран загрузки: подпись, полоса и проценты
function loadStep(pct, text) {
  if (text) $('loadText').textContent = text;
  $('loadFill').style.width = pct + '%';
  $('loadPct').textContent = Math.round(pct) + '%';
  // даём браузеру нарисовать полосу, прежде чем считать дальше
  return new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
}

// Подписываем всё, что появилось в сцене с прошлого раза: по этим именам панель скорости говорит, что тяжелее
function tag(part) { for (const p of [scene, travelers]) for (const o of p.children) if (o !== travelers) o.userData.part ||= part; }

// Мир строится по шагам, между ними обновляется полоса загрузки
async function build() {
  const t0 = performance.now();
  renderer = new THREE.WebGLRenderer({ canvas, antialias: !isMobile, powerPreference: 'high-performance', stencil: false });
  renderer.info.autoReset = false;
  canvas.addEventListener('webglcontextlost', onLost); canvas.addEventListener('webglcontextlost', () => gpuWatch?.reset());
  canvas.addEventListener('webglcontextrestored', onRestored);
  renderer.setClearColor(0x8c96aa);
  scene = new THREE.Scene();
  scene.matrixWorldAutoUpdate = true;
  camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.2, 1400);

  await loadStep(6, 'Поднимаем горы…');
  buildTerrain(scene, prepareWallWaterfall);
  await loadStep(42, 'Ставим островки над бездной…');
  buildStacks(scene);
  // руины раньше растений: тогда кусты и деревья обходят их плиты и столбы
  const ruins = buildRuins(scene);
  // спуск в бездну: плиты вдоль стенки шахты; после руин (мостовые опоры) и столбов (острова)
  buildDescent(scene);
  buildTunnels(scene);         // два больших туннеля из шахты у дна: арка в стене, ход полого вниз, глыбы по стенам
  await loadStep(44, 'Роем пещеру…');
  tag('горы и провал');
  const background = startDepths(scene);
  const underFrom = scene.children.length;
  console.log('> пещера', JSON.stringify(buildMines(scene, background)));   // пещера после озера: план сразу, поле и сетка — понемногу каждый кадр (caveTick)
  const underObjs = scene.children.slice(underFrom);
  tag('пещера');
  setUwSpace(uwSpace, lakeLevel);
  initOuter(scene);
  // путь воды — до растений: над водопадом и на пути ручья по дну не растут деревья и грибы
  planWater({ waterDebris, clearShaftDebris, clearWallStones });
  await loadStep(48, 'Сажаем лес…');
  tag('горы и провал');
  const flora = buildFlora(scene);
  // глубина: кристаллы, грибы и руда на глыбах ниже −75 м (по глыбам загруженной карты)
  { const t0 = performance.now(); deepPlan = planDeep(flora.boulders, buildMines.world);   // + кристаллы в большой пещере (по её полю)
    console.log('> глубина', Math.round(performance.now() - t0), 'мс', JSON.stringify(Object.fromEntries(Object.entries(deepPlan.lists).map(([k, l]) => [k, l.length]))), JSON.stringify(deepPlan.cave)); }
  flora.boulders.push(...deepRocks(scene, deepPlan, flora.rockGeo, propMaterial()));   // серые камни глубины — обычные валуны под кирку
  // железная руда: в пещерах и на нижних склонах гор (в долине её ставит plantValley)
  { flora.geos.iron = ironGeo(flora.rockGeo);
    const cave = buildIron(scene, deepPlan.iron, flora.geos.iron, flora.rockGeo, propMaterial());
    const hills = buildIron(scene, planIronHills(flora.trees), flora.geos.iron, flora.rockGeo, propMaterial(), 400);
    underObjs.push(...cave.meshes);
    flora.boulders.push(...cave.records, ...hills.records); }
  tag('лес и камни');
  await loadStep(60, 'Разбиваем лагерь…');
  const camp = buildCamp(scene, flora.spawn);
  tag('лагерь');
  await loadStep(66, 'Раскладываем тени…');
  bakeShadows(flora.blobs.concat(camp.blobs, ruins));
  await loadStep(84, 'Пускаем воду…');
  sky = buildSky(scene);
  clouds = buildClouds(scene);
  falls = buildWater(scene);
  buildMist(scene);
  buildShafts(scene);
  tag('вода и небо');
  await loadStep(92, 'Растим траву…');
  grass = buildGrass(scene, isMobile ? 16000 : 30000, LITE);
  tag('трава');
  motes = buildMotes(scene, 220);
  vines = buildVines(scene);   // лианы и корни с краёв глыб в шахте (украшение, без коллизий)
  buildBridges(scene);        // верёвочные мостики между соседними глыбами (по ним можно ходить)
  spores = buildSpores(scene, deepPlan);  // споры у грибов и искры у кристаллов (у каждой частицы своё место)
  extras.push(vines.mesh);
  spores.uniforms.uPx.value = renderer.getPixelRatio() * innerHeight / 700;
  extras.push(buildMoths(scene, deepPlan), spores.userData.pts);   // светящиеся мотыльки — только у больших грибов на дне
  for (const o of extras) o.visible = Q.mode !== 'low';
  setupZones(underObjs);
  motes.points.layers.enable(VALLEY_LAYER);   // золотая пыльца в воздухе долины
  await loadStep(97, 'Будим героя…');

  input = new Input(canvas, { stickEl: $('stick'), knobEl: $('knob'), jumpEl: $('jump'), runEl: $('run'), grabEl: $('grab'), crouchEl: $('crouch'), chopEl: $('chop') });
  scene.add(travelers);
  strikes = new StrikeFx(travelers);
  player = new Player(travelers, flora.spawn, flora.colliders.concat(camp.colliders, deepPlan.colliders));
  hands = buildHands(); // руки от первого лица — своя сцена, рисуется поверх кадра
//#личное
  creative = initCreative({ scene, camera, player, input, hud: $('hud') });
//#конец
  inv = new Inventory(store);
  vitals = new Vitals(store, player);
  vitals.guard = () => inv.guard;   // надетая броня
//#личное
  if (!guestWelcome && store.get('bezdna.admin', '')) setAdmin(true);
//#конец
  bindInventoryUI(inv, { hotEl: $('hot'), bagEl: $('bagCells'), wearEl: $('bagWear'), say: toast, bagBtn: $('bagBtn'), bagPanel: $('bag'), nameEl: $('held'), food: FOOD, eat: (id, slot) => vitals.eat(inv, id, toast, slot), drop: tossItem });
  // общий мир: всё, что игроки меняют (пока — в памяти телефона, потом — на сервере)
  world = new World(store, inv);
  if (guestWelcome) coop.attachGuest(world, guestWelcome); // гость: мир хозяина вместо своего
  // Выбираем места до загрузки срубленных деревьев и построек, чтобы мешок оставался на месте.
  salvage = new Salvage(travelers, player, world, toast);
  wood = new Woodcutter(scene, flora.trees, player, inv, toast, world);
  // облик героя: цвет и пробная броня, выбор запоминается
  const look = { color: +store.get('bezdna.color', SKIN_COLORS[0]) };
  if (!SKIN_COLORS.includes(look.color)) look.color = SKIN_COLORS[0];
  try {
    titleStage = createTitleStage($('titleModel'));
    $('menu').classList.add('interactiveArt');
  } catch (error) {
    console.warn('3D-просмотр героя недоступен', error);
  }
  const applyLook = () => {
    titleStage?.setLook(look);
    player.setLook(look);
    store.set('bezdna.color', look.color);
    document.querySelectorAll('#colors button').forEach((b) => b.classList.toggle('on', +b.dataset.c === look.color));
  };
  SKIN_COLORS.forEach((c) => {
    const b = document.createElement('button');
    b.setAttribute('aria-label', 'Цвет ' + (SKIN_COLORS.indexOf(c) + 1)); b.dataset.c = c; b.style.background = '#' + c.toString(16).padStart(6, '0');
    b.addEventListener('click', () => { look.color = c; applyLook(); });
    $('colors').appendChild(b);
  });
  applyLook();
  // житель лагеря и дом, который он строит
  craft = new Crafting(inv, world, toast);
  tag('украшения');
  town = new Settlement(scene, camp, player, inv, world, toast);
  town.craft = craft;
  tag('лагерь');
  workshop = new Workshop($('workshop'), inv, world, player, { can: (o) => survival.canFold(o), take: (o) => survival.packUp(o) });
  picks = new Pickups(scene, 'pebble', flora.pebbles, flora.rockGeo, player, inv, world, toast);
  berries = new Pickups(scene, 'bush', flora.berryBushes, flora.berryGeo, player, inv, world, toast);
  const cottonShape = cottonGeo();
  cotton = [new Pickups(scene, 'cotton', flora.cotton, cottonShape, player, inv, world, toast)];
  chest = new Chests(scene, STACKS, flora.trees, player, world, toast);
  mine = new Miner(scene, flora.boulders, flora.rockGeo, player, inv, world, toast);
  deep = new Deep(scene, deepPlan, player, inv, world, toast);
  player.slickAt = caveSlick;   // гладкие скаты в пещере (05.12)
  player.slime = deep.puddles;   // лужи слизи от раздавленных грибов — скользкие
  deep.extraLights = [...TUN_LIGHTS, ...MINE_LIGHTS];   // огоньки в туннелях и шахтах
  jelly = new Jellies(scene, player, inv, world, toast);
  jelly.onSting = () => vitals.hurt(HP.sting, 'sting');
  tag('лес и камни');
  // кристальные пауки: гнёзда, одиночки и засады на потолке в пещере после озера
  spiders = new Spiders({ scene, player, inv, world, toast, vitals, deep, bots: () => bots, nests: buildMines.world.plan.nests });
  // животные на лугу и в долине: мясо, кожа и кости (beasts.js)
  beasts = new Beasts({ scene, player, inv, world, toast, vitals, toss: tossItem, bots: () => bots, layer: VALLEY_LAYER });
  tag('звери и пауки');
  // стартовые находки: рюкзаки у останков искателей у озера и в первых ходах, семь вещей и их действия
  starter = new Starter({ scene:travelers, player, inv, store, deep, hands, toast, quality: Q });
  // стройка как в Rust: молоток в руке, детали, улучшение до камня, Сердце лагеря (base.js, build/engine.js)
  base = new Base({ scene, world, player, inv, toast, store, hud: $('hud') });
  base.mesh.layers.enable(VALLEY_LAYER);
  base.onMesh = (n) => n > 2000 && lag?.note('обновилась сетка дома' + (n > 18000 ? ' больше 1 МБ' : ''));   // вершина — 56 байт
  base.ghost.layers.enable(VALLEY_LAYER);
  expedition = new Expedition({scene:travelers,player,inv,world,base,toast,store,travel,wood});
  wood.logs.layers.enable(VALLEY_LAYER); // брёвна с побегов в роще у луча
  survival = new Survival(inv, world);
  expedition.open = openValley;
  expedition.onValley = (grove) => {
    if (settleOnce(world, store)) toast('Скалы у луча изменились: дом в горах переставлен на ровное место рядом');
    tag('вещи');
    const plan = plantValley({ scene, geos: flora.geos, grove, player, wood, mine, busy: [
    [LIFT.X, LIFT.Z, LIFT.RB + 3],
    ...[...expedition.nodes.filter((n) => n.patch), ...expedition.blossoms].map((n) => [n.pos[0], n.pos[2], 1.2]),
    ...[...BARRELS, ...CAMPS].map(([dx, dz]) => [UW.CX + dx, UW.CZ + dz, 4]),
    ...ruinSites().map((s) => [s.x, s.z, 13]),
    ...survival.objects.filter((o) => o.kind !== 'drop').map((o) => [o.x, o.z, 3]),       // спальники и сундуки игрока
    ], covered: (o) => base.covers(o) });
    tag('деревья и камни долины');
    wood.covered = mine.covered = (o) => base.covers(o);   // срубленное под домом не вырастает сквозь пол
    base.reground();
    const field = new Pickups(scene, 'cotton', plan.cotton, cottonShape, player, inv, world, toast);
    field.mesh.layers.set(VALLEY_LAYER);
    cotton.push(field);
    beasts.covered = (o) => base.covers(o);
    beasts.settle('valley');
  };
  bombs = new Bombs({ scene: travelers, player, inv, world, toast, spiders, beasts, bots: () => bots, hurt: (n, by) => rivals ? rivals.harm(n, by) : hurtable() && (vitals.hurt(n, 'bomb'), true) });
  campView = new CampView(travelers, survival, base, player);
  campUI = new CampUI({survival, view:campView, craft, respawn:reviveAt, toast, research:(o) => workshop.open('bench', o)});
  base.craft = craft; // дверь и решётку можно сделать у Сердца лагеря
  // карта как в Rust: вкладки уровней, свои метки и полоска-компас сверху (map.js)
  gameMap = new GameMap({ store, player, base, survival, hud: $('hud'), toast, expedition });
  tag('вещи');
  // «Подъёмник»: луг, станция −240 м, Долина луча (lift.js)
  lift = new Lift({ scene, player, inv, world, survival, campView, expedition, vitals, deep, toast });
  gameMap.train = lift.station.train;
  tag('подъёмник');
  // арбалет: прицел на экране, болты летят вместе с подвижными объектами (crossbow.js)
  const crossEl = $('cross');
  bow = new Crossbow({
    scene: travelers, player, inv, toast, targets: { bots: () => bots, rivals: () => rivals, jelly, spiders, beasts },
    mark: (head) => { crossEl.classList.remove('hit', 'head'); void crossEl.offsetWidth; crossEl.classList.add('hit'); crossEl.classList.toggle('head', !!head); },
    send: (o, v, hot) => coop.shot([o.x, o.y, o.z, v.x, v.y, v.z], hot ? 'fire' : ''),
    flare: (o) => fires.flare(o), ignite: (o) => world.send({ type: 'fire', kind: 'bolt', ...o }),
  });
  // удочка: поплавок, поклёвка, рыба (fishing.js)
  fishing = new Fishing({ scene: travelers, player, inv, toast, toss: tossItem });
  // огонь: пятна на земле и домах (fire.js), огнемёт и молотов (fire-arms.js)
  fires = new Fires({ scene: travelers, camera, player, world, base, spiders, beasts, bots: () => bots, hurt: (n, by) => rivals ? rivals.harm(n, by, 'fire') : hurtable() && vitals.hurt(n, 'fire') });
  arms = new FireArms({ scene: travelers, player, inv, world, toast, fires, targets: () => bow.list(), aim: (c, from) => bow.aim(c, from), mark: bow.mark, send: (o, v, k) => coop.shot([o.x, o.y, o.z, v.x, v.y, v.z], k) });
  // кристальный автомат: очередь пуль (zapper.js)
  zapper = new Zapper({ scene: travelers, player, inv, toast, fires, targets: () => bow.list(), aim: (c, from) => bow.aim(c, from), mark: bow.mark, send: (o, v) => coop.shot([o.x, o.y, o.z, v.x, v.y, v.z], 'slug') });
  coop.onBolt = (b, k) => {
    if (!running) return;
    const o = new THREE.Vector3(b[0], b[1], b[2]), v = new THREE.Vector3(b[3], b[4], b[5]);
    if (k === 'molotov') arms.lob(o, v, false);
    else if (k === 'flame') { const way = Math.min(8, v.length()); if (way > 0.1) fires.jet(o, v.normalize(), way); }
    else if (k === 'slug') zapper.launch(o, v, false);
    else bow.launch(o, v, false, k === 'fire');
  };
  setQuality(Q.mode);
  // системные полоски после скриншота выезжают и прячутся — ждём, пока размер устоится
  addEventListener('resize', () => { clearTimeout(resizeT); resizeT = setTimeout(onResize, 150); });
  onResize();
  console.log(`мир построен за ${Math.round(performance.now() - t0)} мс`);
}

function travel(point, direction, tilt) {
  closeTalk(); toggleCraft(false);
  if (inv.open) { inv.open = false; inv.pick = -1; inv.onChange(); }
  player.safe.fromArray(point);
  player.respawn();
  yaw=direction; pitch=tilt; player.facing=direction-Math.PI;
  camSmDt=-1; camCur=camHold=camZoom;
  camHoldT=camLift=camLiftGoal=camLiftT=0;
  input.release();
  expedition.update(0);
}

let resizeT = 0;
function onResize() {
  if (scene && Q.size && Q.size.split('@')[0] !== innerWidth + 'x' + innerHeight) calmQuality();
  camera.aspect = innerWidth / innerHeight;
  // на вертикальном экране расширяем обзор
  baseFov = camera.aspect < 1 ? 78 : 62;
  camera.fov = scope.fov(baseFov);
  camera.updateProjectionMatrix();
  applyRes();
}

// интерфейс трогаем только когда значение изменилось: каждая запись в DOM — пересчёт стилей
const ui = {};
const el = (id) => ui['#' + id] || (ui['#' + id] = $(id));
// то же, что setText, но эмодзи предметов превращаются в рисунки
function setIcon(id, v) { if (ui[id] !== v) { ui[id] = v; el(id).innerHTML = withIcons(v); } }
function setText(id, v) { if (ui[id] !== v) { ui[id] = v; el(id).textContent = v; } }
function setCls(id, c, on) { const k = id + '.' + c; if (ui[k] !== on) { ui[k] = on; el(id).classList.toggle(c, on); } }
function setCss(id, prop, v) { const k = id + ':' + prop; if (ui[k] !== v) { ui[k] = v; el(id).style[prop] = v; } }

const ZONES = [[14, 'Смотровая площадка'], [-3, 'Луг у края'], [-16, 'Первое кольцо'], [-40, 'Карниз над бездной'], [-1e9, 'Нижний уступ']];
let zoneName = '', zoneT = 0;
function updateHud(dt) {
  const y = player.pos.y;
  setCls('lift', 'show', !lift.fixed && y < -40 && !expedition.inside && !expedition.valley);   // подъёмник работает — кнопки нет, «Застрял» в меню
  setText('lift','↑ Наверх');
  const busy = !!(player.web || player.ride || player.climbing || player.mantle);
  if (el('held').hidden !== busy) el('held').hidden = busy;
  setCls('grab', 'on', !!player.ride || player.climbing);
  setCls('grab', 'ready', !!expedition.vine || player.canGrab);
  const wing = player.gliding ? 'fly' : !creative.on && !falling && player.canGlide() ? 'open' : '';
  setCls('jump', 'wing', !!wing);
  // одна кнопка действия: поговорить, прочитать доску или рубить — смотря что рядом
  const broken = inv.held?.id === 'pickaxe' && !durability(inv.held);
  // с заряженным арбалетом в руках стреляем, а не бьём и не собираем; без болтов — всё как с пустыми руками
  const gun = arms.up ? arms : zapper.up ? zapper : bow, shoot = gun.ready && !creative.on;
  act = player.web ? 'web' : player.gliding ? '' : scope.on ? 'look' : fishing.state && !creative.on ? 'fish' : player.ride || expedition.vine ? 'expedition' : base.act === 'build' ? 'build' : lift.target ? 'lift' : lift.riding ? '' :
    shover?.target && !creative.on ? 'push' : duel?.close && !creative.on && !shoot ? 'fight' : spiders.target && !creative.on && !shoot ? 'spider' : beasts.target && !creative.on && !shoot ? 'beast' : bombs.spot && !creative.on ? 'bomb' : base.act === 'door' && base.exit && !campView.spot && campView.target?.kind !== 'lostpack' ? 'door' : raidFirst(base.raid, campView.target, campView.spot, player.pos, yaw) ? 'raid' : campView.target ? 'camp' : broken && (mine.target || deep.target && deep.need(deep.target)==='pickaxe') ? 'repair' : town.near ? 'talk' : base.act ? base.act : town.nearBoard ? 'board' : town.station ? 'workshop' : salvage.target ? 'salvage' : starter.remTarget ? 'remains' : expedition.icon ? 'expedition' : craft.heldBlueprint() ? 'learn' : chest.target ? 'chest' : shoot ? 'shoot' : fishing.can && !creative.on ? 'fish' : player.drawn === 'spyglass' && player.drawK > 0.9 && !creative.on ? 'look' : jelly.target ? 'hunt' : picks.target ? 'pick' : berries.target ? 'berry' : cotton.some((c) => c.target) ? 'cotton' : spiders.clumps?.target ? 'silk' : wood.target ? 'chop' : base.raid ? 'raid' : mine.target ? 'mine' : deep.target ? 'deep' : starter.useIcon ? 'use' : inv.held && FOOD[inv.held.id] ? 'eat' : duel?.target && !creative.on ? 'fight' : gun.up && !creative.on ? 'shoot' : '';
  setCls('cross', 'on', gun.up && !creative.on && !falling);
  setCls('ammo', 'show', bow.up && bow.both && !creative.on);
  setIcon('ammo', ITEMS[bow.ammo].icon);
  { const k = gun.charge >= 1 ? '0' : gun.charge.toFixed(2); if (ui.bowK !== k) { ui.bowK = k; el('cross').style.setProperty('--k', k); } }
  setCls('cross', 'busy', !gun.loaded);
  setCls('chop', 'show', !!act);
  setCls('chop', 'bite', act === 'fish' && fishing.state === 'bite');
  setCls('chop', 'bad', (act === 'build' && !!base.why) || (act === 'raid' && !base.raid.dmg) || (act === 'camp' && !!campView.target.why));
  const loot = salvage.target?.stage === 'loot';
  const hint = creative.on ? '' : act === 'camp' ? campView.hint : act === 'mine' && mine.target.ore ? 'Железная руда' : act === 'cotton' ? 'Собрать хлопок' : act === 'silk' ? 'Собрать нитки' : act === 'web' || act === 'spider' ? spiders.hint : act === 'beast' ? beasts.hint : act === 'push' ? shover.hint : act === 'fight' ? duel.hint : act === 'shoot' ? gun.hint : act === 'look' ? scope.hint : act === 'fish' ? fishing.hint : act === 'eat' && FOOD[inv.held.id].fx?.[0] < 0 ? '☠ Ядовитая! Сначала поджарь' : act === 'bomb' ? 'Заложить взрывчатку' : act === 'raid' ? base.raidHint : act === 'repair' ? 'Починить кирку' : act === 'remains' ? starter.remHint : act === 'expedition' ? expedition.actionHint : act === 'lift' ? lift.target.hint : act === 'salvage' ? (loot ? 'Подобрать добычу' : `Бочка · удерживай · ${salvage.target.hp}/3`)
    : act === 'workshop' ? ({ workshop:'Мастерская', recycle:'Переработка', research:'Исследования' })[town.station] : '';
  // сорвался со стены: когда жать «Хват» и когда уже поздно
  const drop = creative.on || falling ? 0 : player.dropped, plunge = drop > CATCH.max ? 'Слишком быстро: руки не удержат' : player.loose && player.canGrab ? 'Жми «Хват»!' : '';
  const text = player.loose && player.canGrab && plunge ? plunge : wing ? (wing === 'open' ? 'Прыжок — раскрыть планер' : player.gliding.t < 6 ? 'Бег — быстрее вниз · прыжок — сложить' : '') : plunge ? plunge : !creative.on && openable(act, things()) ? (hint || 'Открыть ящик') + ' · держи' : hint || (!act && !creative.on && campView.full ? 'Рюкзак полон' : !act && !creative.on && fishing.up ? 'Подойди к воде и смотри на неё' : '');
  if (el('contextHint').hidden !== !text) el('contextHint').hidden = !text;
  setIcon('contextHint', text);
  if (act) setIcon('actIcon', act === 'camp' ? (campView.target.kind === 'lostpack' ? '🎒' : campView.target.kind === 'cargo' ? '📦' : campView.target.kind === 'drop' ? (ITEMS[campView.target.slots[0]?.id]?.icon || '✋') : campView.target.kind === 'bedroll' && campView.target.by && !survival.isMine(campView.target) ? '💥' : ITEMS[campView.target.kind].icon) : act === 'repair' ? '🛠️' : act === 'workshop' ? '🌀' : act === 'salvage' ? (loot ? '🎒' : '🪓') : act === 'expedition' ? expedition.icon : act === 'lift' ? lift.target.icon : act === 'build' ? (base.why ? '⛔' : '✔️') : act === 'door' ? (base.actPiece && base.actPiece.door && base.actPiece.door.open ? '🚪' : base.actPiece && base.actPiece.door && base.actPiece.door.lock ? '🔒' : '🚪') : act === 'heart' ? '❤️' : act === 'deep' ? deep.icon : act === 'hunt' ? jelly.icon : act === 'eat' ? ITEMS[inv.held.id].icon : act === 'use' ? starter.useIcon : { talk: '💬', board: '📜', learn: '📖', chest: '📦', remains: '🎒', pick: '✋', berry: '🫐', cotton: '☁️', silk: '🧶', web: '🕸️', spider: player.held === 'spear' ? '🗡️' : '👊', beast: player.held === 'spear' ? '🗡️' : '👊', chop: '🪓', mine: '⛏️', fight: '⚔️', push: '✋', raid: '💥', bomb: '💣', shoot: ITEMS[arms.id || (zapper.up ? 'zapper' : 'crossbow')].icon, look: '🔭', fish: '🎣' }[act]);
  if (talkOpen) { if (talkOpen !== act) closeTalk(); else showTalk(talkOpen); }
  const pack = campView.pack;
  { const off = !pack || creative.on; if (el('packGuide').hidden !== off) el('packGuide').hidden = off; }
  if (pack && !creative.on) {
    const p = player.pos, dx = pack.x-p.x, dz = pack.z-p.z;
    const bearing = Math.atan2(-dx,-dz)-yaw;
    const arrow = '↑↖←↙↓↘→↗'[(Math.round(bearing*4/Math.PI)%8+8)%8];
    const distance = Math.round(Math.hypot(dx,dz,pack.y-p.y));
    setText('packGuide', distance > 170 ? 'Рюкзак · '+pack.area+' · '+Math.round(pack.y)+' м' :
      arrow+' Рюкзак · '+distance+' м · '+Math.round(pack.y)+' м');
  }
  const d = Math.round(-y);
  setText('depth', d > 0 ? `−${d} м` : d < -1 ? `+${-d} м` : '0 м');
  setCss('bar', 'height', Math.round(Math.max(0, Math.min(100, (-y / 50) * 100))) + '%');
  let z = ZONES.find((q) => y > q[0])[1];
  if (y > 14 && Math.hypot(player.pos.x - W.CRAG.x, player.pos.z - W.CRAG.z) > 14) z = 'Склоны гор';
  if (Math.hypot(player.pos.x, player.pos.z) < 47 && y > -45 && player.grounded) z = Math.hypot(player.pos.x, player.pos.z) < 16 ? 'Остров в центре бездны' : 'Островки над бездной';
  if (SOURCES.some((s) => Math.hypot(player.pos.x - s.x, player.pos.z - s.z) < 30 && y > s.base - 4)) z = 'Исток ручья';
  // названия зон на экране пока не показываем; zone считается дальше для будущих заданий
  zoneName = z;
  // шаги ботов рядом: звук слева/справа и значок шагов на компасе (footsteps.js)
  const near = [];
  if (bots && !expedition.inside) for (const b of bots.list) if (b.hp > 0 && !b.gone && !b.hidden && b.av) near.push({ id: b.id, x: b.av.pos.x, y: b.av.pos.y, z: b.av.pos.z, quiet: !!b.av.gliding });
  // живые игроки: крадущегося не слышно; значок на компасе — только когда драки включены
  if (remote) for (const p of coop.peers.values()) {
    const c = remote.list.get(p.id)?.cur;
    if (c && p.pose && p.pose[17] !== 0 && !!p.e === !!expedition.inside) near.push({ id: p.id, x: c[0], y: c[1], z: c[2], quiet: !!p.pose[18], ally: !coop.pvp });
  }
  footsteps.update(dt, near, player.pos, camera, creative.on);
  gameMap.heard = creative.on ? [] : footsteps.heard;
  gameMap.update(dt, yaw, !creative.on);
}

// разговор с жителем: текст и кнопка зависят от того, что сейчас с домом
// какое движение рук подходит делу: поднять, открыть или поставить
function gestureOf(act) {
  if (act === 'build') return base.cand && !base.why && 'place';
  if (act === 'bomb') return bombs.spot && 'place';
  if (act === 'camp') { const t = campView.target; return t && (t === campView.spot ? !t.why && 'place' : t.kind === 'drop' ? 'grab' : t.kind !== 'bedroll' && 'use'); }
  if (act === 'expedition') return !player.ride && !expedition.vine && (expedition.near ? 'grab' : 'use');
  return ['door', 'board', 'heart', 'lift', 'workshop', 'learn', 'remains', 'use'].includes(act) && 'use';
}
let act = '', actHeld = false, talkOpen = '', talkSig = '';
// talkOpen: '' | 'talk' (строитель) | 'board' (доска заданий)
function showTalk(src) {
  const d = src === 'board' ? town.boardDialog() : src === 'heart' ? base.heartDialog() : src === 'lift' ? lift.dialog() : town.dialog();
  talkOpen = src;
  setCls('talk', 'show', true);
  setCls('talkActs', 'two', d.acts.length > 3); // четыре кнопки — в два столбца, чтобы все были видны
  setIcon('talkName', d.name); setIcon('talkText', d.text);
  const pr = $('talkProg');
  if (pr.hidden !== (d.prog === undefined)) pr.hidden = d.prog === undefined;
  if (d.prog !== undefined) setCss('talkProgFill', 'width', Math.round(d.prog * 100) + '%');
  // кнопки пересобираем, только когда они поменялись (окно обновляется каждый кадр)
  const sig = '#' + d.acts.map((a) => a.label + a.can).join('|');
  if (sig !== talkSig) {
    talkSig = sig;
    const box = $('talkActs');
    box.textContent = '';
    for (const a of d.acts) {
      const b = document.createElement('button');
      b.innerHTML = withIcons(a.label); b.disabled = !a.can;
      b.addEventListener('pointerdown', (e) => e.stopPropagation());
      b.addEventListener('click', () => { a.run(); talkSig = ''; showTalk(talkOpen); });
      box.appendChild(b);
    }
  }
}
function closeTalk() { talkOpen = ''; talkSig = ''; setCls('talk', 'show', false); }
$('talkNo').addEventListener('pointerdown', (e) => e.stopPropagation());
$('talkNo').addEventListener('click', closeTalk);

function toggleCraft(on = !campUI.open) {
  if (!on) {
    if (campUI.page === 'craft') campUI.dialog.close();
    return;
  }
  if (!running || falling || campUI.open) return;
  if (inv.open) { inv.open = false; inv.pick = -1; inv.onChange(); }
  campUI.openCraft();
}

// Кружок закреплён на том, что открываем (hold.js): точку и сторону запоминаем в начале и рисуем уже после камеры
const hold = new Hold(), ringAt = new THREE.Vector3(), heroAt = new THREE.Vector3();
let ring = null;   // { id, x, y, z, side }
const things = () => ({ chest, starter, campView, survival, lift, expedition });
function drawHold() {
  const on = hold.k > 0;
  if (!on) ring = null;
  else {
    if (ring?.id !== hold.id) ring = { id: hold.id, x: hold.box.x, y: hold.box.y ?? player.pos.y + 0.7, z: hold.box.z, side: 0 };
    ringAt.set(ring.x, ring.y, ring.z).project(camera);
  }
  const seen = on && ringAt.z < 1;
  setCls('openRing', 'on', seen);
  if (!seen) return;
  const sx = (v) => (v.x + 1) / 2 * innerWidth, sy = (v) => (1 - v.y) / 2 * innerHeight;
  let hero = null;
  if (!firstPerson) {
    const p = player.pos, x = sx(heroAt.set(p.x, p.y + 0.7, p.z).project(camera));
    const bottom = sy(heroAt.set(p.x, p.y, p.z).project(camera)), top = sy(heroAt.set(p.x, p.y + 1.5, p.z).project(camera));
    hero = { x, top, bottom, w: (bottom - top) * 0.33 };
  }
  ring.side ||= hero && sx(ringAt) < hero.x - 8 ? -1 : 1;
  const [x, y] = ringPlace({ x: sx(ringAt), y: sy(ringAt) }, hero, ring.side, innerWidth, innerHeight);
  setCss('openRing', 'transform', `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`);
  setCss('openFill', 'strokeDashoffset', (100 * (1 - hold.k)).toFixed(1));
}

function showDeath() {
  lift.leave();
  spiders.tear(false);
  setPanelOpen(false);
  if (gameMap?.open) gameMap.toggle(false);
  closeTalk();
  inv.open = false;
  inv.pick = -1;
  inv.onChange();
  input.release();
  input.chop = actHeld = false;
  hold.cancel(); drawHold();
  mine.pending = deep.pending = wood.pending = null;
  campUI.death();
}

function outOfBeam(p) {
  if (!inBeam(p, 4)) return p;
  const a = Math.atan2(p.z - UW.CZ, p.x - UW.CX), x = UW.CX + (BEAM_R + 5) * Math.cos(a), z = UW.CZ + (BEAM_R + 5) * Math.sin(a);
  return { x, y: groundAt(x, z, UW.Y0 + TEMPLE_FLOOR + 1), z };
}
// Куда лягут вещи героя. Если он в воздухе, они падают на опору или всплывают.
// Над пропастью без дна оставляем на последнем доступном уступе.
function restSpot() {
  const p = player.pos;
  const floor = Math.max(groundAt(p.x,p.z,p.y), waterAt(p.x,p.z,p.y));
  const spot = player.grounded ? p : floor <= p.y+1.35 && floor > p.y-24 ?
    {x:p.x,y:floor,z:p.z} : player.safe;
  // Из луча вещи выбрасывает на пол двора: иначе за ними пришлось бы идти в луч.
  return outOfBeam(spot);
}
// Выбросить вещь из рюкзака: ложится на землю перед героем
function tossItem(item) {
  if (vitals.dead || falling || player.ride || lift.riding || lift.station.driving) { toast('Сейчас не выбросить'); return false; }
  const p = player.pos;
  let at = restSpot();
  if (player.grounded) for (const far of [1.6, 1.1, 0.5]) {
    const a = yaw + (Math.random() - 0.5) * 1.3, x = p.x - Math.sin(a) * far, z = p.z - Math.cos(a) * far, y = groundAt(x, z, p.y);
    if (!(y < p.y + 0.6 && y > p.y - 2.5) || solidAt(x, y + 0.35, z) || !clearWay(p, { x, y, z }) || inBeam({ x, y, z })) continue;
    at = { x, y, z };
    break;
  }
  survival.toss(item, at, yaw + Math.random() * 6);
  toast(`${ITEMS[item.id].icon}${item.n > 1 ? ' ×' + item.n : ''} на земле · пропадёт через ${DROP_MS / 60000} минут`);
  return true;
}

function die() {
  input.setCrouch(false); input.release();
  const drop = restSpot();
  const area = inRift(drop) ? 'Каменный разлом' : LIFT.stationFloor(drop.x, drop.z, drop.y + 0.3) !== undefined ? 'Станция' : CRYPT.inCrypt(drop.x, drop.z, drop.y + 0.3) ? 'Данж у луча' : uwInside(drop.x,drop.z,drop.y) ? 'Долина луча' :
    drop.y < -175 ? 'Глубины' : drop.y < -15 ? 'Шахта' : 'Верхнее плато';
  survival.die(drop,area,yaw);
  campView.sync();
  sfx('hurt');
  showDeath();
}

const hurtable = () => !creative.on && !falling && !vitals.dead && !survival.state.death;

function reviveAt(id) {
  const bed = survival.beds.find(b => b.id===id);
  if (id !== 'camp' && !UW.ready) return;
  if (!survival.revive(id)) return;
  campUI.dialog.close();
  vitals.revive();
  if (server) serverKit();
  sfx('bellfruit', .5);
  if (id === 'beam') expedition.home();
  else if (bed) travel([bed.x,bed.y,bed.z],bed.yaw,.24);
  else travel(player.home.toArray(),Math.PI/2,.2);
  store.flush();
  fade = .55;
  act = '';
}

// «Наверх»: со дна шахты возвращаемся к лагерю (последнее безопасное место на земле)
$('lift').addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); });
$('lift').addEventListener('click', () => { if (falling) return; player.safe.copy(player.home); falling = true; $('msg').textContent = 'Поднимаемся к лагерю…'; $('msg').classList.add('show'); });
onTap($('craftBtn'), () => toggleCraft()); // срабатывает и вторым пальцем, пока первый бежит

// короткая подпись над слотами: «+3 бревна» и т.п.
let toastT = 0;
function toast(text) {
  if (text[0] === '+') sfx('get'); // добыча попала в инвентарь
  $('toast').innerHTML = withIcons(text); // эмодзи — рисунками игры
  $('toast').classList.add('show');
  clearTimeout(toastT);
  toastT = setTimeout(() => $('toast').classList.remove('show'), 1800);
}

// Толстый луч камеры: точка занята, если камень есть в ней или в шаре радиусом CAM_R вокруг неё
// (ближняя плоскость кадра — примерно такого размера; так край камня не «срезается» кадром).
const CAM_R = 0.3;
const _cr = [[0, 0, 0], [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1], [0.7, 0.7, 0], [-0.7, 0.7, 0], [0.7, -0.7, 0], [-0.7, -0.7, 0]];
const EYE_R = 0.16; // шар «глаз» от первого лица
function camBlocked(x, y, z, r = CAM_R, soft = true) {
  for (let i = 0; i < _cr.length; i++) { const q = _cr[i]; if (solidAt(x + q[0] * r, y + q[1] * r, z + q[2] * r, 0, soft)) return true; }
  return false;
}
// на каком расстоянии от головы героя луч назад упирается в камень (или вся длина, если свободно).
// Один и тот же шар и для поиска, и для проверки: иначе у стены расстояние «прыгало» между двумя ответами.
// Толщина луча растёт с расстоянием от головы: у самой головы (ближняя плоскость тогда 5 см) хватает тонкого,
// иначе в узкой щели между скал шар 0.3 м не помещался нигде, и камера застревала в голове героя
const camR = (d) => Math.min(CAM_R, 0.1 + 0.12 * d);
function camHit(fx, fy, fz, len) {
  const STEP = 0.15;
  let lo = 0;
  for (let d = STEP; d <= len + 1e-6; d += STEP) {
    if (camBlocked(target.x - fx * d, target.y - fy * d, target.z - fz * d, camR(d), d > 0.9)) {
      let hi = d; // уточняем делением пополам: расстояние меняется плавно, без ступенек
      for (let k = 0; k < 6; k++) { const m = (lo + hi) / 2; if (camBlocked(target.x - fx * m, target.y - fy * m, target.z - fz * m, camR(m), m > 0.9)) hi = m; else lo = m; }
      return Math.max(0.05, lo - 0.05); // вплотную к стене камера у самой головы (герой тогда скрыт), но не в камне
    }
    lo = d;
  }
  return len;
}
// Точка, вокруг которой ходит камера, — голова героя. Когда герой лезет по скале, она отодвинута
// от скалы наружу, а под низким сводом — опущена; сдвиг меняется плавно, без рывков камеры.
const pivOff = new THREE.Vector3(), _pw = new THREE.Vector3();
let heroShown = true;
// Подзорная труба (spyglass.js): пока смотрим, вид от первого лица, а потом возвращается прежний
function useScope(dt) {
  const was = scope.on;
  scope.update(dt, player.drawn === 'spyglass' && player.drawK > 0.9 && !creative.on && !falling);
  if (was && !scope.on) lowerScope();
  player.looking = scope.on;
  setCls('scope', 'on', scope.inside);
  const fov = scope.fov(baseFov);
  if (Math.abs(camera.fov - fov) > 1e-3) { camera.fov = fov; camera.updateProjectionMatrix(); }
}
function pressScope() {
  if (!scope.on) { scopeBack = firstPerson; firstPerson = true; }
  scope.press();
  if (!scope.on) lowerScope();
  sfx('equip', 0.5);
}
function lowerScope() { firstPerson = scopeBack; camSmDt = -1; }
let inCab = false, cabBack = false;
let glideCam = 0;   // планер раскрыт: камера дальше и выше, чтобы крыло не закрывало дорогу
let shoulder = 0, canopyLift = 0, climbFraming = 0, dropFraming = 0, placeFraming = 0;

// Смещения глаз в метрах и крен в радианах. Применяются до проверки стен,
// не накапливаются в направлении обзора и не влияют на управление.
let eyeSide = 0, eyeLift = 0, eyeRoll = 0, eyeNod = 0, eyeLean = 0;
function firstPersonMotion(dt, lookX) {
  let side = 0, lift = 0, roll = 0, nod = 0;
  if (player.ride) {
    const ride = player.ride;
    const angle = ride.swing * Math.sin(Math.PI * ride.t);
    // Глаза чуть сбоку от лианы, чтобы она не закрывала середину кадра.
    side = .15 + .046 * Math.sin(angle);
    lift = -.017 * Math.abs(angle) - .012 * ride.bounce;
    // Рывок при хвате и мелкое покачивание на ходу.
    const run = Math.min(1, Math.abs(ride.speed) / 9);
    side += .02 * run * Math.sin(ride.age * 3.1);
    roll = -.16 * angle + .011 * run * Math.sin(ride.age * 3.1 + .6);
    nod = -.012 * ride.bounce + .008 * run * Math.sin(ride.age * 4.3);
  } else if (player.climbing) {
    const phase = player.climbPhase * 1.65;
    const pull = player.climbAmt || 0;
    side = .035 * pull * Math.sin(phase);
    lift = -.026 * pull * Math.cos(phase * 2);
    roll = .017 * pull * Math.sin(phase);
  } else if (player.grounded && !player.down && !player.sliding && !player.swimming && !player.mantle) {
    // Вес переносится с ноги на ногу: в сторону и крен раз за два шага,
    // вниз и лёгкий кивок на каждый шаг. Опора совпадает со звуком шага.
    const gait = Math.min(1, player.speed / 8.6), a = player.gait;
    const step = Math.cos(a * 2);
    side = .05 * gait * Math.sin(a);
    lift = -.046 * gait * step - .13 * player.landT;
    roll = -.017 * gait * Math.sin(a);
    nod = -.0085 * gait * Math.cos(a * 2 - .7) - .035 * player.landT;
  } else if (!player.grounded && !player.swimming && !player.mantle && !player.down) {
    nod = .022 * Math.max(-1, Math.min(1, player.vel.y / 9));
  }
  // Удар: в миг попадания голову дёргает вперёд-вниз и тут же отпускает.
  if (player.swingT > 0) {
    const f = 1 - player.swingT / SWING;
    const kick = f < .42 ? -.25 * Math.sin(Math.PI * f / .42) : Math.exp(-(f - .42) * 9) * Math.cos((f - .42) * 16);
    nod -= .02 * kick; roll += .008 * kick; lift -= .012 * Math.max(0, kick);
  }
  // Ранили: голову дёргает назад и в сторону от удара
  const ow = player.acts.hurt;
  if (ow) {
    const q = ow.t < .05 ? ow.t / .05 : Math.exp(-(ow.t - .05) * 8) * Math.cos((ow.t - .05) * 11), a = ow.a ?? 0;
    nod += .05 * q * Math.cos(a); roll += .06 * q * (Math.sin(a) || .4); lift -= .03 * q;
  }
  if (player.gliding) { roll = .28 * player.gliding.turn; side = .02 * Math.sin(player._clk * 1.3); lift = .03 * Math.sin(player._clk * 1.9); }
  // В повороте голова чуть заваливается внутрь.
  const turn = Math.max(-1, Math.min(1, dt > 0 ? lookX / dt / 3 : 0));
  eyeLean += (turn * .022 - eyeLean) * (1 - Math.exp(-dt * 6));
  const k = camSmDt < 0 ? 1 : 1 - Math.exp(-dt * 23);
  side /= scope.zoom; lift /= scope.zoom; roll /= scope.zoom; nod /= scope.zoom;   // в трубу качка не мешает целиться взглядом
  eyeSide += (side - eyeSide) * k;
  eyeLift += (lift - eyeLift) * k;
  eyeRoll += (roll - eyeRoll) * k;
  eyeNod += (nod - eyeNod) * k;
  target.x += Math.cos(yaw) * eyeSide;
  target.y += eyeLift;
  target.z -= Math.sin(yaw) * eyeSide;
}

function updateCamera(dt, inp) {
  useScope(dt);
  // У пульта поезда смотрим глазами машиниста: со спины герой закрывал окно
  if (!!lift?.station.driving !== inCab) {
    inCab = !inCab; camSmDt = -1;
    if (inCab) { cabBack = firstPerson; firstPerson = true; yaw = lift.station.train.cars[0].yaw; pitch = 0.04; } else firstPerson = cabBack;
  }
  player.firstPerson = firstPerson;
  hands.hide();
  yaw -= inp.lookX; pitch += inp.lookY;
  if (player.web && !firstPerson && player.web.t < 1.5) pitch += (0.16 - pitch) * Math.min(1, dt * 3);   // паук тянет вверх: показываем героя целиком
  pitch = Math.max(firstPerson ? -1.45 : -1.2, Math.min(firstPerson ? 1.45 : 1.3, pitch));
  const p = player.viewPos;
  // лежим после шлепка — глаза у земли; едем на попе — чуть ниже
  const dk = player.downK || 0, sk = player.sitK || 0, ck = player.crouchK || 0;
  // Показываем кромку над руками, при срыве — место приземления. Не вращаем
  // камеру вбок и не меняем направление движения от стика.
  const easing = camSmDt < 0 ? 1 : 1 - Math.exp(-dt * 5);
  canopyLift += ((player.climbing && player.face?.s?.arms ? 1 : 0) - canopyLift) * easing;
  climbFraming += ((player.climbing ? .46 : 0) - climbFraming) * easing;
  glideCam += ((player.gliding ? 1 : 0) - glideCam) * (camSmDt < 0 ? 1 : 1 - Math.exp(-dt * 2.5));
  const camDist = camZoom + 3.2 * glideCam;
  const drop = !player.gliding && !player.climbing && !player.grounded && !player.swimming && !player.mantle
    ? Math.min(.38, Math.max(0, -player.vel.y - 6)*.032) : 0;
  dropFraming += (drop - dropFraming) * easing;
  target.set(p.x, p.y + (firstPerson ? 1.28 - 0.9 * dk - 0.4 * sk - 0.45 * ck : 1.5 + 1.1 * glideCam + climbFraming - 0.7 * dk - 0.3 * sk - 0.35 * ck), p.z);
  if (!firstPerson) {
    // наружу: от скалы, по которой лезем, иначе — назад, к камере
    let nx = -Math.sin(yaw), nz = -Math.cos(yaw), off = 0;
    if (player.climbing) {
      const f = player.face, ax = f ? f.nx : player.n.x, az = f ? f.nz : player.n.z, hl = Math.hypot(ax, az);
      if (hl > 0.05) { nx = -ax / hl; nz = -az / hl; off = 0.45; }
    }
    // первое свободное место из списка: голова, ниже головы, дальше от скалы
    let ok = false;
    for (const [o, dy] of [[off, off ? -0.2 : 0], [off, -0.6], [off + 0.4, -0.3], [off + 0.4, -0.8], [0, -1.0], [off + 0.8, -0.6], [off + 1.3, -0.3], [off + 1.8, 0]]) {
      _pw.set(-nx * o, dy, -nz * o);
      if (!camBlocked(target.x + _pw.x, target.y + _pw.y, target.z + _pw.z, 0.15, false)) { ok = true; break; }
    }
    if (!ok) _pw.copy(camSmDt < 0 ? _pw.set(0, 0, 0) : pivOff); // свободного места нет — опору не дёргаем
    if (camSmDt < 0 || pivOff.distanceToSquared(_pw) > 4) pivOff.copy(_pw);
    else pivOff.lerp(_pw, 1 - Math.exp(-dt * 6));
    // сглаженная точка в камне — сразу на свободную
    if (ok && camBlocked(target.x + pivOff.x, target.y + pivOff.y, target.z + pivOff.z, 0.15, false)) pivOff.copy(_pw);
    target.add(pivOff);
  }
  // Арбалет от третьего лица: смотрим из-за правого плеча, чтобы герой не закрывал прицел
  shoulder += (((bow?.up || arms?.up || zapper?.up) && !firstPerson ? 0.95 : 0) - shoulder) * easing;
  if (shoulder > 0.02 && !firstPerson) {
    const rx = Math.cos(yaw), rz = -Math.sin(yaw);
    let s = 0;
    while (s + 0.1 <= shoulder && !camBlocked(target.x + rx * (s + 0.1), target.y, target.z + rz * (s + 0.1), 0.2, false)) s += 0.1;
    if (s + 0.1 > shoulder) s = shoulder;
    target.x += rx * s; target.z += rz * s;
  }
  // от первого лица при шлепке взгляд запрокидывается к потолку
  // При установке приподнимаем обзор над героем, чтобы видеть оба края спальника.
  const placing = campView.spot && !creative.on && player.grounded && expedition.valley;
  placeFraming += ((placing ? 1 : 0) - placeFraming) * easing;
  const framedPitch = pitch - canopyLift * .17 * Math.max(0,1-Math.abs(pitch)*1.6) + Math.max(0, (firstPerson ? .68 : 1.06) - pitch) * placeFraming;
  const pitchV = firstPerson && dk > 0.01 ? pitch * (1 - dk) - 1.2 * dk : firstPerson ? framedPitch : Math.min(1.3, framedPitch + dropFraming);
  const cp = Math.cos(pitchV), sp = Math.sin(pitchV);
  // направление взгляда
  const fx = -Math.sin(yaw) * cp, fy = -sp, fz = -Math.cos(yaw) * cp;
  // Камера на «пружинной штанге». Преграды для неё — рельеф, крупные валуны и руины;
  // грибы, кроны, кусты и мелкие камни не в счёт (вблизи камеры они просто тают, см. flora.js).
  // Низкую преграду (бугор, склон за спиной, валун) камера плавно перелетает, приподнимаясь,
  // и только перед настоящей стеной подъезжает к герою — без рывков и застреваний.
  // Луч «толстый»: кроме середины проверяем точки по бокам (половина ближней плоскости кадра).
  const rx = Math.cos(yaw) * 0.32, rz = -Math.sin(yaw) * 0.32;
  // насколько точка ниже допустимого (≤ 0 — свободна)
  // Кроме высоты под камерой проверяем кольцо вокруг неё: вплотную к отвесной стене точка
  // «над землёй» (стена вверх не считается), а ближняя плоскость кадра уже внутри камня.
  // Кольцо растёт с расстоянием от героя (у самого героя, прижатого к стене, оно нулевое).
  const need = (x, y, z, t = 3) => {
    let m = Math.max(groundAt(x, z, y, true) + 0.35, groundAt(x + rx, z + rz, y, true) + 0.15, groundAt(x - rx, z - rz, y, true) + 0.15);
    const rr = Math.min(0.42, 0.14 * Math.max(0, t - 0.8));
    if (rr > 0.05) for (let a = 0; a < 6.2832; a += 0.7854) m = Math.max(m, groundAt(x + Math.cos(a) * rr, z + Math.sin(a) * rr, y, true) + 0.06);
    return m - y;
  };
  // От первого лица камера — глаза героя. Раньше она ставилась в точку головы как есть, и у стены
  // или на скале оказывалась внутри камня: мир виден снизу и «сквозь текстуры». Теперь выводим
  // её из камня так же, как у третьего лица: сначала отодвигаем от стены, потом поднимаем над землёй.
  if (firstPerson) {
    firstPersonMotion(dt, inp.lookX);
    // Глаза героя. Если голова у самой скалы (лезем, протиснулись в щель), глаза отодвигаем от неё:
    // наружу от грани, назад от взгляда, чуть ниже — первое место, где шар глаз (16 см) свободен.
    // Так взгляд не уходит внутрь камня и не видно мир «сквозь текстуры».
    let ox = -fx, oz = -fz;
    if (player.climbing) {
      const f = player.face, ax = f ? f.nx : player.n.x, az = f ? f.nz : player.n.z;
      if (Math.hypot(ax, az) > 0.05) { ox = ax; oz = az; }
    }
    const ol = Math.hypot(ox, oz) || 1; ox /= ol; oz /= ol;
    const base = player.climbing ? 0.2 : 0;
    let found = false;
    for (const [o, dy] of [[base, 0], [base + 0.2, 0], [base + 0.4, -0.1], [base + 0.2, -0.35], [base + 0.6, -0.3], [0, -0.5], [base + 0.9, -0.4]]) {
      _cs.set(target.x + ox * o, target.y + dy, target.z + oz * o);
      if (!camBlocked(_cs.x, _cs.y, _cs.z, EYE_R)) { found = true; break; }
    }
    if (!found) _cs.copy(camSmDt < 0 ? target : _pw.copy(target).add(camRel)); // свободного места нет — глаза не двигаем в камень
    _cs.sub(target); // дальше — смещение глаз от героя
    if (player.ride || camRel.distanceToSquared(_cs) > 4 || camSmDt < 0) camRel.copy(_cs);
    else {
      _pw.copy(camRel).lerp(_cs, 1 - Math.exp(-dt * 25)).add(target);
      if (camBlocked(_pw.x, _pw.y, _pw.z, EYE_R)) camRel.copy(_cs); else camRel.copy(_pw).sub(target);
    }
    camSm.copy(target).add(camRel);
    camSmDt = 0;
    camera.position.copy(camSm);
    camera.lookAt(camSm.x + fx, camSm.y + fy, camSm.z + fz);
    // мир покачивается, пока барахтаемся; при езде на попе — мелкая тряска
    if (eyeNod) camera.rotateX(eyeNod);
    const roll = eyeRoll + eyeLean + (player.downRoll || 0) * dk + (sk > 0.05 ? Math.sin(performance.now() * 0.045) * 0.012 * sk : 0);
    if (roll) camera.rotateZ(roll);
    hands.update(dt, camera, player);
    if (scope.inside || player.web || inCab) hands.hide();
    // Скалу рисуем с обеих сторон только когда глаза у самого камня (лезем, протиснулись в щель). Раньше от первого
    // лица это было включено всегда, и земля у подножия утёса (задние грани рельефа) выходила чёрной.
    setNear(0.05); setRockSides(player.climbing || !found || camBlocked(camSm.x, camSm.y, camSm.z, 0.7));
    return;
  }
  // Третье лицо — как в обычных играх: камера на «штанге» за героем. Из головы героя назад пускаем
  // толстый луч (шар радиусом CAM_R) и ищем, где он впервые упирается в камень — рельеф, глыбу, столб.
  // Камера встаёт чуть ближе этой точки: к герою подъезжает сразу (чтобы не заглянуть внутрь камня),
  // а назад отъезжает плавно. Камера никогда не «перепрыгивает» через камни вверх — только скользит по лучу.
  // В тесноте расстояние до камня меняется каждый кадр (шаг, поворот), и камера моталась «туда-сюда».
  // Ближе подъезжаем сразу, а отъезжаем, только когда путь свободен дольше 0.3 с.
  // В тесной щели (между двумя скалами, в расселине) штанга назад упирается в стены по бокам, и камера
  // сжималась в голову героя и дёргалась. Тогда пробуем поднять её выше (смотреть сверху-сзади):
  // берём наклон, при котором луч свободен дальше всего. Подъём меняется плавно и только при заметной выгоде.
  if ((camLiftT -= dt) <= 0) {
    camLiftT = 0.12;
    const base = camHit(fx, fy, fz, camDist);
    // Поднимаем только в настоящей тесноте — когда штанга иначе сжимается почти в голову. У обычной стены
    // за спиной (стоим на камне у скалы и водим камерой) камера просто подъезжает ближе, как в других играх:
    // раньше она взлетала на макушку и смотрела на голову сверху. Берём наименьший подъём, которого хватает.
    let best = 0, bestD = base;
    if (base < 1.1) {
      for (const e of [0.3, 0.6]) {
        const pe = Math.min(1.15, pitch + e), c2 = Math.cos(pe);
        const d = camHit(-Math.sin(yaw) * c2, -Math.sin(pe), -Math.cos(yaw) * c2, camDist);
        if (d > bestD + 0.6) { best = e; bestD = d; if (d > 2.4) break; }
      }
      // держим прежний подъём, если он всё ещё не хуже выбранного (без метаний туда-сюда)
      if (camLiftGoal > 0 && best !== camLiftGoal) {
        const pe = Math.min(1.15, pitch + camLiftGoal), c2 = Math.cos(pe);
        if (camHit(-Math.sin(yaw) * c2, -Math.sin(pe), -Math.cos(yaw) * c2, camDist) > bestD - 0.6) best = camLiftGoal;
      }
    } else if (camLiftGoal > 0 && base < 1.6) best = camLiftGoal; // гистерезис
    camLiftGoal = best;
  }
  camLift += (camLiftGoal - camLift) * (1 - Math.exp(-dt * (camLiftGoal > camLift ? 5 : 2)));
  const pb = Math.max(pitchV, Math.min(1.15, pitchV + camLift)), cb = Math.cos(pb);
  const bx = -Math.sin(yaw) * cb, by = -Math.sin(pb), bz = -Math.cos(yaw) * cb;
  const hit = camHit(bx, by, bz, camDist);
  if (hit < camCur - 1) camLiftT = 0; // штангу вдруг перекрыло — сразу пересчитать подъём
  if (hit <= camHold) { camHold = hit; camHoldT = 0; }
  else if ((camHoldT += dt) > 0.3) camHold = hit;
  else camHold = Math.min(hit, camHold + dt * 0.5);
  const want = camHold;
  // к герою — быстро, но не скачком (если на пути лишь тонкий камень, а сама точка свободна);
  // если промежуточная точка оказалась бы в камне — сразу на безопасное место
  if (want < camCur) {
    const c = Math.max(want, camCur - Math.max(dt * 3, (camCur - want) * (1 - Math.exp(-dt * 12))));
    camCur = camBlocked(target.x - bx * c, target.y - by * c, target.z - bz * c, camR(c), c > 0.9) ? want : c;
  } else camCur += (want - camCur) * (1 - Math.exp(-dt * 3));
  camPos.set(target.x - bx * camCur, target.y - by * camCur, target.z - bz * camCur);
  // лёгкий фильтр только против дрожи (≈30 мс); в камень сглаженная точка не заходит
  _pw.copy(camPos).sub(target); // смещение камеры от героя
  if (camRel.distanceToSquared(_pw) > 4 || camSmDt < 0) camRel.copy(_pw);
  else {
    camRel.lerp(_pw, 1 - Math.exp(-dt * 35));
    _cs.copy(target).add(camRel);
    const dd = camRel.length();
    if (camBlocked(_cs.x, _cs.y, _cs.z, camR(dd), dd > 0.9)) camRel.copy(_pw);
  }
  camSm.copy(target).add(camRel);
  camSmDt = 0; // первый кадр прошёл — дальше фильтруем
  camera.position.copy(camSm);
  camera.lookAt(target);
  // Вплотную к стене ближняя плоскость (20 см) отсекала кусок скалы, и сквозь срез было видно небо.
  // Когда камера прижата к герою или к скале, плоскость подходит ближе; в открытом поле — как раньше
  // (у далёких предметов точность глубины падает, когда плоскость слишком близко).
  // Сравниваем с самой преградой (hit), а не с want: раскрылся планер — штанга удлиняется с задержкой, и каждое нажатие
  // принималось за стену. Плоскость прыгала к 5 см, точности глубины не хватало, и сквозь доски домов мигала тёмная серединка.
  const tight = camCur < 1.8 || hit < camDist - 0.3;
  setNear(tight ? 0.05 : 0.2); setRockSides(tight);
}

// Рисование скалы с обеих сторон — страховка: если камера всё же оказалась у стены или в камне, мы увидим
// камень изнутри, а не пустоту и мир «сквозь текстуры». Включаем, только когда это может понадобиться:
// в открытом поле лишние задние грани не рисуются (дешевле).
// В творчестве наоборот: изнанку не рисуем совсем — влетел в скалу, и видно сквозь неё, а не темноту.
function setRockSides(both) {
  const xray = !!(creative && creative.on);
  const v = both && !xray ? THREE.DoubleSide : THREE.FrontSide;
  if (rockMat && rockMat.side !== v) rockMat.side = v;
  if (rockMat && rockMat.userData.back) rockMat.userData.back.visible = !both && !xray; // при двусторонней изнанка уже нарисована
}

function setNear(v) {
  if (Math.abs(camera.near - v) < 1e-4) return;
  camera.near += (v - camera.near) * (v < camera.near ? 1 : 0.15); // ближе — сразу, дальше — плавно
  if (Math.abs(camera.near - v) < 0.004) camera.near = v;
  camera.updateProjectionMatrix();
}

// Главное меню: герой стоит перед камерой, она медленно ходит вокруг него
// ---- зоны видимости ----
// Без них видеокарта рисовала всё сразу: с поверхности — шахты под озером (глядя вниз на луг это
// +100…300 вызовов и +100…300 тыс. треугольников), а из шахт — луг, лес и траву на 200 м выше.
// Сквозь камень их всё равно не видно. Раскладываем объекты по слоям камеры:
// 1 — пещера (cave.js). Видны, когда камера ниже −80 м: из нижней части ствола большой шахты сквозь
//     устья туннелей видно далеко вглубь, до ям шахт. Выше −80 м их не видно ни с одного ракурса
//     (проверено: край провала, островки, ствол на −10…−78 м в сторону обоих устьев).
//     Сами туннели (tunnels.js) не прячем: их устья видно с любого края провала.
// 2 — поверхность (всё, что целиком выше −40 м). Не видна, когда камера в шахтах, вне ствола большой шахты.
// Игровые объекты, добавленные позже (герой, NPC, зал гильдии), остаются в слое 0 и видны всегда.
// Границы проверены сравнением кадров «с зонами / без зон» с края провала, из ствола, из туннелей и шахт.
const L_UNDER = 1, L_SURF = 2, UNDER_Y = -80, MINE_Y = -156, SHAFT_R = 64;
function setupZones(underObjs) {
  const under = new Set(underObjs);
  const box = new THREE.Box3();
  // что из шахт заходит в ствол большой шахты — видно сверху, это не прячем
  let kept = 0;
  for (const o of underObjs) {
    box.setFromObject(o);
    const dx = Math.max(box.min.x, Math.min(0, box.max.x)), dz = Math.max(box.min.z, Math.min(0, box.max.z));
    if (!box.isEmpty() && Math.hypot(dx, dz) < SHAFT_R + 6) { kept++; continue; }
    o.traverse((c) => c.layers.set(L_UNDER));
    const sp = new THREE.Sphere(); box.getBoundingSphere(sp);
    const kids = []; o.traverse((c) => kids.push(c));
    mineObjs.push({ sp, kids, on: true });
  }
  let n = 0;
  for (const o of scene.children) {
    if (under.has(o)) continue;
    box.setFromObject(o);
    if (box.isEmpty() || box.min.y < -40) continue;
    o.traverse((c) => c.layers.set(L_SURF)); n++;
  }
  console.log('> зоны: под землёй', underObjs.length - kept, '(у ствола оставлено', kept + ')', 'поверхность', n);
}
// Из ствола большой шахты шахты видно только сквозь устья двух туннелей. Раньше, глядя с нижней части
// ствола вниз на озеро, рисовались все шахты под ним (+370 вызовов, +300 тыс. треугольников) — отсюда
// падение FPS сразу после спуска. Теперь из ствола рисуем только куски шахт, которые попадают в «окно»:
// пирамиду от камеры через проём устья (с запасом: 6 м с боков, 4 м снизу, 8 м сверху — арка в наклонной стене шире самого хода).
const mineObjs = [], L_HIDE = 3;
const _pa = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], _pm = new THREE.Vector3();
const portals = [], _pp = TUNNELS.map(() => [0, 1, 2, 3].map(() => new THREE.Plane()));
function portalPlanes(T, c, out) {
  const hw = T.hw * (1 + GROT_W) + 6, y0 = T.F0 - 4, y1 = T.F0 + T.H * (1 + GROT_H) + 8;
  _pa[0].set(T.x - T.nx * hw, y0, T.z - T.nz * hw); _pa[1].set(T.x + T.nx * hw, y0, T.z + T.nz * hw);
  _pa[2].set(T.x + T.nx * hw, y1, T.z + T.nz * hw); _pa[3].set(T.x - T.nx * hw, y1, T.z - T.nz * hw);
  _pm.set(T.x + T.dx * 4, (y0 + y1) / 2, T.z + T.dz * 4);   // точка за проёмом — внутри «окна»
  for (let i = 0; i < 4; i++) {
    const pl = out[i].setFromCoplanarPoints(c, _pa[i], _pa[(i + 1) % 4]);
    if (pl.distanceToPoint(_pm) < 0) pl.negate();
  }
  return out;
}
function updateZones() {
  const c = camera.position;
  const r = Math.hypot(c.x, c.z), inMines = c.y < MINE_Y && r > SHAFT_R;
  const under = c.y < UNDER_Y;   // выше −80 м шахт не видно ни с одного ракурса
  camera.layers.mask = 1 | (under ? 1 << L_UNDER : 0) | (inMines ? 0 : 1 << L_SURF);
  if (!under) return;
  // камера в стволе: перед устьями обоих туннелей (не в туннеле и не в шахтах)
  let inShaft = r < SHAFT_R + 4 && c.y > MINE_Y - 10;
  if (inShaft) for (const T of TUNNELS) if (!T.ready || tunLocal(T, c.x, c.z)[0] > -0.5) inShaft = false;
  portals.length = 0;
  if (inShaft) TUNNELS.forEach((T, i) => portals.push(portalPlanes(T, c, _pp[i])));
  for (const m of mineObjs) {
    let on = true;
    if (inShaft) {
      on = false;
      for (const P of portals) {
        let inside = true;
        for (const pl of P) if (pl.distanceToPoint(m.sp.center) < -m.sp.radius) { inside = false; break; }
        if (inside) { on = true; break; }
      }
    }
    if (on !== m.on) { m.on = on; for (const k of m.kids) k.layers.set(on ? L_UNDER : L_HIDE); }
  }
}

// ---- журнал лагов (lag-log.js) ----
const _lagP = new THREE.Vector3();
function lagSpot() {
  const p = player.pos, still = _lagP.distanceTo(p) < 1;
  _lagP.copy(p);
  const zone = expedition.inside ? 'Разлом' : lift.riding ? 'Подъёмник' : LEVELS[levelOf(p.x, p.y, p.z)].name;
  const doing = creative.on ? 'творчество' : !$('panel').hidden ? 'открыты настройки' : inv.open ? 'открыт рюкзак' : gameMap?.open ? 'открыта карта' : player.gliding ? 'летит на планере' : player.climbing ? 'лезет' : player.swimming ? 'плывёт' : base.on ? 'строит' : act === 'fish' ? 'рыбачит' : still ? 'стоит' : 'идёт';
  let near = 0;
  if (bots) for (const b of bots.list) if (b.near && b.hp > 0) near++;
  return { zone: zone + (server ? ` «${server.name}»` : ''), x: p.x, y: p.y, z: p.z, doing, bots: near };
}
function lagGpu() {
  const { render, memory, programs } = renderer.info;
  return { calls: render.calls, tris: Math.round(render.triangles / 1000), programs: programs?.length || 0, geometries: memory.geometries, textures: memory.textures, sharp: Math.round(Q.scale * 100) };
}
lag = new LagLog(localStorage, { version: (window.BezdnaApp?.version() || 'браузер').slice(0, 7), spot: lagSpot, gpu: lagGpu });
addEventListener('visibilitychange', () => { lag.skip(); if (document.hidden) lag.save(); else lag.after('после сворачивания'); });
addEventListener('pagehide', () => lag.save());
addEventListener('blur', () => { if (running) lag.after('после шторки или скриншота'); });
try { new PerformanceObserver((l) => { for (const e of l.getEntries()) lag.busy(e.startTime, e.duration); }).observe({ entryTypes: ['longtask'] }); } catch (_) { /* старый WebView */ }
// пустышка пропала из памяти — значит, прошла большая сборка мусора
if (window.FinalizationRegistry) { const r = new FinalizationRegistry(() => { lag.swept(); r.register({}, 0); }); r.register({}, 0); }
// телефон, видеокарта и настройки: без них цифры не сравнить
function lagHead() {
  const gl = renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info'), n = navigator;
  const phone = /\(([^)]*)\)/.exec(n.userAgent)?.[1] || n.userAgent;
  return [`Телефон: ${phone}; ${gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER)}; экран ${innerWidth}×${innerHeight} ×${+devicePixelRatio.toFixed(2)}; ядер ${n.hardwareConcurrency || '?'}, память ${n.deviceMemory || '?'} ГБ`,
    `Сейчас: графика ${{ low: 'лёгкая', auto: 'авто', high: 'чёткая' }[Q.mode]}, чёткость ${Math.round(Q.scale * 100)}%, трава ${Math.round(Q.density * 100)}%, растительность до ${vegDist} м`];
}
function lagButtons(probed) {
  if (!probed) $('lagProbe').firstElementChild.textContent = 'Проверить, что тормозит здесь';
  for (const b of document.querySelectorAll('.lagCopy')) { b.firstElementChild.textContent = 'Скопировать журнал лагов'; b.lastElementChild.textContent = lag.count || 'пусто'; }
  $('lagClear').firstElementChild.textContent = 'Начать журнал лагов заново';
}
document.querySelectorAll('.lagCopy').forEach((b) => b.addEventListener('click', async () => {
  lag.save();
  const ok = await copyText(lag.text([...lagHead(), ...benchBook.text()]));
  b.firstElementChild.textContent = ok ? 'Скопировано, вставь в чат' : 'Не вышло скопировать';
}));
$('lagClear').addEventListener('click', () => { lag.clear(); lagButtons(); $('lagClear').firstElementChild.textContent = 'Журнал лагов очищен'; });

// Крупные части мира: их по очереди прячет проверка видеокарты, и по ним же панель скорости раскладывает вершины
const beastMeshes = () => beasts.list.flatMap((s) => (s.puppet ? [s.puppet.mesh, s.puppet.shadow] : []));
function sceneParts() {
  const root = (n) => scene.children.filter((o) => o.name === n);
  return {
    'скалы и земля': () => root('underworld'),
    'роща': () => travelers.children.filter((o) => o.name === 'Роща у луча'),
    'трава': () => scene.children.filter((o) => o.material?.defines?.VALLEY || o.material?.defines?.FLOWER),
    'дома': () => [...base.meshes.values(), ...[...base.gates.values(), ...base.doors.values()].map((G) => G.mesh)],
    'боты': () => (botsView ? [...botsView.list.values()].map((q) => q.m.root) : []),
    'герой': () => [player.m.root],
    'звери': () => beastMeshes(),
    'огонь': () => [fires.mesh, fires.halo],
  };
}

// «Проверить, что тормозит здесь»: несколько секунд рисует этот же кадр без разных частей и пишет время видеокарты в журнал
let probing = false;
async function runProbe() {
  if (probing || !running || lost || expedition.inside) return;
  const gl = renderer.getContext(), at = lagSpot(), b = $('lagProbe').firstElementChild, size = renderer.getSize(new THREE.Vector2());
  probing = true; $('probeShade').hidden = false;
  const parts = sceneParts();
  const draw = (mode) => {
    if (mode === 'quarter') renderer.setViewport(0, 0, size.x / 2, size.y / 2);
    if (mode === 'none') renderer.clear();
    else { drawScene(); if (mode !== 'nohands') hands.render(renderer, camera); }
    if (mode === 'quarter') renderer.setViewport(0, 0, size.x, size.y);
  };
  try {
    await new Promise((r) => setTimeout(r, 300));   // заслонка успевает появиться
    const r = await probe({ gl, draw, parts, wait: () => new Promise((f) => setTimeout(f, 30)) });
    if (lost) throw new Error('видеопамять отняли');
    const g = lagGpu();
    lag.probed(probeText(r, `${at.zone} (${[at.x, at.y, at.z].map(Math.round).join(', ')}), ботов рядом ${at.bots}, чёткость ${g.sharp}%`));
    b.textContent = 'Готово, теперь скопируй журнал лагов';
  } catch (e) { b.textContent = 'Проверить не вышло'; }
  finally { probing = false; $('probeShade').hidden = true; calmQuality(); lagButtons(true); }
}
$('lagProbe').addEventListener('click', runProbe);

// ---- панель скорости и замер (perf-panel.js, bench.js) ----
let weight = null, weighT = 0, weighed = null, kindRoots = new Map();
function kindOf(o) {
  for (; o; o = o.parent) { const k = kindRoots.get(o) || o.userData.part; if (k) return k; if (o === travelers) return 'вещи'; if (o === scene) return 'прочее'; }
  return 'руки';
}
// Мир и руки от первого лица. Когда включена панель или идёт замер, дважды в секунду заодно считаем вершины
function paint(ms = 0) {
  const draw = () => { drawScene(); if (!bench) hands.render(renderer, camera); };
  if ((!(perf.on || bench) && ms) || (weighT += ms) < 500) return draw();
  weighT = 0; kindRoots = new Map();
  const parts = sceneParts();
  for (const k in parts) for (const o of parts[k]()) if (o) kindRoots.set(o, k);
  weighed = (weight ||= new FrameWeight(renderer, kindOf)).count(draw);
}
const perf = new PerfPanel($('perf'), { weight: () => weighed, limit: FRAME_MAX });
lag.onFrame = (gap, parts) => perf.frame(gap, parts);
function showPerf(on) {
  perf.show(on); weighed = null;
  $('showperf').setAttribute('aria-pressed', String(on));
  try { localStorage.setItem('bezdna.perf', on ? '1' : ''); } catch (_) { /* не запомним */ }
}
$('showperf').addEventListener('click', () => showPerf(!perf.on));
try { if (localStorage.getItem('bezdna.perf')) showPerf(true); } catch (_) { /* без панели */ }

let bench = null, benchCode = 0, benchQ = null, benchHid = [];
const benchBook = new BenchBook(localStorage);
function startBench() {
  if (bench || probing || !running || lost || falling || vitals.dead) return;
  const p = player.pos, at = expedition.inside ? '' : levelOf(p.x, p.y, p.z);
  setPanelOpen(false);
  if (coop.role !== 'solo') return toast('Замер ставит игру на паузу, поэтому работает, только когда играешь один');
  if (at === 'vall' ? !expedition.valley : at !== 'surf' || p.y < -30) return toast('Замер работает в долине луча и наверху, у лагеря');
  input.release(); input.setAuto(false);
  // чёткость и трава на время замера всегда одинаковые, иначе сравнивать нечего
  benchQ = [Q.scale, Q.density];
  Q.scale = 1; Q.density = Q.mode === 'low' ? 0.45 : 1; grass.setDensity(Q.density); applyRes();
  camera.fov = baseFov; camera.updateProjectionMatrix();
  bench = new Bench(at); benchCode = 0; weighT = 0; benchHid = beastMeshes().filter((m) => m.visible);
  document.body.classList.add('benching');
}
function stopBench(why) {
  const b = bench;
  if (!b) return;
  bench = null; weighed = null;
  for (const m of benchHid) m.visible = true;   // в творческом режиме звери стоят и сами не покажутся
  benchHid = [];
  document.body.classList.remove('benching');
  [Q.scale, Q.density] = benchQ; grass.setDensity(Q.density); applyRes(); calmQuality();
  input.release(); input.poll(); lag.after('сразу после замера');
  if (why) return toast(why);
  const r = { ...b.result(), version: (window.BezdnaApp?.version() || 'браузер').slice(0, 7), world: server?.id || '', t: Date.now(),
    setup: `графика ${{ low: 'лёгкая', auto: 'авто', high: 'чёткая' }[Q.mode]}, растительность ${vegDist} м, экран ${innerWidth}×${innerHeight}` };
  showBench(r, benchBook.add(r));
}
function benchView(pose, now) {
  camera.position.fromArray(pose.p); camera.lookAt(...pose.l);
  player.m.root.visible = player.haloPts.visible = false;
  for (const v of [remote, botsView]) if (v) for (const q of v.list.values()) q.m.root.visible = false;
  for (const m of beastMeshes()) m.visible = false;   // звери бродят где хотят: с ними каждый замер был бы другим
  prepareWorld(now, 0, true, camera.position);
  // обычно дальность деревьев-великанов и гнёзд считается от героя: в замере — от камеры, иначе цифры зависели бы от того, где он стоит
  if (expedition.valley) { expedition.canopy?.updateRange(camera.position); expedition.nests?.(camera.position, true, Date.now()); }
  starter.near(camera.position);
  lift.draw(0, camera.position);
  renderer.info.reset(); camera.updateMatrixWorld();
}
function benchFrame(now, gap) {
  const pose = bench.step(gap, benchCode), t = performance.now();
  if (!pose) return stopBench();
  setText('benchText', `Замер скорости: ${bench.leg.id}, ${bench.i + 1} из ${bench.total}`);
  benchView(pose, now);
  weighed = null; paint(gap);
  if (weighed) bench.weigh(weighed);
  gpuWatch?.frame();
  benchCode = performance.now() - t;
}
// Вес кадра с этой точки: так tests/places.cjs проверяет пределы мест
function weighAt(pose) {
  const now = performance.now();
  benchView(pose, now); weighT = 500; paint();
  return { verts: weighed.verts, calls: weighed.calls, kinds: weighed.kinds };
}
function showBench(r, was) {
  const c = was && compare(was, r), num = (v) => String(v).replace('.', ','), box = $('benchRows');
  $('benchTitle').textContent = c ? c.text : 'Замер готов';
  $('benchNote').textContent = c ? (was.version === r.version ? 'Сравнил с прошлым замером этой же версии.' : `Сравнил с версией ${was.version}.`) : 'Это первый замер. После обновления сделай ещё один, и игра покажет, что изменилось.';
  box.replaceChildren();
  const row = (name, v, turn = 0) => { const a = document.createElement('div'), b = document.createElement('span'), d = document.createElement('strong'); b.textContent = name; d.textContent = v; a.className = turn > 0 ? 'bad' : turn < 0 ? 'good' : ''; a.append(b, d); box.append(a); };
  row('Кадров в секунду', c ? `${was.all.fps} → ${r.all.fps}` : r.all.fps);
  for (const q of c ? c.rows : [{ name: 'Видеокарта', b: r.all.gpu, unit: ' мс' }, { name: 'Код', b: r.all.code, unit: ' мс' }, { name: 'Опоздавшие кадры', b: r.all.late, unit: '%' }])
    row(q.name, c ? `${num(q.a)} → ${num(q.b)}${q.unit}${q.turn > 0 ? ', хуже' : q.turn < 0 ? ', лучше' : ', так же'}` : num(q.b) + q.unit, q.turn);
  const worst = [...r.legs].sort((a, b) => b.gpu - a.gpu)[0];
  row('Тяжелее всего видеокарте', `${worst.id}, ${num(worst.gpu)} мс`);
  $('benchCopy').textContent = 'Скопировать';
  $('benchCopy').onclick = async () => { $('benchCopy').textContent = await copyText([...lagHead(), ...(was ? line(was) : []), ...line(r)].join('\n')) ? 'Скопировано, вставь в чат' : 'Не вышло скопировать'; };
  $('benchDialog').showModal();
}
$('benchRun').addEventListener('click', startBench);
$('benchStop').addEventListener('click', () => stopBench('Замер остановлен'));
$('benchClose').addEventListener('click', () => $('benchDialog').close());
addEventListener('visibilitychange', () => { if (document.hidden) stopBench('Замер прерван: игру свернули'); });
// Мир без рук: из каждой пачки деревьев и камней — только те, что попадают в кадр
let packs = null;
// Из метро и из пещер у его ворот мира наверху не видно: кругом скала. Пещеру рисуем, только когда рядом ворота
const FAR_PARTS = new Set(['горы и провал', 'лес и камни', 'лагерь', 'вода и небо', 'трава', 'украшения', 'деревья и камни долины', 'звери и пауки']), hid = [];
function drawScene() {
  const st = lift?.station;
  if (st?.rooms || (st?.byGate && camera.position.y < -200)) for (const o of scene.children) {
    const part = o.userData.part;
    if (o.visible && (FAR_PARTS.has(part) || (part === 'пещера' && !st.byGate))) { o.visible = false; hid.push(o); }
  }
  // В данже у луча — то же самое: долина за скалой
  const deep = lift?.crypt.inside, hide = (o) => { if (o.visible) { o.visible = false; hid.push(o); } };
  if (deep) for (const o of scene.children) if (FAR_PARTS.has(o.userData.part) || o.userData.part === 'пещера' || o.name === 'underworld' || (o.layers.mask === 1 << VALLEY_LAYER && o !== lift.crypt.root)) hide(o);
  if (deep || st?.rooms) for (const o of travelers.children) if (o.name === 'гнёзда' || o.name === 'Роща у луча' || o.userData.part === 'храм') hide(o);
  (packs ||= new InstanceCull(scene)).before(camera);
  renderer.render(scene, camera);
  packs.after();
  for (const o of hid) o.visible = true;
  hid.length = 0;
}

let titleStage, waitingForCave = false, waitingForHall = false;
let ready = false; // мир построен
// что ещё меняет картинку на экране: по этим пометкам журнал лагов объясняет рывки вне кода игры
let bagWas = false, mapWas = false, panelWas = false;
function lagNotes() {
  if (inv.open !== bagWas) { bagWas = inv.open; lag.note(bagWas ? 'открыл рюкзак' : 'закрыл рюкзак'); }
  if (gameMap.open !== mapWas) { mapWas = gameMap.open; lag.note(mapWas ? 'открыл карту' : 'закрыл карту'); }
  if ($('panel').hidden === panelWas) { panelWas = !panelWas; lag.note(panelWas ? 'открыл настройки' : 'закрыл настройки'); }
  if (document.getElementsByClassName('dragItem').length) lag.note('тащил вещь');
  if (fires.mesh.visible) lag.note('рядом огонь');
  if (vitals.flash > 0) lag.note('красная вспышка от удара');
}
// Что видно с этого места: куски мира, свет, туман и слои камеры. eye — вокруг кого растёт трава (герой, а в замере камера)
function prepareWorld(now, dt, caveReady, eye) {
  // под землёй горы большого мира не видны: их куски там не строим
  if (!expedition.inside && eye.y > -330) updateOuter(eye.x, eye.z);
  updateFloraDist(camera.position.x, camera.position.z, vegDist);
  U.uCenter.value.copy(eye);
  U.uPlayer.value.copy(eye);
  clouds.rotation.y += dt * 0.003;

  updateZones();
  deep.cull(camera.position);
  if (Q.mode !== 'low') { const c = camera.position; deep.lights(c.x, c.y, c.z, U.uGlowP.value, U.uGlowC.value, GLOW_N, now / 1000, U.uGlowB.value); }
  if (caveReady) caveCull(camera.position);
  {
    // в пещере фон — тёмная мгла, а не небо: там, где дальние куски скрыты, не светит голубая дыра
    const cp = camera.position, inCave = cp.y < -173 && Math.hypot(cp.x, cp.z) > 64, inUW = uwTick(cp);
    const bg = expedition.inside ? 3 : inUW ? 2 : inCave ? 1 : 0;
    // трава как наверху — и в долине у луча (карта пола долины строится один раз, когда долина готова)
    if (UW.ready && !grass.valley && valleyGrassMap(inUW ? Infinity : 2)) grass.addValley(scene, valleyGrassMap(), [UW.CX, UW.CZ, UW.grassExt, UW.Y0], VALLEY_LAYER);
    grass.showValley(inUW && !expedition.inside);
    if (expedition.inside || (expedition.valley && inUW)) {
      U.uUW.value.w=1;
      travelers.traverseVisible(o=>o.layers.enable(L_TRAVELERS));
      camera.layers.set(L_TRAVELERS);
      if (!expedition.inside) camera.layers.enable(VALLEY_LAYER);
    } else if (U.uFin.value.z && cp.x > -75) camera.layers.enable(VALLEY_LAYER);   // из хода к лучу долину видно целиком
    if (bg!==caveBg) {
      camera.far = bg === 3 ? 310 : 1400;
      camera.updateProjectionMatrix();
    }
    if (bg !== caveBg) { caveBg = bg; renderer.setClearColor(bg === 3 ? 0x659f9c : bg === 2 ? 0x7da79c : bg === 1 ? 0x0d0909 : 0x8c96aa); sky.visible = clouds.visible = !bg; } }
}
let last = 0, frames = 0, fpsT = 0, work = 0, debugCam = null;
function frame(now) {
  requestAnimationFrame(frame);
  const frameMs = now - last, dtMs = Math.min(100, frameMs);
  last = now;
  const dt = dtMs / 1000;
  if (!renderer) return;
  U.uTime.value = now / 1000;
  // Даже при открытом меню можно подключать порции уже рассчитанной геометрии.
  const caveT = performance.now(), caveReady = caveTick(waitingForCave ? 5 : 2), caveMs = performance.now() - caveT;
  if (!running) { lag.skip(); if (!starting) titleStage?.draw(now); return; }
  if (opening) return lag.skip();   // собираем долину под экраном загрузки
  if (probing) return lag.skip();   // идёт проверка видеокарты: игра на паузе
  if (lost) { stopBench('Замер прерван: телефон забрал видеопамять'); return lag.skip(); }   // картинки нет: игра ждёт, а не идёт вслепую
  if (bench) { lag.skip(); return benchFrame(now, frameMs); }
  if ($('benchDialog').open) return lag.skip();   // читаем итог замера: игра ещё на паузе
  if (hidden > 0) { hidden--; lag.skip(); }
  lag.begin(frameMs, performance.now() - now);
  lag.add('загрузка пещеры', caveMs);
  adaptQuality(dtMs);
  const began = performance.now();

  coop.tick(dt, expedition.inside);
  remote?.update(dt, coop.peers, camera, player.pos, expedition.inside);
  lag.mark('игра вместе');
  if (bots) {
    bots.update(dt);
    botsView.update(dt, bots.peers, camera, player.pos, expedition.inside);
    savePlace(dt);
    lag.mark('боты');
  }
  if (campUI.open || expedition.ledger.open || workshop.dialog.open) { lag.skip(); input.setAuto(false); input.poll(); return; }
  const p = player.pos;
  const wait = !caveReady && !creative.on && p.y < -160 && TUNNELS.some(t => {
    const [along, side] = tunLocal(t,p.x,p.z);
    return along > 1 && along < 12 && Math.abs(side) < t.hw * 1.6;
  });
  const part = !creative.on && [lift.station, lift.crypt].find((q) => !q.done && q.here), hall = !wait && !!part;   // вошли туда, где станция ещё не вылеплена
  if (hall) part.start();
  if (hall !== waitingForHall || wait !== waitingForCave) {
    waitingForCave = wait; waitingForHall = hall;
    $('loading').classList.toggle('hide', !wait && !hall);
    if (wait || hall) $('loadText').textContent = hall ? (part === lift.crypt ? 'Готовим комнаты…' : 'Готовим станцию…') : 'Готовим проход…';
  }
  if (wait || hall) {
    const pct = Math.floor((hall ? part.progress : caveProgress())*100)+'%';
    setText('loadPct',pct); setCss('loadFill','width',pct);
    return lag.skip();
  }
  const inp = input.poll();
  inp.lookX /= scope.zoom; inp.lookY /= scope.zoom;   // в трубу поворачиваемся плавнее во столько же раз
  player.held = inv.held ? inv.held.id : null;
  player.sack = inv.pack; player.worn = wearCode(inv.wearing);
  player.hasGlider = !creative.on && inv.count('glider') > 0;
  if (creative.on) player.gliding = null;
  if (creative.on || falling) hold.cancel();
  if (creative.on) { creative.fly(dt, inp, yaw, pitch); salvage.update(dt, false, false); }
  else if (!falling) {
    if (expedition.tryVineGrab(dt, inp.grab)) inp.grab = false;
    lift.before(dt, inp);
    yaw += lift.station.turn;   // поезд поворачивает — взгляд вместе с ним
    spiders.before(dt, inp);
    lag.mark('действия');
    player.update(dt, inp, yaw);
    lag.mark('движение героя');
    if (player.climbing || player.swimming || player.ride || player.down || player.web) input.setCrouch(false);
    if (player.climbing || player.ride || player.down || player.web) input.setAuto(false);   // бежал сам и упёрся — дальше решает игрок
    lift.after();
    rivals?.update(dt);
    // ящики, сундуки и рюкзаки открываются, только когда заполнится кружок
    const box = openable(act, things()), opened = hold.update(dt, inp.chop, inp.chop && !actHeld, box);
    player.rummage = hold.k > 0 && inp.chop;   // руки роются, пока заполняется кружок
    if (opened) { input.chop = false; player.gesture('use'); }   // откроется окно, и отпускание кнопки может до неё не дойти
    duel?.update(dt, act === 'fight' && inp.chop, yaw);
    shover?.update(dt, act === 'push' && inp.chop, yaw);
    wood.update(dt, act === 'chop' && inp.chop);
    base.strike(dt, act === 'raid' && inp.chop, !actHeld);
    mine.update(dt, act === 'mine' && inp.chop);
    deep.update(dt, act === 'deep' && inp.chop, act === 'deep' && inp.chop && !actHeld);
    lag.mark('действия');
    jelly.update(dt, act === 'hunt' && inp.chop);
    if (caveReady) spiders.update(dt, act === 'spider' && inp.chop, hurtable(), act === 'silk' && inp.chop && !actHeld, camera.position);
    beasts.update(dt, act === 'beast' && inp.chop, hurtable(), camera.position, !expedition.inside);
    lag.mark('звери и пауки');
    if ((act === 'pick' || act === 'berry') && inp.chop && !actHeld) player.gesture('grab');
    picks.update(act === 'pick' && inp.chop && !actHeld);
    berries.update(act === 'berry' && inp.chop && !actHeld);
    for (const c of cotton) c.update(act === 'cotton' && inp.chop && !actHeld);
    chest.update(dt, act === 'chest' && opened);
    town.update(dt);
    salvage.update(dt, act === 'salvage' && inp.chop, !actHeld);
    campUI.strike(dt, act === 'camp' && inp.chop);
    // нажатие (не удержание) кнопки действия рядом с жителем или доской
    if (inp.chop && actHeld && act==='expedition' && expedition.near?.shoot && inv.held?.id==='axe' && !expedition.vine && !expedition.chopDelay) expedition.act();
    if (box ? opened : inp.chop && !actHeld) {
      const g = !box && gestureOf(act);
      if (g) player.gesture(g);
      if (act === 'talk' || act === 'board' || act === 'heart') { if (talkOpen) closeTalk(); else showTalk(act); }
      else if (act === 'lift') { if (talkOpen) closeTalk(); else if (lift.act()) showTalk('lift'); }
      else if (act === 'workshop' && town.station) {
        toggleCraft(false);
        if (inv.open) { inv.open = false; inv.pick = -1; inv.onChange(); }
        workshop.open(town.station);
      }
      else if (act === 'camp') campUI.interact();
      else if (act === 'repair') toggleCraft(true);
      else if (act === 'expedition') expedition.act();
      else if (act === 'build') base.place();
      else if (act === 'bomb') bombs.place();
      else if (act === 'door') base.toggleDoor();
      else if (act === 'learn') craft.learn();
      else if (act === 'eat' && inv.held) vitals.eat(inv, inv.held.id, toast);
      else if (act === 'remains') starter.open();
      else if (act === 'use') starter.use(camera);
      else if (act === 'look') pressScope();
      else if (act === 'fish') fishing.press();
    }
    // держишь кнопку — выстрелит, как только зарядится
    if (inp.chop && act === 'shoot') { if (arms.up || zapper.up) (arms.up ? arms : zapper).press(camera, firstPerson, !actHeld); else if (bow.bolts || !actHeld) bow.shoot(camera, firstPerson); }
    if ((bow.aimT > 0 || arms.aimT > 0 || zapper.aimT > 0) && !firstPerson) player.facing = yaw - Math.PI;
    if (scope.on) player.facing = yaw - Math.PI;   // друзья видят, куда он смотрит
    actHeld = inp.chop;
    vitals.update(dt);
  }
  if (!falling && !creative.on) {
    if (inDeadlyFog(player.pos)) vitals.hurt(HP.fog * dt, 'fog');
    if (inBeam(player.pos)) vitals.hurt(HP.max, 'beam');
    if (vitals.dead) {
      if (campUI.open) campUI.dialog.close();
      die();
      return;
    }
    // Выход за игровую границу сам по себе не отнимает вещи.
    if (!inRift(p) && (p.y < (uwInside(p.x,p.z,p.y+60) ? UW_FALL_Y : -400) || player.fell)) {
      falling = true;
      $('msg').textContent = 'Возвращаемся на последний уступ';
      $('msg').classList.add('show');
    }
  }
  if (falling) {
    fade = Math.min(1, fade + dt * 1.6);
    if (fade >= 1) { player.respawn(); camSmDt = -1; falling = false; setTimeout(() => $('msg').classList.remove('show'), 2600); }
  } else fade = Math.max(0, fade - dt * 1.2);
  setCss('fade', 'opacity', fade.toFixed(2));

  lag.mark('действия');
  expedition.update(dt);
  campView.update(yaw - inp.lookX, creative.on);
  bombs.update(dt, yaw - inp.lookX);
  bow.update(dt);
  fishing.update(dt, yaw - inp.lookX, pitch, !creative.on && !falling);
  arms.update(dt);
  zapper.update(dt);
  fires.update(dt);
  lag.mark('вещи и огонь');
  updateCamera(dt, inp);
  lag.mark('камера');
  lift.update(dt, act === 'lift' && inp.chop && !creative.on && !falling, camera);
  if (!creative.on) starter.update(dt, camera);
  base.update(dt, camera, yaw);
  lag.mark('постройки');
  if (creative.on) { creative.camera(yaw, pitch); hands.hide(); }
  if (debugCam) { camera.position.fromArray(debugCam.p); camera.lookAt(debugCam.l[0], debugCam.l[1], debugCam.l[2]); }
  // камера прижата вплотную — героя прячем, чтобы не смотреть изнутри его головы
  // камера у самой головы — героя прячем; с запасом (0.55 / 0.8 м), чтобы он не мигал у стены
  heroShown = camCur > (heroShown ? 0.55 : 0.8);
  const body = !creative.on && !firstPerson && (heroShown || !!debugCam), overhead = firstPerson && !creative.on && player.glideK > 0;
  player.m.root.visible = body || overhead;
  player.m.rig.visible = !overhead;   // от первого лица над головой видно только крыло, стойки рисуют руки (fphands.js)
  player.m.wing.children[1].visible = !overhead;
  player.m.wing.position.set(0, overhead ? -0.32 : 0, overhead ? 0.55 : 0);
  player.haloPts.visible = body;

  prepareWorld(now, dt, caveReady, player.pos);
  if (body) strikes.follow(player.m, player.acts, dt, camera.position);
  strikes.update(dt, camera);
  drawHold();
  fishing.draw(camera, firstPerson ? hands.point('rod', TIP, camera, _rodTip) : null);
  if (bots) fishing.drawOthers(expedition.inside ? [] : bots.floats(botsView.list, camera.position), camera);
  lag.mark('подготовка мира');
  renderer.info.reset(); // общая статистика мира и рук
  camera.updateMatrixWorld(); remote?.cull(camera); if (bots) botsView.cull(camera);
  paint(frameMs);
  (gpuWatch ||= new GpuWatch(renderer.getContext(), (at, ms) => { if (bench) bench.gpu(ms); else { lag.drew(at, ms); perf.gpu(ms); } })).frame();
  lag.mark(DRAW);
  updateSound(dt, player, camera, !falling && !creative.on, expedition); // руки от первого лица — поверх всего
  updateHud(dt);
  lagNotes();
  lag.mark('звук и кнопки');

  work += performance.now() - began;
  frames++; fpsT += frameMs;
  if (fpsT > 500) {
    const pp = player.pos, ri = renderer.info.render;
    // координаты, высота, куда смотрит герой и нагрузка — чтобы по скриншоту сразу видно, где это и что тормозит
    setText('fps', `${Math.round((frames * 1000) / fpsT)} FPS\n${pp.x.toFixed(0)} ${pp.y.toFixed(0)} ${pp.z.toFixed(0)}\nyaw ${player.facing.toFixed(2)}\n${ri.calls} вызовов · ${Math.round(ri.triangles / 1000)}k△\nкадр ${(work / frames).toFixed(1)} мс · чёткость ${Math.round(Q.scale * 100)}%${losses ? ' · сбросов ' + losses : ''}`);
    frames = 0; fpsT = work = 0;
  }
}

// ---- интерфейс ----

// Вход в игру — тоже за экраном загрузки: сначала собираем шейдеры и прогоняем кадр во все стороны
// (геометрия и текстуры уходят в видеокарту), и только потом показываем мир — без лагов первых секунд
let starting = false, warmed = false, hidden = 0;   // hidden — сколько ещё кадров прячем за экраном загрузки
// Прогрев: собираем шейдеры и один раз рисуем всё вокруг, чтобы видеокарта получила мир сразу, а не кусками на ходу
async function warmUp(pct, text) {
  hands.hide();
  // звери: фигуры лепим сейчас, а не когда зверь впервые покажется
  for (const kind of beasts.kinds) { beasts.warm(kind); await loadStep(pct, text); }
  // собираем всё, включая шахты, — без лагов на спуске
  camera.layers.enableAll();
  deep.cull(camera.position);
  if (renderer.compileAsync) await renderer.compileAsync(scene, camera);
  else renderer.compile(scene, camera);
  await loadStep(pct, text);
  firstDraw(renderer, scene, camera);
  hands.warm((s) => { renderer.compile(s, camera); firstDraw(renderer, s, camera); });
  await loadStep(pct, text);
  // кадр в 6 сторон с широким углом: всё вокруг героя один раз отрисовано
  const fov = camera.fov, q = camera.quaternion.clone(), pos = camera.position.clone();
  camera.fov = 100; camera.updateProjectionMatrix();
  for (let i = 0; i < 6; i++) {
    const a = (i / 4) * Math.PI * 2;
    if (i < 4) camera.lookAt(pos.x + Math.sin(a), pos.y, pos.z + Math.cos(a));
    else camera.lookAt(pos.x + 0.01, pos.y + (i === 4 ? -1 : 1), pos.z);
    renderer.render(scene, camera);
    await loadStep(pct + (95 - pct) * (i + 1) / 6, text);
  }
  beasts.warmed();
  camera.fov = fov; camera.updateProjectionMatrix(); camera.quaternion.copy(q);
  warmed = true;
}
// ---- телефон забрал видеопамять ----
// Android отнимает её у свёрнутой игры. Раньше мир возвращался по кусочку прямо на ходу: каждый поворот
// камеры и каждое новое место дёргались. Теперь возвращаем всё сразу, под экраном загрузки.
let lost = false, losses = 0, lostT = 0;
function onLost() {
  lost = true; losses++; warmed = false; lag.losses++;
  if (!running) return;
  input.release();
  $('loadText').textContent = 'Возвращаем картинку…';
  $('loadFill').style.width = '0%'; $('loadPct').textContent = '';
  $('loading').classList.remove('hide');
  waitBack();
}
// Видеокарта так и не вернулась — перезапускаем игру: лучше загрузка, чем чёрный экран
function waitBack() {
  clearTimeout(lostT);
  lostT = setTimeout(() => {
    if (!lost || renderer.getContext().isContextLost() === false) return;
    if (document.hidden) return waitBack();
    bots?.save(); store.flush(); location.reload();
  }, 10000);
}
addEventListener('visibilitychange', () => { if (lost && running && !document.hidden) waitBack(); });   // отсчёт — с возврата в игру
async function onRestored() {
  clearTimeout(lostT);
  renderer.info.autoReset = false;
  const n = losses;
  if (running) {
    try { await warmUp(15, 'Возвращаем картинку…'); } catch (e) { console.warn(e); }
    if (n !== losses) return;   // пока грели, забрали ещё раз — закончит следующий возврат
    $('loading').classList.add('hide');
    calmQuality();
  }
  lost = false;
}
// ---- первый приход в долину ----
// Деревья, храм, бочки и шейдеры долины готовились за один кадр: на телефоне игра замирала на 4 секунды.
// Теперь это делается по частям под экраном загрузки. then — что сделать, когда долина готова
let opening = false;
function openValley(then) {
  if (opening) return true;
  if (!running || starting || lost) return false;
  opening = true; input.release();
  $('loading').classList.remove('hide');
  (async () => {
    let n = 0;
    try {
      await loadStep(5, 'Готовим долину…');
      for (const _ of expedition.valleySteps()) await loadStep(Math.min(50, 5 + 6 * ++n), 'Готовим долину…');
      if (!salvage.view) salvage.prepare();
      await loadStep(52, 'Готовим долину…');
      then?.(); expedition.update(0);
      updateCamera(1 / 60, { lookX: 0, lookY: 0 }); prepareWorld(performance.now(), 0, true, player.pos);
      await warmUp(55, 'Готовим долину…');
    } catch (e) { console.warn(e); }
    hidden = 8; opening = false;   // первые кадры долгие: карта, звери
    for (let k = 0; hidden > 0 && k < 100; k++) await new Promise((r) => setTimeout(r, 40));
    hidden = 0;
    if (!lost && !waitingForHall && !waitingForCave) $('loading').classList.add('hide');
  })();
  return true;
}
// ---- сервер с ботами ----
// Начинаем там же, где вышли; в первый раз — у луча, с топором и киркой: внизу камень без кирки не добыть
function serverKit() {
  for (const id of ['axe', 'pickaxe']) if (!inv.count(id)) inv.add(id, 1);
}
let placeT = 0;
function savePlace(dt) {
  if ((placeT += dt) < 5) return;
  placeT = 0;
  const p = player.pos;
  if (player.grounded && !falling && !survival.state.death && !expedition.inside) store.set('bezdna.place', JSON.stringify([p.x, p.y, p.z, yaw].map((v) => +v.toFixed(2))));
}
async function openBots() {
  for (let n = 0; !UW.ready && n < 600; n++) { await loadStep(5 + Math.min(60, n), 'Готовим долину…'); await new Promise((r) => setTimeout(r, 100)); }
  if (!UW.ready) throw new Error('долина не загрузилась');
  expedition.prepareValley();
  await loadStep(70, 'Соседи просыпаются…');
  let at = null;
  try { at = JSON.parse(store.get('bezdna.place', 'null')); } catch (_) { /* начнём у луча */ }
  // после обновления скал на старом месте может оказаться камень
  const out = Array.isArray(at) && outOfRock(at[0], at[1], at[2]);
  if (out) { at[0] = out[0]; at[1] = out[1] + 0.1; at[2] = out[2]; }
  if (Array.isArray(at) && at.every(Number.isFinite)) travel(at.slice(0, 3), at[3], 0.2);
  else { expedition.home(); serverKit(); }
  const low = (t) => t.y < -300;
  const eye = new THREE.Vector3();
  bots = new Bots({
    hero: { hurt: (n) => { if (!creative.on) vitals.hurt(n, 'bot'); }, dead: () => vitals.dead || falling || creative.on, hp: () => vitals.hp, god: () => vitals.god }, say: toast,
    // на экране ли точка: за спиной и далеко игрок бота не видит
    seen: (p) => { const d = eye.copy(p).sub(camera.position).length(); return d < 6 || (d < 70 && eye.divideScalar(d).dot(camera.getWorldDirection(new THREE.Vector3())) > 0.45); },
    world, store, player, cast: server.cast, raids: !server.calm, clan: server.clan, trees: wood.trees.filter(low), rocks: mine.list.filter((t) => low(t) && !t.ore),
    giants: expedition.grove.trees, shoots: () => expedition.freeShoots(), cutShoot: (n, x, z) => expedition.cutShoot(n, x, z), lift, finds: () => deep.byId.values(), cotton: () => cotton.slice(1).flatMap((c) => c.items), animals: () => beasts.game(), iron: mine.list.filter((t) => t.ore && uwInside(t.x, t.z, t.y + 1)),
    slug: (o, v) => zapper.launch(o, v, false),
    arrow: (o, v, hot) => Object.assign(bow.launch(o, v, false, hot), { keep: true }), crack: (i) => salvage.shake(i),
    up: { log: wood.trees.filter((t) => t.y > -20), stone: mine.list.filter((t) => t.y > -20 && !t.ore) },
    shake: (kind, t, b) => (kind === 'log' ? wood.shake(t, b.av.pos) : mine.shake(t)),
  });
  duel = new Duel({ player, bots });
  shover = new Shover({ player, foes: bots });
  botsView = new RemotePlayers(travelers, $('peerNames'), strikes);
  addEventListener('visibilitychange', () => { if (document.hidden) bots?.save(); }, true);   // раньше, чем store пишет на диск
  addEventListener('pagehide', () => bots?.save(), true);
  lift.station.crowd = () => bots.list.map((b) => b.av);
//#личное
  window.__game.bots = bots; window.__game.duel = duel;
//#конец
}
const serverList = new ServerList($('serverDialog'), {
  raw: localStorage, ns: NS, traits: TRAITS, openCoop: () => openCoop(), play: () => start(),
  live: (id) => bots?.status(id), diary: () => bots?.diary, news: () => bots?.clan && bots.clanLine(),
  leave: () => { bots?.save(); store.flush(); },
});
$('serversOpen').addEventListener('click', () => serverList.open());

async function start() {
  setPanelOpen(false);
  if (starting || running) return;
  starting = true;
  const L = $('loading');
  loadStep(10, 'Входим в мир…');
  L.classList.remove('hide');
  $('menu').classList.add('hide');
  if (server && !bots) try { await openBots(); } catch (e) { console.error(e); toast('Боты не проснулись: ' + e.message); }
  yaw = player.facing + Math.PI; // камера встаёт за спину героя
  if (!warmed && !expedition.inside) try {
    updateCamera(1 / 60, { lookX: 0, lookY: 0 });
    await warmUp(55, 'Входим в мир…');
  } catch (e) { console.warn(e); }
  titleStage?.sleep(true);
  // первые кадры — самые долгие: собираются дома, трава долины, просыпаются боты. Пусть пройдут под экраном загрузки
  hidden = 8; running = true;
  for (let n = 0; hidden > 0 && n < 100; n++) await new Promise((r) => setTimeout(r, 40));
  hidden = 0;
  await loadStep(100, 'Готово!');
  $('hud').classList.add('show');
  frames = fpsT = work = 0;
  lag.after('сразу после входа');
  setTitleMusic(false);
  if (survival.state.death) showDeath();
  if (wiped) { wiped = false; toast('На сервере был вайп: все начинают заново'); }
  starting = false;
  L.classList.add('hide');
}
$('play').addEventListener('click', start);

// ---- игра вместе: меню и связь ----
let coopError = '';
function setupCoop() {
  remote = new RemotePlayers(travelers, $('peerNames'), strikes);
  coop.player = player;
  // на серверах вместо игроков боты, у них своя драка (openBots)
  if (!server) {
    rivals = new Rivals({ coop, player, vitals, can: hurtable, inside: () => expedition.inside, say: toast });
    duel = new Duel({ player, bots: rivals });
    shover = new Shover({ player, foes: rivals });
  }
  coop.onPvp = paintCoop;
  coop.onToast = (t) => { if (running) toast(t); };
  coop.onRoster = paintCoop;
  coop.onFound = paintFound;
  coop.onLost = (why) => {
    // хозяин пропал: сохраняем рюкзак и возвращаемся в свой мир
    sessionStorage.removeItem(JOIN_KEY);
    toast(why + ' · возвращаемся в свой мир');
    $('loadText').textContent = why;
    setTimeout(() => { store.flush(); location.reload(); }, 2500);
  };
  setInterval(() => coop.keepAlive(), 1000);
  if (guestWelcome) {
    // встаём рядом с хозяином, если он не в экспедиции и не в долине (там свои места)
    const P = guestWelcome.hostPose;
    if (P && !guestWelcome.hostInside && P[1] > -200) {
      player.pos.set(P[0] + 1.2, P[1] + 0.5, P[2] + 0.8);
      player.leaveFly();
      player.safe.copy(player.pos);
      player.viewPos.copy(player.pos);
    }
    $('playText').textContent = 'Играть у ' + coop.hostName;
    $('newgame').hidden = true;
  }
  paintCoop();
  if (coopError) { openCoop(); showCoopError(coopError); }
}
const coopDialog = $('coopDialog');
const colorCss = (c) => '#' + (+c || 0).toString(16).padStart(6, '0');
function showCoopError(t) { $('coopErr').hidden = !t; $('coopErr').textContent = t || ''; }
function coopView(v) { for (const id of ['coopNoApp', 'coopStart', 'coopHosting', 'coopFinding', 'coopGuest']) $(id).hidden = id !== v; }
function rosterHtml(el) {
  el.replaceChildren();
  const me = { id: world.me, name: coop.name, color: +store.get('bezdna.color', SKIN_COLORS[0]) };
  for (const p of [me, ...coop.peers.values()]) {
    const li = document.createElement('li'), dot = document.createElement('i'), sm = document.createElement('small');
    dot.style.background = colorCss(p.color);
    sm.textContent = p.id === me.id ? 'это ты' : coop.role === 'guest' && p.id === coop.hostId ? 'хозяин' : '';
    li.append(dot, document.createTextNode(p.name), sm);
    el.appendChild(li);
  }
}
function paintCoop() {
  const n = coop.count, on = coop.role !== 'solo' && n > 1;
  $('coopPill').hidden = !on;
  if (on) $('coopPill').innerHTML = withIcons('👥 ' + n);
  if (coop.role === 'host') { rosterHtml($('coopRoster')); $('coopPvp').checked = coop.pvp; }
  if (coop.role === 'guest') { rosterHtml($('coopRoster2')); $('coopPvpText').innerHTML = withIcons(coop.pvp ? '⚔️ Драки между игроками включены' : '🕊️ Драки между игроками выключены'); }
}
let foundKey = '';
function paintFound() {
  const list = $('coopFound'), now = Date.now();
  const games = [...coop.found.values()].filter((g) => now - g.at < 5000);
  // перерисовываем, только когда список поменялся: иначе кнопка исчезнет прямо под пальцем
  const key = games.map((g) => g.addr + g.players + g.name).join(';');
  if (key === foundKey && list.children.length === games.length) return;
  foundKey = key;
  list.replaceChildren();
  for (const g of games) {
    const li = document.createElement('li'), b = document.createElement('button'), sm = document.createElement('small');
    sm.textContent = g.players + ' из 4';
    b.append(document.createTextNode(g.name), sm);
    b.addEventListener('click', () => joinGame(g.addr));
    li.appendChild(b);
    list.appendChild(li);
  }
  $('coopFindText').textContent = list.children.length ? 'Нажми на игру, чтобы войти:' : 'Ищем игры рядом…';
}
let findT = 0;
function stopFind() { clearInterval(findT); findT = 0; coop.net?.scan(false); }
function openCoop() {
  showCoopError('');
  $('coopNick').value = !PLAY && coop.name === 'Игрок' && !store.get('bezdna.nick', '') ? '' : coop.name;
  if (!coop.net) coopView('coopNoApp');
  else if (coop.role === 'host') { coopView('coopHosting'); $('coopAddr').textContent = coop.addrs.join(', ') || '—'; }
  else if (coop.role === 'guest') { coopView('coopGuest'); $('coopHostName').textContent = coop.hostName; }
  else coopView('coopStart');
  paintCoop();
  if (!coopDialog.open) coopDialog.showModal();
}
if (PLAY) {   // имя из списка вместо строки ввода
  const pick = document.createElement('select');
  pick.id = 'coopNick';
  pick.append(...NAMES.map((n) => new Option(n)));
  $('coopNick').replaceWith(pick);
}
function saveNick() { coop.name = $('coopNick').value; }
function joinGame(addr) {
  if (!addr) return;
  stopFind();
  // мир гостя строится заново уже из мира хозяина: сохраняем своё и перезапускаемся
  sessionStorage.setItem(JOIN_KEY, addr.trim());
  store.flush();
  location.reload();
}
$('coopOpen').addEventListener('click', openCoop);
coopDialog.querySelector('.dismiss').addEventListener('click', () => { stopFind(); coopDialog.close(); });
coopDialog.addEventListener('close', stopFind);
$('coopNick').addEventListener('change', saveNick);
$('coopHost').addEventListener('click', () => {
  saveNick(); showCoopError('');
  try {
    coop.addrs = coop.startHost(world, { color: +store.get('bezdna.color', SKIN_COLORS[0]) });
    openCoop();
  } catch (e) { showCoopError('Не получилось открыть игру: ' + e.message); }
});
$('coopFind').addEventListener('click', () => {
  saveNick(); showCoopError('');
  coopView('coopFinding');
  coop.found.clear(); paintFound();
  coop.net.scan(true);
  // во вкладках браузера ищем запросом, на телефоне хозяин сам кричит раз в секунду
  findT = setInterval(() => { if (coop.net.kind === 'tab') coop.net.scan(true); paintFound(); }, 1000);
});
$('coopBack').addEventListener('click', () => { stopFind(); coopView('coopStart'); });
$('coopJoinIp').addEventListener('click', () => joinGame($('coopIp').value));
$('coopPvp').addEventListener('change', (e) => coop.setPvp(e.target.checked));
$('coopClose').addEventListener('click', () => { coop.stopHost(); coopView('coopStart'); paintCoop(); });
$('coopLeave').addEventListener('click', () => { sessionStorage.removeItem(JOIN_KEY); coop.leave(); store.flush(); location.reload(); });
for (const id of ['coopGo', 'coopGo2']) $(id).addEventListener('click', () => { coopDialog.close(); start(); });
// есть ли что терять: сводка прогресса на главном экране
function hasProgress() { return !!survival.state.death || survival.mine.length > 0 || lift.fixed || Object.keys(town.salvage.sites).length > 0 || inv.count('log') > 0 || inv.count('stone') > 0 || town.state !== 'none' || !!expedition.state.visited || base.pieces.size>0; }
function menuEnter() {
  setPanelOpen(false);
  const m = $('menu');
  m.classList.remove('enter');
  void m.offsetWidth;
  m.classList.add('enter');
}
// Новая игра: стираем всё, что игрок изменил в мире, и строим его заново.
// Мир строится из зерна, поэтому «чистый» — это тот же мир без следов прошлой игры
$('newgame').addEventListener('click', () => $('confirm').classList.add('show'));
$('wipeNo').addEventListener('click', () => $('confirm').classList.remove('show'));
$('wipe').addEventListener('click', () => {
  store.flush();
  if (server) { pending.clear(); wipeServer(localStorage, NS, server.id); bots = null; location.reload(); return; }
  for (const k of ['bezdna.inv', 'bezdna.world', 'bezdna.axe', 'bezdna.me', 'bezdna.mineSeed', 'bezdna.hp', 'bezdna.starter', 'bezdna.expedition', 'bezdna.map']) store.del(k);
//#личное
  store.del('bezdna.admin');
//#конец
  location.reload();
});
$('tomenu').addEventListener('click', () => {
  if (creative) creative.toggle(false);
  running = false;
  lag.save();
  titleStage?.sleep(false);
  setTitleMusic(true);
  setPanelOpen(false);
  $('hud').classList.remove('show');
  $('menu').classList.remove('hide');
  $('playText').textContent = 'Продолжить';
  menuEnter();
  if (document.exitPointerLock) document.exitPointerLock();
});
function setPanelOpen(open) {
  $('panel').hidden = !open;
  $('panelShade').hidden = !open;
  $('gear').setAttribute('aria-expanded',String(open));
  document.body.classList.toggle('panelOpen',open);
  if (open) {
    lagButtons();
    $('toGrove').hidden = !(creative.on || (expedition.state.visited && !lift.fixed));
    $('stuck').hidden = creative.on || !lift.fixed || expedition.inside || player.pos.y > -40;
    $('stuck').textContent = STUCK;
    $('heroSettings').hidden = creative.on;
    $('suicide').textContent = SUICIDE;
//#личное
    $('admin').hidden = $('adminTip').hidden = !!guestWelcome;   // в гостях правила хозяина
//#конец
    $('panelCamera').textContent = firstPerson ? 'От первого лица' : 'От третьего лица';
    $('panelClose').focus();
  }
}
function closePanel() { setPanelOpen(false); $('gear').focus(); }
$('gear').addEventListener('click', () => setPanelOpen($('panel').hidden));
$('panelShade').addEventListener('click', closePanel);
$('panelClose').addEventListener('click', closePanel);
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !$('panel').hidden) closePanel();
});
$('ammo').addEventListener('click', () => { if (bow?.up && bow.both) bow.swap(); });
$('view').addEventListener('click', () => {
  if (scope.on) return;
  firstPerson = !firstPerson;
  $('panelCamera').textContent = firstPerson ? 'От первого лица' : 'От третьего лица';
});
// «Застрял»: в лагерь без подъёмника, но рюкзак остаётся на месте. Второе нажатие подтверждает.
const STUCK = 'Застрял — вернуться в лагерь';
$('stuck').addEventListener('click', () => {
  if (falling || !running || survival.state.death) return;
  const b = $('stuck'), sure = 'Рюкзак останется здесь. Точно?';
  if (b.textContent !== sure) { b.textContent = sure; return; }
  setPanelOpen(false);
  lift.leave();
  die();
  reviveAt('camp');
});
// «Возродиться»: обычная смерть — рюкзак остаётся на месте, место возрождения выбирает игрок.
const SUICIDE = 'Возродиться';
$('suicide').addEventListener('click', () => {
  if (falling || !running || creative.on || survival.state.death) return;
  const b = $('suicide'), sure = 'Вещи останутся здесь. Точно?';
  if (b.textContent !== sure) { b.textContent = sure; return; }
  die(); // окно смерти само закроет настройки
});
$('toGrove').addEventListener('click', () => {
  if (falling || !running) return;
  if (!UW.ready) return toast('Долина ещё загружается');
  setPanelOpen(false);
  if (creative.on) creative.toggle(false);
  expedition.toGrove();
});
//#личное
$('creaBtn').addEventListener('click', () => { if (creative) { setPanelOpen(false); player.ride = player.web = null; creative.toggle(true); } });
// Режим админа: бессмертие, а крафт, изучение, стройка и подъёмник бесплатны. Помнится отдельно в каждом мире
function setAdmin(on) {
  inv.free = on;
  vitals.setGod(on);
  store.set('bezdna.admin', on ? '1' : '');
  $('admin').setAttribute('aria-pressed', String(on));
}
$('admin').addEventListener('click', () => {
  if (!inv || survival.state.death) return;
  setAdmin(!inv.free);
  inv.changed();
  toast(inv.free ? 'Режим админа включён' : 'Режим админа выключен');
});
//#конец
$('showfps').addEventListener('click', () => {
  const hidden = $('fps').classList.toggle('hide');
  $('showfps').setAttribute('aria-pressed', String(!hidden));
});
// звук: включён по умолчанию, выбор запоминается
initSound(store);
const mixers = document.querySelectorAll('.levels');
for (const [key, label] of Object.entries({music:'Музыка', world:'Окружение', effects:'Действия'})) {
  const inputs = [];
  for (const box of mixers) {
    const row = document.createElement('label');
    row.innerHTML = label + '<input type="range" min="0" max="100" aria-label="'+label+'"><output></output>';
    const input = row.querySelector('input');
    inputs.push(input);
    input.value = soundState.levels[key];
    input.nextElementSibling.textContent = input.value + '%';
    input.oninput = () => {
      setVolume(key, input.valueAsNumber);
      for (const slider of inputs) {
        slider.value = input.value;
        slider.nextElementSibling.textContent = input.value + '%';
      }
    };
    input.onchange = () => {
      if (key === 'effects') sfx('equip');
      if (key === 'world') sfx('bird', .45);
    };
    box.append(row);
  }
}
// Интерфейс звучит один раз за нажатие. Игровые кнопки озвучиваются по результату действия.
document.addEventListener('click', e => {
  if (e.target.closest('#menu button, #panel button, .cards button, .exit, #gear') &&
      !e.target.closest('#menuSound, #sound, .make')) sfx('click', .75);
}, true);
const sndLabel = () => {
  for (const mixer of mixers) mixer.classList.toggle('muted', !soundOn());
  $('menuSound').setAttribute('aria-pressed', String(soundOn()));
  $('sound').setAttribute('aria-pressed', String(soundOn()));
};
$('sound').addEventListener('click', () => { setSoundOn(!soundOn()); sndLabel(); });
sndLabel();
{
  const dialog = $('settingsDialog');
  $('settingsOpen').addEventListener('click', () => { lagButtons(); dialog.showModal(); });
  dialog.querySelector('.dismiss').addEventListener('click', () => dialog.close());
}
bindAbout($('aboutDialog'));
if (window.BezdnaApp) { $('ver').hidden = false; $('ver').textContent = 'версия ' + (window.BezdnaApp.version() || '?').slice(0, 7); }
$('menuSound').addEventListener('click', () => $('sound').click());
document.querySelectorAll('[data-q]').forEach((b) => b.addEventListener('click', () => setQuality(b.dataset.q)));
// дальность растительности (деревья, кусты, грибы, камни): близко — легче для телефона
const VEG = { near: 70, mid: 130, far: 260 };
let vegDist = VEG[store.get('bezdna.veg', 'mid')] || VEG.mid;
function setVeg(v) {
  store.set('bezdna.veg', v); vegDist = VEG[v];
  document.querySelectorAll('[data-veg]').forEach((b) => b.classList.toggle('on', b.dataset.veg === v));
}
document.querySelectorAll('[data-veg]').forEach((b) => b.addEventListener('click', () => setVeg(b.dataset.veg)));
setVeg(store.get('bezdna.veg', 'mid'));
addEventListener('keydown', (e) => {
  if (!running || campUI.open || expedition.ledger.open || workshop.dialog.open) return;
  if (e.code === 'KeyJ' && !expedition.badge.hidden && $('panel').hidden) expedition.open();
  if (e.code === 'KeyV') $('view').click();
  if (e.code === 'KeyM' && gameMap) gameMap.toggle();
  if (e.code === 'KeyQ' && !e.repeat && base?.on) base.menu.show(!base.menu.open);
  if (e.code === 'KeyR' && !e.repeat) { if (zapper?.up) zapper.reload(); else if (bow?.up && bow.both) bow.swap(); }
  if (e.code === 'KeyC' && craft) toggleCraft();
  if (e.code === 'KeyI' || e.code === 'Tab') { e.preventDefault(); $('bagBtn').click(); }
  if (e.code >= 'Digit1' && e.code <= 'Digit' + HOT && inv) inv.tap(+e.code.slice(5) - 1);
});
addEventListener('wheel', (e) => { camZoom = Math.max(3, Math.min(14, camZoom + e.deltaY * 0.01)); }, { passive: true });

//#личное
// ---- обновления внутри приложения (кнопка-коробка) ----
// В APK есть мост BezdnaApp: он скачивает свежую версию игры из репозитория.
const App = window.BezdnaApp;
if (App?.update) {
  const btn = $('upd'), txt = $('updText');
  btn.hidden = false;
  window.onBezdnaUpdate = (state, text) => {
    // пока идёт проверка и скачивание — тот же экран загрузки, с бегущей полосой
    const busy = state === 'checking' || state === 'downloading';
    if (busy) {
      $('loadText').textContent = state === 'checking' ? 'Проверяем обновление…' : 'Обновление игры…';
      $('loadPct').textContent = state === 'downloading' ? text.replace('Скачиваем… ', '') : '';
    }
    if (ready || busy) { $('loading').classList.toggle('busy', busy); $('loading').classList.toggle('hide', !busy); }
    btn.classList.toggle('busy', state === 'checking' || state === 'downloading');
    btn.classList.toggle('new', state === 'available');
    if (state === 'available') txt.textContent = 'Есть обновление';
    else if (state === 'offline') txt.textContent = 'Обновить';
    else if (state === 'uptodate' && !text) txt.textContent = 'Обновить';
    else txt.textContent = text;
    if (state === 'uptodate' && text) setTimeout(() => { txt.textContent = 'Обновить'; }, 2500);
  };
  btn.addEventListener('click', () => App.update());
  App.check();
}
//#конец

// сначала показываем экран загрузки, потом строим мир
requestAnimationFrame(() => setTimeout(async () => {
  try {
    // картинке заставки даём секунду на загрузку, чтобы не строить мир при пустом экране
    await Promise.race([Promise.all([new Promise((r) => { const im = new Image(); im.onload = im.onerror = r; im.src = './assets/camp-night.jpg'; }), loadTerrainTextures()]), new Promise((r) => setTimeout(r, 4000))]);
    // карта поля, встроенная в игру (если есть): её получают все телефоны, у кого нет своей
    try { const r = await fetch('./maps/field.json', { cache: 'no-store' }); if (r.ok) window.__builtinField = await r.text(); } catch (_) { /* нет — значит генерация */ }
    // гость: сначала подключаемся к хозяину и берём его мир, потом строим
    const joinAddr = sessionStorage.getItem(JOIN_KEY);
    if (joinAddr) {
      $('loadText').textContent = 'Подключаемся к другу…';
      try { guestWelcome = await coop.join(joinAddr, { id: myId(), color: +store.get('bezdna.color', SKIN_COLORS[0]) }); }
      catch (e) { sessionStorage.removeItem(JOIN_KEY); coopError = e.message; }
    }
    await build();
    await loadStep(100, 'Готово!');
    ready = true;
    // камера на заставке: смотрим через луг на провал
    const s = player.pos;
    camera.position.set(s.x + 6, s.y + 3, s.z - 3);
    player.facing = 1.9;
    $('play').disabled = false;
    $('playText').textContent = hasProgress() ? 'Продолжить' : 'Играть';
    menuEnter();
    setupCoop();
    $('loading').classList.add('hide');
//#личное
    window.__game = { weighAt, zapper, lag, fishing, hold, coop, duel, bombs, bow, fires, arms, scope, lift, survival, campView, campUI, salvage, workshop, expedition, vitals, input, soundState, camDbg: () => ({ lift: camLift, goal: camLiftGoal, piv: pivOff.toArray().map((v) => +v.toFixed(2)), hold: +camHold.toFixed(2) }), outerStats, stepCam: (dt, lx, ly) => { updateCamera(dt, { lookX: lx, lookY: ly }); return camCur; }, player, camera, inv, scene, wood, world, town, picks, berries, cotton, craft, mine, chest, starter, deep, jelly, spiders, beasts, setView: (y, p) => { yaw = y; pitch = p; }, setFirstPerson: (v) => { firstPerson = !!v; }, setCam: (c) => { debugCam = c; }, Q, renderer, creative, base, gameMap, footsteps };
//#конец
    if (server) {
      $('playServer').hidden = false;
      $('playServer').textContent = server.name;
      $('coopOpen').hidden = $('srvFriends').hidden = true;   // игра с друзьями — из своего мира
      $('confirmText').textContent = `Сервер «${server.name}» начнётся заново: пропадут твои вещи и постройки на нём и дома ботов. Твой обычный мир не изменится.`;
    }
    if (location.hash === '#play' || (takeEnter() && !coopError)) start();
    else if (!coopDialog.open) notice?.show($('updatedDialog'));
  } catch (err) {
    console.error(err);
    $('loadText').textContent = 'Не удалось запустить 3D-графику на этом устройстве: ' + err.message;
  }
  requestAnimationFrame(frame);
}, 30));
