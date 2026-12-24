"""Cross sections for the two cut planes. Coordinates are metres in the plane's (u,z) frame."""
import random
from math import sin, cos, pi, tau
from bakery import mat, mesh, cyl, torus, box, ball, tube

VANILLA = ('#FFD478', '#BD6522', '#FFF5DF', '#FA4266')
COCOA = ('#773425', '#3A1819', '#FFF1D5', '#A91538')
MATCHA = ('#9AB547', '#5A792E', '#FFFCD5', '#D2DD70')
BERRY = ('#FFA6A4', '#E66263', '#FFFFED', '#F92D4C')
MOCHA = ('#B47839', '#63321F', '#FFF0C0', '#562818')
MENU = dict(can=VANILLA, camera=VANILLA, shoe=COCOA, headset=BERRY, keyboard=MATCHA, plunger=MOCHA)


def contours(name,a):
    if name == 'can':
        return [[(-.028,.004),(.028,.004),(.032,.009),(.032,.115),(.028,.12),(-.028,.12),(-.032,.115),(-.032,.009)]]
    if name == 'strawberry':
        return [[(-.077,.002),(.077,.002),(.077,.081),(-.077,.081)]]
    if name == 'camera':
        # A single polygon keeps the jam and sponge continuous through the
        # lens barrel. Its cross section narrows as an oblique cut approaches
        # the rim of the lens, where x = -u*sin(a).
        c, s = cos(a), abs(sin(a))
        body = [((sy*.020 + .0075*cos(t))/c, z+.0075*sin(t))
                for k,(sy,z) in enumerate(((1,.009),(1,.087),(-1,.087),(-1,.009)))
                for t in ((k-1+j/4)*pi/2 for j in range(5))]
        start = .0275/c
        end = min(.085/c, .0368/max(.001,s))
        count = 16 if s else 1
        lens = []
        for i in range(count+1):
            u = start + (end-start)*i/count
            radius = .0369 if u*c > .078 else .0383
            lens.append((-u, max(0,radius**2-(u*s)**2)**.5))
        return [body[:15]+[(u,.047+h) for u,h in lens]+
                [(u,.047-h) for u,h in reversed(lens)]+body[15:]]
    if name == 'headset':
        w = .051/cos(a)
        return [[(s*(w-.024+.023*cos(j*pi/12)), z+t*.023*sin(j*pi/12))
                 for s,t,z in [(1,-1,.025),(1,1,.073),(-1,1,.073),(-1,-1,.025)]
                 for j in (range(6,-1,-1) if s*t<0 else range(7))]]
    from props import section
    return section(name,a)


def clip(poly,h,above):
    result=[]
    for (x,y),(u,v) in zip(poly[-1:]+poly[:-1], poly):
        if (y>h) != (v>h):
            result.append((x+(u-x)*(h-y)/(v-y), h))
        if (v>h)==above:
            result.append((u,v))
    return result


def inside(poly,u,v):
    return sum(1 for (x,y),(a,b) in zip(poly[-1:]+poly[:-1],poly)
               if (y>v)!=(b>v) and x+(a-x)*(v-y)/(b-y)>u)%2 == 1


def fill(name,angle,side):
    rng = random.Random(401+sum(map(ord,name))+side)
    d = -side
    def pos(x,y,h):
        return (d*h,x,y)
    def faces(polys,c,h=.00045):
        verts,inds=[],[]
        for p in polys:
            if len(p)<3: continue
            area=sum(x*b-y*a for (x,y),(a,b) in zip(p[-1:]+p[:-1],p))
            if abs(area)<1e-13: continue
            if area*d<0: p=p[::-1]
            inds.append(tuple(range(len(verts),len(verts)+len(p))))
            verts.extend(pos(x,y,h) for x,y in p)
        if verts: mesh(verts,inds,c)
    def oval(x,y,w,h,n=10):
        return [(x+w*cos(tau*i/n),y+h*sin(tau*i/n)) for i in range(n)]
    def disk(x,y,r,c,h=.001,depth=.0006):
        cyl(pos(x,y,h),r,depth,c,(0,pi/2,0),segments=32)
    def ring(x,y,r,thick,c,h):
        torus(pos(x,y,h),r,thick,c,(0,pi/2,0),segments=36,sides=6)
    def rect(x,y,w,b,c,h=.0009,depth=.0005,rot=0):
        box(pos(x,y,h),(depth,w,b),c,rot=(rot,0,0))
    def pastry(poly,flavour):
        fields=list(zip(*poly))
        u0,u1=min(fields[0]),max(fields[0])
        lo,hi=min(fields[1]),max(fields[1])
        crumb,crust,cream,jam=flavour
        count=6 if name=='keyboard' else (4 if name in ('plunger','shoe') else 3)
        step=(hi-lo)/count
        faces([poly],cream)
        specks=[[],[]]
        fruits=[]
        for i in range(count):
            top=lo+(i+.56)*step
            y=lo+(i+.04)*step
            layer=clip(clip(poly,y,True),top,False)
            faces([layer],crumb,.00057)
            faces([clip(layer,top-.055*step,True)],crust,.00068)
            faces([clip(layer,y+.045*step,False)],jam,.00069)
            for k in range(int((u1-u0)*950)):
                u,v=rng.uniform(u0,u1),rng.uniform(y,top)
                radius=rng.uniform(.009,.047)*step
                if inside(poly,u,v):
                    specks[k%2].append(oval(u,v,radius,radius*.72,6))
            mid=top+.18*step
            if name not in ('keyboard','plunger') and i<count-1:
                n=max(2,int((u1-u0)/(.82*step)))
                for j in range(n):
                    x=u0+(u1-u0)*(j+.5)/n
                    r=step*rng.uniform(.18,.225)
                    if all(inside(poly,u,v) for u,v in oval(x,mid,r*1.16,r)):
                        fruits.append((x,mid,r))
            if name=='plunger':
                faces([clip(clip(poly,top+.085*step,True),top+.14*step,False)],jam,.00068)
        faces(specks[0],crust,.00071)
        faces(specks[1],cream,.00071)
        for i,(x,y,r) in enumerate(fruits):
            if name=='shoe':
                faces([oval(x,y,r,r,14)],'#8A0928',.00083)
                faces([oval(x,y,r*.82,r*.78)],'#D50C36',.00094)
                faces([oval(x+r*.26,y+r*.38,r*.28,r*.13)],'#FFBCBE',.0011)
            else:
                def berry(s):
                    return [(x+r*s*cos(t)*(1-.31*sin(t)),y+r*s*sin(t)) for t in (tau*j/18 for j in range(18))]
                faces([berry(1)],'#DD193C',.0008)
                faces([berry(.8)],'#FF5963',.00092)
                faces([berry(.46)],'#FFBA90',.00102)
                faces([oval(x+r*.75*cos(t),y+r*.79*sin(t),.00038,.00047,5) for t in (tau*j/9 for j in range(9))],'#FFE8A6',.00112)
        if name in ('can','headset','camera'):
            cream_tips=[]
            for i in range(10):
                x=u0+(i+.5)*(u1-u0)/10
                r=min(.004,(u1-u0)/20)
                if inside(poly,x,hi-.009):
                    cream_tips.append(oval(x,hi-step*.405,r,r*rng.uniform(.55,1.75)))
            faces(cream_tips,cream,.00084)

    gold=mat('#FFBF3D',.68,.29)
    brass=mat('#DE7933',.53,.31)
    steel=mat('#CCEDFF',.65,.25)
    ink='#23223A'
    def gear(x,y,r,n,c,offset):
        h=.002+offset
        disk(x,y,r*.97,'#100E26',h-.0009)
        disk(x,y,r*.83,c,h)
        for i in range(n):
            t=tau*i/n
            rect(x+.9*r*cos(t),y+.9*r*sin(t),.24*r,2.94*r/n,c,h,.0009,t)
        disk(x,y,r*.61,ink,h+.00052)
        for i in range(3):
            rect(x,y,r*1.36,.112*r,c,h+.0009,.0006,i*pi/3+.23)
        disk(x,y,r*.29,c,h+.0013)
        disk(x,y,r*.145,brass,h+.0019)
        disk(x,y,r*.075,ink,h+.0024)
        ring(x,y,r*.76,.00042,steel,h+.00042)

    for poly in contours(name,angle):
        if name in MENU:
            pastry(poly,MENU[name])
        elif name in ('melon','strawberry'):
            faces([poly],ink)
            if name=='melon':
                ring(0,.086,.081,.003,gold,.001)
                ring(0,.086,.076,.001,brass,.001)
                for x,y,r,n,c,off in [(0,.086,.031,18,gold,0),(-.047,.086,.021,12,steel,.001),
                      (.045,.105,.023,13,brass,0),(.025,.041,.025,15,steel,.001),
                      (-.018,.136,.025,16,steel,.001),(-.024,.043,.022,12,brass,0),(.052,.068,.015,10,gold,.001)]:
                    gear(x,y,r,n,c,off)
            else:
                # Two gear trains and a raised clock face with separate minute and hour hands.
                for s in [-1,1]:
                    for j in range(4):
                        y=.012+.018*j
                        tube([pos(.073*s,y,.00082),pos(.065*s,y,.00082),pos(.058*s,y+.007,.00082)],.00056,gold,sides=6)
                    gear(.049*s,.025,.018,14,gold,0)
                    gear(.055*s,.059,.019,14,steel,.001)
                    gear(.034*s,.046,.009,10,brass,.001)
                disk(0,.042,.034,brass,.003)
                disk(0,.042,.031,'#FFF2C8',.0037)
                ring(0,.042,.032,.0016,gold,.004)
                for j in range(60):
                    t=tau*j/60
                    rect(.027*cos(t),.042+.027*sin(t),.006 if j%5==0 else .002,.00165 if j%5==0 else .00066,ink,.0043,.0004,t)
                for t,r,c,h in [(2.52,.017,ink,.0048),(.97,.024,ink,.0056),(-.71,.026,'#EE2530',.0064)]:
                    rect(r*.41*cos(t),.042+r*.41*sin(t),r*1.18,.0028 if c==ink else .001,c,h,.0007,t)
                disk(0,.042,.003,gold,.007)
        elif name=='phone':
            faces([poly],'#16434E')
            rect(-.005,.007,.068,.009,ink)
            rect(-.005,.007,.061,.005,steel,.00132)
            for s in [-1,1]:
                for i in range(5):
                    rect(s*(.043+i*.007),.007,.004,.006,ink)
                    for j in range(3):
                        rect(s*(.0416+i*.007+.0014*j),.011,.0007,.0018,gold,.0011)
                        rect(s*(.0416+i*.007+.0014*j),.003,.0007,.0018,gold,.0011)
        elif name=='broccoli':
            faces([poly],'#CBF39B')
            for i in range(-4,5):
                u=.014*i
                tube([pos(i*.002,.008,.001),pos(i*.003,.057,.001),pos(u,.112-abs(i)*.005,.001)],.0023,'#8CC548',sides=5)
            for i in range(180):
                x,y=rng.uniform(-.077,.077),rng.uniform(.09,.162)
                if inside(poly,x,y):
                    ball(pos(x,y,.0013),(.002,.004,.004),rng.choice(['#6CA920','#2C712D','#83BE32']),segments=7,rings=4)
        else:
            faces([poly],'#FFEABE')
            xs,ys=zip(*poly)
            cx=(min(xs)+max(xs))/2
            for i in range(-3,4):
                x=cx+i*.011
                if inside(poly,x,.011):
                    ring(x,.011,.004,.00135,'#ED966D',.0012)
            for i in range(48):
                x,y=rng.uniform(min(xs),max(xs)),rng.uniform(.024,max(ys))
                if inside(poly,x,y):
                    ball(pos(x,y,.001),(.0025,.005,.004),rng.choice(['#FFE5BD','#FFBA9D','#FFF6DD']),segments=7,rings=4)
