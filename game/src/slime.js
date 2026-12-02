// Скользкая слизь (02.12): яркие зелёные лужи на ровных уступах шахты и пещеры — «банановая кожура».
// Шагом пройти можно; забежал на бегу — ноги уезжают, шлёп на попу и катишься по инерции через лужу
// (с края уступа можно съехать). Больше нигде не скользко: мокрые камни и жижа грибов — не скользят.
import * as THREE from '../vendor/three.min.js';
import { mulberry32, SEED } from './noise.js';
import { mat } from './shaders.js';
import { LAKE, waterAt } from './terrain.js';
import { STONEAPI } from './descent.js';
import { fieldTop as solidTop, groundAt, ceiling } from './solids.js';
import { buildMines, caveProgress } from './cave.js';

export const SLIME = {
  shaft: 9, cave: 6,          // сколько луж в шахте (на верхах глыб) и в пещере (на уступах)
  rMin: 1.3, rMax: 1.9,       // радиус лужи, м
  run: 5.8,                   // быстрее этого (бег; шаг — 5.2) — поскальзываемся
  rings: 4, seg: 20,
};

let _mat = null;
function slimeMaterial() {
  if (_mat) return _mat;
  _mat = mat({
    uniforms: {},
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    vertexShader: /* glsl */ `
      attribute vec3 aQ;   // x — доля радиуса, y — угол, z — 0, если тут нет опоры
      varying vec3 vW; varying vec3 vQ;
      void main(){ vQ = aQ; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `
      varying vec3 vW; varying vec3 vQ;
      void main(){
        float edge = 0.86 + 0.07 * sin(vQ.y * 3.0 + 0.7) + 0.05 * sin(vQ.y * 7.0 + 2.1);
        float r = vQ.x / edge;
        if (r > 1.0 || vQ.z < 0.5) discard;
        float n = vnoise(vW.xz * 2.5 + vec2(uTime * 0.08, -uTime * 0.06));
        vec3 c = mix(vec3(0.18, 0.55, 0.06), vec3(0.45, 0.95, 0.18), n);
        // пузырьки и яркий ободок — лужу видно издалека
        float b = vnoise(vW.xz * 8.0 + vec2(0.0, uTime * 0.3));
        c += vec3(0.7, 1.0, 0.4) * smoothstep(0.86, 0.94, b) * 0.5;
        c += vec3(0.6, 1.0, 0.3) * smoothstep(0.75, 1.0, r) * 0.45;
        vec3 v = normalize(cameraPosition - vW);
        c += vec3(0.95, 1.0, 0.85) * pow(1.0 - max(v.y, 0.0), 3.0) * 0.45;   // блеск
        // светится сама чуть-чуть: в тёмной пещере видно без фонаря
        c = applyFog(c * 0.85, vW) + vec3(0.12, 0.3, 0.04) * 0.35;
        gl_FragColor = vec4(c, 0.92 * smoothstep(1.0, 0.86, r));
      }`,
  });
  return _mat;
}

// ровное сухое место радиуса r: пол ищем вниз от высоты y (не ниже y - down). Возвращает высоту пола или null
function flatAt(x, y, z, r, down = 2.5, tol = 0.25) {
  const t = groundAt(x, z, y);
  if (t < -1e8 || t > y || t < y - down) return null;
  if (ceiling < t + 2.2) return null;
  if (waterAt(x, z, t) > t - 0.5) return null;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2, d = r * (i % 2 ? 0.6 : 1);
    const q = groundAt(x + Math.cos(a) * d, z + Math.sin(a) * d, t + 0.6);
    if (Math.abs(q - t) > tol) return null;
  }
  return t;
}

export class Slime {
  constructor(scene) {
    this.scene = scene; this.list = []; this.caveDone = false;
    this.rnd = mulberry32(SEED + 202);
    this.placeShaft();
  }
  add(x, y, z, rad) {
    const P = [], Q = [], I = [], S = SLIME.seg, R = SLIME.rings;
    const vert = (t, a) => {
      const px = x + Math.cos(a) * t * rad, pz = z + Math.sin(a) * t * rad;
      const g = groundAt(px, pz, y + 0.6);
      const ok = Math.abs(g - y) < 0.45;
      P.push(px - x, (ok ? g : y) - y + 0.03, pz - z); Q.push(t, a, ok ? 1 : 0);
    };
    vert(0, 0);
    for (let i = 1; i <= R; i++) for (let j = 0; j < S; j++) vert(i / R, (j / S) * Math.PI * 2);
    for (let j = 0; j < S; j++) I.push(0, 1 + (j + 1) % S, 1 + j);
    for (let i = 1; i < R; i++) for (let j = 0; j < S; j++) {
      const a = 1 + (i - 1) * S + j, b = 1 + (i - 1) * S + (j + 1) % S;
      I.push(a, b, a + S, b, b + S, a + S);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    g.setAttribute('aQ', new THREE.Float32BufferAttribute(Q, 3));
    g.setIndex(I);
    const mesh = new THREE.Mesh(g, slimeMaterial());
    mesh.position.set(x, y, z); mesh.renderOrder = 1;
    this.scene.add(mesh);
    this.list.push({ x, y, z, rad, mesh });
  }
  free(x, z, r) { return this.list.every((s) => Math.hypot(s.x - x, s.z - z) > s.rad + r + 6); }
  // шахта: верх широких глыб от −75 до озера
  placeShaft() {
    const rnd = this.rnd;
    const st = STONEAPI.all().filter((s) => s.solid && s.spec.y < 0 && s.spec.y > LAKE.level + 1 && Math.min(s.spec.A, s.spec.B) > 2.2);
    for (let i = st.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [st[i], st[j]] = [st[j], st[i]]; }
    let n = 0;
    for (const s of st) {
      if (n >= SLIME.shaft) break;
      const sp = s.spec, rad = SLIME.rMin + rnd() * (SLIME.rMax - SLIME.rMin);
      const t0 = solidTop(s.solid, sp.x, sp.z);
      if (t0 < -1e8 || !this.free(sp.x, sp.z, rad)) continue;
      const t = flatAt(sp.x, t0 + 1, sp.z, rad);
      if (t === null) continue;
      this.add(sp.x, t, sp.z, rad); n++;
    }
    this.nShaft = n;
  }
  // пещера: на уступах из плана, когда сетка пещеры уже построена
  placeCave() {
    this.caveDone = true;
    const P = buildMines.world && buildMines.world.plan;
    if (!P) return;
    // уступы спуска (пол у самой точки) и залы (пол — до 8 м ниже середины зала, ищем по всему залу)
    const rnd = this.rnd, spots = [...(P.ledges || []).map((l) => ({ p: l, spread: 3, down: 3 })), ...(P.rooms || []).map((r) => ({ p: r.c, spread: r.r * 0.7, down: 9 }))];
    for (let i = spots.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [spots[i], spots[j]] = [spots[j], spots[i]]; }
    let n = 0;
    for (const { p, spread, down } of spots) {
      if (n >= SLIME.cave) break;
      const rad = SLIME.rMin + rnd() * (SLIME.rMax - SLIME.rMin);
      for (let k = 0; k < 16; k++) {
        const a = rnd() * 6.283, d = k ? rnd() * spread : 0, x = p[0] + Math.cos(a) * d, z = p[2] + Math.sin(a) * d;
        if (!this.free(x, z, rad)) continue;
        const t = flatAt(x, p[1] + 1, z, rad, down, 0.45);   // пол пещеры бугристый — допуск больше
        if (t === null) continue;
        this.add(x, t, z, rad); n++; break;
      }
    }
    this.nCave = n;
  }
  update() { if (!this.caveDone && caveProgress() >= 1) this.placeCave(); }
  // стоит ли герой в луже слизи
  at(x, y, z) {
    for (const s of this.list) if (Math.abs(y - s.y) < 0.6 && Math.hypot(x - s.x, z - s.z) < s.rad * 0.85) return true;
    return false;
  }
}
