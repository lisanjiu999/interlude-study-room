"""Parametric 3D Clay & Freestyle Linework Blockout for 'Whale-Song Sunroom' (A3).
Run via:
  D:\\tools\\jianmo\\blender\\blender.exe --background --python docs/whale-sunroom-handoff/graybox_blockout.py

Outputs mathematically locked 1920x1200 (16:10) dual-camera Clay + AO + Freestyle contour
reference images (sofa & computer views) plus upscaled 1920x1200 HD color key-art reference.
"""
import math
from pathlib import Path
import bpy
import bmesh
from mathutils import Matrix, Vector

ROOT = Path(__file__).resolve().parents[2]
OUT_DIR = Path(__file__).resolve().parent
ARTIFACT_DIR = Path(r"C:\Users\LENOVO\.gemini\antigravity\brain\f709e74f-3468-4030-a641-8fa0acda4b3c")
SRC_KEYART = ARTIFACT_DIR / "direction_a3_sunroom_1798024045430.jpg"


def export_hd_keyart():
    """Convert 16:9 concept image to crisp 1920x1200 (16:10) HD reference via Blender image scale."""
    if not SRC_KEYART.is_file():
        print("Keyart source not found:", SRC_KEYART)
        return
    img = bpy.data.images.load(str(SRC_KEYART))
    # Scale to 2134x1200 then center-crop or direct bicubic fit to 1920x1200
    # Using Blender compositor to preserve aspect (center-crop horizontally from 16:9 -> 16:10 + gentle sharpen)
    scn = bpy.data.scenes.new("HDPrep")
    scn.use_nodes = True
    scn.render.resolution_x = 1920
    scn.render.resolution_y = 1200
    scn.render.resolution_percentage = 100
    scn.render.image_settings.file_format = "PNG"
    scn.render.image_settings.color_mode = "RGB"
    scn.view_settings.view_transform = "Standard"

    tree = scn.node_tree
    tree.nodes.clear()
    n_img = tree.nodes.new("CompositorNodeImage")
    n_img.image = img
    n_scale = tree.nodes.new("CompositorNodeScale")
    n_scale.space = "RENDER_SIZE"
    n_scale.frame_method = "CROP"

    # Subtle unsharp-mask style diamond sharpen for crisp modeling zoom-in
    n_filter = tree.nodes.new("CompositorNodeFilter")
    n_filter.filter_type = "SHARPEN_DIAMOND"
    n_filter.inputs["Fac"].default_value = 0.28

    n_comp = tree.nodes.new("CompositorNodeComposite")
    tree.links.new(n_img.outputs["Image"], n_scale.inputs["Image"])
    tree.links.new(n_scale.outputs["Image"], n_filter.inputs["Image"])
    tree.links.new(n_filter.outputs["Image"], n_comp.inputs["Image"])

    hd_out = OUT_DIR / "ref-a3-hd-1920x1200.png"
    scn.render.filepath = str(hd_out)
    bpy.ops.render.render(write_still=True, scene=scn.name)
    if ARTIFACT_DIR.is_dir():
        scn.render.filepath = str(ARTIFACT_DIR / "ref-a3-hd-1920x1200.png")
        bpy.ops.render.render(write_still=True, scene=scn.name)
    bpy.data.scenes.remove(scn)
    bpy.data.images.remove(img)
    print("Saved HD 1920x1200 KeyArt:", hd_out)


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scn = bpy.context.scene
    scn.unit_settings.system = "METRIC"
    scn.unit_settings.scale_length = 1.0
    return scn


def make_mat(name, color=(0.86, 0.85, 0.82, 1.0), rough=0.82, alpha=1.0, emission=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    nodes.clear()
    out = nodes.new("ShaderNodeOutputMaterial")
    bsdf = nodes.new("ShaderNodeBsdfPrincipled")
    mat.node_tree.links.new(bsdf.outputs[0], out.inputs[0])
    bsdf.inputs["Base Color"].default_value = color
    bsdf.inputs["Roughness"].default_value = rough
    if emission > 0:
        bsdf.inputs["Emission Color"].default_value = color
        bsdf.inputs["Emission Strength"].default_value = emission
    if alpha < 1.0:
        bsdf.inputs["Alpha"].default_value = alpha
    return mat


def add_box(name, center, size, mat, bevel=0.008, rot_z=0.0):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=center, rotation=(0, 0, rot_z))
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = size
    bpy.ops.object.transform_apply(scale=True)
    if bevel > 0:
        mod = obj.modifiers.new("Bevel", "BEVEL")
        mod.width = bevel
        mod.segments = 2
    obj.data.materials.append(mat)
    return obj


def add_cyl(name, center, radius, height, mat, verts=32, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=height, location=center, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.data.materials.append(mat)
    return obj


def add_arched_wall_with_niches(mat_wall, mat_niche):
    """Build back/right walls with rounded arched book niche & arched desk alcove using boolean cutters."""
    # Back wall at y = 5.75..6.05 (safely behind computer camera at y=5.56!)
    back_wall = add_box("WS_ROOM_Wall_Back", (0.20, 5.92, 1.55), (3.60, 0.34, 3.10), mat_wall, bevel=0.0)
    # Right wall at x = 1.82..2.10 (safely outside camera x=1.30 / 1.43!)
    right_wall = add_box("WS_ROOM_Wall_Right", (1.96, 2.50, 1.55), (0.32, 7.20, 3.10), mat_wall, bevel=0.0)

    # Feature partition / arched niche wall visible in sofa right-midground & computer view:
    # Placed along y = 5.62..5.95 for desk alcove, plus an angled/stepped arched book-niche column at x ∈ [0.35, 1.55], y = 4.15..4.48
    # Wait: computer camera is at (1.43, 5.56, 1.43) looking toward (-0.32, 4.77, 1.09).
    # Anything at x > 0.5, y = 4.3 is to the LEFT-BEHIND of the camera view ray (-1.75, -0.79)!
    # Let's check: ray from (1.43, 5.56) to (-0.32, 4.77) passes through y=5.16 at x=0.55, y=4.77 at x=-0.32.
    # So putting the arched book niche on the back wall (y = 5.78, x ∈ [-1.15, -0.58]) and arched desk alcove next to it (y = 5.78, x ∈ [-0.46, 0.68])
    # makes BOTH the arched book niche AND arched desk alcove 100% visible in the sofa camera's right background AND frames the desk cleanly in computer camera!
    alcove_wall = add_box("WS_ROOM_Wall_ArchedFeature", (-0.15, 5.74, 1.55), (2.70, 0.32, 3.10), mat_wall, bevel=0.0)

    def make_arch_cutter(name, cx, cy, z_bottom, width, depth, straight_h):
        r = width * 0.5
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(cx, cy, z_bottom + straight_h * 0.5))
        box = bpy.context.active_object
        box.scale = (width, depth, straight_h)
        bpy.ops.object.transform_apply(scale=True)

        bpy.ops.mesh.primitive_cylinder_add(
            vertices=36, radius=r, depth=depth,
            location=(cx, cy, z_bottom + straight_h),
            rotation=(math.pi * 0.5, 0, 0)
        )
        arch = bpy.context.active_object
        mod = box.modifiers.new("UnionArch", "BOOLEAN")
        mod.operation = "UNION"
        mod.solver = "EXACT"
        mod.object = arch
        bpy.context.view_layer.objects.active = box
        bpy.ops.object.modifier_apply(modifier=mod.name)
        bpy.data.objects.remove(arch, do_unlink=True)
        box.name = name
        return box

    # 1) Arched book niche cutter: x = -0.92, width = 0.54, z_bottom = 0.892 (aligns with shelf height!), top arch ~2.25m
    c_niche = make_arch_cutter("Cutter_BookNiche", -0.92, 5.66, 0.88, 0.56, 0.28, 1.05)
    # 2) Arched desk alcove cutter: x = 0.04, width = 1.18, z_bottom = 0.0, top arch ~2.42m
    c_alcove = make_arch_cutter("Cutter_DeskAlcove", 0.04, 5.66, -0.02, 1.22, 0.28, 1.82)

    for cutter in (c_niche, c_alcove):
        bmod = alcove_wall.modifiers.new(cutter.name, "BOOLEAN")
        bmod.operation = "DIFFERENCE"
        bmod.solver = "EXACT"
        bmod.object = cutter
        bpy.context.view_layer.objects.active = alcove_wall
        bpy.ops.object.modifier_apply(modifier=bmod.name)
        bpy.data.objects.remove(cutter, do_unlink=True)

    # Backplate inside book niche (lightly tinted clay so depth separation reads clearly)
    add_box("WS_ROOM_Niche_Backplate", (-0.92, 5.79, 1.55), (0.58, 0.02, 1.45), mat_niche, bevel=0.0)
    for z_shelf in (1.18, 1.48, 1.78):
        add_box(f"WS_FURN_NicheShelf_{int(z_shelf*100)}", (-0.92, 5.68, z_shelf), (0.54, 0.20, 0.022), mat_niche, bevel=0.003)

    # Cork pinboard inside arched desk alcove
    add_box("WS_PROP_Pinboard_Frame", (-0.02, 5.77, 1.48), (0.78, 0.03, 0.52), mat_niche, bevel=0.005)


def build_curved_sunroom_windows(mat_frame, mat_sill):
    """Build the signature curved glass conservatory ribs & arched mullions along -X wall (x = -1.36)."""
    # Lower knee wall + wide sunny wooden sill (z = 0.52m, outside Xiaoshen's arm collision envelope x < -0.98)
    add_box("WS_ROOM_KneeWall_Left", (-1.42, 2.35, 0.25), (0.22, 7.00, 0.50), mat_frame, bevel=0.004)
    add_box("WS_ROOM_WindowSill_Left", (-1.28, 2.35, 0.515), (0.28, 7.00, 0.035), mat_sill, bevel=0.006)

    # Ceiling slab (starts from x = -0.55 to x = 2.05 at z = 2.88, leaving curved glass skylight cove x ∈ [-1.38, -0.55])
    add_box("WS_ROOM_Ceiling_Main", (0.75, 2.50, 2.94), (2.60, 7.20, 0.12), mat_frame, bevel=0.004)

    # Curved conservatory ribs bending smoothly from vertical wall (x=-1.38, z=0.53..2.05) into curved roof cove (z=2.05..2.88, x=-1.38..-0.55)
    rib_ys = [-0.30, 0.55, 1.40, 2.25, 3.10, 3.95, 4.80, 5.65]
    for idx, ry in enumerate(rib_ys):
        mesh = bpy.data.meshes.new(f"RibMesh_{idx}")
        bm = bmesh.new()
        pts = []
        # Straight vertical post
        for z in (0.53, 1.30, 2.02):
            pts.append(Vector((-1.38, ry, z)))
        # Quarter-circle cove bend (radius 0.83m, center (-0.55, ry, 2.05))
        steps = 10
        for s in range(1, steps + 1):
            theta = (s / steps) * (math.pi * 0.5)
            px = -0.55 - 0.83 * math.cos(theta)
            pz = 2.05 + 0.83 * math.sin(theta)
            pts.append(Vector((px, ry, pz)))

        # Extrude square cross-section tube along pts
        hw, hd = 0.028, 0.032
        rings = []
        for i, p in enumerate(pts):
            t = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
            n = Vector((-t.z, 0, t.x)).normalized()
            b = Vector((0, 1, 0))
            ring = [
                bm.verts.new(p + n * hw + b * hd),
                bm.verts.new(p - n * hw + b * hd),
                bm.verts.new(p - n * hw - b * hd),
                bm.verts.new(p + n * hw - b * hd),
            ]
            rings.append(ring)
        for r1, r2 in zip(rings[:-1], rings[1:]):
            for k in range(4):
                bm.faces.new((r1[k], r1[(k + 1) % 4], r2[(k + 1) % 4], r2[k]))
        bm.to_mesh(mesh)
        bm.free()
        obj = bpy.data.objects.new(f"WS_ROOM_SunroomRib_{idx:02d}", mesh)
        obj.data.materials.append(mat_frame)
        bpy.context.scene.collection.objects.link(obj)

    # Longitudinal transom bars & inner arched window headers between ribs
    for trans_theta, name in ((0.0, "Transom_WallTop"), (0.52, "Transom_CoveMid"), (1.04, "Transom_CoveHigh"), (1.57, "Transom_RoofEdge")):
        tx = -0.55 - 0.83 * math.cos(trans_theta)
        tz = 2.05 + 0.83 * math.sin(trans_theta)
        add_box(f"WS_ROOM_{name}", (tx, 2.65, tz), (0.045, 6.20, 0.045), mat_frame, bevel=0.003)

    # Arched window tops inside each bay at z ≈ 1.98
    for idx in range(len(rib_ys) - 1):
        y0, y1 = rib_ys[idx] + 0.03, rib_ys[idx + 1] - 0.03
        ymid = 0.5 * (y0 + y1)
        span = y1 - y0
        r = span * 0.5
        mesh = bpy.data.meshes.new(f"BayArch_{idx}")
        bm = bmesh.new()
        segs = 12
        for s in range(segs):
            a0 = math.pi * (s / segs)
            a1 = math.pi * ((s + 1) / segs)
            p0 = Vector((-1.38, ymid - r * math.cos(a0), 1.68 + r * 0.72 * math.sin(a0)))
            p1 = Vector((-1.38, ymid - r * math.cos(a1), 1.68 + r * 0.72 * math.sin(a1)))
            v0 = bm.verts.new(p0 + Vector((-0.02, 0, 0)))
            v1 = bm.verts.new(p0 + Vector((0.02, 0, 0)))
            v2 = bm.verts.new(p1 + Vector((0.02, 0, 0)))
            v3 = bm.verts.new(p1 + Vector((-0.02, 0, 0)))
            bm.faces.new((v0, v1, v2, v3))
            v4 = bm.verts.new(p0 + Vector((0, 0, 0.035)))
            v5 = bm.verts.new(p1 + Vector((0, 0, 0.035)))
            bm.faces.new((v1, v4, v5, v2))
        bm.to_mesh(mesh)
        bm.free()
        arch_obj = bpy.data.objects.new(f"WS_ROOM_BayArch_{idx:02d}", mesh)
        arch_obj.data.materials.append(mat_frame)
        bpy.context.scene.collection.objects.link(arch_obj)


def build_furniture_and_props(mat_furn, mat_accent, mat_emit):
    """Build exact ergonomic furniture matching locked runtime coordinates."""
    # Floor z = 0.0000
    add_box("WS_ROOM_Floor", (0.25, 2.50, -0.025), (3.80, 7.20, 0.05), mat_furn, bevel=0.0)
    # Thin woven rug under sofa area (z = 0.004m)
    add_box("WS_PROP_WovenRug", (-0.42, 1.50, 0.003), (1.55, 1.85, 0.006), mat_accent, bevel=0.002)

    # 1) Seat A: Sculpted Cloud Armchair centered around (-0.48, 1.66) facing -Y
    # Seat cushion top strictly at z = 0.458m
    add_cyl("WS_FURN_CloudChair_Seat", (-0.48, 1.65, 0.31), 0.39, 0.295, mat_furn, verts=36)
    # Curved wrap-around cloud backrest (behind y=1.84, rising to z=1.12m; sides stay below z=0.44m in arm zone!)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=36, ring_count=20, radius=0.44, location=(-0.48, 1.86, 0.76))
    back = bpy.context.active_object
    back.name = "WS_FURN_CloudChair_Back"
    back.scale = (1.02, 0.42, 0.86)
    bpy.ops.object.transform_apply(scale=True)
    back.data.materials.append(mat_furn)
    for lx, ly in ((-0.74, 1.44), (-0.22, 1.44), (-0.74, 1.86), (-0.22, 1.86)):
        add_cyl(f"WS_FURN_ChairLeg_{lx}_{ly}", (lx, ly, 0.09), 0.024, 0.18, mat_accent, verts=16)

    # 2) Seat A Round Side Table: top strictly at z = 0.5680m! Center (-0.52, 1.20), radius 0.27m
    add_cyl("WS_FURN_SideTable_Top", (-0.52, 1.20, 0.556), 0.27, 0.024, mat_accent, verts=40)
    add_cyl("WS_FURN_SideTable_Stem", (-0.52, 1.20, 0.28), 0.032, 0.53, mat_accent, verts=20)
    add_cyl("WS_FURN_SideTable_Base", (-0.52, 1.20, 0.014), 0.18, 0.028, mat_accent, verts=32)

    # 3) Sunroom Corner Plant Plinth + Slim Credenza Ledge (leaves floor in front of arched desk 100% open!)
    # Matches the pale-oak corner bench under the far sunroom window in ref-a3-hd-1920x1200.png,
    # while keeping a slim low book ledge at (-0.92, 5.56, 0.8920) under the arched book niche for 'shelf-top'.
    add_box("WS_FURN_CornerPlinth", (-1.08, 4.85, 0.34), (0.48, 0.95, 0.68), mat_furn, bevel=0.005)
    add_box("WS_FURN_CornerPlinth_Top", (-1.08, 4.85, 0.695), (0.52, 0.99, 0.03), mat_accent, bevel=0.005)
    add_cyl("WS_PROP_CornerPot", (-1.05, 4.75, 0.80), 0.09, 0.18, mat_furn, verts=20)
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=0.18, location=(-1.05, 4.75, 1.02))
    cplant = bpy.context.active_object
    cplant.name = "WS_PROP_CornerPlant"
    cplant.data.materials.append(mat_accent)
    add_box("WS_FURN_NicheLedge_Top", (-0.92, 5.56, 0.878), (0.64, 0.28, 0.028), mat_accent, bevel=0.004)

    # 4) Seat B Creator's Oak Study Desk: top strictly at z = 0.7834m! y ∈ [4.90, 5.52], x ∈ [-0.72, 0.62]
    add_box("WS_FURN_StudyDesk_Top", (-0.05, 5.21, 0.7694), (1.34, 0.62, 0.028), mat_accent, bevel=0.004)
    add_box("WS_FURN_StudyDesk_Apron", (-0.05, 5.21, 0.715), (1.26, 0.56, 0.08), mat_furn, bevel=0.003)
    for dx, dy in ((-0.66, 4.94), (0.56, 4.94), (-0.66, 5.48), (0.56, 5.48)):
        add_box(f"WS_FURN_DeskLeg_{dx}_{dy}", (dx, dy, 0.375), (0.045, 0.045, 0.75), mat_accent, bevel=0.003)

    # Seat B Desk Chair at (-0.20, 4.704), seat top z = 0.476m, low armless curved back at y = 4.47
    add_box("WS_FURN_DeskChair_Seat", (-0.20, 4.704, 0.46), (0.44, 0.42, 0.035), mat_furn, bevel=0.008)
    add_box("WS_FURN_DeskChair_Back", (-0.20, 4.48, 0.74), (0.42, 0.03, 0.22), mat_accent, bevel=0.008)
    for cx, cy in ((-0.38, 4.52), (0.0 - 0.02, 4.52), (-0.38, 4.86), (-0.02, 4.86)):
        add_cyl(f"WS_FURN_DeskChairLeg_{cx}_{cy}", (cx, cy, 0.225), 0.018, 0.45, mat_accent, verts=14)

    # 5) Laptop & 5x13 Keycap Array at exact locked coordinates: x ∈ [-0.349, -0.0514], y ∈ [5.048, 5.148], z_top = 0.8055
    add_box("WS_PROP_Laptop_Base", (-0.2002, 5.098, 0.793), (0.34, 0.22, 0.018), mat_furn, bevel=0.003)
    add_box("WS_PROP_Laptop_Screen", (-0.2002, 5.225, 0.915), (0.34, 0.012, 0.22), mat_furn, bevel=0.003)
    for r in range(5):
        ky = 5.048 + r * 0.025
        for c in range(13):
            kx = -0.349 + c * 0.0248
            add_box(f"Laptop key {r} {c}", (kx, ky, 0.8035), (0.020, 0.020, 0.004), mat_accent, bevel=0.0005)

    # Desk lamp at (-0.52, 5.25, 0.7834)
    add_cyl("WS_LIGHT_DeskLamp_Base", (-0.52, 5.28, 0.795), 0.075, 0.022, mat_accent, verts=24)
    add_cyl("WS_LIGHT_DeskLamp_Arm", (-0.46, 5.24, 0.98), 0.010, 0.38, mat_accent, verts=12, rot=(0, 0.28, 0))
    add_cyl("WS_LIGHT_DeskLamp_Shade", (-0.39, 5.20, 1.14), 0.075, 0.11, mat_emit, verts=24, rot=(0.35, -0.35, 0))

    # 6) Signature Overhead Jellyfish Glass Pendant Lamp & Brass Whale Mobile above Seat A!
    # Calibrated to z = 1.74m (dome) / 1.80m (whale mobile) so both frame cleanly inside the 32mm sofa shot!
    add_cyl("WS_LIGHT_Jellyfish_Cord", (-0.46, 1.54, 2.34), 0.005, 1.12, mat_accent, verts=10)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=16, radius=0.18, location=(-0.46, 1.54, 1.74))
    dome = bpy.context.active_object
    dome.name = "WS_LIGHT_Jellyfish_Dome"
    dome.scale = (1.0, 1.0, 0.62)
    bpy.ops.object.transform_apply(scale=True)
    dome.data.materials.append(mat_emit)
    for t_i in range(6):
        ang = t_i * (math.pi / 3.0)
        add_cyl(
            f"WS_LIGHT_Jellyfish_Ribbon_{t_i}",
            (-0.46 + 0.065 * math.cos(ang), 1.54 + 0.065 * math.sin(ang), 1.58),
            0.007, 0.20, mat_emit, verts=10
        )

    # Whale mobile at (-0.74, 2.35, 1.82) — frames right between jellyfish lamp & arched book niche!
    add_cyl("WS_PROP_WhaleMobile_Cord", (-0.74, 2.35, 2.36), 0.004, 1.04, mat_accent, verts=8)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=12, radius=0.11, location=(-0.74, 2.35, 1.82))
    whale = bpy.context.active_object
    whale.name = "WS_PROP_WhaleMobile_Body"
    whale.scale = (0.45, 1.38, 0.48)
    bpy.ops.object.transform_apply(scale=True)
    whale.data.materials.append(mat_accent)

    # Sunny windowsill props (hydroponic jars, hydrangea pots, tiny sailboat silhouette)
    for py, pr in ((0.45, 0.065), (0.82, 0.058), (1.18, 0.075), (1.56, 0.065)):
        add_cyl(f"WS_PROP_SillPot_{int(py*100)}", (-1.26, py, 0.59), pr, 0.12, mat_furn, verts=20)
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=pr * 1.45, location=(-1.26, py, 0.71))
        foliage = bpy.context.active_object
        foliage.name = f"WS_PROP_SillPlant_{int(py*100)}"
        foliage.data.materials.append(mat_accent)
    # Tiny sailboat blockout at y = 1.98
    add_box("WS_PROP_Sailboat_Hull", (-1.26, 1.98, 0.57), (0.07, 0.22, 0.05), mat_accent, bevel=0.008)
    add_box("WS_PROP_Sailboat_Sail", (-1.26, 1.98, 0.70), (0.012, 0.15, 0.20), mat_furn, bevel=0.002)


def add_character_ergonomic_mannequin(seat_name, mat_char):
    """Place clean ergonomic mannequin proxy at exact Xiaoshen runtime bone coordinates so clay shows silhouette & clearance."""
    col = bpy.data.collections.new(f"Mannequin_{seat_name}")
    bpy.context.scene.collection.children.link(col)

    def link_only(obj):
        for c in list(obj.users_collection):
            c.objects.unlink(obj)
        col.objects.link(obj)
        obj.data.materials.append(mat_char)
        return obj

    if seat_name == "sofa":
        # Hips (-0.480, 1.634, 0.655) facing -Y; book at (-0.480, 1.389, 0.916)
        bpy.ops.mesh.primitive_uv_sphere_add(radius=0.115, location=(-0.48, 1.66, 1.24))
        link_only(bpy.context.active_object).name = "Proxy_Sofa_Head"
        bpy.ops.mesh.primitive_cylinder_add(radius=0.13, depth=0.40, location=(-0.48, 1.65, 0.92))
        link_only(bpy.context.active_object).name = "Proxy_Sofa_Torso"
        bpy.ops.mesh.primitive_cone_add(radius1=0.28, radius2=0.13, depth=0.30, location=(-0.48, 1.56, 0.62))
        link_only(bpy.context.active_object).name = "Proxy_Sofa_Skirt"
        for sx in (-0.56, -0.40):
            bpy.ops.mesh.primitive_cylinder_add(radius=0.048, depth=0.44, location=(sx, 1.34, 0.26), rotation=(0.18, 0, 0))
            link_only(bpy.context.active_object)
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(-0.480, 1.389, 0.916), rotation=(0.66, 0, 0))
        bk = link_only(bpy.context.active_object)
        bk.name = "Proxy_Sofa_OpenBook"
        bk.scale = (0.24, 0.17, 0.025)
        bpy.ops.object.transform_apply(scale=True)
    else:
        # Hips (-0.200, 4.704, 0.668) facing +Y toward keyboard y=5.098
        bpy.ops.mesh.primitive_uv_sphere_add(radius=0.115, location=(-0.20, 4.73, 1.26))
        link_only(bpy.context.active_object).name = "Proxy_Desk_Head"
        bpy.ops.mesh.primitive_cylinder_add(radius=0.13, depth=0.40, location=(-0.20, 4.72, 0.94))
        link_only(bpy.context.active_object).name = "Proxy_Desk_Torso"
        bpy.ops.mesh.primitive_cone_add(radius1=0.26, radius2=0.13, depth=0.28, location=(-0.20, 4.74, 0.63))
        link_only(bpy.context.active_object).name = "Proxy_Desk_Skirt"
        for sx in (-0.28, -0.12):
            bpy.ops.mesh.primitive_cylinder_add(radius=0.046, depth=0.45, location=(sx, 4.86, 0.26), rotation=(-0.15, 0, 0))
            link_only(bpy.context.active_object)
    return col


def load_real_whale_cup(mat_override):
    cup_glb = ROOT / "public/scene/whale-cup.glb"
    if not cup_glb.is_file():
        return None
    prev = set(bpy.context.scene.objects)
    bpy.ops.import_scene.gltf(filepath=str(cup_glb))
    imported = set(bpy.context.scene.objects) - prev
    root = bpy.data.objects.new("WhaleCup_Root", None)
    bpy.context.scene.collection.objects.link(root)
    for o in imported:
        if o.parent not in imported:
            mw = o.matrix_world.copy()
            o.parent = root
            o.matrix_world = mw
        if o.type == "MESH":
            o.data.materials.clear()
            o.data.materials.append(mat_override)
    return root


def setup_lighting_and_render(scn):
    scn.render.engine = "CYCLES"
    prefs = bpy.context.preferences.addons["cycles"].preferences
    try:
        prefs.compute_device_type = "OPTIX"
        prefs.get_devices()
        for d in prefs.devices:
            d.use = d.type == "OPTIX"
        if any(d.use for d in prefs.devices):
            scn.cycles.device = "GPU"
    except Exception as e:
        print("OptiX fallback:", e)

    scn.cycles.samples = 28
    scn.cycles.use_denoising = True
    scn.render.resolution_x = 1920
    scn.render.resolution_y = 1200
    scn.render.resolution_percentage = 100
    scn.render.image_settings.file_format = "PNG"
    scn.view_settings.view_transform = "AgX" if "AgX" in bpy.types.ColorManagedViewSettings.bl_rna.properties["view_transform"].enum_items.keys() else "Filmic"

    # Crisp architectural Freestyle contour lines so every edge & arch reads effortlessly
    scn.render.use_freestyle = True
    scn.render.line_thickness = 1.15
    vl = bpy.context.view_layer
    vl.use_freestyle = True
    ls = vl.freestyle_settings.linesets.new("ArchContours")
    ls.select_silhouette = True
    ls.select_crease = True
    ls.select_border = True
    vl.freestyle_settings.crease_angle = math.radians(132)
    ls.linestyle.color = (0.22, 0.25, 0.30)
    ls.linestyle.alpha = 0.68

    # Bright overcast + warm sunroom sky bounce for clean AO clay readability
    world = bpy.data.worlds.new("ClayWorld")
    scn.world = world
    world.use_nodes = True
    wnodes = world.node_tree.nodes
    wnodes.clear()
    wout = wnodes.new("ShaderNodeOutputWorld")
    bg = wnodes.new("ShaderNodeBackground")
    world.node_tree.links.new(bg.outputs[0], wout.inputs[0])
    bg.inputs[0].default_value = (0.86, 0.91, 0.97, 1.0)
    bg.inputs[1].default_value = 1.45

    bpy.ops.object.light_add(type="SUN", location=(-4.0, 1.0, 5.0))
    sun = bpy.context.active_object
    sun.data.energy = 2.6
    sun.data.angle = math.radians(5.5)
    sun.data.color = (1.0, 0.96, 0.90)
    sun.rotation_euler = (math.radians(48), math.radians(-52), math.radians(-18))

    bpy.ops.object.light_add(type="AREA", location=(-0.48, 1.56, 1.90))
    pendant = bpy.context.active_object
    pendant.data.energy = 35.0
    pendant.data.size = 0.45
    pendant.data.color = (1.0, 0.93, 0.82)


def main():
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    export_hd_keyart()

    scn = reset_scene()
    mat_wall = make_mat("Clay_Wall", (0.91, 0.90, 0.88, 1.0), rough=0.88)
    mat_niche = make_mat("Clay_NicheAccent", (0.76, 0.82, 0.88, 1.0), rough=0.85)
    mat_frame = make_mat("Clay_SunroomFrame", (0.95, 0.95, 0.94, 1.0), rough=0.75)
    mat_furn = make_mat("Clay_Furniture", (0.86, 0.84, 0.80, 1.0), rough=0.82)
    mat_accent = make_mat("Clay_WoodTone", (0.75, 0.72, 0.67, 1.0), rough=0.78)
    mat_emit = make_mat("Clay_LampShade", (0.98, 0.95, 0.88, 1.0), rough=0.45, emission=1.2)
    mat_char = make_mat("Clay_CharacterProxy", (0.64, 0.73, 0.86, 1.0), rough=0.70)

    add_arched_wall_with_niches(mat_wall, mat_niche)
    build_curved_sunroom_windows(mat_frame, mat_accent)
    build_furniture_and_props(mat_furn, mat_accent, mat_emit)

    col_sofa = add_character_ergonomic_mannequin("sofa", mat_char)
    col_desk = add_character_ergonomic_mannequin("computer", mat_char)
    cup = load_real_whale_cup(mat_char)

    setup_lighting_and_render(scn)

    cam_data = bpy.data.cameras.new("StudyCam")
    cam_obj = bpy.data.objects.new("StudyCam", cam_data)
    scn.collection.objects.link(cam_obj)
    scn.camera = cam_obj

    shots = {
        "sofa": {
            "loc": (1.30, -0.64, 1.31),
            "look": (-0.72, 1.86, 0.88),
            "lens": 32,
            "cup_pos": (-0.620, 1.250, 0.5680),
            "cup_rot": math.pi,
        },
        "computer": {
            "loc": (1.43, 5.56, 1.43),
            "look": (-0.32, 4.77, 1.09),
            "lens": 27,
            "cup_pos": (0.085, 5.005, 0.7834),
            "cup_rot": 0.0,
        },
    }

    for key, cfg in shots.items():
        col_sofa.hide_render = key != "sofa"
        col_desk.hide_render = key != "computer"
        if cup:
            cup.matrix_world = Matrix.Translation(Vector(cfg["cup_pos"])) @ Matrix.Rotation(cfg["cup_rot"], 4, "Z")
        cam_obj.location = cfg["loc"]
        cam_obj.rotation_euler = (Vector(cfg["look"]) - Vector(cfg["loc"])).to_track_quat("-Z", "Y").to_euler()
        cam_data.lens = cfg["lens"]

        out_path = OUT_DIR / f"ref-clay-{key}-1920x1200.png"
        scn.render.filepath = str(out_path)
        bpy.ops.render.render(write_still=True)
        if ARTIFACT_DIR.is_dir():
            scn.render.filepath = str(ARTIFACT_DIR / f"ref-clay-{key}-1920x1200.png")
            bpy.ops.render.render(write_still=True)
        print("Rendered true-camera 3D Clay:", out_path)

    blend_path = OUT_DIR / "whale_sunroom_graybox.blend"
    bpy.ops.wm.save_as_mainfile(filepath=str(blend_path))
    print("Saved verified graybox .blend:", blend_path)


if __name__ == "__main__":
    main()
