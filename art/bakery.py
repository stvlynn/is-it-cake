"""Small, metre-based Blender modelling vocabulary. Z up, objects face -Y."""
from math import *
import bpy
from mathutils import Vector, Matrix, Euler

_materials = {}


def mat(hex, metal=0, rough=.42):
    """Convert an sRGB paint chip into a linear Principled material."""
    if isinstance(hex, bpy.types.Material):
        return hex
    color = hex.lstrip('#')
    if len(color) == 3:
        color = ''.join(c * 2 for c in color)
    key = (color.upper(), metal, rough)
    if key in _materials:
        return _materials[key]
    def linear(v):
        return v / 12.92 if v < .04045 else ((v + .055) / 1.055)**2.4
    rgba = tuple(linear(int(color[i:i+2], 16) / 255) for i in (0, 2, 4)) + (1,)
    m = bpy.data.materials.new(f'{color} m{metal} r{rough}')
    m.diffuse_color, m.metallic, m.roughness = rgba, metal, rough
    m.use_nodes = True
    p = m.node_tree.nodes.get('Principled BSDF')
    p.inputs['Base Color'].default_value = rgba
    p.inputs['Metallic'].default_value = metal
    p.inputs['Roughness'].default_value = rough
    _materials[key] = m
    return m


def _link(data, color):
    o = bpy.data.objects.new(data.name, data)
    bpy.context.collection.objects.link(o)
    data.materials.append(mat(color))
    return o


def mesh(verts, faces, color, smooth=False):
    data = bpy.data.meshes.new('Part')
    data.from_pydata(verts, [], faces)
    data.update()
    if smooth:
        for f in data.polygons:
            f.use_smooth = True
    return _link(data, color)


def _at(obj, pos, rot):
    obj.location = pos
    obj.rotation_euler = rot
    return obj


def box(pos, size, color, bevel=0, rot=(0, 0, 0), segments=3):
    a, b, c = (s / 2 for s in size)
    verts = [(x, y, z) for z in (-c, c) for x,y in ((-a,-b),(a,-b),(a,b),(-a,b))]
    faces = [(3,2,1,0),(4,5,6,7)] + [(i,(i+1)%4,(i+1)%4+4,i+4) for i in range(4)]
    o = mesh(verts, faces, color, bevel > 0)
    if bevel > 0:
        mod = o.modifiers.new('Radius', 'BEVEL')
        mod.width = min(bevel, .999 * min(a, b, c))
        mod.segments = segments
        o.modifiers.new('Planar faces', 'WEIGHTED_NORMAL').weight = 80
    return _at(o, pos, rot)


def lathe(pos, profile, color, rot=(0,0,0), segments=40, smooth=True, cap=True):
    """Spin (radius, z) pairs, bottom to top. Use cap=False for open tubing."""
    verts, faces = [], []
    n = segments
    for r,z in profile:
        verts.extend((r*cos(tau*i/n), r*sin(tau*i/n), z) for i in range(n))
    for k in range(len(profile)-1):
        for i in range(n):
            a,b = k*n+i, k*n+(i+1)%n
            faces.append((a,b,b+n,a+n))
    if cap:
        faces.extend((tuple(reversed(range(n))), tuple(range(len(verts)-n,len(verts)))))
    o = mesh(verts, faces, color, smooth)
    if cap:
        for f in o.data.polygons[-2:]:
            f.use_smooth = False
    return _at(o,pos,rot)


def cyl(pos, radius, depth, color, rot=(0,0,0), bevel=0, segments=40):
    h = depth/2
    b = min(bevel, .99*h, radius*.99)
    p = [(radius, -h), (radius, h)]
    if b > 0:
        p = [(radius-b,-h),(radius-.293*b,-h+.293*b),(radius,-h+b),
             (radius,h-b),(radius-.293*b,h-.293*b),(radius-b,h)]
    return lathe(pos, p, color, rot, segments)


def ball(pos, radii, color, rot=(0,0,0), segments=24, rings=12):
    x,y,z = (radii,)*3 if isinstance(radii,(float,int)) else radii
    n = segments
    verts, faces = [(0,0,-z)], []
    for k in range(1,rings):
        p = pi*k/rings
        verts.extend((x*sin(p)*cos(tau*i/n),y*sin(p)*sin(tau*i/n),-z*cos(p))
                     for i in range(n))
    end = len(verts)
    verts.append((0,0,z))
    for i in range(n):
        j = (i+1)%n
        faces += [(0,1+j,1+i),(end,end-n+i,end-n+j)]
        for k in range(rings-2):
            a,b = 1+k*n+i,1+k*n+j
            faces.append((a,b,b+n,a+n))
    return _at(mesh(verts,faces,color,True),pos,rot)


def torus(pos, major, minor, color, rot=(0,0,0), segments=48, sides=8):
    verts, faces = [], []
    for i in range(segments):
        t = tau*i/segments
        for j in range(sides):
            a = tau*j/sides
            r = major+minor*cos(a)
            verts.append((r*cos(t),r*sin(t),minor*sin(a)))
            u,v = i*sides, ((i+1)%segments)*sides
            k = (j+1)%sides
            faces.append((u+j,v+j,v+k,u+k))
    return _at(mesh(verts,faces,color,True),pos,rot)


def tube(points, radius, color, cyclic=False, sides=8):
    pts = [Vector(p) for p in points]
    if cyclic and (pts[0]-pts[-1]).length < 1e-7:
        pts.pop()
    n = len(pts)
    verts, faces = [], []
    up = None
    for i, p in enumerate(pts):
        a = pts[i-1] if cyclic or i else p
        b = pts[(i+1)%n] if cyclic or i<n-1 else p
        t = ((p-a).normalized() + (b-p).normalized()).normalized()
        if up is None or abs(up.dot(t)) > .999:
            up = t.orthogonal().normalized()
        left = t.cross(up).normalized()
        up = left.cross(t)
        r = radius if isinstance(radius,(float,int)) else radius[i]
        for j in range(sides):
            u = tau*j/sides
            verts.append(tuple(p + r*(up*cos(u) + left*sin(u))))
            if i or cyclic:
                a,b = ((i-1)%n)*sides, i*sides
                k = (j+1)%sides
                faces.append((a+j,a+k,b+k,b+j))
    if not cyclic:
        faces.extend((tuple(reversed(range(sides))), tuple(range((n-1)*sides,n*sides))))
    return mesh(verts,faces,color,True)


def label(text, pos, size, color, rot=(pi/2,0,0), depth=.00015):
    data = bpy.data.curves.new('Lettering', 'FONT')
    data.body = text
    data.align_x = 'CENTER'
    data.align_y = 'CENTER'
    data.size = size
    data.resolution_u = 4
    data.extrude = depth
    return _at(_link(data,color), pos, rot)
