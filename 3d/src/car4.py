# Процедурная модель кроссовера для игры (версия 2).
# Кузов — лофт по сечениям; ключевые точки сечения (порог, плечо, пояс окон, край крыши) идут целыми рядами вершин,
# поэтому границы стёкол и арки гладкие. Арки — часть сечения (низ кузова поднимается по окружности), без булевых операций.
# Фонари, фары, панельные зазоры, хром окон, номера — отдельные тонкие полосы поверх кузова, а не раскраска граней.
# Пропорции: L 4.84, W 1.94, H 1.65, база 2.90. Дизайн свой.
import bpy, bmesh, math, sys, os
import numpy as np
from mathutils import Vector

args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = args[0] if args else '/home/claude/car3d/out'
VIEWS = args[1].split(',') if len(args) > 1 else ['side', 'top', 'rear34', 'front34']
COLOR = tuple(float(v) for v in os.environ.get('COLOR', '0.085,0.09,0.1').split(','))
os.makedirs(OUT, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene

L2 = 2.42
XF, XR = 1.55, -1.38          # оси, база 2.90
RW = 0.37                     # радиус колеса
RA = RW + 0.065               # радиус арки
ZC = RW                       # высота оси

def cr(pts, x):
    xs = [p[0] for p in pts]; ys = [p[1] for p in pts]
    if x <= xs[0]: return ys[0]
    if x >= xs[-1]: return ys[-1]
    i = max(0, min(len(xs) - 2, int(np.searchsorted(xs, x) - 1)))
    p0 = ys[max(0, i - 1)]; p1 = ys[i]; p2 = ys[i + 1]; p3 = ys[min(len(ys) - 1, i + 2)]
    t = (x - xs[i]) / (xs[i + 1] - xs[i])
    return 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t ** 3)
def sstep(a, b, x):
    t = min(1, max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t)

# силуэт сбоку: длинный капот с опущенным носом, покатая крыша, спойлер, заваленная дверь багажника
_TOP = [(-2.43, 0.58), (-2.42, 0.88), (-2.38, 1.06), (-2.25, 1.23), (-2.0, 1.42), (-1.75, 1.55), (-1.2, 1.635), (-0.6, 1.672), (-0.1, 1.665), (0.2, 1.64),
        (0.45, 1.53), (0.7, 1.38), (0.95, 1.235), (1.12, 1.19), (1.5, 1.15), (1.9, 1.115), (2.2, 1.075), (2.36, 1.02), (2.43, 0.94), (2.445, 0.62)]   # капот выше, лобовое с выпуклостью
SQ = lambda z: 0.45 + (z - 0.45) * 0.9 if z > 0.45 else z           # общий «приземляющий» коэффициент по высоте
TOP = [(x, SQ(z)) for x, z in _TOP]
BOT = [(-2.43, 0.43), (-2.32, 0.33), (-2.0, 0.27), (-1.2, 0.225), (1.2, 0.225), (2.05, 0.28), (2.36, 0.36), (2.44, 0.43)]
BELT = [(x, SQ(z) - 0.035) for x, z in [(-2.4, 1.06), (-2.0, 1.24), (-1.6, 1.245), (0.0, 1.215), (0.9, 1.17), (1.4, 1.02), (2.44, 0.86)]]
def plan_w(x):
    base = 0.97 if x > -1.6 else 0.97 - 0.035 * ((-1.6 - x) / 0.83)
    p = 4.6 if x > 0 else 6.0
    e = abs(x) / (L2 + 0.02)
    return base * (1 - min(e, 1) ** p) ** (1 / p)
def gh(x): return sstep(-2.3, -1.98, x) * (1 - sstep(0.95, 1.22, x))
def arch_bottom(x):
    z = cr(BOT, x)
    for xa in (XF, XR):
        d = abs(x - xa)
        if d < RA: z = max(z, ZC + math.sqrt(RA * RA - d * d))
    return z

# ключевые точки половины сечения; каждый отрезок делится на SUB частей — ключевые точки дают сплошные ряды вершин
SUB = 5
KEY_NAMES = ['bc', 'b1', 'b2', 'sill', 'low', 'low2', 'shL', 'sh', 'sh2', 'belt', 'belt2', 'gmid', 'rcorner', 'r1', 'hc', 'r2', 'tc']
def section(x):
    zb0 = cr(BOT, x); zb = arch_bottom(x); zt = cr(TOP, x); w = plan_w(x)
    zbelt = min(zt - 0.02, cr(BELT, x)); g = gh(x)
    zsh = min(cr([(-2.4, 0.99), (0.0, 0.965), (2.4, 0.92)], x), zt - 0.07, zbelt - 0.05)   # плечевая линия почти горизонтальна от фары до фонаря
    zsill = max(zb + 0.03, zb0 + 0.1); zlow = min(zsh - 0.18, zsill + 0.2)
    wr = min(0.64 * g + w * 0.8 * (1 - g), w * 0.93); hz = zt - zbelt
    hood = 1 - g                                                      # на капоте две продольные гряды, едва заметные
    fl = sum(0.018 * math.exp(-((x - xa) / 0.62) ** 2) for xa in (XF, XR))   # расширители арок, плавные
    return [(0.0, zb0), (w * 0.86, zb0), (w * 0.97 + fl * 0.6, zb), (w + fl, zsill),
            (w * 0.978 + fl * 0.8, zlow), (w * 0.99 + fl * 0.7, zlow + 0.03),                # поднутрение по низу дверей
            (w * 0.995 + fl * 0.5, zsh - 0.07), (w * 1.005 + fl * 0.15, zsh), (w * 0.972, zsh + 0.022),
            (w * 0.95, zbelt), (w * 0.94, zbelt + 0.006), (wr + (w * 0.94 - wr) * 0.52, zbelt + hz * 0.45),
            (wr + 0.02 * g + w * 0.04 * hood, zt - 0.035 - 0.03 * hood), (wr * 0.9, zt - 0.012 + 0.004 * hood),
            (w * 0.5 * hood + wr * 0.62 * g, zt + 0.003 * hood), (wr * 0.35, zt - 0.002 * hood), (0.0, zt + 0.004 * (1 - g))]
def subdiv(key):
    out = []
    for i in range(len(key) - 1):
        a, b = np.array(key[i]), np.array(key[i + 1])
        for j in range(SUB): out.append(tuple(a + (b - a) * j / SUB))
    out.append(key[-1]); return out
SEG = {n: i * SUB for i, n in enumerate(KEY_NAMES)}                  # индекс вершины ключевой точки в сечении

# сетка по длине гуще у арок и на концах
xs = np.concatenate([np.linspace(-L2, -1.9, 100, endpoint=False), np.linspace(-1.9, L2 + 0.02, 290)])   # у кормы сечения чаще: на крутой двери багажника кромка стекла без ступенек
RINGS = []
for x in xs:
    pts = subdiv(section(x)); RINGS.append((x, np.array([p[0] for p in pts]), np.array([p[1] for p in pts])))
NV = len(RINGS[0][1])
bm = bmesh.new(); grid = []
for x, ys, zs in RINGS:
    row = [bm.verts.new((x, ys[k], zs[k])) for k in range(NV)]
    row += [bm.verts.new((x, -ys[k], zs[k])) for k in range(NV - 2, 0, -1)]
    grid.append(row)
M = len(grid[0]); faces_meta = []
for i in range(len(grid) - 1):
    for k in range(M):
        f = bm.faces.new((grid[i][k], grid[i][(k + 1) % M], grid[i + 1][(k + 1) % M], grid[i + 1][k]))
        kk = k if k < NV - 1 else (M - k) - 1                        # индекс отрезка в левой половине
        faces_meta.append((f, kk, i))
bm.faces.new(grid[0][::-1]); bm.faces.new(grid[-1])
bm.normal_update()
me = bpy.data.meshes.new('body')

def mat(name, base, metal=0.0, rough=0.4, coat=0.0, emit=None, ew=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*base, 1); b.inputs['Metallic'].default_value = metal; b.inputs['Roughness'].default_value = rough
    if coat: b.inputs['Coat Weight'].default_value = coat; b.inputs['Coat Roughness'].default_value = 0.03
    if emit: b.inputs['Emission Color'].default_value = (*emit, 1); b.inputs['Emission Strength'].default_value = ew
    return m
M_PAINT = mat('paint', COLOR, 0.55, 0.3, coat=1.0)
M_GLASS = mat('glass', (0.01, 0.012, 0.016), 0.0, 0.03, coat=0.8)
M_TRIM = mat('trim', (0.012, 0.012, 0.013), 0.0, 0.45)
M_GLOSSB = mat('glossblack', (0.008, 0.008, 0.009), 0.0, 0.08, coat=1.0)
M_GAP = mat('gap', (0.004, 0.004, 0.004), 0.0, 0.8)
M_CHROME = mat('chrome', (0.85, 0.86, 0.88), 1.0, 0.1)
M_TAIL = mat('tail', (0.4, 0.0, 0.0), 0.0, 0.12, coat=1.0, emit=(1.0, 0.04, 0.02), ew=5.0)
M_TAILD = mat('tail_dark', (0.09, 0.0, 0.0), 0.0, 0.08, coat=1.0)
M_HEAD = mat('head', (0.9, 0.92, 0.95), 0.0, 0.1, emit=(1, 0.97, 0.92), ew=6.0)
M_LENS = mat('lens', (0.05, 0.055, 0.06), 0.8, 0.08, coat=1.0)
M_TIRE = mat('tire', (0.025, 0.025, 0.027), 0.0, 0.8)
M_RIM = mat('rim', (0.78, 0.8, 0.82), 0.55, 0.3, coat=0.5)
M_CAL = mat('caliper', (0.5, 0.05, 0.04), 0.2, 0.35)
M_PLATE = mat('plate', (0.92, 0.92, 0.9), 0.0, 0.45)
for m in (M_PAINT, M_GLASS, M_GLOSSB, M_TRIM): me.materials.append(m)
PAINT, GLASS, GLOSSB, TRIM = 0, 1, 2, 3
bm.normal_update()
for f, kk, i in faces_meta:
    x = xs[i]; m = PAINT
    if SEG['belt2'] <= kk < SEG['rcorner'] and gh(x) > 0.5:          # окна: ровно между рядом пояса и рядом края крыши
        m = GLASS
        if -0.3 < x < -0.19 or -1.48 < x < -1.41: m = GLOSSB          # стойки B и C чёрным глянцем
        if x < -1.74 and m == GLASS: m = PAINT                       # широкая стойка D в цвет кузова, окно сужается к ней
    if SEG['r1'] <= kk and -1.35 < x < -0.05 and f.calc_center_median().y.__abs__() < 0.43: m = GLASS   # панорамный люк
    if kk < SEG['sill']: m = TRIM                                     # низ порога и днище
    c = f.calc_center_median()
    if any(math.hypot(c.x - xa, c.z - ZC) < RA + 0.03 for xa in (XF, XR)) and abs(f.normal.y) < 0.6: m = TRIM   # всё, что видно внутри арки, чёрное, край закрывает отбортовка
    f.material_index = m
# лобовое и заднее стекло: верхние ряды, где крыша переходит в капот/багажник; низ заднего стекла ровный по высоте, а не по длине
ZRG = SQ(1.15)
for f, kk, i in faces_meta:
    x = xs[i]
    if SEG['rcorner'] <= kk < SEG['tc'] and (0.15 < x < 1.05 or (x < -1.97 and f.calc_center_median().z > ZRG)): f.material_index = GLASS   # лобовое и заднее только по верхним рядам: стойки A в цвет кузова
bm.to_mesh(me); bm.free()
body = bpy.data.objects.new('body', me); sc.collection.objects.link(body)
for p in me.polygons: p.use_smooth = True

# --- поиск точек на поверхности кузова для накладок ---
XS = np.array([r[0] for r in RINGS])
def ring(x):
    i = int(np.clip(np.searchsorted(XS, x), 1, len(XS) - 1)); t = (x - XS[i - 1]) / (XS[i] - XS[i - 1])
    return RINGS[i - 1][1] * (1 - t) + RINGS[i][1] * t, RINGS[i - 1][2] * (1 - t) + RINGS[i][2] * t
def side_y(x, z):
    ys, zs = ring(x); k0 = SEG['sill']; k1 = SEG['rcorner']
    return float(np.interp(z, zs[k0:k1 + 1], ys[k0:k1 + 1]))
def top_z(x, y):
    ys, zs = ring(x); k0 = SEG['rcorner']
    return float(np.interp(abs(y), ys[k0:][::-1], zs[k0:][::-1]))
def end_x(y, z, rear=True):
    """x на торце (корма/нос) для |y|, z: ищем первое сечение, где кузов шире |y| на высоте z"""
    rng = range(len(XS)) if rear else range(len(XS) - 1, -1, -1); prev = None
    for i in rng:
        ys, zs = RINGS[i][1], RINGS[i][2]
        if z < zs[0] or z > zs[-1]: prev = (XS[i], 0); continue
        wz = np.interp(z, zs[SEG['b2']:SEG['rcorner'] + 1], ys[SEG['b2']:SEG['rcorner'] + 1])
        if wz >= abs(y):
            if prev is None: return XS[i]
            px, pw = prev; t = (abs(y) - pw) / max(1e-4, wz - pw); return px + (XS[i] - px) * min(1, max(0, t))
        prev = (XS[i], wz)
    return XS[-1] if rear else XS[0]

def strip(name, P, m, close=False):
    """полоса из массива точек P[i][j] (i вдоль, j поперёк) — тонкая накладка"""
    bm = bmesh.new(); V = [[bm.verts.new(p) for p in row] for row in P]
    for i in range(len(V) - 1):
        for j in range(len(V[0]) - 1): bm.faces.new((V[i][j], V[i + 1][j], V[i + 1][j + 1], V[i][j + 1]))
    mh = bpy.data.meshes.new(name); bm.to_mesh(mh); bm.free(); o = bpy.data.objects.new(name, mh); sc.collection.objects.link(o); mh.materials.append(m)
    for p in mh.polygons: p.use_smooth = True
    return o
def tube(name, pts, r, m):
    cu = bpy.data.curves.new(name, 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = r; cu.bevel_resolution = 2
    sp = cu.splines.new('POLY'); sp.points.add(len(pts) - 1)
    for i, p in enumerate(pts): sp.points[i].co = (*p, 1)
    o = bpy.data.objects.new(name, cu); sc.collection.objects.link(o); cu.materials.append(m); return o
OFF = 0.004
# накладки кладём лучом на сам кузов: точно по поверхности, без «плавающих» полос на скруглениях носа и кормы
from mathutils.bvhtree import BVHTree
BVH = BVHTree.FromPolygons([v.co.copy() for v in me.vertices], [tuple(p.vertices) for p in me.polygons])
def hit(o, d, off, fb):
    loc, nor, idx, dist = BVH.ray_cast(Vector(o), Vector(d))
    if loc is None: return fb
    if nor.dot(Vector(d)) > 0: nor = -nor
    return tuple(loc + nor * off)
def on_side(x, z, sd, off=OFF): return hit((x, sd * 3, z), (0, -sd, 0), off, (x, sd * (side_y(x, z) + off), z))
def on_top(x, y, off=OFF): return hit((x, y, 3), (0, 0, -1), off, (x, y, top_z(x, y) + off))
def on_rear(y, z, off=OFF): return hit((-4, y, z), (1, 0, 0), off, (end_x(y, z, True) - off, y, z))
def on_front(y, z, off=OFF): return hit((4, y, z), (-1, 0, 0), off, (end_x(y, z, False) + off, y, z))

# --- фонари: светодиодная полоса через корму, по краям широкие блоки, заходят на боковины и там шире ---
def tail_band(z0, z1, y0, y1, m, nj=3):
    return [[on_rear(y, z0 + (z1 - z0) * j / nj) for j in range(nj + 1)] for y in np.linspace(y0, y1, 24)]
strip('tail_line', tail_band(SQ(0.975), SQ(0.995), -0.5, 0.5, M_TAIL), M_TAIL)
for sd in (1, -1):
    ya, yb = (0.48, 0.78) if sd > 0 else (-0.78, -0.48)
    strip('tail_dk', [[on_rear(y, z, 0.003) for z in np.linspace(SQ(0.885), SQ(0.93), 3)] for y in np.linspace(ya, yb, 16)], M_TAILD)
    # блок фонаря огибает угол кормы и клином уходит на боковину: точки кладём лучами из центра кормы, угол не рвётся
    def on_rad(th, z, off):
        d = Vector((math.cos(th), sd * math.sin(th), 0)); o = Vector((-1.7, 0, z)) + d * 3
        return hit(tuple(o), tuple(-d), off, tuple(Vector((-1.7, 0, z)) + d * 0.9))
    TH0, THC, TH1 = math.radians(146), math.radians(124), math.radians(108)
    def tz(th):
        if th >= THC: return SQ(0.93), SQ(1.035)
        k = (THC - th) / (THC - TH1); mid = (SQ(0.95) + SQ(1.035)) / 2 + 0.03 * k; h = (SQ(1.035) - SQ(0.93)) * (1 - 0.8 * k)
        return mid - h / 2, mid + h / 2
    strip('tail_blk', [[on_rad(th, tz(th)[0] + (tz(th)[1] - tz(th)[0]) * j / 4, 0.004) for j in range(5)] for th in np.linspace(TH0, TH1, 40)], M_TAIL)
# третий стоп-сигнал в спойлере

# --- фары: тёмная линза и тонкая полоса ДХО, заходят на крыло ---
for sd in (1, -1):
    HZT = lambda y: 0.936 - 0.01 * (y - 0.44) / 0.42                # верх фары по кромке капота
    HZB = lambda y: 0.89 - 0.05 * ((y - 0.44) / 0.42) ** 1.3         # низ: к краю ниже, фара шире к крылу
    strip('lens', [[on_front(sd * y, HZB(y) + (HZT(y) - HZB(y)) * j / 4, 0.003) for j in range(5)] for y in np.linspace(0.44, 0.86, 22)], M_LENS)
    strip('drl', [[on_front(sd * y, HZT(y) - 0.004 - dz, 0.007) for dz in (0, 0.012)] for y in np.linspace(0.45, 0.86, 22)], M_HEAD)
    tube('head_rim', [on_front(sd * y, HZB(y) + 0.002, 0.006) for y in np.linspace(0.44, 0.86, 22)], 0.003, M_CHROME)
    for yy in (0.56, 0.68):                                           # модули ближнего и дальнего
        px, py, pz = on_front(sd * yy, (HZB(yy) + HZT(yy) - 0.012) / 2, 0.0)
        bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=0.019, depth=0.012, location=(px + 0.001, py, pz), rotation=(0, math.pi / 2, 0)); pr = bpy.context.object; pr.data.materials.append(M_CHROME)
        bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=0.011, depth=0.014, location=(px + 0.002, py, pz), rotation=(0, math.pi / 2, 0)); pc = bpy.context.object; pc.data.materials.append(M_HEAD)
    # боковые воздухозаборники на углах бампера с хромовой рамкой

# решётка: широкая тёмная с хромовой рамкой, нижний воздухозаборник
# решётка: трапеция от кромки капота вниз, к низу уже; хромовая рамка и горизонтальные ламели
GT, GB = 0.86, 0.5                                               # верх и низ решётки
gw = lambda z: 0.44 + (z - GB) / (GT - GB) * 0.12               # полуширина: внизу 0.44, вверху 0.56
strip('grille', [[on_front(u * gw(z), z) for z in np.linspace(GB, GT, 8)] for u in np.linspace(-1, 1, 24)], M_GLOSSB)
for zz in np.linspace(GB + 0.04, GT - 0.04, 7):
    tube('grille_bar', [on_front(u * (gw(zz) - 0.025), zz, 0.007) for u in np.linspace(-1, 1, 14)], 0.0035, M_CHROME)
tube('grille_rim', [on_front(y, z, 0.009) for y, z in [(-gw(GB), GB), (gw(GB), GB), (gw(GT), GT), (-gw(GT), GT), (-gw(GB), GB)]], 0.007, M_CHROME)
# под решёткой чёрная полоса во всю ширину, по краям она поднимается в высокие угловатые воздухозаборники
IY0, IY1, IZ0, IZ1, IR = 0.6, 0.84, 0.34, 0.62, 0.05        # воздухозаборник: полуширина от и до, низ, верх, радиус угла
strip('low_band', [[on_front(y, z) for z in np.linspace(0.3, 0.43, 3)] for y in np.linspace(-0.64, 0.64, 30)], M_GLOSSB)
def rrect(y0, y1, z0, z1, r, n=6):
    P = []
    for cy, cz, a0 in ((y1 - r, z1 - r, 0), (y0 + r, z1 - r, 90), (y0 + r, z0 + r, 180), (y1 - r, z0 + r, 270)):
        P += [(cy + r * math.cos(math.radians(a0 + 90 * i / n)), cz + r * math.sin(math.radians(a0 + 90 * i / n))) for i in range(n + 1)]
    return P + [P[0]]
for sd in (1, -1):
    strip('intake', [[on_front(sd * y, z) for z in np.linspace(IZ0 + 0.01, IZ1 - 0.01, 6)] for y in np.linspace(IY0 + 0.01, IY1 - 0.01, 10)], M_GLOSSB)
    tube('intake_rim', [on_front(sd * y, z, 0.009) for y, z in rrect(IY0, IY1, IZ0, IZ1, IR)], 0.008, M_CHROME)
    for zz in np.linspace(IZ0 + 0.06, IZ1 - 0.06, 4):            # горизонтальные рёбра
        tube('intake_fin', [on_front(sd * y, zz, 0.006) for y in np.linspace(IY0 + 0.03, IY1 - 0.03, 6)], 0.005, M_TRIM)
# номера
strip('plate_f', [[on_front(y, z, 0.01) for z in np.linspace(0.41, 0.52, 2)] for y in np.linspace(-0.26, 0.26, 6)], M_PLATE)
strip('plate_r', [[on_rear(y, z, 0.01) for z in np.linspace(SQ(0.70), SQ(0.81), 2)] for y in np.linspace(-0.26, 0.26, 6)], M_PLATE)
# хром внизу заднего бампера и диффузор
tube('rear_chrome', [on_rear(y, 0.47, 0.006) for y in np.linspace(-0.7, 0.7, 20)], 0.008, M_CHROME)
strip('diffuser', [[on_rear(y, z) for z in np.linspace(0.36, 0.45, 3)] for y in np.linspace(-0.72, 0.72, 20)], M_GLOSSB)
for sd in (1, -1):
    for yy in (0.5, 0.62):
        px, py, pz = on_rear(sd * yy, 0.41, 0.0)
        bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=0.045, depth=0.12, location=(px + 0.02, py, pz), rotation=(0, math.pi / 2, 0)); ex = bpy.context.object; ex.scale = (0.75, 1.25, 1); ex.data.materials.append(M_CHROME)
        bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=0.036, depth=0.122, location=(px + 0.019, py, pz), rotation=(0, math.pi / 2, 0)); ei = bpy.context.object; ei.scale = (0.75, 1.25, 1); ei.data.materials.append(M_GAP)

# --- панельные зазоры: двери, капот, багажник ---
for sd in (1, -1):
    for xg, z0, z1 in ((0.96, cr(BOT, 0.96) + 0.24, SQ(1.08)), (-0.22, 0.35, SQ(1.12)), (-1.37, SQ(0.86), SQ(1.16))):
        tube('gap', [on_side(xg - (z - z0) * 0.04, z, sd, 0.002) for z in np.linspace(z0, z1, 12)], 0.0035, M_GAP)
    # нижняя кромка дверей и арка задней двери
    tube('gap', [on_side(x, 0.35, sd, 0.002) for x in np.linspace(-1.0, 0.98, 30)], 0.003, M_GAP)   # низ дверей ниже, на пороге
    tube('gap', [on_side(XR + (RA + 0.075) * math.cos(a), ZC + (RA + 0.075) * math.sin(a), sd, 0.002) for a in np.linspace(0.3, 1.1, 10)], 0.003, M_GAP)   # кромка задней двери вокруг арки, снаружи отбортовки
    # капот по краю крыльев
    tube('gap', [on_top(x, sd * (plan_w(x) * 0.8)) for x in np.linspace(1.12, 2.3, 24)], 0.0035, M_GAP)
    # дверь багажника: вертикальные кромки
    tube('gap', [on_rear(sd * 0.66, z, 0.002) for z in np.linspace(SQ(0.55), SQ(1.12), 12)], 0.0035, M_GAP)
    # ручки дверей хромом
    for xh in (0.42, -0.72):
        strip('handle', [[on_side(x, z, sd, 0.012 * max(0.0, math.sin(math.pi * (x - xh + 0.13) / 0.26)) ** 0.5) for z in np.linspace(SQ(1.03), SQ(1.06), 3)] for x in np.linspace(xh - 0.13, xh + 0.13, 10)], M_PAINT)
        tube('gap', [on_side(x, SQ(1.025), sd, 0.004) for x in np.linspace(xh - 0.11, xh + 0.11, 8)], 0.004, M_GAP)
    # хромовая окантовка окон: по поясу и по верху
    tube('dlo', [on_side(x, cr(BELT, x) + 0.004, sd, 0.004) for x in np.linspace(-1.74, 0.95, 50)], 0.006, M_CHROME)
    ys_top = lambda x: ring(x)
    pts = []
    for x in np.linspace(-1.74, 0.95, 50):
        yy, zz = ring(x); k = SEG['rcorner']; pts.append((x, sd * (yy[k] + 0.006), zz[k] - 0.004))
    QX0, QX1 = -1.5, -1.76                                        # от стойки C назад окно сужается клином
    def qz(x): t = (QX0 - x) / (QX0 - QX1); yy, zz = ring(x); return zz[SEG['rcorner']] - 0.01 - (zz[SEG['rcorner']] - 0.01 - (cr(BELT, x) + 0.045)) * t ** 1.4
    strip('qfill', [[on_side(x, qz(x) + (ring(x)[1][SEG['rcorner']] + 0.02 - qz(x)) * j / 4, sd, 0.003) for j in range(5)] for x in np.linspace(QX0, QX1, 20)], M_PAINT)
    pts = [p for p in pts if p[0] >= QX0] + [on_side(x, qz(x), sd, 0.006) for x in np.linspace(QX0, QX1, 14)]
    tube('dlo_top', pts, 0.006, M_CHROME)
tube('gap', [on_top(2.27, y) for y in np.linspace(-0.62, 0.62, 20)], 0.0035, M_GAP)        # передняя кромка капота
tube('gap', [on_rear(y, 0.55, 0.002) for y in np.linspace(-0.66, 0.66, 16)], 0.0035, M_GAP)
tube('rglass_edge', [on_rear(y, ZRG + 0.004, 0.003) for y in np.linspace(-0.66, 0.66, 34)], 0.007, M_GLOSSB)   # чёрная кромка по низу заднего стекла

# --- колёса: шина, светлый диск с 10 спицами, суппорт ---
def cyl(r, d, loc, m, verts=72):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=d, location=loc, rotation=(math.pi / 2, 0, 0)); o = bpy.context.object; o.data.materials.append(m)
    for p in o.data.polygons: p.use_smooth = True
    return o
for xa in (XF, XR):
    for sd in (1, -1):
        y = sd * 0.8
        # шина — полое кольцо со скруглённым профилем (сплошной цилиндр закрывал диск)
        RRi = RW - 0.085; rc, hr, hw = (RRi + RW) / 2, (RW - RRi) / 2, 0.1175
        prof = [(rc + hr * np.sign(math.cos(u)) * abs(math.cos(u)) ** 0.4, hw * np.sign(math.sin(u)) * abs(math.sin(u)) ** 0.4) for u in np.linspace(0, 2 * math.pi, 40, endpoint=False)]
        b2 = bmesh.new(); NS = 96; rows = []
        for s_ in range(NS):
            ang = s_ / NS * 2 * math.pi
            rows.append([b2.verts.new((xa + r_ * math.cos(ang), y + yy, ZC + r_ * math.sin(ang))) for r_, yy in prof])
        for s_ in range(NS):
            for k in range(len(prof)):
                b2.faces.new((rows[s_][k], rows[s_][(k + 1) % len(prof)], rows[(s_ + 1) % NS][(k + 1) % len(prof)], rows[(s_ + 1) % NS][k]))
        bmesh.ops.recalc_face_normals(b2, faces=b2.faces); mh = bpy.data.meshes.new('tire'); b2.to_mesh(mh); b2.free()
        t = bpy.data.objects.new('tire', mh); sc.collection.objects.link(t); mh.materials.append(M_TIRE)
        for p in mh.polygons: p.use_smooth = True
        fy = y + sd * 0.1
        RR = RW - 0.085
        cyl(RR, 0.012, (xa, fy - sd * 0.02, ZC), M_TRIM)                       # тёмная чаша в глубине
        bpy.ops.mesh.primitive_torus_add(major_radius=RR - 0.012, minor_radius=0.016, major_segments=72, minor_segments=12, location=(xa, fy + sd * 0.004, ZC), rotation=(math.pi / 2, 0, 0))
        lip = bpy.context.object; lip.scale = (1, 1, 0.8); lip.data.materials.append(M_RIM)
        for p in lip.data.polygons: p.use_smooth = True
        # 5 сдвоенных спиц: призмы от ступицы к ободу, выпуклые к центру
        r0, r1 = 0.075, RR - 0.02
        for k in range(10):
            ac = (k // 2) / 5 * 2 * math.pi + (0.15 if k % 2 else -0.15)
            hw0, hw1 = 0.018, 0.026
            P = [(r0, -hw0), (r1, -hw1), (r1, hw1), (r0, hw0)]
            b2 = bmesh.new(); vs = []
            for rr, ww in P:
                vs.append(b2.verts.new((xa + rr * math.cos(ac) - ww * math.sin(ac), fy - sd * 0.012, ZC + rr * math.sin(ac) + ww * math.cos(ac))))
            f = b2.faces.new(vs); ex = bmesh.ops.extrude_face_region(b2, geom=[f])
            for v in [g for g in ex['geom'] if isinstance(g, bmesh.types.BMVert)]:
                rr = math.hypot(v.co.x - xa, v.co.z - ZC); v.co.y += sd * (0.03 - 0.012 * (rr - r0) / (r1 - r0))   # к центру выше
            bmesh.ops.recalc_face_normals(b2, faces=b2.faces)
            mh = bpy.data.meshes.new('spoke'); b2.to_mesh(mh); b2.free(); so = bpy.data.objects.new('spoke', mh); sc.collection.objects.link(so); mh.materials.append(M_RIM)
            bv = so.modifiers.new('bv', 'BEVEL'); bv.width = 0.004; bv.segments = 2
        cyl(0.085, 0.03, (xa, fy + sd * 0.008, ZC), M_RIM); cyl(0.03, 0.034, (xa, fy + sd * 0.012, ZC), M_CHROME)
        for k in range(5):
            a = k / 5 * 2 * math.pi + 0.3; cyl(0.009, 0.036, (xa + math.cos(a) * 0.055, fy + sd * 0.012, ZC + math.sin(a) * 0.055), M_CHROME, 12)
        bpy.ops.mesh.primitive_cube_add(size=1, location=(xa + 0.12 * (1 if xa > 0 else -1), y + sd * 0.07, ZC + 0.14)); cal = bpy.context.object; cal.scale = (0.12, 0.04, 0.07); cal.rotation_euler = (0, 0.6, 0); cal.data.materials.append(M_CAL)
        # подкрылок
        lin = cyl(RA + 0.005, 0.34, (xa, sd * 0.76, ZC), M_TRIM, 64)
        b2 = bmesh.new(); b2.from_mesh(lin.data); b2.normal_update(); bmesh.ops.delete(b2, geom=[f for f in b2.faces if abs(f.normal.z) > 0.9 or f.calc_center_median().y < -0.05], context='FACES'); b2.to_mesh(lin.data); b2.free()   # в локальных осях цилиндра: торцы по z, верх по y

for xa in (XF, XR):
    for sd in (1, -1):
        def lip(a, r, off, inward=0.0):
            # ширину берём с кузова снаружи арки: внутри арки луч уходит вглубь подкрылка и кромку рвёт
            k = min(1.0, a / 0.45, (math.pi - a) / 0.45) ** 1.5
            yb = on_side(xa + (RA + 0.065) * math.cos(a), ZC + (RA + 0.065) * math.sin(a), sd, 0.0)[1]
            return (xa + r * math.cos(a), yb + sd * (off * k - inward * k), ZC + r * math.sin(a))
        rows = [(RA + 0.06, 0.0, 0), (RA + 0.035, 0.007, 0), (RA + 0.012, 0.014, 0), (RA + 0.002, 0.014, 0.02)]   # от кузова к кромке, кромка заворачивает внутрь арки
        strip('arch_lip', [[lip(a, r, off, inw) for r, off, inw in rows] for a in np.linspace(0.03, math.pi - 0.03, 60)], M_PAINT)
# --- зеркала, рейлинги, плавник, спойлер ---
for sd in (1, -1):
    mx, mz = 0.9, cr(BELT, 0.9) + 0.08; my = side_y(mx, mz - 0.08)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=16, radius=0.1, location=(mx - 0.04, sd * (my + 0.15), mz)); mm = bpy.context.object; mm.scale = (0.85, 1.35, 0.78); mm.data.materials.append(M_PAINT)
    for p in mm.data.polygons: p.use_smooth = True
    bpy.ops.mesh.primitive_cube_add(size=1, location=(mx, sd * (my + 0.04), mz - 0.035)); arm = bpy.context.object; arm.scale = (0.09, 0.09, 0.035); arm.data.materials.append(M_GLOSSB)
    strip('mir_led', [[(mx - 0.04 - 0.085 * 0.85 - 0.002, sd * (my + 0.15 + 0.095 * j), mz + 0.005 + dz) for dz in (0, 0.01)] for j in np.linspace(0.1, 1, 5)], M_TAIL)
    rail = [(x, sd * 0.6, cr(TOP, x) + 0.045) for x in np.linspace(-1.78, 0.08, 30)]
    tube('rail', rail, 0.016, M_CHROME)
    for xx in (-1.72, -0.8, 0.03):
        bpy.ops.mesh.primitive_cube_add(size=1, location=(xx, sd * 0.6, cr(TOP, xx) + 0.022)); ft = bpy.context.object; ft.scale = (0.09, 0.03, 0.045); ft.data.materials.append(M_TRIM)
# спойлер: тонкий клин, продолжает линию крыши и нависает над стеклом двери багажника, к концу уже и острее
SPX0, SPX1 = -1.70, -2.10
def sp_top(u, yn): return cr(TOP, SPX0) - 0.035 * u - 0.018 * yn * yn
def sp_th(u, yn): return (0.022 + 0.07 * (1 - u) ** 1.6) * (1 - abs(yn) ** 6) ** 0.5
def sp_w(u): return 0.6 - 0.12 * u ** 1.3
ring = []
for yn in np.linspace(-1, 1, 33):
    us = np.linspace(0, 1, 16)
    topr = [(SPX0 + (SPX1 - SPX0) * u, yn * sp_w(u), sp_top(u, yn)) for u in us]
    botr = [(SPX0 + (SPX1 - SPX0) * u, yn * sp_w(u), sp_top(u, yn) - sp_th(u, yn)) for u in us[::-1]]
    ring.append(topr + botr + [topr[0]])
strip('spoiler', ring, M_PAINT)
strip('brake3', [[(SPX1 - 0.003, y, sp_top(1, y / sp_w(1)) - 0.004 - dz) for dz in (0, 0.012)] for y in np.linspace(-0.28, 0.28, 8)], M_TAIL)
bpy.ops.mesh.primitive_cone_add(vertices=24, radius1=0.05, radius2=0.01, depth=0.07, location=(-1.45, 0, cr(TOP, -1.45) + 0.035)); fin = bpy.context.object; fin.scale = (2.2, 0.6, 1); fin.data.materials.append(M_PAINT)

# --- сцена ---
world = bpy.data.worlds.new('w'); sc.world = world; world.use_nodes = True
nt = world.node_tree; bg = nt.nodes['Background']; sky = nt.nodes.new('ShaderNodeTexSky'); sky.sky_type = 'NISHITA'; sky.sun_elevation = math.radians(42); sky.sun_rotation = math.radians(140)
nt.links.new(sky.outputs['Color'], bg.inputs['Color']); bg.inputs['Strength'].default_value = 0.35
bpy.ops.object.light_add(type='SUN', rotation=(math.radians(40), math.radians(10), math.radians(140))); bpy.context.object.data.energy = 3.0; bpy.context.object.data.angle = math.radians(8)
bpy.ops.mesh.primitive_plane_add(size=40, location=(0, 0, 0)); fl = bpy.context.object; fl.data.materials.append(mat('floor', (0.5, 0.52, 0.55), 0, 0.9))
# студийные софтбоксы: длинные блики вдоль бортов и по капоту показывают форму кузова
for loc, rot, size, en in (((0, 0, 6.0), (0, 0, 0), (6.0, 1.2), 900 if 'top' not in VIEWS else 0), ((0.5, -6.0, 2.6), (math.radians(68), 0, 0), (7.0, 0.8), 500), ((0.5, 6.0, 2.6), (math.radians(-68), 0, 0), (7.0, 0.8), 300), ((6.5, 0, 2.2), (0, math.radians(70), 0), (1.0, 3.0), 250)):
    bpy.ops.object.light_add(type='AREA', location=loc, rotation=rot); L = bpy.context.object.data; L.shape = 'RECTANGLE'; L.size, L.size_y = size; L.energy = en
sc.render.engine = 'CYCLES'; sc.cycles.samples = int(os.environ.get('SAMPLES', 48)); sc.cycles.use_denoising = True; sc.cycles.device = 'CPU'
sc.view_settings.view_transform = 'AgX'; sc.view_settings.look = 'AgX - Medium High Contrast'; sc.view_settings.exposure = float(os.environ.get('EXPO', -3.0))
cam_d = bpy.data.cameras.new('c'); cam = bpy.data.objects.new('cam', cam_d); sc.collection.objects.link(cam); sc.camera = cam
def look(loc, tgt):
    cam.location = loc; d = Vector(tgt) - Vector(loc); cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
V = {
  'side': dict(ortho=5.3, loc=(0, -12, 0.85), tgt=(0, 0, 0.85), res=(1200, 480)),
  'top': dict(ortho=5.3, loc=(0, 0, 12), res=(1200, 560), up=True),
  'rear34': dict(lens=60, loc=(-9.5, -5.2, 7.2), tgt=(0, 0, 0.7), res=(900, 700)),
  'front34': dict(lens=40, loc=(5.6, -4.6, 1.7), tgt=(0.3, 0, 0.7), res=(1000, 560)),
  'rear': dict(lens=70, loc=(-12, 0, 1.6), tgt=(0, 0, 0.8), res=(800, 500)),
  'front': dict(lens=70, loc=(12, 0, 1.4), tgt=(0, 0, 0.7), res=(800, 500)),
  'closef': dict(lens=45, loc=(4.3, -3.0, 1.15), tgt=(1.7, -0.7, 0.72), res=(900, 600)),
  'closer': dict(lens=45, loc=(-4.6, -2.6, 1.6), tgt=(-1.7, -0.6, 0.85), res=(900, 600)),
}
for vn in VIEWS:
    v = V[vn]
    if 'ortho' in v: cam_d.type = 'ORTHO'; cam_d.ortho_scale = v['ortho']
    else: cam_d.type = 'PERSP'; cam_d.lens = v['lens']
    if v.get('up'): cam.location = v['loc']; cam.rotation_euler = (0, 0, 0)
    else: look(v['loc'], v['tgt'])
    sc.render.resolution_x, sc.render.resolution_y = v['res']; sc.render.resolution_percentage = int(os.environ.get('PCT', 100))
    sc.render.filepath = f'{OUT}/{vn}.png'; bpy.ops.render.render(write_still=True); print('rendered', vn, flush=True)
