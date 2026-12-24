"""Bake full-bleed, sRGB cut-face maps for the runtime's planar UVs.

blender -b --factory-startup --python-exit-code 1 -P art/slice.py [-- cream ...]
"""
from math import sin, cos, pi, tau
from pathlib import Path
import random
import sys
import bpy

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0,str(ROOT/'art'))
from bakery import mat, mesh, box, ball, tube, torus, cyl, label

OUT = ROOT/'public'/'fillings'
OUT.mkdir(parents=True,exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine='CYCLES'
scene.cycles.samples=8
scene.cycles.max_bounces=3
scene.cycles.use_denoising=True
scene.view_settings.view_transform='Khronos PBR Neutral'
scene.render.film_transparent=True
scene.render.resolution_x=scene.render.resolution_y=512
scene.render.resolution_percentage=100
scene.render.image_settings.file_format='PNG'
scene.render.image_settings.color_mode='RGBA'
scene.world=bpy.data.worlds.new('Ambient')
scene.world.use_nodes=True
background=scene.world.node_tree.nodes['Background']
background.inputs[0].default_value=(.89,.92,1,1)
background.inputs[1].default_value=.66
bpy.ops.object.camera_add(location=(0,0,160))
camera=scene.camera=bpy.context.object
camera.data.type='ORTHO'
camera.data.ortho_scale=100
camera.data.clip_end=250
for pos,size,energy,color in [((-48,68,95),65,10500,(1,.92,.85)),
                              ((63,-30,88),40,5500,(.89,.95,1))]:
    bpy.ops.object.light_add(type='AREA',location=pos)
    light=bpy.context.object
    light.rotation_euler=(-light.location).to_track_quat('-Z','Y').to_euler()
    light.data.energy,light.data.size,light.data.color=energy,size,color


def sponge(dark,light):
    """Local-space noise modulates the baked crumb colour and relief."""
    m=mat(light).copy()
    tree=m.node_tree
    p=tree.nodes.get('Principled BSDF')
    p.inputs['Roughness'].default_value=.75
    tex=tree.nodes.new('ShaderNodeTexCoord')
    noise=tree.nodes.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value=.69
    noise.inputs['Detail'].default_value=3.6
    noise.inputs['Roughness'].default_value=.73
    tree.links.new(tex.outputs['Object'],noise.inputs['Vector'])
    ramp=tree.nodes.new('ShaderNodeValToRGB')
    for elem,paint,position in zip(ramp.color_ramp.elements,[dark,light],[.33,.59]):
        elem.color=mat(paint).diffuse_color
        elem.position=position
    tree.links.new(noise.outputs['Fac'],ramp.inputs['Fac'])
    tree.links.new(ramp.outputs['Color'],p.inputs['Base Color'])
    bump=tree.nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value=.7
    bump.inputs['Distance'].default_value=.7
    tree.links.new(noise.outputs['Fac'],bump.inputs['Height'])
    tree.links.new(bump.outputs['Normal'],p.inputs['Normal'])
    return m


def strip(lower,upper,z,paint):
    v,f=[],[]
    for i in range(161):
        x=104*i/160-52
        v.extend(((x,lower(x),z),(x,upper(x),z)))
        k=i*2
        if i:
            f.append((k-2,k,k+1,k-1))
    mesh(v,f,paint)


def berry(cx,cy,r,turn):
    # Sliced fruit, cream-coloured pith and seed flecks in the outer rind.
    def xy(t,s):
        x,y=r*s*cos(t)*(1-.31*sin(t)),r*1.04*s*sin(t)
        return (cx+x*cos(turn)-y*sin(turn),cy+x*sin(turn)+y*cos(turn))
    for i,(scale,color) in enumerate([(1,'#BE1436'),(.9,'#FF3A48'),(.70,'#FF7D73'),(.37,'#FFD0A1')]):
        mesh([(*xy(tau*j/30,scale),.36+i*.04) for j in range(30)],[tuple(range(30))],color)
    for i in range(12):
        t=tau*i/12+.09
        ball((*xy(t,.84),.52),(.105,.24,.11),'#FFD097',(0,0,t+turn),segments=7,rings=4)


def cherry(cx,cy,r):
    for i,(scale,color) in enumerate([(1,'#711933'),(.88,'#B70D31'),(.65,'#DC1838'),(.4,'#8F1127')]):
        ball((cx,cy,.3+.24*i),(r*scale,r*.90*scale,.24),color,segments=24,rings=6)
    ball((cx-.34*r,cy+.52*r,.99),(.3*r,.086*r,.15),'#FFC5BA',(0,0,.5),segments=12,rings=6)


def pastry(name):
    dark,light,edge,jam = {
        'cream':('#B76924','#FFE38F','#D89039','#EC3751'),
        'cocoa':('#291716','#8D4B2C','#462221','#991530'),
        'berry':('#E15455','#FFB9B0','#D95D67','#EF2647'),
        'matcha':('#52751A','#BFD058','#4D6917','#CED876')
    }[name]
    cake=sponge(dark,light)
    rng=random.Random(181)
    box((0,0,-.8),(110,110,1),'#FFFAE3')
    count=7 if name=='matcha' else 3
    step=100/count
    for i in range(count):
        y=-50+i*step
        # Slightly undulating seams keep the slice organic in close-up.
        def seam(x):
            return y+.33*sin(.23*x+i)+.21*cos(.53*x-2*i)+.12*cos(1.11*x+i)
        def top(x):
            return seam(x)+step*.58+.25*cos(x*.18+i)
        strip(lambda x:seam(x)-.65,lambda x:top(x)+.65,.01,edge)
        strip(seam,top,.04,cake)
        strip(lambda x:top(x)+.6,lambda x:top(x)+1.4+.16*sin(.71*x),.05,jam)
        for _ in range(96):
            x=rng.uniform(-51,51)
            z=rng.uniform(.82,step*.58-.85)+seam(x)
            r=rng.uniform(.11,.56)
            ball((x,z,.125),(r,r*rng.uniform(.35,1),.075),
                 rng.choice((dark,light,edge)),segments=7,rings=4)
        if name!='matcha':
            for j in range(7):
                x=-48+16*j+rng.uniform(-1.5,1.5)
                cy=top(x)+7.33
                r=rng.uniform(4.5,5.8)
                if name=='cocoa':
                    cherry(x,cy,r)
                    for k in range(3):
                        box((x+7.4,cy+(k-1)*3,.23),(1.5,1.9,.36),edge,.13,
                            rot=(0,0,rng.uniform(-.8,.8)))
                else:
                    berry(x,cy,r,rng.uniform(-.36,.36))


def gears():
    steel=mat('#C0E3F5',.67,.28)
    brass=mat('#F6B037',.68,.31)
    copper=mat('#D47537',.65,.3)
    night='#172138'
    box((0,0,-.9),(110,110,1.6),night)
    for i in range(-5,6):
        box((0,i*10,.04),(105,.18,.1),'#2C4558')
    def gear(x,y,r,n,m,z):
        def disk(radius,level,color):
            cyl((x,y,z+level),radius*r,.86,color,bevel=.14,segments=48)
        disk(.88,0,'#0D1220')
        disk(.88,.82,m)
        for j in range(n):
            a=tau*j/n
            box((x+.903*r*cos(a),y+.903*r*sin(a),z+.82),
                (.23*r,2.95*r/n,.82),m,.12,rot=(0,0,a),segments=2)
        disk(.655,.95,night)
        torus((x,y,z+1.36),.78*r,.26,steel,segments=48,sides=6)
        for j in range(3):
            box((x,y,z+1.29),(1.4*r,.125*r,.48),m,.18,rot=(0,0,j*pi/3+.24))
        disk(.28,1.60,m)
        disk(.19,1.97,steel)
        disk(.114,2.07,night)
        disk(.073,2.21,brass)
    for spec in [(0,0,19,19,brass,.2),(-31,-7,15,15,steel,.1),(26,11,11,12,copper,1),
                 (19,-23,13,13,steel,.1),(-5,32,15,15,steel,.1),(-13,-33,18,18,copper,.3),
                 (-36,21,16,16,brass,.2),(28,38,18,19,brass,.4),(47,-5,15,15,steel,.1),
                 (42,-38,17,17,brass,.3),(-44,-39,15,15,brass,.3),(-30,49,13,13,copper,1)]:
        gear(*spec)


def board():
    gold=mat('#FFBC57',.51,.29)
    steel=mat('#BDD4DF',.5,.35)
    ink='#101C2A'
    box((0,0,-.6),(110,110,1.15),'#07565B')
    for k in range(4):
        t=k*pi/2
        def p(u,v,z):
            return (u*cos(t)-v*sin(t),u*sin(t)+v*cos(t),z)
        for j in range(13):
            u=(j-6)*2.28
            q=u*1.53
            start=20+1.08*(6-abs(j-6))
            end=start+abs(q-u)
            trace=[p(u,11,.08),p(u,start,.08),p(q,end,.08),p(q,52,.08)]
            tube(trace,.24,'#70D29C' if j%4 else gold,sides=6)
            cyl(p(q,end,.17),.77,.18,gold,segments=12)
            cyl(p(q,end,.31),.39,.2,ink,segments=12)
            box(p(u,16,.62),(1.15,4.1,1.2),gold,.24,rot=(0,0,t))
        for j in range(9):
            box(p((j-4)*1.9,33,.51),(.9,19,1),steel,.22,rot=(0,0,t))
        box(p(0,33,.96),(18,13,1.8),ink,.58,rot=(0,0,t))
        label('C'+str(18+k),p(0,33,2.01),3.4,'#98B4BA',rot=(0,0,t),depth=.02)
        for j in range(6):
            u=23+j*4.6
            box(p(u,24,.49),(2.5,7,.85),steel,.19,rot=(0,0,t))
            box(p(u,24,.99),(2.7,4.5,.91),'#D7843C',.19,rot=(0,0,t))
        for j in range(8):
            u=19+j*4.5
            tube([p(u,4,.1),p(u+3,7,.1),p(u+3,20,.1)],.34,'#47BFA2',sides=6)
        cyl(p(35,38,1),8,1.7,ink,bevel=.25)
        cyl(p(35,38,2),6.4,1.1,steel,bevel=.4)
        box(p(35,38,2.55),(10,.74,.25),ink,rot=(0,0,t+.55))
    box((0,0,1),(32,32,2.1),ink,.88)
    box((0,0,2),(23,23,1.29),'#28495D',.48)
    box((0,0,2.5),(19,19,1.22),gold,.39)
    box((0,0,2.93),(17,17,1),'#496F96',.33)
    for i in range(3):
        for j in range(3):
            box(((i-1)*5,(j-1)*5,3.48),(4.5,4.5,.25),'#26465A',.1)


args=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
for name in args or ('cream','cocoa','matcha','berry','metal','chip'):
    bpy.data.batch_remove(ids=[o for o in scene.objects if o.type in {'MESH','FONT'}])
    if name=='metal':
        gears()
    elif name=='chip':
        board()
    else:
        pastry(name)
    scene.render.filepath=str(OUT/(name+'.png'))
    bpy.ops.render.render(write_still=True)
