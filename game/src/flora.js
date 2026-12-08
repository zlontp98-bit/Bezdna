import * as THREE from '../vendor/three.min.js';
import { LOT } from './guild.js';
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

export function merge(parts) {
  let n = 0;
  for (const p of parts) n += p.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3);
  const col = new Float32Array(n * 3), fx = new Float32Array(n * 3);
  let o = 0;
  for (const p of parts) {
    const c = p.attributes.position.count;
    pos.set(p.attributes.position.array, o * 3);
    nor.set(p.attributes.normal.array, o * 3);
    col.set(p.attributes.color.array, o * 3);
    fx.set(p.attributes.aFx.array, o * 3);
    o += c;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aFx', new THREE.BufferAttribute(fx, 3));
  return g;
}

export const T = (x, y, z, sx = 1, sy = sx, sz = sx, ry = 0, rz = 0) =>
  new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, rz)),
    new THREE.Vector3(sx, sy, sz));

// Один материал на деревья, камни, грибы, кристаллы и персонажа
let _prop;
export function propMaterial() {
  if (_prop) return _prop;
  _prop = mat({
    vertexColors: true,
    vertexShader: /* glsl */ `
      attribute vec3 aFx;
      varying vec3 vW; varying vec3 vN; varying vec3 vC; varying float vSh; varying float vGlow; varying float vStone; varying vec3 vL; varying float vProp;
      varying vec3 vLN; varying vec2 vUv;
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
        vUv = uv;   // есть только у готовых моделей (медная руда, вариант Б)
        vSh = shadowAt3(vec3(o.x + uSun.x*2.5, o.y + 1.0, o.z + uSun.z*2.5));
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vW; varying vec3 vN; varying vec3 vC; varying float vSh; varying float vGlow; varying float vStone; varying vec3 vL; varying float vProp;
      varying vec3 vLN; varying vec2 vUv;
      uniform sampler2D uStoneA, uStoneB, uCopperA, uCopperB, uCopperM;
      void main(){
        // Гриб, крона или куст вплотную к камере тают «в сеточку»: камера проходит сквозь них,
        // а не застревает внутри шляпки и не закрывает героя
        float cd = distance(vW, cameraPosition);
        // Камни (vStone = 1) не тают вовсе: они твёрдые, камера их и так не пускает внутрь, а вплотную
        // (от первого лица, у стены) рассыпались в «матрицу» из точек: вплотную (от первого лица, у стены) они рассыпались в «матрицу» из точек
        // Стволы деревьев (vStone 2.5…3.5) тоже не тают: они твёрдые, камера в них не заходит; тают только кроны, грибы и кусты
        if (vProp > 0.5 && cd < 2.4 && !(vStone > 0.5 && vStone < 1.5) && !(vStone > 2.5 && vStone < 3.5)) {
          const float fadeR = 2.4;
          float dth = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
          if (dth > smoothstep(fadeR * 0.375, fadeR, cd)) discard;
        }
        vec3 n = normalize(vN);
        vec3 v = normalize(cameraPosition - vW);
        vec3 alb = vC;
        if (vStone > 1.5 && vStone < 2.5 || vStone > 3.5) {
          // крона: нарисованная листва. Одна выборка по самой «плоской» для этой точки оси;
          // оттенок дерева (зелёный, осенний) сохраняется — берём из картинки только рисунок
          vec3 an = abs(n);
          vec2 luv = an.y > max(an.x, an.z) ? vW.xz : (an.x > an.z ? vW.zy : vW.xy);
          float ll = dot(texture2D(uLeaf, luv*0.55).rgb, vec3(0.30,0.59,0.11));
          alb *= mix(1.0, ll/0.5, vStone > 3.5 ? 0.55 : 0.95);
        } else if (vStone > 2.5) {
          // ствол: кора с вертикальными жилами, шов развёртки на задней стороне
          // Цвет берём прямо из картинки: общий оттенок экземпляра (зелёный у крон) на ствол
          // не накладываем, иначе кора выходит тёмной и рисунок не виден. Две выборки: крупные
          // жилы вдоль ствола и мелкий рисунок поверх; у земли чуть темнее (тень от травы).
          vec2 bu = vec2(atan(vL.z, vL.x)*0.62, vL.y*0.55);
          vec3 bk = texture2D(uBark, bu).rgb * 0.75 + texture2D(uBark, bu*vec2(2.3, 1.7) + 0.3).rgb * 0.25;
          bk = pow(bk, vec3(1.18)) * 1.32; // жилы и сколы читаются и в тени кроны
          alb = bk * (0.85 + 0.25*smoothstep(0.0, 1.2, vL.y));
        }
        float cu = 0.0;   // сколько в этой точке меди (для блеска)
        if (vStone > 1.25 && vStone < 1.55) {
          // Медная руда: серая порода с рыжей жилой. vStone 1.3 — наш валун с текстурой (как камень),
          // 1.5 — готовая модель из набора со своей развёрткой.
          vec3 tx;
          if (vStone > 1.4) tx = texture2D(uCopperM, vUv).rgb;
          else {
            vec3 an = abs(vLN);
            vec2 suv = (an.y > max(an.x, an.z) ? vL.xz : (an.x > an.z ? vL.zy : vL.xy)) * 0.45 + vC.r * 7.0;
            tx = texture2D(uCopperA, suv).rgb;
            float fr = smoothstep(0.6, 0.68, vnoise(vL.xz * 1.4 + vL.y * 2.1 + vC.r * 40.0));
            if (fr > 0.0) tx = mix(tx, texture2D(uCopperB, suv * 1.2 + 0.37).rgb, fr);
          }
          cu = smoothstep(0.06, 0.2, tx.r - tx.b);
          alb = tx * 0.92;
        } else if (vStone > 1.1 && vStone < 1.25) {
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
          // старый камень: пятна, сколы, тёмные прожилки и мох на верхних гранях
          vec3 q = vL * 1.7;
          float t = vnoise(q.xz + q.y*0.7) * 0.6 + vnoise(q.zy*2.3 + q.x) * 0.4;
          float vein = smoothstep(0.03, 0.0, abs(vnoise(q.xy*2.2 + q.z*1.3) - 0.5));
          alb *= 0.78 + 0.38*t;
          alb *= 1.0 - vein*0.2;
          float moss = smoothstep(0.5, 0.9, n.y) * smoothstep(0.58, 0.78, vnoise(q.xz*0.45 + q.y*0.3));
          alb = mix(alb, vec3(0.24,0.34,0.17) * (0.8 + 0.4*t), moss*0.8);
        }
        vec3 c = shade(alb, n, vSh);
        float rim = pow(1.0 - max(dot(n, v), 0.0), 3.0);
        c += uSunCol * rim * 0.16 * (0.4 + 0.6*vSh);
        // медь чуть блестит: светлый отблеск на гранях, повёрнутых к камере боком
        if (cu > 0.0) c += alb * cu * (0.28 * pow(1.0 - max(dot(n, v), 0.0), 2.0) + 0.05);
        c = mix(c, vC * (1.25 + 0.2*sin(uTime*1.7 + vW.x + vW.z)), vGlow);
        vec3 f = applyFog(c, vW);
        // в тёмных шахтах светящееся (фонари, кристаллы, глаза пауков) не тонет в дымке: светит сквозь неё
        float mk = smoothstep(-185.0, -193.0, cameraPosition.y) * smoothstep(52.0, 64.0, length(cameraPosition.xz));
        if (mk > 0.0) f = mix(f, c * 0.9, vGlow * mk * 0.85 * exp(-distance(vW, cameraPosition) * 0.008));
        gl_FragColor = vec4(f, 1.0);
      }`,
  });
  return _prop;
}

// ---------- модели ----------
function leafTree() {
  const trunk = new THREE.CylinderGeometry(0.2, 0.36, 2.8, 6, 1, true);
  const blob = new THREE.IcosahedronGeometry(1, 1), blob0 = new THREE.IcosahedronGeometry(1, 0);
  const ctr = new THREE.Vector3(0, 3.7, 0);
  const o = { sway: 1, round: ctr, stone: 2 };
  return merge([
    part(trunk, 0x7a5236, { stone: 3, m: T(0, 1.4, 0) }),
    part(new THREE.CylinderGeometry(0.09, 0.14, 1.3, 5, 1, true), 0x7a5236, { stone: 3, m: T(0.45, 2.5, 0.1, 1, 1, 1, 0, -0.8) }),
    part(blob, 0xffffff, { ...o, m: T(0, 3.9, 0, 1.75, 1.45, 1.75) }),
    part(blob0, 0xe9f5d8, { ...o, m: T(1.2, 3.3, 0.3, 1.3, 1.1, 1.3, 0.4) }),
    part(blob0, 0xdcefd0, { ...o, m: T(-1.05, 3.2, -0.5, 1.35, 1.1, 1.35, 1.1) }),
    part(blob0, 0xf4fbe6, { ...o, m: T(0.1, 3.3, 1.1, 1.2, 1.0, 1.2, 2.0) }),
  ]);
}
function pineTree() {
  const cone = (r, h) => new THREE.ConeGeometry(r, h, 8, 1);
  const ctr = (y) => new THREE.Vector3(0, y, 0);
  return merge([
    part(new THREE.CylinderGeometry(0.16, 0.3, 2.2, 6, 1, true), 0x6b4a34, { stone: 3, m: T(0, 1.1, 0) }),
    part(cone(1.7, 2.6), 0xd9ecd2, { stone: 4, sway: 0.6, round: ctr(1.6), m: T(0, 2.7, 0) }),
    part(cone(1.35, 2.3), 0xe9f5dc, { stone: 4, sway: 0.8, round: ctr(3.0), m: T(0, 4.2, 0) }),
    part(cone(0.95, 2.1), 0xffffff, { stone: 4, sway: 1, round: ctr(4.6), m: T(0, 5.6, 0) }),
  ]);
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
  const b = new THREE.IcosahedronGeometry(1, 0);
  const o = (c) => ({ sway: 0.6, stone: 2, round: new THREE.Vector3(c[0], -0.2, c[1]) });
  return merge([
    part(b, 0xffffff, { ...o([0, 0]), m: T(0, 0.5, 0, 0.85, 0.7, 0.85, 0.3) }),
    part(b, 0xe6f4d6, { ...o([0.6, 0.1]), m: T(0.62, 0.38, 0.12, 0.6, 0.5, 0.6, 1.2) }),
    part(b, 0xdcefd0, { ...o([-0.5, -0.2]), m: T(-0.55, 0.36, -0.2, 0.62, 0.5, 0.62, 2.1) }),
    // ягоды/цветы
    part(new THREE.OctahedronGeometry(0.07, 0), 0xfff3c4, { glow: 0.5, m: T(0.3, 0.95, 0.45) }),
    part(new THREE.OctahedronGeometry(0.07, 0), 0xfff3c4, { glow: 0.5, m: T(-0.5, 0.7, 0.4) }),
    part(new THREE.OctahedronGeometry(0.07, 0), 0xfff3c4, { glow: 0.5, m: T(0.75, 0.6, -0.3) }),
  ]);
}
// грозди черники на ягодном кусте: лежат на поверхности кроны и качаются вместе с ней
function berryGeo() {
  const parts = [], g = new THREE.IcosahedronGeometry(0.1, 0);
  const cols = [0x2f3fbf, 0x4a37b0, 0x26339a];
  for (let i = 0; i < 8; i++) {
    const a = i * 0.785 + 0.4, dy = 0.2 + (i % 3) * 0.2, h = Math.sqrt(1 - dy * dy);
    const x = Math.cos(a) * h * 0.9, y = 0.5 + dy * 0.74, z = Math.sin(a) * h * 0.9;
    for (let k = 0; k < 3; k++) {
      const ox = [0, 0.12, -0.07][k], oy = [0, -0.05, -0.09][k], oz = [0, 0.04, 0.11][k];
      parts.push(part(g, cols[(i + k) % 3], { sway: 0.6, glow: 0.18, m: T(x + ox, y + oy, z + oz) }));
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
  return { colliders, blobs, spawn, trees, pebbles, boulders, rockGeo: geos.rock, berryBushes, berryGeo: berryGeo() };
}

// Валун становится твёрдым: верх его настоящей модели запекается в карту высот
const _v = new THREE.Vector3();
export const NO_TRIS = new Float32Array(0);
function rockSolid(geo, m, t) {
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
  uniform sampler2D uHmap; uniform vec3 uCenter, uPlayer; uniform float uS;
  attribute vec4 aOff;
  varying vec3 vW; varying vec3 vC; varying float vSh;
  const float GRASS_H = 0.68;
  void main(){
    vec2 base = aOff.xy + uS * floor((uCenter.xz - aOff.xy)/uS + 0.5);
    float dist = distance(base, uCenter.xz);
    // за краем ковра (почти четверть травинок) — сразу выходим, без выборок из текстур:
    // на телефонах выборка текстуры в вершинном шейдере дорогая
    if (dist > uS*0.5) { gl_Position = vec4(0.0, 0.0, -2.0, 1.0); vW = vec3(0.0); vC = vec3(0.0); vSh = 0.0; return; }
    vec2 hm = texture2D(uHmap, base/(2.0*uExt)+0.5).rg;
    float fade = smoothstep(uS*0.5, uS*0.30, dist);
    float e = max(abs(base.x), abs(base.y));
    float k = hm.g * fade * step(e, uExt-1.0);
    // травинки там, где травы нет, и за кадром не считаем вовсе — это большая часть ковра
    vec4 cb = projectionMatrix * viewMatrix * vec4(base.x, hm.r + 0.5, base.y, 1.0);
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
      k *= step(0.5, k) * smoothstep(60.0, 40.0, -hm.r);
      float hgt = (0.42 + 0.3*aOff.w) * k;
      vec3 p = vec3(base.x, hm.r, base.y) + vec3(position.x*dir.x - position.z*dir.y, 0.0, position.x*dir.y + position.z*dir.x) * k;
      p.y += y * hgt;
    #else
      float hgt = (0.45 + 0.55*aOff.w) * k * (0.75 + 0.5*vnoise(base*0.12));
      vec3 p = vec3(base.x + position.x*dir.x, hm.r, base.y + position.x*dir.y);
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
    vec3 g = grassCol(vec3(base.x, hm.r, base.y));
    #ifdef FLOWER
      vC = mix(g*0.8, color, step(0.62, y));
    #else
      vC = g * mix(0.80, 1.28, y) + vec3(0.07,0.06,-0.02)*y*y;
    #endif
    vSh = shadowAt(base);
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  }`;
const GRASS_FS = /* glsl */ `
  varying vec3 vW; varying vec3 vC; varying float vSh;
  void main(){
    vec3 c = shade(vC, vec3(0.0,1.0,0.0), vSh);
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
    const w = 0.075;
    const shape = lite ? [-w * 1.1, 0, 0, w * 1.1, 0, 0, 0, 1, 0] : [-w, 0, 0, w, 0, 0, -w * 0.62, 0.5, 0, w * 0.62, 0.5, 0, 0, 1, 0];
    const index = lite ? [0, 1, 2] : [0, 1, 2, 1, 3, 2, 2, 3, 4];
    const off = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      off[i * 4] = rnd() * S; off[i * 4 + 1] = rnd() * S; off[i * 4 + 2] = rnd(); off[i * 4 + 3] = rnd();
    }
    const g = bake(shape, index, count, [['aOff', off, 4]]);
    const m = new THREE.Mesh(g, mat({ uniforms: { uS: { value: S } }, vertexShader: GRASS_VS, fragmentShader: GRASS_FS, side: THREE.DoubleSide }));
    m.frustumCulled = false;
    scene.add(m);
    out.grass = g;
  }
  // цветы: стебель + головка-ромбик
  {
    const fc = Math.floor(count / 15);
    const s = 0.012, r = 0.085;
    const shape = [
      -s, 0, 0, s, 0, 0, 0, 0.8, 0,
      -r, 0.86, 0, r, 0.86, 0, 0, 1.0, 0, 0, 0.72, 0,
      0, 0.86, -r, 0, 0.86, r,
    ];
    const index = [0, 1, 2, 3, 4, 5, 3, 6, 4, 7, 8, 5, 7, 6, 8];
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
      uniforms: { uS: { value: S } }, defines: { FLOWER: 1 }, vertexColors: true,
      vertexShader: GRASS_VS, fragmentShader: GRASS_FS, side: THREE.DoubleSide,
    }));
    m.frustumCulled = false;
    scene.add(m);
    out.flowers = g;
  }
  out.setDensity = (k) => {
    out.grass.setDrawRange(0, Math.floor(count * k) * out.grass.userData.per);
  };
  return out;
}
