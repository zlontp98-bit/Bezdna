// Эксперимент: «бросаем плиты в стену» против «случайного разброса» в стволе шахты.
// Без зависимостей. node throw.mjs <seed> <mode: wall|scatter|route|line|lineroute> <outPrefix>
import fs from 'fs';
const seed = +process.argv[2] || 1, mode = process.argv[3] || 'wall', out = process.argv[4] || 'out';
function mulberry32(a){return function(){a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}
const rnd = mulberry32(seed);
const H = 1.6, V = 0.5;                         // рост героя, размер вокселя
const NX = 96, NY = 140, NZ = 96;               // 48 x 70 x 48 м
const grid = new Uint8Array(NX*NY*NZ);           // 0 пусто, 1 стена, 2 плита
const id = (x,y,z) => x + NX*(z + NZ*y);
const cx = NX*V/2, cz = NZ*V/2;
// 1) Стена: неровный цилиндр, радиус меняется по высоте и углу (не тоннель с ровными стенками)
function wallR(y, a){ return 17 + 3*Math.sin(a*2 + y*0.11) + 2*Math.sin(a*5 - y*0.23) + 2.5*Math.sin(y*0.05+seed); }
for (let y=0;y<NY;y++) for (let z=0;z<NZ;z++) for (let x=0;x<NX;x++){
  const wx=x*V-cx, wz=z*V-cz, r=Math.hypot(wx,wz), a=Math.atan2(wz,wx);
  if (r>wallR(y*V,a) || y<2) grid[id(x,y,z)]=1;
}
// 2) Сначала маршрут: спуск спиралью с локальным подъёмом. Коридор вокруг него держим свободным.
const route=[]; for(let i=0;i<=40;i++){ const t=i/40; const a=t*Math.PI*2.4+seed; const y=66-t*60 + (t>0.45&&t<0.55?4*Math.sin((t-0.45)*Math.PI/0.1):0);
  route.push([Math.cos(a)*10, y, Math.sin(a)*10]); }
const clear = (x,y,z) => { for (const p of route){ const dx=x-p[0], dz=z-p[2], dy=y-(p[1]+H); if (dx*dx+dz*dz<2.2*2.2 && dy>-H*0.6 && dy<H*1.4) return true; } return false; };
// 3) Плиты: размеры в H, логнормальный разброс, толщина отдельно от ориентации
function lognorm(m, s){ const u=1-rnd(), v=rnd(); return m*Math.exp(s*Math.sqrt(-2*Math.log(u))*Math.cos(2*Math.PI*v)); }
const slabs=[]; let floating=0, blocked=0;
const plan=[]; // режим route: сначала «посадочные» плиты под каждым узлом маршрута
if (mode==='route'||mode==='lineroute') for (let i=0;i<route.length;i+=2){ const p=route[i]; const a=Math.atan2(p[2],p[0]); const R=wallR(p[1],a); const reach=R-Math.hypot(p[0],p[2]);
  plan.push({y:p[1], a, forced:true, L:reach+2.5+ (reach+2.5)*0.4, top:p[1]}); }
function solidAt(x,y,z){ const i=Math.floor((x+cx)/V), j=Math.floor(y/V), k=Math.floor((z+cz)/V); if(i<0||j<0||k<0||i>=NX||j>=NY||k>=NZ) return 1; return grid[id(i,j,k)]; }
for (let n=0;n<260+plan.length;n++){
  let px,py,pz,dirx,dirz; const P0 = n<plan.length ? plan[n] : null;
  const y = P0 ? P0.y : 4 + rnd()*62, a = P0 ? P0.a : rnd()*Math.PI*2;
  if (mode!=='scatter'){ // точка на стене + «корень» внутрь на 35–55% длины
    const R = wallR(y,a); dirx=Math.cos(a); dirz=Math.sin(a); px=dirx*R; pz=dirz*R; py=y;
    if (mode.startsWith('line') && !P0){ // как «линейный спаунер» PEAK: луч от оси ствола, попадает и в стену, и в уже брошенные плиты
      let r=0; while(r<R && !solidAt(dirx*r,y,dirz*r)) r+=V*0.5; px=dirx*r; pz=dirz*r; }
  } else { const r=rnd()*16; px=Math.cos(a)*r; pz=Math.sin(a)*r; py=y; dirx=Math.cos(rnd()*6.28); dirz=Math.sin(rnd()*6.28); }
  let L = Math.min(9*H, Math.max(1.2*H, lognorm(4*H, 0.45))), W = L*(0.45+rnd()*0.4), T = Math.max(0.6*H, Math.min(1.8*H, lognorm(1.1*H,0.35)));
  if (P0) L = P0.L;
  const kind = P0 ? 'shelf' : rnd()<0.6 ? 'shelf' : 'rib'; // полка: тонкая ось вертикальна; ребро: тонкая ось горизонтальна
  const pitch = P0 ? 0 : kind==='shelf' ? (rnd()-0.5)*0.5 : (rnd()-0.5)*1.4; // до ±14° / ±40°
  const root = mode==='scatter' ? 0 : P0 ? L*0.3 : L*(0.35+rnd()*0.2);
  const ox = px - dirx*(L/2-root), oz = pz - dirz*(L/2-root), oy = P0 ? P0.top - T/2 : py; // центр плиты
  const s = {ox,oy,oz,dirx,dirz,L,W,T,kind,pitch};
  // вокселизация ориентированной коробки
  const cells=[]; let touchesWall=false, hitsRoute=false;
  const ux=dirx, uz=dirz, vx=-dirz, vz=dirx; const cp=Math.cos(pitch), sp=Math.sin(pitch);
  const rad = Math.hypot(L,W,T)/2;
  for (let y2=oy-rad;y2<=oy+rad;y2+=V) for (let z2=oz-rad;z2<=oz+rad;z2+=V) for (let x2=ox-rad;x2<=ox+rad;x2+=V){
    const dx=x2-ox, dy=y2-oy, dz=z2-oz;
    let a1=dx*ux+dz*uz, b1=dx*vx+dz*vz, c1=dy;               // локальные оси: вдоль, поперёк, вверх
    const a2=a1*cp+c1*sp, c2=-a1*sp+c1*cp; a1=a2; c1=c2;       // наклон
    const along=a1, wide = kind==='shelf'? b1 : c1, thick = kind==='shelf'? c1 : b1;
    // скол: края фаской 25%, верх неровный
    const e = Math.abs(along)/(L/2)+Math.abs(wide)/(W/2)*0.6;
    if (Math.abs(along)<=L/2 && Math.abs(wide)<=W/2 && Math.abs(thick)<=T/2 && e<1.35){
      const g = solidAt(x2,y2,z2); if (g===1) touchesWall=true; if (g===2) touchesWall=true;
      if (clear(x2,y2,z2)) hitsRoute=true; cells.push([x2,y2,z2]);
    }
  }
  if (hitsRoute && !P0){ blocked++; continue; }
  if (!touchesWall){ floating++; if (mode!=='scatter') continue; }
  if (mode.startsWith('line') && !P0 && kind==='shelf'){ // пост-проверка «над верхом пусто 2H» (как пост-проверка линией у PEAK)
    let blockedTop=false; for(let h=T/2+V; h<T/2+2*H; h+=V) if(solidAt(ox,oy+h,oz)){blockedTop=true;break;} if(blockedTop){ blocked++; continue; } }
  for (const [x2,y2,z2] of cells){ const i=Math.floor((x2+cx)/V), j=Math.floor(y2/V), k=Math.floor((z2+cz)/V); if(i>=0&&j>=0&&k>=0&&i<NX&&j<NY&&k<NZ && !grid[id(i,j,k)]) grid[id(i,j,k)]=2; }
  slabs.push(s);
}
// 4) Проходимость: клетка стоянки = пусто, снизу твёрдо, сверху 2H свободно (капсула 1 клетка = 0.5 м — грубо)
const HEAD = Math.ceil(H/V)+1;
const stand = new Uint8Array(NX*NY*NZ);
for (let y=1;y<NY-HEAD;y++) for (let z=1;z<NZ-1;z++) for (let x=1;x<NX-1;x++){
  if (grid[id(x,y,z)] || !grid[id(x,y-1,z)]) continue; let ok=true; for(let h=1;h<HEAD;h++) if(grid[id(x,y+h,z)]){ok=false;break;} if(ok) stand[id(x,y,z)]=1; }
// переходы: шаг ≤0.5 м, перелезть ≤1.9 м (MANTLE_MAX Bezdna), спрыгнуть ≤ 6 м
const UP = Math.round(1.9/V), DOWN = Math.round(6/V);
function bfs(start){ const seen=new Int32Array(NX*NY*NZ).fill(-1); const q=[start]; seen[start]=0; let h=0;
  while(h<q.length){ const c=q[h++]; const x=c%NX, z=Math.floor(c/NX)%NZ, y=Math.floor(c/(NX*NZ));
    for (const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]){ const x2=x+dx, z2=z+dz;
      for (let dy=-DOWN; dy<=UP; dy++){ const y2=y+dy; if(y2<1||y2>=NY) continue; const n=id(x2,y2,z2); if(!stand[n]||seen[n]>=0) continue;
        // путь вверх/вниз не через камень: проверяем колонку над нижней точкой
        let ok=true; const lo=Math.min(y,y2), hi=Math.max(y,y2)+HEAD-1; for(let yy=lo; yy<=hi; yy++){ if(grid[id(x2,yy,z2)] && yy>=y2) {ok=false;break;} } if(!ok) continue;
        seen[n]=seen[c]+1; q.push(n); } } }
  return seen; }
// старт: стоянка, ближайшая к началу маршрута
function nearestStand(p){ let best=-1,bd=1e9; for(let i=0;i<stand.length;i++) if(stand[i]){ const x=i%NX, z=Math.floor(i/NX)%NZ, y=Math.floor(i/(NX*NZ)); const d=Math.hypot(x*V-cx-p[0], y*V-p[1], z*V-cz-p[2]); if(d<bd){bd=d;best=i;} } return best; }
const s0=nearestStand(route[0]); const seen=bfs(s0);
let reach=0, bottom=0, total=0, minY=1e9; for(let i=0;i<stand.length;i++) if(stand[i]){ total++; if(seen[i]>=0){ reach++; const y=Math.floor(i/(NX*NZ)); if(y*V<8) bottom++; minY=Math.min(minY,y*V);} }
// «развилки»: сколько независимых коридоров на уровнях каждые 6 м (связные компоненты достижимых стоянок в слое)
let forks=[]; for (let yb=8; yb<66; yb+=6){ const lay=new Set(); for(let i=0;i<stand.length;i++){ if(seen[i]<0) continue; const y=Math.floor(i/(NX*NZ))*V; if(y>=yb&&y<yb+3) lay.add(i);} 
  let comps=0; const vis=new Set(); for(const c of lay){ if(vis.has(c)) continue; comps++; const st=[c]; vis.add(c); while(st.length){ const u=st.pop(); const x=u%NX, z=Math.floor(u/NX)%NZ, y=Math.floor(u/(NX*NZ)); for(const [dx,dy,dz] of [[1,0,0],[-1,0,0],[0,0,1],[0,0,-1],[1,1,0],[-1,1,0],[0,1,1],[0,1,-1],[1,-1,0],[-1,-1,0],[0,-1,1],[0,-1,-1]]){ const n=id(x+dx,y+dy,z+dz); if(lay.has(n)&&!vis.has(n)){vis.add(n);st.push(n);} } } }
  forks.push(comps); }
const res = {seed, mode, slabs:slabs.length, rejectedFloating:floating, rejectedRoute:blocked, shelves:slabs.filter(s=>s.kind==='shelf').length, ribs:slabs.filter(s=>s.kind==='rib').length,
  standCells: total, reachable: reach, reachRatio:+(reach/total).toFixed(2), reachesBottom: bottom>0, lowestReached:+minY.toFixed(1), separateLedgesPerLayer: forks};
console.log(JSON.stringify(res));
// 5) Срезы для картинки: вид сбоку (x-y) по центру и сверху на высоте 30 м
function pgm(file,w,h,f){ const b=Buffer.alloc(w*h*3); for(let j=0;j<h;j++) for(let i=0;i<w;i++){ const c=f(i,j); b[(j*w+i)*3]=c[0]; b[(j*w+i)*3+1]=c[1]; b[(j*w+i)*3+2]=c[2]; } fs.writeFileSync(file, Buffer.concat([Buffer.from(`P6 ${w} ${h} 255\n`), b])); }
const col = (g,s,r) => g===1?[70,62,58]:g===2?[150,120,95]:r?[90,200,120]:s?[60,90,70]:[18,20,26];
pgm(out+'_side.ppm', NX, NY, (i,j)=>{ const y=NY-1-j; let g=0,s=0,r=0; for(let k=NZ/2-6;k<NZ/2+6;k++){ const q=id(i,y,k); if(grid[q]&&!g) g=grid[q]; if(stand[q]) s=1; if(seen[q]>=0) r=1; } return col(g,s,r); });
pgm(out+'_top.ppm', NX, NZ, (i,k)=>{ let g=0,s=0,r=0; for(let y=Math.round(28/V); y<Math.round(34/V); y++){ const q=id(i,y,k); if(grid[q]&&!g) g=grid[q]; if(stand[q]) s=1; if(seen[q]>=0) r=1; } return col(g,s,r); });
