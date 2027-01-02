"""Street furniture of the city: one atlas, one GLB, one bone per prop (src/world/propkit.js takes them apart again).
Every prop is modelled around its own origin with the footprint of its collision box in src/world/props.js."""
import math
import numpy as np
from kit import *
pi = math.pi; X = np.array([1., 0, 0]); Y = np.array([0, 1., 0]); Z = np.array([0, 0, 1.])
LONG = frame((0, 0, 0), Z, Y)      # loft axis along the length (Z), local z up

TWO = 'both sides'      # a quad seen from both sides


class Prop:
    """places parts of one prop in its own slot, far from the others (they would shade each other in the bake)"""
    def __init__(s, ch, name, at, dens=1.0, ground=True):
        s.ch, s.n, s.at = ch, name, np.array([at[0], 0, at[1]], float); s.O = T(*s.at); ch.bone(name, 'root', s.at)
        if dens != 1: ch.dens[name] = dens
        if ground: r = 4.5; x, z = at; ch.occ.append(([(x-r, -.01, z-r), (x+r, -.01, z-r), (x+r, -.01, z+r), (x-r, -.01, z+r)], [(0, 3, 2, 1)]))
    def __getattr__(s, k):
        fn = getattr(s.ch, k)
        if k == 'rbox':      # slats and frames: plain boxes, the bake rounds their edges
            def rb(w, h, d, r, mat, M=None, e=6, n=20, taper=None, both=False, **kw):
                if n > 8 or e < 12 or taper: return s._call('rbox', fn, w, h, d, r, mat, M=M, e=e, n=n, taper=taper or (1, 1), both=both, **kw)
                v = [(x*w/2, y*h/2, z*d/2) for y in (-1, 1) for x, z in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
                return s._call('add', s.ch.add, v, [(0, 1, 2, 3), (7, 6, 5, 4), (1, 0, 4, 5), (2, 1, 5, 6), (3, 2, 6, 7), (0, 3, 7, 4)], mat, M=M, both=both, **kw)
            return rb
        return lambda *a, **kw: s._call(k, fn, *a, **kw)
    def _call(s, k, fn, *a, M=None, both=False, **kw):
        a = list(a); M = np.eye(4) if M is None else M
        if k == 'add' and a[1] is TWO: v = np.array(a[0], float); q = norm(np.cross(v[1]-v[0], v[2]-v[0]))*.004; a[0] = list(v+q)+list(v-q); a[1] = [(0, 1, 2, 3), (7, 6, 5, 4)]
        if k == 'tube': a = a[:2]+[s.n]+a[2:]
        elif k == 'disc': n0 = len(s.ch.parts); fn(*a[:2], s.n, s.O @ M, *a[2:], mirror=both, **kw); return s.fix(n0)
        else: i = {'loft': 1, 'rbox': 4, 'lathe': 1, 'cyl': 2, 'ball': 1, 'ring': 2, 'plate': 2, 'add': 2}[k]; a = a[:i]+[s.n]+a[i:]
        n0 = len(s.ch.parts); p = fn(*a, M=s.O @ M, mirror=both, **kw); s.fix(n0); return p
    def fix(s, n0):
        for p in s.ch.parts[n0:]: p.cx = s.at[0]
    def bar(s, a, b, r, mat, both=False, n=6, sq=False, **k):
        a, b = np.array(a, float), np.array(b, float); L = np.linalg.norm(b-a); M = frame((a+b)/2, b-a, (0, 1, .01) if abs(norm(b-a)[1]) < .9 else Z)
        return s.rbox(r*2, L, r*2, r*.25, mat, M=M, n=8, e=12, both=both, **k) if sq else s.lathe([(r, -L/2), (r, L/2)], mat, M=M, n=min(n, 5 if r < .03 else 8), cap=False, both=both, **k)
    def box(s, c, d, mat, r=.02, both=False, M=None, e=9, n=16, **k):
        if n == 8: e = 20
        return s.rbox(d[0], d[1], d[2], r, mat, M=T(*c) @ (np.eye(4) if M is None else M), e=e, n=n, both=both, **k)
    def cut(s, p, q): return s.ch.cut(p, q)
    def decal(s, tag, M, w, h, img, col): s.ch.decals.append(dict(tag=tag, M=s.O @ M, w=w, h=h, img=img, col=col))


def wheel(p, x, y, z, r=.33, w=.24):
    M = frame((x, y, z), X)
    p.lathe([(r*.66, -w*.5), (r*.93, -w*.5), (r, -w*.36), (r, w*.36), (r*.93, w*.5), (r*.66, w*.5)], RUB, M=M, n=20, cap=False, both=True)
    p.lathe([(r*.69, -w*.4), (r*.69, w*.44), (r*.60, w*.46), (r*.54, w*.30), (r*.22, w*.38), (r*.18, w*.5), (1e-4, w*.5)], BARE, M=M, n=14, cap=False, both=True)

def arches(p, body, ys, r, w):
    for z in ys: p.cut(body, p.cyl(r, w, STEEL, M=frame((0, .34, z), X), n=22, bev=0))

def car(ch, at):
    p = Prop(ch, 'car', at); H = 2.06
    # shell: lofted along the length (y of a section = z of the car)
    def sec(z, w, lo, hi, e=5.5): return (z, w, hi-lo, e, 0, (hi+lo)/2)
    sh = p.loft([sec(-H, 1.30, .50, .86), sec(-H+.05, 1.60, .40, .95), sec(-1.75, 1.78, .30, 1.00), sec(-1.1, 1.84, .24, 1.03), sec(0, 1.84, .22, 1.02), sec(.85, 1.84, .24, .99), sec(1.5, 1.78, .28, .92), sec(H-.10, 1.62, .38, .84), sec(H, 1.34, .46, .76)], A, M=LONG, n=36, tag='car',
        seams=[lambda x, y, z: np.where((np.abs(y) < 1.2), z-.44, 9), lambda x, y, z: np.where(z > .44, y-.72+.25*(z-.7), 9), lambda x, y, z: np.where(z > .44, y+.30, 9), lambda x, y, z: np.where((z > .44) & (y < -.3), y+1.02-.3*(z-.7), 9),
               lambda x, y, z: np.where((y > .9) & (z > .75), np.abs(x)-.66, 9), lambda x, y, z: np.where(z > .7, y-1.0, 9), lambda x, y, z: np.where((y < -1.45) & (z > .6), np.abs(x)-.62, 9), lambda x, y, z: np.where(z > .7, y+1.48, 9)])
    arches(p, sh, (1.30, -1.28), .405, 3)
    for z in (1.30, -1.28):
        p.lathe([(.40, -.02), (.425, -.03), (.44, .0), (.425, .03), (.40, .02)], A, M=frame((.905, .34, z), X, Y), n=26, cap=False, arc=(-.12, pi+.12), both=True); wheel(p, .80, .335, z)
        p.cyl(.39, .55, RUB, M=frame((.55, .36, z), X), n=16, both=True)
    # glasshouse, pillars and roof
    G0, G1 = (.96, 1.62, 2.62, 5, 0, -.38), (1.50, 1.24, 1.56, 5, 0, -.46)
    p.loft([G0, (1.24, 1.47, 2.10, 5, 0, -.42), G1], GLASS, n=28)
    p.loft([(1.475, 1.26, 1.66, 5, 0, -.46), (1.50, 1.33, 1.76, 5, 0, -.46), (1.55, 1.30, 1.72, 5, 0, -.46), (1.60, 1.10, 1.44, 4.5, 0, -.46), (1.63, .70, 1.0, 4, 0, -.46)], A, n=28, seams=[lambda x, y, z: np.abs(x)-.44])
    for (x0, z0), (x1, z1), t in (((.76, .84), (.60, .28), .035), ((.765, -1.58), (.60, -1.20), .055), ((.795, -.36), (.635, -.42), .032)): p.bar((x0, .97, z0), (x1, 1.51, z1), t, A, both=True, sq=True)
    p.loft([(.955, 1.70, 2.72, 5, 0, -.38), (.985, 1.66, 2.68, 5, 0, -.38)], RUB, n=28)
    # bumpers, grille, lamps, mirrors, handles, plates
    for s in (1, -1): p.rbox(1.74, .15, .17, .05, STEEL, M=T(0, .45, s*2.05), n=20, e=5); p.box((0, .47, s*2.14), (.46, .11, .012), B, .004); p.rbox(.10, .18, .06, .02, RUB, M=T(.48, .46, s*2.135), n=10, both=True)
    p.rbox(.84, .15, .05, .02, STEEL, M=T(0, .68, 2.035), n=18, e=8)
    for i in range(4): p.box((0, .625+i*.036, 2.065), (.78, .012, .02), BARE, .004, n=8)
    p.lathe([(.125, -.05), (.135, .0), (.125, .025), (.105, .025)], BARE, M=frame((.60, .70, 1.985), (.12, .05, 1)), n=20, both=True, cap=False); p.lathe([(.108, .0), (.108, .012), (.06, .035), (1e-4, .042)], EYE, M=frame((.60, .70, 1.985), (.12, .05, 1)), n=18, both=True, cap=False)
    p.rbox(.13, .05, .03, .01, BRASS, M=T(.78, .60, 1.965) @ R('Y', .5), n=10, both=True)
    p.rbox(.30, .11, .05, .02, GLOW, M=T(.60, .76, -2.035) @ R('Y', -.16), n=12, both=True); p.rbox(.34, .15, .045, .025, STEEL, M=T(.60, .76, -2.02) @ R('Y', -.16), n=14, both=True)
    p.rbox(.16, .12, .08, .035, A, M=T(1.0, 1.06, .62) @ R('Y', -.2), n=12, both=True); p.bar((.86, .99, .64), (.96, 1.04, .62), .016, STEEL, both=True)
    for z in (.02, -.88): p.rbox(.02, .03, .17, .008, BARE, M=T(.925, .84, z), n=8, both=True)
    p.bar((.02, .99, .92), (.52, 1.02, .88), .010, RUB); p.bar((-.60, .99, .92), (-.08, 1.02, .88), .010, RUB)
    p.cyl(.035, .25, STEEL, M=frame((.50, .30, -2.0), Z), n=10); p.bar((-.52, 1.60, -1.0), (-.52, 2.15, -1.22), .006, STEEL, n=5)

def van(ch, at):
    p = Prop(ch, 'van', at); H = 2.08
    def sec(z, w, lo, hi, e=8): return (z, w, hi-lo, e, 0, (hi+lo)/2)
    lo = p.loft([sec(-H, 1.70, .40, 1.05), sec(-H+.05, 1.80, .30, 1.08), sec(-1, 1.86, .26, 1.08), sec(1.2, 1.86, .26, 1.08), sec(1.8, 1.82, .30, 1.06), sec(H-.06, 1.74, .36, 1.02), sec(H, 1.60, .42, .96)], A, M=LONG, n=32, tag='vanlow', seams=[lambda x, y, z: np.where(z > .5, y-.55, 9), lambda x, y, z: np.where(z > .5, y-1.45, 9), lambda x, y, z: np.where((np.abs(y-1.0) < .45) | (y < -1), z-.5, 9)])
    arches(p, lo, (1.38, -1.22), .405, 3)
    p.loft([sec(-H+.01, 1.66, 1.06, 2.02), sec(-H+.05, 1.74, 1.06, 2.08), sec(.35, 1.76, 1.06, 2.10), sec(.60, 1.72, 1.06, 2.07)], A, M=LONG, n=30, tag='vanbox', seams=[lambda x, y, z: np.where(np.abs(x) > .7, y+.55, 9), lambda x, y, z: np.where(np.abs(x) > .7, z-1.86, 9), lambda x, y, z: np.where(y < -2, x, 9), lambda x, y, z: y-.34])
    p.loft([(1.05, 1.68, 1.46, 7, 0, 1.24), (1.55, 1.58, 1.20, 7, 0, 1.06), (1.95, 1.46, .80, 7, 0, .86)], GLASS, n=28)
    p.loft([(1.92, 1.56, .98, 7, 0, .82), (1.96, 1.62, 1.02, 7, 0, .82), (2.03, 1.58, .94, 6, 0, .80), (2.07, 1.30, .70, 5, 0, .74)], A, n=26)
    for (x0, z0), (x1, z1), t in (((.79, 1.90), (.70, 1.22), .035), ((.81, .58), (.77, .58), .05)): p.bar((x0, 1.05, z0), (x1, 1.97, z1), t, A, both=True, sq=True)
    for z in (1.38, -1.22): wheel(p, .79, .335, z, .33, .25); p.cyl(.39, .55, RUB, M=frame((.53, .36, z), X), n=16, both=True); p.lathe([(.40, -.02), (.43, -.02), (.43, .03), (.40, .02)], STEEL, M=frame((.915, .34, z), X, Y), n=26, cap=False, arc=(-.12, pi+.12), both=True)
    for s in (1, -1): p.rbox(1.82, .17, .14, .04, STEEL, M=T(0, .42, s*2.09), n=18, e=6); p.box((0, .46, s*2.165), (.46, .11, .012), B, .004)
    p.rbox(1.05, .20, .03, .015, STEEL, M=T(0, .76, 2.075), n=14); p.box((0, .80, 2.095), (.95, .015, .01), BARE, .004, n=8); p.box((0, .73, 2.095), (.95, .015, .01), BARE, .004, n=8)
    p.rbox(.24, .17, .04, .03, BARE, M=T(.68, .76, 2.06), n=14, both=True); p.rbox(.19, .12, .03, .025, EYE, M=T(.68, .76, 2.083), n=12, both=True); p.rbox(.10, .30, .04, .015, GLOW, M=T(.78, .88, -2.085), n=10, both=True)
    p.bar((.86, 1.18, 1.52), (1.02, 1.28, 1.50), .014, STEEL, both=True); p.rbox(.12, .26, .05, .02, STEEL, M=T(1.02, 1.32, 1.50), n=12, both=True)
    for x in (.62, 0, -.62): p.bar((x, 2.16, -1.75), (x, 2.16, .20), .016, STEEL)
    for z in (-1.6, -.75, .1): p.bar((-.74, 2.15, z), (.74, 2.15, z), .018, STEEL); p.bar((.68, 2.05, z), (.68, 2.15, z), .018, STEEL, both=True)
    for x in (.02, -.02): p.rbox(.03, .16, .03, .01, BARE, M=T(x*2.5, 1.35, -2.08), n=8)
    st = np.zeros((30, 200)); st[6:14] = 1; st[18:22] = 1; p.decal('vanbox', T(0, 1.42, -.8) @ R('Y', pi/2), 2.1, .36, st, (.72, .66, .50)); p.decal('vanbox', T(0, 1.42, -.8) @ R('Y', -pi/2), 2.1, .36, st, (.72, .66, .50))

def dumpster(ch, at):
    p = Prop(ch, 'dumpster', at, .9)
    b = p.loft([(.16, 1.78, .86, 14), (.20, 1.84, .90, 14), (1.22, 1.98, 1.06, 14), (1.24, 1.98, 1.06, 14)], A, n=28, tag='dump'); p.loft([(1.20, 2.04, 1.12, 14), (1.29, 2.04, 1.12, 14)], A, n=28)
    for x in (.2, .6): p.box((x, .70, 0), (.07, .96, 1.07), A, .015, both=True, taper=(1.02, .90))
    p.rbox(.14, .14, .70, .02, STEEL, M=T(1.02, .92, 0), n=12, both=True)
    for s in (1,): p.loft([(0, 1.0, 1.10, 10, 0, 0), (.035, 1.0, 1.10, 10, 0, 0), (.06, .90, .98, 8, 0, 0)], PLAST, M=T(.505, 1.295, -.0) @ R('X', .04), n=20, both=True)
    for z in (.18, -.18): p.bar((.12, 1.37, z), (.9, 1.37, z), .018, PLAST, both=True)
    p.bar((-.98, 1.33, -.56), (.98, 1.33, -.56), .024, STEEL)
    for z in (.32, -.32): p.rbox(.07, .12, .10, .015, STEEL, M=T(.74, .14, z), n=10, both=True); p.cyl(.075, .05, RUB, M=frame((.74, .075, z), X), n=14, both=True)
    p.rbox(.30, .22, .012, .004, B, M=T(.0, .78, .497) @ R('X', .07), n=10)

def barrel(ch, at):
    p = Prop(ch, 'barrel', at); r = .29
    p.lathe([(r-.02, 0), (r+.012, .0), (r+.012, .03), (r, .045), (r, .30), (r+.016, .325), (r+.016, .345), (r, .37), (r, .63), (r+.016, .655), (r+.016, .675), (r, .70), (r, .95), (r+.012, .965), (r+.012, .995), (r-.012, 1.0), (r-.02, .972), (.02, .972)], A, n=26, tag='barrel')
    p.cyl(.035, .03, BARE, M=T(.17, .98, .03), n=8); p.cyl(.02, .03, BARE, M=T(-.18, .98, -.05), n=8)
    st = np.zeros((60, 400)); st[8:52] = 1; p.decal('barrel', T(0, .51, 0), .62, .14, st, (.80, .74, .30))

def crate(ch, at):
    p = Prop(ch, 'crate', at, .8); h = .5
    pl = lambda a: np.abs(((a+.45)/.18+.5) % 1-.5)*.18      # plank joints drawn on one box
    p.box((0, .5, 0), (.93, .93, .93), WOOD, .01, n=8, seams=[lambda x, y, z: np.where(np.abs(z) > .46, pl(x), 9), lambda x, y, z: np.where(np.abs(x) > .46, pl(z), 9), lambda x, y, z: np.where(np.abs(y) > .46, pl(x), 9)])
    for q in range(4):
        Q = R('Y', q*pi/2)
        for y in (.06, .94): p.rbox(.115, .99, .035, .008, WOOD, M=Q @ T(0, y, .482) @ R('Z', pi/2), n=8, e=14)
        p.rbox(.10, 1.0, .03, .008, WOOD, M=Q @ T(0, .5, .472) @ R('Z', .72), n=8, e=14)
        for x in (-1, 1): p.rbox(.10, .80, .035, .008, WOOD, M=Q @ T(.44*x, .5, .482), n=8, e=14)
    for x in (-1, 1):
        for z in (-1, 1):
            for y in (.066, .934): p.rbox(.125, .135, .125, .004, STEEL, M=T(.441*x, y, .441*z), n=8, e=14)

def cone(ch, at):
    p = Prop(ch, 'cone', at)
    p.rbox(.40, .04, .40, .012, RUB, M=T(0, .02, 0), n=16, e=8); p.lathe([(.145, .04), (.135, .06), (.038, .58), (.030, .60), (.018, .60)], PLAST, n=18, tag='cone', cap=False, chip=0)
    im = np.zeros((100, 10)); im[22:40] = 1; im[55:68] = 1
    for a in range(4): p.decal('cone', T(0, .32, 0) @ R('Y', a*pi/2), .30, .56, im, (.86, .86, .84))

def barrier(ch, at):
    p = Prop(ch, 'barrier', at); prof = [(-.40, 0), (-.40, .10), (-.34, .14), (-.15, .40), (-.10, .86), (-.07, .90), (.07, .90), (.10, .86), (.15, .40), (.34, .14), (.40, .10), (.40, 0)]; v, f = [], []; n = len(prof); xs = (-1.10, -1.085, 1.085, 1.10)
    for j, x in enumerate(xs):
        k = .965 if j in (0, 3) else 1
        for z, y in prof: v.append((x, y*k, z*k))
    for j in range(3):
        for i in range(n): f.append((j*n+i, j*n+(i+1) % n, (j+1)*n+(i+1) % n, (j+1)*n+i))
    f.append(tuple(reversed(range(n)))); f.append(tuple(range(3*n, 4*n))); a = p.add(v, f, CONC); a.f = [tuple(reversed(q)) for q in a.f]; a.tag = 'bar'
    im = np.zeros((60, 440)); yy, xx = np.mgrid[0:60, 0:440]; im[((xx+yy) // 40) % 2 == 0] = 1
    for s in (0, pi): p.decal('bar', R('Y', s) @ T(0, .66, 0), 2.1, .22, im, (.78, .42, .10))
    for x in (.7,): p.ring(.05, .012, STEEL, M=T(x, .92, 0) @ R('X', pi/2), n=12, m=6, both=True)

def vending(ch, at):
    p = Prop(ch, 'vending', at)      # front +Z, the glowing panel (0.98 x 1.5 at y 1.1) is added by the game
    p.rbox(1.10, 1.84, .86, .035, A, M=T(0, .96, -.02), n=24, e=12, seams=[lambda x, y, z: np.where(np.abs(x) > .5, y+.55, 9)]); p.box((0, .035, -.02), (1.02, .07, .78), STEEL, .01)
    for x in (.52,): p.rbox(.05, 1.60, .05, .015, BARE, M=T(x, 1.10, .43), n=10, both=True)
    for y in (.325, 1.875): p.rbox(1.06, .05, .05, .015, BARE, M=T(0, y, .43), n=10)
    p.rbox(.74, .18, .05, .02, STEEL, M=T(-.10, .19, .41), n=14); p.rbox(.66, .11, .04, .01, RUB, M=T(-.10, .19, .425), n=12); p.rbox(.16, .20, .03, .01, STEEL, M=T(.40, .20, .42), n=10)
    for i in range(6): p.box((.565-.01, .9+i*.06, -.1), (.02, .018, .5), STEEL, .004, both=True, n=8)

def ac(ch, at):
    p = Prop(ch, 'ac', at, 1.0, ground=False)      # back on z = 0, front +Z 0.8; 1.0 wide, 0.6 high from y = 0
    p.rbox(1.0, .56, .62, .03, A, M=T(0, .32, .46), n=12, e=16, chip=.7, seams=[lambda x, y, z: np.where(z > .2, x-.27, 9)]); c = (-.14, .32, .825)
    p.lathe([(.235, -.04), (.25, 0), (.235, .02), (.21, .0), (.20, -.05), (.02, -.05)], STEEL, M=frame(c, Z), n=20, cap=False)
    for i in range(5): a = i*2*pi/5; p.add([(-.03, .04, 0), (.05, .04, .015), (.07, .19, .02), (-.05, .19, 0)], [(0, 1, 2, 3)], BARE, M=T(c[0], c[1], c[2]-.03) @ R('Z', a))
    p.cyl(.045, .05, STEEL, M=frame((c[0], c[1], c[2]-.01), Z), n=12)
    for r in (.13,): p.ring(r, .006, STEEL, M=frame((c[0], c[1], c[2]+.015), Z), n=16, m=3)
    for a in (0, pi/3, 2*pi/3): p.bar((c[0]-.23*math.cos(a), c[1]-.23*math.sin(a), c[2]+.018), (c[0]+.23*math.cos(a), c[1]+.23*math.sin(a), c[2]+.018), .006, STEEL, n=4)
    for i in range(7): p.box((.385, .16+i*.05, .775), (.16, .018, .02), STEEL, .004, n=8)
    for x in (.36,): p.bar((x, .02, .02), (x, .02, .78), .02, STEEL, both=True, sq=True); p.bar((x, .01, .70), (x, -.32, .02), .016, STEEL, both=True, sq=True)
    p.tube([(.42, .30, .18), (.52, .26, .14), (.53, .0, .06), (.50, -.5, .04)], .022, RUB, n=6)

def bags(ch, at, name, seed):
    p = Prop(ch, name, at); rng = np.random.default_rng(seed); n = 12
    v, f = [], []; m = 9; ph = rng.uniform(0, 6, 6)      # one lumpy bag, 1 m wide before scaling, tied at the top
    for j in range(m):
        t = j/(m-1); y, r = [(0, .30), (.07, .43), (.22, .50), (.38, .48), (.52, .39), (.63, .25), (.71, .12), (.75, .055), (.78, .045)][j]
        for i in range(n):
            a = 2*pi*i/n; fold = .07*math.sin(5*a+ph[0]+3*t)*t+.05*math.sin(3*a+ph[1])+.035*math.sin(9*a+ph[2]-4*t)*t; rr = r*(1+fold*(1.0+1.4*t)); v.append((rr*math.cos(a), y+.02*math.sin(4*a+ph[3]), rr*math.sin(a)))
    for j in range(m-1):
        for i in range(n): f.append((j*n+i, (j+1)*n+i, (j+1)*n+(i+1) % n, j*n+(i+1) % n))
    f.append(tuple(range(n))); f.append(tuple(reversed(range((m-1)*n, m*n)))); p.add(v, f, PLAST, chip=0)
    p.ring(.055, .018, B, M=T(0, .775, 0), n=8, m=4)
    for a in (.4, 2.2, 4.1): p.add([(-.02, 0, 0), (.02, 0, 0), (.08, .14, 0), (-.06, .15, .02)], TWO, PLAST, M=T(0, .76, 0) @ R('Y', a+seed) @ R('X', .45))

def lamp(ch, at):
    p = Prop(ch, 'lamp', at, .75); h = 6.2      # arm towards +X: head at x = 1.8
    p.lathe([(.20, 0), (.20, .05), (.17, .08), (.15, .12), (.13, .62), (.145, .66), (.145, .72), (.095, .78), (.075, 1.0), (.058, 3.2), (.075, 3.22), (.075, 3.30), (.055, 3.32), (.045, h-.42)], STEEL, n=14, seams=[lambda x, y, z: np.where((z > .05) & (y < .6), np.abs(x)-.05, 9)])
    for a in range(4): q = a*pi/2+pi/4; p.cyl(.018, .05, BARE, M=T(.175*math.cos(q), .065, .175*math.sin(q)), n=6)
    p.tube([(0, h-.5, 0), (.02, h-.15, 0), (.35, h+.06, 0), (1.0, h+.05, 0), (1.45, h-.02, 0)], .036, STEEL, n=8, sub=5); p.tube([(.03, h-.75, 0), (.28, h-.52, 0), (.62, h+.03, 0)], .016, STEEL, n=6)
    K = T(1.80, h-.10, 0) @ R('Z', -.06)
    p.loft([(-.10, .78, .34, 5), (-.06, .86, .40, 5), (.0, .84, .38, 4), (.06, .62, .26, 3.5), (.09, .34, .12, 3)], A, M=K, n=22, seams=[lambda x, y, z: y+.03]); p.loft([(-.135, .64, .24, 5), (-.10, .70, .28, 5)], EYE, M=K, n=16); p.cyl(.05, .16, STEEL, M=K @ T(-.42, .0, 0) @ R('Z', pi/2), n=10)
    p.rbox(.22, .34, .15, .02, A, M=T(.0, 2.35, .11), n=12); p.rbox(.24, .30, .02, .006, B, M=T(0, 2.85, .085), n=8)      # meter box and a small plate
    p.tube([(.0, 2.52, .12), (.03, 2.9, .07), (.0, 3.2, .06)], .010, RUB, n=5)

def cabinet(ch, at):
    p = Prop(ch, 'cabinet', at)      # 1.0 wide, 1.25 high, 0.5 deep, front +Z
    p.box((0, .05, 0), (1.0, .10, .50), CONC, .015); p.rbox(.94, 1.08, .44, .02, A, M=T(0, .64, 0), n=18, e=14, tag='cab', seams=[lambda x, y, z: np.where(z > .1, x, 9), lambda x, y, z: np.where(z > .1, np.abs(x)-.43, 9), lambda x, y, z: np.where(z > .1, np.abs(y)-.48, 9)])
    p.loft([(1.17, 1.02, .52, 12), (1.20, 1.02, .52, 12), (1.25, .90, .40, 10)], STEEL, n=16)
    for i in range(5): p.box((.215, .88+i*.045, .222), (.28, .016, .018), STEEL, .004, both=True, n=8)
    p.rbox(.03, .16, .035, .01, BARE, M=T(.05, .62, .235), n=8); p.rbox(.18, .16, .01, .003, B, M=T(-.22, .45, .224), n=8); p.tube([(.47, .9, -.05), (.53, .8, -.05), (.53, .2, -.05), (.50, .0, -.05)], .028, STEEL, n=7)

def bench(ch, at):
    p = Prop(ch, 'bench', at)      # 1.9 wide, seat 0.45, back towards -Z
    for x in (.80, ): p.rbox(.06, .44, .42, .015, STEEL, M=T(x, .22, 0), n=10, both=True, taper=(1, .8)); p.bar((x, .44, -.17), (x, .92, -.28), .025, STEEL, both=True, sq=True); p.bar((x, .64, -.20), (x, .64, .18), .022, STEEL, both=True, sq=True); p.bar((x, .64, .18), (x, .44, .18), .022, STEEL, both=True, sq=True)
    for i in range(4): p.rbox(.095, 1.86, .035, .008, WOOD, M=T(0, .46, .15-.11*i) @ R('Z', pi/2) @ R('Y', pi/2), n=8, e=12)
    for i in range(3): p.rbox(.10, 1.86, .032, .008, WOOD, M=T(0, .62+.13*i, -.195-.03*i) @ R('X', -.22) @ R('Z', pi/2), n=8, e=12)

def hydrant(ch, at):
    p = Prop(ch, 'hydrant', at); p.lathe([(.16, 0), (.16, .04), (.11, .06), (.10, .10), (.10, .50), (.135, .52), (.135, .56), (.115, .58), (.105, .66), (.07, .72), (.03, .745), (.03, .79), (1e-4, .80)], A, n=18)
    for d in (X, -X, Z): p.lathe([(.06, .08), (.055, .15), (.07, .155), (.07, .19), (.05, .20), (.02, .20), (.02, .225)], B, M=frame((0, .42, 0), d), n=12)
    for a in range(6): q = a*pi/3; p.cyl(.012, .03, BARE, M=T(.125*math.cos(q), .575, .125*math.sin(q)), n=6)

def boat(ch, at):
    p = Prop(ch, 'boat', at, .7, ground=False)      # 1.5 x 3.8, waterline y = 0
    def sec(z, w, lo, hi, e=3.2): return (z, w, hi-lo, e, 0, (hi+lo)/2)
    hull = p.loft([sec(-1.80, 1.20, -.22, .34, 4), sec(-1.5, 1.36, -.28, .33, 4), sec(-.4, 1.48, -.30, .34, 3.6), sec(.6, 1.34, -.28, .40, 3), sec(1.3, .88, -.22, .50, 2.5), sec(1.75, .36, -.06, .60, 2.2), sec(1.92, .08, .22, .64, 2)], A, M=LONG, n=26, tag='boat')
    inner = p.loft([sec(-1.70, 1.04, -.10, .60, 4), sec(-.4, 1.30, -.14, .60, 3.6), sec(.6, 1.14, -.12, .66, 3), sec(1.25, .66, -.02, .70, 2.5), sec(1.55, .25, .15, .75, 2.2)], A, M=LONG, n=22); p.cut(hull, inner)
    p.tube([(.60, .36, -1.78), (.74, .36, -.4), (.66, .42, .6), (.42, .53, 1.3), (.0, .67, 1.90)], .035, WOOD, n=6, both=True)
    for z in (-.95, .25): p.rbox(.24, 1.30 if z < 0 else 1.22, .045, .01, WOOD, M=T(0, .20, z) @ R('Z', pi/2) @ R('Y', pi/2), n=8, e=12)
    p.rbox(.34, .40, .24, .05, B, M=T(0, .52, -1.86), n=16, e=4); p.rbox(.10, .62, .12, .03, STEEL, M=T(0, .06, -1.95), n=10); p.bar((0, .55, -1.75), (.10, .62, -1.25), .018, STEEL)
    p.bar((-.35, .32, -1.0), (-.28, .36, 1.05), .022, WOOD); p.ring(.13, .03, RUB, M=T(.35, .27, -.5) @ R('X', .25), n=14, m=6); p.cyl(.10, .30, B, M=T(.3, .28, .62), n=12)

def container(ch, at):
    p = Prop(ch, 'container', at, .34); W, H, L = 2.5, 2.6, 6.0
    p.box((0, H/2, 0), (W-.16, H-.1, L-.12), A, .01, n=8, e=40)
    def wall(length, M, h=H-.34):
        n = int(length/.30); v, f = [], []; d = .045; pts = []
        for i in range(n): x0 = -length/2+i*length/n; s = length/n; pts += [(x0, 0), (x0+s*.32, 0), (x0+s*.5, -d), (x0+s*.82, -d)]
        pts.append((length/2, 0))
        for x, z in pts: v += [(x, -h/2, z), (x, h/2, z)]
        for i in range(len(pts)-1): f.append((2*i, 2*i+2, 2*i+3, 2*i+1))
        p.add(v, f, A, M=M)
    for s in (1, -1): wall(L-.30, T(s*(W/2-.03), H/2, 0) @ R('Y', s*pi/2))
    wall(W-.30, T(0, H/2, -L/2+.03) @ R('Y', pi))
    for y in (.085, H-.085):
        p.box((W/2-.06, y, 0), (.12, .17, L), A, .015, both=True, n=8, e=20)
        for s in (1, -1): p.box((0, y, s*(L/2-.06)), (W, .17, .12), A, .015, n=8, e=20)
    for s in (1, -1): p.box((W/2-.07, H/2, s*(L/2-.07)), (.14, H, .14), A, .015, both=True, n=8, e=20)
    for s in (1, -1):
        for y in (.07, H-.07): p.box((W/2-.08, y, s*(L/2-.08)), (.18, .14, .18), STEEL, .015, both=True, n=8, e=20)
    p.rbox(1.08, H-.38, .05, .01, A, M=T(.56, H/2, L/2-.05), n=12, e=20, both=True, seams=[lambda x, y, z: np.abs(y)-.55])
    for x in (.22, .88): p.bar((x, .12, L/2+.01), (x, H-.12, L/2+.01), .022, BARE, both=True); p.rbox(.14, .035, .04, .008, BARE, M=T(x-.05, 1.15, L/2+.03), n=8, both=True)
    for y in (.35, 1.1, 1.9): p.rbox(.06, .12, .05, .01, STEEL, M=T(1.10, y, L/2), n=8, both=True)

def balcony(ch, at):
    p = Prop(ch, 'balcony', at, .7, ground=False)      # wall on z = 0, platform to z = 1.1, 3.2 wide, floor top y = 0.1
    W = 1.6; p.box((0, .05, .55), (3.2, .10, 1.10), CONC, .015, n=8, e=20); p.box((0, .02, 1.10), (3.24, .16, .05), STEEL, .01, n=8, e=20); p.box((W, .02, .55), (.05, .16, 1.10), STEEL, .01, both=True, n=8, e=20)
    for y, r in ((1.02, .026), (.22, .014)): p.bar((-W, y, 1.08), (W, y, 1.08), r, STEEL); p.bar((W, y, 0), (W, y, 1.08), r, STEEL, both=True)
    for i in range(17): p.bar((-W+.2*i, .1, 1.08), (-W+.2*i, 1.02, 1.08), .012 if i % 4 else .022, STEEL, n=3 if i % 4 else 4)
    for i in range(5): p.bar((W, .1, .1+.21*i), (W, 1.02, .1+.21*i), .012, STEEL, n=3, both=True)
    for x in (.9, ): p.bar((x, -.02, .85), (x, -.55, .02), .025, STEEL, both=True, sq=True)
    p.rbox(.62, .30, .30, .03, A, M=T(-1.1, .26, .25), n=14); p.cyl(.14, .26, B, M=T(.95, .24, .85), n=10, r2=.17); p.bar((-.3, 1.10, .9), (1.5, 1.14, .9), .006, RUB, n=4)
    for x, w, h in ((.05, .36, .52), (.55, .30, .40), (1.0, .42, .60)): p.add([(0, 0, 0), (w, .01, 0), (w*.97, -h, .02), (.02, -h*.98, -.01)], TWO, CLOTH, M=T(x, 1.12, .895), chip=0)

def escape(ch, at):
    p = Prop(ch, 'escape', at, .6, ground=False)      # one storey (4 m) of an iron fire escape: wall z = 0, 3.4 wide
    W = 1.7; D = 1.1
    for i in range(9): p.bar((-W, .03, .10+.125*i), (W, .03, .10+.125*i), .018, STEEL, n=4)
    for z in (.03, D): p.box((0, .02, z), (2*W, .12, .05), STEEL, .008, n=8, e=20)
    for x in (W,): p.box((x, .02, D/2), (.05, .12, D), STEEL, .008, both=True, n=8, e=20); p.bar((x*.9, 0, D-.1), (x*.9, -.85, .03), .022, STEEL, both=True, sq=True)
    for y in (.55, 1.05): p.bar((-W, y, D), (W, y, D), .02, STEEL); p.bar((W, y, 0), (W, y, D), .02, STEEL, both=True)
    for i in range(6): p.bar((-W+.68*i, .05, D), (-W+.68*i, 1.05, D), .018, STEEL, n=5)
    for z in (.32, .72):  p.bar((-1.35, .05, z), (1.15, 4.0, z), .028, STEEL, sq=True)      # stairs to the next storey
    for i in range(13): t = (i+.5)/13; p.box((-1.35+2.5*t, .05+3.95*t, .52), (.20, .025, .40), STEEL, .005, n=8, e=20)
    p.bar((-1.35, .95, .72), (.60, 4.0, .72), .016, STEEL)

def awning(ch, at):
    p = Prop(ch, 'awning', at, .7, ground=False)      # wall z = 0, top y = 0, 3 m wide, 1.5 deep
    n, m = 7, 5; v, f = [], []; 
    for j in range(m):
        t = j/(m-1); z = 1.5*t; y = -.62*t-.10*math.sin(t*pi)*-1*.6
        for i in range(n): x = -1.5+3*i/(n-1); v.append((x, y-.035*(i % 2)*math.sin(t*pi), z))
    for j in range(m-1):
        for i in range(n-1): f.append((j*n+i, (j+1)*n+i, (j+1)*n+i+1, j*n+i+1))
    k = len(v); v += [(a, b-.03, c) for a, b, c in v]; f += [tuple(reversed([a+k for a in q])) for q in f]; p.add(v, f, CLOTH, chip=0, tag='awn')
    o = [(-1.5, 0)]
    for i in range(10): x = -1.5+3*i/10; o += [(x+.02, -.19), (x+.15, -.27)]
    o += [(1.48, -.19), (1.5, 0)]; k = len(o); p.add([(a, b, c) for c in (0, .012) for a, b in o], [tuple(range(k, 2*k)), tuple(reversed(range(k)))], CLOTH, M=T(0, -.60, 1.485), chip=0, tag='awn')
    im = np.zeros((10, 300)); im[:, (np.arange(300) // 15) % 2 == 0] = 1; p.decal('awn', T(0, 2, 1) @ R('X', -pi/2) @ T(0, 0, -5), 3.0, 3.4, im, (.82, .80, .74)); p.decal('awn', T(0, -.72, 1.3), 3.0, .5, im, (.82, .80, .74))
    for x in (1.47,): p.bar((x, -.03, 0), (x, -.63, 1.48), .018, STEEL, both=True); p.bar((x, -.75, .02), (x, -.63, 1.40), .016, STEEL, both=True)
    p.bar((-1.5, -.63, 1.48), (1.5, -.63, 1.48), .018, STEEL); p.box((0, .0, .04), (3.06, .12, .10), STEEL, .01, n=8, e=20)

def tank(ch, at):
    p = Prop(ch, 'tank', at, .55)      # roof water tank: 2.0 wide, 3.9 high
    n = 20
    p.lathe([(.955, 1.60), (.955, 3.26)], WOOD, n=24, seams=[lambda x, y, z: np.abs((np.arctan2(z, x)/(2*pi)*26) % 1-.5)*.23])
    for y in (1.78, 2.2, 2.65, 3.08): p.ring(.965, .014, STEEL, M=T(0, y, 0), n=24, m=3)
    p.lathe([(1.06, 3.22), (1.06, 3.26), (.12, 3.82), (.10, 3.90), (1e-4, 3.92)], A, n=20, cap=False); p.lathe([(1e-4, 3.20), (1.05, 3.215)], STEEL, n=20, cap=False)
    p.box((0, 1.55, 0), (1.9, .10, .14), STEEL, n=8, e=20); p.box((0, 1.55, .6), (1.9, .10, .14), STEEL, n=8, e=20); p.box((0, 1.55, -.6), (1.9, .10, .14), STEEL, n=8, e=20)
    for z in (.62, -.62): p.bar((.62, 0, z), (.62, 1.52, z), .05, STEEL, both=True, sq=True); p.bar((-.62, .1, z), (.62, 1.45, z), .018, STEEL); p.bar((-.62, 1.45, z), (.62, .1, z), .018, STEEL); p.box((.62, .03, z), (.26, .06, .26), CONC, .01, both=True, n=8)
    for s in (1,): p.bar((.62, .1, -.62), (.62, 1.45, .62), .018, STEEL, both=True)
    for x in (.16,): p.bar((x, .2, 1.02), (x, 3.3, 1.02), .018, STEEL, both=True)
    for i in range(10): p.bar((-.16, .35+.3*i, 1.02), (.16, .35+.3*i, 1.02), .012, STEEL, n=5)
    p.tube([(0, 1.6, 0), (0, .8, 0), (.0, .3, 0), (-.5, .12, -.2), (-1.1, .1, -.3)], .05, BRASS, n=8)

def hvac(ch, at):
    p = Prop(ch, 'hvac', at, .75)      # roof unit 1.3 x 1.0 x 1.4
    for z in (.5,): p.box((0, .05, z), (1.3, .10, .12), STEEL, .01, n=8); p.box((0, .05, -z), (1.3, .10, .12), STEEL, .01, n=8)
    p.rbox(1.26, .80, 1.36, .03, A, M=T(0, .50, 0), n=20, e=14, seams=[lambda x, y, z: np.where(np.abs(x) > .5, z-.1, 9), lambda x, y, z: np.where(np.abs(z) > .6, x+.15, 9)])
    for z in (.33, -.33): p.lathe([(.29, -.02), (.30, .09), (.285, .10), (.26, .06), (.25, 0), (.03, 0)], STEEL, M=T(0, .90, z), n=22, cap=False); p.cyl(.06, .06, BARE, M=T(0, .93, z), n=10)
    for z in (.33, -.33):
        for i in range(4): p.add([(-.03, .05, 0), (.05, .05, 0), (.08, .24, .02), (-.05, .24, 0)], TWO, BARE, M=T(0, .925, z) @ R('Y', i*pi/2+.3) @ R('X', pi/2))
        for a in (0, pi/2, pi/4, 3*pi/4): p.bar((.28*math.cos(a), .995, z+.28*math.sin(a)), (-.28*math.cos(a), .995, z-.28*math.sin(a)), .007, STEEL, n=4)
        p.ring(.17, .007, STEEL, M=T(0, .995, z), n=14, m=3)
    for i in range(8): p.box((.632, .22+i*.07, .38), (.02, .022, .50), STEEL, .004, both=True, n=8)

def pole(ch, at):
    p = Prop(ch, 'dish', at, .9, ground=False)      # antenna mast with dishes for roof edges, base y = 0, 3 m
    p.bar((0, 0, 0), (0, 3.0, 0), .035, STEEL, n=8); p.box((0, .03, 0), (.3, .06, .3), STEEL, .01)
    for y, d, r in ((2.0, (.8, .35, .6), .42), (1.3, (-.5, .3, .85), .30)):
        o = np.array([0, y, 0])+norm(d)*.22; p.lathe([(.02, 0), (r*.55, r*.10), (r, r*.34), (r*1.01, r*.37), (r*.96, r*.37), (r*.5, r*.13), (.02, .03)], A, M=frame(o, d), n=16, cap=False); p.bar(o, o+norm(d)*r*.95, .010, STEEL, n=5); p.cyl(.03, .08, B, M=frame(o+norm(d)*r*.95, d), n=8); p.bar((0, y, 0), o, .025, STEEL)
    for i in range(6): p.bar((-.45+.02*i, 2.45+.09*i, 0), (.45-.02*i, 2.45+.09*i, 0), .008, BARE, n=5)

def door(ch, at):
    p = Prop(ch, 'door', at, .8, ground=False)      # service door in a wall (z = 0): 1.2 wide, 2.5 high, step
    p.box((0, .07, .22), (1.6, .14, .5), CONC, .02, n=8, e=20); p.rbox(1.0, 2.12, .05, .01, A, M=T(0, 1.20, .03), n=12, e=20, tag='door', seams=[lambda x, y, z: np.abs(np.abs(y-.35)-.42), lambda x, y, z: np.where(np.abs(y-.35) < .42, np.abs(x)-.34, 9), lambda x, y, z: np.where(y < -.2, np.abs(y+.62)-.28, 9)])
    for x in (.56,): p.box((x, 1.22, .06), (.12, 2.20, .14), STEEL, .01, both=True, n=8, e=20)
    p.box((0, 2.36, .06), (1.24, .12, .14), STEEL, .01, n=8, e=20); p.loft([(0, 1.5, .5, 12, 0, .25), (.035, 1.5, .5, 12, 0, .25)], A, M=T(0, 2.52, 0) @ R('X', .18), n=12)
    p.rbox(.035, .22, .05, .012, BARE, M=T(.38, 1.18, .08), n=8); p.rbox(.16, .22, .07, .02, STEEL, M=T(.86, 1.35, .035), n=10); p.rbox(.30, .10, .10, .02, STEEL, M=T(0, 2.72, .06), n=10); p.rbox(.24, .06, .03, .01, EYE, M=T(0, 2.69, .115), n=8)

def bug(ch, at):
    p = Prop(ch, 'bocek', at, 1.5, ground=False)      # rust beetle of the greenhouse: 1.2 wide with its legs, 0.55 high, front +Z
    el = p.loft([(-.50, .20, .12, 2.4, 0, .28), (-.44, .44, .26, 2.3, 0, .29), (-.25, .64, .40, 2.3, 0, .31), (0, .70, .45, 2.3, 0, .32), (.20, .62, .40, 2.3, 0, .31), (.28, .52, .32, 2.3, 0, .30)], A, M=LONG, n=24, tag='shell', seams=[lambda x, y, z: np.where(z > .2, x, 9), lambda x, y, z: np.where(z > .2, np.abs(x)-.17-.1*y, 9), lambda x, y, z: z-.22])
    p.loft([(.24, .50, .34, 2.6, 0, .29), (.30, .54, .36, 2.6, 0, .29), (.42, .40, .28, 2.5, 0, .28), (.46, .26, .20, 2.4, 0, .27)], STEEL, M=LONG, n=18); p.loft([(.42, .22, .16, 2.4, 0, .28), (.47, .32, .24, 2.4, 0, .29), (.55, .30, .22, 2.4, 0, .29), (.61, .18, .13, 2.3, 0, .27)], A, M=LONG, n=16)
    p.ball(.058, EYE, M=T(.11, .335, .545), n=12, m=7, both=True); p.ring(.060, .014, STEEL, M=frame((.113, .336, .548), norm((.5, .25, 1))), n=12, m=4, both=True)
    p.tube([(.05, .22, .58), (.15, .20, .68), (.13, .19, .79), (.04, .18, .84)], lambda t: .030*(1-.75*t), BARE, n=6, both=True); p.tube([(.05, .38, .55), (.12, .52, .66), (.20, .56, .80)], lambda t: .010*(1-.5*t), STEEL, n=4, both=True)
    for i, z in enumerate((.22, -.06, -.32)):
        dz = (1-i)*.16; k = np.array([.50, .40, z+dz*.7]); f = np.array([.64, .0, z+dz*1.5]); p.ball(.05, STEEL, M=T(.30, .24, z), n=8, m=5, both=True); p.bar((.28, .24, z), k, .026, STEEL, both=True, sq=True); p.ball(.036, BRASS, M=T(*k), n=8, m=5, both=True); p.tube([k, (k+f)/2+np.array([.04, .02, 0]), f], lambda t: .024*(1-.7*t), BARE, n=5, sub=2, both=True)
    for x, z, h in ((.10, -.10, .14), (-.14, .05, .11), (.02, -.30, .10)): p.lathe([(.03, 0), (.018, h*.6), (1e-4, h)], GLOW, M=T(x, .50, z) @ R('Z', -x*2), n=6)

# the four weapons PAS-7 can take (src/game/weapons.js): the hand closes at the origin, the weapon hangs down -Y
def w_hammer(ch, at):
    p = Prop(ch, 'w_cekic', at, 2.2, ground=False); H = T(0, -.80, 0)
    p.lathe([(.020, .19), (.040, .18), (.042, .145), (.030, .135), (.027, .10), (.033, .095), (.033, -.095), (.027, -.10), (.027, -.52), (.040, -.53), (.044, -.60), (.050, -.68)][::-1], STEEL, n=12)
    for y in (-.06, -.03, 0, .03, .06): p.ring(.034, .006, RUB, M=T(0, y, 0), n=10, m=4)
    for y in (-.20, -.40): p.ring(.029, .007, BRASS, M=T(0, y, 0), n=10, m=4)
    M = H @ frame((0, 0, 0), X, Y)
    p.loft([(-.150, .20, .20, 6), (-.130, .235, .235, 6), (-.055, .235, .235, 6), (-.040, .19, .19, 6), (.040, .19, .19, 6), (.055, .235, .235, 6), (.130, .235, .235, 6), (.150, .20, .20, 6)], A, M=M, n=24, seams=[lambda x, y, z: np.abs(y)-.095])
    for s in (-1, 1): p.lathe([(.100, s*.145), (.108, s*.165), (.135, s*.180), (.140, s*.200), (.140, s*.236), (.126, s*.252), (1e-4, s*.256)][::s], BARE, M=M, n=20); p.ring(.112, .012, BRASS, M=M @ T(0, s*.158, 0), n=18, m=5)
    for s in (-1, 1):
        for x in (-.022, .022): p.rbox(.018, .12, .012, .004, GLOW, M=H @ T(x, 0, s*.097), n=8)
    for s in (-1, 1): p.tube([(s*.06, -.62, .03), (s*.10, -.66, .06), (s*.10, -.70, .09)], .010, RUB, n=6)
    p.lathe([(.05, -.90), (.045, -.935), (1e-4, -.95)][::-1], STEEL, n=12)
def w_blade(ch, at):
    p = Prop(ch, 'w_kilic', at, 2.2, ground=False)
    p.lathe([(1e-4, .135), (.022, .125), (.026, .10), (.017, .09), (.018, -.05), (.024, -.06)][::-1], STEEL, n=10)
    for i in range(6): p.ring(.019, .005, RUB, M=T(0, .07-.022*i, 0) @ R('X', .25), n=8, m=4)
    p.loft([(-.088, .05, .030, 3), (-.078, .17, .042, 3), (-.066, .19, .044, 3), (-.055, .05, .030, 3)], A, n=16); p.ball(.016, BRASS, M=T(-.092, -.07, 0), n=8, m=5); p.ball(.016, BRASS, M=T(.092, -.07, 0), n=8, m=5)
    # single-edged, clipped point, a saw-toothed heel, hollow fuller that glows
    o = [(-.030, -.085), (-.032, -.20), (-.040, -.215), (-.032, -.235), (-.040, -.25), (-.032, -.27), (-.034, -.80), (.000, -.93), (.034, -.985), (.046, -.80), (.040, -.30), (.032, -.085)]
    v = [(x, y, 0) for x, y in o]; n = len(o); mid = [(.000, -.085+i*-.075, 0) for i in range(12)]
    for sz in (1, -1):
        rim = [(x, y, 0) for x, y in o]; c = [(x*.35+.004, max(y, -.90), sz*.0085) for x, y in o]; f = [(i, (i+1) % n, n+(i+1) % n, n+i) for i in range(n)]+[tuple(range(n, 2*n))]
        p.add(rim+c, [q if sz > 0 else q[::-1] for q in f], BARE)
        p.rbox(.007, .56, .004, .001, EYE, M=T(.005, -.44, sz*.009), n=8)
def w_shield(ch, at):
    p = Prop(ch, 'w_kalkan', at, 1.8, ground=False); hexa = lambda r, k=1.12: [(r*math.sin(a)*(1), r*k*math.cos(a)) for a in np.arange(6)*pi/3]
    p.plate(hexa(.33), .030, A, M=T(0, 0, .005), chip=1.2); p.plate(hexa(.25), .020, A, M=T(0, 0, .028), chip=1.2)
    q = [np.array([x, y, .018]) for x, y in hexa(.335)]
    for i in range(6): p.bar(q[i], q[(i+1) % 6], .017, STEEL, sq=True); p.cyl(.028, .05, BRASS, M=frame(q[i], Z, Y), n=8); p.bar(q[i]*.34+np.array([0, 0, .03]), q[i]*.96+np.array([0, 0, .012]), .011, STEEL, sq=True)
    p.lathe([(.125, .030), (.130, .045), (.110, .062), (.085, .066)], STEEL, M=frame((0, 0, 0), Z, Y), n=18, cap=False); p.lathe([(.085, .050), (.06, .070), (1e-4, .082)], GLOW, M=frame((0, 0, 0), Z, Y), n=16, cap=False)
    p.tube([(-.10, 0, -.01), (-.09, 0, -.05), (.09, 0, -.05), (.10, 0, -.01)], .014, RUB, n=6)
def w_cannon(ch, at):
    p = Prop(ch, 'w_top', at, 2.0, ground=False); M = T(0, 0, .02)
    p.lathe([(.060, .135), (.098, .125), (.108, .10), (.108, .03), (.096, .015), (.096, -.09), (.112, -.10), (.116, -.16), (.104, -.175), (.092, -.30), (.100, -.31), (.118, -.37), (.120, -.405), (.104, -.42), (.088, -.41), (.082, -.33)][::-1], A, M=M, n=22, seams=[lambda x, y, z: np.where(y > 0, x, 9)])
    p.ring(.114, .011, BRASS, M=M @ T(0, -.13, 0), n=20, m=5); p.ring(.111, .010, STEEL, M=M @ T(0, -.345, 0), n=20, m=5); p.lathe([(.084, -.345), (.05, -.335), (1e-4, -.33)][::-1], EYE, M=M, n=16, cap=False)
    for i in range(4): a = i*pi/2+.4; k = M @ R('Y', a); p.rbox(.018, .12, .022, .005, STEEL, M=k @ T(0, -.235, .100), n=8); p.rbox(.022, .07, .008, .003, GLOW, M=k @ T(0, -.05, .099), n=8)
    p.cyl(.030, .15, STEEL, M=M @ frame((0, -.06, .125), Y), n=12); p.tube([(.02, .0, .145), (.06, .05, .13), (.085, .09, .09)], .010, RUB, n=6); p.rbox(.05, .05, .03, .008, STEEL, M=M @ T(0, .07, .115), n=8)

def props():
    ch = Char('props', seed=5, lod=.72, size=2.4, rust=.20, wear=.36, stains=.5, dirt=.6, paint=(.86, .86, .85), accent=(.74, .70, .58), steel=(.25, .26, .285), tintable=True, seamw=1.5); ch.bone('root', None, (0, 0, 0))
    g = iter([(x*11.0, z*11.0) for z in range(5) for x in range(6)])
    for f in (car, van, dumpster, barrel, crate, cone, barrier, vending, ac): f(ch, next(g))
    bags(ch, next(g), 'bag1', 3); bags(ch, next(g), 'bag2', 8)
    for f in (lamp, cabinet, bench, hydrant, boat, container, balcony, escape, awning, tank, hvac, pole, door, bug, w_hammer, w_blade, w_shield, w_cannon): f(ch, next(g))
    return ch
