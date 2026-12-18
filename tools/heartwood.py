"""Generate the editable loft, polar mesh data and seamless bark atlas.
blender -b --factory-startup --python-exit-code 1 --python tools/heartwood.py
"""
from pathlib import Path
from math import sin, cos, tau, exp, hypot
from mathutils import Vector
from mathutils.geometry import interpolate_bezier
import bpy
import numpy as np
import json

root = Path(__file__).resolve().parents[1]
folder = root / 'game/assets/grove'
bpy.ops.wm.read_factory_settings(use_empty=True)


def bark():
    # Wrapped value noise and two sizes of elongated, bevelled bark plates.
    rng = np.random.default_rng(625)
    n = 768
    y, x = np.indices((n, n), dtype=np.float32) / n
    def noise(w, h):
        g = rng.random((h, w), dtype=np.float32) - .5
        u, v = x*w, y*h
        i, j = u.astype(int), v.astype(int)
        a, b = u-i, v-j
        a, b = a*a*(3-2*a), b*b*(3-2*b)
        return ((1-a)*g[j,i]+a*g[j,(i+1)%w])*(1-b) + ((1-a)*g[(j+1)%h,i]+a*g[(j+1)%h,(i+1)%w])*b

    grain = noise(120, 47)
    speck = noise(420, 334)
    curl = noise(6, 4)
    flow = noise(16, 8)
    u = x + .094*curl + .024*flow + .007*noise(37, 22) + .002*grain
    v = y + .048*noise(8, 6) + .018*noise(28, 12) + .006*grain
    # Eye-shaped whorls where fibres flow round old knots.
    knots = 0
    for px, py, radius in [(.21,.35,.064),(.65,.77,.046),(.87,.15,.035),(.34,.91,.023)]:
        dx, dy = (x-px+.5)%1-.5, ((y-py+.5)%1-.5)*.62
        d = np.hypot(dx, dy) / radius
        bulge = np.exp(-d*d*.87)
        u -= dx*bulge*1.72
        knots += bulge*(.15*np.sin(d*19 + flow*2) - .21)

    def plates(cols, rows):
        grid = rng.random((rows,cols,3))
        X, Y = u*cols,v*rows
        i, j = np.floor(X).astype(int),np.floor(Y).astype(int)
        best, second, tint = 20., 20., 0.
        for a in [-1,0,1]:
            for b in [-1,0,1]:
                r = grid[(j+b)%rows,(i+a)%cols]
                d = np.hypot(X-i-a-.12-.76*r[:,:,0], Y-j-b-.12-.76*r[:,:,1])
                second = np.minimum(second,np.maximum(best,d))
                tint = np.where(d<best,r[:,:,2],tint)
                best = np.minimum(best,d)
        edge = second-best
        return np.minimum(edge*3.1,1)*(.78+.36*tint) - .48*np.exp(-edge*22)

    relief = plates(15,4)*.69 + plates(38,7)*.24 + grain*.14 + speck*.085 + knots
    light = np.clip((np.roll(relief,2,1)-np.roll(relief,-2,1))*1.6,-1,1)
    tone = np.clip(.26+.34*relief+.17*light+curl*.24+knots+speck*.09,0,1)
    palette = np.array([[36,18,33],[68,33,40],[107,53,43],[150,78,49],[196,123,69],[246,182,98],[255,224,153]])
    pixels = np.stack([np.interp(tone,np.linspace(0,1,len(palette)),ch) for ch in palette.T],-1)
    lichen = np.clip((noise(8,7)+.62*noise(25,18)+.36*grain+speck*.3-.446)*6,0,1)
    moss = np.stack([tone*131+21,tone*136+53,tone*69+34],-1)
    pixels += (moss-pixels)*lichen[:,:,None]*.92
    img = bpy.data.images.new('Янтарная кора',width=n,height=n,alpha=False)
    rgba = np.ones((n,n,4),dtype=np.float32)
    rgba[:,:,:3] = pixels/255
    img.pixels.foreach_set(rgba.ravel())
    img.file_format='JPEG'
    img.filepath_raw=str(folder/'heartwood.jpg')
    bpy.context.scene.render.image_settings.quality=94
    img.save()
    img.pack()
    return img


def loft(name, controls, rings, sides):
    # Horizontal sections of a bent, fluted bole. Save the Blender vertices
    # as radii: the game can query the surface without loading a second mesh.
    guide = [Vector(p) for p in controls]
    axis = []
    for i, p in enumerate(guide[:-1]):
        q = guide[i+1]
        a = p+(q-guide[max(0,i-1)])/6
        b = q-(guide[min(len(guide)-1,i+2)]-p)/6
        axis.extend(interpolate_bezier(p,a,b,q,rings//(len(guide)-1)+1)[:-1])
    axis.append(guide[-1])
    verts, faces, uv, data = [], [], [], []
    for i,(cx,cz,r) in enumerate(axis):
        h = i/rings*127
        phase = .023*h+.23*sin(h*.083)
        for j in range(sides):
            a = tau*j/sides
            flute = (.71*cos(5*(a-phase))+.39*sin(9*a-.13*h)+.18*cos(15*a-.33*h))
            wave = min(1,h/16,(127-h)/9)
            # Keep a climbing seam on the inside face of the main trunk.
            weight = 1-.86*max(0,cos(a-2.36))**3
            rad = r+flute*wave*weight*(1 if name=='Elder' else .58)
            verts.append((cx+rad*cos(a),-cz-rad*sin(a),h))
            if i:
                k = i*sides+j
                m = i*sides+(j+1)%sides
                faces.append((k-sides,k,m,m-sides))
                uv.extend([(j/sides*7,(h-127/rings)/10),(j/sides*7,h/10),
                           ((j+1)/sides*7,h/10),((j+1)/sides*7,(h-127/rings)/10)])
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts,[],faces)
    layer = mesh.uv_layers.new(name='Wood')
    for loop,coord in zip(layer.data,uv):
        loop.uv=coord
    obj=bpy.data.objects.new(name,mesh)
    bpy.context.collection.objects.link(obj)
    mesh.materials.append(mat)
    for i,(cx,cz,r) in enumerate(axis):
        row=[round(cx,3),round(cz,3),round(r,3)]
        for j in range(sides):
            x,y,_=mesh.vertices[i*sides+j].co
            row.append(round((hypot(x-cx,y+cz)-r)*100))
        data.append(row)
    return data


atlas=bark()
mat=bpy.data.materials.new('Живая кора')
mat.use_nodes=True
tex=mat.node_tree.nodes.new('ShaderNodeTexImage')
tex.image=atlas
tex.location=(-550,140)
mat.node_tree.links.new(tex.outputs[0],mat.node_tree.nodes.get('Principled BSDF').inputs[0])
models=[
    loft('Elder',[(0,0,10.7),(0,0,10.6),(-2,1,10.3),(-7,1,9.3),(-8,0,8.7),
         (-6,-2,9.6),(-2,-3,8.4),(-1,-2,7.3),(-3,1,7.9),(-7,3,6.6),
         (-11,3,6.2),(-12,1,5.6),(-10,0,5.1)],72,64),
    loft('Bow',[(0,0,10.7),(0,0,10.5),(-1,0,9.7),(-3,1,9.3),(-4,2,8.8),
         (-3,2,7.8),(-1,1,7.3),(1,-1,6.7),(2,-2,6)],48,32),
    loft('Spire',[(0,0,10.7),(0,0,10.6),(1,0,10),(2,0,9.2),(3,-1,9.5),
         (3,-2,8.3),(2,-3,7.6),(0,-4,7),(-2,-4,6)],48,32)
]
for i,o in enumerate(bpy.context.scene.objects):
    o.location.x=i*38
with (folder/'boles.js').open('w') as f:
    f.write('// Blender • tools/heartwood.py • x,z,r (m), radial offsets (cm)\nexport const boles = [\n')
    for rings in models:
        f.write('[\n')
        for row in rings:
            f.write(json.dumps(row,separators=(',',':'))+',\n')
        f.write('],\n')
    f.write('];\n')
