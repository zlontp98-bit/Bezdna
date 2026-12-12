// Крупный план глубинника. Цвета заданы сразу в экранной палитре игры.
// Объединяем детали по суставам, чтобы пальцы, застёжки и блики не добавляли вызовов.
import * as T from '../vendor/three.min.js';

const PI = Math.PI;
const v = (...a) => new T.Vector3(...a);
const group = (parent, x, y, z) => {
  const g = new T.Group();
  parent.add(g);
  g.position.set(x, y, z);
  return g;
};

export function portraitMaterial() {
  return new T.ShaderMaterial({
    vertexColors: true,
    vertexShader: `
      attribute float gloss;
      varying vec3 base, N;
      varying float shine, height;
      void main(){
        base = color;
        shine = gloss;
        N = normalMatrix * normal;
        height = (modelMatrix * vec4(position,1.)).y;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec3 base, N;
      varying float shine, height;
      void main(){
        vec3 n=normalize(N);
        float key=dot(n,normalize(vec3(-.72,.84,.46)));
        float rim=pow(1.-clamp(n.z,0.,1.),2.);
        float top=smoothstep(-.4,.95,n.y-n.x*.4);
        float lit=smoothstep(-.55,.93,key);
        vec3 tone=base*mix(vec3(.64,.54,.73),vec3(1.09,1.,.98),lit);
        tone+=vec3(.11,.065,.13)*(1.-lit)+vec3(.07,.08,.105)*max(n.x,0.);
        tone+=vec3(.12,.046,.006)*top*lit;
        tone*=mix(.67,1.,smoothstep(.0,.24,height));
        tone+=rim*mix(vec3(.34,.21,.45),vec3(1.,.78,.40),top)*.67;
        tone+=vec3(1.,.83,.5)*pow(max(dot(n,normalize(vec3(.22,.96,.16))),0.),8.)*.38;
        float spec=max(dot(n,normalize(vec3(-.42,.63,.74))),0.);
        tone+=vec3(1.,.96,.79)*pow(spec,12.+42.*shine)*(.047+.44*shine);
        if(shine>1.5) tone=base;
        gl_FragColor=vec4(tone,1.);
      }`
  });
}

export function portrait(look, material) {
  const skin = look.color, shade = new T.Color(skin).multiplyScalar(.8).getHex();
  const cream = new T.Color(skin).lerp(new T.Color(0xffefd0),.82).getHex();
  const teal=0x218687, deep=0x115668, stitch=0x77daca, gold=0xffbc53, leather=0x864533;
  const root = new T.Group(), chest = group(root,0,.37,0), head=group(chest,0,.86,0);
  const parts = new Map();
  function add(joint, g, color, x,y,z, rx=0,ry=0,rz=0, gloss=0) {
    g.rotateX(rx).rotateY(ry).rotateZ(rz).translate(x,y,z);
    if (!parts.has(joint)) parts.set(joint,[]);
    parts.get(joint).push([g,new T.Color(color),gloss]);
  }
  function ball(j, c, x,y,z, a,b=a,d=a, tilt=0, gloss=0, n=16) {
    add(j,new T.SphereGeometry(1,n,Math.ceil(n*.7)).scale(a,b,d),c,x,y,z,0,0,tilt,gloss);
  }
  function ring(j,c,x,y,z,r,w,depth=1,tilt=0) {
    add(j,new T.TorusGeometry(r,w,8,36).scale(1,depth,1),c,x,y,z,PI/2,0,tilt,.25);
  }
  function cord(j,c,r,pts) {
    const path=new T.CatmullRomCurve3(pts.map(p=>v(...p)));
    add(j,new T.TubeGeometry(path,15,r,8),c,0,0,0);
  }
  // Небольшой рюкзак, ремни, карманы и ботинки.
  ball(chest,leather,0,.29,-.245,.346,.285,.172);
  ball(chest,0xba7142,0,.415,-.29,.35,.148,.166);
  ball(chest,skin,0,.273,0,.293,.337,.262,0,0,32);
  ball(chest,cream,0,.24,.122,.205,.251,.166,0,0,28);
  ring(chest,0x6a362d,0,.121,.009,.265,.035,.94);
  ball(chest,gold,0,.121,.275,.065,.052,.018,0,.7);
  ball(chest,leather,0,.12,.289,.039,.028,.012);
  for(const s of [-1,1]){
    const boot=group(root,s*.174,s*.008,s*.065);
    boot.rotation.y=s*.23;
    ball(boot,shade,0,.283,0,.087,.17,.085,s*.12);
    ball(boot,0x482536,0,.053,.046,.147,.054,.212);
    ball(boot,leather,0,.103,.057,.146,.094,.207,0,.17);
    ball(boot,0x633336,0,.17,0,.123,.094,.132);
    ring(boot,0xc77941,0,.205,0,.111,.023,1.08,s*.05);
    for(const dy of [0,.032]) ball(boot,0xf3bd75,0,.174+dy,.11-dy,.065,.011,.035,s*.14);
    ball(boot,gold,s*.119,.163,.061,.019,.026,.023,0,.7);
    cord(chest,leather,.035,[[s*.21,.19,.177],[s*.229,.4,.155],[s*.22,.536,0],[s*.24,.446,-.16]]);
    ball(chest,0xab653a,s*.237,.116,.147,.09,.092,.063,-s*.2);
    ball(chest,0xcb8148,s*.237,.15,.167,.091,.052,.06,-s*.2);
    ball(chest,gold,s*.237,.135,.221,.016,.016,.014,0,.7);
  }

  // Шарф с двумя свободными концами и медной застёжкой.
  const tail = group(chest,-.25,.515,-.09);
  ball(tail,deep,-.145,-.097,-.045,.23,.067,.039,.55);
  ball(tail,teal,-.196,.015,-.076,.259,.07,.046,-.06);
  for(let i=0;i<3;i++) ring(chest,[deep,teal,0x289696][i],0,.47+i*.047,.013,.26+i*.014,.068,.92,.19-i*.17);
  ring(chest,stitch,0,.49,.015,.32,.009,.942,.105);
  ball(chest,0x115262,-.201,.464,.224,.119,.099,.085);
  ball(chest,gold,-.199,.46,.294,.083,.086,.034,0,.61);
  ball(chest,deep,-.199,.46,.315,.064,.067,.022);
  add(chest,new T.OctahedronGeometry(.048).scale(.76,1.12,.45),0x6dffed,-.2,.46,.342,0,0,-.18,.9);

  // Передние лапы сгибаются в локтях, а ступни при дыхании остаются на камне.
  const arms=[];
  for(const s of [-1,1]) {
    const shoulder=group(chest,.284*s,.425,0), elbow=group(shoulder,0,-.208,0);
    ball(shoulder,skin,0,-.091,0,.075,.161,.078);
    ring(shoulder,leather,0,-.035,0,.075,.019);
    ball(elbow,skin,0,-.071,0,.064,.124,.065);
    ring(elbow,leather,0,-.11,0,.069,.023);
    ring(elbow,gold,0,-.098,0,.073,.009);
    ball(elbow,skin,0,-.177,0,.097,.097,.086);
    ball(elbow,skin,-s*.071,-.145,.048,.044,.058,.043,s*.35);
    for(let k=-1;k<=1;k++) ball(elbow,skin,k*.047,-.236+.014*k*k,.021,.036,.046,.044);
    arms.push({shoulder,elbow});
  }

  // Мягкие кончики ушей, веснушки и улыбка с одним зубом.
  ball(head,skin,0,0,0,.445,.357,.377,0,.025,48);
  for(const s of [-1,1]) {
    ball(head,skin,s*.425,.058,-.031,.076,.148,.057,-s*.97);
    ball(head,0xee8259,s*.453,.056,.014,.041,.092,.018,-s*.97);
    ball(head,0xff8674,s*.279,-.078,.279,.075,.041,.021,s*.21);
    for(const [x,y,z] of [[.263,-.065,.305],[.295,-.056,.29],[.286,-.084,.294]])
      ball(head,0xffdbac,s*x,y,z,.009);
    ball(head,shade,s*.166,.22,.262,.064,.018,.02,-s*.18);
  }
  const smile = new T.Shape();
  smile.moveTo(-.096,0); smile.quadraticCurveTo(0,-.027,.1,.011);
  smile.bezierCurveTo(.089,-.104,-.055,-.143,-.096,0);
  add(head,new T.ShapeGeometry(smile),0x401a35,0,-.09,.372,.39);
  ball(head,0xe96270,.008,-.15,.355,.042,.016,.009);
  ball(head,0xfff8de,-.028,-.119,.373,.027,.029,.012,-.08);
  const eyes=[];
  for(const s of [-1,1]) {
    const eye=group(head,s*.163,.053,.317);
    const pupil=group(eye,0,0,0);
    eye.scale.setScalar(s<0?1:.92);
    ball(eye,0x9b4838,0,.009,-.011,.141,.155,.104,0,0,24);
    ball(eye,0xfff6e5,0,0,0,.137,.147,.117,0,.14,28);
    ball(pupil,0x211c39,0,0,.09,.094,.109,.063,0,.14,24);
    ball(pupil,0x388895,0,-.027,.111,.081,.078,.045,0,.3,24);
    ball(pupil,0x100f27,0,.009,.13,.071,.089,.036,0,0,24);
    ball(pupil,0xfffeed,-.031,.054,.162,.026,.027,.01,0,2);
    ball(pupil,0xdeffff,.032,-.038,.163,.011,.012,.007,0,2);
    eyes.push({eye,pupil});
  }
  // Антенна изгибается вслед за головой.
  const lure=group(head,0,.325,0);
  cord(lure,0x974933,.017,[[0,0,0],[-.04,.138,.016],[-.158,.211,.085],[-.237,.162,.14]]);
  ball(lure,gold,-.239,.158,.14,.061,.037,.057,0,.5);
  ball(lure,0xfff29e,-.241,.106,.145,.062,.074,.061,0,2);
  ball(lure,0xfffef3,-.25,.107,.174,.046,.05,.044,0,2);
  const bulb=group(lure,-.24,.102,.143);

  for (const [j,list] of parts) {
    const n=list.reduce((a,[g])=>a+g.attributes.position.count,0);
    const p=new Float32Array(3*n), norm=new Float32Array(3*n), col=new Float32Array(3*n);
    const gloss=new Float32Array(n), index=[];
    let i=0;
    for (const [g,c,f] of list) {
      p.set(g.attributes.position.array,i*3);
      norm.set(g.attributes.normal.array,i*3);
      if(g.index) for(const k of g.index.array) index.push(k+i);
      else for(let k=0;k<g.attributes.position.count;k++) index.push(k+i);
      for(let k=0;k<g.attributes.position.count;k++,i++) { c.toArray(col,3*i); gloss[i]=f; }
    }
    const geo=new T.BufferGeometry();
    for(const [id,a] of Object.entries({position:p,normal:norm,color:col,gloss}))
      geo.setAttribute(id,new T.BufferAttribute(a,a===gloss?1:3));
    geo.setIndex(index);
    j.add(new T.Mesh(geo,material));
  }
  parts.clear();

  function pose(t,wave) {
    const breathe=Math.sin(t*2.35), sway=Math.sin(t*1.04), glance=Math.sin(t*.79+.5);
    chest.position.y=.37+.012*breathe;
    chest.rotation.set(.013*breathe,.05*sway,.028*sway-.027*wave);
    head.rotation.set(.026+.043*Math.sin(t*1.49)-.075*wave,-.21+.17*glance-.085*wave,.084+.060*sway-.13*wave);
    const blink=Math.min(1,Math.abs((t+1.18)%4.7-2.7)*10,Math.abs((t+.33)%7.9-4.1)*12);
    for(const {eye,pupil} of eyes) {
      eye.scale.y=eye.scale.x*(.085+.915*blink);
      pupil.position.set(.013*glance-.006,-.006+.007*Math.sin(t*1.67),0);
    }
    lure.rotation.z=.14*Math.sin(t*2.31-.7)+.13*wave;
    tail.rotation.z=.17*Math.sin(3*t)+.07*Math.sin(t*6);
    arms[0].shoulder.rotation.set(-.12+.05*sway,.25,-.27-.05*breathe);
    arms[0].elbow.rotation.set(-.94,.04,.57);
    arms[1].shoulder.rotation.set(-.12-.084*sway,-.17,.36+.07*breathe+1.04*wave);
    arms[1].elbow.rotation.set(-.39-.09*breathe,.06,.02+(1.11+.32*Math.sin(10*t))*wave);
  }
  return {root,bulb,pose};
}
