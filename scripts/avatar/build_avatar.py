"""Blender (4.2, headless) script: one Microsoft Rocketbox character (MIT, github.com/microsoft/Microsoft-Rocketbox) with an idle
and a walk clip, as one GLB for the tour's optional walking avatar (owner, 12 Dec: "add a photorealistic one for fun from
settings"). Run by .github/workflows/avatar.yml:
    blender -b -P build_avatar.py -- <character.fbx> <idle.fbx> <walk.fbx> <out.glb> <preview.png>
The character FBX keeps its textures beside it (the workflow puts the TGAs there). Only the most detailed mesh is kept,
textures go to 1024 px, the clips are 'idle' and 'walk' (idle from the '_static' exports; the walk from '_xy' with its travel removed), and a preview is rendered."""
import bpy, sys, os, math
sys.stdout.reconfigure(line_buffering=True)                          # prints survive a crash later (the preview)

a = sys.argv[sys.argv.index('--') + 1:]
CHAR, IDLE, WALK, OUT, PREV = a[:5]
bpy.ops.wm.read_factory_settings(use_empty=True)


def imp(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.fbx(filepath=path, automatic_bone_orientation=False, use_anim=True, ignore_leaf_bones=False)
    return [o for o in bpy.data.objects if o not in before]


ch = imp(CHAR)
arm = next(o for o in ch if o.type == 'ARMATURE')
meshes = [o for o in ch if o.type == 'MESH']
print('character objects:', [(o.name, o.type, len(o.data.polygons) if o.type == 'MESH' else '') for o in ch])
# Rocketbox FBX carry LOD meshes; keep the most detailed of each part (names end in LOD0 / hipoly, or simply keep the largest set)
lods = [o for o in meshes if 'lod' in o.name.lower() and not o.name.lower().rstrip('0123456789').endswith('lod')]
low = [o for o in meshes if any(k in o.name.lower() for k in ('lod1', 'lod2', 'lod3', 'lod4', 'lowpoly', 'low_poly'))]
for o in low: bpy.data.objects.remove(o, do_unlink=True)
meshes = [o for o in bpy.data.objects if o.type == 'MESH']
print('meshes kept:', [(o.name, len(o.data.polygons)) for o in meshes])
if arm.animation_data and arm.animation_data.action: arm.animation_data.action = None    # the character file's own pose take

acts = {}
for name, path in (('idle', IDLE), ('walk', WALK)):
    objs = imp(path)
    src = next((o for o in objs if o.type == 'ARMATURE' and o.animation_data and o.animation_data.action), None)
    assert src, f'no animated armature in {path}'
    act = src.animation_data.action; act.name = name; act.use_fake_user = True; acts[name] = act
    print(name, 'frames', tuple(act.frame_range), 'curves', len(act.fcurves))
    for o in objs: bpy.data.objects.remove(o, do_unlink=True)

# in place: the walk clip travels (the '_xy' export); the root's steady drift is taken out of every location channel of Bip01
# (value minus the straight line from its first to its last key), so its bob and sway stay and the travel goes
for act in acts.values():
    for fc in act.fcurves:
        if (fc.data_path == 'location' or (fc.data_path.endswith('location') and '"Bip01"' in fc.data_path)) and len(fc.keyframe_points) > 1:   # the armature object (glTF node Bip01) or its root bone
            k0, k1 = fc.keyframe_points[0].co, fc.keyframe_points[-1].co
            span = (k1[0] - k0[0]) or 1.0; d = k1[1] - k0[1]
            if abs(d) < 1e-4: continue
            for k in fc.keyframe_points:
                off = k0[1] + d * (k.co[0] - k0[0]) / span
                k.co[1] -= off - k0[1]; k.handle_left[1] -= off - k0[1]; k.handle_right[1] -= off - k0[1]
            print(act.name, fc.data_path, fc.array_index, 'travel removed:', round(d, 3))

arm.animation_data_create()
for name, act in acts.items():
    tr = arm.animation_data.nla_tracks.new(); tr.name = name
    st = tr.strips.new(name, int(act.frame_range[0]), act); st.name = name
arm.animation_data.action = None

for img in bpy.data.images:                                              # 2048 -> 1024: phone budget
    if img.size[0] > 1024: img.scale(1024, 1024 * img.size[1] // max(1, img.size[0]))
for m in bpy.data.materials:                                             # specular maps are not used by glTF's metal/rough model
    if m.use_nodes:
        for n in list(m.node_tree.nodes):
            if n.type == 'TEX_IMAGE' and n.image and 'specular' in n.image.name.lower(): m.node_tree.nodes.remove(n)

bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_animations=True, export_animation_mode='NLA_TRACKS',
                          export_skins=True, export_image_format='AUTO', export_jpeg_quality=85, export_apply=False,
                          export_yup=True, export_def_bones=False)
print('GLB', OUT, round(os.path.getsize(OUT) / 1e6, 2), 'MB')

# preview: the walk at mid-cycle, from the front-left
arm.animation_data.action = acts['walk']; f = int(sum(acts['walk'].frame_range) / 2); bpy.context.scene.frame_set(f)
xs = [v for o in meshes for v in o.bound_box]; import mathutils
cen = sum((o.matrix_world @ mathutils.Vector(c) for o in meshes for c in o.bound_box), mathutils.Vector()) / (8 * len(meshes))
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); bpy.context.scene.collection.objects.link(cam)
h = max((o.matrix_world @ mathutils.Vector(c)).z for o in meshes for c in o.bound_box)
cam.location = (cen.x + h * 1.2, cen.y - h * 1.6, cen.z + h * 0.1); cam.rotation_euler = (math.radians(88), 0, math.radians(37))
bpy.context.scene.camera = cam
sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); bpy.context.scene.collection.objects.link(sun); sun.rotation_euler = (0.6, 0.2, 0.8)
sc = bpy.context.scene; sc.render.engine = 'BLENDER_WORKBENCH'; sc.display.shading.color_type = 'TEXTURE'; sc.display.shading.light = 'STUDIO'
sc.render.resolution_x, sc.render.resolution_y = 600, 800; sc.render.filepath = PREV
try: bpy.ops.render.render(write_still=True); print('preview', PREV)
except Exception as e: print('preview failed:', e)
print('height (scene units):', round(h, 3))
