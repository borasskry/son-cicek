"""python tools/blender/build.py [role ...] : model, bake and write public/models/<role>.glb"""
import os, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import bake, export
from robots import CAST
from props import props
CAST['props'] = (props, 2048)
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'public', 'models')
fast = '--fast' in sys.argv      # 512 px, noisy occlusion: for shaping
for r in [a for a in sys.argv[1:] if a[0] != '-'] or CAST:
    t = time.time(); fn, size = CAST[r]; ch = fn(); print('model', round(time.time()-t, 1)); size = (1024 if r == 'props' else 512) if fast else size; bake(ch, size, 2 if fast else 8); export(ch, os.path.join(out, r+'.glb'), tex=size); print(r, round(time.time()-t, 1), 's')
