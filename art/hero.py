"""Signature props: all lettering, hardware and sugarwork are geometry."""
from bakery import *
import bmesh
import random

FRONT = (pi/2, 0, 0)


def _wrap(text, height, size, color, offset=0, tilt=0, shear=0):
    """Convert the bundled Blender font and conform its glyphs to the tin."""
    obj = label(text, (0,0,0), size, color, rot=(0,0,0), depth=.00002)
    obj.data.shear = shear
    if size>.01:
        obj.data.resolution_u=6
        obj.data.offset=.00048
    bpy.context.view_layer.update()
    data = bpy.data.meshes.new_from_object(obj.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    # On long, flat glyph strokes, a single triangle would take a shortcut
    # through the curved aluminium or its drop shadow. Bound arc sag to 15 µm.
    if size>.01:
        bm=bmesh.new()
        bm.from_mesh(data)
        for i in range(-18,19):
            bmesh.ops.bisect_plane(bm,geom=bm.verts[:]+bm.edges[:]+bm.faces[:],
                                   dist=1e-7,plane_co=(i*.0019,0,0),plane_no=(1,0,0))
        bm.to_mesh(data)
        bm.free()
    for v in data.vertices:
        x,y,z = v.co
        a = x/.033
        r = .03338 + z + offset
        v.co = (r*sin(a),-r*cos(a),height+y+tilt*x)
    data.update()
    bpy.data.objects.remove(obj,do_unlink=True)
    bpy.context.collection.objects.link(bpy.data.objects.new('Type',data))


def can():
    silver = mat('#E0E4DF',.81,.25)
    grey = mat('#8A999F',.73,.35)
    cream = '#FFF6C9'
    red = mat('#ED3025',.1,.33)
    ruby = '#B71525'
    lathe((0,0,0),[(.025,0),(.026,.0002),(.027,.001),(.0278,.003),
                   (.031,.0055),(.0325,.007),(.033,.009),(.033,.1115),
                   (.0325,.113),(.030,.116),(.027,.119),(.027,.120)],red,segments=80)
    for z,r in ((.001,.026),(.1207,.0273)):
        torus((0,0,z),r,.00115,silver,segments=80)
    cyl((0,0,.1203),.027,.001,silver,segments=72)
    torus((0,0,.1207),.024,.00058,grey,segments=56)
    torus((0,0,.1208),.0229,.00042,silver,segments=56)
    # Scored opening, ring-pull and its rivet.
    ball((0,-.011,.12088),(.009,.0088,.00026),grey)
    ball((0,-.011,.121),(.008,.008,.00022),silver)
    torus((0,.009,.122),.0068,.00198,silver,segments=28).scale=(.92,1.36,.33)
    box((0,-.0004,.1218),(.013,.010,.0014),silver,.0006)
    cyl((0,0,.1224),.0027,.0014,grey,bevel=.00035,segments=16)
    cyl((0,0,.123),.0018,.0006,silver,segments=16)
    # Continuous, slightly raised print around the curved body.
    def ribbon(mid, width, wobble, color, radius=.03307):
        verts,faces = [],[]
        for i in range(97):
            t = tau*i/96
            z = mid+wobble*(sin(2*t+.4)+.45*sin(t))
            for edge in (-1,1):
                verts.append((radius*sin(t),-radius*cos(t),z+edge*width/2))
            k = i*2
            if i:
                faces.append((k-2,k,k+1,k-1))
        mesh(verts,faces,color,True)
    for z in (.013,.108):
        ribbon(z,.001,0,cream)
    ribbon(.036,.006,.0073,cream)
    ribbon(.0305,.002,.0073,'#FFAF27')
    ribbon(.086,.004,.003,'#FFAF27')
    ribbon(.091,.001,.003,cream)
    _wrap('POP!',.0608,.0295,ruby,0,.16,.23)
    _wrap('POP!',.063,.0295,cream,.00012,.16,.23)
    _wrap('C H E R R Y',.100,.0064,cream)
    _wrap('330 ml',.0183,.0056,cream)
    # A cluster of fizzy bubbles and four-point glints on each flank.
    for sign in (-1,1):
        for a,z,r in ((1.29,.071,.0021),(1.57,.045,.0031),(1.85,.066,.004),
                      (1.6,.058,.0013),(.92,.082,.0015),(1.18,.048,.00095)):
            t = a*sign
            ball((.033*sin(t),-.033*cos(t),z),(r,.00038,r),cream,
                 rot=(0,0,t),segments=10,rings=5)
        for t,z in ((1.38*sign,.06),(1.86*sign,.036)):
            verts=[(.0334*sin(t),-.0334*cos(t),z)]
            for i in range(8):
                a = i*pi/4
                d = (.0047 if i%2==0 else .0014)
                u = t+sin(a)*d/.033
                verts.append((.0334*sin(u),-.0334*cos(u),z+d*cos(a)*1.5))
            mesh(verts,[(0,1+(k+1)%8,1+k) for k in range(8)],cream)


def camera():
    black = '#202531'
    leather = mat('#302D30',0,.69)
    gun = mat('#444953',.6,.32)
    nickel = mat('#D6D7CF',.75,.31)
    bright = mat('#F9F1DA',.7,.26)
    gold = mat('#D7A05B',.64,.32)
    glass = mat('#112C42',.12,.14)
    red = '#F04423'
    # Die-cast housing, leatherette wrap, top plate and rubber grip.
    box((0,0,.048),(.152,.058,.096),nickel,.009,segments=6)
    box((0,-.0004,.043),(.153,.059,.068),leather,.006)
    box((0,0,.0775),(.151,.058,.003),gun,.0013)
    box((.061,-.028,.043),(.025,.015,.066),black,.007)
    for i in range(5):
        box((.054+i*.0036,-.0354,.043),(.0013,.0014,.048),gun,.00065,segments=2)
    # Shutter and two knurled dials.
    for x,y,r in ((-.052,.004,.015),(.041,.006,.012),(.063,-.009,.0084)):
        cyl((x,y,.097),r,.005,gun,bevel=.0008,segments=32)
        cyl((x,y,.1),r-.0007,.003,bright,bevel=.0006,segments=32)
        if x>.06:
            cyl((x,y,.1023),.006,.003,red,bevel=.001)
            continue
        for i in range(16):
            a=i*tau/16
            box((x+(r-.0024)*sin(a),y+(r-.0024)*cos(a),.1016),
                (.00085,.003 if i%4==0 else .0015,.00015),red if i==0 else black,rot=(0,0,-a))
        cyl((x,y,.1016),r*.52,.0003,black,segments=24)
    box((0,0,.097),(.030,.029,.0035),black,.001)
    for x in (-.012,.012):
        box((x,0,.099),(.006,.030,.0014),nickel,.0005)
    # Separate viewfinder, meter, badges and lens-release button.
    box((-.048,-.029,.085),(.029,.0035,.016),gun,.0016)
    box((-.048,-.031,.085),(.021,.002,.012),glass,.0009)
    box((-.052,-.032,.087),(.01,.0005,.002),'#86CAD4',.00024)
    box((-.023,-.029,.085),(.014,.002,.01),'#F6F4EA',.0008)
    cyl((.052,-.030,.085),.005,.002,red,FRONT,segments=24)
    label('P35',(-.056,-.0302,.061),.011,'#FFF4CA')
    cyl((-.049,-.031,.033),.006,.003,nickel,FRONT,.00065,24)
    for x in (-.076,.076):
        torus((x,0,.072),.005,.0015,nickel,rot=FRONT,segments=20)
    # Concentric focus barrel with engraved index marks and rubber knurling.
    z=.047
    for y,r,w,col in ((-.031,.043,.008,nickel),(-.039,.041,.013,black),
                      (-.047,.040,.006,gun),(-.051,.040,.002,gold),
                      (-.055,.0405,.005,black),(-.066,.039,.018,black),
                      (-.076,.0395,.003,nickel),(-.081,.038,.008,gun),
                      (-.085,.037,.002,black)):
        cyl((0,y,z),r,w,col,FRONT,.00048,segments=56)
    for i in range(48):
        a=i*tau/48
        x,d=sin(a),cos(a)
        box((.039*x,-.066,z+.039*d),(.0022,.015,.0015),gun,rot=(0,a,0))
        if i%2==0:
            box((.041*x,-.0415,z+.041*d),(.0012,.005,.0006),
                red if i==0 else bright,rot=(0,a,0))
    for radius,color in ((.035,nickel),(.029,gun),(.026,gun),(.023,gold)):
        torus((0,-.086,z),radius,.00059,color,FRONT,segments=56,sides=5)
    cyl((0,-.0863,z),.022,.0008,glass,FRONT,segments=48)
    for r,y,clr in ((.018,-.0869,'#195766'),(.015,-.0872,'#102037'),
                    (.010,-.0876,'#080E1B')):
        ball((0,y,z),(r,.00056,r),mat(clr,.1,.16),segments=24,rings=8)
    ball((-.008,-.088,z+.01),(.007,.0004,.0025),'#77BACA',(0,-.56,0),segments=16,rings=6)
    ball((-.012,-.0885,z+.005),.00155,'#FFF8E6',segments=10,rings=5)
    # Back screen and thumb controls, visible when inspecting the object in MR.
    box((-.011,.029,.044),(.098,.005,.056),black,.002)
    box((-.011,.032,.044),(.09,.0014,.049),glass,.0006)
    for x,z,r in ((.055,.059,.009),(.053,.027,.004),(.065,.027,.004)):
        cyl((x,.031,z),r,.003,gun,FRONT,.0006,20)


def knife():
    """Origin = grip midpoint. Tip 24 cm forward along local +Y."""
    handle = mat('#106557',.08,.32)
    mint = '#A1E4CE'
    yellow = mat('#D9984F',.55,.33)
    silver = mat('#D1DEDC',.55,.39)
    edge = '#F8F6E8'
    # Spatula-like table knife with a radiused tip and a narrow ground bevel.
    sections = [(.049,-.006,.009),(.065,-.013,.012),(.070,-.017,.013),
                (.12,-.018,.013),(.18,-.018,.013),(.211,-.016,.013),
                (.222,-.013,.0128),(.23,-.008,.0122),(.236,-.002,.0113),
                (.239,.002,.01),(.24,.005,.0085)]
    v,f = [],[]
    for y,b,t in sections:
        d = .0017 if y<.22 else .0013
        v.extend([(0,y,b),(-d,y,b+(t-b)*.17),(-d,y,t-.0007),(-.0008,y,t),
                  (.0008,y,t),(d,y,t-.0007),(d,y,b+(t-b)*.17)])
        if len(v)>7:
            for i in range(7):
                a=len(v)-14+i
                j=len(v)-14+(i+1)%7
                f.append((a,j,j+7,a+7))
    f.extend((tuple(reversed(range(7))),tuple(range(len(v)-7,len(v)))))
    blade = mesh(v,f,silver)
    blade.data.materials.append(mat(edge))
    blade.data.materials.append(mat('#A4B8C1',.48,.36))
    for p in blade.data.polygons[:-2]:
        if p.index%7 in (0,6):
            p.material_index=1
        if p.index%7 in (2,3,4):
            p.material_index=2
    # Full-tang handle; inlays on the sides and concentric brass pins.
    box((0,0,0),(.020,.119,.024),handle,.0098,segments=6)
    box((0,0,0),(.002,.120,.02465),mint,.00095)
    for s in (-1,1):
        for y in (-.036,0,.036):
            cyl((s*.010,y,0),.0032,.0018,yellow,(0,pi/2,0),.0006,24)
            cyl((s*.011,y,0),.00155,.00046,edge,(0,pi/2,0),segments=16)
    for y,w,color in ((-.054,.004,yellow),(.045,.003,mint),(.051,.007,yellow),(.058,.009,silver)):
        cyl((0,y,0),.0127,w,color,FRONT,.0008,32).scale=(.84,1,1)


def strawberry():
    pink = mat('#FF94A7',.0,.34)
    icing = '#FFF5DF'
    berry = mat('#E91B31',.04,.23)
    seed = '#FFD27B'
    rng = random.Random(18)
    lathe((0,0,0),[(.075,0),(.077,.0008),(.079,.003),(.079,.076),
                   (.078,.079),(.076,.081)],icing,segments=80)
    # Raised raspberry drip glaze. The variable depth follows the radial UV.
    n = 144
    verts,faces = [],[]
    for i in range(n):
        t=tau*i/n
        drip=.064-.014*(.5+.5*cos(12*t))**2-.005*sin(5*t)
        for r,z in [(.0782,drip+.001),(.0797,drip),(.0805,drip+.001),
                    (.0807,.078),(.0796,.0815),(.077,.083),(.070,.0833)]:
            verts.append((r*sin(t),-r*cos(t),z))
        for j in range(6):
            a,b=i*7+j, ((i+1)%n)*7+j
            faces.append((a,b,b+1,a+1))
    faces.append(tuple(7*i+6 for i in range(n)))
    mesh(verts,faces,pink,True)
    for z in (.014,.017):
        torus((0,0,z),.079,.0008,pink,segments=72,sides=5)
    for i in range(36):
        t = tau*i/36
        ball((.078*sin(t),-.078*cos(t),.0056),(.008,.006,.0056),
             icing,(0,0,t),segments=10,rings=5)
    # Swirled six-lobe whipped cream, piped from a star nozzle.
    def whipped(x,y,z,turn):
        v,f = [],[]
        n = 24
        levels = [(0,.010),(.003,.014),(.009,.013),(.016,.0105),
                  (.021,.008),(.025,.004),(.029,.0018),(.031,.00032)]
        for k,(h,r) in enumerate(levels):
            u = k/(len(levels)-1)
            for j in range(n):
                t = tau*j/n+turn+u*1.1
                rho = r*(1+.21*cos(j*pi/2))
                v.append((x+rho*cos(t)+.006*u**4*cos(turn),
                          y+rho*sin(t)+.006*u**4*sin(turn),z+h))
                if k:
                    a,b=(k-1)*n+j,(k-1)*n+(j+1)%n
                    f.append((a,b,b+n,a+n))
        f.extend([tuple(reversed(range(n))),tuple(range(len(v)-n,len(v)))])
        mesh(v,f,icing,True)
    def fruit(x,y,t):
        pos = (x,y,.0828)
        # Tapered whole strawberry with staggered seed rows and a calyx.
        lathe(pos,[(.006,0),(.011,.003),(.0125,.008),(.012,.014),
                   (.009,.021),(.006,.026),(.003,.029),(.0012,.0298)],berry,segments=18)
        for row,(z,r,num) in enumerate([(.005,.012,8),(.011,.0123,10),(.017,.0108,8),(.023,.0079,6)]):
            for k in range(num):
                a = tau*k/num+row*.45+t
                ball((x+r*cos(a),y+r*sin(a),pos[2]+z),
                     (.00043,.00056,.001),seed,
                     (0,-.16*row,a),segments=5,rings=3)
        for i in range(5):
            a=t+tau*i/5
            ball((x+.009*cos(a),y+.009*sin(a),.0845),(.006,.003,.0013),
                 '#57A342',(0,-.17,a),segments=8,rings=4)
    for i in range(12):
        t = tau*(i+.5)/12
        x,y = .057*sin(t),-.057*cos(t)
        if i%2:
            whipped(x,y,.082,t)
        else:
            fruit(x,y,t)
    # Scattered candy batons and bright sugar pearls.
    for i in range(38):
        t = i*2.39996
        r = rng.uniform(.012,.041)
        c = rng.choice(['#FEF6EC','#FFD449','#E8354C','#6FDAC0'])
        ball((r*sin(t),-r*cos(t),.0839),(.0028,.001,.001),c,
             (0,0,rng.uniform(0,pi)),segments=8,rings=4)
    for i in range(30):
        t=tau*i/30
        ball((.079*sin(t),-.079*cos(t),.0325+.006*sin(6*t)),.00195,
             '#F57386',segments=8,rings=4)


def headset():
    porcelain = mat('#F3F5F2',.04,.35)
    lightgrey = '#C3CDD4'
    rubber = mat('#343A46',.1,.67)
    gloss = mat('#171F2B',.22,.16)
    glass = mat('#214059',.18,.15)
    blue = '#A8F3F6'
    # A rounded visor in sections from the front glass to the facial interface.
    # Each section is a rounded rectangle bowed away from the wearer's face.
    def housing(layers,color):
        verts,faces = [],[]
        n=36
        for k,(y,w,h,r,bow) in enumerate(layers):
            for i in range(n):
                corner=i//9
                a=corner*pi/2 + i%9*pi/16
                x= (w-r)*(1 if corner in (0,3) else -1)+r*cos(a)
                z= (h-r)*(1 if corner in (0,1) else -1)+r*sin(a)
                verts.append((x,y+bow*(x/w)**2,.049+z))
                if k:
                    u,v=(k-1)*n+i,(k-1)*n+(i+1)%n
                    faces.append((u,u+n,v+n,v))
        faces.extend((tuple(range(n)),tuple(reversed(range(len(verts)-n,len(verts))))))
        o=mesh(verts,faces,color,True)
        o.data.polygons[-1].use_smooth=o.data.polygons[-2].use_smooth=False
    housing([(-.034,.091,.046,.034,.003),(-.032,.095,.048,.036,.002),
             (-.029,.096,.049,.037,.002),(.023,.096,.049,.037,-.004),
             (.029,.092,.047,.036,-.004),(.031,.089,.045,.035,-.004)],porcelain)
    housing([(-.051,.087,.038,.036,0),(-.050,.090,.041,.036,.004),
             (-.047,.092,.044,.036,.007),(-.041,.094,.046,.037,.009),
             (-.033,.0945,.047,.038,.01)],gloss)
    housing([(.027,.090,.046,.036,-.006),(.037,.092,.046,.036,-.007),
             (.049,.089,.042,.035,-.006),(.0525,.085,.036,.03,-.006)],rubber)
    # Lenses visible inside and side temple hinges.
    for sign in (-1,1):
        x=sign*.039
        for y,r,color in ((.053,.033,gloss),(.054,.028,glass),(.055,.021,gloss)):
            cyl((x,y,.051),r,.0026,color,FRONT,.0007,segments=36)
        torus((x,.056,.051),.027,.0015,lightgrey,FRONT,segments=32)
        ball((x-.008,.056,.062),(.013,.001,.003),blue,(0,.55,0),segments=16,rings=6)
        box((sign*.096,.015,.052),(.015,.056,.030),lightgrey,.0065)
        cyl((sign*.102,.025,.052),.012,.005,porcelain,(0,pi/2,0),.0012,32)
        cyl((sign*.105,.025,.052),.007,.001,lightgrey,(0,pi/2,0),segments=32)
        # Frontal stereo cameras, two tracking cameras and a small blue status LED.
        for x,z,r in ((.065,.061,.009),(.060,.029,.0058),(.022,.048,.006)):
            for y,s,c in ((-.0513,1,rubber),(-.052,.81,'#0D1421'),(-.0526,.65,glass)):
                cyl((x*sign,y,z),r*s,.00098,c,FRONT,.0003,24)
            ball((x*sign-r*.16,-.0532,z+r*.23),(.32*r,.00038,.13*r),blue,
                 (0,-.55,0),segments=12,rings=5)
        for i in range(8):
            box((sign*(.025+i*.004),.002,.098),(.00175,.015,.00096),rubber,.00047,segments=2)
    box((0,-.0518,.023),(.011,.0014,.0024),blue,.0007)
    label('PICO',(0,-.0517,.071),.011,'#EBF4F7')
    box((0,-.01,.098),(.023,.007,.003),lightgrey,.00135)
    box((0,-.009,.0998),(.016,.002,.0009),porcelain,.0004)
