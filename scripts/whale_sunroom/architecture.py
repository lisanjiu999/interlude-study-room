"""Conservatory shell built around the calibrated graybox coordinates."""
import math

import bpy
from mathutils import Vector

from .palette import GLASS, ROOM, bevel, box, line, material, mesh


def cove(y, inset=0):
    points = [(-1.38+inset, y, .515), (-1.38+inset, y, 2.05)]
    points += [(-.55-(.83-inset)*math.cos(i*math.pi/48), y,
                2.05+(.83-inset)*math.sin(i*math.pi/48)) for i in range(1, 25)]
    return points


def sweep(name, points, cross, half_depth, half_width, mat):
    centers = list(map(Vector, points))
    vertices = []
    for i, center in enumerate(centers):
        tangent = (centers[min(i+1, len(centers)-1)]-centers[max(i-1, 0)]).normalized()
        side = Vector(cross)
        normal = tangent.cross(side).normalized()
        vertices.extend(center+a*side*half_depth+b*normal*half_width
                        for a,b in ((-1,-1),(1,-1),(1,1),(-1,1)))
    last = len(vertices)-4
    faces = [(3,2,1,0), (last,last+1,last+2,last+3)]
    faces += [(i+j,i+(j+1)%4,i+(j+1)%4+4,i+j+4)
              for i in range(0,last,4) for j in range(4)]
    return bevel(mesh(name, vertices, faces, mat), .0025)


def glazing_material():
    mat = bpy.data.materials.new("WS_Mat_ConservatoryGlazing")
    mat.use_nodes = True
    tree = mat.node_tree
    tree.nodes.clear()
    transparent = tree.nodes.new("ShaderNodeBsdfTransparent")
    glossy = tree.nodes.new("ShaderNodeBsdfGlossy")
    glossy.inputs["Roughness"].default_value = .08
    mix = tree.nodes.new("ShaderNodeMixShader")
    fresnel = tree.nodes.new("ShaderNodeFresnel")
    fresnel.inputs["IOR"].default_value = 1.08
    attenuate = tree.nodes.new("ShaderNodeMath")
    attenuate.operation = 'MULTIPLY'
    attenuate.inputs[1].default_value = .33
    tree.links.new(fresnel.outputs[0], attenuate.inputs[0])
    tree.links.new(attenuate.outputs[0], mix.inputs[0])
    tree.links.new(transparent.outputs[0], mix.inputs[1])
    tree.links.new(glossy.outputs[0], mix.inputs[2])
    tree.links.new(mix.outputs[0], tree.nodes.new("ShaderNodeOutputMaterial").inputs["Surface"])
    return mat


def arch_section(cx, width, bottom, top):
    radius = width/2
    shoulder = top-radius
    return [(cx-radius, bottom), (cx+radius, bottom)] + [
        (cx+radius*math.cos(i*math.pi/36), shoulder+radius*math.sin(i*math.pi/36))
        for i in range(37)
    ]


def extrude_arch(name, outline, front, back, mat):
    vertices = [(x,y,z) for y in (front,back) for x,z in outline]
    n = len(outline)
    faces = [tuple(range(n)), tuple(reversed(range(n, 2*n)))]
    faces += [(i,i+n,(i+1)%n+n,(i+1)%n) for i in range(n)]
    return mesh(name, vertices, faces, mat)


def feature_wall(mats):
    plaster, blue, oak = (mats[key] for key in ("CreamPlaster", "CeladonNiche", "ShelfOak"))
    wall = box("WS_ROOM_Wall_ArchedFeature", (-.15,5.85,1.44),(2.7,.26,2.88),plaster,0)
    book = arch_section(-.92,.56,.882,2.22)
    desk = arch_section(.04,1.24,-.04,2.45)
    for name, silhouette in (("Book",book), ("Desk",desk)):
        cutter = extrude_arch(name + " opening cutter", silhouette, 5.63, 6.01, None)
        mod = wall.modifiers.new(name + " opening", "BOOLEAN")
        mod.operation = "DIFFERENCE"
        mod.object = cutter
        bpy.context.view_layer.objects.active = wall
        bpy.ops.object.modifier_apply(modifier=mod.name)
        bpy.data.objects.remove(cutter, do_unlink=True)
    bevel(wall,.004)
    # The lining overlaps the cut edge slightly so the pale blue wraps into the reveal.
    lining = extrude_arch("WS_ROOM_BookNicheLining", book,5.727,5.965,blue)
    lining.data.polygons[0].hide = True
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(lining.data)
    bm.faces.ensure_lookup_table()
    bm.faces.remove(bm.faces[0])
    bm.to_mesh(lining.data)
    bm.free()
    extrude_arch("WS_ROOM_DeskAlcoveBack", desk,5.954,5.98,plaster)
    for i,z in enumerate((1.18,1.48,1.78)):
        box(f"WS_FURN_NicheShelf_{i}",(-.92,5.827,z),(.548,.215,.022),oak,.003)
    box("WS_FURN_NicheLedge_Top",(-.92,5.70,.878),(.56,.54,.028),oak,.004)


def build(mats):
    plaster, white, oak = (mats[key] for key in ("CreamPlaster","SunroomWhite","FloorOak"))
    substrate = material("BoardJoint",(.16,.085,.037),.91)
    box("WS_ROOM_FloorSubstrate",(.25,2.5,-.044),(3.8,7.2,.06),substrate,0)
    for x in range(23):
        x0 = -1.65+x*3.8/23
        edges = [-1.10] + [v for k in range(1,8) if (v := -1.10+k*1.18-(x%3)*.37) < 6.10] + [6.10]
        if len(mats.get("FloorTones",[])) == 0:
            mats["FloorTones"] = []
            for i in range(5):
                tone = oak.copy()
                tone.name = "WS_Mat_OakPlank_" + str(i)
                ramp = next(n for n in tone.node_tree.nodes if n.type == "VALTORGB")
                for element in ramp.color_ramp.elements:
                    element.color = (*(c*(.89+.045*i) for c in element.color[:3]),1)
                mats["FloorTones"].append(tone)
        for j,(a,b) in enumerate(zip(edges,edges[1:])):
            box(f"WS_ROOM_Plank_{x}_{j}",(x0+3.8/46,(a+b)/2,-.008),
                (3.8/23-.002,b-a-.002,.016),mats["FloorTones"][(3*x+7*j+x*j)%5],.0015)
    box("WS_ROOM_Ceiling_Main",(.75,2.5,2.94),(2.60,7.20,.12),plaster)
    box("WS_ROOM_Wall_Right",(1.96,2.5,1.44),(.32,7.20,2.88),plaster)
    box("WS_ROOM_Wall_Back",(.25,-1.20,1.44),(3.8,.19,2.88),plaster)
    box("WS_ROOM_KneeWall_Left",(-1.42,2.35,.25),(.22,7,.50),plaster)
    box("WS_ROOM_WindowSill_Left",(-1.28,2.35,.4975),(.28,7,.035),mats["SillMaple"],.006)
    for x in (-1.302,1.787):
        box("WS_ROOM_Skirting",(x,2.35,.04),(.026,6.98,.08),white,.004)
    feature_wall(mats)
    rib_y = [-.30+i*.85 for i in range(8)]
    glass = glazing_material()
    sash_edge = material("WindowRevealShadow",(.62,.57,.50),.71)
    for i,y in enumerate(rib_y):
        path=cove(y)
        sweep(f"WS_ROOM_SunroomRib_{i:02}",path,(0,1,0),.032,.028,white)
        for side in (-1,1):
            detail=[]
            for x,_,z in path:
                theta=math.atan2(max(0,z-2.05),max(0,-.55-x))
                detail.append((x+.028*math.cos(theta),y+side*.023,z-.028*math.sin(theta)))
            line(f"WS_DETAIL_RibProfile_{i:02}",detail,.0016,sash_edge)

    for i, (a,b) in enumerate(zip(rib_y,rib_y[1:])):
        mid = (a+b)/2
        arch = [(-1.368,mid-.395*math.cos(j*math.pi/28),1.68+.30*math.sin(j*math.pi/28)) for j in range(29)]
        sweep(f"WS_ROOM_BayArch_{i:02}",arch,(1,0,0),.019,.016,white)
        inner=[(-1.346,mid-.381*math.cos(j*math.pi/28),1.68+.285*math.sin(j*math.pi/28)) for j in range(29)]
        line(f"WS_DETAIL_BayArchProfile_{i:02}",inner,.00135,sash_edge)
        for y in (a+.032,b-.032):
            box("WS_ROOM_InnerJamb",(-1.368,y,1.095),(.038,.031,1.16),white,.004)
        points = cove(a,.012)+cove(b,.012)
        n = len(points)//2
        pane = mesh(f"WS_GLASS_Bay_{i:02}",points,[(j,j+n,j+n+1,j+1) for j in range(n-1)],glass,GLASS,True)
        pane.visible_shadow = False
    for i,theta in enumerate((0,.52,1.04,math.pi/2)):
        box(f"WS_ROOM_Transom_{i}",(-.55-.83*math.cos(theta),2.675,2.05+.83*math.sin(theta)),
            (.044,5.95,.045),white,.004)


def verify_apertures(scene, shots):
    """Trace window samples against the same object classes used for the runtime depth mesh."""
    from mathutils.bvhtree import BVHTree
    graph = bpy.context.evaluated_depsgraph_get()
    verts, faces = [], []
    for obj in scene.objects:
        if obj.get("ws_class") != ROOM or obj.type != 'MESH':
            continue
        evaluated = obj.evaluated_get(graph)
        data = evaluated.to_mesh()
        offset = len(verts)
        verts.extend(evaluated.matrix_world @ vert.co for vert in data.vertices)
        faces.extend(tuple(offset+i for i in poly.vertices) for poly in data.polygons)
        evaluated.to_mesh_clear()
    tree = BVHTree.FromPolygons(verts,faces)
    for seat,(eye,target,_,_) in shots.items():
        eye = Vector(eye)
        assert tree.ray_cast(eye,(Vector(target)-eye).normalized())[-1] is None, seat
        for y in ((.9,1.8,2.65) if seat == "sofa" else (1.8,2.65,3.55)):
            for z in (1.05,1.48,1.60):
                through = Vector((-1.38,y,z))-eye
                assert tree.ray_cast(eye,through.normalized())[-1] is None, (seat,y,z)
    print("Window apertures: 18 frame-clear rays, both camera centers clear.", flush=True)

