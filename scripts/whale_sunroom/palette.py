"""Materials and geometry shared by the sunroom builders."""
import math
from pathlib import Path

import bmesh
import bpy
from mathutils import Vector

ROOM = "room_depth"
GLASS = "glass_render_only"
DETAIL = "indoor_detail_only"
OUTSIDE = "outdoor_render_only"

COLORS = {
    "CreamPlaster": ((.922, .871, .776), .86),
    "SunroomWhite": ((.956, .939, .896), .42),
    "CeladonNiche": ((.323, .497, .672), .78),
    "FloorOak": ((.683, .448, .228), .48),
    "TableOak": ((.578, .341, .144), .44),
    "DeskAsh": ((.737, .55, .316), .50),
    "ChairCherry": ((.585, .292, .10), .48),
    "SillMaple": ((.799, .623, .396), .52),
    "ShelfOak": ((.54, .38, .23), .50),
    "DeskLinen": ((.529,.654,.656), .87),
    "LinenRug": ((.81,.735,.617),.90),
    "CloudBoucle": ((.896, .831, .723), .90),
    "DeepNavyThrow": ((.025, .061, .175), .88),
    "WarmBrass": ((.737, .491, .175), .28),
    "JellyGlass": ((1., .871, .617), .35),
}


def material(name, color, roughness=.55, *, metallic=0, sheen=0, emission=0, transmission=0):
    mat = bpy.data.materials.new("WS_Mat_" + name)
    mat.diffuse_color = (*color, 1)
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    nodes.clear()
    bsdf = nodes.new("ShaderNodeBsdfPrincipled")
    out = nodes.new("ShaderNodeOutputMaterial")
    nodes.active = bsdf
    mat.node_tree.links.new(bsdf.outputs[0], out.inputs["Surface"])
    for key, value in {
        "Base Color": (*color, 1), "Roughness": roughness, "Metallic": metallic,
        "Sheen Weight": sheen, "Emission Color": (*color, 1),
        "Emission Strength": emission, "Transmission Weight": transmission,
    }.items():
        bsdf.inputs[key].default_value = value
    return mat


def texture(mat, scale, strength, distance, stretch=(1, 1, 1), tint=0):
    tree = mat.node_tree
    bsdf = next(node for node in tree.nodes if node.type == "BSDF_PRINCIPLED")
    coord = tree.nodes.new("ShaderNodeTexCoord")
    mapping = tree.nodes.new("ShaderNodeVectorMath")
    mapping.operation = "MULTIPLY"
    mapping.inputs[1].default_value = stretch
    noise = tree.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = scale
    noise.inputs["Detail"].default_value = 2
    tree.links.new(coord.outputs["Object"], mapping.inputs[0])
    tree.links.new(mapping.outputs[0], noise.inputs["Vector"])
    bump = tree.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = strength
    bump.inputs["Distance"].default_value = distance
    tree.links.new(noise.outputs["Fac"], bump.inputs["Height"])
    tree.links.new(bump.outputs[0], bsdf.inputs["Normal"])
    if tint:
        ramp = tree.nodes.new("ShaderNodeValToRGB")
        color = bsdf.inputs["Base Color"].default_value[:3]
        for element, gain in zip(ramp.color_ramp.elements, (1-tint, 1+tint)):
            element.color = (*(min(c*gain, 1) for c in color), 1)
        tree.links.new(noise.outputs["Fac"], ramp.inputs[0])
        tree.links.new(ramp.outputs[0], bsdf.inputs["Base Color"])


def surface_maps(mat, asset, repeat, colors, *, uv=False, wood=False):
    """Map Poly Haven CC0 scans in metres, using UVs for the folded blanket."""
    tree = mat.node_tree
    nodes, links = tree.nodes, tree.links
    bsdf = nodes.active
    coord = nodes.new("ShaderNodeTexCoord")
    scale = nodes.new("ShaderNodeVectorMath")
    scale.operation = "MULTIPLY"
    scale.inputs[1].default_value = repeat
    links.new(coord.outputs["UV" if uv else "Object"], scale.inputs[0])
    offset = nodes.new("ShaderNodeVectorMath")
    offset.operation = "ADD"
    links.new(scale.outputs[0], offset.inputs[0])
    links.new(nodes.new("ShaderNodeObjectInfo").outputs["Random"], offset.inputs[1])

    def scan(channel):
        path = Path(__file__).with_name("textures") / f"{asset}_{channel}_1k.jpg"
        image = bpy.data.images.load(str(path), check_existing=True)
        if channel != "diff":
            image.colorspace_settings.name = "Non-Color"
        if not image.packed_file:
            image.pack()
        tex = nodes.new("ShaderNodeTexImage")
        tex.image = image
        if not uv:
            tex.projection = "BOX"
            tex.projection_blend = .24
        links.new(offset.outputs[0], tex.inputs["Vector"])
        return tex.outputs["Color"]

    mat["scan"] = asset
    mat["wood"] = wood
    pattern = scan("diff" if wood else "disp")
    ramp = nodes.new("ShaderNodeValToRGB")
    for stop, (position, color) in zip(ramp.color_ramp.elements, colors):
        stop.position = position
        stop.color = (*color, 1)
    links.new(pattern, ramp.inputs[0])
    links.new(ramp.outputs[0], bsdf.inputs["Base Color"])
    bump = nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = .22 if wood else .60
    bump.inputs["Distance"].default_value = .0015 if wood else .004
    links.new(pattern, bump.inputs["Height"])
    links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    if wood:
        rough = nodes.new("ShaderNodeMapRange")
        rough.inputs["To Min"].default_value = .30
        rough.inputs["To Max"].default_value = .68
        links.new(scan("rough"), rough.inputs["Value"])
        links.new(rough.outputs[0], bsdf.inputs["Roughness"])
    else:
        bsdf.inputs["Specular IOR Level"].default_value = .22


def make_palette():
    options = {"WarmBrass": {"metallic": .88}, "CloudBoucle": {"sheen": .35},
               "DeepNavyThrow": {"sheen": .3}, "JellyGlass": {"emission": .26, "transmission": .65}}
    mats = {name: material(name, *values, **options.get(name, {})) for name, values in COLORS.items()}
    texture(mats["CreamPlaster"], 12, .16, .002, tint=.032)
    # Each joinery family has its own scan, measured luminance range and finish.
    surface_maps(mats["FloorOak"], "oak_veneer_01", (.90,.59,.65),
                 ((.11,(.384,.204,.085)),(.34,(.810,.537,.242))), wood=True)
    surface_maps(mats["TableOak"], "white_oak_veneer", (1.32,.93,.86),
                 ((.148,(.297,.14,.045)),(.262,(.859,.605,.298))), wood=True)
    surface_maps(mats["DeskAsh"], "ash_veneer", (.65,1.05,.72),
                 ((.225,(.405,.245,.119)),(.396,(.92,.687,.408))), wood=True)
    surface_maps(mats["ChairCherry"], "cherry_veneer", (.81,1.33,.75),
                 ((.417,(.284,.113,.040)),(.551,(.736,.413,.17))), wood=True)
    surface_maps(mats["SillMaple"], "white_maple_veneer", (.42,.87,.85),
                 ((.60,(.545,.346,.176)),(.741,(.954,.761,.479))), wood=True)
    surface_maps(mats["ShelfOak"], "oak_veneer_02", (.83,1.44,.8),
                 ((.44,(.322,.157,.068)),(.61,(.733,.47,.252))), wood=True)
    surface_maps(mats["CloudBoucle"], "wool_boucle", (2.4,2.4,1.94),
                 ((.20, (.44,.347,.248)), (.65, (1,.94,.829))))
    surface_maps(mats["DeepNavyThrow"], "knitted_fleece", (1.45,1.43,1.43),
                 ((.23, (.009,.019,.063)), (.71, (.102,.22,.46))), uv=True)
    surface_maps(mats["DeskLinen"], "rough_linen", (2.1,2.1,2.1),
                 ((.19,(.282,.375,.385)),(.68,(.81,.851,.792))))
    surface_maps(mats["LinenRug"], "hessian_380", (1.05,1.05,1),
                 ((.21,(.32,.227,.139)),(.72,(.947,.83,.641))))
    return mats


def finish(obj, name, mat, kind):
    obj.name = name
    obj["ws_class"] = kind
    if mat:
        obj.data.materials.append(mat)
    return obj


def bevel(obj, width):
    if width:
        mod = obj.modifiers.new("Rounded edges", "BEVEL")
        mod.width = width
        mod.segments = 5 if width >= .005 else 3
        mod.harden_normals = True
        obj.modifiers.new("Weighted corner normals", "WEIGHTED_NORMAL").keep_sharp = True
    return obj


def board_material(oak):
    """Keep cut boards on a separate UV projection from turned legs and handles."""
    name = oak.name + "_Board"
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    board = oak.copy()
    board.name = name
    tree = board.node_tree
    for node in tree.nodes:
        if node.type == "TEX_IMAGE":
            node.projection = "FLAT"
        elif node.type == "TEX_COORD":
            target = node.outputs["Object"].links[0].to_socket
            tree.links.new(node.outputs["UV"], target)
    return board


def grain_uv(mat, across, along):
    if mat["scan"] in {"ash_veneer", "cherry_veneer", "white_maple_veneer", "oak_veneer_02"}:
        return along, across
    return across, along


def box(name, point, dimensions, mat, radius=.006, kind=ROOM):
    x,y,z = (d/2 for d in dimensions)
    vertices = [(a,b,c) for c in (-z,z) for a,b in ((-x,-y),(x,-y),(x,y),(-x,y))]
    faces = [(3,2,1,0),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)]
    obj = mesh(name, vertices, faces, mat, kind)
    obj.location = point
    if mat and mat.get("wood"):
        obj.data.materials[0] = board_material(mat)
        layer = obj.data.uv_layers.new()
        for face in obj.data.polygons:
            transverse, longitudinal = sorted(
                (i for i in range(3) if abs(face.normal[i]) < .5), key=dimensions.__getitem__)
            for index in face.loop_indices:
                co = vertices[obj.data.loops[index].vertex_index]
                layer.data[index].uv = grain_uv(mat,co[transverse],co[longitudinal])
    return bevel(obj, radius)


def mesh(name, vertices, faces, mat, kind=ROOM, smooth=False, collection=None):
    data = bpy.data.meshes.new(name)
    data.from_pydata(vertices, [], faces)
    data.update()
    obj = bpy.data.objects.new(name, data)
    (collection or bpy.context.scene.collection).objects.link(obj)
    for polygon in data.polygons:
        polygon.use_smooth = smooth
    return finish(obj, name, mat, kind)


def oval(name, point, radii, mat, kind=DETAIL, segments=24, rings=12):
    # Create directly so adding hundreds of flower heads needs no scene-wide updates.
    obj = mesh(name, [], [], mat, kind)
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segments, v_segments=rings, radius=1)
    bmesh.ops.scale(bm, vec=radii, verts=list(bm.verts))
    bm.to_mesh(obj.data)
    bm.free()
    obj.location = point
    for polygon in obj.data.polygons:
        polygon.use_smooth = True
    return obj


def rod(name, a, b, radius, mat, kind=DETAIL, tip=None, vertices=20, edge=.001):
    start, end = Vector(a), Vector(b)
    direction = end - start
    obj = mesh(name, [], [], mat, kind)
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=vertices,
                          radius1=radius, radius2=radius if tip is None else tip,
                          depth=direction.length)
    bm.to_mesh(obj.data)
    bm.free()
    obj.location = (start+end)/2
    obj.rotation_euler = direction.to_track_quat('Z', 'Y').to_euler()
    if mat.get("wood"):
        obj.data.materials[0] = board_material(mat)
        layer = obj.data.uv_layers.new()
        for poly in obj.data.polygons:
            angles = [math.atan2(obj.data.vertices[i].co.y,obj.data.vertices[i].co.x)
                      for i in poly.vertices]
            seam = max(angles)-min(angles) > math.pi
            for index,angle in zip(poly.loop_indices,angles):
                x,y,z = obj.data.vertices[obj.data.loops[index].vertex_index].co
                if abs(poly.normal.z) > .98:
                    layer.data[index].uv = grain_uv(mat,x,y)
                else:
                    layer.data[index].uv = grain_uv(mat,radius*(angle%math.tau if seam else angle),z)
    for poly in obj.data.polygons:
        poly.use_smooth = vertices > 4 and len(poly.vertices) == 4
    return bevel(obj, edge)


def line(name, points, radius, mat, kind=DETAIL):
    data = bpy.data.curves.new(name, "CURVE")
    data.dimensions = '3D'
    data.bevel_depth = radius
    data.bevel_resolution = 2
    data.use_fill_caps = True
    spline = data.splines.new("POLY")
    spline.points.add(len(points)-1)
    for vertex, point in zip(spline.points, points):
        vertex.co = (*point, 1)
    obj = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(obj)
    return finish(obj, name, mat, kind)


def lathe(name, center, profile, mat, kind=ROOM, steps=64):
    vertices = [(center[0]+r*math.cos(i*math.tau/steps), center[1]+r*math.sin(i*math.tau/steps),
                 center[2]+z) for r,z in profile for i in range(steps)]
    faces = [(j*steps+i,j*steps+(i+1)%steps,(j+1)*steps+(i+1)%steps,(j+1)*steps+i)
             for j in range(len(profile)-1) for i in range(steps)]
    faces += [tuple(reversed(range(steps))), tuple(range(len(vertices)-steps,len(vertices)))]
    obj = mesh(name, vertices, faces, mat, kind, True)
    obj.data.polygons[-1].use_smooth = obj.data.polygons[-2].use_smooth = False
    return obj

