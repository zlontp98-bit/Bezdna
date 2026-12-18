"""blender -b --factory-startup --python-exit-code 1 --python tools/grove.py"""
from math import cos, sin, tau
from pathlib import Path
from random import Random
import bpy
from mathutils import Vector

out = Path(__file__).resolve().parents[1] / "game/assets/grove/bough.glb"
out.parent.mkdir(exist_ok=True, parents=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
rand = Random(67).random
verts, faces, colors = [], [], []


def point(pos, tint):
    colors.append((*tint, 1))
    verts.append(pos)
    return len(verts) - 1


def finish(name):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    attr = mesh.color_attributes.new(name="Tint", type="BYTE_COLOR", domain="POINT")
    for v, c in zip(attr.data, colors):
        v.color_srgb = c
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    src = nodes.new("ShaderNodeVertexColor")
    src.layer_name = "Tint"
    src.location = (-520, 200)
    mat.node_tree.links.new(src.outputs[0], nodes.get("Principled BSDF").inputs[0])
    mesh.materials.append(mat)
    verts.clear()
    faces.clear()
    colors.clear()


def offset(a, r, h):
    return Vector((cos(a) * r, sin(a) * r, h))


def petal(p, a, length, width, rise, base, tip):
    center = p + offset(a, length * .53, rise * .57)
    side = offset(a + tau / 4, width, 0)
    root = point(p, base)
    peak = point(p + offset(a, length, rise), tip)
    l, r = [point(center + side * k, tip * .84) for k in (-1, 1)]
    ridge = point(center + offset(a, 0, width * .67), tip)
    faces.extend([(root, l, ridge), (l, peak, ridge), (peak, r, ridge), (r, root, ridge)])


# Слои кроны. Светлые края, более глубокий цвет в тени и свисающие листья.
for i in range(8):
    a = 2.4 * i
    p = offset(a, .58 if i else 0, .04 + .14 * sin(i * 3.8) if i else .22)
    size = .42 + .17 * rand() if i else .72
    shade = Vector((.15, .41, .40))
    sun = Vector((.88, 1, .61)) * (.85 + .15 * rand())
    base = point(p - Vector((0, 0, size * .5)), shade)
    peak = point(p + offset(a, .12, .48 * size), sun)
    outer, inner = [], []
    for j in range(8):
        b = a + j * tau / 8
        outer.append(point(p + offset(b, size * (.84 + .3 * rand()), -.14 * rand()), shade.lerp(sun, .22 + .24 * rand())))
        inner.append(point(p + offset(b, size * .7, size * (.17 + .14 * rand())), shade.lerp(sun, .48 + .45 * rand())))
        if j in (0, 1, 7):
            petal(p + offset(b, .66 * size, .09), b, size * .75, .12, -.18 - .27 * rand(), shade, sun)
    for j in range(8):
        k = (j + 1) % 8
        faces.extend([(base, outer[k], outer[j]), (outer[j], outer[k], inner[k], inner[j]), (inner[j], inner[k], peak)])
finish("Canopy")

# Цветы памяти. Два венчика и тычинки с янтарными сердцевинами.
for ring in range(2):
    for j in range(9):
        a = (j + ring * .5) * tau / 9
        petal(offset(a, .04, 0), a, .99 - ring * .39, .24 - ring * .1,
              .34 + ring * .39 + .12 * sin(j * 7), Vector((.98, .21, .22)),
              Vector((1, .93, .61) if ring else (1, .53, .42)))
for i in range(8):
    a = i * 2.4
    petal(offset(a, 0, 0), a, .15, .08, .68 + .18 * rand(), Vector((1, .61, .09)), Vector((1, 1, .78)))
finish("Blossom")
bpy.ops.export_scene.gltf(filepath=str(out), export_format="GLB", export_animations=False, export_vertex_color="ACTIVE")
