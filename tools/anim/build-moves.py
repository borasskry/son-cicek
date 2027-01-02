"""Packs the KayKit Character Animations clips we use (Kay Lousberg, CC0 1.0) into public/models/moves.bin.

  python tools/anim/build-moves.py <dir with rig-medium-*.glb / rig-large-*.glb / mannequin-*.glb>
The GLBs come from the npm package @nice2dev/assets-3d-games (files/kaykit-animations), which repackages the CC0 pack.

Every clip is resampled to 30 fps local rotations (int16) for 20 bones plus the hips offset, and `low`: how far the
lowest point of the source body is above the ground. The game re-grounds the clips with it on robots of any shape.
File: uint32 header length, JSON header, int16 data.
"""
import json, struct, sys, os, glob
import numpy as np
SIDE = ['upperarm', 'lowerarm', 'wrist', 'hand', 'upperleg', 'lowerleg', 'foot', 'toes']
BONES = ['hips', 'spine', 'chest', 'head'] + [b+s for s in ('.l', '.r') for b in SIDE]
WANT = {
 'medium': {  # our name: (clip, loop)
  'idle': ('Idle_A', 1), 'idle2': ('Idle_B', 1), 'walk': ('Walking_A', 1), 'walk2': ('Walking_B', 1), 'walkTired': ('Walking_C', 1), 'run': ('Running_A', 1), 'sprint': ('Running_B', 1), 'back': ('Walking_Backwards', 1),
  'strafeL': ('Running_Strafe_Left', 1), 'strafeR': ('Running_Strafe_Right', 1), 'sneak': ('Sneaking', 1), 'crouch': ('Crouching', 1), 'crawl': ('Crawling', 1), 'jumpUp': ('Jump_Start', 0), 'fall': ('Jump_Idle', 1), 'land': ('Jump_Land', 0),
  'dodgeF': ('Dodge_Forward', 0), 'dodgeB': ('Dodge_Backward', 0), 'dodgeL': ('Dodge_Left', 0), 'dodgeR': ('Dodge_Right', 0), 'hitA': ('Hit_A', 0), 'hitB': ('Hit_B', 0), 'deathA': ('Death_A', 0), 'deathB': ('Death_B', 0),
  'guard': ('Melee_Unarmed_Idle', 1), 'punch': ('Melee_Unarmed_Attack_Punch_A', 0), 'kick': ('Melee_Unarmed_Attack_Kick', 0), 'chop': ('Melee_1H_Attack_Chop', 0), 'sliceD': ('Melee_1H_Attack_Slice_Diagonal', 0), 'sliceH': ('Melee_1H_Attack_Slice_Horizontal', 0),
  'stab': ('Melee_1H_Attack_Stab', 0), 'jumpChop': ('Melee_1H_Attack_Jump_Chop', 0), 'chop2': ('Melee_2H_Attack_Chop', 0), 'spin': ('Melee_2H_Attack_Spin', 0), 'whirl': ('Melee_2H_Attack_Spinning', 1), 'dualChop': ('Melee_Dualwield_Attack_Chop', 0), 'dualSlice': ('Melee_Dualwield_Attack_Slice', 0), 'dualStab': ('Melee_Dualwield_Attack_Stab', 0),
  'block': ('Melee_Blocking', 1), 'blockHit': ('Melee_Block_Hit', 0), 'bash': ('Melee_Block_Attack', 0), 'aim1': ('Ranged_1H_Aiming', 1), 'shoot1': ('Ranged_1H_Shoot', 0), 'aim2': ('Ranged_2H_Aiming', 1), 'shoot2': ('Ranged_2H_Shoot', 0), 'raise': ('Ranged_Magic_Raise', 0), 'cast': ('Ranged_Magic_Spellcasting', 1),
  'throw': ('Throw', 0), 'interact': ('Interact', 0), 'pickup': ('PickUp', 0), 'use': ('Use_Item', 0), 'work': ('Working_A', 1), 'rise': ('Spawn_Ground', 0), 'lie': ('Lie_Idle', 1), 'lieDown': ('Lie_Down', 0), 'standUp': ('Lie_StandUp', 0), 'sit': ('Sit_Floor_Idle', 1),
  'zIdle': ('Skeletons_Idle', 1), 'zWalk': ('Skeletons_Walking', 1), 'taunt': ('Skeletons_Taunt', 0), 'zAwaken': ('Skeletons_Awaken_Floor', 0), 'zOff': ('Skeletons_Inactive_Standing_Pose', 0), 'zStart': ('Skeletons_Awaken_Standing', 0), 'zDeath': ('Skeletons_Death', 0), 'cheer': ('Cheering', 1), 'wave': ('Waving', 1)},
 'large': {
  'idle': ('Idle_A', 1), 'idle2': ('Idle_B', 1), 'walk': ('Walking_A', 1), 'run': ('Running_A', 1), 'deathA': ('Death_A', 0), 'hitA': ('Hit_A', 0), 'dodgeF': ('Dodge_Forward', 0), 'dodgeB': ('Dodge_Backwards', 0), 'dodgeL': ('Dodge_Left', 0), 'dodgeR': ('Dodge_Right', 0),
  'guard': ('Melee_Unarmed_Idle', 1), 'punch': ('Melee_Unarmed_Punch', 0), 'kick': ('Melee_Unarmed_Kick', 0), 'smash': ('Melee_Unarmed_Smash', 0), 'slam2': ('Melee_2H_Slam', 0), 'chop2': ('Melee_2H_Attack', 0), 'slash': ('Melee_1H_Slash', 0), 'stab': ('Melee_1H_Stab', 0),
  'dualSlice': ('Melee_Dualwield_Slash', 0), 'dualCombo': ('Melee_Dualwield_SlashCombo', 0), 'block': ('Melee_Blocking', 1), 'blockHit': ('Melee_Block_Hit', 0), 'bash': ('Melee_Block_Attack', 0), 'taunt': ('Flexing', 0)}}

def read(f):
    b = open(f, 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20+n]); bn = b[28+n:]
    def acc(i):
        a = j['accessors'][i]; v = j['bufferViews'][a['bufferView']]; dt, sz = {5126: ('<f4', 4), 5122: ('<i2', 2), 5121: ('u1', 1), 5123: ('<u2', 2), 5120: ('i1', 1), 5125: ('<u4', 4)}[a['componentType']]; k = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}[a['type']]
        o = v.get('byteOffset', 0)+a.get('byteOffset', 0); st = v.get('byteStride', sz*k); x = np.stack([np.frombuffer(bn, dt, k, o+st*q) for q in range(a['count'])]).astype(float)
        if a.get('normalized'): x = np.maximum(x/{5122: 32767, 5120: 127, 5121: 255, 5123: 65535}[a['componentType']], -1)
        return x
    return j, acc
def nq(q): return q/np.linalg.norm(q, axis=-1, keepdims=True)
def slerp(a, b, t):
    d = np.dot(a, b); b = -b if d < 0 else b; d = abs(d)
    if d > .9995: return nq(a+(b-a)*t)
    th = np.arccos(d); return (np.sin((1-t)*th)*a+np.sin(t*th)*b)/np.sin(th)
def mul(a, b):
    ax, ay, az, aw = a; bx, by, bz, bw = b
    return np.array([aw*bx+ax*bw+ay*bz-az*by, aw*by-ax*bz+ay*bw+az*bx, aw*bz+ax*by-ay*bx+az*bw, aw*bw-ax*bx-ay*by-az*bz])
def mat(q):
    x, y, z, w = q; return np.array([[1-2*(y*y+z*z), 2*(x*y-z*w), 2*(x*z+y*w)], [2*(x*y+z*w), 1-2*(x*x+z*z), 2*(y*z-x*w)], [2*(x*z-y*w), 2*(y*z+x*w), 1-2*(x*x+y*y)]])

src = sys.argv[1]; head = dict(fps=30, bones=BONES, source='KayKit Character Animations, Kay Lousberg (www.kaylousberg.com), CC0 1.0', rigs={}); data = []; off = 0
for rig, want in WANT.items():
    j, acc = read(f'{src}/mannequin-{rig}.glb'); ix = {n['name']: i for i, n in enumerate(j['nodes'])}; par = {c: i for i, n in enumerate(j['nodes']) for c in n.get('children', [])}
    rest = {b: (np.array(j['nodes'][ix[b]].get('translation', [0, 0, 0]), float), nq(np.array(j['nodes'][ix[b]].get('rotation', [0, 0, 0, 1]), float))) for b in ['root']+BONES}
    parent = {b: j['nodes'][par[ix[b]]]['name'] for b in BONES}
    # support points of the mannequin per bone, in bone space
    sk = j['skins'][0]; ibm = acc(sk['inverseBindMatrices']).reshape(-1, 4, 4).transpose(0, 2, 1); names = [j['nodes'][i]['name'] for i in sk['joints']]; dirs = nq(np.array([(x, y, z) for x in (-1, 0, 1) for y in (-1, 0, 1) for z in (-1, 0, 1) if x or y or z], float)); pts = {}
    for pr in [p for m in j['meshes'] for p in m['primitives']]:
        P = acc(pr['attributes']['POSITION']); J = acc(pr['attributes']['JOINTS_0']).astype(int); W = acc(pr['attributes']['WEIGHTS_0']); dom = J[np.arange(len(J)), W.argmax(1)]
        for k, nm in enumerate(names):
            m = dom == k
            if m.any() and (nm in BONES): v = (ibm[k, :3, :3]@P[m].T).T+ibm[k, :3, 3]; pts.setdefault(nm, []).append(v)
    pts = {k: (lambda v: v[np.unique((v@dirs.T).argmax(0))])(np.concatenate(v)) for k, v in pts.items()}
    clips = {}
    for f in sorted(glob.glob(f'{src}/rig-{rig}-*.glb')):
        g, ac = read(f); nm = {i: n['name'] for i, n in enumerate(g['nodes'])}
        for a in g['animations']: clips[a['name']] = (g, ac, nm, a)
    R = head['rigs'][rig] = dict(hips=float(rest['hips'][0][1]), leg=float(np.linalg.norm(rest['lowerleg.l'][0])+np.linalg.norm(rest['foot.l'][0])), clips={})
    R['legs'] = [[[round(float(x), 5) for x in rest[b+sd][0]] for b in ('upperleg', 'lowerleg', 'foot')] for sd in ('.l', '.r')]   # lets the game solve the legs for other proportions
    def fk(rot, hp):
        w = {}; low = 1e9; out = {}
        for b in BONES:
            p = parent[b]; q = rot[b]; t = hp if b == 'hips' else rest[b][0]; w[b] = (t, q) if p == 'root' else (w[p][0]+mat(w[p][1])@t, mul(w[p][1], q))
            if b in pts: low = min(low, ((mat(w[b][1])@pts[b].T).T+w[b][0])[:, 1].min())
        return w, low
    low0 = fk({b: rest[b][1] for b in BONES}, rest['hips'][0])[1]
    for name, (clip, loop) in want.items():
        g, ac, nm, a = clips[clip]; tr = {}; dur = 0
        for c in a['channels']: s = a['samplers'][c['sampler']]; t = ac(s['input']).ravel(); dur = max(dur, t[-1]); tr[(nm[c['target']['node']], c['target']['path'])] = (t, ac(s['output']))
        n = max(1, int(round(dur*30)))+1; fr = np.zeros((n, len(BONES)*4+4)); last = {}
        def at(b, path, t, d):
            if (b, path) not in tr: return d
            ts, v = tr[(b, path)]; i = int(np.clip(np.searchsorted(ts, t, 'right')-1, 0, max(len(ts)-2, 0)))
            if len(ts) == 1: return v[0]
            u = np.clip((t-ts[i])/max(ts[i+1]-ts[i], 1e-6), 0, 1); return slerp(nq(v[i]), nq(v[i+1]), u) if path == 'rotation' else v[i]+(v[i+1]-v[i])*u
        for k in range(n):
            t = min(k/30, dur); rot = {b: at(b, 'rotation', t, rest[b][1]) for b in BONES}; rt, rq = at('root', 'translation', t, rest['root'][0]), at('root', 'rotation', t, rest['root'][1])
            hp = at('hips', 'translation', t, rest['hips'][0]); hp = rt+mat(nq(rq))@hp; rot['hips'] = mul(nq(rq), rot['hips'])
            w, low = fk(rot, hp)
            for b_i, b in enumerate(BONES):
                q = rot[b]
                if b in last and np.dot(q, last[b]) < 0: q = -q
                last[b] = q; fr[k, b_i*4:b_i*4+4] = q*32767
            fr[k, -4:-1] = (hp-rest['hips'][0])*8000; fr[k, -1] = (low-low0)*8000
        arr = np.clip(np.round(fr), -32767, 32767).astype('<i2'); data.append(arr.tobytes()); R['clips'][name] = [off, n, loop]; off += arr.size
js = json.dumps(head, separators=(',', ':')).encode(); js += b' '*((-4-len(js)) % 4)
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'public', 'models', 'moves.bin')
with open(out, 'wb') as f: f.write(struct.pack('<I', len(js))+js+b''.join(data))
print({k: len(v['clips']) for k, v in head['rigs'].items()}, os.path.getsize(out)//1024, 'KB')
