// ПЕЩЕРА ПОСЛЕ ОЗЕРА: слитный рельеф из minegen (cave2.js + fused.js), одинаковый у всех игроков.
// Оба туннеля от озера ведут в неё (A — на верхнюю линию, B — на среднюю). Ходы 16–22 м, залы,
// спуски уступами, щели, которые вдруг открываются в огромное, яма с красным облаком и полками по стенам
// (упал в облако — смерть, просыпаешься на последнем уступе), нижняя линия и колодец по глыбам до −350 м,
// внизу завал (будущий вход дальше). Ни лестниц, ни обстановки — только камень.
//
// Пещера задана сразу в координатах мира. Поле считается на разреженной сетке 1,2 м (sparse.js: только
// кубики у стенок) понемногу каждый кадр, пока герой наверху; когда готово — сетка поверхности кусками
// по 30 м (камера отсекает невидимые и дальние) и пол под ногами (terrainAt → setMineSpace).
// Первые метры туннелей у озера (арка и труба) рисует tunnels.js, поле там повторяет их ход точно.
import * as THREE from '../vendor/three.min.js';
import { TUNNELS, tunLocal, tunC, tunHW, tunH, tunFloor, setMineSpace, meshHeightAt } from './terrain.js';
import { chunkMesh } from './chunks.js';
import { smoothstep, fbm } from './noise.js';
import { buildCave2, ANCHORS, PLAN2 } from './minegen/cave2.js';
import { bindGrid, sparseJob } from './minegen/sparse.js';
import { U, mat, LITE } from './shaders.js';
import { inLiftMouth } from './lift-plan.js';
import { VALLEY_LAYER } from './underworld.js';
import { FIN, GATE_X, PASS } from './minegen/finale.js';
import { finaleDecor } from './finale-decor.js';

// Пещера одна на всех: seed выбран заранее, проверен ботом (все узлы проходятся пешком)
export const CAVE_SEED = 3, CELL = 1.2, CHUNK = 30;
export const MINE_LIGHTS = [];
export const PIT = { x: 0, z: 0, rx: 1, rz: 1, ca: 1, sa: 0, cloud: -1e9 };
let W = null, G = null, group = null;
let plug = null, decor = null, job, parts, field, material, workerPending = false, workerProgress = 0;
const meshes = [];

// ---- ход туннеля у устья: форма хода игры (terrain.js: раструб-грот у озера, дальше обычный ход) ----
// Грот (05.12): весь вход рисует пещера — те же камень, пол и свет, что дальше; каменной «трубы» больше нет.
// Стены у входа неровные: выступы только внутрь хода (до 1.1 м), физика (TUN_PAD 1.3) упирается раньше них.
// d > 0 — воздух; k — насколько поле берётся отсюда (1 — целиком, к 27 м плавно переходит в ход пещеры)
const TUBE_OUT = 2;   // на сколько метров за порог (под траву шахты) тянется пол грота
function tubeField(x, y, z) {
  for (const T of TUNNELS) {
    if (!T.ready) continue;
    const [t, w] = tunLocal(T, x, z);
    if (t < -3 || t > 27) continue;
    const tt = Math.max(0, t), c = tunC(T, tt), H = tunH(T, tt), u = w - c;
    let hw = tunHW(T, tt);
    if (Math.abs(u) > hw + 10) continue;
    const f = tunFloor(T, tt, w), yu = Math.max(0, y - f);
    // неровные стены и свод грота: гребни и выступы, у самого входа — крупнее, к 12 м сходят на нет
    const kR = 1 - smoothstep(6, 12, t);
    if (kR > 0) {
      const n = fbm(t * 0.32 + T.seed * 3, yu * 0.3 + Math.sign(u) * 7, 2), r = 1 - Math.abs(fbm(t * 0.15 + T.seed, yu * 0.17 + Math.sign(u) * 3, 2));
      hw -= kR * Math.min(1.1, Math.max(0, n * 1.4) + 0.7 * r * r * r);
    }
    const e = Math.sqrt((u / hw) ** 4 + (yu / H) ** 2);
    // пол грота заходит под траву шахты на 2 м (за порогом уходит вниз, под землю): раньше он кончался у t = −0.5,
    // а его крайний ряд треугольников срезался вместе с заглушкой — на пороге между травой и полом оставалась щель,
    // изнутри хода в неё было видно пустоту под дном шахты (тёмные «плиты» поперёк входа)
    const dip = 0.6 * smoothstep(0.3, -1.5, t);
    const d = Math.min((1 - e) * Math.min(hw * 0.5, H), y - f + 0.05 + 0.2 * (1 - smoothstep(1, 4, t)) + dip, t + TUBE_OUT, Math.max(t + 0.5, f + 0.5 - y));   // дальше за устьем — камень: там шахта, её рисует рельеф.
    // За порогом (t < −0.5) воздух только тонким слоем у пола (до f + 0.5), под травой: свод и стены грота
    // кончаются у порога, как раньше, иначе их край торчал из стены шахты над аркой тёмными зубцами
    // к ходу пещеры переходим плавно на 20 м (раньше на 4 м: пол падал на 3 м круче 50°, назад к озеру не подняться)
    return { d, k: 1 - Math.min(1, Math.max(0, (t - 7) / 20)) };
  }
  return null;
}
// за порогом (t < −0.35) не рисуем всё, что выше травы шахты: заглушку поля (плоскость поперёк входа у t = −TUBE_OUT)
// и края стен — там вход из шахты. Пол грота, который уходит под траву, оставляем: он закрывает щель на пороге.
// Раньше резали по одному t (как и заглушку), и обрезки заглушки сетки 1.2 м торчали над травой тёмными зубцами.
function inTube(x, y, z, yTop = y) {
  for (const T of TUNNELS) {
    const [t, w] = tunLocal(T, x, z);
    if (t < -0.35 && t > -6 && Math.abs(w - tunC(T, 0)) < tunHW(T, 0) + 5 && y < T.F0 + T.H * 2.2 && (t < -TUBE_OUT + 0.15 || yTop > meshHeightAt(x, z) - 0.1)) return true;   // yTop — верхняя вершина: зубцы заглушки, торчащие над травой одним углом, тоже режем
  }
  return false;
}

// ---- пол под ногами: поле с сетки, ищем пол под точкой ----
function caveSpace(x, z, y) {
  if (!G) return null;
  const b = G.b;
  if (x < b.x[0] || x > b.x[1] || z < b.z[0] || z > b.z[1] || y > b.y[1] - G.cell) return null;
  if (y < b.y[0]) return b.y[0] - 60;
  const s0 = G.sample(x, y, z);
  if (s0 < 0) {
    // ноги в камне: если выше (до 3 м) воздух — это уступ (перешагнуть, залезть или, если герой сам
    // оказался в камне, вытолкнуть его наверх); выше — стена. Раньше смотрели только на 0,6 м: застрявшего
    // в глыбе героя рельеф выкидывал на поверхность
    let yp = y, sp = s0;
    for (let yy = y + 0.6; yy < y + 3.05; yy += 0.6) {
      const s = G.sample(x, yy, z);
      if (s >= 0) return yp + (yy - yp) * sp / (sp - s);
      yp = yy; sp = s;
    }
    return null;
  }
  // в воздухе: вниз шагами сетки до камня
  let yp = y, sp = s0;
  for (let yy = y - G.cell; yy > b.y[0]; yy -= G.cell) {
    const s = G.sample(x, yy, z);
    if (s < 0) return yy + (yp - yy) * s / (s - sp);
    yp = yy; sp = s;
  }
  return b.y[0] - 60;                                   // пола нет — падаешь
}

// ---- вид: тёмная пещера (как в макете fused.html, look=mine) ----
// стены — влажный камень, пол — крошка, верх глыб — корка; в щелях темнее (AO по полю);
// пятнами светятся прожилки (маска cave-veins). Свет — слабый общий, фонарь героя и красное зарево ямы (applyFog).
// У устьев туннелей светлее: туда ещё доходит свет из шахты (стык с трубой tunnels.js).
// та же порода — для станции и ствола «Подъёмника» (lift-view.js)
export const caveRock = () => (material ||= caveMaterial());
function caveMaterial() {
  const ld = new THREE.TextureLoader(), tx = (f) => { const t = ld.load('./assets/minegen/' + f); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; };
  return mat({
    defines: LITE ? { LITE: 1 } : {},
    uniforms: { tF: { value: tx('cave-floor.jpg') }, tC: { value: tx('cave-crust.jpg') }, tV: { value: tx('cave-veins.jpg') }, tR: { value: tx('cave-rock.jpg') }, uBeam: { value: BEAM_U }, uHint: { value: HINT_U }, uHintMode: { value: HINT === 'moss' ? 1 : HINT === 'glow' ? 2 : 0 } },
    vertexShader: /* glsl */ `
      attribute vec3 aB; varying vec2 vB; varying float vS; varying vec3 vW; varying vec3 vN;
      void main(){ vW = position; vN = normal; vB = aB.xy; vS = aB.z; gl_Position = projectionMatrix * (viewMatrix * vec4(position, 1.0)); }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D tF, tC, tV, tR, uGrass;
      uniform vec4 uBeam[8];   // лучи сверху: x, z, низ, радиус (верх — низ + 40)
      uniform vec4 uHint[8];   // верхние выходы: x, y, z, радиус — светящийся мох у кромки
      uniform float uHintMode;
      uniform sampler2D uRockMtn;
      varying vec2 vB; varying float vS; varying vec3 vW; varying vec3 vN;
      float tri(sampler2D t, vec3 p, vec3 w, float s){ return texture2D(t, p.zy*s).r*w.x + texture2D(t, p.xz*s).r*w.y + texture2D(t, p.xy*s).r*w.z; }
      // Последний зал и ход к лучу (minegen/finale.js): холодный свет со дна разлома, тёплый — от ворот.
      // Ближе к балкону сухой камень переходит в породу долины, на полу появляются мох и трава.
      vec3 finRock(vec3 c, vec3 alb, float t, vec3 n, float ao, float up){
        if (vW.y > -250.0 || vW.z < -262.0 || vW.x > 34.0 || vW.x < -262.0) return c;
        float zone = smoothstep(-262.0, -244.0, vW.z) * smoothstep(-250.0, -262.0, vW.y);
        float hall = 1.0 - smoothstep(-116.0, -96.0, vW.x);
        vec3 a = alb * 3.0;                                      // порода светлее: цвет дают лампы, а не она сама
        vec3 lit = mix(vec3(0.075,0.115,0.175), vec3(0.150,0.230,0.290), n.y*0.5 + 0.5);
        // ворота зала: свет выходит из хода и ложится на всё, что к нему повёрнуто
        vec3 l = vec3(-100.0, -337.0, -207.0) - vW; float d2 = dot(l, l);
        lit += vec3(1.25,0.86,0.46) * hall * max(dot(n, l * inversesqrt(d2)) * 0.85 + 0.15, 0.0) * 2.0 / (1.0 + d2 / 1500.0);
        // разлом: бирюзовое свечение снизу, гаснет к верху столбов
        float deep = smoothstep(-313.0, -366.0, vW.y) * hall * smoothstep(-228.0, -218.0, vW.z) * smoothstep(-182.0, -192.0, vW.z);
        lit += vec3(0.05,0.62,0.66) * deep * deep * (0.95 - 0.45*n.y);
        // ход: свет идёт из долины, с каждым метром ярче
        float g = smoothstep(-112.0, 0.0, vW.x);
        lit += vec3(0.16,0.19,0.18) * (1.0 - hall) * (0.5 + g);
        lit += mix(vec3(0.95,0.70,0.40), vec3(0.95,0.86,0.60), g) * (1.0 - hall) * (0.42 + 0.75*g) * max(dot(n, normalize(vec3(1.0, 0.45, 0.12))) * 0.7 + 0.35, 0.0);
        vec3 r = c * mix(1.0, 0.35, g) + a * lit * (0.35 + 0.65*ao);
        float k = smoothstep(-64.0, -8.0, vW.x);
        if (k > 0.0) {
          float broad = vnoise(vW.xz * 0.06 + vW.y * 0.09), pat = vnoise(vW.xz * 0.5 + vW.y * 0.2);
          vec3 w = pow(abs(n), vec3(4.0)); w /= w.x + w.y + w.z;
          float rk = mix(texture2D(uRockMtn, (w.x > w.z ? vW.zy : vW.xy) / 9.0).g, texture2D(uRockMtn, vW.xz / 9.0).g, w.y) / 0.5;
          vec3 st = mix(vec3(0.31,0.33,0.33), vec3(0.40,0.36,0.31), broad) * mix(0.55, 1.25, rk);
          vec3 gr = uwGrass(vW.xz) * mix(0.72, dot(texture2D(uGrass, vW.xz / 6.0).rgb, vec3(0.33)) / 0.38, 0.75) * 0.95;
          st = mix(st, gr, smoothstep(0.62, 0.8, n.y + (pat - 0.5) * 0.5 + (k - 1.0) * 0.55) * mix(0.35, 0.78, broad));
          r = mix(r, st * uwLight(n, vW, mix(0.35, 0.8, k)) * mix(0.35, 1.0, k) * (0.45 + 0.55*ao), k);
        }
        return mix(c, r, zone);
      }
      void main(){
        vec3 n = normalize(vN);
        if (!gl_FrontFacing) n = -n;
        vec3 w = pow(abs(n), vec3(4.0)); w /= w.x + w.y + w.z;
        // средние яркости текстур: 0.344 камень, 0.343 пол, 0.51 корка (codex LOOK.textures)
        float rk = tri(tR, vW, w, 0.2) / 0.344;
        #ifndef LITE
        rk = rk*0.6 + tri(tR, vW, w, 0.526) / 0.344 * 0.4;
        #endif
        // На границе глыбы с полом vB.y интерполируется от 0 до 0.5–1.
        // Плавно сводим и материал, и тон: резкий порог давал тёмный шов.
        float up = smoothstep(0.55, 0.8, n.y), isB = smoothstep(0.08, 0.5, vB.y), cr = 1.0, t = rk;
        if (up > 0.01) {
          float fl = texture2D(tF, vW.xz / 3.0).r / 0.343;
          cr = texture2D(tC, vW.xz / 3.5).r / 0.51;
          t = mix(rk, mix(fl, cr, isB), up);
        }
        float ao = 1.0 - vB.x, h = mix(0.5, max(0.0, vB.y * 2.0 - 1.0), isB);
        float k = (0.35 + 0.65*pow(ao, 1.3)) * (0.72 + 0.56*h);
        vec3 alb = vec3(0.16*(1.0 + 0.08*(h - 0.5)), 0.162, 0.18*(1.0 - 0.08*(h - 0.5))) * k * max(0.0, 1.0 + 1.5*(t - 1.0));
        alb = mix(alb, vec3(0.3, 0.28, 0.25) * cr * (0.5 + alb.g*2.0), up * isB * 0.6);
        // На скользком скате сохраняем фактуру породы без крошки. Холодный
        // блик меняется с углом взгляда и отличает полированный камень от сухого.
        float sl = smoothstep(0.3, 0.9, vS);
        if (sl > 0.0) {
          float rim = 1.0 - abs(dot(n, normalize(cameraPosition - vW)));
          float grain = clamp(1.0 + 1.85*(rk - 1.0), 0.35, 1.7);
          vec3 wet = vec3(0.24, 0.315, 0.34) * grain;
          wet += vec3(0.13, 0.21, 0.22) * rim*rim * smoothstep(0.74, 1.1, rk);
          alb = mix(alb, wet * (0.4 + 0.6*ao), sl);
        }
        alb *= 0.9 + 0.2*smoothstep(-1.0, 1.0, sin(vW.y*1.3 + sin(vW.x*0.2)*2.0));
        float mouth = 1.0 - smoothstep(64.0, 84.0, length(vW.xz));
        vec3 c = alb * mix(vec3(0.10, 0.07, 0.063), vec3(0.48, 0.525, 0.66), n.y*0.5 + 0.5) * (1.9 + 1.1*mouth);
        // грот у озера: на полу у входа мох и трава с берега, к 8–10 м от порога сходят на нет
        if (up * mouth > 0.0) {
          float shore = 1.0 - smoothstep(58.0, 68.0, length(vW.xz));
          float moss = up * mouth * smoothstep(0.35, 0.6, vnoise(vW.xz/2.3) * 0.6 + shore * 0.7);
          // Масштаб и координаты дерна на пороге совпадают с берегом в terrain.js.
          float grass = texture2D(uGrass, vW.xz*0.12).r;
          vec3 turf = mix(vec3(0.11, 0.27, 0.21), vec3(0.22, 0.47, 0.38), shore);
          c = mix(c, turf * (0.15 + grass*1.2 + 0.25*t), moss);
        }
        // прожилки: только пятнами и почти не на полу
        float zone = smoothstep(0.66, 0.8, vnoise(vW.xz/13.0 + vec2(vW.y*0.071, -vW.y*0.049))) * (1.0 - 0.85*up) * (1.0 - mouth);
        if (zone > 0.0) {
          float line = tri(tV, vW, w, 1.0/4.5);
          vec3 vc = mix(vec3(1.0, 0.45, 0.12), vec3(0.2, 0.85, 0.9), step(0.7, vnoise(vW.xz/23.0 + 5.0 + vW.y*0.03)));
          c += vc * (line * 1.6 + 0.03) * zone;
        }
        // пятно света под лучом сверху
        for (int i = 0; i < 8; i++) {
          vec4 b = uBeam[i];
          if (b.w <= 0.0) continue;
          float k = (1.0 - smoothstep(b.w*0.5, b.w*1.7, length(vW.xz - b.xy))) * step(b.z - 2.0, vW.y);
          c += vec3(0.16, 0.26, 0.36) * k * (0.35 + 0.65*max(n.y, 0.0)) * (0.6 + 0.4*t);
        }
        c += sl * vec3(0.02, 0.025, 0.03) * pow(max(n.y, 0.0), 3.0);
        // светящийся мох у кромки верхнего выхода: пятнами, тускло, гуще у самого края
        if (uHintMode > 0.5) for (int i = 0; i < 8; i++) {
          vec4 h = uHint[i];
          if (h.w <= 0.0) continue;
          float k = 1.0 - smoothstep(h.w * 0.25, h.w, length(vW - h.xyz));
          if (k <= 0.0) continue;
          if (uHintMode > 1.5) { c += vec3(0.07, 0.2, 0.26) * k * k * (0.9 + 0.1*sin(uTime*0.8)); continue; }   // тусклое свечение камня, без пятен
          float sp = smoothstep(0.52, 0.72, vnoise(vW.xz * 1.9 + vW.y * 1.3) * 0.7 + vnoise(vW.zy * 3.1 + 7.0) * 0.3);
          c = mix(c, vec3(0.09, 0.32, 0.25) * (0.7 + 0.5 * sp), k * 0.35 * (0.3 + 0.7*sp));
          c += vec3(0.12, 0.75, 0.52) * k * sp * (0.85 + 0.15*sin(uTime*1.3 + vW.x));
        }
        c = finRock(c, alb, t, n, ao, up);
        gl_FragColor = vec4(applyFog(c, vW), 1.0);
      }`,
  });
}
// ---- лучи света сверху (05.12): из дыр и трещин в своде над верхними выходами залов. Ориентир: видишь луч —
// туда можно залезть. Одна полупрозрачная труба (без настоящих ламп) + пылинки, медленно оседающие в луче.
const BEAM_U = Array.from({ length: 8 }, () => new THREE.Vector4(0, 0, 0, 0));
const HINT_U = Array.from({ length: 8 }, () => new THREE.Vector4(0, 0, 0, 0));
// подсказка у верхних выходов (06.12, выбор ещё не сделан): beam — луч, moss — светящийся мох, spores — споры-светлячки
const HINT = (typeof location !== 'undefined' && new URLSearchParams(location.search).get('hint')) || 'moss';
// споры: медленно кружат у кромки выхода, тусклые
function hintSpores(list) {
  if (HINT !== 'spores' || !list.length) return [];
  const n = LITE ? 24 : 40, pos = new Float32Array(list.length * n * 3), ap = new Float32Array(list.length * n * 4);
  list.forEach((h, j) => { for (let k = 0; k < n; k++) { const i = j * n + k, a = Math.random() * 6.283, r = Math.sqrt(Math.random()) * h.r * 0.8;
    pos.set([h.p[0] + Math.cos(a) * r, h.p[1] - 1 + Math.random() * 3.5, h.p[2] + Math.sin(a) * r], i * 3); ap.set([Math.random() * 6, Math.random() * 6, 0.5 + Math.random(), 0], i * 4); } });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aP', new THREE.BufferAttribute(ap, 4));
  g.computeBoundingSphere();
  const m = mat({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `attribute vec4 aP; varying float vA;
      void main(){
        vec3 p = position + vec3(sin(uTime*0.35*aP.z + aP.x)*0.9, sin(uTime*0.5*aP.z + aP.y)*0.5, cos(uTime*0.3*aP.z + aP.y)*0.9);
        vec4 mv = viewMatrix * vec4(p, 1.0);
        vA = (0.55 + 0.45*sin(uTime*1.7*aP.z + aP.x*3.0)) * exp(-length(mv.xyz) / 40.0);
        gl_PointSize = clamp(110.0 / -mv.z, 2.0, 9.0); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: /* glsl */ `varying float vA; void main(){ float a = 1.0 - smoothstep(0.1, 0.5, length(gl_PointCoord - 0.5)); gl_FragColor = vec4(vec3(0.45, 0.95, 0.7) * a * vA * 1.5, 1.0); }` });
  const pts = new THREE.Points(g, m); pts.renderOrder = 6; pts.layers.set(1); return [pts];
}
function beamMeshes(list) {
  const out = [];
  if (HINT !== 'beam') return out;
  const m = mat({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: /* glsl */ `varying vec3 vW; varying vec3 vN; varying float vH;
      void main(){ vW = (modelMatrix * vec4(position, 1.0)).xyz; vN = normalize(mat3(modelMatrix) * normal); vH = uv.y; gl_Position = projectionMatrix * (viewMatrix * vec4(vW, 1.0)); }`,
    fragmentShader: /* glsl */ `varying vec3 vW; varying vec3 vN; varying float vH;
      void main(){
        vec3 v = normalize(cameraPosition - vW);
        float f = pow(abs(dot(normalize(vN), v)), 2.2);          // в середине луча ярче, края мягкие
        float h = smoothstep(0.0, 0.25, vH) * (0.55 + 0.45*vH);  // к полу тает
        float fl = 0.85 + 0.15*sin(uTime*0.7 + vW.y*0.4);
        float fade = exp(-length(cameraPosition - vW) / 70.0);
        gl_FragColor = vec4(vec3(0.45, 0.68, 0.95) * f * h * fl * 0.32 * fade, 1.0);
      }`,
  });
  const dm = mat({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: {},
    vertexShader: /* glsl */ `attribute vec4 aP; varying float vA;
      void main(){
        float H = aP.w, y = mod(position.y - uTime*(0.25 + 0.2*aP.z), H);
        vec3 p = vec3(position.x + sin(uTime*0.3 + aP.x)*0.4, y, position.z + cos(uTime*0.27 + aP.y)*0.4);
        vec4 w = modelMatrix * vec4(p, 1.0), mv = viewMatrix * w;
        vA = smoothstep(0.0, 2.0, y) * smoothstep(H, H - 4.0, y) * exp(-length(mv.xyz) / 45.0);
        gl_PointSize = clamp(60.0 / -mv.z, 1.0, 5.0); gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `varying float vA; void main(){ vec2 q = gl_PointCoord - 0.5; float a = 1.0 - smoothstep(0.2, 0.5, length(q)); gl_FragColor = vec4(vec3(0.7, 0.85, 1.0) * a * vA * 0.6, 1.0); }`,
  });
  list.forEach((b, i) => {
    const H = b.a[1] - b.b[1];
    const g = new THREE.CylinderGeometry(b.r0, b.r1, H, 20, 1, true);
    const mesh = new THREE.Mesh(g, m);
    mesh.position.set((b.a[0] + b.b[0]) / 2, (b.a[1] + b.b[1]) / 2, (b.a[2] + b.b[2]) / 2);
    const dx = b.a[0] - b.b[0], dz = b.a[2] - b.b[2]; mesh.rotation.set(dz / H, 0, -dx / H);   // чуть наклонён, если верх сдвинут
    mesh.frustumCulled = true; mesh.renderOrder = 5; mesh.layers.set(1); out.push(mesh);
    const n = LITE ? 30 : 60, pos = new Float32Array(n * 3), ap = new Float32Array(n * 4);
    for (let k = 0; k < n; k++) {
      const a = Math.random() * 6.283, r = Math.sqrt(Math.random()) * (b.r0 + b.r1) * 0.45;
      pos.set([Math.cos(a) * r, Math.random() * H, Math.sin(a) * r], k * 3); ap.set([Math.random() * 6, Math.random() * 6, Math.random(), H], k * 4);
    }
    const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); pg.setAttribute('aP', new THREE.BufferAttribute(ap, 4));
    pg.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, H / 2, 0), H);
    const pts = new THREE.Points(pg, dm); pts.position.set(b.b[0], b.b[1], b.b[2]); pts.renderOrder = 6; pts.layers.set(1); out.push(pts);
    if (i < 8) BEAM_U[i].set(b.b[0], b.b[2], b.b[1], (b.r0 + b.r1) / 2);
  });
  return out;
}
// гладкие скаты: стоишь на куполе — скользко (player.js: съезжаешь круче 30°, руки устают вдвое)
let DOMES = [];
export function caveSlick(x, y, z) {
  for (const d of DOMES) {
    const dx = x - d.x, dz = z - d.z; if (dx * dx + dz * dz > (d.R + 1.5) ** 2) continue;
    const c = Math.cos(d.yaw), s = Math.sin(d.yaw), lx = dx * c + dz * s, lz = -dx * s + dz * c, ly = y - d.y;
    if (Math.hypot(lx / (d.rx + 1.2), ly / (d.ry + 1.2), lz / (d.rz + 1.2)) < 1 && ly < d.ry * d.top + 0.8) return true;
  }
  return false;
}
// красное облако вместо дна ямы: плоскость под облаком; цвет даёт красная мгла (mineFog)
function pitFloor() {
  const g = new THREE.CircleGeometry(1, 48); g.rotateX(-Math.PI / 2);
  g.scale(PIT.rx * 1.15, 1, PIT.rz * 1.15);
  const m = new THREE.Mesh(g, mat({
    vertexShader: /* glsl */ `varying vec3 vW; void main(){ vW = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * (viewMatrix * vec4(vW, 1.0)); }`,
    fragmentShader: /* glsl */ `varying vec3 vW; void main(){ gl_FragColor = vec4(applyFog(vec3(0.55, 0.08, 0.03), vW), 1.0); }`,
  }));
  m.position.set(PIT.x, PIT.cloud - 7, PIT.z);
  return m;
}

// ---- сборка: сразу только план; поле и сетка — понемногу (caveTick) ----
export const minePlan = () => buildCave2(CAVE_SEED, { tube: tubeField });
export function buildMines(scene, background = false) {
  const t0 = performance.now();
  W = minePlan();
  const P = W.plan.pit;
  Object.assign(PIT, { x: P.c[0], z: P.c[2], rx: P.r[0], rz: P.r[2], ca: 1, sa: 0, cloud: P.cloud });
  if (U.uPit) { U.uPit.value.set(PIT.x, PIT.z, 1, 0); U.uPitR.value.set(PIT.rx, PIT.rz, PIT.cloud, 0); }
  group = new THREE.Group(); group.userData.mine = true;
  group.add(pitFloor());
  for (const m of beamMeshes(W.plan.beams || [])) group.add(m);
  for (const m of hintSpores(W.plan.hints || [])) group.add(m);
  (W.plan.hints || []).slice(0, 8).forEach((h, i) => HINT_U[i].set(h.p[0], h.p[1], h.p[2], h.r));
  DOMES = (W.plan.domes || []).map((d) => ({ ...d, R: Math.max(d.rx, d.rz) }));
  // пока пещера достраивается, из долины сквозь место будущей арки светил фон: закрываем проём тёмным щитом
  plug = new THREE.Mesh(new THREE.PlaneGeometry(24, 24).rotateY(Math.PI / 2).translate(-5, -343, -205), new THREE.MeshBasicMaterial({ color: 0x060a09 }));
  plug.layers.set(VALLEY_LAYER); group.add(plug);
  scene.add(group);
  workerPending = background;
  buildMines.world = W;
  buildMines.stats = { seed: CAVE_SEED, boulders: W.boulders.length, ms: Math.round(performance.now() - t0) };
  return buildMines.stats;
}
// Если воркер недоступен, тот же генератор можно продвигать короткими шагами.
export function fallbackMines() { workerPending = false; }
export function mineProgress(value) { workerProgress = value; }
export function receiveMines(packet) {
  if (!workerPending) return;
  workerPending = false;
  field = bindGrid(packet.field);
  parts = packet.parts.values();
  Object.assign(buildMines.stats, packet.stats, { worker: true });
}

export function mineStats(j) {
  return { evals: j.evals, bricks: j.bricks, tris: j.idx.length / 3 };
}

// Не показываем разрозненные куски, пока не готовы и пол, и все стены.
let decorJob = null;
export function caveTick(ms) {
  if (G) return true;
  if (!W || workerPending) return false;
  const start = performance.now();
  if (!parts) {
    job ||= sparseJob(W, CELL);
    if (!job.step(ms)) return false;
    field = job.G;
    Object.assign(buildMines.stats, mineStats(job), { worker: false });
    parts = mineParts(W, job);
    job = null;
  }
  material ||= caveMaterial();
  while (performance.now() - start < ms) {
    const {value, done} = (decorJob || parts).next();
    if (done && !decorJob) { decorJob = finaleDecor(W.field, PASS, VALLEY_LAYER); continue; }
    if (done) {
      parts = decorJob = null; decor = value;
      G = field;
      setMineSpace(caveSpace);
      buildMines.meshes = meshes;
      buildMines.stats.chunks = meshes.length;
      group.remove(plug); plug.geometry.dispose(); plug.material.dispose(); plug = null;
      group.add(decor.green, decor.dust);
      console.log('> пещера готова', JSON.stringify(buildMines.stats));
      return true;
    }
    if (value) installPart(value);
  }
  return false;
}
export const caveProgress = () => G ? 1 : parts ? .98 : job ? job.progress() * .97 : workerProgress;
buildMines.finish = () => { fallbackMines(); return caveTick(Infinity); };

// треугольники — по кускам 30 м (по центру треугольника), у каждого куска свои вершины (индексная сетка)
export function* mineParts(W, J) {
  const pos = J.pos, nor = J.nor, ao = J.ao, who = J.who, idx = J.idx, b = J.G.b, buckets = new Map();
  for (let t = 0; t < idx.length; t += 3) {
    if (t % 6144 === 0) yield null;
    const a = idx[t] * 3, b1 = idx[t + 1] * 3, c1 = idx[t + 2] * 3;
    const cx = (pos[a] + pos[b1] + pos[c1]) / 3, cy = (pos[a + 1] + pos[b1 + 1] + pos[c1 + 1]) / 3, cz = (pos[a + 2] + pos[b1 + 2] + pos[c1 + 2]) / 3;
    if (Math.hypot(cx, cz) < 90 && inTube(cx, cy, cz, Math.max(pos[a + 1], pos[b1 + 1], pos[c1 + 1]))) continue;
    if (cy < -300 && W.finale.outside(cx, cy, cz)) continue;   // за воротами рисует долина (underworld.js)
    if (inLiftMouth(cx, cy, cz)) continue;   // сюда выходит штольня станции «Подъёмника»
    const key = Math.floor((cx - b.x[0]) / CHUNK) + ',' + Math.floor((cy - b.y[0]) / CHUNK) + ',' + Math.floor((cz - b.z[0]) / CHUNK);
    let l = buckets.get(key); if (!l) buckets.set(key, l = []);
    l.push(idx[t], idx[t + 1], idx[t + 2]);
  }
  // в последнем зале свет яркий, и тень щелей на глубоких изломах ложилась квадратами по клеткам сетки:
  // сглаживаем её по соседним вершинам
  for (let pass = 0; pass < 3; pass++) {
    const sum = new Float32Array(ao.length), cnt = new Uint16Array(ao.length);
    for (let t = 0; t < idx.length; t += 3) {
      const a = idx[t], b1 = idx[t + 1], c1 = idx[t + 2];
      if (!W.finale.inside(pos[a * 3], pos[a * 3 + 1], pos[a * 3 + 2])) continue;
      const s = ao[a] + ao[b1] + ao[c1]; sum[a] += s; sum[b1] += s; sum[c1] += s; cnt[a] += 3; cnt[b1] += 3; cnt[c1] += 3;
    }
    for (let v = 0; v < ao.length; v++) if (cnt[v]) ao[v] = sum[v] / cnt[v];
    yield null;
  }
  const slick = new Set((W.plan.domes || []).map((d) => d.id));
  const remap = new Int32Array(pos.length / 3).fill(-1);
  for (const list of buckets.values()) {
    const vs = [];
    for (const v of list) if (remap[v] < 0) { remap[v] = vs.length; vs.push(v); }
    const n = vs.length, p = new Float32Array(n * 3), q = new Float32Array(n * 3), ab = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const v = vs[i];
      p[i * 3] = pos[v * 3]; p[i * 3 + 1] = pos[v * 3 + 1]; p[i * 3 + 2] = pos[v * 3 + 2];
      q[i * 3] = nor[v * 3]; q[i * 3 + 1] = nor[v * 3 + 1]; q[i * 3 + 2] = nor[v * 3 + 2];
      ab[i * 3] = 1 - ao[v];                            // aB.x — затенение щелей (AO по полю)
      const w = who[v]; ab[i * 3 + 1] = w < 0 ? 0 : 0.5 + 0.5 * (((w * 2654435761) >>> 0) / 4294967296);   // aB.y — глыба (оттенок) или 0 — земля
      ab[i * 3 + 2] = slick.has(w) ? 1 : 0;   // aB.z — гладкий скат
    }
    const ix = n > 65535 ? new Uint32Array(list.length) : new Uint16Array(list.length);
    for (let i = 0; i < list.length; i++) ix[i] = remap[list[i]];
    for (const v of vs) remap[v] = -1;
    yield {p, q, ab, ix};
  }
}
function installPart({p, q, ab, ix}) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(q, 3));
  g.setAttribute('aB', new THREE.BufferAttribute(ab, 3));
  g.setIndex(new THREE.BufferAttribute(ix, 1));
  const m = chunkMesh(g, material);
  m.userData.mine = true; m.userData.r = g.boundingSphere.radius;
  m.userData.corr = nearCorridor(m.position, m.userData.r);
  m.layers.set(1);                                    // слой «под землёй» (main.js setupZones: L_UNDER)
  const c = m.position, R = m.userData.r;
  m.userData.fin = c.y - R < FIN.y[1] && c.z + R > (c.x < -190 ? -290 : -243) && c.x > FIN.x[0] && c.x - R < FIN.x[1] && c.z < FIN.z[1] + 10;
  if (m.userData.gate = c.y < -310 && c.x > -125 && c.x < 40 && Math.abs(c.z + 205) < 50) m.layers.enable(VALLEY_LAYER);   // арку и ход видно из долины
  group.add(m); meshes.push(m);
  m.visible = false;
}
// дальние куски не рисуем: в пещере темно и дымно, дальше ~100 м всё равно ничего не видно.
// Кроме прямых ходов от озера: вдоль них взгляд от входа уходит на 130 м и дальше, и на месте
// невидимых кусков просвечивало светлое небо — «белые пятна в воздухе» в глубине хода (05.12)
const VIEW = LITE ? 85 : 115, VIEW_CORR = 190, VIEW_FIN = 150;   // последний зал виден насквозь
const CORR = [[ANCHORS.A.mouth, ANCHORS.A.end, ...PLAN2.lines.L1.slice(1, 4)], [ANCHORS.B.mouth, ANCHORS.B.end, ...PLAN2.lines.L2.slice(1, 3)]];
function nearCorridor(c, r) {
  for (const L of CORR) for (let i = 0; i + 1 < L.length; i++) {
    const a = L[i], b = L[i + 1], dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], l2 = dx * dx + dy * dy + dz * dz;
    const t = Math.max(0, Math.min(1, ((c.x - a[0]) * dx + (c.y - a[1]) * dy + (c.z - a[2]) * dz) / l2));
    if (Math.hypot(c.x - a[0] - dx * t, c.y - a[1] - dy * t, c.z - a[2] - dz * t) < r + 14) return true;
  }
  return false;
}
export function caveCull(cam) {
  // последний зал и ход к лучу: камера входит в него с юга, от верхнего зала, — воздух меняется плавно
  const box = cam.x > FIN.x[0] && cam.x < GATE_X && cam.y > FIN.y[0] && cam.y < (cam.x < -206 ? -284 : -254) && cam.z < FIN.z[1];
  const k = box ? Math.min(1, Math.max(0, (cam.z + 262) / (cam.x < -200 ? 20 : 8))) : 0;
  U.uFin.value.x = k; U.uFin.value.y = GATE_X;
  const view = k > 0 ? VIEW_FIN : VIEW;
  if (decor) { decor.dust.visible = k > 0 && cam.x < -96; decor.green.visible = cam.y < -300 && cam.x > -112 && Math.hypot(cam.x + 20, cam.z + 200) < 130; }
  for (const m of meshes) {
    const d = m.position.distanceTo(cam) - m.userData.r;
    m.visible = cam.y < -120 && d < (m.userData.gate && cam.x > GATE_X ? 430 : m.userData.corr ? VIEW_CORR : m.userData.fin ? view : VIEW);
  }
}

// камень ли в точке мира (по сетке поля)
export function caveSolid(x, y, z) {
  if (!G) return false;
  const b = G.b;
  if (x < b.x[0] || x > b.x[1] || y < b.y[0] || y > b.y[1] || z < b.z[0] || z > b.z[1]) return false;
  return G.sample(x, y, z) < 0;
}
// поле пещеры в точке: больше нуля — воздух. Пауки ползают по его нулю: по полу, стенам и своду
export const caveSample = (x, y, z) => (G ? G.sample(x, y, z) : 1);
// смерть: упал в красное облако ямы (в колодце облака нет — там до −350 м спускаются по глыбам)
export function inDeadlyFog(p) {
  // под ямой, на −350 м, проходит дорога от колодца к балкону долины: облака там нет
  if (!W || p.y > PIT.cloud + 0.5 || p.y < PIT.cloud - 45) return false;
  return Math.hypot((p.x - PIT.x) / PIT.rx, (p.z - PIT.z) / PIT.rz) < 1.3;
}
// точки пещеры в мире (для ботов и проверок): пещера уже в мировых координатах
export const caveToWorld = (p) => [p[0], p[1], p[2]];
export const mineFloor = (x, z, y) => caveSpace(x, z, y);
export const caveBounds = () => G && G.b;
