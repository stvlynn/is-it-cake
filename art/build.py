"""Blender 4.5 LTS, headless. Build all props or name a subset after '--'.

A small glTF writer retains corner normals across the bisection and shares
accessors across both angles. A material palette is baked into COLOR_0 so a
whole cake with sprinkles can render with a single primitive per half.
"""
from collections import defaultdict
import json
from math import radians
from pathlib import Path
import struct
import sys

import bpy
from mathutils import Vector, Matrix
from mathutils.geometry import tessellate_polygon

ART = Path(__file__).resolve().parent
sys.path.insert(0, str(ART))
OUT = ART.parent/'public'/'models'
NAMES = ('can','camera','strawberry','headset','knife',
         'keyboard','shoe','melon','plunger','slippers','phone','broccoli')
ANGLES = (0, radians(25))
EPS = 1e-7


def surface(material):
    """Quantise surface response, preserving each paint colour separately."""
    if material.metallic >= .45:
        style = 'alloy'
    elif material.roughness < .28:
        style = 'glaze'
    elif material.roughness >= .61:
        style = 'crumb'
    else:
        style = 'satin'
    return (style, tuple(round(v * 65535) for v in material.diffuse_color[:3]))


class Glb:
    VERT = struct.Struct('<6f4H')
    PBR = {'alloy': (.68, .3), 'glaze': (.12, .19),
           'satin': (0, .42), 'crumb': (0, .71)}

    def __init__(self):
        self.points, self.normals, self.colors = [], [], []
        self.lookup = {}
        self.parts = {}
        self.data = bytearray()
        self.g = {'asset': {'version':'2.0','generator':'Bakery / Blender '+bpy.app.version_string},
                  'scene':0, 'scenes':[{'nodes':[]}], 'nodes':[], 'meshes':[],
                  'materials':[], 'accessors':[], 'bufferViews':[]}

    def tri(self, name, paint, a, b, c):
        style, color = paint
        idx = self.parts.setdefault(name, {}).setdefault(style, [])
        for p, normal in (a,b,c):
            # The conversion is a rotation. Preserve winding and glTF's metre units.
            point = (p.x, p.z, -p.y)
            n = (normal.x, normal.z, -normal.y)
            key = (point,n,color)
            k = self.lookup.get(key)
            if k is None:
                k = len(self.points)
                self.lookup[key] = k
                self.points.append(point)
                self.normals.append(n)
                self.colors.append(color)
            idx.append(k)

    def accessor(self, view, count, component, kind, **kw):
        accs = self.g['accessors']
        accs.append(dict(bufferView=view, count=count, componentType=component, type=kind, **kw))
        return len(accs)-1

    def write(self, path):
        g, data = self.g, self.data
        n = len(self.points)
        for p,normal,c in zip(self.points,self.normals,self.colors):
            data.extend(self.VERT.pack(*p,*normal,*c,65535))
        g['bufferViews'].append(dict(buffer=0,byteLength=len(data),target=34962,
                                     byteStride=self.VERT.size))
        xyz = list(zip(*self.points))
        attr = dict(POSITION=self.accessor(0,n,5126,'VEC3',min=list(map(min,xyz)),max=list(map(max,xyz))),
                    NORMAL=self.accessor(0,n,5126,'VEC3',byteOffset=12),
                    COLOR_0=self.accessor(0,n,5123,'VEC4',byteOffset=24,normalized=True))
        ids = {}
        tris = 0
        for name, styles in self.parts.items():
            primitives = []
            g['scenes'][0]['nodes'].append(len(g['nodes']))
            g['nodes'].append(dict(name=name,mesh=len(g['meshes'])))
            g['meshes'].append(dict(name=name,primitives=primitives))
            for style,indices in styles.items():
                if style not in ids:
                    ids[style] = len(g['materials'])
                    m,r = self.PBR[style]
                    g['materials'].append(dict(name=style,pbrMetallicRoughness={
                        'metallicFactor':m,'roughnessFactor':r}))
                tris += len(indices)//3
                short = max(indices) <= 65535
                raw = struct.pack('<%d%s' % (len(indices), 'H' if short else 'I'), *indices)
                view = len(g['bufferViews'])
                g['bufferViews'].append(dict(buffer=0,byteOffset=len(data),
                                              byteLength=len(raw),target=34963))
                data.extend(raw)
                data.extend(bytes(-len(data)%4))
                acc = self.accessor(view,len(indices),5123 if short else 5125,'SCALAR')
                primitives.append(dict(attributes=attr,indices=acc,material=ids[style]))
        g['buffers'] = [{'byteLength':len(data)}]
        doc = json.dumps(g,separators=(',',':')).encode()
        doc += b' ' * (-len(doc)%4)
        header = struct.pack('<4sIII4s', b'glTF',2,28+len(doc)+len(data),len(doc),b'JSON')
        path.write_bytes(header+doc+struct.pack('<I4s',len(data),b'BIN\0')+data)
        print(f'{path.name}: {len(self.parts)} nodes, {n} vertices, {tris} tris (all variants), '
              f'{path.stat().st_size/1024:.0f} KiB', flush=True)


def evaluated(obj, deps, rotate=None):
    """Freeze evaluated Blender modifiers, text and split normals."""
    o = obj.evaluated_get(deps)
    m = o.to_mesh()
    world = o.matrix_world
    if rotate is not None:
        world = rotate @ world
    rot = world.to_3x3().inverted_safe().transposed()
    positions = [world @ v.co for v in m.vertices]
    normals = [(rot @ n.vector).normalized() for n in m.corner_normals]
    palette = [surface(mat) for mat in m.materials]
    flipped = world.to_3x3().determinant() < 0
    for tri in m.loop_triangles:
        if tri.area < 1e-15:
            continue
        corners = [(positions[i], normals[l]) for i,l in zip(tri.vertices,tri.loops)]
        if flipped:
            corners.reverse()
        yield palette[tri.material_index], corners
    o.to_mesh_clear()


def boundary_loops(edges):
    """Walk the cut segments of each closed component, welding at 0.1µm."""
    points, neighbours = {}, defaultdict(set)
    for p,q in edges:
        a,b = (tuple(round(x,7) for x in v) for v in (p,q))
        if a != b:
            points[a],points[b] = p,q
            neighbours[a].add(b)
            neighbours[b].add(a)
    for start in sorted(neighbours):
        while neighbours[start]:
            loop = [points[start]]
            at = start
            while neighbours[at]:
                nxt = min(neighbours[at])
                neighbours[at].remove(nxt)
                neighbours[nxt].remove(at)
                at = nxt
                if at == start:
                    if len(loop) >= 3:
                        yield loop
                    break
                loop.append(points[at])


def cut(glb, triangles, variant, axis, lift):
    """Clip once on each side, interpolating normals to keep intact seams invisible."""
    edges = []
    names = {1:f'shell{variant}R',-1:f'shell{variant}L'}
    low, high = False, False
    for paint, corners in triangles:
        d = [axis.dot(p) for p,_ in corners]
        d = [v if abs(v)>EPS else 0. for v in d]
        neg, pos = min(d) < 0, max(d) > 0
        low, high = low or neg, high or pos
        if not (neg and pos):
            side = -1 if neg else 1
            if not (neg or pos): # A face exactly on the plane belongs to its solid side.
                side = -1 if axis.dot(corners[0][1])>0 else 1
            if d.count(0) == 2:
                edges.append([corners[k][0] for k in range(3) if not d[k]])
            glb.tri(names[side],paint,*corners)
            continue
        groups = {-1:[],1:[]}
        seam = []
        for k,(p,n) in enumerate(corners):
            if d[k-1] * d[k] < 0:
                q,m = corners[k-1]
                u = d[k-1]/(d[k-1]-d[k])
                x = q.lerp(p,u)
                mid = (x,m.lerp(n,u).normalized())
                seam.append(x)
                groups[-1].append(mid)
                groups[1].append(mid)
            if d[k]==0:
                seam.append(p)
            if d[k] <= 0:
                groups[-1].append((p,n))
            if d[k] >= 0:
                groups[1].append((p,n))
        edges.append(seam)
        for side, verts in groups.items():
            for k in range(2,len(verts)):
                glb.tri(names[side],paint,verts[0],verts[k-1],verts[k])
    if not (low and high):
        return
    # A thin skin closes incidental pieces (keys, knobs, petals) under the filling.
    # A sub-millimetre offset puts decorative details above the main body.
    for poly in boundary_loops(edges):
        for i,j,k in tessellate_polygon([poly]):
            a,b,c = poly[i],poly[j],poly[k]
            area = (b-a).cross(c-a).dot(axis)
            if abs(area) < 1e-13:
                continue
            if area < 0:
                b,c = c,b
            for side in (-1,1):
                normal = axis*(-side)
                order = (a,b,c) if side == -1 else (c,b,a)
                glb.tri(names[side],triangles[0][0],*((p+normal*lift,normal) for p in order))


def clear():
    bpy.data.batch_remove(ids=list(bpy.data.objects))
    bpy.data.batch_remove(ids=list(bpy.data.meshes)+list(bpy.data.curves))


def draw(glb, name, angle):
    deps = bpy.context.evaluated_depsgraph_get()
    rotate = Matrix.Rotation(angle,4,'Z')
    for obj in bpy.context.collection.objects:
        for paint, tri in evaluated(obj,deps,rotate):
            glb.tri(name,paint,*tri)


def build(name, path, shells_only):
    import hero
    clear()
    if hasattr(hero,name):
        getattr(hero,name)()
    else:
        import props
        getattr(props,name)()
    g = Glb()
    if name == 'knife':
        draw(g,'knife',0)
    else:
        deps = bpy.context.evaluated_depsgraph_get()
        items = list(bpy.context.collection.objects)
        for index, obj in enumerate(items):
            tris = list(evaluated(obj,deps))
            for variant, angle in enumerate(ANGLES):
                normal = Matrix.Rotation(angle,3,'Z') @ Vector((1,0,0))
                cut(g,tris,variant,normal,.00018*(index+1)/len(items))
        if not shells_only:
            import fillings
            for i, angle in enumerate(ANGLES):
                for side, label in ((-1,'L'),(1,'R')):
                    clear()
                    fillings.fill(name,angle,side)
                    draw(g,f'fill{i}{label}',angle)
            assert len(g.parts) == 8, list(g.parts)
    g.write(path)


if __name__ == '__main__':
    args = sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
    shells = '--shells' in args
    if shells:
        args.remove('--shells')
        OUT = ART.parent/'.tools'/'shells'
    OUT.mkdir(parents=True,exist_ok=True)
    for item in args or NAMES:
        if item not in NAMES:
            raise ValueError(item)
        build(item,OUT/(item+'.glb'),shells)
