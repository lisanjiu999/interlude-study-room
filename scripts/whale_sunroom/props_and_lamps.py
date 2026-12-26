"""Lighting fixtures and coastal room props from the approved reference sheets."""
import math
import random

import bpy
from mathutils import Quaternion, Vector

from .architecture import glazing_material
from .palette import DETAIL, ROOM, bevel, box, lathe, line, material, mesh, oval, rod, texture

READ_LAMP = (-.46,1.54,1.74)
READ_TARGET = (-.48,1.389,.916)
DESK_LAMP = (-.425,5.18,1.139)
DESK_TARGET = (-.24,5.08,.788)


def light(name, kind, point, energy, color, size=1, target=None, classification=DETAIL):
    data=bpy.data.lights.new(name,kind)
    data.energy, data.color = energy, color
    if kind=='AREA':
        data.shape='DISK'
        data.size=size
    elif kind=='POINT':
        data.shadow_soft_size=size
    obj=bpy.data.objects.new(name,data)
    bpy.context.scene.collection.objects.link(obj)
    obj["ws_class"]=classification
    obj.location=point
    if target is not None:
        obj.rotation_euler=(Vector(target)-obj.location).to_track_quat('-Z','Y').to_euler()
    return obj


def jellyfish(mats):
    cream,brass=mats["JellyGlass"],mats["WarmBrass"]
    bulb=material("JellyBulb",(1,.64,.20),.30,emission=6.0)
    pearl=material("OpalRim",(.90,.65,.31),.31,metallic=.49)
    tree = cream.node_tree
    shader = tree.nodes.active
    clear = tree.nodes.new("ShaderNodeBsdfTransparent")
    blend = tree.nodes.new("ShaderNodeMixShader")
    blend.inputs[0].default_value = .54
    tree.links.new(clear.outputs[0],blend.inputs[1])
    tree.links.new(shader.outputs[0],blend.inputs[2])
    output = next(n for n in tree.nodes if n.type == "OUTPUT_MATERIAL")
    tree.links.new(blend.outputs[0],output.inputs["Surface"])
    x,y,z=READ_LAMP
    vertices=[]
    n=112
    for j in range(13):
        t=.02+j*.98/12
        for i in range(n):
            a=i*math.tau/n
            wave=.5+.5*math.cos(8*a)
            r=.157*math.sin(t*math.pi*.49)+.012*t**5*wave
            h=z+.095*math.cos(t*math.pi*.52)-.036*t*t-.021*t**6*wave
            vertices.append((x+r*math.cos(a),y+r*math.sin(a),h))
    faces=[(j*n+i,j*n+(i+1)%n,(j+1)*n+(i+1)%n,(j+1)*n+i)
           for j in range(12) for i in range(n)]
    shell=mesh("WS_LIGHT_Jellyfish_Dome",vertices,faces,cream,ROOM,True)
    shell.modifiers.new("Frosted glass thickness","SOLIDIFY").thickness=.004
    shell["ws_simplify"]=.52
    lip=vertices[-n:]
    line("WS_LIGHT_Jellyfish_ScallopedRim",lip+[lip[0]],.0021,pearl)
    for i in range(7,n,14):
        line("WS_LIGHT_Jellyfish_Filigree",vertices[i::n],.00095,pearl)
    lathe("WS_LIGHT_Jellyfish_BrassCap",(x,y,0),
          [(.041,1.821),(.043,1.825),(.037,1.833),(.029,1.855),(.019,1.869),(.013,1.881),(.013,1.900)],brass)
    oval("WS_LIGHT_Jellyfish_Bulb",(x,y,z-.006),(.039,.039,.045),bulb)
    rod("WS_LIGHT_Jellyfish_Cord",(x,y,1.899),(x,y,2.863),.002,brass,edge=0)
    rod("WS_LIGHT_Jellyfish_Canopy",(x,y,2.864),(x,y,2.885),.045,brass)
    for i in range(8):
        a=(i%4)*math.tau/4+(math.pi/4 if i>=4 else 0)
        inner=i<4
        r=.042 if inner else .078
        tip=1.501 if i==0 else (1.515+.012*(i%3) if inner else 1.545+.013*(i%3))
        vertices=[]
        for j in range(28):
            t=j/27
            rr=r+.013*t+.012*t*math.sin(10*t+i)
            da=.19*t+.17*t*math.sin(12*t+i)
            angle=a+da
            w=(.016 if inner else .008)*math.sin(math.pi*(.06+.92*t))**.69
            for side in (-1,1):
                vertices.append((x+rr*math.cos(angle)-side*w*math.sin(angle),
                                 y+rr*math.sin(angle)+side*w*math.cos(angle),
                                 1.716-(1.716-tip)*t))
        ribbon=mesh(f"WS_LIGHT_Jellyfish_Ribbon_{i}",vertices,[(j,j+1,j+3,j+2) for j in range(0,54,2)],cream,DETAIL,True)
        ribbon.modifiers.new("Glass ribbon thickness","SOLIDIFY").thickness=.0014
    lamp=light("WS_LIGHT_Jellyfish_WarmPool","POINT",(x,y,1.674),5,(1,.80,.53),.081)
    lamp.visible_camera=False


def desk_lamp(mats):
    white,brass=mats["SunroomWhite"],mats["WarmBrass"]
    x,y=-.52,5.28
    lathe("WS_LIGHT_DeskLamp_Base",(x,y,0),[(.069,.7834),(.074,.788),(.074,.800),(.069,.805)],white)
    bottom=(x,y,.826)
    elbow=(-.575,5.29,1.009)
    shoulder=(-.457,5.214,1.165)
    for point in (bottom,elbow,shoulder):
        oval("WS_LIGHT_DeskLamp_Joint",point,(.015,.015,.015),brass,ROOM)
    rod("WS_LIGHT_DeskLamp_LowerArm",bottom,elbow,.0055,white,ROOM)
    rod("WS_LIGHT_DeskLamp_UpperArm",elbow,shoulder,.0055,white,ROOM)
    rod("WS_LIGHT_DeskLamp_Switch",(-.499,5.239,.806),(-.503,5.239,.819),.003,brass)
    center=Vector(DESK_LAMP)
    direction=(center-Vector(DESK_TARGET)).normalized()
    rotation=direction.to_track_quat('Z','Y')
    n=48
    profile=[(.065,-.042),(.066,-.039),(.060,-.030),(.048,-.008),(.036,.011),(.027,.028),
             (.021,.035),(.019,.035),(.023,.024),(.050,-.015),(.062,-.040),(.065,-.042)]
    vertices=[center+rotation@Vector((r*math.cos(i*math.tau/n),r*math.sin(i*math.tau/n),z))
              for r,z in profile for i in range(n)]
    faces=[(j*n+i,j*n+(i+1)%n,(j+1)*n+(i+1)%n,(j+1)*n+i)
           for j in range(len(profile)-1) for i in range(n)]
    mesh("WS_LIGHT_DeskLamp_Shade",vertices,faces,white,ROOM,True)
    bulb=material("DeskLampBulb",(1,.78,.46),.31,emission=2.3)
    oval("WS_LIGHT_DeskLamp_Bulb",center-direction*.025,(.022,.022,.019),bulb)
    spot=light("WS_LIGHT_DeskLamp_Pool","AREA",center-direction*.048,5,(1,.84,.65),.115,DESK_TARGET)
    spot.visible_camera=False
    light("WS_LIGHT_Alcove_Wash","AREA",(.04,5.805,2.32),8,(1,.85,.65),.20,(.04,5.77,1.25))
    rod("WS_LIGHT_Alcove_Downlight",(.04,5.805,2.406),(.04,5.805,2.428),.037,white)


def charm(name, center, radii, points, mat, kind=DETAIL):
    x,y,z=center
    verts=[(x,y+s*.003,z) for s in (-1,1)]
    verts += [(x+radii[i%len(radii)]*math.sin(i*math.tau/points),y,
               z+radii[i%len(radii)]*math.cos(i*math.tau/points)) for i in range(points)]
    faces=[(0,2+i,2+(i+1)%points) for i in range(points)]
    faces += [(1,2+(i+1)%points,2+i) for i in range(points)]
    return bevel(mesh(name,verts,faces,mat,kind,True),.001)


def whale_mobile(mats):
    brass=mats["WarmBrass"]
    belly=material("WhaleSatinBrass",(.97,.789,.438),.39,metallic=.34)
    eye=material("WhaleEye",(.014,.024,.035),.21,metallic=.18)
    x,y,z=-.36,2.482,1.483
    # Whale faces the reading camera in three-quarter profile.
    rotation=Quaternion((0,0,1),math.radians(42))
    def local(point):
        return Vector((x,y,z))+rotation@Vector(point)
    n=28
    body_profile=[(-.142,.014,.003,.004),(-.135,.018,.031,.033),(-.111,.015,.048,.050),
                  (-.067,.006,.057,.061),(-.012,-.009,.052,.052),(.042,-.014,.033,.032),
                  (.084,.003,.019,.019),(.108,.030,.012,.013),(.124,.064,.008,.010)]
    vertices=[local((xx,ry*math.cos(i*math.tau/n),zz+rz*math.sin(i*math.tau/n)))
              for xx,zz,ry,rz in body_profile for i in range(n)]
    faces=[(j*n+i,j*n+(i+1)%n,(j+1)*n+(i+1)%n,(j+1)*n+i)
           for j in range(len(body_profile)-1) for i in range(n)]
    faces += [tuple(reversed(range(n))),tuple(range(len(vertices)-n,len(vertices)))]
    body=mesh("WS_PROP_WhaleMobile_Body",vertices,faces,brass,DETAIL,True)
    body.modifiers.new("Whale contour","SUBSURF").levels=2
    body.data.materials.append(belly)
    for poly in body.data.polygons:
        if poly.index<len(faces)-2 and 15 <= poly.index%n <= 26:
            poly.material_index=1
    for s in (-1,1):
        fin=oval("WS_PROP_WhaleMobile_Flipper",local((-.022,s*.054,-.039)),(.047,.012,.016),brass)
        fin.rotation_euler=(rotation@Quaternion((0,0,1),s*.43)@Quaternion((0,1,0),.82)).to_euler()
        tail=oval("WS_PROP_WhaleMobile_Fluke",local((.124+s*.021,s*.013,.075)),(.036,.021,.008),brass)
        tail.rotation_euler=(rotation@Quaternion((0,1,0),-.56*s)@Quaternion((0,0,1),.4)).to_euler()
        oval("WS_PROP_WhaleMobile_Eye",local((-.083,s*.054,.012)),(.0054,.004,.0054),eye)
        line("WS_PROP_WhaleMobile_Mouth",[local(p) for p in
             [(-.140,s*.016,.012),(-.124,s*.039,.002),(-.108,s*.046,-.003),(-.098,s*.051,-.001)]],.00115,eye)
    oval("WS_PROP_WhaleMobile_Cap",(x,y,2.866),(.025,.025,.014),brass)
    line("WS_PROP_WhaleMobile_HangingLine",[(x,y,2.866),local((0,0,.187))],.0014,brass)
    bar=[local((xx*.019,0,.186-.047*(xx/12)**2)) for xx in range(-12,13)]
    line("WS_PROP_WhaleMobile_BalanceRod",bar,.004,brass)
    line("WS_PROP_WhaleMobile_CenterLine",[local((0,0,.187)),local((-.035,0,.053))],.001,brass)
    for i,s in enumerate((-1,1)):
        end=local((s*.228,0,.139))
        tip=local((s*.228,0,-.034+i*.023))
        oval("WS_PROP_WhaleMobile_Finial",end,(.008,.008,.008),brass)
        line("WS_PROP_WhaleMobile_CharmLine",[end,tip],.00085,brass)
        if i==0:
            charm("WS_PROP_WhaleMobile_Star",tip+Vector((0,0,-.021)),(.027,.011),10,brass)
        else:
            oval("WS_PROP_WhaleMobile_Drop",tip+Vector((0,0,-.016)),(.011,.008,.024),brass)


def leaf(name, start, end, width, mat, kind=DETAIL):
    a,b=Vector(start),Vector(end)
    v=b-a
    cross=v.cross(Vector((0,0,1)))
    if cross.length<.001:
        cross=Vector((1,0,0))
    cross.normalize()
    up=cross.cross(v).normalized()
    vertices=[]
    midrib=[]
    for i in range(9):
        t=i/8
        p=a+v*t+up*(width*.48*math.sin(t*math.pi))
        envelope=width*max(.025,math.sin(math.pi*t)**.72)*(1.15-.39*t)
        if kind == DETAIL:
            envelope *= .73+.067*math.sin(5*math.pi*t)
            p.z -= width*.89*t**3
        vertices.extend((p+cross*envelope,p+up*envelope*.18,p-cross*envelope))
        midrib.append(p+up*envelope*.18)
    faces=[(i+j,i+j+1,i+j+4,i+j+3) for i in range(0,len(vertices)-3,3) for j in range(2)]
    obj=mesh(name,vertices,faces,mat,kind,True)
    obj.modifiers.new("Thin leaf","SOLIDIFY").thickness=.00055
    if kind == DETAIL:
        line(name+"_Midrib",midrib,width*.023,bpy.data.materials["WS_Mat_LeafVein"])
    return obj


def foliage(name, root, height, spread, leaf_mats, branches=12, kind=DETAIL, seed=25):
    root=Vector(root)
    randomizer=random.Random(seed)
    stem=leaf_mats[0]
    for i in range(branches):
        a=i*2.39996
        t=randomizer.uniform(.47,1)
        direction=Vector((math.cos(a),math.sin(a),0))
        mid=root+direction*(spread*randomizer.uniform(.10,.31))+Vector((0,0,height*t*.59))
        reach=randomizer.uniform(.57,1)
        end=root+direction*spread*reach+Vector((0,0,height*t))
        if kind == DETAIL:
            end.z -= height*.29*reach**4
        line(name+"_Stem",[root,(root+mid)*.5+Vector((0,0,height*.09)),mid],max(.0007,spread*.012),stem,kind)
        leaf(name+"_Leaf",mid,end,spread*randomizer.uniform(.14,.30),leaf_mats[i%len(leaf_mats)],kind)


def flower_cluster(name, center, radius, colors, rng, kind):
    # Keep the dark core recessed so the silhouette is formed by individual florets.
    center=Vector(center)
    count = 84 if kind == DETAIL else 49
    oval(name+"_Volume",center,(radius*.71,)*3,colors[0],kind,12,7)
    verts,faces,slots=[],[],[]
    for i in range(count):
        z=.99-1.83*i/(count-1)
        a=i*2.39996
        r=math.sqrt(max(0,1-z*z))
        normal=Vector((math.cos(a)*r,math.sin(a)*r,z))
        u=normal.cross(Vector((0,0,1))).normalized()
        v=normal.cross(u)
        c=center+normal*radius*rng.uniform(.81,1.01)
        shade=rng.randrange(len(colors))
        size=radius*math.sqrt(84/count)*rng.uniform(.155,.208)
        for j in range(4):
            k=j*math.tau/4+a*.27+rng.uniform(-.12,.12)
            direction=u*math.cos(k)+v*math.sin(k)
            side=normal.cross(direction)
            s=size*rng.uniform(.85,1.12)
            idx=len(verts)
            for along,across,lift in ((.77,0,.12),(.04,0,0),(.62,-.54,.20),
                                      (1.10,-.58,.33),(1.39,-.31,.31),(1.47,0,.25),
                                      (1.39,.31,.31),(1.10,.58,.33),(.62,.54,.20)):
                verts.append(c+s*(direction*along+side*across+normal*lift))
            faces.extend((idx,idx+k,idx+1+k%8) for k in range(1,9))
            slots.extend([shade]*8)
    obj=mesh(name+"_Florets",verts,faces,colors[0],kind,True)
    for mat in colors[1:]:
        obj.data.materials.append(mat)
    for poly,slot in zip(obj.data.polygons,slots):
        poly.material_index=slot


def pot(name, center, height, radius, clay, soil, kind=DETAIL):
    x,y,z=center
    lathe(name+"_Saucer",(x,y,z),[(radius*.70,0),(radius*.82,.003),(radius*.91,.011),(radius*.89,.016)],clay,kind,steps=36)
    h=height
    lathe(name+"_Terracotta",(x,y,z),[(radius*.63,.010),(radius*.70,.017),(radius*.89,h*.82),
          (radius,h*.86),(radius,h),(radius*.87,h),(radius*.84,h*.83),(radius*.64,.026)],clay,kind,steps=40)
    lathe(name+"_Soil",(x,y,z),[(radius*.85,h*.846),(radius*.85,h*.85)],soil,kind,steps=20)


def hydrangea(name, root, size, flower_mats, leaves, clay=None, soil=None, kind=DETAIL, seed=12, count=3):
    root=Vector(root)
    randomizer=random.Random(seed)
    if clay:
        pot(name,root,size*.38,size*.235,clay,soil,kind)
        root.z+=size*.35
    foliage(name,root,size*.58,size*.47,leaves,9,kind,seed)
    for i in range(count):
        angle=i*2.39996+.27
        spread=size*randomizer.uniform(.16,.43)
        end=root+Vector((math.cos(angle)*spread,math.sin(angle)*spread,size*(.82-.37*randomizer.random())))
        line(name+"_Cane",[root,root.lerp(end,.48)+Vector((.006,0,.012)),end],size*.014,leaves[0],kind)
        flower_cluster(name+"_Flower",end,size*randomizer.uniform(.22,.285),flower_mats,randomizer,kind)


def plants(mats):
    glass=glazing_material()
    water=material("JarWater",(.84,.97,.96),.045,transmission=.96)
    water.node_tree.nodes.active.inputs["IOR"].default_value=1.333
    material("LeafVein",(.373,.521,.125),.78)
    root_color=material("HydroponicRoots",(.67,.68,.42),.81)
    soil=material("PottingSoil",(.146,.090,.051),.89)
    leaf_mats=[material(f"WindowLeaf_{i}",col,.58,sheen=.11) for i,col in enumerate(
        [(.106,.222,.063),(.199,.357,.071),(.270,.431,.104),(.093,.289,.106)])]
    mats["LeafColors"]=leaf_mats
    for leaf_mat in leaf_mats:
        texture(leaf_mat,32,.21,.0018,tint=.51)
    ceramic=material("PorcelainPot",(.787,.727,.617),.67)
    terracotta=material("IvoryTerracotta",(.52,.285,.145),.75)
    blue=[material(f"HydrangeaBlue_{i}",color,.77) for i,color in enumerate(
        [(.23,.36,.70),(.37,.51,.82),(.48,.59,.86),(.59,.67,.87),(.75,.81,.93)])]
    ivory=[material(f"HydrangeaIvory_{i}",color,.77) for i,color in enumerate(
        [(.68,.75,.47),(.85,.87,.68),(.95,.91,.73),(1,.97,.83)])]
    mats["FlowerBlue"],mats["FlowerIvory"]=blue,ivory
    for i,y in enumerate((.45,.82)):
        x,z=-1.26,.515
        r=.067-.012*i
        h=.131-.011*i
        profile=[(.001,.004),(r*.91,.004),(r,.013),(r,h*.65),(r*.93,h*.76),(r*.67,h*.88),
                 (r*.68,h*.95),(r*.75,h*.96),(r*.75,h),(r*.61,h)]
        # Open mouth with a thin wall and a visibly thick glass foot.
        profile += [(r*.60,h*.90),(r*.84,h*.75),(r*.91,h*.65),(r*.91,.017),(r*.85,.011),(.001,.011)]
        lathe("WS_PROP_HydroponicGlass",(x,y,z),profile,glass,DETAIL)
        lathe("WS_PROP_HydroponicWater",(x,y,z),[(r*.90,.012),(r*.90,h*.63)],water,DETAIL)
        for j in range(9):
            a=j*2.39996
            points=[(x+math.cos(a+t*.8)*(.012+.026*t),y+math.sin(a+t*1.9)*(.012+.027*t),
                     z+h-.102*t) for t in (0,.17,.35,.52,.72,1)]
            line("WS_PROP_HydroponicRoot",points,.0011,root_color)
        foliage("WS_PROP_HydroponicPlant",(x,y,z+h*.89),.245-.038*i,.122-.020*i,leaf_mats,10,seed=10+i)
    hydrangea("WS_PROP_BlueHydrangea",(-1.26,1.18,.515),.302,blue,leaf_mats,ceramic,soil)
    hydrangea("WS_PROP_IvoryHydrangea",(-1.26,1.52,.515),.244,ivory,leaf_mats,terracotta,soil,seed=22)
    hydrangea("WS_PROP_ForegroundHydrangea",(-1.08,.12,.003),.45,blue,leaf_mats,ceramic,soil,seed=79,count=4)
    pot("WS_PROP_CornerPlanter",(-1.07,4.77,.710),.17,.082,ceramic,soil)
    foliage("WS_PROP_CornerPlant",(-1.07,4.77,.865),.53,.252,leaf_mats,23,seed=9)


def sailboat(mats):
    navy,white=mats["BookCloth"],mats["SunroomWhite"]
    oak=material("ModelBalsa",(.60,.358,.159),.67)
    texture(oak,25,.2,.001,(.32,2.5,2.5),.3)
    center=Vector((-1.245,1.98,.515))
    q=Quaternion((0,0,1),math.radians(67))
    def p(x,y,z):
        return center+q@Vector((x,y,z))
    stand=box("WS_PROP_Sailboat_Stand",p(0,0,.006),(.188,.066,.012),oak,.003,DETAIL)
    stand.rotation_euler=q.to_euler()
    for x in (-.068,.068):
        for s in (-1,1):
            rod("WS_PROP_Sailboat_Cradle",p(x,s*.020,.012),p(x,s*.012,.044),.005,oak)
    sections=[(-.109,.002,.068),(-.090,.021,.064),(-.050,.031,.057),
              (0,.035,.049),(.049,.029,.051),(.092,.015,.060),(.118,.002,.078)]
    vertices=[p(x,w*math.cos(i*math.pi/12),z-.024*math.sin(i*math.pi/12))
              for x,w,z in sections for i in range(13)]
    faces=[(j*13+i,j*13+i+1,(j+1)*13+i+1,(j+1)*13+i) for j in range(len(sections)-1) for i in range(12)]
    faces += [tuple(range(12,len(vertices),13))+tuple(reversed(range(0,len(vertices),13)))]
    mesh("WS_PROP_Sailboat_Hull",vertices,faces,oak,DETAIL,True)
    for i in (2,10):
        line("WS_PROP_Sailboat_Waterline",[vertices[k*13+i] for k in range(len(sections))],.0015,navy)
    rod("WS_PROP_Sailboat_Mast",p(0,0,.052),p(0,0,.238),.0034,oak,tip=.002)
    rod("WS_PROP_Sailboat_Boom",p(-.094,0,.091),p(0,0,.092),.002,oak)
    for i,(a,b,c) in enumerate((((-.093,0,.095),(-.003,0,.093),(-.003,0,.229)),
                                ((.004,0,.104),(.092,0,.094),(.004,0,.213)))):
        v=[p(*a),p(*b),p(*c),p(sum(k[0] for k in (a,b,c))/3,.012,sum(k[2] for k in (a,b,c))/3)]
        sail=mesh(f"WS_PROP_Sailboat_Sail_{i}",v,[(0,1,3),(1,2,3),(2,0,3)],white,DETAIL,True)
        sail.modifiers.new("Cotton sail","SOLIDIFY").thickness=.0005
        line("WS_PROP_Sailboat_Seam",[v[0],v[1],v[2],v[0]],.001,white)
    line("WS_PROP_Sailboat_Stays",[p(-.107,0,.069),p(0,0,.238),p(.116,0,.078)],.0006,oak)


def book(name, point, dims, cover, pages, opened=False):
    x,y,z=point
    w,d,h=dims
    if not opened:
        box(name+"_PageBlock",(x,y,z),(w-.004,d-.007,h-.006),pages,.0013,DETAIL)
        for sign in (-1,1):
            box(name+"_Cover",(x+sign*(w/2-.001),y,z),(.002,d,h),cover,.0008,DETAIL)
        box(name+"_Spine",(x,y-d/2+.002,z),(w,.006,h),cover,.0028,DETAIL)
        for offset in (.016,.021,h-.019):
            box(name+"_Foil",(x,y-d/2-.0012,z-h/2+offset),(w-.005,.0006,.0014),pages,.0002,DETAIL)
        return
    n=24
    for sign in (-1,1):
        vertices=[]
        for j in range(n+1):
            t=j/n
            bend=.012*math.sin(math.pi*t)**1.06+.002*(1-t)
            for jz in (0,1):
                for jy in (-1,1):
                    vertices.append((x+sign*(.001+w*.49*t),y+jy*d/2,z+bend+jz*(h-.003*t)))
        # Explicit strip topology along the lower, upper and outer page edges.
        faces=[(0,2,3,1),(n*4,n*4+1,n*4+3,n*4+2)]
        faces += [(j*4+a,j*4+b,(j+1)*4+b,(j+1)*4+a) for j in range(n)
                  for a,b in ((0,1),(1,3),(3,2),(2,0))]
        page=mesh(name+"_PageWing",vertices,faces,pages,DETAIL)
        bevel(page,.0006)
        for row in range(8):
            stop = (18,21,20,12,19,21,15,9)[row]
            marks = []
            for j in range(3,stop):
                px,_,pz = vertices[4*j+2]
                marks.append((px,y+d*(.35-.091*row),pz+.00024))
            line(name+"_Ruling",marks,.00023,cover)
        outline=[]
        for j in range(n+1):
            t=j/n
            height=z+.012*math.sin(math.pi*t)**1.06+.002*(1-t)-.002
            outline.extend((x+sign*(.001+w*.50*t),y+side*(d+.003)/2,height) for side in (-1,1))
        spine=mesh(name+"_LinenCover",outline,[(j,j+1,j+3,j+2) for j in range(0,n*2,2)],cover,DETAIL,True)
        spine.modifiers.new("Book board","SOLIDIFY").thickness=.0018
        for k in range(4):
            line(name+"_PageEdge",[(x+sign*(.001+w*.49*t),y-d*.5004,
                 z+.012*math.sin(math.pi*t)**1.06+.002*(1-t)+(h-.003*t)*(k+1)/5)
                 for t in (j/n for j in range(n+1))],.00016,cover)
    line(name+"_ClothSpine",[(x,y-d*.505,z+.001),(x,y+d*.505,z+.001)],.0023,cover)
    ribbon=box(name+"_Ribbon",(x+.003,y-d*.515,z+.001),(.0045,.013,.0007),cover,.0003,DETAIL)
    ribbon.rotation_euler.z=.15


def side_table_notes(mats):
    navy,brass=mats["BookCloth"],mats["WarmBrass"]
    pages=material("NotebookPaper",(.94,.873,.718),.89)
    start=set(bpy.context.scene.objects)
    x,y,z=-.63,1.051,.570
    book("WS_PROP_TableNotebook",(x,y,z),(.142,.083,.008),navy,pages,opened=True)
    glass=glazing_material()
    rot=Quaternion((0,0,1),math.radians(-19))
    base=Vector((x+.004,y+.005,z+.021))
    def p(x,y,z):
        return base+rot@Vector((x*2.66,y*2.23,z))
    for s in (-1,1):
        ring=[p(s*.0108+.0094*math.cos(a*math.tau/32),
                .0087*math.sin(a*math.tau/32),.004*math.sin(a*math.tau/32)) for a in range(32)]
        line("WS_PROP_TableGlasses_Rim",ring+[ring[0]],.00065,brass)
        mesh("WS_PROP_TableGlasses_Lens",ring,[tuple(range(32))],glass,DETAIL)
        line("WS_PROP_TableGlasses_Temple",[p(s*.0202,0,0),p(s*.0175,-.017,.001),p(s*.005,-.023,-.001)],.00065,brass)
    line("WS_PROP_TableGlasses_Bridge",[p(-.0016,0,0),p(0,.002,.0004),p(.0016,0,0)],.00068,brass)
    return set(bpy.context.scene.objects)-start


def shell(name, center, scale, mat):
    x,y,z=center
    n=48
    vertices=[]
    for j in range(10):
        t=.02+.98*j/9
        for i in range(n+1):
            a=-1.20+2.4*i/n
            r=t*scale*(1+.032*math.cos(a*34))
            vertices.append((x+r*math.sin(a),y-.018*math.sin(t*math.pi*.8)-.0042*t*math.cos(a*34),
                             z+r*math.cos(a)))
    faces=[(j*(n+1)+i,j*(n+1)+i+1,(j+1)*(n+1)+i+1,(j+1)*(n+1)+i)
           for j in range(9) for i in range(n)]
    obj=mesh(name,vertices,faces,mat,DETAIL,True)
    obj.modifiers.new("Shell thickness","SOLIDIFY").thickness=.0018


def postcard(card, sky, sea, hills, paper, gold, variant):
    """Layer miniature cut-paper coastal prints on the corkboard."""
    def cutout(name, points, layer, mat):
        vertices = [(x*.112,-.0014-layer*.00025,z*.068+.003) for x,z in points]
        shape = mesh("WS_PROP_Card_"+name,vertices,[tuple(range(len(points)))],mat,DETAIL)
        shape.parent = card

    cutout("Sky",[(-.5,-.5),(.5,-.5),(.5,.5),(-.5,.5)],0,sky)
    sun = -.28 if variant%2 else .24
    cutout("Sun",[(sun+.064*math.cos(i*math.pi/10),.29+.10*math.sin(i*math.pi/10))
                  for i in range(20)],1,gold)
    cutout("Headland",[(-.5,-.15),(.5,-.15),(.5,.15),(.37,.11),(.14,-.02),
                      (-.17,.12 if variant%2 else .32),(-.32,.16),(-.5,.12)],2,hills)
    cutout("Bay",[(-.5,-.5),(.5,-.5),(.5,-.09),(-.5,-.09)],3,sea)
    for x in ((-.12,.27) if variant > 1 else (sun,)):
        cutout("Sail",[(x,-.25),(x+.12,-.25),(x,.045)],4,paper)
        cutout("Hull",[(x-.03,-.33),(x+.09,-.33),(x+.16,-.275),(x-.065,-.275)],5,paper)


def display(mats):
    navy,blue,brass=(mats[k] for k in ("BookCloth","CeladonNiche","WarmBrass"))
    cream=material("IvoryPaper",(.86,.78,.615),.91)
    oak=material("FrameWalnut",(.336,.156,.061),.48)
    texture(oak,12,.18,.002,(.14,2,4),.37)
    pink=material("BookRose",(.44,.249,.202),.71)
    dark=material("BookTeal",(.057,.195,.178),.67)
    sand=material("Shell",(.90,.76,.56),.60)
    yellow=material("StickyYellow",(.93,.82,.43),.72)
    poster=material("PostcardSky",(.23,.53,.75),.58)
    peach=material("PostcardSunset",(.92,.436,.227),.84)
    ink=material("PostcardInk",(.056,.22,.406),.88)
    cork=material("PinboardCork",(.44,.235,.106),.86)
    texture(cork,110,.24,.0016,tint=.15)
    for level,z in enumerate((.892,1.192,1.492)):
        x=-1.168
        for i in range((6,4,5)[level]):
            w=.027+.006*((i+level)%3)
            h=.126+.021*((i*5+level)%4)+.011*(level%2)
            book(f"WS_PROP_ShelfBook_{level}_{i}",(x+w/2,5.819+.004*math.sin(11*i),z+h*.5),(w,.124,h),
                   (navy,blue,pink,dark)[(level+i)%4],cream)
            x+=w+.003
    shell("WS_PROP_Scallop",(-1.03,5.81,1.793),.063,sand)
    charm("WS_PROP_Starfish",(-.803,5.82,1.836),(.052,.022),10,sand)
    for i in range(4):
        oval("WS_PROP_Conch",(-.74-.016*i,5.831,1.215+i*.009),(.031-.004*i,.024-.003*i,.027-.004*i),sand)
    for idx,z in enumerate((.905,.927)):
        flat=box("WS_PROP_StackedBook",(-.800,5.82,z),(.139,.116,.020),(navy,blue)[idx],.0019,DETAIL)
        box("WS_PROP_StackedBookPaper",(flat.location.x,flat.location.y-.004,z),(.130,.115,.013),cream,.001,DETAIL)
    # The glass dome and foliage sit behind the open decorative ledge.
    glass=glazing_material()
    lathe("WS_PROP_ClocheBase",(-.880,5.841,1.192),[(.047,0),(.046,.009)],oak,DETAIL)
    profile=[(.046,0),(.046,.064),(.044,.077),(.035,.092),(.022,.103),(.003,.108)]
    lathe("WS_PROP_Cloche",(-.880,5.841,1.201),profile,glass,DETAIL)
    for i in range(5):
        a=i*2.39996
        line("WS_PROP_ClocheCoral",[(-.88,5.841,1.207),(-.88+.007*math.cos(a),5.841+.007*math.sin(a),1.24),
             (-.88+.030*math.cos(a),5.841+.030*math.sin(a),1.267+i*.002)],.0021,sand)
    box("WS_PROP_NichePictureFrame",(-.815,5.86,1.552),(.105,.020,.116),oak,.005,DETAIL)
    box("WS_PROP_NichePicture",(-.815,5.848,1.552),(.088,.003,.097),poster,.001,DETAIL)
    box("WS_PROP_NichePictureSea",(-.815,5.845,1.531),(.082,.001,.040),blue,.001,DETAIL)
    box("WS_PROP_Pinboard_Frame",(-.02,5.928,1.46),(.78,.030,.52),oak,.009,DETAIL)
    box("WS_PROP_Pinboard_Cork",(-.02,5.910,1.46),(.732,.007,.471),cork,.003,DETAIL)
    line("WS_PROP_Pinboard_Hanger",[(-.36,5.918,1.72),(-.02,5.917,1.845),(.32,5.918,1.72)],.002,oak)
    for i,(x,z,angle) in enumerate(((-.259,1.532,.11),(-.069,1.571,-.15),(.125,1.520,.09),
                                     (-.216,1.389,-.08),(-.026,1.370,.10),(.210,1.397,-.12))):
        w,h=(.136,.095) if i not in (2,5) else (.075,.077)
        card=box("WS_PROP_Pinboard_Note",(x,5.904,z),(w,.002,h),yellow if i in (2,5) else cream,.001,DETAIL)
        card.rotation_euler.y=angle
        if i in (2,5):
            for step in range(3):
                stamp=box("WS_PROP_Pinboard_Ink",(0,-.0016,-.01*step),(.054-step*.009,.001,.0025),
                          ink,.0004,DETAIL)
                stamp.parent=card
        else:
            postcard(card,(poster,peach,blue,poster,blue)[i],ink if i%2 else poster,
                     dark if i%2 else ink,cream,yellow,i)
        oval("WS_PROP_Pinboard_Pushpin",(x,5.896,z+.039),(.006,.006,.006),oak)
    start=set(bpy.context.scene.objects)
    glaze=material("SeafoamGlaze",(.145,.405,.424),.26)
    lathe("WS_PROP_PenCup",(-.608,5.396,.7834),[(.036,0),(.038,.005),(.039,.087),(.038,.090),(.034,.090),(.033,.083),(.031,.012)],glaze,DETAIL)
    lathe("WS_PROP_PenCupFoot",(-.608,5.396,.7834),[(.036,0),(.038,.002),(.0385,.007)],brass,DETAIL)
    for i in range(4):
        rod("WS_PROP_DeskPen",(-.612+i*.005,5.39+i*.004,.82),(-.622+i*.010,5.38+i*.01,.925+i*.008),
            .0028, (navy,brass,oak,pink)[i])
    for i in range(3):
        book(f"WS_PROP_DeskBook_{i}",(.43+i*.047,5.426,.856+i*.005),(.031,.119,.14+i*.01),(navy,blue,pink)[i],cream)
    box("WS_PROP_DeskBookend",(.551,5.432,.838),(.009,.127,.109),dark,.0035,DETAIL)
    for z in (.86,.868):
        box("WS_PROP_DeskBookend_Inlay",(.5555,5.432,z),(.0008,.111,.0018),brass,.0003,DETAIL)
    box("WS_PROP_DeskBookendTongue",(.548,5.432,.785),(.073,.124,.003),brass,.0008,DETAIL)
    return set(bpy.context.scene.objects)-start


def verify_clearance(groups):
    anchors={
        "sofa":[(-.62,1.25,.09),(-.42,1.16,.15)],
        "desk":[(.085,5.005,.09),(.34,5.10,.15)],
    }
    for group, objects in groups.items():
        for obj in objects:
            corners=[obj.matrix_world@Vector(v) for v in obj.bound_box]
            low_x, high_x=min(v.x for v in corners),max(v.x for v in corners)
            low_y, high_y=min(v.y for v in corners),max(v.y for v in corners)
            for x,y,radius in anchors[group]:
                d=math.hypot(max(low_x-x,0,x-high_x),max(low_y-y,0,y-high_y))
                assert d>=radius,(obj.name,d,radius)
    print("Reading and desk props clear both cup positions and adjacent decor slots.",flush=True)


def build(mats):
    mats["BookCloth"] = material("BookCloth",(.038,.085,.195),.82)
    jellyfish(mats)
    desk_lamp(mats)
    whale_mobile(mats)
    plants(mats)
    sailboat(mats)
    sofa=side_table_notes(mats)
    desk=display(mats)
    bpy.context.view_layer.update()
    verify_clearance({"sofa":sofa,"desk":desk})

