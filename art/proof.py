"""Render the *exported* GLBs as a contact sheet using headless Blender.

blender -b --factory-startup --python-exit-code 1 -P art/proof.py [-- --draft [--angled] [--detail]]
"""
import sys
from math import radians, cos, sin, pi
from pathlib import Path

import bpy
from mathutils import Vector, Matrix, Euler

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT/'art'))
from bakery import box, mat, label, ball

ANGLED = '--angled' in sys.argv
DETAIL = '--detail' in sys.argv
DRAFT = '--draft' in sys.argv
OUT = ROOT/('.tools/detail.png' if DETAIL else '.tools/angled.png' if ANGLED else '.tools/proof.png' if DRAFT else 'docs/models.png')
OUT.parent.mkdir(parents=True,exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.samples = 3 if DRAFT else 20
scene.cycles.use_denoising = True
scene.cycles.max_bounces = 3
scene.cycles.diffuse_bounces = 2
scene.view_settings.view_transform = 'Khronos PBR Neutral'
scene.view_settings.exposure = -.54
scene.render.resolution_x = 1440 if DRAFT else 3240
scene.render.resolution_y = 1024 if DRAFT else 2304
scene.render.resolution_percentage = 100
scene.render.filepath = str(OUT)
scene.render.image_settings.file_format = 'PNG'
scene.render.image_settings.color_mode = 'RGB'
scene.world = bpy.data.worlds.new('Skylight')
scene.world.use_nodes = True
scene.world.node_tree.nodes['Background'].inputs[0].default_value = (.72,.78,.92,1)
scene.world.node_tree.nodes['Background'].inputs[1].default_value = .64

EL = radians(29)
UP = Vector((0,sin(EL),cos(EL)))
VIEW = Vector((0,-cos(EL),sin(EL)))
bpy.ops.object.camera_add(location=VIEW*18)
camera=scene.camera=bpy.context.object
camera.data.type='ORTHO'
camera.data.ortho_scale=9
camera.rotation_euler=(-VIEW).to_track_quat('-Z','Y').to_euler()


def light(pos,power,size,color):
    bpy.ops.object.light_add(type='AREA',location=pos)
    o=bpy.context.object
    o.rotation_euler=(-Vector(pos)).to_track_quat('-Z','Y').to_euler()
    o.data.energy=power
    o.data.shape='DISK'
    o.data.size=size
    o.data.color=color


light((-5,-6,9),1400,6,(1,.93,.86))
light((3,4,8),890,5,(.90,.97,1))
light((4,-8,3.5),350,4,(1,.95,.9))
box((0,0,-.103),(40,40,.2),'#CBEDE3')


def fit(objects,rotation,cx,cy,w,h):
    heights, xs, ys = [],[],[]
    for o in objects:
        for v in o.data.vertices:
            p=rotation @ o.matrix_world @ v.co
            xs.append(p.x)
            ys.append(p.dot(UP))
            heights.append(p.z)
    scale = min(w/(max(xs)-min(xs)),h/(max(ys)-min(ys)))
    dx = cx-(max(xs)+min(xs))*.5*scale
    dz = -min(heights)*scale
    dy = (cy-(max(ys)+min(ys))*.5*scale-dz*UP.z)/UP.y
    m = Matrix.Translation((dx,dy,dz)) @ Matrix.Scale(scale,4) @ rotation
    for o in objects:
        o.matrix_world=m @ o.matrix_world


def product(name,cx,cy,turn=15,splay=60,pitch=0):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(ROOT/'public'/'models'/(name+'.glb')))
    nodes = {}
    for obj in set(bpy.data.objects)-before:
        token=obj.name.split('.')[0]
        obj.name=name+'_'+token
        nodes[token]=obj
        obj.hide_render=True
    if name=='knife':
        knife=nodes['knife']
        knife.hide_render=False
        fit([knife],Euler((0,pi/2,radians(-79))).to_matrix().to_4x4(),cx,cy-.35,2.33,.43)
        return
    if ANGLED:
        left,right,section=nodes['shell1R'],nodes['shell1L'],nodes['fill1R']
        splay=25-splay
    else:
        left,right,section=nodes['shell0L'],nodes['shell0R'],nodes['fill0L']
    copy=left.copy()
    bpy.context.collection.objects.link(copy)
    for o in (left,right,section,copy):
        o.hide_render=False
    separation = .52 if name in ('can','plunger') else .66
    fit([copy,right],Euler((radians(pitch),0,radians(turn))).to_matrix().to_4x4(),
        cx-separation,cy,1.20,1.19)
    fit([left,section],Matrix.Rotation(radians(-splay),4,'Z'),cx+separation,cy,1.21,1.19)


def title(cx,cy):
    font=label('IS IT CAKE?',(cx,cy/sin(EL),.19),.415,'#154B4B',rot=(pi/2-EL,0,0),depth=.04)
    face=ROOT/'node_modules/@fontsource/lilita-one/files/lilita-one-latin-400-normal.woff'
    if face.exists():
        font.data.font=bpy.data.fonts.load(str(face))
    font.data.materials.append(mat('#ED3B52'))
    for letter in font.data.body_format[6:]:
        letter.material_index=1
    font.data.space_character=1.09
    font.data.space_word=1.14
    font.data.shear=.08
    font.data.bevel_depth=.0025
    font.data.bevel_resolution=3
    font.data.resolution_u=12
    bpy.context.view_layer.update()
    font.data.size*=2.38/font.dimensions.x
    sprinkles=('#FF486D','#D79926','#1CB298')
    for i in range(11):
        x=(-1)**i*(.48+.16*(i//2))
        y=.50 if i%3 else -.14
        ball((cx+x,(cy+y)/sin(EL),.016),(.043,.016,.016),sprinkles[i%3],(0,0,2.4*i))


rows = [
    [('knife',),('can',-10,63),('camera',21,61)],
    [('headset',-18,69),('strawberry',14,70),('melon',-14,69)],
    [('shoe',-18,62),('keyboard',-12,66,31),('slippers',23,66)],
    [('broccoli',13,61),('phone',-23,69,12),('plunger',-11,58)]
]
if DETAIL:
    camera.data.ortho_scale=6
    scene.render.resolution_x,scene.render.resolution_y=2048,1092
    rows = [[('can',0,78),('headset',-18,83)],[('camera',25,78),('strawberry',12,79)]]
else:
    title(-3,2.4)
for row,items in enumerate(rows):
    for col,(name,*args) in enumerate(items):
        product(name,3*(col-(len(items)-1)/2),((len(rows)-1)/2-row)*1.6,*args)
bpy.ops.render.render(write_still=True)
