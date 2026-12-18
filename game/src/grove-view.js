import { SUMMIT, BLOOMS, section, limbPoint, skin } from './mother-tree.js';
import * as T from '../vendor/three.min.js';
import { GRIP_HEIGHT, branchPoint, TRUNK } from './grove.js';
import { LITE, mat } from './shaders.js';
import { VALLEY_LAYER, uwGround } from './underworld.js';
import { mulberry32, lerp, clamp } from './noise.js';

const { sin, cos, PI } = Math,
  TAU = 2 * PI;
const V = T.Vector3,
  rgb = (n) => new T.Color(n);
const at = (p, angle, r, h) => new V(p.x + cos(angle) * r, p.y + h, p.z + sin(angle) * r);
const oak = rgb(0x935335),
  fern = rgb(0x3e954f),
  moss = rgb(0x8abc45),
  mint = rgb(0x53be8c);
const lit = rgb(0xffe399);
const BARK = 1,
  GRASS = 2,
  LEAF = 3,
  LIGHT = 4;

// Мягкие тени и подсветка граней запечены в цвет вершин. Для каждой
// поверхности достаточно одной выборки из уже загруженных текстур игры.
function groveMaterial() {
  return mat({
    side: T.DoubleSide,
    vertexShader: `
      attribute vec4 tint;
      varying vec3 vC;
      varying vec3 vTex;
      varying vec3 eye;
      void main(){
        vec3 w = (modelMatrix * vec4(position,1.)).xyz;
        float kind = floor(tint.a*255.+.5);
        vTex = vec3(uv,kind);
        eye = w-cameraPosition;
        if (kind == 2.) vTex.xy = w.xz*.52;
        if (kind == 3.) {
          vTex.xy = (w.xz + vec2(.45,.32)*w.y)*.45;

          w.x += .105 * sin(.83*uTime + .45*w.z + .2*w.y);
        }
        vec3 c = tint.rgb;
        if (kind == 4.) c *= 1.12 + .08*sin(w.z+2.6*uTime);
        vC = applyFog(c,w);
        gl_Position = projectionMatrix*viewMatrix*vec4(w,1.);
      }`,
    fragmentShader: `
      uniform sampler2D uGrass;
      varying vec3 vC;
      varying vec3 vTex;
      varying vec3 eye;
      void main(){
        // Мягко убираем только близкие к камере листья и мелкие веточки.
        if(vTex.z==3. || vTex.z==0.) {
          float d2 = dot(eye,eye);
          if (d2 < 9. && smoothstep(.49,9.,d2) < fract(dot(gl_FragCoord.xy, vec2(.754877,.56984)))) discard;
        }
        vec3 c = vC;
        if (vTex.z > .5 && vTex.z < 1.5)
          c *= .48 + 1.31*dot(texture2D(uBark,vTex.xy).rgb,vec3(.30,.59,.11));
        else if(vTex.z > 1.5 && vTex.z < 2.5)
          c *= .62 + .76*texture2D(uGrass,vTex.xy).g;
        else if (vTex.z > 2.5 && vTex.z < 3.5)
          c *= .56 + .87*texture2D(uLeaf,vTex.xy).g;
        gl_FragColor = vec4(c,1.);
      }`,
  });
}

class Batch {
  pos = [];
  uv = [];
  colors = [];
  indices = [];

  vertex(p, color, k = 1, kind = 0, u = 0, v = 0) {
    this.pos.push(p.x, p.y, p.z);
    this.uv.push(u, v);
    const s = k * 255;
    this.colors.push(Math.min(255, s * color.r), Math.min(255, s * color.g), Math.min(255, s * color.b), kind);
    return this.pos.length / 3 - 1;
  }
  // Два соседних сечения, непрерывная развёртка вдоль ствола/ветки.
  strip(prev, row, closed = false) {
    if (!prev) return;
    for (let i = 0; i < row.length - (closed ? 0 : 1); i++) {
      const j = (i + 1) % row.length;
      this.indices.push(prev[i], row[i], prev[j], prev[j], row[i], row[j]);
    }
  }
  mesh(material) {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('uv', new T.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('tint', new T.Uint8BufferAttribute(this.colors, 4, true));
    g.setIndex(this.indices);
    return new T.Mesh(g, material);
  }
  tube(points, radii, color, n = 5) {
    let prev;
    const axis = new V(),
      side = new V(),
      up = new V();
    for (let i = 0; i < points.length; i++) {
      const row = [];
      axis.subVectors(points[Math.min(i + 1, points.length - 1)], points[Math.max(0, i - 1)]).normalize();
      if (!i) side.set(Math.abs(axis.x) < 0.75 ? 1 : 0, 0, Math.abs(axis.x) < 0.75 ? 0 : 1);
      up.crossVectors(axis, side).normalize();
      side.crossVectors(up, axis).normalize();
      for (let j = 0; j < n; j++) {
        const a = (TAU * j) / n,
          r = radii[i];
        const p = points[i]
          .clone()
          .addScaledVector(side, r * cos(a))
          .addScaledVector(up, r * sin(a));
        row.push(this.vertex(p, color, 0.86 + (0.24 * (p.y - points[i].y)) / r + 0.12 * cos(a)));
      }
      this.strip(prev, row, true);
      prev = row;
    }
  }
  leaf(p, angle, len, h, color) {
    const mid = at(p, angle, len * 0.49, 0.43 * h + 0.08 * len);
    const a = this.vertex(p, color, 0.74),
      b = this.vertex(at(mid, angle + PI / 2, len * 0.23, 0), color);
    const c = this.vertex(at(p, angle, len, h), color, 1.23),
      d = this.vertex(at(mid, angle - PI / 2, len * 0.23, -0.05), color, 0.78);
    this.indices.push(a, b, c, a, d, c);
  }
  tuft(p, size, angle, color = moss) {
    for (let j = 0; j < 5; j++)
      this.leaf(p, angle + 2.4 * j, size * (0.66 + j * 0.09), size * (0.18 + 0.35 * sin(j)), j % 2 ? fern : color);
  }
  ivy(p, n, angle) {
    for (let i = 0; i < n; i++) {
      const s = 1 - i / n,
        q = at(p, angle, 0.09 * cos(i), -0.31);
      this.tube([p, q], [0.03 * s + 0.008, 0.03 * s + 0.004], fern, 3);
      this.leaf(p, angle + (i % 2 ? 1.3 : -1.3), 0.14 + s * 0.32, -0.3, i % 3 ? fern : moss);
      p = q;
    }
  }
}

// Для всех пучков кроны берём одни и те же 12 вершин вместо 60 у
// неиндексированного многогранника. Индексы тоже помещаются в uint16.
function leafCluster() {
  const shape = new T.IcosahedronGeometry(1, 0);
  const position = shape.attributes.position,
    points = [],
    indices = [];
  for (let i = 0; i < position.count; i++) {
    const p = new V().fromBufferAttribute(position, i);
    let id = points.findIndex((q) => p.equals(q));
    if (id === -1) id = points.push(p) - 1;
    indices.push(id);
  }
  shape.dispose();
  return { points, indices };
}

function cluster(batch, ico, p, w, color) {
  const offset = batch.pos.length / 3;
  const c = cos(p.z),
    s = sin(p.z);
  for (const { x, y, z } of ico.points) {
    const r = w * (1 + 0.13 * sin(x * 12 + p.x) * cos(y * 8 + z * 6));
    batch.vertex(
      new V(p.x + (x * c - z * s) * r, p.y + y * r * 0.76, p.z + (x * s + z * c) * r),
      color,
      0.86 + 0.37 * y + 0.11 * x,
      LEAF
    );
  }
  for (const index of ico.indices) batch.indices.push(offset + index);
}

function crown(batch, base, rand, ico) {
  const cloud = (p, w, color) => cluster(batch, ico, p, w, color);
  function tuft(p, w, color) {
    cloud(p, w, color);
    for (let j = 0; j < 5; j++) {
      const a = j * 2.4 + p.y;
      const q = at(p, a, w * 0.67, w * (rand() - 0.48) * 0.8);
      cloud(q, w * (0.45 + 0.22 * rand()), color.clone().lerp(j % 2 ? fern : moss, 0.31));
      batch.tuft(at(q, a, w * 0.3, -w * 0.22), w * 0.26, a, color);
    }
  }
  const phase = rand() * TAU;
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4 + phase,
      r = 8.6 + rand() * 3,
      start = at(base, 0, 0, 14 + i * 0.7);
    const fork = at(start, a + 0.1, r * 0.52, 2.3),
      tip = at(start, a, r, 4.3);
    const end = at(fork, a - 0.93, 4, 1.9);
    batch.tube(
      [start, at(start, a, 2.7, 0.74), fork, at(start, a + 0.11, r * 0.79, 3.3), tip],
      [1.12, 0.93, 0.73, 0.47, 0.12],
      oak,
      8
    );
    batch.tube([fork, at(fork, a - 0.74, 3, 1), end], [0.61, 0.37, 0.11], oak, 6);
    const color = rgb(0x298954).lerp(moss, 0.07 * i + rand() * 0.32);
    tuft(tip, 2.8 + rand(), color);
    tuft(end, 2.38 + rand() * 0.46, color);
    tuft(at(fork, a, 0, 1.38), 3.24, color.clone().lerp(fern, 0.46));
    batch.ivy(at(start, a + 0.11, r * 0.79, 3.3), 7 + Math.floor(rand() * 10), a);
  }
  tuft(at(base, 0, 0, 24), 5.45, moss);
  tuft(at(base, 1.2, 2, 21), 4.4, fern);
}

// Материнское дерево. Светлый золотой верх, более холодные нижние ярусы.
// Детали собираются в тот же пакет, что и несущие ветви.
function motherTree(batch, tree, ico, rand) {
  const wood = rgb(0x935045),
    shade = rgb(0x432d3c),
    lichen = rgb(0x87a951);
  const gold = rgb(0xffc15c),
    coral = rgb(0xf47959),
    jade = rgb(0x237c6a);
  const bottom = tree.y;
  // Папоротники, крупные листья и светляки среди корней.
  for (let i = 0; i < 165; i++) {
    const a = i * 2.4,
      r = 12 + rand() * 12;
    if (cos(a - tree.arms[0].angle + 0.5) > 0.988) continue;
    const p = at(tree, a, r, 0);
    p.y = uwGround(p.x, p.z) ?? bottom;
    batch.tuft(p, 0.58 + rand() * 1.7, a, i % 4 ? jade : mint);
    if (i % 3 === 0) {
      const end = at(p, a, 0.56, 1.5 * rand() + 0.48);
      batch.tube([p, end], [0.052, 0.028], fern, 3);
      for (let j = 0; j < 5; j++) batch.leaf(end, a + 1.26 * j, 0.29, 0.26, j % 2 ? coral : gold);
    }
  }
  const ring = (h, a, offset = 0) => {
    const c = section(tree, h);
    const groove = 0.085 * sin(17 * a + 0.23 * h) + 0.06 * cos(9 * a - 0.13 * h);
    return new V(c.x + (c.r + offset + groove) * cos(a), bottom + h, c.z + (c.r + offset + groove) * sin(a));
  };
  const n = 64;
  let prev;
  for (let i = -2; i <= 64; i++) {
    const h = Math.min(SUMMIT, i * 2),
      row = [];
    for (let j = 0; j <= n; j++) {
      const a = (TAU * j) / n + 0.17 * sin(0.086 * h) + 0.012 * h;
      const stripe = 0.5 + 0.3 * cos(11 * a - 0.18 * h) + 0.17 * sin(21 * a - 0.39 * h);
      const c = shade.clone().lerp(wood, 0.23 + 0.69 * stripe + 0.12 * cos(a));
      const p = ring(h, a);
      row.push(
        batch.vertex(p, c, 0.86 + 0.18 * sin(a - 1) + 0.14 * cos(0.48 * h + 4 * a), BARK, (14 * j) / n, h * 0.14)
      );
    }
    batch.strip(prev, row);
    prev = row;
  }
  const cap = section(tree, SUMMIT);
  const middle = batch.vertex(new V(cap.x, bottom + SUMMIT, cap.z), lichen, 1, GRASS);
  for (let i = 0; i < n; i++) batch.indices.push(prev[i], middle, prev[i + 1]);

  // Извилистые жилки и группы эпифитов показывают масштаб ствола.
  for (let j = 0; j < 20; j++) {
    const a = (TAU * j) / 20;
    const strand = [],
      sizes = [];
    for (let i = 0; i <= 64; i++) {
      const h = i * 1.98;
      const p = ring(h, a + 0.14 * sin(0.11 * h + j) + 0.008 * h, -0.09);
      strand.push(p);
      sizes.push(0.14 + 0.1 * (1 + sin(h * 0.31 + j)));
      if (i % 4 === 0 && rand() < 0.48) {
        const q = at(p, a, 0.29, 0);
        batch.tuft(q, 0.5 + 0.74 * rand(), a, rand() < 0.35 ? mint : fern);
        batch.ivy(q, 4 + Math.floor(rand() * 9), a);
      }
    }
    batch.tube(strand, sizes, j % 3 === 0 ? rgb(0x794039) : rgb(0x693936), 5);
  }
  function tassel(p, a, len) {
    const q = at(p, a, 0.49, -len * 0.49),
      end = at(q, a + 0.7, 0.35, -len * 0.51);
    batch.tube([p, q, end], [0.078, 0.044, 0.012], jade, 4);
    for (let i = 0; i < 7; i++) {
      const t = i / 8;
      batch.leaf(p.clone().lerp(end, t), a + i * 2.35, 0.9 * (1 - t) + 0.3, -1.2 + t, i % 2 ? mint : fern);
    }
    const bud = batch.vertex(at(end, 0, 0, 0.4), gold, 1, LIGHT);
    const tip = batch.vertex(at(end, 0, 0, -0.52), lit, 1, LIGHT);
    const row = [];
    for (let i = 0; i < 5; i++) row.push(batch.vertex(at(end, (TAU * i) / 5, 0.17, 0), coral, 1, LIGHT));
    for (let i = 0; i < 5; i++) batch.indices.push(bud, row[i], row[(i + 1) % 5], tip, row[i], row[(i + 1) % 5]);
  }
  // Неровные горизонтальные ярусы листвы, просветы между соседними зонтиками.
  function plume(p, a, w, warm) {
    const color = jade
      .clone()
      .lerp(lichen, 0.25 + rand() * 0.65)
      .lerp(rand() < 0.4 ? coral : gold, warm);
    for (let j = 0; j < 10; j++) {
      const dir = j * 2.4 + a;
      const q = at(p, dir, j === 0 ? 0 : (0.32 + rand() * 0.61) * w, (rand() - 0.42) * w * 0.48);
      const first = batch.pos.length;
      const size = w * (j === 0 ? 0.85 : 0.34 + rand() * 0.43);
      cluster(batch, ico, q, size, color.clone().multiplyScalar(0.69 + rand() * 0.52));
      for (let k = first; k < batch.pos.length; k += 3) batch.pos[k + 1] = q.y + (batch.pos[k + 1] - q.y) * 0.68;
      for (let k = 0; k < 4; k += LITE ? 2 : 1) {
        const theta = dir + 1.6 * k;
        const edge = at(q, theta, size * 0.79, 0.04 * size);
        batch.leaf(edge, theta, size * 0.66, -0.24 * size, color);
        batch.leaf(edge, theta + 0.52, size * 0.54, 0.15 * size, color);
      }
      if (j % 3 === 0) {
        const lower = at(q, dir, 0.44 * size, -size * 0.24);
        tassel(lower, dir, w * (0.43 + 0.85 * rand()));
        batch.tuft(at(q, dir, 0.94 * size, 0), 1.6, dir, mint);
      }
    }
  }
  for (const b of [...tree.roots, ...tree.arms, ...tree.forks]) {
    const point = (t, s, h = 0) => new V(...limbPoint(b, t, s, h));
    skin(b, (a, c, d, e, j, t) => {
      const ids = [a, c, d, e].map(([x, y, z], i) => {
        const v = t - (i % 2 === 0 ? 0.05 : 0);
        const u = (j + (i >= 2 ? 1 : 0)) * 0.25;
        const patch =
          0.44 + 0.28 * cos(x * 1.14 + z * 0.41) + 0.22 * sin(z * 1.9 + y) + 0.12 * sin(x * 0.72 - z * 0.97);
        const green = j < 4 ? clamp((patch - 0.03) * 1.57, 0, 1) : 0;
        const tint = wood.clone().lerp(lichen, green);
        const k =
          (j < 4 ? 0.93 + 0.12 * sin(PI * u) : 0.72 + 0.29 * cos(u * TAU * 0.4)) * (0.64 + 0.36 * Math.min(1, v * 3));
        return batch.vertex(new V(x, y, z), tint, k, j < 4 ? GRASS : BARK, u * 1.8, v * b.length * 0.21);
      });
      batch.indices.push(ids[0], ids[1], ids[2], ids[2], ids[1], ids[3]);
    });
    for (const sign of [-1, 1]) {
      const points = [],
        radii = [];
      for (let i = 0; i <= 12; i++) {
        const t = i / 12;
        points.push(point(t, sign * (0.88 + 0.09 * cos(t * 9)), b.root ? -0.06 : -0.18));
        radii.push((0.29 + 0.12 * sin(i * 1.5)) * (1 - 0.82 * t));
        if (i < 3 || i === 12) continue;
        const p = point(t, sign * 0.91, 0.02);
        batch.tuft(p, 0.44 + 0.85 * rand(), b.angle + sign * 1.57, rand() < 0.35 ? mint : fern);
        if (i % 3 === 0 && !b.root)
          batch.ivy(point(t, sign * 1.03, -0.12), Math.floor((8 + rand() * 11) * (LITE ? 0.48 : 1)), b.angle);
        if (i === 9 && !b.root) tassel(point(t, sign * 1.04, -0.14), b.angle, 4 + 2 * rand());
      }
      batch.tube(points, radii, wood, 5);
    }
    if (b.root || b.vine || (BLOOMS.includes(Math.round(b.y - bottom)) && !b.fork)) continue;
    const base = point(0.88, 0, -0.62);
    const split = at(base, b.angle, 3, 0.65);
    const tip = at(split, b.angle + 0.33, 3, 2.4);
    batch.tube([base, split, tip], [1.02, 0.73, 0.18], wood, 7);
    plume(tip, b.angle, 3.8 + rand() * 2.2, b.tier / 26);
  }
  // Верхние развилки несут широкую крону, оставляя открытой середину для обзора.
  for (let i = 0; i < 18; i++) {
    const a = 2.4 * i;
    const h = 95 + i * 1.77;
    // Окна над маршрутом обхода и финальным цветком.
    if (cos(a - 2.42) > 0.68 || cos(a - 0.66) > 0.9 || cos(a - 5.5) > 0.92) continue;
    const p = ring(h, a, -1.6),
      reach = 23 + rand() * 11;
    const q = at(p, a - 0.18, reach * 0.32, 7),
      r = at(q, a + 0.28, reach * 0.32, 3.8);
    const s = at(r, a, reach * 0.36, 4 + rand() * 5);
    const v = at(r, a + 1.24, reach * 0.33, 3);
    batch.tube([p, q, r, s], [2.65, 2.23, 1.63, 0.32], wood, 9);
    batch.tube([q, r, v], [1.25, 1.05, 0.34], wood, 7);
    plume(s, a, 8 + rand() * 5, 0.48 + (0.49 * i) / 18);
    plume(v, a, 6 + rand() * 4, 0.18 + (0.56 * i) / 18);
  }
  // Светлая шапка за обзорной площадкой. Листва растёт выше головы.
  for (let i = 0; i < 8; i++) {
    const a = 3.45 + i * 0.58;
    const base = ring(118 + i, a, -1.7);
    const fork = at(base, a, 6, 9);
    const tip = at(fork, a + 0.35, 10 + rand() * 8, 8 + rand() * 3);
    batch.tube([base, fork, tip], [2.12, 1.51, 0.3], wood, 7);
    plume(tip, a, 10 + 3 * rand(), 0.73 + 0.27 * rand());
  }
  // Золотые бутоны на коре отмечают сторону подъёма.
  for (const b of tree.arms.filter((b) => b.rest)) {
    for (let j = 2; j <= 8; j += 2) {
      const h = b.y - bottom - j;
      const angle = b.angle - 0.48;
      const p = ring(h, angle, 0.24);
      batch.tuft(p, 0.53, angle, fern);
      batch.leaf(p, angle, 0.23, 0.61, lit);
    }
  }
}

// Цветок памяти раскрывается над веткой. Лепестки остаются после находки.
function bloom(batch, pos) {
  const p = new V(...pos);
  batch.tube([at(p, 0, 0, -0.36), at(p, 0, 0, 0.74), at(p, 0, 0, 1.3)], [0.31, 0.17, 0.22], fern, 7);
  batch.tuft(p, 1.35, 0, mint);
  const center = at(p, 0, 0, 1.26);
  for (let j = 0; j < 18; j++) {
    const a = j * 2.4;
    const inner = j >= 10,
      len = inner ? 0.93 : 1.55;
    const base = batch.vertex(center, rgb(0xf86444), 1, LIGHT);
    const ring = at(center, a, len * 0.55, inner ? 0.26 : -0.18);
    const left = batch.vertex(at(ring, a + PI / 2, 0.45, 0), rgb(0xff8551), 1, LIGHT);
    const right = batch.vertex(at(ring, a - PI / 2, 0.45, 0), rgb(0xffbd62), 1, LIGHT);
    const tip = batch.vertex(at(center, a, len, inner ? 1.26 : 0.58), lit, 1, LIGHT);
    batch.indices.push(base, left, right, left, right, tip);
  }
}

function tree(batch, { x, y, z, seed }, ico) {
  const rand = mulberry32(seed),
    phase = rand() * TAU,
    base = new V(x, y, z);
  const flutes = LITE ? 48 : 72;
  let prev;
  // До верхней развилки радиус совпадает с цилиндром лазания, выше крона сужается.
  for (const h of [-18, -5, 0, 2, 5, 8, 12, 16, 20, 24, 28, 32, 36, 40, 44, 48, 52, 56, 60, 64, 66, 69, 72, 74]) {
    const row = [],
      r = TRUNK - Math.max(0, h - 66) * 1.32;
    for (let i = 0; i <= flutes; i++) {
      const a = (TAU * i) / flutes,
        fold = 0.55 * sin(11 * a + 0.27 * sin(h * 0.72)) + 0.45 * sin(7 * a + phase);
      const angle = a + 0.018 * h + 0.025 * sin(h * 0.57 + a * 5);
      const p = at(base, angle, r * (1 + 0.019 * fold), h);
      const k = 0.85 + 0.15 * cos(angle - 1.6) + 0.21 * fold;
      row.push(batch.vertex(p, oak, k, BARK, (i / flutes) * 13, h * 0.169));
    }
    batch.strip(prev, row);
    prev = row;
  }
  for (let i = 0; i < 15; i++) {
    const angle = phase + (i * TAU) / 15,
      reach = 16 + 6 * rand();
    let last;
    for (let j = 0; j <= 6; j++) {
      const t = j / 6,
        a = angle + 0.42 * t * t * sin(i),
        p = at(base, a, lerp(9.9, reach, t), 0);
      p.y = (uwGround(p.x, p.z) ?? y) - 0.07;
      const row = [],
        high = 6.2 * (1 - t) ** 9 + 0.32 * (1 - t);
      for (let k = -3; k <= 3; k++) {
        const f = Math.abs(k / 3);
        const q = at(p, a + PI / 2, (k / 3) * (2.1 - 1.85 * t), high * (1 - f * f) - 0.27 * f);
        row.push(batch.vertex(q, f < 0.4 && j > 1 ? moss : oak, 1.05 - 0.55 * f));
      }
      batch.strip(last, row);
      last = row;
      if (j > 2 && j < 6) batch.tuft(at(p, a, 0, high), 0.29 + rand() * 0.37, a);
    }
    const p = at(base, angle + 0.19, 14 + rand() * 8, 0);
    p.y = uwGround(p.x, p.z) ?? y;
    batch.tuft(p, 0.7 + rand() * 0.34, angle);
  }
  const start = batch.pos.length;
  crown(batch, base, rand, ico);
  for (let k = start; k < batch.pos.length; k += 3) {
    batch.pos[k] = x + (batch.pos[k] - x) * 2.12;
    batch.pos[k + 1] = y + 61 + (batch.pos[k + 1] - y - 14) * 1.39;
    batch.pos[k + 2] = z + (batch.pos[k + 2] - z) * 2.12;
  }
  // Мелкие светящиеся цветы между корнями оставляют подход к стволу открытым.
  for (let i = 0; i < 18; i++) {
    const a = phase + i * 2.4,
      p = at(base, a, 12 + rand() * 8, 0);
    p.y = (uwGround(p.x, p.z) ?? y) - 0.04;
    const h = 0.29 + rand() * 0.41;
    batch.tuft(p, h, a);
    const tip = at(p, a, 0.15, h * 0.72);
    batch.tube([p, tip], [0.023, 0.014], fern, 3);
    const c = i % 3 ? lit : mint;
    const bud = batch.vertex(at(tip, 0, 0, 0.12), c, 1.3, LIGHT);
    const ring = [];
    for (let j = 0; j < 4; j++) ring.push(batch.vertex(at(tip, (j * PI) / 2, 0.095, 0), c, 1.15, LIGHT));
    for (let j = 0; j < 4; j++) batch.indices.push(ring[j], ring[(j + 1) % 4], bud);
  }
}

function branch(batch, arm, rand, ico) {
  const { angle } = arm;
  const pos = (t, s, h) => new V(...branchPoint(arm, t, s, h * (2.7 - t)));
  const section = [
    [-1, 0],
    [-1.02, -0.16],
    [-0.92, -0.27],
    [-0.83, -0.65],
    [-0.45, -1],
    [0, -1.15],
    [0.45, -1],
    [0.84, -0.63],
    [0.92, -0.27],
    [1.02, -0.16],
    [1, 0],
  ];
  let top, side;
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    // Начало ветки скрыто внутри ствола/площадки.
    const inset = 0.004;
    const row = section.map(([s, h], j) => {
      const c = h > -0.2 ? moss : oak;
      return batch.vertex(
        pos(t, s * (1 + 0.004 * sin(t * 9)), h - inset),
        c,
        0.87 + 0.32 * h + 0.08 * cos(j * 4),
        BARK,
        j * 0.12,
        t * 4.2
      );
    });
    batch.strip(side, row);
    side = row;
    const cap = [-1, 0, 1].map((s) =>
      batch.vertex(
        pos(t, s * (1 + 0.004 * sin(t * 9)), -inset),
        moss,
        1.08 - 0.11 * Math.abs(s) + 0.05 * sin(t * 7),
        GRASS
      )
    );
    batch.strip(top, cap);
    top = cap;
  }
  // Наросты и прожилки от основания обхватывают ветвь снизу.
  for (const sign of [-1, 1]) {
    const line = Array.from({ length: 8 }, (_, j) =>
      pos(0.25 + j * 0.105, sign * (0.57 + j * 0.053), -1.08 + (0.68 * j) / 7)
    );
    batch.tube(line, [0.39, 0.34, 0.3, 0.28, 0.24, 0.18, 0.11, 0.015], oak, 6);
    batch.ivy(pos(0.95, 0.94 * sign, -0.13), 7, angle + 0.3 * sign);
    batch.tuft(pos(0.975, 0.85 * sign, -0.03), 0.65, angle);
  }
  if (!arm.vine) {
    const u = pos(1.14, 0.28, 1.9);
    batch.tube([pos(0.82, 0, -0.7), pos(1, 0, -0.4), pos(1.09, 0.12, 0.36), u], [1.65, 1.3, 0.79, 0.19], oak, 8);
    for (let i = 0; i < 7; i++)
      cluster(batch, ico, at(u, i * 2.39, rand() * 3.5, 2 + rand() * 2), 3.7 + rand(), i % 2 ? fern : moss);
  }
  const tip = batch.vertex(pos(1.035, 0, -0.52), oak);
  for (let j = 0; j < side.length; j++) batch.indices.push(side[j], side[(j + 1) % side.length], tip);
  for (let i = 0; i < 10; i++) {
    const plant = pos(0.38 + rand() * 0.6, i % 2 ? 0.98 : -0.98, -0.085);
    batch.tuft(plant, 0.23 + rand() * 0.25, angle);
    if (i % 3 === 0) batch.ivy(plant, 3 + Math.floor(rand() * 5), angle);
  }
}

function vine(batch, { a, b, sag }, rand) {
  const start = new V(...a),
    end = new V(...b),
    angle = Math.atan2(b[2] - a[2], b[0] - a[0]);
  const path = (t) => at(start.clone().lerp(end, t), 0, 0, -4 * sag * t * (1 - t));
  const line = Array.from({ length: 25 }, (_, i) => path(i / 24));
  batch.tube(
    line,
    line.map((p, i) => 0.126 + 0.019 * cos(i * 0.52)),
    rgb(0x77962f),
    7
  );
  const strand = Array.from({ length: 57 }, (_, i) =>
    at(path(i / 56), angle + PI / 2, 0.116 * cos(0.93 * i), 0.116 * sin(0.93 * i))
  );
  batch.tube(
    strand,
    strand.map(() => 0.041),
    fern,
    4
  );
  for (let j = 0; j <= 20; j++) {
    const p = path(j / 20);
    if (j < 4 || j > 16) batch.tuft(p, 0.32 + rand() * 0.23, angle + 0.8);
    else batch.leaf(p, angle + (j % 2 ? 1.57 : -1.57), 0.22, 0.19, j % 2 ? fern : moss);
  }
  for (const [p, s] of [
    [start, 1],
    [end, -1],
  ]) {
    const base = at(at(p, angle, -0.48 * s, 0), angle + PI / 2, 1.24 * s, -2.98);
    const fork = at(p, angle + PI / 2, 1.29 * s, -0.65);
    const knee = at(p, angle + PI / 2, 1.46 * s, -1.7);
    batch.tube([base, knee, fork, at(p, angle + PI / 2, 0.58 * s, -0.08), p], [0.29, 0.21, 0.17, 0.14, 0.09], oak, 7);
    const bud = at(fork, angle + PI / 2, 0.32 * s, 0.89);
    batch.tube([knee, fork, bud], [0.13, 0.09, 0.028], fern);
    batch.tuft(fork, 0.56, angle);
    batch.tuft(bud, 0.74, angle, mint);
    batch.ivy(at(knee, angle + PI / 2, 0.08 * s, 0), 7, angle);
  }
}

function twig(batch, p) {
  const v = (x, y, z) => new V(p.x + x, p.y + y, p.z + z);
  const tips = [v(0.22, 1.25, 0), v(-0.35, 1.04, 0.07), v(0.56, 0.76, 0.14)];
  batch.tube([v(0, -0.35, 0), v(0.03, 0.32, 0), v(0.2, 0.62, 0), tips[0]], [0.16, 0.11, 0.08, 0.026], oak);
  batch.tube([v(0.2, 0.62, 0), v(-0.21, 0.84, 0.09), tips[1]], [0.072, 0.043, 0.025], oak);
  batch.tube([v(0.03, 0.32, 0), v(0.47, 0.52, 0.06), tips[2]], [0.09, 0.043, 0.025], oak);
  tips.forEach((tip, i) => batch.tuft(tip, 0.42, i, lit));
}

function fruit(batch, p, trees) {
  const nearest = trees.reduce((a, b) => (Math.hypot(p.x - a.x, p.z - a.z) < Math.hypot(p.x - b.x, p.z - b.z) ? a : b));
  const a = Math.atan2(nearest.z - p.z, nearest.x - p.x);
  const v = (x, y, z) => at(at(p, a, x, y), a + PI / 2, z, 0);
  const stalk = v(0.08, 1.55, 0);
  batch.tube(
    [v(0.56, -0.39, 0), v(0.71, 1, 0.04), v(0.59, 1.54, 0.08), v(0.33, 1.68, 0), stalk, v(0, 1.29, 0)],
    [0.105, 0.077, 0.064, 0.052, 0.04, 0.031],
    fern
  );
  batch.tuft(stalk, 0.48, 1.38, mint);
  const center = v(0, 1, 0);
  // Резной край колокольчика, золотистая кожура и бирюзовый язычок.
  const rings = [
    [0.01, 0.36, 0xfffdac],
    [0.17, 0.33, 0xffdc57],
    [0.28, 0.12, 0xff9c24],
    [0.43, -0.17, 0xf54552],
    [0.34, -0.16, 0xff9673],
    [0.09, -0.12, 0xffce65],
    [0.087, -0.18, 0xedfffa],
    [0.128, -0.31, 0x71fff8],
    [0.01, -0.46, 0x3cddd7],
  ];
  let prev;
  for (const [r, y, c] of rings) {
    const row = [],
      color = rgb(c);
    for (let i = 0; i < 18; i++) {
      const a = (i * TAU) / 18;
      row.push(
        batch.vertex(at(center, a, r, y + (r > 0.32 ? 0.042 * sin(6 * a) : 0)), color, 0.96 + 0.086 * cos(6 * a), LIGHT)
      );
    }
    batch.strip(prev, row, true);
    prev = row;
  }
  for (let i = 0; i < 6; i++) {
    const a = (TAU * i) / 6;
    const top = batch.vertex(at(center, a, 0.33, 0.06), lit, 1, LIGHT);
    const left = batch.vertex(at(center, a - 0.096, 0.363, 0), lit, 1, LIGHT);
    const right = batch.vertex(at(center, a + 0.096, 0.363, 0), lit, 1, LIGHT);
    const bottom = batch.vertex(at(center, a, 0.39, -0.06), lit, 1, LIGHT);
    batch.indices.push(top, left, right, left, right, bottom);
  }
}

function shoot(batch, n, ico) {
  const base = new V(...n.pos),
    a = n.angle + (PI / 2) * n.sign;
  const rand = mulberry32(781 + n.serial),
    h = n.size;
  const top = n.kind === 'top',
    down = n.kind === 'down';
  const point = (t, off = 0, rise = 0) => {
    const y = top ? t : down ? -t : 0.06 * t + 0.24 * t * t;
    const spread = top ? (n.tree === 0 ? 0.24 : 0.075) * t : down ? 0.12 * t + 0.23 * sin(t * PI) : t;
    return at(at(base, a, h * spread, rise + h * y), n.angle, off + h * 0.22 * t * t, 0);
  };
  // Шейка у кромки остаётся доступной топору даже у нижнего побега.
  const path = down
    ? [point(0, -0.2, -0.68), point(0.03, 0, 0.26), point(0.23), point(0.52), point(0.9)]
    : [point(-0.12), point(0.07), point(0.28), point(0.58), point(0.9)];
  batch.tube(path, [0.53, 0.39, 0.28, 0.19, 0.076], oak, 7);
  const c = rgb([0xd7a137, 0x88af36, 0xd78d2b, 0x61aa58][n.serial % 4]);
  for (let i = 0; i < 3; i++) {
    const t = 0.52 + i * 0.18,
      w = (i === 2 ? 0 : i === 0 ? -1 : 1) * 1.41;
    const end = point(t, w, i === 2 ? 0 : rand() * 0.65);
    batch.tube([point(t - 0.27), point(t - 0.12, w * 0.42), end], [0.19, 0.13, 0.048], oak, 5);
    if (n.tree === 0) {
      batch.tuft(at(end, a, 1.31, 0), 1.65, a, c);
      batch.tuft(at(end, a + 2.6, 1.3, 0), 1.22, a + 0.6, c);
    }
    cluster(batch, ico, end, 1.64, c);
    cluster(batch, ico, at(end, a + 0.3, 1, 0.4), 1.25, c.clone().lerp(moss, 0.3));
  }
  batch.tuft(path[1], 0.58, a);
  return top ? at(base, a, 0.31, 1.33) : at(base, a, 0.33, 0.32);
}

// Дальний силуэт сохраняет узнаваемые ярусы без тысяч побегов.
function distantMother(tree, material, ico) {
  const shape = new Batch();
  const axis = [],
    radii = [];
  for (let h = 0; h <= 128; h += 8) {
    const c = section(tree, h);
    axis.push(new V(c.x, tree.y + h, c.z));
    radii.push(c.r);
  }
  shape.tube(axis, radii, oak, 12);
  for (const b of tree.arms) {
    const path = [0, 0.35, 0.7, 1].map((t) => new V(...branchPoint(b, t, 0, -1)));
    shape.tube(path, [2.8, 2.1, 1.55, 0.65], oak, 5);
    for (let i = 1; i <= 3; i++) cluster(shape, ico, at(path[i], b.angle, 0.2, 3), 4.3, i % 2 ? fern : moss);
  }
  for (let i = 0; i < 52; i++) {
    const h = 108 + i * 0.71;
    cluster(
      shape,
      ico,
      at(tree, 2.4 * i, 28 - 14 * (i / 52), h),
      10 + 3 * sin(i),
      fern.clone().lerp(rgb(0xff994d), i / 52)
    );
  }
  return shape.mesh(material);
}

function showRange(range, show) {
  if (!range || range.visible === show) return;
  range.visible = show;
  const { start, end, indices, original } = range;
  if (show) indices.array.set(original.subarray(start, end), start);
  else indices.array.fill(0, start, end);
  indices.addUpdateRange(start, end - start);
  indices.needsUpdate = true;
}

export function buildGroveView(scene, layout) {
  const root = new T.Group(),
    material = groveMaterial(),
    ico = leafCluster();
  const far = distantMother(layout.trees[0], material, ico);
  root.add(far);
  const ranges = [],
    resin = [],
    sprouts = [],
    groups = [];
  // Геометрию каждой кроны и все её ресурсы отсекаем целиком по расстоянию.
  for (const [id, t] of layout.trees.entries()) {
    const geometry = new Batch(),
      nodes = new Batch(),
      rand = mulberry32(t.seed);
    if (t.mother) {
      motherTree(geometry, t, ico, rand);
      for (const pos of layout.blooms) bloom(geometry, pos);
    } else {
      tree(geometry, t, ico);
      for (const arm of t.arms) branch(geometry, arm, rand, ico);
    }
    const group = new T.Group();
    group.add(geometry.mesh(material));
    const spans = [];
    function record(list, i, start) {
      list[i] = { start, end: nodes.indices.length, visible: true };
      spans.push(list[i]);
    }
    layout.nodes.forEach((n, i) => {
      if (n.tree !== id) return;
      const start = nodes.indices.length;
      let drip;
      if (n.kind) drip = shoot(nodes, n, ico);
      else (n.id === 'twig' ? twig : fruit)(nodes, new V(...n.pos), layout.trees);
      record(ranges, i, start);
      if (n.kind && t.mother) {
        const base = new V(...n.pos),
          a = n.angle + (n.sign * PI) / 2;
        const tip = at(base, a, 0.23, 0.26);
        nodes.tube([at(base, a, -0.12, -0.48), tip], [0.41, 0.31], oak, 7);
        nodes.tube([tip, at(tip, a, 0.005, 0.033)], [0.28, 0.27], rgb(0xe4ac61), 7);
        nodes.tuft(tip, 0.43, a, mint);
        const first = nodes.indices.length;
        const end = at(tip, a, 0.72, n.kind === 'down' ? -0.66 : 1.04);
        nodes.tube([tip, end], [0.12, 0.06], oak, 5);
        nodes.tuft(end, 0.97, a, fern);
        record(sprouts, i, first);
      }
      if (drip) {
        const k = nodes.indices.length;
        const c = rgb(0xffad25);
        cluster(nodes, ico, drip, 0.28, c);
        cluster(nodes, ico, at(drip, 0, 0.015, -0.19), 0.17, lit);
        record(resin, i, k);
      }
    });
    const pickups = nodes.mesh(material),
      indices = pickups.geometry.index,
      original = indices.array.slice();
    for (const span of spans) Object.assign(span, { indices, original });
    group.add(pickups);
    root.add(group);
    groups.push(group);
  }
  const rand = mulberry32(2813);
  const links = layout.vines.map((v) => {
    const lines = new Batch();
    vine(lines, v, rand);
    const mesh = lines.mesh(material);
    root.add(mesh);
    return mesh;
  });

  const handle = new Batch(),
    points = [
      [-0.02, 2.1],
      [-0.35, 1.94],
      [-0.47, 1.79],
      [-0.42, 1.2],
      [-0.22, 1.06],
      [0, 1],
      [0.22, 1.06],
      [0.42, 1.2],
      [0.47, 1.79],
      [0.35, 1.94],
      [0.02, GRIP_HEIGHT],
    ];
  handle.tube(
    points.map(([x, y]) => new V(x, y, y > 2 ? 0 : 0.24)),
    points.map(() => 0.061),
    moss,
    7
  );
  const loop = handle.mesh(material);
  const grip = loop.geometry.attributes.position.setUsage(T.DynamicDrawUsage);
  const rest = grip.array.slice();
  loop.visible = false;
  root.add(loop);
  root.name = 'Роща у луча';
  root.traverse((o) => o.layers.set(VALLEY_LAYER));
  scene.add(root);
  return {
    root,
    updateRange(p) {
      const limit = LITE ? 148 : 215;
      layout.trees.forEach((t, i) => {
        const d2 = (p.x - t.x) ** 2 + (p.z - t.z) ** 2;
        groups[i].visible = d2 < limit * limit;
        if (t.mother) far.visible = !groups[i].visible;
      });
      layout.vines.forEach((v, i) => {
        links[i].visible = groups[v.startTree].visible && groups[v.endTree].visible;
      });
    },
    setNode(index, visible, rich = false, sprouting = false) {
      showRange(sprouts[index], sprouting);
      showRange(ranges[index], visible);
      showRange(resin[index], visible && rich);
    },
    setRide(x, y, z, yaw, ride) {
      // На старте и при посадке ноги героя плавно сходят с параболы.
      // Деформируем только верхний изгиб, оставляя нижнюю часть в руках.
      if (ride) {
        const { a, b, sag } = ride.vine,
          t = ride.reverse ? 1 - ride.t : ride.t;
        const dx = lerp(a[0], b[0], t) - x,
          dz = lerp(a[2], b[2], t) - z;
        const dy = lerp(a[1], b[1], t) - 4 * sag * t * (1 - t) - y - GRIP_HEIGHT;
        const u = dx * cos(yaw) - dz * sin(yaw),
          v = dx * sin(yaw) + dz * cos(yaw);
        for (let i = 0; i < grip.count; i++) {
          const k = 3 * i,
            blend = clamp((rest[k + 1] - 1.32) / 0.7, 0, 1);
          grip.setXYZ(i, rest[k] + blend * u, rest[k + 1] + blend * dy, rest[k + 2] + blend * v);
        }
        grip.needsUpdate = true;
      } else {
        grip.array.set(rest);
        grip.needsUpdate = true;
      }
      loop.position.set(x, y, z);
      loop.rotation.y = yaw;
      loop.visible = true;
    },
    hideRide() {
      loop.visible = false;
    },
  };
}
