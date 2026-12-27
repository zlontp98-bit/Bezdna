import * as T from '../vendor/three.min.js';
import { portrait, portraitMaterial } from './title-hero.js';

// Начало координат пейзажа — левый верхний угол rim-dawn.jpg.
// У воды, тумана и огоньков свой ход времени. Картинка остаётся неподвижной.
function landscape(scene, clock) {
  const layer=new T.Group();
  scene.add(layer);
  // Шесть узких участков с движущимися струями, без полноэкранного фильтра.
  const positions=[], uv=[], indices=[];
  for(const [x,y,w,h,dx] of [[604,194,39,106,-13],[975,169,32,115,-20],[1205,159,47,122,-26],
    [539,311,31,104,4],[544,437,55,142,8],[1089,447,52,170,-29]]) {
    const n=positions.length/3;
    positions.push(x-w/2,-y,0,x+w/2,-y,0,x-w/2+dx,-y-h,0,x+w/2+dx,-y-h,0);
    uv.push(0,0,1,0,0,1,1,1);
    indices.push(n,n+2,n+1,n+1,n+2,n+3);
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geo.setIndex(indices);
  const falls=new T.Mesh(geo,new T.ShaderMaterial({
    uniforms:{time:clock},transparent:true,depthWrite:false,
    vertexShader:`varying vec2 p;
      void main(){p=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 p; uniform float time;
      void main(){
        float x=p.x+.025*sin(10.*p.y-time*3.);
        float t=pow(p.y,.62)*14.-time*6.4;
        float a=.5+.5*sin(46.*x+sin(t+7.*x))*sin(22.*x+.4*t);
        float b=.5+.5*sin(t+sin(28.*x)*3.);
        float mask=sin(3.14159*p.x)*(1.-smoothstep(.2,1.,p.y));
        gl_FragColor=vec4(.9,.89,1.,mask*(.10+.59*a*b));
      }`
  }));
  layer.add(falls);

  // Всё свечение и низкие облака используют одну мягкую текстуру.
  const tex=document.createElement('canvas');
  tex.width=tex.height=96;
  const ctx=tex.getContext('2d'), gradient=ctx.createRadialGradient(48,48,0,48,48,48);
  for(const [p,a] of [[0,1],[.24,.65],[.6,.18],[1,0]]) gradient.addColorStop(p,'rgba(255,255,255,'+a+')');
  ctx.fillStyle=gradient;ctx.fillRect(0,0,96,96);
  const texture=new T.CanvasTexture(tex);
  function haze(parent,x,y,w,h,color,opacity,z=1) {
    const m=new T.Sprite(new T.SpriteMaterial({map:texture,color,opacity,transparent:true,depthWrite:false}));
    m.scale.set(w,h,1);m.position.set(x,y,z);parent.add(m);return m;
  }
  const lights=[[500,118,123],[386,188,89],[795,150,240]].map(([x,y,d])=>haze(layer,x,-y,d,d,0xffd982,.36));
  const clouds=[[254,294,490,93],[906,322,614,123],[1396,249,640,168],[541,418,290,67],
    [496,559,449,124],[1134,573,485,168],[1349,688,576,142]].map(([x,y,w,h])=>haze(layer,x,-y,w,h,0xfcd8fe,.27));
  // Небольшая стая над дальним акведуком.
  const wings=new T.BufferGeometry(), vertices=new Float32Array(5*18);
  wings.setAttribute('position',new T.BufferAttribute(vertices,3));
  const flock=new T.Mesh(wings,new T.MeshBasicMaterial({color:0x544070,side:T.DoubleSide,transparent:true,opacity:.73,depthWrite:false}));
  flock.frustumCulled=false;layer.add(flock);
  function move(t) {
    lights.forEach((s,i)=>s.material.opacity=.35+.16*Math.sin(t*2.7+i)+.07*Math.sin(t*4.12));
    clouds.forEach((s,i)=>{
      const x0=s.userData.x0 ??= s.position.x;
      s.position.x=x0+95*Math.sin(.28*t+i*3.4);
      s.material.opacity=.27+.105*Math.cos(.67*t+i);
    });
    for(let i=0;i<5;i++){
      const k=i%2===0?1:-1;
      const x=(t*61+930)%2270-270-i*27,y=-101+k*i*6+11*Math.sin(t*.6+i*.36);
      const w=10-i*.65,dy=w*(.28+Math.sin(t*6+i)*.51);
      for(const s of [-1,1]){
        const a=i*18+(s+1)*4.5;
        vertices[a]=x;vertices[a+1]=y;
        vertices[a+3]=x+w*s;vertices[a+4]=y+dy;
        vertices[a+6]=x+3*s;vertices[a+7]=y+dy*.57+2;
      }
    }
    wings.attributes.position.needsUpdate=true;
  }
  return {layer,move,haze};
}

export function createTitleStage(canvas) {
  const art=canvas.parentElement.querySelector('.titleArt');
  const renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true,powerPreference:'low-power'});
  renderer.setClearColor(0,0);
  const scene=new T.Scene(),camera=new T.OrthographicCamera(-1,1,.5,-.5,.1,12);
  camera.position.z=5;
  const clock={value:0}, scenery=landscape(scene,clock);
  const platform=new T.Group();
  scene.add(platform);
  scenery.haze(platform,0,.005,1.47,.182,0x331937,.77,-.7);
  for(const s of [-1,1]) scenery.haze(platform,.162*s,.003,.43,.105,0x271329,.96,-.6);
  const skin=portraitMaterial();
  let hero, lamp, angle=.34;
  function setLook(look) {
    if(hero){
      hero.root.removeFromParent();
      hero.root.traverse(m=>{if(m.isMesh)m.geometry.dispose()});
      lamp.material.dispose();
    }
    hero=portrait(look,skin);
    platform.add(hero.root);
    lamp=scenery.haze(hero.bulb,0,0,.49,.49,0xffb33b,.52,.025);
    lamp.material.blending=T.AdditiveBlending;
    dirty=true;
  }
  // Два плана тёплой пыльцы, один вызов.
  const N=68, xyz=new Float32Array(N*3), pulse=new Float32Array(N), g=new T.BufferGeometry();
  g.setAttribute('position',new T.BufferAttribute(xyz,3));
  g.setAttribute('pulse',new T.BufferAttribute(pulse,1));
  const motes=new T.Points(g,new T.ShaderMaterial({
    uniforms:{size:{value:1}},transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`attribute float pulse;uniform float size;varying float a;
      void main(){a=pulse;gl_PointSize=size*(1.+a*1.6);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying float a;void main(){float d=2.*length(gl_PointCoord-.5);
      gl_FragColor=vec4(1.,.79,.38,a*(1.-smoothstep(.03,.34,d)+.22*(1.-smoothstep(.04,1.,d))));}`
  }));
  motes.frustumCulled=false;scene.add(motes);
  let asleep=false, dirty=true, aspect=1, pointer=null, startX, startAngle, greet=-10, lastFrame=-100, t=0;
  const motion=matchMedia('(prefers-reduced-motion: reduce)');
  function resize(){
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if(asleep||!w||!h)return;
    renderer.setPixelRatio(Math.min(devicePixelRatio,2,Math.sqrt(1500000/(w*h))));
    renderer.setSize(w,h,false);
    aspect=w/h;camera.left=-aspect/2;camera.right=aspect/2;
    camera.updateProjectionMatrix();
    // У опоры ног, фона и анимации общий ориентир — середина плоской
    // площадки на иллюстрации. Слева в альбомном режиме оставляем место меню.
    const rockX=788,rockY=596;
    const size=w<=h?Math.min(.277,.57*aspect):Math.min(.348,.262*aspect);
    const x=w<=h?w/2:Math.max(w/2,.38*w+.75*size*h),y=.78*h;
    const scale=Math.max(x/rockX,(w-x)/(1680-rockX),y/rockY,(h-y)/(764-rockY));
    const left=x-rockX*scale,top=y-rockY*scale;
    art.style.backgroundSize=1680*scale+'px auto';
    art.style.backgroundPosition=left+'px '+top+'px';
    scenery.layer.scale.set(scale/h,scale/h,1);
    scenery.layer.position.set((left-w/2)/h,.5-top/h,-4);
    platform.position.set((x-w/2)/h,.5-y/h,0);
    platform.scale.setScalar(size);
    motes.material.uniforms.size.value=Math.max(4,h/108)*renderer.getPixelRatio();
    dirty=true;
  }
  new ResizeObserver(resize).observe(canvas);
  resize();
  canvas.addEventListener('pointerdown',e=>{
    if(pointer!==null||e.button!==0)return;
    pointer=e.pointerId;startX=e.clientX;startAngle=angle;
    canvas.setPointerCapture(pointer);
  });
  canvas.addEventListener('pointermove',e=>{
    if(e.pointerId!==pointer)return;
    angle=startAngle+(e.clientX-startX)*Math.PI*2/Math.max(145,canvas.clientWidth*.47);dirty=true;
  });
  canvas.addEventListener('pointerup',e=>{if(e.pointerId===pointer&&Math.abs(e.clientX-startX)<6)greet=t;});
  canvas.addEventListener('lostpointercapture',e=>{if(e.pointerId===pointer)pointer=null;});
  canvas.addEventListener('keydown',e=>{
    if(['ArrowLeft','ArrowRight'].includes(e.key)) angle+=e.key==='ArrowRight'?.2:-.2;
    else if(e.key==='Enter'||e.key===' ') greet=t;
    else return;
    dirty=true;e.preventDefault();
  });
  motion.addEventListener('change',()=>{dirty=true;});
  function draw(now){
    if(!hero||document.hidden||(!dirty&&(motion.matches||now-lastFrame<32)))return;
    if(!motion.matches)t+=Math.min(.06,(now-lastFrame)/1000);
    dirty=false;lastFrame=now;
    const time=motion.matches?0:t;
    clock.value=time;scenery.move(time);
    const age=Math.min(time-greet,(time+9)%12);
    const wave=motion.matches?0:T.MathUtils.smoothstep(age,0,.45)*(1-T.MathUtils.smoothstep(age,1.54,2.1));
    hero.root.rotation.y=angle;
    hero.pose(time,wave);
    lamp.material.opacity=.52+.145*Math.sin(time*3);
    for(let i=0;i<N;i++){
      const a=(time*(.055+.013*(i%5))+i*.618034)%1;
      xyz[i*3]=aspect*((i*.41421)%1-.5)+Math.sin(7*a+i)*.074;
      xyz[i*3+1]=a*.84-.55;
      xyz[i*3+2]=i%6===0?.73:-.87;
      pulse[i]=Math.sin(Math.PI*a)**2*(.64+.35*Math.cos(3.1*time+i));
    }
    g.attributes.position.needsUpdate=g.attributes.pulse.needsUpdate=true;
    renderer.render(scene,camera);
  }
  // Пока идёт игра, меню не видно: отдаём видеопамять его холста, а при возврате берём снова.
  function sleep(v){
    asleep=v;
    if(v)renderer.setDrawingBufferSize(1,1,1);else resize();
  }
  return {setLook,draw,sleep};
}
