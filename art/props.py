"""Seven original desk props and matching cross sections.

The lasts, profiles and trim dimensions below are in mm. All public functions
take / return metres (and radians), as does the Blender modelling library.
"""
from math import cos, pi, sin, sqrt, tau
from random import Random

from bakery import ball, box, cyl, label, lathe, mat, mesh, torus, tube


def _m(p):
    return tuple(x * .001 for x in p)


def _line(points, radius, color, loop=False, n=6):
    return tube([_m(p) for p in points], radius * .001, color, cyclic=loop, sides=n)


def _oval(p, radii, color, rot=(0, 0, 0), n=12):
    return ball(_m(p), _m(radii), color, rot, segments=n, rings=n//2)


def _loft(rings, color, cap=True, smooth=True):
    """Join counterclockwise rings ordered along an axis, with flat end caps."""
    n = len(rings[0])
    verts = [_m(v) for ring in rings for v in ring]
    faces = []
    for k in range(0, len(verts) - n, n):
        for i in range(n):
            a, b = k+i, k+(i+1) % n
            faces.append((a, b, b+n, a+n))
    if cap:
        faces.extend([tuple(reversed(range(n))), tuple(range(len(verts)-n, len(verts)))])
    obj = mesh(verts, faces, color, smooth=smooth)
    if cap and smooth:
        for f in obj.data.polygons[-2:]:
            f.use_smooth = False
    return obj


def _rect(x, y, z, w, h, radius, steps=3):
    ring = []
    for i, (sx, sy) in enumerate(((1, 1), (-1, 1), (-1, -1), (1, -1))):
        for j in range(steps+1):
            a = (i + j/steps) * pi/2
            ring.append((x + sx*(w/2-radius) + radius*cos(a),
                         y + sy*(h/2-radius) + radius*sin(a), z))
    return ring


def _shell(x, y, w, h, radius, levels, color, steps=4):
    return _loft([_rect(x, y, z, w-2*d, h-2*d, radius-d, steps) for z, d in levels], color)


def _slice_last(rings, angle):
    """Intersect the longitudinal edges of a shoe last with the blade plane."""
    c, s = cos(angle), sin(angle)
    points = []
    for column in zip(*rings):
        for a, b in zip(column, column[1:]):
            u, v = c*a[0]+s*a[1], c*b[0]+s*b[1]
            if u <= 0 < v:
                y, z = (a[k] + (b[k]-a[k])*u/(u-v) for k in (1, 2))
                points.append((y/c, z))
                break
    return points


def _mirror(profile):
    return [(r, z) for r, z in profile] + [(-r, z) for r, z in reversed(profile)]


def keyboard():
    # 15-unit compact layout. The tapered caps stand above the switch plate.
    ink, tray = '#193344', '#196664'
    _shell(0, 0, 287, 103, 11, [(0, 4), (1, 1), (3, 0), (8, 0)], ink)
    _shell(0, 0, 292, 108, 13, [(6, 3), (7, .7), (9, 0), (22, 0),
                                (25, 1.5), (26, 4)], tray)
    _shell(0, 0, 292.4, 108.4, 13, [(10, .3), (10.5, 0), (12, 0),
                                    (12.5, .3)], mat('#E5B055', .48, .29))
    _shell(0, 0, 275, 93, 6, [(25, 0), (26.5, 0), (27, .5)], ink)
    cream, mint, amber, pop = '#FFF3D8', '#76D5BD', '#FFC04C', '#FA5538'
    rows = [
        [('ESC', 1, pop), *'1234567890-=', ('<', 2, mint)],
        [('TAB', 1.5, mint), *'QWERTYUIOP[]', ('\\', 1.5, cream)],
        [('CAPS', 1.75, mint), *"ASDFGHJKL;'", ('ENTER', 2.25, amber)],
        [('SHIFT', 2.25, mint), *'ZXCVBNM,./', ('SHIFT', 1.75, mint), ('^', 1, pop)],
        [('CTRL', 1.25, mint), ('FN', 1.25, mint), ('ALT', 1.25, mint),
         ('', 6.25, amber), ('ALT', 1, mint), ('FN', 1, mint),
         ('<', 1, pop), ('v', 1, pop), ('>', 1, pop)]
    ]
    for r, row in enumerate(rows):
        x, y = -135, (2-r)*18
        for key in row:
            glyph, units, color = (key, 1, cream) if isinstance(key, str) else key
            width = units*18
            cx = x + width/2
            x += width
            _shell(cx, y, width-1, 17, 3.65, [(26.8, .5), (28, 0), (30, 0),
                   (38.5, 1.4), (39.7, 2.2), (40, 3)], color, steps=2)
            if glyph:
                size = .009 if len(glyph) == 1 else .005
                label(glyph, _m((cx, y, 40.15)), size, ink if color != pop else cream,
                      rot=(0, 0, 0), depth=0)
    for i in range(3):
        cyl(_m((105+8*i, 50, 26)), .0015, .0006, (pop, amber, cream)[i], segments=12)
    label('D E S K   /   6 2', _m((-103, 50, 26.2)), .004, cream, rot=(0, 0, 0), depth=0)


# Oxford shoe, from the toe to the back seam. Each station gives the
# longitudinal coordinate, half breadth, welt height and crown height.
_OXFORD = [
    (-137, 5, 23, 31), (-134, 19, 22, 40), (-125, 33, 20, 49),
    (-111, 43, 17, 54), (-95, 49, 16, 57), (-76, 52, 16, 59),
    (-55, 53, 16, 62), (-37, 52, 17, 68), (-22, 50, 18, 76),
    (-8, 48, 19, 83), (7, 46, 21, 90), (22, 43, 23, 98),
    (39, 41, 25, 105), (52, 40, 27, 101), (69, 40, 28, 96),
    (92, 41, 28, 96), (109, 39, 28, 98), (122, 34, 28, 99),
    (131, 26, 28, 97), (136, 15, 28, 93), (138, 4, 28, 86),
]
_UPPER = [(1, 0), (1, .1), (.96, .24), (.89, .42), (.79, .61),
          (.64, .77), (.48, .88), (.30, .95), (.15, .985)]


def _last(stations, path):
    top = path + [(0, 1)] + [(-y, z) for y, z in reversed(path)]
    return [[(x, y*r, base + z*(crown-base)) for y, z in top]
            for x, r, base, crown in stations]


def _sole(stations, path):
    return [[(x, sign*(r+dy*min(1, r/14)), base+dz) for sign in (1, -1)
             for dy, dz in (path if sign == 1 else reversed(path))]
            for x, r, base, _ in stations]


def _lerp(stations, x):
    for a, b in zip(stations, stations[1:]):
        if a[0] <= x <= b[0]:
            t = (x-a[0])/(b[0]-a[0])
            return tuple(u*(1-t) + v*t for u, v in zip(a[1:], b[1:]))
    raise ValueError('Point falls outside last')


def _skin(stations, path, x, y, lift=0):
    r, base, crown = _lerp(stations, x)
    f, = _lerp([(0, 1)] + list(reversed(path)), min(1, abs(y)/r))
    return x, y, base + (crown-base)*f + lift


def shoe():
    upper = mat('#292B35', .14, .26)
    panel = mat('#22232A', .12, .22)
    lining, piping = '#462626', '#171622'
    brass = mat('#DFA459', .72, .26)
    # Stacked leather heel, beveled outsole, amber welt and hand stitching.
    _loft(_sole(_OXFORD, [(0, -16), (3, -14), (4, -9), (4, -6), (2, -4)]), '#1B1521')
    _loft(_sole(_OXFORD, [(1, -6), (3.8, -5), (4.2, -3), (3.8, -.5), (.5, .6)]), '#975538')
    heel = [(45, 35, 0, 0), (48, 40, 0, 0), (70, 42, 0, 0),
            (104, 42, 0, 0), (122, 36, 0, 0), (132, 28, 0, 0), (138, 11, 0, 0)]
    _loft(_sole(heel, [(-3, 0), (0, 2), (0, 10), (-1, 13)]), '#221A1D')
    _loft(_sole(heel, [(-1, 4), (.2, 5), (.2, 6), (-1, 7)]), '#754638')
    # Lower the heel bed under the opening, preserving the smooth upper outside.
    def bed(x, y, z):
        a = ((x-86)/41)**2+(y/28)**2
        return x, y, z - min(1, max(0, (1.25-a)*3))*34
    _loft([[bed(*p) for p in ring] for ring in _last(_OXFORD, _UPPER)], upper)
    # A contrasting cap toe and a line of traditional brogue perforations.
    cap = [(x, r+1, b, h+1.4) for x, r, b, h in _OXFORD[:6]]
    cap.append((-75, 52, 16, 59))
    _loft(_last(cap, _UPPER), panel)
    _line(_last([(-77, 53, 17, 60.5)], _UPPER)[0], .85, piping)
    for sign in (-1, 1):
        for x in range(-128, 129, 7):
            r, b, _ = _lerp(_OXFORD, x)
            _oval((x, sign*(r+2.2), b), (2.3, .54, .43), '#D5A461', n=6)
        for y in range(3, 51, 6):
            _oval(_skin(_OXFORD, _UPPER, -82, sign*y, 1.3),
                  (1.25, 1.15, 1.15), '#090C11', n=8)
        # Quarter seam curves down to the shank, away from the eyelets.
        seam = []
        for x, fraction in [(-33, .29), (-29, .49), (-22, .69), (-15, .80),
                            (-5, .88), (7, .93), (23, .96), (37, .98), (46, 1)]:
            w, _, _ = _lerp(_OXFORD, x)
            seam.append(_skin(_OXFORD, _UPPER, x, sign*w*fraction, .8))
        _line(seam, 1.2, piping)
        _line([(x+3, y, z+.6) for x, y, z in seam], .54, '#55525B')
    # Raised rolled collar with a recessed oxblood insole.
    def opening(rx, ry, z):
        return [(86 + rx*cos(tau*i/36), ry*sin(tau*i/36), z+3*cos(tau*i/36)**2)
                for i in range(36)]
    _loft([opening(46, 32, 57), opening(45, 31, 87), opening(42, 29, 99),
           opening(39, 26, 103), opening(36, 23, 103), opening(34, 21, 99)],
          upper, cap=False)
    _loft([opening(34, 21, 99), opening(33, 20, 92), opening(30, 18, 66)],
          lining, cap=False)
    _oval((86, 0, 68), (34, 22, 4), '#503138', n=16)
    _line(opening(36, 23, 102), 1.15, '#B57041', True)
    # Curved eyelet stays and criss-crossed waxed laces follow the last.
    xs = [-25, -12, 1, 14, 27]
    for sign in (-1, 1):
        _line([_skin(_OXFORD, _UPPER, x, sign*13, 1.2) for x in [-32, *xs, 39]],
              1.35, piping)
        for x in xs:
            p = _skin(_OXFORD, _UPPER, x, sign*18, 1)
            torus(_m(p), .0023, .00085, brass, rot=(sign*-.45, -.4, 0), segments=12, sides=5)
        for x in xs[:-1]:
            _line([_skin(_OXFORD, _UPPER, x+13*i/8, sign*(18-4.5*i),
                         2 + (3.1 if sign > 0 else .6)*sin(pi*i/8))
                   for i in range(9)], 1.6, '#484048')
    _line([_skin(_OXFORD, _UPPER, xs[0], y, 2) for y in range(-18, 19, 6)],
          1.6, '#484048')


def _leaf(origin, tip, across, arch, color, accent):
    # Folded blade with a curved midrib. Separate front/back faces for culling.
    verts, faces, vein = [], [], []
    for i, width in enumerate((.05, .63, .92, 1, .74, .38, .02)):
        t = i / 6
        p = [a*(1-t)+b*t for a, b in zip(origin, tip)]
        p[2] += arch*sin(pi*t)
        vein.append(p)
        for side in (-1, 0, 1):
            u = [a+b*width*side for a, b in zip(p, across)]
            u[2] += (3+i%2)*width*abs(side)
            verts.append(_m(u))
        if i:
            for j in range(2):
                k = 3*i+j
                f = (k-3, k-2, k+1, k)
                faces.extend((f, tuple(reversed(f))))
    mesh(verts, faces, color)
    _line(vein, .9, accent, n=5)


def melon():
    # Longitudinal bands share vertices, so there are no floating decals.
    # Different amounts of jitter at each stripe edge break up the repetition.
    rng = Random(302)
    palette = ['#176745', '#258447', '#9ACD47', '#88C43C', '#B3D94B', '#398E43']
    rings = []
    for k in range(41):
        ring = []
        p = pi*(k+.18)/40.36
        z = max(0, 86-87*cos(p))
        for i in range(11):
            bend = .09*sin(p*3+i*tau/11) + .019*sin(p*11+i*tau/11)
            for edge in (-.16, .025, .138, .239, .41, .598, .701):
                t = (i + edge + bend + rng.uniform(-.027, .027)) * tau/11
                ring.append((101*sin(p)*cos(t), 87*sin(p)*sin(t), z))
        if rings and z == 0:
            rings.pop()
        rings.append(ring)
    obj = _loft(rings, palette[0])
    for c in palette[1:]:
        obj.data.materials.append(mat(c))
    for f in obj.data.polygons[:-2]:
        slot = f.index % 7
        f.material_index = (0, 0, 1, 2, 3, 2, 5)[slot]
        if slot in (3, 5) and rng.random() < .26:
            f.material_index = 4
    # Dry cork scar, stem and spiral tendril.
    _oval((0, 0, 172), (11, 10, 2.6), '#C1B33E', n=20)
    tube([_m(p) for p in [(0, 0, 171), (0, 0, 176), (2, 1, 183),
                           (9, 2, 189), (19, 3, 192), (22, 3, 193)]],
         [.0075, .006, .0047, .004, .0038, .0043], '#6B8E33', sides=12)
    _leaf((2, 0, 181), (-46, -17, 176), (-5, 15, 5), 7, '#388B3D', '#A5C23F')
    curl = [(7, 0, 186), (12, -8, 186)]
    for i in range(31):
        t, r = tau*i/21, 13-.34*i
        curl.append((26-r*cos(t), -17-r*sin(t), 179+6*cos(t)))
    _line(curl, 1.35, '#76A030')


_BELL = [(63, 0), (66, 1), (67, 4), (67, 8), (66, 11), (64, 12),
         (62, 14), (61, 26), (59, 35), (54, 46), (47, 55), (39, 61),
         (29, 66), (21, 68), (19, 70), (19, 79), (18, 82), (15, 84)]


def plunger():
    # Thick red rubber bell with molded ridges and a warm turned wooden shaft.
    rubber = mat('#EF4230', 0, .38)
    lathe((0, 0, 0), [_m(p) for p in _BELL], rubber, segments=48)
    for z, r, thickness, c in [(8, 66, 1.6, '#AF282A'), (16, 62, 1.4, rubber),
                               (23, 61, 1.8, rubber), (30, 60, 1.7, rubber),
                               (73, 19, 1.7, '#C82B22'), (80, 18, 1.9, rubber)]:
        torus((0, 0, z*.001), r*.001, thickness*.001, c, segments=40, sides=6)
    # Long grain in the shaft tapers and curves around a small knot.
    rings = []
    for k in range(17):
        ring = []
        for i in range(32):
            t = tau*i/32 + .042*sin(1.2*i+.54*k) + .04*sin(k+.31*i)
            ring.append((10*cos(t), 10*sin(t), 82+11*k))
        rings.append(ring)
    wood = _loft(rings, '#ECB16B')
    for chip in ('#E5A25C', '#F7C57F', '#D99150'):
        wood.data.materials.append(mat(chip))
    for f in wood.data.polygons[:-2]:
        f.material_index = (0, 1, 0, 2, 0, 1, 3, 1, 0, 2, 0)[(f.index % 32) % 11]
    # Brass ferrule, dipped grip with thumb grooves and a rounded knob.
    brass = mat('#F1BB62', .65, .24)
    cyl((0, 0, .089), .011, .011, brass, bevel=.001, segments=24)
    grip = [(10, 230), (12, 231), (13, 234), (13, 237), (11, 241),
            (11, 263), (14, 273), (14, 278), (13, 281), (10, 284), (5, 285)]
    lathe((0, 0, 0), [_m(p) for p in grip], '#0E656A', segments=24)
    for z in (245, 250, 255, 260):
        torus((0, 0, z*.001), .011, .0009, '#0D545B', segments=24, sides=5)
    torus((0, 0, .275), .014, .001, brass, segments=24, sides=6)


# A pair of house slippers, lined with plush and topped by little lop rabbits.
_SLIDE = [
    (-108, 4, 19, 23), (-105, 19, 19, 36), (-98, 30, 19, 46),
    (-87, 39, 19, 56), (-73, 44, 19, 62), (-56, 46, 19, 65),
    (-35, 46, 19, 67), (-15, 45, 19, 68), (7, 44, 19, 68),
    (22, 43, 19, 67), (31, 42, 19, 63), (38, 41, 19, 54),
    (44, 40, 19, 39), (49, 39, 19, 26), (52, 39, 19, 22),
    (69, 38, 19, 22), (82, 36, 19, 22), (95, 30, 19, 22),
    (104, 19, 19, 22), (108, 4, 19, 22)
]
_SLIDE_TOP = [(1, 0), (1, .16), (.96, .34), (.86, .54), (.71, .72),
              (.54, .85), (.34, .94), (.16, .985)]


def _offset(rings, dy):
    return [[(x, y+dy, z) for x, y, z in ring] for ring in rings]


def slippers():
    fur = mat('#FFF4D9', 0, .78)
    accent, lining, eye = '#FF8991', '#EE6B6E', mat('#532E38', 0, .2)
    for cy in (-53, 53):
        # Triple layer molded footbed, an embroidered line and padded rim.
        _loft(_offset(_sole(_SLIDE, [(-2, -19), (0, -17), (1, -13), (1, -9),
                                      (0, -7), (-2, -5)]), cy), lining)
        _loft(_offset(_sole(_SLIDE, [(-1, -10), (.6, -9), (1.4, -6), (1, -2),
                                      (0, 1), (-4, 4), (-9, 5)]), cy), accent)
        _loft(_offset(_sole(_SLIDE, [(-4, 0), (-3, 2), (-7, 6), (-12, 7)]), cy), '#FFCFAB')
        upper = _offset(_last(_SLIDE[:15], _SLIDE_TOP), cy)
        _loft(upper, fur)
        _line(upper[10], 3.4, accent, n=8)
        _line(upper[11], 1.8, '#FFE1DA', n=7)
        # Tiny crescent eyes, dot highlights and rosy cheeks.
        for s in (-1, 1):
            _oval((-69, cy+s*18, 59), (5, 5, 5.4), eye)
            _oval((-71, cy+s*18-1, 63.8), (1.3, 1.3, 1.2), '#FFFFFF', n=8)
            _oval((-73, cy+s*29, 50), (6, 7.5, 3.6), accent,
                  rot=(-s*.6, -.33, 0))
            _oval((-80, cy+s*5, 58), (8, 7.5, 4.8), '#FFFEFC',
                  rot=(0, -.34, 0))
            # Ears are tilted and splayed apart. They rise above the vamp.
            rot = (0, -.37, s*.18)
            _oval((-29, cy+s*19, 72), (25, 10.5, 9.8), fur, rot, n=18)
            _oval((-32, cy+s*18, 79), (18, 6.5, 3.1), '#FFAB9E', rot, n=16)
        _oval((-78, cy, 63.2), (3.8, 4.6, 2.5), lining, rot=(0, -.25, 0))
        _line([(52, cy, 26), (61, cy, 27), (70, cy, 27)], 1.4, lining)
        for s in (-1, 1):
            _line([(64, cy, 27), (70, cy+s*6, 27), (80, cy+s*6, 27),
                   (75, cy+s*2, 27), (64, cy, 27)], 1.2, lining)


def phone():
    # Face-down anodized handset. Generous corner radii preserve the silhouette
    # even when scaled down. Three independent lens barrels catch the light.
    rim = mat('#A6B9EB', .71, .27)
    edge = mat('#E7E8FF', .72, .24)
    ink = mat('#16172A', .08, .21)
    glass = mat('#26365C', .1, .14)
    _shell(0, 0, 83.5, 162.5, 13, [(0, 2.4), (.6, 1), (1.8, 0), (4, 0)], ink, 6)
    _shell(0, 0, 84, 163, 13, [(2, 1), (2.8, 0), (11, 0), (12, .6), (13, 2)], rim, 6)
    _shell(0, 0, 81.6, 160.6, 12, [(11, 0), (12.8, 0), (13.7, .7), (14, 2)], '#9AABEF', 6)
    for s in (-1, 1):
        for y in (-57, 57):
            box(_m((41.67*s, y, 6.8)), _m((.88, 1.8, 9)), '#E8EBFF')
        for y in ([12] if s == 1 else [13, 32]):
            box(_m((42.25*s, y, 7.2)), _m((2, 15 if s < 0 else 24, 4)), edge, .00094)
        for k in range(5):
            cyl(_m((s*(13+3*k), -81.5, 7)), .00094, .00035, ink, (pi/2, 0, 0), segments=10)
    box(_m((0, -81.46, 7)), _m((11, .68, 3.6)), ink, .0003)
    _shell(-12.5, 51, 48, 48, 11, [(13, 0), (16, 0), (17.5, .8), (18, 2)], rim, 5)
    _shell(-12.5, 51, 45, 45, 9.5, [(17, 0), (18.25, 0)], '#BFCBF7', 5)
    for x, y in [(-23, 62), (-23, 40), (-4, 51)]:
        for z, r, h, c in [(19, 10, 3.2, edge), (20.5, 9.3, 1.6, ink),
                           (21.2, 7.8, .55, glass), (21.6, 5.1, .46, ink),
                           (21.83, 2.8, .35, '#293873')]:
            cyl(_m((x, y, z)), r*.001, h*.001, c, segments=24)
        _oval((x-2.3, y-2.3, 22), (1.15, 1.15, .21), '#E3F4FF', n=8)
    for x, y, r, c in [(-4, 66, 4.5, edge), (-4, 66, 3.65, '#FFF4D5'),
                        (-5, 35, 3.4, ink), (3, 37, .95, ink)]:
        cyl(_m((x, y, 18.68 if c == edge else 18.85)), r*.001, .00094, c, segments=20)
    # Three embossed, four-point stars on the rear panel.
    for x, y, r in [(-3, -10, 11), (7, -1, 4.5), (8, -18, 3.2)]:
        star = []
        for i in range(8):
            a, q = tau*i/8, r*(.34 if i % 2 else 1)
            star.append((x+q*cos(a), y+q*sin(a)))
        _loft([[(u, v, z) for u, v in star] for z in (13.8, 14.23)], edge)


def broccoli():
    # Fluted stalk and bifurcating stems, a rosette of leaves, then compact
    # heads of varying size. All offsets and individual florets are repeatable.
    lime, stalk, shade = '#C8E370', '#89BC42', '#4A9F3D'
    rng = Random(802)
    stem = []
    for z, r in ((0, 22), (3, 25), (31, 24), (54, 28), (69, 39), (86, 47), (106, 40)):
        row = []
        for i in range(32):
            a = tau*i/32
            f = r*(1+.05*cos(8*a+z*.02))
            row.append((f*cos(a), f*sin(a), z))
        stem.append(row)
    trunk = _loft(stem, stalk)
    trunk.data.materials.append(mat(lime))
    trunk.data.materials.append(mat(shade))
    for f in trunk.data.polygons[:-2]:
        f.material_index = (0, 0, 1, 0)[f.index % 4] if f.index < 128 else 2
    palette = ['#1A7838', '#368C2F', '#297B35', '#4C9D37', '#67AE35']
    heads = [(0, 1, 135, 31)]
    for i in range(8):
        a = i*tau/8+.18
        c, s = cos(a), sin(a)
        z = 103+9*sin(i*2.52)
        heads.append((53*c, 53*s, z, rng.uniform(26, 31)))
        tube([_m((14*c, 14*s, 26)), _m((25*c, 25*s, 54)),
              _m((45*c, 45*s, 77)), _m((53*c, 53*s, z))],
             [.009, .014, .016, .021], (stalk, '#66AC3C')[i%2], sides=10)
        if i % 2:
            _leaf((18*c, 18*s, 25), (77*c, 77*s, 93), (-17*s, 17*c, 4),
                  -8, '#419B42', '#9BCA48')
    for i in range(5):
        a = tau*i/5
        heads.append((32*cos(a), 32*sin(a), 128+rng.uniform(-5, 5), 25))
    for i, (x, y, z, r) in enumerate(heads):
        _oval((x, y, z), (r, r, .87*r), palette[i % 3], n=12)
        # Fibonacci distribution avoids obvious latitude rings.
        for j in range(24):
            t, up = 2.399963*j + i, 1-1.48*j/24
            h = sqrt(1-up**2)
            if up < .18 and x*cos(t)+y*sin(t) < 0:
                continue
            p = (x+.86*r*h*cos(t), y+.86*r*h*sin(t), z+.74*r*up)
            q = rng.uniform(.25, .44)*r
            chip = rng.choice(palette[1:] if up > .42 else palette[:3])
            _oval(p, (q, q, .98*q), chip, n=8)


def section(name, angle):
    """Closed contour(s) of the main body, in blade-local (u, z) metres.

    Insets leave a narrow rim of the original material around the filling.
    The side panel, keycaps, handle, ear tips and leaves keep their own caps.
    """
    c = cos(angle)
    if name == 'keyboard':
        parts = [_mirror([(46/c, 1), (50/c, 3), (50/c, 8), (53/c, 10),
                          (53/c, 22), (51/c, 25)])]
    elif name == 'shoe':
        path = _slice_last(_last(_OXFORD, _UPPER), angle)
        parts = [[(y*.98, z*.985) for y, z in path]]
    elif name == 'melon':
        half = 1/sqrt((sin(angle)/101)**2+(c/87)**2)
        parts = [[((half-2)*cos(tau*i/64), 86+85*sin(tau*i/64)) for i in range(64)]]
    elif name == 'plunger':
        parts = [_mirror([(r-1.3, z*.97+.9) for r, z in _BELL])]
    elif name == 'slippers':
        parts = []
        for y in (-53, 53):
            shape = _slice_last(_offset(_last(_SLIDE, _SLIDE_TOP), y), angle)
            path = [(u*.98+y/c*.02, z*.98) for u, z in shape]
            parts.append([(path[0][0]-3, 1.5), *path, (path[-1][0]+3, 1.5)])
    elif name == 'phone':
        parts = [_mirror([(78/c, 1.1), (79/c, 3), (79/c, 10.5), (77/c, 12.9)])]
    elif name == 'broccoli':
        parts = [_mirror([(21, 1), (22, 28), (26, 53), (36, 66), (49, 79),
                          (67, 87), (75, 98), (74, 112), (65, 125), (50, 140),
                          (33, 146), (20, 153), (7, 159)])]
    else:
        raise ValueError('Unknown prop ' + name)
    return [[_m(p) for p in path] for path in parts]
