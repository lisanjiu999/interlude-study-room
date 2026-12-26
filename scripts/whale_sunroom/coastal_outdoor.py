"""Coastal scenery seen through the conservatory, excluded from the depth mesh."""
import math
import random
from pathlib import Path

import bpy
from mathutils import Matrix, Vector
from mathutils.geometry import interpolate_bezier

from .palette import OUTSIDE, box, lathe, line, material, mesh, oval, rod, texture
from .props_and_lamps import foliage, hydrangea, light


def shoreline(y):
    return -7.3-1.57*math.sin(y*.145)-.72*math.sin(y*.32)


def meadow(ys, strips):
    """Interpolate the same slope used by the shore mesh beneath the window."""
    rng = random.Random(117)
    colors = [material(f"Meadow_{i}", color, .86, emission=.09) for i,color in enumerate(
        ((.19,.33,.057),(.34,.48,.086),(.43,.58,.135),(.59,.65,.18)))]
    verts, faces, slots = [], [], []
    for _ in range(26700):
        y = rng.uniform(-5,17)
        i = int((y-ys[0])/.76)
        band = rng.randrange(2)
        t = rng.random()
        start, end = strips[band:band+2]
        a = Vector(start(ys[i])).lerp(Vector(end(ys[i])),t)
        b = Vector(start(ys[i+1])).lerp(Vector(end(ys[i+1])),t)
        root = a.lerp(b,(y-ys[i])/.76)
        patch = .5+.25*math.sin(5*root.x+y)+.25*math.sin(8*y-3*root.x)
        height = rng.uniform(.026,.083)*(.69+patch)
        for j in range(4):
            angle = j*1.57+rng.random()
            direction = Vector((math.cos(angle),math.sin(angle),0))
            side = Vector((-direction.y,direction.x,0))*.008
            base = root+direction*.013-Vector((0,0,.009))
            tip = base+direction*height*.62+Vector((.018,0,height))
            n = len(verts)
            verts.extend((base-side,base+side,tip))
            faces.append((n,n+1,n+2))
            slots.append(int(1.7*patch+rng.uniform(0,2.25)))
    grass = mesh("WS_OUT_MeadowTufts",verts,faces,colors[0],OUTSIDE)
    for mat in colors[1:]:
        grass.data.materials.append(mat)
    for face, index in zip(grass.data.polygons,slots):
        face.material_index = index


def wildflowers():
    rng = random.Random(254)
    ivory = material("WildDaisy",(.96,.946,.812),.85,emission=.32)
    buttercup = material("Buttercup",(.956,.55,.052),.76,emission=.28)
    stem = material("FlowerStem",(.128,.269,.046),.87)
    verts, faces, slots = [], [], []
    for _ in range(82):
        y = rng.uniform(-4,15)
        x = rng.uniform(-3.65,-1.66)
        color = int(rng.random()<.32)
        for _ in range(rng.randint(5,17)):
            p = Vector((x+rng.gauss(0,.15),y+rng.gauss(0,.20),-.27+rng.uniform(.045,.155)))
            n = len(verts)
            r = rng.uniform(.011,.027)
            tilt = rng.uniform(.34,1.26)
            verts.append(p)
            for j in range(10):
                a = math.tau*j/10
                dx = r*math.cos(a)*(.66 if j%2 else 1)
                dy = r*math.sin(a)*(.66 if j%2 else 1)
                verts.append(p+Vector((dx*math.cos(tilt),dy,-dx*math.sin(tilt)+.005)))
                faces.append((n,n+j+1,n+1+(j+1)%10))
                slots.append(color)
            verts.extend((p+Vector((.015,-.003,-.25)),p+Vector((.015,.003,-.25))))
            faces.append((n,n+11,n+12))
            slots.append(2)
    patch = mesh("WS_OUT_Wildflowers",verts,faces,ivory,OUTSIDE,True)
    patch.data.materials.append(buttercup)
    patch.data.materials.append(stem)
    for polygon,index in zip(patch.data.polygons,slots):
        polygon.material_index=index


def coast(mats):
    grass=material("CoastalGrass",(.22,.43,.075),.86)
    texture(grass,3.8,.40,.083,(1,.7,1),.76)
    rock=material("CoastalCliff",(.36,.37,.29),.92)
    texture(rock,1.25,.39,.14,(1,1,.42),.24)
    sand=material("GardenFootpath",(.66,.52,.31),.94)
    texture(sand,2.4,.18,.027,tint=.14)
    wood=material("FenceHoneyOak",(.38,.255,.121),.74)
    texture(wood,2.4,.19,.018,(1,1,.32),.22)
    n=151
    ys=[-38+i*.76 for i in range(n)]
    strips=[
        lambda y:(-.80,y,-.27),
        lambda y:(shoreline(y)+3.8,y,-.27+.075*math.cos(y*.45)),
        lambda y:(shoreline(y)+2.02,y,-.39+.07*math.cos(y*.44)),
        lambda y:(shoreline(y)+.46,y,-.51+.07*math.cos(y*.48)),
        lambda y:(shoreline(y),y,-.66+.08*math.sin(y*1.8)),
        lambda y:(shoreline(y)-.80,y,-1.39+.09*math.sin(y*2.1)),
    ]
    vertices=[row(y) for row in strips for y in ys]
    faces=[(j*n+i,j*n+i+1,(j+1)*n+i+1,(j+1)*n+i)
           for j in range(len(strips)-1) for i in range(n-1)]
    ground=mesh("WS_OUT_CoastalSlope",vertices,faces,grass,OUTSIDE,True)
    meadow(ys,strips)
    wildflowers()
    ground.data.materials.append(sand)
    ground.data.materials.append(rock)
    for face in ground.data.polygons:
        band=face.index//(n-1)
        face.material_index=1 if band==2 else 2 if band==4 else 0
    rng=random.Random(193)
    prev=None
    for i in range(34):
        y=-15+i*1.22
        x=shoreline(y)+.28
        z=-.53+.07*math.cos(y*.48)
        top=z+.73+rng.uniform(-.04,.04)
        post=box("WS_OUT_FencePost",(x,y,(top+z-.28)/2),(.137,.128,top-z+.28),wood,.018,OUTSIDE)
        post.rotation_euler.y=rng.uniform(-.05,.05)
        if prev:
            for offset in (.18,.47):
                ends=[Vector((px,py,pz+offset)) for px,py,pz in (prev,(x,y,z))]
                direction=ends[1]-ends[0]
                rail=box("WS_OUT_FenceRail",sum(ends,Vector())/2,(.080,direction.length,.106),wood,.014,OUTSIDE)
                rail.rotation_euler.z=math.atan2(-direction.x,direction.y)
                rail.rotation_euler.x=math.atan2(direction.z,math.hypot(direction.x,direction.y))
        prev=(x,y,z)
    flowers=(mats["FlowerBlue"],mats["FlowerIvory"])
    leaves=mats["LeafColors"]
    for i,(center,count,near) in enumerate([
        (-2.9,8,True),(-.7,11,True),(2.3,8,True),(5.7,7,True),(9.0,8,True),
        (3.0,10,False),(8.6,12,False),(12.8,7,False),(18.0,12,False),(23,9,False)
    ]):
        hue=flowers[int(i in (1,5,7))]
        for j in range(count):
            y=center+rng.gauss(0,.58 if near else .92)
            x=(-2.37 if near else shoreline(y)+.74)+rng.uniform(-.60,.53)
            hydrangea("WS_OUT_Hydrangea",(x,y,-.34 if near else -.58),rng.uniform(.42,.66) if near else rng.uniform(.43,.69),hue,
                      leaves,kind=OUTSIDE,seed=i*30+j+187,count=3)
    for i in range(63):
        y=rng.uniform(-8,36)
        x=shoreline(y)+rng.choice((.11,2.06))+rng.uniform(-.19,.14)
        foliage("WS_OUT_DuneLeaves",(x,y,-.63 if x-shoreline(y)<1 else -.48),rng.uniform(.32,.49),rng.uniform(.23,.42),
                leaves,9,OUTSIDE,200+i)
    for i in range(42):
        y=rng.uniform(-12,32)
        x=shoreline(y)-rng.uniform(.17,.70)
        stone=oval("WS_OUT_ShoreStone",(x,y,-1.10),(rng.uniform(.16,.52),rng.uniform(.17,.63),rng.uniform(.12,.41)),
                   rock,OUTSIDE,9,5)
        stone.rotation_euler.z=rng.uniform(-3,3)


def ocean():
    ocean=material("BayWater",(.027,.33,.59),.27,metallic=.12,emission=.28)
    tree=ocean.node_tree
    bsdf=tree.nodes.active
    bsdf.inputs["Specular IOR Level"].default_value=.125
    tex=tree.nodes.new("ShaderNodeTexCoord")
    stretch=tree.nodes.new("ShaderNodeVectorMath")
    stretch.operation='MULTIPLY'
    stretch.inputs[1].default_value=(3.9,.85,1)
    tree.links.new(tex.outputs["Object"],stretch.inputs[0])
    noise=tree.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value=.64
    noise.inputs["Detail"].default_value=2.8
    tree.links.new(stretch.outputs[0],noise.inputs["Vector"])
    bump=tree.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value=.34
    bump.inputs["Distance"].default_value=.092
    tree.links.new(noise.outputs["Fac"],bump.inputs["Height"])
    tree.links.new(bump.outputs[0],bsdf.inputs["Normal"])
    ramp=tree.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position=.14
    ramp.color_ramp.elements[0].color=(.009,.12,.33,1)
    ramp.color_ramp.elements[1].position=.82
    ramp.color_ramp.elements[1].color=(.042,.615,.64,1)
    ramp.color_ramp.elements.new(.50).color=(.012,.284,.556,1)
    # A shallow turquoise shelf grades into cobalt blue beyond the headland.
    distance=tree.nodes.new("ShaderNodeMapRange")
    distance.inputs["From Min"].default_value=7
    distance.inputs["From Max"].default_value=60
    distance.inputs["To Min"].default_value=.29
    distance.inputs["To Max"].default_value=-.24
    tree.links.new(tree.nodes.new("ShaderNodeCameraData").outputs["View Distance"],distance.inputs[0])
    hue=tree.nodes.new("ShaderNodeMath")
    hue.operation="ADD"
    tree.links.new(noise.outputs["Fac"],hue.inputs[0])
    tree.links.new(distance.outputs[0],hue.inputs[1])
    tree.links.new(hue.outputs[0],ramp.inputs[0])
    tree.links.new(ramp.outputs["Color"],bsdf.inputs["Base Color"])
    tree.links.new(ramp.outputs["Color"],bsdf.inputs["Emission Color"])
    mesh("WS_OUT_Ocean",[(-330,-350,-1.2),(-3.5,-350,-1.2),(-3.5,500,-1.2),(-330,500,-1.2)],
         [(0,1,2,3)],ocean,OUTSIDE)
    foam=material("TidalFoam",(.50,.77,.79),.47,emission=.52)
    rng=random.Random(52)
    for j in range(60):
        y=-14+j*.54+rng.uniform(-.28,.28)
        x=shoreline(y)-rng.uniform(.73,1.44)
        width=rng.uniform(.15,.93)
        line("WS_OUT_Shorebreak",[(x,y,-1.186),(x-.10,y+width*.45,-1.185),(x-.19,y+width,-1.186)],
             rng.uniform(.012,.028),foam,OUTSIDE)
    seed=random.Random(551)
    glints=material("SeaGlints",(.76,.91,1),.42,emission=3.1)
    sparkle_verts,sparkle_faces=[],[]
    for i in range(8600):
        x=-seed.uniform(7,107)
        y=seed.uniform(-38,135)
        crest=-1.02*x+4
        strength=.12+.83*math.exp(-((y-crest)/10)**2)
        if seed.random()>strength:
            continue
        # A group of narrow wavelets reads as glitter once projected toward the horizon.
        length=seed.uniform(.017,.30)*(1+abs(x)*.009)
        breadth=seed.uniform(.012,.083)
        z=-1.194
        j=len(sparkle_verts)
        sparkle_verts.extend(((x-breadth,y,z),(x,y-length,z),(x+breadth,y-.27*length,z),(x+.17*breadth,y+length,z)))
        sparkle_faces.append((j,j+1,j+2,j+3))
    mesh("WS_OUT_BaySunGlitter",sparkle_verts,sparkle_faces,glints,OUTSIDE)



def tree(mats):
    bark=material("CoastalTreeBark",(.238,.185,.102),.87)
    texture(bark,8,.41,.062,(3.8,3.8,.49),.54)
    leaf_mats=mats["LeafColors"]+[material("CoastalTreeSunLeaf",(.38,.53,.11),.79)]
    base=Vector((-3.2,-.79,-.32))
    forks=[Vector((-3.34,-.61,1.30)),Vector((-3.625,-.44,2.38)),Vector((-3.92,-.8,3.77))]
    # A continuous trunk with irregular roots and taper avoids seams between limbs.
    trunk=[(base+Vector((0,0,-.23)),.47),(base,.31),(base.lerp(forks[0],.20),.21)]
    trunk.extend((point,r) for point,r in zip(forks,(.168,.107,.035)))
    n=22
    vertices=[]
    for j,(p,r) in enumerate(trunk):
        for i in range(n):
            a=i*math.tau/n
            wobble=1+.065*math.cos(a*5+j*.52)+.073*math.cos(a*3-j*.48)
            vertices.append(p+Vector((math.cos(a)*r*wobble,math.sin(a)*r*wobble,.035*math.sin(3*a)/(j+1))))
    faces=[(j*n+i,j*n+(i+1)%n,(j+1)*n+(i+1)%n,(j+1)*n+i)
           for j in range(len(trunk)-1) for i in range(n)]
    obj=mesh("WS_OUT_CoastalTrunk",vertices,faces,bark,OUTSIDE,True)
    obj.modifiers.new("Continuous branching profile","SUBSURF").levels=2
    rng=random.Random(215)
    leaf_points, leaf_faces, leaf_slots = [], [], []
    for i in range(15):
        root=forks[i%3]
        a=i*2.39996
        root=Vector(root)
        end=Vector((-3.67+math.cos(a)*rng.uniform(.55,1.9),-.42+math.sin(a)*rng.uniform(.59,1.96),
                    rng.uniform(2.25,4.49)))
        middle=root.lerp(end,.52)+Vector((0,0,.17))
        if (end-root).length>.32:
            points=interpolate_bezier(root,middle, middle.lerp(end,.44),end,10)
            obj=line("WS_OUT_TreeLimb",points,.070 if i<6 else .042,bark,OUTSIDE)
            for j,p in enumerate(obj.data.splines[0].points):
                p.radius=max(.09,1.12-j*.108)
        for j in range(6):
            cloud=end+Vector((rng.uniform(-.49,.49),rng.uniform(-.52,.52),rng.uniform(-.41,.45)))
            for _ in range(195):
                a=rng.uniform(0,math.tau)
                h=rng.uniform(-1,1)
                p=cloud+Vector((.52*math.cos(a)*math.sqrt(1-h*h),.53*math.sin(a)*math.sqrt(1-h*h),.29*h))*rng.uniform(.42,1.08)
                along=Vector((math.cos(a),math.sin(a),rng.uniform(-.62,.75))).normalized()
                across=along.cross(Vector((0,0,1))).normalized()
                up=across.cross(along)
                length=rng.uniform(.054,.138)
                w=length*rng.uniform(.24,.43)
                n=len(leaf_points)
                leaf_points.extend([p-along*length*.6,p+across*w,p+along*length*.59+across*w*.66,
                                   p+along*length,p+along*length*.56-across*w*.56,p-across*w,p+up*w*.32])
                leaf_faces.extend(tuple(n+k for k in (m,(m+1)%6,6)) for m in range(6))
                leaf_slots.extend([rng.randrange(len(leaf_mats))]*6)
    leaves=mesh("WS_OUT_CanopyLeafSilhouettes",leaf_points,leaf_faces,leaf_mats[0],OUTSIDE,True)
    for mat in leaf_mats[1:]:
        leaves.data.materials.append(mat)
    for poly,slot in zip(leaves.data.polygons,leaf_slots):
        poly.material_index=slot


def lighthouse():
    grass=material("HeadlandGrass",(.244,.42,.109),.96)
    texture(grass,.42,.17,.16,tint=.23)
    cliff=material("HeadlandStone",(.37,.37,.31),.9,emission=.10)
    texture(cliff,.94,.25,.28,(1,1,.5),.3)
    ivory=material("LighthouseWhite",(.90,.92,.89),.68,emission=.37)
    roof=material("LighthouseRedRoof",(.42,.109,.059),.59)
    trim=material("LighthouseBlueSlate",(.155,.24,.29),.51)
    lens=material("LighthouseLantern",(.50,.72,.78),.29,emission=.26)
    center=(-61,51.1)
    n=122
    sections=[(1.10,-1.47),(1,-.72),(.97,-.30),(.91,.49),(.85,.96),(.79,1.47),(.70,1.74),(.59,1.91),(.40,1.96),(.043,1.99)]
    vertices=[]
    for factor,z in sections:
        for i in range(n):
            a=i*math.tau/n
            noise=1+.055*math.sin(8*a)+.08*math.sin(5*a+.2)+.045*math.sin(21*a+z*.42)+.022*math.sin(49*a-z*1.3)
            vertices.append((center[0]+factor*10.6*math.cos(a)*noise,center[1]+factor*11.5*math.sin(a)*noise+max(0,-math.cos(a))**3*factor*8.1,
                             z+factor*(.32*math.sin(a*5)+.14*math.sin(a*9+.4))))
    faces=[(j*n+i,j*n+(i+1)%n,(j+1)*n+(i+1)%n,(j+1)*n+i)
           for j in range(len(sections)-1) for i in range(n)]
    faces.append(tuple(range(len(vertices)-n,len(vertices))))
    land=mesh("WS_OUT_LighthouseHeadland",vertices,faces,grass,OUTSIDE)
    land.data.materials.append(cliff)
    for poly in land.data.polygons:
        poly.material_index=int(poly.index<6*n)
    rng=random.Random(662)
    light_stone=material("HeadlandSandstone",(.48,.46,.37),.91,emission=.07)
    for i in range(118):
        a=rng.uniform(0,math.tau)
        r=rng.uniform(.82,1.09)
        if math.cos(a)<-.66:
            continue
        x,y=center[0]+r*10.6*math.cos(a),center[1]+r*11.5*math.sin(a)
        height = .38+max(0,1.11-r)*rng.uniform(5,9)
        width = rng.uniform(.26,.72)
        verts = []
        for level,scale in ((-1.48,1),(-1.11+height*.69,.87),(-1.11+height,.55)):
            for j in range(6):
                angle = j*math.pi/3+a
                reach = width*scale*rng.uniform(.74,1.28)
                verts.append((x+reach*math.cos(angle)-.21*level,
                              y+reach*math.sin(angle),level+rng.uniform(-.11,.11)))
        sides=[(k+j,k+(j+1)%6,k+6+(j+1)%6,k+6+j) for k in (0,6) for j in range(6)]
        sides.append(tuple(range(12,18)))
        mesh("WS_OUT_HeadlandTalus",verts,sides,light_stone if i%3 else cliff,OUTSIDE)
    scrub = [material(f"CapeShrub_{i}",color,.88,emission=.16) for i,color in enumerate(
        ((.092,.232,.12),(.205,.364,.13),(.366,.513,.16)))]
    for i in range(9):
        a=i*math.tau/9+.15
        for _ in range(23):
            t=a+rng.uniform(-.14,.15)
            r=rng.uniform(4.6,7.8)
            p=(center[0]+r*math.cos(t),center[1]+r*math.sin(t),1.74+.19*math.sin(5*t))
            shrub=oval("WS_OUT_HeadlandShrub",p,(rng.uniform(.23,.71),rng.uniform(.32,.72),
                       rng.uniform(.22,.79)),rng.choice(scrub),OUTSIDE,11,7)
            for vertex in shrub.data.vertices:
                vertex.co *= rng.uniform(.72,1.26)
            shrub.rotation_euler.z=t
    x,y=center
    fixture_start=set(bpy.context.scene.objects)
    lathe("WS_OUT_LighthouseTower",(x,y,0),[(.87,2.91),(.89,3.1),(.693,8.10),(.827,8.20),(.85,8.34)],ivory,OUTSIDE)
    lathe("WS_OUT_LighthouseGallery",(x,y,0),[(.80,8.17),(.90,8.23),(.89,8.39),(.83,8.42)],trim,OUTSIDE)
    lathe("WS_OUT_LighthouseLantern",(x,y,0),[(.56,8.32),(.56,9.06)],lens,OUTSIDE)
    for i in range(12):
        a=i*math.tau/12
        rod("WS_OUT_LighthouseMullion",(x+.58*math.cos(a),y+.58*math.sin(a),8.37),
            (x+.58*math.cos(a),y+.58*math.sin(a),9.12),.038,trim,OUTSIDE,vertices=8)
    lathe("WS_OUT_LighthouseRoof",(x,y,0),[(.66,9.06),(.72,9.10),(.70,9.20),(.47,9.45),(.19,9.68),(.031,9.78)],roof,OUTSIDE)
    oval("WS_OUT_LighthouseBeaconFinial",(x,y,9.81),(.081,.081,.11),trim,OUTSIDE)
    for z in (4.23,5.77,7.05):
        box("WS_OUT_LighthouseWindow",(x+.852-(z-4.23)*.039,y,z),(.065,.25,.38),trim,.018,OUTSIDE)
    box("WS_OUT_LighthouseKeeperHouse",(x+1.05,y+2.95,3.47),(2.04,2.51,1.23),ivory,.03,OUTSIDE)
    for side in (-1,1):
        panel=box("WS_OUT_LighthouseKeeperRoof",(x+1.05+side*.51,y+2.95,4.195),(1.27,2.7,.13),roof,.035,OUTSIDE)
        panel.rotation_euler.y=side*.31
        box("WS_OUT_KeeperWindow",(x+2.09,y+2.95+side*.56,3.55),(.035,.39,.44),trim,.02,OUTSIDE)
    # Keep the whole beacon silhouette in the reading window and the headland in scale.
    base=Vector((x,y,2.91))
    scale=Matrix.Translation(base-Vector((0,0,.98)))@Matrix.Scale(.79,4)@Matrix.Translation(-base)
    bpy.context.view_layer.update()
    for obj in set(bpy.context.scene.objects)-fixture_start:
        obj.matrix_world=scale@obj.matrix_world


def sky():
    world = bpy.data.worlds.new("WS Ocean sky")
    world.use_nodes = True
    bpy.context.scene.world = world
    nodes, links = world.node_tree.nodes, world.node_tree.links
    nodes.clear()
    direction = nodes.new("ShaderNodeTexCoord").outputs["Generated"]
    rotate = nodes.new("ShaderNodeMapping")
    rotate.inputs["Rotation"].default_value[2] = math.radians(-46)
    rotate.inputs["Scale"].default_value[2] = 1.14
    links.new(direction,rotate.inputs[0])
    clouds = nodes.new("ShaderNodeTexEnvironment")
    path = Path(__file__).with_name("textures") / "kloofendal_48d_partly_cloudy_puresky_4k.hdr"
    clouds.image = bpy.data.images.load(str(path))
    clouds.image.pack()
    links.new(rotate.outputs[0],clouds.inputs["Vector"])
    # Sample the red channel for cloud density and roll off the HDR sun. The
    # directional light supplies the solar disk, including for the reflection probes.
    channels = nodes.new("ShaderNodeSeparateColor")
    links.new(clouds.outputs[0],channels.inputs[0])
    grade = nodes.new("ShaderNodeValToRGB")
    stops = grade.color_ramp.elements
    stops[0].position = .085
    stops[0].color = (.038,.29,.78,1)
    stops[1].position = .79
    stops[1].color = (3.5,3.5,3.3,1)
    stops.new(.245).color = (.164,.548,1.08,1)
    stops.new(.38).color = (.73,1.10,1.59,1)
    links.new(channels.outputs[0],grade.inputs[0])
    # Keep shaded corners cool and preserve broad, soft sky fill indoors.
    paths = nodes.new("ShaderNodeLightPath")
    sky_light = nodes.new("ShaderNodeMixRGB")
    sky_light.inputs[0].default_value = .82
    sky_light.inputs[2].default_value = (.095,.297,.65,1)
    links.new(grade.outputs[0],sky_light.inputs[1])
    reflected = nodes.new("ShaderNodeMixRGB")
    links.new(paths.outputs["Is Glossy Ray"],reflected.inputs[0])
    links.new(grade.outputs[0],reflected.inputs[1])
    links.new(sky_light.outputs[0],reflected.inputs[2])
    mix = nodes.new("ShaderNodeMixRGB")
    mix.inputs[2].default_value = (.195,.332,.58,1)
    links.new(paths.outputs["Is Diffuse Ray"],mix.inputs[0])
    links.new(reflected.outputs[0],mix.inputs[1])
    bg = nodes.new("ShaderNodeBackground")
    links.new(mix.outputs[0],bg.inputs["Color"])
    links.new(bg.outputs[0],nodes.new("ShaderNodeOutputWorld").inputs["Surface"])
    for i,(distance,hue) in enumerate((
        (108,(.22,.42,.49)),
        (143,(.34,.545,.65)),
        (183,(.50,.65,.76)),
    )):
        haze=material(f"CoastalMountain_{i}",hue,.92,emission=.89)
        # Low contrast on distant ridges, without a specular white rim at the crest.
        shader=haze.node_tree.nodes.active
        shader.inputs["Specular IOR Level"].default_value=0
        shader.inputs["Base Color"].default_value=(*(c*.26 for c in hue),1)
        texture(haze,.18,.14,1.35,(1,1,.51),.72)
        colors=next(n for n in haze.node_tree.nodes if n.type=="VALTORGB")
        for stop, tint in zip(colors.color_ramp.elements,((.65,.82,.85),(1.15,1.18,1.08))):
            stop.color=(*(c*k for c,k in zip(hue,tint)),1)
        haze.node_tree.links.remove(shader.inputs["Base Color"].links[0])
        haze.node_tree.links.new(colors.outputs[0],shader.inputs["Emission Color"])
        vertices=[]
        stride=1.65
        for j in range(210):
            y=-116+j*stride
            envelope=.45+.55*math.sin(y*.028+i*1.09)**2
            ridge=2.2+envelope*(3.8+1.5*math.sin(y*.12+i)+.72*math.sin(y*.33+2*i)+.22*math.sin(y*.84))
            z=ridge*(.74+.30*i)-.22+i*.68
            # Leave open water behind the beacon and a fading headland in the west.
            z -= (6.7-i*1.9)*math.exp(-((y/distance-.99)/.51)**2)
            z += .23*math.sin(y*1.67)+.12*math.sin(y*2.447)
            inset=2.9*math.sin(y*.055+i)+.61*math.sin(y*.21)
            vertices.extend([(-distance+inset+3,y,-2.2),(-distance+inset,y,z*.60),
                             (-distance+inset-2,y,z),(-distance+inset-9,y,z*.35)])
        faces=[(j*4+k,(j+1)*4+k,(j+1)*4+k+1,j*4+k+1) for j in range(209) for k in range(3)]
        mesh(f"WS_OUT_CoastalRidge_{i}",vertices,faces,haze,OUTSIDE,True)


def build(mats):
    coast(mats)
    ocean()
    tree(mats)
    lighthouse()
    sky()


def lighting(scene):
    sun=light("WS_LIGHT_SeaSun","SUN",(-8,4.2,6.1),4.8,(1,.914,.762),target=(0,2,0))
    sun.data.angle=math.radians(1.7)
    fill=light("WS_LIGHT_WindowBounce","AREA",(-1.18,2.3,2.05),39,(.82,.90,1),4.2,(.80,2.6,.85))
    fill.visible_camera=False
    scene.view_settings.view_transform='AgX'
    scene.view_settings.look='AgX - Medium High Contrast'
    scene.view_settings.exposure=.12
