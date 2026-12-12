"""Export XGBot (xgbotvexiq/blender/xgbot_robot.blend, VEX IQ CAD, personal/educational use) for CVS.

  blender -b <xgbot_robot.blend> -P scripts/xg-model/export.py -- <out.glb>

Keeps the rig: the `body_<name>` empties (all at identity = the build pose) with every part parented to its body and
its `body`, `kind`, `part_no` custom properties as glTF extras. Units stay Blender units = inches (the renderer scales
by 0.0254); Z stays up. Removed, because CVS has them live or draws them itself every frame:
  * the two posed bags (kind 'bag');
  * the catapult bands and the winch rope (rebuilt between their anchors each frame in xgVisual.ts);
  * the claw air lines that ride the flip arm (tube_claw_*): they are chassis-parented meshes shaped for the build
    pose only, so they would hang in the air once the arm moves.
Each shared part mesh is reduced losslessly first: coplanar faces are merged (CAD plates and beams are mostly flat
faces split into many triangles); curved surfaces keep their tessellation."""
import bpy, bmesh, sys, os, math
out = sys.argv[sys.argv.index('--') + 1]

drop = [o for o in bpy.data.objects if o.type == 'MESH' and (
    o.get('kind') == 'bag' or o.name.startswith(('band_cata', 'rope', 'tube_claw_')))]
for o in drop:
    bpy.data.objects.remove(o, do_unlink=True)

before = after = 0
for me in {o.data for o in bpy.data.objects if o.type == 'MESH'}:
    bm = bmesh.new()
    bm.from_mesh(me)
    before += sum(len(f.verts) - 2 for f in bm.faces)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.dissolve_limit(bm, angle_limit=math.radians(0.5), use_dissolve_boundaries=False,
                             verts=bm.verts, edges=bm.edges, delimit={'NORMAL'})
    bmesh.ops.triangulate(bm, faces=bm.faces)
    after += len(bm.faces)
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = False
print(f'removed {len(drop)} objects; triangles {before} -> {after}')

os.makedirs(os.path.dirname(out), exist_ok=True)
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_yup=False, export_extras=True,
                          export_apply=False, export_cameras=False, export_lights=False, use_selection=False,
                          export_animations=False, export_normals=True, export_texcoords=False)
print('wrote', out, os.path.getsize(out) // 1024, 'KB')
