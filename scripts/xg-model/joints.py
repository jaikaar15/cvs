"""Dump XGBot's joints and mechanism geometry (inches, robot frame: +X forward/claw, +Y left, +Z up, floor origin)
from the XGBot Blender build (xgbotvexiq/blender/xgbot.py), for CVS.

  blender -b --factory-startup -P scripts/xg-model/joints.py -- <xgbotvexiq/blender dir> <out.json>

Only the build records are made (XGBot().build_robot()); no Blender objects are created or saved. Each body pose in
the build is: world = parent_world @ local, local = rotation about `axis` through `origin` by `value` (revolute) or a
translation along `axis` by `value` (prismatic). value 0 = the build pose = the pose xgbot_robot.blend is saved in."""
import bpy, sys, os, json, math
args = sys.argv[sys.argv.index('--') + 1:]
src, out = args[0], args[1]
sys.path.insert(0, src)
import vexlib as V, xgbot
from mathutils import Vector

bpy.ops.wm.read_factory_settings(use_empty=True)
V.setup_scene_units()
r = xgbot.XGBot()
r.build_robot()

v3 = lambda v: [round(float(c), 6) for c in v]
bodies = {n: {'parent': b.parent, 'joint': b.joint, 'origin': v3(b.origin), 'axis': v3(b.axis)} for n, b in r.bodies.items()}
claw = {side: {k: (v3(v) if hasattr(v, 'x') else v) for k, v in g.items()} for side, g in r.claw_geo.items()}
SH = xgbot.SH
data = {
    'source': 'xgbotvexiq/blender/xgbot.py (XGBot v5) + xgbot_robot.blend',
    'bodies': bodies,
    'claw': {'geo': claw, 'm': v3(r.claw_m), 'f': v3(r.claw_f), 'spine': v3(r.claw_S0),
             'restDeg': xgbot.CLAW_REST, 'dropDeg': xgbot.CLAW_DROP, 'closeStopDeg': xgbot.CLAW_CLOSE_STOP,
             'pivot': v3(xgbot.P_CLAW), 'cylRetracted': 2.0, 'cylExtended': 3.0},
    'gate': {'G0': v3(r.gate_G0 + SH), 'B': v3(r.gate_B + SH), 'psi0': r.gate_psi0, 'e0': r.gate_e0},
    'cata': {'pivot': v3(xgbot.P_CATA + SH), 'cockedDeg': xgbot.CATA_COCKED, 'l3StopDeg': xgbot.CATA_L3,
             'levelDeg': xgbot.CATA_LEVEL, 'bandAnchor': v3(xgbot.BAND_ANCHOR + SH), 'tail': v3(r.cata_tail + SH),
             'ropeAttach': v3(r.rope_attach + SH), 'bagRest': v3(r.bag_rest + SH), 'armY': xgbot.ARM_Y,
             'winch': v3(xgbot.W_CH + SH), 'spoolR': 0.53, 'l3Stop': v3(xgbot.L3_STOP + SH)},
    'drive': {'axlesX': list(xgbot.AXLES), 'axleZ': xgbot.ZC, 'wheelY': 4.025, 'gear': '36T motor -> 12T wheel'},
}
os.makedirs(os.path.dirname(out), exist_ok=True)
with open(out, 'w') as fh:
    json.dump(data, fh, indent=1)
print('wrote', out, len(bodies), 'bodies')
