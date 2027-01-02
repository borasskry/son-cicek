"""Hard-surface robot kit for Blender (bpy as a Python module).

Every character is code: parts are lofts / lathes / tubes placed in the T-pose of the KayKit rig (CC0), each part
rides on exactly one bone. bake() unwraps the parts into one atlas, bakes occlusion and rounded edges in Cycles and
paints the metal (chipped paint, rust, seams, decals) in numpy; export() writes a small skinned GLB.

Coordinates here are three.js / glTF ones: +X the robot's left, +Y up, +Z forward, metres.
Run:  python tools/blender/build.py <role ...>   (pip install bpy==5.3.1 numpy pillow)
"""
import bpy, bmesh, json, math, os, struct, sys
import numpy as np
from mathutils import Matrix, Vector

# paint A, paint B (accent), dark steel, bare metal, rubber, brass, glow (emissive), eye, battery
A, B, STEEL, BARE, RUB, BRASS, GLOW, EYE, BATT, WOOD, CONC, CLOTH, PLAST, GLASS = range(14)
TEXTURED = (A, B, STEEL, BARE, RUB, BRASS, WOOD, CONC, CLOTH, PLAST)      # A, CLOTH and PLAST can be tinted in the game (props)
CKEY = {A: 'paint', B: 'accent', STEEL: 'steel', BARE: 'bare', RUB: 'rubber', BRASS: 'brass', WOOD: 'wood', CONC: 'conc', CLOTH: 'paint', PLAST: 'paint'}

# world orientation (x, y, z, w) of each KayKit bone in the T-pose
def _q(x, y, z, w): return np.array([x, y, z, w], float)
def qmul(a, b):
    ax, ay, az, aw = a; bx, by, bz, bw = b
    return np.array([aw*bx+ax*bw+ay*bz-az*by, aw*by-ax*bz+ay*bw+az*bx, aw*bz+ax*by-ay*bx+az*bw, aw*bw-ax*bx-ay*by-az*bz])
def qinv(q): return np.array([-q[0], -q[1], -q[2], q[3]])
def qmat(q):
    x, y, z, w = q / np.linalg.norm(q)
    return np.array([[1-2*(y*y+z*z), 2*(x*y-z*w), 2*(x*z+y*w)], [2*(x*y+z*w), 1-2*(x*x+z*z), 2*(y*z-x*w)], [2*(x*z-y*w), 2*(y*z+x*w), 1-2*(x*x+y*y)]])

def norm(v): v = np.asarray(v, float); return v / (np.linalg.norm(v) + 1e-12)
def frame(o=(0, 0, 0), y=(0, 1, 0), z=(0, 0, 1)):
    """4x4 whose local Y runs along `y` and local Z as close to `z` as possible."""
    y = norm(y); z = np.asarray(z, float); z = norm(z - y * np.dot(z, y)); x = np.cross(y, z)
    m = np.eye(4); m[:3, 0], m[:3, 1], m[:3, 2], m[:3, 3] = x, y, z, o
    return m
def T(x=0, y=0, z=0): m = np.eye(4); m[:3, 3] = (x, y, z); return m
def R(axis, a):
    m = np.eye(4); m[:3, :3] = np.array(Matrix.Rotation(a, 3, axis)); return m
def S(x, y=None, z=None):
    m = np.eye(4); m[0, 0] = x; m[1, 1] = y if y is not None else x; m[2, 2] = z if z is not None else x; return m


class Part:
    def __init__(s, v, f, bone, mat, seams, mirror, M, chip, tag):
        s.v, s.f, s.bone, s.mat, s.seams, s.mirror, s.M, s.chip, s.tag, s.cx = v, f, bone, mat, seams, mirror, M, chip, tag, 0.0      # cx: x of the mirror plane


class Char:
    def __init__(s, name, **look):
        s.name = name; s.parts = []; s.bones = []; s.look = look; s.decals = []; s.nodes = {}; s.occ = []; s.dens = {}; s.lod = look.pop('lod', 1.0)
    # ---- skeleton
    def bone(s, name, parent, pos, quat=(0, 0, 0, 1)):
        s.bones.append(dict(name=name, parent=parent, pos=np.array(pos, float), q=np.array(quat, float))); return s
    def bpos(s, name): return next(b['pos'] for b in s.bones if b['name'] == name)

    # ---- geometry
    def seg(s, n): return n if n <= 8 else max(8, int(round(n*s.lod/2))*2)
    def add(s, v, f, bone, mat, M=None, seams=(), mirror=False, chip=1.0, tag=''):
        M = np.eye(4) if M is None else M
        v = np.asarray(v, float); v = (M[:3, :3] @ v.T).T + M[:3, 3]
        if np.linalg.det(M[:3, :3]) < 0: f = [tuple(reversed(q)) for q in f]
        p = Part(v, f, bone, mat, list(seams), mirror, M, chip, tag); s.parts.append(p); return p

    def loft(s, secs, bone, mat, M=None, n=24, cap=True, **k):
        """secs: (y, width, depth, squareness[2 = ellipse, 4+ = boxy], x offset, z offset) from bottom to top"""
        n = s.seg(n); v, f = [], []
        for q in secs:
            y, w, d, e = q[:4]; ox = q[4] if len(q) > 4 else 0; oz = q[5] if len(q) > 5 else 0
            for i in range(n):
                a = 2 * math.pi * (i + 0.5) / n; c, t = math.cos(a), math.sin(a)
                v.append((ox + math.copysign(abs(c) ** (2 / e), c) * w / 2, y, oz + math.copysign(abs(t) ** (2 / e), t) * d / 2))
        m = len(secs)
        for j in range(m - 1):
            for i in range(n): f.append((j*n+i, (j+1)*n+i, (j+1)*n+(i+1) % n, j*n+(i+1) % n))
        if cap: f.append(tuple(range(n))); f.append(tuple(reversed(range((m-1)*n, m*n))))
        return s.add(v, f, bone, mat, M, **k)

    def rbox(s, w, h, d, r, bone, mat, M=None, e=6, n=20, taper=(1, 1), **k):
        """rounded box centred on the origin; taper = scale of the top / bottom outline"""
        secs = []
        for a in (0, 0.5, 1): x = a * math.pi / 2; secs.append((-h/2 + r*(1-math.sin(x)), 1 * taper[1], r*(1-math.cos(x))))
        for a in (1, 0.5, 0): x = a * math.pi / 2; secs.append((h/2 - r*(1-math.sin(x)), 1 * taper[0], r*(1-math.cos(x))))
        secs[:3] = [(-h/2 + r*(1-math.cos(x)), taper[1], r*(1-math.sin(x))) for x in (0, math.pi/4, math.pi/2)]
        secs[3:] = [(h/2 - r*(1-math.cos(x)), taper[0], r*(1-math.sin(x))) for x in (math.pi/2, math.pi/4, 0)]
        return s.loft([(y, w*t-2*i, d*t-2*i, e) for y, t, i in secs], bone, mat, M, n=n, **k)

    def lathe(s, prof, bone, mat, M=None, n=24, cap=True, arc=None, **k):
        """prof: (radius, y) bottom to top, revolved about local Y"""
        n = s.seg(n); v, f = [], []; full = arc is None; steps = n if full else n + 1
        for r, y in prof:
            for i in range(steps):
                a = 2*math.pi*i/n if full else arc[0] + (arc[1]-arc[0])*i/n
                v.append((math.cos(a)*max(r, 1e-4), y, math.sin(a)*max(r, 1e-4)))
        m = len(prof)
        for j in range(m - 1):
            for i in range(n): f.append((j*steps+i, (j+1)*steps+i, (j+1)*steps+(i+1) % steps, j*steps+(i+1) % steps))
        if cap and full:
            if prof[0][0] > 1e-3: f.append(tuple(range(n)))
            if prof[-1][0] > 1e-3: f.append(tuple(reversed(range((m-1)*n, m*n))))
        return s.add(v, f, bone, mat, M, **k)

    def cyl(s, r, h, bone, mat, M=None, n=20, bev=None, r2=None, **k):
        b = min(0.18*r, h*0.3) if bev is None else bev; r2 = r if r2 is None else r2
        return s.lathe([(r-b, -h/2), (r, -h/2+b), (r2, h/2-b), (r2-b, h/2)], bone, mat, M, n=n, **k)
    def ball(s, r, bone, mat, M=None, n=18, m=10, **k):
        return s.lathe([(r*math.sin(math.pi*i/m), -r*math.cos(math.pi*i/m)) for i in range(m+1)], bone, mat, M, n=n, cap=False, **k)
    def ring(s, R0, r, bone, mat, M=None, n=28, m=8, **k):
        return s.lathe([(R0 + r*math.cos(2*math.pi*i/m), r*math.sin(2*math.pi*i/m)) for i in range(m+1)], bone, mat, M, n=n, cap=False, **k)
    def tube(s, pts, r, bone, mat, M=None, n=8, sub=4, **k):
        """smooth pipe through pts"""
        P = [np.array(p, float) for p in pts]; P = [2*P[0]-P[1]] + P + [2*P[-1]-P[-2]]; c = []
        for i in range(1, len(P)-2):
            for j in range(sub):
                t = j/sub; c.append(0.5*((2*P[i]) + (-P[i-1]+P[i+1])*t + (2*P[i-1]-5*P[i]+4*P[i+1]-P[i+2])*t*t + (-P[i-1]+3*P[i]-3*P[i+1]+P[i+2])*t**3))
        c.append(P[-2]); v, f = [], []; up = np.array([0.13, 0.31, 0.94])
        for i, p in enumerate(c):
            d = norm(c[min(i+1, len(c)-1)] - c[max(i-1, 0)]); x = norm(np.cross(up, d)); up = np.cross(d, x)
            rr = r(i/(len(c)-1)) if callable(r) else r
            for q in range(n): a = 2*math.pi*q/n; v.append(p + x*math.cos(a)*rr + up*math.sin(a)*rr)
        for j in range(len(c)-1):
            for i in range(n): f.append((j*n+i, j*n+(i+1) % n, (j+1)*n+(i+1) % n, (j+1)*n+i))
        f.append(tuple(reversed(range(n)))); f.append(tuple(range((len(c)-1)*n, len(c)*n)))
        return s.add(v, f, bone, mat, M, **k)
    def plate(s, outline, th, bone, mat, M=None, bulge=0.0, **k):
        """flat outline (x, y) in the local XY plane, thickness along +Z, optional bulge towards the centre"""
        o = np.array(outline, float); c = o.mean(0); n = len(o); v, f = [], []
        for sc, z in ((1, 0), (1, th*0.7), (0.94, th), (0.55, th+bulge*0.7)):
            for p in o: q = c + (p-c)*sc; v.append((q[0], q[1], z))
        v.append((c[0], c[1], th+bulge))
        area = sum(o[i][0]*o[(i+1) % n][1]-o[(i+1) % n][0]*o[i][1] for i in range(n))
        for j in range(3):
            for i in range(n): f.append((j*n+i, j*n+(i+1) % n, (j+1)*n+(i+1) % n, (j+1)*n+i))
        for i in range(n): f.append((3*n+i, 3*n+(i+1) % n, 4*n))
        f.append(tuple(reversed(range(n))))
        if area < 0: f = [tuple(reversed(q)) for q in f]
        return s.add(v, f, bone, mat, M, **k)
    def bolt(s, r, bone, M, mat=BARE, **k): return s.lathe([(r, 0), (r, r*0.45), (r*0.75, r*0.7), (1e-4, r*0.72)], bone, mat, M, n=6, **k)
    def bolts(s, pts, r, bone, M, **k):
        for p in pts: s.bolt(r, bone, M @ T(*p) @ R('X', math.pi/2), **k)
    def disc(s, r, h, bone, M, mats=(A, STEEL, BARE), n=26, **k):
        """layered joint cover seen from the side; local +Y points outwards"""
        s.lathe([(r*0.9, -h), (r, -h*0.8), (r, h*0.05), (r*0.93, h*0.2), (r*0.74, h*0.25), (r*0.7, h*0.02), (r*0.2, h*0.02)], bone, mats[0], M, n=n, **k)
        s.lathe([(r*0.58, -h*0.3), (r*0.58, h*0.2), (r*0.52, h*0.3), (r*0.34, h*0.3), (r*0.3, h*0.14), (r*0.05, h*0.14)], bone, mats[1], M, n=n, **k)
        s.lathe([(r*0.22, 0), (r*0.22, h*0.36), (r*0.16, h*0.45), (1e-4, h*0.46)], bone, mats[2], M, n=6, **k)

    # ---- cut holes out of the last part
    def cut(s, part, cutter):
        """boolean difference; `cutter` is a part that gets removed from the list"""
        s.parts.remove(cutter); a, b = _obj(part, 'a'), _obj(cutter, 'b')
        md = a.modifiers.new('c', 'BOOLEAN'); md.operation = 'DIFFERENCE'; md.object = b; md.solver = 'EXACT'
        v, f = _eval(a); part.v, part.f = v, f
        for o in (a, b): bpy.data.objects.remove(o)
        return part


def C(v): v = np.asarray(v, float); return np.stack([v[..., 0], -v[..., 2], v[..., 1]], -1)      # three -> Blender
def C1(v): v = np.asarray(v, float); return np.stack([v[..., 0], v[..., 2], -v[..., 1]], -1)     # Blender -> three

def _obj(p, name):
    me = bpy.data.meshes.new(name); me.from_pydata(C(p.v).tolist(), [], [tuple(q) for q in p.f]); me.update()
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); return o
def _eval(o):
    dg = bpy.context.evaluated_depsgraph_get(); e = o.evaluated_get(dg); me = e.to_mesh()
    v = C1(np.array([x.co[:] for x in me.vertices])); f = [tuple(p.vertices) for p in me.polygons]; e.to_mesh_clear(); return v, f


# ---------------------------------------------------------------- noise
def _h(ix, iy, iz):
    n = (ix*374761393 + iy*668265263 + iz*2147483647 + 1013904223).astype(np.int64) & 0xffffffff
    n = ((n ^ (n >> 13)) * 1274126177) & 0xffffffff; n = ((n ^ (n >> 15)) * 2246822519) & 0xffffffff
    return ((n ^ (n >> 16)) & 0xffffff) / float(0xffffff)
def vnoise(p):
    i = np.floor(p).astype(np.int64); f = p - i; f = f*f*(3-2*f); x, y, z = i[..., 0], i[..., 1], i[..., 2]; r = 0
    for a in (0, 1):
        for b in (0, 1):
            for c in (0, 1):
                w = (f[..., 0] if a else 1-f[..., 0])*(f[..., 1] if b else 1-f[..., 1])*(f[..., 2] if c else 1-f[..., 2]); r = r + w*_h(x+a, y+b, z+c)
    return r
def fbm(p, o=4, g=0.5):
    s = 0; a = 1; t = 0
    for i in range(o): s = s + a*vnoise(p*(2**i) + 17.3*i); t += a; a *= g
    return s/t
def ss(a, b, x): t = np.clip((x-a)/(b-a), 0, 1); return t*t*(3-2*t)
def lerp(a, b, t): return a + (b-a)*t[..., None]


# ---------------------------------------------------------------- bake
def bake(ch, size=1024, ao_samples=8, preview=None):
    import time as _t; tb = _t.time(); sc = bpy.context.scene
    for o in list(bpy.data.objects): bpy.data.objects.remove(o)
    sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = ao_samples
    tex = [p for p in ch.parts if p.mat in TEXTURED]
    # one object with every textured part; face attribute = part index
    V, F, pid = [], [], []; off = 0
    for i, p in enumerate(tex):
        V.append(p.v); F += [tuple(a+off for a in q) for q in p.f]; pid += [i]*len(p.f); off += len(p.v)
    me = bpy.data.meshes.new('body'); me.from_pydata(C(np.concatenate(V)).tolist(), [], F); me.validate(clean_customdata=False); me.update()
    at = me.attributes.new('pid', 'INT', 'FACE'); at.data.foreach_set('value', pid)
    ob = bpy.data.objects.new('body', me); sc.collection.objects.link(ob)
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
    for e in bm.edges: e.smooth = not (len(e.link_faces) == 2 and e.calc_face_angle(0) > math.radians(42))
    for f in bm.faces: f.smooth = True
    bm.to_mesh(me); bm.free()
    bpy.context.view_layer.objects.active = ob; ob.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(62), island_margin=0.004, area_weight=0.3, scale_to_bounds=False)
    bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.average_islands_scale()
    if ch.dens:      # texel density per bone (big props get less)
        bpy.ops.object.mode_set(mode='OBJECT'); dn = [ch.dens.get(p.bone, 1.0) for p in tex]; uvd = me.uv_layers.active.data; pdv = me.attributes['pid'].data
        for pl in me.polygons:
            k = dn[pdv[pl.index].value]
            if k != 1: 
                for li in pl.loop_indices: uvd[li].uv = uvd[li].uv*k
        bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.pack_islands(margin=0.004, rotate=True)
    bpy.ops.object.mode_set(mode='OBJECT')
    # mirrored twins only occlude
    mv, mf, off = [], [], 0
    for p in ch.parts:
        vs = ([p.v*np.array([-1, 1, 1])+np.array([2*p.cx, 0, 0])] if p.mirror else []) + ([p.v] if p.mat not in TEXTURED else [])
        for v in vs: mv.append(v); mf += [tuple(a+off for a in q) for q in p.f]; off += len(v)
    for v, f in ch.occ: mv.append(np.array(v, float)); mf += [tuple(a+off for a in q) for q in f]; off += len(v)
    if mv: m2 = bpy.data.meshes.new('occ'); m2.from_pydata(C(np.concatenate(mv)).tolist(), [], mf); o2 = bpy.data.objects.new('occ', m2); sc.collection.objects.link(o2)

    mat = bpy.data.materials.new('bake'); mat.use_nodes = True; nt = mat.node_tree; nt.nodes.clear(); me.materials.append(mat)
    out = nt.nodes.new('ShaderNodeOutputMaterial'); em = nt.nodes.new('ShaderNodeEmission'); nt.links.new(em.outputs[0], out.inputs[0])
    img = bpy.data.images.new('b', size, size, float_buffer=True, alpha=True); ti = nt.nodes.new('ShaderNodeTexImage'); ti.image = img; nt.nodes.active = ti
    def run(build):
        for l in list(em.inputs[0].links): nt.links.remove(l)
        nt.links.new(build(), em.inputs[0]); bpy.ops.object.bake(type='EMIT', margin=6, use_clear=True)
        a = np.empty(size*size*4, np.float32); img.pixels.foreach_get(a); return a.reshape(size, size, 4)[::-1].astype(float)
    def ao(dist):
        n = nt.nodes.new('ShaderNodeAmbientOcclusion'); n.inputs['Distance'].default_value = dist; n.samples = 8; return n.outputs['AO']
    def bev(r):
        n = nt.nodes.new('ShaderNodeBevel'); n.samples = 8; n.inputs['Radius'].default_value = r
        m = nt.nodes.new('ShaderNodeVectorMath'); m.operation = 'MULTIPLY_ADD'; m.inputs[1].default_value = (.5, .5, .5); m.inputs[2].default_value = (.5, .5, .5); nt.links.new(n.outputs[0], m.inputs[0]); return m.outputs[0]
    scale = ch.look.get('size', 1.5)/1.5
    import time as _t; t0 = _t.time(); print('unwrap', round(t0-tb, 1))
    AO = run(lambda: ao(0.16*scale))[..., 0]; AOs = run(lambda: ao(0.03*scale))[..., 0]
    BN = C1(run(lambda: bev(0.007*scale))[..., :3]*2-1); BN /= np.linalg.norm(BN, axis=-1, keepdims=True)+1e-9

    print('bake', round(_t.time()-t0, 1)); t0 = _t.time()
    # ---- rasterise position / normal / tangent frame / part id
    me.calc_loop_triangles(); uvl = me.uv_layers.active.data; co = C1(np.array([v.co[:] for v in me.vertices])); cn = C1(np.array([n.vector[:] for n in me.corner_normals]))
    pa = me.attributes['pid'].data; H = W = size
    P = np.zeros((H, W, 3)); N = np.zeros((H, W, 3)); Tn = np.zeros((H, W, 3)); Bt = np.zeros((H, W, 3)); ID = -np.ones((H, W), int)
    tris = []
    for t in me.loop_triangles:
        l = t.loops; uv = np.array([uvl[i].uv[:] for i in l]); uv[:, 1] = 1-uv[:, 1]; pos = co[list(t.vertices)]; nn = cn[list(l)]; i = pa[t.polygon_index].value
        tris.append((uv, pos, nn, i)); px = uv*size-0.5
        x0, y0 = np.floor(px.min(0)).astype(int)-1; x1, y1 = np.ceil(px.max(0)).astype(int)+1
        x0, y0 = max(x0, 0), max(y0, 0); x1, y1 = min(x1, W-1), min(y1, H-1)
        if x1 < x0 or y1 < y0: continue
        X, Y = np.meshgrid(np.arange(x0, x1+1), np.arange(y0, y1+1)); d = (px[1, 1]-px[2, 1])*(px[0, 0]-px[2, 0])+(px[2, 0]-px[1, 0])*(px[0, 1]-px[2, 1])
        if abs(d) < 1e-9: continue
        a = ((px[1, 1]-px[2, 1])*(X-px[2, 0])+(px[2, 0]-px[1, 0])*(Y-px[2, 1]))/d; b = ((px[2, 1]-px[0, 1])*(X-px[2, 0])+(px[0, 0]-px[2, 0])*(Y-px[2, 1]))/d; c = 1-a-b
        e = 1.6/max(1.0, np.sqrt(abs(d))); m = (a > -e) & (b > -e) & (c > -e); inside = (a >= 0) & (b >= 0) & (c >= 0)
        m &= inside | (ID[Y, X] < 0)
        if not m.any(): continue
        w = np.stack([a, b, c], -1)[m]; yy, xx = Y[m], X[m]
        P[yy, xx] = w@pos; N[yy, xx] = w@nn; ID[yy, xx] = i
        e1, e2 = pos[1]-pos[0], pos[2]-pos[0]; u1, u2 = uv[1]-uv[0], uv[2]-uv[0]; r = 1/(u1[0]*u2[1]-u2[0]*u1[1]+1e-20)
        Tn[yy, xx] = (e1*u2[1]-e2*u1[1])*r; Bt[yy, xx] = -(e2*u1[0]-e1*u2[0])*r
    M = ID >= 0; N /= np.linalg.norm(N, axis=-1, keepdims=True)+1e-9
    texel = np.linalg.norm(Tn, axis=-1)[M].mean()/size
    print('raster', round(_t.time()-t0, 1)); t0 = _t.time()
    col, orm, hgt = paint(ch, tex, P, N, BN, AO, AOs, ID, M, texel)
    print('paint', round(_t.time()-t0, 1))
    # ---- tangent-space normals: rounded edges + height detail
    t = Tn-N*(Tn*N).sum(-1, keepdims=True); t /= np.linalg.norm(t, axis=-1, keepdims=True)+1e-9
    b = np.cross(N, t); b *= np.sign((b*Bt).sum(-1, keepdims=True)+1e-12)
    nx, ny, nz = (BN*t).sum(-1), (BN*b).sum(-1), np.clip((BN*N).sum(-1), 0.25, 1)
    hh = np.where(M, hgt, 0); w = M.astype(float)
    def diff(ax):
        f, g = np.roll(hh, -1, ax), np.roll(hh, 1, ax); mf, mg = np.roll(ID, -1, ax) == ID, np.roll(ID, 1, ax) == ID
        return np.where(mf & mg, (f-g)/2, 0)/texel
    nx = nx/nz - diff(1); ny = ny/nz + diff(0); nrm = np.stack([nx, ny, np.ones_like(nx)], -1); nrm /= np.linalg.norm(nrm, axis=-1, keepdims=True)
    nrm[~M] = (0, 0, 1)
    col, orm, nrm = (dilate(a, M) for a in (col, orm, nrm*0.5+0.5))
    if ch.look.get('tintable'): col = np.concatenate([col, dilate(ch.tint[..., None], M)], -1)      # alpha = how much of the texel is paint
    ch.maps = dict(color=col, orm=orm, normal=nrm); ch.tris = tris; ch.tex = tex
    return ch

def dilate(a, M, it=10):
    a = a.copy(); m = M.copy()
    for _ in range(it):
        s = np.zeros_like(a); c = np.zeros(m.shape)
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0), (1, 1), (-1, -1), (1, -1), (-1, 1)):
            mm = np.roll(m, (dy, dx), (0, 1)); s += np.roll(a, (dy, dx), (0, 1))*mm[..., None]; c += mm
        n = (~m) & (c > 0); a[n] = s[n]/c[n][:, None]; m |= n
    a[~m] = a[M].mean(0); return a


# ---------------------------------------------------------------- paint: linear-ish sRGB colours, returns colour, (ao, rough, metal), height (m)
DEFAULT = dict(paint=(0.72, 0.70, 0.65), accent=(0.80, 0.36, 0.12), steel=(0.20, 0.21, 0.23), bare=(0.52, 0.52, 0.53), rubber=(0.07, 0.07, 0.08), brass=(0.62, 0.45, 0.22),
               wood=(0.46, 0.33, 0.21), conc=(0.50, 0.50, 0.49), rust=0.4, wear=0.5, dirt=0.5, rustcol=(0.36, 0.16, 0.07), stains=0.5, size=1.5, seed=0)
def paint(ch, tex, P, N, BN, AO, AOs, ID, M, texel):
    L = {**DEFAULT, **ch.look}; H, W = ID.shape; col = np.zeros((H, W, 3)); orm = np.zeros((H, W, 3)); orm[..., 0] = 1; orm[..., 1] = 0.6; hgt = np.zeros((H, W))
    p = P[M]; n = N[M]; i = ID[M]; ao = AO[M]; aos = AOs[M]; k = 1.5/L['size']; q = p*k + L['seed']*3.7
    mats = np.array([t.mat for t in tex])[i]; chip = np.array([t.chip for t in tex])[i]
    edge = np.clip(1-(BN[M]*n).sum(-1), 0, 1); edge = ss(0.01, 0.12, edge)*ss(0.55, 0.85, aos)        # convex edges: paint rubs off here
    big = fbm(q*4.5, 4); mid = fbm(q*14+5, 4); fine = fbm(q*52+9, 3); micro = vnoise(q*170)
    streak = fbm(q*np.array([26, 2.2, 26])+3, 3)                                                     # runs down the sides
    # seams: dark grooves with a bright lip
    d = np.full(len(p), 9.0)
    for j, t in enumerate(tex):
        if not t.seams: continue
        m = i == j; lp = (np.linalg.inv(t.M) @ np.c_[p[m], np.ones(m.sum())].T).T[:, :3]
        for fn in t.seams: d[m] = np.minimum(d[m], np.abs(fn(lp[:, 0], lp[:, 1], lp[:, 2])))
    w = max(0.0036/k, texel*L.get('seamw', 1.9)); groove = 1-ss(w*0.45, w, d); lip = ss(w*0.9, w*1.3, d)*(1-ss(w*1.5, w*3.2, d))
    edge = np.maximum(edge, lip*0.22)
    h = -groove*0.0022/k
    c = np.zeros((len(p), 3)); ro = np.zeros(len(p)); me = np.zeros(len(p)); tint = np.zeros(len(p))
    rustN = big*0.55+mid*0.45; cav = 1-ss(0.45, 0.95, ao)
    for mt in TEXTURED:
        m = mats == mt
        if not m.any(): continue
        b = np.array(L[CKEY[mt]], float)
        cc = np.repeat(b[None], m.sum(), 0)*(0.90+0.2*(mid[m]-0.5)[:, None]+0.10*(big[m]-0.5)[:, None])
        if mt in (A, B):
            r, mm = 0.46+0.22*mid[m], np.full(m.sum(), 0.08)
            # chips: bare steel along worn edges and in scattered nicks, rust creeping out of them
            wear = edge[m]*1.05*chip[m] + (fine[m]-0.5)*0.9 + (mid[m]-0.5)*0.8 + (L['wear']-0.5)*0.5
            ch1 = ss(0.52, 0.60, wear); scr = ss(0.80, 0.84, vnoise(q[m]*np.array([9, 120, 9])))*ss(0.55, 0.7, big[m])*0.5; ch1 = np.maximum(ch1, scr)
            halo = ss(0.36, 0.60, wear)
            st = np.array([0.36, 0.355, 0.35])*(0.8+0.5*fine[m])[:, None]; cc = lerp(cc, st, ch1); r = r*(1-ch1)+0.38*ch1; mm = mm*(1-ch1)+0.92*ch1
            h[m] -= ch1*0.0007/k
            ru = ss(0.60-0.30*L['rust'], 0.78-0.26*L['rust'], rustN[m]+0.26*cav[m]+0.16*halo+0.06*(fine[m]-0.5))
            tint[m] = (1-ch1)*(1-ru) if mt == A else 0
        elif mt == WOOD:     # planks: long grain, grey weathering, darker ends
            g = fbm(lpq(tex, i, p, m)*np.array([70, 5, 70])+2, 3); r = 0.72+0.2*(g-0.5); mm = np.zeros(m.sum()); ru = np.zeros(m.sum()); cc = cc*(0.62+0.75*g)[:, None]; cc = lerp(cc, np.array([0.40, 0.38, 0.35])*(0.7+0.6*g)[:, None], ss(0.42, 0.68, big[m])*0.6); h[m] += (g-0.5)*0.0035/k; cc = cc*(1+0.5*edge[m])[:, None]
        elif mt == CONC:     # cast concrete: pores, stains, pale broken edges
            r = 0.80+0.15*(mid[m]-0.5); mm = np.zeros(m.sum()); ru = np.zeros(m.sum()); pore = ss(0.74, 0.82, vnoise(q[m]*60))*ss(0.4, 0.6, mid[m]); cc = cc*(0.80+0.45*mid[m])[:, None]*(1-0.45*pore)[:, None]; cc = lerp(cc, cc*np.array([0.55, 0.52, 0.46]), ss(0.50, 0.72, streak[m])*0.8); cc = lerp(cc, np.array([0.66, 0.65, 0.62])*np.ones_like(cc), edge[m]*ss(0.4, 0.6, fine[m])*0.7); h[m] += (mid[m]-0.5)*0.004/k-pore*0.003/k
        elif mt in (CLOTH, PLAST):
            r = (0.82 if mt == CLOTH else 0.34)+0.2*(mid[m]-0.5); mm = np.zeros(m.sum()); ru = np.zeros(m.sum()); tint[m] = 1; cc = cc*(0.86+0.3*(big[m]-0.3))[:, None]; cc = lerp(cc, cc*np.array([0.5, 0.46, 0.42]), ss(0.50, 0.75, streak[m])*0.55)
            if mt == CLOTH: h[m] += (fine[m]-0.5)*0.002/k
        else:
            r = {STEEL: 0.40, BARE: 0.30, RUB: 0.78, BRASS: 0.32}[mt]+0.25*(mid[m]-0.3); mm = np.full(m.sum(), {STEEL: 0.9, BARE: 1.0, RUB: 0.0, BRASS: 1.0}[mt])
            e = edge[m]*(0.0 if mt == RUB else 0.7); cc = cc*(1+e*0.9)[:, None]; r = r-0.1*e
            ru = ss(0.66-0.26*L['rust'], 0.88-0.24*L['rust'], rustN[m]+0.2*cav[m]+0.05*(fine[m]-0.5))*(0 if mt == RUB else 0.8 if mt != BRASS else 0.25)
        rc = np.array(L['rustcol'])*(0.55+0.9*fine[m])[:, None]*(1+0.7*(mid[m]-0.5))[:, None]; rc = lerp(rc, np.array([0.50, 0.25, 0.10])*np.ones_like(rc), ss(0.55, 0.75, fine[m])*0.5)
        cc = lerp(cc, rc, ru*0.95); r = r*(1-ru)+(0.82+0.12*fine[m])*ru; mm = mm*(1-ru)+0.12*ru; h[m] += ru*(fine[m]-0.35)*0.0016/k
        if mt in (A, B):   # rust-tinted runs and grime
            sn = ss(0.52, 0.72, streak[m])*ss(-0.2, 0.25, 0.6-np.abs(n[m, 1]))*L['stains']; cc = lerp(cc, cc*np.array([0.72, 0.56, 0.42]), sn*0.75)
        c[m], ro[m], me[m] = cc, r, mm
    # decals: painted symbols projected along an axis of a part
    for dc in ch.decals:
        m = np.isin(i, [j for j, t in enumerate(tex) if t.tag == dc['tag']]); lp = (np.linalg.inv(dc['M']) @ np.c_[p[m], np.ones(m.sum())].T).T[:, :3]; im = dc['img']
        u = (lp[:, 0]/dc['w']+0.5)*(im.shape[1]-1); v = (0.5-lp[:, 1]/dc['h'])*(im.shape[0]-1); ok = (u >= 0) & (v >= 0) & (u < im.shape[1]-1) & (v < im.shape[0]-1) & (lp[:, 2] > 0)
        a = np.zeros(m.sum()); a[ok] = im[v[ok].round().astype(int), u[ok].round().astype(int)]; a *= (1-ss(0.50, 0.62, fine[m]*0.6+edge[m]*0.6+mid[m]*0.25))*(1-0.8*me[m]); c[m] = lerp(c[m], np.array(dc['col'])*(0.85+0.3*mid[m])[:, None], a*0.95); tint[m] *= 1-a
    # dirt sits in crevices and under the seams
    dirt = np.clip(cav*0.9+groove*0.9, 0, 1)*(0.5+0.5*L['dirt']); c = lerp(c, np.array([0.055, 0.045, 0.04])*np.ones_like(c), np.clip(dirt, 0, 0.92)*0.85); ro = ro*(1-dirt*0.5)+0.85*dirt*0.5; me = me*(1-groove*0.6)
    h += (micro-0.5)*0.00012/k + (mid-0.5)*0.0009/k                                                  # hammered, slightly dented sheet
    col[M] = np.clip(c, 0, 1); orm[M] = np.clip(np.stack([0.35+0.65*ao, ro, me], -1), 0.03, 1); hgt[M] = h
    # share of a texel's colour that the game's paint tint multiplies: f * paint / colour (linear), exact for any tint
    lin = lambda a: np.clip(a, 0, 1)**2.2; lum = lin(c)@np.array([.3, .59, .11]); tm = np.zeros((H, W)); tm[M] = np.clip(tint*lin(np.mean(L['paint'])*(1-np.clip(dirt, 0, .92)*.85))/(lum+1e-4), 0, 1); ch.tint = tm
    return col, orm, hgt


def lpq(tex, i, p, m):      # part-local coordinates (grain runs along local Y), shifted per part
    o = np.zeros((m.sum(), 3)); ii = i[m]; pp = p[m]
    for j in np.unique(ii): k = ii == j; o[k] = (np.linalg.inv(tex[j].M) @ np.c_[pp[k], np.ones(k.sum())].T).T[:, :3]+j*1.37
    return o


def text_decal(txt, font=90, pad=10):
    from PIL import Image, ImageDraw, ImageFont
    try: f = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', font)
    except OSError: f = ImageFont.load_default(font)
    b = f.getbbox(txt); im = Image.new('L', (b[2]-b[0]+pad*2, b[3]-b[1]+pad*2)); ImageDraw.Draw(im).text((pad-b[0], pad-b[1]), txt, 255, font=f); return np.asarray(im)/255.0


# ---------------------------------------------------------------- GLB
def export(ch, path, webp=88, tex=1024):
    from PIL import Image
    import io
    J = [b['name'] for b in ch.bones]; buf = bytearray(); views, accs = [], []
    def view(raw, target=None):
        while len(buf) % 4: buf.append(0)
        v = dict(buffer=0, byteOffset=len(buf), byteLength=len(raw)); buf.extend(raw)
        if target: v['target'] = target
        views.append(v); return len(views)-1
    def acc(a, ct, ty, target=34962, norm_=False, mm=False):
        d = dict(bufferView=view(a.tobytes(), target), componentType=ct, count=len(a), type=ty)
        if norm_: d['normalized'] = True
        if mm: d['min'] = a.min(0).tolist(); d['max'] = a.max(0).tolist()
        accs.append(d); return len(accs)-1
    def other(b): return b[:-2]+('.r' if b.endswith('.l') else '.l') if b[-2:] in ('.l', '.r') else b
    def prim(tr, mat):
        pos, nrm, uv, jn = (np.concatenate(x) for x in zip(*[(t[1], t[2], t[0], np.full(3, t[3])) for t in tr])); nrm = nrm/(np.linalg.norm(nrm, axis=1, keepdims=True)+1e-9)
        key = np.round(np.c_[pos*2e4, nrm*500, uv*16384, jn]).astype(np.int64); _, ix, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); inv = inv.ravel()
        idx = inv.reshape(-1, 3); idx = idx[(idx[:, 0] != idx[:, 1]) & (idx[:, 1] != idx[:, 2]) & (idx[:, 0] != idx[:, 2])]
        j4 = np.zeros((len(ix), 4), np.uint8); j4[:, 0] = jn[ix]; w4 = np.zeros((len(ix), 4), np.uint8); w4[:, 0] = 255
        at = dict(POSITION=acc(pos[ix].astype('<f4'), 5126, 'VEC3', mm=True), NORMAL=acc(nrm[ix].astype('<f4'), 5126, 'VEC3'), TEXCOORD_0=acc(uv[ix].astype('<f4'), 5126, 'VEC2'), JOINTS_0=acc(j4, 5121, 'VEC4'), WEIGHTS_0=acc(w4, 5121, 'VEC4', norm_=True))
        ch.tricount = getattr(ch, 'tricount', 0)+len(idx)
        return dict(attributes=at, indices=acc(idx.ravel().astype('<u4'), 5125, 'SCALAR', 34963), material=mat)
    def tw(tr, parts):   # bone index per triangle + mirrored twins
        o = []
        for uv, pos, nn, i in tr:
            p = parts[i]; o.append((uv, pos, nn, J.index(p.bone)))
            if p.mirror: f = np.array([-1, 1, 1]); o.append((uv[::-1], pos[::-1]*f+np.array([2*p.cx, 0, 0]), nn[::-1]*f, J.index(other(p.bone))))
        return o
    ch.tricount = 0; prims = [prim(tw(ch.tris, ch.tex), 0)]; mats = []
    def image(a, q):
        im = Image.fromarray((np.clip(a, 0, 1)*255).round().astype(np.uint8))
        if tex != im.width: im = im.resize((tex, tex), Image.LANCZOS)
        b = io.BytesIO(); im.save(b, 'WEBP', quality=q, method=6, exact=True); return dict(bufferView=view(b.getvalue()), mimeType='image/webp')
    images = [image(ch.maps['color'], webp), image(ch.maps['orm'], webp-6), image(ch.maps['normal'], webp)]
    mats.append(dict(name='body', pbrMetallicRoughness=dict(baseColorTexture=dict(index=0), metallicRoughnessTexture=dict(index=1)), normalTexture=dict(index=2), occlusionTexture=dict(index=1)))
    for mt, nm in ((GLOW, 'glow'), (EYE, 'eye'), (BATT, 'battery'), (GLASS, 'glass')):
        ps = [p for p in ch.parts if p.mat == mt]; tr = []
        for i, p in enumerate(ps):
            me = bpy.data.meshes.new('g'); me.from_pydata(C(p.v).tolist(), [], [tuple(f) for f in p.f]); me.update(); me.calc_loop_triangles(); n = C1(np.array([v.normal[:] for v in me.vertices]))
            inv = np.linalg.inv(p.M); lp = (inv @ np.c_[p.v, np.ones(len(p.v))].T).T[:, :3]; r = np.abs(lp[:, [0, 2]]).max()+1e-9; uv = np.c_[lp[:, 0]/r*0.5+0.5, lp[:, 2]/r*0.5+0.5]
            for t in me.loop_triangles: v = list(t.vertices); tr.append((uv[v], p.v[v], n[v], i))
        if tr: prims.append(prim(tw(tr, ps), len(mats))); mats.append(dict(name=nm, emissiveFactor=[1, 1, 1], pbrMetallicRoughness=dict(baseColorFactor=[0, 0, 0, 1], metallicFactor=0, roughnessFactor=1)))
    # nodes: armature (bones in parent space) + mesh
    nodes = []; B_ = {b['name']: b for b in ch.bones}
    for b in ch.bones:
        par = B_.get(b['parent']); q = b['q'] if par is None else qmul(qinv(par['q']), b['q']); t = b['pos'] if par is None else qmat(par['q']).T @ (b['pos']-par['pos'])
        nodes.append(dict(name=b['name'], translation=[round(float(x), 6) for x in t], rotation=[round(float(x), 6) for x in q], children=[J.index(c['name']) for c in ch.bones if c['parent'] == b['name']]))
        if not nodes[-1]['children']: del nodes[-1]['children']
    ibm = []
    for b in ch.bones: m = np.eye(4); m[:3, :3] = qmat(b['q']); m[:3, 3] = b['pos']; ibm.append(np.linalg.inv(m).T)
    skin = dict(joints=list(range(len(J))), inverseBindMatrices=acc(np.array(ibm).reshape(-1, 16).astype('<f4'), 5126, 'MAT4', None), skeleton=0)
    nodes.append(dict(name=ch.name, mesh=0, skin=0)); roots = [i for i, b in enumerate(ch.bones) if b['parent'] is None]
    g = dict(asset=dict(version='2.0', generator='son-cicek robot kit'), scene=0, scenes=[dict(nodes=roots+[len(nodes)-1])], nodes=nodes, meshes=[dict(name=ch.name, primitives=prims)], skins=[skin], materials=mats,
             textures=[dict(extensions=dict(EXT_texture_webp=dict(source=i)), sampler=0) for i in range(3)], samplers=[dict(magFilter=9729, minFilter=9987, wrapS=33071, wrapT=33071)], images=images, accessors=accs, bufferViews=views, buffers=[dict(byteLength=0)],
             extensionsUsed=['EXT_texture_webp'], extensionsRequired=['EXT_texture_webp'])
    while len(buf) % 4: buf.append(0)
    g['buffers'][0]['byteLength'] = len(buf); js = json.dumps(g, separators=(',', ':')).encode(); js += b' '*(-len(js) % 4)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'wb') as f: f.write(struct.pack('<III', 0x46546c67, 2, 28+len(js)+len(buf))+struct.pack('<II', len(js), 0x4e4f534a)+js+struct.pack('<II', len(buf), 0x004e4942)+bytes(buf))
    print(f'{ch.name}: {ch.tricount} tris, {len(J)} bones, {os.path.getsize(path)//1024} KB')
