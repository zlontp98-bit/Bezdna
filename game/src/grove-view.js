import { radiusAt, section, limbPoint, skin } from './mother-tree.js';
import { loadGLB } from './glb.js';
import * as T from '../vendor/three.min.js';
import { vineY, shootSkin, branchPoint } from './grove.js';
import { LITE, mat } from './shaders.js';
import { VALLEY_LAYER, uwGround, UW } from './underworld.js';
import { FALL, GROW, SHAKE, shakeTilt, fallScale, growScale } from './chop.js';
import { mulberry32, lerp, clamp } from './noise.js';

const { sin, cos, PI } = Math,
  TAU = 2 * PI;
const V = T.Vector3,
  rgb = (n) => new T.Color(n);
const at = (p, angle, r, h) => new V(p.x + cos(angle) * r, p.y + h, p.z + sin(angle) * r);
const oak = rgb(0x7f5b42),
  fern = rgb(0x3e954f),
  moss = rgb(0x8abc45),
  mint = rgb(0x53be8c);
const lit = rgb(0xffe399);
// Оттенки коры великанов: те же, что у лесных деревьев, с холодной тенью в складках.
const wood = rgb(0xa67852),
  shade = rgb(0x4d3a4e);
// Та же мрачная кора вдалеке, где рисунка уже не видно.
const dusk = rgb(0x54433c);
const BARK = 1,
  VINE = 2,
  LEAF = 3,
  LIGHT = 4,
  END_GRAIN = 5,
  TRUNK = 6,
  LIMB = 7;

// Мягкие тени и подсветка граней запечены в цвет вершин. Для каждой
// поверхности достаточно одной выборки из уже загруженных текстур игры.
function groveMaterial() {
  return mat({
    side: T.DoubleSide,
    vertexShader: `
      attribute vec4 tint;
      varying vec3 vC;
      varying vec3 vSap;
      varying vec3 vTex;
      varying vec3 eye;
      void main(){
        vec3 w = (modelMatrix * vec4(position,1.)).xyz;
        float kind = floor(tint.a*255.+.5);
        vTex = vec3(uv,kind);
        eye = w-cameraPosition;
        if (kind == 3.) {
          vTex.xy = (w.xz + vec2(.45,.32)*w.y)*.45;

          w.x += .105 * sin(.83*uTime + .45*w.z + .2*w.y);
        }
        vec3 c = tint.rgb;
        if (kind == 4.) c *= 1.12 + .08*sin(w.z+2.6*uTime);
        float sapLight = .45+.75*dot(c,vec3(.4));
        // Кора великанов мрачная: почти без жёлтого, тёмная и холодная. До дымки, чтобы даль не чернела.
        if (kind > 5.5) c = mix(vec3(dot(c,vec3(.3,.59,.11))),c,.5)*vec3(.62,.56,.57);
        vC = applyFog(c,w);
        // Цвет сока под той же дымкой, что и кора рядом.
        vSap = mix(vec3(.27,.07,.42)*sapLight,vC,1.-exp(-.0036*length(eye)));
        gl_Position = projectionMatrix * (viewMatrix * vec4(w,1.));
      }`,
    fragmentShader: `
      // Подтёки сока на стволе. 64 дорожки по окружности (около метра каждая), в дорожке
      // капля стекает от своей трещины вниз: тонкий след и тяжёлый округлый конец.
      // Возвращает (маска, блик).
      vec2 sapRun(vec2 q){
        float h=q.y/.096;
        float x=q.x*9.142857+.22*sin(h*.55+q.x*5.)+.1*sin(h*1.7);
        float id=mod(floor(x),64.), fx=fract(x)-.5, soft=fwidth(x)*1.2+.03;
        float y=h/15.+fract(id*.618)*7.;
        float r=fract(sin(id*12.9898+floor(y)*78.233)*43758.5453);
        float fy=fract(y), end=.08+.5*fract(r*17.), top=.97-.1*fract(r*31.);
        float d=(fy-end)*15.;
        float w=.055+.075*fract(r*7.)+.20*smoothstep(1.5,.35,d)*(.6+.6*fract(r*5.));
        w*=sqrt(clamp(d/.45,0.,1.))*smoothstep(0.,.22,top-fy)*step(.5,r);
        // Капли собраны в потёки: между ними остаются чистые куски ствола.
        w*=1.35*step(.40,vnoise(vec2(floor(x)*.285714+.5,floor(y)*3.+7.)));
        float mask=smoothstep(w+soft,w-soft,abs(fx))*step(.02,w);
        // Выпуклость: к краю темнее, слева сверху мягкий блик.
        return vec2(mask, mask*smoothstep(w*.95+soft,0.,abs(fx+w*.25)));
      }
      varying vec3 vC;
      varying vec3 vSap;
      varying vec3 vTex;
      varying vec3 eye;
      void main(){
        // Мягко убираем только близкие к камере листья и мелкие веточки.
        if(vTex.z==3. || vTex.z==0.) {
          float d2 = dot(eye,eye);
          if (d2 < 9. && smoothstep(.49,9.,d2) < fract(dot(gl_FragCoord.xy, vec2(.754877,.56984)))) discard;
        }
        vec3 c = vC;
        bool giant=vTex.z>5.5;
        if (giant || (vTex.z > .5 && vTex.z < 1.5))
        {
          // Та же нарисованная кора, что у лесных деревьев. Вдалеке рисунок смягчается.
          float far=smoothstep(40.,170.,length(eye));
          vec3 plate=texture2D(uBark,vTex.xy*(giant?2.:1.)).rgb/vec3(.58,.37,.26);
          float lum=dot(plate,vec3(.333));
          c *= mix(plate*mix(vec3(1.),plate,.7),vec3(1.),far*.6);
          if(giant){
            // Сок выступает в тёмных трещинах пятнами, а на стволе стекает каплями.
            float zone=smoothstep(.42,.72,vnoise(vTex.xy*vec2(18.285714/7.,2.6)+3.));
            c=mix(c,vSap*.8,zone*smoothstep(1.04,.74,lum)*.85);
            if(vTex.z<6.5 && far<.95){
              vec2 sap=sapRun(vTex.xy);
              c=mix(c,vSap*(.46+.26*lum+.5*sap.y),sap.x*(.94-.3*far));
              c+=vSap*vec3(1.,1.3,.8)*pow(sap.y,6.)*.45*(1.-far);
            }
          }
        }
        else if(vTex.z>4.5){
          float r=length(vTex.xy);
          float detail=texture2D(uBark,vTex.xy*.11).r;
          float rings=sin(r*17.+detail*4.+sin(vTex.x*2.+vTex.y)*.86);
          c *= .71+.52*detail+.12*rings-.22*smoothstep(.72,1.,rings);
        }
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
  tube(points, radii, color, n = 5, kind = 0) {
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
        row.push(this.vertex(p, color, 0.86 + (0.24 * (p.y - points[i].y)) / r + 0.12 * cos(a), kind));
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

function treeMesh(batch, tree, rand) {
  const lichen = rgb(0x87a951);
  const gold = rgb(0xffc15c),
    coral = rgb(0xf47959),
    jade = rgb(0x237c6a);
  const bottom = tree.y;
  // Папоротники, крупные листья и светляки среди корней.
  for (let i = 0; i < (tree.mother ? 105 : 18); i++) {
    const a = i * 2.4,
      r = 12 + rand() * 12;
    if (cos(a - tree.arms[0].angle + 0.5) > 0.988) continue;
    // На отвесе растение висело бы в воздухе: ищем рядом место поровнее.
    const flat = [0, -3, 3, -6, 6].find((d) => {
      const q = at(tree, a, r + d, 0), y = uwGround(q.x, q.z);
      return r + d > 10.5 && y != null && [[0.8, 0], [-0.8, 0], [0, 0.8], [0, -0.8]].every(([u, v]) => Math.abs((uwGround(q.x + u, q.z + v) ?? 1e9) - y) < 0.6);
    });
    if (flat === undefined) continue;
    const p = at(tree, a, r + flat, 0);
    p.y = uwGround(p.x, p.z);
    batch.tuft(p, 0.58 + rand() * 1.7, a, i % 4 ? jade : mint);
    if (i % 3 === 0) {
      const end = at(p, a, 0.56, 1.5 * rand() + 0.48);
      batch.tube([p, end], [0.052, 0.028], fern, 3);
      for (let j = 0; j < 5; j++) batch.leaf(end, a + 1.26 * j, 0.29, 0.26, j % 2 ? coral : gold);
    }
  }
  const ring = (h, a, offset = 0) => {
    const c = section(tree, h);
    const r = radiusAt(c, a) + offset;
    return new V(c.x + r * cos(a), bottom + h, c.z + r * sin(a));
  };
  const n = tree.bole[0].length - 3;
  const rows = tree.bole.length - 1;
  let prev;
  for (let i = -1; i <= rows; i++) {
    const h = i < 0 ? -tree.sunk : (tree.height * i) / rows,
      row = [];
    const c = section(tree, h);
    for (let j = 0; j <= n; j++) {
      const a = (TAU * j) / n;
      const ridge = radiusAt(c, a) - c.r;
      const relief = radiusAt(c, a - 0.085) - radiusAt(c, a + 0.085);
      const warm = clamp(0.65 + 0.25 * cos(a + 0.8) + 0.2 * ridge + 0.13 * cos(a * 3 + h * 0.13), 0, 1);
      const tint = shade.clone().lerp(wood, warm);
      const mossPatch = clamp(
        0.34 - 0.39 * ridge + 0.2 * sin(a * 7 + h * 0.31) + 0.17 * cos(3 * a - h * 0.53) - 0.03 * Math.max(0, h),
        0,
        0.6
      );
      tint.lerp(fern, mossPatch);
      const k = clamp(0.93 + 0.3 * relief + 0.19 * ridge + 0.16 * sin(a * 2 + h * 0.14), 0.41, 1.38);
      const u = j / n;
      row.push(
        batch.vertex(
          ring(h, a),
          tint,
          k,
          TRUNK,
          u * 7 + 0.16 * sin(h * 0.16 + 2 * a) - h * 0.012,
          h * 0.096 + 0.12 * sin(5 * a + h * 0.09)
        )
      );
    }
    batch.strip(prev, row);
    prev = row;
  }
  const cap = section(tree, tree.height);
  // Годовые кольца на срезе. Свободный центр нужен для выхода с любой стороны.
  const core = new V(cap.x, bottom + tree.height + 0.035, cap.z);
  const endgrain = rgb(0xd0995c);
  const middle = batch.vertex(core, endgrain, 0.84, END_GRAIN);
  const rim = prev.map((index, i) => {
    const p = new V().fromArray(batch.pos, index * 3);
    const edge = endgrain.clone().lerp(lichen, 0.56 + 0.24 * cos(i * 1.7));
    return batch.vertex(p, edge, 0.76, END_GRAIN, p.x - cap.x, p.z - cap.z);
  });
  for (let i = 0; i < n; i++) batch.indices.push(rim[i], middle, rim[i + 1]);
  // Островки листвы вдоль настоящих складок, без накладных трубок.
  for (let j = 0; j < (tree.mother ? 105 : 26); j++) {
    const h = rand() * tree.height;
    const a = rand() * TAU;
    const q = ring(h, a, 0.05);
    batch.tuft(q, 0.52 + 1.06 * rand(), a, rand() < 0.4 ? mint : fern);
    if (j % 3 === 0) batch.ivy(q, 6 + Math.floor(rand() * 11), a);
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
  for (const b of [...tree.roots, ...tree.arms, ...tree.forks]) {
    const point = (t, s, h = 0) => new V(...limbPoint(b, t, s, h));
    // Продольная координата следует дуге ветви даже на крутом склоне.
    let distance = 0,
      previous = 0;
    skin(b, (a, c, d, e, j, t, dt) => {
      if (j === 0) {
        previous = distance;
        distance += point(t, 0).distanceTo(point(t - dt, 0));
      }
      const ids = [a, c, d, e].map(([x, y, z], i) => {
        const v = t - (i % 2 === 0 ? dt : 0);
        const u = (j + (i >= 2 ? 1 : 0)) * 0.25;
        const patch =
          0.44 + 0.28 * cos(x * 1.14 + z * 0.41) + 0.22 * sin(z * 1.9 + y) + 0.12 * sin(x * 0.72 - z * 0.97);
        const incline = b.steep && v * (b.length - b.base) > 3.8 && v * (b.length - b.base) < 4 + b.run;
        const green = j < 4 ? (incline ? 0.14 : 0.88) * clamp((patch - 0.24) * 2, 0, 1) : 0;
        const tint = wood
          .clone()
          .lerp(fern, 0.24 * green)
          .lerp(lichen, green * 0.6);
        const k =
          (j < 4 ? 0.98 + 0.11 * sin(PI * u) : 0.66 + 0.32 * cos(u * TAU * 0.4)) * (0.62 + 0.38 * Math.min(1, v * 3));
        if (dt === 0)
          return batch.vertex(new V(x, y, z), wood, 0.78, END_GRAIN, x * sin(b.angle) - z * cos(b.angle), y);
        return batch.vertex(
          new V(x, y, z),
          tint,
          k,
          LIMB,
          u * 0.8 + 0.06 * sin(v * 6 + b.angle),
          (i % 2 === 0 ? previous : distance) * 0.082
        );
      });
      batch.indices.push(ids[0], ids[1], ids[2], ids[2], ids[1], ids[3]);
    });
    for (const sign of [-1, 1]) {
      for (let i = 0; i <= 12; i++) {
        const t = b.split ? 0.31 + (0.69 * i) / 12 : i / 12;
        if (i < 3 || i === 12 || (!tree.mother && i % 3 !== 0)) continue;
        const p = point(t, sign * 0.91, 0.02);
        batch.tuft(p, 0.44 + 0.85 * rand(), b.angle + sign * 1.57, rand() < 0.35 ? mint : fern);
        if (i % (tree.mother ? 3 : 6) === 0 && !b.root)
          batch.ivy(point(t, sign * 1.03, -0.12), Math.floor((8 + rand() * 11) * (LITE ? 0.48 : 1)), b.angle);
        if ((i === 9 || (b.steep && (i === 6 || i === 11))) && !b.root && (b.steep || tree.mother))
          tassel(point(t, sign * 1.04, -0.14), b.angle, 3 + (b.steep ? 6 : 2) * rand());
      }
    }
  }
  // Светлые кисти растут с нижней стороны и не заслоняют траекторию прыжка.
  for (const b of tree.forks.filter((b) => b.steep)) {
    const sign = b.jumpTo ? -1 : 1;
    for (let i = 0; i < (tree.mother ? 7 : 3); i++) {
      const anchor = new V(...limbPoint(b, 0.66 + rand() * 0.32, sign * 0.91, -0.44));
      tassel(anchor, b.angle + rand(), 4 + rand() * 8);
    }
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
  cluster(batch, leafCluster(), at(p, 0, 0, 1.4), 0.45, lit);
}

function vine(batch, link, rand) {
  const { a, b } = link;
  const start = new V(...a),
    end = new V(...b),
    angle = Math.atan2(b[2] - a[2], b[0] - a[0]);
  const path = (t) => start.clone().lerp(end, t).setY(vineY(link, t));
  const line = Array.from({ length: 25 }, (_, i) => path(i / 24));
  batch.tube(
    line,
    line.map((p, i) => 0.038 + 0.004 * cos(i * 0.52)),
    rgb(0x65882d),
    7, VINE
  );
  const strand = Array.from({ length: 57 }, (_, i) =>
    at(path(i / 56), angle + PI / 2, 0.039 * cos(0.93 * i), 0.039 * sin(0.93 * i))
  );
  batch.tube(
    strand,
    strand.map(() => 0.012),
    fern,
    4, VINE
  );
  for (let j = 0; j <= 20; j++) {
    const p = path(j / 20);
    if (j < 4 || j > 16) batch.tuft(p, 0.32 + rand() * 0.23, angle + 0.8);
    else batch.leaf(p, angle + (j % 2 ? 1.57 : -1.57), 0.22, 0.19, j % 2 ? fern : moss);
  }
  const flexible = batch.pos.length / 3;
  for (const [p, s] of [
    [start, 1],
    [end, -1],
  ]) {
    const base = at(at(p, angle, -0.48 * s, 0), angle + PI / 2, 1.24 * s, -2.98);
    const fork = at(p, angle + PI / 2, 1.29 * s, -0.65);
    const knee = at(p, angle + PI / 2, 1.46 * s, -1.7);
    batch.tube([base, knee, fork, at(p, angle + PI / 2, 0.58 * s, -0.08), p], [0.16, 0.14, 0.13, 0.11, 0.09], fern, 7);
    const bud = at(fork, angle + PI / 2, 0.32 * s, 0.89);
    batch.tube([knee, fork, bud], [0.13, 0.09, 0.028], fern);
    batch.tuft(fork, 0.56, angle);
    batch.tuft(bud, 0.74, angle, mint);
    batch.ivy(at(knee, angle + PI / 2, 0.08 * s, 0), 7, angle);
  }
  return flexible;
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
  const a = n.angle + (PI / 2) * n.sign;
  const path = shootSkin(n, (a, b, c) => {
    for (const v of [a, b, c])
      batch.indices.push(
        batch.vertex(new V(...v), oak, 0.88 + 0.19 * cos(v[1] * 3 + v[0]), BARK, v[0] * 0.37 + v[2] * 0.28, v[1] * 0.45)
      );
  }).map((v) => new V(...v));
  const c = rgb([0xd7a137, 0x88af36, 0xd78d2b, 0x61aa58][n.serial % 4]);
  const end = path[3];
  cluster(batch, ico, end, 1.58, c);
  cluster(batch, ico, path[2].clone().lerp(end, 0.41), 1.2, c.clone().lerp(moss, 0.3));
  batch.tuft(end, 1.42, a, c);
  batch.tuft(path[1], 0.58, a);
  return path[1].clone().add(new V(0, 0.27, 0));
}

// Точки привязки одинаковы для двух уровней детализации. Листва растёт
// по краям и снизу, не закрывая путь по коре и просвет для прыжка.
function crowns(tree) {
  const list = [];
  for (const b of [...tree.arms, ...tree.forks]) {
    if (b.vine) continue;
    const c = b.steep ? (b.split ? 0xff8974 : 0xffcc79) : b.tier % 2 ? 0x94dc88 : 0x50c4a0;
    const size = (b.steep ? (tree.mother ? 14 : 10) : b.fork ? 4.5 : 7.5) * (1 + 0.18 * sin(b.angle * 3 + b.tier));
    const side = b.jumpTo ? -1 : 1;
    if (b.steep || (b.tier % 3 === 1 && !b.fork)) {
      const mid = new V(...limbPoint(b, 0.8, side * 0.74, -0.7));
      const dir = b.angle + side * 1.57;
      list.push({
        pos: at(mid, dir, size * 0.58, -size * 0.19),
        size: size * 0.66,
        angle: dir,
        c: b.steep ? 0xf9a555 : 0x68b97c,
      });
    }
    const p = new V(...limbPoint(b, 0.985, 0, -0.7));
    list.push({ pos: at(p, b.angle, size * 0.61, -size * 0.31), size, angle: b.angle, c });
    if (b.steep) {
      const dir = b.angle + (b.jumpTo ? -1.35 : 1.35);
      list.push({ pos: at(p, dir, size * 0.93, 0.54), size: size * 0.58, angle: dir, c: 0xffab79 });
      list.push({ pos: at(p, b.angle, size * 0.88, size * 0.16), size: size * 0.47, angle: dir, c: 0xffe684 });
    }
    if (b.steep || b.tier % 3 === 0) {
      const dir = b.angle + (b.jumpTo ? -1.57 : 1.57);
      list.push({ pos: at(p, dir, size * 0.7, -size * 0.24), size: size * 0.74, angle: dir, c });
    }
  }
  return list;
}

function distantTree(tree, material, ico, leaves) {
  const shape = new Batch(),
    axis = [],
    radii = [];
  for (let i = -1; i <= 12; i++) {
    const h = i < 0 ? -tree.sunk : (tree.height * i) / 12;
    const c = section(tree, h);
    axis.push(new V(c.x, tree.y + h, c.z));
    radii.push(c.r);
  }
  shape.tube(axis, radii, dusk, 12);
  for (const b of [...tree.arms, ...tree.forks]) {
    const path = [0, 0.16, 0.42, 0.71, 1].map((t) => new V(...branchPoint(b, t, 0, -1)));
    shape.tube(path, [2.8, 2.4, 2.1, 1.55, 0.72], dusk, 5);
  }
  for (const { pos, size, c, angle } of leaves) {
    const color = rgb(c).multiplyScalar(0.48);
    cluster(shape, ico, pos, size * 0.88, color);
    for (const dir of [-1, 1])
      cluster(shape, ico, at(pos, angle + dir * 1.64, size * 0.67, -size * 0.09), size * 0.58, color);
  }
  return shape.mesh(material);
}

// Одна модель из Blender на все кроны. Цвета и масштаб задаются по экземплярам.
function foliageMaterial() {
  return mat({
    side: T.DoubleSide,
    vertexShader: `
    attribute vec3 color;
    varying vec3 vC;
    varying vec3 eye;
    void main(){
      vec3 w=(modelMatrix*instanceMatrix*vec4(position,1.)).xyz;
      w.x+=.1*sin(.83*uTime+.45*w.z+.2*w.y);
      eye=w-cameraPosition;
      vC=applyFog((color*.76+vec3(.17,.18,.12))*instanceColor*1.22,w);
      gl_Position=projectionMatrix * (viewMatrix * vec4(w,1.));
    }`,
    fragmentShader: `
    varying vec3 vC;
    varying vec3 eye;
    void main(){
      if(dot(eye,eye)<3.) discard;
      gl_FragColor=vec4(vC,1.);
    }`,
  });
}

function foliage(group, model, material, instances, name) {
  const mesh = new T.InstancedMesh(model.parts[0], material, instances.length);
  const m = new T.Object3D();
  instances.forEach(({ pos, angle, c, size }, i) => {
    m.position.copy(pos);
    m.rotation.y = -angle;
    m.scale.set(size, size * 0.81, size);
    m.updateMatrix();
    mesh.setMatrixAt(i, m.matrix);
    mesh.setColorAt(i, rgb(c));
  });
  mesh.name = name;
  mesh.layers.set(VALLEY_LAYER);
  group.add(mesh);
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

// Шипастые лианы: ребристый стебель, обвивший его тонкий побег, шипы по бокам и снизу
// (верх чистый, по нему бегают), редкие листья и свисающие плети.
function thornMesh({ vines }, material, rand) {
  const batch = new Batch(), stem = rgb(0x4f7d3a), dark = rgb(0x2c5540), spike = rgb(0xc2cf86);
  for (const { rings, solid, hang } of vines) {
    let prev;
    for (const [i, { c, row }] of rings.entries()) {
      const tone = stem.clone().lerp(dark, 0.42 + 0.4 * sin(i * 0.9 + rings.length));
      const line = [...row, row[0]].map((q, j) => {
        const p = new V(...q), up = (p.y - c[1]) / (Math.hypot(p.x - c[0], p.y - c[1], p.z - c[2]) || 1);
        const color = up > 0.5 ? tone.clone().lerp(moss, 0.42) : tone;
        return batch.vertex(p, color, 0.84 + 0.26 * up + (j % 2 ? -0.09 : 0.06), BARK, (j / row.length) * 2, i * 0.3);
      });
      batch.strip(prev, line);
      prev = line;
    }
    if (solid) {
      const twist = rings.map(({ at: rim, r }, i) => new V(...rim(i * 0.62, r * 1.03)));
      batch.tube(twist, rings.map(({ r }) => 0.12 * r + 0.015), fern, 3, VINE);
    }
    rings.forEach(({ c, r, at: rim, axis }, i) => {
      if (i < 2 || i > rings.length - 2) return;
      for (let j = 0; j < (hang ? 0 : LITE ? 1 : 2); j++) {   // по гладкой лиане лезут, шипов на ней нет
        const a = rand() * TAU, root = new V(...rim(a, r * 0.9)), up = (root.y - c[1]) / r;
        if (up > 0.45 && Math.abs(axis[1]) < 0.75) continue;
        const tip = new V(...rim(a, r * 1.25 + 0.2 + rand() * 0.22));
        tip.y += 0.1;
        const w = 0.07 + r * 0.07, t = batch.vertex(tip, spike, 1.15, VINE);
        const foot = [0, 1, 2].map((k) => {
          const q = root.clone().add(new V(...axis).multiplyScalar(w * cos((TAU * k) / 3)));
          const s = rim(a + 0.9 * w * sin((TAU * k) / 3) / r, r * 0.9);
          return batch.vertex(new V(s[0] + q.x - root.x, s[1] + q.y - root.y, s[2] + q.z - root.z), dark, 1, VINE);
        });
        for (let k = 0; k < 3; k++) batch.indices.push(foot[k], foot[(k + 1) % 3], t);
      }
      const side = new V(...rim(rand() < 0.5 ? 0.2 : PI - 0.2, r * 0.95));
      if (i % 3 === 0) batch.tuft(side, 0.45 + r * 0.5, rand() * TAU, rand() < 0.3 ? mint : moss);
      if (solid && i % 6 === 2) batch.ivy(new V(c[0], c[1] - r * 0.8, c[2]), 5 + Math.floor(rand() * 6), rand() * TAU);
    });
  }
  return batch.mesh(material);
}

// Отдельная сетка из куска общей: её можно качать и ронять вокруг точки pivot.
function cutOut(source, ranges, pivot, material) {
  const g = new T.BufferGeometry(),
    ids = new Map(),
    index = [];
  for (const { start, end, original } of ranges)
    for (let i = start; i < end; i++) {
      const v = original[i];
      if (!ids.has(v)) ids.set(v, ids.size);
      index.push(ids.get(v));
    }
  for (const [name, { array, itemSize, normalized }] of Object.entries(source.attributes)) {
    const part = new array.constructor(ids.size * itemSize);
    for (const [from, to] of ids)
      for (let k = 0; k < itemSize; k++) part[to * itemSize + k] = array[from * itemSize + k];
    g.setAttribute(name, new T.BufferAttribute(part, itemSize, normalized));
  }
  g.setIndex(index);
  g.translate(-pivot.x, -pivot.y, -pivot.z);
  const mesh = new T.Mesh(g, material);
  mesh.position.copy(pivot);
  mesh.layers.set(VALLEY_LAYER);
  return mesh;
}

export function buildGroveView(scene, layout, thorns = []) {
  const root = new T.Group(),
    material = groveMaterial(),
    ico = leafCluster();
  // Прореживаем низкие кроны над лестницей, сохраняя физические ветви.
  const leaves = layout.trees.map(tree => crowns(tree).filter(({ pos, size }) =>
    pos.y - UW.Y0 > 34 || pos.x < UW.CX || pos.x > UW.CX + 64 || Math.abs(pos.z - UW.CZ) > size + 8
  ));
  const far = layout.trees.map((tree, i) => distantTree(tree, material, ico, leaves[i]));
  root.add(...far);
  const ranges = [],
    resin = [],
    sprouts = [],
    stumps = [],
    pickupMeshes = [],
    groups = [];
  // Геометрию каждой кроны и все её ресурсы отсекаем целиком по расстоянию.
  for (const [id, t] of layout.trees.entries()) {
    const geometry = new Batch(),
      nodes = new Batch(),
      rand = mulberry32(t.seed);
    treeMesh(geometry, t, rand);
    if (t.mother) for (const pos of layout.blooms) bloom(geometry, pos);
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
      if (n.kind) {
        const base = new V(...n.pos),
          a = n.angle + (n.sign * PI) / 2;
        const tip = at(base, a, 0.23, 0.26),
          from = nodes.indices.length;
        nodes.tube([at(base, a, -0.12, -0.48), tip], [0.41, 0.31], oak, 7);
        nodes.tube([tip, at(tip, a, 0.005, 0.033)], [0.28, 0.27], rgb(0xe4ac61), 7);
        nodes.tuft(tip, 0.43, a, mint);
        record(stumps, i, from);
        if (t.mother) {
          const first = nodes.indices.length;
          const end = at(tip, a, 0.72, n.kind === 'down' ? -0.66 : 1.04);
          nodes.tube([tip, end], [0.12, 0.06], oak, 5);
          nodes.tuft(end, 0.97, a, fern);
          record(sprouts, i, first);
        }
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
    pickupMeshes.push(pickups);
    root.add(group);
    groups.push(group);
  }
  const flowers = layout.blooms.map(([x, y, z]) => ({ pos: new V(x, y + 1.23, z), angle: 0, c: 0xffffff, size: 1.55 }));
  loadGLB(new URL('../assets/grove/bough.glb', import.meta.url))
    .then(({ nodes }) => {
      const shader = foliageMaterial();
      groups.forEach((g, i) => foliage(g, nodes.Canopy, shader, leaves[i], 'Крона'));
      foliage(groups[0], nodes.Blossom, shader, flowers, 'Цветы памяти');
    })
    .catch((error) => {
      console.warn('Упрощённая листва', error);
      groups.forEach((g, i) => {
        const batch = new Batch();
        for (const { pos, size, c } of [...leaves[i], ...(i ? [] : flowers)]) cluster(batch, ico, pos, size, rgb(c));
        const mesh = batch.mesh(material);
        mesh.layers.set(VALLEY_LAYER);
        g.add(mesh);
      });
    });
  const rand = mulberry32(2813);
  const links = layout.vines.map((v) => {
    const lines = new Batch();
    const count = vine(lines, v, rand);
    const mesh = lines.mesh(material);
    const attr = mesh.geometry.attributes.position.setUsage(T.DynamicDrawUsage);
    const restY = new Float32Array(count), weights = new Float32Array(count);
    const { a, b, length } = v;
    for (let j = 0; j < count; j++) {
      const t = ((attr.getX(j) - a[0]) * (b[0] - a[0]) + (attr.getZ(j) - a[2]) * (b[2] - a[2])) / (length * length);
      weights[j] = sin(PI * clamp(t, 0, 1));
      restY[j] = attr.getY(j);
    }
    root.add(mesh);
    return { mesh, bend(load) {
      for (let j = 0; j < count; j++) attr.setY(j, restY[j] - weights[j] * load);
      attr.needsUpdate = true;
    }};
  });
  const spikes = thorns.map((v) => {
    const mesh = thornMesh(v, material, rand);
    root.add(mesh);
    return mesh;
  });
  let active = null, load = 0, bounce = 0;
  root.name = 'Роща у луча';
  root.traverse((o) => o.layers.set(VALLEY_LAYER));
  scene.add(root);

  // Рубка побегов. Пока побег качается, падает или растёт, вместо его куска общей
  // сетки показываем отдельную копию (puppet), потом возвращаем всё на место.
  const shown = [],
    acts = new Map(),
    lean = new V();
  function paint(i) {
    const { visible, rich, sprouting } = shown[i],
      act = acts.get(i);
    showRange(sprouts[i], sprouting);
    showRange(ranges[i], visible && !act);
    showRange(resin[i], visible && rich && !act);
    showRange(stumps[i], !visible || act?.kind === 'grow');
  }
  function play(i, kind, dx = 0, dz = 0, done) {
    const n = layout.nodes[i];
    let act = acts.get(i);
    if (!act) {
      const parts = [ranges[i]];
      if (resin[i] && shown[i].rich) parts.push(resin[i]);
      const pivot = at(new V(...n.pos), n.angle + (n.sign * PI) / 2, 0.26, -0.1);
      const puppet = cutOut(pickupMeshes[n.tree].geometry, parts, pivot, material);
      groups[n.tree].add(puppet);
      acts.set(i, (act = { puppet, pivot }));
    }
    Object.assign(act, { kind, dx, dz, done, t: 0, hangs: n.kind !== 'top' });
    pose(act);
    paint(i);
  }
  function pose({ puppet, pivot, kind, dx, dz, t, hangs }) {
    let tilt = 0,
      size = 1,
      drop = 0;
    if (kind === 'shake') tilt = shakeTilt(t);
    else if (kind === 'grow') size = Math.max(1e-4, growScale(Math.min(1, t / GROW)));
    else {
      const k = Math.min(1, t / FALL);
      // Верхний побег валится на ветку, боковой и нижний срываются вниз.
      tilt = (hangs ? 0.8 : 1.5) * k * k;
      size = Math.max(1e-4, fallScale(k));
      if (hangs) drop = 4.4 * k * k;
    }
    puppet.quaternion.setFromAxisAngle(lean.set(dz, 0, -dx), tilt);
    puppet.scale.setScalar(size);
    puppet.position.copy(pivot);
    puppet.position.y -= drop;
  }
  const lasts = { shake: SHAKE, fall: FALL, grow: GROW };

  return {
    root,
    shake: (i, dx, dz) => play(i, 'shake', dx, dz),
    // done получает место, где побег упал: оттуда вылетают брёвна.
    fell: (i, dx, dz, done) => play(i, 'fall', dx, dz, done),
    animate(dt) {
      for (const [i, act] of acts) {
        act.t += dt;
        pose(act);
        if (act.t < lasts[act.kind]) continue;
        acts.delete(i);
        act.puppet.removeFromParent();
        act.puppet.geometry.dispose();
        paint(i);
        act.done?.(act.puppet.position);
      }
    },
    updateRange(p) {
      const limit = LITE ? 148 : 215;
      layout.trees.forEach((t, i) => {
        const d2 = (p.x - t.x) ** 2 + (p.z - t.z) ** 2;
        groups[i].visible = d2 < limit * limit;
        far[i].visible = !groups[i].visible && d2 < 425 * 425;
      });
      const far2 = (LITE ? 210 : 330) ** 2;
      thorns.forEach((v, i) => {
        spikes[i].visible = (p.x - v.x) ** 2 + (p.z - v.z) ** 2 < far2;
      });
      layout.vines.forEach((v, i) => {
        links[i].mesh.visible = groups[v.startTree].visible && groups[v.endTree].visible;
      });
    },
    setNode(index, visible, rich = false, sprouting = false) {
      const grown = visible && shown[index]?.visible === false;
      shown[index] = { visible, rich, sprouting };
      // Отрастает на глазах, только если рядом есть кому смотреть.
      if (grown && layout.nodes[index].kind && groups[layout.nodes[index].tree].visible) play(index, 'grow');
      else paint(index);
    },
    // Прогибаем лиану под весом героя.
    setRide(ride) {
      const link = links[layout.vines.indexOf(ride.vine)];
      if (active && active !== link) active.bend(0);
      active = link;
      load = ride.load; bounce = ride.bounce;
      active.bend(load);
    },
    hideRide(dt) {
      if (!active) return;
      // После прыжка ветвь ещё коротко пружинит, затем перестаём обновлять буфер.
      bounce -= (82 * load + 7 * bounce) * dt;
      load += bounce * dt;
      if (Math.abs(load) + Math.abs(bounce) < .008) {
        active.bend(0);
        active = null;
      } else active.bend(load);
    },
  };
}
