"""Furniture and garden edits applied to the render copy of the Blender room."""
import math
import random
import bpy
from mathutils import Vector
from woodland import build_woodland

def finish(name, rgb, roughness):
    m=bpy.data.materials.new(name)
    m.diffuse_color=(*rgb,1)
    m.use_nodes=True
    shader=next(n for n in m.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
    shader.inputs['Base Color'].default_value=(*rgb,1)
    shader.inputs['Roughness'].default_value=roughness
    return m

def surface(collection,name,verts,faces,material):
    mesh=bpy.data.meshes.new(name)
    mesh.from_pydata(verts,[],faces)
    mesh.update()
    obj=bpy.data.objects.new(name,mesh)
    collection.objects.link(obj)
    mesh.materials.append(material)
    for face in mesh.polygons: face.use_smooth=True
    return obj

def tubes(collection,name,lines,radius,material):
    curve=bpy.data.curves.new(name,'CURVE')
    curve.dimensions='3D'
    curve.bevel_depth=radius
    curve.bevel_resolution=3
    curve.resolution_u=6
    curve.use_fill_caps=True
    for path in lines:
        spline=curve.splines.new('POLY')
        spline.points.add(len(path)-1)
        for point,co in zip(spline.points,path): point.co=(*co,1)
    obj=bpy.data.objects.new(name,curve)
    collection.objects.link(obj)
    curve.materials.append(material)
    return obj

def build_mouse():
    original=bpy.data.objects['Computer mouse']
    coll=original.users_collection[0]
    original.hide_render=original.hide_viewport=True
    bpy.data.objects['Mouse scroll'].hide_render=bpy.data.objects['Mouse scroll'].hide_viewport=True
    shell=finish('Mouse | warm porcelain polymer',(.67,.63,.55),.36)
    grip=finish('Mouse | mushroom rubber',(.13,.125,.11),.62)
    part=finish('Mouse | recessed graphite',(.035,.033,.029),.55)
    # Each longitudinal station gives distance, half-width, sidewall height and crown height.
    stations=[(-.054,.002,.006,.009),(-.051,.014,.009,.020),(-.043,.024,.012,.030),
        (-.031,.029,.013,.036),(-.017,.031,.012,.038),(0,.030,.011,.035),
        (.015,.029,.010,.030),(.030,.028,.009,.025),(.044,.025,.008,.020),
        (.051,.018,.007,.016),(.054,.003,.006,.010)]
    def coord(row,t):
        y,width,edge,top=stations[row]
        return (.20+width*math.sin(t),5.21+y,.7866+edge+(top-edge)*max(0,math.cos(t))**.73)
    for sign in (-1,1):
        points=[];faces=[]
        for j in range(len(stations)):
            # Narrow physical seam widens at the wheel. The two buttons meet over the palm.
            split=.013 if j<5 else .030
            for i in range(15):
                t=sign*(split+(math.pi/2-split)*i/14)
                points.append(coord(j,t))
        for j in range(len(stations)-1):
            for i in range(14):
                k=j*15+i
                quad=(k,k+1,k+16,k+15)
                faces.append(quad if sign>0 else quad[::-1])
        surface(coll,'Mouse | split click shell',points,faces,shell)
    outline=[coord(j,-math.pi/2) for j in range(len(stations))]+[coord(j,math.pi/2) for j in reversed(range(len(stations)))]
    pts=outline+[(.2+(x-.2)*.93,5.21+(y-5.21)*.96,.7871) for x,y,z in outline]
    count=len(outline)
    faces=[(i,(i+1)%count,(i+1)%count+count,i+count) for i in range(count)]
    surface(coll,'Mouse | continuous rubber flank',pts,faces,grip)
    tubes(coll,'Mouse | parting line',[[coord(j,0) for j in range(4,len(stations))]],.00065,part)
    for sign in (-1,1):
        # The click panels end in a shallow arc under the knuckles.
        seam=[]
        for i in range(21):
            t=i/20
            x,y,z=coord(4,sign*t*1.49)
            seam.append((x,y+.004*(1-t*t),z+.00035))
        tubes(coll,'Mouse | button relief',[seam],.00055,grip)
    # A rubber barrel on a transverse axle, with raised knurls visible from the desk camera.
    verts=[];faces=[]
    for band,x in enumerate([-.0042,-.0035,.0035,.0042]):
        for i in range(64):
            angle=math.tau*i/64
            radius=.0092+(.00045 if i%2==0 else 0)-(.00065 if band in (0,3) else 0)
            verts.append((.20+x,5.233+math.cos(angle)*radius,.8095+math.sin(angle)*radius))
    for j in range(3):
        for i in range(64):
            k=j*64+i;n=j*64+(i+1)%64
            faces.append((k,n,n+64,k+64))
    faces.extend([tuple(range(63,-1,-1)),tuple(range(192,256))])
    surface(coll,'Mouse | tactile scroll wheel',verts,faces,part)
    for y in (5.209,5.224):
        tubes(coll,'Mouse | thumb switch',[[ (.1705,y-.004,.798),(.1702,y+.004,.7988)]],.0016,part)

def build_back():
    coll=bpy.data.collections['07 ERGONOMIC OFFICE CHAIR']
    for o in list(coll.objects):
        if any(word in o.name.lower() for word in ('back','lumbar','headrest','weave')):
            o.hide_render=o.hide_viewport=True
        # Keep the armrests on their posts, behind the desktop's front edge.
        if o.name.startswith(('Chair adjustable arm pad','Chair arm vertical support')):
            o.location.y-=.088
        if o.name.startswith('Chair adjustable arm pad'):
            o.dimensions.y=.225
    lattice=finish('Chair | muted eucalyptus suspension',(.125,.157,.138),.56)
    bracket=finish('Chair | charcoal cast support',(.083,.095,.087),.40)
    cx,cy=-.20,4.707
    def point(u,v):
        w=.202+.044*math.sin(v*math.pi*.87)
        return (cx+w*u,cy-.215-.095*v+.058*u*u+.032*math.sin(v*math.pi*1.8),
                .622+v*(.459-.055*abs(u)**3)+.018*u*u)
    vertical=[[point(-1+2*i/22,j/28) for j in range(29)] for i in range(23)]
    horizontal=[[point(-1+2*i/38,(j/20)**1.20) for i in range(39)] for j in range(21)]
    tubes(coll,'Chair | elastic vertical ribs',vertical,.0034,lattice)
    tubes(coll,'Chair | graduated cross ribs',horizontal,.0028,lattice)
    tubes(coll,'Chair | soft edge',[vertical[0],vertical[-1],horizontal[-1]],.006,lattice)
    for sign in (-1,1):
        path=[]
        for i in range(25):
            t=i/24
            x,y,z=point(sign*.79, .86)
            path.append((cx+(x-cx)*t**1.55,cy-.165+(y-cy+.165)*t-.075*math.sin(t*math.pi),.466+(z-.466)*t))
        tubes(coll,'Chair | forked back support',[path],.014,bracket)

def aim_lamp():
    objs=bpy.data.objects
    pivot=Vector((-.94,2.18,1.68))
    book=Vector((-.48,1.397,.911))
    axis=(book-pivot).normalized()
    mouth=pivot+axis*.221
    shade=objs['Floor lamp shade'];disk=objs['Floor lamp warm disk']
    for o in (shade,disk):
        o.rotation_euler=(-axis).to_track_quat('Z','Y').to_euler()
    shade.location=mouth
    disk.location=mouth+axis*.0015
    lamp=objs['Reading lamp pool']
    lamp.data.type='SPOT';lamp.location=mouth+axis*.004
    lamp.rotation_euler=axis.to_track_quat('-Z','Y').to_euler()
    lamp.data.energy=32;lamp.data.spot_size=math.radians(53);lamp.data.spot_blend=.74
    lamp.data.shadow_soft_size=.042
    return {'origin':[mouth.x,mouth.z,-mouth.y],'target':[book.x,book.z,-book.y]}

def plant_garden():
    rng=random.Random(503)
    tree=bpy.data.objects['Bank | willow grove.002']
    coll=tree.users_collection[0]
    for row,(depth,start,end,spacing,low,high) in enumerate([
        (-42,-46,76,3.4,1.3,3.1),(-49,-53,88,4.8,3.6,6.9),(-57,-60,90,6.1,4.5,7.8)]):
        for idx in range(round((end-start)/spacing)):
            h=rng.uniform(low,high)
            o=tree.copy()
            o.name='Garden | orchard' if row else 'Garden | hedge'
            coll.objects.link(o)
            o.location=(depth+rng.uniform(-1.6,1.6),start+idx*spacing+rng.uniform(-1.2,1.2),.08)
            factor=h/(tree.bound_box[6][2]-tree.bound_box[0][2])
            o.scale=(factor*rng.uniform(1.05,1.34),factor*rng.uniform(.93,1.23),factor)
            o.rotation_euler=(rng.uniform(-.07,.07),0,rng.random()*math.tau)
    # Low hedges and a weathered garden fence occupy the eye-level gaps between houses.
    timber=finish('Garden | silvered cedar',(.23,.21,.155),.92)
    for y0,y1 in [(-20,-9),(-5.5,1.7),(6,13),(22,32),(44,52),(58,69)]:
        rails=[]
        for h in (.37,.78):
            rails.append([(-40.0,y0,h),(-40.0,y1,h-.025)])
        for j in range(round((y1-y0)/.58)+1):
            yy=y0+j*.58
            rails.append([(-40,yy,.06),(-40.02,yy,rng.uniform(.84,1.03))])
        tubes(coll,'Garden | cedar fence',rails,.046,timber)
        for j in range(round((y1-y0)/1.45)+1):
            o=tree.copy();o.name='Garden | hedge';coll.objects.link(o)
            h=rng.uniform(1.4,2.25)
            sz=h/(tree.bound_box[6][2]-tree.bound_box[0][2])
            o.location=(-41+rng.uniform(-.45,.20),y0+j*1.47,-.46)
            o.scale=(sz*1.8,sz*1.85,sz)
            o.rotation_euler=(.06,0,rng.uniform(0,math.tau))

def apply(include_garden=True):
    build_mouse()
    build_back()
    if include_garden:
        plant_garden()
        build_woodland()
    return aim_lamp()
