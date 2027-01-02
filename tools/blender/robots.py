"""The cast. Every robot is modelled around its own silhouette; nothing here is traced from another game."""
import math
import numpy as np
from kit import *
from rig import humanoid
X, Y, Z = (1, 0, 0), (0, 1, 0), (0, 0, 1)
pi = math.pi

def circ(x0, y0, r): return lambda x, y, z: np.where(z > 0, np.hypot(x-x0, y-y0)-r, 9)
def eye(ch, bone, o, d, r, lid=None, n=26, rim=1.28, deep=0.5, hood=0.0):
    """goggle + glowing iris + (optionally) a moving upper eyelid; o centre, d looking direction"""
    F = frame(o, d, (0, 1, 0))
    ch.lathe([(r*rim*0.94, -r*0.9), (r*rim*1.02, -r*0.5), (r*rim*1.02, r*(0.12+hood)), (r*rim*0.95, r*(0.24+hood)), (r*1.06, r*(0.24+hood)), (r*1.0, r*0.12), (r*0.98, -r*deep)], bone, STEEL, F, n=n, cap=False, chip=1.2)
    ch.ring(r*rim*1.0, r*0.055, bone, BARE, F @ T(0, r*0.02, 0), n=n, m=6)
    k = sum(b['name'].startswith('eye') for b in ch.bones); e = f'eye{k}'; fx = norm(np.cross(Y, d)); m = np.stack([fx, np.cross(norm(d), fx), norm(d)], 1); q = Matrix(m.tolist()).to_quaternion()
    ch.bone(e, bone, o, (q.x, q.y, q.z, q.w))                     # the game hangs the glow on it and scales it to blink
    ch.lathe([(r*0.99, -r*0.14), (r*0.62, -r*0.02), (r*0.3, r*0.03), (1e-4, r*0.045)], e, EYE, F, n=20, cap=False)
    if lid:
        ch.bone(lid, bone, np.array(o, float)-norm(d)*r*0.35)
        # quarter shell around the eye, hinged on the left-right axis; rest pose = open (tucked up)
        L = frame(np.array(o, float)-norm(d)*r*0.35, X, d)
        prof = [(r*1.0*math.cos(a), r*1.0*math.sin(a)) for a in np.linspace(-1.25, 1.25, 9)]
        ch.lathe(prof, lid, A, L, n=24, arc=(pi*0.5-1.02+0.0, pi*0.5+1.02)) if False else None
        v, f = [], []; m, k = 9, 7
        for i in range(k):
            el = math.radians(36+i*(78/(k-1)))           # from just above the gaze up over the top
            for j in range(m):
                az = (j/(m-1)-0.5)*math.radians(172); rr = r*1.01
                x = math.sin(az)*rr; rad = math.cos(az)*rr; v.append((x, math.sin(el)*rad, math.cos(el)*rad))
        for i in range(k-1):
            for j in range(m-1): f.append((i*m+j, i*m+j+1, (i+1)*m+j+1, (i+1)*m+j))
        fx = norm(np.cross(Y, d)); W = np.eye(4); W[:3, 0] = fx; W[:3, 2] = norm(d); W[:3, 1] = np.cross(norm(d), fx); W[:3, 3] = np.array(o, float)-norm(d)*r*0.35
        ch.add(v, f, lid, A, W, chip=0.6)

def hand(ch, s=1, size=1.0, mat=A, claw=False, n=3, curl=True):
    """palm + jointed fingers on hand.l / fing.l / ftip.l (T-pose: fingers along +X, palm down); mirrored to the right"""
    w = ch.bpos('hand.l'); k = size; H = frame(w, X, Y)           # local y along the fingers, z up (back of the hand)
    for sd, sg in (('.l', 1), ('.r', -1)):
        f0 = np.array([w[0]*sg, w[1], w[2]])
        ch.bone('fing'+sd, 'hand'+sd, f0+np.array([sg*.052*k, -.002*k, 0])); ch.bone('ftip'+sd, 'fing'+sd, f0+np.array([sg*.088*k, -.004*k, 0]))
        ch.bone('thumb'+sd, 'hand'+sd, f0+np.array([sg*.012*k, -.012*k, .03*k]))
    ch.cyl(.021*k, .03*k, 'wrist.l', STEEL, frame(ch.bpos('wrist.l')+np.array([.012*k, 0, 0]), X), n=12, mirror=True)
    ch.loft([(-.012*k, .05*k, .030*k, 4), (.0, .066*k, .040*k, 4), (.035*k, .074*k, .038*k, 4), (.052*k, .068*k, .028*k, 4)], 'hand.l', STEEL, H, n=14, mirror=True)
    ch.rbox(.066*k, .046*k, .014*k, .006*k, 'hand.l', mat, H @ T(0, .022*k, .020*k), n=12, e=5, mirror=True, chip=1.4)
    for i in range(n):
        z = (i-(n-1)/2)*.0235*k*(3/n); Fk = frame(w+np.array([.052*k, -.002*k, -z]), X, Y)
        ch.cyl(.0105*k, .019*k, 'fing.l', BARE, Fk @ R('Z', pi/2), n=10, mirror=True)
        ch.loft([(.0, .016*k, .019*k, 4), (.018*k, .0175*k, .022*k, 4), (.034*k, .015*k, .018*k, 4)], 'fing.l', STEEL, Fk, n=8, mirror=True)
        G = frame(w+np.array([.088*k, -.004*k, -z]), X, Y); ch.cyl(.0088*k, .017*k, 'ftip.l', BARE, G @ R('Z', pi/2), n=8, mirror=True)
        if claw: ch.loft([(0, .015*k, .017*k, 3), (.03*k, .012*k, .014*k, 3, 0, .002*k), (.085*k, .002*k, .002*k, 2, 0, -.014*k)], 'ftip.l', BARE, G, n=8, mirror=True)
        else: ch.loft([(.0, .0145*k, .017*k, 4), (.016*k, .0155*k, .019*k, 4), (.030*k, .012*k, .013*k, 3), (.034*k, .006*k, .007*k, 2)], 'ftip.l', mat if i % 2 == 0 else STEEL, G, n=8, mirror=True)
    Th = frame(w+np.array([.012*k, -.012*k, .030*k]), norm((.72, -.15, .62)), Y)
    ch.ball(.012*k, 'thumb.l', BARE, Th, n=8, m=6, mirror=True)
    ch.loft([(.0, .016*k, .018*k, 4), (.022*k, .018*k, .021*k, 4), (.040*k, .015*k, .017*k, 3), (.052*k, .006*k, .007*k, 2)], 'thumb.l', STEEL, Th, n=8, mirror=True)

def pas7():
    ch = Char('pas7', seed=1, lod=.8, rust=.34, wear=.50, stains=.55, paint=(.70, .69, .645), accent=(.78, .37, .13)); humanoid(ch)
    b = ch.bpos
    # ---- pelvis
    ch.loft([(-.055, .10, .10, 3), (-.045, .15, .135, 3.2), (.0, .20, .165, 3.4), (.05, .215, .17, 3.4), (.075, .18, .15, 3), (.082, .12, .11, 3)], 'hips', A, T(*b('hips')), n=24, seams=[lambda x, y, z: y-.028, lambda x, y, z: np.where(y < .028, np.abs(x)-.045, 9)])
    ch.rbox(.07, .07, .03, .01, 'hips', B, T(0, .51, .078) @ R('X', .12), n=14, e=5)
    for z in (-.018, .018): ch.bolt(.007, 'hips', T(z, .53, .092) @ R('X', pi/2+.12))
    # ---- waist: rubber bellows between two steel plates, side pistons
    ch.lathe([(.060, -.02)]+[(.066 if i % 2 else .054, i*.0125) for i in range(9)]+[(.06, .115)], 'spine', RUB, T(0, .575, 0), n=20)
    for sg in (1,):
        ch.cyl(.012, .09, 'spine', STEEL, frame((.078, .625, .012), norm((.12, 1, .05))), n=10, mirror=True); ch.cyl(.007, .12, 'spine', BARE, frame((.08, .65, .012), norm((.12, 1, .05))), n=8, mirror=True)
    # ---- chest: barrel with a hatch
    C0 = T(0, .76, 0)
    ch.loft([(-.085, .16, .14, 3), (-.078, .215, .19, 3), (-.05, .275, .235, 3.1), (.01, .325, .268, 3.1), (.075, .352, .285, 3), (.13, .345, .278, 2.8), (.175, .30, .24, 2.6), (.20, .22, .19, 2.4), (.208, .14, .14, 2.2)], 'chest', A, C0, n=32, tag='chest',
            seams=[lambda x, y, z: y+.028, lambda x, y, z: np.where(y > -.028, np.abs(x)-.118, 9), lambda x, y, z: np.where(np.abs(x) > .118, y-.105, 9)])
    ch.plate([(-.082, -.052), (.082, -.052), (.094, -.036), (.094, .050), (.072, .072), (-.072, .072), (-.094, .050), (-.094, -.036)], .016, 'chest', A, T(0, .775, .129) @ R('X', .035), bulge=.006, tag='hatch', seams=[lambda x, y, z: np.where(y < .03, np.hypot(x-.048, y+.01)-.026, 9)])
    ch.bolts([(-.080, -.036, .012), (.080, -.036, .012), (.080, .046, .012), (-.080, .046, .012)], .0062, 'chest', T(0, .775, .131) @ R('X', .035))
    ch.disc(.022, .016, 'chest', T(.048, .767, .149) @ R('X', pi/2+.035), mats=(STEEL, BARE, STEEL), n=16)
    for i in range(3): ch.rbox(.05, .006, .008, .002, 'chest', STEEL, T(-.040, .752+i*.013, .150) @ R('X', .035), n=8)
    ch.rbox(.052, .018, .012, .004, 'chest', STEEL, T(-.040, .815, .149) @ R('X', .035), n=10); ch.rbox(.040, .009, .006, .002, 'chest', GLOW, T(-.040, .815, .156) @ R('X', .035), n=8)
    ch.decals.append(dict(tag='hatch', M=T(.040, .815, .12), w=.056, h=.022, img=text_decal('PAS-7'), col=(.17, .17, .18)))
    ch.loft([(0, .345, .276, 2.9), (.018, .342, .274, 2.9)], 'chest', B, C0 @ T(0, .112, 0) @ S(1.012), n=32, seams=[lambda x, y, z: np.abs(x)-.05])
    # collar, neck
    ch.ring(.072, .014, 'chest', STEEL, T(0, .968, 0), n=24, m=8); ch.lathe([(.046, .94), (.046, .955), (.038, .965), (.046, .975), (.046, .99), (.038, 1.0), (.046, 1.01), (.046, 1.03), (.04, 1.04)], 'chest', RUB, n=16)
    for a in (.7, 2.4, 3.9, 5.5): ch.tube([(.062*math.cos(a), .955, .062*math.sin(a)), (.07*math.cos(a), .995, .07*math.sin(a)), (.05*math.cos(a), 1.045, .05*math.sin(a))], .0075, 'chest', BRASS if a < 1 else STEEL, n=6, sub=3)
    # ---- backpack with the battery gauge
    ch.loft([(-.10, .15, .05, 4), (-.092, .195, .085, 4), (-.03, .225, .105, 4), (.06, .225, .105, 4), (.095, .19, .085, 4), (.102, .14, .05, 4)], 'chest', A, T(0, .775, -.155), n=24, tag='pack', seams=[lambda x, y, z: np.abs(x)-.066, lambda x, y, z: np.where(np.abs(x) > .066, y-.02, 9)])
    ch.rbox(.072, .150, .024, .008, 'chest', STEEL, T(0, .775, -.208), n=14)
    ch.bone('batt', 'chest', (0, .775-.055, -.222)); ch.rbox(.040, .110, .008, .003, 'batt', BATT, T(0, .775, -.2215), n=10)
    for i in range(4): ch.rbox(.052, .006, .012, .002, 'chest', STEEL, T(0, .775-.055+.11*i/3, -.2225), n=8)
    for sg in (1,):
        ch.cyl(.020, .15, 'chest', STEEL, T(.092, .80, -.205), n=14, mirror=True); ch.cyl(.0235, .022, 'chest', BRASS, T(.092, .868, -.205), n=14, mirror=True); ch.cyl(.015, .03, 'chest', RUB, T(.092, .888, -.205), n=12, mirror=True)
        ch.tube([(.088, .73, -.2), (.13, .69, -.15), (.115, .665, -.07), (.07, .655, -.03)], .010, 'chest', RUB, n=7, mirror=True)
    # ---- shoulders and arms (T-pose along +X)
    sh = b('upperarm.l'); el = b('lowerarm.l'); wr = b('wrist.l'); AF = frame(sh, X, Z)
    ch.cyl(.045, .07, 'chest', STEEL, frame((.172, sh[1], 0), X), n=18, mirror=True)
    ch.ball(.052, 'upperarm.l', STEEL, AF, n=18, m=12, mirror=True)
    ch.disc(.064, .034, 'upperarm.l', frame(sh+np.array([.004, .030, 0]), Y), mirror=True, n=24)                       # faces outwards once the arm hangs
    ch.lathe([(.060, -.03), (.066, -.02), (.066, .02), (.055, .034)], 'upperarm.l', A, frame(sh+np.array([.004, .008, 0]), Y), n=24, mirror=True)
    ch.cyl(.030, .15, 'upperarm.l', STEEL, AF @ T(0, .095, 0), n=14, mirror=True)
    ch.loft([(.052, .060, .062, 2.6), (.058, .074, .076, 2.8), (.10, .078, .080, 3), (.140, .070, .072, 2.8), (.146, .058, .06, 2.6)], 'upperarm.l', A, AF, n=18, mirror=True, seams=[lambda x, y, z: y-.122])
    ch.disc(.043, .026, 'lowerarm.l', frame(el+np.array([0, .024, 0]), Y), mirror=True, n=20); ch.disc(.043, .026, 'lowerarm.l', frame(el+np.array([0, -.024, 0]), (0, -1, 0)), mirror=True, n=20)
    ch.cyl(.036, .05, 'lowerarm.l', STEEL, frame(el, Y), n=16, mirror=True)
    EF = frame(el, X, Z)
    ch.loft([(.030, .050, .056, 2.6), (.040, .070, .078, 2.8), (.075, .088, .098, 2.9), (.125, .100, .108, 2.9), (.160, .096, .104, 2.9), (.170, .080, .088, 2.8)], 'lowerarm.l', A, EF, n=22, mirror=True, tag='fore', seams=[lambda x, y, z: y-.060, lambda x, y, z: np.where(y > .06, np.abs(z)-.022, 9)])
    ch.loft([(.136, .104, .112, 2.9), (.156, .102, .110, 2.9)], 'lowerarm.l', B, EF, n=22, mirror=True)
    ch.cyl(.036, .02, 'lowerarm.l', STEEL, EF @ T(0, .172, 0), n=18, mirror=True)
    ch.tube([el+np.array([.03, -.034, -.02]), el+np.array([.09, -.062, -.012]), el+np.array([.16, -.05, -.005]), wr+np.array([.006, -.018, 0])], .0065, 'lowerarm.l', RUB, n=6, mirror=True)
    hand(ch, size=1.12)
    # ---- legs
    hp, kn, an, to = b('upperleg.l'), b('lowerleg.l'), b('foot.l'), b('toes.l'); dn = norm(kn-hp); LF = frame(hp, dn, Z); ds = norm(an-kn); SF = frame(kn, ds, Z)
    ch.ball(.050, 'upperleg.l', STEEL, T(*hp), n=18, m=12, mirror=True)
    ch.disc(.058, .030, 'upperleg.l', frame(hp+np.array([.038, 0, 0]), X), mirror=True, n=24)
    ch.cyl(.034, .18, 'upperleg.l', STEEL, LF @ T(0, .12, 0), n=14, mirror=True)
    ch.loft([(.050, .074, .084, 2.6), (.060, .092, .106, 2.8), (.10, .096, .112, 3), (.165, .084, .098, 2.9), (.190, .074, .084, 2.8), (.196, .060, .068, 2.6)], 'upperleg.l', A, LF, n=22, mirror=True, seams=[lambda x, y, z: y-.150, lambda x, y, z: np.where((z > 0) & (y < .15), np.abs(x)-.028, 9)])
    for sg in (1, -1): ch.disc(.047, .026, 'lowerleg.l', frame(kn+np.array([sg*.032, 0, .002]), (sg, 0, 0)), mirror=True, n=22)
    ch.cyl(.038, .07, 'lowerleg.l', STEEL, frame(kn, X), n=18, mirror=True)
    ch.loft([(-.040, .040, .020, 2.6), (-.032, .060, .034, 2.8), (.005, .068, .046, 2.8), (.034, .058, .034, 2.8), (.042, .038, .02, 2.6)], 'lowerleg.l', B, SF @ T(0, 0, .036), n=18, mirror=True)
    ch.cyl(.030, .16, 'lowerleg.l', STEEL, SF @ T(0, .11, 0), n=14, mirror=True)
    ch.loft([(.046, .066, .074, 2.6), (.056, .086, .100, 2.8), (.10, .100, .120, 2.9, 0, -.004), (.160, .112, .132, 3, 0, -.004), (.188, .112, .130, 3), (.200, .092, .108, 2.8)], 'lowerleg.l', A, SF, n=24, mirror=True, seams=[lambda x, y, z: y-.150, lambda x, y, z: np.where((z > 0) & (y < .15), np.abs(x)-.030, 9), lambda x, y, z: np.where((z < 0) & (y < .15), x, 9)])
    ch.bolts([(-.040, 0, .060), (.040, 0, .060)], .0055, 'lowerleg.l', SF @ T(0, .170, 0), mirror=True)
    ch.ball(.040, 'foot.l', STEEL, T(*(an+np.array([0, .004, 0]))), n=16, m=10, mirror=True); ch.disc(.030, .018, 'foot.l', frame(an+np.array([.044, .0, 0]), X), mirror=True, n=16)
    Q = lambda z: frame((an[0], 0, z), Z, Y)    # loft along +Z, width = X, depth = Y
    tz = to[2]
    ch.loft([(-.082, .060, .040, 3.4, 0, .050), (-.074, .088, .066, 3.6, 0, .050), (-.03, .108, .084, 3.6, 0, .056), (.02, .116, .086, 3.6, 0, .056), (tz-.012, .120, .070, 3.6, 0, .049), (tz-.004, .110, .060, 3.4, 0, .047)], 'foot.l', A, Q(an[2]*0), n=22, mirror=True, seams=[lambda x, y, z: y-.012, lambda x, y, z: np.where(y < .012, z-.060, 9)])
    ch.loft([(tz, .108, .056, 3.4, 0, .046), (tz+.008, .122, .068, 3.6, 0, .048), (tz+.045, .122, .062, 3.4, 0, .045), (tz+.072, .104, .046, 3.2, 0, .038), (tz+.084, .072, .028, 3, 0, .032)], 'toes.l', A, Q(0), n=22, mirror=True, seams=[lambda x, y, z: y-(tz+.046)])
    ch.loft([(-.088, .080, .018, 5, 0, .0095), (-.08, .108, .019, 5, 0, .0095), (tz-.004, .130, .019, 5, 0, .0095)], 'foot.l', RUB, Q(0), n=18, mirror=True)
    ch.loft([(tz, .130, .019, 5, 0, .0095), (tz+.05, .130, .019, 5, 0, .0095), (tz+.088, .090, .018, 4, 0, .0105), (tz+.094, .06, .014, 4, 0, .012)], 'toes.l', RUB, Q(0), n=18, mirror=True)
    # ---- head: a big dented dome over a small jaw
    hd = b('head'); K = T(*hd)
    smile = lambda x, y, z: np.where((z > 0) & (np.abs(x) < .070), (y-(.078+2.1*x*x))*.9, 9)
    brow = lambda x, y, z: np.where(z < .10, y-.285+.10*np.clip(z, -.2, .2), 9)
    ch.loft([(.022, .12, .13, 2.3, 0, .03), (.030, .18, .20, 2.4, 0, .030), (.056, .245, .275, 2.4, 0, .026), (.098, .315, .345, 2.3, 0, .018), (.150, .378, .400, 2.2, 0, .008), (.215, .428, .440, 2.1, 0, 0), (.285, .448, .456, 2.05, 0, -.006), (.345, .428, .438, 2, 0, -.010), (.395, .368, .378, 2, 0, -.012), (.432, .272, .282, 2, 0, -.014), (.452, .160, .166, 2, 0, -.015), (.459, .05, .05, 2, 0, -.015)], 'head', A, K, n=40, tag='skull',
            seams=[smile, brow, lambda x, y, z: np.where((y > .285-.10*np.clip(z, -.2, .2)), np.abs(x)-.062, 9), lambda x, y, z: np.where((z < 0) & (y < .285), np.abs(x)-.085, 9), lambda x, y, z: np.where((z > .06) & (np.abs(x) < .062), y-.372, 9)])
    ch.bolts([(-.052, .0, 0), (.052, 0, 0)], .006, 'head', K @ T(0, .052, .153) @ R('X', .55))
    for a in (-.8, 0, .8): ch.bolt(.006, 'head', K @ T(.16*math.sin(a), .40, -.01-.15*math.cos(a)) @ R('X', -.8))
    for ex in (.098, -.098): eye(ch, 'head', hd+np.array([ex, .186, .212]), norm((ex*2.9, .02, 1)), .064, lid='lid.l' if ex > 0 else 'lid.r', n=28, hood=.10)
    EM = frame(hd+np.array([.204, .212, -.012]), norm((1, .04, 0)))
    ch.disc(.084, .042, 'head', EM, mirror=True, n=30, mats=(A, STEEL, STEEL)); ch.ring(.064, .006, 'head', BARE, EM @ T(0, .013, 0), n=26, m=6, mirror=True)
    ch.cyl(.05, .05, 'head', STEEL, EM @ T(0, -.02, 0), n=20, mirror=True); ch.disc(.034, .030, 'head', EM @ T(0, .012, 0), mirror=True, n=18, mats=(B, STEEL, BARE))
    # antenna on a spring bone
    an0 = hd+np.array([-.226, .29, -.02]); ch.bone('ant', 'head', an0); ch.cyl(.012, .03, 'head', STEEL, T(*an0), n=10); ch.lathe([(.0075, 0), (.0055, .05), (.0035, .15)], 'ant', BARE, T(*an0), n=8); ch.ball(.0115, 'ant', GLOW, T(*(an0+np.array([0, .157, 0]))), n=10, m=8)
    return ch


# ================================================================ shared limbs for the grown-up robots
def mate(f): return lambda *a: f(*a)
def std_arm(ch, w=1.0, fore=1.0, sh_r=.07, mats=(A, B), up=(1, 1), cuff=True, pad=0.0, hand_size=1.0, claw=False, hands=True, mirror=True, seams=True):
    """upper arm core + sleeve, hinge, armoured forearm. w scales thickness, lengths come from the skeleton"""
    b = ch.bpos; s0, e0, r0 = b('upperarm.l'), b('lowerarm.l'), b('wrist.l'); U = np.linalg.norm(e0-s0); L = np.linalg.norm(r0-e0); AF = frame(s0, e0-s0, Z); EF = frame(e0, r0-e0, Z); a, c = mats; k = dict(mirror=mirror)
    ch.ball(sh_r*.82, 'upperarm.l', STEEL, AF, n=16, m=10, **k); ch.disc(sh_r, sh_r*.55, 'upperarm.l', frame(s0+np.array([.004, sh_r*.48, 0]), Y), n=22, **k)
    ch.lathe([(sh_r*.94, -sh_r*.45), (sh_r*1.03, -sh_r*.3), (sh_r*1.03, sh_r*.3), (sh_r*.86, sh_r*.52)], 'upperarm.l', a, frame(s0+np.array([.004, sh_r*.12, 0]), Y), n=22, **k)
    ch.cyl(.030*w, U*.9, 'upperarm.l', STEEL, AF @ T(0, U*.5, 0), n=12, **k)
    ch.loft([(U*.27, .060*w, .064*w, 2.8), (U*.30, .078*w, .084*w, 3), (U*.55, .084*w, .090*w, 3.2), (U*.76, .074*w, .078*w, 3), (U*.79, .060*w, .062*w, 2.8)], 'upperarm.l', a, AF, n=18, seams=[lambda x, y, z: y-U*.68] if seams else [], **k)
    j = .043*w
    for sg in (1, -1): ch.disc(j, j*.6, 'lowerarm.l', frame(e0+np.array([0, sg*j*.56, 0]), (0, sg, 0)), n=18, **k)
    ch.cyl(j*.84, j*1.2, 'lowerarm.l', STEEL, frame(e0, Y), n=14, **k)
    f = w*fore
    ch.loft([(L*.15, .052*f, .058*f, 2.8), (L*.20, .074*f, .084*f, 3), (L*.42, .094*f, .106*f, 3.1), (L*.72, .104*f, .114*f, 3.1), (L*.90, .096*f, .104*f, 3), (L*.95, .078*f, .086*f, 2.8)], 'lowerarm.l', a, EF, n=20, tag='fore', seams=[lambda x, y, z: y-L*.34, lambda x, y, z: np.where(y > L*.34, np.abs(z)-.024*f, 9)] if seams else [], **k)
    if cuff: ch.loft([(L*.76, .108*f, .118*f, 3.1), (L*.87, .104*f, .113*f, 3)], 'lowerarm.l', c, EF, n=20, **k)
    ch.cyl(.036*f, L*.12, 'lowerarm.l', STEEL, EF @ T(0, L*.97, 0), n=14, **k)
    ch.tube([e0+np.array([.02, -.034*w, -.02*w]), e0+np.array([L*.45, -.066*f, -.012]), e0+np.array([L*.85, -.055*f, -.005]), r0+np.array([.004, -.018*w, 0])], .007*w, 'lowerarm.l', RUB, n=6, **k)
    if pad: ch.loft([(-.02*pad, .15*pad, .17*pad, 3.2), (.0, .20*pad, .23*pad, 3.4), (.05*pad, .19*pad, .22*pad, 3), (.085*pad, .13*pad, .15*pad, 2.6), (.1*pad, .05*pad, .06*pad, 2.2)], 'upperarm.l', a, frame(s0+np.array([.02*pad, sh_r*.72, 0]), norm((-.22, 1, 0))), n=22, seams=[lambda x, y, z: y-.012*pad], tag='pad', **k)
    if hands: hand(ch, size=hand_size, claw=claw, mat=a)

def std_leg(ch, w=1.0, shin=1.0, foot=(.116, .17, .086), mats=(A, B), knee=True, hip_r=.06, seams=True):
    b = ch.bpos; hp, kn, an, to = b('upperleg.l'), b('lowerleg.l'), b('foot.l'), b('toes.l'); U = np.linalg.norm(kn-hp); L = np.linalg.norm(an-kn); LF = frame(hp, kn-hp, Z); SF = frame(kn, an-kn, Z); a, c = mats; k = dict(mirror=True)
    ch.ball(hip_r*.85, 'upperleg.l', STEEL, T(*hp), n=16, m=10, **k); ch.disc(hip_r, hip_r*.5, 'upperleg.l', frame(hp+np.array([hip_r*.66, 0, 0]), X), n=22, **k)
    ch.cyl(.034*w, U*.86, 'upperleg.l', STEEL, LF @ T(0, U*.5, 0), n=12, **k)
    ch.loft([(U*.21, .076*w, .088*w, 2.8), (U*.25, .098*w, .114*w, 3), (U*.45, .104*w, .124*w, 3.2), (U*.72, .090*w, .106*w, 3), (U*.82, .078*w, .088*w, 2.9), (U*.84, .062*w, .07*w, 2.8)], 'upperleg.l', a, LF, n=20, seams=[lambda x, y, z: y-U*.64, lambda x, y, z: np.where((z > 0) & (y < U*.64), np.abs(x)-.030*w, 9)] if seams else [], **k)
    for sg in (1, -1): ch.disc(.046*w, .026*w, 'lowerleg.l', frame(kn+np.array([sg*.034*w, 0, .002]), (sg, 0, 0)), n=18, **k)
    ch.cyl(.038*w, .07*w, 'lowerleg.l', STEEL, frame(kn, X), n=16, **k)
    if knee: ch.loft([(-.046*w, .040*w, .020*w, 2.8), (-.034*w, .066*w, .036*w, 3), (.005*w, .074*w, .05*w, 3), (.038*w, .062*w, .036*w, 3), (.05*w, .038*w, .02*w, 2.8)], 'lowerleg.l', c, SF @ T(0, 0, .038*w), n=16, **k)
    ch.cyl(.030*w, L, 'lowerleg.l', STEEL, SF @ T(0, L*.5, 0), n=12, **k); q = w*shin
    ch.loft([(L*.20, .066*q, .076*q, 2.8), (L*.25, .088*q, .106*q, 3), (L*.45, .104*q, .128*q, 3.1, 0, -.006*q), (L*.72, .110*q, .132*q, 3.2, 0, -.004*q), (L*.84, .108*q, .128*q, 3.1), (L*.88, .088*q, .104*q, 2.9)], 'lowerleg.l', a, SF, n=20, seams=[lambda x, y, z: y-L*.66, lambda x, y, z: np.where((z > 0) & (y < L*.66), np.abs(x)-.032*q, 9)] if seams else [], **k)
    ch.ball(.040*w, 'foot.l', STEEL, T(*an), n=14, m=8, **k); ch.disc(.03*w, .018*w, 'foot.l', frame(an+np.array([.042*w, 0, 0]), X), n=14, **k)
    W, LN, HH = foot; tz = to[2]; ah = an[1]-HH*.5
    ch.loft([(HH*.5, W*.34, LN*.30, 3), (HH*1.0, W*.30, LN*.26, 3), (an[1]+.012*w, .040*w, .052*w, 2.8)], 'foot.l', a, T(an[0], 0, an[2]-LN*.04), n=14, **k)
    for sg in (1, -1): ch.cyl(.010*w, ah*.9, 'foot.l', BARE, T(an[0]+sg*.030*w, an[1]-ah*.35, an[2]-.030*w) @ R('X', -.25), n=8, **k)
    Q = frame((an[0], 0, 0), Z, Y); hz = an[2]-LN*.48; m = .5*HH
    ch.loft([(hz, W*.55, HH*.45, 3.4, 0, .008+m*.9), (hz+.01, W*.78, HH*.76, 3.6, 0, .008+m), (an[2]-.01, W*.94, HH*.96, 3.6, 0, .008+m), (an[2]+LN*.25, W, HH*.94, 3.6, 0, .006+m), (tz-.006, W*1.02, HH*.74, 3.6, 0, .006+m*.84), (tz-.002, W*.94, HH*.64, 3.4, 0, .006+m*.8)], 'foot.l', a, Q, n=18, seams=[lambda x, y, z: y-an[2]-LN*.2] if seams else [], **k)
    tl = LN*.52
    ch.loft([(tz, W*.92, HH*.58, 3.4, 0, .006+m*.78), (tz+.006, W*1.05, HH*.72, 3.6, 0, .006+m*.82), (tz+tl*.55, W*1.04, HH*.64, 3.4, 0, .006+m*.74), (tz+tl*.85, W*.88, HH*.46, 3.2, 0, .006+m*.6), (tz+tl, W*.6, HH*.28, 3, 0, .006+m*.48)], 'toes.l', a, Q, n=18, seams=[lambda x, y, z: y-tz-tl*.5] if seams else [], **k)
    ch.loft([(hz-.006, W*.7, .018, 5, 0, .0095), (hz, W*.95, .019, 5, 0, .0095), (tz-.002, W*1.12, .019, 5, 0, .0095)], 'foot.l', RUB, Q, n=14, **k); ch.loft([(tz, W*1.12, .019, 5, 0, .0095), (tz+tl*.6, W*1.12, .019, 5, 0, .0095), (tz+tl*1.05, W*.7, .018, 4, 0, .0105)], 'toes.l', RUB, Q, n=14, **k)

def waist(ch, r, y0, y1, n=6, mat=RUB):
    h = y1-y0; ch.lathe([(r*.9, y0-h*.1)]+[(r if i % 2 else r*.82, y0+h*i/(2*n)) for i in range(2*n+1)]+[(r*.9, y1+h*.1)], 'spine', mat, T(0, 0, ch.bpos('spine')[2]), n=18)
def vein(ch, bone, pts, r=.006, mirror=False, **k): ch.tube(pts, lambda t: r*(1-.55*t), bone, GLOW, n=5, sub=3, mirror=mirror, **k)
def growth(ch, bone, pts, r=.02, seed=0, mirror=False):
    """infected root: a tapering black cable with a few thorns"""
    ch.tube(pts, lambda t: r*(1-.7*t)*(1+.18*math.sin(t*23+seed)), bone, RUB, n=7, sub=4, mirror=mirror, chip=0)
    rng = np.random.RandomState(seed)
    for p in pts[1:-1]:
        d = norm(rng.normal(size=3)); ch.lathe([(r*.42, 0), (r*.2, r*1.2), (1e-4, r*2.6)], bone, RUB, frame(np.array(p)+d*r*.5, d), n=6, mirror=mirror, chip=0)
def core(ch, o, d, r, ring=STEEL):
    F = frame(o, d, Y); ch.lathe([(r*1.25, -r*.6), (r*1.5, -r*.35), (r*1.5, r*.15), (r*1.34, r*.34), (r*1.1, r*.34), (r*1.05, -r*.1)], 'chest', ring, F, n=24, cap=False); ch.ring(r*1.5, r*.1, 'chest', BARE, F, n=24, m=6)
    ch.bone('core', 'chest', o); ch.ball(r*.86, 'core', GLOW, F @ S(1, .55, 1), n=16, m=10)
    for i in range(6): a = i*pi/3; ch.bolt(r*.14, 'chest', F @ T(r*1.3*math.cos(a), r*.3, r*1.3*math.sin(a)))

# ================================================================ Hantal: demolition machine, all fists
def hantal():
    ch = Char('hantal', seed=5, lod=.75, size=2.5, rust=.52, wear=.62, stains=.9, dirt=.8, paint=(.74, .53, .13), accent=(.13, .13, .13), rubber=(.05, .055, .045))
    humanoid(ch, 'large', hips=.80, leg=(.20, .05), thigh=.34, shin=.32, foot=.17, spine=.20, chest=.34, arm=(.46, .30), upper=.36, lower=.40, wrist=.06, neck=.38, neckz=.16)
    b = ch.bpos
    ch.loft([(-.10, .24, .24, 3), (-.08, .36, .30, 3.4), (.02, .44, .34, 3.6), (.10, .46, .35, 3.4), (.15, .34, .28, 3)], 'hips', STEEL, T(0, .80, 0), n=26); ch.rbox(.22, .20, .07, .03, 'hips', A, T(0, .78, .17), n=14, e=5); ch.bolts([(-.07, .05, .03), (.07, .05, .03), (0, -.06, .03)], .014, 'hips', T(0, .78, .175))
    waist(ch, .17, .94, 1.16)
    for sg in (1,): ch.cyl(.032, .22, 'spine', STEEL, frame((.20, 1.04, .05), norm((.25, 1, .1))), n=12, mirror=True); ch.cyl(.018, .32, 'spine', BARE, frame((.21, 1.10, .05), norm((.25, 1, .1))), n=8, mirror=True)
    C0 = T(0, 1.34, 0)
    ch.loft([(-.24, .40, .34, 3), (-.22, .54, .44, 3.2), (-.10, .74, .56, 3.3), (.06, .90, .64, 3.3), (.20, .94, .66, 3.1), (.32, .84, .60, 2.9), (.40, .62, .46, 2.6), (.44, .38, .30, 2.4)], 'chest', A, C0, n=36, tag='chest', seams=[lambda x, y, z: y+.10, lambda x, y, z: np.where(y > -.10, np.abs(x)-.27, 9), lambda x, y, z: np.where(np.abs(x) > .27, y-.19, 9)])
    # hazard belly plate, core, grille
    ch.plate([(-.24, -.15), (.24, -.15), (.30, -.05), (.30, .12), (.22, .20), (-.22, .20), (-.30, .12), (-.30, -.05)], .05, 'chest', A, T(0, 1.36, .295) @ R('X', .03), bulge=.02, tag='hatch')
    st = np.zeros((64, 256)); yy, xx = np.mgrid[0:64, 0:256]; st[((xx+yy) // 24) % 2 == 0] = 1; ch.decals.append(dict(tag='hatch', M=T(0, 1.24, .25), w=.56, h=.10, img=st, col=(.07, .07, .07)))
    core(ch, (.13, 1.43, .375), (0, .05, 1), .062)
    for i in range(4): ch.rbox(.17, .018, .03, .006, 'chest', STEEL, T(-.14, 1.37+i*.035, .355), n=8)
    vein(ch, 'chest', [(.13, 1.36, .37), (.17, 1.28, .36), (.13, 1.20, .33), (.19, 1.12, .25)], .012); vein(ch, 'chest', [(.19, 1.45, .36), (.29, 1.48, .33), (.36, 1.43, .28), (.42, 1.50, .17)], .012); vein(ch, 'chest', [(.11, 1.50, .36), (.05, 1.58, .31), (.09, 1.66, .24)], .010)
    # engine hump and exhausts
    ch.loft([(-.26, .34, .14, 4), (-.22, .50, .26, 4), (.10, .58, .32, 4), (.26, .46, .26, 4), (.30, .34, .16, 4)], 'chest', STEEL, T(0, 1.42, -.36), n=22, seams=[lambda x, y, z: np.abs(x)-.13])
    ch.lathe([(.055, 0), (.062, .02), (.062, .30), (.075, .32), (.075, .38), (.05, .38), (.048, .24)], 'chest', STEEL, T(.19, 1.60, -.40) @ R('X', -.22), n=16, cap=False, mirror=True)
    growth(ch, 'chest', [(-.10, 1.66, -.42), (-.30, 1.74, -.34), (-.42, 1.62, -.16), (-.44, 1.44, .06), (-.36, 1.30, .24)], .034, 3); growth(ch, 'chest', [(.05, 1.10, -.38), (.28, 1.06, -.26), (.34, 1.16, .02), (.27, 1.22, .22)], .028, 4)
    # tiny armoured head sunk between the shoulders
    hd = b('head'); K = T(*hd); ch.cyl(.10, .14, 'chest', RUB, T(hd[0], hd[1]-.03, hd[2]-.02), n=16)
    ch.loft([(-.01, .16, .17, 3), (.01, .22, .23, 3.2), (.08, .25, .26, 3.2), (.15, .24, .25, 3), (.20, .19, .20, 2.7), (.225, .10, .11, 2.4)], 'head', A, K, n=24, seams=[lambda x, y, z: np.abs(x)-.045, lambda x, y, z: y-.135]); ch.rbox(.20, .07, .09, .02, 'head', STEEL, K @ T(0, .02, .11), n=14)
    for i in range(5): ch.rbox(.012, .05, .02, .004, 'head', BARE, K @ T(-.06+i*.03, .02, .155), n=6)
    eye(ch, 'head', hd+np.array([.0, .100, .165]), (0, 0, 1), .056, n=24, hood=.3); ch.rbox(.24, .035, .12, .012, 'head', A, K @ T(0, .178, .135) @ R('X', .25), n=12)
    std_arm(ch, w=2.3, fore=1.55, sh_r=.155, pad=2.15, hands=False, cuff=True)
    # wrecking fists: knuckle block with pistons; the fingers are part of it
    w = b('hand.l'); H = frame(w, X, Y)
    for sd in ('.l', '.r'): pass
    ch.loft([(-.05, .22, .20, 4), (-.02, .30, .27, 4.5), (.10, .33, .30, 4.5), (.17, .31, .28, 4.5), (.20, .24, .22, 4)], 'hand.l', STEEL, H, n=20, mirror=True); ch.rbox(.30, .17, .05, .02, 'hand.l', A, H @ T(0, .06, .15), n=14, e=5, mirror=True)
    for i in range(3): ch.loft([(0, .070, .11, 4), (.02, .085, .13, 4), (.07, .085, .13, 4), (.10, .06, .09, 4)], 'hand.l', BARE, frame(w+np.array([.17, -.01, (i-1)*.10]), X, Y), n=10, mirror=True)
    ch.loft([(0, .07, .09, 4), (.05, .085, .10, 4), (.13, .06, .08, 3)], 'hand.l', STEEL, frame(w+np.array([.02, -.08, .13]), norm((.8, -.35, .5)), Y), n=10, mirror=True)
    std_leg(ch, w=2.0, shin=1.45, foot=(.27, .34, .16), hip_r=.13)
    return ch

# ================================================================ Gözcü: a walking camera mast with a gun arm
def gozcu():
    ch = Char('gozcu', seed=9, lod=.72, size=2.0, rust=.36, wear=.5, stains=.7, paint=(.34, .42, .50), accent=(.80, .80, .76))
    humanoid(ch, hips=.86, leg=(.115, .05), thigh=.40, shin=.40, foot=.12, spine=.11, chest=.15, arm=(.20, .16), upper=.25, lower=.27, wrist=.045, neck=.30)
    b = ch.bpos
    ch.loft([(-.06, .10, .10, 3), (-.05, .16, .14, 3.4), (.02, .21, .17, 3.6), (.06, .19, .15, 3.4), (.075, .12, .11, 3)], 'hips', A, T(*b('hips')), n=22, seams=[lambda x, y, z: y-.02]); waist(ch, .058, .935, 1.03)
    C0 = T(0, b('chest')[1], 0)
    ch.loft([(-.09, .15, .13, 3), (-.08, .20, .18, 3.2), (.00, .29, .24, 3.6), (.10, .32, .25, 3.6), (.16, .29, .22, 3.3), (.19, .18, .15, 3)], 'chest', A, C0, n=26, seams=[lambda x, y, z: y-.02, lambda x, y, z: np.where(y > .02, np.abs(x)-.08, 9)])
    ch.rbox(.13, .10, .03, .01, 'chest', B, C0 @ T(0, .08, .120), n=12, e=5, tag='hatch'); ch.decals.append(dict(tag='hatch', M=C0 @ T(0, .08, .11), w=.10, h=.045, img=text_decal('G-02'), col=(.12, .13, .15)))
    core(ch, tuple(C0[:3, 3]+np.array([-.075, .0, .118])), (0, 0, 1), .022); vein(ch, 'chest', [C0[:3, 3]+np.array(p) for p in ((-.085, .02, .125), (-.12, .07, .115), (-.10, .13, .10), (-.13, .17, .06))], .006); vein(ch, 'chest', [C0[:3, 3]+np.array(p) for p in ((-.06, -.02, .12), (-.03, -.05, .105), (-.07, -.08, .09))], .005)
    # dish and mast on the back
    ch.rbox(.17, .22, .10, .02, 'chest', STEEL, C0 @ T(0, .06, -.15), n=14); ch.cyl(.014, .34, 'chest', BARE, C0 @ T(-.07, .26, -.16), n=8); D = frame(C0[:3, 3]+np.array([-.07, .42, -.16]), norm((-.3, .5, .8)), Y)
    ch.lathe([(.02, -.02), (.05, .0), (.085, .025), (.10, .05), (.096, .052), (.08, .032), (.045, .008), (1e-4, .002)], 'chest', B, D, n=22, cap=False); ch.cyl(.005, .09, 'chest', BARE, D @ T(0, .045, 0), n=6); ch.ball(.011, 'chest', GLOW, D @ T(0, .09, 0), n=8, m=6)
    # long neck, camera head with a visor hood
    hd = b('head'); K = T(*hd); ch.lathe([(.036 if i % 2 else .029, C0[1, 3]+.17+i*.0145) for i in range(13)], 'chest', RUB, n=14)
    ch.rbox(.20, .20, .30, .035, 'head', A, K @ T(0, .12, .01), n=24, e=5, seams=[lambda x, y, z: z-.06, lambda x, y, z: np.where(z < .06, y-.035, 9)]); ch.rbox(.215, .03, .17, .01, 'head', B, K @ T(0, .222, .13) @ R('X', .07), n=12)
    for sg in (1,): ch.rbox(.02, .13, .15, .008, 'head', B, K @ T(.108, .145, .12), n=10, mirror=True); ch.disc(.045, .03, 'head', frame(hd+np.array([.102, .10, -.07]), X), mirror=True, n=18)
    eye(ch, 'head', hd+np.array([0, .118, .172]), (0, 0, 1), .072, n=28, hood=.35); ch.ring(.100, .008, 'head', STEEL, frame(hd+np.array([0, .118, .158]), Z), n=26, m=6); eye(ch, 'head', hd+np.array([.068, .195, .158]), (0, 0, 1), .014, n=12)
    growth(ch, 'head', [hd+np.array(p) for p in ((-.04, .22, -.15), (-.10, .20, -.10), (-.115, .10, -.03), (-.105, .02, .07))], .013, 8)
    std_arm(ch, w=.82, fore=.9, sh_r=.058, hands=False, pad=.55)
    hand(ch, size=1.0)
    # the right forearm carries the gun: rebuilt over the plain one
    for p in [p for p in ch.parts if p.mirror and p.bone.split('.')[0] in ('hand', 'fing', 'ftip', 'thumb', 'wrist')]: p.mirror = False
    r0 = b('wrist.r'); G = frame(r0, (-1, 0, 0), Z)
    ch.rbox(.13, .16, .13, .02, 'lowerarm.r', B, G @ T(0, -.10, 0), n=16, e=5); ch.lathe([(.05, -.03), (.056, -.01), (.056, .05), (.044, .07), (.044, .22), (.055, .235), (.055, .27), (.034, .27), (.030, .10)], 'hand.r', STEEL, G, n=20, cap=False)
    for a in (0, pi/2, pi, 1.5*pi): ch.cyl(.008, .18, 'hand.r', BRASS, G @ T(.052*math.cos(a), .15, .052*math.sin(a)), n=8)
    ch.bone('muzzle', 'hand.r', r0+np.array([-.255, 0, 0])); ch.lathe([(.030, -.01), (.030, .0), (1e-4, .006)], 'muzzle', GLOW, G @ T(0, .255, 0), n=14, cap=False); ch.tube([r0+np.array([.16, .03, -.05]), r0+np.array([.06, .09, -.07]), r0+np.array([-.06, .07, -.04]), r0+np.array([-.10, .045, 0])], .010, 'hand.r', RUB, n=7)
    std_leg(ch, w=.80, shin=.86, foot=(.10, .19, .07), hip_r=.056)
    return ch

# ================================================================ Siper: riot unit behind a shield
def siper():
    ch = Char('siper', seed=13, lod=.74, size=2.0, rust=.34, wear=.55, stains=.7, paint=(.17, .22, .34), accent=(.82, .82, .78))
    humanoid(ch, hips=.72, leg=(.135, .06), thigh=.32, shin=.31, foot=.145, spine=.14, chest=.20, arm=(.29, .22), upper=.25, lower=.26, wrist=.05, neck=.31)
    b = ch.bpos; C0 = T(0, b('chest')[1], 0); o = C0[:3, 3]
    ch.loft([(-.07, .14, .14, 3), (-.055, .23, .19, 3.4), (.02, .30, .23, 3.6), (.08, .30, .22, 3.4), (.10, .20, .16, 3)], 'hips', A, T(*b('hips')), n=24, seams=[lambda x, y, z: y-.03]); ch.rbox(.12, .15, .05, .02, 'hips', STEEL, T(0, .69, .10), n=12, e=5)
    for sg in (1,): ch.rbox(.10, .17, .04, .015, 'hips', A, T(.17, .69, .02) @ R('Z', .18) @ R('Y', pi/2), n=12, e=5, mirror=True)
    waist(ch, .095, .81, .93)
    ch.loft([(-.13, .24, .20, 3), (-.12, .32, .26, 3.3), (-.02, .46, .34, 3.5), (.12, .54, .37, 3.5), (.21, .50, .34, 3.2), (.265, .34, .26, 2.8), (.285, .22, .19, 2.5)], 'chest', A, C0, n=30, seams=[lambda x, y, z: y+.02, lambda x, y, z: np.where(y > -.02, np.abs(x)-.15, 9)])
    ch.plate([(-.15, -.08), (.15, -.08), (.19, .02), (.16, .12), (0, .15), (-.16, .12), (-.19, .02)], .04, 'chest', B, C0 @ T(0, .09, .165) @ R('X', .05), bulge=.015, tag='hatch'); ch.decals.append(dict(tag='hatch', M=C0 @ T(.015, .12, .15), w=.19, h=.05, img=text_decal('SİPER'), col=(.10, .14, .25)))
    core(ch, tuple(o+np.array([.10, .035, .208])), (0, 0, 1), .024); vein(ch, 'chest', [o+np.array(p) for p in ((.10, .0, .205), (.12, -.06, .17), (.09, -.10, .145))], .007); vein(ch, 'chest', [o+np.array(p) for p in ((.135, .04, .20), (.20, .06, .17), (.24, .03, .10))], .007)
    ch.rbox(.30, .28, .13, .03, 'chest', STEEL, C0 @ T(0, .09, -.21), n=16); ch.cyl(.04, .24, 'chest', B, C0 @ T(.10, .10, -.285), n=14, mirror=True)
    # helmet with a visor slit
    hd = b('head'); K = T(*hd); ch.lathe([(.062 if i % 2 else .052, o[1]+.265+i*.012) for i in range(6)], 'chest', RUB, n=14)
    ch.loft([(.0, .15, .17, 2.8, 0, .01), (.015, .20, .22, 3, 0, .01), (.08, .235, .26, 3, 0, .005), (.15, .245, .27, 2.8), (.205, .215, .24, 2.4, 0, -.005), (.245, .14, .16, 2.2, 0, -.01), (.258, .05, .06, 2, 0, -.012)], 'head', A, K, n=28, seams=[lambda x, y, z: np.abs(x)-.035, lambda x, y, z: np.where(z < .05, y-.09, 9)])
    ch.plate([(-.10, -.045), (.10, -.045), (.118, .0), (.11, .042), (-.11, .042), (-.118, .0)], .03, 'head', STEEL, K @ T(0, .105, .118), bulge=.02); ch.loft([(-.03, .02, .29, 3), (.0, .03, .30, 3), (.03, .012, .22, 3)], 'head', B, K @ T(0, .25, -.01), n=14)
    for sg in (1,): ch.disc(.05, .035, 'head', frame(hd+np.array([.118, .10, -.01]), X), mirror=True, n=18)
    for ex in (.052, -.052): eye(ch, 'head', hd+np.array([ex, .106, .186]), (ex*1.5, 0, 1), .030, n=16)
    ch.rbox(.13, .05, .05, .012, 'head', STEEL, K @ T(0, .032, .118), n=12)
    std_arm(ch, w=1.3, fore=1.2, sh_r=.088, pad=1.15, hand_size=1.35); std_leg(ch, w=1.3, shin=1.25, foot=(.15, .22, .10), hip_r=.08)
    # the shield: a curved slab on the left forearm (T-pose: faces up, so it faces out when the arm comes across)
    w, e0 = b('wrist.l'), b('lowerarm.l'); m = (w+e0)/2; ch.bone('shield', 'lowerarm.l', m+np.array([0, .09, 0])); SH = frame(m+np.array([0, .10, 0]), (0, 0, 1), (0, 1, 0))
    W, Hh, nx, ny = .58, .92, 10, 4; v, f = [], []
    for lay in (0, 1):
        for j in range(ny+1):
            for i in range(nx+1):
                x = (i/nx-.5)*W; y = (j/ny-.5)*Hh; cx = .5-abs(i/nx-.5); cut = max(0, .09-cx*W)*1.0 if j in (0, ny) else 0; z = .10*(1-(2*x/W)**2)+(.022 if lay else 0); v.append((x, y-np.sign(y)*cut, z))
    st = (nx+1)*(ny+1)
    for j in range(ny):
        for i in range(nx): a = j*(nx+1)+i; f.append((a, a+nx+1, a+nx+2, a+1)); f.append((st+a, st+a+1, st+a+nx+2, st+a+nx+1))
    rim = [i for i in range(nx+1)]+[(j+1)*(nx+1)-1 for j in range(1, ny+1)]+[ny*(nx+1)+i for i in range(nx-1, -1, -1)]+[j*(nx+1) for j in range(ny-1, 0, -1)]
    for i in range(len(rim)): a, c = rim[i], rim[(i+1) % len(rim)]; f.append((a, c, st+c, st+a))
    ch.add(v, f, 'shield', A, SH, tag='shield', chip=1.3, seams=[lambda x, y, z: np.abs(y)-.30, lambda x, y, z: np.where(np.abs(y) < .30, np.abs(x)-.20, 9)])
    ch.decals.append(dict(tag='shield', M=SH @ T(0, .0, 0), w=.44, h=.11, img=text_decal('GÜVENLİK', 70), col=(.85, .85, .80)))
    ch.rbox(.34, .05, .02, .008, 'shield', GLOW, SH @ T(0, .24, .105), n=8); ch.rbox(.42, .03, .05, .01, 'shield', STEEL, SH @ T(0, .24, .095), n=8)
    for y in (-.36, .36): ch.rbox(.40, .05, .05, .014, 'shield', B, SH @ T(0, y, .085), n=10)
    ch.bolts([(x, y, .075) for x in (-.235, .235) for y in (-.3, 0, .3)], .014, 'shield', SH @ R('X', 0), mat=BARE) if False else None
    for x in (-.235, .235):
        for y in (-.26, 0, .26): ch.bolt(.013, 'shield', SH @ T(x, y, .058) @ R('X', pi/2))
    ch.cyl(.018, .26, 'shield', STEEL, SH @ T(0, 0, .03), n=8); growth(ch, 'shield', [SH[:3, :3] @ np.array(p)+SH[:3, 3] for p in ((-.20, -.42, .04), (-.14, -.26, .12), (-.20, -.08, .10), (-.12, .06, .13))], .016, 6)
    return ch

# ================================================================ Avcı: something that used to be a robot, looking for you
def avci():
    ch = Char('avci', seed=21, lod=.72, size=2.3, rust=.30, wear=.42, stains=.8, dirt=.9, paint=(.115, .12, .13), accent=(.50, .09, .07), steel=(.26, .26, .27), rubber=(.045, .045, .05))
    humanoid(ch, hips=1.02, leg=(.10, .05), thigh=.48, shin=.48, foot=.135, spine=.13, chest=.20, arm=(.225, .20), upper=.36, lower=.40, wrist=.05, neck=.30, neckz=.05)
    b = ch.bpos; C0 = T(0, b('chest')[1], 0); o = C0[:3, 3]
    ch.loft([(-.07, .09, .09, 3), (-.055, .15, .13, 3), (.02, .19, .15, 3), (.06, .15, .12, 3), (.075, .10, .09, 3)], 'hips', A, T(*b('hips')), n=20)
    # bare spine and ribs
    for i in range(7): ch.rbox(.05, .026, .05, .008, 'spine', BARE, T(0, 1.09+i*.033, -.02), n=10); ch.lathe([(.012, 0), (.006, .03), (1e-4, .055)], 'spine', STEEL, frame((0, 1.09+i*.033, -.045), (0, -.35, -1)), n=6)
    for a in (.05, -.05): ch.tube([(a, 1.07, .0), (a*1.5, 1.16, .02), (a*1.3, 1.26, .01)], .011, 'spine', RUB, n=7)
    ch.loft([(-.03, .16, .14, 2.8), (-.01, .24, .19, 3), (.08, .34, .24, 3), (.17, .37, .24, 2.8), (.235, .27, .19, 2.6), (.26, .15, .13, 2.3)], 'chest', A, C0, n=28, seams=[lambda x, y, z: np.where(z > 0, x, 9), lambda x, y, z: np.where(z > 0, y-.07-.5*np.abs(x), 9), lambda x, y, z: np.where(z > 0, y-.155-.35*np.abs(x), 9)])
    for i in range(4): y = o[1]-.03-i*.035; q = .125-i*.014; ch.tube([(.02, y+.005, -.06), (q, y+.01, -.03), (q*1.02, y-.006, .05), (.035, y-.022, .085)], .0085, 'chest', BARE, n=6, mirror=True)
    core(ch, tuple(o+np.array([0, .05, .118])), (0, -.05, 1), .030)
    # mantle of torn plates over the shoulders
    for i, a in enumerate(np.linspace(-1.9, 1.9, 9)):
        d = np.array([math.sin(a+pi), 0, math.cos(a+pi)]); ln = .30+.10*math.sin(i*2.3)+.12*(1-abs(a)/1.9); M = frame(o+np.array([d[0]*.17, .235, d[2]*.10]), norm(-d*.42+np.array([0, 1, 0])), d)
        ch.plate([(-.055, 0), (.055, 0), (.062, -ln*.55), (.030, -ln*.78), (.010, -ln), (-.018, -ln*.80), (-.060, -ln*.62)], .012, 'chest', B if i % 3 == 1 else A, M, bulge=.006, chip=1.3)
    # head: a long mask under a hood, three eyes in a column
    hd = b('head'); K = T(*hd); ch.tube([(0, o[1]+.24, -.02), (0, o[1]+.29, .02), tuple(hd+np.array([0, .02, -.02]))], .034, 'chest', RUB, n=10)
    ch.loft([(-.075, .035, .05, 2.4, 0, .105), (-.04, .085, .10, 2.6, 0, .085), (.03, .135, .19, 2.6, 0, .045), (.11, .155, .24, 2.5, 0, .015), (.18, .14, .22, 2.3, 0, .0), (.225, .09, .15, 2.1, 0, -.01), (.245, .03, .05, 2, 0, -.015)], 'head', A, K, n=26, seams=[lambda x, y, z: np.where(z > 0, np.abs(x)-.040-.1*np.clip(y, 0, .2), 9), lambda x, y, z: np.where(z < .05, y-.06, 9)])
    ch.loft([(-.02, .17, .20, 2.4, 0, -.06), (.08, .215, .25, 2.4, 0, -.045), (.17, .215, .27, 2.3, 0, -.03), (.235, .17, .23, 2.2, 0, -.02), (.285, .09, .14, 2, 0, -.03), (.31, .03, .05, 2, 0, -.06)], 'head', B, K @ T(0, 0, -.012), n=24, seams=[lambda x, y, z: x])
    for y, r in ((.135, .027), (.075, .021), (.028, .016)): eye(ch, 'head', hd+np.array([0, y, .155-.10*(.135-y)]), (0, -.06, 1), r, n=18)
    for i in range(4): ch.lathe([(.007, 0), (.005, .03), (1e-4, .055)], 'head', BARE, frame(hd+np.array([.016+i*.010, -.038+i*.010, .128-i*.012]), norm((.2, -1, .25))), n=6, mirror=True)
    std_arm(ch, w=.82, fore=.9, sh_r=.062, hand_size=1.45, claw=True, seams=False); std_leg(ch, w=.82, shin=.85, foot=(.095, .20, .07), hip_r=.056, seams=False)
    # forearm blades
    EF = frame(b('lowerarm.l'), X, Y); ch.plate([(-.012, .04), (.012, .02), (.014, .36), (.0, .50), (-.010, .38)], .008, 'lowerarm.l', BARE, frame(b('lowerarm.l')+np.array([0, .0, -.055]), X, (0, 0, -1)) @ R('Y', pi/2), mirror=True)
    for s0 in (11, 12): pass
    growth(ch, 'chest', [o+np.array(p) for p in ((-.05, .22, -.12), (-.16, .24, -.06), (-.18, .12, .08), (-.10, .04, .12))], .016, 11); growth(ch, 'hips', [(.06, 1.08, -.06), (.11, 1.0, .02), (.06, .95, .08)], .013, 12)
    return ch

# ================================================================ Saatli: a panicking bomb carrier
def saatli():
    ch = Char('saatli', seed=27, lod=.72, size=1.15, rust=.45, wear=.6, stains=.9, paint=(.55, .20, .15), accent=(.85, .80, .70))
    humanoid(ch, hips=.33, leg=(.085, .04), thigh=.145, shin=.14, foot=.09, spine=.07, chest=.12, arm=(.165, .07), upper=.14, lower=.14, wrist=.035, neck=.15, neckz=.03)
    b = ch.bpos; o = b('chest')
    ch.loft([(-.04, .10, .10, 3), (-.03, .16, .14, 3.2), (.03, .18, .15, 3.2), (.05, .12, .11, 3)], 'hips', STEEL, T(*b('hips')), n=20); waist(ch, .055, .385, .43, 3)
    ch.loft([(-.10, .14, .13, 2.6), (-.085, .20, .18, 2.6), (-.01, .255, .22, 2.5), (.06, .25, .21, 2.5), (.115, .18, .16, 2.4), (.135, .10, .09, 2.2)], 'chest', A, T(*o), n=26, seams=[lambda x, y, z: y-.01, lambda x, y, z: np.where(y > .01, x, 9)])
    # the bomb: riveted sphere with a dial, strapped on
    c = o+np.array([0, .06, -.185]); ch.ball(.155, 'chest', STEEL, T(*c) @ R('X', .3), n=26, m=16, seams=[lambda x, y, z: y, lambda x, y, z: np.where(y > 0, np.hypot(x, z)-.10, 9)]); ch.ring(.158, .012, 'chest', B, T(*c) @ R('X', .3), n=28, m=6)
    for i in range(10): a = i*pi/5; ch.bolt(.009, 'chest', T(*c) @ R('X', .3) @ frame((.168*math.cos(a), 0, .168*math.sin(a)), (math.cos(a), 0, math.sin(a))))
    F = frame(c+np.array([0, .062, -.142]), norm((0, .45, -1)), Y); ch.lathe([(.066, -.03), (.074, -.01), (.074, .016), (.064, .022), (.060, .006)], 'chest', BRASS, F, n=22, cap=False); ch.bone('core', 'chest', c+np.array([0, .062, -.142])); ch.lathe([(.060, .003), (1e-4, .006)], 'core', GLOW, F, n=20, cap=False); ch.rbox(.006, .006, .045, .002, 'chest', STEEL, F @ T(0, .012, .018), n=6); ch.rbox(.03, .006, .006, .002, 'chest', STEEL, F @ T(.012, .012, 0), n=6)
    ch.cyl(.022, .05, 'chest', BRASS, frame(c+np.array([0, .165, .02]), norm((0, 1, .1))), n=12); ch.tube([c+np.array([0, .18, .03]), c+np.array([.05, .24, .03]), c+np.array([.10, .20, .05]), c+np.array([.12, .10, .08])], .006, 'chest', RUB, n=6)
    for sg in (1,): ch.tube([o+np.array([.07, .11, .07]), o+np.array([.10, .14, -.02]), c+np.array([.12, .10, 0])], .012, 'chest', RUB, n=6, mirror=True)
    # round worried head
    hd = b('head'); K = T(*hd); ch.cyl(.03, .05, 'chest', RUB, T(hd[0], hd[1]-.005, hd[2]), n=12)
    ch.loft([(.01, .09, .09, 2.4), (.02, .14, .14, 2.4), (.07, .205, .20, 2.3), (.13, .215, .21, 2.2), (.18, .17, .17, 2.1), (.205, .10, .10, 2), (.212, .03, .03, 2)], 'head', A, K, n=26, seams=[lambda x, y, z: y-.145, lambda x, y, z: np.where((z > 0) & (np.abs(x) < .035), (y-.040+1.5*x*x), 9)])
    for ex in (.050, -.050): eye(ch, 'head', hd+np.array([ex, .100, .092]), norm((ex*3, .05, 1)), .036 if ex > 0 else .030, lid='lid.l' if ex > 0 else 'lid.r', n=20)
    ch.lathe([(.05, 0), (.055, .012), (.055, .03), (.03, .05), (1e-4, .055)], 'head', GLOW, K @ T(0, .205, 0) @ S(.55), n=14); ch.ring(.032, .007, 'head', STEEL, K @ T(0, .207, 0), n=16, m=6)
    std_arm(ch, w=.74, fore=.95, sh_r=.046, hand_size=.95); std_leg(ch, w=.78, shin=1.05, foot=(.095, .13, .066), hip_r=.045)
    vein(ch, 'chest', [o+np.array(p) for p in ((.05, -.03, .105), (.08, .02, .10), (.06, .08, .09))], .006)
    return ch

# ================================================================ Onarıcı: field mechanic with a welding mask and a lantern
def onarici():
    ch = Char('onarici', seed=33, lod=.72, size=2.0, rust=.36, wear=.55, stains=.8, paint=(.62, .70, .12), accent=(.86, .40, .10))
    humanoid(ch, hips=.84, leg=(.10, .05), thigh=.38, shin=.37, foot=.13, spine=.13, chest=.18, arm=(.215, .18), upper=.27, lower=.28, wrist=.05, neck=.30)
    b = ch.bpos; C0 = T(0, b('chest')[1], 0); o = C0[:3, 3]
    ch.loft([(-.06, .11, .11, 3), (-.05, .17, .15, 3.2), (.02, .22, .18, 3.4), (.06, .20, .16, 3.2), (.08, .13, .12, 3)], 'hips', STEEL, T(*b('hips')), n=22)
    # tool belt
    ch.loft([(-.018, .245, .205, 3.2), (.018, .245, .205, 3.2)], 'hips', RUB, T(0, .88, 0), n=22)
    for x, h, m in ((.13, .10, B), (.125, .12, A)): ch.rbox(.05, h, .07, .012, 'hips', m, T(x if m == B else -x, .84, .05), n=12, e=5)
    ch.cyl(.010, .17, 'hips', BARE, T(-.13, .86, -.06) @ R('X', .2), n=8); ch.rbox(.05, .03, .022, .006, 'hips', BARE, T(-.13, .95, -.078), n=8)
    waist(ch, .062, .93, 1.05)
    ch.loft([(-.11, .18, .15, 3), (-.10, .24, .20, 3.1), (.0, .31, .25, 3.2), (.12, .33, .25, 3.1), (.19, .27, .20, 2.8), (.225, .16, .14, 2.4)], 'chest', A, C0, n=26, tag='chest', seams=[lambda x, y, z: y-.01, lambda x, y, z: np.where(y > .01, np.abs(x)-.095, 9)])
    st = np.zeros((40, 200)); yy, xx = np.mgrid[0:40, 0:200]; st[((xx+yy) // 20) % 2 == 0] = 1; ch.decals.append(dict(tag='chest', M=C0 @ T(0, .035, .0), w=.30, h=.035, img=st, col=(.10, .10, .09)))
    core(ch, tuple(o+np.array([.07, .11, .120])), (0, 0, 1), .020); ch.rbox(.20, .26, .12, .025, 'chest', B, C0 @ T(-.02, .07, -.18), n=16, e=5); ch.lathe([(.05, -.12), (.062, -.10), (.062, .12), (.03, .16), (.018, .18)], 'chest', BARE, C0 @ T(.11, .08, -.19), n=16)
    # repair lantern on a shoulder crane
    ch.tube([o+np.array([-.06, .20, -.18]), o+np.array([-.16, .42, -.16]), o+np.array([-.24, .46, -.02]), o+np.array([-.27, .40, .08])], .013, 'chest', STEEL, n=8); L0 = o+np.array([-.27, .33, .085]); ch.bone('lamp', 'chest', L0+np.array([0, .07, 0]))
    ch.lathe([(.02, .075), (.045, .06), (.048, .045)], 'lamp', STEEL, T(*L0), n=14, cap=False); ch.lathe([(.034, -.045), (.040, -.03), (.040, .03), (.034, .045)], 'lamp', GLOW, T(*L0), n=14); ch.lathe([(.03, -.07), (.048, -.06), (.048, -.045), (.03, -.04)], 'lamp', STEEL, T(*L0), n=14)
    for a in range(4): ch.cyl(.004, .10, 'lamp', BARE, T(*(L0+np.array([.045*math.cos(a*pi/2+.7), 0, .045*math.sin(a*pi/2+.7)]))), n=6)
    # head with a flipped-up mask
    hd = b('head'); K = T(*hd); ch.lathe([(.034 if i % 2 else .028, o[1]+.21+i*.013) for i in range(8)], 'chest', RUB, n=12)
    ch.loft([(.0, .10, .11, 2.8), (.012, .145, .155, 3), (.08, .175, .19, 3), (.15, .175, .19, 2.7), (.195, .13, .14, 2.3), (.212, .05, .06, 2)], 'head', A, K, n=24, seams=[lambda x, y, z: y-.135]); ch.loft([(-.075, .15, .05, 3.6, 0, .02), (-.06, .19, .085, 3.8, 0, .01), (.05, .20, .10, 3.8), (.085, .15, .06, 3.4)], 'head', STEEL, K @ T(0, .195, .085) @ R('X', -.62), n=22); ch.rbox(.11, .045, .012, .005, 'head', GLOW, K @ T(0, .222, .128) @ R('X', -.62), n=8)
    for sg in (1,): ch.disc(.036, .03, 'head', frame(hd+np.array([.092, .15, .02]), X), mirror=True, n=16)
    for ex in (.042, -.042): eye(ch, 'head', hd+np.array([ex, .085, .090]), norm((ex*2, 0, 1)), .028, n=18)
    ch.rbox(.08, .03, .03, .008, 'head', STEEL, K @ T(0, .025, .078), n=10)
    std_arm(ch, w=.86, fore=.95, sh_r=.058, hand_size=1.15); std_leg(ch, w=.86, shin=.95, foot=(.11, .19, .078), hip_r=.056)
    # welding torch along the right forearm
    r0 = b('wrist.r'); ch.cyl(.016, .20, 'lowerarm.r', BRASS, frame(r0+np.array([.09, .0, .06]), (-1, 0, 0)), n=10); ch.lathe([(.012, 0), (.012, .06), (.007, .10)], 'lowerarm.r', BARE, frame(r0+np.array([-.01, 0, .06]), (-1, 0, 0)), n=8); ch.bone('muzzle', 'lowerarm.r', r0+np.array([-.115, 0, .06])); ch.ball(.011, 'muzzle', GLOW, T(*(r0+np.array([-.115, 0, .06]))), n=8, m=6)
    vein(ch, 'chest', [o+np.array(p) for p in ((.07, .07, .125), (.11, .02, .12), (.08, -.05, .105), (.11, -.09, .08))], .006)
    return ch

# ================================================================ Biçkin: duellist, two blades and a red scarf
def bickin():
    ch = Char('bickin', seed=39, lod=.72, size=1.8, rust=.20, wear=.42, stains=.45, paint=(.80, .79, .75), accent=(.62, .05, .06), steel=(.14, .145, .16))
    humanoid(ch, hips=.80, leg=(.085, .05), thigh=.37, shin=.37, foot=.12, spine=.11, chest=.15, arm=(.175, .16), upper=.23, lower=.25, wrist=.045, neck=.25)
    b = ch.bpos; C0 = T(0, b('chest')[1], 0); o = C0[:3, 3]
    ch.loft([(-.06, .08, .09, 3), (-.05, .13, .125, 3), (.01, .175, .15, 3), (.05, .15, .13, 3), (.065, .10, .09, 3)], 'hips', A, T(*b('hips')), n=20, seams=[lambda x, y, z: np.abs(x)-.03]); ch.plate([(-.045, 0), (.045, 0), (.05, -.15), (0, -.24), (-.05, -.15)], .012, 'hips', B, T(0, .84, .078) @ R('X', -.12)); ch.plate([(-.05, 0), (.05, 0), (.055, -.20), (.01, -.30), (-.045, -.22)], .012, 'hips', B, T(0, .84, -.078) @ R('Y', pi) @ R('X', -.16))
    waist(ch, .048, .87, .965)
    ch.loft([(-.09, .12, .11, 2.8), (-.08, .17, .15, 2.9), (.0, .25, .19, 2.9), (.09, .285, .20, 2.8), (.155, .23, .17, 2.6), (.185, .13, .12, 2.3)], 'chest', A, C0, n=26, seams=[lambda x, y, z: np.where(z > 0, y-.03-.45*np.abs(x), 9), lambda x, y, z: np.where((z > 0) & (y < .03), x, 9)]); ch.loft([(0, .292, .208, 2.8), (.016, .290, .206, 2.8)], 'chest', STEEL, C0 @ T(0, .075, 0), n=26)
    core(ch, tuple(o+np.array([0, .045, .098])), (0, 0, 1), .018, BRASS)
    # scarf: wrap + two tails on spring bones
    hd = b('head'); K = T(*hd); ch.lathe([(.05, -.03), (.085, -.02), (.10, .005), (.092, .035), (.06, .045), (.045, .03)], 'chest', B, T(0, hd[1]-.035, 0) @ R('X', .12), n=20, cap=False, chip=.2); ch.lathe([(.05, .0), (.078, .01), (.086, .03), (.072, .05), (.045, .05)], 'chest', B, T(0, hd[1]-.03, 0) @ R('Z', .15), n=18, cap=False, chip=.2)
    p0 = np.array([.03, hd[1]-.02, -.085]); par = 'chest'
    for i in range(4):
        nm = f'scarf{i}'; q = p0+np.array([.012*i, -.02*i-.10*i, -.045*i]); ch.bone(nm, par, q); par = nm; w0, w1 = .10+.012*i, .112+.012*i
        for dx, k in ((0, 1), (-.055, .8)):
            M = frame(q+np.array([dx, 0, -.004*(dx != 0)]), norm((0, 1, .42)), (0, -.42, -1)); e = -.135*k if i < 3 else -.13
            ch.plate([(-w0/2*k, .012), (w0/2*k, .012), (w1/2*k, e), (0 if i == 3 else w1/4*k, e-(.05 if i == 3 else 0)), (-w1/2*k, e+(.03 if i == 3 else 0))], .006, nm, B, M, chip=.15)
    # smooth mask with one slash of an eye and a top-knot fin
    ch.cyl(.028, .07, 'chest', RUB, T(0, hd[1]-.005, 0), n=12)
    ch.loft([(-.01, .07, .09, 2.5, 0, .02), (.01, .115, .135, 2.6, 0, .015), (.08, .155, .175, 2.4), (.15, .155, .18, 2.2), (.20, .11, .13, 2), (.222, .04, .05, 2)], 'head', A, K, n=26, seams=[lambda x, y, z: np.where(z > 0, np.abs(x)-.012-.25*np.abs(y-.09), 9)]); ch.plate([(-.072, -.018), (.0, -.030), (.072, -.018), (.078, .012), (.0, .004), (-.078, .012)], .018, 'head', STEEL, K @ T(0, .098, .074), bulge=.012)
    for ex in (.036, -.036): eye(ch, 'head', hd+np.array([ex, .096, .122]), norm((ex*3, 0, 1)), .023, n=14)
    ch.loft([(0, .03, .05, 2.5), (.05, .035, .09, 2.5, 0, -.02), (.14, .018, .05, 2.5, 0, -.09), (.20, .004, .012, 2, 0, -.15)], 'head', B, K @ T(0, .19, -.03), n=12, chip=.4)
    std_arm(ch, w=.74, fore=.85, sh_r=.050, hand_size=1.0, pad=.62); std_leg(ch, w=.74, shin=.82, foot=(.085, .17, .062), hip_r=.048)
    # blades: held, edge forward
    w = b('hand.l'); ch.bone('muzzle', 'hand.r', b('hand.r')+np.array([-.3, 0, 0])); G = frame(w+np.array([.045, -.025, 0]), norm((.30, 0, 1)), Y)
    ch.cyl(.012, .13, 'hand.l', RUB, G, n=10, mirror=True); ch.rbox(.045, .014, .03, .005, 'hand.l', BRASS, G @ T(0, .07, 0), n=10, mirror=True)
    BL = G @ T(0, .078, 0); ch.loft([(0, .030, .009, 2.2), (.12, .034, .009, 2.2), (.34, .028, .007, 2.2, .004), (.46, .012, .004, 2.2, .012), (.49, .001, .001, 2, .016)], 'hand.l', BARE, BL, n=10, mirror=True, chip=0); ch.loft([(.02, .004, .0105, 2.4, -.006), (.32, .004, .0085, 2.4, -.003)], 'hand.l', GLOW, BL, n=8, mirror=True)
    return ch

# ================================================================ KOLOS: the centre's body, half machine and half root
def kolos():
    ch = Char('kolos', seed=51, lod=1.0, size=5.2, rust=.55, wear=.55, stains=1.0, dirt=1.0, paint=(.27, .30, .27), accent=(.42, .34, .16), rubber=(.055, .05, .035), steel=(.17, .175, .17))
    humanoid(ch, 'large', hips=1.95, leg=(.48, .10), thigh=.86, shin=.80, foot=.36, spine=.46, chest=.72, arm=(1.00, .62), upper=.88, lower=.98, wrist=.14, neck=.92, neckz=.34)
    b = ch.bpos; o = b('chest'); C0 = T(*o)
    ch.loft([(-.28, .50, .50, 3), (-.22, .84, .72, 3.3), (.04, 1.06, .84, 3.5), (.24, 1.06, .80, 3.3), (.34, .74, .62, 3)], 'hips', STEEL, T(0, 1.95, 0), n=30, seams=[lambda x, y, z: y-.05]); ch.rbox(.52, .58, .18, .07, 'hips', A, T(0, 1.88, .40), n=18, e=5)
    for sg in (1,): ch.rbox(.40, .62, .12, .05, 'hips', A, T(.58, 1.88, .05) @ R('Z', .2) @ R('Y', pi/2), n=16, e=5, mirror=True)
    waist(ch, .36, 2.22, 2.72, 5)
    for a in (.55, 2.2, 3.7, 5.2): growth(ch, 'spine', [(.40*math.cos(a), 2.15, .34*math.sin(a)), (.52*math.cos(a+.5), 2.42, .44*math.sin(a+.5)), (.40*math.cos(a+1.1), 2.80, .36*math.sin(a+1.1))], .075, int(a*10))
    ch.loft([(-.52, .84, .70, 3), (-.46, 1.18, .94, 3.2), (-.20, 1.62, 1.18, 3.3), (.14, 2.0, 1.36, 3.3), (.44, 2.08, 1.38, 3.1), (.68, 1.86, 1.24, 2.9), (.86, 1.36, .96, 2.6), (.94, .84, .64, 2.4)], 'chest', A, C0, n=44, seams=[lambda x, y, z: y+.18, lambda x, y, z: np.where(y > -.18, np.abs(x)-.52, 9), lambda x, y, z: np.where(np.abs(x) > .52, y-.38, 9), lambda x, y, z: np.where((np.abs(x) < .52) & (z < 0), y-.5, 9)])
    # cage around the heart
    core(ch, tuple(o+np.array([0, .18, .70])), (0, .03, 1), .20)
    for i in range(6): a = i*pi/3+.3; d = np.array([math.cos(a), math.sin(a), 0]); ch.tube([o+np.array([0, .18, .66])+d*.44, o+np.array([0, .18, .86])+d*.34, o+np.array([0, .18, .93])+d*.13], .030, 'chest', BARE, n=8)
    for pts, r in (([(.24, .30, .72), (.50, .42, .66), (.74, .36, .52), (.92, .52, .30)], .032), ([(-.24, .24, .72), (-.48, .14, .66), (-.70, .30, .54), (-.94, .22, .22)], .032), ([(.10, -.06, .70), (.24, -.24, .58), (.14, -.42, .45)], .028), ([(-.10, .42, .70), (-.22, .62, .58), (-.08, .80, .42)], .028), ([(.14, .40, .70), (.30, .60, .58), (.48, .72, .40)], .026)): vein(ch, 'chest', [o+np.array(p) for p in pts], r)
    for i, (x, z) in enumerate(((-.5, -.5), (-.18, -.62), (.2, -.62), (.52, -.48))): ch.lathe([(.13, 0), (.15, .06), (.13, .62), (.17, .68), (.17, .80), (.12, .80), (.11, .5)], 'chest', STEEL, C0 @ T(x, .62, z) @ R('X', -.3) @ R('Z', -x*.5), n=16, cap=False)
    for i, pts in enumerate((((-.3, .9, -.5), (-.8, 1.02, -.3), (-1.02, .7, .1), (-.86, .2, .5), (-.5, -.2, .62)), ((.4, .86, -.5), (.9, .9, -.2), (1.06, .5, .2), (.8, .05, .5)), ((0, .9, -.55), (.1, 1.1, -.2), (-.3, 1.0, .25), (-.55, .72, .46)), ((-.7, -.3, -.4), (-.9, .0, 0), (-.7, -.1, .5)), ((.6, -.4, -.3), (.78, -.25, .2), (.5, -.35, .55)))): growth(ch, 'chest', [o+np.array(p) for p in pts], .085-.008*i, 20+i)
    # head: horned, one eye
    hd = b('head'); K = T(*hd); ch.cyl(.24, .34, 'chest', RUB, T(hd[0], hd[1]-.10, hd[2]-.10), n=18)
    ch.loft([(-.06, .30, .34, 3, 0, .06), (.0, .46, .52, 3.2, 0, .03), (.20, .58, .62, 3.2), (.38, .56, .60, 2.9), (.50, .42, .46, 2.5, 0, -.03), (.56, .18, .20, 2.2, 0, -.05)], 'head', A, K, n=30, seams=[lambda x, y, z: np.abs(x)-.11, lambda x, y, z: np.where(z < .1, y-.22, 9)]); ch.rbox(.44, .17, .24, .05, 'head', STEEL, K @ T(0, .02, .25), n=18)
    for i in range(6): ch.lathe([(.030, 0), (.022, .08), (1e-4, .16)], 'head', BARE, frame(hd+np.array([-.16+i*.064, .10, .36]), (0, -1, .1)), n=6)
    eye(ch, 'head', hd+np.array([0, .25, .385]), (0, -.04, 1), .135, n=30, hood=.4); ch.rbox(.56, .08, .28, .03, 'head', A, K @ T(0, .425, .30) @ R('X', .3), n=14)
    for sg in (1,): growth(ch, 'head', [hd+np.array(p) for p in ((.20, .40, -.05), (.46, .58, -.12), (.56, .86, .02), (.44, 1.12, .12))], .075, 31, mirror=True); growth(ch, 'head', [hd+np.array(p) for p in ((.26, .30, -.12), (.52, .30, -.20), (.72, .46, -.14))], .05, 33, mirror=True)
    std_arm(ch, w=5.0, fore=1.5, sh_r=.34, pad=4.6, hands=False)
    w = b('hand.l'); H = frame(w, X, Y); ch.loft([(-.12, .44, .38, 4), (-.05, .60, .50, 4.5), (.18, .68, .54, 4.5), (.34, .62, .48, 4.5), (.40, .46, .36, 4)], 'hand.l', STEEL, H, n=22, mirror=True); ch.rbox(.60, .34, .10, .04, 'hand.l', A, H @ T(0, .12, .28), n=16, e=5, mirror=True)
    for sd, sg in (('.l', 1), ('.r', -1)): f0 = np.array([w[0]*sg, w[1], w[2]]); ch.bone('fing'+sd, 'hand'+sd, f0+np.array([sg*.36, 0, 0])); ch.bone('ftip'+sd, 'fing'+sd, f0+np.array([sg*.64, -.02, 0])); ch.bone('thumb'+sd, 'hand'+sd, f0+np.array([sg*.08, -.12, .28]))
    for i in range(3):
        z = (i-1)*.20; Fk = frame(w+np.array([.36, 0, z]), X, Y); ch.cyl(.085, .16, 'fing.l', BARE, Fk @ R('Z', pi/2), n=12, mirror=True); ch.loft([(0, .13, .15, 4), (.14, .15, .17, 4), (.27, .12, .14, 4)], 'fing.l', STEEL, Fk, n=10, mirror=True); G = frame(w+np.array([.64, -.02, z]), X, Y); ch.loft([(0, .12, .14, 3), (.16, .11, .13, 3, 0, -.01), (.42, .02, .02, 2, 0, -.10)], 'ftip.l', BARE, G, n=10, mirror=True)
    Th = frame(w+np.array([.08, -.12, .28]), norm((.75, -.2, .6)), Y); ch.loft([(0, .14, .15, 4), (.18, .14, .15, 4), (.42, .02, .02, 2)], 'thumb.l', BARE, Th, n=10, mirror=True)
    std_leg(ch, w=4.6, shin=1.4, foot=(.62, .78, .36), hip_r=.30)
    e0 = b('lowerarm.r'); growth(ch, 'lowerarm.r', [e0+np.array(p) for p in ((.05, .25, 0), (-.25, .30, .20), (-.5, .05, .36), (-.75, -.26, .15), (-.9, -.1, -.22))], .07, 41); growth(ch, 'lowerleg.l', [b('lowerleg.l')+np.array(p) for p in ((.1, 0, .25), (.32, -.2, .1), (.26, -.45, -.2), (0, -.6, -.34))], .06, 42)
    return ch

# ================================================================ Çakal: four-legged scrapyard hound (own skeleton, own animator)
def cakal():
    ch = Char('cakal', seed=61, lod=.74, size=1.5, rust=.58, wear=.62, stains=.8, dirt=.8, paint=(.50, .24, .12), accent=(.16, .17, .18))
    bn = ch.bone; bn('root', None, (0, 0, 0)); bn('hips', 'root', (0, .60, -.32)); bn('chest', 'root', (0, .64, .22)); bn('neck', 'chest', (0, .74, .36)); bn('head', 'neck', (0, .90, .50)); bn('jaw', 'head', (0, .875, .53)); par = 'hips'
    for i in range(4): bn(f'tail{i}', par, (0, .66+.05*i, -.46-.13*i)); par = f'tail{i}'
    legs = dict(f=('chest', (.155, .60, .26), (.170, .36, .16), (.165, .16, .28), (.165, .035, .27)), b=('hips', (.135, .58, -.34), (.150, .36, -.20), (.145, .20, -.44), (.145, .035, -.38)))
    for k, (p, a, e, w, t) in legs.items():
        for sd, sg in (('.l', 1), ('.r', -1)):
            m = lambda q: (q[0]*sg, q[1], q[2]); bn(k+'up'+sd, p, m(a)); bn(k+'mid'+sd, k+'up'+sd, m(e)); bn(k+'low'+sd, k+'mid'+sd, m(w)); bn(k+'paw'+sd, k+'low'+sd, m(t))
    Zb = lambda y, z: frame((0, y, z), Z, Y)       # lofts along the body: y = forward, width = X, depth = Y
    # chest cage, belly joint, haunches
    ch.loft([(-.20, .13, .15, 2.6), (-.18, .18, .20, 2.7), (-.05, .25, .28, 2.7), (.08, .28, .31, 2.6), (.17, .24, .27, 2.5), (.22, .14, .17, 2.3)], 'chest', A, Zb(.63, .20), n=26, seams=[lambda x, y, z: y+.06, lambda x, y, z: np.where(y > -.06, np.abs(x)-.07, 9), lambda x, y, z: y-.11]); ch.lathe([(.075 if i % 2 else .060, -.10+i*.022) for i in range(11)], 'chest', RUB, Zb(.60, -.04) @ T(0, -.02, 0), n=16)
    ch.loft([(-.14, .10, .12, 2.5), (-.12, .16, .18, 2.6), (-.02, .22, .24, 2.7), (.08, .20, .22, 2.7), (.13, .15, .16, 2.6), (.15, .11, .12, 2.5)], 'hips', A, Zb(.60, -.30), n=24, seams=[lambda x, y, z: y-.03, lambda x, y, z: np.where(y < .03, np.abs(x)-.05, 9)])
    for i in range(4): z = .30-i*.085; ch.plate([(-.030, 0), (.030, 0), (.012, .085-.006*i), (-.018, .105-.008*i)], .010, 'chest', BARE, frame((.005, .755-.006*i, z), (0, 1, -.45), X) @ T(0, 0, -.005))
    for i in range(3): ch.plate([(-.026, 0), (.026, 0), (.008, .07), (-.018, .085)], .010, 'hips', BARE, frame((.005, .70, -.24-i*.08), (0, 1, -.5), X) @ T(0, 0, -.005))
    F = frame((.0, .585, .438), norm((0, -.25, 1)), Y); ch.bone('core', 'chest', F[:3, 3]); ch.lathe([(.034, -.02), (.044, .0), (.044, .02), (.032, .024), (.030, .0)], 'chest', STEEL, F, n=18, cap=False); ch.ball(.027, 'core', GLOW, F @ S(1, .5, 1), n=12, m=8)
    for z, a in ((.27, 1), (.15, -1), (.03, 1)): vein(ch, 'chest', [(.135, .66+.03*a, z), (.142, .60, z-.02), (.12, .54, z+.02*a)], .006, mirror=True)
    # neck and head
    ch.tube([(0, .70, .34), (0, .80, .42), (0, .90, .485)], lambda t: .062-.018*t, 'neck', RUB, n=12, sub=6); ch.tube([(.05, .66, .36), (.062, .78, .45), (.04, .89, .50)], .011, 'neck', STEEL, n=6, mirror=True)
    hz = Zb(.905, .50)
    ch.loft([(-.09, .09, .09, 2.5), (-.07, .145, .14, 2.7), (.01, .17, .155, 2.8), (.07, .14, .12, 2.8, 0, -.005), (.15, .095, .075, 2.8, 0, -.018), (.25, .078, .060, 2.8, 0, -.026), (.285, .05, .04, 2.6, 0, -.028)], 'head', A, hz, n=24, seams=[lambda x, y, z: y-.06, lambda x, y, z: np.where((y < .06) & (z > 0), np.abs(x)-.028, 9)])
    ch.loft([(-.01, .11, .035, 3, 0, -.06), (.06, .10, .035, 3, 0, -.064), (.16, .072, .028, 3, 0, -.066), (.25, .05, .02, 3, 0, -.060)], 'jaw', STEEL, hz, n=16)
    for i in range(5):
        z = .075+i*.040; ch.lathe([(.0075, 0), (.005, .016), (1e-4, .032 if i < 4 else .045)], 'head', BARE, frame((.044-.005*i, .872-.002*i, .50+z), (0, -1, .15)), n=6, mirror=True); ch.lathe([(.007, 0), (.004, .012), (1e-4, .025)], 'jaw', BARE, frame((.038-.004*i, .852, .50+z-.018), (0, 1, .1)), n=6, mirror=True)
    for ex in (.052, -.052): eye(ch, 'head', (ex*1.22, .945, .590), norm((ex*9, .12, 1)), .026, n=16, hood=.05)
    for sg in (1,): ch.plate([(-.022, 0), (.022, 0), (.014, .07), (-.006, .15), (-.022, .08)], .010, 'head', A, frame((.062, .955, .455), norm((.35, 1, -.55)), norm((1, 0, .3))), mirror=True)
    # tail: whip of segments
    for i in range(4): p, q = ch.bpos(f'tail{i}'), (ch.bpos(f'tail{i+1}') if i < 3 else np.array([0, .88, -.99])); ch.loft([(0, .030-.005*i, .034-.005*i, 2.5), (.02, .038-.006*i, .042-.006*i, 2.6), (np.linalg.norm(q-p)*.92, .026-.005*i, .028-.005*i, 2.5)], f'tail{i}', STEEL if i % 2 else A, frame(p, q-p, Y), n=10)
    ch.lathe([(.009, 0), (.007, .05), (1e-4, .10)], 'tail3', GLOW, frame((0, .87, -.975), (0, .35, -1)), n=6)
    # legs
    for k, (p, a, e, w, t) in legs.items():
        a, e, w, t = (np.array(q) for q in (a, e, w, t)); th = 1.0 if k == 'f' else 1.25
        ch.disc(.062*th**.5, .034, p if False else k+'up.l', frame(a+np.array([.03, 0, 0]), X), n=20, mirror=True); ch.ball(.045, k+'up.l', STEEL, T(*a), n=14, m=8, mirror=True)
        L = np.linalg.norm(e-a); ch.loft([(.02, .060*th, .085*th, 2.7), (.04, .076*th, .115*th, 2.9), (L*.5, .070*th, .100*th, 3), (L*.86, .050, .062, 2.8), (L*.9, .04, .05, 2.6)], k+'up.l', A, frame(a+np.array([.012, 0, 0]), e-a, Z), n=18, mirror=True, seams=[lambda x, y, z: y-L*.62])
        ch.disc(.034, .05, k+'mid.l', frame(e+np.array([.018, 0, 0]), X), n=16, mirror=True); ch.disc(.034, .05, k+'mid.l', frame(e-np.array([.018, 0, 0]), (-1, 0, 0)), n=16, mirror=True); L2 = np.linalg.norm(w-e)
        ch.loft([(.02, .034, .040, 2.8), (.04, .046, .060, 3), (L2*.6, .040, .050, 3), (L2*.92, .030, .034, 2.8)], k+'mid.l', A, frame(e, w-e, Z), n=14, mirror=True); ch.cyl(.009, L2*.8, k+'mid.l', BARE, frame((e+w)/2+np.array([0, .01, -.035 if k == 'f' else .035]), w-e), n=8, mirror=True)
        ch.cyl(.026, .046, k+'low.l', STEEL, frame(w, X), n=14, mirror=True); L3 = np.linalg.norm(t-w); ch.loft([(.01, .030, .034, 2.8), (L3*.5, .027, .032, 2.8), (L3*.95, .034, .038, 2.8)], k+'low.l', STEEL, frame(w, t-w, Z), n=12, mirror=True)
        ch.loft([(-.035, .050, .036, 3, 0, -.006), (-.01, .078, .052, 3.2, 0, -.005), (.045, .084, .046, 3.2, 0, -.009), (.065, .060, .030, 3, 0, -.014)], k+'paw.l', A, frame(t, Z, Y), n=16, mirror=True)
        for i in range(3): ch.lathe([(.011, 0), (.009, .025), (1e-4, .065)], k+'paw.l', BARE, frame(t+np.array([(i-1)*.026, -.010, .055]), norm(((i-1)*.15, -.38, 1))), n=6, mirror=True)
    return ch

# ================================================================ Vızıltı: twin-rotor stinger
def vizilti():
    ch = Char('vizilti', seed=71, lod=.75, size=.8, rust=.30, wear=.5, stains=.5, paint=(.78, .55, .12), accent=(.12, .12, .13))
    bn = ch.bone; bn('root', None, (0, 0, 0)); bn('body', 'root', (0, 0, 0)); bn('head', 'body', (0, -.01, .10)); K = T(0, 0, 0)
    ch.loft([(-.20, .05, .05, 2.2), (-.17, .10, .10, 2.3), (-.06, .19, .17, 2.3), (.04, .21, .19, 2.3), (.11, .17, .16, 2.3), (.14, .12, .12, 2.2)], 'body', A, frame((0, 0, 0), Z, Y), n=26, tag='b', seams=[lambda x, y, z: y-.03, lambda x, y, z: y+.08, lambda x, y, z: np.where(y < .03, np.abs(x)-.03, 9)])
    for z in (-.11, -.05): ch.loft([(-.012, .176 if z > -.1 else .135, .158 if z > -.1 else .125, 2.3), (.012, .186 if z > -.1 else .158, .166 if z > -.1 else .145, 2.3)], 'body', B, frame((0, 0, z), Z, Y), n=24)
    ch.ball(.088, 'head', STEEL, T(0, -.01, .12), n=20, m=12); eye(ch, 'head', (0, -.005, .178), (0, 0, 1), .052, n=24, hood=.2)
    for ex in (.055, -.055): eye(ch, 'head', (ex, .048, .165), norm((ex*6, .4, 1)), .014, n=10)
    for sg in (1,):
        ch.tube([(.08, .03, -.01), (.17, .075, -.01), (.235, .085, -.01)], .016, 'body', STEEL, n=8, mirror=True)
    for sd, sg in (('.l', 1), ('.r', -1)): bn('rotor'+sd, 'body', (sg*.30, .09, -.01))
    c = (.30, .09, -.01); ch.lathe([(.125, -.018), (.135, -.014), (.137, .014), (.127, .018), (.120, .012), (.120, -.012), (.125, -.018)], 'body', B, T(*c), n=30, cap=False, mirror=True); ch.cyl(.026, .05, 'body', STEEL, T(*c), n=12, mirror=True)
    for i in range(3): a = i*2*pi/3+.5; ch.cyl(.005, .11, 'body', STEEL, frame((c[0]+.07*math.cos(a), c[1]-.012, c[2]+.07*math.sin(a)), (math.cos(a), 0, math.sin(a))), n=6, mirror=True)
    for i in range(3): a = i*2*pi/3; ch.loft([(.015, .020, .004, 2.4), (.06, .030, .004, 2.4), (.112, .018, .003, 2.4)], 'rotor.l', BARE, T(c[0], c[1]+.006, c[2]) @ R('Y', a) @ frame((0, 0, 0), X, (0, 1, .35)), n=8, mirror=True)
    bn('muzzle', 'body', (0, -.115, .15)); ch.rbox(.05, .05, .09, .012, 'body', B, T(0, -.10, .03), n=12); ch.lathe([(.020, -.05), (.020, .06), (.026, .07), (.026, .09), (.012, .09)], 'body', STEEL, frame((0, -.115, .07), Z), n=14); ch.ball(.011, 'muzzle', GLOW, T(0, -.115, .158), n=8, m=6)
    ch.lathe([(.020, 0), (.012, .06), (1e-4, .16)], 'body', BARE, frame((0, -.01, -.19), (0, -.25, -1)), n=8); ch.tube([(.05, -.06, -.02), (.085, -.13, .0), (.07, -.19, .05)], .007, 'body', STEEL, n=6, mirror=True); vein(ch, 'body', [(.07, .05, .07), (.095, .01, .03), (.085, -.03, -.03)], .005, mirror=True)
    return ch


# ================================================================ Saksağan: the market thief, a magpie in navy and white
def saksagan():
    ch = Char('saksagan', seed=64, lod=.72, size=1.35, rust=.16, wear=.42, stains=.35, paint=(.15, .19, .34), accent=(.84, .83, .78), steel=(.17, .175, .20))
    humanoid(ch, hips=.50, leg=(.070, .035), thigh=.225, shin=.215, foot=.10, spine=.075, chest=.115, arm=(.145, .10), upper=.17, lower=.17, wrist=.04, neck=.19)
    b = ch.bpos; C0 = T(0, b('chest')[1], 0); o = C0[:3, 3]
    ch.loft([(-.05, .08, .08, 2.8), (-.04, .125, .115, 2.8), (.02, .155, .14, 2.8), (.045, .10, .095, 2.8)], 'hips', B, T(*b('hips')), n=20); waist(ch, .042, .545, .61, 4)
    ch.loft([(-.085, .10, .10, 2.4), (-.07, .15, .15, 2.4), (-.005, .21, .195, 2.4), (.065, .235, .20, 2.4), (.125, .19, .165, 2.3), (.155, .10, .10, 2.2)], 'chest', A, C0, n=26, seams=[lambda x, y, z: np.where(z > 0, y-.09+np.abs(x)*.5, 9)])
    ch.loft([(-.065, .09, .05, 2.4, 0, .055), (.0, .15, .07, 2.4, 0, .072), (.06, .15, .06, 2.4, 0, .077), (.10, .08, .04, 2.3, 0, .066)], 'chest', B, C0, n=20, seams=[lambda x, y, z: x])      # white breast
    core(ch, tuple(o+np.array([0, .035, .104])), (0, 0, 1), .015, BRASS)
    # feathered collar and short wings on the shoulders
    for i in range(7):
        a = (i-3)*.42+pi; ch.plate([(-.030, 0), (.030, 0), (.034, -.07), (0, -.115), (-.034, -.07)], .008, 'chest', A if i % 2 else B, C0 @ T(0, .165, 0) @ R('Y', a) @ T(0, 0, .062) @ R('X', -.75), chip=.6)
    for i, (L, c) in enumerate(((.20, A), (.165, A), (.13, B))): ch.plate([(-.035, 0), (.035, 0), (.040, -L*.6), (.012, -L), (-.032, -L*.72)], .008, 'upperarm.l', c, T(*(b('upperarm.l')+np.array([.005+.028*i, .050-.004*i, -.012-.010*i]))) @ R('Y', pi) @ R('Z', 1.35+.10*i) @ R('X', .15), mirror=True, chip=.6)
    # long tail on the four spring bones
    p0 = np.array([0, b('hips')[1]+.05, -.075]); par = 'hips'
    for i in range(4):
        nm = f'scarf{i}'; q = p0+np.array([0, -.035*i, -.105*i]); ch.bone(nm, par, q); par = nm
        for dx, k in ((0, 1), (.036, .82), (-.036, .82)):
            M = frame(q+np.array([dx*(1+i*.45), -.003*(dx != 0), 0]), norm((-dx*1.2, .32, 1)), (0, 1, -.32)); e = -.145*k
            ch.plate([(-.026, .012), (.026, .012), (.029, e), (.0 if i == 3 else .014, e-(.05 if i == 3 else .008)), (-.029, e)], .007, nm, B if (i == 3 or (dx and i == 2)) else A, M, chip=.5)
    # loot sack
    ch.loft([(-.10, .07, .06, 2.2), (-.085, .15, .12, 2.3), (-.01, .19, .15, 2.3), (.06, .15, .12, 2.3), (.10, .06, .05, 2.1)], 'chest', RUB, C0 @ T(.02, .05, -.155) @ R('Z', .2), n=18); ch.ring(.030, .010, 'chest', BRASS, C0 @ T(.0, .145, -.15) @ R('Z', .2), n=12, m=5)
    ch.tube([o+np.array([-.02, .14, -.12]), o+np.array([-.09, .165, -.02]), o+np.array([-.085, .08, .095]), o+np.array([.05, -.05, .105]), o+np.array([.10, -.06, .02])], .010, 'chest', RUB, n=6)
    # head: round skull, goggle eyes, beak, crest
    hd = b('head'); K = T(*hd); ch.cyl(.026, .06, 'chest', RUB, T(hd[0], hd[1]-.01, hd[2]), n=12)
    ch.loft([(.0, .08, .09, 2.3), (.012, .13, .14, 2.3), (.06, .185, .20, 2.2), (.115, .19, .205, 2.1), (.165, .145, .16, 2.1), (.195, .07, .08, 2), (.20, .03, .03, 2)], 'head', A, K, n=26, seams=[lambda x, y, z: np.where(z < .03, y-.13, 9)])
    for ex in (.052, -.052): eye(ch, 'head', hd+np.array([ex, .105, .099]), norm((ex*6, .06, 1)), .041, rim=1.22, n=22)
    ch.loft([(0, .058, .046, 2.3), (.05, .042, .034, 2.2), (.105, .020, .016, 2.1), (.135, .006, .005, 2)], 'head', BRASS, frame(hd+np.array([0, .063, .088]), norm((0, -.16, 1)), Y), n=14, seams=[lambda x, y, z: z+.004])
    for i, (L, ry) in enumerate(((.13, 0), (.10, .45), (.10, -.45))): ch.plate([(-.014, 0), (.014, 0), (.017, L*.6), (0, L), (-.015, L*.55)], .007, 'head', B if i == 0 else A, K @ T(0, .185, -.02) @ R('Y', ry) @ R('X', -.85), chip=.5)
    ch.disc(.030, .022, 'head', frame(hd+np.array([.090, .09, -.02]), X), mirror=True, n=16)
    std_arm(ch, w=.66, fore=.92, sh_r=.042, hand_size=.92); std_leg(ch, w=.66, shin=.92, foot=(.082, .15, .060), hip_r=.040)
    return ch

CAST = dict(saksagan=(saksagan, 768), pas7=(pas7, 1024), kolos=(kolos, 1024), cakal=(cakal, 768), hantal=(hantal, 768), gozcu=(gozcu, 768), siper=(siper, 768), avci=(avci, 768), onarici=(onarici, 768), bickin=(bickin, 768), saatli=(saatli, 512), vizilti=(vizilti, 512))
