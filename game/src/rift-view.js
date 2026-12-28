import * as T from '../vendor/three.min.js';
import { U, LITE } from './shaders.js';
import { RX, RIM, LAKE_Y, riftFloor, randomStream } from './minegen/rift.js';
import { groundAt } from './solids.js';

// Одна геометрия на слой породы и одна на растения. Свет на камнях
// рассчитывается из текстур игры. Ни карт теней, ни отражённой сцены.
const haze = `
  uniform float uTime;
  varying vec3 w;
  float temple(){return smoothstep(176.,215.,-w.z);}
  vec3 air(vec3 color){
    float d=distance(w,cameraPosition);
    float h=clamp(.5+(w.y-cameraPosition.y)*.019,0.,1.);
    vec3 mist=mix(vec3(.09,.194,.274),vec3(.36,.66,.68),h);
    mist=mix(mist,vec3(.12,.225,.36)+h*vec3(.31,.17,.19),temple());
    return mix(color,mist,1.-exp(-.00029*d*d-.003*d));
  }`;
function shader(vertexShader, fragmentShader, opts = {}) {
  return new T.ShaderMaterial({ uniforms: U, side: T.DoubleSide, vertexShader, fragmentShader, ...opts });
}
function mesh(group, positions, material, colors) {
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  if (colors) geo.setAttribute('tint', new T.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const m = new T.Mesh(geo, material);
  group.add(m);
  return m;
}
// 128 КБ теней в расщелинах. Строим только при первом входе.
function shadeMap() {
  const W = 256,
    H = 512,
    h = new Float32Array(W * H),
    shade = new Uint8Array(W * H);
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      const t = j * 0.5 - 10;
      h[i + j * W] = groundAt(RX + i * 0.5 - 64, -t, RIM - Math.min(93, 0.45 * t));
    }
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      const k = j * W + i;
      if (i < 14 || i >= W - 14 || j < 14 || j >= H - 14) {
        shade[k] = 195;
        continue;
      }
      let ambient = 0,
        shadow = 0;
      for (const step of [2, 6, 12]) {
        for (const d of [step, -step, W * step, -W * step])
          ambient += Math.min(1, Math.max(0, (h[k + d] - h[k] - 0.34 * step) / step));
        shadow = Math.max(shadow, (h[k + step + W * (step / 2)] - h[k] - 0.6 * step) / step);
      }
      shade[k] = 255 - ambient * 11 - 87 * Math.min(shadow, 1);
    }
  const tex = new T.DataTexture(shade, W, H, T.RedFormat);
  tex.magFilter = T.LinearFilter;
  tex.minFilter = T.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}
function cliffs(group, model) {
  const pos = [],
    data = [];
  const add = (arr, type, level, variation) => {
    pos.push(...arr);
    for (let i = 0; i < arr.length; i += 3) data.push(type, level ? level - arr[i + 1] : 0, variation);
  };
  for (const [i, r] of model.rocks.entries()) {
    const k = 0.88 + (0.22 * ((i * 19) % 31)) / 31;
    add(r.cap, r.ruin ? 2 : 1, 0, k);
    add(r.sides, r.ruin ? 2 : 0, r.center[1], k);
  }
  for (let t = -22; t < 260; t += 2) {
    const p = (x, z) => [x, riftFloor(x, -z, RIM), -z];
    const a = RX - 68,
      b = RX + 68;
    add([...p(a, t), ...p(b, t), ...p(a, t + 2), ...p(b, t), ...p(b, t + 2), ...p(a, t + 2)], 0, 0, 0.7);
  }
  mesh(
    group,
    pos,
    shader(
      `
    attribute vec3 tint;
    varying vec3 w,n,k;
    void main(){w=position;n=normal;k=tint;gl_Position=projectionMatrix * (viewMatrix * vec4(w,1.));}
  `,
      haze +
        `
    uniform sampler2D uRockMtn,uGrass,uNoise,uExposure;
    varying vec3 n,k;
    float noise2(vec2 uv){return texture2D(uNoise,uv/64.).r;}
    void main(){
      vec3 N=normalize(n);
      vec3 a=abs(N); a*=a;a*=a;a/=max(.001,dot(a,vec3(1.)));
      vec3 p=w*.105;
      vec3 tex=texture2D(uRockMtn,p.zy).rgb*a.x+texture2D(uRockMtn,p.xz).rgb*a.y+texture2D(uRockMtn,p.xy).rgb*a.z;
      float grain=dot(tex,vec3(.68));
      vec2 uv=w.xz+vec2(.34,.18)*w.y;
      float fleck=noise2(uv*.63);
      float stain=noise2(uv*.17)*.68+fleck*.32;
      float canopy=noise2(w.xz*.08+vec2(.07,.025)*w.y);
      float daylight=smoothstep(.22,.75,canopy);
      float sun=clamp(dot(N,normalize(vec3(.55,.95,-.35))),0.,1.);
      float lichen=texture2D(uGrass,w.xz*.18).g*1.65;
      float moss=abs(k.x-1.)<.4?smoothstep(.22,.62,stain+.09*(grain-.85))*smoothstep(.46,.93,N.y):0.;
      float ledge=smoothstep(-.1,1.7,k.y);
      float wet=1.-smoothstep(.05,1.5,abs(w.y+639.));
      vec3 rock=mix(vec3(.105,.118,.185),vec3(.27,.295,.33),stain);
      rock*=.42+.69*grain*grain;
      if(k.x>1.5) rock=vec3(.39,.33,.32)*(.35+grain*.74);
      vec3 leaves=mix(vec3(.06,.22,.21),vec3(.31,.52,.225),daylight)*(.42+.6*lichen);
      leaves=mix(leaves,vec3(.26,.28,.45)*lichen,temple()*.78);
      vec3 col=mix(rock,leaves,moss)*k.z;
      col*=mix(vec3(.57,.71,.87),vec3(1.42,1.23,.93),sun*(.35+.75*daylight));
      col*=1.-.27*ledge;
      col+=(.014+wet*.12)*vec3(.4,.91,1.);
      // Золотая инкрустация на затопленных опорах. Прожилки и сколы
      // берём из текстуры породы. Дополнительных объектов сцены не нужно.
      if(k.x>1.5){
        float y=w.y+633.;
        float band=min(abs(y-.4),abs(y-10.4));
        float bracket=min(abs(y-.88),abs(y-9.92));
        vec2 uv=vec2(dot(w.xz,abs(N.zx)),y);
        float inlay=abs(fract(uv.x*.47)-.5)+abs(y-2.25)*.36;
        float trim=min(min(band,bracket*2.7),abs(inlay-.42)*2.);
        float gold=(1.-smoothstep(.07,.12,trim))*(.36+.7*grain);
        col+=vec3(.94,.56,.14)*gold;
        col+=vec3(.26,.65,.59)*(1.-smoothstep(.13,.25,inlay));
        col*=.83+.17*smoothstep(.02,.07,abs(fract((y+.44)*.42)-.5));
      }
      if(w.z < -211.){
        vec3 lamp=w-vec3(${RX - 2}.,-630.,-240.);
        col+=vec3(1.,.51,.18)/(1.+.066*dot(lamp,lamp));
      }
      float lantern=1./(1.+.098*dot(w-cameraPosition,w-cameraPosition));
      float ao=texture2D(uExposure,(vec2(w.x-${RX}.,-w.z)+vec2(64.25,10.25))/vec2(128.,256.)).r;
      col*=mix(vec3(.26,.39,.61),vec3(1.11,1.05,.95),ao);
      float layer=smoothstep(.86,1.,sin(w.y*1.83+stain*2.7+.28*w.x+.2*w.z));
      col*=1.-.19*layer*(1.-abs(N.y));
      col+=(col+.1)*lantern*vec3(.9,.64,.34);
      // Небольшие световые окна в камне свода.
      float ceiling=clamp(-N.y,0.,1.);
      float windowLight=smoothstep(.56,.91,canopy)*ceiling;
      col+=windowLight*mix(vec3(.08,.31,.43),vec3(1.,.86,.51),stain);
      gl_FragColor=vec4(air(col),1.);
    }`,
      { uniforms: { ...U, uExposure: { value: shadeMap() } } }
    ),
    data
  );
}

// Полоски травы, светящиеся цветы и разветвлённые корни используют общий атлас вершин.
function garden(group, model, rand) {
  const pts = [],
    cols = [],
    sparks = [];
  function tri(a, b, c, base, tip = base) {
    pts.push(...a, ...b, ...c);
    cols.push(...base, ...tip, ...tip);
  }
  const tau = Math.PI * 2;
  const ring = (x, y, z, r, a) => [x + Math.cos(a) * r, y, z + Math.sin(a) * r];
  function stem(a, b, r, s, color, light = color) {
    for (let i = 0; i < 5; i++) {
      const p = (i * tau) / 5,
        q = p + tau / 5;
      const A = ring(...a, r, p),
        B = ring(...a, r, q),
        C = ring(...b, s, p),
        D = ring(...b, s, q);
      tri(A, B, C, color, light);
      tri(B, C, D, color, light);
    }
  }
  const dark = [0.055, 0.15, 0.135],
    mint = [0.24, 0.84, 0.53],
    amber = [1.3, 0.73, 0.26],
    blue = [0.24, 1.08, 1.03];
  function tuft(x, y, z, h, tip) {
    for (let i = 0; i < 7; i++) {
      const a = i * 2.39 + z,
        l = h * (0.3 + rand());
      const b = ring(x, y + l * 0.54, z, l * 0.45, a - 0.45),
        c = ring(x, y + l * 0.54, z, l * 0.45, a + 0.45);
      tri(
        [x, y - 0.1, z],
        b,
        c,
        dark,
        tip.map((v) => v * 0.49)
      );
      tri(b, c, ring(x, y + l * 0.7, z, l, a), dark, tip);
    }
  }
  function fungus(x, y, z, h, glow) {
    const a = [x, y - 0.24, z],
      b = [x + 0.11 * h, y + h * 0.68, z];
    stem(a, b, 0.12 * h, 0.07 * h, [0.24, 0.14, 0.23], [0.72, 0.47, 0.39]);
    stem(b, [b[0], y + 0.74 * h, z], 0.41 * h, 0.4 * h, glow, glow);
    stem([b[0], y + 0.74 * h, z], [b[0], y + h, z], 0.42 * h, 0.025 * h, glow, [0.48, 0.14, 0.39]);
    sparks.push([b[0], y + 0.77 * h, z, h * 1.5, glow]);
  }
  for (const rock of model.rocks) {
    if (rock.wall || rock.ruin || rock.w < 5) continue;
    const [x, y, z] = rock.center;
    for (let j = 0; j < (LITE ? 12 : 26); j++) {
      const a = x + (rand() - 0.5) * rock.w * 1.85,
        b = z + (rand() - 0.5) * (rock.b - rock.a) * 0.95;
      const h = groundAt(a, b, y);
      if (Math.abs(h - y) > 4) continue;
      const leaf = rand() < 0.58 ? mint : [0.72, 0.79, 0.27];
      tuft(a, h, b, 0.38 + rand() * 0.78, leaf);
      if (j % 6 === 0) {
        const clr = rand() < 0.5 ? blue : amber;
        fungus(a, h, b, 0.45 + rand() * 0.94, clr);
        fungus(a + 0.45, h, b - 0.3, 0.5, clr);
      }
      for (let k = 0; k < 8; k++) {
        const c = a + rand() * 2 - 1,
          d = b + rand() * 2 - 1;
        const f = groundAt(c, d, h);
        if (Math.abs(f - h) > 0.8) continue;
        const l = 0.18 + rand() * 0.6;
        const angle = k * 2.4 + d,
          dx = Math.cos(angle),
          dz = Math.sin(angle);
        const width = 0.088 * l;
        const foot = [c, f - 0.075, d];
        const left = [c + dx * width + dz * l * 0.14, f + l * 0.5, d + dz * width - dx * l * 0.14];
        const right = [left[0] - dx * width * 2, left[1], left[2] - dz * width * 2];
        tri(
          foot,
          left,
          right,
          dark,
          leaf.map((v) => v * 0.49)
        );
        tri(
          [c + dz * l * 0.5, f + l, d - dx * l * 0.5],
          left,
          right,
          leaf,
          leaf.map((v) => v * 0.49)
        );
      }
    }
  }
  // Нависший лес растёт из свода. Силуэты корней читаются по тёплым плодам.
  for (let i = 0; i < 68; i++) {
    const t = i < 24 ? 10 + rand() * 118 : 127 + rand() * 76;
    const side = rand() < 0.5 ? -1 : 1,
      x = RX + side * ((t < 128 ? 21 : 8) + rand() * 12);
    const y = RIM - 0.45 * t,
      end = y + 4 + rand() * 14;
    let a = [x, y + 56, -t];
    const thick = 0.36 + rand() * 1.97;
    for (let j = 1; j <= 9; j++) {
      const b = [
        x + 3 * Math.sin(j * 0.7 + t) - side * j * 0.67,
        a[1] - (y + 56 - end) / 9,
        -t + Math.cos(j * 0.8 + x) * 2.6,
      ];
      stem(a, b, (thick * (10 - j)) / 7, (thick * (9 - j)) / 7, [0.09, 0.065, 0.13], [0.28, 0.19, 0.175]);
      if (j >= 5) {
        const c = ring(...b, rand() * 3.5, t + j);
        c[1] -= rand() * 4;
        stem(b, c, 0.25, 0.04, dark);
        tuft(...c, 1.35, mint);
        const bud = [c[0], c[1] - 0.42, c[2]],
          light = rand() < 0.28 ? blue : amber;
        stem(c, bud, 0.09, 0.38, dark, light);
        stem(bud, [c[0], c[1] - 0.97, c[2]], 0.38, 0.05, light, light);
        sparks.push([c[0], c[1] - 0.35, c[2], 3.7, light]);
      }
      a = b;
    }
  }
  // Веерные грибы на стенах и светлячки под сводами.
  for (const r of model.rocks) {
    if (!r.wall || !r.w || r.w < 4 || r.w > 14 || r.under || r.a < 0 || Math.abs(r.x) > 50) continue;
    // Укореняем шляпку на самой грани. На косой плите смещение
    // от центра на её примерную полуширину оставляло зазор.
    const side = r.x > 0 ? 7 : 2;
    const off = side * 18;
    for (let i = 0; i < 4; i++) {
      const t = 0.46 + 0.28 * Math.sin(i * 1.9);
      const coord = (j) => r.sides[off + j] * (1 - t) + r.sides[off + j + 6] * t;
      const size = 0.64 + rand() * 1.52;
      const cx = coord(0),
        cy = coord(1) - i * 1.83 - 1.6,
        cz = coord(2);
      const shade = i % 3 ? blue : amber;
      for (let q = 0; q < 10; q++) {
        const a = (q * tau) / 10,
          u = ring(cx, cy, cz, size, a),
          v = ring(cx, cy, cz, size, a + tau / 10);
        tri([cx, cy + 0.56, cz], u, v, [0.46, 0.13, 0.26], shade);
        tri([cx, cy - 0.46, cz], u, v, dark, shade);
      }
      sparks.push([cx, cy, cz, size * 2.2, shade]);
    }
  }
  for (const z of [-211, -240]) {
    for (let j = 0; j < 21; j++) {
      const x = RX - 12 + j,
        y = RIM - 76;
      const len = 2 + rand() * 4;
      stem([x, y, z], [x + 0.22, y - len, z], 0.085, 0.06, dark);
      tuft(x + 0.22, y - len, z, 0.68, mint);
      sparks.push([x + 0.22, y - len, z, 2.4, amber]);
    }
  }
  // Медный обруч и подвесной огонь отмечают последнюю арку.
  const center = RX - 2;
  for (let i = 0; i < 32; i++) {
    const point = (k, r) => [center + r * Math.cos((k * tau) / 32), -630 + r * Math.sin((k * tau) / 32), -240];
    const a = point(i, 2.1),
      b = point(i + 1, 2.1),
      c = point(i, 1.92),
      d = point(i + 1, 1.92);
    tri(a, b, c, [0.54, 0.21, 0.08], amber);
    tri(b, c, d, amber, [1, 0.8, 0.34]);
    if (i % 4 === 0) sparks.push([...a, 1.8, amber]);
  }
  stem([center, -620, -240], [center, -629, -240], 0.095, 0.055, [0.53, 0.32, 0.12], amber);
  stem([center, -628.7, -240], [center, -630, -240], 0.04, 0.78, amber, [1.5, 1.2, 0.72]);
  stem([center, -630, -240], [center, -631.6, -240], 0.78, 0.045, [1.5, 1.2, 0.72], amber);
  sparks.push([center, -630, -239.1, 10, amber]);
  mesh(
    group,
    pts,
    shader(
      `
    uniform float uTime;
    attribute vec3 tint; varying vec3 w,v;
    void main(){
      w=position;v=tint;
      w.x+=smoothstep(.36,1.,v.g)*.052*sin(1.75*uTime+w.z+w.y);
      gl_Position=projectionMatrix * (viewMatrix * vec4(w,1.));
    }
  `,
      haze + `varying vec3 v;void main(){ gl_FragColor=vec4(air(v),1.); }`
    ),
    cols
  );
  // При движении камеры дальние споры растворяются, всё в одном вызове.
  const glow = [],
    colors = [],
    radii = [];
  for (const [x, y, z, r, color] of sparks) {
    glow.push(x, y, z);
    colors.push(...color);
    radii.push(r);
  }
  for (let i = 0; i < (LITE ? 460 : 1150); i++) {
    const t = rand() * 244;
    glow.push(RX + rand() * 67 - 33, RIM - Math.min(91, t * 0.45) + rand() * 22 - 5, -t);
    colors.push(...(rand() < 0.52 ? blue : amber));
    radii.push(-(0.08 + rand() * 0.28));
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(glow, 3));
  geo.setAttribute('tint', new T.Float32BufferAttribute(colors, 3));
  geo.setAttribute('radius', new T.Float32BufferAttribute(radii, 1));
  const motes = new T.Points(
    geo,
    shader(
      `
    uniform float uTime;attribute vec3 tint;attribute float radius;
    varying vec4 v;
    void main(){
      vec3 p=position;
      float t=uTime*.86+p.x;
      if(radius<0.) p+=vec3(cos(t),sin(t*1.4),sin(t*.72))*.82;
      vec4 mv=viewMatrix*vec4(p,1.);
      v=vec4(tint,(radius<0.?.72+.28*sin(t*3.):.24)*(1.-smoothstep(27.,62.,-mv.z)));
      gl_PointSize=clamp(abs(radius)*605./max(.1,-mv.z),2.,115.);
      gl_Position=projectionMatrix*mv;
    }`,
      `varying vec4 v;void main(){
      float a=max(0.,1.-2.*length(gl_PointCoord-.5));gl_FragColor=vec4(v.rgb,v.a*a*a);
    }`,
      { transparent: true, depthWrite: false, blending: T.AdditiveBlending }
    )
  );
  group.add(motes);
}

// Один тонкий контур. При виде изнутри пузырь не закрывает камеру.
export function makeSail(scene) {
  const film = shader(
    `
    varying float edge; varying float height;
    void main() {
      vec4 v=modelViewMatrix*vec4(position,1.);
      edge=1.-clamp(dot(normalMatrix*normal,normalize(-v.xyz)),0.,1.);
      height=position.y;
      gl_Position=projectionMatrix*v;
    }`,
    `
    varying float edge; varying float height;
    void main() {
      vec3 tint=mix(vec3(.4,.55,1.),vec3(.64,1.,.96),smoothstep(-.7,1.,height));
      gl_FragColor=vec4(tint,.035+.87*edge*edge);
    }`,
    { side: T.FrontSide, transparent: true, depthWrite: false, blending: T.AdditiveBlending }
  );
  const bubble = new T.Mesh(new T.SphereGeometry(1.16, 22, 14), film);
  scene.add(bubble);
  return bubble;
}

export function buildRiftView(scene, model) {
  const g = new T.Group();
  scene.add(g);
  cliffs(g, model);
  garden(g, model, randomStream(419));
  const water = new T.Mesh(
    new T.PlaneGeometry(90, 64),
    shader(
      `
    varying vec3 w;void main(){ w=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix * (viewMatrix * vec4(w,1.)); }
  `,
      haze +
        `
    uniform sampler2D uNoise;
    void main(){
      vec2 q=w.xz*vec2(.15,.83);
      float rip=texture2D(uNoise,(q+sin(q.yx+uTime))*.019).r;
      float glint=pow(rip,5.);
      float gleam=1./(1.+pow(abs(w.x-${RX - 2}.+3.*(rip-.5)),2.)+.018*pow(abs(w.z+240.),2.));
      gl_FragColor=vec4(air(vec3(.055,.32,.42)+vec3(.6,.81,1.)*glint+vec3(.95,.55,.13)*gleam),.83);
    }
    `,
      { transparent: true }
    )
  );
  water.rotation.x = -Math.PI * 0.5;
  water.position.set(RX, LAKE_Y, -228);
  g.add(water);
  g.name = 'Каменный разлом';
  return g;
}
