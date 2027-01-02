"""KayKit-compatible humanoid skeletons (rest orientations only; proportions are ours) so CC0 clips play unchanged."""
import numpy as np
from kit import qmul, qmat
# local rest rotations of KayKit's Rig_Medium / Rig_Large (left side; the right side mirrors them)
LEG = {'medium': [(1, 0, 0, .017), (.106, 0, 0, .994), (-.455, 0, 0, .890), (0, .920, -.391, 0)], 'large': [(1, 0, 0, .014), (.078, 0, 0, .997), (-.433, 0, 0, .901), (0, .920, -.391, 0)]}
ARM = [(-.514, -.485, -.485, .514), (0, 0, -.055, .998), (0, 0, .027, 1), (0, 0, 0, 1)]
def n(q): q = np.array(q, float); return q/np.linalg.norm(q)
def humanoid(ch, rig='medium', hips=.5, leg=(.105, .07), thigh=.235, shin=.23, foot=.115, spine=.1, chest=.16, arm=(.205, .175), upper=.185, lower=.185, wrist=.045, neck=.26, zs=0.0, neckz=0.0, armz=0.0):
    I = (0, 0, 0, 1); b = ch.bone
    b('root', None, (0, 0, 0)); b('hips', 'root', (0, hips, 0)); b('spine', 'hips', (0, hips+spine, zs)); b('chest', 'spine', (0, hips+spine+chest, zs)); b('head', 'chest', (0, hips+spine+chest+neck, zs+neckz))
    for s, sg in (('.l', 1), ('.r', -1)):
        m = (lambda q: n(q)) if sg > 0 else (lambda q: n((q[0], -q[1], -q[2], q[3])))
        q = n(I); p = np.array([sg*leg[0], hips+leg[1], 0.0])
        for name, par, ln, lq in (('upperleg', 'hips', thigh, LEG[rig][0]), ('lowerleg', 'upperleg'+s, shin, LEG[rig][1]), ('foot', 'lowerleg'+s, foot, LEG[rig][2]), ('toes', 'foot'+s, 0, LEG[rig][3])):
            q = n(qmul(q, n(lq))); b(name+s, par, p, q); p = p+qmat(q)[:, 1]*ln
        q = n(I); p = np.array([sg*arm[0], hips+spine+chest+arm[1], zs+armz])
        for name, par, ln, lq in (('upperarm', 'chest', upper, ARM[0]), ('lowerarm', 'upperarm'+s, lower, ARM[1]), ('wrist', 'lowerarm'+s, wrist, ARM[2]), ('hand', 'wrist'+s, 0, ARM[3])):
            q = n(qmul(q, m(lq))); b(name+s, par, p, q); p = p+qmat(q)[:, 1]*ln
    return ch
