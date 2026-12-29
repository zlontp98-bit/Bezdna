import { COTTON } from './cotton.js';
import * as THREE from '../vendor/three.min.js';
import { LOT } from './guild.js';
import * as LIFT from './lift-plan.js';
import { mulberry32, SEED, fbm } from './noise.js';
import { U, mat } from './shaders.js';
import { W, SRC, SOURCES, heightAt, normalAt, streamAt, waterAt, pathAt, POOLS } from './terrain.js';
import { STACKS, PILLARS } from './stacks.js';
import { addMeshTop, blockedByStone, solidAt } from './solids.js';
import { waterNear } from './waterfall.js';
import { objId, idRand, RULES } from './world.js';

const TAU = Math.PI * 2;
// камни-ступени, поставленные вручную (для проверки маршрутов)
export const STONES = [];

// ---------- сборка моделей из простых форм ----------
// Каждая часть: геометрия + цвет + свечение + «качается ли на ветру».
// Всё сливается в одну геометрию => один вызов отрисовки на весь вид объектов.
export function part(geo, color, { glow = 0, sway = 0, m = null, round = null, stone = 0 } = {}) {
  let g = geo.index ? geo.toNonIndexed() : geo.clone();
  if (m) g.applyMatrix4(m);
  if (!round) g.computeVertexNormals();
  const n = g.attributes.position.count;
  const col = new Float32Array(n * 3), fx = new Float32Array(n * 3);
  const c = new THREE.Color(color);
  const P = g.attributes.position, N = g.attributes.normal;
  for (let i = 0; i < n; i++) {
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    fx[i * 3] = glow; fx[i * 3 + 1] = sway; fx[i * 3 + 2] = stone;
    if (round) {
      // «пухлые» нормали от центра — мягкая мультяшная листва
      const x = P.getX(i) - round.x, y = P.getY(i) - round.y, z = P.getZ(i) - round.z;
      const l = Math.hypot(x, y, z) || 1;
      N.setXYZ(i, x / l, y / l, z / l);
    }
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aFx', new THREE.BufferAttribute(fx, 3));
  return g;
}

export function merge(parts, keepUV = false) {
  let n = 0;
  for (const p of parts) n += p.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3);
  const col = new Float32Array(n * 3), fx = new Float32Array(n * 3);
  const uv = keepUV ? new Float32Array(n * 2) : null;
  let o = 0;
  for (const p of parts) {
    const c = p.attributes.position.count;
    pos.set(p.attributes.position.array, o * 3);
    nor.set(p.attributes.normal.array, o * 3);
    col.set(p.attributes.color.array, o * 3);
    fx.set(p.attributes.aFx.array, o * 3);
    if (uv && p.attributes.uv) uv.set(p.attributes.uv.array, o * 2);
    o += c;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aFx', new THREE.BufferAttribute(fx, 3));
  if (uv) g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}

export const T = (x, y, z, sx = 1, sy = sx, sz = sx, ry = 0, rz = 0) =>
  new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, rz)),
    new THREE.Vector3(sx, sy, sz));

// Один материал на деревья, камни, грибы, кристаллы и персонажа
let _prop, _hero;
export const propMaterial = () => _prop ||= buildProp();
// Герой и другие исследователи: тот же материал, но свой свет, как у рук от первого лица (fphands.js).
// Яркий сочный цвет и тёплая тень везде: и под лучом, и в доме, и в пещере.
export const heroMaterial = () => _hero ||= buildProp({ HERO: '' });
function buildProp(defines = {}) {
  return mat({
    defines,
    vertexColors: true,
    vertexShader: /* glsl */ `
      attribute vec3 aFx;
      varying vec3 vW; varying vec3 vN; varying vec3 vC; varying float vSh; varying float vGlow; varying float vStone; varying vec3 vL; varying float vProp;
      varying vec3 vLN;
      void main(){
        mat4 mm = modelMatrix;
        vec3 tint = vec3(1.0);
        vProp = 0.0;
        #ifdef USE_INSTANCING
          mm = modelMatrix * instanceMatrix;
          vProp = 1.0;
        #endif
        #ifdef USE_INSTANCING_COLOR
          tint = instanceColor;
        #endif
        vec4 wp = mm * vec4(position, 1.0);
        vec3 o = mm[3].xyz;
        float sw = aFx.y * position.y;
        wp.x += sin(uTime*1.3 + o.x*0.37 + o.z*0.21 + position.y*0.4) * 0.045 * sw;
        wp.z += cos(uTime*1.1 + o.z*0.33 + position.y*0.5) * 0.035 * sw;
        vW = wp.xyz;
        vN = normalize(mat3(mm) * normal);
        vC = color * tint;
        vGlow = aFx.x; vStone = aFx.z; vL = position; vLN = normal;
        if (aFx.z == 3.0 || aFx.z > 5.5) vL = vec3(uv, position.y); // развёртка вдоль каждой ветки
        vec3 probe = vec3(o.x + uSun.x*2.5, o.y + 1.0, o.z + uSun.z*2.5);
        vSh = uwK(wp.xyz) > 0.0 ? mix(0.65, 1.0, uwShade(wp.xz)) : shadowAt3(aFx.y > 0.0 ? wp.xyz : probe);
        // Скобки важны во всех шейдерах: иначе видеокарта сперва перемножает матрицы, глубина теряет сантиметры
        // (мир далеко от нуля), и вблизи камеры с near 5 см сквозь доски мигает тёмная серединка.
        gl_Position = projectionMatrix * (viewMatrix * wp);
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vW; varying vec3 vN; varying vec3 vC; varying float vSh; varying float vGlow; varying float vStone; varying vec3 vL; varying float vProp;
      varying vec3 vLN;
      uniform sampler2D uStoneA, uStoneB, uGrass;
      void main(){
        // Гриб, крона или куст вплотную к камере тают «в сеточку»: камера проходит сквозь них,
        // а не застревает внутри шляпки и не закрывает героя
        float cd = distance(vW, cameraPosition);
        // Твёрдые камни, стволы и предметы с флагом -1 всегда непрозрачны.
        bool leaves = (vStone > 1.5 && vStone < 2.5) || (vStone > 3.5 && vStone < 4.5);
        float fadeR = leaves || vGlow > 0.0 ? 1.12 : 2.4;
        if (vProp > 0.5 && cd < fadeR && (leaves || (vStone > -0.5 && vStone < 0.5))) {
          float dth = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
          if (dth > smoothstep(fadeR * 0.375, fadeR, cd)) discard;
        }
        vec3 n = normalize(vN);
        vec3 v = normalize(cameraPosition - vW);
        vec3 alb = vC;
        if (leaves) {
          // Мягкое смешение проекций в системе самой кроны. Листья не ползут
          // при порывах ветра и падении дерева. Вдалеке остаётся цвет вершин.
          float detail = 1.0 - smoothstep(25.0, 45.0, cd);
          if (detail > 0.0) {
            vec3 q = vL * 0.68;
            vec3 weight = vLN * vLN;
            weight *= weight;
            weight /= max(dot(weight, vec3(1.0)), 0.001);
            vec3 tex = texture2D(uLeaf, q.zy).rgb * weight.x
                     + texture2D(uLeaf, q.xz).rgb * weight.y
                     + texture2D(uLeaf, q.xy).rgb * weight.z;
            float l = dot(tex, vec3(0.30, 0.59, 0.11));
            alb *= 1.0 + (l - 0.48) * detail * (vStone > 3.5 ? 1.35 : 2.65);
          }
          alb *= mix(vec3(0.73,0.83,0.96), vec3(1.23,1.10,0.89), n.y * 0.5 + 0.5);
        } else if (vStone > 2.5 && vStone < 3.5) {
          vec3 bk = texture2D(uBark, vL.xy).rgb;
          alb = bk * (0.74 + 0.46*smoothstep(0.0, 1.25, vL.z));
        }
        if (vStone > 8.5) {
          // щели между досками: тоньше точки экрана они рассыпались бы в пунктир, там серединка светлеет до цвета обшивки
          vec2 px = fwidth(vL.xy);                                      // сколько рядов и метров в одной точке экрана
          float r = abs(fract(vL.x + 0.5) - 0.5);                       // 0 — щель вдоль ряда, иначе торцевой стык
          float foot = r < 0.055 ? px.x * 0.3 : px.y;
          alb *= mix(1.0, (vStone - 9.0) * 100.0, smoothstep(0.009, 0.018, foot));
        }
        else if (vStone > 5.5) {
          // Дом (build/look.js): vL.x и vL.y — место на доске или камне, целая часть — его номер
          float near = 1.0 - smoothstep(14.0, 34.0, cd), t = fract(vL.y), id = floor(vL.y);
          if (vStone < 6.5) {
            // доска: длинные волокна, редкие сучки, светлая верхняя кромка и тёмный край
            float u = vL.x + id * 3.7, bend = vnoise(vec2(u * 0.9, id * 5.0)) * 0.16;
            // рисунок мельче точки экрана не рисуем: он бы рябил
            float w = fwidth(vL.y), fine = near * (1.0 - smoothstep(0.012, 0.03, w)), mid = near * (1.0 - smoothstep(0.04, 0.10, w));
            float g1 = vnoise(vec2(u * 0.7, (t + bend) * 13.0 + id * 17.0)), g2 = vnoise(vec2(u * 2.4, (t + bend) * 46.0 + id * 7.0));
            float cell = floor(u / 1.7), kh = fract(sin(cell * 12.99 + id * 78.2) * 437.58);
            vec2 kd = vec2((fract(u / 1.7) - 0.2 - 0.6 * kh) * 1.7 / 0.075, (t - 0.25 - 0.5 * fract(kh * 7.3)) / 0.16);
            float kr = length(kd), knot = step(0.80, kh) * (1.0 - smoothstep(0.7, 1.15, kr));
            float wood = 0.72 + 0.44 * mix(0.5, g1, mid) + 0.20 * mix(0.5, g2, fine);
            wood = mix(wood, 0.62 + 0.12 * sin(kr * 9.0), knot * mid);
            alb *= mix(1.02, wood, near);
            // край доски шире точки экрана; где щель уже не видна, он темнее и держит линию
            alb *= mix(1.0 - mix(0.38, 0.75, smoothstep(0.02, 0.07, w)) * 0.07 / (0.07 + w), 1.0, smoothstep(0.0, 0.07 + w, min(t, 1.0 - t))) * (1.0 + 0.14 * near * smoothstep(0.80, 0.90, t));
          } else if (vStone > 7.5) {
            // железный лист: полосы проката, заклёпки у края, ржавчина от швов
            vec2 q = fract(vL.xy); float e = min(min(q.x, 1.0 - q.x), min(q.y, 1.0 - q.y)), id2 = floor(vL.x) * 3.1 + id * 7.7;
            float sheen = vnoise(vec2(q.x * 26.0 + id2, q.y * 3.0)), rust = vnoise(vW.xy * 1.7 + vW.z * 1.3 + id2) * (1.0 - smoothstep(0.0, 0.3, e));
            alb *= 0.86 + 0.26 * mix(0.5, sheen, near) + 0.12 * (0.5 + 0.5 * sin((vW.y + vW.x * 0.4 + vW.z * 0.3) * 2.2));
            alb = mix(alb, vec3(0.42, 0.22, 0.12), 0.75 * smoothstep(0.42, 0.75, rust));
            { float w = max(fwidth(vL.x), fwidth(vL.y)); alb *= mix(1.0 - 0.4 * 0.04 / (0.04 + w), 1.0, smoothstep(0.0, 0.04 + w, e)); }
          } else {
            vec3 an = abs(vLN);
            vec2 plane = an.y > max(an.x, an.z) ? vW.xz : (an.x > an.z ? vW.zy : vW.xy);
            vec3 rock = texture2D(uStoneA, plane * 0.42 + floor(vL.xy) * 0.37).rgb;
            vec2 q = fract(vL.xy); float e = min(min(q.x, 1.0 - q.x) * 1.7, min(q.y, 1.0 - q.y));
            alb *= mix(vec3(1.0), rock * 1.75 + 0.12, 0.85);
            float w = max(fwidth(vL.x), fwidth(vL.y));
            alb *= mix(1.0 - 0.4 * 0.055 / (0.055 + w), 1.0, smoothstep(0.0, 0.055 + w, e)) * (1.0 + 0.22 * near * smoothstep(0.80, 0.9, q.y) * smoothstep(0.03, 0.1, q.x) * smoothstep(0.97, 0.9, q.x));
          }
        } else if (vStone > 4.5 && vStone < 5.5) {
          // Подушка мха, к краю темнее, чем сверху.
          vec3 moss = texture2D(uGrass, vL.xz * 0.48 + vL.y * 0.12).rgb;
          alb *= (0.62 + 0.80 * moss.g) * (0.78 + 0.28 * max(n.y, 0.0));
        } else if (vStone > 1.1 && vStone < 1.5) {
          // Добываемый камень (как на иконке «Камень»): нарисованная серая поверхность, местами светлый свежий скол.
          // Одна выборка по самой «плоской» для грани оси; координаты в осях самого камня, поэтому рисунок
          // не ползёт, когда камень дрожит от удара. Сдвиг по оттенку экземпляра: соседние камни не одинаковые.
          vec3 an = abs(vLN);
          vec2 suv = (an.y > max(an.x, an.z) ? vL.xz : (an.x > an.z ? vL.zy : vL.xy)) * 0.38 + vC.r * 7.0;
          vec3 tx = texture2D(uStoneA, suv).rgb;
          float fr = smoothstep(0.56, 0.64, vnoise(vL.xz * 1.6 + vL.y * 2.3 + vC.r * 40.0));
          if (fr > 0.0) tx = mix(tx, texture2D(uStoneB, suv * 1.3 + 0.37).rgb, fr);
          alb = vC * tx * 2.15;
        } else if (vStone > 0.5 && vStone < 1.5) {
          // Старый камень руин и фундаментов. На плоских гранях нормаль
          // постоянна, поэтому достаточно одной выборки нарисованной скалы.
          vec3 an = abs(vLN);
          vec2 plane = an.y > max(an.x, an.z) ? vL.xz : (an.x > an.z ? vL.zy : vL.xy);
          vec3 rock = texture2D(uStoneA, plane * 0.34).rgb;
          float wear = vnoise(vL.xz * 1.3 + vL.y * 0.85);
          alb *= rock * (1.58 + 0.66 * wear);
          float moss = smoothstep(0.5, 0.9, n.y) * smoothstep(0.53, 0.76, wear);
          alb = mix(alb, vec3(0.24,0.34,0.17) * (0.8 + 0.4*wear), moss*0.8);
        }
        float uk = uwK(vW);
        vec3 c = uk >= 1.0 ? vec3(0.0) : soft(shade(alb, n, vSh), 0.78, 3.2);
        if (uk > 0.0) c = mix(c, alb * soft(uwLight(n, vW, vSh), 1.0, 1.1), uk);
        #ifdef HERO
          vec3 hl = uwIn(vW) ? vec3(0.50, 0.78, -0.37) : normalize(uSun + vec3(0.0, 0.35, 0.0));
          float w = smoothstep(0.10, 0.94, dot(n, hl) * 0.5 + 0.5);
          // у цветного тень тёплая, у белого (глаза, металл) холодная: белое не розовеет
          float hi = max(alb.r, max(alb.g, alb.b)), tinted = smoothstep(0.15, 0.5, 1.0 - min(alb.r, min(alb.g, alb.b)) / max(hi, 0.01));
          c = alb * mix(mix(vec3(0.66, 0.68, 0.77), vec3(0.62, 0.46, 0.47), tinted), vec3(1.12, 1.10, 1.02), w) * mix(0.86, 1.0, vSh);
          c *= mix(vec3(1.0), vec3(1.05, 0.98, 0.95), (1.0 - abs(w * 2.0 - 1.0)) * tinted);
        #endif
        float rim = pow(1.0 - max(dot(n, v), 0.0), 3.0);
        c += uSunCol * rim * 0.16 * (0.4 + 0.6*vSh);
        c = mix(c, vC * (1.25 + 0.2*sin(uTime*1.7 + vW.x + vW.z)), vGlow);
        vec3 f = applyFog(c, vW);
        // в тёмных шахтах светящееся (фонари, кристаллы, глаза пауков) не тонет в дымке: светит сквозь неё
        float mk = smoothstep(-185.0, -193.0, cameraPosition.y) * smoothstep(52.0, 64.0, length(cameraPosition.xz));
        if (mk > 0.0) f = mix(f, c * 0.9, vGlow * mk * 0.85 * exp(-distance(vW, cameraPosition) * 0.008));
        gl_FragColor = vec4(f, 1.0);
      }`,
  });
}

// ---------- модели ----------
// Каждая ветка получает собственную цилиндрическую развёртку. Целое число
// повторов по окружности исключает шов даже на наклонной развилке.
function branch(from, to, base, tip, sides = 5) {
  const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to);
  const axis = b.clone().sub(a), h = axis.length();
  const g = new THREE.CylinderGeometry(tip, base, h, sides, 1, true);
  const uv = g.attributes.uv, repeats = Math.max(1, Math.round((base + tip) * Math.PI));
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * repeats, uv.getY(i) * h * 0.72);
  const rot = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis.normalize());
  const m = new THREE.Matrix4().makeRotationFromQuaternion(rot).setPosition(a.lerp(b, 0.5));
  return part(g, 0x7a5236, { stone: 3, m });
}

// У каждой части кроны свой центр нормалей, в том числе у боковин куста.
function foliage(x, y, z, w, h, d, turn, tint, sway = 1) {
  const g = new THREE.IcosahedronGeometry(1, 0);
  g.rotateZ(Math.sin(turn * 5) * 0.65);
  g.rotateX(Math.cos(turn * 3) * 0.5);
  return part(g, tint, { stone: 2, sway, round: new THREE.Vector3(x, y, z), m: T(x, y, z, w, h, d, turn) });
}

function leafTree() {
  return merge([
    branch([0,-0.26,0], [0.08,3.8,0.12], 0.39, 0.15, 7),
    branch([0,1.72,0], [1.32,3.1,0.37], 0.2, 0.08),
    branch([0,1.95,0], [-1.22,3.45,-0.53], 0.18, 0.07),
    branch([0,2.1,0], [-0.29,3.33,1.04], 0.14, 0.07),
    foliage(0,3.71,0, 1.85,1.34,1.76, 2.3,0xeaf3df),
    foliage(1.35,3.2,0.39, 1.24,0.88,1.12, 0.4,0xd3e9c9),
    foliage(-1.2,3.45,-0.57, 1.21,1.10,1.33, 1.1,0xddeccb),
    foliage(-0.45,3.23,1.14, 1.28,0.93,1.02, 2.0,0xd1e4c9),
    foliage(0.63,3.66,-1.15, 1.35,0.97,1.02, 0.2,0xecf8db),
    foliage(0.68,4.14,0.56, 1.28,0.9,1.32, 1.7,0xfffbe5),
    foliage(-0.54,4.43,-0.14, 1.33,1.03,1.14, 2.5,0xfff9d6),
  ], true);
}
function pineTree() {
  // Чередуем длину и высоту лап вдоль нижней кромки, сохраняя число граней.
  const tier = (r, h, y, turn, tint, sway) => {
    const g = new THREE.ConeGeometry(r, h, 8, 1), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i);
      if (x*x + z*z < 0.01) continue;
      const k = Math.cos(4 * Math.atan2(z, x));
      p.setXYZ(i, x * (1 + k*0.1), p.getY(i) + k*0.19 + z*0.09, z * (1 + k*0.1));
    }
    return part(g, tint, { stone: 4, sway, round: new THREE.Vector3(0, y - h*0.46, 0), m: T(0,y,0, 1,1,1,turn) });
  };
  return merge([
    branch([0,-0.28,0], [0,2.2,0], 0.33, 0.16, 6),
    tier(1.72,3.16,2.94, 0,0xd9ecd2,0.6),
    tier(1.44,2.84,4.19, 0.61,0xe9f5dc,0.8),
    tier(1.02,2.45,5.49, 1.02,0xffffff,1),
  ], true);
}
function giantShroom() {
  const cap = new THREE.SphereGeometry(1, 10, 4, 0, TAU, 0, Math.PI * 0.5);
  const spots = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + 0.3, r = 0.95 + (i % 2) * 0.45;
    spots.push(part(new THREE.SphereGeometry(0.2, 5, 3), 0xdffcff,
      { glow: 1, m: T(Math.cos(a) * r, 3.42 + (i % 2 ? -0.22 : 0.08), Math.sin(a) * r, 1, 0.5, 1) }));
  }
  return merge([
    part(new THREE.CylinderGeometry(0.22, 0.42, 3.1, 7, 1, true), 0xe7e0d2, { m: T(0, 1.55, 0) }),
    part(cap, 0xffffff, { round: new THREE.Vector3(0, 2.6, 0), m: T(0, 3.0, 0, 2.1, 1.0, 2.1) }),
    part(new THREE.CircleGeometry(2.05, 12), 0xbfeee6, { glow: 0.55, m: new THREE.Matrix4().makeRotationX(Math.PI / 2).setPosition(0, 3.02, 0) }),
    ...spots,
  ]);
}
function bushGeo() {
  const parts = [
    foliage(-0.06,0.54,0, 0.89,0.75,0.84, 0.3,0xfffbdc,0.6),
    foliage(0.65,0.39,0.14, 0.64,0.59,0.63, 1.2,0xe6f4d6,0.6),
    foliage(-0.62,0.33,-0.23, 0.67,0.54,0.69, 2.1,0xdcefd0,0.6),
    foliage(-0.31,0.27,0.52, 0.63,0.55,0.43, 0.6,0xbeddc0,0.6),
  ];
  // Веер молодых листьев по контуру. Две грани на лист, без альфа-карт.
  const leaf = new THREE.BufferGeometry();
  leaf.setAttribute('position', new THREE.Float32BufferAttribute([
    0,0,0, -0.09,0.16,0.12, 0,0.25,0.37, 0.09,0.16,0.12,
  ], 3));
  leaf.setIndex([0,1,2, 0,2,3]);
  for (const [x,y,z,turn] of [[-0.15,0.98,0.08,0], [0.74,0.74,0.18,1.3], [-0.73,0.59,-0.36,4], [-0.38,0.57,0.61,5.6], [0.2,0.76,-0.44,2.7]]) {
    for (const i of [-1,0,1]) {
      const m = T(x,y,z, 1,i ? 0.8 : 1.4,1, turn + i * 0.86);
      parts.push(part(leaf, i ? 0xeaf0b4 : 0xfffccd, { stone: 2, sway: 0.6, m }));
    }
  }
  return merge(parts);
}
// Один раз при создании модели ставим гроздья на поверхность куста.
function berryGeo(bush) {
  const parts = [], g = new THREE.IcosahedronGeometry(0.1, 0);
  const cols = [0x5355ec, 0x8752da, 0x353cba], p = bush.attributes.position;
  const ray = new THREE.Ray(new THREE.Vector3(0,0.5,0)), hit = new THREE.Vector3();
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < 6; i++) {
    const angle = i * TAU / 6 + 0.4, x = Math.cos(angle), z = Math.sin(angle);
    ray.direction.set(x, 0.23 + (i % 3) * 0.28, z).normalize();
    let d = 0;
    for (let j = 0; j < p.count; j += 3) {
      if (ray.intersectTriangle(a.fromBufferAttribute(p,j), b.fromBufferAttribute(p,j+1), c.fromBufferAttribute(p,j+2), false, hit)) {
        d = Math.max(d, hit.distanceTo(ray.origin));
      }
    }
    ray.at(d + 0.025, hit);
    for (let k = 0; k < 3; k++) {
      const offset = (k - 1) * 0.087;
      const pos = new THREE.Vector3(hit.x - z * offset, hit.y + (k === 1 ? -0.084 : 0.05), hit.z + x * offset);
      parts.push(part(g, cols[(i + k) % 3], { sway: 0.6, glow: 0.24, round: pos, m: T(pos.x,pos.y,pos.z) }));
    }
  }
  return merge(parts);
}
// Добываемые камни — нейтрально-серые, как на иконке «Камень» (раньше у озера и в глубине были синие)
export function stoneTint(c) {
  const l = c.r * 0.3 + c.g * 0.59 + c.b * 0.11;
  return c.setRGB(l * 1.02, l, l * 0.98);   // нейтральный серый, без синевы и рыжины
}
function rockGeo() {
  const g = new THREE.IcosahedronGeometry(1, 1);
  const P = g.attributes.position;
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i);
    const k = 1 + fbm(x * 1.3 + 5, z * 1.3 + y * 1.7, 2) * 0.55;
    P.setXYZ(i, x * k, Math.max(-0.25, y * k * 0.72), z * k);
  }
  return merge([part(g, 0xffffff, { stone: 1.2 })]);
}
function crystalGeo() {
  const s = new THREE.OctahedronGeometry(1, 0);
  return merge([
    part(s, 0xffffff, { glow: 0.85, m: T(0, 0.8, 0, 0.3, 1.0, 0.3) }),
    part(s, 0xe8fbff, { glow: 0.85, m: T(0.3, 0.45, 0.1, 0.2, 0.6, 0.2, 0, -0.5) }),
    part(s, 0xe8fbff, { glow: 0.85, m: T(-0.22, 0.38, -0.2, 0.16, 0.5, 0.16, 0, 0.45) }),
  ]);
}
function smallShroom() {
  return merge([
    part(new THREE.CylinderGeometry(0.05, 0.07, 0.3, 5, 1, true), 0xf2ecdf, { m: T(0, 0.15, 0) }),
    part(new THREE.SphereGeometry(0.2, 6, 3, 0, TAU, 0, Math.PI * 0.5), 0xffffff, { glow: 0.7, m: T(0, 0.27, 0, 1, 0.8, 1) }),
  ]);
}

// ---------- расстановка ----------
export const FLORA_CELLS = [];
// Дальность растительности: клетки дальше dist от камеры скрываем (проверка раз в 10 кадров)
let floraTick = 0;
export function updateFloraDist(cx, cz, dist) {
  if ((floraTick++ % 10) !== 0) return;
  for (const c of FLORA_CELLS) c.im.visible = Math.hypot(c.x - cx, c.z - cz) - c.r < dist;
}

// Площадка зала гильдии (guild.js LOT) в мире: дом стоит на месте палатки лагеря (camp.js), входом к костру
function inGuildLot(spawn, x, z, pad) {
  const a = -2.2, sx = spawn.x + 8.7 - Math.sin(a) * 1.3, sz = spawn.z - 3.5 - Math.cos(a) * 1.3;
  const ex = x - sx, ez = z - sz, lx = ex * Math.cos(a) - ez * Math.sin(a), lz = ex * Math.sin(a) + ez * Math.cos(a);
  return lx > LOT.x0 - pad && lx < LOT.x1 + pad && lz > LOT.z0 - pad && lz < LOT.z1 + pad;
}

export function buildFlora(scene) {
  const rnd = mulberry32(SEED + 7);
  const material = propMaterial();
  const colliders = [];   // круги для столкновений
  const blobs = [];       // пятна тени для запекания
  const n = new THREE.Vector3();
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();

  const trees = [], boulders = [], berryBushes = [];
  const lists = { leaf: [], pine: [], shroom: [], rock: [], crystal: [], small: [], bush: [] };
  const spawn = { x: W.R + 10, z: 8 };
  const taken = [];
  const free = (x, z, rad) => {
    for (const t of taken) if (Math.hypot(t.x - x, t.z - z) < t.r + rad) return false;
    return true;
  };

  function scatter(count, rMin, rMax, fn, tries = 30) {
    let placed = 0;
    for (let i = 0; i < count * tries && placed < count; i++) {
      const a = rnd() * TAU;
      const r = Math.sqrt(rMin * rMin + rnd() * (rMax * rMax - rMin * rMin));
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      const y = heightAt(x, z);
      normalAt(x, z, n, 0.8);
      if (streamAt(x, z) > 0.01 || pathAt(x, z) > 0.05) continue;
      if (POOLS.some((p) => Math.hypot(x - p.x, z - p.z) < p.rad + (p.src ? 5 : 1.6))) continue;
      if (waterAt(x, z) > -1e8) continue;
      if (blockedByStone(x, z, 0.8)) continue; // не на плитах и столбах руин
      if (r < 72 && PILLARS.some((p) => Math.hypot(x - p.x, z - p.z) < p.w + 1.8)) continue; // не под столбами паркура
      if (Math.hypot(x - spawn.x, z - spawn.z) < 9) continue;
      if (Math.hypot(x - spawn.x - 9.5, z - spawn.z + 3) < 8) continue; // место под дом в лагере
      if (inGuildLot(spawn, x, z, 1.2)) continue; // и под зал гильдии
      if (fn(x, y, z, n.y, r)) placed++;
    }
  }
  // В глубине поле глыб и столбы стоят поверх земли: ни гриб, ни кристалл не должен оказаться внутри камня
  // (проверяем ножку по высоте, а у гигантского гриба — ещё и края шляпки)
  const inRock = (x, y, z, h, r) => {
    for (let k = 0.3; k <= h; k += 0.7) if (solidAt(x, y + k, z, 0, true)) return true;
    if (r > 0) for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; if (solidAt(x + Math.cos(a) * r, y + h, z + Math.sin(a) * r, 0, true)) return true; }
    return false;
  };
  // высота и ширина кроны/шляпки по виду: рядом с водопадом и стоком по дну их не ставим
  const BULK = { leaf: [3.2, 7], pine: [2.4, 8], shroom: [2.2, 4], rock: [1.2, 1.5], crystal: [1.0, 2.2], small: [0.6, 0.8], bush: [1.4, 1.6] };
  const add = (list, x, y, z, s, color, rot = rnd() * TAU, tilt = 0) => {
    const key = Object.keys(lists).find((k) => lists[k] === list), bk = BULK[key];
    if (bk && waterNear(x, y, z, bk[0] * s, bk[1] * s)) return false;
    if (y < -9 && inRock(x, y, z, list === lists.shroom ? 3.4 * s : 1.2 * s, list === lists.shroom ? 1.7 * s : 0)) return false;
    // кристаллы и грибы теперь живут в глубине и добываются (deep.js); вызовы оставлены,
    // чтобы случайная расстановка остального мира (деревья, камни) не сдвинулась
    if (list === lists.crystal || list === lists.small || list === lists.shroom) return false;
    // с площадки «Подъёмника» куст или камень сдвигаем к её краю: порядок остальных не меняется
    const lx = x - LIFT.X, lz = z - LIFT.Z, lr = Math.hypot(lx, lz), edge = LIFT.RP + 1.6;
    if (lr < edge) { x = LIFT.X + lx / (lr || 1) * edge; z = LIFT.Z + lz / (lr || 1) * edge; y += heightAt(x, z) - heightAt(LIFT.X + lx, LIFT.Z + lz); }
    list.push({ x, y, z, s, color, rot, tilt });
    return true;
  };
  // круг столкновения — только у того, что действительно посажено, и только на своей высоте:
  // иначе невидимая стена там, где дерево пропущено (у воды, в скале), и на уровнях выше/ниже него
  const col3 = (ok, x, y, z, r, h) => { if (ok) colliders.push({ x, z, r, y0: y - 0.6, y1: y + h }); };

  // ---- камни у водопадов ----
  // Не ряды и не кольцо, а естественные группы: у воды лежит одна крупная глыба, рядом две-три
  // поменьше (полузарытые, под разными углами), группы стоят на разном удалении от воды.
  const grey = (g, warm = 1) => col.setRGB(g * (1 + 0.06 * warm), g * 1.01, g * (1 - 0.04 * warm)).getHex();
  const stone = (x, z, o) => {
    const n0 = lists.rock.length;
    add(lists.rock, x, heightAt(x, z) - (o.sink ?? 0.15), z, o.s, grey(o.g ?? 0.54, o.warm ?? 0), o.rot ?? 0, o.tilt ?? 0);
    if (lists.rock.length === n0) return;
    Object.assign(lists.rock[lists.rock.length - 1], { sy: o.sy ?? 0.8, sz: o.sz ?? 1 });
    taken.push({ x, z, r: o.s });
    if (o.s > 0.8) blobs.push({ x, z, r: o.s * 1.5, h: o.s * 0.5 });
  };
  const okSpot = (x, z, lvl) => streamAt(x, z) < 0.05 && waterAt(x, z) < -1e8 && heightAt(x, z) < lvl + 1.4 && heightAt(x, z) > lvl - 0.6;
  const group = (x, z, big, lvl) => {
    if (!okSpot(x, z, lvl)) return;
    const n = 2 + (rnd() * 3 | 0), a0 = rnd() * TAU;
    for (let k = 0; k < n; k++) {
      const a = a0 + k * (1.7 + rnd()), d = k ? big * (0.85 + rnd() * 0.9) : 0;
      const px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
      if (k && !okSpot(px, pz, lvl)) continue;
      const sz = k ? big * (0.28 + rnd() * 0.38) : big;
      stone(px, pz, { s: sz, sy: 0.62 + rnd() * 0.34, sz: 0.85 + rnd() * 0.3, rot: rnd() * TAU, tilt: rnd() * 0.32, g: 0.46 + rnd() * 0.14, sink: 0.1 + rnd() * 0.25 });
    }
  };
  for (const p of POOLS) {
    if (p.src) {
      const s = p.s, at = (a, l) => { const r = W.SRC_R + a, th = s.tw + l / r; return [Math.cos(th) * r, Math.sin(th) * r]; };
      // берега заводи: слева и справа, дальше от воды — ближе к лугу
      for (const side of [-1, 1]) for (let k = 0; k < 4; k++) {
        const [x, z] = at(s.pc - 4 - k * 4.5 - rnd() * 2.5, side * (10 + rnd() * 6 + k * 1.2));
        group(x, z, 0.5 + rnd() * 0.35, p.level);
      }
      // и пара у самой стены, по бокам от водопада
      for (const side of [-1, 1]) { const [x, z] = at(s.pc - 0.5 + rnd() * 2, side * (7.5 + rnd() * 1.5)); group(x, z, 0.5 + rnd() * 0.3, p.level); }
      continue;
    }
    // чаша на первом кольце: u — вниз по течению от центра чаши, v — поперёк
    const at = (u, v) => [p.x + p.dx * u - p.dz * v, p.z + p.dz * u + p.dx * v];
    for (const side of [-1, 1]) for (let k = 0; k < 3; k++) {
      const [x, z] = at(-1 + k * 3 + rnd() * 2, side * (6.8 + rnd() * 3.2 + k * 0.8));
      group(x, z, 0.5 + rnd() * 0.3, p.level);
    }
    for (const side of [-1, 1]) {
      const x = -p.dx * p.rTop + p.dz * side * 3.3, z = -p.dz * p.rTop - p.dx * side * 3.3;
      add(lists.rock, x, heightAt(x, z) - 0.2, z, 0.8, 0x8f8a82, rnd() * TAU, 0.2);
      taken.push({ x, z, r: 0.8 });
    }
  }
  // родник в верховье ущелья: вода выходит из-под камней
  for (const s of SOURCES) {
    for (const [da, l, sc] of [[1.4, 0, 0.9], [0.4, -2.2, 0.7], [0.6, 2.4, 0.8], [-1.2, -2.7, 0.55], [2.8, 1.2, 0.7]]) {
      const a = SRC.GORGE + da, r = W.SRC_R + a, th = s.tw + l / r, x = Math.cos(th) * r, z = Math.sin(th) * r;
      const g = 0.46 + rnd() * 0.1;
      add(lists.rock, x, heightAt(x, z) - 0.25, z, sc, col.setRGB(g * 0.95, g, g * 0.92).getHex(), rnd() * TAU, rnd() * 0.3);
      taken.push({ x, z, r: sc });
    }
  }
  // кусты: много, по лугу и кольцу
  scatter(230, W.PIT + 3, W.MEADOW - 10, (x, y, z, ny) => {
    if (ny < 0.9 || !free(x, z, 1.2)) return false;
    const deep = y < -9;
    col.setHSL(deep ? 0.44 + rnd() * 0.05 : 0.26 + rnd() * 0.09, 0.5, 0.36 + rnd() * 0.1);
    add(lists.bush, x, y - 0.05, z, 0.7 + rnd() * 0.9, col.getHex());
    return true;
  });

  // лиственные деревья: луг и верхние уступы, растут рощами
  scatter(300, W.HOLE + 4, W.MEADOW + 8, (x, y, z, ny) => {
    if (ny < 0.93 || y < -34) return false;
    if (fbm(x * 0.02 + 3, z * 0.02, 2) < -0.08 && y > -2) return false;
    if (!free(x, z, 2.6)) return false;
    const s = (y < -2 ? 0.75 : 0.95) + rnd() * 0.6;
    const hue = 0.25 + rnd() * 0.09, deep = y < -9;
    col.setHSL(deep ? 0.42 + rnd() * 0.05 : hue, 0.45, 0.29 + rnd() * 0.07);
    // осенние деревья для пятен цвета
    if (!deep && rnd() < 0.09) col.setHSL(0.06 + rnd() * 0.04, 0.6, 0.42);
    col3(add(lists.leaf, x, y - 0.1, z, s, col.getHex()), x, y, z, 0.42 * s, 4.5 * s);
    taken.push({ x, z, r: 2.2 });
    blobs.push({ x, z, r: 3.3 * s, h: 3.2 * s });
    return true;
  });
  // сосны: ближе к горам
  scatter(170, W.MEADOW - 60, W.MEADOW + 55, (x, y, z, ny) => {
    if (ny < 0.86 || !free(x, z, 2.2)) return false;
    const s = 0.9 + rnd() * 0.8;
    col.setHSL(0.36 + rnd() * 0.05, 0.42, 0.27 + rnd() * 0.07);
    col3(add(lists.pine, x, y - 0.1, z, s, col.getHex()), x, y, z, 0.36 * s, 6 * s);
    taken.push({ x, z, r: 1.8 });
    blobs.push({ x, z, r: 2.4 * s, h: 3.5 * s });
    return true;
  });
  // гигантские светящиеся грибы на глубоких уступах
  scatter(14, W.PIT + 3, W.R - 6, (x, y, z, ny) => {
    if (ny < 0.93 || y > -11.5 || !free(x, z, 2.8)) return false;
    const s = 0.7 + rnd() * 0.9;
    col.setHSL(y < -66 ? 0.74 + rnd() * 0.08 : 0.47 + rnd() * 0.07, 0.6, 0.55);
    add(lists.shroom, x, y - 0.1, z, s, col.getHex());
    taken.push({ x, z, r: 2.4 });
    return true;
  });
  // камушки, которые можно подобрать: на лугу и у края, по одному-два на полянку
  const pebbles = [];
  scatter(90, W.R + 3, W.MEADOW - 15, (x, y, z, ny) => {
    if (ny < 0.9 || !free(x, z, 0.8)) return false;
    pebbles.push({ x, y, z, s: 0.3 + rnd() * 0.12, rot: rnd() * TAU });
    return true;
  });
  // камни: везде, особенно у края
  // Только мелкие камни (крупные теперь на дне шахты). Все камни в игре добываются киркой.
  scatter(110, W.PIT + 2, W.MEADOW + 40, (x, y, z, ny, r) => {
    if (ny < 0.8) return false;
    const s = 0.35 + rnd() * 0.45;
    if (!free(x, z, s + 0.6)) return false;
    if (r > W.R + 30 && r < W.MEADOW - 30 && rnd() < 0.5) return false;
    const g = 0.5 + rnd() * 0.16;
    if (y < -30) col.setRGB(g * 0.7, g * 0.74, g * 0.9); else col.setRGB(g * 1.0, g * 0.92, g * 0.82);
    add(lists.rock, x, y, z, s, col.getHex(), rnd() * TAU, rnd() * 0.5);
    if (s > 0.8) { taken.push({ x, z, r: s }); blobs.push({ x, z, r: s * 1.5, h: s * 0.5 }); }
    return true;
  });
  // одинокие деревья на островках
  for (const st of STACKS) {
    for (let i = 0; i < st.trees; i++) {
      const a = rnd() * TAU, rr = st.w * (i === 0 ? 0.15 : 0.35 + rnd() * 0.3);
      const x = st.x + Math.cos(a) * rr, z = st.z + Math.sin(a) * rr, s = 0.9 + rnd() * 0.7;
      const pine = rnd() < 0.65;
      col.setHSL(pine ? 0.37 + rnd() * 0.05 : 0.30 + rnd() * 0.06, 0.45, 0.25 + rnd() * 0.06);
      add(pine ? lists.pine : lists.leaf, x, st.top + 0.2, z, s, col.getHex());
    }
  }
  // одинокие сосны на нижнем уступе
  scatter(14, W.PIT + 4, W.HOLE - 4, (x, y, z, ny) => {
    if (ny < 0.9 || y > -40 || !free(x, z, 3)) return false;
    col.setHSL(0.40 + rnd() * 0.05, 0.4, 0.22 + rnd() * 0.05);
    col3(add(lists.pine, x, y - 0.1, z, 0.8 + rnd() * 0.7, col.getHex()), x, y, z, 0.35, 9);
    taken.push({ x, z, r: 2 });
    return true;
  });
  // кристаллы: глубина
  scatter(40, W.PIT + 1, W.R - 4, (x, y, z, ny) => {
    if (y > -10 || ny < 0.5 || !free(x, z, 1)) return false;
    col.setHSL(y < -70 ? 0.83 + rnd() * 0.06 : 0.5 + rnd() * 0.05, 0.75, 0.66);
    add(lists.crystal, x, y - 0.05, z, 0.6 + rnd() * 1.1, col.getHex(), rnd() * TAU, (rnd() - 0.5) * 0.5);
    return true;
  });
  // мелкие светящиеся грибочки
  scatter(110, W.PIT + 1, W.R - 4, (x, y, z, ny) => {
    if (y > -9 || ny < 0.9) return false;
    col.setHSL(y < -66 ? 0.8 : 0.48 + rnd() * 0.08, 0.7, 0.68);
    add(lists.small, x, y, z, 0.7 + rnd() * 1.4, col.getHex());
    return true;
  });

  // сосны и кусты на скальных полках гор: рощицами, а не поодиночке
  // (в конце списка, чтобы расстановка остального мира не сдвинулась)
  scatter(150, W.MEADOW + 22, W.OUTER - 22, (x, y, z, ny) => {
    if (ny < 0.88 || y < 16 || y > 92 || !free(x, z, 2.0)) return false;
    if (fbm(x * 0.035 + 8, z * 0.035 - 3, 2) < -0.05) return false;
    const s = 0.8 + rnd() * 0.9;
    col.setHSL(0.35 + rnd() * 0.06, 0.4, 0.24 + rnd() * 0.07);
    col3(add(lists.pine, x, y - 0.15, z, s, col.getHex()), x, y, z, 0.36 * s, 6 * s);
    taken.push({ x, z, r: 1.6 });
    return true;
  });
  scatter(90, W.MEADOW + 15, W.OUTER - 30, (x, y, z, ny) => {
    if (ny < 0.86 || y < 12 || y > 85 || !free(x, z, 1.2)) return false;
    col.setHSL(0.24 + rnd() * 0.08, 0.42, 0.33 + rnd() * 0.08);
    add(lists.bush, x, y - 0.05, z, 0.7 + rnd() * 0.8, col.getHex());
    return true;
  });

  // ---- дно шахты: берег озера ----
  // Много крупных камней (добываемых киркой), кристаллы и светящиеся грибы: голубое сияние в темноте
  const floorOk = (y, ny) => ny > 0.8 && y < -135;
  scatter(130, 30, W.PIT - 2.5, (x, y, z, ny) => {
    if (!floorOk(y, ny)) return false;
    const s = 0.7 + Math.pow(rnd(), 1.6) * 2.4;
    if (!free(x, z, s + 0.4)) return false;
    const g = 0.42 + rnd() * 0.16;
    add(lists.rock, x, y, z, s, col.setRGB(g * 0.72, g * 0.78, g * 0.92).getHex(), rnd() * TAU, rnd() * 0.4);
    taken.push({ x, z, r: s });
    return true;
  });
  scatter(60, 30, W.PIT - 2, (x, y, z, ny) => {
    if (!floorOk(y, ny) || !free(x, z, 1.2)) return false;
    add(lists.crystal, x, y - 0.05, z, 0.8 + rnd() * 1.6, col.setHSL(0.48 + rnd() * 0.12, 0.75, 0.66).getHex(), rnd() * TAU, (rnd() - 0.5) * 0.5);
    taken.push({ x, z, r: 0.9 });
    return true;
  });
  scatter(110, 30, W.PIT - 2, (x, y, z, ny) => {
    if (!floorOk(y, ny)) return false;
    add(lists.small, x, y, z, 0.7 + rnd() * 1.4, col.setHSL(0.45 + rnd() * 0.15, 0.7, 0.68).getHex());
    return true;
  });
  scatter(8, 30, W.PIT - 3, (x, y, z, ny) => {
    if (!floorOk(y, ny) || !free(x, z, 2.8)) return false;
    const s = 0.8 + rnd() * 0.9;
    add(lists.shroom, x, y - 0.1, z, s, col.setHSL(0.47 + rnd() * 0.1, 0.6, 0.55).getHex());
    taken.push({ x, z, r: 2.4 });
    return true;
  });

  const geos = {
    leaf: leafTree(), pine: pineTree(), shroom: giantShroom(),
    rock: rockGeo(), crystal: crystalGeo(), small: smallShroom(), bush: bushGeo(),
  };
  // Растительность — «чанками»: каждый вид в каждой клетке 96×96 м — свой набор экземпляров.
  // Клетки вне кадра не рисуются, дальше выбранной дальности — тоже (настройка «Растительность»).
  const CELLS = 96;
  for (const key in lists) {
   const byCell = new Map();
   // мелочь (мало треугольников всего) — одним набором на весь мир: лишние вызовы отрисовки дороже её
   const gt = geos[key].index ? geos[key].index.count / 3 : geos[key].attributes.position.count / 3, split = gt * lists[key].length > 20000;
   for (const t of lists[key]) { const k = split ? Math.floor(t.x / CELLS) + ',' + Math.floor(t.z / CELLS) : 'all'; (byCell.get(k) || byCell.set(k, []).get(k)).push(t); }
   for (const L of byCell.values()) {
    const im = new THREE.InstancedMesh(geos[key], material, L.length);
    L.forEach((t, i) => {
      dummy.position.set(t.x, t.y, t.z);
      dummy.rotation.set(t.tilt, t.rot, t.tilt * 0.6);
      dummy.scale.setScalar(t.s);
      if (key === 'rock') {
        if (t.sy) dummy.scale.set(t.s, t.s * t.sy, t.s * t.sz);
        else dummy.scale.set(t.s, t.s * (0.7 + (i % 5) * 0.1), t.s * (0.8 + (i % 3) * 0.15));
      }
      dummy.updateMatrix();
      if (t.top !== undefined) {
        // камень с заданной высотой верха: меряем готовую модель и ставим её верх ровно на top
        let hi = -1e9;
        const P = geos.rock.attributes.position;
        for (let v = 0; v < P.count; v++) hi = Math.max(hi, _v.fromBufferAttribute(P, v).applyMatrix4(dummy.matrix).y);
        dummy.position.y += t.top - hi;
        dummy.updateMatrix();
      }
      // ягодные кусты: не на каждом, и выбор одинаковый у всех игроков (по месту куста)
      if (key === 'bush' && idRand(objId('bush', t.x, t.z)) < RULES.bush.share) berryBushes.push({ x: t.x, y: t.y, z: t.z, s: t.s, m: dummy.matrix.clone() });
      if (key === 'rock') {
        const solid = rockSolid(geos.rock, dummy.matrix, t);
        // крупные валуны луга и уступов можно разбить киркой (камни паркура и берега — нет)
        if (solid) boulders.push({ mesh: im, i, x: t.x, y: t.y, z: t.z, s: t.s, m: dummy.matrix.clone(), solid });
      }
      im.setMatrixAt(i, dummy.matrix);
      im.setColorAt(i, key === 'rock' ? stoneTint(col.setHex(t.color)) : col.setHex(t.color));
    });
    im.instanceMatrix.needsUpdate = true;
    // деревья можно рубить: запоминаем, где какое стоит и какой у него ствол-препятствие
    if (key === 'leaf' || key === 'pine') L.forEach((t, i) => trees.push({ mesh: im, i, x: t.x, y: t.y, z: t.z, s: t.s, rot: t.rot,
      col: colliders.find((c) => c.x === t.x && c.z === t.z) || null }));
    im.computeBoundingSphere();
    if (!split) im.frustumCulled = false;
    im.boundingSphere.radius += 6;              // запас на качание крон и падение срубленного дерева
    im.matrixAutoUpdate = false;
    scene.add(im);
    if (split) FLORA_CELLS.push({ im, x: im.boundingSphere.center.x, z: im.boundingSphere.center.z, r: im.boundingSphere.radius });
   }
  }
  // хлопок: последним, чтобы не сдвинуть всё, что уже растёт
  const cotton = [];
  scatter(COTTON.meadow, W.PIT + 4, W.MEADOW - 8, (x, y, z, ny) => {
    if (ny < 0.92 || y < -3 || !free(x, z, 1) || lists.bush.some((b) => Math.hypot(b.x - x, b.z - z) < 1.6 + b.s)) return false;
    if (cotton.some((c) => Math.hypot(c.x - x, c.z - z) < COTTON.apart)) return false;
    cotton.push({ x, y, z, s: 0.95 + rnd() * 0.35, rot: rnd() * TAU });
    return true;
  });

  return { cotton, colliders, blobs, spawn, trees, pebbles, boulders, rockGeo: geos.rock, geos, berryBushes, berryGeo: berryGeo(geos.bush) };
}

// Валун становится твёрдым: верх его настоящей модели запекается в карту высот
const _v = new THREE.Vector3();
export const NO_TRIS = new Float32Array(0);
export function rockSolid(geo, m, t) {
  if (t.s < 0.3) return null;
  const P = geo.attributes.position, tris = new Float32Array(P.count * 3);
  for (let i = 0; i < P.count; i++) {
    _v.fromBufferAttribute(P, i).applyMatrix4(m);
    tris[i * 3] = _v.x; tris[i * 3 + 1] = _v.y; tris[i * 3 + 2] = _v.z;
  }
  // Всё тело камня (full), а не только верх: опора — от его низа до верха в каждой клетке.
  // Раньше низ был «бесконечным»: камень у края уступа давал невидимую стену до самого дна под собой.
  return addMeshTop(NO_TRIS, Math.min(0.3, t.s * 0.15), { soft: t.s < 1.0, hang: !!t.hang, full: tris });
}

// ---------- трава и цветы: «ковёр», который ездит за игроком ----------
// Травинки живут в квадрате со стороной S и заворачиваются по модулю вокруг
// игрока, поэтому их число не зависит от размера мира. Высоту берут из текстуры.
const GRASS_VS = /* glsl */ `
  uniform sampler2D uHmap; uniform vec3 uCenter, uPlayer, uLift; uniform float uS;
  #ifdef VALLEY
    uniform sampler2D uVmap; uniform vec4 uVG; uniform vec3 uVTint; // долина у луча: центр x, z, полуширина карты, уровень пола
  #endif
  attribute vec4 aOff;
  varying vec3 vW; varying vec3 vC; varying float vSh;
  const float GRASS_H = 0.68;
  void main(){
    vec2 base = aOff.xy + uS * floor((uCenter.xz - aOff.xy)/uS + 0.5);
    float dist = distance(base, uCenter.xz);
    if (distance(base, uLift.xy) < uLift.z) dist = uS;   // на площадках «Подъёмника» трава не растёт
    // за краем ковра (почти четверть травинок) — сразу выходим, без выборок из текстур:
    // на телефонах выборка текстуры в вершинном шейдере дорогая
    if (dist > uS*0.5) { gl_Position = vec4(0.0, 0.0, -2.0, 1.0); vW = vec3(0.0); vC = vec3(0.0); vSh = 0.0; return; }
    float fade = smoothstep(uS*0.5, uS*0.30, dist);
    #ifdef VALLEY
      vec2 hm = texture2D(uVmap, (base - uVG.xy)/(2.0*uVG.z)+0.5).rg;
      hm.r += uVG.w;
      float k = hm.g * fade;
    #else
      vec2 hm = texture2D(uHmap, base/(2.0*uExt)+0.5).rg;
      float e = max(abs(base.x), abs(base.y));
      float k = hm.g * fade * step(e, uExt-1.0);
    #endif
    // травинки там, где травы нет, и за кадром не считаем вовсе — это большая часть ковра
    vec4 cb = projectionMatrix * (viewMatrix * vec4(base.x, hm.r + 0.5, base.y, 1.0));
    float lim = cb.w * 1.15 + 1.5;
    if (k < 0.03 || cb.w < -1.5 || abs(cb.x) > lim || abs(cb.y) > lim) {
      gl_Position = vec4(0.0, 0.0, -2.0, 1.0);
      vW = vec3(0.0); vC = vec3(0.0); vSh = 0.0;
      return;
    }
    // У самой камеры травинка во весь рост — огромный зелёный шип на пол-экрана: такие пригибаем,
    // плавно, по настоящему расстоянию до камеры (в 3D).
    // Раньше здесь был скачок: когда камера выше 2.5 м над землёй (смотрим вниз), к множителю
    // прибавлялась единица и вся трава с цветами становилась почти вдвое выше (до ×1.8), а стоило
    // посмотреть вверх (камера опускается) — снова обычная. Теперь высота одна при любом наклоне;
    // GRASS_H — общая высота травы и цветов (была 1.35; уменьшена вдвое: трава закрывала обзор).
    k *= GRASS_H * mix(0.2, 1.0, smoothstep(0.6, 3.5, distance(vec3(base.x, hm.r + 0.3, base.y), cameraPosition)));
    float a = aOff.z * 6.2831;
    vec2 dir = vec2(cos(a), sin(a));
    float y = position.y;
    #ifdef FLOWER
      k *= step(0.5, k);
      #ifndef VALLEY
        k *= smoothstep(60.0, 40.0, -hm.r);
      #endif
      float hgt = (0.42 + 0.3*aOff.w) * k;
      vec3 p = vec3(base.x, hm.r, base.y) + vec3(position.x*dir.x - position.z*dir.y, 0.0, position.x*dir.y + position.z*dir.x) * k;
      p.y += y * hgt;
    #else
      float hgt = (0.37 + 0.46*aOff.w) * k * (0.72 + 0.5*vnoise(base*0.12));
      // Разные наклоны и ширина. Кончик уходит вдоль направления листа даже в штиль.
      float leaf = position.x * min(1.0, 3.2*k) + y*y*hgt*(0.14+0.38*aOff.w);
      vec3 p = vec3(base.x + leaf*dir.x, hm.r - 0.025, base.y + leaf*dir.y);
      p.y += y * hgt;
    #endif
    // ветер: медленные волны по полю + мелкая дрожь
    float w = sin(uTime*1.4 + base.x*0.16 + base.y*0.11) * 0.5 + sin(uTime*2.6 + base.x*0.7 - base.y*0.5) * 0.18;
    vec2 bend = vec2(0.8, 0.45) * (w*0.26 + 0.1);
    // трава раздвигается под ногами
    vec2 dp = base - uPlayer.xz;
    float dl = length(dp);
    bend += (dp / max(dl, 0.01)) * smoothstep(1.3, 0.2, dl) * step(abs(hm.r - uPlayer.y), 1.5) * 0.9;
    p.xz += bend * y * y * hgt;
    p.y -= dot(bend, bend) * y * hgt * 0.35;
    vW = p;
    #ifdef VALLEY
      vec3 g = uwGrass(base) * uVTint; // в долине — зелень как наверху, под цвет её пола
    #else
      vec3 g = grassCol(vec3(base.x, hm.r, base.y));
    #endif
    #ifdef FLOWER
      vC = mix(g*0.8, color * (0.66 + 0.46*y), step(0.62, y));
    #else
      vC = g * mix(0.78, 1.25, y) * mix(vec3(0.85,1.0,1.13),vec3(1.12,1.02,0.9),aOff.w) + vec3(0.07,0.06,-0.02)*y*y;
    #endif
    #ifdef VALLEY
      #ifdef FLOWER
        vC *= 0.68;
      #endif
      vC *= uwLight(vec3(0.0, 1.0, 0.0), vec3(base.x, hm.r, base.y), uwShade(base)); // тот же свет, что у пола под травой
      vSh = 1.0;
    #else
      vSh = shadowAt(base);
    #endif
    gl_Position = projectionMatrix * (viewMatrix * vec4(p, 1.0));
  }`;
const GRASS_FS = /* glsl */ `
  varying vec3 vW; varying vec3 vC; varying float vSh;
  void main(){
    #ifdef VALLEY
      vec3 c = vC;
    #else
      vec3 c = shade(vC, vec3(0.0,1.0,0.0), vSh);
    #endif
    gl_FragColor = vec4(applyFog(c, vW), 1.0);
  }`;

// Травинки — не «экземпляры» одной модели, а один сплошной меш: у копии из 3–5 вершин видеокарта телефона
// загружает работой лишь малую часть своих потоков (каждая копия идёт отдельной пачкой), и трава была
// самой дорогой частью кадра. Здесь вершины всех травинок лежат подряд, данные травинки (aOff и цвет)
// повторены в каждой её вершине. Густота — сколько травинок рисуем (drawRange).
function bake(shape, index, n, per) {
  const V = shape.length / 3, pos = new Float32Array(n * V * 3), idx = new Uint32Array(n * index.length);
  for (let i = 0; i < n; i++) {
    pos.set(shape, i * V * 3);
    for (let k = 0; k < index.length; k++) idx[i * index.length + k] = i * V + index[k];
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  for (const [name, src, sz] of per) {
    const a = new Float32Array(n * V * sz);
    for (let i = 0; i < n; i++) for (let v = 0; v < V; v++) for (let c = 0; c < sz; c++) a[(i * V + v) * sz + c] = src[i * sz + c];
    g.setAttribute(name, new THREE.BufferAttribute(a, sz));
  }
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.userData.per = index.length;
  return g;
}

export function buildGrass(scene, count, lite = false) {
  const S = 64;
  const rnd = mulberry32(SEED + 99);
  const out = {};

  // травинка: 5 вершин, 3 треугольника; на телефоне — один треугольник (3 вершины)
  {
    const w = 0.043;
    const shape = lite ? [-w * 1.1, 0, 0, w * 1.1, 0, 0, 0, 1, 0] : [-w, 0, 0, w, 0, 0, -w * 0.62, 0.5, 0, w * 0.62, 0.5, 0, 0, 1, 0];
    const index = lite ? [0, 1, 2] : [0, 1, 2, 1, 3, 2, 2, 3, 4];
    const off = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      // По три разнонаправленных листа в пучке, прежний общий лимит вершин.
      const root = (i - i % 3) * 4, side = i % 3 !== 0;
      off[i * 4] = side ? off[root] + (rnd()-.5)*.24 : rnd()*S;
      off[i * 4 + 1] = side ? off[root+1] + (rnd()-.5)*.24 : rnd()*S;
      off[i * 4 + 2] = side ? off[root+2] + (i % 3 + rnd()*.52)/3 : rnd();
      off[i * 4 + 3] = rnd();
    }
    const g = bake(shape, index, count, [['aOff', off, 4]]);
    const m = new THREE.Mesh(g, mat({ uniforms: { uS: { value: S }, uLift: { value: new THREE.Vector3(LIFT.X, LIFT.Z, LIFT.RP) } }, vertexShader: GRASS_VS, fragmentShader: GRASS_FS, side: THREE.DoubleSide }));
    m.frustumCulled = false;
    scene.add(m);
    out.grass = g;
    out.meshes = [m];
  }
  // Венчик чашей из пяти лепестков. Вдвое меньше цветов, столько же треугольников.
  {
    const fc = Math.floor(count / 33);
    const shape = [-0.014,0,0, 0.014,0,0, 0,0.8,0];
    const index = [0,1,2];
    for (let k=0; k<5; k++) {
      const t = k*TAU/5, start = shape.length/3;
      for (const [a,r,h] of [[t-.59,.074,.87],[t,.117,1],[t+.59,.074,.87]]) {
        shape.push(Math.cos(a)*r,h,Math.sin(a)*r);
      }
      index.push(2,start,start+1, 2,start+1,start+2);
    }
    const off = new Float32Array(fc * 4), colr = new Float32Array(fc * 3);
    const pal = [0xff5a4d, 0xffd84a, 0xffffff, 0xff8fc0, 0x8fb4ff, 0xff7a2e];
    const c = new THREE.Color();
    for (let i = 0; i < fc; i++) {
      // цветы растут пятнами-полянками
      const cx = rnd() * S, cy = rnd() * S;
      off[i * 4] = cx; off[i * 4 + 1] = cy; off[i * 4 + 2] = rnd(); off[i * 4 + 3] = rnd();
      c.setHex(pal[(fbm(cx * 0.09, cy * 0.09, 1) * 3 + 3 + rnd() * 1.2) % pal.length | 0]);
      colr[i * 3] = c.r; colr[i * 3 + 1] = c.g; colr[i * 3 + 2] = c.b;
    }
    const g = bake(shape, index, fc, [['aOff', off, 4], ['color', colr, 3]]);
    const m = new THREE.Mesh(g, mat({
      uniforms: { uS: { value: S }, uLift: { value: new THREE.Vector3(LIFT.X, LIFT.Z, LIFT.RP) } }, defines: { FLOWER: 1 }, vertexColors: true,
      vertexShader: GRASS_VS, fragmentShader: GRASS_FS, side: THREE.DoubleSide,
    }));
    m.frustumCulled = false;
    scene.add(m);
    out.flowers = g;
    out.meshes.push(m);
  }
  // Тот же ковёр травы и цветов в долине у луча: те же травинки (общая геометрия — густота меняется сразу у обоих),
  // но высота и где расти — из карты пола долины (underworld.js valleyGrassMap). Слой — только долины.
  out.addValley = (scene2, tex, g4, layer) => {
    const uni = { uS: { value: S }, uLift: { value: new THREE.Vector3(LIFT.X, LIFT.Z, LIFT.RB) }, uVmap: { value: tex }, uVG: { value: new THREE.Vector4(...g4) }, uVTint: { value: new THREE.Vector3(1.0, 1.0, 1.0) } };
    out.valley = out.meshes.map((src) => {
      const flower = src.material.defines && src.material.defines.FLOWER;
      const m = new THREE.Mesh(src.geometry, mat({
        uniforms: uni, defines: flower ? { FLOWER: 1, VALLEY: 1 } : { VALLEY: 1 }, vertexColors: !!flower,
        vertexShader: GRASS_VS, fragmentShader: GRASS_FS, side: THREE.DoubleSide,
      }));
      m.frustumCulled = false; m.layers.set(layer); m.visible = false;
      scene2.add(m);
      return m;
    });
    out.valleyTint = uni.uVTint.value;
  };
  out.showValley = (on) => { if (out.valley) for (const m of out.valley) m.visible = on; };
  out.setDensity = (k) => {
    out.grass.setDrawRange(0, Math.floor(count * k) * out.grass.userData.per);
  };
  return out;
}
