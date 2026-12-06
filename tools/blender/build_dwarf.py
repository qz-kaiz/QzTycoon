"""
Builds the Dwarfland player dwarf and exports it as glTF binary.

Run from the repo root (Blender 4.x, headless):
    blender -b --factory-startup -P tools/blender/build_dwarf.py -- client/public/models/dwarf.glb

Design notes
- Chubby, rounded toy proportions after the style reference: big head, round glasses, red nose,
  huge white beard, brown cap, orange tunic with a belt, short legs and big boots.
- Rigid parts are parented to bones (no skinning). Three.js then only animates a handful of joint
  nodes, which is cheap for 8+ players, and the parts never stretch.
- Facing: the dwarf looks down Blender -Y, which the glTF exporter turns into +Z (the client's
  forward). Height is about 1.9 units (blocks).
- The tunic and sleeves share one material named "Tunic" so the client can tint it per player.
- Actions: Idle (loop), Walk (loop), Jump (pose held while airborne). Exported as named clips.
"""
import math
import sys

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

OUT = sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else "dwarf.glb"
FPS = 24


# ---------------------------------------------------------------- scene reset
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.fps = FPS


def srgb(hex_color: str):
    """Hex sRGB to the linear RGBA Blender's material inputs (and glTF factors) expect."""
    h = hex_color.lstrip("#")
    out = []
    for i in range(3):
        c = int(h[i * 2 : i * 2 + 2], 16) / 255.0
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return (*out, 1.0)


MATERIALS = {}


def material(name, hex_color, roughness=0.7, metallic=0.0, emission=None, emission_strength=0.0):
    if name in MATERIALS:
        return MATERIALS[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = srgb(hex_color)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if emission:
        bsdf.inputs["Emission Color"].default_value = srgb(emission)
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    MATERIALS[name] = m
    return m


SKIN = material("Skin", "#F5C3A6", 0.65)
BLUSH = material("Nose", "#F2877C", 0.55)
BEARD = material("Beard", "#F4F3EF", 0.9)
CAP = material("Cap", "#7A4A31", 0.85)
TUNIC = material("Tunic", "#F28A26", 0.75)
BELT = material("Belt", "#4A2D1E", 0.6)
BRASS = material("Brass", "#D2A24C", 0.35, metallic=0.8)
PANTS = material("Pants", "#6A4733", 0.8)
BOOT = material("Boot", "#4B3125", 0.6)
GLASSES = material("Glasses", "#8C5A2B", 0.3, metallic=0.7)
EYE_WHITE = material("EyeWhite", "#FFFFFF", 0.25)
IRIS = material("Iris", "#6E3B1C", 0.3)
PUPIL = material("Pupil", "#160C07", 0.2)
SPARKLE = material("Sparkle", "#FFFFFF", 0.2, emission="#FFFFFF", emission_strength=2.0)

PARTS = []  # (object, bone name)


def finish(obj, mat, bone, smooth=True):
    obj.data.materials.clear()
    obj.data.materials.append(mat)
    if smooth:
        for p in obj.data.polygons:
            p.use_smooth = True
    PARTS.append((obj, bone))
    return obj


def sphere(name, loc, scale, mat, bone, segments=20, rings=12, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segments, ring_count=rings, radius=1, location=loc)
    o = bpy.context.active_object
    o.name = name
    o.scale = scale
    o.rotation_euler = Euler([math.radians(a) for a in rot])
    return finish(o, mat, bone)


def capsule(name, start, end, radius, mat, bone, segments=16):
    """Cylinder with hemispherical caps between two points."""
    a, b = Vector(start), Vector(end)
    length = (b - a).length
    bm = bmesh.new()
    rings = 6
    verts_rings = []
    # Build along +Z from 0..length, then orient.
    profile = []
    for i in range(rings + 1):  # bottom cap
        t = -math.pi / 2 + (math.pi / 2) * i / rings
        profile.append((math.cos(t) * radius, math.sin(t) * radius))
    for i in range(rings + 1):  # top cap
        t = (math.pi / 2) * i / rings
        profile.append((math.cos(t) * radius, length + math.sin(t) * radius))
    for r, z in profile:
        ring = []
        for s in range(segments):
            ang = 2 * math.pi * s / segments
            ring.append(bm.verts.new((math.cos(ang) * r, math.sin(ang) * r, z)))
        verts_rings.append(ring)
    for i in range(len(verts_rings) - 1):
        r0, r1 = verts_rings[i], verts_rings[i + 1]
        for s in range(segments):
            s2 = (s + 1) % segments
            try:
                bm.faces.new((r0[s], r0[s2], r1[s2], r1[s]))
            except ValueError:
                pass
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    o = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(o)
    direction = (b - a).normalized()
    o.matrix_world = Matrix.Translation(a) @ direction.to_track_quat("Z", "Y").to_matrix().to_4x4()
    return finish(o, mat, bone)


def torus(name, loc, major, minor, mat, bone, rot=(0, 0, 0), scale=(1, 1, 1), major_seg=24, minor_seg=6):
    bpy.ops.mesh.primitive_torus_add(
        major_radius=major, minor_radius=minor, major_segments=major_seg, minor_segments=minor_seg, location=loc
    )
    o = bpy.context.active_object
    o.name = name
    o.rotation_euler = Euler([math.radians(a) for a in rot])
    o.scale = scale
    return finish(o, mat, bone)


def rounded_box(name, loc, size, bevel, mat, bone, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
    o = bpy.context.active_object
    o.name = name
    o.scale = size
    o.rotation_euler = Euler([math.radians(a) for a in rot])
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    mod = o.modifiers.new("bevel", "BEVEL")
    mod.width = bevel
    mod.segments = 3
    mod.limit_method = "NONE"
    bpy.ops.object.modifier_apply(modifier=mod.name)
    return finish(o, mat, bone)


# With stiffness 2 and threshold 0.6 a lone metaball's surface sits at ~0.575 of its radius.
MB_VISIBLE = 0.575


def metaball_mesh(name, elements, mat, bone, resolution=0.03, decimate=0.4):
    """
    Organic blob from metaball ellipsoids, converted to a decimated mesh (beard, mustache).
    elements: (center, visible half-sizes (x, y, z), rotation degrees (x, y, z)).
    """
    mb = bpy.data.metaballs.new(name)
    mb.resolution = resolution
    mb.render_resolution = resolution
    mb.threshold = 0.6
    o = bpy.data.objects.new(name, mb)
    bpy.context.collection.objects.link(o)
    for co, half, rot in elements:
        el = mb.elements.new(type="ELLIPSOID")
        el.co = co
        r = max(half) / MB_VISIBLE
        el.radius = r
        el.size_x, el.size_y, el.size_z = (h / max(half) for h in half)
        el.rotation = Euler([math.radians(a) for a in rot]).to_quaternion()
        el.stiffness = 2.0
    bpy.context.view_layer.objects.active = o
    for other in bpy.context.selected_objects:
        other.select_set(False)
    o.select_set(True)
    bpy.ops.object.convert(target="MESH")
    m = bpy.context.active_object
    m.name = name
    dec = m.modifiers.new("decimate", "DECIMATE")
    dec.ratio = decimate
    bpy.ops.object.modifier_apply(modifier=dec.name)
    return finish(m, mat, bone)


# ---------------------------------------------------------------- body parts
# Boots and legs
for side, x in (("L", 0.17), ("R", -0.17)):
    rounded_box(f"Boot.{side}", (x, -0.05, 0.1), (0.27, 0.38, 0.2), 0.08, BOOT, f"leg.{side}")
    capsule(f"Leg.{side}", (x, 0.0, 0.2), (x, 0.0, 0.44), 0.115, PANTS, f"leg.{side}")

# Tunic body: a chubby egg with a flared hem
sphere("Body", (0, 0, 0.74), (0.43, 0.39, 0.42), TUNIC, "chest", segments=24, rings=14)
torus("Hem", (0, 0, 0.42), 0.36, 0.08, TUNIC, "hips", scale=(1.0, 0.92, 0.8))
torus("Belt", (0, 0, 0.58), 0.405, 0.05, BELT, "hips", scale=(1.0, 0.93, 0.9), major_seg=28)
rounded_box("Buckle", (0, -0.385, 0.58), (0.15, 0.05, 0.12), 0.02, BRASS, "hips")
rounded_box("BuckleHole", (0, -0.41, 0.58), (0.07, 0.03, 0.05), 0.01, BELT, "hips")

# Arms: sleeve + mitten hand
for side, sx in (("L", 1), ("R", -1)):
    capsule(f"Sleeve.{side}", (sx * 0.38, -0.02, 0.98), (sx * 0.45, -0.04, 0.7), 0.105, TUNIC, f"arm.{side}")
    torus(f"Cuff.{side}", (sx * 0.452, -0.04, 0.68), 0.1, 0.035, TUNIC, f"arm.{side}", rot=(0, sx * -14, 0))
    sphere(f"Hand.{side}", (sx * 0.46, -0.05, 0.6), (0.095, 0.09, 0.1), SKIN, f"arm.{side}", segments=14, rings=8)
    sphere(f"Thumb.{side}", (sx * 0.43, -0.12, 0.63), (0.04, 0.04, 0.05), SKIN, f"arm.{side}", segments=10, rings=6)

# Head
HEAD_Z = 1.42
sphere("Head", (0, 0, HEAD_Z), (0.42, 0.4, 0.41), SKIN, "head", segments=28, rings=16)
for side, sx in (("L", 1), ("R", -1)):
    sphere(f"Ear.{side}", (sx * 0.41, 0.0, HEAD_Z), (0.07, 0.1, 0.13), SKIN, "head", segments=14, rings=8, rot=(0, 0, sx * -15))
    sphere(f"EarInner.{side}", (sx * 0.43, -0.02, HEAD_Z), (0.03, 0.06, 0.08), BLUSH, "head", segments=10, rings=6, rot=(0, 0, sx * -15))
    sphere(f"Cheek.{side}", (sx * 0.22, -0.31, HEAD_Z - 0.07), (0.09, 0.05, 0.07), BLUSH, "head", segments=12, rings=8)

# Eyes: white, iris, pupil, sparkle
EYE_Y = -0.33
for side, sx in (("L", 1), ("R", -1)):
    ex = sx * 0.155
    ez = HEAD_Z + 0.06
    sphere(f"Eye.{side}", (ex, EYE_Y, ez), (0.095, 0.06, 0.1), EYE_WHITE, "head", segments=16, rings=10)
    sphere(f"Iris.{side}", (ex - sx * 0.01, EYE_Y - 0.05, ez - 0.008), (0.066, 0.02, 0.07), IRIS, "head", segments=16, rings=8)
    sphere(f"Pupil.{side}", (ex - sx * 0.01, EYE_Y - 0.064, ez - 0.008), (0.038, 0.012, 0.042), PUPIL, "head", segments=12, rings=6)
    sphere(f"Sparkle.{side}", (ex - sx * 0.01 + 0.022, EYE_Y - 0.075, ez + 0.026), (0.016, 0.006, 0.016), SPARKLE, "head", segments=8, rings=4)

# Big round nose
sphere("Nose", (0, -0.42, HEAD_Z - 0.04), (0.11, 0.1, 0.1), BLUSH, "head", segments=18, rings=10)

# Round glasses: rims, bridge, arms
for side, sx in (("L", 1), ("R", -1)):
    torus(f"Rim.{side}", (sx * 0.155, -0.41, HEAD_Z + 0.06), 0.122, 0.013, GLASSES, "head", rot=(90, 0, 0), major_seg=24, minor_seg=4)
    capsule(f"Temple.{side}", (sx * 0.275, -0.39, HEAD_Z + 0.08), (sx * 0.41, -0.05, HEAD_Z + 0.09), 0.013, GLASSES, "head", segments=6)
capsule("Bridge", (-0.04, -0.445, HEAD_Z + 0.085), (0.04, -0.445, HEAD_Z + 0.085), 0.013, GLASSES, "head", segments=6)

# Bushy eyebrows and side hair
for side, sx in (("L", 1), ("R", -1)):
    sphere(f"Brow.{side}", (sx * 0.165, -0.355, HEAD_Z + 0.215), (0.125, 0.055, 0.05), BEARD, "head", segments=14, rings=8, rot=(0, sx * 10, 0))
    sphere(f"Hair.{side}", (sx * 0.365, 0.03, HEAD_Z + 0.12), (0.1, 0.18, 0.13), BEARD, "head", segments=14, rings=8)
    sphere(f"HairLow.{side}", (sx * 0.33, 0.16, HEAD_Z - 0.02), (0.1, 0.13, 0.12), BEARD, "head", segments=12, rings=8)
sphere("HairBack", (0, 0.27, HEAD_Z + 0.08), (0.34, 0.15, 0.17), BEARD, "head", segments=16, rings=8)

# Beard and mustache as organic blobs
metaball_mesh(
    "Beard",
    [
        ((0.0, -0.27, HEAD_Z - 0.22), (0.40, 0.21, 0.24), (0, 0, 0)),
        ((0.0, -0.36, HEAD_Z - 0.47), (0.33, 0.15, 0.24), (0, 0, 0)),
        ((0.0, -0.41, HEAD_Z - 0.64), (0.23, 0.12, 0.19), (0, 0, 0)),
        ((0.0, -0.43, HEAD_Z - 0.78), (0.1, 0.08, 0.09), (0, 0, 0)),
        ((0.36, -0.08, HEAD_Z - 0.03), (0.09, 0.14, 0.19), (0, 0, 0)),
        ((-0.36, -0.08, HEAD_Z - 0.03), (0.09, 0.14, 0.19), (0, 0, 0)),
    ],
    BEARD,
    "head",
)
metaball_mesh(
    "Mustache",
    [
        ((0.12, -0.47, HEAD_Z - 0.13), (0.14, 0.06, 0.065), (0, 12, 0)),
        ((-0.12, -0.47, HEAD_Z - 0.13), (0.14, 0.06, 0.065), (0, -12, 0)),
        ((0.27, -0.43, HEAD_Z - 0.2), (0.08, 0.05, 0.06), (0, 35, 0)),
        ((-0.27, -0.43, HEAD_Z - 0.2), (0.08, 0.05, 0.06), (0, -35, 0)),
    ],
    BEARD,
    "head",
    resolution=0.02,
    decimate=0.5,
)

# Beanie cap: dome, folded brim, and a floppy tip leaning back
bpy.ops.mesh.primitive_uv_sphere_add(segments=28, ring_count=16, radius=1, location=(0, 0.02, HEAD_Z + 0.12))
cap = bpy.context.active_object
cap.name = "Cap"
cap.scale = (0.455, 0.445, 0.4)
bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
bm = bmesh.new()
bm.from_mesh(cap.data)
bmesh.ops.bisect_plane(
    bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, 0.13), plane_no=(0, 0, 1), clear_inner=True
)
# Pull the crown up and back into a soft, slouchy point.
for v in bm.verts:
    if v.co.z > 0.2:
        k = (v.co.z - 0.2) / 0.2
        v.co.z += k * k * 0.1
        v.co.y += k * k * 0.1
bm.to_mesh(cap.data)
bm.free()
finish(cap, CAP, "head")
torus("CapBrim", (0, 0.02, HEAD_Z + 0.27), 0.425, 0.065, CAP, "head", scale=(1.0, 0.98, 0.9), major_seg=28, minor_seg=8, rot=(6, 0, 0))

# ---------------------------------------------------------------- armature
arm_data = bpy.data.armatures.new("DwarfRig")
rig = bpy.data.objects.new("Dwarf", arm_data)
scene.collection.objects.link(rig)
bpy.context.view_layer.objects.active = rig
for o in bpy.context.selected_objects:
    o.select_set(False)
rig.select_set(True)
bpy.ops.object.mode_set(mode="EDIT")

BONES = {
    # name: (head, tail, parent)
    "root": ((0, 0, 0), (0, 0, 0.2), None),
    "hips": ((0, 0, 0.46), (0, 0, 0.66), "root"),
    "chest": ((0, 0, 0.66), (0, 0, 1.0), "hips"),
    "head": ((0, 0, 1.05), (0, 0, 1.6), "chest"),
    "arm.L": ((0.38, -0.02, 0.98), (0.46, -0.05, 0.6), "chest"),
    "arm.R": ((-0.38, -0.02, 0.98), (-0.46, -0.05, 0.6), "chest"),
    "leg.L": ((0.17, 0, 0.46), (0.17, 0, 0.1), "hips"),
    "leg.R": ((-0.17, 0, 0.46), (-0.17, 0, 0.1), "hips"),
}
for name, (head, tail, parent) in BONES.items():
    b = arm_data.edit_bones.new(name)
    b.head, b.tail = head, tail
    b.roll = 0
    if parent:
        b.parent = arm_data.edit_bones[parent]
bpy.ops.object.mode_set(mode="OBJECT")

# Parent each part rigidly to its bone, keeping its world transform.
for obj, bone in PARTS:
    world = obj.matrix_world.copy()
    obj.parent = rig
    obj.parent_type = "BONE"
    obj.parent_bone = bone
    obj.matrix_world = world

# ---------------------------------------------------------------- animation
rig.animation_data_create()


def key_pose(action, frame, pose):
    """pose: {bone: {"rot": (x, y, z) degrees, "loc": (x, y, z), "scale": (x, y, z)}}"""
    rig.animation_data.action = action
    for pb in rig.pose.bones:
        pb.rotation_mode = "XYZ"
        spec = pose.get(pb.name, {})
        pb.rotation_euler = Euler([math.radians(a) for a in spec.get("rot", (0, 0, 0))])
        pb.location = spec.get("loc", (0, 0, 0))
        pb.scale = spec.get("scale", (1, 1, 1))
        pb.keyframe_insert("rotation_euler", frame=frame, group=pb.name)
        pb.keyframe_insert("location", frame=frame, group=pb.name)
        pb.keyframe_insert("scale", frame=frame, group=pb.name)


def make_action(name, frames, pose_fn):
    act = bpy.data.actions.new(name)
    act.use_fake_user = True
    for f in frames:
        key_pose(act, f, pose_fn(f))
    for fc in act.fcurves:
        for kp in fc.keyframe_points:
            kp.interpolation = "BEZIER"
            kp.handle_left_type = kp.handle_right_type = "AUTO_CLAMPED"
    track = rig.animation_data.nla_tracks.new()
    track.name = name
    track.strips.new(name, int(frames[0]), act)
    rig.animation_data.action = None
    return act


# Bone-local axes: for bones pointing up (+Z) and down (-Z) alike, rotation about local X swings
# the limb forward/back; rotation about local Z twists, about local Y rolls around the bone.
WALK_LEN = 16  # frames per stride cycle (0.67 s at 24 fps)


def walk_pose(f):
    t = (f % WALK_LEN) / WALK_LEN * 2 * math.pi
    s = math.sin(t)
    bob = abs(math.cos(t))
    return {
        "root": {"loc": (0, 0, 0)},
        "hips": {"loc": (0, 0.045 * bob, 0), "rot": (0, 8 * s, 4 * s)},
        "chest": {"rot": (6, -6 * s, -3 * s)},
        "head": {"rot": (-4 + 3 * bob, 3 * s, 2 * s)},
        "leg.L": {"rot": (-38 * s, 0, 0)},
        "leg.R": {"rot": (38 * s, 0, 0)},
        "arm.L": {"rot": (34 * s, 0, 8)},
        "arm.R": {"rot": (-34 * s, 0, -8)},
    }


IDLE_LEN = 48  # 2 s breathing loop


def idle_pose(f):
    t = (f % IDLE_LEN) / IDLE_LEN * 2 * math.pi
    s = math.sin(t)
    return {
        "hips": {"loc": (0, -0.012 * (1 - math.cos(t)) / 2, 0)},
        "chest": {"scale": (1 + 0.025 * (1 - math.cos(t)) / 2, 1, 1 + 0.025 * (1 - math.cos(t)) / 2), "rot": (2 * s, 0, 0)},
        "head": {"rot": (-2 * s, 0, 3 * math.sin(t + 1.0))},
        "arm.L": {"rot": (3 * s, 0, 6 + 2 * s)},
        "arm.R": {"rot": (3 * s, 0, -6 - 2 * s)},
    }


def jump_pose(f):
    # Frame 0: launch stretch. Frame 6+: tucked, arms up, held while airborne.
    k = min(1.0, f / 6)
    return {
        "hips": {"rot": (-6 * k, 0, 0)},
        "chest": {"rot": (-8 * k, 0, 0)},
        "head": {"rot": (10 * k, 0, 0)},
        "leg.L": {"rot": (50 * k, 0, 0)},
        "leg.R": {"rot": (-15 * k, 0, 0)},
        "arm.L": {"rot": (-30 * k, 0, 70 * k)},
        "arm.R": {"rot": (-30 * k, 0, -70 * k)},
    }


make_action("Idle", list(range(0, IDLE_LEN + 1, 6)), idle_pose)
make_action("Walk", list(range(0, WALK_LEN + 1, 2)), walk_pose)
make_action("Jump", [0, 3, 6, 10], jump_pose)

# Rest pose for the export bind.
for pb in rig.pose.bones:
    pb.rotation_euler = (0, 0, 0)
    pb.location = (0, 0, 0)
    pb.scale = (1, 1, 1)

tris = sum(len(o.data.polygons) for o, _ in PARTS)
print(f"[dwarf] parts={len(PARTS)} faces={tris}")

# ---------------------------------------------------------------- export
bpy.ops.export_scene.gltf(
    filepath=OUT,
    export_format="GLB",
    export_apply=True,
    export_yup=True,
    export_animations=True,
    export_animation_mode="ACTIONS",
    export_force_sampling=True,
    export_frame_step=1,
    export_def_bones=False,
    export_optimize_animation_size=True,
    export_materials="EXPORT",
    export_extras=False,
)
print(f"[dwarf] wrote {OUT}")
