import { RIDE_LIFT, rideStep, nearbyFork, forkGuide } from './grove.js';
import * as THREE from '../vendor/three.min.js';
import { heightAt, terrainAt, normalAt, shadowAtCPU, waterAt, inValley } from './terrain.js';
import { groundAt, hitSolid, ceiling, solidNormal, solidSloped, lastSolid, climbRockAt as rockAt, climbTop as fieldTop, rockFace as rockFace0, rockNormal as rockNormal0, boxNormal, stackTop, wallBetween, solidObjectAt } from './solids.js';
// лазание: и по глыбам, и по стенам шахт
const rockFace = (x, z, y, dx, dz, out) => rockFace0(x, z, y, dx, dz, out, rockAt, fieldTop);
// над головой мешает и то, по чему не лазают: люк, лестница
const bodyAt = (x, z, y) => rockAt(x, z, y) || !!solidObjectAt(x, y, z)?.base;
const rockNormal = (x, z, y, out, rad = 0.55) => rockNormal0(x, z, y, out, rad, rockAt);
import { part, merge, T, heroMaterial } from './flora.js';
import { mat, U } from './shaders.js';
import { fallPush } from './waterfall.js';
import { heldGeometry, heldMesh, TOOL_IDS } from './held-items.js';
import { SWING, PLUCK, PLUCK_AT, SHOVE_T } from './swing.js';
import { GLIDE, glideStep } from './glider.js';
import { wearModel } from './armor-view.js';
export { SWING };
const _lp = new THREE.Vector3();

// ---------- герой: «глубинник» ----------
// Большая голова, выпученные глаза разного размера, один зуб, фонарик-удочка на макушке,
// тонкие руки и крошечные ноги. Отдельные голова / туловище / руки / ступни —
// это будущие слоты брони и скинов. Цвет тела — параметр.
export const SKIN_COLORS = [0xff7a52, 0xffc93a, 0xa3dc4c, 0x58d3ae, 0x6fb1ff, 0xb48bff, 0xff8fc0, 0xf1ece0];

const LOOK_ARM = -2.5;   // рука у глаза, когда герой смотрит в подзорную трубу
export function buildModel(look) {
  const M = heroMaterial();
  const skin = new THREE.Color(look.color);
  const dark = skin.clone().multiplyScalar(0.72).getHex();
  const belly = skin.clone().lerp(new THREE.Color(0xfff6e0), 0.72).getHex();
  const body = skin.getHex();
  const steel = 0xa9b3bd, steelD = 0x7d8791, gold = 0xe7b43c, leather = 0x8a5a3a;
  const sph = (r = 1, w = 12, h = 9) => new THREE.SphereGeometry(r, w, h);
  const R = (x, y, z) => new THREE.Vector3(x, y, z);
  const mesh = (parts) => { const m = new THREE.Mesh(merge(parts), M); m.frustumCulled = false; return m; };
  const rotX = (a, x, y, z, sx = 1, sy = sx, sz = sx) => new THREE.Matrix4().compose(
    R(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(a, 0, 0)), R(sx, sy, sz));
  const A = look.armor;

  const root = new THREE.Group();
  const rig = new THREE.Group(); // раскачка и сплющивание, не трогая направление
  root.add(rig);

  // --- туловище-груша ---
  const torso = [
    part(sph(1, 18, 12), body, { m: T(0, 0.62, 0, 0.3, 0.33, 0.27), round: R(0, 0.6, 0) }),
    part(sph(1, 18, 12), belly, { m: T(0, 0.57, 0.12, 0.21, 0.23, 0.175), round: R(0, 0.57, 0.02) }),
    part(sph(1, 7, 5), body, { m: T(0, 0.44, -0.27, 0.085), round: R(0, 0.44, -0.25) }), // хвостик
  ];
  for (const [x, y, s] of [[-0.1, 0.78, 0.07], [0.09, 0.66, 0.06], [-0.04, 0.55, 0.05]]) // пятна на спине
    torso.push(part(sph(1, 7, 5), dark, { m: T(x, y, -0.235 - (0.7 - y) * 0.06, s, s, 0.03), round: R(x, y, 0) }));
  if (A) {
    torso.push(
      part(sph(1, 12, 8), steel, { m: T(0, 0.71, 0, 0.335, 0.25, 0.305), round: R(0, 0.68, 0) }),
      part(new THREE.TorusGeometry(0.315, 0.03, 5, 14), gold, { m: rotX(Math.PI / 2, 0, 0.56, 0, 1, 0.93, 1) }),
      part(new THREE.OctahedronGeometry(0.075, 0), gold, { m: T(0, 0.74, 0.295, 1, 1.25, 0.35) }),
    );
  } else {
    torso.push(
      part(new THREE.TorusGeometry(0.29, 0.028, 5, 14), leather, { m: rotX(Math.PI / 2 + 0.12, 0, 0.5, 0, 1, 0.92, 1) }),
      part(new THREE.BoxGeometry(0.13, 0.13, 0.08), 0xa06c44, { m: T(0.24, 0.46, 0.12, 1, 1, 1, 0.9) }),
    );
  }
  const torsoM = mesh(torso);
  rig.add(torsoM);

  // --- голова ---
  const head = new THREE.Group();
  head.position.set(0, 0.9, 0);
  const hc = R(0, 0.3, 0);
  const hp = [
    part(sph(1, 16, 12), body, { m: T(0, 0.3, 0, 0.42, 0.34, 0.36), round: hc }),
    part(new THREE.ConeGeometry(0.085, 0.2, 6), body, { m: T(-0.4, 0.4, -0.02, 1, 1, 0.6, 0, 1.0), round: R(-0.36, 0.36, 0) }),
    part(new THREE.ConeGeometry(0.085, 0.2, 6), body, { m: T(0.4, 0.4, -0.02, 1, 1, 0.6, 0, -1.0), round: R(0.36, 0.36, 0) }),
    // рот с одним зубом
    part(new THREE.CircleGeometry(0.1, 10, Math.PI, Math.PI), 0x4a1f33, { m: rotX(0.55, 0, 0.19, 0.348) }),
    part(new THREE.BoxGeometry(0.05, 0.055, 0.02), 0xffffff, { m: rotX(0.5, -0.03, 0.166, 0.343) }),
    part(sph(1, 7, 5), 0xff9f8a, { m: T(-0.27, 0.2, 0.235, 0.06, 0.035, 0.02), round: R(-0.27, 0.2, 0.2) }),
    part(sph(1, 7, 5), 0xff9f8a, { m: T(0.27, 0.2, 0.235, 0.06, 0.035, 0.02), round: R(0.27, 0.2, 0.2) }),
  ];
  if (A) {
    // шлем-котелок с рожками; фонарик торчит сквозь него
    hp.push(
      part(new THREE.SphereGeometry(1, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2), steel, { m: T(0, 0.43, -0.01, 0.445, 0.27, 0.39), round: R(0, 0.36, 0) }),
      part(new THREE.TorusGeometry(0.44, 0.035, 5, 16), gold, { m: rotX(Math.PI / 2, 0, 0.43, -0.01, 1, 0.88, 1) }),
      part(new THREE.ConeGeometry(0.06, 0.2, 6), 0xfff1d6, { m: T(-0.36, 0.62, -0.01, 1, 1, 1, 0, 0.7) }),
      part(new THREE.ConeGeometry(0.06, 0.2, 6), 0xfff1d6, { m: T(0.36, 0.62, -0.01, 1, 1, 1, 0, -0.7) }),
    );
  }
  if (look.beard) {
    // борода лопатой и усы — так выглядит строитель из лагеря
    const bc = 0xf1ece0, bd = 0xd9d2c2;
    hp.push(
      part(sph(1, 9, 7), bc, { m: T(0, 0.05, 0.27, 0.27, 0.24, 0.13), round: R(0, 0.1, 0.2) }),
      part(sph(1, 7, 5), bd, { m: T(-0.2, 0.13, 0.25, 0.13, 0.15, 0.1), round: R(-0.2, 0.15, 0.2) }),
      part(sph(1, 7, 5), bd, { m: T(0.2, 0.13, 0.25, 0.13, 0.15, 0.1), round: R(0.2, 0.15, 0.2) }),
      part(sph(1, 7, 5), bc, { m: T(-0.09, 0.2, 0.35, 0.1, 0.045, 0.05), round: R(-0.09, 0.2, 0.3) }),
      part(sph(1, 7, 5), bc, { m: T(0.09, 0.2, 0.35, 0.1, 0.045, 0.05), round: R(0.09, 0.2, 0.3) }),
      part(sph(1, 7, 5), bc, { m: T(-0.16, 0.52, 0.3, 0.1, 0.03, 0.04), round: R(-0.16, 0.5, 0.25) }), // брови
      part(sph(1, 7, 5), bc, { m: T(0.16, 0.5, 0.3, 0.09, 0.03, 0.04), round: R(0.16, 0.48, 0.25) }),
    );
  }
  head.add(mesh(hp));
  rig.add(head);

  // глаза: белки отдельно (моргание), зрачки отдельно (болтаются)
  const eyes = new THREE.Group();
  eyes.position.set(0, 0.37, 0.29);
  eyes.add(mesh([
    part(sph(0.128, 12, 9), 0xffffff, { m: T(-0.155, 0, 0), round: R(-0.155, 0, -0.05) }),
    part(sph(0.104, 12, 9), 0xffffff, { m: T(0.15, -0.01, 0.005), round: R(0.15, -0.01, -0.05) }),
  ]));
  const pupils = mesh([
    part(sph(0.058, 8, 6), 0x1d1a26, { m: T(-0.155, 0, 0.112, 1, 1, 0.45) }),
    part(sph(0.047, 8, 6), 0x1d1a26, { m: T(0.15, -0.01, 0.095, 1, 1, 0.45) }),
    part(sph(0.017, 5, 4), 0xffffff, { glow: 1, m: T(-0.135, 0.022, 0.137) }),
    part(sph(0.014, 5, 4), 0xffffff, { glow: 1, m: T(0.166, 0.008, 0.115) }),
  ]);
  eyes.add(pupils);
  head.add(eyes);

  // фонарик-удочка на пружинке
  const lure = new THREE.Group();
  lure.position.set(0, 0.62, 0.04);
  lure.add(mesh([
    part(new THREE.CylinderGeometry(0.016, 0.022, 0.24, 5), dark, { m: rotX(0.25, 0, 0.11, 0.03) }),
    part(new THREE.CylinderGeometry(0.013, 0.016, 0.16, 5), dark, { m: rotX(1.05, 0, 0.255, 0.125) }),
    part(sph(0.07, 9, 7), 0xfff2a8, { glow: 1, m: T(0, 0.27, 0.22) }),
  ]));
  head.add(lure);

  // --- руки-макаронины и ноги-коротышки ---
  const limb = (x, y, parts) => { const g = new THREE.Group(); g.position.set(x, y, 0); g.add(mesh(parts)); rig.add(g); return g; };
  const arm = (sx) => {
    const p = [
      part(new THREE.CapsuleGeometry(0.048, 0.27, 3, 7), body, { m: T(0, -0.19, 0), round: R(0, -0.19, 0) }),
      part(sph(0.088, 9, 7), body, { m: T(0, -0.41, 0), round: R(0, -0.41, 0) }),
      part(sph(0.04, 6, 4), body, { m: T(sx * 0.02, -0.4, 0.085), round: R(0, -0.41, 0) }), // большой палец
    ];
    if (A) p.push(
      part(sph(0.115, 9, 6), steel, { m: T(sx * 0.02, -0.02, 0, 1, 0.8, 1), round: R(0, -0.06, 0) }),
      part(new THREE.CylinderGeometry(0.095, 0.085, 0.1, 8), steelD, { m: T(0, -0.31, 0) }),
    );
    return p;
  };
  const leg = () => {
    const p = [
      part(new THREE.CapsuleGeometry(0.07, 0.1, 3, 7), body, { m: T(0, -0.12, 0), round: R(0, -0.12, 0) }),
      part(sph(1, 9, 6), dark, { m: T(0, -0.265, 0.05, 0.125, 0.078, 0.185), round: R(0, -0.3, 0.05) }),
    ];
    if (A) p.push(
      part(sph(1, 9, 6), steel, { m: T(0, -0.25, 0.05, 0.14, 0.095, 0.2), round: R(0, -0.3, 0.05) }),
      part(sph(1, 7, 5), gold, { m: T(0, -0.26, 0.2, 0.08, 0.06, 0.06), round: R(0, -0.26, 0.17) }),
    );
    return p;
  };
  const armL = limb(-0.29, 0.82, arm(-1)), armR = limb(0.29, 0.82, arm(1));
  // инструменты в правой руке — гранёные модели из held-items.js.
  // Рукоять смотрит вперёд (+z руки), лезвие (+x рисунка) довёрнуто вниз по руке: при взмахе рукой
  // сверху вниз топор бьёт остриём, а не плашмя (сбоку рисунок виден целиком, сзади — ребром)
  const tools = {}, back = {};
  const grip = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2)
    .premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -Math.PI / 2));
  for (const id of TOOL_IDS) {
    const t = heldMesh(id, M);
    t.position.set(0, -0.41, 0.02);
    t.quaternion.copy(grip);
    t.visible = false;
    armR.add(t);
    if (id === 'crossbow' || id === 'flamer' || id === 'zapper') t.position.set(-0.06, -0.41, 0.05);
    // труба опущена вниз вдоль руки, а с поднятой рукой (LOOK_ARM) смотрит ровно вперёд
    if (id === 'spyglass') {
      const ahead = new THREE.Vector3(0, Math.sin(LOOK_ARM), Math.cos(LOOK_ARM));
      t.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), ahead);
      t.position.addScaledVector(ahead, 0.18).add(new THREE.Vector3(0, -0.06, 0));   // держит за глазок, стекло перед глазом
    }
    tools[id] = t;
    // тот же инструмент за спиной, пока руки заняты
    const b = heldMesh(id, M);
    b.position.set(-0.02, id === 'spear' ? 0.5 : 0.52, -0.36);
    b.rotation.set(0.08, 0, id === 'spear' ? -0.5 : -0.62);
    if (id === 'rod') { t.position.y = -0.4; b.position.set(0.1, 0.36, -0.34); b.rotation.set(0.05, 0, -0.42); }
    if (id === 'crossbow') { b.position.set(-0.14, 0.66, -0.36); b.rotation.set(-Math.PI / 2, 0, 0.95, 'ZXY'); }   // плашмя, дугой к плечу
    if (id === 'glider') { b.position.set(-0.02, 0.62, -0.38); b.rotation.set(0, 0, 0.95); }
    if (id === 'flamer' || id === 'zapper') { b.position.set(-0.02, 0.6, -0.38); b.rotation.set(0, 0, 0.95); }
    b.visible = false;
    rig.add(b);
    back[id] = b;
  }
  // надетый рюкзак; инструмент тогда висит поверх него
  const sack = heldMesh('backpack', M);
  sack.position.set(0, 0.36, -0.29); sack.rotation.y = Math.PI; sack.scale.setScalar(3.6);
  sack.visible = false;
  rig.add(sack);
  const boll = heldMesh('cotton', M);   // сорванная коробочка в левой руке
  boll.position.set(0, -0.47, 0.03); boll.scale.setScalar(1.4); boll.visible = false; armL.add(boll);
  // раскрытый планер над головой: крыло держится за корень, а не за раскачку тела
  const wing = new THREE.Group();
  wing.add(heldMesh('glider_wing', M), heldMesh('glider_struts', M));
  wing.visible = false; root.add(wing);
  const { axe, pickaxe, spear } = tools;
  const legL = limb(-0.13, 0.345, leg()), legR = limb(0.13, 0.345, leg());
  return { root, rig, body: torsoM, head, eyes, pupils, lure, armL, armR, legL, legR, axe, tools, back, sack, boll, wing };
}

// крыло планера: k — насколько раскрыто (0…1). Раскрывается от киля к концам
export function spread(wing, k) {
  wing.visible = k > 0.02;
  if (!wing.visible) return;
  const e = 1 - (1 - k) ** 3;
  wing.scale.set(0.12 + 0.88 * e, 0.8 + 0.2 * e, 0.45 + 0.55 * e);
}

// мягкое свечение: точка, всегда повёрнутая к камере, складывается со сценой
function haloMat() {
  return mat({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uPx: { value: 1 } },
    vertexShader: `uniform float uPx;
      void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = min(uPx * 700.0 * (0.20 + 0.16 * uLure.w) / max(-mv.z, 0.3), 320.0);
        gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `void main(){ float r = length(gl_PointCoord - 0.5) * 2.0;
      float a = (exp(-r * r * 9.0) * 0.38 + exp(-r * r * 2.5) * 0.13) * (0.25 + 0.75 * uLure.w) * (1.0 - smoothstep(0.85, 1.0, r));
      gl_FragColor = vec4(vec3(1.0, 0.85, 0.55) * a, 1.0); }`,
  });
}

function blobShadow() {
  const m = mat({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    uniforms: { uA: { value: 0.4 } },
    vertexShader: `varying vec2 vP; void main(){ vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `uniform float uA; varying vec2 vP; void main(){ gl_FragColor = vec4(0.05,0.08,0.15, uA*smoothstep(1.0,0.2,length(vP))); }`,
  });
  const mesh = new THREE.Mesh(new THREE.CircleGeometry(1, 16).rotateX(-Math.PI / 2), m);
  mesh.renderOrder = 1;
  return mesh;
}

// на скале: центр тела в стольких метрах от камня (тело ~0.36 в глубину) — герой прижат к камню, а не висит в воздухе
const HUG = 0.36;
const built = (s) => s.base || s.box; // стена постройки: дома или храма
const HOLDS = [0.35, 0.8, 1.2], HOLDS_HOUSE = [0.35, 0.8, 1.2, 0.1, 1.5]; // на какой высоте ищем опору на стене; у дома, если рядом пусто, ещё у ступней и над головой — достать от подоконника до верха окна
const STOW = 0.36, DRAW = 0.4; // убрать вещь за спину и достать обратно, с
const WALK = 5.2, RUN = 8.6, SNEAK = 2.6, GRAV = 27, JUMP = 9.4;
// Пешком — до ~42°. Съезжать начинаем только круче ~46°, а останавливаемся положе ~40°:
// так герой не попадает в петлю «зашёл — съехал — зашёл», от которой его дёргало
const MANTLE_NEAR = [0.55], MANTLE_FAR = [0.55, 0.9, 1.25];
const MAX_SLOPE = 0.9;
const SLIDE_IN = 1.05, SLIDE_OUT = 0.8;
const VALLEY_STEEP = 0.95;   // у луча: круче этого не стоим и не прыгаем, только лезем
const SLICK_IN = 0.58, SLICK_OUT = 0.42, SLICK_ST = 2;   // гладкий скат: tg 30° / 23°, руки устают вдвое
const CLIMBV = 2.2, CLIMB = 2.5, STEEP = 0.77, SWIM = 2.6, SWIM_FAST = 4.0;
// толщина тела у стен: радиус, высота «стены» (круче ~65° на длине радиуса) и куда щупаем
// Порог до STEP герой перешагивает сам (картинка поднимается плавно), выше — перелезает.
// Раньше между 0.36 и 0.45 была «мёртвая зона»: ни шагнуть, ни перелезть — герой дёргался у порога.
const STEP = 0.5;
const POSE_BLEND = 0.22, POSE_N = 24; // плавная смена позы героя (с), число чисел в позе
const MANTLE_MIN = 0.45, MANTLE_MAX = 1.9; // перелезть можно уступ такой высоты, м
// Выносливость (01.12): тратится на лазание, прыжки, подтягивание и быстрое плавание; бег — бесплатно.
// Пустая шкала — руки разжимаются; хвататься снова можно, когда наберётся ST_GRIP.
export const ST = {
  max: 100, hang: 2, up: 6, side: 3, jump: 8, push: 12, mantle: 5, swimFast: 4,
  regen: 25, regenDelay: 0.8, grip: 20,
};
// Урон от падения: до FALL_SAFE метров — без урона, дальше FALL_HP за метр (25 м — насмерть). В воду — без урона.
export const FALL_SAFE = 8, FALL_HP = 6;
// Схватиться на лету (28.12, Андрюха: «не будет так, что пролетит 100, зацепится за стенку и выживет»).
// До free м — как раньше, даром. Дальше рывок: за каждый метр сверх free минус hp здоровья и st сил, а не хватило
// сил — руки срываются. После max м не удержаться никак: ни за камень, ни за лиану, ни за уступ.
// Кого столкнули (shove.js), первые loose м схватиться не может, а потом — только кнопкой «Хват».
export const CATCH = { free: FALL_SAFE, max: 16, hp: 3, st: 6, loose: 6 };
// Шлёп: на спину герой падает, только когда падение сняло больше KNOCK.hurt здоровья (02.12, Андрюха:
// «если упал и нанёс более 50% урона»; с FALL_SAFE 8 и FALL_HP 6 это ~16,5 м). Меньше — на ноги.
// Подпрыгивает мячиком, барахтается до KNOCK.lie с, любое движение стиком или прыжок — сразу встаёт.
// Поскальзываний на мокром нет (убраны 02.12: валило слишком часто). Скользко только в слизи от раздавленных
// грибов (deep.js, лужи): забежал быстрее slimeRun — шлёп на попу и катишься по луже почти без трения (slimeDrag).
export const KNOCK = {
  hurt: 50, slimeRun: 5.8, slimeDrag: 0.35,
  lie: 1.0, butt: 0.7, up: 0.45, minLie: 0.3,
  bounce: 0.3, bounceMax: 5.5, bounce2: 0.35,
  rollSlope: 0.35, rollAcc: 20, rollMax: 9, rollT: 1.5,
  crash: 11.5,
};
const SWIM_R = 0.4; // радиус тела в воде
const BODY = 0.3, WALL_H = 0.66, FEEL = [[1, 0], [0.64, 0.77], [0.64, -0.77]];
const TURN = [0.5, -0.5, 1.0, -1.0].map((a) => [Math.cos(a), Math.sin(a)]);

// В выживании за край карты не выйти (09.12, выбор Андрюхи: «пускать на нижние склоны»). На нижние
// уступы гор залезть можно, выше — невидимая стена. Подножие ищем по самой земле: идём по лучу от луга
// наружу; base — самая низкая точка луга перед горой. Стена по радиусу стоит там, где рельеф поднялся
// на FOOT_RISE м над base, а над склоном между подножием и стеной — потолок base + FOOT_CEIL (по отвесной
// стенке выше не залезть). Под землёй (ниже RING_UNDER) стены нет: пещеры уходят под горы.
const RING_UNDER = -150, FOOT_N = 720, FOOT_RISE = 35, FOOT_CEIL = 40, FOOT_BACK = 1.5;
let footLim = null, footCeil = null, footIn = null;
function footBuild() {
  const raw = new Float32Array(FOOT_N), rawIn = new Float32Array(FOOT_N);
  footCeil = new Float32Array(FOOT_N);
  for (let i = 0; i < FOOT_N; i++) {
    const th = (i / FOOT_N) * Math.PI * 2, c = Math.cos(th), s = Math.sin(th);
    let base = 1e9, lim = 300, rin = 0;
    for (let r = 180; r < 300; r += 0.5) {
      const h = heightAt(c * r, s * r);
      base = Math.min(base, h);
      if (!rin && h - base > 8) rin = r;               // подножие: отсюда начинается гора
      if (h - base > FOOT_RISE) { lim = r; break; }
    }
    raw[i] = lim; rawIn[i] = rin || lim; footCeil[i] = base + FOOT_CEIL;
  }
  // по углу берём ближайшее из соседей (стена не заходит выше в узких местах) и чуть отступаем
  footLim = new Float32Array(FOOT_N); footIn = new Float32Array(FOOT_N);
  for (let i = 0; i < FOOT_N; i++) {
    let m = 1e9, mi = 1e9;
    for (let k = -3; k <= 3; k++) { const j = (i + k + FOOT_N) % FOOT_N; m = Math.min(m, raw[j]); mi = Math.min(mi, rawIn[j]); }
    footLim[i] = m - FOOT_BACK; footIn[i] = mi - 3;
  }
}
function footAt(arr, x, z) {
  if (!footLim) footBuild();
  let t = (Math.atan2(z, x) / (Math.PI * 2)) * FOOT_N;
  if (t < 0) t += FOOT_N;
  const i = Math.floor(t), f = t - i;
  return arr[i % FOOT_N] * (1 - f) + arr[(i + 1) % FOOT_N] * f;
}
// Таблицы строим до чтения: аргумент footLim/footIn вычисляется раньше, чем footAt успеет их создать
const footR = (x, z) => (footLim || footBuild(), footAt(footLim, x, z));
// потолок над нижними склонами: null — тут потолка нет (луг перед горой)
const footTop = (x, z) => (footLim || footBuild(), Math.hypot(x, z) > footAt(footIn, x, z) ? footAt(footCeil, x, z) : null);
export { footR, footTop };
// Звёздочки над головой после сильного удара и камешки из-под попы при съезде
const STAR_N = 4, PEB_N = 28;
class KnockFx {
  constructor(scene) {
    const g = new THREE.Shape();
    for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2 + Math.PI / 2, r = i % 2 ? 0.065 : 0.16; g[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); }
    const sg = new THREE.ShapeGeometry(g);
    const sm = new THREE.MeshBasicMaterial({ color: 0xffe24a, side: THREE.DoubleSide, fog: false });
    this.stars = new THREE.Group(); this.stars.visible = false;
    for (let i = 0; i < STAR_N; i++) this.stars.add(new THREE.Mesh(sg, sm));
    scene.add(this.stars);
    this.peb = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.06, 0), new THREE.MeshBasicMaterial({ color: 0x4d443b }), PEB_N);
    this.peb.frustumCulled = false; this.peb.count = 0; scene.add(this.peb);
    this.p = []; this.acc = 0; this.t = 0; this.m = new THREE.Matrix4(); this.hp = new THREE.Vector3();
  }
  update(dt, pl, dizzy, shown) {
    this.t += dt;
    this.stars.visible = !!dizzy && shown;
    if (this.stars.visible) {
      pl.m.head.getWorldPosition(this.hp);
      this.stars.position.set(this.hp.x, this.hp.y + 0.45, this.hp.z);
      this.stars.children.forEach((s, i) => {
        const a = this.t * 4 + (i / STAR_N) * Math.PI * 2;
        s.position.set(Math.cos(a) * 0.38, Math.sin(this.t * 6 + i) * 0.05, Math.sin(a) * 0.38);
        s.rotation.set(0, -a, this.t * 5 + i);
      });
    }
    // камешки: пока едем на попе, сыплются из-под нас вперёд и в стороны
    if (pl.sliding && pl.grounded && pl.speed > 2) {
      this.acc += dt * 30;
      while (this.acc > 1) {
        this.acc--;
        if (this.p.length >= PEB_N) this.p.shift();
        const a = Math.random() * 6.2832, v = pl.vel;
        this.p.push({ x: pl.pos.x + Math.cos(a) * 0.25, y: pl.pos.y + 0.05, z: pl.pos.z + Math.sin(a) * 0.25,
          vx: v.x * 0.6 + Math.cos(a) * 1.6, vy: 1.5 + Math.random() * 2.2, vz: v.z * 0.6 + Math.sin(a) * 1.6, life: 0.5 + Math.random() * 0.35, s: 0.5 + Math.random() * 0.8 });
      }
    }
    let n = 0;
    for (let i = this.p.length - 1; i >= 0; i--) {
      const q = this.p[i];
      if ((q.life -= dt) <= 0) { this.p.splice(i, 1); continue; }
      q.vy -= 20 * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
    }
    for (const q of this.p) { this.m.makeScale(q.s, q.s, q.s).setPosition(q.x, q.y, q.z); this.peb.setMatrixAt(n++, this.m); }
    this.peb.count = n; this.peb.instanceMatrix.needsUpdate = true;
  }
}

export const U_LURE = U.uLure; // свет фонарика героя: боты (bots.js) возвращают его на место
export class Player {
  constructor(scene, spawn, colliders) {
    this.pos = new THREE.Vector3(spawn.x, heightAt(spawn.x, spawn.z), spawn.z);
    this.vel = new THREE.Vector3();
    this.grounded = true;
    this.facing = Math.atan2(-spawn.x, -spawn.z);
    this.safe = this.pos.clone(); this.free = this.pos.clone(); this.home = this.pos.clone();
    this.safeT = 0; this.airT = 0; this.phase = 0; this.gait = 0; this.rideK = 0; this.speed = 0; this.landT = 0; this.crouch = false; this.crouchK = 0;
    this.scene = scene;
    this.look = { color: SKIN_COLORS[0], armor: false }; 
    this.worn = 0; // что надето (wearCode в armor.js), задаёт main.js
    this.m = buildModel(this.look);
    scene.add(this.m.root);
    this.swimming = false; this.swimT = 0; this.sliding = false;
    // «заклинило»: съезжаем, а с места не двигаемся (узкая крутая выемка) — тогда тут можно стоять
    this.wedge = new THREE.Vector3(1e9, 0, 0); this.stuckRef = new THREE.Vector3(); this.stuckT = 0; this.steepT = 0;
    // визуальное смещение модели: физика может «перескочить» (ступенька, хват за стену),
    // а картинка догоняет за десятую долю секунды — без рывков
    this.vOff = new THREE.Vector3();
    this.viewPos = this.pos.clone();
    this.launchT = 0; this.onSlab = false;
    this.st = ST.max; this.stIdle = 0; this.tired = false; this.landHurt = 0;
    this.down = null; this.bounceV = 0; this.limp = false; this.slipT = 0; this.slipCd = 0; this.prevSlow = 1; this.wetT = 0; this.wet = false; this.downK = 0; this.sitK = 0;
    this.face = null; this.fallTop = this.pos.y; this.fell = false; this.climbing = false; this.climbCd = 0; this.climbPhase = 0; this.slideGrace = 0; this.pushT = 0; this.mantle = null; this.mantleCd = 0; this.climbLean = 0; this.canGrab = false; this.walkable = true;
    this.ride = this.web = null; this.bellGrip = 0;
    this.sail = 0; this.spring = 0; this.jumpBuffer = 0;
    this.hasGlider = false; this.gliding = null; this.glideK = 0;   // планер в рюкзаке; полёт: { a — курс, turn — крен, t — сколько летим }
    this.loose = this.jolt = null; this.shoveT = 0; this.shoveSide = 1; // столкнули со стены: { y — ниже можно хвататься, nx, nz — от стены }; толкнули, но удержался: { n, at }
    this.swingT = 0; this.drawn = null; this.drawK = 0; this.held = null; // взмах инструментом (сек. до конца) и что в руке (id предмета)
    this.lureA = 0; this.lureV = 0; this.lureB = 0; this.lureBV = 0; this.pvy = 0;
    this.blinkT = 2; this.gazeT = 0; this.gaze = 0; this.px = 0; this.py = 0; this.waddle = 0;
    this.shadow = blobShadow();
    scene.add(this.shadow);
    // ореол вокруг лампочки фонарика; яркость — U.uLure.w
    this.halo = haloMat();
    this.haloPts = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0], 3)), this.halo);
    this.haloPts.frustumCulled = false;
    this.haloPts.renderOrder = 10;
    scene.add(this.haloPts);
    this.lureGlow = 0;
    this.fx = new KnockFx(scene);
    this.n = new THREE.Vector3(); this._n2 = new THREE.Vector3(); this.fallP = { x: 0, z: 0, down: 0 };
    // сетка для быстрых столкновений со стволами и валунами
    this.cells = new Map();
    for (const c of colliders) {
      const k = ((c.x / 8) | 0) + ',' + ((c.z / 8) | 0);
      (this.cells.get(k) || this.cells.set(k, []).get(k)).push(c);
    }
  }

  // опора под точкой (земля или твёрдый объект) и её наклон
  G(x, z) { return groundAt(x, z, this.pos.y); }
  N(x, z, out, e) {
    normalAt(x, z, out, e);
    // в туннеле под скалой пол почти ровный (нормаль сетки рельефа тут — от стены шахты над ним)
    if (terrainAt(x, z, this.pos.y + 0.3) < heightAt(x, z) - 0.2) out.set(0, 1, 0);
    groundAt(x, z, this.pos.y);
    // на наклонной плите нормаль её собственная (по ней скользим), на остальных объектах — вверх
    if (hitSolid && !solidNormal(x, z, out)) out.set(0, 1, 0);
    return out;
  }
  // Наклон для лазания. В глубинах N() всегда «ровно», поэтому крутой, но не отвесный бок глыбы
  // нельзя было ни пройти, ни схватить. Меряем сам камень вокруг.
  climbN(x, z, out, e) {
    this.N(x, z, out, e);
    if (this.pos.y > -165 || hitSolid) return out;
    const y = this.pos.y, h = (u, v) => Math.max(y - 4, Math.min(y + 4, this.G(u, v)));
    const nx = h(x - e, z) - h(x + e, z), nz = h(x, z - e) - h(x, z + e);
    this.G(x, z);
    return out.set(nx, 2 * e, nz).normalize();
  }

  // новое препятствие-круг (житель, постройка), появившееся после старта
  addCollider(c) {
    const k = ((c.x / 8) | 0) + ',' + ((c.z / 8) | 0);
    (this.cells.get(k) || this.cells.set(k, []).get(k)).push(c);
    c.cell = k;
  }
  // препятствие переехало (ящик на новом островке) — переложить в нужную клетку
  moveCollider(c) {
    const l = c.cell && this.cells.get(c.cell);
    if (l) { const i = l.indexOf(c); if (i >= 0) l.splice(i, 1); }
    this.addCollider(c);
  }

  tryMove(dx, dz) {
    const p = this.pos;
    const step = Math.hypot(dx, dz);
    if (step < 1e-6) return;
    const ok = (x, z) => {
      const h = this.G(x, z);
      // допуск — доли миллиметра: раньше 1.5 см на каждый микрошаг давали на малой скорости
      // вползать на склоны под 60° и тут же съезжать обратно
      if (this.grounded) return h - p.y <= Math.hypot(x - p.x, z - p.z) * MAX_SLOPE + 0.0005 || (hitSolid && h - p.y <= STEP)
        // у луча опора точно по камням: ребро в несколько сантиметров — не стена, если дальше полого
        || (h - p.y <= 0.3 && inValley(p.x, p.z, p.y) && this.G(x + (dx / step) * 0.35, z + (dz / step) * 0.35) - p.y <= 0.35);
      return h <= p.y + 0.5; // в прыжке край чуть выше ног — запрыгиваем (приземление поднимет плавно), а не цепляемся
    };
    let nx = p.x + dx, nz = p.z + dz;
    // У героя есть толщина: перед отвесной стеной или боком валуна он останавливается
    // на BODY от неё, а не входит в камень по пояс. Щупаем вперёд и чуть в стороны.
    const wall = (x, z, ux, uz) => {
      for (const [c, s] of FEEL) {
        const qx = x + (ux * c - uz * s) * BODY, qz = z + (uz * c + ux * s) * BODY;
        if (this.G(qx, qz) - p.y > WALL_H) return true;
      }
      return false;
    };
    if (wall(nx, nz, dx / step, dz / step)) {
      // в стену — нет, вдоль неё — да: поворачиваем шаг, пока он не пойдёт по касательной
      let done = false;
      for (const [c, s] of TURN) {
        const tx = (dx * c - dz * s) * c, tz = (dz * c + dx * s) * c, tl = Math.hypot(tx, tz);
        if (wall(p.x + tx, p.z + tz, tx / tl, tz / tl) || !ok(p.x + tx, p.z + tz)) continue;
        // В «углу» (камень впереди слева и справа) обход в одну сторону на следующем кадре упирался,
        // и шаг поворачивал в другую: герой мотался на месте, а с ним и камера. Обход в сторону,
        // противоположную недавнему, не делаем — просто стоим у камня.
        const tl2 = Math.hypot(tx, tz), lt = this._turn;
        if (lt && this._clk - lt.t < 0.25 && (tx * lt.x + tz * lt.z) / tl2 < 0.2) break;
        this._turn = { x: tx / tl2, z: tz / tl2, t: this._clk };
        nx = p.x + tx; nz = p.z + tz; done = true;
        break;
      }
      if (!done) { this.vel.x *= 0.5; this.vel.z *= 0.5; return; }
    }
    if (!ok(nx, nz)) {
      // Упёрлись: скользим вдоль склона/стены по горизонтали. Обходной шаг не должен
      // набирать высоту — иначе герой «лесенкой» вползал туда, куда прямо не пускает.
      const flat = (x, z) => ok(x, z) && this.G(x, z) - p.y <= Math.hypot(x - p.x, z - p.z) * 0.35 + 0.0005;
      let done = false;
      const n = normalAt(nx, nz, this._n2, 0.3), hl = Math.hypot(n.x, n.z);
      if (hl > 0.05) {
        const ux = -n.x / hl, uz = -n.z / hl, up = dx * ux + dz * uz;
        if (up > 0) {
          const tx = p.x + dx - ux * up, tz = p.z + dz - uz * up;
          if (flat(tx, tz)) { nx = tx; nz = tz; done = true; }
        }
      }
      if (!done) {
        if (flat(nx, p.z)) nz = p.z; else if (flat(p.x, nz)) nx = p.x; else { this.vel.x *= 0.5; this.vel.z *= 0.5; return; }
      }
    }
    // Тот же круг тела, что и в pushOutOfWalls: шаг, после которого стена зашла в круг глубже, не делаем
    // (иначе шаг вползал в камень сбоку, а выталкивание отбрасывало назад — герой и камера тряслись у стены).
    // Вместо него — шаг вдоль стены, если он свободен.
    const h0 = this.ringHits(p.x, p.z), h1 = this.ringHits(nx, nz);
    // В прыжке угол камня, задевший край круга тела, не останавливает: раньше герой «упирался в воздух»
    // у угла глыбы. Дрожи в полёте нет — тут достаточно мягкого выталкивания (pushOutOfWalls).
    if (h1.n > h0.n && (this.grounded || h1.n - h0.n >= 3)) {
      const l = Math.hypot(h1.sx, h1.sz);
      if (l < 0.01) return;
      const ux = h1.sx / l, uz = h1.sz / l, mx = nx - p.x, mz = nz - p.z, into = mx * ux + mz * uz;
      // Шаг вдоль стены — без части «в стену». На свободном месте (круг тела пуст) у угла или выступа
      // касательного шага мало: раньше тут был return, и герой намертво вставал у камня на ровном месте
      // («невидимый блок»). Тогда пробуем касательный шаг с небольшим отступом от камня.
      const tx = p.x + mx - ux * Math.min(0, into), tz = p.z + mz - uz * Math.min(0, into);
      let found = false;
      for (const away of h0.n || into < -0.5 * step ? [0] : [0, 0.03, 0.07]) {
        const qx = tx + ux * away, qz = tz + uz * away;
        if (this.ringHits(qx, qz).n > h0.n || !ok(qx, qz)) continue;
        nx = qx; nz = qz; found = true; break;
      }
      // идём вдоль/от камня и задели лишь одну точку — шагаем, pushOutOfWalls мягко отодвинет
      if (!found && (into < 0 || h0.n > 0 || h1.n > 1)) return;
    }
    // Обход (по склону, вдоль камня) повернул шаг — и на прошлых кадрах обход шёл в обратную сторону:
    // это дрожь на месте у порога или в углу. Стоим, а не мотаемся туда-сюда (с героем тряслась и камера).
    {
      const sx = nx - p.x, sz = nz - p.z, sl = Math.hypot(sx, sz);
      if (this.grounded && sl > 1e-5 && (sx * dx + sz * dz) < -0.05 * sl * step) { this.vel.x *= 0.5; this.vel.z *= 0.5; return; } // обход назад — нет
      if (sl > 1e-5 && (sx * dx + sz * dz) < 0.9 * sl * step) {
        const lt = this._div;
        if (lt && this._clk - lt.t < 0.25 && (sx * lt.x + sz * lt.z) < -0.3 * sl) { this.vel.x *= 0.5; this.vel.z *= 0.5; return; }
        this._div = { x: sx / sl, z: sz / sl, t: this._clk };
      }
    }
    p.x = nx; p.z = nz;
    if (this.grounded) {
      const h = this.G(nx, nz);
      if (h < p.y - Math.max(0.3, step * 1.6)) this.grounded = false; // шагнули с обрыва
      else {
        if (Math.abs(h - p.y) > step * MAX_SLOPE + 0.03) this.vOff.y += p.y - h; // ступенька
        p.y = h;
      }
    }
  }

  // Небольшой уступ (0.45–1.9 м) с ровным верхом: перелезаем сами, плавной дугой, без кнопки.
  // Условие — игрок давит в уступ и стоит у него вплотную; верх проверяем на 0.5 м вглубь,
  // чтобы не «запрыгнуть» на острый гребень или обрыв.
  tryMantle(mx, mz, ml) {
    if (!this.grounded || this.sliding || ml < 0.6 || this.mantleCd > 0) return false;
    const p = this.pos, l = Math.hypot(mx, mz), ux = mx / l, uz = mz / l;
    // Пологий подъём (берег, осыпь), по которому и так можно идти, — не уступ: на бегу герой
    // раньше «прыгал» по нему серией перелезаний. Перелезаем, только если по дороге есть крутая ступень.
    // slack: в глубинах скат круче MAX_SLOPE — уже ступень, иначе по нему ни пройти, ни перелезть
    let hp = p.y, dp = 0, steep = false; const slack = p.y < -165 ? 0.003 : 0.03;
    for (let d = 0.25; d <= 0.95; d += 0.1) {
      const h = this.G(p.x + ux * d, p.z + uz * d);
      if (h - hp > (d - dp) * MAX_SLOPE + slack) steep = true;
      hp = h; dp = d;
      if (h - p.y < MANTLE_MIN) continue;
      if (!steep) return false;
      if (h - p.y > MANTLE_MAX + 0.4) return false;
      // верхняя кромка найдена: смотрим площадку за ней
      // На скалах глубин карта высот шагом 1 м растягивает кромку в крутой скат: площадка начинается дальше
      for (const far of p.y < -165 ? MANTLE_FAR : MANTLE_NEAR) {
        const tx = p.x + ux * (d + far), tz = p.z + uz * (d + far), ty = this.G(tx, tz), up = ty - p.y;
        if (up < MANTLE_MIN || up > MANTLE_MAX) return false;
        // над уступом камень (следующий ряд стены, балка) или потолок ниже уступа — туда не пролезть:
        // раньше герой перелезал внутрь камня, и его отбрасывало на несколько метров вниз
        // смотрим весь путь, а не только его конец: стена дома тонкая и умещалась между героем и площадкой
        for (let q = 0; q <= d + far; q += 0.05) if (groundAt(p.x + ux * q, p.z + uz * q, ty) >= ty + 0.6) return false;
        if (groundAt(tx, tz, ty) >= ty + 0.6) return false;
        this.G(p.x, p.z);
        if (ceiling < ty + 0.1) return false;
        this.N(tx, tz, this._n2, 0.35);
        if (this._n2.y < 0.75) continue;                              // тут не ровно
        if (Math.abs(this.G(tx + ux * 0.4, tz + uz * 0.4) - ty) > 0.5) continue; // там обрыв или шип
        this.mantle = { sx: p.x, sy: p.y, sz: p.z, tx, ty, tz, t: 0, dur: 0.28 + up * 0.12 };
        this.mantleCd = 0.5; this.speed = 0;
        return true;
      }
      return false;
    }
    return false;
  }
  mantleStep(dt) {
    const m = this.mantle, p = this.pos;
    m.t += dt;
    const k = Math.min(1, m.t / m.dur), e = k * k * (3 - 2 * k);
    p.x = m.sx + (m.tx - m.sx) * e; p.z = m.sz + (m.tz - m.sz) * e;
    // дуга: сначала вверх, потом вперёд; в верхней точке чуть выше уступа
    p.y = m.sy + (m.ty - m.sy) * Math.min(1, k * 1.5) + Math.sin(k * Math.PI) * 0.35;
    this.vel.set(0, 0, 0); this.grounded = false; this.airT = 0.5;
    if (k >= 1) {
      this.mantle = null; this.grounded = true; this.airT = 0;
      const g = this.G(p.x, p.z);
      if (g < m.ty + 0.6) p.y = g; else { p.y = m.ty; this.pushOutOfWalls(true); } // наверху не то, что ждали (тело столба) — не подбрасываем
    }
  }

  // Упёрся в крутую стену и давит на неё: хватаемся сами (на уступах не нужно жать «Хват»
  // заново после каждой полки). Нужно ~0.3 с упора, чтобы случайное касание не цепляло.
  // Лезем, а с места не сдвигаемся (угол, низ навеса, гладкий бок) — отпускаем стену, и здесь
  // сама по себе (без кнопки «Хват») больше не хватаемся, пока не отойдём: иначе герой хватался
  // и срывался снова и снова, а камера тряслась
  climbStall(dt, inp) {
    const p = this.pos;
    if (!this.climbing || this.manualHold || Math.hypot(inp.mx, inp.my) < 0.3) { this.cRef = null; return; }
    // на дереве не срываемся: упёрлись в ветку или корень — висим, отсюда можно лезть в другую сторону
    if (this.face && (this.face.s?.arms || this.face.s?.limb)) { this.cRef = null; return; }
    // уже залезли куда-то (и, например, упёрлись в навес) — висим, не срываемся: можно лезть вбок или вниз
    if (this.cS && Math.hypot(p.x - this.cS.x, p.y - this.cS.y, p.z - this.cS.z) > 0.5) { this.cRef = null; return; }
    const r = this.cRef;
    if (!r || Math.hypot(p.x - r.x, p.y - r.y, p.z - r.z) > 0.25) { this.cRef = { x: p.x, y: p.y, z: p.z, t: 0 }; return; }
    if ((r.t += dt) < 0.7) return;
    this.cRef = null;
    this.climbing = false; this.face = null; this.climbCd = 0.6; this.airT = 1; this.vel.set(0, 0, 0);
    this.noGrab = { x: p.x, z: p.z };
  }

  // Крадётся: шагов не слышно ни ботам, ни другим игрокам (bots/fight.js, net.js)
  get sneaking() { return this.crouch && (this.grounded || this.airT < 0.3) && !this.climbing && !this.swimming && !this.ride && !this.down; }

  autoGrab(ml, dt) {
    if (this.crouch) { this.pushT = 0; return false; }   // крадётся вдоль стены — сам на неё не лезет
    if (this.noGrab) {
      const d = Math.hypot(this.pos.x - this.noGrab.x, this.pos.z - this.noGrab.z);
      if (d > 2) this.noGrab = null; else if (d < 1.5) { this.pushT = 0; return false; }
    }
    if (!this.grounded || this.sliding || ml < 0.6 || this.climbCd > 0 || this.speed > 1.2) { this.pushT = 0; return false; }
    if ((this.pushT += dt) < 0.3) return false;
    this.pushT = 0;
    const fx = Math.sin(this.facing), fz = Math.cos(this.facing);
    // Крутая развилка требует явного хвата даже после остановки на склоне.
    this.G(this.pos.x, this.pos.z);
    if (lastSolid?.limb?.steep) return false;
    const f = this.findFace(fx, fz);
    return f ? !built(f.s) : !!this.findWall();   // за стену дома или храма — только кнопкой или в прыжке: иначе цеплялись бы у каждой двери
  }

  // Ищем рядом крутую стену, за которую можно схватиться (по кнопке «Хват»)
  findWall(fx = Math.sin(this.facing), fz = Math.cos(this.facing)) {
    const p = this.pos, n = this.n;
    const dirs = [[fx, fz]];
    this.climbN(p.x, p.z, n, 0.35);
    const hl = Math.hypot(n.x, n.z);
    if (hl > 0.08) dirs.push([-n.x / hl, -n.z / hl]); // в сторону подъёма
    for (const [dx, dz] of dirs) {
      for (let d = 0; d <= 1.25; d += 0.25) {
        const x = p.x + dx * d, z = p.z + dz * d;
        this.climbN(x, z, n, 0.35);
        if (n.y >= STEEP) continue;
        // в глубинах хватаемся только за склон, что поднимается туда, куда идём, а не за тот, с которого уходим
        if (p.y < -165 && !hitSolid && n.x * fx + n.z * fz > 0.1) continue;
        const dh = this.G(x, z) - p.y;
        if (dh > -0.6 && dh < 1.9) return { x, z };
      }
    }
    return null;
  }

  grab(fx = Math.sin(this.facing), fz = Math.cos(this.facing)) {
    if (this.grabFace(fx, fz)) return true;
    const w = this.findWall(fx, fz);
    if (!w) return false;
    const ox = this.pos.x, oy = this.pos.y, oz = this.pos.z;
    this.pos.set(w.x, this.G(w.x, w.z), w.z);
    this.vOff.x += ox - this.pos.x; this.vOff.y += oy - this.pos.y; this.vOff.z += oz - this.pos.z;
    this.climbing = true; this.grounded = false; this.climbT0 = (this.climbT0 || 0) + 1;
    this.vel.set(0, 0, 0);
    return true;
  }

  // ---- Лазание по бокам глыб (скал-«массивов» спуска): хват на отвесной грани, вверх/вниз/вбок, вылезание на верх ----
  // Грань впереди, достаточно высокая, чтобы не перелезть на ходу (это делает tryMantle)
  findFace(ux, uz, minUp = 1.5) {
    const p = this._fc || (this._fc = {});
    if (!rockFace(this.pos.x, this.pos.z, this.pos.y + 0.9, ux, uz, p)) return null;
    if (p.top - this.pos.y < minUp || (!p.s.base && this.pos.y + 0.9 < p.s.bottom + 0.2)) return null;   // у дома под стеной — фундамент, держаться есть за что
    return p;
  }
  grabFace(ux, uz, minUp = 1.5) {
    const f = this.findFace(ux, uz, minUp);
    if (!f) return false;
    // грудь, голова или ноги на этом месте были бы в камне (узкая щель): иначе герой «вставал» внутрь камня, а камера в голову
    const tight = (e) => {
      const hx = f.bx + f.nx * e, hz = f.bz + f.nz * e, y = this.pos.y;
      return rockAt(hx, hz, y + 0.8) || rockAt(hx, hz, y + 1.3) || this.G(hx, hz) - y > 0.6;
    };
    // Ствол у ног бывает шире, чем у груди: хватаемся на ширину этого бугра дальше от коры
    let e = 0;
    while (tight(0.42 + e)) if (!f.s.arms || (e += 0.1) > 0.9) return false;
    const ox = this.pos.x, oy = this.pos.y, oz = this.pos.z;
    this.pos.x = f.bx + f.nx * (HUG + e); this.pos.z = f.bz + f.nz * (HUG + e);
    this.vOff.x += ox - this.pos.x; this.vOff.y += oy - this.pos.y; this.vOff.z += oz - this.pos.z;
    this.face = { s: f.s, nx: f.nx, nz: f.nz };
    this.climbing = true; this.grounded = false; this.climbT0 = (this.climbT0 || 0) + 1; this.vel.set(0, 0, 0);
    return true;
  }
  // Повиснуть на кромке, на которой стоишь, чтобы спуститься по отвесной стене вниз (кнопка «Хват» у обрыва)
  grabEdge(ux, uz) {
    const p = this.pos;
    this.G(p.x, p.z);
    const s = lastSolid;
    if (!(s?.climb || rockAt(p.x,p.z,p.y-.8))) return false;
    let drop = false;
    for (let d = 0.5; d <= 1.1 && !drop; d += 0.2) drop = this.G(p.x + ux * d, p.z + uz * d) < p.y - 1.8;
    if (!drop) return false;
    if (s?.base) return this.grabEave(s, ux, uz);
    const yq = p.y - 0.7;
    let d = 0;
    while (d < 1.6 && rockAt(p.x + ux * d, p.z + uz * d, yq)) d += 0.05;
    if (d >= 1.6 || d < 0.01) return false;
    const bx = p.x + ux * (d - 0.05), bz = p.z + uz * (d - 0.05), n = this._n3 || (this._n3 = { x: 0, z: 0 });
    if (!rockNormal(bx, bz, yq, n)) { n.x = ux; n.z = uz; }
    const ox = p.x, oy = p.y, oz = p.z;
    p.x = bx + n.x * HUG; p.z = bz + n.z * HUG; p.y -= 1.5;
    this.vOff.x += ox - p.x; this.vOff.y += oy - p.y; this.vOff.z += oz - p.z;
    this.face = { s, nx: n.x, nz: n.z };
    this.climbing = true; this.grounded = false; this.climbT0 = (this.climbT0 || 0) + 1; this.vel.set(0, 0, 0);
    return true;
  }
  // То же на крыше или полу дома: перекрытие тонкое, поэтому держимся за стену под ним
  grabEave(s, ux, uz) {
    const p = this.pos, y0 = p.y, n = { x: ux, z: uz }, e = 1.5;
    let d = 0, top = p.y;
    for (; d < 1.6; d += 0.05) { const g = this.G(p.x + ux * d, p.z + uz * d); if (g < y0 - 1.2) break; top = g; if (lastSolid?.base) s = lastSolid; }
    if (d >= 1.6) return false;
    if (s.box) boxNormal(s, p.x + ux * d, p.z + uz * d, n);
    const bx = p.x + ux * d, bz = p.z + uz * d, y = top - e;
    let w = -1;
    for (let k = -0.2; k <= 0.4 && w < 0; k += 0.05) if (rockAt(bx - n.x * k, bz - n.z * k, y + 0.8)) w = k + 0.2;
    if (w < 0) return false;
    const x = bx + n.x * (0.2 - w + 0.05 + HUG), z = bz + n.z * (0.2 - w + 0.05 + HUG);
    for (let h = 0.3; h < e + 1; h += 0.15) if (rockAt(x, z, y + h)) return false;
    this.vOff.x += p.x - x; this.vOff.y += p.y - y; this.vOff.z += p.z - z;
    p.set(x, y, z);
    this.face = { s: rockAt(bx - n.x * (w - 0.2), bz - n.z * (w - 0.2), y + 0.8) || s, nx: n.x, nz: n.z };
    this.climbing = true; this.grounded = false; this.climbT0 = (this.climbT0 || 0) + 1; this.vel.set(0, 0, 0);
    return true;
  }
  // Стоим на кромке скалы с обрывом впереди — можно повиснуть и слезть по грани (для подсветки кнопки «Хват»)
  edgeAhead() {
    if (!this.grounded || this.sliding) return false;
    const p = this.pos, ux = Math.sin(this.facing), uz = Math.cos(this.facing);
    this.G(p.x, p.z);
    if (!(lastSolid?.climb || rockAt(p.x,p.z,p.y-.8))) return false;
    for (let d = 0.5; d <= 1.1; d += 0.2) if (this.G(p.x + ux * d, p.z + uz * d) < p.y - 1.8) return true;
    return false;
  }
  // В прыжке: тянемся к грани, к которой летим, — «долететь до уступа и успеть зацепиться»
  airGrab(inp, mx, mz, ml) {
    if (this.airT < 0.12 || this.mantle) return false;
    if (!inp.grab && this.loose) return false;   // столкнули — спасает только «Хват»
    if (!inp.grab && this.noGrab && Math.hypot(this.pos.x - this.noGrab.x, this.pos.z - this.noGrab.z) < 1.5) return false;
    const a = ml > 0.3 ? Math.atan2(mx, mz) : this.facing, ux = Math.sin(a), uz = Math.cos(a);
    if (!inp.grab && ml < 0.5) return false;
    // Невысокий край (до 1.9 м над ногами — руки и так достают до верха) не хватаем, а сразу перелезаем на него: раньше герой на миг
    // повисал на стене (поза лазания) и тут же вылезал — это мелькало при прыжке с уступа на уступ.
    const f = this.findFace(ux, uz, 0.3), p = this.pos;
    if (f && built(f.s) && !inp.grab) {   // в доме прыжок у стены — просто прыжок; снаружи цепляемся
      this.G(p.x, p.z);
      if (this.noHouse || ceiling < p.y + 4) return false;
    }
    if (f && f.top - p.y < 1.9) {
      const tx = f.bx - f.nx * 0.55, tz = f.bz - f.nz * 0.55, ty = this.G(tx, tz), up = ty - p.y;
      if (up > -0.2 && up < 2.0 && groundAt(tx, tz, ty) < ty + 0.6 && !rockAt(tx, tz, ty + 1.0) && this.headFree(ty)) {
        this.mantle = { sx: p.x, sy: p.y, sz: p.z, tx, ty, tz, t: 0, dur: 0.2 + Math.max(0, up) * 0.12 };
        this.mantleCd = 0.4; this.speed = 0;
        this.mantleStep(0);
        return true;
      }
    }
    return this.grabFace(ux, uz, 0.3);
  }
  faceStep(dt, inp) {
    const f = this.face, p = this.pos, v = this.vel;
    const ux = -f.nx, uz = -f.nz;                      // в стену
    // Куда хотим: вбок вдоль грани и вверх/вниз. Граница камня ищется заново (грань изогнута, скалы
    // переходят одна в другую). Точку принимаем, только если там есть за что держаться и тело не
    // оказывается внутри породы стены или под чужой скалой: тогда просто упираемся, без «телепорта».
    const guide = f.s?.arms && inp.my > .3 && Math.abs(inp.mx)<.12 ? forkGuide(f.s,p) : 0;
    const ml = (guide || inp.mx) * CLIMB * dt, dy = inp.my * CLIMBV * dt * (1 - .5*Math.abs(guide));
    // Грань ищем на уровне ног, груди и рук и прижимаемся к самой близкой её части: на неровной глыбе
    // герой не висит в воздухе, когда камень на уровне ног отступил, а у груди — рядом.
    // stay — остаёмся на месте: тут держимся всегда, даже если рядом нависает чужая глыба
    // (раньше в таком месте герой срывался — «не получается зацепиться»)
    const seat = (qx, qz, y, stay) => {
      let best = null;
      for (const yh of f.s?.base ? HOLDS_HOUSE : HOLDS) {
        const far = yh < 0.3 || yh > 1.3;
        if (far && best) continue;
        for (let d = far ? -0.1 : -0.6; d <= (f.s?.base ? 0.8 : 1.5); d += 0.05) {
          const r = rockAt(qx + ux * d, qz + uz * d, y + yh);
          if (!r) continue;
          if (!best || d < best[0]) best = [d, r, yh];
          break;
        }
      }
      if (!best) return null;
      // уточняем, где начинается камень (шаг поиска 5 см давал «пилу»: герой на стене дрожал туда-сюда)
      let [d, r] = best;
      { let lo = d - 0.05, hi = d; for (let k = 0; k < 4; k++) { const m = (lo + hi) / 2; if (rockAt(qx + ux * m, qz + uz * m, y + best[2])) hi = m; else lo = m; } d = hi; }
      const bx = qx + ux * (d - 0.05), bz = qz + uz * (d - 0.05), hx = bx + f.nx * 0.42, hz = bz + f.nz * 0.42;
      if (stay) return rockAt(hx, hz, y + 0.8) || terrainAt(hx, hz, y + 0.8) > y + 0.8 ? null : [bx, bz, r];   // но не грудью в камне
      if (terrainAt(hx, hz, y + 0.35) > y + 0.35) return null;                              // там порода стены шахты
      if (rockAt(hx, hz, y + 0.3) || rockAt(hx, hz, y + 1.25)) return null;        // там чужая скала (голова или ноги)
      // перекрытие тонкое (0.15 м): на слабом телефоне голова перескакивала его за один шаг
      for (let h = p.y + 1.25; h < y + 1.25; h += 0.1) if (bodyAt(hx, hz, h)) return null;
      return [bx, bz, r];
    };
    let b = null, ny = p.y;
    for (const [kl, kv] of [[1, 1], [0, 1], [1, 0], [0, 0]]) {
      b = seat(p.x - uz * ml * kl, p.z + ux * ml * kl, p.y + dy * kv, kl === 0 && kv === 0);
      if (b) { ny = p.y + dy * kv; break; }
    }
    // На дереве корень или ветка вплотную к стволу мешают лезть дальше: перехватываемся на свободное место рядом
    const tree = f.s?.arms || f.s?.limb;
    if (tree && inp.my > 0.2 && (!b || ny === p.y) && (this._rgT = (this._rgT || 0) - dt) <= 0) {
      if (this.regrip(dy)) return;
      this._rgT = 0.25;   // свободного места нет — ищем снова не каждый кадр
    }
    // Стенка переходит в покатый верх: ногам тесно, но край уже по грудь — вылезаем на него, а не висим
    if (inp.my > 0.2 && (!b || ny === p.y) && f.s && f.s.mine) for (let d = 0.3; d <= 1.2; d += 0.15) {
      const tx = p.x + ux * d, tz = p.z + uz * d, ty = groundAt(tx, tz, p.y + 1.7);
      if (ty < p.y + 0.2 || ty > p.y + 1.9 || terrainAt(tx, tz, ty + 1.5) > ty + 0.3) continue;
      this.mantle = { sx: p.x, sy: p.y, sz: p.z, tx, ty, tz, t: 0, dur: 0.55 };
      this.mantleCd = 0.5; this.climbCd = 0.5; this.slideGrace = 1; this.face = null; this.climbing = false; this.speed = 0;
      return;
    }
    // Упёрлись в угол между камнями у луча: дальше лезем по самой поверхности (climbStep), а не висим на месте
    if (inp.my > 0.2 && (!b || ny === p.y) && f.s && f.s.mine && inValley(p.x, p.z, p.y)) for (let d = 0; d <= 1.3; d += 0.1) {
      const tx = p.x + ux * d, tz = p.z + uz * d, ty = this.G(tx, tz);
      if (ty < p.y - 0.1) continue;
      if (ty > p.y + 1.3) break;
      this.vOff.x += p.x - tx; this.vOff.y += p.y - ty; this.vOff.z += p.z - tz;
      p.set(tx, ty, tz); this.face = null; this.climbT0 = (this.climbT0 || 0) + 1;
      return;
    }
    if (!b) {
      // Упёрлись головой в навес (или грудью в его край), а стена перед нами на месте — просто висим,
      // а не срываемся вниз. Срываемся, только если держаться и правда не за что.
      let hold = false;
      for (const yh of tree ? [0.35, 0.8, 1.2] : [0.35, 0.8]) for (let d = tree ? -0.4 : 0; d <= 0.9 && !hold; d += 0.1) if (rockAt(p.x + ux * d, p.z + uz * d, p.y + yh)) hold = true;
      if (!hold) { this.face = null; this.climbing = false; this.climbCd = 0.3; this.airT = 1; return; }
      v.set(0, 0, 0);
      this.climbAmt = 0; this.climbMx = 0; this.climbMy = 0;
      if (inp.jump) { this.face = null; this.climbing = false; this.climbCd = 0.35; this.airT = 1; v.set(f.nx * 4.5, 7.5, f.nz * 4.5); }
      else if (inp.grab) { this.face = null; this.climbing = false; this.climbCd = 0.3; this.airT = 1; v.set(f.nx * 1.5, 0, f.nz * 1.5); }
      return;
    }
    const s = f.s = b[2], yq = ny + 0.6;
    const nn = this._n4 || (this._n4 = { x: 0, z: 0 });
    if (s.box ? boxNormal(s, b[0], b[1], nn) : rockNormal(b[0], b[1], yq, nn)) {
      let ax = f.nx * 0.65 + nn.x * 0.35, az = f.nz * 0.65 + nn.z * 0.35; const al = Math.hypot(ax, az) || 1;
      f.nx = ax / al; f.nz = az / al;
    }
    const ox = p.x, oz = p.z;
    {
      // от стены/к стене — сглаженно: на неровной колонне точка опоры прыгала то ближе, то дальше,
      // и герой дрожал на стене каждый кадр. Вдоль стены — сразу.
      const tx = b[0] + f.nx * HUG, tz = b[1] + f.nz * HUG, ddx = tx - ox, ddz = tz - oz, nd = ddx * f.nx + ddz * f.nz;
      const k = Math.abs(nd) > 0.4 ? 1 : 0.15;
      p.x = tx - f.nx * nd * (1 - k); p.z = tz - f.nz * nd * (1 - k);
    }
    this.vOff.x += ox - p.x; this.vOff.z += oz - p.z;
    const thin = s.base || s.box;   // стена постройки: она тонкая и сложена из деталей
    let topIn = thin ? stackTop(s, b[0] - f.nx * 0.09, b[1] - f.nz * 0.09) : fieldTop(s, b[0] - f.nx * 0.35, b[1] - f.nz * 0.35);
    if (topIn < -1e8) topIn = p.y + 5;
    p.y = ny;
    if (s.arms && inp.my > .2) {
      const fork = nearbyFork(s,p);
      if (fork && Math.abs(groundAt(fork.x,fork.z,fork.y)-fork.y)<.2) {
        this.mantle = { sx:p.x, sy:p.y, sz:p.z, tx:fork.x, ty:fork.y, tz:fork.z, t:0, dur:.5 };
        this.mantleCd=.5; this.climbCd=.5; this.face=null; this.climbing=false; this.speed=0;
        return;
      }
    }
    // руки достали до верха — вылезаем наверх
    if (thin) {
      if (inp.my > 0.2 && p.y + 1.25 >= topIn && this.ontoWall(b, topIn)) return;
    } else if (inp.my > 0.2 && p.y + 1.25 >= topIn) {
      // у стены шахты верх грани — пол следующей пустоты: пол ищем на его высоте, а не на уровне ног
      const tx = b[0] - f.nx * 0.75, tz = b[1] - f.nz * 0.75, ty = s.mine || s.arms ? groundAt(tx, tz, topIn + 0.1) : this.G(tx, tz);
      if (ty > p.y - 0.5 && ty < p.y + 2.6 && groundAt(tx, tz, ty) < ty + 0.6) {
        this.mantle = { sx: p.x, sy: p.y, sz: p.z, tx, ty, tz, t: 0, dur: 0.55 };
        this.mantleCd = 0.5; this.climbCd = 0.5; this.face = null; this.climbing = false; this.speed = 0;
        return;
      }
    }
    // дошли ногами до земли
    const g = this.G(p.x, p.z);
    if (inp.my < 0 && p.y <= g + 0.04 && g - p.y < 0.6) {
      this.face = null; this.climbing = false; this.grounded = true; p.y = g; this.airT = 0; this.climbCd = 0.3;
      return;
    }
    { let d = Math.atan2(ux, uz) - this.facing; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; this.facing += d * Math.min(1, dt * 9); }
    this.climbLean = 0.12;
    const amt = Math.min(1, Math.hypot(inp.mx, inp.my));
    this.climbPhase += dt * amt * 7.5 * (inp.my < -0.3 ? -1 : 1);
    this.climbAmt = amt; this.climbMx = inp.mx; this.climbMy = inp.my; // куда лезем — для рук от первого лица
    v.set(0, 0, 0);
    if (inp.jump) {            // оттолкнуться от грани: прыжок вверх-назад
      this.face = null; this.climbing = false; this.climbCd = 0.35; this.airT = 1;
      v.set(f.nx * 4.5, 7.5, f.nz * 4.5);
    } else if (inp.grab) {     // отпустить
      this.face = null; this.climbing = false; this.climbCd = 0.3; this.airT = 1;
      v.set(f.nx * 1.5, 0, f.nz * 1.5);
    }
  }
  // Свободно ли над героем до высоты top: сквозь потолок или навес наверх не вылезаем
  headFree(top) {
    const p = this.pos;
    for (let y = p.y + 1.3; y < top + 1.3; y += 0.1) if (bodyAt(p.x, p.z, y)) return false;
    return true;
  }
  // Вылезти на верх стены: на крышу или пол за ней, а если там пусто — на саму стену. Сквозь перекрытие
  // и в окно, куда герой не помещается, не пролезаем
  ontoWall(b, top) {
    const p = this.pos, f = this.face;
    const free = (x, z, from) => { for (let y = from; y < top + 1.3; y += 0.1) if (bodyAt(x, z, y)) return false; return true; };
    if (!free(p.x, p.z, p.y + 0.3)) return false;
    for (const d of [0.75, 0.17]) {
      const tx = b[0] - f.nx * d, tz = b[1] - f.nz * d, ty = groundAt(tx, tz, top + 0.1);
      if (ty < top - 0.3 || ty > top + 0.9) continue;
      let ok = true;
      for (let q = 0.2; q <= d + 0.01 && ok; q += 0.1) { const x = b[0] - f.nx * q, z = b[1] - f.nz * q; ok = free(x, z, Math.max(top, groundAt(x, z, top + 0.1)) + 0.1); }
      if (!ok) continue;
      this.mantle = { sx: p.x, sy: p.y, sz: p.z, tx, ty, tz, t: 0, dur: 0.55 };
      this.mantleCd = 0.5; this.climbCd = 0.5; this.face = null; this.climbing = false; this.speed = 0;
      return true;
    }
    return false;
  }
  // Ближайшее место до 1.2 м вокруг, где кора под руками, тело не в камне и можно подняться дальше
  regrip(dy) {
    const p = this.pos, f = this.face, q = this._rg || (this._rg = {}), y = p.y + dy;
    const free = (x, z, up) => !rockAt(x, z, up + 0.3) && !rockAt(x, z, up + 0.8) && !rockAt(x, z, up + 1.25);
    let best = null, bd = 1.2;
    for (const away of [0, 0.4, 0.8]) for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2, x0 = p.x + Math.cos(a) * away, z0 = p.z + Math.sin(a) * away;
      if (away && !free(x0, z0, p.y)) continue;
      for (let i = 0; i < (away ? 8 : 16); i++) {
        const c = (i / (away ? 8 : 16)) * Math.PI * 2;
        if (!rockFace(x0, z0, y + 0.8, Math.cos(c), Math.sin(c), q) || !(q.s.arms || q.s.limb)) continue;
        const x = q.bx + q.nx * HUG, z = q.bz + q.nz * HUG, d = Math.hypot(x - p.x, z - p.z);
        if (d >= bd || !free(x + q.nx * 0.08, z + q.nz * 0.08, y) || !free(x + q.nx * 0.08, z + q.nz * 0.08, y + 0.3) || this.G(x, z) - y > 0.6) continue;
        bd = d; best = { x, z, s: q.s, nx: q.nx, nz: q.nz };
      }
      if (!away) break;
    }
    if (!best) return false;
    this.vOff.x += p.x - best.x; this.vOff.y -= dy; this.vOff.z += p.z - best.z;
    p.set(best.x, y, best.z);
    f.s = best.s; f.nx = best.nx; f.nz = best.nz;
    return true;
  }
  _topAt(s, x, z) { return fieldTop(s, x, z); }

  // Лазание: стик вверх/вниз — по стене, влево/вправо — вбок.
  climbStep(dt, inp) {
    if (this.face) return this.faceStep(dt, inp);
    const p = this.pos, v = this.vel;
    const n = this.climbN(p.x, p.z, this.n, 0.35), hl = Math.hypot(n.x, n.z);
    if (n.y > 0.8 || hl < 1e-3) { // вылезли на ровное
      this.climbing = false; this.grounded = true;
      { const g = this.G(p.x, p.z); if (g - p.y < 0.6) p.y = g; }
      // Мы стоим прямо на кромке: уклон «вниз от ног» тут огромный, и сразу включалось бы
      // скольжение вниз по той самой стене, на которую только что залезли. Отступаем
      // от края вглубь уступа и на секунду отключаем скольжение.
      if (hl > 1e-3) {
        const ix = -n.x / hl, iz = -n.z / hl, ox = p.x, oy = p.y, oz = p.z;
        for (let d = 0.1; d <= 0.45; d += 0.1) {
          const qx = p.x + ix * 0.1, qz = p.z + iz * 0.1, h = this.G(qx, qz);
          if (h - p.y < -0.15 || h - p.y > 0.35) break;
          p.x = qx; p.z = qz; p.y = h;
        }
        // физика уже на новом месте, а картинка догоняет за ~0.15 с — без «телепорта»
        this.vOff.x += ox - p.x; this.vOff.y += oy - p.y; this.vOff.z += oz - p.z;
      }
      this.slideGrace = 1.0; this.sliding = false;
      return;
    }
    // вверх по склону (в плане). Сглаживаем: в углу между двумя гранями нормаль прыгает с кадра на кадр,
    // и герой дёргался туда-сюда на месте, не поднимаясь
    let ux = -n.x / hl, uz = -n.z / hl;
    const cu = this.cUp || (this.cUp = { x: ux, z: uz });
    if (this.cUpT !== this.climbT0) { cu.x = ux; cu.z = uz; this.cUpT = this.climbT0; }
    cu.x += (ux - cu.x) * Math.min(1, dt * 10); cu.z += (uz - cu.z) * Math.min(1, dt * 10);
    { const l = Math.hypot(cu.x, cu.z); if (l > 0.2) { ux = cu.x / l; uz = cu.z / l; } else { ux = cu.x / 0.2; uz = cu.z / 0.2; } }
    // Скорость вдоль самой поверхности постоянная. Наклон меряем прямо под рукой, в сторону движения:
    // усреднённая нормаль на полке посреди отвесной стены «видит» стену, и герой полз по полке
    // секундами, будто застрял
    const sg = inp.my < 0 ? -1 : 1, e = 0.06 * sg;
    const sl = (this.G(p.x + ux * e, p.z + uz * e) - p.y) / e;
    const fwd = Math.max(n.y * 0.5, 1 / Math.hypot(1, sl));
    const mvx = ux * inp.my * fwd - uz * inp.mx, mvz = uz * inp.my * fwd + ux * inp.mx;
    const amt = Math.min(1, Math.hypot(inp.mx, inp.my));
    const cx0 = p.x, cz0 = p.z, cy0 = p.y;
    p.x += mvx * CLIMB * dt; p.z += mvz * CLIMB * dt;
    this.collide();
    p.y = this.G(p.x, p.z);
    if (cy0 - p.y > 0.6) { // край склона: теряем опору и падаем с текущей высоты
      p.y = cy0; this.climbing = false; this.grounded = false;
      this.climbCd = .3; this.airT = 0; v.set(0, 0, 0); return;
    }
    // > 2 — под ногами сплошная порода без пустоты: рельеф там отвечает высотой поверхности, и героя выкидывало наверх
    if ((hitSolid && p.y - cy0 > 0.6) || p.y - cy0 > 2) {
      p.x = cx0; p.z = cz0; p.y = cy0;
      // склон перешёл в отвесный бок глыбы — дальше лезем по нему
      if (inp.my > 0.2 && inValley(cx0, cz0, cy0) && this.grabFace(ux, uz, 0.3)) return;
    } // над головой чужая скала: упираемся
    // лицом к стене: поворачиваемся плавно (нормаль на гранях скалы чуть «дрожит»)
    { let d = Math.atan2(ux, uz) - this.facing; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; this.facing += d * Math.min(1, dt * 8); }
    this.climbLean = Math.asin(Math.min(1, n.y));
    this.climbPhase += dt * amt * 7.5 * (inp.my < -0.3 ? -1 : 1);
    this.climbAmt = amt; this.climbMx = inp.mx; this.climbMy = inp.my; // куда лезем — для рук от первого лица
    v.set(0, 0, 0);
    if (inp.jump) { // оттолкнуться от стены
      this.climbing = false; this.climbCd = 0.35; this.airT = 1;
      v.set(n.x / hl * 4.5, 7.5, n.z / hl * 4.5);
    } else if (inp.grab) { // отпустить стену
      this.climbing = false; this.climbCd = 0.3; this.airT = 1;
      v.set(n.x / hl * 1.5, 0, n.z / hl * 1.5);
    }
  }

  // Плавание: держимся у поверхности, гребём медленно, у берега встаём на дно
  swimStep(dt, inp, mx, mz, wl) {
    const p = this.pos, v = this.vel;
    this.swimT += dt;
    // фаза гребка копится по кадрам: раньше это было swimT × частота(скорость) — чем дольше плыли, тем сильнее
    // любое дрожание скорости (камень, струя) прыгало фазой, и лапы начинали бешено дёргаться (07.12)
    this.swimPh = (this.swimPh || 0) + dt * (6 + this.speed * 1.5);
    const top = inp.sprint ? SWIM_FAST : SWIM;
    const k = Math.min(1, dt * 4), fp = this.fallP;
    v.x += (mx * top + fp.x - v.x) * k; v.z += (mz * top + fp.z - v.z) * k;
    v.y -= fp.down * 6 * dt; // струя притапливает
    // всплываем к уровню «голова над водой»
    const want = wl - 1.0;
    v.y += ((want - p.y) * 14 - v.y * 5) * dt;
    p.y += v.y * dt;
    const dist = Math.hypot(v.x, v.z) * dt, n = Math.max(1, Math.ceil(dist / 0.2));
    for (let i = 0; i < n; i++) {
      const nx = p.x + (v.x * dt) / n, nz = p.z + (v.z * dt) / n;
      // крутой берег или бок глыбы — упёрлись; щупаем и на толщину тела вперёд, чтобы не вплыть в камень
      const sl = Math.hypot(nx - p.x, nz - p.z) || 1, ux = (nx - p.x) / sl, uz = (nz - p.z) / sl;
      if (this.G(nx, nz) - p.y > 0.9 || this.G(nx + ux * SWIM_R, nz + uz * SWIM_R) - p.y > 0.9) { v.x *= 0.3; v.z *= 0.3; break; }
      // Как и пешком: шаг, после которого камень глубже зашёл в круг тела, не делаем — иначе подплыли
      // вплотную, выталкивание отбросило назад, снова подплыли… (герой и камера тряслись у скалы).
      // Вместо него — шаг вдоль камня, если он свободен.
      const h0 = this.swimRing(p.x, p.z, p.y), h1 = this.swimRing(nx, nz, p.y);
      const l1 = Math.hypot(h1.sx, h1.sz), wx = h1.sx / (l1 || 1), wz = h1.sz / (l1 || 1), mx2 = nx - p.x, mz2 = nz - p.z;
      if (h1.n > h0.n && l1 > 0.01 && mx2 * wx + mz2 * wz < 0) {
        const into = mx2 * wx + mz2 * wz, ml2 = Math.hypot(mx2, mz2);
        let tx = p.x + mx2 - wx * into, tz = p.z + mz2 - wz * into, ok = false;
        // в выемке камня касательного шага мало — пробуем чуть отступив от камня
        for (const away of h0.n || into < -0.5 * ml2 ? [0] : [0, 0.03, 0.07]) {
          const qx = tx + wx * away, qz = tz + wz * away;
          if (this.swimRing(qx, qz, p.y).n > h0.n || this.G(qx, qz) - p.y > 0.9) continue;
          tx = qx; tz = qz; ok = true; break;
        }
        if (!ok && !h0.n && h1.n === 1 && into > -0.5 * ml2) { tx = nx; tz = nz; ok = true; } // задели лишь выступ
        if (!ok) {
          const vn = v.x * wx + v.z * wz; if (vn < 0) { v.x -= wx * vn; v.z -= wz * vn; }
          break;
        }
        p.x = tx; p.z = tz;
        const vn = v.x * wx + v.z * wz; if (vn < 0) { v.x -= wx * vn; v.z -= wz * vn; }
        continue;
      }
      p.x = nx; p.z = nz;
    }
    // Тело пловца — круг радиусом с героя: если бок глыбы зашёл в него (подплыли боком, течение),
    // мягко отталкиваемся наружу — герой не «тонет» в камне
    for (let it = 0; it < 4; it++) {
      let sx = 0, sz = 0;
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2, cx = Math.cos(a), cz = Math.sin(a);
        if (this.G(p.x + cx * SWIM_R, p.z + cz * SWIM_R) - p.y > 0.9) { sx -= cx; sz -= cz; }
      }
      const l = Math.hypot(sx, sz);
      if (l < 0.01) break;
      p.x += (sx / l) * 0.03; p.z += (sz / l) * 0.03;
      const vn = v.x * (sx / l) + v.z * (sz / l);
      if (vn < 0) { v.x -= (sx / l) * vn; v.z -= (sz / l) * vn; }
    }
    this.collide();
    const g = this.G(p.x, p.z);
    if (p.y <= g && g - p.y < 0.6) { // нащупали дно (а не низ нависающей глыбы над головой)
      p.y = g; this.swimming = false; this.grounded = true; v.y = 0;
      return;
    }
    if (inp.jump && this.swimT > 0.3 && p.y > want - 0.15) { // выпрыгнуть из воды
      this.swimming = false; this.grounded = false; this.airT = 1;
      v.y = 6.2;
    }
  }

  swimRing(x, z, y) {
    let n = 0, sx = 0, sz = 0;
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2, cx = Math.cos(a), cz = Math.sin(a);
      if (this.G(x + cx * SWIM_R, z + cz * SWIM_R) - y > 0.9) { n++; sx -= cx; sz -= cz; }
    }
    return { n, sx, sz };
  }

  // сколько точек круга тела (12 по кругу на BODY) упираются в стену и куда от неё отходить
  ringHits(x, z) {
    const y = this.pos.y, r = this._ring || (this._ring = { n: 0, sx: 0, sz: 0 });
    r.n = 0; r.sx = 0; r.sz = 0;
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2, cx = Math.cos(a), cz = Math.sin(a);
      if (this.G(x + cx * BODY, z + cz * BODY) - y > WALL_H) { r.n++; r.sx -= cx; r.sz -= cz; }
    }
    return { n: r.n, sx: r.sx, sz: r.sz };
  }

  // Тело героя — круг радиусом BODY. Шаг щупает стену только впереди, поэтому боком (идя вдоль глыбы,
  // съезжая, приземляясь рядом) герой мог зайти в камень по плечо. Если стена зашла в круг —
  // мягко отодвигаемся от неё, но только туда, где не выше ступеньки.
  pushOutOfWalls(force = false) {
    const p = this.pos;
    // сами стоим внутри стены (тело столба) — выталкиваемся дальше и не ждём ровной площадки
    const inside = force || this.G(p.x, p.z) - p.y > WALL_H;
    for (let it = 0; it < (inside ? 30 : 3); it++) {
      let sx = 0, sz = 0;
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2, cx = Math.cos(a), cz = Math.sin(a);
        if (this.G(p.x + cx * BODY, p.z + cz * BODY) - p.y > WALL_H) { sx -= cx; sz -= cz; }
      }
      const l = Math.hypot(sx, sz);
      if (l < 0.01) {
        // кругом камень — ищем ближайшее свободное место до 3 м и переносим туда (картинка догонит плавно)
        if (inside) for (let d = 0.4; d <= 3; d += 0.2) for (let k = 0; k < 16; k++) {
          const a = (k / 16) * Math.PI * 2, qx = p.x + Math.cos(a) * d, qz = p.z + Math.sin(a) * d, h = this.G(qx, qz);
          if (h - p.y <= 0.36 && h > p.y - 3 && !wallBetween(p.x, p.y, p.z, qx, p.y, qz)) { this.vOff.x += p.x - qx; this.vOff.z += p.z - qz; p.x = qx; p.z = qz;
            if (this.grounded || h > p.y) { this.vOff.y += p.y - h; p.y = h; } // в воздухе не ставим сразу на пол внизу — долетим сами
            return; }
        }
        return;
      }
      const qx = p.x + (sx / l) * 0.05, qz = p.z + (sz / l) * 0.05, h = this.G(qx, qz);
      if (h - p.y > 0.36 && !inside) return;
      if (this.grounded && h < p.y - 0.3) return; // не сталкиваемся с обрыва
      p.x = qx; p.z = qz;
      if (this.grounded && h - p.y <= 0.36) p.y = Math.max(p.y, h);
      const vn = this.vel.x * (sx / l) + this.vel.z * (sz / l);
      if (vn < 0) { this.vel.x -= (sx / l) * vn; this.vel.z -= (sz / l) * vn; }
    }
  }

  // Оказались под/внутри следа твёрдой глыбы в воздухе: ищем ближайшую сторону, где опора ниже ног
  pushOutOfSolid() {
    const p = this.pos;
    this.G(p.x, p.z);
    // ствол расширяется книзу: в быстром падении вдоль него за кадр уходим в кору глубже, чем на полметра
    const far = lastSolid?.arms ? 3 : 0.75;
    for (let d = 0.15; d <= far; d += 0.15) for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2, qx = p.x + Math.cos(a) * d, qz = p.z + Math.sin(a) * d;
      if (this.G(qx, qz) < p.y - 0.05 && !wallBetween(p.x, p.y, p.z, qx, p.y, qz)) {
        this.vOff.x += p.x - qx; this.vOff.z += p.z - qz;
        p.x = qx; p.z = qz;
        this.vel.x = Math.cos(a) * 1.0; this.vel.z = Math.sin(a) * 1.0;
        return true;
      }
    }
    return false;
  }

  // Падаем вдоль отвесной стены: «приземлиться» на её грань нельзя — отодвигаемся
  // от стены и летим дальше, а не сползаем внутри камня
  slipOffWall() {
    const p = this.pos, n = this.N(p.x, p.z, this.n, 0.35);
    if (n.y >= 0.5 || hitSolid) return false;
    const hl = Math.hypot(n.x, n.z) || 1, ox = n.x / hl, oz = n.z / hl;
    for (let d = 0.1; d <= 1.6; d += 0.1) {
      if (this.G(p.x + ox * d, p.z + oz * d) < p.y - 0.05) {
        p.x += ox * d; p.z += oz * d;
        this.vOff.x -= ox * d; this.vOff.z -= oz * d;
        this.vel.x = ox * 1.2; this.vel.z = oz * 1.2;
        return true;
      }
    }
    return false;
  }

  // Насколько круто земля уходит вниз прямо от ног, в сторону склона (tg угла).
  // Меряем в одну сторону: у подножия стены там ровно, и герой не «съезжает» от стены,
  // в которую просто упёрся (усреднённая нормаль цепляла стену — отсюда были дёрганья)
  // Скалы у луча: наклон меряем по полутора метрам вокруг ног, чтобы порог или кромка плиты не считались склоном.
  // null — мы не в долине или стоим на постройке.
  valleySlope() {
    const p = this.pos;
    if (!inValley(p.x, p.z, p.y)) return null;
    const n = this.climbN(p.x, p.z, this.n, 0.5);
    if (hitSolid) return null;
    this.onSlab = false;
    const hl = Math.hypot(n.x, n.z);
    if (hl < 0.05) return 0;
    const e = 0.75, dx = n.x / hl, dz = n.z / hl, y = this.G(p.x, p.z);
    return Math.min(y - this.G(p.x + dx * e, p.z + dz * e), this.G(p.x - dx * e, p.z - dz * e) - y) / e;
  }
  // Крутое в долине берётся только руками: толкаем стик вверх по склону — герой хватается сам.
  steepGrab(mx, mz, ml) {
    if (!this.grounded || ml < 0.5 || this.climbCd > 0 || this.tired) return false;
    const s = this.valleySlope();
    if (s === null || s < VALLEY_STEEP) return false;
    const n = this.n, hl = Math.hypot(n.x, n.z);
    if (-(mx * n.x + mz * n.z) < 0.35 * ml * hl) return false;
    this.sliding = false; this.climbing = true; this.grounded = false; this.climbT0 = (this.climbT0 || 0) + 1; this.vel.set(0, 0, 0);
    return true;
  }
  // Стик вперёд, а герой уже треть секунды стоит между двумя камнями: ухватиться не за что, поэтому он подпрыгивает сам.
  notched(dt, mx, mz, ml) {
    const p = this.pos, q = this.notch ||= { x: 0, z: 0, t: 0 };
    if (!this.grounded || this.down || this.sliding || ml < 0.5 || !inValley(p.x, p.z, p.y) || Math.hypot(p.x - q.x, p.z - q.z) > 0.15) { q.x = p.x; q.z = p.z; q.t = 0; return false; }
    if ((q.t += dt) < 0.35) return false;
    q.t = 0;
    const up = this.G(p.x + mx / ml * 0.75, p.z + mz / ml * 0.75) - p.y;
    return !hitSolid && up > 0.5 && up < 5;
  }
  footSlope() {
    const v = this.valleySlope();
    if (v !== null) return v;
    const p = this.pos, n = this.N(p.x, p.z, this.n, 0.35);
    this.onSlab = false;
    if (hitSolid) {
      if (!solidSloped()) return 0;
      // наклонная плита: крутизна по её нормали (а не по точке впереди — у края плиты там обрыв)
      this.onSlab = true;
      return Math.hypot(n.x, n.z) / Math.max(n.y, 0.05);
    }
    const hl = Math.hypot(n.x, n.z);
    if (hl < 0.05) return 0;
    const e = 0.18, dx = n.x / hl, dz = n.z / hl;
    return (p.y - this.G(p.x + dx * e, p.z + dz * e)) / e;
  }

  // Раз в кадр, после шага: сколько выносливости ушло и не пора ли разжать руки
  stamina(dt, inp, wasClimb, wasMantle) {
    if (this.climbing) {
      if (!wasClimb && this.tired) { this.letGo(); return; } // без сил — не держимся
      const my = this.climbMy || 0, amt = this.climbAmt || 0;
      const slick = this.slickAt && this.slickAt(this.pos.x, this.pos.y, this.pos.z) ? SLICK_ST : 1;
      if (!this.bellGrip) this.spend((my > 0.2 ? ST.up : amt > 0.2 ? ST.side : ST.hang) * dt * (this.climbMul || 1) * (this.strongGrip ? 0.85 : 1) * (this.face?.s?.easy ? 0.5 : 1) * slick);   // climbMul — липкая смола (starter.js)
      if (this.st <= 0) { this.letGo(); return; }
    } else if (wasClimb && inp.jump && !this.mantle) this.spend(ST.push);   // оттолкнулись от стены
    if (this.mantle && !wasMantle) this.spend(ST.mantle);
    if (this.swimming && inp.sprint && Math.hypot(inp.mx, inp.my) > 0.2) this.spend(ST.swimFast * dt);
    this.stIdle += dt;
    if (this.grounded && !this.sliding && !this.swimming && this.stIdle > ST.regenDelay) this.st = Math.min(ST.max, this.st + ST.regen * dt);
  }

  collide() {
    const p = this.pos, cx = (p.x / 8) | 0, cz = (p.z / 8) | 0;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const list = this.cells.get((cx + a) + ',' + (cz + b));
      if (!list) continue;
      for (const c of list) {
        // у части препятствий есть высота (гриб, рудный камень в глубине) и они могут исчезать (добыты)
        if (c.off || (c.y0 !== undefined && (p.y > c.y1 || p.y + 1.6 < c.y0))) continue;
        const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz), R = c.r + 0.3;
        if (d < R && d > 1e-4) {
          const x = p.x + (dx / d) * (R - d), z = p.z + (dz / d) * (R - d);
          if (!wallBetween(p.x, p.y, p.z, x, p.y, z)) { p.x = x; p.z = z; }   // сундук у стены не выталкивает сквозь неё
        }
      }
    }
  }

  // потратить выносливость: восстановление начнётся только через ST.regenDelay после траты
  spend(n) { if (n > 0) { this.st = Math.max(0, this.st - n); this.stIdle = 0; if (this.st <= 0) this.tired = true; } }
  // руки разжимаются: выносливость кончилась
  letGo() {
    const n = this.face || this.n, hl = Math.hypot(n.nx ?? n.x, n.nz ?? n.z) || 1;
    const ox = (n.nx ?? n.x) / hl, oz = (n.nz ?? n.z) / hl;
    this.face = null; this.climbing = false; this.climbCd = 0.5; this.airT = 1; this.mantle = null;
    this.vel.set(ox * 1.2, 0, oz * 1.2);
    this.limp = true; // без сил — падаем мешком
  }
  // Сколько метров уже летим вниз
  get dropped() { return this.grounded || this.climbing || this.swimming || this.mantle || this.ride || this.web ? 0 : Math.max(0, this.fallTop - this.pos.y); }
  // Замах толчка в сторону q
  shoveAt(q) {
    this.shoveT = SHOVE_T;
    this.shoveSide = (q.x - this.pos.x) * Math.cos(this.facing) - (q.z - this.pos.z) * Math.sin(this.facing) > 0 ? 1 : -1;
  }
  // Схватились, пролетев drop метров: рывок бьёт по рукам. false — не удержались и летим дальше
  jerk(drop) {
    const k = drop - CATCH.free;
    if (!(k > 0)) return true;
    this.jerks = (this.jerks || 0) + 1;
    const held = this.st > k * CATCH.st;
    this.spend(k * CATCH.st);
    if (held) this.landHurt += k * CATCH.hp; else this.letGo();
    return held;
  }
  // упасть: kind 'back' — на спину, 'butt' — на попу; drop — с какой высоты, imp — скорость удара вниз
  knock(kind, drop = 0, imp = 0) {
    const K = KNOCK;
    const dur = kind === 'butt' ? K.butt : K.lie;
    this.down = { kind, t: 0, dur: dur + K.up, hard: drop >= FALL_SAFE, roll: 0, rollT: 0, spin: 0, seed: Math.random() * 6.28, n: (this.down ? this.down.n : 0) + 1 };
    this.knocks = (this.knocks || 0) + 1;
    this.sliding = false; this.climbing = false; this.face = null; this.mantle = null; this.limp = false;
    if (imp > 2) this.bounceV = Math.min(K.bounceMax, imp * K.bounce);
  }
  // ---------- планер ----------
  get flying() { return !this.grounded && !this.climbing && !this.swimming && !this.mantle && !this.ride && !this.web && !this.down; }
  // под ногами хватает высоты, чтобы раскрыть
  canGlide() {
    const p = this.pos;
    return this.hasGlider && !this.gliding && this.flying && this.airT > GLIDE.jump && Math.max(this.G(p.x, p.z), waterAt(p.x, p.z, p.y)) < p.y - GLIDE.open;
  }
  openGlider() { const v = this.vel; this.gliding = { a: Math.hypot(v.x, v.z) > 1.5 ? Math.atan2(v.x, v.z) : this.facing, turn: 0, t: 0 }; this.limp = false; this.loose = null; }
  // Прыжок в воздухе раскрывает и складывает. true — нажатие потрачено на планер
  gliderKey(jump) {
    if (this.gliding && (!this.flying || !this.hasGlider)) this.gliding = null;
    if (!jump || !this.flying) return false;
    if (this.gliding) { this.gliding = null; return true; }
    if (!this.canGlide()) return false;
    this.openGlider();
    return true;
  }
  update(dt, inp, camYaw) {
    this._clk = (this._clk || 0) + dt;
    const p = this.pos, v = this.vel;
    const wasGr = this.grounded, mantle0 = this.mantle, wasMantle = !!mantle0, wasClimb0 = this.climbing;
    // без сил хвататься нельзя, пока шкала не наберётся до ST.grip
    if (this.tired && this.st >= ST.grip) this.tired = false;
    // оказались за стеной у подножия (например, долетели туда в раскладке и вышли из неё) — домой, на последнее
    // безопасное место внутри; если и оно снаружи — в лагерь
    const tp0 = p.y > RING_UNDER ? footTop(p.x, p.z) : null;
    if (p.y > RING_UNDER && (Math.hypot(p.x, p.z) > footR(p.x, p.z) + 4 || (tp0 !== null && p.y > tp0 + 6))) {
      const sf = this.safe && Math.hypot(this.safe.x, this.safe.z) < footR(this.safe.x, this.safe.z) ? this.safe : this.home;
      p.copy(sf); v.set(0, 0, 0); this.climbing = false; this.face = null; this.mantle = null;
    }
    const px0 = p.x, pz0 = p.z, py0 = p.y;
    this.crouch = !!inp.crouch;
    // лежим: ходить и хвататься нельзя; прыжок — встать быстрее
    let downTap = false;
    if (this.down) { downTap = inp.jump || Math.hypot(inp.mx, inp.my) > 0.3; inp = { ...inp, mx: 0, my: 0, jump: false, grab: false, sprint: false }; }
    if (this.gliderKey(inp.jump)) inp = { ...inp, jump: false };
    // желаемая скорость относительно камеры
    const s = Math.sin(camYaw), c = Math.cos(camYaw);
    const mx = inp.mx * c - inp.my * s, mz = -inp.mx * s - inp.my * c;
    const ml = this.climbing ? 0 : Math.min(1, Math.hypot(mx, mz));
    // На сенсорном экране прыжок часто нажат за несколько кадров до касания.
    this.jumpBuffer = this.web || this.down || this.climbing || this.swimming || this.mantle
      ? 0 : inp.jump ? .14 : Math.max(0, this.jumpBuffer - dt);
    this.sail = Math.max(0, this.sail - dt);
    this.spring = Math.max(0, this.spring - dt);
    this.climbCd = Math.max(0, this.climbCd - dt);
    if (this.tired && !this.climbing) this.climbCd = Math.max(this.climbCd, 0.05); // без сил не хватаемся
    this.slideGrace = Math.max(0, this.slideGrace - dt);
    this.mantleCd = Math.max(0, this.mantleCd - dt);
    // летим слишком быстро или только что столкнули — руки не держат
    if (this.loose && (this.grounded || this.climbing || this.swimming || this.ride || this.web)) this.loose = null;
    const drop0 = this.dropped;
    if (drop0 > CATCH.max || (this.loose && p.y > this.loose.y)) this.climbCd = Math.max(this.climbCd, 0.05);
    // вода: если под ногами глубже роста по грудь — плывём
    // под струёй водопада: вода сносит по течению и давит вниз (на стене — тянет вниз, вверх лезть тяжело)
    const fp = fallPush(p.x, p.y + 0.9, p.z, this.fallP);
    if (this.climbing && fp.down + Math.abs(fp.x) + Math.abs(fp.z) > 0.05) inp = { ...inp, my: inp.my - 0.75 * Math.max(fp.down, 0.4) };
    const wl = waterAt(p.x, p.z, p.y);
    if (this.swimming && (wl < -1e8 || p.y > wl + 0.3)) this.swimming = false; // вода кончилась (выплыли за край струи) — падаем
    if (!this.climbing && wl > -1e8 && p.y < wl - 0.85 && wl - this.G(p.x, p.z) > 1.0) {
      if (!this.swimming) { this.swimming = true; this.grounded = false; this.swimT = 0; v.y = Math.max(v.y, -1.5); }
    }
    // из воды можно схватиться за бок глыбы («Хват» лицом к камню) и лезть наверх
    if (this.swimming && inp.grab && this.climbCd <= 0) {
      const a = ml > 0.3 ? Math.atan2(mx, mz) : this.facing;
      if (this.grabFace(Math.sin(a), Math.cos(a), 0.3)) { this.swimming = false; inp = { ...inp, grab: false }; } // это нажатие — «схватиться», а не «отпустить»
    }
    if (this.notched(dt, mx, mz, ml)) this.jumpBuffer = 0.14;
    const wasClimb = this.climbing;
    if (this.web) this.web.step(this, dt);            // паук тянет вверх (spiders.js)
    else if (this.ride) rideStep(this, dt, inp);
    else if (this.swimming) this.swimStep(dt, inp, mx, mz, wl);
    else if (this.climbing) { this.climbStep(dt, inp); this.climbStall(dt, inp); }
    else if (this.mantle) this.mantleStep(dt);
    else if (!this.down && !inp.grab && this.tryMantle(mx, mz, ml)) { this.mantleStep(0); }
    // В движении сначала ищем стену в направлении стика. Спуск с кромки
    // только по явной команде у края с отпущенным стиком.
    else if (!this.down && inp.grab && this.climbCd <= 0 && (
      ml > .25 ? this.grab(mx/ml, mz/ml)
        : this.grabFace(Math.sin(this.facing), Math.cos(this.facing)) ||
          (this.grounded && this.grabEdge(Math.sin(this.facing), Math.cos(this.facing))) || this.grab()
    )) { this.manualHold = true; }
    else if (!this.down && this.steepGrab(mx, mz, ml)) { this.manualHold = false; }
    else if (!this.down && inp.grab && this.tryMantle(mx, mz, ml)) { this.mantleStep(0); }   // хвататься не за что — перелезаем уступ
    else if (!this.down && this.autoGrab(ml, dt) && this.grab(mx/ml, mz/ml)) { this.manualHold = false; }
    else if (!this.down && !this.grounded && !this.sliding && this.climbCd <= 0 && this.airGrab(inp, mx, mz, ml)) { /* схватились в прыжке */ } else {
    const top = (this.crouch ? SNEAK : inp.sprint ? RUN : WALK) * (this.slow || 1);   // slow < 1 — вязнем в жиже (deep.js)
    // на крутом склоне стоять нельзя: герой съезжает вниз, пока не схватится
    if (this.grounded && !this.down) {
      const fs = this.footSlope();
      // застряли в узкой крутой выемке (съезжать некуда) — разрешаем стоять и прыгать
      const wedged = Math.hypot(p.x - this.wedge.x, p.z - this.wedge.z) < 0.6;
      // гладкий скат в пещере (05.12): съезжаем уже круче 30° (обычный камень — круче 46°)
      const slick = this.onSlick = !!(this.slickAt && this.slickAt(p.x, p.y, p.z));
      const sIn = slick ? SLICK_IN : inValley(p.x, p.z, p.y) ? VALLEY_STEEP : SLIDE_IN, sOut = slick ? SLICK_OUT : SLIDE_OUT;
      if (this.sliding) { if (fs < sOut || wedged) { this.sliding = false; if (Math.hypot(v.x, v.z) > 5) this.slideOut = 0.7; } }
      else if (fs > sIn && !wedged && (this.slideGrace <= 0 || lastSolid?.limb?.steep)) this.sliding = true;
    } else this.sliding = false;
    if (this.sliding) {
      // скорость раскладываем на «вниз по склону» и «поперёк»: вниз разгоняемся,
      // поперёк можно рулить, вверх — нельзя
      const n = this.n, hl = Math.hypot(n.x, n.z) || 1, dx = n.x / hl, dz = n.z / hl, lx = -dz, lz = dx;
      let vd = Math.max(0, v.x * dx + v.z * dz), vl = v.x * lx + v.z * lz;
      vd = Math.min(12, vd + 26 * hl * dt);
      vl += ((mx * lx + mz * lz) * top * 0.6 - vl) * Math.min(1, dt * 4);
      v.x = dx * vd + lx * vl; v.z = dz * vd + lz * vl;
      this.slideDir = Math.atan2(dx, dz);
    } else if (this.down) {
      // лежим: по ровному проезжаем по инерции и тормозим, на склоне — катимся кубарем вниз
      const d = this.down;
      if (this.grounded && this.bounceV <= 0) {
        const fs = this.footSlope(), n = this.n, hl = Math.hypot(n.x, n.z);
        if (fs > KNOCK.rollSlope && hl > 0.05 && d.rollT < KNOCK.rollT) {
          v.x += (n.x / hl) * KNOCK.rollAcc * hl * dt; v.z += (n.z / hl) * KNOCK.rollAcc * hl * dt;
          const sp = Math.hypot(v.x, v.z); if (sp > KNOCK.rollMax) { v.x *= KNOCK.rollMax / sp; v.z *= KNOCK.rollMax / sp; }
          d.rollT += dt;
        } else {
          const slick = this.slime && this.slime.at(p.x, p.y, p.z);
          const k = Math.exp(-dt * (slick ? KNOCK.slimeDrag : d.kind === 'butt' ? 2.5 : 3.5)); v.x *= k; v.z *= k;
        }
      }
    } else if (this.gliding) {
      glideStep(v, this.gliding, dt, ml > 0.2 ? Math.atan2(mx, mz) : null, inp.sprint);
    } else {
      // после скольжения полёт долгий (launchT): сопротивление воздуха мало, можно «долететь» до уступа
      // съехали с горки — ещё немного катимся по инерции, а не встаём как вкопанные
      this.slideOut = Math.max(0, (this.slideOut || 0) - dt);
      const k = Math.min(1, dt * (this.grounded ? (this.slideOut > 0 ? 1.6 : 11) : this.launchT > 0 ? 0.45 : 2.5));
      v.x += (mx * top + fp.x - v.x) * k; v.z += (mz * top + fp.z - v.z) * k;
    }
    if (!this.grounded && !this.gliding) v.y -= fp.down * 9 * dt; // струя прижимает вниз
    // прыгать можно только с ровного: по крутой стене прыжками не забраться
    // со склона нельзя прыгнуть, чтобы не забираться по стене прыжками; с жёлоба-плиты — можно (длинный прыжок)
    if (this.grounded) this.walkable = !this.sliding || this.onSlab;
    if (this.jumpBuffer > 0 && this.walkable && (this.grounded || this.airT < 0.12) && v.y <= 0.01) {
      v.y = (this.spring ? 16.8 : JUMP) * (this.slow < 1 ? 0.75 : 1);
      this.spring = this.jumpBuffer = 0;
      this.grounded = false; this.airT = 1; this.spend(ST.jump);
    }

    // отскок после шлепка: подбрасывает мячиком
    if (this.bounceV > 0 && this.grounded) { v.y = this.bounceV; this.bounceV = 0; this.grounded = false; this.airT = 1; }
    const vPre = Math.hypot(v.x, v.z), vxPre = v.x, vzPre = v.z;
    const dist = vPre * dt, n = Math.max(1, Math.ceil(dist / 0.2));
    for (let i = 0; i < n; i++) this.tryMove((v.x * dt) / n, (v.z * dt) / n);
    this.pushOutOfWalls();
    this.collide();
    const moved = Math.hypot(p.x - px0, p.z - pz0) / Math.max(dt, 1e-3);
    if (this.gliding && moved < vPre * 0.8) { v.x = (p.x - px0) / dt; v.z = (p.z - pz0) / dt; }   // задел скалу — скорость теряется
    // забежали в лужу слизи — ноги уезжают, шлёп на попу, катимся дальше по инерции
    if (!this.down && this.grounded && !this.sliding && moved > KNOCK.slimeRun && this.slime && this.slime.at(p.x, p.y, p.z)) {
      this.knock('butt'); this.down.slip = true; this.bounceV = 2.5; v.x *= 1.15; v.z *= 1.15;
      this.slips = (this.slips || 0) + 1;
    }
    if (this.down) this.down.roll = this.grounded && moved > 1.2 && this.down.rollT > 0 ? 0.25 : Math.max(0, this.down.roll - dt);
    // съезжали на попе и на скорости врезались в камень — отлетаем назад и садимся
    if ((this.sliding || this.slideOut > 0) && this.grounded && vPre > KNOCK.crash && moved < vPre * 0.3) {
      v.x = -vxPre * 0.35; v.z = -vzPre * 0.35; this.slideOut = 0; this.knock('butt'); this.bounceV = 3.5; this.crashed = (this.crashed || 0) + 1;
    }
    this.steepT = this.sliding ? 0.2 : this.steepT - dt;
    if (this.steepT > 0) {
      if (Math.hypot(p.x - this.stuckRef.x, p.z - this.stuckRef.z) > 0.3) { this.stuckRef.copy(p); this.stuckT = 0; }
      else if ((this.stuckT += dt) > 0.5) { this.wedge.copy(p); this.sliding = false; this.stuckT = 0; }
    } else { this.stuckRef.copy(p); this.stuckT = 0; }

    if (!this.grounded) {
      if (this.sliding && this.launchT <= 0) this.launchT = 1.1; // сорвались со скольжения — летим по инерции
      this.launchT = Math.max(0, this.launchT - dt);
      this.airT += dt;
      if (this.gliding) this.fallTop = Math.min(this.fallTop, p.y + v.y * v.y / (2 * GRAV));   // раскрыл у самой земли — бьёт та скорость, что осталась
      else v.y -= GRAV * dt;
      if (this.sail && v.y < -4) {
        v.y = Math.min(-4, v.y + dt * 68);
        // Урон отражает оставшуюся скорость. Позднее раскрытие не отменяет удар.
        this.fallTop = Math.min(this.fallTop, p.y + v.y*v.y/(2*GRAV));
      }
      // потолок берём ДО шага вверх: иначе за один кадр голова проскакивала
      // сквозь низ плиты, и героя выбрасывало на её верх
      const floor = this.G(p.x, p.z);
      let ceil = ceiling; const prevY = p.y;
      // прыгнули со стены вплотную к потолку: макушка уже чуть выше его низа, и потолок считался стеной
      if (v.y > 0) { groundAt(p.x, p.z, p.y - 0.25); ceil = Math.min(ceil, ceiling); }
      p.y += v.y * dt;
      if (v.y > 0 && p.y + 1.305 > ceil) { p.y = Math.max(prevY, ceil - 1.31); v.y = 0; } // стукнулись головой: зазор, чтобы потолок не посчитался стеной
      let h = this.G(p.x, p.z);
      // Опора была под ногами до шага, а за шаг ноги ушли ниже неё: стоим на ней. Верх ствола большого дерева изнутри
      // считается стеной, а тонкая лиана — потолком, и герой проваливался внутрь дерева до самых корней.
      if (floor <= prevY && p.y < floor) h = floor;
      // Сорвались с хвата в щели, где тело уже внутри скалы долины: «пол» там — поверхность мира в сотнях
      // метров выше. Возвращаемся на последнее свободное место рядом и падаем оттуда.
      if (p.y < -300 && h - p.y > 100) {
        p.copy(this.free.distanceTo(p) < 15 ? this.free : this.safe);
        v.set(0, 0, 0); h = this.G(p.x, p.z);
      }
      // Внутрь скалы снизу/сбоку не «приземляемся»: если верх намного выше, чем были ноги, — это стена,
      // выталкиваемся из её следа и летим дальше (раньше касание низа глыбы телепортировало на её верх)
      // То же для скалы шахт: влетели в бок столба ниже его верха (столбец целиком камень — «пол» там
      // где-то на поверхности мира) — это стена, а не пол: раньше героя выбрасывало наверх, на луг
      const wallHit = p.y <= h && h - prevY > 0.55 && (hitSolid || (h - prevY > 1.6 && this.G(px0, pz0) <= p.y));
      if (wallHit) {
        // мы в следе скалы ниже её верха (упёрлись головой или боком): назад, на место до шага; не вышло — выталкиваемся
        if (this.G(px0, pz0) <= p.y) { p.x = px0; p.z = pz0; v.x = 0; v.z = 0; if (v.y > 0) v.y = 0; }
        else if (!this.pushOutOfSolid() && v.y > 0) v.y = 0;
      }
      else if (p.y <= h && !this.slipOffWall()) {
        // если ноги уже были ниже края (зацепились за уступ) — поднимаемся плавно
        const assist = h - Math.max(p.y, prevY);
        if (assist > 0.03) this.vOff.y -= assist;
        p.y = h; this.grounded = true; this.airT = 0;
        const imp = -v.y, drop = this.fallTop - p.y;
        this.landT = Math.min(1, -v.y / 22); v.y = 0; this.launchT = 0;
        // шлёп: высоко упали (или сорвались без сил) — на спину; уже лежим — отскакиваем всё ниже
        if (this.down) { if (imp > 3) this.bounceV = imp * KNOCK.bounce2; }
        else if (!this.swimming && (drop - FALL_SAFE) * FALL_HP > KNOCK.hurt) this.knock('back', drop, imp);
        this.limp = false;
      }
    } else {
      this.airT = 0; v.y = 0;
      let h = this.G(p.x, p.z);
      // «опора» намного выше ног — это не ступенька, а бок или низ глыбы (под нависающим камнем
      // голова коснулась его низа). Не подбрасываем на верх глыбы — возвращаемся на шаг назад.
      if (h - p.y > 0.6) {
        p.x = px0; p.z = pz0; v.x = 0; v.z = 0;
        h = this.G(p.x, p.z);
        if (h - p.y > 0.6) { this.pushOutOfWalls(true); h = Math.min(this.G(p.x, p.z), p.y); }
      }
      if (p.y - h > 0.4) this.grounded = false;
      else { if (Math.abs(h - p.y) > 0.12) this.vOff.y += p.y - h; p.y = h; }
    }
    }

    // Последняя проверка для любого движения: за один шаг тело не могло пройти сквозь стену. Прошло — шага не было.
    // Лиана, паутина и возврат на безопасное место (дальше 4 м) переносят героя сами.
    // Перелезаем уступ: ноги ещё ниже его края, поэтому мерим от площадки, куда лезем.
    const lift = mantle0 ? mantle0.ty : -1e9;
    if (!this.ride && !this.web && Math.hypot(p.x - px0, p.z - pz0) < 4 && wallBetween(px0, Math.max(py0, lift), pz0, p.x, Math.max(p.y, lift), p.z)) {
      p.set(px0, py0, pz0); this.vOff.set(0, 0, 0);
      v.x = v.z = 0; if (v.y > 0) v.y = 0;
      if (this.mantle || this.climbing) { this.mantle = this.face = null; this.climbing = false; this.climbCd = 0.3; this.grounded = false; this.airT = 1; }
      else if (!this.swimming) this.grounded = wasGr;
      // в воздухе не висим у стены: падаем дальше на том же месте, но не сквозь пол
      if (!this.grounded && !this.swimming) {
        const fl = groundAt(px0, pz0, py0 - 0.9), y = Math.max(py0 + v.y * dt, fl);
        if (y < py0) p.y = y;
      }
    }
    if (p.y < -300 && terrainAt(p.x, p.z, p.y) - p.y < 0.6) this.free.copy(p);
    if (this.climbing || this.mantle) this.jerk(drop0);
    this.stamina(dt, inp, wasClimb0, wasMantle);
    this.bellGrip = Math.max(0, this.bellGrip - dt);
    if (this.down) {
      const d = this.down;
      if (this.swimming || this.climbing) this.down = null; // скатились в воду — плывём
      else {
        // тронул стик или прыжок — сразу встаём (после короткого «шлёп», когда отскок закончился)
        if (downTap && this.grounded && this.bounceV <= 0 && d.t >= KNOCK.minLie && Math.hypot(this.vel.x, this.vel.z) < 2.5) d.t = Math.max(d.t, d.dur - KNOCK.up);
        if (this.grounded && this.bounceV <= 0 && d.roll <= 0) d.t += dt;
        if (d.t >= d.dur) this.down = null;
      }
    }
    if (this.climbing || this.swimming) this.limp = false;

    // схватились и почти сразу сорвались, не сдвинувшись (под навесом, на гладком боку) — тоже не хватаемся тут сами
    if (!wasClimb && this.climbing) this.cS = { x: p.x, y: p.y, z: p.z, t: 0 };
    else if (this.climbing && this.cS) this.cS.t += dt;
    else if (wasClimb && !this.climbing && this.cS && !this.mantle && !inp.grab && !inp.jump) {
      if (this.cS.t < 0.6 && Math.hypot(p.x - this.cS.x, p.y - this.cS.y, p.z - this.cS.z) < 0.4) this.noGrab = { x: p.x, z: p.z };
      this.cS = null;
    }
    this.canGrab = !this.ride && !this.web && !this.climbing && this.climbCd <= 0 && (!!this.findWall() || !!this.findFace(Math.sin(this.facing), Math.cos(this.facing)) || this.edgeAhead());
    this.N(p.x, p.z, this.n, 0.35);

    if (this.gliding && !this.flying) this.gliding = null;
    if (!this.climbing) this.manualHold = false;
    if (this.grounded && !wasGr && !this.swimming) { const drop = this.fallTop - p.y; if (drop > FALL_SAFE) this.landHurt += (drop - FALL_SAFE) * FALL_HP; }
    if (this.grounded || this.climbing || this.swimming || this.mantle) this.fallTop = p.y;
    else this.fallTop = Math.max(this.fallTop, p.y);
    // запоминаем безопасное место для возврата после срыва
    if (this.grounded && !this.swimming && !this.sliding && this.n.y > 0.9 && waterAt(p.x, p.z, p.y) < p.y) {
      this.safeT += dt;
      if (this.safeT > 0.6) {
        // Не возвращаем на самый край обрыва.
        if ([[-.55,0],[.55,0],[0,-.55],[0,.55]].every(([x,z]) => Math.abs(this.G(p.x+x,p.z+z)-p.y)<.6)) this.safe.copy(p);
        this.safeT = 0;
      }
    } else this.safeT = 0;

    // граница горного кольца: изнутри наружу не пускаем (если попали наружу полётом — не мешаем вернуться).
    // Только наверху: пещера после озера уходит под горы дальше 285 м от центра (залы спуска — до ~350 м),
    // и там этот круг был невидимой стеной поперёк обоих залов (01.12). Под землёй края держат стены пещеры.
    // Стена (footR) и потолок над нижними склонами (footTop). Наружу не пускаем: радиус обрезаем до стены
    // (вдоль неё идти можно, герой не «прилипает»); обрезаем всегда, а не только шаг наружу — по углу стена
    // то ближе, то дальше. Выше потолка не поднимаемся. Карабканье в обоих случаях срываем.
    if (p.y > RING_UNDER) {
      let stop = false;
      const r1 = Math.hypot(p.x, p.z), lim = footR(p.x, p.z);
      if (r1 > lim) {
        const k = lim / r1;
        p.x *= k; p.z *= k;
        const r2 = Math.hypot(p.x, p.z), vr = (v.x * p.x + v.z * p.z) / Math.max(1e-3, r2);
        if (vr > 0) { v.x -= vr * p.x / r2; v.z -= vr * p.z / r2; }
        stop = true;
      }
      const top = footTop(p.x, p.z);
      if (top !== null && p.y > top && p.y > py0) { p.y = Math.max(py0, top); if (v.y > 0) v.y = 0; stop = true; }
      if (stop && this.climbing) { this.climbing = false; this.face = null; this.climbCd = 0.4; this.airT = 1; }
      if (stop && this.mantle) this.mantle = null;
    }

    // ---- анимация: вразвалку, с болтающимися руками, глазами и фонариком ----
    // скорость для анимации — по тому, сколько герой реально прошёл: упёрся в стену — стоит
    const sp = this.climbing ? Math.hypot(v.x, v.z) : Math.hypot(p.x - px0, p.z - pz0) / Math.max(dt, 1e-3);
    const prevSpeed = this.speed;
    this.speed += (sp - this.speed) * Math.min(1, dt * 10);
    // смотрим туда, куда ведёт стик (а не туда, куда несёт скорость), а при съезде — вниз по склону
    const want = this.climbing || this.ride || this.web || this.down ? null : this.gliding ? this.gliding.a : this.sliding ? this.slideDir : ml > 0.05 ? Math.atan2(mx, mz) : null;
    if (want !== null) {
      let d = want - this.facing;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      this.facing += d * Math.min(1, dt * (this.climbing ? 7 : 9));
    }
    const m = this.m, run = Math.min(1, this.speed / RUN), mv = Math.min(1, this.speed / 1.5);
    const fast = Math.max(0, Math.min(1, (this.speed - WALK) / (RUN - WALK)));
    this.phase += dt * (5 + this.speed * 1.7);
    // Шаг от первого лица: полный цикл на бегу около 0.6 с. Ноги модели
    // перебирают вдвое чаще, для камеры и рук перед глазами это дрожь.
    if (this.speed > .25) this.gait += dt * (4.6 + this.speed * .68);
    this.landT = Math.max(0, this.landT - dt * 3.2);
    const t = performance.now() / 1000;
    const sn = Math.sin(this.phase), cs = Math.cos(this.phase);
    const panic = !this.grounded && v.y < -9 ? 1 : 0;

    this.vOff.multiplyScalar(Math.exp(-dt * 14));
    if (this.vOff.lengthSq() < 1e-6) this.vOff.set(0, 0, 0);
    // На лиане подтягиваемся к ней: ладони обхватывают саму лиану, а не ручку под ней.
    this.rideK += ((this.ride ? 1 : 0) - this.rideK) * (1 - Math.exp(-dt * 11));
    if (!this.ride && this.rideK < .004) this.rideK = 0;
    this.viewPos.copy(p).add(this.vOff);
    this.viewPos.y += RIDE_LIFT * this.rideK;
    m.root.position.copy(this.viewPos);
    m.root.rotation.y = this.facing;
    this.wingStep(dt);
    const rig = m.rig;
    rig.position.z = 0;
    // для камеры от первого лица: насколько лежим (взгляд вверх, глаза у земли) и насколько сидим на попе
    const D = this.down, upK = D ? Math.max(0, (D.t - (D.dur - KNOCK.up)) / KNOCK.up) : 0;
    const upS = upK * upK * (3 - 2 * upK);
    this.downK += ((D ? (1 - upS) * (D.kind === 'back' ? 1 : 0.5) : 0) - this.downK) * Math.min(1, dt * 9);
    // что показываем, а не что считает физика: короткий съезд на ребре ступеньки (доли секунды) — не «на попе»,
    // а шаг с уступа до ~0.8 м (airT < 0.25 без прыжка) — не прыжок с руками вверх. Иначе на спуске по уступам
    // поза мигала каждые 5–10 кадров (07.12)
    this.slideVisT = this.sliding && this.grounded ? (this.slideVisT || 0) + dt : 0;
    const slideVis = this.slideVisT > 0.3;
    const grVis = this.grounded || (!this.swimming && !this.climbing && !this.mantle && this.airT < 0.25 && v.y < 1);
    this.sitK += ((slideVis ? 1 : 0) - this.sitK) * Math.min(1, dt * 8);
    this.crouchK += ((this.sneaking && !slideVis ? 1 : 0) - this.crouchK) * Math.min(1, dt * 11);
    if (this.crouchK < 0.004) this.crouchK = 0;
    this.downRoll = D ? Math.sin(t * 7 + D.seed) * 0.1 * (1 - upS) + (D.roll > 0 ? Math.sin(t * 15) * 0.25 : 0) : 0;
    if (this.web) {
      // замотан: руки прижаты, ноги дрыгаются, от рывков трясёт
      const J = this.web.jolt, w = this.web.wrap, k = Math.sin(t * 9) * (0.55 - 0.35 * w);
      m.armL.rotation.set(-2.2 * (1 - w) - 0.1, 0, -0.75 * (1 - w) + 0.12);
      m.armR.rotation.set(-1.9 * (1 - w) - 0.1, 0, 0.75 * (1 - w) - 0.12);
      m.legL.rotation.x = k; m.legR.rotation.x = -k;
      rig.rotation.set(0.08 * Math.sin(t * 2.3), 0, Math.sin(this.web.t * 34) * J * 0.16);
      rig.position.set(0, 0, 0); rig.scale.set(1, 1, 1);
      m.head.rotation.set(-0.25 * (1 - w), 0, 0.12 * Math.sin(t * 6));
    } else if (this.ride) {
      // Две руки сходятся на лиане над головой. Ноги свободно раскачиваются.
      const k = Math.sin(this.ride.age * 5.3) * Math.min(1, Math.abs(this.ride.speed) * .14);
      const lean = .34 * this.ride.swing * Math.sin(Math.PI * this.ride.t);
      m.armL.rotation.set(-2.86, 0, .36);
      m.armR.rotation.set(-2.7, 0, -.36);
      m.legL.rotation.x = -.35 + k * .4;
      m.legR.rotation.x = -.52 - k * .41;
      // Крен вокруг обхвата, чтобы обе ладони оставались на лиане.
      rig.rotation.set(0, 0, lean);
      rig.position.set(1.64 * Math.sin(lean), 1.64 * (1 - Math.cos(lean)), -.12);
      rig.scale.set(1,1,1);
      m.head.rotation.set(-.05, 0, .04 * k);
    } else if (this.gliding) {
      // висим под крылом: руки на стойках, ноги отстают и болтаются
      const k = Math.sin(t * 3.4), turn = this.gliding.turn;
      m.armL.rotation.set(-2.98 - 0.04 * k, 0, -0.92); m.armR.rotation.set(-2.98 + 0.04 * k, 0, 0.92);
      m.legL.rotation.x = 0.5 + 0.16 * k; m.legR.rotation.x = 0.62 - 0.16 * k;
      rig.rotation.set(0.5 + 0.03 * k, 0, 0.12 * turn);
      rig.position.set(0, 0.17 + 0.015 * k, -0.22); rig.scale.set(1, 1, 1);
      m.head.rotation.set(-0.42, 0, -0.1 * turn);
      this.waddle = 0;
    } else if (D && !this.swimming) {
      // ---- шлёп: лежим лапками кверху (или сидим на попе), барахтаемся, встаём ----
      const back = D.kind === 'back', fl = 1 - upS;
      if (D.roll > 0) {
        // кубарем: смотрим, куда катимся, и крутимся через голову
        const vl = Math.hypot(v.x, v.z);
        if (vl > 0.5) { let dd = Math.atan2(v.x, v.z) - this.facing; while (dd > Math.PI) dd -= 6.2832; while (dd < -Math.PI) dd += 6.2832; this.facing += dd * Math.min(1, dt * 10); }
        D.spin += vl * dt * 2.6;
      } else D.spin += (Math.round(D.spin / 6.2832) * 6.2832 - D.spin) * Math.min(1, dt * 7);
      const ball = D.roll > 0 ? 1 : 0;
      const lieX = back ? -1.45 : -0.55, ph = t * 15 + D.seed;
      rig.rotation.set((lieX + D.spin) * fl, 0, Math.sin(t * 7 + D.seed) * 0.13 * fl * (1 - ball));
      rig.position.set(0, (back ? 0.3 : -0.1) * fl + (ball ? 0.1 : 0) + Math.sin(upK * Math.PI) * 0.22, (back ? 0.28 : 0.05) * fl * (1 - ball));
      const sq = this.landT * 0.4;
      rig.scale.set(1 + sq * 0.6, 1 - sq, 1 + sq * 0.6);
      if (ball) {
        m.armL.rotation.set(-2.2, 0, -0.2); m.armR.rotation.set(-2.2, 0, 0.2);
        m.legL.rotation.x = m.legR.rotation.x = -1.6;
      } else if (back) {
        // черепаха на спине: лапы молотят воздух
        m.legL.rotation.x = (-1.4 + Math.sin(ph) * 0.65) * fl; m.legR.rotation.x = (-1.4 - Math.sin(ph) * 0.65) * fl;
        m.armL.rotation.x = (-1.6 + Math.sin(t * 13) * 0.75) * fl; m.armR.rotation.x = (-1.6 - Math.sin(t * 13 + 1) * 0.75) * fl;
        m.armL.rotation.z = -(0.55 + Math.cos(t * 11) * 0.35) * fl - 0.3 * upS; m.armR.rotation.z = (0.55 + Math.cos(t * 11 + 2) * 0.35) * fl + 0.3 * upS;
      } else {
        // на попе: ноги торчат вперёд, руками машем, как пропеллером
        m.legL.rotation.x = (-1.3 + Math.sin(ph) * 0.35) * fl; m.legR.rotation.x = (-1.3 - Math.sin(ph) * 0.35) * fl;
        m.armL.rotation.x = (-2.4 + Math.sin(t * 17) * 1.2) * fl; m.armR.rotation.x = (-2.4 + Math.sin(t * 17 + 2.5) * 1.2) * fl;
        m.armL.rotation.z = -0.7 * fl - 0.3 * upS; m.armR.rotation.z = 0.7 * fl + 0.3 * upS;
      }
      m.head.rotation.x = (back ? -0.35 : 0.25) * fl; m.head.rotation.z = Math.sin(t * 5) * 0.15 * fl;
      this.waddle = 0;
    } else if (this.swimming) {
      // гребём по-собачьи: тело лежит на воде, лапы молотят, голова задрана
      const sw = Math.min(1, this.speed / SWIM + 0.35);
      const ph = this.swimPh || 0;
      const a = Math.sin(ph), b = Math.cos(ph);
      m.armL.rotation.x = -1.4 + a * 0.9 * sw; m.armR.rotation.x = -1.4 - a * 0.9 * sw;
      m.armL.rotation.z = -0.45; m.armR.rotation.z = 0.45;
      m.legL.rotation.x = b * 0.7 * sw; m.legR.rotation.x = -b * 0.7 * sw;
      rig.rotation.set(1.0 - sw * 0.1, 0, a * 0.06);
      rig.position.set(0, 0.58 + Math.sin(t * 2.6) * 0.03, -0.05);
      rig.scale.set(1, 1, 1);
      m.head.rotation.x = -0.85; m.head.rotation.z = a * 0.08;
      this.waddle = a * 0.05;
    } else if (this.climbing) {
      // перебираем руками и ногами по очереди, тело прижато к стене
      const a = Math.sin(this.climbPhase), b = Math.cos(this.climbPhase);
      m.armL.rotation.x = -2.5 + a * 0.6; m.armR.rotation.x = -2.5 - a * 0.6;
      m.armL.rotation.z = -0.22 - Math.max(0, -a) * 0.15; m.armR.rotation.z = 0.22 + Math.max(0, a) * 0.15;
      // выносливость на исходе — руки дрожат
      if (this.st < ST.max * 0.25) { const k = (1 - this.st / (ST.max * 0.25)) * 0.09, t = this._clk * 47; m.armL.rotation.x += Math.sin(t) * k; m.armR.rotation.x += Math.sin(t * 1.13 + 2) * k; m.armL.rotation.z += Math.cos(t * 0.9) * k; }
      m.legL.rotation.x = -0.8 - a * 0.6; m.legR.rotation.x = -0.8 + a * 0.6;
      rig.rotation.set(this.climbLean, 0, a * 0.1);
      // тело держим перед стеной: чем она отвеснее, тем дальше, иначе голова уходит в камень
      rig.position.set(0, Math.abs(b) * 0.07 * (this.climbAmt || 0), -0.26 - 0.2 * Math.cos(this.climbLean));
      rig.scale.set(1, 1, 1);
      m.head.rotation.x = -0.4; m.head.rotation.z = -a * 0.12;
      this.waddle = a * 0.1;
      // толкнули, но удержался — болтает
      const j = this.jolt ? 1 - (this._clk - this.jolt.at) / 0.6 : 0;
      if (j > 0) { const s = Math.sin(j * 22) * j; rig.rotation.z += s * 0.35; m.legL.rotation.x += s * 0.7; m.legR.rotation.x -= s * 0.7; }
    } else if (slideVis) {
      // едем на попе ногами вперёд, лапы вверх — «уиии!»
      const vib = Math.sin(t * 38) * 0.035 * Math.min(1, this.speed / 6);
      rig.rotation.set(-0.6 + vib, 0, Math.sin(t * 3.1) * 0.07);
      rig.position.set(0, -0.1 + Math.abs(vib), 0.05);
      rig.scale.set(1.04, 0.95, 1.04);
      m.legL.rotation.x = -1.3 + Math.sin(t * 21) * 0.1; m.legR.rotation.x = -1.3 - Math.sin(t * 21) * 0.1;
      m.armL.rotation.x = -2.95 + Math.sin(t * 6) * 0.2; m.armR.rotation.x = -2.95 + Math.sin(t * 6 + 1.4) * 0.2;
      m.armL.rotation.z = -0.75; m.armR.rotation.z = 0.75;
      m.head.rotation.x = 0.35; m.head.rotation.z = Math.sin(t * 3.1) * -0.08;
      this.waddle = 0;
    } else if (grVis) {
      const sw = sn * (0.35 + run * 0.9) * mv;
      m.legL.rotation.x = sw * 1.25; m.legR.rotation.x = -sw * 1.25;
      // шагом руки машут, на бегу — отлетают назад и болтаются
      const back = fast * 1.25;
      m.armL.rotation.x = -sw * 1.1 * (1 - fast) + back + Math.sin(this.phase * 2.0) * 0.22 * fast;
      m.armR.rotation.x = sw * 1.1 * (1 - fast) + back + Math.sin(this.phase * 2.0 + 1.3) * 0.22 * fast;
      m.armL.rotation.z = -0.3 - fast * 0.45 - Math.abs(sn) * 0.1 * mv;
      m.armR.rotation.z = 0.3 + fast * 0.45 + Math.abs(sn) * 0.1 * mv;
      this.waddle = sn * (0.07 + 0.07 * run) * mv;
      rig.rotation.z = this.waddle;
      rig.rotation.x = run * 0.2 + fast * 0.12;
      rig.position.y = Math.abs(cs) * 0.075 * mv + Math.sin(t * 2.2) * 0.012;
      const sq = this.landT * 0.32 + Math.sin(t * 2.2) * 0.012;
      rig.scale.set(1 + sq * 0.6, 1 - sq, 1 + sq * 0.6);
      m.head.rotation.z = -this.waddle * 0.9 + Math.sin(t * 0.7) * 0.03 * (1 - mv);
      m.head.rotation.x = -run * 0.16 + this.landT * 0.35;
      const q = this.crouchK;
      if (q) {
        // присел: ноги согнуты вразножку и тихо переступают, тело ниже и наклонено, голова смотрит вперёд
        const st = sn * 0.32 * mv;
        m.legL.rotation.x += (-0.98 + st - m.legL.rotation.x) * q;
        m.legR.rotation.x += (0.92 - st - m.legR.rotation.x) * q;
        m.armL.rotation.x += (-0.75 - st - m.armL.rotation.x) * q;
        m.armR.rotation.x += (-0.55 + st - m.armR.rotation.x) * q;
        rig.rotation.x += (0.42 - rig.rotation.x) * q;
        rig.position.y += (-0.17 + Math.abs(cs) * 0.02 * mv - rig.position.y) * q;
        m.head.rotation.x += (-0.4 - m.head.rotation.x) * q;
      }
    } else {
      const up = v.y > 0 ? 1 : 0;
      m.legL.rotation.x = 0.7 * up + Math.sin(t * 22) * 0.5 * panic;
      m.legR.rotation.x = -0.5 * up - Math.sin(t * 22) * 0.5 * panic;
      // в прыжке руки вверх; в долгом падении — паника
      m.armL.rotation.x = m.armR.rotation.x = -2.7 + Math.sin(t * 26) * 0.45 * panic;
      m.armL.rotation.z = -0.5 - Math.cos(t * 26) * 0.4 * panic;
      m.armR.rotation.z = 0.5 + Math.cos(t * 26 + 1) * 0.4 * panic;
      rig.rotation.z *= 0.9;
      rig.rotation.x = up ? -0.12 : 0.22;
      rig.position.y = 0;
      const st = Math.min(0.16, Math.abs(v.y) * 0.012);
      rig.scale.set(1 - st * 0.5, 1 + st, 1 - st * 0.5);
      m.head.rotation.z = Math.sin(t * 18) * 0.06 * panic;
      m.head.rotation.x = up ? -0.2 : 0.18;
    }

    // смена позы (плыл → выпрыгнул, шёл → съехал, повис → залез…) — не рывком за кадр, а плавно за ~0.2 с:
    // от того, что было на экране, к новой позе
    const pose = this.web ? 'W' : this.ride ? 'V' : this.gliding ? 'P' : D && !this.swimming ? 'D' : this.swimming ? 'S' : this.climbing ? 'C' : slideVis ? 'L' : grVis ? 'G' : 'A';
    const PV = this._pv || (this._pv = { from: new Float32Array(POSE_N), cur: new Float32Array(POSE_N), t: 1, has: false });
    if (PV.has && pose !== this.pose) { PV.from.set(PV.cur); PV.t = 0; }
    this.pose = pose;
    const parts = [rig.rotation, rig.position, rig.scale, m.armL.rotation, m.armR.rotation, m.legL.rotation, m.legR.rotation, m.head.rotation];
    if (PV.t < 1) {
      PV.t = Math.min(1, PV.t + dt / POSE_BLEND);
      const w = PV.t * PV.t * (3 - 2 * PV.t);
      let i = 0;
      for (const q of parts) { q.x = PV.from[i] + (q.x - PV.from[i]) * w; q.y = PV.from[i + 1] + (q.y - PV.from[i + 1]) * w; q.z = PV.from[i + 2] + (q.z - PV.from[i + 2]) * w; i += 3; }
    }
    { let i = 0; for (const q of parts) { PV.cur[i++] = q.x; PV.cur[i++] = q.y; PV.cur[i++] = q.z; } PV.has = true; }

    // взмах топором: замах назад-вверх и удар вперёд
    this.stowStep(dt);
    this.pluckStep(dt);
    for (const k in m.tools) m.tools[k].visible = this.drawn === k && this.drawK > 0.35;
    { const g = heldGeometry(this.bowLoaded === false ? 'crossbow_empty' : 'crossbow'); if (m.tools.crossbow.geometry !== g) m.tools.crossbow.geometry = m.back.crossbow.geometry = g; }
    for (const k in m.back) { m.back[k].visible = this.held === k && !m.tools[k].visible; m.back[k].position.z = this.sack ? -0.6 : -0.36; }
    m.sack.visible = !!this.sack;
    wearModel(m, this.worn & ~1);
    if (this.shoveT > 0) {
      // толчок: ладони к груди и резко вперёд; на стене — одной рукой, второй держимся
      this.shoveT = Math.max(0, this.shoveT - dt);
      const k = 1 - this.shoveT / SHOVE_T, x = k < 0.3 ? -0.7 : -0.7 - 0.95 * Math.min(1, (k - 0.3) / 0.15);
      if (this.climbing) {
        const s = this.shoveSide, out = k < 0.3 ? 0.5 : 0.5 + 1.1 * Math.min(1, (k - 0.3) / 0.15), arm = s > 0 ? m.armR : m.armL;
        arm.rotation.x = -0.5; arm.rotation.z = s * out;
        rig.rotation.z -= s * 0.25 * Math.sin(k * Math.PI);
      } else { m.armR.rotation.x = m.armL.rotation.x = x; m.armR.rotation.z = -0.08; m.armL.rotation.z = 0.08; rig.rotation.x += 0.3 * Math.sin(k * Math.PI); }
    } else if (this.swingT > 0) {
      this.swingT = Math.max(0, this.swingT - dt);
      const k = 1 - this.swingT / SWING;
      m.armR.rotation.x = k < 0.35 ? -0.4 - 2.4 * (k / 0.35) : -2.8 + 2.6 * Math.min(1, (k - 0.35) / 0.3);
      m.armR.rotation.z = 0.15;
      rig.rotation.x += 0.12 * Math.sin(k * Math.PI);
    } else if (this.drawn && this.drawK < 1) {
      // рука уходит за плечо и возвращается
      const k = Math.sin(Math.PI * Math.min(1, this.drawK));
      m.armR.rotation.x += (-3.4 - m.armR.rotation.x) * k;
    } else if (this.drawn === 'spyglass' && this.looking) {
      m.armR.rotation.x = LOOK_ARM; m.armR.rotation.z = -0.1;
    } else if (this.drawn === 'crossbow' || this.drawn === 'flamer' || this.drawn === 'zapper') {
      // держит двумя руками перед собой; отдача чуть подбрасывает
      const kick = 0.35 * (this.shotT || 0);
      m.armR.rotation.x = -1.42 - kick; m.armR.rotation.z = -0.12;
      m.armL.rotation.x = -1.3 - kick; m.armL.rotation.z = 0.62;
    } else if (this.drawn === 'rod' && this.angling) {
      // ждёт поклёвку: удочка вперёд, при поклёвке дрожит
      m.armR.rotation.x = -0.62 + 0.09 * (this.rodBite || 0) * Math.sin(performance.now() * 0.04); m.armR.rotation.z = -0.1;
    } else if (this.held in m.tools && this.grounded && !this.swimming) m.armR.rotation.x -= this.held === 'spear' ? 0.6 : 0.35;

    // левая рука тянется к кусту, дёргает и убирает коробочку к поясу
    const P = this.pluck;
    m.boll.visible = !!P && P.t > PLUCK_AT && P.t < 0.9;
    if (P) {
      const up = Math.min(1, P.t / 0.3), k = up * up * (3 - 2 * up) * (1 - Math.max(0, (P.t - 0.6) / 0.4) ** 2), tug = Math.max(0, 1 - Math.abs(P.t - PLUCK_AT - 0.06) / 0.12);
      m.armL.rotation.x += (-1.55 + 0.45 * tug - m.armL.rotation.x) * k;
      m.armL.rotation.z += (0.3 - m.armL.rotation.z) * k;
      rig.rotation.x += 0.22 * k;
      let d = Math.atan2(P.x - p.x, P.z - p.z) - this.facing;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      if (ml < 0.05) this.facing += d * Math.min(1, dt * 12);
    }

    // фонарик: пружина, которую дёргают разгон, торможение и прыжки
    const acc = (this.speed - prevSpeed) / Math.max(dt, 1e-3);
    const vyAcc = (v.y - this.pvy) / Math.max(dt, 1e-3);
    this.pvy = v.y;
    this.lureV += (-70 * this.lureA - 5.5 * this.lureV - acc * 0.9 + vyAcc * 0.35 - sn * 14 * mv) * dt;
    this.lureA = Math.max(-1.1, Math.min(1.1, this.lureA + this.lureV * dt));
    this.lureBV += (-70 * this.lureB - 5.5 * this.lureBV + cs * 16 * mv) * dt;
    this.lureB = Math.max(-0.9, Math.min(0.9, this.lureB + this.lureBV * dt));
    m.lure.rotation.x = this.lureA;
    m.lure.rotation.z = this.lureB;
    // фонарик светит тем ярче, чем темнее вокруг (глубже в провале)
    // днём на лугу — слабый тёплый свет (виден в тени), глубже — сильнее
    const dark = 0.3 + 0.7 * Math.max(0, Math.min(1, (-6 - p.y) / 30));
    this.lureGlow += (dark - this.lureGlow) * Math.min(1, dt * 2);
    m.root.updateMatrixWorld(true);
    _lp.set(0, 0.27, 0.22);
    m.lure.localToWorld(_lp);
    this.haloPts.position.copy(_lp);
    U.uLure.value.set(_lp.x, _lp.y, _lp.z, this.lureGlow);

    // глаза: моргают, зрачки отстают от движения и иногда косятся по сторонам
    this.blinkT -= dt;
    if (this.blinkT < -0.13) this.blinkT = 1.5 + Math.random() * 3.5;
    const open = this.blinkT < 0 && !panic ? 0.12 : 1;
    const wide = 1 + panic * 0.22 + this.landT * 0.25 + (D || slideVis ? 0.25 : 0);
    m.eyes.scale.set(wide, open * wide, 1);
    this.gazeT -= dt;
    if (this.gazeT < 0) { this.gazeT = 1.2 + Math.random() * 2.5; this.gaze = mv > 0.3 ? 0 : (Math.random() - 0.5) * 2; }
    const tx = this.gaze * 0.035 * (1 - mv) - this.waddle * 0.25;
    const ty = panic ? -0.035 : (-cs * 0.012 * mv - Math.max(-0.03, Math.min(0.03, v.y * 0.004)));
    this.px += (tx - this.px) * Math.min(1, dt * 9);
    this.py += (ty - this.py) * Math.min(1, dt * 9);
    m.pupils.position.set(this.px, this.py, 0);
    m.pupils.scale.setScalar(panic ? 0.6 : 1);
    // сильно ударились — глаза кругами, над головой звёздочки
    const dizzy = D && D.hard && upK < 0.6;
    if (dizzy) { m.pupils.position.set(Math.cos(t * 9) * 0.03, Math.sin(t * 9) * 0.03, 0); m.pupils.scale.setScalar(0.75); }
    this.fx.update(dt, this, dizzy, m.root.visible);

    // тень-пятно под ногами
    const gh = this.G(p.x, p.z), above = p.y - gh;
    this.N(p.x, p.z, this.n, 0.4);
    this.shadow.position.set(p.x, gh + 0.04, p.z);
    this.shadow.quaternion.setFromUnitVectors(THREE.Object3D.DEFAULT_UP, this.n);
    const ss = 0.5 + Math.min(1.2, above * 0.12);
    this.shadow.scale.set(ss, 1, ss);
    this.shadow.material.uniforms.uA.value = 0.42 * Math.max(0.15, 1 - above * 0.08) * (0.35 + 0.65 * shadowAtCPU(p.x, p.z));
  }

  // смена облика (цвет тела, броня) — задел под скины
  setLook(look) {
    Object.assign(this.look, look);
    const old = this.m.root;
    this.scene.remove(old);
    old.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    this.m = buildModel(this.look);
    this.m.root.visible = old.visible;
    this.scene.add(this.m.root);
  }

  // Выход из полёта (творчество). Пока летали, player.update не работал, и «высота начала падения» осталась
  // старой: вылетел на 200 м ниже — при касании пола это считалось падением с 200 м, и герой умирал.
  // Теперь ставим героя на пол прямо под ним (застрял в камне — на ближайший пол выше), без урона.
  leaveFly() {
    const p = this.pos;
    let y = p.y, g = groundAt(p.x, p.z, y);
    if (g > y + 0.05) { // внутри скалы или земли — ищем свободное место выше
      let ok = false;
      for (let k = 1; k <= 400 && !ok; k++) { const yy = p.y + k * 0.5, gg = groundAt(p.x, p.z, yy); if (gg <= yy + 0.05) { g = gg; ok = true; } }
      if (!ok) g = y;
    }
    const w = waterAt(p.x, p.z, g);
    p.y = w > g ? w : g;
    this.vel.set(0, 0, 0); this.vOff.set(0, 0, 0);
    this.grounded = w <= g; this.airT = 0;
    this.climbing = false; this.face = null; this.mantle = null; this.sliding = false;
    this.fallTop = p.y; this.fell = false; this.landHurt = 0;
    this.down = this.loose = this.jolt = null; this.bounceV = 0; this.limp = false;
    this.ride = this.web = this.gliding = null; // не висим на лиане рощи после полёта
  }

  // Крыло раскрывается и складывается за треть секунды, в повороте кренится вместе с героем
  wingStep(dt) {
    const g = this.gliding, m = this.m;
    this.glideK = Math.max(0, Math.min(1, this.glideK + (g ? dt / 0.35 : -dt / 0.25)));
    this.bank = (this.bank || 0) + ((g ? -g.turn * GLIDE.bank : 0) - (this.bank || 0)) * Math.min(1, dt * 9);
    if (Math.abs(this.bank) < 1e-3) this.bank = 0;
    m.root.rotation.z = this.bank;
    spread(m.wing, this.glideK);
  }
  // Что в руке на самом деле. Руки заняты или вещь сменили: сначала убираем старую, потом достаём новую.
  stowStep(dt) {
    const busy = this.web || this.ride || this.climbing || this.mantle || this.swimming || this.down || this.gliding;
    const want = busy ? null : this.held;
    if (this.drawn !== want) {
      this.drawK -= dt / STOW;
      if (!this.drawn || this.drawK <= 0) { this.drawn = want; this.drawK = 0; }
    } else if (want) this.drawK = this.swingT > 0 ? 1 : Math.min(1, this.drawK + dt / DRAW);
  }
  // Рука тянется к кусту и срывает коробочку. Полез, поплыл или упал — бросил
  pluckStep(dt) {
    const P = this.pluck;
    if (!P) return;
    if (this.ride || this.climbing || this.mantle || this.swimming || this.down || this.web || Math.hypot(P.x - this.pos.x, P.z - this.pos.z) > 3) { this.pluck = null; return; }
    P.t += dt / PLUCK;
    if (P.pick && P.t >= PLUCK_AT) { const f = P.pick; P.pick = null; f(); }
    if (P.t >= 1) this.pluck = null;
  }
  respawn() {
    this.pluck = null; this.ride = this.web = this.gliding = null; this.bellGrip = this.launchT = 0;
    this.pos.copy(this.safe);
    this.viewPos.copy(this.pos);
    this.airT = this.safeT = this.jumpBuffer = this.climbCd = this.mantleCd = this.sail = this.spring = 0;
    this.cS = this.noGrab = this.cRef = null;
    this.manualHold = false;
    this.vel.set(0, 0, 0);
    this.vOff.set(0, 0, 0);
    this.grounded = true; this.climbing = false; this.swimming = false; this.sliding = false;
    this.face = null; this.fell = false; this.fallTop = this.pos.y; this.mantle = null;
    this.st = ST.max; this.tired = false; this.landHurt = 0;
    this.down = this.loose = this.jolt = null; this.bounceV = 0; this.limp = false;
    this.crouch = false; this.crouchK = 0;
  }
}
