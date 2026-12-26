"""Interactive furniture, built around fixed seat and keyboard contacts."""
import math
import re

import bpy
from mathutils import Vector
from mathutils.geometry import interpolate_bezier

from .palette import DETAIL, ROOM, bevel, board_material, box, grain_uv, lathe, line, material, mesh, oval, rod, texture


def soft_box(name, point, size, mat, radius):
    obj = box(name, point, size, mat, radius)
    obj.modifiers[0].segments = 8
    return obj


def upholstered_cushion(name, center, size, mat, welt):
    """A rounded, crowned cushion with a recessed sewn edge."""
    cx, cy, z = center
    width, depth, height = size
    count = 72
    vertices = []
    profile = ((.14,-.49),(.59,-.48),(.83,-.43),(.95,-.33),(.995,-.13),
               (1.0,-.035),(.991,.09),(.95,.24),(.84,.38),(.65,.46),(.32,.495),(.08,.50))
    for spread, level in profile:
        for i in range(count):
            a = i*math.tau/count
            ca, sa = math.cos(a), math.sin(a)
            x = math.copysign(abs(ca)**.58,ca)
            y = math.copysign(abs(sa)**.58,sa)
            vertices.append((cx+width*.5*spread*x,
                             cy+depth*.5*spread*y,
                             z+height*level+.0017*math.cos(3*a)*spread**3*(1-min(1,max(0,level)*2.05))))
    faces = [tuple(reversed(range(count))), tuple(range(len(vertices)-count,len(vertices)))]
    faces.extend((j*count+i,j*count+(i+1)%count,(j+1)*count+(i+1)%count,(j+1)*count+i)
                 for j in range(len(profile)-1) for i in range(count))
    obj=mesh(name,vertices,faces,mat,ROOM,True)
    seam=vertices[4*count:5*count]
    line(name+"_Welt",seam+[seam[0]],.0025,welt,DETAIL)
    return obj


def cloud_back(mat, welt):
    outline = [
        (.34,.31,1.89,.105),(.407,.37,1.90,.115),(.435,.51,1.92,.13),
        (.423,.67,1.954,.13),(.402,.82,1.979,.12),(.354,.98,2.010,.099),
        (.265,1.083,2.026,.080),(.14,1.131,2.030,.050),(.064,1.141,2.032,.024),
        (.018,1.143,2.033,.007),
    ]
    sides = 40
    vertices = []
    def surface(width, z, y, thick, a):
        x = width * math.cos(a)
        # The wrap depends on lateral distance from the chair centre, even at the crown.
        return Vector((-.48+x, y+thick*math.sin(a)-.145*abs(x/.435)**3, z))

    for row in outline:
        for i in range(sides):
            vertices.append(surface(*row, i*math.tau/sides))
    faces = [(i*sides+j,i*sides+(j+1)%sides,(i+1)*sides+(j+1)%sides,(i+1)*sides+j)
             for i in range(len(outline)-1) for j in range(sides)]
    faces += [tuple(reversed(range(sides))),tuple(range(len(vertices)-sides,len(vertices)))]
    back = mesh("WS_FURN_CloudChair_Back",vertices,faces,mat,ROOM,True)
    back.modifiers.new("Continuous upholstery", "SUBSURF").levels = 2
    back["ws_simplify"] = .24
    seam = [surface(*row, -.31) for row in outline]
    seam += [surface(*row, math.pi+.31) for row in reversed(outline)]
    # Subdivide with the same cubic smoothing as the upholstered surface.
    for _ in range(2):
        smooth = [seam[0]]
        for i in range(1, len(seam)-1):
            smooth.append((seam[i-1]+seam[i])*.5)
            smooth.append((seam[i-1]+6*seam[i]+seam[i+1])/8)
        seam = smooth + [(seam[-2]+seam[-1])*.5, seam[-1]]
    line("WS_FURN_CloudChair_BackPiping", seam, .0026, welt)


def chair_arm(x, cream, welt):
    # An oval front panel joins a slightly flared side bolster below the elbow.
    rings = [(1.358,.12),(1.36,.52),(1.366,.83),(1.38,.96),(1.408,1),
             (1.48,1.02),(1.64,1.04),(1.79,1.05),(1.85,.93),(1.892,.54),(1.9,.1)]
    vertices = []
    count = 40
    for y, radius in rings:
        for j in range(count):
            a = math.tau*j/count
            dx = math.copysign(abs(math.cos(a))**.81,math.cos(a))
            dz = math.copysign(abs(math.sin(a))**.83,math.sin(a))
            vertices.append((x+.067*radius*dx,y,.342+.092*radius*dz))
    faces = [(i*count+j,(i+1)*count+j,(i+1)*count+(j+1)%count,i*count+(j+1)%count)
             for i in range(len(rings)-1) for j in range(count)]
    faces.extend([tuple(range(count)),tuple(reversed(range(len(vertices)-count,len(vertices))))])
    arm = mesh("WS_FURN_CloudChair_LowWing",vertices,faces,cream,ROOM,True)
    arm.modifiers.new("Bolster smoothing","SUBSURF").render_levels=2
    ring = vertices[3*count:4*count]
    line("WS_FURN_CloudChair_ArmWelt",ring+[ring[0]],.0021,welt)


def folded_throw(navy):
    # Trace the cloth over the wing, then let the outer edge hang under gravity.
    path = interpolate_bezier(Vector((-.163,.40)), Vector((-.153,.473)),
                              Vector((-.043,.473)), Vector((-.017,.406)), 23)
    path += interpolate_bezier(path[-1], Vector((.013,.346)),
                               Vector((.014,.226)), Vector((.032,.157)), 28)[1:]
    cols = 65
    vertices, uv = [], []
    length = 0
    for i, point in enumerate(path):
        if i:
            length += (point-path[i-1]).length
        t = i/(len(path)-1)
        tangent = (path[min(i+1,len(path)-1)]-path[max(0,i-1)]).normalized()
        normal = Vector((-tangent.y,tangent.x))
        for j in range(cols):
            v = j/(cols-1)
            ripple = .009*math.cos(21*v+1.6*t)+.004*math.sin(38*v-2*t)+.003*math.sin(13*v)
            x,z = point + normal*ripple*(.56+.7*t)
            y = 1.526+.316*v+.014*math.sin(math.pi*t)
            vertices.append((x, y, z+.009*v+.017*t*t*math.sin(10*v+1)))
            uv.append((.316*v, length))
    faces = [(a,a+cols,a+cols+1,a+1) for i in range(len(path)-1)
             for a in range(i*cols,(i+1)*cols-1)]
    drape = mesh("WS_PROP_NavyThrow",vertices,faces,navy,DETAIL,True)
    layer = drape.data.uv_layers.new()
    for loop in drape.data.loops:
        layer.data[loop.index].uv = uv[loop.vertex_index]
    drape.modifiers.new("Knit thickness","SOLIDIFY").thickness=.006
    bevel(drape,.0018)
    thread = material("ThrowThread",(.044,.109,.254),.94,sheen=.24)
    for edge in (0,cols-1):
        line("WS_PROP_ThrowSelvedge",vertices[edge::cols],.0032,thread)
    line("WS_PROP_ThrowHem",vertices[-cols:],.0035,thread)
    for j,(x,y,z) in enumerate(vertices[-cols::2]):
        drift = .003*math.sin(j*23)
        line("WS_PROP_ThrowFringe",[(x,y,z),(x+.002,y+drift,z-.014),
             (x+.004+drift,y+2*drift,z-.035+.005*math.sin(5*j))],.0018,thread)


def reading(mats):
    oak, cream, navy = (mats[key] for key in ("TableOak","CloudBoucle","DeepNavyThrow"))
    legs = material("SmokedBeech",(.368,.178,.073),.49)
    texture(legs,16,.22,.003,(4,4,.23),.38)
    welt = material("BoucleWelt",(.565,.424,.288),.86,sheen=.20)
    cloud_back(cream, welt)
    upholstered_cushion("WS_FURN_CloudChair_Base",(-.48,1.635,.258),(.831,.680,.190),cream,welt)
    upholstered_cushion("WS_FURN_CloudChair_Seat",(-.48,1.628,.398),(.765,.653,.116),cream,welt)
    for side in (-1,1):
        x = -.48+side*.386
        chair_arm(x,cream,welt)
        for fore in (-1,1):
            rod("WS_FURN_CloudChair_OakLeg",(-.48+side*.302,1.65+fore*.262,.003),
                (-.48+side*.253,1.65+fore*.223,.243),.020,legs,ROOM,tip=.033)
    folded_throw(navy)
    center=(-.52,1.20,0)
    lathe("WS_FURN_SideTable_Base",center,[(.166,.004),(.177,.007),(.18,.012),(.18,.025),(.174,.032),(.164,.033)],oak)
    lathe("WS_FURN_SideTable_Stem",center,[(.050,.033),(.047,.045),(.037,.068),(.029,.128),(.028,.43),(.033,.498),(.055,.541)],oak)
    steps = 112
    top = lathe("WS_FURN_SideTable_Top",center,[
        (.259,.539),(.266,.539),(.271,.541),(.274,.544),(.275,.548),
        (.275,.562),(.2745,.5645),(.273,.5665),(.271,.5676),(.269,.568),(.26,.568)
    ],board_material(oak),steps=steps)
    layer = top.data.uv_layers.new()
    for face in top.data.polygons:
        for i,index in enumerate(face.loop_indices):
            x,y,z = top.data.vertices[top.data.loops[index].vertex_index].co
            # Unroll the edge band around the circumference, including the final seam.
            if len(face.vertices) == 4:
                angle = math.tau * (face.index%steps + int(i in (1,2))) / steps
                layer.data[index].uv = (z, .275*angle)
            else:
                layer.data[index].uv = (x,y)
    mat = mats["LinenRug"]
    binding=material("LinenBinding",(.47,.354,.224),.88,sheen=.18)
    texture(binding,145,.36,.002,(1,1,1),.33)
    box("WS_PROP_WovenRug_Binding",(-.42,1.50,.0018),(1.55,1.85,.0036),binding,.0014)
    box("WS_PROP_WovenRug",(-.42,1.50,.0021),(1.48,1.78,.0038),mat,.0013)
    thread=material("RugBorder",(.132,.245,.293),.93,sheen=.17)
    for inset in (.013,.022):
        a,b=.775-inset,.925-inset
        line("WS_PROP_RugBorder",[(-.42+x,1.50+y,.0037) for x,y in
             ((-a,-b),(a,-b),(a,b),(-a,b),(-a,-b))],.0018,thread)


def study(mats):
    oak = mats["DeskAsh"]
    box("WS_FURN_StudyDesk_Top",(-.05,5.21,.7694),(1.34,.62,.028),oak,.007)
    box("WS_FURN_StudyDesk_Apron",(-.05,5.236,.714),(1.24,.51,.079),oak,.004)
    for x in (-.361,.261):
        box("WS_FURN_StudyDesk_Drawer",(x,4.972,.713),(.608,.022,.069),oak,.004)
        rod("WS_FURN_StudyDesk_PullStem",(x,4.966,.713),(x,4.946,.713),.008,oak,ROOM)
        oval("WS_FURN_StudyDesk_Pull",(x,4.943,.713),(.015,.007,.015),mats["WarmBrass"],ROOM)
    for x in (-.66,.56):
        for y in (4.95,5.47):
            bottom = (x+(.01 if x>0 else -.01),y,.0)
            rod("WS_FURN_StudyDesk_Leg",bottom,(x,y,.754),.025,oak,ROOM,tip=.035,vertices=4,edge=.004)
    oak = mats["ChairCherry"]
    box("WS_FURN_DeskChair_Frame",(-.2,4.704,.422),(.446,.418,.053),oak,.021)
    soft_box("WS_FURN_DeskChair_Seat",(-.2,4.704,.457),(.423,.396,.038),mats["DeskLinen"],.018)
    for x in (-.378,-.022):
        for y in (4.53,4.867):
            rear=y<4.7
            dx=.024 if x>-.2 else -.024
            rod("WS_FURN_DeskChair_Leg",(x+dx,y+(-.042 if rear else .032),0),(x,y,.443),.012,oak,ROOM,tip=.019)
            if rear:
                rod("WS_FURN_DeskChair_BackPost",(x,y,.423),(x,4.469,.727),.018,oak,ROOM,tip=.014)
        rod("WS_FURN_DeskChair_SideStretcher",(x,4.52,.193),(x,4.875,.193),.011,oak,ROOM)
    rod("WS_FURN_DeskChair_CrossStretcher",(-.378,4.72,.193),(-.022,4.72,.193),.012,oak,ROOM)
    vertices=[]
    for i in range(25):
        t=i/24*2-1
        x=-.2+.226*t
        y=4.447+.033*t*t
        z=.724+.006*t*t
        vertices.extend([(x,y,z-.052),(x,y,z+.055)])
    faces=[(i,i+1,i+3,i+2) for i in range(0,len(vertices)-2,2)]
    back=mesh("WS_FURN_DeskChair_CurvedBack",vertices,faces,board_material(oak),ROOM,True)
    layer=back.data.uv_layers.new()
    for loop in back.data.loops:
        x,_,z = vertices[loop.vertex_index]
        layer.data[loop.index].uv = grain_uv(oak,z,x)
    back.modifiers.new("Bent oak panel thickness","SOLIDIFY").thickness=.022
    bevel(back,.008)
    box("WS_FURN_CornerPlinth",(-1.08,4.85,.34),(.48,.95,.68),mats["CreamPlaster"],.012)
    box("WS_FURN_CornerPlinth_Top",(-1.08,4.85,.695),(.52,.99,.030),mats["SunroomWhite"],.007)
    laptop_metal=material("LaptopSilver",(.41,.46,.53),.31,metallic=.54)
    black=material("LaptopCarbon",(.037,.061,.099),.41)
    screen_mat=material("LaptopUI",(.033,.075,.144),.38,emission=.18)
    ink=material("LaptopInk",(.26,.64,.76),.52,emission=.48)
    box("WS_PROP_Laptop_Base",(-.2002,5.073,.7918),(.347,.235,.0168),laptop_metal,.004)
    box("WS_PROP_Laptop_Trackpad",(-.2002,5.003,.8004),(.106,.031,.0012),black,.0004)
    trackpad=material("AnodizedTrackpad",(.285,.315,.354),.37,metallic=.42)
    box("WS_PROP_Laptop_PadInset",(-.2002,5.003,.801),(.103,.028,.0006),trackpad,.00025,DETAIL)
    rod("WS_PROP_Laptop_Hinge",(-.342,5.181,.802),(-.058,5.181,.802),.0056,black,edge=.001)
    for i in range(2):
        box("WS_PROP_Laptop_Port",(-.0267,5.134-i*.025,.792),(.001,.013,.0044),black,.0004,DETAIL)
    power=material("PowerLED",(.28,.76,.75),.36,emission=1.0)
    oval("WS_PROP_Laptop_Status",(-.0265,5.151,.792),(.0008,.00125,.00125),power)
    pivot=Vector((-.2002,5.181,.802))
    tilt=math.radians(15)
    up=Vector((0,math.sin(tilt),math.cos(tilt)))
    face=Vector((0,-math.cos(tilt),math.sin(tilt)))
    for name,delta,size,mat,kind in (
        ("Lid",0,(.347,.009,.211),laptop_metal,ROOM),
        ("Bezel",.005,(.334,.002,.202),black,ROOM),
        ("Display",.0065,(.317,.001,.181),screen_mat,ROOM),
    ):
        obj=box("WS_PROP_Laptop_"+name,pivot+up*.106+face*delta,size,mat,.003,kind)
        obj.rotation_euler.x=-tilt
    for j,length in enumerate((.088,.168,.113,.154,.079,.122,.145,.077,.193)):
        center=pivot+up*(.168-j*.014)+face*.0075
        obj=box("WS_PROP_Laptop_UILine",center+Vector((-.133+length*.5,0,0)),(length,.0003,.003),ink,0,DETAIL)
        obj.rotation_euler.x=-tilt
    for r in range(5):
        for c in range(13):
            pos=(-.349+c*.0248,5.048+r*.025,.8035)
            box(f"Laptop key {r} {c}",pos,(.020,.020,.004),black,.0005)


def bounds(obj):
    return [obj.matrix_world @ Vector(point) for point in obj.bound_box]


def keyboard(scene):
    rows={}
    for obj in scene.objects:
        if match:=re.fullmatch(r"Laptop key (\d+) (\d+)",obj.name):
            row,column=map(int,match.groups())
            corners=bounds(obj)
            middle=sum(corners,Vector())/len(corners)
            rows.setdefault(row,{})[column]=[round(middle.x,6),round(max(p.z for p in corners),6),round(-middle.y,6)]
    assert set(rows)==set(range(5)) and all(set(row)==set(range(13)) for row in rows.values())
    return [[rows[r][c] for c in range(13)] for r in range(5)]


def verify_reading(scene):
    for name,z in (("WS_FURN_CloudChair_Seat",.456),("WS_FURN_SideTable_Top",.568),("WS_PROP_WovenRug",.004)):
        assert abs(max(p.z for p in bounds(scene.objects[name]))-z)<.0001,name
    for obj in scene.objects:
        if obj.name.startswith("WS_FURN_CloudChair_LowWing"):
            assert max(p.z for p in bounds(obj))<=.44,obj.name
    print("Reading seat, both wings, side table and rug heights verified.",flush=True)


def verify_study(scene):
    for name,z in (("WS_FURN_DeskChair_Seat",.476),("WS_FURN_StudyDesk_Top",.7834)):
        assert abs(max(p.z for p in bounds(scene.objects[name]))-z)<.0001,name
    for r,row in enumerate(keyboard(scene)):
        for c,(x,z,y) in enumerate(row):
            assert abs(x-(-.349+c*.0248))<1e-6 and abs(y-(-5.048-r*.025))<1e-6 and z==.8055
    print("Calibrated desk, chair and all 65 independent keyboard contacts verified.",flush=True)

