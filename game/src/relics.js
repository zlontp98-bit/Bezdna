import * as T from '../vendor/three.min.js';
export const relics = [
  [
    'Пластина панциря',
    'Бронеспин',
    'На изломе видны шесть тонких слоёв. По светлым полосам можно узнать возраст древнего обитателя кроны.',
  ],
  [
    'Крыло светопряда',
    'Светопряд',
    'Между золотыми жилками сохранилась тончайшая перепонка. В темноте она ещё мерцает.',
  ],
  [
    'Янтарный рогач',
    'Рогач ветвей',
    'Целый жук с раздвоенными рогами. В капле застыли даже усики и пыльца на лапках.',
  ],
];
export function cabinet() {
  const scene = new T.Scene(),
    v = (...x) => new T.Vector3(...x),
    sun = new T.DirectionalLight(0xffedc4, 3.8);
  sun.position.set(-4, 6, 3);
  scene.add(sun, new T.HemisphereLight(0xfafdf7, 0xf5bda3, 1.65));
  const rim = new T.DirectionalLight(0x5cffff, 2.4);
  rim.position.set(1, 2, -1);
  scene.add(rim);
  const gold = 0xf5ac40,
    ink = 0x291937,
    teal = 0x167586,
    cyan = 0x82ffe2,
    black = 0x12162b;
  const mats = new Map(),
    sphere = new T.SphereGeometry(1, 18, 14);
  function place(parent, geom, c, x = 0, y = 0, z = 0) {
    if (typeof c === 'number') {
      if (!mats.has(c))
        mats.set(c, new T.MeshPhongMaterial({ color: c, specular: 0x5c4d48, shininess: 30, side: T.DoubleSide }));
      c = mats.get(c);
    }
    const m = new T.Mesh(geom, c);
    parent.add(m);
    m.position.set(x, y, z);
    return m;
  }
  const dot = (p, c, x, y, z, a, b = a, d = a, r = 0) => {
    let o = place(p, sphere, c, x, y, z);
    o.scale.set(a, b, d);
    o.rotation.z = r;
    return o;
  };
  const line = (p, c, r, ...pts) =>
    place(p, new T.TubeGeometry(new T.CatmullRomCurve3(pts.map((q) => v(...q))), 12, r, 6, false), c);
  const specimens = relics.map(() => {
    const g = new T.Group();
    scene.add(g);
    return g;
  });
  const [shell, wing, bug] = specimens;
  // Curved overlapping scutes with gilt edges.
  for (let j = 0; j < 6; j++) {
    const y = 0.43 - j * 0.18,
      w = [0.32, 0.48, 0.54, 0.49, 0.39, 0.255][j],
      z = 0.17 - j * 0.043;
    for (let s of [-1, 1]) {
      const a = [0, y + 0.19, z + 0.12],
        b = [s * w * 0.84, y + 0.056, z + 0.015],
        d = [s * w * 0.99, y - 0.16, z - 0.08],
        e = [0, y - 0.12, z + 0.052];
      const p = [s * w * 0.34, y + 0.044, z + 0.19];
      const g = new T.BufferGeometry().setAttribute(
        'position',
        new T.Float32BufferAttribute([a, b, d, e, p].flat(), 3)
      );
      g.setIndex([0, 1, 4, 1, 2, 4, 2, 3, 4, 3, 0, 4]);
      g.computeVertexNormals();
      place(shell, g, [0x12566c, 0x138692, 0x126975][j % 3]);
      line(shell, gold, 0.013, a, b, d);
      line(shell, ink, 0.012, d, e, a);
      dot(shell, cyan, s * w * 0.34, y + 0.02, z + 0.19, 0.032, 0.019, 0.018, -s * 0.59);
    }
  }
  shell.rotation.set(-0.16, -0.32, -0.37);
  function makeWing(p, s) {
    const pt = (x, y) => [x * s, y, 0.018 * Math.sin(y * 5)];
    const outline = [
      pt(0, -0.7),
      pt(-0.14, -0.38),
      pt(-0.23, -0.04),
      pt(-0.22, 0.39),
      pt(-0.1, 0.69),
      pt(0.05, 0.81),
      pt(0.18, 0.66),
      pt(0.285, 0.28),
      pt(0.22, -0.13),
      pt(0.14, -0.42),
      pt(0, -0.7),
    ];
    const curve = new T.CatmullRomCurve3(outline.map((q) => v(...q)));
    const pts = curve.getPoints(50),
      g = new T.BufferGeometry().setFromPoints([v(0, 0, -0.024), ...pts]);
    g.setIndex(pts.slice(1).flatMap((q, i) => [0, i + 1, i + 2]));
    g.computeVertexNormals();
    place(p, g, 0x3e96a1);
    place(p, new T.TubeGeometry(curve, 48, 0.023, 7, false), gold);
    line(p, ink, 0.018, pt(0, -0.7), pt(-0.04, -0.25), pt(0, 0.27), pt(0.05, 0.81));
    for (let k = 1; k < 10; k++) {
      let t = outline[k],
        from = pt(-0.024, t[1] * 0.92 - 0.24);
      line(p, gold, 0.011, from, pt(t[0] * s * 0.66, t[1] - 0.12), t);
    }
    for (const s of [-1, 1]) for (let i = 0; i < 5; i++) dot(p, cyan, 0.116 * s, i * 0.18 - 0.29, 0.028, 0.013);
  }
  makeWing(wing, 1);
  wing.rotation.z = -0.42;
  wing.scale.setScalar(1.09);
  // A tiny intact, six-legged canopy beetle.
  for (const s of [-1, 1]) {
    for (let j = 0; j < 3; j++) {
      const y = 0.18 - j * 0.21,
        d = 0.36 + 0.066 * j,
        t = y + 0.27 - j * 0.21;
      line(
        bug,
        black,
        0.03,
        [s * 0.09, y, 0],
        [s * d, t, 0],
        [s * (d + 0.1), t + 0.16 - j * 0.17, -0.03],
        [s * (d + 0.15), t + 0.14 - j * 0.17, 0]
      );
      dot(bug, gold, s * d, t, 0.02, 0.036);
    }
    dot(bug, teal, s * 0.125, -0.24, 0.084, 0.144, 0.36, 0.175, -s * 0.13);
    line(bug, gold, 0.01, [s * 0.12, 0.07, 0.17], [s * 0.23, -0.22, 0.205], [s * 0.09, -0.507, 0.165]);
    for (let k = 0; k < 4; k++) dot(bug, cyan, s * 0.116, -0.126 - k * 0.089, 0.254, 0.024, 0.016, 0.009);
    line(bug, ink, 0.03, [s * 0.127, 0.39, 0], [s * 0.239, 0.641, 0], [s * 0.173, 0.774, 0]);
    line(bug, gold, 0.017, [s * 0.217, 0.545, 0.015], [s * 0.12, 0.63, 0.03], [s * 0.1, 0.7, 0.03]);
    line(bug, ink, 0.013, [s * 0.125, 0.36, 0], [s * 0.35, 0.49, 0], [s * 0.435, 0.63, 0]);
    dot(bug, gold, s * 0.435, 0.63, 0, 0.026);
  }
  dot(bug, ink, 0, 0.35, 0, 0.193, 0.159, 0.138);
  dot(bug, black, 0, 0.132, 0.065, 0.258, 0.168, 0.17);
  for (let s of [-1, 1]) dot(bug, cyan, s * 0.139, 0.394, 0.103, 0.038);
  dot(bug, gold, 0, 0.15, 0.227, 0.051, 0.069, 0.032);
  bug.rotation.z = -0.33;
  const nugget = new T.IcosahedronGeometry(1, 3),
    pos = nugget.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      y = pos.getY(i),
      z = pos.getZ(i),
      w = 1 + 0.07 * Math.sin(5 * x + y * 3) * Math.cos(5 * y + z * 2) + 0.04 * Math.sin(z * 7 + x * 3);
    pos.setXYZ(i, x * 0.93 * w * (1 - 0.18 * y) + 0.084 * y, y * 1.21 * w, z * 0.735 * w);
  }
  nugget.computeVertexNormals();
  const vert =
    'varying vec3 N,P,D; void main(){vec4 p=modelViewMatrix*vec4(position,1.);N=normalMatrix*normal;P=position;D=-p.xyz;gl_Position=projectionMatrix*p;}';
  for (let front of [false, true]) {
    const material = new T.ShaderMaterial({
      vertexShader: vert,
      transparent: front,
      side: front ? T.FrontSide : T.BackSide,
      depthWrite: !front,
      fragmentShader: `
 varying vec3 N,P,D;
 void main(){
 vec3 n=normalize(N),d=normalize(D);
 float edge=pow(1.-clamp(abs(dot(n,d)),0.,1.),1.48);
 float t=clamp(.45-P.y*.36+sin(7.*P.x+P.z*4.)*.072,.0,1.);
 vec3 col=mix(vec3(.74,.20,.022),vec3(1.,.92,.34),t);
 vec3 r=reflect(-d,n);
 float h=pow(max(0.,dot(r,normalize(vec3(-.84,1.,.47)))),12.)+.84*pow(max(0.,dot(r,normalize(vec3(1.,.52,-.65)))),26.);
 if(${front}){
 col=mix(vec3(1.,.61,.045),vec3(1.,.31,.003),edge);
 col+=vec3(.23,.44,.12)*edge+vec3(.3,.55,1.)*h;
 gl_FragColor=vec4(col,clamp(.087+edge*.94+h*.95,0.,1.));
 }else{
 gl_FragColor=vec4(col+vec3(.22,.16,.012)-edge*vec3(.12,.48,.19),1.);
 }
 }`,
    });
    place(scene, nugget, material);
  }
  let state = 700;
  const rand = () => {
    state = (state * 16807) % 2147483647;
    return state / 2147483647;
  };
  for (let i = 0; i < 77; i++) {
    const a = rand() * 6.28,
      r = 0.57 + rand() * 0.28,
      q = 0.005 + 0.022 * rand() ** 3;
    dot(
      scene,
      i % 3 ? 0xffdc6b : 0xb74e0c,
      r * Math.cos(a),
      r * Math.sin(a) * 1.23,
      0.7 * (rand() - 0.5),
      q,
      q * 1.2,
      q
    );
  }
  return {
    scene,
    show(n) {
      specimens.forEach((g, i) => (g.visible = n === i));
    },
  };
}
