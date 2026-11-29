# Статистика экземпляров: python3 geometry-stats.py mesa <mesa116.json> | python3 geometry-stats.py alpine <alpine.json>
# Нужны numpy и scipy. Данные PEAK в репозиторий не класть.
import json,numpy as np,sys
def summarize(name,L,M,T,tilt,face,pos):
  L,M,T,tilt,face=map(np.array,(L,M,T,tilt,face)); pos=np.array(pos)
  q=lambda a:'p10 %.1f / p50 %.1f / p90 %.1f'%tuple(np.percentile(a,[10,50,90]))
  print(f'== {name}: n={len(L)}')
  print(' longest L:',q(L)); print(' mid M:',q(M)); print(' thin T:',q(T))
  print(' L/T:',q(L/np.maximum(T,1e-3)),' L/M:',q(L/np.maximum(M,1e-3)))
  print(' long-axis tilt to horizontal deg:',q(tilt))
  h=np.histogram(tilt,bins=[0,15,30,45,60,75,90])[0]; print('  tilt hist 0-15..75-90:',(h/h.sum()*100).round().astype(int).tolist())
  print(' thin-axis vs vertical (0=flat slab,90=vertical plate):',q(face))
  h=np.histogram(face,bins=[0,20,45,70,90])[0]; print('  face hist 0-20,20-45,45-70,70-90:',(h/h.sum()*100).round().astype(int).tolist())
  # size distribution: log-scale spread
  print(' size ratio p90/p10 of L: %.1f'%(np.percentile(L,90)/np.percentile(L,10)))
  # nearest neighbour distance (centre) relative to own L
  from scipy.spatial import cKDTree
  t=cKDTree(pos); dd,ii=t.query(pos,k=2); nn=dd[:,1]
  print(' NN centre dist:',q(nn),' NN/L:',q(nn/L))
  # overlap: sphere approx radius = L/2*0.6 (inscribed-ish)
  r=(L+M)/4
  pairs=t.query_pairs(r.max()*2)
  ov=sum(1 for a,b in pairs if np.linalg.norm(pos[a]-pos[b])<(r[a]+r[b])*0.8)
  print(' pairs with centre dist < 0.8*(ra+rb) (likely interpenetrating):',ov,' per rock %.2f'%(2*ov/len(L)))
  # size of neighbour vs self: ratio of NN size
  print(' neighbour size ratio L_nn/L:',q(L[ii[:,1]]/L))
  # vertical layering: z-range
  print(' bbox x %.0f..%.0f y %.0f..%.0f z %.0f..%.0f'%(pos[:,0].min(),pos[:,0].max(),pos[:,1].min(),pos[:,1].max(),pos[:,2].min(),pos[:,2].max()))
which=sys.argv[1]
if which=='mesa':
  meshes,inst=json.load(open(sys.argv[2]))
  ext=[]
  for m in meshes:
    P=np.array(m[0]).reshape(-1,3); ext.append((P.max(0)-P.min(0), m[2]))
  rows=[]
  for e in inst:
    mid=e[0]; Mx=np.array(e[1:10]).reshape(3,3); t=e[10:13]
    ex,mat=ext[mid]
    for name,MM in (('c',Mx.T),):
      v=[MM[:,i]*ex[i] for i in range(3)]
    s=[np.linalg.norm(x) for x in v]; o=np.argsort(s)[::-1]
    long=v[o[0]]/s[o[0]]; thin=v[o[2]]/max(s[o[2]],1e-6)
    rows.append((s[o[0]],s[o[1]],s[o[2]],np.degrees(np.arcsin(min(1,abs(long[1])))),np.degrees(np.arccos(min(1,abs(thin[1])))),t,mat,mid))
  mats=sorted(set(r[6] for r in rows)); print('materials',[ (m,sum(1 for r in rows if r[6]==m)) for m in mats])
  big=[r for r in rows if r[0]>2]
  summarize('Mesa116 all >2u',[r[0] for r in big],[r[1] for r in big],[r[2] for r in big],[r[3] for r in big],[r[4] for r in big],[r[5] for r in big])
  for m in mats:
    sub=[r for r in rows if r[6]==m and r[0]>2]
    if len(sub)>40: summarize(f'Mesa116 mat {m}',[r[0] for r in sub],[r[1] for r in sub],[r[2] for r in sub],[r[3] for r in sub],[r[4] for r in sub],[r[5] for r in sub])
else:
  rows=json.load(open(sys.argv[2]))
  from collections import Counter; print(Counter(r['mat'] for r in rows).most_common(12))
  for sel in ['M_Rock_peak Snow','M_Rock_ice']:
    sub=[r for r in rows if r['mat']==sel and r['L']>1]
    if sub: summarize('Alpine114 '+sel,[r['L'] for r in sub],[r['M'] for r in sub],[r['Tn'] for r in sub],[r['tilt'] for r in sub],[r['faceTilt'] for r in sub],[[r['x'],r['y'],r['z']] for r in sub])
